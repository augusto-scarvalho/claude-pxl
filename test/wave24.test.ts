import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../src/node/load.ts";
import { timeOfDay } from "../src/core/atmosphere.ts";

test("Wave 24: timeOfDay(t) produces coherent 24h lighting/fog/sky bundles across dawn, noon, dusk, night", () => {
  const night = timeOfDay("night");
  const dawn = timeOfDay("dawn");
  const noon = timeOfDay("noon");
  const dusk = timeOfDay("dusk");
  assert.equal(night.phase, "night");
  assert.equal(dawn.phase, "dawn");
  assert.equal(noon.phase, "noon");
  assert.equal(dusk.phase, "dusk");
  assert.ok(noon.ambient > dawn.ambient && dawn.ambient > night.ambient);
  assert.ok(noon.sun.strength > dusk.sun.strength && dusk.sun.strength > night.sun.strength);
  assert.ok(noon.night < 0.05 && night.night > 0.9);
  assert.ok(/^#[0-9a-f]{6}$/i.test(dusk.sun.color));
  assert.ok(/^#[0-9a-f]{6}$/i.test(dusk.fog.color));
  // Wrap continuity at t = 0 vs t = 1
  const t0 = timeOfDay(0), t1 = timeOfDay(1);
  assert.equal(t0.sun.color, t1.sun.color);
  assert.equal(t0.ambient, t1.ambient);
  // Unit light vector
  const len = Math.hypot(...noon.light);
  assert.ok(Math.abs(len - 1) < 1e-3);
});

test("Wave 24: critters() draws all 4 kinds cleanly with seamless loop closure & firefly emission", () => {
  const p = loadSource(`
    pal({ k: "#101420", b: "#1c2842", g: "#34543c", y: "#c8d048", Y: "#f8f498", o: "#e09038", w: "#f4f6fc", c: "#4898c8", C: "#98d8f4" })
    scene("meadow", { w: 96, h: 64, frames: 8, fps: 8 },
      rect(0, 0, 96, 64, "b"),
      critters("bird", { count: 4, y: 2, h: 20, keys: "kw", seed: 1 }),
      critters("butterfly", { count: 4, y: 22, h: 20, keys: "oYw", seed: 2 }),
      critters("firefly", { count: 6, y: 26, h: 24, keys: "yY", seed: 3 }),
      critters("fish", { count: 4, y: 48, h: 14, keys: "cC", seed: 4 }),
    )
  `);
  const frames = p.frames("meadow");
  assert.equal(frames.length, 8);
  // Verify frames animate across the loop
  let diff04 = 0;
  for (let i = 0; i < frames[0].img.data.length; i++) if (frames[0].img.data[i] !== frames[4].img.data[i]) diff04++;
  assert.ok(diff04 > 20, `expected animated critters between frames 0 and 4, got ${diff04} px`);
  // Verify fireflies emit light into img.emit
  const hasEmit = frames.some((f) => f.img.emit && f.img.emit.some((v) => v > 0));
  assert.ok(hasEmit, "firefly critters should populate img.emit automatically");
  // Verify seamless wrap (frame 8 one loop later === frame 0)
  const f0 = p.image("meadow", 0, 0);
  const fLoop = p.image("meadow", 0, 1000); // 8 frames @ 8fps = 1000ms
  assert.deepEqual(f0.data, fLoop.data, "critters loop should close bit-identically at wrap");
});

test("Wave 24: groundMarks() accumulates footprints, drags, scorch embers, fades with life, and projects through perspective()", () => {
  const p = loadSource(`
    pal({ k: "#181420", d: "#3a482c", g: "#5a7440", G: "#7ea058", o: "#e07020", y: "#ffe060", b: "#262834" })
    ramps("kdgG", "koy")
    const trail = (f) => ({ at: [10 + f * 6, 28], dir: [1, 0], air: f === 2 })
    scene("walk_marks", { w: 64, h: 40, frames: 8, fps: 8 },
      rect(0, 0, 64, 40, "g"),
      groundMarks(trail, { kind: "footprint", shade: 1, life: 5, fade: 2 }),
      groundMarks([{ at: [46, 16], frame: 2, kind: "scorch", size: 1.2 }], { keys: "ky", life: 8 }),
      groundMarks([{ at: [8, 12], frame: 0, kind: "drag" }, { at: [24, 14], frame: 1, kind: "drag" }], { shade: 1 }),
    )
    scene("hd2d_marks", { w: 96, h: 64, frames: 4, fps: 8 }, (c) => {
      const tod = timeOfDay("dusk")
      c.rect(0, 0, 96, 64, "b")
      const cam = perspective({ w: 96, h: 64, pitch: -28, fov: 40, ppm: 24 })
      const fl = model()
      fl.box("floor", [-3, cam.z - 2, -0.2], [3, cam.z + 2, 0])
      c.mesh(cam, fl.faces, { floor: { ramp: "kdgG" } }, { light: tod.light, sun: tod.sun, sky: tod.sky })
      c.groundMarks([{ at: [0, cam.z, 0], frame: 0, kind: "scorch", size: 1.5 }], { view: cam, keys: "ky" })
    })
  `);

  const frames = p.frames("walk_marks");
  const countDark = (im: typeof frames[0]["img"]) => {
    const bg = im.data[0]; // top-left untouched "g"
    let n = 0;
    for (let i = 0; i < im.data.length; i++) if (im.data[i] !== bg) n++;
    return n;
  };
  const d0 = countDark(frames[0].img);
  const d4 = countDark(frames[4].img);
  assert.ok(d4 > d0 + 30, `marks should accumulate from frame 0 (${d0} px) to frame 4 (${d4} px)`);
  // Scorch born on frame 2 should emit hot embers on frame 2 & 3, and cool down by frame 6
  assert.ok(frames[2].img.emit?.some((v) => v > 0), "fresh scorch mark on frame 2 should write hot ember img.emit");
  assert.ok(!frames[6].img.emit?.some((v) => v > 0), "cooled scorch mark on frame 6 should have zero emission");
  // Seekability check: building frame 4 directly matches frames()[4] bit-identically
  const direct4 = p.image("walk_marks", 0, 500);
  assert.deepEqual(direct4.data, frames[4].img.data, "groundMarks must be 100% seekable & deterministic");

  // HD-2D mesh + timeOfDay + projected groundMarks renders cleanly
  const hd = p.image("hd2d_marks", 0, 0);
  assert.ok(hd.bounds(), "HD-2D scene with timeOfDay + projected groundMarks should render cleanly");
});
