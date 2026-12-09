// Wave 12: GPU mesh face shading (textured + ramp + outlines/creases/rims + SunMap + lamps),
// contact shadows, 16x16 tile-binned 3D billboard sprites (opaque + alpha/add/screen + normal/emit),
// and VRAM-resident depth/emit finalization for direct chaining into post().

const BAYER: array<f32, 16> = array<f32, 16>(
  0.0, 8.0, 2.0, 10.0,
  12.0, 4.0, 14.0, 6.0,
  3.0, 11.0, 1.0, 9.0,
  15.0, 7.0, 13.0, 5.0,
);

fn bayer4(x: i32, y: i32) -> f32 {
  let mx = u32(x) & 3u;
  let my = u32(y) & 3u;
  return (BAYER[my * 4u + mx] + 0.5) / 16.0;
}

fn pos_mod_f(v: f32, m: u32) -> u32 {
  let mf = f32(m);
  let f = floor(v);
  let r = i32(f - floor(f / mf) * mf);
  if (r < 0) { return u32(r + i32(m)); }
  if (r >= i32(m)) { return u32(r - i32(m)); }
  return u32(r);
}

fn srgb_to_lin_u8(v: u32) -> f32 {
  let s = f32(v & 255u) * (1.0 / 255.0);
  if (s <= 0.04045) {
    return s * (1.0 / 12.92);
  }
  return pow((s + 0.055) * (1.0 / 1.055), 2.4);
}

fn lin_to_srgb_u8(v_in: f32) -> u32 {
  let v = clamp(v_in, 0.0, 1.0);
  var s: f32;
  if (v <= 0.0031308) {
    s = 12.92 * v;
  } else {
    s = 1.055 * pow(v, 1.0 / 2.4) - 0.055;
  }
  return u32(clamp(floor(s * 255.0 + 0.5), 0.0, 255.0));
}

fn pack_lin(r: f32, g: f32, b: f32, alpha_src: u32) -> u32 {
  let rb = lin_to_srgb_u8(r);
  let gb = lin_to_srgb_u8(g);
  let bb = lin_to_srgb_u8(b);
  return (rb << 24u) | (gb << 16u) | (bb << 8u) | (alpha_src & 255u);
}

// ================================================================
// Shared lighting + SunMap uniforms (used by face shading & sprites)
// ================================================================
struct LightUni {
  // Screen & camera
  w: u32,
  h: u32,
  x0: i32,
  y0: i32,
  tiles_x: u32,
  tiles_y: u32,
  away: i32,
  has_lit: u32,
  // SunMap
  has_sun_map: u32,
  has_veil: u32,
  sun_w: u32,
  sun_h: u32,
  sun_u0: f32,
  sun_v0: f32,
  sun_cell: f32,
  _p0: f32,
  // SunMap basis & sun direction
  e1_x: f32,
  e1_y: f32,
  e1_z: f32,
  _p1: f32,
  e2_x: f32,
  e2_y: f32,
  e2_z: f32,
  _p2: f32,
  sun_dir_x: f32,
  sun_dir_y: f32,
  sun_dir_z: f32,
  _p3: f32,
  // World Lit colors
  sun_r: f32,
  sun_g: f32,
  sun_b: f32,
  _p4: f32,
  sky_r: f32,
  sky_g: f32,
  sky_b: f32,
  _p5: f32,
  // Camera vectors (for rim & billboard normals)
  cam_up_x: f32,
  cam_up_y: f32,
  cam_up_z: f32,
  _p6: f32,
  right_x: f32,
  right_y: f32,
  right_z: f32,
  _p7: f32,
  front_x: f32,
  front_y: f32,
  front_z: f32,
  _p8: f32,
  // Sun+Lamps packed buffer offsets (in u32s)
  sun_who_off: u32,
  sun_vd_off: u32,
  sun_va_off: u32,
  lamps_off: u32,
  num_lamps: u32,
  num_emit_colors: u32,
  has_depth_test: u32,
  has_faces: u32,
  // Inline emit colors (up to 32 RGBA colors)
  emit_colors: array<vec4<u32>, 8>,
}

// ================================================================
// Entry 1: Shade Faces (textured + ramp + outlines/creases/rims)
// ================================================================
struct FaceDesc {
  nx: f32,
  ny: f32,
  nz: f32,
  light: f32,
  su: f32,
  sv: f32,
  u0: f32,
  v0: f32,
  tex_off: u32,
  tex_wh: u32,
  ramp_off: u32,
  ramp_len: u32,
  edge_col: u32,
  top_col: u32,
  mat_id: u32,
  block: u32,
  // flags: bit0=is_tex, bit1=has_edge, bit2=has_top, bit3=smooth, bits4..5=ua, bits6..7=va
  flags: u32,
  dither: f32,
  _p0: u32,
  _p1: u32,
}

@group(0) @binding(0) var<uniform> u_l: LightUni;
@group(0) @binding(1) var<storage, read_write> sh_rgba: array<u32>;
@group(0) @binding(2) var<storage, read> sh_depth: array<f32>;
@group(0) @binding(3) var<storage, read> sh_who: array<i32>;
@group(0) @binding(4) var<storage, read> sh_pos: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> sh_faces: array<FaceDesc>;
@group(0) @binding(6) var<storage, read> sh_tex_ramps: array<u32>;
@group(0) @binding(7) var<storage, read> sh_sun_lamps: array<u32>;

fn is_emit_color_l(c: u32) -> bool {
  for (var i: u32 = 0u; i < u_l.num_emit_colors; i = i + 1u) {
    let v = u_l.emit_colors[i >> 2u];
    let idx = i & 3u;
    var ec: u32;
    if (idx == 0u) { ec = v.x; }
    else if (idx == 1u) { ec = v.y; }
    else if (idx == 2u) { ec = v.z; }
    else { ec = v.w; }
    if (ec == c) { return true; }
  }
  return false;
}

fn sun_sees_sh(p: vec3<f32>, self_id: i32, slope: f32) -> bool {
  let sx = (p.x * u_l.e1_x + p.y * u_l.e1_y + p.z * u_l.e1_z - u_l.sun_u0) / u_l.sun_cell;
  let sy = (p.x * u_l.e2_x + p.y * u_l.e2_y + p.z * u_l.e2_z - u_l.sun_v0) / u_l.sun_cell;
  if (sx < 0.0 || sy < 0.0 || sx >= f32(u_l.sun_w) || sy >= f32(u_l.sun_h)) {
    return true;
  }
  let idx = u32(floor(sy)) * u_l.sun_w + u32(floor(sx));
  let z = -(p.x * u_l.sun_dir_x + p.y * u_l.sun_dir_y + p.z * u_l.sun_dir_z);
  let lee = u_l.sun_cell * (0.5 + 1.0 / max(0.2, slope)) + 0.005;
  let d = bitcast<f32>(sh_sun_lamps[idx]);
  let w = bitcast<i32>(sh_sun_lamps[u_l.sun_who_off + idx]);
  return !(d < z - lee) || w == self_id;
}

fn sun_val_sh(p: vec3<f32>, self_id: i32, slope: f32) -> f32 {
  if (!sun_sees_sh(p, self_id, slope)) { return 0.0; }
  if (u_l.has_veil == 0u) { return 1.0; }
  let sx = (p.x * u_l.e1_x + p.y * u_l.e1_y + p.z * u_l.e1_z - u_l.sun_u0) / u_l.sun_cell;
  let sy = (p.x * u_l.e2_x + p.y * u_l.e2_y + p.z * u_l.e2_z - u_l.sun_v0) / u_l.sun_cell;
  if (sx < 0.0 || sy < 0.0 || sx >= f32(u_l.sun_w) || sy >= f32(u_l.sun_h)) {
    return 1.0;
  }
  let idx = u32(floor(sy)) * u_l.sun_w + u32(floor(sx));
  let z = -(p.x * u_l.sun_dir_x + p.y * u_l.sun_dir_y + p.z * u_l.sun_dir_z);
  let lee = u_l.sun_cell * (0.5 + 1.0 / max(0.2, slope)) + 0.005;
  let vd = bitcast<f32>(sh_sun_lamps[u_l.sun_vd_off + idx]);
  if (vd < z - lee) {
    return 1.0 - bitcast<f32>(sh_sun_lamps[u_l.sun_va_off + idx]);
  }
  return 1.0;
}

fn shine_sh(c: u32, N: vec3<f32>, p: vec3<f32>, sunlit: f32, wrap: f32) -> u32 {
  if (u_l.num_emit_colors > 0u && is_emit_color_l(c)) { return c; }
  var r = u_l.sky_r;
  var g = u_l.sky_g;
  var b = u_l.sky_b;
  let inv_w = 1.0 / (1.0 + wrap);
  if (sunlit > 0.0) {
    let dt = (N.x * u_l.sun_dir_x + N.y * u_l.sun_dir_y + N.z * u_l.sun_dir_z + wrap) * inv_w;
    if (dt > 0.0) {
      let k = dt * sunlit;
      r = r + u_l.sun_r * k;
      g = g + u_l.sun_g * k;
      b = b + u_l.sun_b * k;
    }
  }
  for (var i: u32 = 0u; i < u_l.num_lamps; i = i + 1u) {
    let lb = u_l.lamps_off + i * 8u;
    let lx = bitcast<f32>(sh_sun_lamps[lb + 0u]);
    let ly = bitcast<f32>(sh_sun_lamps[lb + 1u]);
    let lz = bitcast<f32>(sh_sun_lamps[lb + 2u]);
    let lr = bitcast<f32>(sh_sun_lamps[lb + 3u]);
    let dx = lx - p.x;
    let dy = ly - p.y;
    let dz = lz - p.z;
    let d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= lr * lr) { continue; }
    let d = sqrt(d2);
    let dp = select(1.0, (N.x * dx + N.y * dy + N.z * dz) / d, d > 1e-6);
    let dt = (dp + wrap) * inv_w;
    if (dt <= 0.0) { continue; }
    let u = 1.0 - d / lr;
    let f = u * u * dt;
    r = r + bitcast<f32>(sh_sun_lamps[lb + 4u]) * f;
    g = g + bitcast<f32>(sh_sun_lamps[lb + 5u]) * f;
    b = b + bitcast<f32>(sh_sun_lamps[lb + 6u]) * f;
  }
  return pack_lin(
    srgb_to_lin_u8(c >> 24u) * r,
    srgb_to_lin_u8((c >> 16u) & 255u) * g,
    srgb_to_lin_u8((c >> 8u) & 255u) * b,
    c,
  );
}

fn sample_face_tex(fc: FaceDesc, p: vec3<f32>, k: i32) -> u32 {
  let ua = (fc.flags >> 4u) & 3u;
  let va = (fc.flags >> 6u) & 3u;
  let pu = select(select(p.z, p.y, ua == 1u), p.x, ua == 0u);
  let pv = select(select(p.z, p.y, va == 1u), p.x, va == 0u);
  let tu = (pu - fc.u0) * fc.su + 1e-6;
  let tv = (-pv - fc.v0) * fc.sv + 1e-6;
  let tw = fc.tex_wh & 0xFFFFu;
  let th = fc.tex_wh >> 16u;
  let q = pos_mod_f(tv, th) * tw + pos_mod_f(tu, tw);
  var col = sh_tex_ramps[fc.tex_off + q];
  if (col != 0u && u_l.has_lit != 0u) {
    let N = vec3<f32>(fc.nx, fc.ny, fc.nz);
    let facing = N.x * u_l.sun_dir_x + N.y * u_l.sun_dir_y + N.z * u_l.sun_dir_z;
    var sunlit: f32 = 0.0;
    if (facing > 0.0) {
      sunlit = select(1.0, sun_val_sh(p, k, facing), u_l.has_sun_map != 0u);
    }
    col = shine_sh(col, N, p, sunlit, 0.0);
  }
  return col;
}

@compute @workgroup_size(16, 16, 1)
fn mesh_shade_faces(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= u_l.w || y >= u_l.h) { return; }
  let i = y * u_l.w + x;
  let k = sh_who[i];
  if (k < 0) { return; }

  let fc = sh_faces[u32(k)];
  let p = sh_pos[i].xyz;
  let is_tex = (fc.flags & 1u) != 0u;
  let has_edge = (fc.flags & 2u) != 0u;

  if (is_tex && !has_edge) {
    let col = sample_face_tex(fc, p, k);
    if (col != 0u) {
      sh_rgba[i] = col;
    }
    return;
  }

  let B = i32(fc.block);
  let di = sh_depth[i];
  let N = vec3<f32>(fc.nx, fc.ny, fc.nz);
  let is_smooth = (fc.flags & 8u) != 0u;
  let edge_or_dark = select(sh_tex_ramps[fc.ramp_off], fc.edge_col, has_edge);

  var has_line: bool = false;
  var line_col: u32 = 0u;
  let n_dirs: i32 = select(4, 2, B > 1);
  for (var dir: i32 = 0; dir < n_dirs; dir = dir + 1) {
    var dx: i32;
    var dy: i32;
    if (B > 1) {
      if (dir == 0) { dx = u_l.away * B; dy = 0; }
      else { dx = 0; dy = B; }
    } else {
      if (dir == 0) { dx = 1; dy = 0; }
      else if (dir == 1) { dx = -1; dy = 0; }
      else if (dir == 2) { dx = 0; dy = 1; }
      else { dx = 0; dy = -1; }
    }
    let xx = i32(x) + dx;
    let yy = i32(y) + dy;
    if (xx < 0 || yy < 0 || xx >= i32(u_l.w) || yy >= i32(u_l.h)) { continue; }
    let j = u32(yy) * u_l.w + u32(xx);
    let k2 = sh_who[j];
    if (k2 == k) { continue; }
    if (k2 == -1 || sh_depth[j] > di * 1.06) {
      has_line = true;
      line_col = edge_or_dark;
      break;
    }
    if (k2 >= 0) {
      let fc2 = sh_faces[u32(k2)];
      let same = fc2.mat_id == fc.mat_id;
      if (!same && sh_depth[j] >= di) {
        if (!has_line) { has_line = true; line_col = edge_or_dark; }
      } else if (same && !is_smooth && (N.x * fc2.nx + N.y * fc2.ny + N.z * fc2.nz) < 0.82 && sh_depth[j] >= di) {
        if (!has_line) { has_line = true; line_col = sh_tex_ramps[fc.ramp_off]; }
      }
    } else if (sh_depth[j] >= di) {
      // k2 == -2 (existing depth from over: not same mat)
      if (!has_line) { has_line = true; line_col = edge_or_dark; }
    }
  }

  if (is_tex) {
    if (has_line) {
      sh_rgba[i] = line_col;
    } else {
      let col = sample_face_tex(fc, p, k);
      if (col != 0u) { sh_rgba[i] = col; }
    }
    return;
  }

  if (has_line) {
    sh_rgba[i] = line_col;
    return;
  }

  let bx = i32(floor(f32(i32(x) + u_l.x0) / f32(B)));
  let by = i32(floor(f32(i32(y) + u_l.y0) / f32(B)));
  let rlen = i32(fc.ramp_len);
  var lv = clamp(i32(floor(fc.light * f32(rlen) + (bayer4(bx, by) - 0.5) * fc.dither)), 0, rlen - 1);
  if (u_l.has_sun_map != 0u && u_l.has_lit == 0u) {
    let f = N.x * u_l.sun_dir_x + N.y * u_l.sun_dir_y + N.z * u_l.sun_dir_z;
    if (f > 0.0 && lv > 1 && !sun_sees_sh(p, k, f)) {
      lv = lv - 1;
    }
  }

  let u1_ok = i32(y) >= B;
  let u2_ok = i32(y) >= 2 * B;
  let up1 = select(-1, sh_who[u32(i32(y) - B) * u_l.w + x], u1_ok);
  let up2_idx = u32(i32(y) - 2 * B) * u_l.w + x;
  let up2 = select(-1, sh_who[up2_idx], u2_ok);
  let rim = up1 == k
    && (up2 == -1 || (up2 != k && sh_depth[up2_idx] > di * 1.06))
    && (N.x * u_l.cam_up_x + N.y * u_l.cam_up_y + N.z * u_l.cam_up_z) > -0.3;

  if (rim) {
    if ((fc.flags & 4u) != 0u) {
      sh_rgba[i] = fc.top_col;
    } else {
      sh_rgba[i] = sh_tex_ramps[fc.ramp_off + u32(min(rlen - 1, lv + 1))];
    }
  } else {
    var tx: i32 = 0;
    if ((fc.flags & 16u) != 0u) {
      let bw = i32(fc.tex_wh & 0xFFFFu);
      let bh = i32(fc.tex_wh >> 16u);
      let lx = bx - i32(fc.u0);
      let ly = by - i32(fc.v0);
      if (lx >= 0 && lx < bw && ly >= 0 && ly < bh) {
        let bi = u32(ly * bw + lx);
        let word = sh_tex_ramps[fc.tex_off + (bi >> 2u)];
        let u = (word >> ((bi & 3u) * 8u)) & 255u;
        tx = select(i32(u), i32(u) - 256, u >= 128u);
      }
    }
    sh_rgba[i] = sh_tex_ramps[fc.ramp_off + u32(clamp(lv + tx, 0, rlen - 1))];
  }
}

// ================================================================
// Entry 2: Contact Shadows on Faces
// ================================================================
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

struct ContactShadow {
  fx: f32,
  fz: f32,
  fu: f32,
  r: f32,
  xa: i32,
  xb: i32,
  ya: i32,
  yb: i32,
}

@group(0) @binding(0) var<uniform> u_cs: ContactUni;
@group(0) @binding(1) var<storage, read_write> cs_rgba: array<u32>;
@group(0) @binding(2) var<storage, read> cs_who: array<i32>;
@group(0) @binding(3) var<storage, read> cs_pos: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> cs_shadows: array<ContactShadow>;
@group(0) @binding(5) var<storage, read> cs_step_lut: array<u32>; // triplets: [col, step1, step2]

@compute @workgroup_size(16, 16, 1)
fn mesh_contact_shadows(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= u_cs.w || y >= u_cs.h) { return; }
  let i = y * u_cs.w + x;
  if (cs_who[i] < 0) { return; }
  let p = cs_pos[i].xyz;
  let ix = i32(x);
  let iy = i32(y);

  var shade: u32 = 0u;
  for (var s: u32 = 0u; s < u_cs.num_shadows; s = s + 1u) {
    let sh = cs_shadows[s];
    if (ix < sh.xa || ix > sh.xb || iy < sh.ya || iy > sh.yb) { continue; }
    if (abs(p.z - sh.fu) >= 0.05) { continue; }
    let dist = length(vec2<f32>(p.x - sh.fx, p.y - sh.fz));
    if (dist <= sh.r) {
      let lv = select(1u, 2u, dist <= 0.6 * sh.r);
      if (lv > shade) { shade = lv; }
      if (shade == 2u) { break; }
    }
  }
  if (shade == 0u) { return; }

  let col = cs_rgba[i];
  if (u_cs.has_lit != 0u) {
    let f = select(0.75, 0.55, shade == 2u);
    cs_rgba[i] = pack_lin(
      srgb_to_lin_u8(col >> 24u) * f,
      srgb_to_lin_u8((col >> 16u) & 255u) * f,
      srgb_to_lin_u8((col >> 8u) & 255u) * f,
      col,
    );
  } else {
    for (var t: u32 = 0u; t < u_cs.num_steps; t = t + 1u) {
      if (cs_step_lut[t * 3u] == col) {
        cs_rgba[i] = cs_step_lut[t * 3u + shade];
        break;
      }
    }
  }
}

// ================================================================
// Entry 3: 16x16 Tile-Binned 3D Billboard Sprites (opaque + blended)
// Exact parity with src/core/mesh.ts:695-737
// ================================================================
struct SpriteDesc {
  // Row 0
  x0: i32,
  y0: i32,
  w: u32,
  h: u32,
  // Row 1
  k_px: u32,
  rgba_off: u32,
  norm_off: u32,
  emit_off: u32,
  // Row 2
  // flags: bits0..1=blend (0 opaque, 1 alpha, 2 add, 3 screen), bit2=unlit, bit3=has_norm, bit4=has_emit
  flags: u32,
  sprite_k: i32,
  opacity: f32,
  m_per_px: f32,
  // Row 3
  px: f32,
  py: f32,
  d0: f32,
  dd: f32,
  // Row 4
  at_x: f32,
  at_y: f32,
  at_z: f32,
  _p0: f32,
}

@group(0) @binding(0) var<uniform> u_sp: LightUni;
@group(0) @binding(1) var<storage, read_write> sp_rgba: array<u32>;
@group(0) @binding(2) var<storage, read_write> sp_depth: array<f32>;
@group(0) @binding(3) var<storage, read_write> sp_who: array<i32>;
@group(0) @binding(4) var<storage, read_write> sp_emit_out: array<u32>;
@group(0) @binding(5) var<storage, read> sp_descs: array<SpriteDesc>;
@group(0) @binding(6) var<storage, read> sp_tiles: array<u32>; // [tile_offsets (tiles+1), tile_sprite_indices...]
@group(0) @binding(7) var<storage, read> sp_atlas: array<u32>; // [rgba..., packed_norm..., packed_emit...]
@group(1) @binding(0) var<storage, read> sp_sun_lamps: array<u32>;

fn is_emit_color_sp(c: u32) -> bool {
  for (var i: u32 = 0u; i < u_sp.num_emit_colors; i = i + 1u) {
    let v = u_sp.emit_colors[i >> 2u];
    let idx = i & 3u;
    var ec: u32;
    if (idx == 0u) { ec = v.x; }
    else if (idx == 1u) { ec = v.y; }
    else if (idx == 2u) { ec = v.z; }
    else { ec = v.w; }
    if (ec == c) { return true; }
  }
  return false;
}

fn sun_val_sp(p: vec3<f32>, self_id: i32, slope: f32) -> f32 {
  let sx = (p.x * u_sp.e1_x + p.y * u_sp.e1_y + p.z * u_sp.e1_z - u_sp.sun_u0) / u_sp.sun_cell;
  let sy = (p.x * u_sp.e2_x + p.y * u_sp.e2_y + p.z * u_sp.e2_z - u_sp.sun_v0) / u_sp.sun_cell;
  if (sx < 0.0 || sy < 0.0 || sx >= f32(u_sp.sun_w) || sy >= f32(u_sp.sun_h)) {
    return 1.0;
  }
  let idx = u32(floor(sy)) * u_sp.sun_w + u32(floor(sx));
  let z = -(p.x * u_sp.sun_dir_x + p.y * u_sp.sun_dir_y + p.z * u_sp.sun_dir_z);
  let lee = u_sp.sun_cell * (0.5 + 1.0 / max(0.2, slope)) + 0.005;
  let d = bitcast<f32>(sp_sun_lamps[idx]);
  let w = bitcast<i32>(sp_sun_lamps[u_sp.sun_who_off + idx]);
  if (d < z - lee && w != self_id) { return 0.0; }
  if (u_sp.has_veil != 0u) {
    let vd = bitcast<f32>(sp_sun_lamps[u_sp.sun_vd_off + idx]);
    if (vd < z - lee) {
      return 1.0 - bitcast<f32>(sp_sun_lamps[u_sp.sun_va_off + idx]);
    }
  }
  return 1.0;
}

fn shine_sp(c: u32, N: vec3<f32>, p: vec3<f32>, sunlit: f32) -> u32 {
  if (u_sp.num_emit_colors > 0u && is_emit_color_sp(c)) { return c; }
  var r = u_sp.sky_r;
  var g = u_sp.sky_g;
  var b = u_sp.sky_b;
  let inv_w: f32 = 1.0 / 1.5; // wrap = 0.5 for sprites
  if (sunlit > 0.0) {
    let dt = (N.x * u_sp.sun_dir_x + N.y * u_sp.sun_dir_y + N.z * u_sp.sun_dir_z + 0.5) * inv_w;
    if (dt > 0.0) {
      let k = dt * sunlit;
      r = r + u_sp.sun_r * k;
      g = g + u_sp.sun_g * k;
      b = b + u_sp.sun_b * k;
    }
  }
  for (var i: u32 = 0u; i < u_sp.num_lamps; i = i + 1u) {
    let lb = u_sp.lamps_off + i * 8u;
    let lx = bitcast<f32>(sp_sun_lamps[lb + 0u]);
    let ly = bitcast<f32>(sp_sun_lamps[lb + 1u]);
    let lz = bitcast<f32>(sp_sun_lamps[lb + 2u]);
    let lr = bitcast<f32>(sp_sun_lamps[lb + 3u]);
    let dx = lx - p.x;
    let dy = ly - p.y;
    let dz = lz - p.z;
    let d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= lr * lr) { continue; }
    let d = sqrt(d2);
    let dp = select(1.0, (N.x * dx + N.y * dy + N.z * dz) / d, d > 1e-6);
    let dt = (dp + 0.5) * inv_w;
    if (dt <= 0.0) { continue; }
    let u = 1.0 - d / lr;
    let f = u * u * dt;
    r = r + bitcast<f32>(sp_sun_lamps[lb + 4u]) * f;
    g = g + bitcast<f32>(sp_sun_lamps[lb + 5u]) * f;
    b = b + bitcast<f32>(sp_sun_lamps[lb + 6u]) * f;
  }
  return pack_lin(
    srgb_to_lin_u8(c >> 24u) * r,
    srgb_to_lin_u8((c >> 16u) & 255u) * g,
    srgb_to_lin_u8((c >> 8u) & 255u) * b,
    c,
  );
}

fn sprite_lit_color(sp: SpriteDesc, q: u32, si: u32, sj: u32, col: u32, emit_b: u32) -> u32 {
  if (u_sp.has_lit == 0u || (sp.flags & 4u) != 0u || emit_b != 0u) {
    return col;
  }
  let a = (f32(si) + 0.5 - sp.px) * sp.m_per_px;
  let p = vec3<f32>(
    sp.at_x + u_sp.right_x * a,
    sp.at_y + u_sp.right_y * a,
    sp.at_z + (sp.py - f32(sj) - 0.5) * sp.m_per_px,
  );
  var nx: f32 = 0.0;
  var ny: f32 = 0.0;
  var nz: f32 = 1.0;
  if ((sp.flags & 8u) != 0u) {
    let pk = sp_atlas[sp.norm_off + q];
    let iz = i32((pk >> 16u) & 255u) - 128;
    if (iz > 0) {
      nx = f32(i32(pk & 255u) - 128) * (1.0 / 127.0);
      ny = f32(i32((pk >> 8u) & 255u) - 128) * (1.0 / 127.0);
      nz = f32(iz) * (1.0 / 127.0);
    }
  }
  let n_raw = vec3<f32>(
    nx * u_sp.right_x + nz * u_sp.front_x,
    nx * u_sp.right_y + nz * u_sp.front_y,
    -ny,
  );
  let nl = length(n_raw);
  let N = select(vec3<f32>(0.0, 0.0, 1.0), n_raw / nl, nl > 1e-12);
  let facing = N.x * u_sp.sun_dir_x + N.y * u_sp.sun_dir_y + N.z * u_sp.sun_dir_z;
  var sunlit: f32 = 0.0;
  if (facing > -0.5) {
    sunlit = select(1.0, sun_val_sp(p, -2 - sp.sprite_k, max(0.2, facing)), u_sp.has_sun_map != 0u);
  }
  return shine_sp(col, N, p, sunlit);
}

@compute @workgroup_size(16, 16, 1)
fn mesh_sprites(
  @builtin(workgroup_id) wgid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let tx = wgid.x;
  let ty = wgid.y;
  if (tx >= u_sp.tiles_x || ty >= u_sp.tiles_y) { return; }
  let tile_id = ty * u_sp.tiles_x + tx;
  let num_tiles = u_sp.tiles_x * u_sp.tiles_y;
  let s_start = sp_tiles[tile_id];
  let s_end = sp_tiles[tile_id + 1u];
  if (s_start == s_end) { return; }

  let x = tx * 16u + lid.x;
  let y = ty * 16u + lid.y;
  if (x >= u_sp.w || y >= u_sp.h) { return; }
  let idx = y * u_sp.w + x;
  let list_base = num_tiles + 1u;

  var cur_col = sp_rgba[idx];
  var cur_d = select(bitcast<f32>(0x7f800000u), sp_depth[idx], u_sp.has_depth_test != 0u);
  var cur_who = select(-1, sp_who[idx], u_sp.has_faces != 0u);
  var cur_emit = sp_emit_out[idx];
  let ix = i32(x);
  let iy = i32(y);

  for (var si_idx: u32 = s_start; si_idx < s_end; si_idx = si_idx + 1u) {
    let sp = sp_descs[sp_tiles[list_base + si_idx]];
    let ii = ix - sp.x0;
    let jj = iy - sp.y0;
    if (ii < 0 || jj < 0 || u32(ii) >= sp.w * sp.k_px || u32(jj) >= sp.h * sp.k_px) { continue; }
    let si = u32(ii) / sp.k_px;
    let sj = u32(jj) / sp.k_px;
    let q = sj * sp.w + si;
    let col = sp_atlas[sp.rgba_off + q];
    let d = sp.d0 + f32(jj) * sp.dd;
    let blend = sp.flags & 3u;

    var emit_b: u32 = 0u;
    if ((sp.flags & 16u) != 0u) {
      let ew = sp_atlas[sp.emit_off + (q >> 2u)];
      emit_b = (ew >> ((q & 3u) * 8u)) & 0xFFu;
    }

    if (blend == 0u) {
      if ((col & 255u) < 128u || d >= cur_d) { continue; }
      cur_d = d;
      cur_who = -2;
      cur_col = sprite_lit_color(sp, q, si, sj, col, emit_b);
      cur_emit = emit_b;
    } else {
      let a = (f32(col & 255u) * (1.0 / 255.0)) * sp.opacity;
      if (a <= 0.0 || (u_sp.has_depth_test != 0u && d >= cur_d)) { continue; }
      let sc = select(col, sprite_lit_color(sp, q, si, sj, col, emit_b), blend == 1u);
      if (cur_col == 0u) {
        cur_col = (sc & 0xFFFFFF00u) | u32(clamp(floor(a * 255.0 + 0.5), 0.0, 255.0));
      } else {
        let ur = srgb_to_lin_u8(cur_col >> 24u);
        let ug = srgb_to_lin_u8((cur_col >> 16u) & 255u);
        let ub = srgb_to_lin_u8((cur_col >> 8u) & 255u);
        let sr = srgb_to_lin_u8(sc >> 24u);
        let sg = srgb_to_lin_u8((sc >> 16u) & 255u);
        let sb = srgb_to_lin_u8((sc >> 8u) & 255u);
        var mr: f32;
        var mg: f32;
        var mb: f32;
        if (blend == 1u) {
          mr = ur + (sr - ur) * a;
          mg = ug + (sg - ug) * a;
          mb = ub + (sb - ub) * a;
        } else if (blend == 2u) {
          mr = ur + sr * a;
          mg = ug + sg * a;
          mb = ub + sb * a;
        } else {
          mr = 1.0 - (1.0 - ur) * (1.0 - sr * a);
          mg = 1.0 - (1.0 - ug) * (1.0 - sg * a);
          mb = 1.0 - (1.0 - ub) * (1.0 - sb * a);
        }
        cur_col = pack_lin(mr, mg, mb, cur_col);
      }
      if (emit_b > 0u) {
        let eb = u32(clamp(floor(f32(emit_b) * a + 0.5), 0.0, 255.0));
        if (eb > cur_emit) { cur_emit = eb; }
      }
    }
  }

  sp_rgba[idx] = cur_col;
  if (u_sp.has_depth_test != 0u) { sp_depth[idx] = cur_d; }
  if (u_sp.has_faces != 0u) { sp_who[idx] = cur_who; }
  sp_emit_out[idx] = cur_emit;
}

// ================================================================
// Entry 4: Finalize depth (merge with prev_depth) & pack emit bytes
// ================================================================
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

@group(0) @binding(0) var<uniform> u_fin: FinalizeUni;
@group(0) @binding(1) var<storage, read> fin_depth: array<f32>;
@group(0) @binding(2) var<storage, read> fin_who: array<i32>;
@group(0) @binding(3) var<storage, read> fin_prev_depth: array<f32>;
@group(0) @binding(4) var<storage, read_write> fin_out_depth: array<f32>;
@group(0) @binding(5) var<storage, read> fin_emit_u32: array<u32>;
@group(0) @binding(6) var<storage, read_write> fin_emit_packed: array<u32>;

@compute @workgroup_size(256, 1, 1)
fn mesh_finalize(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let i = gid.y * (nwg.x * 256u) + gid.x;
  if (i >= u_fin.n) { return; }

  let inf_bits = bitcast<f32>(0x7f800000u);
  var pd: f32 = inf_bits;
  if (u_fin.has_prev_depth != 0u) {
    pd = fin_prev_depth[i];
  }
  let d = fin_depth[i];
  var out_d: f32 = pd;
  if (u_fin.direct_depth != 0u) {
    out_d = d;
  } else if (u_fin.has_faces != 0u) {
    if (fin_who[i] != -1) {
      let dd = d - u_fin.cam_off;
      if (dd < out_d) { out_d = dd; }
    }
  } else {
    if (d < out_d) { out_d = d; }
  }
  fin_out_depth[i] = out_d;
}

@compute @workgroup_size(256, 1, 1)
fn pack_emit_bytes(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let w_idx = gid.y * (nwg.x * 256u) + gid.x;
  let base = w_idx * 4u;
  if (base >= u_fin.n) { return; }
  var word: u32 = fin_emit_u32[base] & 255u;
  if (base + 1u < u_fin.n) { word = word | ((fin_emit_u32[base + 1u] & 255u) << 8u); }
  if (base + 2u < u_fin.n) { word = word | ((fin_emit_u32[base + 2u] & 255u) << 16u); }
  if (base + 3u < u_fin.n) { word = word | ((fin_emit_u32[base + 3u] & 255u) << 24u); }
  fin_emit_packed[w_idx] = word;
}
