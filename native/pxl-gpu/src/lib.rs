#![deny(clippy::all)]

mod gpu;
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
}

#[napi]
pub fn apply_post_gpu(
  mut data: Uint32Array,
  cfg: JsPostConfig,
  depth: Option<Float32Array>,
  emit: Option<Uint8Array>,
  lut: Option<Float32Array>,
) -> Result<()> {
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
  jobs_lip: Float32Array,
  ops: Uint32Array,
  params: Float32Array,
  keep_bits: Uint32Array,
  rays: Float32Array,
  ray_jobs: Uint32Array,
) -> Result<Float32Array> {
  let ju = jobs_u32.as_ref();
  let jl = jobs_lip.as_ref();
  if ju.len() % 3 != 0 || ju.len() / 3 != jl.len() {
    return Err(Error::from_reason(
      "jobsU32 must have 3*N entries matching jobsLip length N",
    ));
  }
  let n_jobs = jl.len();
  let mut jobs = Vec::with_capacity(n_jobs);
  for i in 0..n_jobs {
    jobs.push(sdf::JobDesc {
      op_start: ju[i * 3],
      op_end: ju[i * 3 + 1],
      lip: jl[i],
      flags: ju[i * 3 + 2],
    });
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
