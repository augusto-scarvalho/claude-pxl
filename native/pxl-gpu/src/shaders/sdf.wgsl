// Vertical B1: Static data-driven SDF ray-marcher + normal estimator + density grid evaluator.
// Zero dynamic shader compilation: all pxl primitives, booleans, AABB skipping, transforms,
// deforms, bit-exact lattice fbm3, 2D (h, a) sweep LUTs, and 3D grid fallback for custom sdf.field().

struct JobDesc {
  op_start: u32,
  op_end: u32,
  lip: f32,
  flags: u32, // bit 0: normals, bit 1: self-shadow (blocks), bit 2: ao
  lo_x: f32,
  lo_y: f32,
  lo_z: f32,
  soft: f32,
  hi_x: f32,
  hi_y: f32,
  hi_z: f32,
  _p1: f32,
  lx: f32,
  ly: f32,
  lz: f32,
  _p2: f32,
}

struct MarchUniforms {
  num_rays: u32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
}

@group(0) @binding(0) var<uniform> u_march: MarchUniforms;
@group(0) @binding(1) var<storage, read> jobs: array<JobDesc>;
@group(0) @binding(2) var<storage, read> ops: array<u32>;
@group(0) @binding(3) var<storage, read> params: array<f32>;
@group(0) @binding(4) var<storage, read> keep_bits: array<u32>;
@group(0) @binding(5) var<storage, read> rays: array<f32>;
@group(0) @binding(6) var<storage, read> ray_jobs: array<u32>;
@group(0) @binding(7) var<storage, read_write> out_hits: array<vec4<f32>>;

// ---------------------------------------------------------------- bit-exact pxl lattice/fbm3
fn lattice(i: u32, j: u32, k: u32, s: u32) -> f32 {
  var h: u32 = (i * 0x27d4eb2du) ^ (j * 0x165667b1u) ^ (k * 0x9e3779b1u) ^ (s * 0x85ebca77u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32(h ^ (h >> 15u)) * (1.0 / 4294967296.0);
}

fn vnoise3(x: f32, y: f32, z: f32, s: u32) -> f32 {
  let fx = floor(x);
  let fy = floor(y);
  let fz = floor(z);
  let fi = i32(fx);
  let fj = i32(fy);
  let fk = i32(fz);
  let u = x - fx;
  let v = y - fy;
  let w = z - fz;
  let su = u * u * (3.0 - 2.0 * u);
  let sv = v * v * (3.0 - 2.0 * v);
  let sw = w * w * (3.0 - 2.0 * w);
  let i0 = u32(fi & 31);
  let i1 = u32((fi + 1) & 31);
  let j0 = u32(fj & 31);
  let j1 = u32((fj + 1) & 31);
  let k0 = u32(fk & 31);
  let k1 = u32((fk + 1) & 31);
  let a0 = lattice(i0, j0, k0, s);
  let a1 = lattice(i1, j0, k0, s);
  let a2 = lattice(i0, j1, k0, s);
  let a3 = lattice(i1, j1, k0, s);
  let b0 = lattice(i0, j0, k1, s);
  let b1 = lattice(i1, j0, k1, s);
  let b2 = lattice(i0, j1, k1, s);
  let b3 = lattice(i1, j1, k1, s);
  let lo0 = a0 + (a1 - a0) * su;
  let lo1 = a2 + (a3 - a2) * su;
  let hi0 = b0 + (b1 - b0) * su;
  let hi1 = b2 + (b3 - b2) * su;
  let lo = lo0 + (lo1 - lo0) * sv;
  let hi = hi0 + (hi1 - hi0) * sv;
  return lo + (hi - lo) * sw;
}

fn fbm3(x: f32, y: f32, z: f32, seed: i32, octaves: u32) -> f32 {
  var t: f32 = 0.0;
  var a: f32 = 0.5;
  var f: f32 = 1.0;
  var norm: f32 = 0.0;
  for (var o: u32 = 0u; o < octaves; o = o + 1u) {
    let s = bitcast<u32>(seed + i32(o) * 101);
    t = t + a * vnoise3(x * f, y * f, z * f, s);
    norm = norm + a;
    a = a * 0.5;
    f = f * 2.03;
  }
  return t / norm;
}

fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

fn poly2d(u: f32, v: f32, seg_base: u32, seg_count: u32) -> f32 {
  var d2: f32 = 1e30;
  var s: f32 = 1.0;
  for (var i: u32 = 0u; i < seg_count; i = i + 1u) {
    let b = seg_base + i * 6u;
    let a0 = params[b + 0u];
    let b0 = params[b + 1u];
    let ex = params[b + 2u];
    let ey = params[b + 3u];
    let inv_ee = params[b + 4u];
    let ex_div_ey = params[b + 5u];
    let wx = u - a0;
    let wy = v - b0;
    let t = clamp((wx * ex + wy * ey) * inv_ee, 0.0, 1.0);
    let dx = wx - ex * t;
    let dy = wy - ey * t;
    d2 = min(d2, dx * dx + dy * dy);
    if (abs(ey) > 1e-12) {
      let b1 = b0 + ey;
      if ((v >= b0) != (v >= b1) && u < a0 + (v - b0) * ex_div_ey) {
        s = -s;
      }
    }
  }
  return s * sqrt(d2);
}

fn eval_grid3d(base: u32, nx: u32, ny: u32, nz: u32, cx: f32, cy: f32, cz: f32) -> f32 {
  let i = min(nx - 2u, u32(floor(cx)));
  let j = min(ny - 2u, u32(floor(cy)));
  let k = min(nz - 2u, u32(floor(cz)));
  let u = cx - f32(i);
  let v = cy - f32(j);
  let w = cz - f32(k);
  let nxy = nx * ny;
  let q = base + k * nxy + j * nx + i;
  let a = params[q] + (params[q + 1u] - params[q]) * u;
  let b = params[q + nx] + (params[q + nx + 1u] - params[q + nx]) * u;
  let cc = params[q + nxy] + (params[q + nxy + 1u] - params[q + nxy]) * u;
  let d = params[q + nxy + nx] + (params[q + nxy + nx + 1u] - params[q + nxy + nx]) * u;
  let ab = a + (b - a) * v;
  let cd = cc + (d - cc) * v;
  return ab + (cd - ab) * w;
}

// ---------------------------------------------------------------- SDF Bytecode VM
fn eval_sdf(pos_in: vec3<f32>, op_start: u32, op_end: u32) -> f32 {
  var p = pos_in;
  var p_stack: array<vec3<f32>, 16>;
  var d_stack: array<f32, 16>;
  var psp: u32 = 0u;
  var dsp: u32 = 0u;
  var pc: u32 = op_start;

  loop {
    if (pc >= op_end) { break; }
    let w0 = ops[pc * 2u];
    let pidx = ops[pc * 2u + 1u];
    pc = pc + 1u;
    let op = w0 & 0xFFu;
    let aux = w0 >> 8u;

    switch (op) {
      case 1u: { // SPHERE
        let q = p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        d_stack[dsp] = length(q) - params[pidx + 3u];
        dsp = dsp + 1u;
      }
      case 2u: { // BOX
        let q = abs(p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]))
              - vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        d_stack[dsp] = length(max(q, vec3<f32>(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - params[pidx + 6u];
        dsp = dsp + 1u;
      }
      case 3u: { // CAPSULE
        let pa = p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        let ba = vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        let h = clamp(dot(pa, ba) * params[pidx + 6u], 0.0, 1.0);
        let diff = pa - ba * h;
        d_stack[dsp] = length(diff) - (params[pidx + 7u] + params[pidx + 8u] * h);
        dsp = dsp + 1u;
      }
      case 4u: { // FRUSTUM
        let q = p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        let u = vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        let hh = params[pidx + 6u];
        let r0 = params[pidx + 7u];
        let r1 = params[pidx + 8u];
        let k2x = params[pidx + 9u];
        let k2y = params[pidx + 10u];
        let inv_kk = params[pidx + 11u];
        let qy = dot(q, u);
        let qx = length(q - u * qy);
        let cax = qx - min(qx, select(r1, r0, qy < 0.0));
        let cay = abs(qy) - hh;
        let t = clamp(((r1 - qx) * k2x + (hh - qy) * k2y) * inv_kk, 0.0, 1.0);
        let cbx = qx - r1 + k2x * t;
        let cby = qy - hh + k2y * t;
        let sgn = select(1.0, -1.0, cbx < 0.0 && cay < 0.0);
        d_stack[dsp] = sgn * sqrt(min(cax * cax + cay * cay, cbx * cbx + cby * cby));
        dsp = dsp + 1u;
      }
      case 5u: { // CYLINDER
        let q = p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        let r = params[pidx + 3u];
        let h = params[pidx + 4u];
        let dx = length(q.xy) - r;
        let dz = abs(q.z - h) - h;
        d_stack[dsp] = min(max(dx, dz), 0.0) + length(vec2<f32>(max(dx, 0.0), max(dz, 0.0)));
        dsp = dsp + 1u;
      }
      case 6u: { // CONE
        let qx = length(p.xy - vec2<f32>(params[pidx], params[pidx + 1u]));
        let hh = params[pidx + 5u];
        let qy = p.z - params[pidx + 2u] - hh;
        let r1 = params[pidx + 3u];
        let r2 = params[pidx + 4u];
        let k2x = params[pidx + 6u];
        let k2y = params[pidx + 7u];
        let inv_kk = params[pidx + 8u];
        let cax = qx - min(qx, select(r2, r1, qy < 0.0));
        let cay = abs(qy) - hh;
        let t = clamp(((r2 - qx) * k2x + (hh - qy) * k2y) * inv_kk, 0.0, 1.0);
        let cbx = qx - r2 + k2x * t;
        let cby = qy - hh + k2y * t;
        let sgn = select(1.0, -1.0, cbx < 0.0 && cay < 0.0);
        d_stack[dsp] = sgn * sqrt(min(cax * cax + cay * cay, cbx * cbx + cby * cby));
        dsp = dsp + 1u;
      }
      case 7u: { // TORUS
        let q = length(p.xy - vec2<f32>(params[pidx], params[pidx + 1u])) - params[pidx + 3u];
        let w = p.z - params[pidx + 2u];
        d_stack[dsp] = sqrt(q * q + w * w) - params[pidx + 4u];
        dsp = dsp + 1u;
      }
      case 8u: { // PLANE
        d_stack[dsp] = dot(p, vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u])) - params[pidx + 3u];
        dsp = dsp + 1u;
      }
      case 9u: { // ELLIPSOID
        let inv_r = vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        let q = (p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u])) * inv_r;
        let k0 = length(q);
        let k1 = length(q * inv_r);
        d_stack[dsp] = select(params[pidx + 6u], (k0 * (k0 - 1.0)) / k1, k1 > 1e-12);
        dsp = dsp + 1u;
      }
      case 10u: { // LATHE
        let u = length(p.xy - vec2<f32>(params[pidx], params[pidx + 1u]));
        let v = p.z - params[pidx + 2u];
        d_stack[dsp] = poly2d(u, v, pidx + 3u, aux);
        dsp = dsp + 1u;
      }
      case 11u: { // PRISM
        let d2 = poly2d(p.x - params[pidx], p.y - params[pidx + 1u], pidx + 4u, aux);
        let dz = abs(p.z - params[pidx + 2u]) - params[pidx + 3u];
        d_stack[dsp] = min(max(d2, dz), 0.0) + length(vec2<f32>(max(d2, 0.0), max(dz, 0.0)));
        dsp = dsp + 1u;
      }
      case 12u: { // SWEEP (2D (h, a) LUT + shift LUT + keep bitmask)
        let nh = aux & 0xFFu;
        let na = (aux >> 8u) & 0xFFu;
        let has_shift = (aux >> 16u) & 1u;
        let has_keep = (aux >> 17u) & 1u;
        let bx = params[pidx + 0u];
        let by = params[pidx + 1u];
        let z0 = params[pidx + 2u];
        let z1 = params[pidx + 3u];
        let inv_h = params[pidx + 4u];
        let fx = params[pidx + 5u];
        let fy = params[pidx + 6u];
        let rx = params[pidx + 7u];
        let ry = params[pidx + 8u];
        let shell = params[pidx + 9u];
        let keep_bit_off = u32(params[pidx + 10u]);

        let h = clamp((p.z - z0) * inv_h, 0.0, 1.0);
        let fh = h * f32(nh - 1u);
        let ih0 = min(nh - 2u, u32(floor(fh)));
        let ih1 = ih0 + 1u;
        let th = fh - f32(ih0);

        let rad_base = pidx + 11u;
        var sx: f32 = 0.0;
        var sy: f32 = 0.0;
        if (has_shift != 0u) {
          let sb = rad_base + nh * na;
          sx = params[sb + ih0 * 2u] + (params[sb + ih1 * 2u] - params[sb + ih0 * 2u]) * th;
          sy = params[sb + ih0 * 2u + 1u] + (params[sb + ih1 * 2u + 1u] - params[sb + ih0 * 2u + 1u]) * th;
        }
        let vx = p.x - bx - sx;
        let vy = p.y - by - sy;
        let a = atan2(vx * rx + vy * ry, vx * fx + vy * fy);
        let rr = sqrt(vx * vx + vy * vy);

        let ua_raw = (a + 3.141592653589793) * (0.15915494309189535 * f32(na));
        let ua_fl = floor(ua_raw);
        let ia0 = u32(i32(ua_fl) % i32(na) + i32(na)) % na;
        let ia1 = (ia0 + 1u) % na;
        let ta = ua_raw - ua_fl;

        let r00 = params[rad_base + ih0 * na + ia0];
        let r01 = params[rad_base + ih0 * na + ia1];
        let r10 = params[rad_base + ih1 * na + ia0];
        let r11 = params[rad_base + ih1 * na + ia1];
        let r0 = r00 + (r01 - r00) * ta;
        let r1 = r10 + (r11 - r10) * ta;
        let Rr = r0 + (r1 - r0) * th;

        let side = select(rr - Rr, abs(rr - Rr) - shell, shell > 0.0);
        let cap = max(z0 - p.z, p.z - z1);
        let ms = max(side, 0.0);
        let mc = max(cap, 0.0);
        var v = min(max(side, cap), 0.0) + sqrt(ms * ms + mc * mc);

        if (has_keep != 0u) {
          let ih_n = min(nh - 1u, u32(floor(fh + 0.5)));
          let ia_n = u32(i32(floor(ua_raw + 0.5)) % i32(na) + i32(na)) % na;
          let bidx = keep_bit_off + ih_n * na + ia_n;
          let bit = (keep_bits[bidx >> 5u] >> (bidx & 31u)) & 1u;
          if (bit == 0u) {
            v = max(v, 0.3);
          }
        }
        d_stack[dsp] = v;
        dsp = dsp + 1u;
      }
      case 13u: { // GRID3D fallback for custom sdf.field()
        let nx = aux & 0xFFu;
        let ny = (aux >> 8u) & 0xFFu;
        let nz = (aux >> 16u) & 0xFFu;
        let lo = vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        let hi = vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        let inv_st = vec3<f32>(params[pidx + 6u], params[pidx + 7u], params[pidx + 8u]);
        let e = max(max(lo - p, vec3<f32>(0.0)), p - hi);
        let box_d = length(e);
        let c = clamp((p - lo) * inv_st, vec3<f32>(0.0), vec3<f32>(f32(nx - 1u), f32(ny - 1u), f32(nz - 1u)));
        let gv = eval_grid3d(pidx + 9u, nx, ny, nz, c.x, c.y, c.z);
        d_stack[dsp] = select(gv, box_d + max(0.0, gv), box_d > 0.0);
        dsp = dsp + 1u;
      }
      case 14u: { // CONST_INF
        d_stack[dsp] = 1e30;
        dsp = dsp + 1u;
      }
      case 15u: { // UNION_SKIP (AABB pruning)
        let u = d_stack[dsp - 1u];
        let lo = vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        let hi = vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        let lip_sq = params[pidx + 6u];
        let k = params[pidx + 7u];
        let lim = u + k;
        let e = max(max(lo - p, vec3<f32>(0.0)), p - hi);
        if (lim < 0.0 || dot(e, e) * lip_sq >= lim * lim) {
          pc = pc + aux;
        }
      }
      case 16u: { // UNION_COMBINE
        dsp = dsp - 1u;
        let v = d_stack[dsp];
        let u = d_stack[dsp - 1u];
        if (aux != 0u) {
          d_stack[dsp - 1u] = smin(u, v, params[pidx]);
        } else {
          d_stack[dsp - 1u] = min(u, v);
        }
      }
      case 17u: { // INTERSECT_COMBINE
        dsp = dsp - 1u;
        let v = d_stack[dsp];
        let u = d_stack[dsp - 1u];
        if (aux != 0u) {
          d_stack[dsp - 1u] = -smin(-u, -v, params[pidx]);
        } else {
          d_stack[dsp - 1u] = max(u, v);
        }
      }
      case 18u: { // SUB_SKIP
        let a = d_stack[dsp - 1u];
        let lo = vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        let hi = vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u]);
        let lip = params[pidx + 6u];
        let k = params[pidx + 7u];
        let e = max(max(lo - p, vec3<f32>(0.0)), p - hi);
        if (length(e) * lip > max(0.0, -a) + k) {
          pc = pc + aux;
        }
      }
      case 19u: { // SUB_COMBINE
        dsp = dsp - 1u;
        let nb = -d_stack[dsp];
        let a = d_stack[dsp - 1u];
        if (aux != 0u) {
          d_stack[dsp - 1u] = -smin(-a, -nb, params[pidx]);
        } else {
          d_stack[dsp - 1u] = max(a, nb);
        }
      }
      case 20u: { // GROW
        d_stack[dsp - 1u] = d_stack[dsp - 1u] - params[pidx];
      }
      case 21u: { // PUSH_AT
        p_stack[psp] = p;
        psp = psp + 1u;
        p = p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
      }
      case 22u: { // PUSH_MAT3 (pre-transposed rows)
        p_stack[psp] = p;
        psp = psp + 1u;
        let x = p.x;
        let y = p.y;
        let z = p.z;
        p = vec3<f32>(
          params[pidx + 0u] * x + params[pidx + 1u] * y + params[pidx + 2u] * z,
          params[pidx + 3u] * x + params[pidx + 4u] * y + params[pidx + 5u] * z,
          params[pidx + 6u] * x + params[pidx + 7u] * y + params[pidx + 8u] * z,
        );
      }
      case 23u: { // PUSH_ORIENT
        p_stack[psp] = p;
        psp = psp + 1u;
        let q = p - vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
        p = vec3<f32>(
          dot(q, vec3<f32>(params[pidx + 3u], params[pidx + 4u], params[pidx + 5u])),
          dot(q, vec3<f32>(params[pidx + 6u], params[pidx + 7u], params[pidx + 8u])),
          dot(q, vec3<f32>(params[pidx + 9u], params[pidx + 10u], params[pidx + 11u])),
        );
      }
      case 24u: { // PUSH_SCALE
        p_stack[psp] = p;
        psp = psp + 1u;
        p = p * vec3<f32>(params[pidx], params[pidx + 1u], params[pidx + 2u]);
      }
      case 25u: { // POP_SCALE
        psp = psp - 1u;
        p = p_stack[psp];
        d_stack[dsp - 1u] = d_stack[dsp - 1u] * params[pidx];
      }
      case 26u: { // PUSH_TWIST
        p_stack[psp] = p;
        psp = psp + 1u;
        let g = -params[pidx] * p.z;
        let co = cos(g);
        let si = sin(g);
        p = vec3<f32>(co * p.x - si * p.y, si * p.x + co * p.y, p.z);
      }
      case 27u: { // PUSH_BEND
        p_stack[psp] = p;
        psp = psp + 1u;
        let o = select(0.0, 0.5 * p.z * p.z, p.z > 0.0);
        p = vec3<f32>(p.x - params[pidx] * o, p.y - params[pidx + 1u] * o, p.z);
      }
      case 28u: { // PUSH_MIRROR
        p_stack[psp] = p;
        psp = psp + 1u;
        if ((aux & 1u) != 0u) { p.x = abs(p.x); }
        if ((aux & 2u) != 0u) { p.y = abs(p.y); }
        if ((aux & 4u) != 0u) { p.z = abs(p.z); }
      }
      case 29u: { // PUSH_REPEAT
        p_stack[psp] = p;
        psp = psp + 1u;
        let sx = params[pidx + 0u];
        let sy = params[pidx + 1u];
        let sz = params[pidx + 2u];
        let cx = params[pidx + 3u];
        let cy = params[pidx + 4u];
        let cz = params[pidx + 5u];
        if (sx > 0.0) { p.x = p.x - sx * clamp(floor(p.x / sx + 0.5), -cx, cx); }
        if (sy > 0.0) { p.y = p.y - sy * clamp(floor(p.y / sy + 0.5), -cy, cy); }
        if (sz > 0.0) { p.z = p.z - sz * clamp(floor(p.z / sz + 0.5), -cz, cz); }
      }
      case 30u: { // POP_P
        psp = psp - 1u;
        p = p_stack[psp];
      }
      case 31u: { // NOISE
        let v = d_stack[dsp - 1u];
        let amp = params[pidx + 0u];
        let abs_amp = params[pidx + 1u];
        let inv_sc = params[pidx + 2u];
        let seed = i32(params[pidx + 3u]);
        if (v > 3.0 * abs_amp) {
          d_stack[dsp - 1u] = v - abs_amp;
        } else {
          d_stack[dsp - 1u] = v + amp * (2.0 * fbm3(p.x * inv_sc, p.y * inv_sc, p.z * inv_sc, seed, aux) - 1.0);
        }
      }
      default: { break; }
    }
  }
  return d_stack[0u];
}

// Ray-AABB slab intersection matching src/core/surface.ts:slab()
fn slab_hit(o: vec3<f32>, d: vec3<f32>, lo: vec3<f32>, hi: vec3<f32>) -> vec2<f32> {
  var t0: f32 = -1e30;
  var t1: f32 = 1e30;
  if (abs(d.x) < 1e-12) {
    if (o.x < lo.x || o.x > hi.x) { return vec2<f32>(1.0, -1.0); }
  } else {
    let a = (lo.x - o.x) / d.x;
    let b = (hi.x - o.x) / d.x;
    t0 = max(t0, min(a, b));
    t1 = min(t1, max(a, b));
  }
  if (abs(d.y) < 1e-12) {
    if (o.y < lo.y || o.y > hi.y) { return vec2<f32>(1.0, -1.0); }
  } else {
    let a = (lo.y - o.y) / d.y;
    let b = (hi.y - o.y) / d.y;
    t0 = max(t0, min(a, b));
    t1 = min(t1, max(a, b));
  }
  if (abs(d.z) < 1e-12) {
    if (o.z < lo.z || o.z > hi.z) { return vec2<f32>(1.0, -1.0); }
  } else {
    let a = (lo.z - o.z) / d.z;
    let b = (hi.z - o.z) / d.z;
    t0 = max(t0, min(a, b));
    t1 = min(t1, max(a, b));
  }
  return vec2<f32>(t0, t1);
}

// ================================================================
// Entry 1: Batched SDF ray march + optional normal, self-shadow & AO
// Output layout: 2 x vec4<f32> per ray:
//   [idx * 2 + 0] = (hit_t, nx, ny, nz)
//   [idx * 2 + 1] = (blocked_0_or_1, ao_occ, 0.0, 0.0)
// ================================================================
@compute @workgroup_size(64, 1, 1)
fn sdf_march_batch(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let idx = gid.y * (nwg.x * 64u) + gid.x;
  if (idx >= u_march.num_rays) { return; }

  let jid = ray_jobs[idx];
  let job = jobs[jid];
  let b = idx * 9u;
  let o = vec3<f32>(rays[b + 0u], rays[b + 1u], rays[b + 2u]);
  let d = vec3<f32>(rays[b + 3u], rays[b + 4u], rays[b + 5u]);
  let t0 = rays[b + 6u];
  let t1 = rays[b + 7u];
  let e = rays[b + 8u];
  let inv_lip = 1.0 / job.lip;
  let min_step = e * 0.5;

  var t: f32 = t0;
  var hit: f32 = -1.0;
  for (var step: u32 = 0u; step < 160u; step = step + 1u) {
    if (t > t1) { break; }
    let v = eval_sdf(o + d * t, job.op_start, job.op_end);
    if (v < e) {
      hit = t;
      break;
    }
    t = t + max(v * inv_lip, min_step);
  }

  let out_base = idx * 2u;
  if (hit < 0.0) {
    out_hits[out_base] = vec4<f32>(-1.0, 0.0, 0.0, 0.0);
    out_hits[out_base + 1u] = vec4<f32>(0.0, 0.0, 0.0, 0.0);
    return;
  }

  if ((job.flags & 7u) == 0u) {
    out_hits[out_base] = vec4<f32>(hit, 0.0, 0.0, 0.0);
    out_hits[out_base + 1u] = vec4<f32>(0.0, 0.0, 0.0, 0.0);
    return;
  }

  // Exact Inigo Quilez tetrahedron normal (surface.ts:288-289)
  let p = o + d * hit;
  let h = max(1e-4, e * 0.6);
  let da = eval_sdf(p + vec3<f32>( h, -h, -h), job.op_start, job.op_end);
  let db = eval_sdf(p + vec3<f32>(-h, -h,  h), job.op_start, job.op_end);
  let dc = eval_sdf(p + vec3<f32>(-h,  h, -h), job.op_start, job.op_end);
  let dd = eval_sdf(p + vec3<f32>( h,  h,  h), job.op_start, job.op_end);
  let n_raw = vec3<f32>(
    da - db - dc + dd,
   -da - db + dc + dd,
   -da + db - dc + dd,
  );
  let nl = length(n_raw);
  let n = select(vec3<f32>(0.0, 0.0, 1.0), n_raw / nl, nl > 1e-12);
  out_hits[out_base] = vec4<f32>(hit, n.x, n.y, n.z);

  // Optional self-shadow ray (surface.ts:559-562, 677-678)
  var blocked: f32 = 0.0;
  if ((job.flags & 2u) != 0u) {
    let L = vec3<f32>(job.lx, job.ly, job.lz);
    if (dot(n, L) + job.soft > -1e-5) {
      let q = p + n * (2.0 * e);
      let lo = vec3<f32>(job.lo_x, job.lo_y, job.lo_z);
      let hi = vec3<f32>(job.hi_x, job.hi_y, job.hi_z);
      let sb = slab_hit(q, L, lo, hi);
      if (sb.x <= sb.y && sb.y >= 0.0) {
        var ts = max(0.0, sb.x);
        for (var step: u32 = 0u; step < 160u; step = step + 1u) {
          if (ts > sb.y) { break; }
          let v = eval_sdf(q + L * ts, job.op_start, job.op_end);
          if (v < e) {
            blocked = 1.0;
            break;
          }
          ts = ts + max(v * inv_lip, min_step);
        }
      }
    }
  }

  // Optional 3-tap AO along normal (surface.ts:311)
  var occ: f32 = 0.0;
  if ((job.flags & 4u) != 0u) {
    occ = occ + (0.07 - eval_sdf(p + n * 0.07, job.op_start, job.op_end)) / 0.07 * 0.5;
    occ = occ + (0.14 - eval_sdf(p + n * 0.14, job.op_start, job.op_end)) / 0.14 * 0.25;
    occ = occ + (0.21 - eval_sdf(p + n * 0.21, job.op_start, job.op_end)) / 0.21 * 0.125;
  }

  out_hits[out_base + 1u] = vec4<f32>(blocked, occ, 0.0, 0.0);
}

// ================================================================
// Entry 2: Full-GPU Density grid evaluation (for volume() Pass 0)
// ================================================================
struct DensityGridParams {
  nx: u32,
  ny: u32,
  nz: u32,
  op_start: u32,
  op_end: u32,
  octaves: u32,
  seed: i32,
  has_fade: u32,
  lo_x: f32,
  lo_y: f32,
  lo_z: f32,
  edge: f32,
  st_x: f32,
  st_y: f32,
  st_z: f32,
  noise_amp: f32,
  inv_scale: f32,
  flow_x: f32,
  flow_y: f32,
  flow_z: f32,
  phase: f32,
  norm: f32,
  fade0: f32,
  fade1: f32,
}

@group(0) @binding(0) var<uniform> u_dg: DensityGridParams;
@group(0) @binding(1) var<storage, read_write> out_rho: array<f32>;

@compute @workgroup_size(4, 4, 4)
fn eval_density_grid(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let j = gid.y;
  let k = gid.z;
  if (i >= u_dg.nx || j >= u_dg.ny || k >= u_dg.nz) { return; }
  let q = k * (u_dg.nx * u_dg.ny) + j * u_dg.nx + i;
  let x = u_dg.lo_x + f32(i) * u_dg.st_x;
  let y = u_dg.lo_y + f32(j) * u_dg.st_y;
  let z = u_dg.lo_z + f32(k) * u_dg.st_z;

  if (u_dg.has_fade != 0u && z >= u_dg.fade1) {
    out_rho[q] = 0.0;
    return;
  }
  let d = eval_sdf(vec3<f32>(x, y, z), u_dg.op_start, u_dg.op_end);
  let amp = u_dg.noise_amp;
  if (d >= amp) {
    out_rho[q] = 0.0;
    return;
  }
  var n_val: f32 = 0.5;
  if (amp > 0.0) {
    let moves = u_dg.flow_x != 0.0 || u_dg.flow_y != 0.0 || u_dg.flow_z != 0.0;
    let isc = u_dg.inv_scale;
    if (!moves) {
      n_val = fbm3(x * isc, y * isc, z * isc, u_dg.seed, u_dg.octaves);
    } else {
      let ph = u_dg.phase;
      let ph1 = ph - 1.0;
      let a = fbm3((x - u_dg.flow_x * ph) * isc, (y - u_dg.flow_y * ph) * isc, (z - u_dg.flow_z * ph) * isc, u_dg.seed, u_dg.octaves);
      let b = fbm3((x - u_dg.flow_x * ph1) * isc, (y - u_dg.flow_y * ph1) * isc, (z - u_dg.flow_z * ph1) * isc, u_dg.seed, u_dg.octaves);
      n_val = 0.5 + ((1.0 - ph) * a + ph * b - 0.5) * u_dg.norm;
    }
  }
  var t = (-d + select(0.0, amp * (2.0 * n_val - 1.0), amp > 0.0)) / u_dg.edge;
  if (t <= 0.0) {
    out_rho[q] = 0.0;
    return;
  }
  if (t > 1.0) { t = 1.0; }
  t = t * t * (3.0 - 2.0 * t);
  if (u_dg.has_fade != 0u && z > u_dg.fade0) {
    let u = (z - u_dg.fade0) / (u_dg.fade1 - u_dg.fade0);
    t = t * (1.0 - u * u * (3.0 - 2.0 * u));
  }
  out_rho[q] = t;
}
