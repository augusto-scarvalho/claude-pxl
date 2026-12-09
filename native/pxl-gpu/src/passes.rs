use bytemuck::{Pod, Zeroable};
use std::sync::Mutex;

use crate::gpu::{read_buffer, GpuContext};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct LightParams {
  pub w: u32,
  pub h: u32,
  pub gw: u32,
  pub gh: u32,
  pub cell: u32,
  pub smooth_on: u32,
  pub has_norm: u32,
  pub has_unlit: u32,
  pub num_sources: u32,
  pub num_emit: u32,
  pub unlit_word_off: u32,
  pub _p0: u32,
  pub relief: f32,
  pub amb_r: f32,
  pub amb_g: f32,
  pub amb_b: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct LightSourceDesc {
  pub pos_kind: [f32; 4],
  pub rgb_pad: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct GlowParams {
  pub w: u32,
  pub h: u32,
  pub gw: u32,
  pub gh: u32,
  pub k_pix: u32,
  pub r_int: u32,
  pub tw: u32,
  pub th: u32,
  pub bands: u32,
  pub single_color: u32,
  pub num_skip: u32,
  pub _p0: u32,
  pub r_f: f32,
  pub strength: f32,
  pub tr: f32,
  pub tg: f32,
  pub tb: f32,
  pub _p1: f32,
  pub _p2: f32,
  pub _p3: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct SplatParams {
  pub gw: u32,
  pub gh: u32,
  pub tiles_x: u32,
  pub tiles_y: u32,
  pub num_mats: u32,
  pub use_sh: u32,
  pub has_behind: u32,
  pub hard_disc: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub struct SplatDesc {
  pub pos_dep_a0: [f32; 4],
  pub conic_tone: [f32; 4],
  pub sh_mat: [f32; 4],
  pub bbox: [i32; 4],
}

struct ScratchBuf {
  buf: wgpu::Buffer,
  cap: u64,
}

#[derive(Default)]
struct PassesScratch {
  uni: Option<ScratchBuf>,
  // Reusable dynamic storage buffers
  in_a: Option<ScratchBuf>,
  in_b: Option<ScratchBuf>,
  in_c: Option<ScratchBuf>,
  in_d: Option<ScratchBuf>,
  in_e: Option<ScratchBuf>,
  out_a: Option<ScratchBuf>,
  out_b: Option<ScratchBuf>,
  out_c: Option<ScratchBuf>,
  stg_a: Option<ScratchBuf>,
  stg_b: Option<ScratchBuf>,
}

static SCRATCH: Mutex<Option<PassesScratch>> = Mutex::new(None);

pub struct PassesPipelines {
  pub lighting_shade: wgpu::ComputePipeline,
  pub glow_gather: wgpu::ComputePipeline,
  pub glow_composite: wgpu::ComputePipeline,
  pub splats_raster: wgpu::ComputePipeline,
  pub gif_kmeans_assign: wgpu::ComputePipeline,
  pub gif_index_frame: wgpu::ComputePipeline,
}

impl PassesPipelines {
  pub fn new(device: &wgpu::Device, cache: Option<&wgpu::PipelineCache>) -> Self {
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
      label: Some("pxl-passes-wgsl"),
      source: wgpu::ShaderSource::Wgsl(include_str!("shaders/passes.wgsl").into()),
    });
    let make = |entry: &str| {
      device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(entry),
        layout: None,
        module: &shader,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache,
      })
    };
    Self {
      lighting_shade: make("lighting_shade"),
      glow_gather: make("glow_gather"),
      glow_composite: make("glow_composite"),
      splats_raster: make("splats_raster"),
      gif_kmeans_assign: make("gif_kmeans_assign"),
      gif_index_frame: make("gif_index_frame"),
    }
  }
}

pub fn reset_scratch() {
  if let Ok(mut guard) = SCRATCH.lock() {
    *guard = None;
  }
}

fn ensure_buf<'a>(
  slot: &'a mut Option<ScratchBuf>,
  device: &wgpu::Device,
  min_bytes: u64,
  usage: wgpu::BufferUsages,
  label: &str,
) -> &'a wgpu::Buffer {
  let need = min_bytes.max(16).next_multiple_of(16);
  let realloc = slot.as_ref().is_none_or(|b| b.cap < need);
  if realloc {
    let cap = need.next_power_of_two().max(256);
    let buf = device.create_buffer(&wgpu::BufferDescriptor {
      label: Some(label),
      size: cap,
      usage,
      mapped_at_creation: false,
    });
    *slot = Some(ScratchBuf { buf, cap });
  }
  &slot.as_ref().unwrap().buf
}

fn pad_u8_to_u32_bytes(src: &[u8]) -> Vec<u8> {
  if src.is_empty() {
    return vec![0u8; 4];
  }
  let aligned = src.len().next_multiple_of(4);
  let mut v = vec![0u8; aligned];
  v[..src.len()].copy_from_slice(src);
  v
}

// ---------------------------------------------------------------------------
// 1. Lighting pass
// ---------------------------------------------------------------------------

#[allow(clippy::too_many_arguments)]
pub fn run_lighting_gpu(
  ctx: &GpuContext,
  img_data: &[u32],
  out_data: &mut [u32],
  map_data: &mut [u32],
  fields: &[f32],
  sources: &[LightSourceDesc],
  norm_i8: Option<&[i8]>,
  emit_colors: &[u32],
  unlit_u8: Option<&[u8]>,
  w: u32,
  h: u32,
  gw: u32,
  gh: u32,
  cell: u32,
  smooth_on: bool,
  relief: f32,
  amb: [f32; 3],
) -> Result<(), String> {
  let npix = (w as usize) * (h as usize);
  if img_data.len() != npix || out_data.len() != npix || map_data.len() != npix {
    return Err("lighting: buffer length mismatch".to_string());
  }

  // Pack aux_u32: [emit_colors..., padded unlit bytes...]
  let unlit_word_off = emit_colors.len() as u32;
  let unlit_words = unlit_u8.map_or(0, |u| u.len().div_ceil(4));
  let mut aux_u32 = vec![0u32; (emit_colors.len() + unlit_words).max(1)];
  for (i, &c) in emit_colors.iter().enumerate() {
    aux_u32[i] = c;
  }
  if let Some(u) = unlit_u8 {
    let dst_bytes: &mut [u8] = bytemuck::cast_slice_mut(&mut aux_u32[emit_colors.len()..]);
    dst_bytes[..u.len()].copy_from_slice(u);
  }

  let norm_bytes = match norm_i8 {
    Some(n) => {
      let raw: &[u8] = bytemuck::cast_slice(n);
      pad_u8_to_u32_bytes(raw)
    }
    None => vec![0u8; 4],
  };

  let params = LightParams {
    w,
    h,
    gw,
    gh,
    cell,
    smooth_on: u32::from(smooth_on),
    has_norm: u32::from(norm_i8.is_some()),
    has_unlit: u32::from(unlit_u8.is_some()),
    num_sources: sources.len() as u32,
    num_emit: emit_colors.len() as u32,
    unlit_word_off,
    _p0: 0,
    relief,
    amb_r: amb[0],
    amb_g: amb[1],
    amb_b: amb[2],
  };

  let mut guard = SCRATCH.lock().map_err(|_| "passes scratch poisoned".to_string())?;
  let sc = guard.get_or_insert_with(PassesScratch::default);

  let rw = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC;
  let ro = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST;
  let stg = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;

  let uni_buf = ensure_buf(
    &mut sc.uni,
    &ctx.device,
    std::mem::size_of::<LightParams>() as u64,
    wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
    "passes-uni",
  );
  let pix_bytes = (npix * 4) as u64;
  let img_buf = ensure_buf(&mut sc.in_a, &ctx.device, pix_bytes, ro, "light-img");
  let fields_bytes = (fields.len().max(1) * 4) as u64;
  let fields_buf = ensure_buf(&mut sc.in_b, &ctx.device, fields_bytes, ro, "light-fields");
  let src_bytes = (sources.len().max(1) * std::mem::size_of::<LightSourceDesc>()) as u64;
  let src_buf = ensure_buf(&mut sc.in_c, &ctx.device, src_bytes, ro, "light-sources");
  let norm_buf = ensure_buf(&mut sc.in_d, &ctx.device, norm_bytes.len() as u64, ro, "light-norm");
  let aux_buf = ensure_buf(&mut sc.in_e, &ctx.device, (aux_u32.len() * 4) as u64, ro, "light-aux");
  let out_buf = ensure_buf(&mut sc.out_a, &ctx.device, pix_bytes, rw, "light-out");
  let map_buf = ensure_buf(&mut sc.out_b, &ctx.device, pix_bytes, rw, "light-map");
  let stg_out = ensure_buf(&mut sc.stg_a, &ctx.device, pix_bytes, stg, "light-stg-out");
  let stg_map = ensure_buf(&mut sc.stg_b, &ctx.device, pix_bytes, stg, "light-stg-map");

  ctx.queue.write_buffer(uni_buf, 0, bytemuck::bytes_of(&params));
  ctx.queue.write_buffer(img_buf, 0, bytemuck::cast_slice(img_data));
  if !fields.is_empty() {
    ctx.queue.write_buffer(fields_buf, 0, bytemuck::cast_slice(fields));
  }
  if !sources.is_empty() {
    ctx.queue.write_buffer(src_buf, 0, bytemuck::cast_slice(sources));
  }
  ctx.queue.write_buffer(norm_buf, 0, &norm_bytes);
  ctx.queue.write_buffer(aux_buf, 0, bytemuck::cast_slice(&aux_u32));

  let bg = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("light-bg"),
    layout: &ctx.passes_pipes.lighting_shade.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: uni_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: img_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: fields_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: src_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 4, resource: norm_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 5, resource: aux_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 6, resource: out_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 7, resource: map_buf.as_entire_binding() },
    ],
  });

  let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("light-enc"),
  });
  {
    let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("light-pass"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&ctx.passes_pipes.lighting_shade);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(w.div_ceil(16), h.div_ceil(16), 1);
  }
  enc.copy_buffer_to_buffer(out_buf, 0, stg_out, 0, pix_bytes);
  enc.copy_buffer_to_buffer(map_buf, 0, stg_map, 0, pix_bytes);
  ctx.queue.submit(Some(enc.finish()));

  let res_out: Vec<u32> = read_buffer(&ctx.device, stg_out, npix)?;
  let res_map: Vec<u32> = read_buffer(&ctx.device, stg_map, npix)?;
  out_data.copy_from_slice(&res_out);
  map_data.copy_from_slice(&res_map);
  Ok(())
}

// ---------------------------------------------------------------------------
// 2. Glow pass (gather + optional composite)
// ---------------------------------------------------------------------------

#[allow(clippy::too_many_arguments)]
pub fn run_glow_gpu(
  ctx: &GpuContext,
  cell_src: &[u32],
  tile_has: &[u32],
  img_data: Option<&[u32]>,
  keyed_data: Option<&[u32]>,
  skip_colors: &[u32],
  out_rgba: Option<&mut [u32]>,
  out_weight: Option<&mut [f32]>,
  params: &GlowParams,
) -> Result<(), String> {
  let n_cells = (params.gw as usize) * (params.gh as usize);
  if cell_src.len() != n_cells {
    return Err("glow: cellSrc length mismatch".to_string());
  }
  let do_composite = out_rgba.is_some();

  let mut guard = SCRATCH.lock().map_err(|_| "passes scratch poisoned".to_string())?;
  let sc = guard.get_or_insert_with(PassesScratch::default);

  let rw = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC;
  let ro = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST;
  let stg = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;

  let uni_buf = ensure_buf(
    &mut sc.uni,
    &ctx.device,
    std::mem::size_of::<GlowParams>() as u64,
    wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
    "passes-uni",
  );
  let cell_buf = ensure_buf(&mut sc.in_a, &ctx.device, (n_cells * 4) as u64, ro, "glow-cell-src");
  let tile_buf = ensure_buf(&mut sc.in_b, &ctx.device, (tile_has.len().max(1) * 4) as u64, ro, "glow-tile-has");
  let wt_bytes = (n_cells * 4) as u64;
  let rgb_bytes = if params.single_color != 0 { 16 } else { (n_cells * 3 * 4) as u64 };
  let wt_buf = ensure_buf(&mut sc.out_a, &ctx.device, wt_bytes, rw, "glow-weight");
  let rgb_buf = ensure_buf(&mut sc.out_b, &ctx.device, rgb_bytes, rw, "glow-rgb");

  ctx.queue.write_buffer(uni_buf, 0, bytemuck::bytes_of(params));
  ctx.queue.write_buffer(cell_buf, 0, bytemuck::cast_slice(cell_src));
  if !tile_has.is_empty() {
    ctx.queue.write_buffer(tile_buf, 0, bytemuck::cast_slice(tile_has));
  }

  let bg_gather = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("glow-gather-bg"),
    layout: &ctx.passes_pipes.glow_gather.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: uni_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: cell_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: tile_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: wt_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 4, resource: rgb_buf.as_entire_binding() },
    ],
  });

  if do_composite {
    let img = img_data.ok_or_else(|| "glow: imgData required for composite".to_string())?;
    let out = out_rgba.unwrap();
    let npix = (params.w as usize) * (params.h as usize);
    if img.len() != npix || out.len() != npix {
      return Err("glow: img/out length mismatch".to_string());
    }
    let pix_bytes = (npix * 4) as u64;
    let img_buf = ensure_buf(&mut sc.in_c, &ctx.device, pix_bytes, ro, "glow-img");
    ctx.queue.write_buffer(img_buf, 0, bytemuck::cast_slice(img));

    let same_keyed = keyed_data.is_none();
    let keyed_buf = if let Some(kd) = keyed_data {
      if kd.len() != npix {
        return Err("glow: keyed length mismatch".to_string());
      }
      let kb = ensure_buf(&mut sc.in_d, &ctx.device, pix_bytes, ro, "glow-keyed");
      ctx.queue.write_buffer(kb, 0, bytemuck::cast_slice(kd));
      kb
    } else {
      img_buf
    };
    let _ = same_keyed;

    let skip_padded: &[u32] = if skip_colors.is_empty() { &[0u32] } else { skip_colors };
    let skip_buf = ensure_buf(&mut sc.in_e, &ctx.device, (skip_padded.len() * 4) as u64, ro, "glow-skip");
    ctx.queue.write_buffer(skip_buf, 0, bytemuck::cast_slice(skip_padded));

    let comp_buf = ensure_buf(&mut sc.out_c, &ctx.device, pix_bytes, rw, "glow-comp-out");
    let stg_out = ensure_buf(&mut sc.stg_a, &ctx.device, pix_bytes, stg, "glow-stg-out");

    let bg_comp = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
      label: Some("glow-comp-bg"),
      layout: &ctx.passes_pipes.glow_composite.get_bind_group_layout(0),
      entries: &[
        wgpu::BindGroupEntry { binding: 0, resource: uni_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 1, resource: img_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 2, resource: keyed_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 3, resource: skip_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 4, resource: wt_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 5, resource: rgb_buf.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 6, resource: comp_buf.as_entire_binding() },
      ],
    });

    let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
      label: Some("glow-enc"),
    });
    {
      let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("glow-gather-pass"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&ctx.passes_pipes.glow_gather);
      pass.set_bind_group(0, &bg_gather, &[]);
      pass.dispatch_workgroups(params.gw.div_ceil(16), params.gh.div_ceil(16), 1);
    }
    {
      let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("glow-comp-pass"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&ctx.passes_pipes.glow_composite);
      pass.set_bind_group(0, &bg_comp, &[]);
      pass.dispatch_workgroups(params.w.div_ceil(16), params.h.div_ceil(16), 1);
    }
    enc.copy_buffer_to_buffer(comp_buf, 0, stg_out, 0, pix_bytes);
    ctx.queue.submit(Some(enc.finish()));

    let res: Vec<u32> = read_buffer(&ctx.device, stg_out, npix)?;
    out.copy_from_slice(&res);
  } else {
    let out_w = out_weight.ok_or_else(|| "glow: outWeight required when not compositing".to_string())?;
    if out_w.len() != n_cells {
      return Err("glow: outWeight length mismatch".to_string());
    }
    let stg_wt = ensure_buf(&mut sc.stg_a, &ctx.device, wt_bytes, stg, "glow-stg-wt");
    let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
      label: Some("glow-gather-enc"),
    });
    {
      let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("glow-gather-pass"),
        timestamp_writes: None,
      });
      pass.set_pipeline(&ctx.passes_pipes.glow_gather);
      pass.set_bind_group(0, &bg_gather, &[]);
      pass.dispatch_workgroups(params.gw.div_ceil(16), params.gh.div_ceil(16), 1);
    }
    enc.copy_buffer_to_buffer(wt_buf, 0, stg_wt, 0, wt_bytes);
    ctx.queue.submit(Some(enc.finish()));

    let res: Vec<f32> = read_buffer(&ctx.device, stg_wt, n_cells)?;
    out_w.copy_from_slice(&res);
  }

  Ok(())
}

// ---------------------------------------------------------------------------
// 3. Splats raster pass
// ---------------------------------------------------------------------------

#[allow(clippy::too_many_arguments)]
pub fn run_splats_gpu(
  ctx: &GpuContext,
  splats: &[SplatDesc],
  tile_data: &[u32],
  behind: Option<&[f32]>,
  out_main: &mut [f32],
  out_sh: Option<&mut [f32]>,
  gw: u32,
  gh: u32,
  tiles_x: u32,
  tiles_y: u32,
  num_mats: u32,
  hard_disc: bool,
) -> Result<(), String> {
  let n_cells = (gw as usize) * (gh as usize);
  if out_main.len() != n_cells * 4 {
    return Err("splats: outMain length mismatch".to_string());
  }
  let use_sh = out_sh.is_some();
  if let Some(ref sh) = out_sh {
    if sh.len() != n_cells * 4 {
      return Err("splats: outSh length mismatch".to_string());
    }
  }
  let params = SplatParams {
    gw,
    gh,
    tiles_x,
    tiles_y,
    num_mats,
    use_sh: u32::from(use_sh),
    has_behind: u32::from(behind.is_some()),
    hard_disc: u32::from(hard_disc),
  };

  let mut guard = SCRATCH.lock().map_err(|_| "passes scratch poisoned".to_string())?;
  let sc = guard.get_or_insert_with(PassesScratch::default);

  let rw = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC;
  let ro = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST;
  let stg = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;

  let uni_buf = ensure_buf(
    &mut sc.uni,
    &ctx.device,
    std::mem::size_of::<SplatParams>() as u64,
    wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
    "passes-uni",
  );
  let sp_bytes = (splats.len().max(1) * std::mem::size_of::<SplatDesc>()) as u64;
  let sp_buf = ensure_buf(&mut sc.in_a, &ctx.device, sp_bytes, ro, "splat-descs");
  let tile_bytes = (tile_data.len().max(1) * 4) as u64;
  let tile_buf = ensure_buf(&mut sc.in_b, &ctx.device, tile_bytes, ro, "splat-tiles");
  let beh_bytes = behind.map_or(16, |b| (b.len().max(1) * 4) as u64);
  let beh_buf = ensure_buf(&mut sc.in_c, &ctx.device, beh_bytes, ro, "splat-behind");
  let main_bytes = (n_cells * 16) as u64;
  let sh_bytes = if use_sh { main_bytes } else { 16 };
  let main_buf = ensure_buf(&mut sc.out_a, &ctx.device, main_bytes, rw, "splat-out-main");
  let sh_buf = ensure_buf(&mut sc.out_b, &ctx.device, sh_bytes, rw, "splat-out-sh");
  let stg_main = ensure_buf(&mut sc.stg_a, &ctx.device, main_bytes, stg, "splat-stg-main");
  let stg_sh = if use_sh {
    Some(ensure_buf(&mut sc.stg_b, &ctx.device, sh_bytes, stg, "splat-stg-sh"))
  } else {
    None
  };

  ctx.queue.write_buffer(uni_buf, 0, bytemuck::bytes_of(&params));
  if !splats.is_empty() {
    ctx.queue.write_buffer(sp_buf, 0, bytemuck::cast_slice(splats));
  }
  if !tile_data.is_empty() {
    ctx.queue.write_buffer(tile_buf, 0, bytemuck::cast_slice(tile_data));
  }
  if let Some(b) = behind {
    ctx.queue.write_buffer(beh_buf, 0, bytemuck::cast_slice(b));
  }

  let bg = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("splats-bg"),
    layout: &ctx.passes_pipes.splats_raster.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: uni_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: sp_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: tile_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: beh_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 4, resource: main_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 5, resource: sh_buf.as_entire_binding() },
    ],
  });

  let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("splats-enc"),
  });
  {
    let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("splats-pass"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&ctx.passes_pipes.splats_raster);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(gw.div_ceil(16), gh.div_ceil(16), 1);
  }
  enc.copy_buffer_to_buffer(main_buf, 0, stg_main, 0, main_bytes);
  if let Some(ss) = stg_sh {
    enc.copy_buffer_to_buffer(sh_buf, 0, ss, 0, sh_bytes);
  }
  ctx.queue.submit(Some(enc.finish()));

  let res_main: Vec<f32> = read_buffer(&ctx.device, stg_main, n_cells * 4)?;
  out_main.copy_from_slice(&res_main);
  if let (Some(dst_sh), Some(ss)) = (out_sh, stg_sh) {
    let res_sh: Vec<f32> = read_buffer(&ctx.device, ss, n_cells * 4)?;
    dst_sh.copy_from_slice(&res_sh);
  }
  Ok(())
}
