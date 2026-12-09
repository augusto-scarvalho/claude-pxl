use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;
use wgpu::util::DeviceExt;

pub struct GpuContext {
  pub cache_path: Option<PathBuf>,
  pub device: wgpu::Device,
  pub queue: wgpu::Queue,
  pub pipeline_cache: Option<wgpu::PipelineCache>,
  pub lin_buf: wgpu::Buffer,
  pub srgb_buf: wgpu::Buffer,
  pub post_pipes: crate::post::PostPipelines,
  pub vol_pipes: crate::volume::VolumePipelines,
  pub sdf_pipes: crate::sdf::SdfPipelines,
  pub mesh_pipes: crate::mesh::MeshPipelines,
  pub passes_pipes: crate::passes::PassesPipelines,
}

static CTX: Mutex<Option<GpuContext>> = Mutex::new(None);

pub struct AdapterDesc {
  pub name: String,
  pub backend: String,
  pub device_type: String,
  pub vendor: u32,
  pub device: u32,
  pub has_pipeline_cache: bool,
  pub has_f64: bool,
}

pub fn list_adapters() -> Vec<AdapterDesc> {
  let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
    backends: wgpu::Backends::VULKAN | wgpu::Backends::DX12 | wgpu::Backends::METAL,
    ..Default::default()
  });
  instance
    .enumerate_adapters(wgpu::Backends::VULKAN | wgpu::Backends::DX12 | wgpu::Backends::METAL)
    .into_iter()
    .map(|a| {
      let info = a.get_info();
      let feat = a.features();
      AdapterDesc {
        name: info.name,
        backend: format!("{:?}", info.backend),
        device_type: format!("{:?}", info.device_type),
        vendor: info.vendor,
        device: info.device,
        has_pipeline_cache: feat.contains(wgpu::Features::PIPELINE_CACHE),
        has_f64: feat.contains(wgpu::Features::SHADER_F64),
      }
    })
    .collect()
}

pub struct InitReport {
  pub adapter: String,
  pub backend: String,
  pub init_ms: f64,
  pub compile_ms: f64,
  pub cache_loaded: bool,
  pub has_pipeline_cache: bool,
  pub has_f64: bool,
}

pub fn init_gpu(
  adapter_filter: Option<&str>,
  backend_pref: Option<&str>,
  cache_dir: Option<&str>,
) -> Result<InitReport, String> {
  // Drop any existing context cleanly before re-initializing
  shutdown_gpu()?;

  let t0 = Instant::now();
  let backends = match backend_pref {
    Some("vulkan") => wgpu::Backends::VULKAN,
    Some("dx12") => wgpu::Backends::DX12,
    Some("metal") => wgpu::Backends::METAL,
    _ => wgpu::Backends::VULKAN | wgpu::Backends::DX12 | wgpu::Backends::METAL,
  };
  let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
    backends,
    ..Default::default()
  });

  let adapters = instance.enumerate_adapters(backends);
  if adapters.is_empty() {
    return Err("No compatible GPU adapters found".to_string());
  }

  // Prefer Vulkan discrete GPUs (supports VkPipelineCache), matching optional substring filter.
  // Without an explicit --gpu-adapter filter, never auto-select software-only (DeviceType::Cpu)
  // rasterizers like Microsoft Basic Render Driver or llvmpipe, which are slower than native CPU.
  let filter_low = adapter_filter.map(|s| s.to_lowercase());
  let mut matched = adapters
    .into_iter()
    .filter(|a| {
      if let Some(ref f) = filter_low {
        a.get_info().name.to_lowercase().contains(f)
      } else {
        true
      }
    })
    .collect::<Vec<_>>();
  if filter_low.is_none() {
    let hw: Vec<_> = matched
      .iter()
      .filter(|a| a.get_info().device_type != wgpu::DeviceType::Cpu)
      .cloned()
      .collect();
    if hw.is_empty() {
      return Err(
        "No hardware GPU adapter found (only software/CPU adapters present; pass --gpu-adapter <name> to force)"
          .to_string(),
      );
    }
    matched = hw;
  }
  let adapter = matched
    .into_iter()
    .max_by_key(|a| {
      let info = a.get_info();
      let type_score = match info.device_type {
        wgpu::DeviceType::DiscreteGpu => 100,
        wgpu::DeviceType::IntegratedGpu => 50,
        wgpu::DeviceType::VirtualGpu => 20,
        _ => 10,
      };
      let backend_score = match info.backend {
        wgpu::Backend::Vulkan => 30,
        wgpu::Backend::Metal => 25,
        wgpu::Backend::Dx12 => 20,
        _ => 5,
      };
      type_score + backend_score
    })
    .ok_or_else(|| {
      format!(
        "No GPU adapter matched filter {:?}",
        adapter_filter.unwrap_or("")
      )
    })?;

  let info = adapter.get_info();
  let avail = adapter.features();
  let has_pipeline_cache = avail.contains(wgpu::Features::PIPELINE_CACHE);
  let has_f64 = avail.contains(wgpu::Features::SHADER_F64);
  let mut req = wgpu::Features::empty();
  if has_pipeline_cache {
    req |= wgpu::Features::PIPELINE_CACHE;
  }
  if has_f64 {
    req |= wgpu::Features::SHADER_F64;
  }

  let mut limits = adapter.limits();
  limits.max_storage_buffer_binding_size = limits.max_storage_buffer_binding_size.min(512 * 1024 * 1024);
  limits.max_buffer_size = limits.max_buffer_size.min(512 * 1024 * 1024);

  let (device, queue) = pollster::block_on(adapter.request_device(
    &wgpu::DeviceDescriptor {
      label: Some("pxl-gpu"),
      required_features: req,
      required_limits: limits,
      memory_hints: wgpu::MemoryHints::Performance,
    },
    None,
  ))
  .map_err(|e| format!("request_device failed: {e}"))?;

  let init_ms = t0.elapsed().as_secs_f64() * 1000.0;

  // Load persistent pipeline cache from disk if supported and cache_dir given
  let t1 = Instant::now();
  let mut cache_loaded = false;
  let cache_path = cache_dir.map(|d| {
    PathBuf::from(d).join(format!(
      "pxl_wgpu_{:?}_{:04x}_{:04x}.cache",
      info.backend, info.vendor, info.device
    ))
  });
  let pipeline_cache = if has_pipeline_cache {
    let bytes = cache_path.as_ref().and_then(|p| fs::read(p).ok());
    if bytes.as_ref().is_some_and(|b| !b.is_empty()) {
      cache_loaded = true;
    }
    Some(unsafe {
      device.create_pipeline_cache(&wgpu::PipelineCacheDescriptor {
        label: Some("pxl-pipeline-cache"),
        data: bytes.as_deref(),
        fallback: true,
      })
    })
  } else {
    None
  };

  // Upload exact pxl LIN[256] and SRGB[4096] LUTs once
  let lin: Vec<f32> = (0..256)
    .map(|v| {
      let s = v as f64 / 255.0;
      (if s <= 0.04045 {
        s / 12.92
      } else {
        ((s + 0.055) / 1.055).powf(2.4)
      }) as f32
    })
    .collect();
  let srgb: Vec<u32> = (0..4096)
    .map(|i| {
      let l = i as f64 / 4095.0;
      let v = if l <= 0.0031308 {
        12.92 * l
      } else {
        1.055 * l.powf(1.0 / 2.4) - 0.055
      };
      (255.0 * v).round().clamp(0.0, 255.0) as u32
    })
    .collect();
  let lin_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("pxl-lin-lut"),
    contents: bytemuck::cast_slice(&lin),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let srgb_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("pxl-srgb-lut"),
    contents: bytemuck::cast_slice(&srgb),
    usage: wgpu::BufferUsages::STORAGE,
  });

  let pc = pipeline_cache.as_ref();
  let post_pipes = crate::post::PostPipelines::new(&device, pc);
  let vol_pipes = crate::volume::VolumePipelines::new(&device, pc);
  let sdf_pipes = crate::sdf::SdfPipelines::new(&device, pc);
  let mesh_pipes = crate::mesh::MeshPipelines::new(&device, pc);
  let passes_pipes = crate::passes::PassesPipelines::new(&device, pc);
  let compile_ms = t1.elapsed().as_secs_f64() * 1000.0;

  // Persist pipeline cache immediately after creating pipelines
  if let (Some(ref c), Some(ref p)) = (&pipeline_cache, &cache_path) {
    if let Some(data) = c.get_data() {
      if let Some(parent) = p.parent() {
        let _ = fs::create_dir_all(parent);
      }
      let _ = fs::write(p, &data);
    }
  }

  let report = InitReport {
    adapter: info.name.clone(),
    backend: format!("{:?}", info.backend),
    init_ms,
    compile_ms,
    cache_loaded,
    has_pipeline_cache,
    has_f64,
  };

  let ctx = GpuContext {
    cache_path,
    device,
    queue,
    pipeline_cache,
    lin_buf,
    srgb_buf,
    post_pipes,
    vol_pipes,
    sdf_pipes,
    mesh_pipes,
    passes_pipes,
  };
  *CTX.lock().map_err(|_| "GPU mutex poisoned".to_string())? = Some(ctx);
  Ok(report)
}

pub fn with_ctx<R, F: FnOnce(&GpuContext) -> Result<R, String>>(f: F) -> Result<R, String> {
  let guard = CTX.lock().map_err(|_| "GPU mutex poisoned".to_string())?;
  let ctx = guard
    .as_ref()
    .ok_or_else(|| "GPU not initialized: call init() first".to_string())?;
  f(ctx)
}

/// Empirically probe whether wgpu/Naga accepts `f64` in WGSL on the active device.
pub fn probe_f64(ctx: &GpuContext) -> (bool, String) {
  let dev_has = ctx.device.features().contains(wgpu::Features::SHADER_F64);
  if !dev_has {
    return (false, "device lacks Features::SHADER_F64".to_string());
  }
  const TEST_WGSL: &str = r#"
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1)
fn main() {
  let v: vec3<f64> = vec3<f64>(f64(1.0), f64(1.0e-12), f64(2.0));
  let s: f64 = sqrt(dot(v, v)) + floor(v.z) + clamp(abs(v.x), f64(0.0), f64(2.0));
  let diff: f64 = (f64(1.0) + f64(1.0e-11)) - f64(1.0);
  out[0] = f32(diff * f64(1.0e11));
  out[1] = f32(s);
}
"#;
  const TEST_TRIG_WGSL: &str = r#"
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1)
fn main() {
  let a: f64 = sin(f64(1.0));
  out[0] = f32(a);
}
"#;
  ctx.device.push_error_scope(wgpu::ErrorFilter::Validation);
  let module = ctx.device.create_shader_module(wgpu::ShaderModuleDescriptor {
    label: Some("pxl-f64-probe"),
    source: wgpu::ShaderSource::Wgsl(TEST_WGSL.into()),
  });
  let pipe = ctx.device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
    label: Some("pxl-f64-probe-pipe"),
    layout: None,
    module: &module,
    entry_point: Some("main"),
    compilation_options: Default::default(),
    cache: None,
  });
  if let Some(err) = pollster::block_on(ctx.device.pop_error_scope()) {
    return (false, format!("{err}"));
  }
  // Execute the shader and verify real 64-bit precision (1.0 + 1e-11 - 1.0 == 1e-11, which is 0 in f32!)
  let out_buf = ctx.device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("f64-probe-out"),
    size: 16,
    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    mapped_at_creation: false,
  });
  let stg_buf = ctx.device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("f64-probe-stg"),
    size: 16,
    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    mapped_at_creation: false,
  });
  let bg = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("f64-probe-bg"),
    layout: &pipe.get_bind_group_layout(0),
    entries: &[wgpu::BindGroupEntry {
      binding: 0,
      resource: out_buf.as_entire_binding(),
    }],
  });
  let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("f64-probe-enc"),
  });
  {
    let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("f64-probe-pass"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipe);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(1, 1, 1);
  }
  enc.copy_buffer_to_buffer(&out_buf, 0, &stg_buf, 0, 16);
  ctx.queue.submit(Some(enc.finish()));
  match read_buffer::<f32>(&ctx.device, &stg_buf, 2) {
    Ok(vals) => {
      let ok = (vals[0] - 1.0).abs() < 1e-3;
      // Also probe f64 transcendentals (SPIR-V GLSL.std.450 forbids f64 sin/cos/atan2)
      ctx.device.push_error_scope(wgpu::ErrorFilter::Validation);
      let m2 = ctx.device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("pxl-f64-trig-probe"),
        source: wgpu::ShaderSource::Wgsl(TEST_TRIG_WGSL.into()),
      });
      let _p2 = ctx.device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("pxl-f64-trig-pipe"),
        layout: None,
        module: &m2,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
      });
      let trig_note = match pollster::block_on(ctx.device.pop_error_scope()) {
        None => "trig(f64): supported".to_string(),
        Some(err) => format!("trig(f64): unsupported ({})", err.to_string().lines().next().unwrap_or("")),
      };
      (
        ok,
        format!(
          "wgpu/Naga WGSL f64 arithmetic/sqrt executed on GPU ((1+1e-11-1)*1e11 = {:.6}); {}",
          vals[0], trig_note
        ),
      )
    }
    Err(e) => (false, format!("f64 probe readback failed: {e}")),
  }
}

pub fn shutdown_gpu() -> Result<(), String> {
  let mut guard = CTX.lock().map_err(|_| "GPU mutex poisoned".to_string())?;
  if let Some(ctx) = guard.take() {
    ctx.device.poll(wgpu::Maintain::Wait);
    if let (Some(ref c), Some(ref p)) = (&ctx.pipeline_cache, &ctx.cache_path) {
      if let Some(data) = c.get_data() {
        if let Some(parent) = p.parent() {
          let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(p, &data);
      }
    }
    drop(ctx);
  }
  crate::passes::reset_scratch();
  crate::gif::reset_scratch();
  Ok(())
}

/// Synchronously read back a GPU buffer mapped for CPU reading.
pub fn read_buffer<T: bytemuck::Pod>(
  device: &wgpu::Device,
  staging: &wgpu::Buffer,
  count: usize,
) -> Result<Vec<T>, String> {
  let slice = staging.slice(..);
  let (tx, rx) = std::sync::mpsc::channel();
  slice.map_async(wgpu::MapMode::Read, move |res| {
    let _ = tx.send(res);
  });
  device.poll(wgpu::Maintain::Wait);
  rx.recv()
    .map_err(|_| "buffer map channel dropped".to_string())?
    .map_err(|e| format!("buffer map failed: {e:?}"))?;
  let data = slice.get_mapped_range();
  let typed: &[T] = bytemuck::cast_slice(&data);
  let out = typed[..count].to_vec();
  drop(data);
  staging.unmap();
  Ok(out)
}
