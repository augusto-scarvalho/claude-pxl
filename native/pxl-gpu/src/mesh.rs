use bytemuck::{Pod, Zeroable};
use std::sync::Mutex;
use wgpu::util::DeviceExt;

use crate::gpu::{read_buffer, GpuContext};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct ScaleUni {
  src_w: u32,
  src_h: u32,
  dst_w: u32,
  dst_h: u32,
  s: u32,
  has_emit: u32,
  has_norm: u32,
  _p0: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct RasterUni {
  w: u32,
  h: u32,
  x0: i32,
  y0: i32,
  tiles_x: u32,
  tiles_y: u32,
  want_sun_bounds: u32,
  has_prev_depth: u32,
  e1_x: f32,
  e1_y: f32,
  e1_z: f32,
  cam_off: f32,
  e2_x: f32,
  e2_y: f32,
  e2_z: f32,
  _p0: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct TriDesc {
  pub face_idx: u32,
  pub block: u32,
  pub tex_off: u32,
  pub tex_wh: u32,
  pub uv_flags: u32,
  pub xa: i32,
  pub xb: i32,
  pub ya: i32,
  pub yb: i32,
  pub su: f32,
  pub sv: f32,
  pub u0: f32,
  pub v0: f32,
  pub ax: f32,
  pub ay: f32,
  pub az: f32,
  pub bax: f32,
  pub bay: f32,
  pub bz: f32,
  pub inv_area: f32,
  pub dax: f32,
  pub day: f32,
  pub dz: f32,
  pub _p1: f32,
  pub az0: f32,
  pub az1: f32,
  pub az2: f32,
  pub bz0: f32,
  pub bz1: f32,
  pub bz2: f32,
  pub dz0: f32,
  pub dz1: f32,
  pub dz2: f32,
  pub _p2: f32,
  pub _p3: f32,
  pub _p4: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct LightUni {
  pub w: u32,
  pub h: u32,
  pub x0: i32,
  pub y0: i32,
  pub tiles_x: u32,
  pub tiles_y: u32,
  pub away: i32,
  pub has_lit: u32,
  pub has_sun_map: u32,
  pub has_veil: u32,
  pub sun_w: u32,
  pub sun_h: u32,
  pub sun_u0: f32,
  pub sun_v0: f32,
  pub sun_cell: f32,
  pub _p0: f32,
  pub e1_x: f32,
  pub e1_y: f32,
  pub e1_z: f32,
  pub _p1: f32,
  pub e2_x: f32,
  pub e2_y: f32,
  pub e2_z: f32,
  pub _p2: f32,
  pub sun_dir_x: f32,
  pub sun_dir_y: f32,
  pub sun_dir_z: f32,
  pub _p3: f32,
  pub sun_r: f32,
  pub sun_g: f32,
  pub sun_b: f32,
  pub _p4: f32,
  pub sky_r: f32,
  pub sky_g: f32,
  pub sky_b: f32,
  pub _p5: f32,
  pub cam_up_x: f32,
  pub cam_up_y: f32,
  pub cam_up_z: f32,
  pub _p6: f32,
  pub right_x: f32,
  pub right_y: f32,
  pub right_z: f32,
  pub _p7: f32,
  pub front_x: f32,
  pub front_y: f32,
  pub front_z: f32,
  pub _p8: f32,
  pub sun_who_off: u32,
  pub sun_vd_off: u32,
  pub sun_va_off: u32,
  pub lamps_off: u32,
  pub num_lamps: u32,
  pub num_emit_colors: u32,
  pub has_depth_test: u32,
  pub has_faces: u32,
  pub emit_colors: [[u32; 4]; 8],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct FaceDesc {
  pub nx: f32,
  pub ny: f32,
  pub nz: f32,
  pub light: f32,
  pub su: f32,
  pub sv: f32,
  pub u0: f32,
  pub v0: f32,
  pub tex_off: u32,
  pub tex_wh: u32,
  pub ramp_off: u32,
  pub ramp_len: u32,
  pub edge_col: u32,
  pub top_col: u32,
  pub mat_id: u32,
  pub block: u32,
  pub flags: u32,
  pub dither: f32,
  pub _p0: u32,
  pub _p1: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct ContactUni {
  w: u32,
  h: u32,
  num_shadows: u32,
  has_lit: u32,
  num_steps: u32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct ContactShadow {
  pub fx: f32,
  pub fz: f32,
  pub fu: f32,
  pub r: f32,
  pub xa: i32,
  pub xb: i32,
  pub ya: i32,
  pub yb: i32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct SpriteDesc {
  pub x0: i32,
  pub y0: i32,
  pub w: u32,
  pub h: u32,
  pub k_px: u32,
  pub rgba_off: u32,
  pub norm_off: u32,
  pub emit_off: u32,
  pub flags: u32,
  pub sprite_k: i32,
  pub opacity: f32,
  pub m_per_px: f32,
  pub px: f32,
  pub py: f32,
  pub d0: f32,
  pub dd: f32,
  pub at_x: f32,
  pub at_y: f32,
  pub at_z: f32,
  pub _p0: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct FinalizeUni {
  n: u32,
  has_faces: u32,
  has_prev_depth: u32,
  direct_depth: u32,
  cam_off: f32,
  pack_emit: u32,
  _p0: u32,
  _p1: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct SunRasterUni {
  sun_w: u32,
  sun_h: u32,
  tiles_x: u32,
  tiles_y: u32,
  sun_who_off: u32,
  sun_vd_off: u32,
  sun_va_off: u32,
  has_veil: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct SunTriDesc {
  pub who_id: i32,
  pub mode_flags: u32,
  pub tex_off: u32,
  pub tex_wh: u32,
  pub xa: i32,
  pub xb: i32,
  pub ya: i32,
  pub yb: i32,
  pub ax: f32,
  pub ay: f32,
  pub az: f32,
  pub bz: f32,
  pub dz: f32,
  pub d1x: f32,
  pub d1y: f32,
  pub d2x: f32,
  pub d2y: f32,
  pub veil: f32,
  pub su: f32,
  pub sv: f32,
  pub a_wx: f32,
  pub a_wy: f32,
  pub a_wz: f32,
  pub u0_f: f32,
  pub b_wx: f32,
  pub b_wy: f32,
  pub b_wz: f32,
  pub v0_f: f32,
  pub d_wx: f32,
  pub d_wy: f32,
  pub d_wz: f32,
  pub _p0: f32,
}

static NEXT_SUN_ID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);

struct MeshScratch {
  w: u32,
  h: u32,
  tiles_x: u32,
  tiles_y: u32,
  rgba: wgpu::Buffer,
  depth: wgpu::Buffer,
  prev_depth: wgpu::Buffer,
  final_depth: wgpu::Buffer,
  who: wgpu::Buffer,
  pos: wgpu::Buffer,
  emit_u32: wgpu::Buffer,
  emit_packed: wgpu::Buffer,
  tile_uv: wgpu::Buffer,
  sun_lamps: wgpu::Buffer,
  sun_lamps_cap: u64,
  sun_map_id: u32,
  sun_words: usize,
  staging_rgba: wgpu::Buffer,
  staging_depth: wgpu::Buffer,
  staging_emit: wgpu::Buffer,
  staging_uv: wgpu::Buffer,
}

pub struct MeshPipelines {
  scale_img: wgpu::ComputePipeline,
  raster_faces: wgpu::ComputePipeline,
  sun_raster: wgpu::ComputePipeline,
  shade_faces: wgpu::ComputePipeline,
  contact_shadows: wgpu::ComputePipeline,
  sprites: wgpu::ComputePipeline,
  finalize: wgpu::ComputePipeline,
  pack_emit: wgpu::ComputePipeline,
  dummy_u32: wgpu::Buffer,
  dummy_rw_u32_a: wgpu::Buffer,
  dummy_rw_u32_b: wgpu::Buffer,
  dummy_f32: wgpu::Buffer,
  scratch: Mutex<Option<MeshScratch>>,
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

impl MeshPipelines {
  pub fn new(device: &wgpu::Device, cache: Option<&wgpu::PipelineCache>) -> Self {
    let raster_mod = device.create_shader_module(wgpu::ShaderModuleDescriptor {
      label: Some("pxl-mesh-raster-wgsl"),
      source: wgpu::ShaderSource::Wgsl(include_str!("shaders/mesh_raster.wgsl").into()),
    });
    let shade_mod = device.create_shader_module(wgpu::ShaderModuleDescriptor {
      label: Some("pxl-mesh-shade-wgsl"),
      source: wgpu::ShaderSource::Wgsl(include_str!("shaders/mesh_shade.wgsl").into()),
    });
    let dummy_u32 = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mesh-dummy-u32"),
      contents: bytemuck::cast_slice(&[0u32; 20]),
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
    });
    let dummy_rw_u32_a = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mesh-dummy-rw-u32-a"),
      contents: bytemuck::cast_slice(&[0u32; 20]),
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
    });
    let dummy_rw_u32_b = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mesh-dummy-rw-u32-b"),
      contents: bytemuck::cast_slice(&[0u32; 20]),
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
    });
    let dummy_f32 = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mesh-dummy-f32"),
      contents: bytemuck::cast_slice(&[0f32; 36]),
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
    });
    Self {
      scale_img: make_pipe(device, &raster_mod, "scale_img", cache),
      raster_faces: make_pipe(device, &raster_mod, "mesh_raster_faces", cache),
      sun_raster: make_pipe(device, &raster_mod, "sun_raster", cache),
      shade_faces: make_pipe(device, &shade_mod, "mesh_shade_faces", cache),
      contact_shadows: make_pipe(device, &shade_mod, "mesh_contact_shadows", cache),
      sprites: make_pipe(device, &shade_mod, "mesh_sprites", cache),
      finalize: make_pipe(device, &shade_mod, "mesh_finalize", cache),
      pack_emit: make_pipe(device, &shade_mod, "pack_emit_bytes", cache),
      dummy_u32,
      dummy_rw_u32_a,
      dummy_rw_u32_b,
      dummy_f32,
      scratch: Mutex::new(None),
    }
  }
}

fn ensure_mesh_scratch(device: &wgpu::Device, slot: &mut Option<MeshScratch>, w: u32, h: u32) {
  let recreate = match slot {
    Some(s) => s.w != w || s.h != h,
    None => true,
  };
  if !recreate {
    return;
  }
  let n = (w as usize) * (h as usize);
  let u32_bytes = (n.max(1) * 4) as u64;
  let vec4_bytes = (n.max(1) * 16) as u64;
  let emit_packed_bytes = (((n + 3) / 4).max(1) * 4) as u64;
  let tiles_x = (w + 15) / 16;
  let tiles_y = (h + 15) / 16;
  let uv_bytes = ((tiles_x as usize) * (tiles_y as usize)).max(1) as u64 * 16;

  let mk_rw = |label: &str, size: u64| {
    device.create_buffer(&wgpu::BufferDescriptor {
      label: Some(label),
      size,
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC,
      mapped_at_creation: false,
    })
  };
  let mk_stage = |label: &str, size: u64| {
    device.create_buffer(&wgpu::BufferDescriptor {
      label: Some(label),
      size,
      usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
      mapped_at_creation: false,
    })
  };

  *slot = Some(MeshScratch {
    w,
    h,
    tiles_x,
    tiles_y,
    rgba: mk_rw("mesh-rgba", u32_bytes),
    depth: mk_rw("mesh-depth", u32_bytes),
    prev_depth: mk_rw("mesh-prev-depth", u32_bytes),
    final_depth: mk_rw("mesh-final-depth", u32_bytes),
    who: mk_rw("mesh-who", u32_bytes),
    pos: mk_rw("mesh-pos", vec4_bytes),
    emit_u32: mk_rw("mesh-emit-u32", u32_bytes),
    emit_packed: mk_rw("mesh-emit-packed", emit_packed_bytes),
    tile_uv: mk_rw("mesh-tile-uv", uv_bytes),
    sun_lamps: mk_rw("mesh-sun-lamps", 64),
    sun_lamps_cap: 64,
    sun_map_id: 0,
    sun_words: 0,
    staging_rgba: mk_stage("mesh-stage-rgba", u32_bytes),
    staging_depth: mk_stage("mesh-stage-depth", u32_bytes),
    staging_emit: mk_stage("mesh-stage-emit", emit_packed_bytes),
    staging_uv: mk_stage("mesh-stage-uv", uv_bytes),
  });
}

pub fn run_scale_img_gpu(
  ctx: &GpuContext,
  src_rgba: &[u32],
  dst_rgba: &mut [u32],
  src_w: u32,
  src_h: u32,
  s: u32,
  src_emit: Option<&[u8]>,
  mut dst_emit: Option<&mut [u8]>,
  src_norm: Option<&[i8]>,
  mut dst_norm: Option<&mut [i8]>,
) -> Result<(), String> {
  let dst_w = src_w * s;
  let dst_h = src_h * s;
  let src_n = (src_w as usize) * (src_h as usize);
  let dst_n = (dst_w as usize) * (dst_h as usize);
  if src_rgba.len() < src_n || dst_rgba.len() < dst_n {
    return Err("scale_img_gpu: buffer size mismatch".to_string());
  }
  let device = &ctx.device;
  let queue = &ctx.queue;
  let pipes = &ctx.mesh_pipes;

  let uni = ScaleUni {
    src_w,
    src_h,
    dst_w,
    dst_h,
    s,
    has_emit: if src_emit.is_some() && dst_emit.is_some() { 1 } else { 0 },
    has_norm: if src_norm.is_some() && dst_norm.is_some() { 1 } else { 0 },
    _p0: 0,
  };
  let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sc-ub"),
    contents: bytemuck::bytes_of(&uni),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let s_rgba_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("sc-src-rgba"),
    contents: bytemuck::cast_slice(&src_rgba[..src_n]),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let dst_bytes = (dst_n * 4) as u64;
  let d_rgba_buf = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("sc-dst-rgba"),
    size: dst_bytes,
    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    mapped_at_creation: false,
  });
  let stage_rgba = device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("sc-stage-rgba"),
    size: dst_bytes,
    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    mapped_at_creation: false,
  });

  let s_emit_buf = if let Some(se) = src_emit {
    let pad = (src_n + 3) & !3;
    let mut tmp = vec![0u8; pad.max(4)];
    tmp[..src_n].copy_from_slice(&se[..src_n]);
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sc-src-emit"),
      contents: &tmp,
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let d_emit_buf = if uni.has_emit != 0 {
    Some(device.create_buffer(&wgpu::BufferDescriptor {
      label: Some("sc-dst-emit"),
      size: dst_bytes,
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
      mapped_at_creation: false,
    }))
  } else {
    None
  };
  let stage_emit = if uni.has_emit != 0 {
    Some(device.create_buffer(&wgpu::BufferDescriptor {
      label: Some("sc-stage-emit"),
      size: dst_bytes,
      usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
      mapped_at_creation: false,
    }))
  } else {
    None
  };

  let s_norm_buf = if let Some(sn) = src_norm {
    let mut pk = vec![0u32; src_n.max(1)];
    for i in 0..src_n {
      let x = (sn[i * 3] as i32 + 128) as u32;
      let y = (sn[i * 3 + 1] as i32 + 128) as u32;
      let z = (sn[i * 3 + 2] as i32 + 128) as u32;
      pk[i] = x | (y << 8) | (z << 16);
    }
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("sc-src-norm"),
      contents: bytemuck::cast_slice(&pk),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let d_norm_buf = if uni.has_norm != 0 {
    Some(device.create_buffer(&wgpu::BufferDescriptor {
      label: Some("sc-dst-norm"),
      size: dst_bytes,
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
      mapped_at_creation: false,
    }))
  } else {
    None
  };
  let stage_norm = if uni.has_norm != 0 {
    Some(device.create_buffer(&wgpu::BufferDescriptor {
      label: Some("sc-stage-norm"),
      size: dst_bytes,
      usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
      mapped_at_creation: false,
    }))
  } else {
    None
  };

  let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("sc-bg"),
    layout: &pipes.scale_img.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: s_rgba_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: d_rgba_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: s_emit_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
      wgpu::BindGroupEntry { binding: 4, resource: d_emit_buf.as_ref().unwrap_or(&pipes.dummy_rw_u32_a).as_entire_binding() },
      wgpu::BindGroupEntry { binding: 5, resource: s_norm_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
      wgpu::BindGroupEntry { binding: 6, resource: d_norm_buf.as_ref().unwrap_or(&pipes.dummy_rw_u32_b).as_entire_binding() },
    ],
  });

  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-scale-encoder"),
  });
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("scale-img"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.scale_img);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups((dst_w + 15) / 16, (dst_h + 15) / 16, 1);
  }
  encoder.copy_buffer_to_buffer(&d_rgba_buf, 0, &stage_rgba, 0, dst_bytes);
  if let (Some(ref b), Some(ref st)) = (&d_emit_buf, &stage_emit) {
    encoder.copy_buffer_to_buffer(b, 0, st, 0, dst_bytes);
  }
  if let (Some(ref b), Some(ref st)) = (&d_norm_buf, &stage_norm) {
    encoder.copy_buffer_to_buffer(b, 0, st, 0, dst_bytes);
  }
  queue.submit(Some(encoder.finish()));

  let rgba_out = read_buffer::<u32>(device, &stage_rgba, dst_n)?;
  dst_rgba[..dst_n].copy_from_slice(&rgba_out);
  if let (Some(ref st), Some(ref mut de)) = (&stage_emit, &mut dst_emit) {
    let e_out = read_buffer::<u32>(device, st, dst_n)?;
    for i in 0..dst_n {
      de[i] = (e_out[i] & 255) as u8;
    }
  }
  if let (Some(ref st), Some(ref mut dn)) = (&stage_norm, &mut dst_norm) {
    let n_out = read_buffer::<u32>(device, st, dst_n)?;
    for i in 0..dst_n {
      let pk = n_out[i];
      dn[i * 3] = ((pk & 255) as i32 - 128) as i8;
      dn[i * 3 + 1] = (((pk >> 8) & 255) as i32 - 128) as i8;
      dn[i * 3 + 2] = (((pk >> 16) & 255) as i32 - 128) as i8;
    }
  }
  Ok(())
}

pub fn run_mesh_raster_gpu(
  ctx: &GpuContext,
  w: u32,
  h: u32,
  x0: i32,
  y0: i32,
  cam_off: f32,
  want_sun_bounds: bool,
  e1: [f32; 3],
  e2: [f32; 3],
  tris: &[TriDesc],
  tile_data: &[u32],
  tex_data: &[u32],
  prev_depth: Option<&[f32]>,
) -> Result<[f32; 4], String> {
  let n = (w as usize) * (h as usize);
  let device = &ctx.device;
  let queue = &ctx.queue;
  let pipes = &ctx.mesh_pipes;

  let mut guard = pipes.scratch.lock().map_err(|_| "mesh scratch poisoned".to_string())?;
  ensure_mesh_scratch(device, &mut guard, w, h);
  let sc = guard.as_ref().unwrap();

  let has_prev = if let Some(pd) = prev_depth {
    if pd.len() < n {
      return Err("mesh_raster_gpu: prev_depth too small".to_string());
    }
    queue.write_buffer(&sc.prev_depth, 0, bytemuck::cast_slice(&pd[..n]));
    1u32
  } else {
    0u32
  };

  let uni = RasterUni {
    w,
    h,
    x0,
    y0,
    tiles_x: sc.tiles_x,
    tiles_y: sc.tiles_y,
    want_sun_bounds: if want_sun_bounds { 1 } else { 0 },
    has_prev_depth: has_prev,
    e1_x: e1[0],
    e1_y: e1[1],
    e1_z: e1[2],
    cam_off,
    e2_x: e2[0],
    e2_y: e2[1],
    e2_z: e2[2],
    _p0: 0.0,
  };
  let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("mr-ub"),
    contents: bytemuck::bytes_of(&uni),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let tris_buf = if !tris.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mr-tris"),
      contents: bytemuck::cast_slice(tris),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let tile_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("mr-tiles"),
    contents: bytemuck::cast_slice(tile_data),
    usage: wgpu::BufferUsages::STORAGE,
  });
  let tex_buf = if !tex_data.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mr-tex"),
      contents: bytemuck::cast_slice(tex_data),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };

  let bg0 = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("mr-bg0"),
    layout: &pipes.raster_faces.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: tris_buf.as_ref().unwrap_or(&pipes.dummy_f32).as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: tile_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: tex_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
      wgpu::BindGroupEntry { binding: 4, resource: sc.prev_depth.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 5, resource: sc.depth.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 6, resource: sc.who.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 7, resource: sc.pos.as_entire_binding() },
    ],
  });
  let bg1 = device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("mr-bg1"),
    layout: &pipes.raster_faces.get_bind_group_layout(1),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: sc.tile_uv.as_entire_binding() },
    ],
  });

  let num_tiles = (sc.tiles_x as usize) * (sc.tiles_y as usize);
  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-mesh-raster-enc"),
  });
  {
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-raster-faces"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.raster_faces);
    pass.set_bind_group(0, &bg0, &[]);
    pass.set_bind_group(1, &bg1, &[]);
    pass.dispatch_workgroups(sc.tiles_x, sc.tiles_y, 1);
  }
  if want_sun_bounds {
    encoder.copy_buffer_to_buffer(&sc.tile_uv, 0, &sc.staging_uv, 0, (num_tiles * 16) as u64);
  }
  queue.submit(Some(encoder.finish()));

  if want_sun_bounds {
    let vals = read_buffer::<f32>(device, &sc.staging_uv, num_tiles * 4)?;
    let mut u0 = f32::INFINITY;
    let mut u1 = f32::NEG_INFINITY;
    let mut v0 = f32::INFINITY;
    let mut v1 = f32::NEG_INFINITY;
    for t in 0..num_tiles {
      let b = t * 4;
      let lu0 = vals[b];
      if lu0 < 1e29 {
        if lu0 < u0 { u0 = lu0; }
        if vals[b + 1] > u1 { u1 = vals[b + 1]; }
        if vals[b + 2] < v0 { v0 = vals[b + 2]; }
        if vals[b + 3] > v1 { v1 = vals[b + 3]; }
      }
    }
    Ok([u0, u1, v0, v1])
  } else {
    Ok([f32::INFINITY, f32::NEG_INFINITY, f32::INFINITY, f32::NEG_INFINITY])
  }
}

#[allow(clippy::too_many_arguments)]
pub fn run_mesh_finish_gpu(
  ctx: &GpuContext,
  rgba: &mut [u32],
  out_depth: Option<&mut [f32]>,
  mut out_emit: Option<&mut [u8]>,
  prev_depth: Option<&[f32]>,
  prev_emit: Option<&[u8]>,
  direct_depth: bool,
  cam_off: f32,
  light_uni: &LightUni,
  faces: &[FaceDesc],
  tex_ramps: &[u32],
  sun_lamps: &[u32],
  sun_tris: Option<&[SunTriDesc]>,
  sun_tiles: Option<&[u32]>,
  contact_shadows: &[ContactShadow],
  step_lut: &[u32],
  sprites: &[SpriteDesc],
  sprite_tiles: &[u32],
  sprite_atlas: &[u32],
  latch_for_post: bool,
) -> Result<(u32, u32), String> {
  let w = light_uni.w;
  let h = light_uni.h;
  let n = (w as usize) * (h as usize);
  if rgba.len() < n {
    return Err("mesh_finish_gpu: rgba buffer too small".to_string());
  }
  let device = &ctx.device;
  let queue = &ctx.queue;
  let pipes = &ctx.mesh_pipes;

  let mut guard = pipes.scratch.lock().map_err(|_| "mesh scratch poisoned".to_string())?;
  ensure_mesh_scratch(device, &mut guard, w, h);
  let sc = guard.as_mut().unwrap();

  // Upload current canvas rgba (sky/background behind mesh)
  queue.write_buffer(&sc.rgba, 0, bytemuck::cast_slice(&rgba[..n]));

  let has_prev_depth = if let Some(pd) = prev_depth {
    if pd.len() < n {
      return Err("mesh_finish_gpu: prev_depth too small".to_string());
    }
    queue.write_buffer(&sc.prev_depth, 0, bytemuck::cast_slice(&pd[..n]));
    if light_uni.has_faces == 0 {
      // No face raster pass ran: initialize working depth from prev_depth (directDepth) or +Infinity
      if direct_depth {
        queue.write_buffer(&sc.depth, 0, bytemuck::cast_slice(&pd[..n]));
      } else {
        let infs = vec![f32::INFINITY; n];
        queue.write_buffer(&sc.depth, 0, bytemuck::cast_slice(&infs));
      }
    }
    1u32
  } else {
    if light_uni.has_faces == 0 {
      let infs = vec![f32::INFINITY; n];
      queue.write_buffer(&sc.depth, 0, bytemuck::cast_slice(&infs));
    }
    0u32
  };

  let want_emit = out_emit.is_some();
  if let Some(pe) = prev_emit {
    let mut eu = vec![0u32; n];
    for i in 0..n.min(pe.len()) {
      eu[i] = pe[i] as u32;
    }
    queue.write_buffer(&sc.emit_u32, 0, bytemuck::cast_slice(&eu));
  }

  let light_ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("mf-light-ub"),
    contents: bytemuck::bytes_of(light_uni),
    usage: wgpu::BufferUsages::UNIFORM,
  });

  // Upload shared tex_ramps & sprite_atlas once (reused by sun_raster, shade_faces, and sprites)
  let tex_ramps_buf = if !tex_ramps.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-tex-ramps"),
      contents: bytemuck::cast_slice(tex_ramps),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };
  let sp_atlas_buf = if !sprite_atlas.is_empty() {
    Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-sp-atlas"),
      contents: bytemuck::cast_slice(sprite_atlas),
      usage: wgpu::BufferUsages::STORAGE,
    }))
  } else {
    None
  };

  // Ensure persistent VRAM `sc.sun_lamps` holds either GPU-rasterized SunMap + lamps, or CPU-uploaded sun_lamps
  let gpu_sun = sun_tris.is_some() && sun_tiles.is_some() && light_uni.has_sun_map != 0;
  let need_sun_words = if gpu_sun {
    (light_uni.lamps_off as usize) + (light_uni.num_lamps as usize) * 8
  } else {
    sun_lamps.len()
  };
  let need_sun_bytes = (need_sun_words.max(4) * 4) as u64;
  if sc.sun_lamps_cap < need_sun_bytes {
    let cap = need_sun_bytes.next_power_of_two().max(64);
    sc.sun_lamps = device.create_buffer(&wgpu::BufferDescriptor {
      label: Some("mesh-sun-lamps"),
      size: cap,
      usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC,
      mapped_at_creation: false,
    });
    sc.sun_lamps_cap = cap;
  }
  let sun_map_id = if gpu_sun {
    // `sun_lamps` here carries ONLY the packed lamps slice (8 u32s per lamp)
    if !sun_lamps.is_empty() {
      queue.write_buffer(
        &sc.sun_lamps,
        (light_uni.lamps_off as u64) * 4,
        bytemuck::cast_slice(sun_lamps),
      );
    }
    let id = NEXT_SUN_ID.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    sc.sun_map_id = id;
    sc.sun_words = light_uni.lamps_off as usize;
    id
  } else {
    if !sun_lamps.is_empty() {
      queue.write_buffer(&sc.sun_lamps, 0, bytemuck::cast_slice(sun_lamps));
    }
    sc.sun_map_id = 0;
    sc.sun_words = 0;
    0
  };

  let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("pxl-mesh-finish-enc"),
  });

  if prev_emit.is_none() && (want_emit || !sprites.is_empty()) {
    encoder.clear_buffer(&sc.emit_u32, 0, None);
  }

  // Pass 0: Optional GPU SunMap rasterization directly into `sc.sun_lamps` VRAM buffer
  let sr_ub;
  let sr_tris_buf;
  let sr_tiles_buf;
  if gpu_sun {
    let st_tris = sun_tris.unwrap();
    let st_tiles = sun_tiles.unwrap();
    let sun_tx = (light_uni.sun_w + 15) / 16;
    let sun_ty = (light_uni.sun_h + 15) / 16;
    let sru = SunRasterUni {
      sun_w: light_uni.sun_w,
      sun_h: light_uni.sun_h,
      tiles_x: sun_tx,
      tiles_y: sun_ty,
      sun_who_off: light_uni.sun_who_off,
      sun_vd_off: light_uni.sun_vd_off,
      sun_va_off: light_uni.sun_va_off,
      has_veil: light_uni.has_veil,
    };
    sr_ub = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-sr-ub"),
      contents: bytemuck::bytes_of(&sru),
      usage: wgpu::BufferUsages::UNIFORM,
    }));
    sr_tris_buf = if !st_tris.is_empty() {
      Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("mf-sr-tris"),
        contents: bytemuck::cast_slice(st_tris),
        usage: wgpu::BufferUsages::STORAGE,
      }))
    } else {
      None
    };
    sr_tiles_buf = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-sr-tiles"),
      contents: bytemuck::cast_slice(st_tiles),
      usage: wgpu::BufferUsages::STORAGE,
    }));
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-sr-bg"),
      layout: &pipes.sun_raster.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: sr_ub.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sr_tris_buf.as_ref().unwrap_or(&pipes.dummy_f32).as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sr_tiles_buf.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: tex_ramps_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sp_atlas_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: sc.sun_lamps.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-sun-raster"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.sun_raster);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(sun_tx, sun_ty, 1);
  }

  let gx = (w + 15) / 16;
  let gy = (h + 15) / 16;

  // Pass 1: Shade faces
  let faces_buf;
  if light_uni.has_faces != 0 && !faces.is_empty() {
    faces_buf = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-faces"),
      contents: bytemuck::cast_slice(faces),
      usage: wgpu::BufferUsages::STORAGE,
    }));
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-shade-bg"),
      layout: &pipes.shade_faces.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: light_ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.rgba.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.depth.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.who.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sc.pos.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: faces_buf.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 6, resource: tex_ramps_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
        wgpu::BindGroupEntry { binding: 7, resource: sc.sun_lamps.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-shade-faces"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.shade_faces);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(gx, gy, 1);
  }

  // Pass 2: Contact shadows on faces
  let cs_ub;
  let cs_buf;
  let cs_step_buf;
  if light_uni.has_faces != 0 && !contact_shadows.is_empty() {
    let cu = ContactUni {
      w,
      h,
      num_shadows: contact_shadows.len() as u32,
      has_lit: light_uni.has_lit,
      num_steps: (step_lut.len() / 3) as u32,
      _p0: 0,
      _p1: 0,
      _p2: 0,
    };
    cs_ub = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-cs-ub"),
      contents: bytemuck::bytes_of(&cu),
      usage: wgpu::BufferUsages::UNIFORM,
    }));
    cs_buf = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-cs-buf"),
      contents: bytemuck::cast_slice(contact_shadows),
      usage: wgpu::BufferUsages::STORAGE,
    }));
    cs_step_buf = if !step_lut.is_empty() {
      Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("mf-cs-step"),
        contents: bytemuck::cast_slice(step_lut),
        usage: wgpu::BufferUsages::STORAGE,
      }))
    } else {
      None
    };
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-cs-bg"),
      layout: &pipes.contact_shadows.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: cs_ub.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.rgba.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.who.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.pos.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: cs_buf.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: cs_step_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-contact-shadows"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.contact_shadows);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(gx, gy, 1);
  }

  // Pass 3: 16x16 tile-binned 3D billboard sprites
  let sp_descs_buf;
  let sp_tiles_buf;
  if !sprites.is_empty() {
    sp_descs_buf = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-sp-descs"),
      contents: bytemuck::cast_slice(sprites),
      usage: wgpu::BufferUsages::STORAGE,
    }));
    sp_tiles_buf = Some(device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
      label: Some("mf-sp-tiles"),
      contents: bytemuck::cast_slice(sprite_tiles),
      usage: wgpu::BufferUsages::STORAGE,
    }));
    let bg0 = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-sp-bg0"),
      layout: &pipes.sprites.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: light_ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.rgba.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.depth.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.who.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sc.emit_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: sp_descs_buf.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 6, resource: sp_tiles_buf.as_ref().unwrap().as_entire_binding() },
        wgpu::BindGroupEntry { binding: 7, resource: sp_atlas_buf.as_ref().unwrap_or(&pipes.dummy_u32).as_entire_binding() },
      ],
    });
    let bg1 = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-sp-bg1"),
      layout: &pipes.sprites.get_bind_group_layout(1),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: sc.sun_lamps.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-sprites"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.sprites);
    pass.set_bind_group(0, &bg0, &[]);
    pass.set_bind_group(1, &bg1, &[]);
    pass.dispatch_workgroups(sc.tiles_x, sc.tiles_y, 1);
  }

  // Pass 4: Finalize depth + optional pack emit bytes
  let fin_u = FinalizeUni {
    n: n as u32,
    has_faces: light_uni.has_faces,
    has_prev_depth,
    direct_depth: if direct_depth { 1 } else { 0 },
    cam_off,
    pack_emit: if want_emit { 1 } else { 0 },
    _p0: 0,
    _p1: 0,
  };
  let fin_ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
    label: Some("mf-fin-ub"),
    contents: bytemuck::bytes_of(&fin_u),
    usage: wgpu::BufferUsages::UNIFORM,
  });
  let total_wg = ((n as u32) + 255) / 256;
  let wg_x = total_wg.min(32768);
  let wg_y = (total_wg + wg_x - 1) / wg_x;

  if out_depth.is_some() || latch_for_post {
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-fin-bg"),
      layout: &pipes.finalize.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: fin_ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: sc.depth.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: sc.who.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: sc.prev_depth.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: sc.final_depth.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-finalize"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.finalize);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(wg_x, wg_y, 1);
  }

  let emit_words = (n + 3) / 4;
  if want_emit {
    let e_wg = ((emit_words as u32) + 255) / 256;
    let ex = e_wg.min(32768);
    let ey = (e_wg + ex - 1) / ex;
    let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("mf-emit-bg"),
      layout: &pipes.pack_emit.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: fin_ub.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: sc.emit_u32.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 6, resource: sc.emit_packed.as_entire_binding() },
      ],
    });
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("mesh-pack-emit"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&pipes.pack_emit);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(ex, ey, 1);
  }

  // Latch VRAM-resident rgba + depth + emit directly into PostScratch for zero-upload mesh -> post chaining
  let resident_id = if latch_for_post {
    ctx.post_pipes.latch_from_mesh(
      device,
      &mut encoder,
      w,
      h,
      &sc.rgba,
      &sc.final_depth,
      if want_emit { Some(&sc.emit_packed) } else { None },
    )?
  } else {
    0
  };

  let u32_bytes = (n * 4) as u64;
  encoder.copy_buffer_to_buffer(&sc.rgba, 0, &sc.staging_rgba, 0, u32_bytes);
  if out_depth.is_some() {
    encoder.copy_buffer_to_buffer(&sc.final_depth, 0, &sc.staging_depth, 0, u32_bytes);
  }
  if want_emit {
    encoder.copy_buffer_to_buffer(&sc.emit_packed, 0, &sc.staging_emit, 0, (emit_words * 4) as u64);
  }

  queue.submit(Some(encoder.finish()));

  let rgba_out = read_buffer::<u32>(device, &sc.staging_rgba, n)?;
  rgba[..n].copy_from_slice(&rgba_out);

  if let Some(od) = out_depth {
    let d_out = read_buffer::<f32>(device, &sc.staging_depth, n)?;
    od[..n].copy_from_slice(&d_out);
  }
  if let Some(ref mut oe) = out_emit {
    let e_words = read_buffer::<u32>(device, &sc.staging_emit, emit_words)?;
    let e_bytes: &[u8] = bytemuck::cast_slice(&e_words);
    oe[..n].copy_from_slice(&e_bytes[..n]);
  }

  Ok((resident_id, sun_map_id))
}

/// Lazily hydrate a GPU-resident SunMap back to CPU if a downstream surface()/volume() queries it.
pub fn read_sun_map_gpu(ctx: &GpuContext, expected_id: u32, out_u32: &mut [u32]) -> Result<bool, String> {
  if expected_id == 0 {
    return Ok(false);
  }
  let guard = ctx
    .mesh_pipes
    .scratch
    .lock()
    .map_err(|_| "mesh scratch poisoned".to_string())?;
  let Some(sc) = guard.as_ref() else {
    return Ok(false);
  };
  if sc.sun_map_id != expected_id || sc.sun_words == 0 || out_u32.len() < sc.sun_words {
    return Ok(false);
  }
  let bytes = (sc.sun_words * 4) as u64;
  let stg = ctx.device.create_buffer(&wgpu::BufferDescriptor {
    label: Some("mesh-sun-readback"),
    size: bytes,
    usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    mapped_at_creation: false,
  });
  let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("mesh-sun-readback-enc"),
  });
  enc.copy_buffer_to_buffer(&sc.sun_lamps, 0, &stg, 0, bytes);
  ctx.queue.submit(Some(enc.finish()));
  let data: Vec<u32> = read_buffer(&ctx.device, &stg, sc.sun_words)?;
  out_u32[..sc.sun_words].copy_from_slice(&data);
  Ok(true)
}
