use bytemuck::{Pod, Zeroable};
use wgpu::util::DeviceExt;

use crate::gpu::{read_buffer, GpuContext};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct JobDesc {
  pub op_start: u32,
  pub op_end: u32,
  pub lip: f32,
  pub flags: u32,
  pub lo_x: f32,
  pub lo_y: f32,
  pub lo_z: f32,
  pub soft: f32,
  pub hi_x: f32,
  pub hi_y: f32,
  pub hi_z: f32,
  pub _p1: f32,
  pub lx: f32,
  pub ly: f32,
  pub lz: f32,
  pub _p2: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct MarchUniforms {
  num_rays: u32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct DensityGridUniforms {
  pub nx: u32,
  pub ny: u32,
  pub nz: u32,
  pub op_start: u32,
  pub op_end: u32,
  pub octaves: u32,
  pub seed: i32,
  pub has_fade: u32,
  pub lo_x: f32,
  pub lo_y: f32,
  pub lo_z: f32,
  pub edge: f32,
  pub st_x: f32,
  pub st_y: f32,
  pub st_z: f32,
  pub noise_amp: f32,
  pub inv_scale: f32,
  pub flow_x: f32,
  pub flow_y: f32,
  pub flow_z: f32,
  pub phase: f32,
  pub norm: f32,
  pub fade0: f32,
  pub fade1: f32,
}

pub struct SdfPipelines {
  sdf_march: wgpu::ComputePipeline,
  density_grid: wgpu::ComputePipeline,
  dummy_u32: wgpu::Buffer,
  dummy_f32: wgpu::Buffer,
}

impl SdfPipelines {
  pub fn new(device: &wgpu::Device, cache: Option<&wgpu::PipelineCache>) -> Self {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
      label: Some("pxl-sdf-wgsl"),
      source: wgpu::ShaderSource::Wgsl(include_str!("shaders/sdf.wgsl").into()),
    });
    let sdf_march = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
      label: Some("sdf_march_batch"),
      layout: None,
      module: &module,
      entry_point: Some("sdf_march_batch"),
      compilation_options: wgpu::PipelineCompilationOptions::default(),
      cache,
    });
    let density_grid = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
      label: Some("eval_density_grid"),
      layout: None,
      module: &module,
      entry_point: Some("eval_density_grid"),
      compilation_options: wgpu::PipelineCompilationOptions::default(),
      cache,
    });
    let dummy_u32 = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sdf-dummy-u32"),
      contents: bytemuck::cast_slice(&[0u32; 4]),
      usage: wgpu::BufferUsages::STORAGE,
    });
    let dummy_f32 = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sdf-dummy-f32"),
      contents: bytemuck::cast_slice(&[0f32; 4]),
      usage: wgpu::BufferUsages::STORAGE,
    });
    Self {
      sdf_march,
      density_grid,
      dummy_u32,
      dummy_f32,
    }
  }
}

pub fn run_sdf_march_batch_gpu(
  ctx: &GpuContext,
  jobs: &[JobDesc],
  ops: &[u32],
  params: &[f32],
  keep_bits: &[u32],
  rays: &[f32],
  ray_jobs: &[u32],
) -> Result<Vec<f32>, String> {
  if rays.len() % 9 != 0 {
    return Err("sdf rays length must be a multiple of 9".to_string());
  }
  let num_rays = (rays.len() / 9) as u32;
  if num_rays == 0 {
    return Ok(Vec::new());
  }
  if ray_jobs.len() < num_rays as usize {
    return Err(format!("ray_jobs length {} < num_rays {}", ray_jobs.len(), num_rays));
  }
  if jobs.is_empty() || ops.is_empty() {
    return Err("sdf jobs and ops must be non-empty".to_string());
  }

  let device = &ctx.device;
  let queue = &ctx.queue;
  let pipes = &ctx.sdf_pipes;

  let uni = MarchUniforms {
    num_rays,
    _p0: 0,
    _p1: 0,
    _p2: 0,
  };
  let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sdf-march-ub"),
    contents: bytemuck::bytes_of(&uni),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let jobs_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sdf-jobs"),
    contents: bytemuck::cast_slice(jobs),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let ops_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sdf-ops"),
    contents: bytemuck::cast_slice(ops),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let params_owned = if !params.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sdf-params"),
      contents: bytemuck::cast_slice(params),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let keep_owned = if !keep_bits.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sdf-keep"),
      contents: bytemuck::cast_slice(keep_bits),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let rays_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sdf-rays"),
    contents: bytemuck::cast_slice(rays),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let ray_jobs_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sdf-ray-jobs"),
    contents: bytemuck::cast_slice(&ray_jobs[..num_rays as usize]),
    usage: wgpu::BufferUsages::STORAGE,
  });

  let out_bytes = (num_rays as u64) * 32;
  let out_buf = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("sdf-out"),
    size: out_bytes,
    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    mapped_at_creation: false,
  });
  let staging = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("sdf-staging"),
    size: out_bytes,
    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    mapped_at_creation: false,
  });

  let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("sdf-march-bg"),
    layout: &pipes.sdf_march.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: jobs_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: ops_buf.as_entire_binding() },
      wgpu::BindGroupEntry {
        binding: 3,
        resource: params_owned.as_ref().unwrap_or(&pipes.dummy_f32).as_entire_binding(),
      },
      wgpu::BindGroupEntry {
        binding: 4,
        resource: keep_owned.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding(),
      },
      wgpu::BindGroupEntry { binding: 5, resource: rays_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 6, resource: ray_jobs_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 7, resource: out_buf.as_entire_binding() },
    ],
  });

  let total_wg = (num_rays + 63) / 64;
  let wg_x = total_wg.min(32768);
  let wg_y = (total_wg + wg_x - 1) / wg_x;

  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-sdf-encoder"),
  });
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("sdf-march-batch"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.sdf_march);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(wg_x, wg_y, 1);
  }
  encoder.copy_buffer_to_buffer(&out_buf, 0, &staging, 0, out_bytes);
  queue.submit(Some(encoder.finish()));

  read_buffer::<f32>(device, &staging, (num_rays as usize) * 8)
}

pub fn run_density_grid_gpu(
  ctx: &GpuContext,
  ops: &[u32],
  params: &[f32],
  keep_bits: &[u32],
  uni: &DensityGridUniforms,
) -> Result<Vec<f32>, String> {
  let voxels = (uni.nx as usize) * (uni.ny as usize) * (uni.nz as usize);
  if voxels == 0 {
    return Ok(Vec::new());
  }
  let device = &ctx.device;
  let queue = &ctx.queue;
  let pipes = &ctx.sdf_pipes;

  let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("dg-ub"),
    contents: bytemuck::bytes_of(uni),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let ops_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("dg-ops"),
    contents: bytemuck::cast_slice(ops),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let params_owned = if !params.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("dg-params"),
      contents: bytemuck::cast_slice(params),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let keep_owned = if !keep_bits.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("dg-keep"),
      contents: bytemuck::cast_slice(keep_bits),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let out_bytes = (voxels * 4) as u64;
  let out_buf = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("dg-rho"),
    size: out_bytes,
    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    mapped_at_creation: false,
  });
  let staging = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("dg-staging"),
    size: out_bytes,
    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    mapped_at_creation: false,
  });

  // Note: eval_density_grid references:
  // binding 0: u_dg, binding 1: out_rho, binding 2: ops, binding 3: params, binding 4: keep_bits
  let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("dg-bg"),
    layout: &pipes.density_grid.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: out_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: ops_buf.as_entire_binding() },
      wgpu::BindGroupEntry {
        binding: 3,
        resource: params_owned.as_ref().unwrap_or(&pipes.dummy_f32).as_entire_binding(),
      },
      wgpu::BindGroupEntry {
        binding: 4,
        resource: keep_owned.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding(),
      },
    ],
  });

  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-dg-encoder"),
  });
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("eval-density-grid"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.density_grid);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups((uni.nx + 3) / 4, (uni.ny + 3) / 4, (uni.nz + 3) / 4);
  }
  encoder.copy_buffer_to_buffer(&out_buf, 0, &staging, 0, out_bytes);
  queue.submit(Some(encoder.finish()));

  read_buffer::<f32>(device, &staging, voxels)
}
