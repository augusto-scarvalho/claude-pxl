// Vertical A1: Full HD-2D post-processing pipeline matching src/core/post.ts.
// All passes run in linear light (LIN[256] -> f32 -> SRGB[4096]), then sRGB finish
// (sharpen, 3D LUT, midtone grain).

// ---------------------------------------------------------------- helpers
fn is_finite_f32(v: f32) -> bool {
  return (bitcast<u32>(v) & 0x7f800000u) != 0x7f800000u;
}

fn round_byte(v: f32) -> u32 {
  if (v <= 0.0) { return 0u; }
  if (v >= 255.0) { return 255u; }
  return u32(floor(v + 0.5));
}

struct BilinTap {
  i00: u32,
  i10: u32,
  i01: u32,
  i11: u32,
  tx: f32,
  ty: f32,
}

fn bilin_tap(lw: u32, lh: u32, f: f32, x: u32, y: u32) -> BilinTap {
  let max_x = f32(lw - 1u);
  let max_y = f32(lh - 1u);
  let lx = clamp((f32(x) + 0.5) / f - 0.5, 0.0, max_x);
  let ly = clamp((f32(y) + 0.5) / f - 0.5, 0.0, max_y);
  let x0 = u32(floor(lx));
  let y0 = u32(floor(ly));
  let x1 = min(lw - 1u, x0 + 1u);
  let y1 = min(lh - 1u, y0 + 1u);
  let r0 = y0 * lw;
  let r1 = y1 * lw;
  return BilinTap(r0 + x0, r0 + x1, r1 + x0, r1 + x1, lx - f32(x0), ly - f32(y0));
}

fn bilin_mix(c00: vec4<f32>, c10: vec4<f32>, c01: vec4<f32>, c11: vec4<f32>, tx: f32, ty: f32) -> vec4<f32> {
  let top = c00 + (c10 - c00) * tx;
  let bot = c01 + (c11 - c01) * tx;
  return top + (bot - top) * ty;
}

fn pxl_hash(a: u32, b: u32, seed: u32) -> u32 {
  var h: u32 = (a * 0x9e3779b1u) ^ (b * 0x85ebca77u) ^ (seed * 0xc2b2ae3du);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return h ^ (h >> 15u);
}

// ================================================================
// Pass 1: unpack_fog
// ================================================================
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

@group(0) @binding(0) var<uniform> uf_p: UnpackFogParams;
@group(0) @binding(1) var<storage, read> uf_src: array<u32>;
@group(0) @binding(2) var<storage, read> uf_depth: array<f32>;
@group(0) @binding(3) var<storage, read> uf_lin: array<f32>;
@group(0) @binding(4) var<storage, read_write> uf_dst: array<vec4<f32>>;

@compute @workgroup_size(256, 1, 1)
fn unpack_fog(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let n = uf_p.w * uf_p.h;
  if (i >= n) { return; }
  let c = uf_src[i];
  var rgb = vec3<f32>(
    uf_lin[(c >> 24u) & 255u],
    uf_lin[(c >> 16u) & 255u],
    uf_lin[(c >> 8u) & 255u],
  );
  if (uf_p.has_fog != 0u) {
    let d = uf_depth[i];
    if (is_finite_f32(d)) {
      let t = clamp((d - uf_p.fog_from) / (uf_p.fog_to - uf_p.fog_from), 0.0, 1.0) * uf_p.fog_max;
      let fog_rgb = vec3<f32>(uf_p.fog_r, uf_p.fog_g, uf_p.fog_b);
      rgb = rgb + (fog_rgb - rgb) * t;
    }
  }
  uf_dst[i] = vec4<f32>(rgb, 0.0);
}

// ================================================================
// Pass 2 & 5: DoF downsample & composite
// ================================================================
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

fn calc_coc_near(d: f32, fd: f32, sharp: f32, soft_n: f32, soft_f: f32) -> vec2<f32> {
  if (!is_finite_f32(d)) {
    return vec2<f32>(1.0, 0.0);
  }
  let is_near = d < fd;
  let denom = select(soft_f, soft_n, is_near);
  let t = clamp((abs(d - fd) - sharp) / denom, 0.0, 1.0);
  let coc = t * t * (3.0 - 2.0 * t);
  return vec2<f32>(coc, select(0.0, 1.0, is_near));
}

@group(0) @binding(0) var<uniform> dof_p: DofParams;
@group(0) @binding(1) var<storage, read> dof_lin: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> dof_depth: array<f32>;
@group(0) @binding(3) var<storage, read_write> dof_low_all: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> dof_low_near: array<vec4<f32>>;

@compute @workgroup_size(16, 16, 1)
fn dof_down(@builtin(global_invocation_id) gid: vec3<u32>) {
  let lx = gid.x;
  let ly = gid.y;
  if (lx >= dof_p.lw || ly >= dof_p.lh) { return; }
  let f = dof_p.f;
  let x0 = lx * f;
  let y0 = ly * f;
  let x1 = min(dof_p.w, x0 + f);
  let y1 = min(dof_p.h, y0 + f);
  var acc_all = vec4<f32>(0.0);
  var acc_near = vec4<f32>(0.0);
  for (var y = y0; y < y1; y = y + 1u) {
    let row = y * dof_p.w;
    for (var x = x0; x < x1; x = x + 1u) {
      let i = row + x;
      let cn = calc_coc_near(dof_depth[i], dof_p.fd, dof_p.sharp, dof_p.soft_n, dof_p.soft_f);
      let k = cn.x;
      if (k > 0.0) {
        let kc = k * dof_p.share;
        let rgb = dof_lin[i].xyz;
        let contrib = vec4<f32>(rgb * kc, kc);
        acc_all = acc_all + contrib;
        if (cn.y > 0.5) {
          acc_near = acc_near + contrib;
        }
      }
    }
  }
  let j = ly * dof_p.lw + lx;
  dof_low_all[j] = acc_all;
  dof_low_near[j] = acc_near;
}

@group(0) @binding(0) var<uniform> dc_p: DofParams;
@group(0) @binding(1) var<storage, read> dc_depth: array<f32>;
@group(0) @binding(2) var<storage, read> dc_half: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> dc_full: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> dc_near: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> dc_lin: array<vec4<f32>>;

@compute @workgroup_size(16, 16, 1)
fn dof_comp(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= dc_p.w || y >= dc_p.h) { return; }
  let i = y * dc_p.w + x;
  let cn = calc_coc_near(dc_depth[i], dc_p.fd, dc_p.sharp, dc_p.soft_n, dc_p.soft_f);
  let k = cn.x;
  let is_near = cn.y > 0.5;
  let tap = bilin_tap(dc_p.lw, dc_p.lh, f32(dc_p.f), x, y);
  var rgb = dc_lin[i].xyz;
  if (k > 0.0) {
    let f_s = bilin_mix(dc_full[tap.i00], dc_full[tap.i10], dc_full[tap.i01], dc_full[tap.i11], tap.tx, tap.ty);
    if (f_s.w > 1e-6) {
      let h_s = bilin_mix(dc_half[tap.i00], dc_half[tap.i10], dc_half[tap.i01], dc_half[tap.i11], tap.tx, tap.ty);
      let blur_rgb = h_s.xyz + (f_s.xyz - h_s.xyz) * k;
      rgb = rgb + (blur_rgb - rgb) * k;
    }
  }
  if (!is_near) {
    let n_s = bilin_mix(dc_near[tap.i00], dc_near[tap.i10], dc_near[tap.i01], dc_near[tap.i11], tap.tx, tap.ty);
    if (n_s.w > 0.01) {
      let c = min(1.0, n_s.w * 2.0);
      rgb = rgb + (n_s.xyz - rgb) * c;
    }
  }
  dc_lin[i] = vec4<f32>(rgb, 0.0);
}

// ================================================================
// Pass 3 & 4: Separable Gaussian blur (vec4<f32>) matching normals.ts blur()
// ================================================================
struct BlurParams {
  w: u32,
  h: u32,
  radius: u32,
  norm_w: u32,
}

@group(0) @binding(0) var<uniform> bl_p: BlurParams;
@group(0) @binding(1) var<storage, read> bl_src: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> bl_kern: array<f32>;
@group(0) @binding(3) var<storage, read_write> bl_dst: array<vec4<f32>>;

@compute @workgroup_size(16, 16, 1)
fn blur_h(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= bl_p.w || y >= bl_p.h) { return; }
  let r = i32(bl_p.radius);
  let xi = i32(x);
  let wi = i32(bl_p.w);
  let t0 = max(-r, -xi);
  let t1 = min(r, wi - 1 - xi);
  let row = y * bl_p.w;
  var acc = vec4<f32>(0.0);
  for (var t = t0; t <= t1; t = t + 1) {
    acc = acc + bl_kern[u32(t + r)] * bl_src[row + u32(xi + t)];
  }
  bl_dst[row + x] = acc;
}

@compute @workgroup_size(16, 16, 1)
fn blur_v(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= bl_p.w || y >= bl_p.h) { return; }
  let r = i32(bl_p.radius);
  let yi = i32(y);
  let hi = i32(bl_p.h);
  let t0 = max(-r, -yi);
  let t1 = min(r, hi - 1 - yi);
  var acc = vec4<f32>(0.0);
  for (var t = t0; t <= t1; t = t + 1) {
    acc = acc + bl_kern[u32(t + r)] * bl_src[u32(yi + t) * bl_p.w + x];
  }
  if (bl_p.norm_w != 0u && acc.w > 1e-6) {
    acc = vec4<f32>(acc.xyz / acc.w, acc.w);
  }
  bl_dst[y * bl_p.w + x] = acc;
}

// ================================================================
// Pass 6 & 8: Bloom extract + downsample (standard & UnrealBloom)
// ================================================================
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

@group(0) @binding(0) var<uniform> bd_p: BloomDownParams;
@group(0) @binding(1) var<storage, read> bd_lin: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> bd_emit: array<u32>;
@group(0) @binding(3) var<storage, read_write> bd_out: array<vec4<f32>>;

fn read_bd_emit(idx: u32) -> u32 {
  let word = bd_emit[idx >> 2u];
  return (word >> ((idx & 3u) * 8u)) & 255u;
}

@compute @workgroup_size(16, 16, 1)
fn bloom_down(@builtin(global_invocation_id) gid: vec3<u32>) {
  let lx = gid.x;
  let ly = gid.y;
  if (lx >= bd_p.lw || ly >= bd_p.lh) { return; }
  let f = bd_p.f;
  let x0 = lx * f;
  let y0 = ly * f;
  let x1 = min(bd_p.w, x0 + f);
  let y1 = min(bd_p.h, y0 + f);
  var acc = vec3<f32>(0.0);
  for (var y = y0; y < y1; y = y + 1u) {
    let row = y * bd_p.w;
    for (var x = x0; x < x1; x = x + 1u) {
      let i = row + x;
      let rgb = bd_lin[i].xyz;
      let lum = 0.2126 * rgb.x + 0.7152 * rgb.y + 0.0722 * rgb.z;
      let em = select(0u, read_bd_emit(i), bd_p.has_emit != 0u);
      if (lum > bd_p.a_l || em > 0u) {
        let e = max(select(0.0, (lum - bd_p.a_l) / lum, lum > bd_p.a_l), f32(em) / 255.0) * bd_p.share;
        acc = acc + rgb * e;
      }
    }
  }
  bd_out[ly * bd_p.lw + lx] = vec4<f32>(acc, 0.0);
}

@compute @workgroup_size(16, 16, 1)
fn bloom_unreal_half(@builtin(global_invocation_id) gid: vec3<u32>) {
  let hx = gid.x;
  let hy = gid.y;
  if (hx >= bd_p.lw || hy >= bd_p.lh) { return; }
  let x0 = hx * 2u;
  let y0 = hy * 2u;
  let nx = min(2u, bd_p.w - x0);
  let ny = min(2u, bd_p.h - y0);
  let inv = 1.0 / f32(nx * ny);
  var acc = vec3<f32>(0.0);
  for (var dy = 0u; dy < ny; dy = dy + 1u) {
    let row = (y0 + dy) * bd_p.w;
    for (var dx = 0u; dx < nx; dx = dx + 1u) {
      let i = row + x0 + dx;
      let rgb = bd_lin[i].xyz;
      let lum = 0.2126 * rgb.x + 0.7152 * rgb.y + 0.0722 * rgb.z;
      let t = clamp((lum - bd_p.a_l) / 0.01, 0.0, 1.0);
      let em = select(0u, read_bd_emit(i), bd_p.has_emit != 0u);
      let k = max(t * t * (3.0 - 2.0 * t), f32(em) / 255.0);
      if (k > 0.0) {
        acc = acc + rgb * k;
      }
    }
  }
  bd_out[hy * bd_p.lw + hx] = vec4<f32>(acc * inv, 0.0);
}

// ================================================================
// Pass 7: Standard dual-sigma bloom upsample & add
// ================================================================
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

@group(0) @binding(0) var<uniform> ba_p: BloomAddParams;
@group(0) @binding(1) var<storage, read> ba_b1: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> ba_b2: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> ba_lin: array<vec4<f32>>;

@compute @workgroup_size(16, 16, 1)
fn bloom_add_dual(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= ba_p.w || y >= ba_p.h) { return; }
  let tap = bilin_tap(ba_p.lw, ba_p.lh, f32(ba_p.f), x, y);
  let s1 = bilin_mix(ba_b1[tap.i00], ba_b1[tap.i10], ba_b1[tap.i01], ba_b1[tap.i11], tap.tx, tap.ty);
  let s2 = bilin_mix(ba_b2[tap.i00], ba_b2[tap.i10], ba_b2[tap.i01], ba_b2[tap.i11], tap.tx, tap.ty);
  let i = y * ba_p.w + x;
  let cur = ba_lin[i];
  ba_lin[i] = vec4<f32>(cur.xyz + (s1.xyz + s2.xyz) * ba_p.strength, cur.w);
}

// ================================================================
// Pass 9 & 10: Pyramid half downsample & bilinear upsample_add
// ================================================================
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

@group(0) @binding(0) var<uniform> sc_p: ScaleParams;
@group(0) @binding(1) var<storage, read> sc_src: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> sc_dst: array<vec4<f32>>;

@compute @workgroup_size(16, 16, 1)
fn downsample_half(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= sc_p.dst_w || y >= sc_p.dst_h) { return; }
  let x0 = x * 2u;
  let y0 = y * 2u;
  let nx = min(2u, sc_p.src_w - x0);
  let ny = min(2u, sc_p.src_h - y0);
  let inv = 1.0 / f32(nx * ny);
  var acc = vec4<f32>(0.0);
  for (var dy = 0u; dy < ny; dy = dy + 1u) {
    let row = (y0 + dy) * sc_p.src_w;
    for (var dx = 0u; dx < nx; dx = dx + 1u) {
      acc = acc + sc_src[row + x0 + dx];
    }
  }
  sc_dst[y * sc_p.dst_w + x] = acc * inv;
}

@compute @workgroup_size(16, 16, 1)
fn upsample_add(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= sc_p.dst_w || y >= sc_p.dst_h) { return; }
  let i = y * sc_p.dst_w + x;
  var sample = vec4<f32>(0.0);
  if (sc_p.f == 1u) {
    sample = sc_src[i];
  } else {
    let tap = bilin_tap(sc_p.src_w, sc_p.src_h, f32(sc_p.f), x, y);
    sample = bilin_mix(sc_src[tap.i00], sc_src[tap.i10], sc_src[tap.i01], sc_src[tap.i11], tap.tx, tap.ty);
  }
  let base = select(sc_dst[i], vec4<f32>(0.0), sc_p.clear_dst != 0u);
  sc_dst[i] = vec4<f32>(base.xyz + sample.xyz * sc_p.k, base.w);
}

// ================================================================
// Pass 11: Vignette + Linear -> sRGB pack
// ================================================================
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

@group(0) @binding(0) var<uniform> vp_p: VigParams;
@group(0) @binding(1) var<storage, read> vp_lin: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> vp_orig: array<u32>;
@group(0) @binding(3) var<storage, read> vp_srgb: array<u32>;
@group(0) @binding(4) var<storage, read_write> vp_out: array<u32>;

fn lin_to_srgb_u32(v: f32) -> u32 {
  if (v >= 1.0) { return 255u; }
  if (v <= 0.0) { return 0u; }
  let idx = min(4095u, u32(v * 4095.0 + 0.5));
  return vp_srgb[idx];
}

@compute @workgroup_size(16, 16, 1)
fn vignette_pack(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= vp_p.w || y >= vp_p.h) { return; }
  let i = y * vp_p.w + x;
  let orig = vp_orig[i];
  if (orig == 0u) {
    vp_out[i] = 0u;
    return;
  }
  var rgb = vp_lin[i].xyz;
  if (vp_p.vignette > 0.0) {
    let dx = ((f32(x) + 0.5) / f32(vp_p.w)) * 2.0 - 1.0;
    let dy = ((f32(y) + 0.5) / f32(vp_p.h)) * 2.0 - 1.0;
    let t = clamp((sqrt((dx * dx + dy * dy) * 0.5) - 0.4) / 0.6, 0.0, 1.0);
    let v = 1.0 - vp_p.vignette * t * t * (3.0 - 2.0 * t);
    rgb = rgb * v;
  }
  let r = lin_to_srgb_u32(rgb.x);
  let g = lin_to_srgb_u32(rgb.y);
  let b = lin_to_srgb_u32(rgb.z);
  vp_out[i] = (r << 24u) | (g << 16u) | (b << 8u) | (orig & 255u);
}

// ================================================================
// Pass 12: Sharpen (stride K, sRGB)
// ================================================================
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

@group(0) @binding(0) var<uniform> sh_p: SharpenParams;
@group(0) @binding(1) var<storage, read> sh_src: array<u32>;
@group(0) @binding(2) var<storage, read_write> sh_dst: array<u32>;

fn sample_nb(x: i32, y: i32, c: u32) -> u32 {
  if (x < 0 || y < 0 || x >= i32(sh_p.w) || y >= i32(sh_p.h)) {
    return c;
  }
  let d = sh_src[u32(y) * sh_p.w + u32(x)];
  return select(d, c, d == 0u);
}

@compute @workgroup_size(16, 16, 1)
fn sharpen(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= sh_p.w || y >= sh_p.h) { return; }
  let i = y * sh_p.w + x;
  let c = sh_src[i];
  if (c == 0u) {
    sh_dst[i] = 0u;
    return;
  }
  let cr = f32((c >> 24u) & 255u);
  let cg = f32((c >> 16u) & 255u);
  let cb = f32((c >> 8u) & 255u);
  let xi = i32(x);
  let yi = i32(y);
  let k = i32(sh_p.k_px);
  let d0 = sample_nb(xi + k, yi, c);
  let d1 = sample_nb(xi - k, yi, c);
  let d2 = sample_nb(xi, yi + k, c);
  let d3 = sample_nb(xi, yi - k, c);
  let dr = 4.0 * cr - f32((d0 >> 24u) & 255u) - f32((d1 >> 24u) & 255u) - f32((d2 >> 24u) & 255u) - f32((d3 >> 24u) & 255u);
  let dg = 4.0 * cg - f32((d0 >> 16u) & 255u) - f32((d1 >> 16u) & 255u) - f32((d2 >> 16u) & 255u) - f32((d3 >> 16u) & 255u);
  let db = 4.0 * cb - f32((d0 >> 8u) & 255u) - f32((d1 >> 8u) & 255u) - f32((d2 >> 8u) & 255u) - f32((d3 >> 8u) & 255u);
  let a = sh_p.amount;
  let r = round_byte(cr + a * dr);
  let g = round_byte(cg + a * dg);
  let b = round_byte(cb + a * db);
  sh_dst[i] = (r << 24u) | (g << 16u) | (b << 8u) | (c & 255u);
}

// ================================================================
// Pass 13: 3D LUT + Midtone Grain (in-place on sRGB u32)
// ================================================================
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

@group(0) @binding(0) var<uniform> lg_p: LutGrainParams;
@group(0) @binding(1) var<storage, read> lg_lut: array<f32>;
@group(0) @binding(2) var<storage, read_write> lg_io: array<u32>;

@compute @workgroup_size(16, 16, 1)
fn lut_grain(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= lg_p.w || y >= lg_p.h) { return; }
  let i = y * lg_p.w + x;
  let orig = lg_io[i];
  if (orig == 0u) { return; }
  var r = f32((orig >> 24u) & 255u);
  var g = f32((orig >> 16u) & 255u);
  var b = f32((orig >> 8u) & 255u);

  if (lg_p.has_lut != 0u && lg_p.lut_amount > 0.0) {
    let s = lg_p.lut_size;
    let n_f = f32(s - 1u);
    let fr = (r / 255.0) * n_f;
    let fg = (g / 255.0) * n_f;
    let fb = (b / 255.0) * n_f;
    let r0 = min(s - 2u, u32(floor(fr)));
    let g0 = min(s - 2u, u32(floor(fg)));
    let b0 = min(s - 2u, u32(floor(fb)));
    let tr = fr - f32(r0);
    let tg = fg - f32(g0);
    let tb = fb - f32(b0);
    let i000 = 3u * (r0 + g0 * s + b0 * s * s);
    let dr = 3u;
    let dg = 3u * s;
    let db = 3u * s * s;

    var out_c = vec3<f32>(0.0);
    for (var ch = 0u; ch < 3u; ch = ch + 1u) {
      let idx = i000 + ch;
      let x00 = lg_lut[idx] + (lg_lut[idx + dr] - lg_lut[idx]) * tr;
      let x10 = lg_lut[idx + dg] + (lg_lut[idx + dg + dr] - lg_lut[idx + dg]) * tr;
      let x01 = lg_lut[idx + db] + (lg_lut[idx + db + dr] - lg_lut[idx + db]) * tr;
      let x11 = lg_lut[idx + db + dg] + (lg_lut[idx + db + dg + dr] - lg_lut[idx + db + dg]) * tr;
      let y0 = x00 + (x10 - x00) * tg;
      let y1 = x01 + (x11 - x01) * tg;
      let val = 255.0 * (y0 + (y1 - y0) * tb);
      if (ch == 0u) { out_c.x = val; }
      else if (ch == 1u) { out_c.y = val; }
      else { out_c.z = val; }
    }
    let la = lg_p.lut_amount;
    r = f32(round_byte(r + (out_c.x - r) * la));
    g = f32(round_byte(g + (out_c.y - g) * la));
    b = f32(round_byte(b + (out_c.z - b) * la));
  }

  if (lg_p.grain_amount > 0.0) {
    let bx = x / lg_p.k_px;
    let by = y / lg_p.k_px;
    let h = pxl_hash(bx, by, lg_p.grain_seed);
    let z = lg_p.grain_amount * 255.0 * ((f32(h) / 4294967296.0) * 2.0 - 1.0);
    let l = round_byte(0.2126 * r + 0.7152 * g + 0.0722 * b);
    let mid = 0.5 - 0.5 * cos(6.283185307179586 * f32(l) / 255.0);
    let d = z * mid;
    r = f32(round_byte(r + d));
    g = f32(round_byte(g + d));
    b = f32(round_byte(b + d));
  }

  lg_io[i] = (u32(r) << 24u) | (u32(g) << 16u) | (u32(b) << 8u) | (orig & 255u);
}
