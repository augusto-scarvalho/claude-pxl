import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { art, failure, keys, PAL } from "./helpers.ts";
import { perspective, road, side } from "../src/core/perspective.ts";
import { bayer, fbm, latticeHash, seamless, vec, vnoise } from "../src/core/util.ts";
import { loadProject, loadSource } from "../src/node/load.ts";
import { compareSilhouettes, packSheet, playAll, preview, sheetJson } from "../src/core/render.ts";
import { TRANSPARENT, pack } from "../src/core/color.ts";
import { readJoints, readMotion, sideColor } from "../src/core/pose.ts";
import { chain } from "../src/core/chain.ts";
import { rotate } from "../src/core/rotate.ts";
import { ik } from "../src/core/rig.ts";
import { Img } from "../src/core/image.ts";
import { whenChanged } from "./passed.ts";

const test = whenChanged("test/core.test.ts");

const eq = (a: string, b: string) => assert.equal(a, b);

test("grid: trimmed rows, short rows padded", () => {
  eq(art(PAL + 'sprite("a", `\n    rr\n    r\n`)', "a"), "rr\nr.");
});

test("mirror even, odd and vertical", () => {
  eq(art(PAL + 'sprite("a", { mx: true }, "rw")', "a"), "rwwr");
  eq(art(PAL + 'sprite("a", { mx: "c", my: "c" }, "r.\\n.w")', "a"), "r.r\n.w.\nr.r");
});

test("outline grows the canvas; outline8 adds diagonals", () => {
  eq(art(PAL + 'sprite("a", { outline: "k" }, "r")', "a"), ".k.\nkrk\n.k.");
  eq(art(PAL + 'sprite("a", { outline8: "k" }, "r")', "a"), "kkk\nkrk\nkkk");
});

test("variants: swap, flip, rot", () => {
  const base = PAL + 'sprite("a", "rw\\nr.");';
  eq(art(base + 'sprite("b", { base: "a", swap: { r: "g" } })', "b"), "gw\ng.");
  eq(art(base + 'sprite("b", { base: "a", flip: "x" })', "b"), "wr\n.r");
  eq(art(base + 'sprite("b", { base: "a", rot: 90 })', "b"), "rr\n.w");
});

test("overlay keeps with '.', erases with '_'", () => {
  eq(art(PAL + 'sprite("a", "rrr"); sprite("b", { base: "a" }, "._w")', "b"), "r.w");
});

test("stamps resolve lazily and use the host palette for swaps", () => {
  eq(art(PAL + 'sprite("b", { w: 3, h: 1 }, stamp("_p", 1, 0)); sprite("_p", "w")', "b"), ".w.");
  eq(art(PAL + 'sprite("_p", "r"); sprite("b", { w: 2, h: 1 }, stamp("_p", 0, 0, { swap: { r: "g" } }), px(1, 0, "r"))', "b"), "gr");
});

test("a copy a ramp step darker: stamp's shade (swap wins where it says), a rig slot's own far", () => {
  const R = PAL + 'pal({ G: 3, b: 12 }); ramps("kGg", "kbw"); sprite("_p", "gwr");';
  eq(art(R + 'sprite("a", { w: 3, h: 3 }, stamp("_p", 0, 0, { shade: 1 }), stamp("_p", 0, 1, { shade: 2, swap: { w: "r" } }), stamp("_p", 0, 2, { shade: -1 }))', "a"), "Gbr\nkrr\ngwr");
  const rig = (far: string) => art(R + `sprite("man_leg", "gg"); rig("man", { w: 3, h: 2, facing: "right", guide: false, far: 1, slots: { leg: { at: [1, 0], size: [2, 1], pivot: [0, 0], side: "l"${far} } } })`, "man");
  eq(rig(""), ".GG\n...");
  eq(rig(", far: 0"), ".gg\n...");
  eq(rig(", far: 2"), ".kk\n...");
});

test("floor: selout, and a stamp's shade, stop a key above it when every ramp starts at the ink", () => {
  const R = 'use("pico8"); pal({ k: 0, D: 2, d: 8, w: 7 }); ramps("kDd"); ';
  eq(art(R + 'sprite("t", { w: 3, h: 3, inline: "k", selout: 2 }, rect(0, 0, 3, 3, "d"))', "t"), "kkk\nkdk\nkkk");
  eq(art(R + 'sprite("t", { w: 3, h: 3, inline: "k", selout: 2, floor: "k" }, rect(0, 0, 3, 3, "d"))', "t"), "DDD\nDdD\nDDD");
  // an edge already the darkest above the ink keeps it, not the line's black
  eq(art(R + 'sprite("t", { w: 3, h: 3, inline: "k", selout: 1, floor: "k" }, rect(0, 0, 3, 3, "D"))', "t"), "DDD\nDDD\nDDD");
  // a far limb two steps darker: each ramp's darkest above the ink, no black
  const S = PAL + 'pal({ G: 3, b: 12 }); ramps("kGg", "kbw"); sprite("_p", "gwr");';
  eq(art(S + 'sprite("a", { w: 3, h: 1 }, stamp("_p", 0, 0, { shade: 2, floor: "k" }))', "a"), "Gbr");
  assert.match(failure(R + 'sprite("t", { floor: "k" }, "d")', "t").message, /floor stops selout's and caps' steps/);
  assert.match(failure(S + 'sprite("a", { w: 3, h: 1 }, stamp("_p", 0, 0, { floor: "k" }))', "a").message, /floor stops shade's steps/);
});

test("a stamp on the canvas whose pixels land wholly off it is a warning naming its pivot; one walking off the picture isn't", () => {
  // the top half of a frame cut by base keeps the frame's pivot: stamped at 0, 0 it is drawn above the picture
  const p = loadSource(PAL + `sprite("f0", { w: 10, h: 10, pivot: [5, 9] }, rect(2, 0, 6, 10, "r")); sprite("_top", { base: "f0" }, rect(0, 5, 10, 5, "_"))
sprite("a", { w: 10, h: 10 }, stamp("_top", 0, 0), stamp("f0", 5, 9), stamp("f0", -6, 9))`, "t.px.js");
  p.image("a");
  assert.deepEqual(p.warnings.map((w) => w.msg.replace(/ \(.*/, "")), ["'a': stamp('_top', 0, 0) drew nothing: placed by its pivot [5, 9], its pixels land at -3,-9"]);
});

test("primitives", () => {
  eq(art(PAL + 'sprite("a", { w: 4, h: 3 }, box(0, 0, 4, 3, "r"))', "a"), "rrrr\nr..r\nrrrr");
  eq(art(PAL + 'sprite("a", { w: 4, h: 4 }, line(0, 0, 3, 3, "r"))', "a"), "r...\n.r..\n..r.\n...r");
  eq(art(PAL + 'sprite("a", { w: 5, h: 3 }, line(1, 1, 3, 1, "r", 3))', "a"), "rrrrr\nrrrrr\nrrrrr");
  eq(art(PAL + 'sprite("a", { w: 5, h: 5 }, circ(2, 2, 2, "r"))', "a"), ".rrr.\nrrrrr\nrrrrr\nrrrrr\n.rrr.");
  eq(art(PAL + 'sprite("a", { w: 5, h: 5 }, ring(2, 2, 2, "r"))', "a"), ".rrr.\nr...r\nr...r\nr...r\n.rrr.");
  eq(art(PAL + 'sprite("a", { w: 4, h: 2 }, dither(0, 0, 4, 2, "r", "w"))', "a"), "wrwr\nrwrw");
  eq(art(PAL + 'sprite("a", "r.r\\nrrr", fill(1, 0, "w"))', "a"), "rwr\nrrr");
  eq(art(PAL + 'sprite("a", { w: 4, h: 4 }, poly([0, 0, 4, 0, 0, 4], "r"))', "a"), "rrr.\nrr..\nr...\n....");
});

test("clip restricts any op to a region (half shapes)", () => {
  eq(art(PAL + 'sprite("a", { w: 5, h: 3 }, clip([0, 0, 5, 2], circ(2, 2, 2, "r")))', "a"), ".rrr.\nrrrrr\n.....");
  eq(art(PAL + 'sprite("_p", "ww"); sprite("a", { w: 2, h: 1 }, clip([0, 0, 1, 1], stamp("_p", 0, 0)))', "a"), "w.");
});

test("function items get the canvas", () => {
  eq(art(PAL + 'sprite("a", { w: 3, h: 1 }, (c) => { for (let x = 0; x < 3; x += 2) c.px(x, 0, "r") })', "a"), "r.r");
});

test("tile, pattern and tilemap", () => {
  const base = PAL + 'sprite("_a", "r"); sprite("_b", "w");';
  eq(art(base + 'sprite("t", { w: 3, h: 1 }, tile("_a", 0, 0, 3, 1))', "t"), "rrr");
  eq(art(base + 'sprite("_ab", "rw"); sprite("t", { w: 3, h: 1 }, pattern("_ab", 0, 0, 3, 1))', "t"), "rwr");
  eq(art(base + 'sprite("t", { w: 3, h: 2 }, tilemap("ab\\n.a", { map: { a: "_a", b: "_b" } }))', "t"), "rw.\n.r.");
});

test("groups and globs: stable random picks, weighting", () => {
  const base = PAL + 'sprite("_a", "r"); sprite("_b", "w"); group("g", ["_a", "_b"]);';
  const a = art(base + 'sprite("t", { w: 40, h: 1 }, tile("g", 0, 0, 40, 1))', "t");
  assert.equal(a, art(base + 'sprite("t", { w: 40, h: 1 }, tile("g", 0, 0, 40, 1))', "t"));
  assert.ok(a.includes("r") && a.includes("w"), a);
  const g = art(base + 'sprite("t", { w: 40, h: 1 }, tile("_*", 0, 0, 40, 1))', "t");
  assert.ok(g.includes("r") && g.includes("w"), g);
  eq(art(base + 'group("only", ["_a", "_a"]); sprite("t", { w: 5, h: 1 }, tile("only", 0, 0, 5, 1))', "t"), "rrrrr");
});

test("scatter: count, on-mask, clip, below", () => {
  const a = art(PAL + 'sprite("_d", "w"); sprite("t", { w: 10, h: 10 }, rect(0, 0, 5, 10, "r"), scatter("_d", 0, 0, 10, 10, 12, { on: "r", seed: 3 }))', "t");
  assert.ok((a.match(/w/g) ?? []).length > 4);
  for (const row of a.split("\n")) eq(row.slice(5), ".....");
  eq(art(PAL + 'sprite("_d", "www\\nwww\\nwww"); sprite("t", { w: 6, h: 3 }, rect(0, 0, 3, 3, "r"), scatter("_d", 2, 1, 1, 1, 1, { on: "r", clip: true }))', "t"),
    "rww...\nrww...\nrww...");
  // below: a layer's brush can see the composite under it
  eq(art(PAL + 'sprite("_d", "w"); sprite("t", { w: 4, h: 1 }, rect(0, 0, 2, 1, "r"), layer("x", scatter("_d", 0, 0, 4, 1, 20, { on: "r", below: true })))', "t"), "ww..");
  // even: one pick per grid cell, so every quarter of the area gets exactly one
  const ev = art(PAL + 'sprite("_d", "w"); sprite("t", { w: 8, h: 8 }, scatter("_d", 0, 0, 8, 8, 4, { even: true, seed: 5 }))', "t").split("\n");
  for (const [x0, y0] of [[0, 0], [4, 0], [0, 4], [4, 4]])
    eq(String(ev.slice(y0, y0 + 4).map((row) => row.slice(x0, x0 + 4)).join("").split("w").length - 1), "1");
  // ...and over a mask the grid fits the mask: a thin line of 16 takes all 4, one in each quarter of it
  const line = art(PAL + 'sprite("_d", "w"); sprite("t", { w: 16, h: 16 }, hline(0, 9, 16, "r"), scatter("_d", 0, 0, 16, 16, 4, { on: "r", even: true, seed: 5 }))', "t").split("\n")[9];
  for (let q = 0; q < 4; q++) eq(String(line.slice(q * 4, q * 4 + 4).split("w").length - 1), "1");
  // noise's "on" reads its own layer too: matching nothing there is an error, not a silent no-op
  assert.match(failure(PAL + 'sprite("t", { w: 4, h: 1 }, rect(0, 0, 4, 1, "r"), layer("x", noise(0, 0, 4, 1, "w", 1, 1, "r")))', "t").message, /'on: r' matched nothing/);
  // ...and without below, an "on" that finds nothing fails loudly instead of painting nothing
  assert.match(failure(PAL + 'sprite("_d", "w"); sprite("t", { w: 4, h: 1 }, rect(0, 0, 2, 1, "r"), layer("x", scatter("_d", 0, 0, 4, 1, 20, { on: "r" })))', "t").message, /0 of 20 placed.*add below: true/);
});

test("pivot: placements line it up, transforms carry it, sheets export it", () => {
  // "bottom" of the final 3x2 image is [1.5, 2]: stamped at (3, 3), it stands on row 3, centered on x 3.
  eq(art(PAL + 'sprite("t", { w: 3, h: 2, pivot: "bottom" }, rect(0, 0, 3, 2, "r")); scene("s", { w: 7, h: 4 }, stamp("t", 3, 3))', "s"),
    ".......\n..rrr..\n..rrr..\n.......");
  // [x, y] is in drawing coords: the outline shifts it by 1.
  eq(art(PAL + 'sprite("u", { w: 2, h: 1, pivot: [0, 0], outline: "k" }, rect(0, 0, 2, 1, "r")); scene("s", { w: 6, h: 3 }, stamp("u", 2, 1))', "s"),
    "..kk..\n.krrk.\n..kk..");
  // A placement flip mirrors the pivot too.
  eq(art(PAL + 'sprite("v", { pivot: [0, 0] }, "rw"); scene("s", { w: 4, h: 1 }, stamp("v", 3, 0, { flip: "x" }))', "s"), ".wr.");
  const img = loadSource(PAL + 'sprite("t", { w: 4, h: 2, pivot: "bottom" }, rect(0, 0, 4, 2, "r"))').image("t");
  const json = JSON.parse(sheetJson("a.png", img, packSheet([{ name: "t", img }]).frames));
  assert.deepEqual(json.frames.t.pivot, { x: 0.5, y: 1 });
  assert.match(failure(PAL + 'sprite("t", { pivot: "feet" }, "r")', "t").message, /pivot must be "bottom", "center" or \[x, y\]/);
});

test("inline and selout: lines on the sprite's own edge, lines that take the color they touch", () => {
  const R = 'use("pico8"); pal({ k: 0, D: 2, d: 8, w: 7 }); ramps("kDd"); ';
  eq(art(R + 'sprite("t", { w: 3, h: 3, inline: "k" }, rect(0, 0, 3, 3, "d"))', "t"), "kkk\nkdk\nkkk");
  eq(art(R + 'sprite("t", { w: 3, h: 3, inline: "k", selout: 1 }, rect(0, 0, 3, 3, "d"))', "t"), "DDD\nDdD\nDDD");
  // outline + selout: each outline pixel is the sprite color it touches, a step darker; no ramp -> the line color
  eq(art(R + 'sprite("t", { w: 2, h: 1, outline: "k", selout: 1 }, "dw")', "t"), ".Dk.\nDdwk\n.Dk.");
  assert.match(failure(R + 'sprite("t", { selout: true }, "d")', "t").message, /selout recolors a line/);
  // a variant: its base's line is in its pixels, so the error says to base both on one drawing without a line
  assert.match(failure(R + 'sprite("t", { outline: "k" }, "d"); sprite("u", { base: "t", selout: true })', "u").message, /a base's line is already in its pixels.*one drawing without a line/);
});

test("shades: keys from one base color, dark to light, hue-shifted, registered as a ramp", () => {
  const p = loadSource('shades("abc", "#5aa040"); sprite("t", "abc"); sprite("s", { base: "t" }, shade())', "t.px.js");
  const [a, b, c] = p.image("t").data, rgb = (v: number) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255];
  const sum = (v: number) => rgb(v).reduce((x, y) => x + y, 0);
  assert.deepEqual(rgb(b), [0x5a, 0xa0, 0x40], "the base sits exactly at the middle key");
  assert.ok(sum(a) < sum(b) && sum(b) < sum(c), "dark to light");
  const flat = loadSource('shades("abc", "#5aa040", { hue: 0 }); sprite("t", "abc")', "t.px.js").image("t").data[0];
  assert.ok(rgb(a)[2] > rgb(flat)[2], "with hue shifting the dark shade turns toward blue");
  assert.deepEqual([...p.image("s").data], [a, a, b], "the keys form a ramp: shade() steps down it");
  assert.match(failure('shades("a", "#fff")').message, /two or more keys/);
  assert.match(failure('shades("ab", "#fff", { at: 2 })').message, /at must be a key index 0..1/);
  // sat: the light end more saturated than by default, the dark end less
  const chroma = (v: number) => Math.max(...rgb(v)) - Math.min(...rgb(v));
  const [sa, , sc] = loadSource('shades("abc", "#5aa040", { sat: 0.3 }); sprite("t", "abc")', "t.px.js").image("t").data;
  assert.ok(chroma(sc) > chroma(c) && chroma(sa) < chroma(a), `${chroma(sc)} > ${chroma(c)}, ${chroma(sa)} < ${chroma(a)}`);
  assert.match(failure('shades("ab", "#fff", { sat: 2 })').message, /sat is how much more saturated the lights get/);
});

test("curve: through the points, pixel-perfect at 1px, closed loops", () => {
  eq(art(PAL + 'sprite("t", { w: 5, h: 1 }, curve([0, 0, 4, 0], "r"))', "t"), "rrrrr");
  // An arch through 3 points: every point is on it, and no 2x2 block holds an L-corner (3 pixels).
  const arch = art(PAL + 'sprite("t", { w: 13, h: 9 }, curve([0, 8, 6, 0, 12, 8], "r"))', "t").split("\n");
  for (const [x, y] of [[0, 8], [6, 0], [12, 8]]) eq(arch[y][x], "r");
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 12; x++) assert.ok([arch[y][x], arch[y][x + 1], arch[y + 1][x], arch[y + 1][x + 1]].filter((c) => c === "r").length < 3, `L-corner at ${x},${y}\n${arch.join("\n")}`);
  // closed: the loop has no gap, so a fill inside stays inside
  const loop = art(PAL + 'sprite("t", { w: 12, h: 12 }, curve([6, 1, 10, 6, 6, 10, 1, 6], "r", { closed: true }), fill(6, 6, "w"))', "t");
  assert.ok(loop.includes("w") && !loop.split("\n")[0].includes("w") && loop.split("\n")[0].startsWith("."));
  assert.match(failure(PAL + 'sprite("t", { w: 2, h: 2 }, curve([0, 0], "r"))', "t").message, /curve needs \[x0, y0, x1, y1, \.\.\.\]/);
});

test("rotate: quarter turns exact, RotSprite invents no colors, shear keeps every pixel", () => {
  const p = loadSource(PAL + `sprite("s", { mx: true }, \`
    ..rr
    .rwr
    rrrg
    .kkk
    rrk.\`)`, "t.px.js");
  const img = p.image("s"), count = (im: Img) => { const m = new Map<number, number>(); for (const c of im.data) if (c) m.set(c, (m.get(c) ?? 0) + 1); return m; };
  assert.deepEqual([...rotate(img, 90).data], [...img.rot(90).data], "a quarter turn is the exact one");
  assert.deepEqual([...rotate(img, -270).data], [...img.rot(90).data]);
  const colors = new Set(img.data);
  for (const a of [22.5, 30, 45, 135]) for (const c of rotate(img, a, "rotsprite").data) assert.ok(colors.has(c), `new color at ${a} degrees`);
  for (const a of [5, 10, -8, 95]) assert.deepEqual(count(rotate(img, a, "shear")), count(img), `shear at ${a} keeps every pixel`);
  // auto: small angles shear (pixel count kept), larger ones resample
  assert.deepEqual(count(rotate(img, 7)), count(img));
});

test("angle: rotates before the outline; directions() derives the quarter turns and diagonal mirrors exactly", () => {
  const SRC = PAL + `sprite("_b", { mx: true }, "..rr\\n.rwr\\nrrrr\\n.r.r"); `;
  const p = loadSource(SRC + `sprite("t", { base: "_b", angle: 30, outline: "k" })
directions("d", 16, { from: "_b", outline: "k", symmetric: true })
directions("e", 8, { from: "_b", outline: "k", draw: { 45: "_hand" } }); sprite("_hand", { w: 3, h: 3 }, rect(0, 0, 3, 3, "w"))`, "t.px.js");
  // the outline is drawn fresh: every outline pixel touches the sprite on a side, and none is doubled
  const t = p.image("t"), k = p.assets.get("t")!.pal.keys.get("k")!;
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++)
    if (t.get(x, y) === k) assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = t.get(x + dx, y + dy); return c !== k && c !== 0; }), `outline pixel ${x},${y} touches nothing`);
  const d = (i: number) => p.image("d_" + i);
  assert.deepEqual([...d(4).data], [...d(0).rot(90).data], "90 degrees: a quarter turn of 0");
  assert.deepEqual([...d(5).data], [...d(1).rot(90).data], "112.5: a quarter turn of 22.5");
  assert.deepEqual([...d(3).data], [...d(1).flip("x").rot(90).data], "67.5: 22.5 mirrored across the diagonal");
  assert.equal(p.candidates("d").length, 16, "a group of all directions");
  assert.deepEqual([...p.image("e_1").data], [...p.image("_hand").data], "a hand-drawn pose wins");
  assert.deepEqual([...p.image("e_3").data], [...p.image("_hand").rot(90).data], "and its quarter turns follow it");
});

test("stamp angle: a part turned round its pivot (a forearm on its elbow), else round its top-left", () => {
  const B = PAL + 'sprite("_bar", { pivot: [0, 4] }, "r\\nr\\nr\\nw"); sprite("_free", "r\\nr\\nr\\nw"); sprite("_big", { w: 30, h: 30, pivot: [12, 20] }, grid(12, 16, "r\\nr\\nr\\nw"));';
  const on = (s: string) => art(B + `sprite("a", { w: 9, h: 9 }, ${s})`, "a");
  eq(on('stamp("_bar", 4, 5, { angle: 90 })'), on('stamp("_bar", 4, 5, { rot: 90 })'));
  // the end on the pivot stays there, the rest swings round it: resampled (RotSprite) and sheared
  eq(on('stamp("_bar", 4, 5, { angle: -45 })'), [".........", ".........", "..r......", "...r.....", "....w....", ".........", ".........", ".........", "........."].join("\n"));
  eq(on('stamp("_bar", 4, 5, { angle: 8 })').split("\n")[4], "....w....");
  eq(on('stamp("_free", 4, 5, { angle: 90 })').split("\n")[5], "wrrr.....");
  // a part drawn on a whole frame's canvas turns as if drawn small
  for (const a of [8, 30, -60]) eq(on(`stamp("_big", 4, 5, { angle: ${a} })`), on(`stamp("_bar", 4, 5, { angle: ${a} })`));
});

test("layer blend / opacity: color math with what's below; palettize snaps it back", () => {
  const px1 = (src: string) => loadSource(src, "t.px.js").image("t").data;
  const rgb = (v: number) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  // multiply: 200 * 128 / 255
  assert.deepEqual(rgb(px1('sprite("t", { w: 1, h: 1 }, px(0, 0, "#c86432"), layer("m", { blend: "multiply" }, px(0, 0, "#808080")))')[0]), [100, 50, 25, 255]);
  // opacity: halfway between black and white
  assert.deepEqual(rgb(px1('sprite("t", { w: 1, h: 1 }, px(0, 0, "#000"), layer("o", { opacity: 0.5 }, px(0, 0, "#fff")))')[0]), [128, 128, 128, 255]);
  // over empty pixels: normal keeps the layer at that alpha; multiply has nothing to work on
  const empty = px1('sprite("t", { w: 2, h: 1 }, layer("a", { opacity: 0.5 }, px(0, 0, "#fff")), layer("b", { blend: "multiply" }, px(1, 0, "#fff")))');
  assert.deepEqual([rgb(empty[0])[3], empty[1]], [128, 0]);
  // palettize: the 50% grey snaps to the nearest keyed color
  assert.deepEqual(rgb(px1('pal({ k: "#000", g: "#7a7a7a", w: "#fff" }); sprite("t", { w: 1, h: 1 }, px(0, 0, "k"), layer("o", { opacity: 0.5, palettize: true }, px(0, 0, "w")))')[0]), [0x7a, 0x7a, 0x7a, 255]);
  assert.match(failure(PAL + 'sprite("t", { w: 1, h: 1 }, px(0, 0, "r"), layer("x", { blend: "darken" }, px(0, 0, "w")))', "t").message, /layer blend must be "normal", "multiply"/);
});

test("tilemap iso: a diamond grid drawn back to front", () => {
  const T = ["a", "b", "c", "d"].map((k, i) => `sprite("${k}", { w: 4, h: 2 }, rect(0, 0, 4, 2, "${"rwgk"[i]}")); `).join("");
  eq(art(PAL + T + 'scene("s", { w: 8, h: 4 }, tilemap("ab\\ncd", { iso: true, w: 4, h: 2, x: 2, map: { a: "a", b: "b", c: "c", d: "d" } }))', "s"),
    "..rrrr..\nggggwwww\nggkkkkww\n..kkkk..");
  assert.match(failure(PAL + 'sprite("a", "r"); scene("s", { w: 4, h: 4 }, tilemap("a", { iso: true, map: { a: "a" } }))', "s").message, /needs the floor diamond's size/);
});

test("font: glyphs cut from a sprite, trimmed to their ink (proportional), used by text()", () => {
  // two 3x2 cells: "A" fills its cell, "i" is one column in the middle
  const F = PAL + 'sprite("_f", "rrr.r.\\nr.r.r."); font("tiny", "_f", { chars: "Ai", w: 3, h: 2 }); ';
  eq(art(F + 'sprite("t", { w: 7, h: 2 }, text(0, 0, "AiA", "w", { font: "tiny" }))', "t"), "www.w.w\nw.w.w.w");
  assert.equal(art(F + 'sprite("t", { w: 3, h: 2 }, text(0, 0, "a", "w", { font: "tiny" }))', "t"), "www\nw.w", "lowercase falls back to the capital");
  assert.match(failure(F + 'sprite("t", { w: 4, h: 4 }, text(0, 0, "Z", "w", { font: "tiny" }))', "t").message, /font 'tiny' has no glyph for 'Z'/);
  assert.match(failure(F + 'sprite("t", { w: 4, h: 4 }, text(0, 0, "A", "w", { font: "tinny" }))', "t").message, /unknown font 'tinny'.*tiny/);
  assert.match(failure(PAL + 'font("x", "_f", { chars: "A" })').message, /needs \{ chars: "ABC\.\.\.", w, h \}/);
  // mono: the "i" centered in the "A"'s width, so "AiA" and "AAA" are as wide
  const M = PAL + 'sprite("_f", "rrr.r.\\nr.r.r."); font("tiny", "_f", { chars: "Ai", w: 3, h: 2, mono: true }); ';
  eq(art(M + 'sprite("t", { w: 11, h: 2 }, text(0, 0, "AiA", "w", { font: "tiny" }))', "t"), "www..w..www\nw.w..w..w.w");
});

test("c.sort, c.z, c.y: drawings in their turn among the stamps, by depth or row, ties in call order", () => {
  const P = PAL + 'sprite("a", "rr\\nrr"); ';
  // the drawing at depth 0 under the stamp at 1, the one at 2 over it
  eq(art(P + 'scene("s", { w: 3, h: 1 }, (c) => c.sort("z", () => { c.z(2, (c) => c.px(1, 0, "w")); c.stamp("a", 0, 0, { z: 1 }); c.z(0, (c) => c.rect(0, 0, 3, 1, "g")) }))', "s"), "rwg");
  // in a layer sorted by row: a tie with the stamp, called after it, drawn after it; outside one, at once
  eq(art(P + 'scene("s", { w: 3, h: 3 }, layer("l", { sort: "y" }, stamp("a", 0, 1), (c) => c.y(1, (c) => c.rect(0, 0, 3, 2, "g"))), (c) => c.z(5, (c) => c.px(2, 2, "w")))', "s"), "ggg\nggg\nrrw");
  assert.match(failure(P + 'scene("s", { w: 3, h: 3 }, layer("l", { sort: "y" }, (c) => c.z(1, () => {})))', "s").message, /c.z\(\) in a layer sorted by y/);
});

test("panel: 9-slice, corners stay, edges and center repeat; flips turn the margins; sheets export them", () => {
  // corners k, top/bottom edge g, left/right edge w, center r, 1px margins
  const box = 'sprite("b", { slice: 1 }, "kgk\\nwrw\\nkgk"); ';
  eq(art(PAL + box + 'scene("s", { w: 5, h: 4 }, panel("b", 0, 0, 5, 4))', "s"), "kgggk\nwrrrw\nwrrrw\nkgggk");
  // asymmetric margins follow a flip: the 2px side ends up on the right
  eq(art(PAL + 'sprite("a", { slice: [2, 0, 1, 0] }, "kkrw"); scene("s", { w: 6, h: 1 }, panel("a", 0, 0, 6, 1, { flip: "x" }))', "s"), "wrrrkk");
  const p = loadSource(PAL + box);
  const json = JSON.parse(sheetJson("s.png", p.image("b"), packSheet([{ name: "b", img: p.image("b") }]).frames));
  assert.deepEqual(json.meta.slices[0].keys[0].center, { x: 1, y: 1, w: 1, h: 1 });
  assert.match(failure(PAL + 'sprite("b", "kk"); scene("s", { w: 4, h: 4 }, panel("b", 0, 0, 4, 4))', "s").message, /has no slice margins/);
  assert.match(failure(PAL + 'sprite("b", { slice: 2 }, "kkk\\nkkk\\nkkk")', "b").message, /slice must be n or \[left, top, right, bottom\] leaving a center/);
});

test("bubble: a 9-slice sized to its words, its tail down to the point, the prompt at frame t, in bigger pixels at a size", () => {
  const look = 'sprite("_box", { w: 9, h: 9, slice: 4 }, rect(0, 0, 9, 9, "k"), rect(1, 1, 7, 7, "w")); sprite("_tail", { w: 3, h: 6 }, rect(0, 0, 3, 4, "w"), px(1, 4, "w"), px(1, 5, "r")); anim("_more", { w: 2, h: 2, frames: 2 }, (c) => c.rect(0, 0, 2, 2, c.frame ? "r" : "g")); ';
  // 17 x 29: the title's row and 7 under it, two lines of 5 + 3, the prompt after the longer; the tail's top 4 rows over the border
  const s = art(PAL + look + 'scene("s", { w: 18, h: 32 }, bubble(5, 32, "AB", ["CD", "E"], { panel: "_box", tail: "_tail", more: "_more", color: "k", t: 1, pad: 2 }))', "s").split("\n");
  assert.deepEqual([s[1], s[29], s[30][5], s[31][5], s[27].slice(13, 15)], ["k".repeat(17) + ".", "kkkkwwwkkkkkkkkkk.", "w", "r", "rr"]);
  const k2 = art(PAL + look + 'scene("s", { w: 30, h: 24, pixel: 2 }, bubble(10, 11, "", "A", { panel: "_box", tail: "_tail", pad: 2, side: -1 }))', "s").split("\n");
  assert.deepEqual([k2[0].slice(9, 25), k2[20].slice(18, 22), k2[21].slice(18, 22)], ["k".repeat(16), ".rr.", ".rr."], "off to the left, 2 px a pixel, the tip at (20, 22)");
  assert.match(failure(PAL + 'sprite("b", "kk"); scene("s", { w: 9, h: 9 }, bubble(4, 8, "", "hi", { panel: "b" }))', "s").message, /has no slice margins/);
  // near the edge the box slides along its tail, the tip still on the speaker; past what the tail allows, a warning
  const edge = art(PAL + look + 'scene("s", { w: 20, h: 32 }, bubble(6, 32, "AB", ["CD", "E"], { panel: "_box", tail: "_tail", more: "_more", color: "k", pad: 2, side: -1 }))', "s").split("\n");
  assert.deepEqual([edge[1].slice(0, 17), edge[31][6]], ["k".repeat(17), "r"], "inside the picture (it would start at x -5), the tip at x 6");
  const p = loadSource(PAL + look + 'scene("s", { w: 30, h: 32 }, bubble(1, 32, "AB", ["CD", "E"], { panel: "_box", tail: "_tail", pad: 2 }))');
  p.image("s");
  assert.match(p.warnings.map((w) => w.msg).join("\n"), /bubble: 'AB' runs off the picture's left, its tail as far along it as it goes/);
});

test("sheet extrude: edge pixels repeat outward, frame rects stay put", () => {
  const p = loadSource(PAL + 'sprite("a", "rw"); sprite("b", "wr")');
  const { sheet, frames } = packSheet([{ name: "a", img: p.image("a") }, { name: "b", img: p.image("b") }], 2, 0, 1);
  assert.deepEqual([sheet.w, sheet.h, frames[0].x, frames[0].y, frames[1].x], [8, 3, 1, 1, 5]);
  const r = p.image("a").data[0], w = p.image("a").data[1];
  for (let y = 0; y < 3; y++) assert.deepEqual([...sheet.data.subarray(y * 8, y * 8 + 8)], [r, r, w, w, w, w, r, r]);
});

test("grad r: radial from the center to the ellipse that fits the box; c.size() reads an asset's size", () => {
  eq(art(PAL + 'sprite("t", { w: 5, h: 5 }, grad(0, 0, 5, 5, ["r", "."], "r", 0))', "t"), ".....\n..r..\n.rrr.\n..r..\n....."); // 2 colors meet halfway out
  eq(art(PAL + 'sprite("_d", { w: 3, h: 2 }, rect(0, 0, 3, 2, "r")); sprite("t", { w: 4, h: 1 }, (c) => c.px(c.size("_d").w, 0, "w"))', "t"), "...w");
  assert.match(failure(PAL + 'sprite("t", { w: 2, h: 2 }, grad(0, 0, 2, 2, "rw", "d"))', "t").message, /grad direction must be "v", "h" or "r"/);
});

test("packSheet: with rows starting at given items (sheet rows: \"tag\"), each animation on a row of its own", () => {
  const one = new Img(2, 2).fill(pack(255, 0, 0)), items = [0, 1, 2, 3, 4].map((i) => ({ name: String(i), img: one }));
  // a 2-frame animation, a 3-frame one: two rows, as wide as the longest
  const { sheet, frames } = packSheet(items, undefined, 0, 0, new Set([0, 2]));
  assert.deepEqual([sheet.w, sheet.h], [6, 4]);
  assert.deepEqual(frames.map((f) => [f.x, f.y]), [[0, 0], [2, 0], [0, 2], [2, 2], [4, 2]]);
});

test("caps: a line's straight runs end a step darker where they step on diagonally; its loose ends and 1:1 diagonals stay", async () => {
  const { capEnds } = await import("../src/core/build.ts");
  const l = pack(220, 150, 130), d = pack(90, 60, 80), line = new Img(6, 3);
  // a 2:1 staircase: runs of two, each stepping down to the next
  for (const [x, y] of [[0, 0], [1, 0], [2, 1], [3, 1], [4, 2], [5, 2]]) line.set(x, y, l);
  const out = capEnds(line, new Map([[l, d]]), 1);
  assert.deepEqual([[0, 0], [1, 0], [2, 1], [3, 1], [4, 2], [5, 2]].map(([x, y]) => out.get(x, y) === d), [false, true, true, true, true, false]);
  const diag = new Img(4, 4);
  for (let i = 0; i < 4; i++) diag.set(i, i, l);
  assert.ok([0, 1, 2, 3].every((i) => capEnds(diag, new Map([[l, d]]), 1).get(i, i) === l));
});

test("preview: clear, half-clear and opaque pixels at 1x, 2x, 6x (the grid) and 9x, as the loop over every pixel before it made them", () => {
  const img = new Img(19, 11);
  for (let i = 0; i < img.data.length; i++) img.data[i] = i % 5 === 0 ? TRANSPARENT : i % 7 === 0 ? pack(10, 200, 30, 0) : pack((i * 13) & 255, (i * 29) & 255, 90, i % 3 ? 255 : 120);
  const sha = (s: number) => createHash("sha1").update(new Uint8Array(preview(img, s).data.buffer)).digest("hex").slice(0, 12);
  assert.deepEqual([1, 2, 6, 9].map(sha), ["e3ef4c07abf8", "0ab0f771711e", "1a5dd7a9992d", "b1976e110469"]);
});

test("playAll: a sheet's animations playing at once, each at its own timing, in cells of a grid", () => {
  const dot = (c: number) => { const i = new Img(2, 2); i.fill(c); return i; }, r = pack(255, 0, 0), w = pack(255, 255, 255), g = pack(0, 255, 0);
  // a blink of two frames at 100 ms, a still of one at 300: a clock of 100 ms steps, 300 ms long
  // (one sheet drawn over at each frame: kept as copies)
  const play = Array.from(playAll([{ name: "blink", from: 0, to: 1 }, { name: "still", from: 2, to: 2 }], [{ img: dot(r), ms: 100 }, { img: dot(w), ms: 100 }, { img: dot(g), ms: 300 }]), (f) => ({ ...f, img: f.img.copy() }));
  assert.deepEqual(play.map((f) => f.ms), [100, 100, 100]);
  assert.deepEqual(play.map((f) => f.changed?.length), [undefined, 1, 1], "after the first, only the blink's cell changes");
  const at = (f: number, x: number) => play[f].img.get(x, 1);
  assert.deepEqual([at(0, 1), at(1, 1), at(2, 1)], [r, w, r]);
  assert.ok(play.every((f) => f.img.data.includes(g)), "the still one shows every frame");
});

test("grad seam lines: the next band's tone comes in by whole rows, farther apart then closer, not a checker", () => {
  const rows = (seam: string) => art(PAL + `sprite("t", { w: 4, h: 12 }, grad(0, 0, 4, 12, "rw", "v", 1${seam}))`, "t").split("\n");
  const lined = rows(', "lines"'), dithered = rows("");
  assert.ok(lined.every((r) => r === "rrrr" || r === "wwww"), lined.join("|"));
  assert.deepEqual([lined[0], lined.at(-1)], ["rrrr", "wwww"]);
  assert.ok(dithered.some((r) => r.includes("r") && r.includes("w")), "the default seam is a checker");
});

test("wrap: drawing, stamps, fills and reads continue across the wrapped edges", () => {
  eq(art(PAL + 'sprite("t", { w: 4, h: 1, wrap: "x" }, rect(3, 0, 2, 1, "r"))', "t"), "r..r");
  eq(art(PAL + 'sprite("t", { w: 2, h: 3, wrap: "x" }, rect(0, 2, 1, 2, "r"))', "t"), "..\n..\nr.");     // "x" only: y clips
  eq(art(PAL + 'sprite("_d", "rr\\nrr"); sprite("t", { w: 3, h: 3, wrap: true }, stamp("_d", 2, 2))', "t"), "r.r\n...\nr.r");
  eq(art(PAL + 'sprite("t", { w: 4, h: 1, wrap: "x" }, px(1, 0, "k"), px(2, 0, "k"), fill(3, 0, "r"))', "t"), "rkkr");
  eq(art(PAL + 'sprite("t", { w: 3, h: 1, wrap: "x" }, px(0, 0, "r"), (c) => { if (c.is(3, 0, "r")) c.px(1, 0, "w") })', "t"), "rw.");
});

test("layers: order, offset, hidden, blend, inferred size, outline after", () => {
  eq(art(PAL + 'sprite("a", { w: 4, h: 1 }, rect(0, 0, 4, 1, "w"), layer("l", { x: 1 }, px(0, 0, "r")), px(1, 0, "g"), layer("h", { hidden: true }, px(3, 0, "r")))', "a"), "wgww");
  eq(art(PAL + 'ramps("rw"); sprite("a", { w: 3, h: 1 }, rect(0, 0, 3, 1, "w"), layer("s", { shade: true }, px(2, 0, "k")))', "a"), "wwr");
  eq(art(PAL + 'sprite("a", { outline: "k" }, layer("l", "r"))', "a"), ".k.\nkrk\n.k.");
  eq(art(PAL + 'ramps("rw"); scene("s", { w: 4, h: 1, bg: "w" }, layer("l", { shade: true, density: 0.5 }, rect(0, 0, 4, 1, "k")))', "s"), "rwrw");
});

test("ramps: shade/light step along, regions and density", () => {
  const base = PAL + 'ramps("krw");';
  eq(art(base + 'sprite("a", { w: 5, h: 1 }, rect(0, 0, 5, 1, "w"), shade([2, 0, 1]))', "a"), "wrrrw");
  eq(art(base + 'sprite("a", { w: 3, h: 1 }, rect(0, 0, 3, 1, "w"), shade(undefined, 2))', "a"), "kkk");
  eq(art(base + 'sprite("a", { w: 2, h: 1 }, rect(0, 0, 2, 1, "r"), light())', "a"), "ww");
  eq(art(base + 'sprite("a", { w: 4, h: 2 }, rect(0, 0, 4, 2, "w"), shade(undefined, 1, 0.5))', "a"), "rwrw\nwrwr");
  eq(art(base + 'sprite("a", { w: 2, h: 1 }, rect(0, 0, 2, 1, "w"), recolor({ w: "g" }, [0, 0, 1, 1]))', "a"), "gw");
});

test("wire with hangs, text", () => {
  eq(art(PAL + 'sprite("_b", "w"); sprite("a", { w: 9, h: 4 }, wire(0, 0, 8, 0, 2, "r", { hang: "_b", every: 4, start: 4 }))', "a"),
    "r.......r\n.r.....r.\n..rrrrr..\n....w....");                       // pixel-perfect and symmetric
  eq(art(PAL + 'sprite("a", { w: 3, h: 5 }, text(0, 0, "L", "r"))', "a"), "r..\nr..\nr..\nr..\nrrr");
  // a key a letter: null leaves one out and keeps its place; the line break isn't a letter
  eq(art(PAL + 'sprite("a", { w: 11, h: 1 }, text(0, 0, "III", (i) => (i === 1 ? null : i ? "g" : "r")))', "a"), "rrr.....ggg");
  eq(art(PAL + 'sprite("a", { w: 3, h: 7 }, text(0, 0, "I\\nI", (i) => (i ? "g" : "r")))', "a").split("\n")[6], "ggg");
});

test("reseed rebuilds a placed asset with fresh random choices", () => {
  const src = PAL + 'sprite("_a", "r"); sprite("_b", "w"); group("g", ["_a", "_b"]);' +
    'sprite("cell", { w: 8, h: 1 }, tile("g", 0, 0, 8, 1));' +
    'sprite("t", { w: 8, h: 6 }, tile("cell", 0, 0, 1, 6, { reseed: true }))';
  const rows = art(src, "t").split("\n");
  assert.ok(new Set(rows).size > 1, rows.join("\n"));
});

test("sheets expand globs (exported only) and groups", () => {
  const p = loadSource(PAL + 'sprite("s1", "rr"); sprite("s2", "r"); sprite("_x", "r"); group("g", ["_x"]); sheet("sh", ["s*", "g"], { pad: 1 })');
  assert.deepEqual(p.sheetNames(p.sheets[0]), ["s1", "s2", "_x"]);
});

test("trace records each top-level op, layer and post step", () => {
  const p = loadSource(PAL + 'sprite("a", { w: 3, h: 1, outline: "k" },\n  rect(0, 0, 3, 1, "r"),\n  (c) => { c.px(0, 0, "w"); c.px(2, 0, "w") })', "t.px.js", { trace: true });
  const frames = p.build("a").trace!.frames;
  assert.deepEqual(frames.map((f) => f.label), ['rect(0, 0, 3, 1, "r")', 'px(0, 0, "w")', 'px(2, 0, "w")', "outline k"]);
  assert.equal(frames[0].loc, "t.px.js:2:3");
  assert.equal(frames[1].loc, "t.px.js:3:14");
  assert.equal(frames[3].w, 5); // outline frame shows the grown image
});

test("on masks: '.' means an empty pixel (scatter around a shape, not on it)", () => {
  // a 1px dot scattered only where the canvas is still empty: never over the red block
  const out = art(PAL + 'sprite("_d", "w"); sprite("t", { w: 4, h: 1 }, "rr", scatter("_d", 0, 0, 4, 1, 4, { on: ".", even: true }))', "t");
  assert.match(out, /^rr/);
  assert.ok(out.includes("w"), "placed on the empty pixels");
});

test("runs: [x, chars] runs at absolute x, row by row; '.' keeps, '_' erases", () => {
  eq(art(PAL + 'sprite("t", { w: 5, h: 2 }, rect(0, 0, 5, 2, "w"), runs({ 0: [[1, "rr"]], 1: [[0, "k"], [3, ".__"]] }))', "t"), "wrrww\nkwww.");
  assert.match(failure(PAL + 'sprite("t", { w: 2, h: 1 }, runs({ 0: [[1]] }))', "t").message, /runs: row 0, run 1 must be \[x, "chars"\]/);
  assert.match(failure(PAL + 'sprite("t", { w: 2, h: 1 }, runs({ 0: [[0, "z"]] }))', "t").message, /in runs row 0, run 1/);
});

test("inline keep: edge pixels in the kept keys stay, the rest of the edge becomes the line", () => {
  const R = 'use("pico8"); pal({ k: 0, D: 2, d: 8, w: 7 }); ';
  eq(art(R + 'sprite("t", { w: 3, h: 3, inline: { color: "k", keep: "D" } }, runs({ 0: [[0, "DdD"]], 1: [[0, "ddd"]], 2: [[0, "ddd"]] }))', "t"), "DkD\nkdk\nkkk");
  assert.match(failure(R + 'sprite("t", { inline: { color: "k", keep: "q" } }, "d")', "t").message, /inline keep: unknown color key 'q'/);
  assert.match(failure(R + 'sprite("t", { inline: { colour: "k" } }, "d")', "t").message, /inline must be a color, or \{ color, keep/);
});

test("shrink: most common opaque color per block, ties to the first by columns, transparent under half", () => {
  const a = pack(255, 0, 0), b = pack(0, 0, 255), img = new Img(6, 2);
  // block 1: a a / a b -> a; block 2: b a / a b -> tie, first by columns is b; block 3: one pixel -> empty
  [[0, 0, a], [1, 0, a], [0, 1, a], [1, 1, b], [2, 0, b], [3, 0, a], [2, 1, a], [3, 1, b], [4, 0, a]]
    .forEach(([x, y, c]) => img.set(x, y, c));
  assert.deepEqual([...img.shrink(2).data], [a, b, 0]);
});

test("reference layers: in the guide image only, not in the art; transforms that move the art are refused", () => {
  const src = PAL + 'sprite("t", { w: 3, h: 1 }, "rr", layer("guide", { ref: 0.5 }, ".ww"))';
  const p = loadSource(src);
  eq(art(src, "t"), "rr.");
  const g = p.build("t").guide!;
  assert.equal(g.data[2], p.assets.get("t")!.pal.resolve("w"));
  assert.notEqual(g.data[1], g.data[0]); // over the art: half and half
  assert.match(failure(PAL + 'sprite("t", { mx: true }, "r", layer("g", { ref: true }, "w"))', "t").message, /reference layers stay in drawing coordinates; mx/);
  assert.equal(loadSource(PAL + 'sprite("t", { w: 1, h: 1 }, "r", layer("g", { ref: true }, "w"))').build("t").guide!.data[0], pack(255, 241, 232), "true: full color");
  assert.match(failure(PAL + 'sprite("t", "r", layer("g", { ref: 2 }, "w"))', "t").message, /ref must be true or a strength from 0 to 1/);
});

test("pose: bones and joints from named joints, scaled and moved; OpenPose COCO-18 read by position", () => {
  eq(art(PAL + 'sprite("t", { w: 6, h: 1 }, pose({ a: [0, 0], b: [2, 0, 0.9], c: [9, 9, 0.1] }, { scale: 2, x: 1, bones: [["a", "b"], ["b", "c"]], color: "r", joint: "w", min: 0.5 }))', "t"), ".wrrrw");
  const kp = Array(54).fill(0);
  kp.splice(2 * 3, 3, 10, 20, 1); kp.splice(5 * 3, 3, 30, 20, 1);   // r_shoulder, l_shoulder
  const j = readJoints({ people: [{ pose_keypoints_2d: kp }] });
  assert.deepEqual(j.r_shoulder, [10, 20, 1]);
  assert.deepEqual(j.neck, [20, 20, 1]); // 0,0,0 means missing in OpenPose; the neck comes from the shoulders
  assert.deepEqual(readJoints({ l_shoulder: [30, 20], r_shoulder: [10, 20] }).neck, [20, 20, 1]);
  assert.match(failure(PAL + 'sprite("t", pose({ a: "x" }))', "t").message, /joint 'a' must be \[x, y\]/);
});

test("compareSilhouettes: row extents side by side and how much wider the asset is", () => {
  const solid = (w: number, h: number, rows: [number, number][]) => {
    const im = new Img(w, h);
    rows.forEach(([l, r], y) => { for (let x = l; x <= r; x++) im.set(x, y, pack(1, 2, 3)); });
    return im;
  };
  const out = compareSilhouettes(solid(8, 2, [[1, 6], [2, 5]]), solid(8, 2, [[2, 5], [2, 5]]));
  assert.match(out, /^ {2}0 {2}2-5 +1-6 +\+1 +\+1$/m);
  assert.match(out, /wider on 1 \(up to \+1 left, \+1 right\).*the same on 1/);
});

test("cast: an upright asset laid flat on the ground from its base, carrying its pivot", () => {
  // a 1x3 post standing on its pivot; the shadow lies along the ground, one px further out per px of height
  const P = PAL + 'sprite("post", { pivot: "bottom" }, "r\\nr\\nr"); ';
  eq(art(P + 'scene("s", { w: 4, h: 3 }, stamp("post", 0, 3, { cast: [1, 0], silhouette: "k" }))', "s"), "....\n....\nkkk.");
  // ky stretches it down the screen too, and a row never leaves a gap
  eq(art(P + 'scene("s", { w: 3, h: 6 }, stamp("post", 0, 3, { cast: [0, 1.5], silhouette: "k" }))', "s"), "...\n...\nk..\nk..\nk..\nk..");
  assert.match(failure(P + 'scene("s", { w: 4, h: 3 }, stamp("post", 0, 3, { cast: 0.5 }))', "s").message, /cast must be \[kx, ky\]/);
  // away from a light 3 px over the ground at (0, 3): (4 - 0) / 3 a px of height, held to 1
  eq(art(P + 'scene("s", { w: 8, h: 3 }, stamp("post", 4, 3, { cast: { from: [0, 3, 3] }, silhouette: "k" }))', "s").split("\n")[2], "....kkk.");
});

test("shadows of a layer (of): a shade layer casts what stands in it, one with its own cast, one with none, one by name", () => {
  const P = PAL + 'ramps("kr"); sprite("post", { pivot: "bottom" }, "w\\nw\\nw"); sprite("dot", { pivot: "bottom" }, "w"); ';
  const s = art(P + 'scene("s", { w: 8, h: 3, bg: "r" }, layer("sh", { shade: true, of: "stand", cast: [1, 0], except: ["dot"] }), layer("stand", stamp("post", 0, 3), stamp("post", 5, 3, { shadow: [-1, 0] }), stamp("post", 7, 3, { shadow: false }), stamp("dot", 3, 3)))', "s");
  eq(s, "wrrrrwrw\nwrrrrwrw\nwkkwkwrw");
  assert.match(failure(P + 'scene("s", { w: 4, h: 3 }, layer("sh", { shade: true, of: "nope" }))', "s").message, /of names no layer 'nope'/);
  // a function's stamps too (a walker placed by the frame), what else it draws left out
  eq(art(P + 'scene("s", { w: 4, h: 3, bg: "r" }, layer("sh", { shade: true, of: "stand", cast: [1, 0] }), layer("stand", (c) => { c.stamp("post", 0, 3); c.px(3, 0, "w") }))', "s"), "wrrw\nwrrr\nwkkr");
  // cast "sun": look3d()'s light on a ground seen from above, h px up landing h * [-x / z, y / z] away
  const sun = 'look3d({ light: [-1, 0, 1] }); scene("s", { w: 4, h: 3, bg: "r", world: { scale: 20, view: "top" } }, layer("sh", { shade: true, of: "stand", cast: "sun" }), layer("stand", stamp("post", 0, 3)))';
  eq(art(P + sun, "s"), "wrrr\nwrrr\nwkkr");
  assert.match(failure(P + sun.replace(', view: "top"', ""), "s").message, /cast "sun" lays the shadows on a ground seen from above: give the scene world: \{ view: "top" \}/);
  // and the lit side read off the same sun: world.light "sun", the way to it on things standing up
  assert.deepEqual(loadSource(P + sun.replace('view: "top"', 'view: "top", light: "sun"')).assets.get("s")!.opts.world!.light, [-1, -1]);
  assert.match(failure(P + sun.replace('view: "top"', 'view: "map"'), "s").message, /world.view is "top" \(a flat world seen from above/);
});

test("relight: edges facing the light step lighter along their ramp, edges facing away darker", () => {
  // default light from the top-left: top +1, left +0.5, bottom -1, right -0.5, rounded
  eq(art(PAL + 'ramps("krw"); sprite("a", { w: 3, h: 3 }, rect(0, 0, 3, 3, "r"), relight())', "a"), "www\nwrr\nrkk");
  // reach: empty space up to 2 px away counts, past other colors too; ramps given inline; colors on no ramp stay
  eq(art(PAL + 'sprite("a", { w: 4, h: 1 }, rect(0, 0, 4, 1, "r"), px(3, 0, "g"), relight(null, { ramps: ["krw"], light: [-1, 0], reach: 2 }))', "a"), "wwkg");
  assert.match(failure(PAL + 'sprite("a", { w: 1, h: 1 }, px(0, 0, "r"), relight())', "a").message, /relight: no ramps/);
});

test("corners: a corner terrain's 16 pieces from one function, variants grouped, an empty piece left out", () => {
  const p = loadSource(PAL + 'corners("d", { size: 2, variants: 2 }, (x, y, t, v) => (t > 0.5 ? (v ? "g" : "r") : null))', "t.px.js");
  // mask 1 (the top-left corner): only the pixel nearest it has more than half (0.75 x 0.75)
  assert.deepEqual([p.has("d_0_0"), keys(p, "d_15_0"), keys(p, "d_15_1"), keys(p, "d_1_0"), p.candidates("d_1")], [false, "rr\nrr", "gg\ngg", "r.\n..", ["d_1_0", "d_1_1"]]);
  assert.match(failure(PAL + 'corners("d", { size: 0 }, () => "r")').message, /size is the tile's px/);
});

test("tilemap corners: one char per tile corner, each tile picked by its corner mask", () => {
  const T = PAL + 'sprite("t_13", "r"); sprite("t_4", "w"); sprite("full", "g"); ';
  // corners "#.." over "##.": the left tile has TL+BL+BR set (1+4+8 = 13), the right one BL (4)
  eq(art(T + 'scene("s", { w: 2, h: 1 }, tilemap("#..\\n##.", { corners: "#", size: 1, map: "t_" }))', "s"), "rw");
  eq(art(T + 'scene("s", { w: 1, h: 1 }, tilemap("ww\\nww", { corners: "w", size: 1, map: { 15: "full" } }))', "s"), "g");
  assert.match(failure(T + 'scene("s", { w: 1, h: 1 }, tilemap("#.\\n.#", { corners: true, size: 1, map: "t_" }))', "s").message, /no tile for corner mask 9 \(top-left \+ bottom-right set\)/);
});

test("sockets: a stamp attaches to a socket of an earlier stamp, through flips; errors name what exists", () => {
  // a 3x1 body with a socket at its right end; an arm (1x1, pivot at its corner) hangs from it
  const S = PAL + 'sprite("body", { sockets: { hand: [3, 0] } }, "rrr"); sprite("arm", "w"); ';
  eq(art(S + 'scene("s", { w: 5, h: 1 }, stamp("body", 0, 0), stamp("arm", 0, 0, { at: "body.hand" }))', "s"), "rrrw.");
  // offsets add to the socket; a flipped body carries its socket to the other side
  eq(art(S + 'scene("s", { w: 5, h: 1 }, stamp("body", 2, 0, { flip: "x", id: "b" }), stamp("arm", -1, 0, { at: "b.hand" }))', "s"), ".wrrr");
  assert.match(failure(S + 'scene("s", { w: 5, h: 1 }, stamp("arm", 0, 0, { at: "body.hand" }))', "s").message, /nothing placed as 'body' yet/);
  assert.match(failure(S + 'scene("s", { w: 5, h: 1 }, stamp("body"), stamp("arm", 0, 0, { at: "body.foot" }))', "s").message, /no socket 'foot'; it has: hand/);
});

test("layer sort: stamps draw by z, or by where they stand, ties in call order", () => {
  const S = PAL + 'sprite("a", "rr"); sprite("b", "ww"); ';
  // without sort the later stamp covers; with sort "z" the higher z does
  eq(art(S + 'scene("s", { w: 3, h: 1 }, layer("l", { sort: "z" }, stamp("a", 0, 0, { z: 1 }), stamp("b", 1, 0)))', "s"), "rrw");
  eq(art(S + 'sprite("t", { pivot: "bottom" }, "g\\ng"); scene("s", { w: 3, h: 3 }, layer("l", { sort: "y" }, stamp("t", 1, 3), stamp("a", 0, 2)))', "s"), "...\n.g.\nrg.");   // the post stands lower (y 3), so it covers the bar (y 2)
  assert.match(failure(S + 'scene("s", { w: 3, h: 1 }, layer("l", { sort: "x" }, stamp("a")))', "s").message, /sort must be "y" or "z"/);
});

test("motion: one direction of a motion file, scaled and placed by its floor point, whole pixels", () => {
  const file = { format: "pxl-motion/1", name: "hop", floor: [10, 20], joints: ["mid_hip", "l_ankle"],
    directions: { S: { ms: [100, 100], contact: [[1, 0], [0, 1]], frames: [[[10, 10, 0.5], [8, 20, 0.2]], [[10, 8, 0.5], [12, 18, 0.3]]] } } };
  const m = readMotion(file, { dir: "S", scale: 0.5, at: [4, 9] });
  assert.deepEqual(m.frames[0], { mid_hip: [4, 4], l_ankle: [3, 9] });
  assert.deepEqual(m.frames[1], { mid_hip: [4, 3], l_ankle: [5, 8] });
  assert.deepEqual(m.ms, [100, 100]);
  assert.deepEqual(m.contact, [[1, 0], [0, 1]]);
  assert.equal(m.depth[1].l_ankle, 0.3);
  assert.throws(() => readMotion(file, { dir: "N" }), /no direction 'N'.*it has S/);
  assert.throws(() => readMotion({ joints: [] }), /not a pxl motion file/);
});

test("pose sides: limbs take a color by side, the spine keeps its own", () => {
  assert.equal(sideColor("l_shoulder", "l_elbow"), "#e048d8");
  assert.equal(sideColor("r_knee", "r_ankle"), "#28c0e8");
  assert.equal(sideColor("mid_hip", "l_hip"), "#f09a28");
  assert.equal(sideColor("head", "neck"), undefined);
  // drawn: a left arm in magenta, the spine in the given color
  const j = '{ neck: [1, 0], mid_hip: [1, 2], l_shoulder: [2, 0], l_elbow: [2, 2] }';
  const src = PAL + `pal({ m: "#e048d8" }); sprite("p", { w: 3, h: 3 }, pose(${j}, { sides: true, color: "w", joint: false }))`;
  eq(art(src, "p"), ".wm\n.wm\n.wm");
});

test("warp: pixels move by whole-pixel offsets, taking the color behind them; no holes", () => {
  // rows above the third move down one: the top row empties, the third is covered
  eq(art(PAL + 'sprite("a", { w: 1, h: 4 }, "r\\nw\\ng\\nk", warp((x, y) => (y <= 2 ? [0, 1] : null)))', "a"), ".\nr\nw\nk");
  // a shear: each column down by its x, legs (columns) stay whole
  eq(art(PAL + 'sprite("a", { w: 3, h: 3 }, "rrr\\nw.w", warp((x) => [0, x]))', "a"), "r..\nwr.\n..r");
  // a region limits it, and the offsets are rounded
  eq(art(PAL + 'sprite("a", { w: 3, h: 1 }, "rwg", warp(() => [0.6, 0], [1, 0, 2, 1]))', "a"), "rrw");
  assert.match(failure(PAL + 'sprite("a", { w: 1, h: 1 }, "r", warp(() => 5))', "a").message, /must give \[dx, dy\]/);
});

test("chain: links keep their length, hang along gravity, trail behind travel, and loop", () => {
  const still = chain([[0, 0], [0, 0]], { links: 3, length: 2 });
  for (const f of still) {
    for (let i = 1; i < f.length; i++) assert.ok(Math.abs(Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]) - 2) < 1e-6);
    assert.ok(Math.abs(f[3][0]) < 0.01 && f[3][1] > 5.9, "hangs straight down");
  }
  // walking left: the end trails to the right of the anchor
  const walk = chain([[0, 0], [0, 0], [0, 0], [0, 0]], { links: 3, length: 2, move: [-1, 0] });
  assert.ok(walk.every((f) => f[3][0] > 0.5), "trails right");
  // seamless: one more frame after the last comes back to the first
  const bob = chain([[0, 0], [0, -1], [0, 0], [0, -1]], { links: 3, loops: 40 });
  const again = chain([[0, 0], [0, -1], [0, 0], [0, -1]], { links: 3, loops: 41 });
  assert.ok(Math.abs(bob[0][3][1] - again[0][3][1]) < 0.01, "the loop repeats");
  assert.throws(() => chain([]), /one \[x, y\] per frame/);
  // Celeste-style following: at rest each point sits a step from the one before; moving, it trails
  const rest = chain([[0, 0], [0, 0]], { links: 3, follow: 1.5, step: [0, 1] });
  assert.ok(Math.abs(rest[0][3][1] - 3) < 0.01 && Math.abs(rest[0][3][0]) < 0.01);
  const run = chain([[0, 0], [0, 0]], { links: 3, follow: 1.5, step: [0, 1], max: 3, move: [-2, 0] });
  assert.ok(run[0][3][0] > 1 && run[0].every((p, i) => i === 0 || Math.hypot(p[0] - run[0][i - 1][0], p[1] - run[0][i - 1][1]) <= 3 + 1e-9));
});

test("scatter near: only where `on` is within `within` px of `near`; sorted layers order scattered picks too", () => {
  // a 9x1 strip of grass with dirt at x 0: tufts land only on grass next to the dirt
  const S = PAL + 'sprite("t", "w"); ';
  const out = art(S + 'scene("s", { w: 9, h: 1 }, rect(0, 0, 9, 1, "g"), px(0, 0, "k"), scatter("t", 0, 0, 9, 1, 3, { on: "g", near: "k", within: 1 }))', "s");
  assert.equal(out, "kw" + "g".repeat(7));
  assert.match(failure(S + 'scene("s", { w: 9, h: 1 }, rect(0, 0, 9, 1, "g"), scatter("t", 0, 0, 9, 1, 3, { on: "g", near: "k" }))', "s").message, /within 2 px of 'k' matched nothing/);
  // in a sort: "y" layer a scattered pick standing lower covers a stamp standing higher
  const T = PAL + 'sprite("post", { pivot: "bottom" }, "r\\nr"); sprite("dot", "w"); ';
  eq(art(T + 'scene("s", { w: 1, h: 3, bg: "g" }, layer("l", { sort: "y" }, stamp("post", 0, 3), scatter("dot", 0, 2, 1, 1, 1)))', "s"), "g\nr\nr");
});

test("rampmap: colors dark to light take a ramp's keys in order; hue picks which colors", () => {
  // three grays, light, dark, mid: onto "krw" by brightness, not by nearest color
  eq(art(PAL + 'sprite("a", { w: 3, h: 1 }, px(0, 0, "#cccccc"), px(1, 0, "#202020"), px(2, 0, "#808080"), rampmap("krw"))', "a"), "wkr");
  // two colors onto a 3-key ramp spread to its ends; a green left alone by a red-only hue range
  eq(art(PAL + 'sprite("a", { w: 3, h: 1 }, px(0, 0, "#400000"), px(1, 0, "#ff4040"), px(2, 0, "g"), rampmap("krw", { hue: [340, 20] }))', "a"), "kwg");
  assert.match(failure(PAL + 'sprite("a", { w: 1, h: 1 }, px(0, 0, "r"), rampmap("kq"))', "a").message, /unknown color key 'q'|'q'/);
});

test('palettize: "rest": after the items, what no rampmap took to its nearest key; not given, left off the palette', () => {
  // two greens mapped by hue, and an outline's blue-black no rampmap takes
  const src = (o: string) => PAL + `sprite("a", { w: 3, h: 1${o} }, px(0, 0, "#30c030"), px(1, 0, "#60f060"), px(2, 0, "#101820"), rampmap("3b", { hue: [70, 170] }))`;
  eq(art(src(', palettize: "rest"'), "a"), "3g1");
  eq(art(src(""), "a"), "3g?");
  assert.match(failure(src(', palettize: "Rest"'), "a").message, /palettize is true .* or "rest"/);
});

test("arc: a quarter clockwise or the other way round, a filled sector, a smear thickening toward its head", () => {
  const src = PAL + `
sprite("quarter", { w: 7, h: 7 }, arc(3, 3, 3, 0, 90, "r"))
sprite("sector", { w: 7, h: 7 }, arc(3, 3, 3, 0, 90, "r", { inner: 0 }))
sprite("ccw", { w: 7, h: 7 }, arc(3, 3, 3, 0, -90, "r"))
sprite("taper", { w: 13, h: 7 }, arc(6, 6, 6, 180, 360, "r", { inner: 2, taper: true }))`;
  assert.equal(art(src, "quarter"), [".......", ".......", ".......", "......r", "......r", ".....r.", "...rr.."].join("\n"));
  assert.equal(art(src, "sector"), [".......", ".......", ".......", "...rrrr", "...rrrr", "...rrr.", "...rr.."].join("\n"));
  assert.equal(art(src, "ccw"), ["...rr..", ".....r.", "......r", "......r", ".......", ".......", "......."].join("\n"));
  // from pointing left over the top to pointing right: thin where it starts, 4 px where it ends
  assert.deepEqual(art(src, "taper").split("\n").map((r) => [r.indexOf("r"), r.lastIndexOf("r") - r.indexOf("r") + 1]).slice(4), [[0, 13], [9, 4], [9, 4]]);
});

test("ik: two bones reach the point, the joint on the side asked for; out of reach they lie straight", () => {
  const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const up = ik(10, 10, [10, 10], 1), down = ik(10, 10, [10, 10], -1), far = ik(10, 10, [30, 0]);
  for (const [j, e] of [up, down]) {
    assert.ok(Math.abs(len([0, 0], j) - 10) < 1e-9 && Math.abs(len(j, e) - 10) < 1e-9 && len(e, [10, 10]) < 1e-9);
  }
  assert.ok(up[0][1] > down[0][1], "bend 1 puts the joint below (y down), -1 above");
  assert.ok(Math.abs(far[0][1]) < 0.5 && far[1][0] > 19.9 && far[1][0] < 20, "out of reach: straight to the pixel, short of it");
  // in an art file: the hand where the bones put it
  assert.equal(art(PAL + `const [elbow, hand] = ik(3, 3, [4, 2])
sprite("arm", { w: 5, h: 3 }, line(0, 0, Math.round(elbow[0]), Math.round(elbow[1]), "r"), px(Math.round(hand[0]), Math.round(hand[1]), "w"))`, "arm").split("\n")[2][4], "w");
});

test("has: an asset or a group defined so far", () => {
  const p = loadSource(PAL + `const before = has("dot")
sprite("dot", "r")
group("dots", ["dot"])
if (!before && has("dot") && has("dots") && !has("nothing")) sprite("ok", "r")`, "t.px.js");
  assert.ok(p.assets.has("ok"));
});

test("sockets: an asset's sockets from its pivot, as the file loads", () => {
  const p = loadSource(PAL + `sprite("crate", { w: 6, h: 4, pivot: "bottom", sockets: { top: [3, 0], lid: [1, 1] } }, rect(0, 0, 6, 4, "r"))
const S = sockets("crate")
if (S.top.join() === "0,-4" && S.lid.join() === "-2,-3") sprite("ok", "r")`, "t.px.js");
  assert.ok(p.assets.has("ok"));
  assert.match(failure(PAL + `sockets("nothing")`).message, /sockets: the name of an asset/);
});

test("perspective: ground points land on rays to the vanishing point; plane draws the ground row by row; fit picks a size", () => {
  // a 90-degree view 100 px wide: focal 50 px; the eye 2 m up, the horizon on row 20
  const p = loadSource(PAL + `const P = perspective({ w: 100, horizon: 20, eye: 2, fov: 90 })
sprite("tall_8", { w: 3, h: 8 }, rect(1, 0, 1, 8, "r"))
sprite("tall_4", { w: 3, h: 4 }, rect(1, 0, 1, 4, "r"))
sprite("tall_2", { w: 3, h: 2 }, rect(1, 0, 1, 2, "r"))
// stripes 2 m wide along the road and a crossing band 10-12 m away
scene("s", { w: 100, h: 60, bg: "k" }, plane(P, (x, z) => (z > 10 && z < 12 ? "w" : Math.floor(x / 2) % 2 ? "g" : ".")),
  (c) => { for (const [i, z] of [5, 10, 20].entries()) { const [x, y] = P.ground(0, z); c.stamp("tall_*", 10 + i * 10, Math.round(y), { fit: P.scale(z) * 1.6 }) } })`, "t.px.js");
  const env = { w: 100, horizon: 20, eye: 2, fov: 90 };
  const P = perspective(env);
  assert.ok(Math.abs(P.focal - 50) < 1e-9);
  assert.deepEqual(P.ground(0, 10), [50, 30]);           // straight ahead: the middle column, 10 rows down
  assert.deepEqual(P.ground(4, 10), [70, 30]);           // 4 m across at 10 m: 20 px to the side
  const near = (a: number[] | null, b: number[]) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${a} ~ ${b}`);
  near(P.at(69.5, 29.5), [4, 10]);
  assert.equal(P.at(50, 10), null, "above the horizon");
  // turned 45 degrees: x and z lines meet one focal length either side; a ground point and the
  // pixel it lands on agree both ways
  const T = perspective({ ...env, yaw: 45 });
  near([T.vanish(0), T.vanish(90)], [0, 100]);
  const [cx, cy] = T.ground(3, 7);
  near(T.at(cx - 0.5, cy - 0.5), [3, 7]);
  assert.ok(Math.abs(T.scale(7, 3) - 50 / (3 * Math.SQRT1_2 + 7 * Math.SQRT1_2)) < 1e-9);
  // the crossing band: rows whose depth is 10-12 m (row 30 is 10 m, row 28 about 12.5 m)
  const rows = keys(p, "s").split("\n");
  assert.match(rows[29], /^w+$/);
  assert.notEqual(rows[35][0], "w");
  // fit: 1.6 m is 16 px at 5 m and 8 px at 10 m (both take the 8 px drawing), 4 px at 20 m
  const tops = [10, 20, 30].map((x) => rows.findIndex((r) => r[x + 1] === "r"));
  const heights = [10, 20, 30].map((x) => rows.filter((r) => r[x + 1] === "r").length);
  assert.deepEqual(heights, [8, 8, 4]);
  assert.ok(tops[0] > tops[2], "the near one stands lower on screen");
  assert.throws(() => perspective({ w: 100, horizon: 20, eye: 0 }), /perspective: \{ w, horizon, eye \}/);
});

test("plane with a drawn asset: laid on the ground, its top the farthest; clear pixels and off it left as they are", () => {
  // a 4 x 4 map, its top row "w", the rest "g" but one clear pixel, 1 m a pixel, its top left at x -2, z 14: under the
  // same camera as above, rows 30 (10 m) to 34 (just over 7 m) see its rows 3 and 2; row 29 (10.5 m) row 3 too
  const p = loadSource(PAL + `const P = perspective({ w: 100, horizon: 20, eye: 2, fov: 90 })
sprite("_map", "wwww\\ngggg\\ngg.g\\ngggg")
scene("s", { w: 100, h: 60, bg: "k" }, plane(P, { tex: "_map", texel: 1, at: [-2, 14] }))`, "t.px.js");
  const rows = keys(p, "s").split("\n"), P = perspective({ w: 100, horizon: 20, eye: 2, fov: 90 });
  // z 13.5 (the map's row 0, "w") lands on row 20 + 2 * 50 / 13.5 = 27.4: rows 26-27 see 13.3-14.3 m
  assert.equal(rows[27][50], "w");
  assert.equal(rows[40][50], "k", "nearer than its bottom edge (z 10): the background");
  assert.equal(rows[19][50], "k", "above the horizon");
  const [cx, cy] = P.ground(0.5, 11.5);   // its row 2, column 2: the clear pixel
  assert.equal(rows[Math.floor(cy)][Math.floor(cx)], "k");
  const [gx, gy] = P.ground(-1.5, 11.5);  // its row 2, column 0
  assert.equal(rows[Math.floor(gy)][Math.floor(gx)], "g");
  assert.throws(() => keys(loadSource(PAL + `scene("s", { w: 10, h: 10 }, plane({ w: 10, horizon: 2, eye: 1 }, { tex: "x", texel: 0 }))`, "t.px.js"), "s"), /plane: the ground is .* a drawn asset laid on it \{ tex/);
  assert.match(failure(PAL + `scene("s", { w: 10, h: 10 }, plane({ w: 10, horizon: 2, eye: 1 }, 3))`).message, /plane: argument 2 \(fn\) must be \(x, z, col, row\) => key, or a drawn asset/);
});

test("perspective: tilted up, uprights meet at a third point above, the horizon drops, and pixels still find their ground", () => {
  const near = (a: number[] | null, b: number[], eps = 1e-6) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) < eps), `${a} ~ ${b}`);
  const env = { w: 100, horizon: 80, eye: 1.5, fov: 90, yaw: 30 };
  assert.equal(perspective(env).vertical(), null, "level: no third point");
  const T = perspective({ ...env, pitch: 30 });
  // the camera looks focal·tan(30°) above the horizon; the ground's far points still sit on it
  near([T.ground(0, 1e7)[1]], [80], 1e-3);
  // a pole 20 m tall: its foot, middle and top on one line through the third point, which is above
  const [vx, vy] = T.vertical()!, pole = [0, 5, 12, 20].map((u) => T.ground(4, 15, u))
  assert.ok(vy < 0, "above the picture");
  for (const [x, y] of pole.slice(1)) assert.ok(Math.abs((x - vx) * (pole[0][1] - vy) - (y - vy) * (pole[0][0] - vx)) < 1e-6, "on the line to the third point");
  assert.ok(Math.abs(pole[3][0] - pole[0][0]) > 1, "and it leans on screen");
  // ground lines still meet on the horizon, now spread wider by 1/cos(pitch)
  near([T.ground(1e7 * Math.sin((30 * Math.PI) / 180), 1e7 * Math.cos((30 * Math.PI) / 180))[0]], [T.vanish(30)], 1e-3);
  // a ground point and the pixel it lands on agree both ways
  const [cx, cy] = T.ground(3, 7);
  near(T.at(cx - 0.5, cy - 0.5), [3, 7]);
  assert.throws(() => perspective({ ...env, pitch: 90 }), /pitch is how far the camera tilts/);
});

test("perspective: a pixel's ray and where a direction lands agree, and give the vanishing points", () => {
  const near = (a: number[] | null, b: number[], eps = 1e-6) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) < eps), `${a} ~ ${b}`);
  const T = perspective({ w: 120, horizon: 70, eye: 1.4, fov: 80, yaw: 25, pitch: 15 });
  for (const [col, row] of [[0, 0], [60, 40], [119, 89], [30, 75]]) near(T.toward(T.ray(col, row)), [col + 0.5, row + 0.5]);
  near([Math.hypot(...T.ray(10, 20))], [1]);
  const a = (40 * Math.PI) / 180;
  near([T.toward([Math.sin(a), Math.cos(a), 0])![0]], [T.vanish(40)]);
  near([T.toward([Math.sin(a), Math.cos(a), 0])![1]], [70]);
  near(T.toward([0, 0, 1]), T.vertical()!);
  assert.equal(T.toward([0, -1, -0.1]), null, "behind the eye");
});

test("perspective with a bend: places on the way land bend·z²/2 to the side, at() gives them back, directions don't bend; plane and terrain follow it", () => {
  const near = (a: number[] | null, b: number[], eps = 1e-6) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) < eps), `${a} ~ ${b}`);
  const view = { w: 80, horizon: 30, eye: 2, fov: 90 }, S = perspective(view), B = perspective({ ...view, bend: 0.01 });
  near(B.ground(0, 20), S.ground(2, 20), 1e-9);
  near([B.scale(20, 0)], [S.scale(20, 2)]);
  for (const [col, row] of [[10, 40], [60, 33], [40, 49]]) { const g = B.at(col, row)!; near(B.ground(g[0], g[1]), [col + 0.5, row + 0.5]); }
  near(B.toward([0, 1, 0])!, S.toward([0, 1, 0])!);
  assert.match(failure(PAL + `perspective({ ...${JSON.stringify(view)}, bend: "x" })`).message, /bend \(the way's curvature/);
  // a line down the middle of a way that bends right: farther up the picture it runs right of the middle; terrain draws the same
  const line = `(x, z) => (Math.abs(x) < 0.3 ? "r" : "g")`, bent = JSON.stringify({ ...view, bend: 0.01 });
  const p = loadSource(PAL + `scene("p", { w: 80, h: 50, bg: "k" }, plane(${bent}, ${line}))
scene("t", { w: 80, h: 50, bg: "k" }, terrain(${bent}, () => 0, ${line}))
scene("c", { w: 80, h: 50, bg: "k" }, plane(${JSON.stringify(view)}, (x, z, col, row) => (col === 7 && row === 40 ? "w" : "g")))`, "t.px.js");
  const rows = keys(p, "p").split("\n");
  assert.equal(rows[45].indexOf("r"), 39, "near: in the middle");
  assert.ok(rows[31].indexOf("r") > 46, "far: off to the right");
  assert.equal(keys(p, "t"), keys(p, "p"));
  assert.equal(keys(p, "c").split("\n")[40][7], "w", "plane gives the pixel's column and row");
});

test("perspective with a bend from 20 m: the straight camera up to it, bend·(z − 20)²/2 past it, at() gives back ground() on both sides; terrain follows it", () => {
  const near = (a: number[] | null, b: number[], eps = 1e-6) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) < eps), `${a} ~ ${b}`);
  const view = { w: 80, horizon: 30, eye: 2, fov: 90 }, S = perspective(view), F = perspective({ ...view, bend: 0.01, bendFrom: 20 });
  for (const z of [1, 8, 19.5, 20]) assert.deepEqual(F.ground(1.5, z, 0.5), S.ground(1.5, z, 0.5));
  near(F.ground(0, 30), S.ground(0.5, 30), 1e-9);
  near([F.scale(30, 0)], [S.scale(30, 0.5)]);
  for (const [x, z] of [[-2, 6], [1, 19], [0.5, 21], [3, 45]]) { const [c, r] = F.ground(x, z); near(F.at(c - 0.5, r - 0.5), [x, z]); }
  const line = `(x, z) => (Math.abs(x) < 0.3 ? "r" : "g")`, bent = JSON.stringify({ ...view, bend: 0.01, bendFrom: 20 });
  const p = loadSource(PAL + `scene("p", { w: 80, h: 50, bg: "k" }, plane(${bent}, ${line}))
scene("t", { w: 80, h: 50, bg: "k" }, terrain(${bent}, () => 0, ${line}))`, "t.px.js");
  assert.equal(keys(p, "t"), keys(p, "p"));
  assert.match(failure(PAL + `perspective({ ...${JSON.stringify(view)}, bendFrom: 20 })`).message, /bendFrom is where a bend starts .* give the bend too/);
  assert.match(failure(PAL + `perspective({ ...${JSON.stringify(view)}, bend: 0.01, bendFrom: -5 })`).message, /bendFrom is how many m the way runs straight before it bends, 0 or more, got -5/);
  assert.throws(() => perspective({ ...view, bend: 0.01, bendFrom: "x" as unknown as number }), /0 or more, got "x"/);
});

test("perspective with a bend by sections: one is bend with bendFrom, shadows too; heading and place run on at the joints; at() gives back ground() across them; an S ends straight", () => {
  const near = (a: number[] | null, b: number[], eps = 1e-6) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) < eps), `${a} ~ ${b}`);
  const view = { w: 80, horizon: 30, eye: 2, fov: 90 }, F = perspective({ ...view, bend: 0.01, bendFrom: 20 }), L = perspective({ ...view, bend: [[20, 0.01]] });
  for (const z of [5, 20, 33.3, 90]) for (const x of [-2, 0, 1.5]) assert.deepEqual(L.ground(x, z, 0.5), F.ground(x, z, 0.5));
  for (const [c, r] of [[10, 40], [60, 33], [40, 49]]) assert.deepEqual(L.at(c, r), F.at(c, r));
  const sh = (v: object) => `shadows(${JSON.stringify({ ...view, ...v })}, [solid.stick([1, 10, 0], [1, 10, 2], 0.3, "r")], { sun: { from: [-0.5, 1], up: 25 }, shade: { g: "k" } })`;
  const p = loadSource(PAL + `scene("f", { w: 80, h: 50, bg: "g" }, ${sh({ bend: 0.02, bendFrom: 4 })})
scene("l", { w: 80, h: 50, bg: "g" }, ${sh({ bend: [[4, 0.02]] })})`, "t.px.js");
  assert.equal(keys(p, "l"), keys(p, "f"));
  assert.match(keys(p, "l"), /k/);
  // an S: right from here, straight from 30 m, left from 60, straight from 90: heading back to 0, 36 m to the side
  const S: [number, number][] = [[0, 0.02], [30, 0], [60, -0.02], [90, 0]], e = 1e-6, slope = (z: number) => (side(S, 0, z + e) - side(S, 0, z - e)) / (2 * e);
  for (const j of [30, 60, 90]) { near([side(S, 0, j - 1e-9)], [side(S, 0, j + 1e-9)]); near([slope(j - 1e-3)], [slope(j + 1e-3)], 1e-4); }
  near([slope(45), slope(120), side(S, 0, 120)], [0.6, 0, 36]);
  const P = perspective({ ...view, bend: S });
  for (const [x, z] of [[-2, 6], [1, 29], [0.5, 31], [3, 61], [2, 95]]) { const [c, r] = P.ground(x, z); near(P.at(c - 0.5, r - 0.5), [x, z]); }
  for (const bad of ["[[5, 0.01], [3, 0.02]]", "[[-1, 0.01]]", `[[0, "x"]]`, "[0.01]"])
    assert.match(failure(PAL + `perspective({ ...${JSON.stringify(view)}, bend: ${bad} })`).message, /bend by sections is \[\[z, k\], \.\.\.\].*each z 0 or more and ascending/);
  assert.match(failure(PAL + `perspective({ ...${JSON.stringify(view)}, bend: [[0, 0.01]], bendFrom: 20 })`).message, /with sections put the start in the list/);
});

test("road(): at s the sections ahead with the next lap's and the heading, s taken round the loop, as a driving loop writes them by hand", () => {
  const W: [number, number][] = [[0, 0], [30, 0.01], [80, 0], [120, -0.01], [170, 0]], L = 200, at = road(W, L);
  const ahead = (s: number) => [...W, ...W.map(([p, k]) => [p + L, k])].filter((_, i, a) => (a[i + 1]?.[0] ?? Infinity) > s).map(([p, k]) => [Math.max(0, p - s), k]);
  const heading = (s: number) => W.reduce((h, [p, k], i) => h + k * Math.max(0, Math.min(s, W[i + 1]?.[0] ?? L) - p), 0);
  for (const s of [0, 12.5, 30, 101.25, 170, 199]) assert.deepEqual(at(s), { bend: ahead(s), heading: heading(s) });
  assert.deepEqual(at(150), { bend: [[0, -0.01], [20, 0], [50, 0], [80, 0.01], [130, 0], [170, -0.01], [220, 0]], heading: 0.2 });
  // one loop on, and before 0: the same road as s round it (at the seam the bend past the loop's end still ahead)
  assert.deepEqual(at(L), at(0)); assert.deepEqual(at(L + 40), at(40)); assert.deepEqual(at(-10), at(190));
  for (const bad of ["[[5, 0.01]], 100", "[[0, 0], [0, 0.01]], 100", "[[0, 0], [120, 0.01]], 100", "[], 100", "[[0, 0]], 0"])
    assert.match(failure(PAL + `road(${bad})`).message, /road\(sections, loop\).*from 0, ascending, under the loop's length/);
});

test("terrain: flat land paints what plane does; a hill rises over the horizon; the rest is sky", () => {
  const view = { w: 80, horizon: 30, eye: 2, fov: 90 };
  const flat = loadSource(PAL + `scene("t", { w: 80, h: 50, bg: "k" }, terrain(${JSON.stringify(view)}, () => 0, () => "g", { sky: () => "w" }))
scene("p", { w: 80, h: 50, bg: "w" }, plane(${JSON.stringify(view)}, () => "g"))`, "t.px.js");
  assert.equal(keys(flat, "t"), keys(flat, "p"));
  // a cone 300 m high, 1 km ahead: the middle columns see it above the horizon, the edges see sky
  const hill = loadSource(PAL + `scene("h", { w: 80, h: 50, bg: "k" },
  terrain(${JSON.stringify(view)}, (x, z) => Math.max(0, 300 - Math.hypot(x, z - 1000) * 0.6), (x, z, u) => (u > 1 ? "r" : "g"), { top: 300, sky: () => "w" }))`, "t.px.js");
  const rows = keys(hill, "h").split("\n");
  assert.equal(rows[20][40], "r", "the hill above the horizon in the middle");
  assert.equal(rows[20][2], "w", "sky at the edge");
  assert.equal(rows[45][40], "g", "the flat ground in front of it");
});

test("procedural texture: hash, vnoise and fbm stay in [0, 1], the same for the same input, with no seam between cells", () => {
  const h = [latticeHash(3, 4), latticeHash(3, 4), latticeHash(4, 3)]
  assert.equal(h[0], h[1]);
  assert.notEqual(h[0], h[2]);
  for (let i = 0; i < 200; i++) {
    const x = i * 0.37 - 20, y = i * 0.61 - 30, n = vnoise(x, y), f = fbm(x, y, 5)
    assert.ok(latticeHash(i, -i) >= 0 && latticeHash(i, -i) < 1 && n >= 0 && n <= 1 && f >= 0 && f <= 1)
  }
  assert.ok(Math.abs(vnoise(2.999999, 5.5) - vnoise(3, 5.5)) < 1e-4, "continuous across a cell's edge");
  assert.ok([0, 1, 2, 3].every((x) => bayer(x, 0) > 0 && bayer(x, 0) < 1));
  // and in an art file, under those names
  const p = loadSource(PAL + `sprite("ok", { w: 1, h: 1 }, (c) => c.px(0, 0, hash(1, 2) < 1 && vnoise(0.5, 0.5) <= 1 && fbm(1, 1) <= 1 && bayer(0, 0) > 0 ? "r" : "g"))`, "t.px.js");
  assert.equal(keys(p, "ok"), "r");
  // hash(i, j) as it always was; a seed a draw of its own (once a third number was dropped: one draw for all)
  const q = loadSource(PAL + `const a = [hash(3, 4), hash(3, 4, 1), hash(3, 4, 2)]
sprite("h", { w: 1, h: 1 }, (c) => c.px(0, 0, a[0] === ${latticeHash(3, 4)} && a[1] !== a[2] && a[1] !== a[0] && a.every((v) => v >= 0 && v < 1) ? "r" : "g"))`, "t.px.js");
  assert.equal(keys(q, "h"), "r");
  assert.match(failure(PAL + `const z = hash(1, 2, 3, 4)`).message, /hash\(i, j\) or hash\(i, j, seed\)/);
});

test("solids and shadows: a box drawn where the camera puts it, the face toward the sun lit, its shadow falling away from the sun; a ghost only casts", () => {
  const V = JSON.stringify({ w: 80, horizon: 20, eye: 2, fov: 90 });
  // a box 2 m wide, 1.5 m tall, 9-11 m ahead and 2 m right; the sun low on the left; a ghost ball on the left
  const p = loadSource(PAL + `const shapes = [solid.box([2, 9, 4, 11, 0, 1.5], { top: "w", lit: "w", shade: "r" }), solid.blob([-8, 10, 1], 1, 1, "r", { ghost: true })]
const opts = { sun: { from: [-1, 0], up: 30 }, shade: { g: "k" } }
scene("s", { w: 80, h: 50, bg: "g" }, shadows(${V}, shapes, opts), solids(${V}, shapes, opts))`, "t.px.js");
  const rows = keys(p, "s").split("\n");
  assert.equal(rows[25][48], "w", "the left face, toward the sun");
  assert.equal(rows[25][53], "r", "the front face, side-on to it");
  assert.equal(rows[28][62], "k", "the box's shadow, right of it");
  assert.equal(rows[28][40], "g", "none between them");
  assert.equal(rows[24][8], "g", "the ghost isn't drawn");
  assert.equal(rows[28][16], "k", "but casts");
  assert.match(failure(PAL + `scene("s", { w: 8, h: 8 }, shadows(${V}, [], {}))`, "s").message, /where the sun is/);
});

test(`shadows near: a shadow reaching past the eye, of every kind of shape, cut there and the part ahead drawn (dropped whole by "drop"); one wholly ahead as it was`, () => {
  const V = JSON.stringify({ w: 80, horizon: 20, eye: 2, fov: 90 });
  const sh = (q: string, near = "") => keys(loadSource(PAL + `scene("s", { w: 80, h: 50, bg: "g" }, shadows(${V}, [${q}], { sun: { from: [0, 1], up: 15 }, shade: { g: "k" }${near} }))`, "t.px.js"), "s");
  // each up to 5 m tall, 10 m ahead and 1 m right, the sun low ahead: its shadow falls 18.7 m toward us, past the eye
  for (const q of [`solid.stick([1, 10, 0], [1, 10, 5], 0.3, "r")`, `solid.blob([1, 10, 2.5], 0.6, 1, "r", { dapple: 0.6 })`, `solid.box([0.7, 9.7, 1.3, 10.3, 0, 5], {})`,
    `solid.cone([1, 10, 0], 0.6, [1, 10, 5], 0, "r")`, `solid.poly([[0.7, 10, 0], [1.3, 10, 0], [1, 10, 5]], "r", { ghost: true })`]) {
    assert.doesNotMatch(sh(q, `, near: "drop"`), /k/, `${q}: dropped`);
    const rows = sh(q).split("\n");
    assert.equal(sh(q, `, near: "cut"`), rows.join("\n"), `${q}: cut by default`);
    assert.match(rows[49], /k/, `${q}: cut, it runs to the picture's bottom`);
    assert.ok(rows.every((r, y) => !(y < 26 ? r : r.slice(0, 40)).includes("k")), `${q}: nothing beyond its foot or left of the middle`);
  }
  const short = `solid.stick([1, 10, 0], [1, 10, 1], 0.3, "r")`;
  assert.match(sh(short), /k/);
  assert.equal(sh(short, `, near: "drop"`), sh(short));
  assert.match(failure(PAL + `scene("s", { w: 8, h: 8 }, shadows(${V}, [], { sun: { from: [0, 1], up: 15 }, shade: {}, near: true }))`, "s").message, /near is "cut" .* or "drop" .*got true/);
});

test("shadows filled a row at a time between their edges: every kind of shape, a dappled crown, cut at the eye, the pixels a test per pixel gave", () => {
  const V = JSON.stringify({ w: 64, horizon: 12, eye: 2, fov: 80 });
  const p = loadSource(PAL + `const shapes = [solid.cone([-3, 9, 0], 1, [-3, 9, 6], 0, "r"), solid.blob([3, 14, 3], 1.5, 1.2, "r", { dapple: 0.6 }), solid.box([0.5, 6, 2, 7, 0, 2.5], {}),
  solid.stick([-1, 20, 0], [0.5, 21, 4], 0.15, "r"), solid.poly([[4, 5, 0], [6, 5, 0], [5, 6, 3]], "r"), solid.stick([-6, 3, 0], [-6, 3, 3], 0.2, "r")]
scene("s", { w: 64, h: 40, bg: "g" }, shadows(${V}, shapes, { sun: { from: [0.4, 1], up: 18 }, shade: { g: "k" }, near: "cut" }))`, "t.px.js");
  // the keys' sha1 as the point-in-polygon test per pixel of each shadow's box drew them (fa79961): 539 px in shade
  assert.equal(createHash("sha1").update(keys(p, "s")).digest("hex"), "ca8a80832becaa6db7e1b735fcc79605529feb65");
});

test(`shadows soft: a soft edge a px wide round them in each ground color's middle tone, on the lit ground beside a shadow and nowhere else; the shadow as without it`, () => {
  const V = JSON.stringify({ w: 80, horizon: 20, eye: 2, fov: 90 });
  const sh = (o = "") => keys(loadSource(PAL + `scene("s", { w: 80, h: 50, bg: "g" }, shadows(${V}, [solid.box([2, 9, 4, 11, 0, 1.5], {}), solid.cone([-3, 12, 0], 1, [-3, 12, 4], 0, "r")], { sun: { from: [-1, 0.3], up: 30 }, shade: { g: "k" }${o} }))`, "t.px.js"), "s");
  const soft = sh(`, soft: { shade: { g: "w" } }`), rows = soft.split("\n");
  assert.equal(soft.replaceAll("w", "g"), sh());
  assert.match(soft, /w/);
  for (let y = 21; y < 50; y++) for (let x = 0; x < 80; x++)
    if (rows[y][x] !== "k") assert.equal(rows[y][x] === "w", [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => rows[y + dy]?.[x + dx] === "k"), `${x},${y}`);
  assert.match(failure(PAL + `scene("s", { w: 8, h: 8 }, shadows(${V}, [], { sun: { from: [0, 1], up: 15 }, shade: {}, soft: { px: 1 } }))`, "s").message, /soft is \{ shade: .*got \{"px":1\}/);
});

test(`shadows thin: "line": a far pole's shadow under a px wide drawn as a line a px wide, joined along it, over the dashes its middles give`, () => {
  const V = JSON.stringify({ w: 80, horizon: 20, eye: 2, fov: 90 });
  const sh = (o = "") => keys(loadSource(PAL + `scene("s", { w: 80, h: 50, bg: "g" }, shadows(${V}, [solid.stick([-4, 6, 0], [-4, 6, 3], 0.05, "r")], { sun: { from: [-1, -1.5], up: 10 }, shade: { g: "k" }${o} }))`, "t.px.js"), "s");
  // the shade's pixels in pieces that touch (a side or a corner)
  const pieces = (s: string) => {
    const rows = s.split("\n"), seen = new Set<number>();
    let n = 0;
    for (let i = 0; i < 80 * 50; i++) {
      if (rows[Math.floor(i / 80)][i % 80] !== "k" || seen.has(i)) continue;
      n++;
      for (const st = [i]; st.length; ) {
        const j = st.pop()!, x = j % 80, y = Math.floor(j / 80);
        if (seen.has(j) || rows[y]?.[x] !== "k") continue;
        seen.add(j);
        for (const d of [-81, -80, -79, -1, 1, 79, 80, 81]) if (Math.abs(((j + d) % 80) - x) <= 1) st.push(j + d);
      }
    }
    return n;
  };
  const dash = sh(), line = sh(`, thin: "line"`);
  assert.ok(pieces(dash) > 1, "dashes by default");
  assert.equal(pieces(line), 1, "one line");
  assert.ok([...dash].every((c, i) => c !== "k" || line[i] === "k") && (line.match(/k/g) ?? []).length > 10);
  assert.match(failure(PAL + `scene("s", { w: 8, h: 8 }, shadows(${V}, [], { sun: { from: [0, 1], up: 15 }, shade: {}, thin: true }))`, "s").message, /thin is "dash" .* or "line" .*got true/);
});

test("mesh: the nearest face per pixel, toned along its material's ramp by the light, outlined where it ends in front of another; a camera of one's own", () => {
  const V = JSON.stringify({ w: 40, horizon: 10, eye: 1, fov: 90 });
  // a wall 12 m ahead, a box 2 m wide and tall 4 m ahead in front of it: its front face spans columns 15-25, rows 5-15
  const p = loadSource(PAL + `const m = model()
m.face("wall", [-20, 12, 0], [20, 12, 0], [20, 12, 12], [-20, 12, 12])
m.box("box", [-1, 4, 0], [1, 6, 2])
scene("s", { w: 40, h: 30, bg: "k" }, mesh(${V}, m.faces, { wall: { ramp: "gg" }, box: { ramp: "rw", edge: "k" } }))`, "t.px.js");
  const rows = keys(p, "s").split("\n");
  assert.equal(rows[10][20], "w", "the box's front face, half toward the light: the ramp's lighter tone");
  assert.equal(rows[3][20], "g", "the wall above it");
  assert.equal(rows[10][15], "k", "the box's outline against the wall behind");
  assert.equal(rows[10][14], "g", "no line on the wall's side");
  // a camera of one's own, x right, y up, z ahead from the eye; a light of one's own
  const own = (light: number) => art(PAL + `const m = model(); m.face("a", [-1, -1, 4], [1, -1, 4], [1, 1, 4], [-1, 1, 4])
sprite("s", { w: 20, h: 20 }, mesh((p) => [10 + (20 * p[0]) / p[2], 10 - (20 * p[1]) / p[2], p[2]], m.faces, { a: { ramp: "krgw" } }, { light: () => ${light} }))`, "s").split("\n");
  assert.equal(own(0.99)[10][10], "w");
  assert.equal(own(0.4)[10][10], "r");
  assert.equal(own(0.4)[10][5], "k", "its edge, in the ramp's darkest by default");
  assert.match(failure(PAL + `const m = model(); m.face("a", [0, 1, 0], [1, 1, 0], [1, 1, 1])
sprite("s", { w: 8, h: 8 }, mesh(${V}, m.faces, { b: { ramp: "rw" } }))`, "s").message, /material 'a', which mats doesn't have/);
});

test("capsule: shaded across toward the light, the last key only along the lit edge", () => {
  const col = (s: string, x: number) => s.split("\n").map((r) => r[x]).join("");
  eq(col(art(PAL + 'sprite("c", { w: 20, h: 12 }, capsule(3, 6, 4, 16, 6, 4, "krgw", { light: [0, -1] }))', "c"), 10), "..wggrrrkk..");
});

test("flame: hottest at the root, the tip's key only up top, flickering from frame to frame and leaning with the wind", () => {
  const f = (o: string) => art(PAL + `sprite("f", { w: 24, h: 16 }, flame(12, 15, 10, "wrk", { ${o} }))`, "f").split("\n");
  const [a, b, left] = [f("frame: 0"), f("frame: 3"), f("frame: 0, wind: -0.55")];
  assert.notDeepEqual(a, b);
  const painted = a.map((r, y) => [r, y] as const).filter(([r]) => /[wrk]/.test(r));
  assert.match(painted.at(-1)![0], /w/, "white at the root");
  assert.doesNotMatch(painted[0][0], /w/, "not at the tip");
  // the same tongues blown the other way: the upper half sits further left
  const mean = (rows: string[]) => { let s = 0, n = 0; rows.slice(0, 10).forEach((r) => [...r].forEach((k, x) => { if (k !== ".") { s += x; n++ } })); return s / n };
  assert.ok(mean(left) < mean(a) - 2);
});

test("seamless: a function made to close over a width (and a height) runs into itself", () => {
  const f = seamless((x, y) => fbm(x / 7, y / 7), 20), g = seamless((x, y) => fbm(x / 7, y / 7), 20, 12);
  assert.ok(Math.abs(f(0, 3) - f(20, 3)) < 1e-9 && Math.abs(f(19.999, 3) - f(20, 3)) < 1e-3);
  assert.ok(Math.abs(g(5, 0) - g(5, 12)) < 1e-9 && Math.abs(g(5, 11.999) - g(5, 12)) < 1e-3);
});

test("shapes far off the picture cost only the pixels they can reach: a vertex millions away, a huge circle", () => {
  eq(art(PAL + 'sprite("t", { w: 4, h: 2 }, poly([0, 0, 1e7, 0, 0, 1e7], "r"))', "t"), "rrrr\nrrrr");
  eq(art(PAL + 'sprite("c", { w: 4, h: 2 }, circ(2, 1e6, 1e6 + 1, "w"))', "c"), "wwww\nwwww");
});

test("stamp smear: the silhouette swept from where it was, in one key under it (its lightest by default)", () => {
  const P = 'pal({ k: "#1b1630", r: "#e2585e", w: "#fff6e0" }); sprite("dot", "rr\\nrk"); ';
  assert.equal(art(P + 'sprite("t", { w: 10, h: 2 }, stamp("dot", 6, 0, { smear: { from: [0, 0], c: "w" } }))', "t"), "wwwwwwrr..\nwwwwwwrk..");
  assert.equal(art(P + 'sprite("t", { w: 10, h: 2 }, stamp("dot", 2, 0, { smear: [6, 0] }))', "t"), "..rrrrrr..\n..rkrrrr..", "from the right, in its lightest color (r)");
  assert.throws(() => loadSource(P + 'sprite("t", { w: 4, h: 2 }, stamp("dot", 0, 0, { smear: 3 }))', "t.px.js").image("t"), /smear is \[x, y\] where it was/);
});

test("aa: a strip half the step long on the lighter side, in the key between; none on a 1:1 step, against the clear, or without a key between", () => {
  const P = 'pal({ k: "#1b1630", K: "#6a5a7c", w: "#e8dcc0", r: "#c83a3a" }); ramps("kKw"); ';
  // a 4 px step of light over dark: its first 2 px take the key between
  assert.equal(art(P + 'sprite("t", { aa: true }, "kkkkwwww\\nkkkkkkkk")', "t"), "kkkkKKww\nkkkkkkkk");
  assert.equal(art(P + 'sprite("t", { aa: true }, "kwww\\nkkww\\nkkkw")', "t"), "kwww\nkkww\nkkkw", "1:1");
  assert.equal(art(P + 'sprite("t", { aa: true }, "....wwww\\nkkkkkkkk")', "t"), "....wwww\nkkkkkkkk", "the clear isn't a color");
  assert.equal(art(P + 'sprite("t", { aa: true }, "kkkkrrrr\\nkkkkkkkk")', "t"), "kkkkrrrr\nkkkkkkkk", "no key between k and r");
  assert.throws(() => loadSource(P + 'sprite("t", { aa: 1 }, "kw")', "t.px.js").image("t"), /aa is true or false/);
});

test("stamp sub: half a pixel along, it stays where it comes from and its edges move: into its own outline, or spilling over paint; else it rounds", () => {
  const pal = 'pal({ k: "#17111c", r: "#9e4e54", w: "#f0f0f0", f: "#c79fa2", d: "#202030" }); sprite("b", { w: 2, h: 2 }, rect(0, 0, 2, 2, "w")); ';
  const on = (src: string, st: string) => art(src + `scene("s", { w: 6, h: 6, bg: "r" }, ${st})`, "s");
  // half a pixel down: crisp where it's past, and below its edge f, the key between w and r
  const rows = (...r: string[]) => r.join("\n");
  assert.equal(on(pal, 'stamp("b", 2, 2.5, { sub: true })'), rows("rrrrrr", "rrrrrr", "rrwwrr", "rrwwrr", "rrffrr", "rrrrrr"));
  // across, and both ways (the corner too)
  assert.equal(on(pal, 'stamp("b", 2.5, 2, { sub: true })'), rows("rrrrrr", "rrrrrr", "rrwwfr", "rrwwfr", "rrrrrr", "rrrrrr"));
  assert.equal(on(pal, 'stamp("b", 2.5, 2.5, { sub: true })'), rows("rrrrrr", "rrrrrr", "rrwwfr", "rrwwfr", "rrfffr", "rrrrrr"));
  // nearer a whole place it's there; a whole place is a plain stamp
  assert.equal(on(pal, 'stamp("b", 2, 2.25, { sub: true })'), on(pal, 'stamp("b", 2, 2)'));
  assert.equal(on(pal, 'stamp("b", 2, 2.75, { sub: true })'), on(pal, 'stamp("b", 2, 3)'));
  // an eye half a pixel along in a face: the skin past it takes the key between
  assert.equal(art(pal + 'sprite("eye", { w: 1, h: 1 }, px(0, 0, "d")); sprite("s", { w: 4, h: 1 }, rect(0, 0, 4, 1, "w"), stamp("eye", 1.5, 0, { sub: true }))', "s"), "wdfw");
  // no key between w and r in the file's palette (pico8's own colors don't count when it never said
  // use("pico8")), or on clear: nothing spills
  const bare = 'pal({ r: "#9e4e54", w: "#f0f0f0" }); sprite("b", { w: 2, h: 2 }, rect(0, 0, 2, 2, "w")); ';
  assert.equal(on(bare, 'stamp("b", 2, 2.5, { sub: true })'), on(bare, 'stamp("b", 2, 2)'));
  assert.equal(art(pal + 'sprite("s", { w: 6, h: 6 }, stamp("b", 2, 2.5, { sub: true }))', "s"), art(pal + 'sprite("s", { w: 6, h: 6 }, stamp("b", 2, 2))', "s"));
  // an option only stamp takes
  assert.throws(() => art(pal + 'sprite("s", { w: 6, h: 6 }, tile("b", 0, 0, 2, 2, { sub: true }))', "s"), /sub/);
  // with an outline, over clear too (a game sprite): it pushes into its own outline, the silhouette
  // stays: the outline ahead takes the key between it and the fill (its ramp's), the fill behind the
  // outline it leaves the same; moving up ([0, -1]) it's still where it comes from, the other way round
  const ring = 'pal({ k: "#17111c", G: "#7a7a86", w: "#f0f0f0" }); ramps("kGw"); sprite("o", { w: 4, h: 4 }, rect(0, 0, 4, 4, "k"), rect(1, 1, 2, 2, "w")); ';
  const clear = (st: string) => art(ring + `sprite("s", { w: 6, h: 8 }, ${st})`, "s");
  assert.equal(clear('stamp("o", 1, 2.5, { sub: true })'), rows("......", "......", ".kkkk.", ".kGGk.", ".kwwk.", ".kGGk.", "......", "......"));
  assert.equal(clear('stamp("o", 1, 2.5, { sub: [0, -1] })'), rows("......", "......", "......", ".kGGk.", ".kwwk.", ".kGGk.", ".kkkk.", "......"));
  // the key from the part's own ramp, though another ramp's key lies nearer the middle of the two
  const reds = 'pal({ k: "#000000", D: "#7a1414", R: "#c03030", B: "#5c2a24" }); ramps("kDR", "kB"); sprite("r", { w: 2, h: 2 }, rect(0, 0, 2, 2, "R")); ';
  assert.equal(art(reds + 'scene("s", { w: 4, h: 4, bg: "k" }, stamp("r", 1, 0.5, { sub: true }))', "s"), rows("kRRk", "kRRk", "kDDk", "kkkk"));
  assert.throws(() => clear('stamp("o", 1, 2.5, { sub: "down" })'), /sub is true, \[dx, dy\] the way/);
  // the way from where it was: up from y 3, down from y 2
  assert.equal(clear('stamp("o", 1, 2.5, { sub: { from: [1, 3] } })'), clear('stamp("o", 1, 2.5, { sub: [0, -1] })'));
  assert.equal(clear('stamp("o", 1, 2.5, { sub: { from: [1, 2] } })'), clear('stamp("o", 1, 2.5, { sub: true })'));
  // drawn in code: c.subpixel moves what it draws the same way
  assert.equal(on(pal, '(c) => c.subpixel(0, 0.5, () => c.rect(2, 2, 2, 2, "w"))'), rows("rrrrrr", "rrrrrr", "rrwwrr", "rrwwrr", "rrffrr", "rrrrrr"));
  assert.equal(on(pal, '(c) => c.subpixel(1, 1, () => c.rect(1, 1, 2, 2, "w"))'), on(pal, 'rect(2, 2, 2, 2, "w")'));
});

test("stamp sub: half a pixel along with nothing to show it is a warning (over the clear, no outline)", () => {
  const src = 'pal({ k: "#1b1630", r: "#e2585e", R: "#a63a4c" }); ramps("kRr"); sprite("dot", "rr"); sprite("_o", { outline: "k" }, "rr")\n';
  const bare = loadSource(src + 'sprite("a", { w: 6, h: 3 }, stamp("dot", 1.5, 1, { sub: true }))', "t.px.js");
  bare.image("a");
  assert.match(bare.warnings[0]?.msg ?? "", /^'a': a stamp half a pixel along drew no in-between tone/);
  const lined = loadSource(src + 'sprite("a", { w: 8, h: 5 }, stamp("_o", 1.5, 1, { sub: true }))', "t.px.js");
  lined.image("a");
  assert.equal(lined.warnings.length, 0, "an outline to push into: the in-between shows");
});

test("ramps: one written light to dark gets a warning (shade and light would swap); dark to light none", () => {
  const p = loadSource('pal({ k: "#000000", d: "#404040", l: "#c0c0c0" }); ramps("kdl", "ldk"); sprite("a", { w: 1, h: 1 }, px(0, 0, "d"))', "t.px.js");
  p.image("a");
  assert.deepEqual(p.warnings.map((w) => w.msg.match(/ramp "(\w+)" isn't dark to light/)?.[1]), ["ldk"]);
});

test("pal: a key a ramp runs through given another color is warned, with where the ramp was made", () => {
  const p = loadSource('pal({ k: "#000000", d: "#404040", l: "#c0c0c0" })\nramps("kdl")\npal({ d: "#ffffff", x: "#ff0000", l: "#c0c0c0" })', "t.px.js");
  assert.equal(p.warnings.length, 1);
  assert.match(p.warnings[0].msg, /^pal: 'd' given another color, but the ramp "kdl" \(made at t\.px\.js:2:1\).*no longer runs dark to light/);
  assert.equal(p.warnings[0].loc, "t.px.js:3:1");
});

test("vec: vectors as arrays, what the art files wrote each for itself; a global in every file", () => {
  const a = [1, 2, 2], b = [0, 1, 0];
  assert.deepEqual([vec.add(a, b), vec.sub(a, b), vec.mul(a, 2), vec.cross([1, 0, 0], b)], [[1, 3, 2], [1, 1, 2], [2, 4, 4], [0, 0, 1]]);
  assert.deepEqual([vec.dot(a, b), vec.dot([3, 4], [1, 1]), vec.len(a)], [2, 7, 3], "dot in 3D (and 2D), its length");
  assert.deepEqual([vec.unit(a), vec.unit([0, 0, 0])], [[1 / 3, 2 / 3, 2 / 3], [0, 0, 0]], "unit: length 1, a zero vector as it is");
  assert.equal(keys(loadSource(PAL + 'sprite("v", { w: 1, h: 1 }, (c) => c.px(0, 0, vec.len(vec.unit([3, 4])) === 1 ? "r" : "g"))', "t.px.js"), "v"), "r");
});

test("cells: a labelled contact sheet, rows gap px apart from at, a label in a cell's corner, titles over the columns and left of the rows", () => {
  const rows = keys(loadSource(PAL + `sprite("a", { w: 10, h: 8 }, rect(0, 0, 10, 8, "r"))
sprite("b", { w: 10, h: 8 }, rect(0, 0, 10, 8, "g"))
scene("s", { w: 44, h: 30, bg: "k" }, cells([["a", "b"], [["b", "1"], "a"]], { at: [20, 10], gap: 1, head: { names: ["2", "3"] }, side: { names: ["4"] } }))`, "t.px.js"), "s").split("\n");
  assert.deepEqual([rows[10][20], rows[10][31], rows[19][20], rows[19][31]], ["r", "g", "g", "r"], "each cell the first one's size, 1 px apart");
  const w = (y0: number, y1: number, x0: number, x1: number) => rows.slice(y0, y1).some((r) => r.slice(x0, x1).includes("w"));
  assert.ok(w(22, 27, 23, 26) && !w(13, 18, 20, 30), "a label 3 px into its cell, in w; none on a cell without one");
  assert.ok(w(2, 7, 22, 25) && w(2, 7, 33, 36), "titles 2 px into each column, 8 over the first row");
  assert.ok(w(16, 21, 2, 5), "a row's title at x 2 by its middle");
});

test("swap: conflicting targets for two keys sharing the same hex warn; identical targets do not", () => {
  const dupPal = 'pal({ a: "#112233", b: "#112233", r: "#cc3333", g: "#33cc33" })\n';
  // 1. Asset-level opts.swap conflict warns
  const p1 = loadSource(dupPal + 'sprite("base", "ab")\nsprite("v", { base: "base", swap: { a: "r", b: "g" } })', "t.px.js");
  p1.image("v");
  assert.equal(p1.warnings.length, 1);
  assert.match(p1.warnings[0].msg, /swap: keys 'a' and 'b' share the same color #112233 and swap to different colors/);

  // 2. Identical targets for duplicate-hex keys produce zero warnings
  const p2 = loadSource(dupPal + 'sprite("base", "ab")\nsprite("v", { base: "base", swap: { a: "r", b: "r" } })', "t.px.js");
  p2.image("v");
  assert.equal(p2.warnings.length, 0);

  // 3. Canvas-level stamp/recolor/layer swap conflict warns
  const p3 = loadSource(dupPal + 'sprite("base", "ab")\nsprite("s", { w: 2, h: 1 }, stamp("base", 0, 0, { swap: { a: "r", b: "g" } }))', "t.px.js");
  p3.image("s");
  assert.equal(p3.warnings.length, 1);
  assert.match(p3.warnings[0].msg, /swap: keys 'a' and 'b' share the same color #112233/);

  // 4. Sheet slots swap conflict warns
  const p4 = loadSource(dupPal + 'sprite("base", "ab")\nsheet("sh", ["base"], { slots: { alt: { a: "r", b: "g" } } })', "t.px.js");
  assert.equal(p4.warnings.length, 1);
  assert.match(p4.warnings[0].msg, /sheet 'sh' slot 'alt': keys 'a' and 'b' share the same color #112233/);
});

test("rig3d.joints: standalone skeleton pose helper matches rig.joints()", () => {
  const p = loadSource(`pal({ k: "#141016", r: "#c83838" })
const bodySpec = { h: 34, heads: 3 }
const poseSpec = { lean: 10, feet: [[2, -2], [-2, 2]], hands: [[3, -4, -6], [3, 4, -6]] }
const r3 = rig3d("r", { body: bodySpec, headings: ["s"], ink: "k", blocks: true, moves: { idle: { frames: 1, pose: () => poseSpec } } })
const a = r3.joints(poseSpec, 180)
const b = rig3d.joints(bodySpec, poseSpec, 180)
const ok = a.pelvis.every((v, i) => Math.abs(v - b.pelvis[i]) < 1e-6)
  && a.head.every((v, i) => Math.abs(v - b.head[i]) < 1e-6)
  && a.arms[1].hand.every((v, i) => Math.abs(v - b.arms[1].hand[i]) < 1e-6)
  && typeof b.limb === "function" && typeof b.ball === "function" && typeof b.sweep === "function"
sprite("chk", { w: 1, h: 1 }, px(0, 0, ok ? "r" : "k"))`, "t.px.js");
  assert.equal(keys(p, "chk"), "r");
});

test("sort: 'y' tie-breaks equal rows by z, honors explicit sortY override, and supports c.y(y, z, fn)", () => {
  const base = PAL + `sprite("r2", { w: 2, h: 2 }, rect(0, 0, 2, 2, "r"))
sprite("g2", { w: 2, h: 2 }, rect(0, 0, 2, 2, "g"))
`;
  // 1. Default z = 0 preserves call order
  eq(art(base + `scene("s", { w: 4, h: 4 }, layer("l", { sort: "y" }, stamp("r2", 1, 1), stamp("g2", 1, 1)))`, "s"), "....\n.gg.\n.gg.\n....");
  // 2. z tie-breaker lifts earlier stamp over later stamp at identical y
  eq(art(base + `scene("s", { w: 4, h: 4 }, layer("l", { sort: "y" }, stamp("r2", 1, 1, { z: 1 }), stamp("g2", 1, 1, { z: 0 })))`, "s"), "....\n.rr.\n.rr.\n....");
  // 3. Explicit sortY overrides draw y for depth ordering
  eq(art(base + `scene("s", { w: 4, h: 4 }, layer("l", { sort: "y" }, stamp("r2", 1, 1, { sortY: 10 }), stamp("g2", 1, 1, { sortY: 2 })))`, "s"), "....\n.rr.\n.rr.\n....");
  // 4. c.y(y, z, fn) tie-breaks code callbacks on the same row
  eq(art(base + `scene("s", { w: 4, h: 4 }, layer("l", { sort: "y" }, (c) => {
    c.y(2, 5, () => c.rect(1, 1, 2, 2, "r"));
    c.y(2, 1, () => c.rect(1, 1, 2, 2, "g"));
  }))`, "s"), "....\n.rr.\n.rr.\n....");
});

test("Wave A+B canvas & tileset ergonomics: shake sockets/boxes, corners 5th mask arg, sides()+tilemap, functional map, c.clip(c), grid flip, sprite bg, own(), c.data(), spatial density", () => {
  // 1. c.shake shifts sockets and boxes with pixels
  const pShake = loadSource(PAL + `sprite("sh", { w: 8, h: 8, sockets: { tip: [2, 3] } }, (c) => {
    c.px(2, 3, "r"); c.setBox("hit", 1, 2, 2, 2); c.shake(2, -1);
  })`, "t.px.js");
  const shIm = pShake.image("sh");
  assert.equal(shIm.get(4, 2), pShake.pal.resolve("r"), "pixel shifted by shake");
  assert.deepEqual(shIm.sockets?.tip, [4, 2], "socket shifted by shake");
  assert.deepEqual(shIm.boxes?.hit, [[3, 1, 2, 2]], "box shifted by shake");

  // 2. corners() 5th arg mask, sides() + tilemap({ sides }), and functional tilemap({ map: (k, col, row) => ... })
  const pTiles = loadSource(PAL + `
let masks = new Set()
corners("c", { size: 2 }, (_x, _y, _t, _v, mask) => { masks.add(mask); return mask === 15 ? "g" : "r" })
sides("s", { size: 3 }, (_x, _y, open, dist) => dist.edge === 0 ? "w" : open.n || open.s || open.e || open.w ? "g" : "r")
scene("map_sides", { w: 9, h: 3 }, tilemap("###", { sides: "#", size: 3, map: "s_" }))
sprite("tile_a", "rr\\nrr")
sprite("tile_b", "gg\\ngg")
scene("map_fn", { w: 4, h: 2 }, tilemap("xx", { size: 2, map: (_ch, col) => col === 0 ? "tile_a" : "tile_b" }))
sprite("mask_ok", { w: 1, h: 1 }, (c) => { if (masks.has(1) && masks.has(15)) c.px(0, 0, "w") })`, "t.px.js");
  assert.equal(keys(pTiles, "mask_ok"), "w", "corners() receives 5th argument mask");
  const msRows = keys(pTiles, "map_sides").split("\n");
  assert.equal(msRows[0], "wwwwwwwww", "open north edge across all 3 tiles");
  assert.equal(msRows[1], "wgggggggw", "open west on left tile, open east on right tile, closed between");
  assert.equal(keys(pTiles, "map_fn"), "rrgg\nrrgg", "functional tilemap map callback receives (ch, col, row)");

  // 3. c.clip(region, (c) => ...), grid(..., { flip }), sprite/anim { bg }, c.data(name, frame?), spatial density fn
  const pErg = loadSource(PAL + `
ramps("krgw")
sprite("bg_s", { w: 3, h: 2, bg: "k" }, px(1, 0, "w"))
anim("meta_a", { w: 2, h: 2, frames: 2, fps: 4, bg: "r" }, (c, fi) => { c.setData({ step: fi + 10 }) })
sprite("read_d", { w: 3, h: 2 }, (c) => {
  const d0 = c.data("meta_a"), d1 = c.data("meta_a", 1)
  if (d0?.step === 10 && d1?.step === 11) c.px(0, 0, "g")
  c.clip([1, 0, 2, 2], (cc) => cc.rect(0, 0, 3, 2, "r"))
})
sprite("gflip", { w: 3, h: 2 }, grid(0, 0, "rg.\\n..w", { flip: "xy" }))
sprite("sdens", { w: 4, h: 1 }, rect(0, 0, 4, 1, "r"), light(undefined, 1, (x) => (x < 2 ? 0 : 1)), recolor({ g: "w" }, undefined, (x) => (x === 3 ? 1 : 0)))`, "t.px.js");
  assert.equal(keys(pErg, "bg_s"), "kwk\nkkk", "sprite { bg } fills background");
  assert.equal(keys(pErg, "meta_a"), "rr\nrr", "anim { bg } fills background");
  assert.equal(keys(pErg, "read_d"), "grr\n.rr", "c.data() reads frame metadata and c.clip() passes c");
  assert.equal(keys(pErg, "gflip"), "w..\n.gr", "grid() supports { flip: 'xy' }");
  assert.equal(keys(pErg, "sdens"), "rrgw", "spatial density function (x, y) => k works in light()/shade()/recolor()");

  // 4. own() with no arg and own.prefix
  const dir = mkdtempSync(join(tmpdir(), "pxl-own-"));
  try {
    writeFileSync(join(dir, "k.px.js"), `pal({ r: "#cc3333" })\nconst KIT_PRE = own()\nconst KIT_PRE2 = own.prefix\nsprite("a", "r")`);
    const mainF = join(dir, "m.px.js");
    writeFileSync(mainF, `pal({ g: "#33aa33", r: "#cc3333" })\ninclude("./k.px.js", { as: "kit" })\nconst TOP_PRE = own()\nsprite("ok", { w: 1, h: 1 }, (c) => { if (KIT_PRE === "kit." && KIT_PRE2 === "kit." && TOP_PRE === "" && own.prefix === "") c.px(0, 0, "g") })`);
    assert.equal(keys(loadProject(mainF), "ok"), "g");
  } finally { rmSync(dir, { recursive: true, force: true }); }

  // 5. Empty color key "" gives an actionable hint mentioning "." and "_"
  assert.match(failure(PAL + `sprite("bad_empty", { w: 2, h: 2 }, (c) => c.px(0, 0, ""))`, "bad_empty").message, /cannot be empty.*"\.".*"_"/);
});
