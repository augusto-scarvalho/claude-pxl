// Wave 12: GPU nearest-neighbour Img.scale() + 16x16 tile-binned mesh face rasterizer
// (with block-mode sampling, texture alpha-hole test, and workgroup UV bounds reduction for SunMap).

// ================================================================
// Entry 1: Nearest-neighbour Img.scale() (RGBA + optional emit + norm)
// ================================================================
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

@group(0) @binding(0) var<uniform> u_sc: ScaleUni;
@group(0) @binding(1) var<storage, read> sc_src_rgba: array<u32>;
@group(0) @binding(2) var<storage, read_write> sc_dst_rgba: array<u32>;
@group(0) @binding(3) var<storage, read> sc_src_emit: array<u32>;
@group(0) @binding(4) var<storage, read_write> sc_dst_emit: array<u32>;
@group(0) @binding(5) var<storage, read> sc_src_norm: array<u32>;
@group(0) @binding(6) var<storage, read_write> sc_dst_norm: array<u32>;

@compute @workgroup_size(16, 16, 1)
fn scale_img(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= u_sc.dst_w || y >= u_sc.dst_h) { return; }
  let sx = x / u_sc.s;
  let sy = y / u_sc.s;
  let di = y * u_sc.dst_w + x;
  let si = sy * u_sc.src_w + sx;
  sc_dst_rgba[di] = sc_src_rgba[si];
  if (u_sc.has_emit != 0u) {
    let eb = (sc_src_emit[si >> 2u] >> ((si & 3u) * 8u)) & 0xFFu;
    sc_dst_emit[di] = eb;
  }
  if (u_sc.has_norm != 0u) {
    sc_dst_norm[di] = sc_src_norm[si];
  }
}

// ================================================================
// Entry 2: 16x16 Tile-Binned Perspective Mesh Face Rasterizer
// Exact parity with src/core/mesh.ts:381-473 (including Bk > 1 block mode,
// texture alpha holes, pre-existing over depth, and SunMap UV bounds).
// ================================================================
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

// 128 bytes (8 x 16-byte rows) — all triangle + hole-test data inline for zero indirection
struct TriDesc {
  // Row 0
  face_idx: u32,
  block: u32,
  tex_off: u32,
  tex_wh: u32, // low 16: w, high 16: h
  // Row 1
  uv_flags: u32, // bits 0..1: ua, bits 2..3: va, bit 4: has_holes
  xa: i32,
  xb: i32,
  ya: i32,
  // Row 2
  yb: i32,
  su: f32,
  sv: f32,
  u0: f32,
  // Row 3
  v0: f32,
  ax: f32,
  ay: f32,
  az: f32,
  // Row 4
  bax: f32,
  bay: f32,
  bz: f32,
  inv_area: f32,
  // Row 5
  dax: f32,
  day: f32,
  dz: f32,
  _p1: f32,
  // Row 6
  az0: f32,
  az1: f32,
  az2: f32,
  bz0: f32,
  // Row 7
  bz1: f32,
  bz2: f32,
  dz0: f32,
  dz1: f32,
  // Row 8 (padded to 16 bytes -> 144 bytes total)
  dz2: f32,
  _p2: f32,
  _p3: f32,
  _p4: f32,
}

@group(0) @binding(0) var<uniform> u_r: RasterUni;
@group(0) @binding(1) var<storage, read> tris: array<TriDesc>;
@group(0) @binding(2) var<storage, read> tile_data: array<u32>; // [tile_offsets (tiles+1), tile_tris...]
@group(0) @binding(3) var<storage, read> tex_data: array<u32>;
@group(0) @binding(4) var<storage, read> prev_depth: array<f32>;
@group(0) @binding(5) var<storage, read_write> out_depth: array<f32>;
@group(0) @binding(6) var<storage, read_write> out_who: array<i32>;
@group(0) @binding(7) var<storage, read_write> out_pos: array<vec4<f32>>;
@group(1) @binding(0) var<storage, read_write> tile_uv_bounds: array<vec4<f32>>;

var<workgroup> wg_min_u: array<f32, 256>;
var<workgroup> wg_max_u: array<f32, 256>;
var<workgroup> wg_min_v: array<f32, 256>;
var<workgroup> wg_max_v: array<f32, 256>;

fn pos_mod_f(v: f32, m: u32) -> u32 {
  let mf = f32(m);
  let f = floor(v);
  let r = i32(f - floor(f / mf) * mf);
  if (r < 0) { return u32(r + i32(m)); }
  if (r >= i32(m)) { return u32(r - i32(m)); }
  return u32(r);
}

@compute @workgroup_size(16, 16, 1)
fn mesh_raster_faces(
  @builtin(workgroup_id) wgid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32,
) {
  let tx = wgid.x;
  let ty = wgid.y;
  if (tx >= u_r.tiles_x || ty >= u_r.tiles_y) { return; }
  let tile_id = ty * u_r.tiles_x + tx;
  let num_tiles = u_r.tiles_x * u_r.tiles_y;
  let list_base = num_tiles + 1u;
  let t_start = tile_data[tile_id];
  let t_end = tile_data[tile_id + 1u];

  let x = tx * 16u + lid.x;
  let y = ty * 16u + lid.y;
  let in_bounds = x < u_r.w && y < u_r.h;

  var best_z: f32 = 1e9;
  var best_who: i32 = -1;
  var best_pos: vec3<f32> = vec3<f32>(0.0);

  if (in_bounds) {
    let idx = y * u_r.w + x;
    if (u_r.has_prev_depth != 0u) {
      let pd = prev_depth[idx];
      if (pd < 1e30) {
        best_z = pd + u_r.cam_off;
        best_who = -2;
      }
    }

    let cx = i32(x) + u_r.x0;
    let cy = i32(y) + u_r.y0;
    let cx_f = f32(cx);
    let cy_f = f32(cy);

    for (var ti: u32 = t_start; ti < t_end; ti = ti + 1u) {
      let tr = tris[tile_data[list_base + ti]];
      if (cx < tr.xa || cx > tr.xb || cy < tr.ya || cy > tr.yb) { continue; }

      var px: f32;
      var py: f32;
      if (tr.block > 1u) {
        let bk = f32(tr.block);
        px = floor(cx_f / bk) * bk + bk * 0.5;
        py = floor(cy_f / bk) * bk + bk * 0.5;
      } else {
        px = cx_f + 0.5;
        py = cy_f + 0.5;
      }

      let dx = px - tr.ax;
      let dy = py - tr.ay;
      let w1 = (tr.dax * dy - tr.day * dx) * -tr.inv_area;
      let w2 = (tr.bax * dy - tr.bay * dx) * tr.inv_area;
      let w0 = 1.0 - w1 - w2;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) { continue; }

      let z = 1.0 / (w0 * tr.az + w1 * tr.bz + w2 * tr.dz);
      if (z >= best_z) { continue; }

      let X = (w0 * tr.az0 + w1 * tr.bz0 + w2 * tr.dz0) * z;
      let Y = (w0 * tr.az1 + w1 * tr.bz1 + w2 * tr.dz1) * z;
      let Z = (w0 * tr.az2 + w1 * tr.bz2 + w2 * tr.dz2) * z;

      if ((tr.uv_flags & 16u) != 0u) {
        let ua = tr.uv_flags & 3u;
        let va = (tr.uv_flags >> 2u) & 3u;
        let pu = select(select(Z, Y, ua == 1u), X, ua == 0u);
        let pv = select(select(Z, Y, va == 1u), X, va == 0u);
        let tu = (pu - tr.u0) * tr.su + 1e-6;
        let tv = (-pv - tr.v0) * tr.sv + 1e-6;
        let tw = tr.tex_wh & 0xFFFFu;
        let th = tr.tex_wh >> 16u;
        let q = pos_mod_f(tv, th) * tw + pos_mod_f(tu, tw);
        if ((tex_data[tr.tex_off + q] & 255u) < 128u) { continue; }
      }

      best_z = z;
      best_who = i32(tr.face_idx);
      best_pos = vec3<f32>(X, Y, Z);
    }

    out_depth[idx] = best_z;
    out_who[idx] = best_who;
    out_pos[idx] = vec4<f32>(best_pos, 0.0);
  }

  // Optional parallel workgroup reduction of (u, v) bounds for SunMap (every 4th pixel: i % 4 == 0)
  if (u_r.want_sun_bounds != 0u) {
    var lu_min: f32 = 1e30;
    var lu_max: f32 = -1e30;
    var lv_min: f32 = 1e30;
    var lv_max: f32 = -1e30;
    if (in_bounds && best_who >= 0) {
      let idx = y * u_r.w + x;
      if ((idx & 3u) == 0u) {
        let u = best_pos.x * u_r.e1_x + best_pos.y * u_r.e1_y + best_pos.z * u_r.e1_z;
        let v = best_pos.x * u_r.e2_x + best_pos.y * u_r.e2_y + best_pos.z * u_r.e2_z;
        lu_min = u;
        lu_max = u;
        lv_min = v;
        lv_max = v;
      }
    }
    wg_min_u[lidx] = lu_min;
    wg_max_u[lidx] = lu_max;
    wg_min_v[lidx] = lv_min;
    wg_max_v[lidx] = lv_max;
    workgroupBarrier();

    for (var s: u32 = 128u; s > 0u; s = s >> 1u) {
      if (lidx < s) {
        wg_min_u[lidx] = min(wg_min_u[lidx], wg_min_u[lidx + s]);
        wg_max_u[lidx] = max(wg_max_u[lidx], wg_max_u[lidx + s]);
        wg_min_v[lidx] = min(wg_min_v[lidx], wg_min_v[lidx + s]);
        wg_max_v[lidx] = max(wg_max_v[lidx], wg_max_v[lidx + s]);
      }
      workgroupBarrier();
    }
    if (lidx == 0u) {
      tile_uv_bounds[tile_id] = vec4<f32>(wg_min_u[0], wg_max_u[0], wg_min_v[0], wg_max_v[0]);
    }
  }
}

// ================================================================
// Entry 3: Wave 15B — GPU SunMap 16x16 tile-binned rasterizer
// Rasterizes face triangles (solid or alpha-holed) + opaque/veil sprite quads
// directly into the VRAM `sun_lamps` buffer before `mesh_shade_faces`.
// ================================================================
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

// 128 bytes (32 u32s)
struct SunTriDesc {
  // Row 0
  who_id: i32,
  // bits 0..1: mode (0=solid face, 1=holed face, 2=opaque sprite, 3=veil sprite)
  // bit 2: sprite tri1 (tl,br,bl) vs tri0 (tl,tr,br)
  // bits 4..5: ua, bits 6..7: va
  mode_flags: u32,
  tex_off: u32,
  tex_wh: u32, // low 16: w, high 16: h
  // Row 1
  xa: i32,
  xb: i32,
  ya: i32,
  yb: i32,
  // Row 2
  ax: f32,
  ay: f32,
  az: f32,
  bz: f32,
  // Row 3
  dz: f32,
  d1x: f32,
  d1y: f32,
  d2x: f32,
  // Row 4
  d2y: f32,
  veil: f32,
  su: f32,
  sv: f32,
  // Row 5
  a_wx: f32,
  a_wy: f32,
  a_wz: f32,
  u0_f: f32,
  // Row 6
  b_wx: f32,
  b_wy: f32,
  b_wz: f32,
  v0_f: f32,
  // Row 7
  d_wx: f32,
  d_wy: f32,
  d_wz: f32,
  _p0: f32,
}

@group(0) @binding(0) var<uniform> u_sr: SunRasterUni;
@group(0) @binding(1) var<storage, read> sr_tris: array<SunTriDesc>;
@group(0) @binding(2) var<storage, read> sr_tiles: array<u32>;
@group(0) @binding(3) var<storage, read> sr_tex_ramps: array<u32>;
@group(0) @binding(4) var<storage, read> sr_sp_atlas: array<u32>;
@group(0) @binding(5) var<storage, read_write> sr_sun_lamps: array<u32>;

@compute @workgroup_size(16, 16, 1)
fn sun_raster(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= u_sr.sun_w || y >= u_sr.sun_h) { return; }

  let tx = x >> 4u;
  let ty = y >> 4u;
  let tile_id = ty * u_sr.tiles_x + tx;
  let num_tiles = u_sr.tiles_x * u_sr.tiles_y;
  let start = sr_tiles[tile_id];
  let end = sr_tiles[tile_id + 1u];
  let list_base = num_tiles + 1u;

  var best_z: f32 = 1e37;
  var best_who: i32 = -1;
  var best_vz: f32 = 1e37;
  var best_va: f32 = 0.0;

  let xi = i32(x);
  let yi = i32(y);
  let px = f32(x) + 0.5;
  let py = f32(y) + 0.5;

  for (var idx_p = start; idx_p < end; idx_p = idx_p + 1u) {
    let ti = sr_tiles[list_base + idx_p];
    let tr = sr_tris[ti];
    if (xi < tr.xa || xi > tr.xb || yi < tr.ya || yi > tr.yb) { continue; }

    let dx = px - tr.ax;
    let dy = py - tr.ay;
    let w1 = tr.d1y * dy + tr.d1x * dx;
    let w2 = tr.d2y * dy + tr.d2x * dx;
    let w0 = 1.0 - w1 - w2;
    if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) { continue; }

    let z = w0 * tr.az + w1 * tr.bz + w2 * tr.dz;
    let mode = tr.mode_flags & 3u;
    if (mode != 3u && z >= best_z) { continue; }

    if (mode == 0u) {
      best_z = z;
      best_who = tr.who_id;
    } else if (mode == 1u) {
      let X = w0 * tr.a_wx + w1 * tr.b_wx + w2 * tr.d_wx;
      let Y = w0 * tr.a_wy + w1 * tr.b_wy + w2 * tr.d_wy;
      let Z = w0 * tr.a_wz + w1 * tr.b_wz + w2 * tr.d_wz;
      let ua = (tr.mode_flags >> 4u) & 3u;
      let va = (tr.mode_flags >> 6u) & 3u;
      let pu = select(select(Z, Y, ua == 1u), X, ua == 0u);
      let pv = select(select(Z, Y, va == 1u), X, va == 0u);
      let tu = (pu - tr.u0_f) * tr.su + 1e-6;
      let tv = (-pv - tr.v0_f) * tr.sv + 1e-6;
      let tw = tr.tex_wh & 0xFFFFu;
      let th = tr.tex_wh >> 16u;
      let q = pos_mod_f(tv, th) * tw + pos_mod_f(tu, tw);
      if ((sr_tex_ramps[tr.tex_off + q] & 255u) < 128u) { continue; }
      best_z = z;
      best_who = tr.who_id;
    } else {
      let sw = tr.tex_wh & 0xFFFFu;
      let sh = tr.tex_wh >> 16u;
      let is_tri1 = (tr.mode_flags & 4u) != 0u;
      let u = select((w1 + w2) * f32(sw), w1 * f32(sw), is_tri1);
      let v = select(w2 * f32(sh), (w1 + w2) * f32(sh), is_tri1);
      if (u < 0.0 || v < 0.0 || u >= f32(sw) || v >= f32(sh)) { continue; }
      let ix = u32(floor(u));
      let iy = u32(floor(v));
      let alpha = sr_sp_atlas[tr.tex_off + iy * sw + ix] & 255u;
      if (mode == 2u) {
        if (alpha < 128u) { continue; }
        best_z = z;
        best_who = tr.who_id;
      } else {
        let ka = (f32(alpha) / 255.0) * tr.veil;
        if (ka <= 0.0) { continue; }
        if (z < best_vz) { best_vz = z; }
        if (ka > best_va) { best_va = ka; }
      }
    }
  }

  let i = y * u_sr.sun_w + x;
  sr_sun_lamps[i] = bitcast<u32>(best_z);
  sr_sun_lamps[u_sr.sun_who_off + i] = bitcast<u32>(best_who);
  if (u_sr.has_veil != 0u) {
    sr_sun_lamps[u_sr.sun_vd_off + i] = bitcast<u32>(best_vz);
    sr_sun_lamps[u_sr.sun_va_off + i] = bitcast<u32>(best_va);
  }
}
