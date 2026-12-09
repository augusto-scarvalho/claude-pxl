// Floating Astral Sanctuary: 3D SDF temple + dual animated 3D density volumes + HD-2D mesh() & post() bloom.
// Checked fast at 320x180; `sanctuary_hd` (640x360, pixel: 2) enables UnrealBloom + vignette (great with --gpu).
pal({
  k: "#090814",
  // Obsidian & temple stone
  a: "#17172b", b: "#262945", c: "#3f466e", d: "#64709c", e: "#9aa8cc", f: "#d8e3f5",
  // Ancient mossy stone
  g: "#152b29", h: "#244d43", i: "#3b785f", j: "#65ad7e",
  // Gilded bronze astrolabe rings
  m: "#4a2e16", n: "#8a5722", o: "#cf8c32", p: "#f5c85b", q: "#fff2ad",
  // Astral crystal & violet-cyan plasma (emit)
  r: "#28134d", s: "#52208f", t: "#8c38d4", u: "#c76eff",
  v: "#114d6e", w: "#1d94bd", x: "#52e4ff", y: "#d9fdff",
  // Abyssal water floor
  B: "#0c1429", C: "#152545", D: "#233c66",
})
ramps("kabcdef", "kghij", "kmnopq", "krstu", "kvwxy", "kBCD")

const W = 320, H = 180
const CAM = perspective({ w: W, h: H, pitch: -32, fov: 30, ppm: 17.5 }), Z = CAM.z

// Ground stone platform & surrounding dark astral pool
const G = model()
G.face("pool", [-16, Z - 10, 0], [16, Z - 10, 0], [16, Z + 16, 0], [-16, Z + 16, 0])
G.prism("floor", "wall", [[-4.4, Z - 3.6], [4.4, Z - 3.6], [4.4, Z + 3.6], [-4.4, Z + 3.6]], 0, 0.25)
const GMATS = {
  pool: { ramp: "kBCD", texture: (x, y) => (hash(x >> 2, y) < 0.2 ? 1 : 0) },
  floor: { ramp: "kabcdef", edge: "k", texture: (x, y) => ((x & 7) === 0 || (y & 7) === 0 ? -1 : 0) },
  wall: { ramp: "kabcde", edge: "k" },
}

// Analytical 3D SDF temple: stepped dais, 6 fluted pillars with arches, mossy boulders, levitating crystal + dual rings
const MATS_3D = {
  stone: { ramp: "abcdef", hem: 1 },
  moss: { ramp: "ghij", hem: 1 },
  gold: { ramp: "mnopq", shine: 0.7 },
  crystal: { ramp: "vwxy", shine: 0.95, emit: true },
  rune: { ramp: "rstu", emit: true },
}

const stoneParts = [
  sdf.cylinder(2.6, 0.35).at(0, 0, 0.18).mat("stone"),
  sdf.cylinder(1.85, 0.35).at(0, 0, 0.52).mat("stone"),
  sdf.cylinder(0.9, 0.45).at(0, 0, 0.9).mat("stone"),
]
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2 + Math.PI / 6
  const px = Math.cos(a) * 3.1, py = Math.sin(a) * 2.5
  const h = 2.6 + (i % 2) * 0.45
  stoneParts.push(
    sdf.frustum([px, py, 0.25], [px, py, h], 0.26, 0.2).mat("stone"),
    sdf.torus(0.24, 0.08).at(px, py, h).mat("gold"),
    sdf.box([0.55, 0.55, 0.14], { round: 0.03 }).at(px, py, h + 0.1).mat("stone"),
  )
  if (i >= 0 && i <= 1) {
    const a2 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6
    const qx = Math.cos(a2) * 3.1, qy = Math.sin(a2) * 2.5
    const mx = (px + qx) * 0.5, my = (py + qy) * 0.5
    const h2 = 2.6 + ((i + 1) % 2) * 0.45
    const topH = Math.max(h, h2) + 0.55
    stoneParts.push(
      sdf.capsule([px, py, h + 0.1], [mx, my, topH], 0.13).mat("stone"),
      sdf.capsule([mx, my, topH], [qx, qy, h2 + 0.1], 0.13).mat("stone"),
    )
  }
}
for (const [bx, by, rx, ry, rz, s] of [
  [-3.8, -1.6, 0.65, 0.55, 0.42, 11],
  [3.7, -1.5, 0.72, 0.5, 0.48, 23],
  [-3.2, 2.8, 0.85, 0.65, 0.58, 37],
  [3.4, 2.7, 0.78, 0.62, 0.52, 49],
]) {
  stoneParts.push(
    sdf.ellipsoid([rx, ry, rz]).noise({ amp: 0.14, scale: 0.55, seed: s }).at(bx, by, rz * 0.65).mat("moss"),
  )
}
const TEMPLE_BASE = sdf.union(...stoneParts)

const CRYSTAL_CORE = sdf.union(
  sdf.lathe([[0.01, 0], [0.46, 0.65], [0.54, 1.35], [0.01, 2.35]]).at(0, 0, -1.15).mat("crystal"),
  sdf.box([0.52, 0.52, 0.52], { round: 0.05 }).rotate(45, "x").rotate(45, "z").mat("rune"),
)
const RING_OUTER = sdf.torus(1.38, 0.085).mat("gold")
const RING_INNER = sdf.torus(1.02, 0.07).mat("gold")

const SANCTUARY_SDF = sdf.union(
  TEMPLE_BASE,
  CRYSTAL_CORE.rotate((c) => c.phase * 360, "z").at(0, 0, (c) => 2.55 + Math.sin(c.phase * Math.PI * 2) * 0.22),
  RING_OUTER.rotate((c) => 28 + Math.sin(c.phase * Math.PI * 2) * 14, "x").rotate((c) => c.phase * 360, "z").at(0, 0, 2.55),
  RING_INNER.rotate((c) => -35, "y").rotate((c) => -c.phase * 360, "z").at(0, 0, 2.55),
)

// Two animated 3D density volumes: arcane mist hugging the dais + rising energy plume
const ARCANE_MIST = sdf.density(
  sdf.ellipsoid([3.6, 2.9, 0.95]).at(0, 0, 0.85),
  { scale: 1.15, noise: 0.55, flow: [0.7, 0.35, 0.18], seed: 7, fade: [0.2, 1.7] },
)
const ENERGY_PLUME = sdf.density(
  sdf.capsule([0, 0, 2.4], [0, 0, 5.1], 1.15, 0.45),
  { scale: 0.85, noise: 0.62, flow: [0.2, -0.25, 1.3], seed: 19, fade: [2.2, 5.3] },
)

const SUN_DIR = [-0.6, 0.55, 0.72]

scene("sanctuary_3d", { w: W, h: H, bg: "k", frames: 12, fps: 10, check: { every: 6 }, sizes: { sanctuary_hd: 2 } }, (c) => {
  c.mesh(CAM, G.faces, GMATS, {
    light: SUN_DIR,
    sun: { color: "#9cb6ff", strength: 1.0 },
    sky: { color: "#322e66", strength: 0.45 },
    lamps: [
      { at: [0, Z, 2.6], color: "#52e4ff", r: 6.5, strength: 2.4 },
      { at: [0, Z, 1.1], color: "#c76eff", r: 5.0, strength: 1.5 },
    ],
  })
  c.surface(SANCTUARY_SDF, {
    view: CAM,
    at: [0, Z, 0],
    mats: MATS_3D,
    light: SUN_DIR,
    shadows: true,
    ao: 0.9,
    rim: 0.85,
    cast: true,
    outline: true,
    ink: "k",
  })
  c.volume(ARCANE_MIST, {
    view: CAM,
    at: [0, Z, 0],
    ramp: "krstu",
    light: SUN_DIR,
    thickness: 2.1,
    ambient: 0.42,
    shadow: 0.45,
    cell: 0.13,
    blend: "alpha",
    emit: { ramp: "vwxy", strength: 0.55, glow: 0.35 },
  })
  c.volume(ENERGY_PLUME, {
    view: CAM,
    at: [0, Z, 0],
    ramp: "kvwxy",
    light: SUN_DIR,
    thickness: 2.6,
    ambient: 0.48,
    shadow: 0.55,
    cell: 0.11,
    blend: "alpha",
    emit: { ramp: "vwxy", strength: 0.85, glow: 0.5 },
  })
}, post({
  bloom: { levels: 4, strength: 0.85, spread: 0.42, above: 0.65 },
  vignette: 0.34,
}))
