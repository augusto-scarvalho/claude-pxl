import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject, loadSource } from "../src/node/load.ts";
import { checkProject } from "../src/node/check.ts";
import { main } from "../src/node/cli.ts";
import { decodePng } from "../src/node/png.ts";

test("check --motion: detects loop closure jump, A->B->A pixel-boil flicker, foot-sliding, and 8-dir head inconsistency", () => {
  const p = loadSource(`
    pal({ k: "#181420", b: "#4070c0", r: "#d04040", g: "#40b060" })

    // 1. Clean smooth sine loop: 0 motion warnings
    anim("clean_idle", { w: 20, h: 24, frames: 6, fps: 8 }, (c, fi) => {
      const bob = Math.round(Math.sin((fi / 6) * Math.PI * 2));
      c.rect(7, 4 + bob, 6, 8, "b");
      c.rect(7, 12, 6, 10, "g");
    })

    // 1b. Clean 4-frame 1 px vertical walk bob (head+torso shift while feet stay grounded): 0 false positives
    anim("clean_walk_bob", { w: 20, h: 24, frames: 4, fps: 8 }, (c, fi) => {
      const bob = fi % 2;
      c.rect(6, 3 + bob, 8, 8, "b");
      c.rect(7, 11 + bob, 6, 6, "g");
      c.rect(7, 17, 2, 5, "r");
      c.rect(11, 17, 2, 5, "r");
    })

    // 2. Broken loop closure: linearly drifts right then snaps back at wrap
    anim("bad_loop", { w: 40, h: 20, frames: 6, fps: 8 }, (c, fi) => {
      c.rect(2 + fi * 2, 4, 8, 12, "b");
    })

    // 3. Pixel-boil / strobing A->B->A flicker on alternating frames
    anim("flicker_box", { w: 20, h: 20, frames: 4, fps: 8 }, (c, fi) => {
      c.rect(4, 4, 10, 10, fi % 2 === 0 ? "b" : "r");
    })

    // 4. Foot-sliding idle: feet stay on same row but drift horizontally > 2.5 px
    anim("hero_idle", { w: 30, h: 24, frames: 4, fps: 8 }, (c, fi) => {
      c.rect(10, 4, 8, 12, "b");
      c.rect(8 + fi * 2, 16, 4, 6, "r");
    })

    // 5. Compass family with outlier head width on nw
    for (const [dir, hw] of [["n", 6], ["ne", 6], ["e", 6], ["se", 6], ["s", 6], ["sw", 6], ["w", 6], ["nw", 14]]) {
      sprite("unit_" + dir, { w: 24, h: 24, pivot: "bottom" },
        rect(Math.floor((24 - hw) / 2), 4, hw, 6, "b"),
        rect(9, 10, 6, 12, "g"),
      )
    }
  `);

  const r = checkProject(p, { motion: true });
  assert.ok(!r.lines.some((l) => l.startsWith("clean_idle")), `clean_idle should have 0 warnings, got: ${r.lines.join("; ")}`);
  assert.ok(!r.lines.some((l) => l.startsWith("clean_walk_bob")), `clean_walk_bob should have 0 warnings, got: ${r.lines.join("; ")}`);
  assert.ok(r.lines.some((l) => l.includes("bad_loop") && l.includes("loop closure")), `expected loop closure warning, got: ${r.lines.join("; ")}`);
  assert.ok(r.lines.some((l) => l.includes("flicker_box") && l.includes("pixel-boil/flicker")), `expected flicker warning, got: ${r.lines.join("; ")}`);
  assert.ok(r.lines.some((l) => l.includes("hero_idle") && l.includes("foot-sliding")), `expected foot-sliding warning, got: ${r.lines.join("; ")}`);
  assert.ok(r.lines.some((l) => l.includes("unit") && l.includes("head width") && l.includes("nw")), `expected head width outlier warning, got: ${r.lines.join("; ")}`);
  assert.ok(r.coverage.includes("motion on 5 anims (1 compass family)"));
});

test("shot --focus head,feet: appends 2x zoomed head & feet crops beneath the shot cleanly", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-focus-"));
  try {
    const file = join(dir, "char.px.js");
    writeFileSync(file, `
      pal({ k: "#141020", s: "#f0c090", b: "#3060c0", r: "#a04030" })
      sprite("hero", { w: 24, h: 32, outline: "k" },
        rect(8, 3, 8, 8, "s"),
        rect(7, 11, 10, 12, "b"),
        rect(8, 23, 3, 6, "r"),
        rect(13, 23, 3, 6, "r"),
      )
    `);
    const plainOut = join(dir, "plain.png");
    const focusOut = join(dir, "focus.png");
    const code1 = await main(["shot", file, "hero", "--scale", "2", "--quiet", "--out", plainOut]);
    const code2 = await main(["shot", file, "hero", "--focus", "head,feet", "--scale", "2", "--quiet", "--out", focusOut]);
    assert.equal(code1, 0);
    assert.equal(code2, 0);
    const imgPlain = decodePng(readFileSync(plainOut));
    const imgFocus = decodePng(readFileSync(focusOut));
    assert.ok(imgFocus.h > imgPlain.h + 20, `focus shot (${imgFocus.w}x${imgFocus.h}) should append 2x focus strip below plain (${imgPlain.w}x${imgPlain.h})`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("world3d clearance(), section(), contacts() & zero-token clean check vs INTERSECTING / NEAR_GAP warnings", () => {
  const pClean = loadSource(`
    make3d.define("crate", ({ s = 1 }) => ({ field: sdf.box([s, s, s]).at([0, 0, s / 2]) }), { params: { s: [0.2, 4] } })
    const W = world3d({
      parts: {
        a: { make: "crate", at: [0, 0, 0], params: { s: 1 } },
        b: { make: "crate", at: [2.0, 0, 0], params: { s: 1 } },
        top: { make: "crate", on: "a", params: { s: 0.6 } },
      },
    })
    const cAB = W.clearance("a", "b")
    const cATop = W.clearance("a", "top")
    const secMid = W.section("a", 0.5)
    const secHigh = W.section("a", 2.0)
    log(JSON.stringify({ cAB: +cAB.toFixed(2), cATop: +cATop.toFixed(2), secMid, secHigh, contacts: W.contacts() }))
  `);
  const rawLog = pClean.logsOut[0];
  const parsed = JSON.parse(rawLog.slice(rawLog.indexOf("{"))) as {
    cAB: number;
    cATop: number;
    secMid: { empty: boolean; area: number; w: number; d: number };
    secHigh: { empty: boolean; area: number };
    contacts: { a: string; b: string; state: string }[];
  };
  assert.ok(parsed.cAB >= 0.9 && parsed.cAB <= 1.15, `expected ~1.0 m clearance between a & b, got ${parsed.cAB}`);
  assert.ok(Math.abs(parsed.cATop) <= 0.12, `expected ~0 m contact clearance between a & top, got ${parsed.cATop}`);
  assert.equal(parsed.secMid.empty, false);
  assert.ok(parsed.secMid.area > 0.85 && parsed.secMid.area < 1.15, `expected ~1.0 m^2 cross-section, got ${parsed.secMid.area}`);
  assert.equal(parsed.secHigh.empty, true);
  assert.equal(parsed.contacts.find((c) => c.a === "a" && c.b === "b")?.state, "DISJOINT");
  assert.equal(parsed.contacts.find((c) => c.a === "a" && c.b === "top")?.state, "CONTACT");

  // Clean world emits 0 assembly contact warnings
  const rClean = checkProject(pClean);
  assert.equal(rClean.warnings, 0, `expected 0 warnings on clean world, got: ${rClean.lines.join("; ")}`);

  // Broken world with colliding crates + floating crate triggers exact INTERSECTING and NEAR_GAP warnings
  const pBad = loadSource(`
    make3d.define("crate", ({ s = 1 }) => ({ field: sdf.box([s, s, s]).at([0, 0, s / 2]) }), { params: { s: [0.2, 4] } })
    const W = world3d({
      parts: {
        a: { make: "crate", at: [0, 0, 0], params: { s: 1 } },
        b: { make: "crate", at: [0.4, 0, 0], params: { s: 1 } },
        floater: { make: "crate", at: [3.0, 0, 0.14], params: { s: 1 } },
      },
    })
  `);
  const rBad = checkProject(pBad);
  assert.ok(rBad.lines.some((l) => l.includes("a <-> b INTERSECTING")), `expected INTERSECTING warning, got: ${rBad.lines.join("; ")}`);
  assert.ok(rBad.lines.some((l) => l.includes("floater <-> ground NEAR_GAP")), `expected NEAR_GAP warning, got: ${rBad.lines.join("; ")}`);

  // Existing examples/sdf/world.px.js stays completely clean (0 warnings)
  const wEx = loadProject("examples/sdf/world.px.js", { checksOnly: true });
  const rEx = checkProject(wEx, { file: "world.px.js" });
  assert.equal(rEx.warnings, 0, `examples/sdf/world.px.js should stay 0 warnings, got: ${rEx.lines.join("; ")}`);
});
