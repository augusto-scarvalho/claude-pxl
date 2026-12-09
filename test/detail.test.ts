// Detail in screen px (the library's F2c): a builder's texture at the ppm it is drawn at, surface()'s
// tones and ink, the foliage brush, decals lit by the surface under them, sdf.scatter's points, frozen
// cells, headings by degrees, a chibi's arms against its body.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { keys, PAL } from "./helpers.ts";
import { loadProject, loadSource } from "../src/node/load.ts";
import { writeOutputs } from "../src/node/output.ts";
import { checkProject } from "../src/node/check.ts";
import { PX, tree } from "../src/core/builders.ts";
import { scatter } from "../src/core/scatter.ts";
import { compile, sdf } from "../src/core/sdf.ts";
import { bodyOf } from "../src/core/rig3d.ts";
import { whenChanged } from "./passed.ts";

const test = whenChanged("test/detail.test.ts", ["lib/nature/trees.px.js", "lib/styles/hand32.px.js", "lib/profiles/topdown32.px.js",
  ...["momiji_td32", "oak_td32"].map((n) => `lib/nature/frozen/${n}.png`)]);

test("make3d.tree given its ppm: leaves a 3 px brush, none nearer than make3d.px.cluster; without it the meters it had", () => {
  assert.deepEqual([tree({ leaves: 28 }).details.leaves.count, tree({ leaves: 28 }).details.leaves.size], [28, 0.1]);
  const at = (ppm: number) => tree({ leaves: 28, ppm }).details.leaves;
  assert.deepEqual([at(9).count, at(9).size], [(9 / PX.cluster) ** 2, PX.leaf / 9], "sparse where the grid is coarse");
  assert.deepEqual([at(72).count, at(72).size], [28, PX.leaf / 72], "as many as asked where it's fine, still 3 px");
  assert.equal(keys(loadSource(PAL + `sprite("a", { w: make3d.px.grain, h: 1 }, rect(0, 0, 2, 1, "r"))`, "t.px.js"), "a"), "rr", "make3d.px in an art file");
});

test("a builder made without a ppm is made at the drawing call's (draw3d, turnaround, a world's part, surface); a genre's tones", () => {
  const p = loadSource(PAL + `ramps("krgw")
const O = { view: { kind: "side", origin: [60, 108] }, ppm: 20, mats: { leaf: "krgw", bark: "krgw" } }, T = { ...O, view: "side", headings: ["s"] }, A = make3d.tree({ leaves: 28, seed: 3 })
const at = (ppm) => make3d.tree({ leaves: 28, seed: 3, ppm })
sprite("a", { w: 120, h: 110 }, draw3d(A, O))
sprite("b", { w: 120, h: 110 }, draw3d(at(20), O))
sprite("c", { w: 120, h: 110 }, draw3d(at(60), O))
const W = (params) => world3d({ parts: { oak: { make: "tree", params } } })
sprite("wa", { w: 120, h: 110 }, draw3d(W({ leaves: 28, seed: 3 }), O))
sprite("wb", { w: 120, h: 110 }, draw3d(W({ leaves: 28, seed: 3, ppm: 20 }), O))
turnaround("ta", A, T)
turnaround("tb", at(20), T)
const S = { view: "side", ppm: 3, mats: { leaf: "krgw", bark: "krgw" }, at: [8, 15] }
sprite("s", { w: 16, h: 16 }, surface(make3d.tree({ seed: 3 }).field, S))
sprite("s3", { w: 16, h: 16 }, surface(make3d.tree({ seed: 3, ppm: 3 }).field, S))
sprite("s100", { w: 16, h: 16 }, surface(make3d.tree({ seed: 3, ppm: 100 }).field, S))
genre("two", { tones: 2 })
turnaround("g", make3d.tree({ seed: 3 }), { ...T, genre: "two" })`, "t.px.js");
  assert.ok(keys(p, "a") === keys(p, "b") && keys(p, "a") !== keys(p, "c"), "draw3d: its leaves at 20 px to the meter");
  assert.ok(keys(p, "wa") === keys(p, "wb") && keys(p, "ta_s") === keys(p, "tb_s"), "a world's part, a turnaround");
  assert.ok(keys(p, "s") === keys(p, "s3") && keys(p, "s") !== keys(p, "s100"), "surface: the crown's grain at 3");
  assert.deepEqual([...new Set(keys(p, "g_s").replace(/[.\n]/g, ""))].sort(), ["k", "w"], "the genre's 2 tones");
});

test("trees.px.js at a coarse ppm: the clusters grown to make3d.px.cluster keep the crown's outline (a birch, a cypress)", () => {
  const f = join(mkdtempSync(join(tmpdir(), "pxl-")), "t.px.js"), O = `{ view: { kind: "side", pitch: 10 }, ppm: 12, mats: trees.mats, headings: ["s"] }`;
  writeFileSync(f, `include(${JSON.stringify(join(import.meta.dirname, "../lib/nature/trees.px.js"))})
for (const sp of ["birch", "cypress"]) { turnaround(sp, make3d[sp]({ height: 3, seed: 2 }), ${O}); turnaround(sp + "_m", make3d[sp]({ height: 3, seed: 2, ppm: 1000 }), ${O}) }`);
  const p = loadProject(f);
  try {
    for (const sp of ["birch", "cypress"]) {
      const [a, m] = [p.image(`${sp}_s`), p.image(`${sp}_m_s`)];
      assert.ok(Math.abs(a.w - m.w) <= 3 && Math.abs(a.h - m.h) <= 3, `${sp}: ${a.w}x${a.h} at 12 px to the meter, ${m.w}x${m.h} with its meters`);
    }
  } finally { rmSync(dirname(f), { recursive: true, force: true }); }
});

const BALL = PAL + `ramps("krgw")
const B = sdf.sphere(0.5).at(0, 0, 0.5), O = { view: { kind: "side", pitch: 0 }, ppm: 16, at: [12, 21], mats: { "": "krgw" }, outline: false }
`;
test("surface: tones cuts each ramp to that many (its ends kept); ink a line all round outside it, as a 2D outline", () => {
  const p = loadSource(BALL + `sprite("all", { w: 24, h: 24 }, surface(B, O))
sprite("two", { w: 24, h: 24 }, surface(B, { ...O, tones: 2 }))
sprite("ink", { w: 24, h: 24 }, surface(B, { ...O, ink: "k" }))
sprite("ink2d", { base: "all", outline: "k" })`, "t.px.js");
  assert.ok(new Set(keys(p, "all").replace(/[.\n]/g, "")).size > 2);
  assert.deepEqual([...new Set(keys(p, "two").replace(/[.\n]/g, ""))].sort(), ["k", "w"]);
  // the 2D outline grows the box a px each way: cut back, the same pixels
  assert.equal(keys(p, "ink"), keys(p, "ink2d").split("\n").slice(1, -1).map((r) => r.slice(1, -1)).join("\n"));
});

test("surface: ink true lines each material in its ramp's first key, its fill the rest; ink 2 its second where the line faces the light", () => {
  const p = loadSource(PAL + `pal({ A: "#103010", B: "#205020", C: "#40a040", D: "#80e080", E: "#301010", F: "#502020", G: "#a04040", H: "#e08080", I: "#183c18", J: "#401818" })
const F = sdf.union([sdf.sphere(0.5).at(-0.5, 0, 0.5).mat("a"), sdf.sphere(0.5).at(0.5, 0, 0.5).mat("b")]), V = { view: { kind: "side", pitch: 0 }, ppm: 12, at: [16, 15], outline: false }
sprite("plain", { w: 32, h: 16 }, surface(F, { ...V, mats: { a: "BCD", b: "FGH" } }))
sprite("k", { w: 32, h: 16 }, surface(F, { ...V, mats: { a: "BCD", b: "FGH" }, ink: "k" }))
sprite("one", { w: 32, h: 16 }, surface(F, { ...V, mats: { a: "ABCD", b: "EFGH" }, ink: true }))
sprite("two", { w: 32, h: 16 }, surface(F, { ...V, mats: { a: "AIBCD", b: "EJFGH" }, ink: 2 }))`, "t.px.js");
  const [plain, k, one, two] = ["plain", "k", "one", "two"].map((n) => keys(p, n).replace(/\n/g, ""));
  for (let i = 0; i < plain.length; i++) {
    // the fill as the plain ramps draw it; the line where ink "k" draws its own, in each ball's line tones
    for (const s of [one, two]) assert.equal(s[i], plain[i] !== "." ? plain[i] : k[i] === "k" ? s[i] : ".", `at ${i}`);
    if (plain[i] === "." && k[i] === "k") assert.ok("AE".includes(one[i]) && "AIEJ".includes(two[i]), `${one[i]} ${two[i]} at ${i}`);
  }
  // the left ball's line its own green, the right one's its red; facing the light (the upper left) the second tone
  const row = keys(p, "two").split("\n")[8];
  assert.deepEqual([row.match(/[A-J]/)![0], row.match(/[A-J](?=\.*$)/)![0], keys(p, "one").split("\n")[8].match(/[A-J]/)![0]], ["I", "E", "A"]);
  assert.throws(() => loadSource(PAL + `sprite("x", { w: 8, h: 8 }, surface(sdf.sphere(0.3), { mats: { "": "kr" }, ink: 2 }))`, "t.px.js").image("x"), /first 2 keys are the line, its fill the rest/);
});

test("foliage: tufts stepped from the tone under them, in rows step apart; none on the ramp's darkest or off it; vary keeps a seed's", () => {
  const p = loadSource(PAL + `sprite("f", { w: 6, h: 4 }, rect(0, 0, 6, 4, "g"), rect(0, 3, 6, 1, "k"), foliage("krgw", { tufts: ["+"], step: [2, 2], vary: 0 }))
sprite("v1", { w: 24, h: 12 }, rect(0, 0, 24, 12, "r"), foliage("krgw", { step: [4, 3], seed: 2 }))
sprite("v2", { w: 24, h: 12 }, rect(0, 0, 24, 12, "r"), foliage("krgw", { step: [4, 3], seed: 2 }))
sprite("v3", { w: 24, h: 12 }, rect(0, 0, 24, 12, "r"), foliage("krgw", { step: [4, 3], seed: 3 }))`, "t.px.js");
  assert.equal(keys(p, "f"), "wgwgwg\ngggggg\ngwgwgw\nkkkkkk");
  assert.equal(keys(p, "v1"), keys(p, "v2"));
  assert.notEqual(keys(p, "v1"), keys(p, "v3"));
  assert.match(String((() => { try { loadSource(PAL + `sprite("x", { w: 2, h: 2 }, foliage("krgw", { tufts: ["+x"] }))`, "t.px.js").image("x"); } catch (e) { return e; } })()), /\+ \(a tone up\)/);
});

const LIT = BALL + `sprite("dot", { pivot: "center" }, "rrr\\nrgr\\nrrr")
const D = { on: B, point: [0, -0.5, 0.5], view: O.view, ppm: O.ppm, at: O.at }
`;
test("decal: lit \"surface\" steps each texel from the tone under it (its commonest as it is); glow apart from lit; wrap's size in px", () => {
  const p = loadSource(LIT + `sprite("bare", { w: 24, h: 24 }, surface(B, O))
sprite("on", { w: 24, h: 24 }, surface(B, O), decal("dot", { ...D, lit: "surface" }))
sprite("glow", { w: 24, h: 24 }, surface(B, O), decal("dot", { ...D, lit: false }))
sprite("still", { w: 24, h: 24 }, surface(B, O), decal("dot", { ...D, lit: false, glow: false }))
sprite("m", { w: 24, h: 24 }, surface(B, { ...O, ppm: 32, at: [12, 23] }), decal("dot", { ...D, ppm: 32, at: [12, 23], mode: "wrap" }))
sprite("px", { w: 24, h: 24 }, surface(B, { ...O, ppm: 32, at: [12, 23] }), decal("dot", { ...D, ppm: 32, at: [12, 23], mode: "wrap", size: "px" }))
sprite("plain32", { w: 24, h: 24 }, surface(B, { ...O, ppm: 32, at: [12, 23] }))`, "t.px.js");
  const a = keys(p, "bare"), b = keys(p, "on"), diff = [...a].filter((ch, i) => ch !== b[i]);
  // only the middle texel, a step lighter than what is under it ("rrr" is the art's commonest: as the surface)
  assert.equal(diff.length, 1);
  assert.equal("krgw".indexOf(b[[...a].findIndex((ch, i) => ch !== b[i])]), "krgw".indexOf(a[[...a].findIndex((ch, i) => ch !== b[i])]) + 1);
  assert.ok(p.image("glow").emit?.some((v) => v > 0));
  assert.equal(p.image("still").emit?.some((v) => v > 0) ?? false, false);
  assert.equal(keys(p, "still"), keys(p, "glow"));
  // at 32 px a meter: a 3 texel decal 3/16 m across is 6 px; a texel to a px, 3
  const changed = (n: string) => [...keys(p, "plain32")].filter((ch, i) => ch !== keys(p, n)[i]).length;
  assert.ok(changed("m") > 2 * changed("px"), `${changed("m")} px against ${changed("px")}`);
});

test("sdf.scatter's points(): where each stands on the field as it is, its moves applied (a decal's point)", () => {
  const got = scatter(sdf.sphere(0.5).at(0, 0, 2), { count: 40, size: 0.02 }).points();
  assert.ok(got.length > 10);
  for (const q of got) {
    assert.ok(Math.abs(Math.hypot(q.p[0], q.p[1], q.p[2] - 2) - 0.5) < 0.03, `on the ball at z 2: ${q.p}`);
    assert.ok(q.n[0] * q.p[0] + q.n[1] * q.p[1] + q.n[2] * (q.p[2] - 2) > 0.4, "its normal out of the ball");
  }
});

test("sdf.scatter on animated inner geometry (make3d.tree): leaves stay attached to the swaying canopy across the full loop", () => {
  const b = tree({ leaves: 26, wind: [-0.18, 0], seed: 11, ppm: 30 });
  const splats = scatter(b.field!, b.details.leaves);
  assert.ok(splats.n > 100);
  for (const ph of [0, 0.17, 0.33, 0.5, 0.67, 0.83]) {
    const clock = { t: ph, phase: ph, frame: Math.round(ph * 24), frames: 24 };
    const C = compile(b.field!, clock);
    const mv = splats.move!(clock);
    let maxDist = 0;
    for (let i = 0; i < splats.n; i++) {
      const p: [number, number, number] = [splats.pos[i * 3], splats.pos[i * 3 + 1], splats.pos[i * 3 + 2]];
      const q = mv(i, p);
      const dist = C.d(q[0], q[1], q[2]);
      if (dist > maxDist) maxDist = dist;
    }
    assert.ok(maxDist < 0.04, `phase ${ph}: max leaf distance ${maxDist.toFixed(3)} m from canopy`);
  }
  // points() still recovers unit outward normals on animated + fluttering scatters
  const pts = splats.points();
  assert.equal(pts.length, splats.n);
  assert.ok(pts.every((q) => Math.abs(Math.hypot(q.n[0], q.n[1], q.n[2]) - 1) < 1e-3));
});

test("frozen: the build writes the PNG when it isn't there, then reads it; pxl check says when the live render drifts", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-frozen-")), file = join(dir, "t.px.js");
  const src = (k: string) => PAL + `sprite("_live", { w: 3, h: 2, pivot: "bottom" }, rect(0, 0, 3, 2, "r"), px(1, 0, "${k}"))
sprite("cell", { png: "cell.png", frozen: "_live" })
sprite("brushed", { base: "cell" }, px(0, 0, "g"))`;
  try {
    writeFileSync(file, src("w"));
    let p = loadProject(file);
    assert.ok(p.files.includes(join(dir, "cell.png")), "counted before it's written: the tests' cache checks it again when it comes");
    writeOutputs(p, join(dir, "out"), { preview: false });
    assert.ok(existsSync(join(dir, "cell.png")));
    writeFileSync(file, src("k"));
    p = loadProject(file);
    assert.deepEqual([keys(p, "cell"), keys(p, "brushed"), p.image("cell").pivot], ["rwr\nrrr", "gwr\nrrr", [1.5, 2]], "the PNG, not the new live render; the live one's pivot");
    assert.match(checkProject(p).lines.join("\n"), /cell › WARNING: frozen: its live render '_live' drifted from cell\.png: 1 px differ/);
    writeFileSync(file, src("w"));
    assert.equal(checkProject(loadProject(file)).lines.length, 0);
    assert.match(String((() => { try { loadSource(PAL + `sprite("_l", { w: 1, h: 1 }); sprite("c", { png: "c.png", frozen: "_l", outline: "k" })`, "t.px.js"); } catch (e) { return e; } })()), /frozen names the asset its png is a render of.*not outline/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("rig3d's default body: at few heads the arms hang against the torso; the traveler's 3 heads as they were", () => {
  const chibi = bodyOf({ h: 24, heads: 2.5 }), trav = bodyOf({ h: 34, heads: 3 });
  assert.ok(chibi.shoulders[1] <= chibi.r.body[1] + chibi.r.arm[0] + 1e-9, `${chibi.shoulders[1]}`);
  assert.equal(trav.shoulders[1], 6 - 1.1);
});
