use bytemuck::{Pod, Zeroable};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use wgpu::util::DeviceExt;

static NEXT_RESIDENT_ID: AtomicU32 = AtomicU32::new(1);

use crate::gpu::{read_buffer, GpuContext};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct UnpackFogParams {
  w: u32,
  h: u32,
  has_fog: u32,
  _p0: u32,
  fog_r: f32,
  fog_g: f32,
  fog_b: f32,
  fog_from: f32,
  fog_to: f32,
  fog_max: f32,
  _p1: f32,
  _p2: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct DofParams {
  w: u32,
  h: u32,
  lw: u32,
  lh: u32,
  f: u32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
  fd: f32,
  sharp: f32,
  soft_n: f32,
  soft_f: f32,
  share: f32,
  _p3: f32,
  _p4: f32,
  _p5: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct BlurParams {
  w: u32,
  h: u32,
  radius: u32,
  norm_w: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct BloomDownParams {
  w: u32,
  h: u32,
  lw: u32,
  lh: u32,
  f: u32,
  has_emit: u32,
  _p0: u32,
  _p1: u32,
  a_l: f32,
  share: f32,
  _p2: f32,
  _p3: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct BloomAddParams {
  w: u32,
  h: u32,
  lw: u32,
  lh: u32,
  f: u32,
  _p0: u32,
  strength: f32,
  _p1: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct ScaleParams {
  src_w: u32,
  src_h: u32,
  dst_w: u32,
  dst_h: u32,
  f: u32,
  clear_dst: u32,
  k: f32,
  _p1: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct VigParams {
  w: u32,
  h: u32,
  _p0: u32,
  _p1: u32,
  vignette: f32,
  _p2: f32,
  _p3: f32,
  _p4: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct SharpenParams {
  w: u32,
  h: u32,
  k_px: u32,
  _p0: u32,
  amount: f32,
  _p1: f32,
  _p2: f32,
  _p3: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct LutGrainParams {
  w: u32,
  h: u32,
  k_px: u32,
  lut_size: u32,
  lut_amount: f32,
  grain_amount: f32,
  grain_seed: u32,
  has_lut: u32,
}

pub struct PostConfig {
  pub w: u32,
  pub h: u32,
  pub has_fog: bool,
  pub fog_color: u32,
  pub fog_from: f32,
  pub fog_to: f32,
  pub fog_max: f32,
  pub blur: f32,
  pub fd: f32,
  pub sharp: f32,
  pub soft_n: f32,
  pub soft_f: f32,
  pub bloom_mode: u32, // 0 = off, 1 = dual-sigma, 2 = unreal levels
  pub bloom_above: f32,
  pub bloom_r: f32,
  pub bloom_strength: f32,
  pub bloom_levels: u32,
  pub bloom_spread: f32,
  pub vignette: f32,
  pub pixel: u32,
  pub sharpen: f32,
  pub lut_size: u32,
  pub lut_amount: f32,
  pub grain_amount: f32,
  pub grain_seed: i32,
  pub resident_id: u32,
}

struct PostScratch {
  w: u32,
  h: u32,
  resident_id: u32,
  has_emit: bool,
  src_u32: wgpu::Buffer,
  out_u32: wgpu::Buffer,
  tmp_u32: wgpu::Buffer,
  staging_u32: wgpu::Buffer,
  depth_f32: wgpu::Buffer,
  emit_u32: wgpu::Buffer,
  lin_vec4: wgpu::Buffer,
  // Reusable scratch planes sized to at least ceil(w/1)*ceil(h/1) or smaller
  // We keep half-res (or full-res if blur<6 => f=1) planes sized to w*h vec4s for zero reallocs!
  // Wait: at 1920x1080, 1 vec4 plane = 33 MB. Only allocate full-size low planes on demand!
  low_cap: usize,
  low_a: wgpu::Buffer,
  low_b: wgpu::Buffer,
  low_c: wgpu::Buffer,
  low_d: wgpu::Buffer,
  low_e: wgpu::Buffer,
}

pub struct PostPipelines {
  unpack_fog: wgpu::ComputePipeline,
  dof_down: wgpu::ComputePipeline,
  dof_comp: wgpu::ComputePipeline,
  blur_h: wgpu::ComputePipeline,
  blur_v: wgpu::ComputePipeline,
  bloom_down: wgpu::ComputePipeline,
  bloom_unreal_half: wgpu::ComputePipeline,
  bloom_add_dual: wgpu::ComputePipeline,
  downsample_half: wgpu::ComputePipeline,
  upsample_add: wgpu::ComputePipeline,
  vignette_pack: wgpu::ComputePipeline,
  sharpen: wgpu::ComputePipeline,
  lut_grain: wgpu::ComputePipeline,
  dummy_f32: wgpu::Buffer,
  scratch: Mutex<Option<PostScratch>>,
}

fn make_pipe(
  device: &wgpu::Device,
  module: &wgpu::ShaderModule,
  entry: &str,
  cache: Option<&wgpu::PipelineCache>,
) -> wgpu::ComputePipeline {
  device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
    label: Some(entry),
    layout: None,
    module,
    entry_point: Some(entry),
    compilation_options: wgpu::PipelineCompilationOptions::default(),
    cache,
  })
}

impl PostPipelines {
  pub fn new(device: &wgpu::Device, cache: Option<&wgpu::PipelineCache>) -> Self {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
      label: Some("pxl-post-wgsl"),
      source: wgpu::ShaderSource::Wgsl(include_str!("shaders/post.wgsl").into()),
    });
    let dummy_f32 = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("post-dummy"),
      contents: bytemuck::cast_slice(&[0f32; 4]),
      usage: wgpu::BufferUsages::STORAGE,
    });
    Self {
      unpack_fog: make_pipe(device, &module, "unpack_fog", cache),
      dof_down: make_pipe(device, &module, "dof_down", cache),
      dof_comp: make_pipe(device, &module, "dof_comp", cache),
      blur_h: make_pipe(device, &module, "blur_h", cache),
      blur_v: make_pipe(device, &module, "blur_v", cache),
      bloom_down: make_pipe(device, &module, "bloom_down", cache),
      bloom_unreal_half: make_pipe(device, &module, "bloom_unreal_half", cache),
      bloom_add_dual: make_pipe(device, &module, "bloom_add_dual", cache),
      downsample_half: make_pipe(device, &module, "downsample_half", cache),
      upsample_add: make_pipe(device, &module, "upsample_add", cache),
      vignette_pack: make_pipe(device, &module, "vignette_pack", cache),
      sharpen: make_pipe(device, &module, "sharpen", cache),
      lut_grain: make_pipe(device, &module, "lut_grain", cache),
      dummy_f32,
      scratch: Mutex::new(None),
    }
  }

  pub fn latch_from_mesh(
    &self,
    device: &wgpu::Device,
    encoder: &mut wgpu::CommandEncoder,
    w: u32,
    h: u32,
    rgba: &wgpu::Buffer,
    depth: &wgpu::Buffer,
    emit_packed: Option<&wgpu::Buffer>,
  ) -> Result<u32, String> {
    let mut guard = self
      .scratch
      .lock()
      .map_err(|_| "post scratch mutex poisoned".to_string())?;
    ensure_scratch(device, &mut guard, w, h, 1);
    let sc = guard.as_mut().unwrap();
    let n = (w as u64) * (h as u64);
    encoder.copy_buffer_to_buffer(rgba, 0, &sc.src_u32, 0, n * 4);
    encoder.copy_buffer_to_buffer(depth, 0, &sc.depth_f32, 0, n * 4);
    if let Some(eb) = emit_packed {
      let emit_bytes = (((n + 3) / 4).max(1)) * 4;
      encoder.copy_buffer_to_buffer(eb, 0, &sc.emit_u32, 0, emit_bytes);
      sc.has_emit = true;
    } else {
      sc.has_emit = false;
    }
    let mut id = NEXT_RESIDENT_ID.fetch_add(1, Ordering::Relaxed);
    if id == 0 {
      id = NEXT_RESIDENT_ID.fetch_add(1, Ordering::Relaxed);
    }
    sc.resident_id = id;
    Ok(id)
  }
}

fn srgb_to_lin_byte(v: u32) -> f32 {
  let s = (v & 255) as f64 / 255.0;
  (if s <= 0.04045 {
    s / 12.92
  } else {
    ((s + 0.055) / 1.055).powf(2.4)
  }) as f32
}

fn gaussian_kernel(sigma: f32) -> (u32, Vec<f32>) {
  if sigma < 0.05 {
    return (0, vec![1.0]);
  }
  let r = (3.0 * sigma as f64).ceil() as i32;
  let len = (2 * r + 1) as usize;
  let mut k = vec![0.0f64; len];
  let mut sum = 0.0f64;
  for t in -r..=r {
    let w = (-0.5 * (t as f64 / sigma as f64).powi(2)).exp();
    k[(t + r) as usize] = w;
    sum += w;
  }
  let kf: Vec<f32> = k.into_iter().map(|v| (v / sum) as f32).collect();
  (r as u32, kf)
}

fn alloc_vec4_buf(device: &wgpu::Device, label: &str, count: usize) -> wgpu::Buffer {
  device.create_buffer(&wgpu::BufferDescriptor {
    label: Some(label),
    size: (count.max(1) * 16) as u64,
    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC,
    mapped_at_creation: false,
  })
}

fn ensure_scratch(device: &wgpu::Device, slot: &mut Option<PostScratch>, w: u32, h: u32, need_low: usize) {
  let n = (w as usize) * (h as usize);
  let recreate = match slot {
    Some(s) => s.w != w || s.h != h,
    None => true,
  };
  if recreate {
    let u32_bytes = (n * 4) as u64;
    let emit_bytes = (((n + 3) / 4).max(1) * 4) as u64;
    let low_cap = need_low.max((n / 4).max(1));
    *slot = Some(PostScratch {
      w,
      h,
      resident_id: 0,
      has_emit: false,
      src_u32: device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("post-src-u32"),
        size: u32_bytes,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
      }),
      out_u32: device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("post-out-u32"),
        size: u32_bytes,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        mapped_at_creation: false,
      }),
      tmp_u32: device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("post-tmp-u32"),
        size: u32_bytes,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        mapped_at_creation: false,
      }),
      staging_u32: device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("post-staging-u32"),
        size: u32_bytes,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
      }),
      depth_f32: device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("post-depth-f32"),
        size: u32_bytes,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
      }),
      emit_u32: device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("post-emit-u32"),
        size: emit_bytes,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
      }),
      lin_vec4: alloc_vec4_buf(device, "post-lin-vec4", n),
      low_cap,
      low_a: alloc_vec4_buf(device, "post-low-a", low_cap),
      low_b: alloc_vec4_buf(device, "post-low-b", low_cap),
      low_c: alloc_vec4_buf(device, "post-low-c", low_cap),
      low_d: alloc_vec4_buf(device, "post-low-d", low_cap),
      low_e: alloc_vec4_buf(device, "post-low-e", low_cap),
    });
  } else if let Some(s) = slot.as_mut() {
    if need_low > s.low_cap {
      s.low_cap = need_low;
      s.low_a = alloc_vec4_buf(device, "post-low-a", need_low);
      s.low_b = alloc_vec4_buf(device, "post-low-b", need_low);
      s.low_c = alloc_vec4_buf(device, "post-low-c", need_low);
      s.low_d = alloc_vec4_buf(device, "post-low-d", need_low);
      s.low_e = alloc_vec4_buf(device, "post-low-e", need_low);
    }
  }
}

fn dispatch_blur(
  device: &wgpu::Device,
  encoder: &mut wgpu::CommandEncoder,
  pipes: &PostPipelines,
  src: &wgpu::Buffer,
  tmp: &wgpu::Buffer,
  dst: &wgpu::Buffer,
  w: u32,
  h: u32,
  sigma: f32,
  norm_w: bool,
) {
  let (radius, kern) = gaussian_kernel(sigma);
  let kern_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("blur-kern"),
    contents: bytemuck::cast_slice(&kern),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let p_h = BlurParams { w, h, radius, norm_w: 0 };
  let p_v = BlurParams { w, h, radius, norm_w: if norm_w { 1 } else { 0 } };
  let ub_h = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("blur-h-ub"),
    contents: bytemuck::bytes_of(&p_h),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let ub_v = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("blur-v-ub"),
    contents: bytemuck::bytes_of(&p_v),
    usage: wgpu::BufferUsages::UNIFORM,
  });

  let bg_h = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("blur-h-bg"),
    layout: &pipes.blur_h.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub_h.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: src.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: kern_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: tmp.as_entire_binding() },
    ],
  });
  let bg_v = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("blur-v-bg"),
    layout: &pipes.blur_v.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub_v.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: tmp.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: kern_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: dst.as_entire_binding() },
    ],
  });
  let gx = (w + 15) / 16;
  let gy = (h + 15) / 16;
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("blur-h"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.blur_h);
    pass.set_bind_group(0, &bg_h, &[]);
    pass.dispatch_workgroups(gx, gy, 1);
  }
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("blur-v"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.blur_v);
    pass.set_bind_group(0, &bg_v, &[]);
    pass.dispatch_workgroups(gx, gy, 1);
  }
}

pub fn run_post_gpu(
  ctx: &GpuContext,
  data: &mut [u32],
  depth: Option<&[f32]>,
  emit: Option<&[u8]>,
  lut: Option<&[f32]>,
  cfg: &PostConfig,
) -> Result<bool, String> {
  let n = (cfg.w as usize) * (cfg.h as usize);
  if data.len() < n {
    return Err(format!("post data length {} < {}x{}", data.len(), cfg.w, cfg.h));
  }
  let mut need_low = 1usize;
  if cfg.blur > 0.0 {
    let f = ((cfg.blur / 4.0).round() as u32).max(1);
    let lw = (cfg.w + f - 1) / f;
    let lh = (cfg.h + f - 1) / f;
    need_low = need_low.max((lw as usize) * (lh as usize));
  }
  if cfg.bloom_mode == 1 {
    let f = ((cfg.bloom_r / 4.0).round() as u32).max(1);
    let lw = (cfg.w + f - 1) / f;
    let lh = (cfg.h + f - 1) / f;
    need_low = need_low.max((lw as usize) * (lh as usize));
  } else if cfg.bloom_mode == 2 {
    let w0 = (cfg.w + 1) / 2;
    let h0 = (cfg.h + 1) / 2;
    need_low = need_low.max((w0 as usize) * (h0 as usize));
  }

  let mut guard = ctx
    .post_pipes
    .scratch
    .lock()
    .map_err(|_| "post scratch mutex poisoned".to_string())?;
  ensure_scratch(&ctx.device, &mut guard, cfg.w, cfg.h, need_low);
  let sc = guard.as_mut().unwrap();
  let pipes = &ctx.post_pipes;
  let device = &ctx.device;
  let queue = &ctx.queue;

  let resident_hit = cfg.resident_id != 0
    && sc.resident_id == cfg.resident_id
    && sc.w == cfg.w
    && sc.h == cfg.h;
  sc.resident_id = 0;

  // Upload inputs unless already resident in VRAM from mesh()
  if !resident_hit {
    queue.write_buffer(&sc.src_u32, 0, bytemuck::cast_slice(&data[..n]));
    if let Some(d) = depth {
      if d.len() < n {
        return Err(format!("post depth length {} < {}", d.len(), n));
      }
      queue.write_buffer(&sc.depth_f32, 0, bytemuck::cast_slice(&d[..n]));
    }
  }
  let has_emit = if resident_hit && emit.is_some() && sc.has_emit {
    true
  } else if let Some(e) = emit {
    if e.len() < n {
      return Err(format!("post emit length {} < {}", e.len(), n));
    }
    let pad = (n + 3) & !3;
    if pad == e.len() {
      queue.write_buffer(&sc.emit_u32, 0, &e[..pad]);
    } else {
      let mut tmp = vec![0u8; pad];
      tmp[..n].copy_from_slice(&e[..n]);
      queue.write_buffer(&sc.emit_u32, 0, &tmp);
    }
    true
  } else {
    false
  };

  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-post-encoder"),
  });

  // 1. Unpack + Fog
  {
    let p = UnpackFogParams {
      w: cfg.w,
      h: cfg.h,
      has_fog: if cfg.has_fog && depth.is_some() { 1 } else { 0 },
      _p0: 0,
      fog_r: srgb_to_lin_byte(cfg.fog_color >> 24),
      fog_g: srgb_to_lin_byte(cfg.fog_color >> 16),
      fog_b: srgb_to_lin_byte(cfg.fog_color >> 8),
      fog_from: cfg.fog_from,
      fog_to: cfg.fog_to,
      fog_max: cfg.fog_max,
      _p1: 0.0,
      _p2: 0.0,
    };
    let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("uf-ub"),
      contents: bytemuck::bytes_of(&p),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("uf-bg"),
      layout: &pipes.unpack_fog.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.src_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.depth_f32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: ctx.lin_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sc.lin_vec4.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("unpack-fog"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.unpack_fog);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(((n as u32) + 255) / 256, 1, 1);
  }

  let gx_full = (cfg.w + 15) / 16;
  let gy_full = (cfg.h + 15) / 16;

  // 2. DoF Blur
  if cfg.blur > 0.0 && depth.is_some() {
    let f = ((cfg.blur / 4.0).round() as u32).max(1);
    let s = cfg.blur / (f as f32) / 2.0;
    let lw = (cfg.w + f - 1) / f;
    let lh = (cfg.h + f - 1) / f;
    let p = DofParams {
      w: cfg.w,
      h: cfg.h,
      lw,
      lh,
      f,
      _p0: 0,
      _p1: 0,
      _p2: 0,
      fd: cfg.fd,
      sharp: cfg.sharp,
      soft_n: cfg.soft_n,
      soft_f: cfg.soft_f,
      share: 1.0 / ((f * f) as f32),
      _p3: 0.0,
      _p4: 0.0,
      _p5: 0.0,
    };
    let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("dof-ub"),
      contents: bytemuck::bytes_of(&p),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    // low_a = lRGBA, low_b = mRGBA
    let bg_down = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("dof-down-bg"),
      layout: &pipes.dof_down.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.lin_vec4.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.depth_f32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.low_a.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sc.low_b.as_entire_binding() },
      ],
    });
    {
      let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("dof-down"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&pipes.dof_down);
      pass.set_bind_group(0, &bg_down, &[]);
      pass.dispatch_workgroups((lw + 15) / 16, (lh + 15) / 16, 1);
    }
    // Blur low_a (s/2) -> low_c (half), low_a (s) -> low_d (full), low_b (s) -> low_a (near); tmp = low_e
    dispatch_blur(device, &mut encoder, pipes, &sc.low_a, &sc.low_e, &sc.low_c, lw, lh, s / 2.0, true);
    dispatch_blur(device, &mut encoder, pipes, &sc.low_a, &sc.low_e, &sc.low_d, lw, lh, s, true);
    dispatch_blur(device, &mut encoder, pipes, &sc.low_b, &sc.low_e, &sc.low_a, lw, lh, s, true);

    let bg_comp = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("dof-comp-bg"),
      layout: &pipes.dof_comp.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.depth_f32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.low_c.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.low_d.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sc.low_a.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: sc.lin_vec4.as_entire_binding() },
      ],
    });
    {
      let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("dof-comp"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&pipes.dof_comp);
      pass.set_bind_group(0, &bg_comp, &[]);
      pass.dispatch_workgroups(gx_full, gy_full, 1);
    }
  }

  // 3. Bloom
  if cfg.bloom_mode == 1 && cfg.bloom_strength > 0.0 {
    let f = ((cfg.bloom_r / 4.0).round() as u32).max(1);
    let s = cfg.bloom_r / (f as f32) / 2.0;
    let lw = (cfg.w + f - 1) / f;
    let lh = (cfg.h + f - 1) / f;
    let a_l = srgb_to_lin_byte((cfg.bloom_above * 255.0).round() as u32);
    let p_down = BloomDownParams {
      w: cfg.w,
      h: cfg.h,
      lw,
      lh,
      f,
      has_emit: if has_emit { 1 } else { 0 },
      _p0: 0,
      _p1: 0,
      a_l,
      share: 1.0 / ((f * f) as f32),
      _p2: 0.0,
      _p3: 0.0,
    };
    let ub_d = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("bloom-down-ub"),
      contents: bytemuck::bytes_of(&p_down),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg_d = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("bloom-down-bg"),
      layout: &pipes.bloom_down.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub_d.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.lin_vec4.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.emit_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.low_a.as_entire_binding() },
      ],
    });
    {
      let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("bloom-down"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&pipes.bloom_down);
      pass.set_bind_group(0, &bg_d, &[]);
      pass.dispatch_workgroups((lw + 15) / 16, (lh + 15) / 16, 1);
    }
    dispatch_blur(device, &mut encoder, pipes, &sc.low_a, &sc.low_e, &sc.low_b, lw, lh, s, false);
    dispatch_blur(device, &mut encoder, pipes, &sc.low_a, &sc.low_e, &sc.low_c, lw, lh, s / 2.0, false);

    let p_add = BloomAddParams {
      w: cfg.w,
      h: cfg.h,
      lw,
      lh,
      f,
      _p0: 0,
      strength: cfg.bloom_strength,
      _p1: 0.0,
    };
    let ub_a = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("bloom-add-ub"),
      contents: bytemuck::bytes_of(&p_add),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg_a = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("bloom-add-bg"),
      layout: &pipes.bloom_add_dual.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub_a.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.low_b.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.low_c.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.lin_vec4.as_entire_binding() },
      ],
    });
    {
      let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("bloom-add-dual"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&pipes.bloom_add_dual);
      pass.set_bind_group(0, &bg_a, &[]);
      pass.dispatch_workgroups(gx_full, gy_full, 1);
    }
  } else if cfg.bloom_mode == 2 && cfg.bloom_levels >= 1 && cfg.bloom_strength > 0.0 {
    let levels = cfg.bloom_levels.min(8);
    let w0 = (cfg.w + 1) / 2;
    let h0 = (cfg.h + 1) / 2;
    let a_l = srgb_to_lin_byte((cfg.bloom_above * 255.0).round() as u32);
    // Extract bright + half -> low_a
    let p_half = BloomDownParams {
      w: cfg.w,
      h: cfg.h,
      lw: w0,
      lh: h0,
      f: 2,
      has_emit: if has_emit { 1 } else { 0 },
      _p0: 0,
      _p1: 0,
      a_l,
      share: 0.25,
      _p2: 0.0,
      _p3: 0.0,
    };
    let ub_h = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("unreal-half-ub"),
      contents: bytemuck::bytes_of(&p_half),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg_h = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("unreal-half-bg"),
      layout: &pipes.bloom_unreal_half.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub_h.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.lin_vec4.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.emit_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.low_a.as_entire_binding() },
      ],
    });
    {
      let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("bloom-unreal-half"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&pipes.bloom_unreal_half);
      pass.set_bind_group(0, &bg_h, &[]);
      pass.dispatch_workgroups((w0 + 15) / 16, (h0 + 15) / 16, 1);
    }

    let wt: Vec<f64> = (0..levels)
      .map(|l| {
        let fl = (1.0 - 0.2 * l as f64).max(0.2);
        fl + (1.2 - 2.0 * fl) * (cfg.bloom_spread as f64)
      })
      .collect();
    let wt_sum: f64 = wt.iter().sum();

    // low_a = cur, low_b = blurred, low_c = acc (at w0 x h0), low_e = blur tmp
    let mut lw = w0;
    let mut lh = h0;
    let mut f = 1u32;
    for l in 0..levels {
      let sigma = 0.55 * (3 + 2 * l) as f32;
      let k = ((2.0 * (cfg.bloom_strength as f64) * wt[l as usize]) / wt_sum) as f32;
      dispatch_blur(device, &mut encoder, pipes, &sc.low_a, &sc.low_e, &sc.low_b, lw, lh, sigma, false);

      // Accumulate blurred (low_b) -> acc (low_c)
      let p_up = ScaleParams {
        src_w: lw,
        src_h: lh,
        dst_w: w0,
        dst_h: h0,
        f,
        clear_dst: if l == 0 { 1 } else { 0 },
        k,
        _p1: 0.0,
      };
      let ub_up = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("unreal-up-ub"),
        contents: bytemuck::bytes_of(&p_up),
        usage: wgpu::BufferUsages::UNIFORM,
      });
      let bg_up = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("unreal-up-bg"),
        layout: &pipes.upsample_add.get_bind_group_layout(0),
        entries: &[
          wgpu::BindGroupEntry { binding: 0, resource: ub_up.as_entire_binding() },
          wgpu::BindGroupEntry { binding: 1, resource: sc.low_b.as_entire_binding() },
          wgpu::BindGroupEntry { binding: 2, resource: sc.low_c.as_entire_binding() },
        ],
      });
      {
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
          label: Some("unreal-up"),
          timestamp_writes: None,
        });
        pass.set_pipeline(&pipes.upsample_add);
        pass.set_bind_group(0, &bg_up, &[]);
        pass.dispatch_workgroups((w0 + 15) / 16, (h0 + 15) / 16, 1);
      }

      if l + 1 < levels {
        let nw = (lw + 1) / 2;
        let nh = (lh + 1) / 2;
        let p_dn = ScaleParams {
          src_w: lw,
          src_h: lh,
          dst_w: nw,
          dst_h: nh,
          f: 2,
          clear_dst: 0,
          k: 1.0,
          _p1: 0.0,
        };
        let ub_dn = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
          label: Some("unreal-dn-ub"),
          contents: bytemuck::bytes_of(&p_dn),
          usage: wgpu::BufferUsages::UNIFORM,
        });
        let bg_dn = device.create_bind_group(&wgpu::BindGroupDescriptor {
          label: Some("unreal-dn-bg"),
          layout: &pipes.downsample_half.get_bind_group_layout(0),
          entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: ub_dn.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: sc.low_b.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 2, resource: sc.low_a.as_entire_binding() },
          ],
        });
        {
          let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("unreal-dn"),
            timestamp_writes: None,
          });
          pass.set_pipeline(&pipes.downsample_half);
          pass.set_bind_group(0, &bg_dn, &[]);
          pass.dispatch_workgroups((nw + 15) / 16, (nh + 15) / 16, 1);
        }
        lw = nw;
        lh = nh;
        f *= 2;
      }
    }

    // Add acc (low_c) at f=2 to lin_vec4
    let p_fin = ScaleParams {
      src_w: w0,
      src_h: h0,
      dst_w: cfg.w,
      dst_h: cfg.h,
      f: 2,
      clear_dst: 0,
      k: 1.0,
      _p1: 0.0,
    };
    let ub_fin = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("unreal-fin-ub"),
      contents: bytemuck::bytes_of(&p_fin),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg_fin = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("unreal-fin-bg"),
      layout: &pipes.upsample_add.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub_fin.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.low_c.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.lin_vec4.as_entire_binding() },
      ],
    });
    {
      let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("unreal-fin"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&pipes.upsample_add);
      pass.set_bind_group(0, &bg_fin, &[]);
      pass.dispatch_workgroups(gx_full, gy_full, 1);
    }
  }

  // 4. Vignette + Linear -> sRGB pack
  let has_sharpen = cfg.sharpen > 0.0;
  let pack_dst = if has_sharpen { &sc.tmp_u32 } else { &sc.out_u32 };
  {
    let p = VigParams {
      w: cfg.w,
      h: cfg.h,
      _p0: 0,
      _p1: 0,
      vignette: cfg.vignette,
      _p2: 0.0,
      _p3: 0.0,
      _p4: 0.0,
    };
    let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("vig-ub"),
      contents: bytemuck::bytes_of(&p),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("vig-bg"),
      layout: &pipes.vignette_pack.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.lin_vec4.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.src_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: ctx.srgb_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: pack_dst.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("vignette-pack"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.vignette_pack);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(gx_full, gy_full, 1);
  }

  // 5. Sharpen
  if has_sharpen {
    let p = SharpenParams {
      w: cfg.w,
      h: cfg.h,
      k_px: cfg.pixel.max(1),
      _p0: 0,
      amount: cfg.sharpen,
      _p1: 0.0,
      _p2: 0.0,
      _p3: 0.0,
    };
    let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sharpen-ub"),
      contents: bytemuck::bytes_of(&p),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("sharpen-bg"),
      layout: &pipes.sharpen.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.tmp_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.out_u32.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("sharpen"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.sharpen);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(gx_full, gy_full, 1);
  }

  // 6. 3D LUT + Midtone Grain (in-place on out_u32)
  let has_lut = lut.is_some() && cfg.lut_size >= 2 && cfg.lut_amount > 0.0;
  let has_grain = cfg.grain_amount > 0.0;
  if has_lut || has_grain {
    let lut_buf_owned = lut.map(|l| {
      device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("post-lut"),
        contents: bytemuck::cast_slice(l),
        usage: wgpu::BufferUsages::STORAGE,
      })
    });
    let lut_ref = lut_buf_owned.as_ref().unwrap_or(&pipes.dummy_f32);
    let p = LutGrainParams {
      w: cfg.w,
      h: cfg.h,
      k_px: cfg.pixel.max(1),
      lut_size: cfg.lut_size,
      lut_amount: cfg.lut_amount,
      grain_amount: cfg.grain_amount,
      grain_seed: cfg.grain_seed as u32,
      has_lut: if has_lut { 1 } else { 0 },
    };
    let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("lg-ub"),
      contents: bytemuck::bytes_of(&p),
      usage: wgpu::BufferUsages::UNIFORM,
    });
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("lg-bg"),
      layout: &pipes.lut_grain.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: lut_ref.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.out_u32.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("lut-grain"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.lut_grain);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(gx_full, gy_full, 1);
  }

  encoder.copy_buffer_to_buffer(&sc.out_u32, 0, &sc.staging_u32, 0, (n * 4) as u64);
  queue.submit(Some(encoder.finish()));

  let out: Vec<u32> = read_buffer(device, &sc.staging_u32, n)?;
  data[..n].copy_from_slice(&out);
  Ok(resident_hit)
}
