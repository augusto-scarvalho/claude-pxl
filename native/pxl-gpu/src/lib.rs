#![deny(clippy::all)]

mod gif;
mod gpu;
mod mesh;
mod passes;
mod post;
mod sdf;
mod volume;

use napi::bindgen_prelude::*;
use napi_derive::napi;

#[napi(object)]
pub struct AdapterInfo {
  pub name: String,
  pub backend: String,
  pub device_type: String,
  pub vendor: u32,
  pub device: u32,
  pub has_pipeline_cache: bool,
  pub has_f64: bool,
}

#[napi(object)]
pub struct InitOpts {
  pub adapter: Option<String>,
  pub backend: Option<String>,
  pub cache_dir: Option<String>,
}

#[napi(object)]
pub struct InitInfo {
  pub adapter: String,
  pub backend: String,
  pub init_ms: f64,
  pub compile_ms: f64,
  pub cache_loaded: bool,
  pub has_pipeline_cache: bool,
  pub has_f64: bool,
}

#[napi]
pub fn list_adapters() -> Vec<AdapterInfo> {
  gpu::list_adapters()
    .into_iter()
    .map(|a| AdapterInfo {
      name: a.name,
      backend: a.backend,
      device_type: a.device_type,
      vendor: a.vendor,
      device: a.device,
      has_pipeline_cache: a.has_pipeline_cache,
      has_f64: a.has_f64,
    })
    .collect()
}

#[napi]
pub fn init(opts: Option<InitOpts>) -> Result<InitInfo> {
  let o = opts.unwrap_or(InitOpts {
    adapter: None,
    backend: None,
    cache_dir: None,
  });
  let r = gpu::init_gpu(
    o.adapter.as_deref(),
    o.backend.as_deref(),
    o.cache_dir.as_deref(),
  )
  .map_err(|e| Error::from_reason(e))?;
  Ok(InitInfo {
    adapter: r.adapter,
    backend: r.backend,
    init_ms: r.init_ms,
    compile_ms: r.compile_ms,
    cache_loaded: r.cache_loaded,
    has_pipeline_cache: r.has_pipeline_cache,
    has_f64: r.has_f64,
  })
}

#[napi]
pub fn shutdown() -> Result<()> {
  gpu::shutdown_gpu().map_err(Error::from_reason)
}

#[napi(object)]
pub struct F64ProbeResult {
  pub supported: bool,
  pub detail: String,
}

#[napi]
pub fn probe_f64() -> Result<F64ProbeResult> {
  let (supported, detail) = gpu::with_ctx(|ctx| Ok(gpu::probe_f64(ctx))).map_err(Error::from_reason)?;
  Ok(F64ProbeResult { supported, detail })
}

#[napi(object)]
pub struct JsPostConfig {
  pub w: u32,
  pub h: u32,
  pub has_fog: bool,
  pub fog_color: u32,
  pub fog_from: f64,
  pub fog_to: f64,
  pub fog_max: f64,
  pub blur: f64,
  pub fd: f64,
  pub sharp: f64,
  pub soft_n: f64,
  pub soft_f: f64,
  pub bloom_mode: u32,
  pub bloom_above: f64,
  pub bloom_r: f64,
  pub bloom_strength: f64,
  pub bloom_levels: u32,
  pub bloom_spread: f64,
  pub vignette: f64,
  pub pixel: u32,
  pub sharpen: f64,
  pub lut_size: u32,
  pub lut_amount: f64,
  pub grain_amount: f64,
  pub grain_seed: i32,
  pub resident_id: Option<u32>,
}

#[napi]
pub fn apply_post_gpu(
  mut data: Uint32Array,
  cfg: JsPostConfig,
  depth: Option<Float32Array>,
  emit: Option<Uint8Array>,
  lut: Option<Float32Array>,
) -> Result<bool> {
  let pcfg = post::PostConfig {
    w: cfg.w,
    h: cfg.h,
    has_fog: cfg.has_fog,
    fog_color: cfg.fog_color,
    fog_from: cfg.fog_from as f32,
    fog_to: cfg.fog_to as f32,
    fog_max: cfg.fog_max as f32,
    blur: cfg.blur as f32,
    fd: cfg.fd as f32,
    sharp: cfg.sharp as f32,
    soft_n: cfg.soft_n as f32,
    soft_f: cfg.soft_f as f32,
    bloom_mode: cfg.bloom_mode,
    bloom_above: cfg.bloom_above as f32,
    bloom_r: cfg.bloom_r as f32,
    bloom_strength: cfg.bloom_strength as f32,
    bloom_levels: cfg.bloom_levels,
    bloom_spread: cfg.bloom_spread as f32,
    vignette: cfg.vignette as f32,
    pixel: cfg.pixel,
    sharpen: cfg.sharpen as f32,
    lut_size: cfg.lut_size,
    lut_amount: cfg.lut_amount as f32,
    grain_amount: cfg.grain_amount as f32,
    grain_seed: cfg.grain_seed,
    resident_id: cfg.resident_id.unwrap_or(0),
  };
  let depth_slice = depth.as_ref().map(|d| d.as_ref());
  let emit_slice = emit.as_ref().map(|e| e.as_ref());
  let lut_slice = lut.as_ref().map(|l| l.as_ref());
  gpu::with_ctx(|ctx| {
    post::run_post_gpu(ctx, data.as_mut(), depth_slice, emit_slice, lut_slice, &pcfg)
  })
  .map_err(Error::from_reason)
}

#[napi(object)]
pub struct JsVolumeConfig {
  pub nx: u32,
  pub ny: u32,
  pub nz: u32,
  pub lo_x: f64,
  pub lo_y: f64,
  pub lo_z: f64,
  pub hi_x: f64,
  pub hi_y: f64,
  pub hi_z: f64,
  pub lx: f64,
  pub ly: f64,
  pub lz: f64,
  pub thick: f64,
  pub own: f64,
  pub amb: f64,
  pub strength: f64,
  pub ramp_len: u32,
  pub has_emit: bool,
}

#[napi]
pub fn volume_gpu(
  rho: Float32Array,
  rays: Float32Array,
  cfg: JsVolumeConfig,
) -> Result<Float32Array> {
  let vcfg = volume::VolumeConfig {
    nx: cfg.nx,
    ny: cfg.ny,
    nz: cfg.nz,
    lo: [cfg.lo_x as f32, cfg.lo_y as f32, cfg.lo_z as f32],
    hi: [cfg.hi_x as f32, cfg.hi_y as f32, cfg.hi_z as f32],
    light: [cfg.lx as f32, cfg.ly as f32, cfg.lz as f32],
    thick: cfg.thick as f32,
    own: cfg.own as f32,
    amb: cfg.amb as f32,
    strength: cfg.strength as f32,
    ramp_len: cfg.ramp_len,
    has_emit: cfg.has_emit,
  };
  let out = gpu::with_ctx(|ctx| volume::run_volume_gpu(ctx, rho.as_ref(), rays.as_ref(), &vcfg))
    .map_err(Error::from_reason)?;
  Ok(Float32Array::new(out))
}

#[napi(object)]
pub struct JsDensityGridConfig {
  pub nx: u32,
  pub ny: u32,
  pub nz: u32,
  pub op_start: u32,
  pub op_end: u32,
  pub octaves: u32,
  pub seed: i32,
  pub has_fade: bool,
  pub lo_x: f64,
  pub lo_y: f64,
  pub lo_z: f64,
  pub st_x: f64,
  pub st_y: f64,
  pub st_z: f64,
  pub edge: f64,
  pub noise_amp: f64,
  pub inv_scale: f64,
  pub flow_x: f64,
  pub flow_y: f64,
  pub flow_z: f64,
  pub phase: f64,
  pub norm: f64,
  pub fade0: f64,
  pub fade1: f64,
}

#[napi]
pub fn eval_density_grid_gpu(
  ops: Uint32Array,
  params: Float32Array,
  keep_bits: Uint32Array,
  cfg: JsDensityGridConfig,
) -> Result<Float32Array> {
  let uni = sdf::DensityGridUniforms {
    nx: cfg.nx,
    ny: cfg.ny,
    nz: cfg.nz,
    op_start: cfg.op_start,
    op_end: cfg.op_end,
    octaves: cfg.octaves,
    seed: cfg.seed,
    has_fade: if cfg.has_fade { 1 } else { 0 },
    lo_x: cfg.lo_x as f32,
    lo_y: cfg.lo_y as f32,
    lo_z: cfg.lo_z as f32,
    edge: cfg.edge as f32,
    st_x: cfg.st_x as f32,
    st_y: cfg.st_y as f32,
    st_z: cfg.st_z as f32,
    noise_amp: cfg.noise_amp as f32,
    inv_scale: cfg.inv_scale as f32,
    flow_x: cfg.flow_x as f32,
    flow_y: cfg.flow_y as f32,
    flow_z: cfg.flow_z as f32,
    phase: cfg.phase as f32,
    norm: cfg.norm as f32,
    fade0: cfg.fade0 as f32,
    fade1: cfg.fade1 as f32,
  };
  let out = gpu::with_ctx(|ctx| {
    sdf::run_density_grid_gpu(ctx, ops.as_ref(), params.as_ref(), keep_bits.as_ref(), &uni)
  })
  .map_err(Error::from_reason)?;
  Ok(Float32Array::new(out))
}

#[napi]
pub fn march_sdf_batch_gpu(
  jobs_u32: Uint32Array,
  jobs_f32: Float32Array,
  ops: Uint32Array,
  params: Float32Array,
  keep_bits: Uint32Array,
  rays: Float32Array,
  ray_jobs: Uint32Array,
) -> Result<Float32Array> {
  let ju = jobs_u32.as_ref();
  let jf = jobs_f32.as_ref();
  if ju.len() % 3 != 0 {
    return Err(Error::from_reason(
      "jobsU32 must have 3*N entries",
    ));
  }
  let n_jobs = ju.len() / 3;
  let full_f32 = jf.len() == n_jobs * 11;
  if !full_f32 && jf.len() != n_jobs {
    return Err(Error::from_reason(
      "jobsF32 must have N (compact lip) or 11*N (lip, lo[3], hi[3], L[3], soft) entries",
    ));
  }
  let mut jobs = Vec::with_capacity(n_jobs);
  for i in 0..n_jobs {
    if full_f32 {
      let b = i * 11;
      jobs.push(sdf::JobDesc {
        op_start: ju[i * 3],
        op_end: ju[i * 3 + 1],
        lip: jf[b],
        flags: ju[i * 3 + 2],
        lo_x: jf[b + 1],
        lo_y: jf[b + 2],
        lo_z: jf[b + 3],
        soft: jf[b + 10],
        hi_x: jf[b + 4],
        hi_y: jf[b + 5],
        hi_z: jf[b + 6],
        _p1: 0.0,
        lx: jf[b + 7],
        ly: jf[b + 8],
        lz: jf[b + 9],
        _p2: 0.0,
      });
    } else {
      jobs.push(sdf::JobDesc {
        op_start: ju[i * 3],
        op_end: ju[i * 3 + 1],
        lip: jf[i],
        flags: ju[i * 3 + 2],
        lo_x: 0.0,
        lo_y: 0.0,
        lo_z: 0.0,
        soft: 0.0,
        hi_x: 0.0,
        hi_y: 0.0,
        hi_z: 0.0,
        _p1: 0.0,
        lx: 0.0,
        ly: 0.0,
        lz: 0.0,
        _p2: 0.0,
      });
    }
  }
  let out = gpu::with_ctx(|ctx| {
    sdf::run_sdf_march_batch_gpu(
      ctx,
      &jobs,
      ops.as_ref(),
      params.as_ref(),
      keep_bits.as_ref(),
      rays.as_ref(),
      ray_jobs.as_ref(),
    )
  })
  .map_err(Error::from_reason)?;
  Ok(Float32Array::new(out))
}

#[napi]
pub fn scale_img_gpu(
  src_rgba: Uint32Array,
  mut dst_rgba: Uint32Array,
  src_w: u32,
  src_h: u32,
  s: u32,
  src_emit: Option<Uint8Array>,
  mut dst_emit: Option<Uint8Array>,
  src_norm: Option<Int8Array>,
  mut dst_norm: Option<Int8Array>,
) -> Result<()> {
  let se = src_emit.as_ref().map(|a| a.as_ref());
  let de = dst_emit.as_mut().map(|a| a.as_mut());
  let sn = src_norm.as_ref().map(|a| a.as_ref());
  let dn = dst_norm.as_mut().map(|a| a.as_mut());
  gpu::with_ctx(|ctx| {
    mesh::run_scale_img_gpu(
      ctx,
      src_rgba.as_ref(),
      dst_rgba.as_mut(),
      src_w,
      src_h,
      s,
      se,
      de,
      sn,
      dn,
    )
  })
  .map_err(Error::from_reason)
}

#[napi(object)]
pub struct JsMeshRasterConfig {
  pub w: u32,
  pub h: u32,
  pub x0: i32,
  pub y0: i32,
  pub cam_off: f64,
  pub want_sun_bounds: bool,
  pub e1_x: f64,
  pub e1_y: f64,
  pub e1_z: f64,
  pub e2_x: f64,
  pub e2_y: f64,
  pub e2_z: f64,
}

#[napi]
pub fn mesh_raster_gpu(
  cfg: JsMeshRasterConfig,
  tris_u32: Uint32Array,
  tile_data: Uint32Array,
  tex_data: Uint32Array,
  prev_depth: Option<Float32Array>,
) -> Result<Float32Array> {
  let tr_slice = tris_u32.as_ref();
  if tr_slice.len() % 36 != 0 {
    return Err(Error::from_reason("trisU32 length must be a multiple of 36"));
  }
  let tris: &[mesh::TriDesc] = bytemuck::cast_slice(tr_slice);
  let pd = prev_depth.as_ref().map(|d| d.as_ref());
  let uv = gpu::with_ctx(|ctx| {
    mesh::run_mesh_raster_gpu(
      ctx,
      cfg.w,
      cfg.h,
      cfg.x0,
      cfg.y0,
      cfg.cam_off as f32,
      cfg.want_sun_bounds,
      [cfg.e1_x as f32, cfg.e1_y as f32, cfg.e1_z as f32],
      [cfg.e2_x as f32, cfg.e2_y as f32, cfg.e2_z as f32],
      tris,
      tile_data.as_ref(),
      tex_data.as_ref(),
      pd,
    )
  })
  .map_err(Error::from_reason)?;
  Ok(Float32Array::new(uv.to_vec()))
}

#[napi(object)]
pub struct MeshFinishResult {
  pub resident_id: u32,
  pub sun_map_id: u32,
}

#[napi]
#[allow(clippy::too_many_arguments)]
pub fn mesh_finish_gpu(
  mut rgba: Uint32Array,
  mut out_depth: Option<Float32Array>,
  mut out_emit: Option<Uint8Array>,
  prev_depth: Option<Float32Array>,
  prev_emit: Option<Uint8Array>,
  direct_depth: bool,
  cam_off: f64,
  light_uni_u32: Uint32Array,
  faces_u32: Uint32Array,
  tex_ramps: Uint32Array,
  sun_lamps: Uint32Array,
  sun_tris_u32: Option<Uint32Array>,
  sun_tiles: Option<Uint32Array>,
  shadows_u32: Uint32Array,
  step_lut: Uint32Array,
  sprites_u32: Uint32Array,
  sprite_tiles: Uint32Array,
  sprite_atlas: Uint32Array,
  latch_for_post: bool,
) -> Result<MeshFinishResult> {
  let lu = light_uni_u32.as_ref();
  if lu.len() != 88 {
    return Err(Error::from_reason(format!("lightUniU32 must be 88 u32s, got {}", lu.len())));
  }
  let light_uni: &mesh::LightUni = &bytemuck::cast_slice::<u32, mesh::LightUni>(lu)[0];
  let fs = faces_u32.as_ref();
  if fs.len() % 20 != 0 {
    return Err(Error::from_reason("facesU32 length must be a multiple of 20"));
  }
  let faces: &[mesh::FaceDesc] = bytemuck::cast_slice(fs);
  let sun_tris: Option<&[mesh::SunTriDesc]> = match sun_tris_u32.as_ref() {
    Some(st) => {
      let sl = st.as_ref();
      if sl.len() % 32 != 0 {
        return Err(Error::from_reason("sunTrisU32 length must be a multiple of 32"));
      }
      Some(bytemuck::cast_slice(sl))
    }
    None => None,
  };
  let sun_tiles_slice = sun_tiles.as_ref().map(|t| t.as_ref());
  let ss = shadows_u32.as_ref();
  if ss.len() % 8 != 0 {
    return Err(Error::from_reason("shadowsU32 length must be a multiple of 8"));
  }
  let shadows: &[mesh::ContactShadow] = bytemuck::cast_slice(ss);
  let sp = sprites_u32.as_ref();
  if sp.len() % 20 != 0 {
    return Err(Error::from_reason("spritesU32 length must be a multiple of 20"));
  }
  let sprites: &[mesh::SpriteDesc] = bytemuck::cast_slice(sp);

  let od = out_depth.as_mut().map(|d| d.as_mut());
  let oe = out_emit.as_mut().map(|e| e.as_mut());
  let pd = prev_depth.as_ref().map(|d| d.as_ref());
  let pe = prev_emit.as_ref().map(|e| e.as_ref());

  let (resident_id, sun_map_id) = gpu::with_ctx(|ctx| {
    mesh::run_mesh_finish_gpu(
      ctx,
      rgba.as_mut(),
      od,
      oe,
      pd,
      pe,
      direct_depth,
      cam_off as f32,
      light_uni,
      faces,
      tex_ramps.as_ref(),
      sun_lamps.as_ref(),
      sun_tris,
      sun_tiles_slice,
      shadows,
      step_lut.as_ref(),
      sprites,
      sprite_tiles.as_ref(),
      sprite_atlas.as_ref(),
      latch_for_post,
    )
  })
  .map_err(Error::from_reason)?;
  Ok(MeshFinishResult {
    resident_id,
    sun_map_id,
  })
}

#[napi]
pub fn read_sun_map_gpu(expected_id: u32, mut out_u32: Uint32Array) -> Result<bool> {
  gpu::with_ctx(|ctx| mesh::read_sun_map_gpu(ctx, expected_id, out_u32.as_mut()))
    .map_err(Error::from_reason)
}

#[napi(object)]
pub struct JsGifEncodeResult {
  pub data: Buffer,
  pub palette: Vec<u32>,
  pub unique: u32,
}

#[napi]
pub fn encode_gif_gpu(
  frames: Vec<Uint32Array>,
  widths: Vec<u32>,
  heights: Vec<u32>,
  ms: Vec<f64>,
  scale: u32,
  palette: Option<Vec<u32>>,
) -> Result<JsGifEncodeResult> {
  if frames.len() != widths.len() || frames.len() != heights.len() || frames.len() != ms.len() {
    return Err(Error::from_reason("encode_gif_gpu: mismatched array lengths"));
  }
  let slices: Vec<&[u32]> = frames.iter().map(|f| f.as_ref()).collect();
  let pal_opt = palette.as_deref();
  let res = gpu::with_ctx(|ctx| {
    gif::run_encode_gif_gpu(ctx, &slices, &widths, &heights, &ms, scale, pal_opt)
  })
  .map_err(Error::from_reason)?;
  Ok(JsGifEncodeResult {
    data: Buffer::from(res.bytes),
    palette: res.palette,
    unique: res.unique,
  })
}

#[napi(object)]
pub struct JsLightingConfig {
  pub w: u32,
  pub h: u32,
  pub gw: u32,
  pub gh: u32,
  pub cell: u32,
  pub smooth: bool,
  pub relief: f64,
  pub amb_r: f64,
  pub amb_g: f64,
  pub amb_b: f64,
}

#[napi]
#[allow(clippy::too_many_arguments)]
pub fn apply_lighting_gpu(
  img_data: Uint32Array,
  mut out_data: Uint32Array,
  mut map_data: Uint32Array,
  fields: Float32Array,
  sources_f32: Float32Array,
  norm: Option<Int8Array>,
  emit_colors: Uint32Array,
  unlit: Option<Uint8Array>,
  cfg: JsLightingConfig,
) -> Result<()> {
  let sf = sources_f32.as_ref();
  if sf.len() % 8 != 0 {
    return Err(Error::from_reason("sourcesF32 length must be a multiple of 8"));
  }
  let sources: &[passes::LightSourceDesc] = bytemuck::cast_slice(sf);
  let nm = norm.as_ref().map(|a| a.as_ref());
  let ul = unlit.as_ref().map(|a| a.as_ref());
  gpu::with_ctx(|ctx| {
    passes::run_lighting_gpu(
      ctx,
      img_data.as_ref(),
      out_data.as_mut(),
      map_data.as_mut(),
      fields.as_ref(),
      sources,
      nm,
      emit_colors.as_ref(),
      ul,
      cfg.w,
      cfg.h,
      cfg.gw,
      cfg.gh,
      cfg.cell,
      cfg.smooth,
      cfg.relief as f32,
      [cfg.amb_r as f32, cfg.amb_g as f32, cfg.amb_b as f32],
    )
  })
  .map_err(Error::from_reason)
}

#[napi(object)]
pub struct JsGlowConfig {
  pub w: u32,
  pub h: u32,
  pub gw: u32,
  pub gh: u32,
  pub k_pix: u32,
  pub r_int: u32,
  pub tw: u32,
  pub th: u32,
  pub bands: u32,
  pub single_color: bool,
  pub r_f: f64,
  pub strength: f64,
  pub tr: f64,
  pub tg: f64,
  pub tb: f64,
}

#[napi]
#[allow(clippy::too_many_arguments)]
pub fn apply_glow_gpu(
  cell_src: Uint32Array,
  tile_has: Uint32Array,
  img_data: Option<Uint32Array>,
  keyed_data: Option<Uint32Array>,
  skip_colors: Uint32Array,
  mut out_rgba: Option<Uint32Array>,
  mut out_weight: Option<Float32Array>,
  cfg: JsGlowConfig,
) -> Result<()> {
  let params = passes::GlowParams {
    w: cfg.w,
    h: cfg.h,
    gw: cfg.gw,
    gh: cfg.gh,
    k_pix: cfg.k_pix,
    r_int: cfg.r_int,
    tw: cfg.tw,
    th: cfg.th,
    bands: cfg.bands,
    single_color: u32::from(cfg.single_color),
    num_skip: skip_colors.len() as u32,
    _p0: 0,
    r_f: cfg.r_f as f32,
    strength: cfg.strength as f32,
    tr: cfg.tr as f32,
    tg: cfg.tg as f32,
    tb: cfg.tb as f32,
    _p1: 0.0,
    _p2: 0.0,
    _p3: 0.0,
  };
  let im = img_data.as_ref().map(|a| a.as_ref());
  let kd = keyed_data.as_ref().map(|a| a.as_ref());
  let or = out_rgba.as_mut().map(|a| a.as_mut());
  let ow = out_weight.as_mut().map(|a| a.as_mut());
  gpu::with_ctx(|ctx| {
    passes::run_glow_gpu(
      ctx,
      cell_src.as_ref(),
      tile_has.as_ref(),
      im,
      kd,
      skip_colors.as_ref(),
      or,
      ow,
      &params,
    )
  })
  .map_err(Error::from_reason)
}

#[napi]
#[allow(clippy::too_many_arguments)]
pub fn raster_splats_gpu(
  splats_u32: Uint32Array,
  tile_data: Uint32Array,
  behind: Option<Float32Array>,
  mut out_main: Float32Array,
  mut out_sh: Option<Float32Array>,
  gw: u32,
  gh: u32,
  tiles_x: u32,
  tiles_y: u32,
  num_mats: u32,
  hard_disc: Option<bool>,
) -> Result<()> {
  let sp_slice = splats_u32.as_ref();
  if sp_slice.len() % 16 != 0 {
    return Err(Error::from_reason("splatsU32 length must be a multiple of 16"));
  }
  let splats: &[passes::SplatDesc] = bytemuck::cast_slice(sp_slice);
  let beh = behind.as_ref().map(|b| b.as_ref());
  let osh = out_sh.as_mut().map(|s| s.as_mut());
  gpu::with_ctx(|ctx| {
    passes::run_splats_gpu(
      ctx,
      splats,
      tile_data.as_ref(),
      beh,
      out_main.as_mut(),
      osh,
      gw,
      gh,
      tiles_x,
      tiles_y,
      num_mats,
      hard_disc.unwrap_or(false),
    )
  })
  .map_err(Error::from_reason)
}
