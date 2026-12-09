// Vertical A2: Volumetric self-shadow (lit grid) + screen-ray integration matching src/core/volume.ts.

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

@group(0) @binding(0) var<uniform> vp: VolParams;
@group(0) @binding(1) var<storage, read> rho_buf: array<f32>;
@group(0) @binding(2) var<storage, read_write> lit_rw: array<f32>;

fn sample_rho_pass1(x: f32, y: f32, z: f32) -> f32 {
  let fx = (x - vp.lo_x) / vp.st_x;
  let fy = (y - vp.lo_y) / vp.st_y;
  let fz = (z - vp.lo_z) / vp.st_z;
  let mx = f32(vp.nx - 1u);
  let my = f32(vp.ny - 1u);
  let mz = f32(vp.nz - 1u);
  if (fx < 0.0 || fy < 0.0 || fz < 0.0 || fx > mx || fy > my || fz > mz) {
    return 0.0;
  }
  let i = min(vp.nx - 2u, u32(floor(fx)));
  let j = min(vp.ny - 2u, u32(floor(fy)));
  let k = min(vp.nz - 2u, u32(floor(fz)));
  let u = fx - f32(i);
  let v = fy - f32(j);
  let w = fz - f32(k);
  let nxy = vp.nx * vp.ny;
  let q = k * nxy + j * vp.nx + i;
  let a = rho_buf[q] + (rho_buf[q + 1u] - rho_buf[q]) * u;
  let b = rho_buf[q + vp.nx] + (rho_buf[q + vp.nx + 1u] - rho_buf[q + vp.nx]) * u;
  let cc = rho_buf[q + nxy] + (rho_buf[q + nxy + 1u] - rho_buf[q + nxy]) * u;
  let d = rho_buf[q + nxy + vp.nx] + (rho_buf[q + nxy + vp.nx + 1u] - rho_buf[q + nxy + vp.nx]) * u;
  let ab = a + (b - a) * v;
  let cd = cc + (d - cc) * v;
  return ab + (cd - ab) * w;
}

@compute @workgroup_size(4, 4, 4)
fn vol_lit(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let j = gid.y;
  let k = gid.z;
  if (i >= vp.nx || j >= vp.ny || k >= vp.nz) { return; }
  let nxy = vp.nx * vp.ny;
  let q = k * nxy + j * vp.nx + i;
  var is_active = rho_buf[q] > 0.0;
  if (!is_active && i > 0u) { is_active = rho_buf[q - 1u] > 0.0; }
  if (!is_active && j > 0u) { is_active = rho_buf[q - vp.nx] > 0.0; }
  if (!is_active && k > 0u) { is_active = rho_buf[q - nxy] > 0.0; }
  if (!is_active) {
    lit_rw[q] = 1.0;
    return;
  }
  let x = vp.lo_x + f32(i) * vp.st_x;
  let y = vp.lo_y + f32(j) * vp.st_y;
  let z = vp.lo_z + f32(k) * vp.st_z;
  var s: f32 = 0.0;
  var t: f32 = vp.sl;
  for (var step = 0u; step < 1024u; step = step + 1u) {
    let px = x + vp.lx * t;
    let py = y + vp.ly * t;
    let pz = z + vp.lz * t;
    if (px < vp.lo_x || py < vp.lo_y || pz < vp.lo_z || px > vp.hi_x || py > vp.hi_y || pz > vp.hi_z) {
      break;
    }
    s = s + sample_rho_pass1(px, py, pz);
    t = t + vp.sl;
  }
  lit_rw[q] = exp(-vp.own * vp.thick * s * vp.sl);
}

// ================================================================
// Pass 2: Screen-ray volumetric integration
// Each ray is 8 floats: (ox, oy, oz, dx, dy, dz, t0, t1). t1 <= t0 skips.
// Output per ray is vec4<f32>(alpha, tone_f32, glow, 0.0).
// ================================================================
@group(0) @binding(0) var<uniform> vm_p: VolParams;
@group(0) @binding(1) var<storage, read> vm_rho: array<f32>;
@group(0) @binding(2) var<storage, read> vm_lit: array<f32>;
@group(0) @binding(3) var<storage, read> vm_rays: array<f32>;
@group(0) @binding(4) var<storage, read_write> vm_out: array<vec4<f32>>;

fn sample_vm_rho(x: f32, y: f32, z: f32) -> f32 {
  let fx = (x - vm_p.lo_x) / vm_p.st_x;
  let fy = (y - vm_p.lo_y) / vm_p.st_y;
  let fz = (z - vm_p.lo_z) / vm_p.st_z;
  let mx = f32(vm_p.nx - 1u);
  let my = f32(vm_p.ny - 1u);
  let mz = f32(vm_p.nz - 1u);
  if (fx < 0.0 || fy < 0.0 || fz < 0.0 || fx > mx || fy > my || fz > mz) {
    return 0.0;
  }
  let i = min(vm_p.nx - 2u, u32(floor(fx)));
  let j = min(vm_p.ny - 2u, u32(floor(fy)));
  let k = min(vm_p.nz - 2u, u32(floor(fz)));
  let u = fx - f32(i);
  let v = fy - f32(j);
  let w = fz - f32(k);
  let nxy = vm_p.nx * vm_p.ny;
  let q = k * nxy + j * vm_p.nx + i;
  let a = vm_rho[q] + (vm_rho[q + 1u] - vm_rho[q]) * u;
  let b = vm_rho[q + vm_p.nx] + (vm_rho[q + vm_p.nx + 1u] - vm_rho[q + vm_p.nx]) * u;
  let cc = vm_rho[q + nxy] + (vm_rho[q + nxy + 1u] - vm_rho[q + nxy]) * u;
  let d = vm_rho[q + nxy + vm_p.nx] + (vm_rho[q + nxy + vm_p.nx + 1u] - vm_rho[q + nxy + vm_p.nx]) * u;
  let ab = a + (b - a) * v;
  let cd = cc + (d - cc) * v;
  return ab + (cd - ab) * w;
}

fn sample_vm_lit(x: f32, y: f32, z: f32) -> f32 {
  let fx = (x - vm_p.lo_x) / vm_p.st_x;
  let fy = (y - vm_p.lo_y) / vm_p.st_y;
  let fz = (z - vm_p.lo_z) / vm_p.st_z;
  let mx = f32(vm_p.nx - 1u);
  let my = f32(vm_p.ny - 1u);
  let mz = f32(vm_p.nz - 1u);
  if (fx < 0.0 || fy < 0.0 || fz < 0.0 || fx > mx || fy > my || fz > mz) {
    return 0.0;
  }
  let i = min(vm_p.nx - 2u, u32(floor(fx)));
  let j = min(vm_p.ny - 2u, u32(floor(fy)));
  let k = min(vm_p.nz - 2u, u32(floor(fz)));
  let u = fx - f32(i);
  let v = fy - f32(j);
  let w = fz - f32(k);
  let nxy = vm_p.nx * vm_p.ny;
  let q = k * nxy + j * vm_p.nx + i;
  let a = vm_lit[q] + (vm_lit[q + 1u] - vm_lit[q]) * u;
  let b = vm_lit[q + vm_p.nx] + (vm_lit[q + vm_p.nx + 1u] - vm_lit[q + vm_p.nx]) * u;
  let cc = vm_lit[q + nxy] + (vm_lit[q + nxy + 1u] - vm_lit[q + nxy]) * u;
  let d = vm_lit[q + nxy + vm_p.nx] + (vm_lit[q + nxy + vm_p.nx + 1u] - vm_lit[q + nxy + vm_p.nx]) * u;
  let ab = a + (b - a) * v;
  let cd = cc + (d - cc) * v;
  return ab + (cd - ab) * w;
}

@compute @workgroup_size(64, 1, 1)
fn vol_march(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let idx = gid.y * (nwg.x * 64u) + gid.x;
  if (idx >= vm_p.num_rays) { return; }
  let base = idx * 8u;
  let t0 = vm_rays[base + 6u];
  let t1 = vm_rays[base + 7u];
  if (t1 <= t0) {
    vm_out[idx] = vec4<f32>(0.0, 0.0, 0.0, 0.0);
    return;
  }
  let ox = vm_rays[base + 0u];
  let oy = vm_rays[base + 1u];
  let oz = vm_rays[base + 2u];
  let dx = vm_rays[base + 3u];
  let dy = vm_rays[base + 4u];
  let dz = vm_rays[base + 5u];
  let dt = vm_p.dt;
  var tr: f32 = 1.0;
  var br: f32 = 0.0;
  var gl: f32 = 0.0;
  var t: f32 = t0 + dt * 0.5;
  for (var step = 0u; step < 4096u; step = step + 1u) {
    if (t >= t1) { break; }
    let x = ox + dx * t;
    let y = oy + dy * t;
    let z = oz + dz * t;
    let m = sample_vm_rho(x, y, z);
    if (m > 0.002) {
      let a = 1.0 - exp(-vm_p.thick * m * dt);
      let w = tr * a;
      br = br + w * (vm_p.amb + (1.0 - vm_p.amb) * sample_vm_lit(x, y, z));
      if (vm_p.has_emit != 0u) {
        gl = gl + w * m * vm_p.strength;
      }
      tr = tr - w;
      if (tr < 0.02) { break; }
    }
    t = t + dt;
  }
  let alpha = 1.0 - tr;
  if (alpha < 0.02) {
    vm_out[idx] = vec4<f32>(0.0, 0.0, 0.0, 0.0);
    return;
  }
  let max_t = f32(vm_p.ramp_len - 1u);
  let tone = clamp(floor((br / alpha) * max_t + 0.5), 0.0, max_t);
  vm_out[idx] = vec4<f32>(alpha, tone, gl / alpha, 0.0);
}
