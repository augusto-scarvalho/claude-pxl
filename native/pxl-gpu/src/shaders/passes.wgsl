// Wave 13 compute shaders:
// 1. lighting_shade  — Terraria-style full-resolution per-pixel lighting + normal-map relief
// 2. glow_gather     — coarse-tile-accelerated circular max-falloff glow gather
// 3. glow_composite  — screen-blend glow composite onto RGBA output
// 4. splats_raster   — 16x16 tile-binned front-to-back 3DGS ellipse rasterizer
//
// NOTE: Avoid signed `%` in WGSL (Naga/Vulkan SPIR-V quirk); all index ops here are unsigned.

fn byte_u32(v: f32) -> u32 {
  return u32(clamp(floor(v + 0.5), 0.0, 255.0));
}

// ---------------------------------------------------------------------------
// 1. lighting_shade
// ---------------------------------------------------------------------------

struct LightParams {
  w: u32,
  h: u32,
  gw: u32,
  gh: u32,
  cell: u32,
  smooth_on: u32,
  has_norm: u32,
  has_unlit: u32,
  num_sources: u32,
  num_emit: u32,
  unlit_word_off: u32,
  _p0: u32,
  relief: f32,
  amb_r: f32,
  amb_g: f32,
  amb_b: f32,
};

struct LightSourceDesc {
  pos_kind: vec4<f32>, // xyz = lamp pos (w < 0.5) or unit dir (w >= 0.5)
  rgb_pad: vec4<f32>,  // xyz = rgb
};

@group(0) @binding(0) var<uniform> lu: LightParams;
@group(0) @binding(1) var<storage, read> light_img: array<u32>;
@group(0) @binding(2) var<storage, read> light_fields: array<f32>;
@group(0) @binding(3) var<storage, read> light_sources: array<LightSourceDesc>;
@group(0) @binding(4) var<storage, read> light_norm: array<u32>;
@group(0) @binding(5) var<storage, read> light_aux: array<u32>;
@group(0) @binding(6) var<storage, read_write> light_out: array<u32>;
@group(0) @binding(7) var<storage, read_write> light_map: array<u32>;

fn read_norm_i8(byte_idx: u32) -> i32 {
  let word = light_norm[byte_idx >> 2u];
  let sh = (byte_idx & 3u) * 8u;
  let u = (word >> sh) & 255u;
  return select(i32(u), i32(u) - 256, u >= 128u);
}

fn read_unlit_u8(byte_idx: u32) -> u32 {
  let word = light_aux[lu.unlit_word_off + (byte_idx >> 2u)];
  let sh = (byte_idx & 3u) * 8u;
  return (word >> sh) & 255u;
}

fn sample_light_field(base: u32, stride: u32, x: u32, y: u32, k: u32) -> f32 {
  if (lu.smooth_on == 0u) {
    let cx = x / lu.cell;
    let cy = y / lu.cell;
    return light_fields[base + (cy * lu.gw + cx) * stride + k];
  }
  let fx = clamp((f32(x) + 0.5) / f32(lu.cell) - 0.5, 0.0, f32(lu.gw - 1u));
  let fy = clamp((f32(y) + 0.5) / f32(lu.cell) - 0.5, 0.0, f32(lu.gh - 1u));
  let x0 = u32(floor(fx));
  let y0 = u32(floor(fy));
  let x1 = min(lu.gw - 1u, x0 + 1u);
  let y1 = min(lu.gh - 1u, y0 + 1u);
  let tx = fx - f32(x0);
  let ty = fy - f32(y0);
  let v00 = light_fields[base + (y0 * lu.gw + x0) * stride + k];
  let v10 = light_fields[base + (y0 * lu.gw + x1) * stride + k];
  let v01 = light_fields[base + (y1 * lu.gw + x0) * stride + k];
  let v11 = light_fields[base + (y1 * lu.gw + x1) * stride + k];
  return (v00 * (1.0 - tx) + v10 * tx) * (1.0 - ty) + (v01 * (1.0 - tx) + v11 * tx) * ty;
}

@compute @workgroup_size(16, 16)
fn lighting_shade(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= lu.w || y >= lu.h) {
    return;
  }
  let i = y * lu.w + x;

  var lr: f32;
  var lg: f32;
  var lb: f32;

  var use_relief = false;
  var nx_i = 0;
  var ny_i = 0;
  var nz_i = 0;
  if (lu.has_norm != 0u && lu.relief > 0.0) {
    nz_i = read_norm_i8(i * 3u + 2u);
    if (nz_i > 0) {
      use_relief = true;
      nx_i = read_norm_i8(i * 3u);
      ny_i = read_norm_i8(i * 3u + 1u);
    }
  }

  if (use_relief) {
    let nx = f32(nx_i) / 127.0;
    let ny = f32(ny_i) / 127.0;
    let nz = f32(nz_i) / 127.0;
    lr = lu.amb_r;
    lg = lu.amb_g;
    lb = lu.amb_b;
    let n_cells = lu.gw * lu.gh;
    let src_base = n_cells * 3u;
    let px_c = f32(x) + 0.5;
    let py_c = f32(y) + 0.5;
    for (var s = 0u; s < lu.num_sources; s = s + 1u) {
      let v = sample_light_field(src_base + s * n_cells, 1u, x, y, 0u);
      if (v <= 0.0) {
        continue;
      }
      let sd = light_sources[s];
      var dx: f32;
      var dy: f32;
      var dz: f32;
      if (sd.pos_kind.w < 0.5) {
        let ux = sd.pos_kind.x - px_c;
        let uy = sd.pos_kind.y - py_c;
        let uz = sd.pos_kind.z;
        let l = sqrt(ux * ux + uy * uy + uz * uz);
        let dl = select(1.0, l, l > 0.0);
        dx = ux / dl;
        dy = uy / dl;
        dz = uz / dl;
      } else {
        dx = sd.pos_kind.x;
        dy = sd.pos_kind.y;
        dz = sd.pos_kind.z;
      }
      let f = v * max(0.0, 1.0 + lu.relief * (max(0.0, nx * dx + ny * dy + nz * dz) - dz));
      lr = max(lr, f * sd.rgb_pad.x);
      lg = max(lg, f * sd.rgb_pad.y);
      lb = max(lb, f * sd.rgb_pad.z);
    }
  } else {
    lr = sample_light_field(0u, 3u, x, y, 0u);
    lg = sample_light_field(0u, 3u, x, y, 1u);
    lb = sample_light_field(0u, 3u, x, y, 2u);
  }

  light_map[i] = (byte_u32(lr * 255.0) << 24u) | (byte_u32(lg * 255.0) << 16u) | (byte_u32(lb * 255.0) << 8u) | 255u;

  let c = light_img[i];
  if (c == 0u) {
    light_out[i] = 0u;
    return;
  }
  if (lu.has_unlit != 0u && read_unlit_u8(i) != 0u) {
    light_out[i] = c;
    return;
  }
  for (var e = 0u; e < lu.num_emit; e = e + 1u) {
    if (light_aux[e] == c) {
      light_out[i] = c;
      return;
    }
  }

  let r = f32((c >> 24u) & 255u);
  let g = f32((c >> 16u) & 255u);
  let b = f32((c >> 8u) & 255u);
  let a = c & 255u;
  light_out[i] = (byte_u32(r * lr) << 24u) | (byte_u32(g * lg) << 16u) | (byte_u32(b * lb) << 8u) | a;
}

// ---------------------------------------------------------------------------
// 2 & 3. glow_gather + glow_composite
// ---------------------------------------------------------------------------

struct GlowParams {
  w: u32,
  h: u32,
  gw: u32,
  gh: u32,
  k_pix: u32,
  r_int: u32,
  tw: u32,
  th: u32,
  bands: u32,
  single_color: u32,
  num_skip: u32,
  _p0: u32,
  r_f: f32,
  strength: f32,
  tr: f32,
  tg: f32,
  tb: f32,
  _p1: f32,
  _p2: f32,
  _p3: f32,
};

@group(0) @binding(0) var<uniform> gp: GlowParams;
@group(0) @binding(1) var<storage, read> glow_cell_src: array<u32>;
@group(0) @binding(2) var<storage, read> glow_tile_has: array<u32>;
@group(0) @binding(3) var<storage, read_write> glow_weight: array<f32>;
@group(0) @binding(4) var<storage, read_write> glow_rgb: array<f32>;

@compute @workgroup_size(16, 16)
fn glow_gather(@builtin(global_invocation_id) gid: vec3<u32>) {
  let gx = gid.x;
  let gy = gid.y;
  if (gx >= gp.gw || gy >= gp.gh) {
    return;
  }
  let r_i = i32(gp.r_int);
  let min_x = u32(max(0, i32(gx) - r_i));
  let max_x = u32(min(i32(gp.gw) - 1, i32(gx) + r_i));
  let min_y = u32(max(0, i32(gy) - r_i));
  let max_y = u32(min(i32(gp.gh) - 1, i32(gy) + r_i));

  let tx0 = min_x >> 4u;
  let tx1 = max_x >> 4u;
  let ty0 = min_y >> 4u;
  let ty1 = max_y >> 4u;

  var best_w = 0.0;
  var best_r = 0.0;
  var best_g = 0.0;
  var best_b = 0.0;
  let r_sq = gp.r_f * gp.r_f;
  let rp1 = gp.r_f + 1.0;

  for (var ty = ty0; ty <= ty1; ty = ty + 1u) {
    let trow = ty * gp.tw;
    let sy0 = max(min_y, ty << 4u);
    let sy1 = min(max_y, (ty << 4u) + 15u);
    for (var tx = tx0; tx <= tx1; tx = tx + 1u) {
      if (glow_tile_has[trow + tx] == 0u) {
        continue;
      }
      let sx0 = max(min_x, tx << 4u);
      let sx1 = min(max_x, (tx << 4u) + 15u);
      for (var sy = sy0; sy <= sy1; sy = sy + 1u) {
        let srow = sy * gp.gw;
        let dy = f32(i32(sy) - i32(gy));
        let dy2 = dy * dy;
        for (var sx = sx0; sx <= sx1; sx = sx + 1u) {
          let eff = glow_cell_src[srow + sx];
          if (eff == 0u) {
            continue;
          }
          let dx = f32(i32(sx) - i32(gx));
          let d2 = dx * dx + dy2;
          if (d2 > r_sq) {
            continue;
          }
          let d = sqrt(d2);
          if (d > gp.r_f) {
            continue;
          }
          let t = 1.0 - d / rp1;
          var f = t * t;
          if (gp.bands > 0u) {
            f = ceil(f * f32(gp.bands)) / f32(gp.bands);
          }
          if (f > best_w) {
            best_w = f;
          }
          if (gp.single_color == 0u) {
            let cr = f32((eff >> 24u) & 255u);
            let cg = f32((eff >> 16u) & 255u);
            let cb = f32((eff >> 8u) & 255u);
            best_r = max(best_r, f * cr);
            best_g = max(best_g, f * cg);
            best_b = max(best_b, f * cb);
          }
        }
      }
    }
  }

  let gi = gy * gp.gw + gx;
  glow_weight[gi] = best_w;
  if (gp.single_color == 0u) {
    glow_rgb[gi * 3u] = best_r;
    glow_rgb[gi * 3u + 1u] = best_g;
    glow_rgb[gi * 3u + 2u] = best_b;
  }
}

@group(0) @binding(1) var<storage, read> glow_img: array<u32>;
@group(0) @binding(2) var<storage, read> glow_keyed: array<u32>;
@group(0) @binding(3) var<storage, read> glow_skip: array<u32>;
@group(0) @binding(4) var<storage, read> glow_weight_ro: array<f32>;
@group(0) @binding(5) var<storage, read> glow_rgb_ro: array<f32>;
@group(0) @binding(6) var<storage, read_write> glow_out: array<u32>;

@compute @workgroup_size(16, 16)
fn glow_composite(@builtin(global_invocation_id) gid: vec3<u32>) {
  let px = gid.x;
  let py = gid.y;
  if (px >= gp.w || py >= gp.h) {
    return;
  }
  let i = py * gp.w + px;
  let c = glow_img[i];
  if (c == 0u) {
    glow_out[i] = 0u;
    return;
  }
  let kc = glow_keyed[i];
  for (var s = 0u; s < gp.num_skip; s = s + 1u) {
    if (glow_skip[s] == kc) {
      glow_out[i] = c;
      return;
    }
  }
  let gx = px / gp.k_pix;
  let gy = py / gp.k_pix;
  let gi = gy * gp.gw + gx;
  let wt = glow_weight_ro[gi];
  if (wt == 0.0) {
    glow_out[i] = c;
    return;
  }

  let br = f32((c >> 24u) & 255u);
  let bg = f32((c >> 16u) & 255u);
  let bb = f32((c >> 8u) & 255u);
  let a = c & 255u;

  var gr: f32;
  var gg: f32;
  var gb: f32;
  if (gp.single_color != 0u) {
    gr = wt * gp.tr;
    gg = wt * gp.tg;
    gb = wt * gp.tb;
  } else {
    gr = glow_rgb_ro[gi * 3u];
    gg = glow_rgb_ro[gi * 3u + 1u];
    gb = glow_rgb_ro[gi * 3u + 2u];
  }

  let sr = 255.0 - ((255.0 - br) * (255.0 - min(255.0, gr * gp.strength))) / 255.0;
  let sg = 255.0 - ((255.0 - bg) * (255.0 - min(255.0, gg * gp.strength))) / 255.0;
  let sb = 255.0 - ((255.0 - bb) * (255.0 - min(255.0, gb * gp.strength))) / 255.0;
  glow_out[i] = (byte_u32(sr) << 24u) | (byte_u32(sg) << 16u) | (byte_u32(sb) << 8u) | a;
}

// ---------------------------------------------------------------------------
// 4. splats_raster
// ---------------------------------------------------------------------------

struct SplatParams {
  gw: u32,
  gh: u32,
  tiles_x: u32,
  tiles_y: u32,
  num_mats: u32,
  use_sh: u32,
  has_behind: u32,
  hard_disc: u32,
};

struct SplatDesc {
  pos_dep_a0: vec4<f32>, // ux, uy, dep, a0
  conic_tone: vec4<f32>, // k0, k1, k2, tone
  sh_mat: vec4<f32>,     // sr, sg, sb, f32(mi)
  bbox: vec4<i32>,       // xMin, yMin, xMax, yMax
};

@group(0) @binding(0) var<uniform> sp: SplatParams;
@group(0) @binding(1) var<storage, read> splat_descs: array<SplatDesc>;
@group(0) @binding(2) var<storage, read> splat_tiles: array<u32>;
@group(0) @binding(3) var<storage, read> splat_behind: array<f32>;
@group(0) @binding(4) var<storage, read_write> splat_out_main: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> splat_out_sh: array<vec4<f32>>;

@compute @workgroup_size(16, 16)
fn splats_raster(@builtin(global_invocation_id) gid: vec3<u32>) {
  let gx = gid.x;
  let gy = gid.y;
  if (gx >= sp.gw || gy >= sp.gh) {
    return;
  }
  let j = gy * sp.gw + gx;
  let tile_idx = (gy >> 4u) * sp.tiles_x + (gx >> 4u);
  let start = splat_tiles[tile_idx];
  let end = splat_tiles[tile_idx + 1u];
  let idx_base = sp.tiles_x * sp.tiles_y + 1u;
  let behind_z = select(1e37, splat_behind[j], sp.has_behind != 0u);

  var T = 1.0;
  var lt = 0.0;
  var acc_r = 0.0;
  var acc_g = 0.0;
  var acc_b = 0.0;
  var has_front = false;
  var front_val = 0.0;
  var mw: array<f32, 16>;
  for (var m = 0u; m < 16u; m = m + 1u) {
    mw[m] = 0.0;
  }

  let gx_i = i32(gx);
  let gy_i = i32(gy);
  let gx_c = f32(gx) + 0.5;
  let gy_c = f32(gy) + 0.5;
  let min_a = 1.0 / 255.0;

  for (var p = start; p < end; p = p + 1u) {
    if (T < 0.01) {
      break;
    }
    let si = splat_tiles[idx_base + p];
    let s = splat_descs[si];
    if (gx_i < s.bbox.x || gx_i > s.bbox.z || gy_i < s.bbox.y || gy_i > s.bbox.w) {
      continue;
    }
    let dep = s.pos_dep_a0.z;
    if (dep > behind_z) {
      continue;
    }
    let dx = gx_c - s.pos_dep_a0.x;
    let dy = gy_c - s.pos_dep_a0.y;
    let q = s.conic_tone.x * dx * dx + 2.0 * s.conic_tone.y * dx * dy + s.conic_tone.z * dy * dy;
    var a: f32;
    if (sp.hard_disc != 0u) {
      if (q > 2.25) {
        continue;
      }
      a = min(0.99, s.pos_dep_a0.w);
    } else {
      a = min(0.99, s.pos_dep_a0.w * exp(-0.5 * q));
    }
    if (a < min_a) {
      continue;
    }
    let wgt = T * a;
    if (sp.use_sh != 0u) {
      acc_r = acc_r + wgt * s.sh_mat.x;
      acc_g = acc_g + wgt * s.sh_mat.y;
      acc_b = acc_b + wgt * s.sh_mat.z;
    }
    lt = lt + wgt * s.conic_tone.w;
    let mi = u32(s.sh_mat.w);
    mw[mi] = mw[mi] + wgt;
    T = T - wgt;
    if (T < 0.5 && !has_front) {
      has_front = true;
      front_val = dep;
    }
  }

  var best = 0u;
  for (var m = 1u; m < sp.num_mats; m = m + 1u) {
    if (mw[m] > mw[best]) {
      best = m;
    }
  }
  let packed_best = f32(best) + select(0.0, 256.0, has_front);
  splat_out_main[j] = vec4<f32>(T, lt, front_val, packed_best);
  if (sp.use_sh != 0u) {
    splat_out_sh[j] = vec4<f32>(acc_r, acc_g, acc_b, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 5 & 6. Wave 16 — GPU GIF k-means assignment & nearest-palette frame indexing
// ---------------------------------------------------------------------------

struct GifUni {
  count: u32,
  pal_len: u32,
  _p0: u32,
  _p1: u32,
};

var<workgroup> wg_gif_pal: array<vec3<i32>, 256>;

@group(0) @binding(0) var<uniform> u_gif: GifUni;
@group(0) @binding(1) var<storage, read> gif_in_u32: array<u32>;
@group(0) @binding(2) var<storage, read> gif_pal: array<u32>;
@group(0) @binding(3) var<storage, read_write> gif_out_u32: array<u32>;

@compute @workgroup_size(256, 1, 1)
fn gif_kmeans_assign(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32,
) {
  if (lidx < u_gif.pal_len) {
    let pc = gif_pal[lidx];
    wg_gif_pal[lidx] = vec3<i32>(i32((pc >> 16u) & 255u), i32((pc >> 8u) & 255u), i32(pc & 255u));
  }
  workgroupBarrier();

  let j = gid.y * (nwg.x * 256u) + gid.x;
  if (j >= u_gif.count) {
    return;
  }
  let c = gif_in_u32[j];
  let r = i32((c >> 16u) & 255u);
  let g = i32((c >> 8u) & 255u);
  let b = i32(c & 255u);
  var best: u32 = 0u;
  var bd: i32 = 1000000000;
  let plen = u_gif.pal_len;
  for (var i: u32 = 0u; i < plen; i = i + 1u) {
    let p = wg_gif_pal[i];
    let dg = p.y - g;
    let d0 = 4 * dg * dg;
    if (d0 >= bd) { continue; }
    let dr = p.x - r;
    let d1 = d0 + 2 * dr * dr;
    if (d1 >= bd) { continue; }
    let db = p.z - b;
    let d = d1 + 3 * db * db;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  gif_out_u32[j] = best;
}

@compute @workgroup_size(256, 1, 1)
fn gif_index_frame(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32,
) {
  if (lidx < u_gif.pal_len) {
    let pc = gif_pal[lidx];
    wg_gif_pal[lidx] = vec3<i32>(i32((pc >> 16u) & 255u), i32((pc >> 8u) & 255u), i32(pc & 255u));
  }
  workgroupBarrier();

  let word_idx = gid.y * (nwg.x * 256u) + gid.x;
  let base = word_idx * 4u;
  if (base >= u_gif.count) {
    return;
  }
  let plen = u_gif.pal_len;
  var packed: u32 = 0u;
  for (var k: u32 = 0u; k < 4u; k = k + 1u) {
    let pi = base + k;
    if (pi >= u_gif.count) { break; }
    let c = gif_in_u32[pi];
    if ((c & 255u) == 0u) {
      continue;
    }
    let r = i32((c >> 24u) & 255u);
    let g = i32((c >> 16u) & 255u);
    let b = i32((c >> 8u) & 255u);
    var best: u32 = 0u;
    var bd: i32 = 1000000000;
    for (var i: u32 = 0u; i < plen; i = i + 1u) {
      let p = wg_gif_pal[i];
      let dg = p.y - g;
      let d0 = 4 * dg * dg;
      if (d0 > bd) { continue; }
      let dr = p.x - r;
      let d1 = d0 + 2 * dr * dr;
      if (d1 > bd) { continue; }
      let db = p.z - b;
      let d = d1 + 3 * db * db;
      if (d < bd || d == 0) {
        bd = d;
        best = i;
      }
    }
    packed = packed | ((best + 1u) << (k * 8u));
  }
  gif_out_u32[word_idx] = packed;
}
