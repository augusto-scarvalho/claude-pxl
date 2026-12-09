import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { art, failure, keys, PAL } from "./helpers.ts";
import { main } from "../src/node/cli.ts";
import { loadSource } from "../src/node/load.ts";
import { whenChanged } from "./passed.ts";

const test = whenChanged("test/layers.test.ts", ["lib/nature/kit.px.js", "lib/styles/nature.px.js", "lib/profiles/topdown32.px.js", "lib/nature/frozen/spruce_td32.png"]);

const LIT = '{ light: [1, 0], reach: 1, ramps: ["1d6"] }';

test("plate: each one lit on its own edges, anywhere (in a layer too); one relight lights only the outer edges", () => {
  const src = PAL + `
sprite("plates", { w: 8, h: 1 }, plate(${LIT}, rect(0, 0, 4, 1, "d")), plate(${LIT}, rect(4, 0, 4, 1, "d")))
sprite("in_layer", { w: 8, h: 1 }, layer("a", plate(${LIT}, rect(0, 0, 4, 1, "d")), plate(${LIT}, rect(4, 0, 4, 1, "d"))))
sprite("one", { w: 8, h: 1 }, rect(0, 0, 8, 1, "d"), relight(undefined, ${LIT}))`;
  assert.equal(art(src, "plates"), "1dd61dd6");
  assert.equal(art(src, "in_layer"), "1dd61dd6");
  assert.equal(art(src, "one"), "1dddddd6");
});

test('"_" in a layer clears that layer only: one that cleared nothing of its own, over what is below, is a warning', () => {
  const p = loadSource(PAL + 'sprite("a", { w: 4, h: 1 }, rect(0, 0, 4, 1, "r"), layer("fix", rect(0, 0, 2, 1, "_")))', "t.px.js");
  assert.equal(keys(p, "a"), "rrrr");
  assert.match(p.warnings[0]?.msg ?? "", /^layer 'fix': its "_" cleared nothing, it fell on what the layers below drew/);
  // its own pixels erased: no warning
  const own = loadSource(PAL + 'sprite("a", { w: 4, h: 1 }, rect(0, 0, 4, 1, "r"), layer("l", rect(0, 0, 4, 1, "w"), px(1, 0, "_")))', "t.px.js");
  assert.equal(keys(own, "a"), "wrww");
  assert.equal(own.warnings.length, 0);
  // a shade over the layer's clear leaves it clear: not an erase
  const shaded = loadSource(PAL + 'ramps("kr"); sprite("a", { w: 4, h: 1 }, rect(0, 0, 4, 1, "r"), layer("s", px(0, 0, "r"), shade([0, 0, 4, 1], 1)))', "t.px.js");
  assert.equal(keys(shaded, "a"), "krrr");
  assert.equal(shaded.warnings.length, 0);
});

test("outline: false keeps a layer's pixels out of the asset's outline, through a flip", () => {
  // a 2x2 body and a 1 px rope off to its right, on a layer of its own
  const body = 'rect(0, 1, 2, 2, "d")', rope = 'hline(3, 0, 3, "6")';
  const src = PAL + `
sprite("tent", { w: 6, h: 3, outline: "k" }, ${body}, layer("rope", { outline: false }, ${rope}))
sprite("tent_l", { w: 6, h: 3, outline: "k", flip: "x" }, ${body}, layer("rope", { outline: false }, ${rope}))
sprite("ringed", { w: 6, h: 3, outline: "k" }, ${body}, layer("rope", ${rope}))`;
  assert.equal(art(src, "tent"), [
    "........",
    ".kk.666.",
    "kddk....",
    "kddk....",
    ".kk.....",
  ].join("\n"));
  assert.equal(art(src, "tent_l"), [
    "........",
    ".666.kk.",
    "....kddk",
    "....kddk",
    ".....kk.",
  ].join("\n"));
  // without it the rope gets the line all round: a 3 px bar
  assert.match(art(src, "ringed").split("\n")[0], /kkk/);
});

test("a layer's own selout and floor for the line round its pixels: a body's selout, the sword beside it in plain ink, through a flip", () => {
  // a body and a sword side by side, ramps from the ink; the line's top row
  const two = (o: string, l = "") => art(PAL + `ramps("k1d6")
sprite("a", { w: 5, h: 1, outline: "k", ${o} }, rect(0, 0, 2, 1, "d"), layer("sword", ${l}rect(3, 0, 2, 1, "d")))`, "a").split("\n")[0];
  assert.equal(two("selout: 1"), ".11.11.", "not given: the asset's");
  assert.equal(two("selout: 1", "{ selout: false }, "), ".11.kk.");
  assert.equal(two('selout: 1, flip: "x"', "{ selout: false }, "), ".kk.11.");
  assert.equal(two('selout: 2, floor: "k"', "{ floor: false }, "), ".11.kk.", "the body's floor, none on the sword");
  assert.equal(two("", "{ selout: 1 }, "), ".kk.11.", "a selout of its own alone");
  assert.match(failure(PAL + 'ramps("k1d6"); sprite("a", { w: 2, h: 1 }, layer("l", { selout: 1 }, rect(0, 0, 2, 1, "d")))', "a").message, /recolor the asset's line/);
});

test("describe: a blend layer's line says what it covers and what drawn later hides of it", async () => {
  const src = PAL + `
sprite("box", { w: 4, h: 4 }, rect(0, 0, 4, 4, "8"))
scene("s", { w: 20, h: 10, bg: "1" }, layer("things", stamp("box", 2, 2)), layer("haze", { opacity: 0.5 }, rect(0, 0, 12, 10, "7")),
  layer("front", stamp("box", 8, 2)))`;
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js");
  writeFileSync(file, src);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { await main(["describe", file, "s", "--no-out"]); } finally { console.log = log; }
  // 12x10 of haze: 16 px over the first box, 16 hidden by the second, drawn after it, the rest over the painted ground
  assert.match(lines.join("\n"), /^ {2}haze \(opacity 0\.5\): 120 px; over painting \(88\), box \(16\); 16 px of it hidden by what is drawn later: box \(16\)$/m);
});

test("twin: drawn mirrored before it's lit, so the light stays where it is (a flip carries it across)", () => {
  const src = PAL + `
sprite("blob", { w: 6, h: 3, facing: "right", pivot: [1, 3], sockets: { front: [6, 1] }, twin: "blob_l" },
  rect(0, 0, 5, 3, "d"), px(5, 1, "d"), relight(undefined, ${LIT}))
sprite("flipped", { base: "blob", flip: "x" })`;
  // lit from the right: its right edges light (6), its left ones dark (1); the nose points right
  assert.equal(art(src, "blob"), ["1ddd6.", "1dddd6", "1ddd6."].join("\n"));
  // the twin's nose points left, and it is still lit from the right; the flip is lit from the left
  assert.equal(art(src, "blob_l"), [".1ddd6", "1dddd6", ".1ddd6"].join("\n"));
  assert.equal(art(src, "flipped"), [".6ddd1", "6dddd1", ".6ddd1"].join("\n"));
  const p = loadSource(src, "t.px.js"), t = p.image("blob_l");
  assert.deepEqual([t.pivot, t.sockets?.front, t.orient?.f?.[0]], [[5, 3], [0, 1], -1]);
  assert.throws(() => loadSource(PAL + `sprite("sign", { w: 9, h: 7, twin: "sign_l" }, text(0, 0, "AB", "r"))`, "t.px.js").image("sign_l"), /text in a twin would read backwards/);
});

const cli = async (src: string, ...args: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js");
  writeFileSync(file, src);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { await main([args[0], file, ...args.slice(1)]); } finally { console.log = log; }
  return lines.join("\n");
};
const GREENS = `pal({ k: "#14101c", E: "#2a5a2a", G: "#3e8a3a", g: "#6ab04a", P: "#3a1a5a", p: "#4a2a70", S: "#3d3a4c", s: "#5a5770", B: "#8a7a68", C: "#b8a890" })
`;

test("ramps that branch at a key: a light stepping through it is a warning in pxl check", async () => {
  // dark stone S starts both the stone ramp and the paper one: lit, a paper shadow turns stone gray
  const text = await cli(GREENS + `ramps("kSs", "SBC")
scene("s", { w: 4, h: 2, bg: "S" }, layer("glow", { light: true }, rect(0, 0, 4, 2, "k")))`, "check");
  assert.match(text, /WARNING: light stepped 'S' to 's' along the ramp "kSs", but the ramps branch there \(in "SBC" it goes on to 'B'\)/);
});

test("ramps joined end to end aren't a warning; pxl steps names the ramps a shadow went along", async () => {
  // grass "EGgl" and a potion ramp ending in the grass's darkest: shade 2 takes the grass into the potion
  const src = GREENS + `ramps("EGg", "PpE")
scene("s", { w: 8, h: 4 }, rect(0, 0, 8, 4, "G"), layer("shadow", { shade: 2 }, rect(2, 1, 4, 2, "k")))`;
  assert.doesNotMatch(await cli(src, "check"), /WARNING/);
  assert.match(await cli(src, "steps", "s", "--at", "3,1"), /in shade layer 'shadow' .* -> p {2}\(G→E along "EGg", E→p along "PpE"\)/);
});

test("a scene animated by what it places: its functions get c.frame, c.frames, c.phase over that loop", () => {
  const p = loadSource(PAL + `
anim("blink", { w: 1, h: 1, frames: 4, fps: 4 }, (c) => c.px(0, 0, c.frame % 2 ? "r" : "w"))
scene("s", { w: 8, h: 3, bg: "k" }, stamp("blink", 0, 0), (c) => c.px(2 + c.frame, 1, "g"),
  layer("l", (c) => c.px(c.frames, 2, c.phase === 0.5 ? "r" : "w")))`, "t.px.js");
  const rows = p.frames("s").map((f) => [1, 2].map((y) => [...Array(8).keys()].map((x) => f.img.data[y * 8 + x] === p.assets.get("s")!.pal.resolve("k") ? "." : "#").join("")));
  // the function's mark walks one pixel a frame; the layer's sits at x = frames (4), lit at phase 0.5
  assert.deepEqual(rows.map((r) => r[0]), ["..#.....", "...#....", "....#...", ".....#.."]);
  assert.deepEqual(rows.map((r) => r[1]), ["....#...", "....#...", "....#...", "....#..."]);
  const red = p.assets.get("s")!.pal.resolve("r");
  assert.deepEqual(p.frames("s").map((f) => f.img.data[2 * 8 + 4] === red), [false, false, true, false]);
});

test("cast from each column's foot: a base that isn't level lies where it stands", () => {
  // a hem rising from the front (x 0, y 3) to the back (x 3, y 0): every pixel is on the ground
  const src = PAL + `
sprite("hem", { w: 4, h: 4, pivot: [2, 4] }, px(0, 3, "r"), px(1, 2, "r"), px(2, 1, "r"), px(3, 0, "r"))
scene("by_column", { w: 12, h: 8, bg: "k" }, stamp("hem", 6, 6, { cast: [-1, 0], castBase: "column", silhouette: "w" }))
scene("by_pivot", { w: 12, h: 8, bg: "k" }, stamp("hem", 6, 6, { cast: [-1, 0], silhouette: "w" }))`;
  // by column: each pixel has height 0, the shadow is the hem itself; by the pivot's row the back of
  // the hem is "up" 1 to 3 rows, lands 1 to 3 px to the left, and the four pixels fall on one
  assert.equal(art(src, "by_column").split("\n").slice(2, 6).join("\n"), ["kkkkkkkwkkkk", "kkkkkkwkkkkk", "kkkkkwkkkkkk", "kkkkwkkkkkkk"].join("\n"));
  assert.deepEqual(art(src, "by_pivot").split("\n").slice(2, 6), ["kkkkkkkkkkkk", "kkkkkkkkkkkk", "kkkkkkkkkkkk", "kkkkwkkkkkkk"]);
});

test("register: each frame moved so its marker (the pelvis) lands on one x, whatever an arm does", () => {
  // the body drawn 4 px apart in two frames, an arm reaching out in the second: by the marker (in a
  // ref layer, so not in the art) both bodies land on x 4-6; by the bounding box they wouldn't
  const src = PAL + `
anim("walk", { w: 10, h: 3, register: "c" },
  frame(rect(1, 0, 3, 3, "r")), frame(rect(5, 0, 3, 3, "r"), px(9, 1, "r")),
  layer("marks", { ref: true }, frame(px(2, 1, "c")), frame(px(6, 1, "c"))))
sprite("inked", { w: 6, h: 1, register: { key: "c", x: 3 } }, px(1, 0, "r"), px(2, 0, "c"))
sprite("lost", { w: 4, h: 1, register: "c" }, px(1, 0, "r"))`;
  const p = loadSource(src, "t.px.js"), red = p.assets.get("walk")!.pal.resolve("r");
  const row = (img: { w: number; data: Uint32Array }, y: number) => [...Array(img.w).keys()].map((x) => (img.data[y * img.w + x] === red ? "r" : ".")).join("");
  const [f0, f1] = p.frames("walk").map((f) => f.img);
  assert.equal(row(f0, 1), "....rrr...");
  assert.equal(row(f1, 1), "....rrr.r.");
  // a marker drawn in the art is erased once found
  assert.equal(art(src, "inked"), "..r...");
  assert.throws(() => p.image("lost"), /register: frame 0 has no 'c' marker/);
});

test("the nature kit's spruce() under a light of its own: surface()'s options over the kit's, nothing given the kit's own", async () => {
  const { loadProject } = await import("../src/node/load.ts");
  const f = join(mkdtempSync(join(tmpdir(), "pxl-")), "t.px.js");
  writeFileSync(f, `include(${JSON.stringify(join(process.cwd(), "lib/nature/kit.px.js"))}, { palette: true }); nature.spruce("same", 52, 9); nature.spruce("lit", 52, 9, { light: [0.55, 0.55, 0.62] })`);
  const p = loadProject(f);
  assert.deepEqual([p.image("same").hash() === p.image("_spruce_s").hash(), p.image("lit").hash() === p.image("_spruce_s").hash()], [true, false]);
});

test("a layer's swap as a list mixed by mix: the next map ordered-dithered in by where it is along them, in the layer's own coordinates; mix (c) => one", () => {
  const at = (mix: string, x = 0) => art(PAL + `sprite("s", { w: 4, h: 4 }, layer("l", { x: ${x}, swap: [{}, { r: "w" }, { r: "g" }], mix: ${mix} }, rect(${-x}, 0, 4, 4, "r")))`, "s");
  assert.equal(at("0.5"), "wrwr\nrwrw\nwrwr\nrwrw", "half the second over the first, by the 4x4 Bayer");
  assert.equal(at("1.25"), "gwgw\nwwww\ngwgw\nwwww", "a quarter of the third over the second");
  assert.deepEqual([at("2"), at("9"), at("-1"), at("(c) => c.w / 4")].map((s) => s.slice(0, 4)), ["gggg", "gggg", "rrrr", "wwww"], "held at both ends; a function of the canvas");
  assert.equal(at("0.5", 1).slice(0, 4), "rwrw", "the dither goes with the layer: moved 1 px, the pattern with it");
  assert.match(failure(PAL + 'sprite("s", { w: 1, h: 1 }, layer("l", { swap: [{}, 5] }, px(0, 0, "r")))', "s").message, /swap is a palette map, .* or a list of them mixed by mix/);
  assert.match(failure(PAL + 'sprite("s", { w: 1, h: 1 }, layer("l", { swap: [{}, {}], mix: "dusk" }, px(0, 0, "r")))', "s").message, /mix is where it is along swap's maps/);
  assert.match(failure(PAL + 'sprite("s", { w: 1, h: 1 }, layer("l", { mix: 1 }, px(0, 0, "r")))', "s").message, /mix goes with swap/);
});

test("elliptical drop shadows on of shade layers: shadow \"ellipse\", blob { wide, deep, right, down }, per-stamp overrides, relations, and validation", () => {
  const P = PAL + `ramps("kr")
sprite("fig", { w: 10, h: 10, pivot: "bottom" }, rect(1, 0, 8, 10, "w"))
sprite("unpiv", { w: 6, h: 4 }, rect(0, 0, 6, 4, "w"))
`;
  // 1. shadow: "ellipse" casts a centered ground oval at the feet instead of a tall projected silhouette
  const ell = art(P + `scene("s", { w: 20, h: 16, bg: "r" },
    layer("sh", { shade: true, of: "props", shadow: "ellipse" }),
    layer("props", stamp("fig", 10, 12)))`, "s").split("\n");
  // The figure's feet end at row 11 (pivot y=12): shadow oval must extend onto row 12 (below the feet) and NOT project onto row 4
  assert.ok(ell[12].includes("k"), `expected elliptical blob below feet on row 12: ${ell[12]}`);
  assert.ok(!ell[4].includes("k"), `expected no silhouette shadow high up on row 4: ${ell[4]}`);
  // Symmetric horizontally around x=10 (columns 0..19: col x mirrors col 19-x on row 12)
  assert.equal(ell[12], [...ell[12]].reverse().join(""), `expected centered symmetric blob on row 12: ${ell[12]}`);

  // 2. blob: { wide, deep, right } activates elliptical shadows without cast and shifts right (including on flipped copies)
  const shifted = art(P + `scene("s", { w: 20, h: 16, bg: "r" },
    layer("sh", { shade: true, of: "props", blob: { wide: 0.75, deep: 0.5, right: 0.25 } }),
    layer("props", stamp("fig", 10, 12, { flip: "x" })))`, "s").split("\n");
  const kSpan = (row: string) => [row.indexOf("k"), row.lastIndexOf("k")];
  const [c0, c1] = kSpan(ell[12]), [s0, s1] = kSpan(shifted[12]);
  assert.ok(s0 > c0 && s1 > c1, `expected right: 0.25 to shift blob right (${s0}..${s1} vs ${c0}..${c1})`);

  // 3. Per-stamp overrides: mixed cast layer with one stamp opting into ellipse, plus shadow: false and cast override on ellipse layer
  const mixed = art(P + `scene("s", { w: 24, h: 14, bg: "r" },
    layer("sh", { shade: true, of: "props", cast: [0, 0.5] }),
    layer("props",
      stamp("fig", 6, 10, { shadow: "ellipse" }),
      stamp("fig", 18, 10, { shadow: false })))`, "s").split("\n");
  assert.ok(mixed[10].slice(0, 12).includes("k"), "left figure opted into shadow: \"ellipse\"");
  assert.ok(!mixed[10].slice(12).includes("k") && !mixed[11].slice(12).includes("k"), "right figure shadow: false draws no shadow");

  // 4. Unpivoted sprite, tile(), standalone cast: "ellipse", and beside relation (reads real body, not blob)
  const unpiv = art(P + `scene("s", { w: 12, h: 10, bg: "r" },
    layer("sh", { shade: true, of: "props", shadow: "ellipse", blob: { wide: 1, deep: 0.5 } }),
    layer("props", stamp("unpiv", 3, 3)))`, "s").split("\n");
  assert.ok(unpiv[7].includes("k"), `expected unpivoted sprite blob centered under bottom row (row 7): ${unpiv[7]}`);
  const tiled = art(P + `scene("s", { w: 16, h: 10, bg: "r" },
    layer("sh", { shade: true, of: "props", shadow: "ellipse", blob: { wide: 0.8, deep: 0.5 } }),
    layer("props", tile("unpiv", 1, 2, 2, 1)))`, "s").split("\n");
  assert.ok(tiled[6].slice(0, 8).includes("k") && tiled[6].slice(7).includes("k"), `expected tile() elliptical shadows under both tiles: ${tiled[6]}`);
  const standalone = art(P + `scene("s", { w: 14, h: 10, bg: "r" },
    layer("sh", { shade: true }, stamp("fig", 7, 8, { cast: "ellipse" })))`, "s").split("\n");
  assert.ok(standalone[8].includes("k") && !standalone[2].includes("k"), "standalone cast: \"ellipse\" draws oval at pivot");
  // Validation errors
  assert.match(failure(P + 'scene("s", { w: 8, h: 8 }, layer("sh", { shade: true, shadow: "ellipse" }))', "s").message, /add of:/);
  assert.match(failure(P + 'scene("s", { w: 8, h: 8 }, layer("sh", { shade: true, of: "p", cast: [1, 0], shadow: "ellipse" }), layer("p"))', "s").message, /not both/);
  assert.match(failure(P + 'scene("s", { w: 8, h: 8 }, layer("sh", { shade: true, of: "p", shadow: "box" }), layer("p"))', "s").message, /shadow must be "ellipse"/);
  assert.match(failure(P + 'scene("s", { w: 8, h: 8 }, layer("sh", { shade: true, of: "p", blob: { wide: 0 } }), layer("p"))', "s").message, /wide must be a positive number/);
  assert.match(failure(P + 'scene("s", { w: 8, h: 8 }, layer("sh", { shade: true, of: "p", blob: { bogus: 1 } }), layer("p"))', "s").message, /unknown option bogus/);
});
