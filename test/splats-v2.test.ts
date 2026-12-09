import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TRANSPARENT, channels, pack } from "../src/core/color.ts";
import { encodeGlb } from "../src/core/files3d.ts";
import { surfaceNets } from "../src/core/grids.ts";
import { sdf } from "../src/core/sdf.ts";
import { loadProject, loadSource } from "../src/node/load.ts";

function avgLuma(data: Uint32Array): number {
  let sum = 0, cnt = 0;
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (c === TRANSPARENT) continue;
    const [r, g, b] = channels(c);
    sum += 0.299 * r + 0.587 * g + 0.114 * b;
    cnt++;
  }
  return cnt ? sum / cnt : 0;
}

test("splats v2: vote: true (2x2 supersampling + hard surfel majority vote) & outline: 'self'", () => {
  const p = loadSource(`
    pal({
      a: "#1b281c", b: "#2f5232", c: "#4e8a4a", d: "#86cc68", e: "#c8f29e",
      r: "#3a141c", R: "#7c2030", q: "#c83848", Q: "#f58888",
    })
    ramps("abcde", "rRqQ")
    const F = sdf.union(
      sdf.sphere(0.45).at([-0.25, 0, 0.55]).mat("leaf"),
      sdf.sphere(0.42).at([0.25, 0, 0.52]).mat("ruby"),
    )
    const S = sdf.splats(F, { spacing: 0.045, size: 0.045, seed: 3 })
    sprite("soft", { w: 48, h: 48 },
      splats(S, { view: "side", ppm: 30, mats: { leaf: "abcde", ruby: "rRqQ" }, blend: "cut" }),
    )
    sprite("voted", { w: 48, h: 48 },
      splats(S, { view: "side", ppm: 30, mats: { leaf: "abcde", ruby: "rRqQ" }, blend: "cut", vote: true, outline: "self" }),
    )
    sprite("no_out", { w: 48, h: 48 },
      splats(S, { view: "side", ppm: 30, mats: { leaf: "abcde", ruby: "rRqQ" }, blend: "cut", vote: true, outline: false }),
    )
  `);
  const soft = p.image("soft");
  const voted = p.image("voted");
  const noOut = p.image("no_out");
  const countOpaque = (d: Uint32Array) => d.reduce((s, c) => s + (c !== TRANSPARENT ? 1 : 0), 0);
  assert.ok(countOpaque(soft.data) > 200);
  assert.ok(countOpaque(voted.data) > 200);
  // Every opaque color in voted stays strictly within the declared ramps
  const pal = p.assets.get("voted")!.pal;
  const allowed = new Set([..."abcderRqQ"].map((k) => pal.resolve(k)!));
  for (const c of voted.data) if (c !== TRANSPARENT) assert.ok(allowed.has(c), "voted pixel stays strictly in palette");
  // outline: "self" darkens silhouette pixels relative to outline: false
  assert.ok(avgLuma(voted.data) < avgLuma(noOut.data), "outline: 'self' darkens silhouette relative to outline: false");
});

test("leaf: true two-sided translucency keeps shaded foliage canopies brighter on surface() and splats()", () => {
  const p = loadSource(`
    pal({ a: "#182818", b: "#2c5428", c: "#4c883c", d: "#7cc052", e: "#b8ee7c" })
    ramps("abcde")
    // Back-lit canopy (light from behind +y and slightly down) to emphasize two-sided translucency & shadow attenuation
    const canopy = sdf.union(
      sdf.sphere(0.45).at([0, -0.2, 0.6]).mat("foliage"),
      sdf.sphere(0.45).at([0, 0.35, 0.65]).mat("foliage"),
    )
    const L = [0.1, 0.9, 0.35]
    sprite("surf_std", { w: 40, h: 40 },
      surface(canopy, { view: "side", ppm: 24, light: L, mats: { foliage: { ramp: "abcde" } } }),
    )
    sprite("surf_leaf", { w: 40, h: 40 },
      surface(canopy, { view: "side", ppm: 24, light: L, mats: { foliage: { ramp: "abcde", leaf: true } } }),
    )
    const S = sdf.splats(canopy, { spacing: 0.05, size: 0.05, light: L, seed: 7 })
    sprite("splat_std", { w: 40, h: 40 },
      splats(S, { view: "side", ppm: 24, light: L, mats: { foliage: { ramp: "abcde" } } }),
    )
    sprite("splat_leaf", { w: 40, h: 40 },
      splats(S, { view: "side", ppm: 24, light: L, mats: { foliage: { ramp: "abcde", leaf: true } } }),
    )
  `);
  const surfStd = avgLuma(p.image("surf_std").data);
  const surfLeaf = avgLuma(p.image("surf_leaf").data);
  const splatStd = avgLuma(p.image("splat_std").data);
  const splatLeaf = avgLuma(p.image("splat_leaf").data);
  assert.ok(surfLeaf > surfStd + 8, `surface leaf:true (${surfLeaf.toFixed(1)}) should be brighter than std (${surfStd.toFixed(1)})`);
  assert.ok(splatLeaf > splatStd + 8, `splats leaf:true (${splatLeaf.toFixed(1)}) should be brighter than std (${splatStd.toFixed(1)})`);
});

test("sdf.splats('model.glb'): samples surfel splats from .glb mesh and renders with palette: 'hue' & vote: true", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-glb-splats-"));
  try {
    const field = sdf.union(
      sdf.sphere(0.45).at([0, 0, 0.6]).mat("gold"),
      sdf.cylinder(0.28, 0.35).mat("stone"),
    );
    const mesh = surfaceNets(field, { size: 0.08 });
    const glb = encodeGlb(mesh, "relic", [pack(235, 190, 55), pack(110, 120, 150)]);
    writeFileSync(join(dir, "relic.glb"), glb);
    writeFileSync(join(dir, "art.px.js"), `
      pal({
        k: "#141220",
        s: "#444a64", S: "#707898", w: "#a8b0cc",
        o: "#7a5018", O: "#c89028", y: "#f4cc48", Y: "#fff4a8",
      })
      const M = sdf.splats("relic.glb", { scale: "unit", spacing: 0.035, seed: 2 })
      sprite("glb_splats", { w: 48, h: 48 },
        splats(M, { view: "iso", ppm: 32, vote: true, palette: "hue", outline: "self", blend: "cut" }),
      )
      sprite("glb_true", { w: 48, h: 48 },
        splats(M, { view: "iso", ppm: 32, vote: true, palette: false, outline: false, blend: "cut" }),
      )
    `);
    const p = loadProject(join(dir, "art.px.js"));
    const snapped = p.image("glb_splats");
    const raw = p.image("glb_true");
    let opa = 0;
    const goldKeys = new Set([..."oOyY"].map((k) => p.assets.get("glb_splats")!.pal.resolve(k)!));
    let goldHits = 0;
    for (const c of snapped.data) {
      if (c === TRANSPARENT) continue;
      opa++;
      if (goldKeys.has(c)) goldHits++;
    }
    assert.ok(opa > 200, `expected >200 opaque pixels from GLB splats, got ${opa}`);
    assert.ok(goldHits > 40, `expected hue-locked gold pixels from GLB sphere, got ${goldHits}`);
    assert.ok(raw.data.some((c) => c !== TRANSPARENT));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
