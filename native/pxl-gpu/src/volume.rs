use bytemuck::{Pod, Zeroable};
use wgpu::util::DeviceExt;

use crate::gpu::{read_buffer, GpuContext};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct VolParams {
  nx: u32,
  ny: u32,
  nz: u32,
  num_rays: u32,
  lo_x: f32,
  lo_y: f32,
  lo_z: f32,
  sl: f32,
  hi_x: f32,
  hi_y: f32,
  hi_z: f32,
  dt: f32,
  st_x: f32,
  st_y: f32,
  st_z: f32,
  thick: f32,
  lx: f32,
  ly: f32,
  lz: f32,
  own: f32,
  amb: f32,
  strength: f32,
  ramp_len: u32,
  has_emit: u32,
}

pub struct VolumeConfig {
  pub nx: u32,
  pub ny: u32,
  pub nz: u32,
  pub lo: [f32; 3],
  pub hi: [f32; 3],
  pub light: [f32; 3],
  pub thick: f32,
  pub own: f32,
  pub amb: f32,
  pub strength: f32,
  pub ramp_len: u32,
  pub has_emit: bool,
}

pub struct VolumePipelines {
  vol_lit: wgpu::ComputePipeline,
  vol_march: wgpu::ComputePipeline,
}

impl VolumePipelines {
  pub fn new(device: &wgpu::Device, cache: Option<&wgpu::PipelineCache>) -> Self {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
      label: Some("pxl-volume-wgsl"),
      source: wgpu::ShaderSource::Wgsl(include_str!("shaders/volume.wgsl").into()),
    });
    let vol_lit = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
      label: Some("vol_lit"),
      layout: None,
      module: &module,
      entry_point: Some("vol_lit"),
      compilation_options: wgpu::PipelineCompilationOptions::default(),
      cache,
    });
    let vol_march = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
      label: Some("vol_march"),
      layout: None,
      module: &module,
      entry_point: Some("vol_march"),
      compilation_options: wgpu::PipelineCompilationOptions::default(),
      cache,
    });
    Self { vol_lit, vol_march }
  }
}

/// Runs Pass 1 (3D self-shadow `lit`) and Pass 2 (ray integration) on GPU.
/// Returns `4 * num_rays` floats: `[alpha, tone, glow, 0]` per ray.
pub fn run_volume_gpu(
  ctx: &GpuContext,
  rho: &[f32],
  rays: &[f32],
  cfg: &VolumeConfig,
) -> Result<Vec<f32>, String> {
  let voxels = (cfg.nx as usize) * (cfg.ny as usize) * (cfg.nz as usize);
  if rho.len() < voxels {
    return Err(format!("volume rho length {} < {}x{}x{}", rho.len(), cfg.nx, cfg.ny, cfg.nz));
  }
  if rays.len() % 8 != 0 {
    return Err("volume rays length must be a multiple of 8".to_string());
  }
  let num_rays = (rays.len() / 8) as u32;
  if num_rays == 0 {
    return Ok(Vec::new());
  }

  let st_x = (cfg.hi[0] - cfg.lo[0]).max(1e-6) / ((cfg.nx - 1).max(1) as f32);
  let st_y = (cfg.hi[1] - cfg.lo[1]).max(1e-6) / ((cfg.ny - 1).max(1) as f32);
  let st_z = (cfg.hi[2] - cfg.lo[2]).max(1e-6) / ((cfg.nz - 1).max(1) as f32);
  let sl = st_x.min(st_y).min(st_z);
  let dt = sl * 0.5;

  let params = VolParams {
    nx: cfg.nx,
    ny: cfg.ny,
    nz: cfg.nz,
    num_rays,
    lo_x: cfg.lo[0],
    lo_y: cfg.lo[1],
    lo_z: cfg.lo[2],
    sl,
    hi_x: cfg.hi[0],
    hi_y: cfg.hi[1],
    hi_z: cfg.hi[2],
    dt,
    st_x,
    st_y,
    st_z,
    thick: cfg.thick,
    lx: cfg.light[0],
    ly: cfg.light[1],
    lz: cfg.light[2],
    own: cfg.own,
    amb: cfg.amb,
    strength: cfg.strength,
    ramp_len: cfg.ramp_len.max(1),
    has_emit: if cfg.has_emit { 1 } else { 0 },
  };

  let device = &ctx.device;
  let queue = &ctx.queue;
  let pipes = &ctx.vol_pipes;

  let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("vol-ub"),
    contents: bytemuck::bytes_of(&params),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let rho_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("vol-rho"),
    contents: bytemuck::cast_slice(&rho[..voxels]),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let lit_buf = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("vol-lit"),
    size: (voxels * 4) as u64,
    usage: wgpu::BufferUsages::STORAGE,
    mapped_at_creation: false,
  });
  let rays_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("vol-rays"),
    contents: bytemuck::cast_slice(rays),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let out_bytes = (num_rays as u64) * 16;
  let out_buf = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("vol-out"),
    size: out_bytes,
    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    mapped_at_creation: false,
  });
  let staging = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("vol-staging"),
    size: out_bytes,
    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    mapped_at_creation: false,
  });

  let bg_lit = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("vol-lit-bg"),
    layout: &pipes.vol_lit.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: rho_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: lit_buf.as_entire_binding() },
    ],
  });
  let bg_march = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("vol-march-bg"),
    layout: &pipes.vol_march.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: rho_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: lit_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: rays_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 4, resource: out_buf.as_entire_binding() },
    ],
  });

  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-vol-encoder"),
  });
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("vol-lit"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.vol_lit);
    pass.set_bind_group(0, &bg_lit, &[]);
    pass.dispatch_workgroups((cfg.nx + 3) / 4, (cfg.ny + 3) / 4, (cfg.nz + 3) / 4);
  }
  {
    let total_wg = (num_rays + 63) / 64;
    let wg_x = total_wg.min(32768);
    let wg_y = (total_wg + wg_x - 1) / wg_x;
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("vol-march"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.vol_march);
    pass.set_bind_group(0, &bg_march, &[]);
    pass.dispatch_workgroups(wg_x, wg_y, 1);
  }
  encoder.copy_buffer_to_buffer(&out_buf, 0, &staging, 0, out_bytes);
  queue.submit(Some(encoder.finish()));

  read_buffer::<f32>(device, &staging, (num_rays as usize) * 4)
}
