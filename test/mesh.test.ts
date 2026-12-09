// mesh() as a stage: textured faces, sprites standing among them in one depth, contact shadows, and
// faces that reach behind the eye. A level camera 1 m up, the horizon on row 10, 40 px of focal
// length: a point z m ahead and u m up lands on row 10 + 40 (1 - u) / z.
import assert from "node:assert/strict";
import { failure, keys, PAL } from "./helpers.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject, loadSource } from "../src/node/load.ts";
import { Img } from "../src/core/image.ts";
import { pack } from "../src/core/color.ts";
import { encodePng } from "../src/node/png.ts";
import { type View, perspective, scaled } from "../src/core/perspective.ts";
import { focusDepth, postAt } from "../src/core/post.ts";
import { faceNormal, model, turnFaces, turnPoint } from "../src/core/mesh.ts";
import { whenChanged } from "./passed.ts";

const test = whenChanged("test/mesh.test.ts");

const STAGE = `ramps("kgw")
const V = { w: 40, horizon: 10, eye: 1, focal: 40 }
sprite("s", { w: 2, h: 20, pivot: "bottom" }, rect(0, 0, 2, 20, "r"))
sprite("_white", "w")
`;
const rows = (body: string) => keys(loadSource(PAL + STAGE + body, "t.px.js"), "a").split("\n");

test("model: a prism (its top, then a side for each edge), a stick (four sides), faces turned and a point with them", () => {
  const m = model();
  m.prism("top", "side", [[0, 0], [1, 0], [1, 2]], 0, 3);
  assert.deepEqual(m.faces.map((F) => F.mat), ["top", "side", "side", "side"]);
  assert.deepEqual([m.faces[0].pts, m.faces[2].pts], [[[0, 0, 3], [1, 0, 3], [1, 2, 3]], [[1, 0, 0], [1, 2, 0], [1, 2, 3], [1, 0, 3]]]);
  m.stick("rope", [0, 0, 0], [0, 0, 2], 0.1);
  assert.equal(m.faces.length, 8);
  assert.ok(m.faces.slice(4).every((F) => F.pts.every((q) => Math.abs(Math.hypot(q[0], q[1]) - 0.1 * Math.SQRT2) < 1e-9)), "its corners r * sqrt 2 from its axis");
  // a quarter turn about the x axis through (0, 1, 0), lifted 0.5: (0, 2, 0) goes to (0, 1, 1.5)
  assert.deepEqual(turnPoint([0, 2, 0], [0, 1, 0], [1, 0, 0], Math.PI / 2, 0.5).map((v) => Math.round(v * 1e9) / 1e9), [0, 1, 1.5]);
  assert.deepEqual(turnFaces([{ mat: "a", pts: [[0, 2, 0]] }], [0, 1, 0], [1, 0, 0], Math.PI / 2)[0].pts[0].map(Math.round), [0, 1, 1]);
  assert.match(failure(PAL + 'const m = model(); m.prism("a", "b", [[0, 0]], 0, 1)').message, /prism\(top, side, \[\[x, z\], ...\] \(3 or more\)/);
});

test("mesh sprites: a wall hides what stands behind it below its top, and nothing in front of it", () => {
  // the wall's top, 0.5 m up at z 3.2, on row 16.25; its foot at z 3 on row 23.3
  const wall = `const M = model(); M.box("stone", [-1, 3, 0], [1, 3.2, 0.5])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { stone: { ramp: "kgw" } }, { sprites: [{ name: "s", at: [0, Z], shadow: 0 }] }))`;
  const behind = rows(`const Z = 4\n${wall}`), front = rows(`const Z = 2.5\n${wall}`);
  // behind (feet on row 20): seen above the wall's top, hidden below it
  assert.equal(behind[10][20], "r");
  assert.notEqual(behind[18][20], "r", "below the wall's top");
  // in front (feet on row 26): over the wall
  assert.equal(front[18][20], "r");
});

test("mesh textures: tiled in meters, stepped by the light; contact shadows; faces reaching behind the eye", () => {
  const r = rows(`const M = model()
M.face("floor", [-5, -5, 0], [5, -5, 0], [5, 20, 0], [-5, 20, 0])
M.box("block", [1, 3, 0], [2, 4, 1])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { floor: { tex: "_white" }, block: { tex: "_white" } }, { sprites: [{ name: "s", at: [-1, 4], shadow: 0.6 }] }))`);
  // the floor runs from behind the eye out to z 20 (row 12): the bottom row is still floor
  assert.equal(r[39][5], "w", "a face reaching behind the eye is drawn up to it");
  assert.equal(r[30][5], "w", "the floor, lit from above, as the texture is drawn");
  // the block's faces toward us and to its left (columns 33 on) take less of the sun than its top
  assert.ok(r.some((row) => row.includes("g")), "a face turned from the light a step darker");
  // under the sprite's feet (column 10, row 20: z 3.8 there, 3.5 a row down): the floor two steps
  // darker in the shadow's middle, one out to its 0.6 m
  assert.equal(r[20][10], "k");
  assert.equal(r[21][10], "g");
  assert.equal(r[21][2], "w", "away from the feet, untouched");
});

test("mesh sprites: errors say what a sprite is and where sprites can stand", () => {
  const scene = (sprites: string, view = "V") => PAL + STAGE + `scene("a", { w: 40, h: 40 }, (c) => c.mesh(${view}, [], {}, { sprites: ${sprites} }))`;
  assert.match(failure(scene(`[{ name: "s", at: [0] }]`), "a").message, /sprite 0 is \{ name, at: \[x, z\] or \[x, z, up\]/);
  assert.match(failure(scene(`[{ name: "s", at: [0, 4] }]`, "(p) => [p[0], p[1], p[2]]"), "a").message, /sprites need a perspective view/);
  assert.match(failure(scene(`[]`).replace("{}, { sprites: [] }", '{ m: { tex: "_white", texel: 0 } }, {}'), "a").message, /texel 0: a texel's size in m/);
});

// post() over a checkered floor from z 1.5 out: row 10 + 40 / z, so row 30 is 2 m away, row 12 is 20
const FLOOR = `sprite("_check", "kw\\nwk")
const M = model(); M.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])
const floor = (c) => c.mesh(V, M.faces, { f: { tex: "_check", texel: 0.25 } })
`;
test("post: the depth in focus stays as drawn, in the palette; farther is blurred, hazed, and off it", () => {
  const r = rows(FLOOR + `scene("a", { w: 40, h: 40 }, floor, post({ blur: 3, focus: [20, 30], sharp: 0.3, soft: 0.5, fog: { color: "r", from: 10, to: 20, max: 0.5 } }))`);
  assert.ok(!r[30].includes("?"), `in focus: ${r[30]}`);
  assert.ok([...r[12]].filter((k) => k === "?").length > 30, `far: ${r[12]}`);
  const p = loadSource(PAL + STAGE + FLOOR + `scene("a", { w: 40, h: 40 }, floor, post({ fog: { color: "r", from: 10, to: 20 } }))`, "t.px.js");
  const far = p.image("a").get(5, 12);
  assert.ok(far >>> 24 > ((far >>> 16) & 255) + 40, "far away, the haze's red");
  assert.ok(!keys(p, "a").split(String.fromCharCode(10))[30].includes("?"), "near, untouched");
});

test("post: median focus ignores a tiny foreground speck crossing the exact focus pixel", () => {
  // Direct check on focusDepth: symmetric ramp with a single transient foreground speck at [20, 30]
  const D = new Float32Array(40 * 40);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) D[y * 40 + x] = y > 10 ? 40 / (y - 10) : Infinity;
  assert.equal(focusDepth(D, 40, 40, 20, 30), 2);
  D[30 * 40 + 20] = 0.8; // transient foreground speck at exact focus pixel
  assert.equal(focusDepth(D, 40, 40, 20, 30), 2);
  assert.equal(focusDepth(D, 40, 40, 20, 2), Infinity); // sky center still reports Infinity

  // End-to-end scene: floor at row 30 is z = 2 m; a 1x1 speck at [0, 1.1, 0.45] lands on [20, 30] at z = 1.1 m
  // Without median focus, depth snaps to 1.1 m (|2.0 - 1.1| = 0.9 m > sharp 0.3 + soft 0.5) and blurs all of row 30
  const p = loadSource(PAL + STAGE + FLOOR + `sprite("_speck", { pivot: "center" }, "rr\\nrr")
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { f: { tex: "_check", texel: 0.25 } }, { sprites: [{ name: "_speck", at: [0, 1.1, 0.45], shadow: 0 }] }),
  post({ blur: 3, focus: [20, 30], sharp: 0.3, soft: 0.5 }))`, "t.px.js");
  const img = p.image("a");
  assert.ok(img.depth![30 * 40 + 20] < 1.3, `speck actually landed on focus pixel [20, 30] (depth=${img.depth![30 * 40 + 20]})`);
  const r = keys(p, "a").split("\n");
  assert.ok(!r[30].slice(0, 15).includes("?"), `row 30 left stayed sharp: ${r[30]}`);
  assert.ok(!r[30].slice(25).includes("?"), `row 30 right stayed sharp: ${r[30]}`);
});

test("post: errors; a sprite's pixel can be K x K; a scene saying check: false isn't checked", async () => {
  assert.match(failure(PAL + STAGE + `scene("a", { w: 40, h: 40, bg: "w" }, post({ blur: 3 }))`, "a").message, /put post\(\) after a mesh\(\)/);
  assert.match(failure(PAL + STAGE + FLOOR + `scene("a", { w: 40, h: 40 }, floor, post({ blur: 3, focus: [20, 2] }))`, "a").message, /drew nothing at the focus \[20, 2\]/);
  const big = rows(`scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, [], {}, { sprites: [{ name: "_white", at: [0, 4], shadow: 0 }], pixel: 3 }))`);
  const at = big.flatMap((l, y) => [...l].flatMap((k, x) => (k === "w" ? [[x, y]] : [])));
  assert.equal(at.length, 9, "one pixel, 3 x 3");
  assert.deepEqual([0, 1].map((e) => Math.max(...at.map((p) => p[e])) - Math.min(...at.map((p) => p[e]))), [2, 2]);
  const { checkProject } = await import("../src/node/check.ts");
  const p = loadSource(PAL + STAGE + FLOOR + `scene("a", { w: 40, h: 40, check: false }, floor)`, "t.px.js", { checksOnly: true });
  assert.match(checkProject(p).notes.join("\n"), /a › not checked \(check: false\)/);
});

// light in the world over a white floor, a 1 m block at x 0..0.3, z 3..4, the sun low on the left
const LIT = `const B = model()
B.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0]); B.box("f", [0, 3, 0], [0.3, 4, 1])
sprite("_ball", { w: 8, h: 8, pivot: "bottom" }, circ(3, 3, 3, "w"), bump("hybrid"))
const lit = (o) => (c) => c.mesh(V, B.faces, { f: { tex: "_white" } }, { light: [-1, 0, 0.8], sun: "w", sky: { color: "w", strength: 0.2 }, ...o })
`;
const red = (body: string, x: number, y: number, opts = {}) => loadSource(PAL + STAGE + LIT + body, "t.px.js", opts).image("a").get(x, y) >>> 24;

test("mesh light: the sun's shadow, a lamp's pool, what gives light, a sprite's normals; none when only checking", () => {
  // the floor at x 0.6, z 3.5 (column 27, row 21) is behind the block from the sun, at x -0.6 (column 13) it isn't
  const scene = (o: string) => `scene("a", { w: 40, h: 40 }, lit(${o}))`;
  assert.ok(red(scene("{}"), 13, 21) > red(scene("{}"), 27, 21) + 40, "in the block's shadow");
  assert.equal(red(scene("{ shadows: false }"), 27, 21), red(scene("{ shadows: false }"), 13, 21), "no shadows: lit alike");
  // a lamp at x -1, z 5, 2 m: the floor under it (column 12, row 18) against beyond its reach (column 30)
  const lamp = `{ sun: { color: "w", strength: 0 }, lamps: [{ at: [-1, 5, 0.5], color: "w", r: 2, strength: 2 }] }`;
  assert.ok(red(scene(lamp), 12, 18) > red(scene(lamp), 30, 18) + 40, "the lamp's pool");
  assert.equal(rows(LIT + scene(`{ emit: "w" }`))[21][27], "w", "what gives light is drawn as it is, shadow or not");
  // a ball with a normal map standing at z 4 (columns 16..23, rows 12..19): its side toward the sun lighter
  const ball = `scene("a", { w: 40, h: 40 }, lit({ shadows: false, sprites: [{ name: "_ball", at: [0, 4], shadow: 0 }] }))`;
  assert.ok(red(ball, 17, 16) > red(ball, 22, 16) + 20, "lit on its left");
  assert.equal(red(scene("{}"), 27, 21, { checksOnly: true }), red(`scene("a", { w: 1, h: 1, bg: "w" })`, 0, 0), "only checking: as drawn");
  // a slab 2 m wide and 1 m tall drawn at z 4 (columns 10..29, its foot on row 20), the sun behind on
  // the left: its shadow starts all along its foot, on the left too (column 12, just in front of it),
  // and runs past its right (column 31); the floor far to its left (column 3) is lit
  const slab = `sprite("_slab", { w: 20, h: 10, pivot: "bottom" }, rect(0, 0, 20, 10, "r"))
const F = model(); F.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, F.faces, { f: { tex: "_white" } }, { light: [-1, 1, 0.8], sun: "w", sky: { color: "w", strength: 0.2 }, sprites: [{ name: "_slab", at: [0, 4], shadow: 0 }] }))`;
  assert.ok(red(slab, 12, 20) + 40 < red(slab, 3, 20), "in its shadow right in front of its foot, on its left");
  assert.ok(red(slab, 31, 20) + 40 < red(slab, 3, 20), "and past its right");
});

test("mesh textures: their clear pixels are holes; anchored to the face they start at its top left", () => {
  // a fence 1 m high at z 3, x -0.9 to 1.1, of bars 0.25 m wide (red, then clear), over a white floor
  const fence = (anchor: string) => rows(`sprite("_bars", "r.")
const M = model()
M.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0]); M.face("b", [-0.9, 3, 0], [1.1, 3, 0], [1.1, 3, 1], [-0.9, 3, 1])
scene("a", { w: 40, h: 40, bg: "k" }, (c) => c.mesh(V, M.faces, { f: { tex: "_white" }, b: { tex: "_bars", texel: 0.25, ${anchor} } }))`);
  // x -0.8 (column 9) is in the first bar either way; x -0.7 (column 10) in it only from the face's edge
  const face = fence(`anchor: "face"`), world = fence(`anchor: "world"`);
  assert.equal(face[18][9], "r");
  assert.equal(face[18][10], "r", "the bars start at the face's left");
  assert.equal(world[18][10], "w", "tiled from the world's origin, a hole there: the floor behind shows through");
  // two texels, across and down: the bars 0.5 m wide (x -0.6, 0.3 m in, is in the first)
  assert.equal(face[18][11], "w");
  assert.equal(fence(`anchor: "face", texel: [0.5, 1]`)[18][11], "r");
  assert.throws(() => fence(`texel: [0.5]`), /texel \[0\.5\].*or two, across and down/);
});

test("mesh block: a material drawn in blocks of N px, its outline only under it and away from the light; a texture with an edge", () => {
  const r = rows(`const M = model(); M.box("b", [-1, 3, 0], [1, 3.6, 1.2])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { b: { ramp: "kgw", block: 4 } }))`);
  // every 4 x 4 block of the picture one key
  for (let y = 0; y < 40; y += 4) for (let x = 0; x < 40; x += 4) {
    const keysIn = new Set(Array.from({ length: 16 }, (_, i) => r[y + (i >> 2)][x + (i & 3)]));
    assert.equal(keysIn.size, 1, `block at ${x},${y}: ${[...keysIn].join("")}`);
  }
  // the light from the upper left: the outline (the ramp's darkest) on its right, not on its left
  const row = r.find((l) => l.replace(/\./g, "").length >= 12)!, ink = row.replace(/^\.+|\.+$/g, "");
  assert.equal(ink.at(-1), "k");
  assert.notEqual(ink[0], "k");
  // a textured face with an edge: the outline where it ends, the texture inside it
  const t = rows(`const M = model(); M.box("b", [-1, 3, 0], [1, 3.6, 1.2])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { b: { tex: "_white", edge: "k" } }))`).join("");
  assert.ok(t.includes("k") && t.includes("g"), "edge and texture (stepped down by its light) both drawn");
  // at a scene's size a texture is laid in blocks too, a texel a block (block: 1 keeps it finer)
  const tex = (o: string) => rows(`${FLOOR}scene("a", { w: 40, h: 40, pixel: 2 },(c) => c.mesh(V, M.faces, { f: { tex: "_check", texel: 0.05${o} } }))`);
  const whole = (r: string[]) => r.every((l, y) => y % 2 || [...l].every((k, x) => x % 2 || (k === l[x + 1] && k === r[y + 1][x] && k === r[y + 1][x + 1])));
  assert.ok(whole(tex("")), "2 x 2 blocks");
  assert.ok(!whole(tex(", block: 1")), "a texel a pixel");
});

test("mesh shadows without a sun (shadows: false none): a ramp face a step down where a box stands between it and the light", () => {
  const at = (o: string) => rows(`const M = model(); M.face("f", [-5, 0.5, 0], [5, 0.5, 0], [5, 20, 0], [-5, 20, 0]); M.box("b", [-1, 3, 0], [-0.4, 3.6, 1.2])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { f: { ramp: "kgw" }, b: { ramp: "kgw" } }, { light: [-1, 0, 1]${o} }))`);
  const g = (r: string[]) => r.slice(18).join("").split("g").length - 1, lit = at(", shadows: false"), shaded = at("");
  assert.equal(g(lit), 0, "the floor all lit");
  assert.equal(g(at(", light: () => 0.9")), 0, "a light function: none unless shadows: true");
  assert.ok(g(shaded) > 10, `a shadow to the right of the box: ${g(shaded)} px`);
  assert.deepEqual(lit.slice(0, 17), shaded.slice(0, 17), "the box itself as it was");
});

// post's finish on a picture of its own (no mesh needed): a dark ground, a lit stripe, a bright spot
const PIC = `const pic = [rect(0, 0, 64, 40, "#30303a"), rect(0, 20, 64, 2, "#9a8a70"), rect(30, 8, 3, 3, "#fffaf0"), rect(10, 30, 8, 6, "#5a7aa0")]\n`;
const finish = (o: string, src = "") => loadSource(PAL + PIC + src + `scene("a", { w: 64, h: 40, frames: 4 }, ...pic, post(${o}))`, "t.px.js");
const same = (a: { data: Uint32Array }, b: { data: Uint32Array }) => a.data.every((c, i) => c === b.data[i]);

test("post finish: strength 0 changes nothing; Three's bloom spreads farther than pxl's; dark pictures don't bloom", () => {
  const plain = finish("{}").image("a");
  for (const o of ["{ bloom: { strength: 0, levels: 5 } }", "{ bloom: 0 }", "{ grain: 0, pixel: 2 }", "{ sharpen: 0 }"]) assert.ok(same(finish(o).image("a"), plain), o);
  const lift = (o: string, x: number, y: number) => (finish(o).image("a").get(x, y) >>> 24) - (plain.get(x, y) >>> 24);
  assert.ok(lift("{ bloom: { strength: 1, above: 0.9, levels: 5 } }", 31, 2) > 0 && lift("{ bloom: { strength: 1, above: 0.9, r: 3 } }", 31, 2) === 0, "8 px from the spot: only the levels reach");
  assert.ok(lift("{ bloom: { strength: 1, above: 0.9, levels: 5 } }", 33, 9) > 0, "round the spot both do");
  assert.ok(same(finish("{ bloom: { strength: 1, above: 0.99, levels: 5 } }").image("a"), plain), "nothing that bright: nothing added");
  assert.match(failure(PAL + PIC + `scene("a", { w: 64, h: 40 }, post({ bloom: { levels: 5, r: 4 } }))`, "a").message, /give levels or r, not both/);
});

test("post finish: grain in blocks of pixel, the same in every frame (animated: the frame's, the same each time); sharpen steps edges apart, flat stays flat", () => {
  const f = finish("{ grain: { amount: 0.2, animated: true }, pixel: 2 }").frames("a");
  assert.ok(same(f[1].img, finish("{ grain: { amount: 0.2, animated: true }, pixel: 2 }").frames("a")[1].img), "the same frame, the same grain");
  assert.ok(!same(f[0].img, f[1].img), "animated: another frame, another grain");
  const still = finish("{ grain: 0.2, pixel: 2 }").frames("a");
  assert.ok(same(still[0].img, still[1].img) && !same(still[0].img, finish("{}").image("a")), "by default a grain, the same in every frame");
  const g = f[0].img, blocks = [0, 2, 4, 6].every((x) => [0, 2, 4].every((y) => g.get(x, y) === g.get(x + 1, y) && g.get(x, y) === g.get(x, y + 1) && g.get(x, y) === g.get(x + 1, y + 1)));
  assert.ok(blocks, "2 x 2 blocks");
  const plain = finish("{}").image("a"), sharp = finish("{ sharpen: 0.5 }").image("a");
  assert.equal(sharp.get(50, 5), plain.get(50, 5), "the flat ground as it was");
  assert.ok((sharp.get(50, 20) >>> 24) > (plain.get(50, 20) >>> 24) && (sharp.get(50, 19) >>> 24) < (plain.get(50, 19) >>> 24), "the stripe's edge steeper: lighter inside, darker out");
});

test("post finish: a .cube LUT grades (identity changes nothing, amount mixes), a LUT strip as its .cube does, the palette takes the picture back", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-lut-"));
  try {
    const cube = (f: (r: number, g: number, b: number) => number[]) => {
      const lines = ["LUT_3D_SIZE 2"];
      for (const b of [0, 1]) for (const g of [0, 1]) for (const r of [0, 1]) lines.push(f(r, g, b).join(" "));
      return lines.join("\n");
    };
    writeFileSync(join(dir, "same.cube"), cube((r, g, b) => [r, g, b]));
    writeFileSync(join(dir, "neg.cube"), "# negative\nTITLE \"neg\"\n" + cube((r, g, b) => [1 - r, 1 - g, 1 - b]));
    writeFileSync(join(dir, "flat.cube"), "LUT_1D_SIZE 2\n0 0 0\n1 1 1\n");
    // the negative as a strip: two tiles of 2 x 2, red across a tile, green down it, blue tile by tile
    const strip = new Img(4, 2);
    for (const b of [0, 1]) for (const g of [0, 1]) for (const r of [0, 1]) strip.set(b * 2 + r, g, pack(255 * (1 - r), 255 * (1 - g), 255 * (1 - b)));
    writeFileSync(join(dir, "neg.png"), encodePng(strip));
    writeFileSync(join(dir, "odd.png"), encodePng(new Img(5, 2)));
    const at = (o: string) => { writeFileSync(join(dir, "a.px.js"), PAL + PIC + `scene("a", { w: 64, h: 40 }, ...pic, post(${o}))`); return loadProject(join(dir, "a.px.js")).image("a"); };
    const plain = at("{}");
    assert.ok(same(at('{ lut: "same.cube" }'), plain), "the identity LUT");
    assert.ok(same(at('{ lut: { cube: "neg.cube", amount: 0 } }'), plain), "amount 0");
    assert.equal(at('{ lut: "neg.cube" }').get(5, 5), 0xcfcfc5ff, "#30303a inverted");
    assert.equal(at('{ lut: { cube: "neg.cube", amount: 0.5 } }').get(5, 5) >>> 24, Math.round(0x30 + (0xcf - 0x30) * 0.5));
    assert.throws(() => at('{ lut: "flat.cube" }'), /a 1D LUT/);
    assert.ok(same(at('{ lut: "neg.png" }'), at('{ lut: "neg.cube" }')), "the strip grades as the cube");
    assert.throws(() => at('{ lut: "odd.png" }'), /n tiles of n x n side by side/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const keyed = new Set(finish("{}").assets.get("a")!.pal.chosen());
  assert.ok([...finish("{ bloom: 1, palette: true, pixel: 2 }").image("a").data].every((c) => keyed.has(c)), "every color the palette's");
  const two = finish('{ palette: { keys: "kw", dither: 0 } }').image("a");
  assert.ok([...two.data].every((c) => c === 0x000000ff || c === 0xfff1e8ff), "those keys, the nearest: no checker");
});

test("mesh: a blended sprite's veil, a faint shadow by its alpha; a lamp for each glowing part", () => {
  const F = `const F = model(); F.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])\n`;
  // the sun behind a half-clear slab: no shadow, then one as faint as its veil, a solid one the darkest
  const slab = (fill: string, o: string) => loadSource(PAL + STAGE + F + `sprite("_slab", { w: 20, h: 10, pivot: "bottom" }, rect(0, 0, 20, 10, "${fill}"))
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, F.faces, { f: { tex: "_white" } }, { light: [-1, 1, 0.8], sun: "w", sky: { color: "w", strength: 0.2 }, sprites: [{ name: "_slab", at: [0, 4], shadow: 0${o} }] }))`, "t.px.js").image("a").get(30, 22) >>> 24;
  const solid = slab("r", ""), none = slab("#ff000080", ', blend: "alpha"'), half = slab("#ff000080", ', blend: "alpha", veil: 0.5'), full = slab("#ff000080", ', blend: "alpha", veil: 1');
  assert.ok(solid < full && full < half && half < none, `solid ${solid} < veil 1 ${full} < veil 0.5 ${half} < none ${none}`);
  assert.match(failure(PAL + STAGE + F + `sprite("_slab", { w: 2, h: 2 }, rect(0, 0, 2, 2, "r"))
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, F.faces, { f: { tex: "_white" } }, { sprites: [{ name: "_slab", at: [0, 4], veil: 0.5 }] }))`, "a").message, /blended "alpha"/);
  // two gems apart on one sprite: one lamp between them, or one on each (each: true)
  const gems = (o: string) => loadSource(PAL + STAGE + F + `sprite("_two", { w: 16, h: 4, pivot: "bottom" }, rect(0, 0, 3, 3, "#30a0e0"), rect(13, 0, 3, 3, "#30a0e0"), effect("emit", { strength: 1 }))
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, F.faces, { f: { tex: "_white" } }, { light: [-1, 0, 0.8], sun: { color: "w", strength: 0.1 }, sky: { color: "w", strength: 0.1 }, shadows: false, sprites: [{ name: "_two", at: [0, 4], shadow: 0${o} }] }))`, "t.px.js").image("a");
  const one = gems(""), each = gems(", light: { each: true }"), blue = (i: Img, x: number, y: number) => (i.get(x, y) >>> 8) & 255;
  assert.ok(blue(each, 13, 20) > blue(one, 13, 20) + 10 && blue(each, 27, 20) > blue(one, 27, 20) + 10, "the floor by each gem lit more");
  assert.ok(blue(each, 20, 21) < blue(one, 20, 21), "the middle, where the one lamp was, less");
});

// what gives light, dissolving faces and sprites, blended sprites (phase 4 of the shader plan)
const GLOW = `const N = model(); N.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])
sprite("_gem", { w: 4, h: 4, pivot: "bottom" }, rect(0, 0, 4, 4, "#30a0e0"))
sprite("_gem_lit", { base: "_gem" }, effect("emit", { strength: 1 }))
const night = (sprites, o = {}) => (c) => c.mesh(V, N.faces, { f: { tex: "_white" } }, { light: [-1, 0, 0.8], sun: { color: "w", strength: 0.1 }, sky: { color: "w", strength: 0.1 }, shadows: false, sprites, ...o })
`;
const glow = (body: string) => loadSource(PAL + STAGE + GLOW + body, "t.px.js").image("a");

test("mesh emission: what gives light is drawn as it is and lights the floor round it, as a lamp; the bloom takes it", () => {
  const lit = glow(`scene("a", { w: 40, h: 40 }, night([{ name: "_gem_lit", at: [0, 4], shadow: 0 }]))`);
  const off = glow(`scene("a", { w: 40, h: 40 }, night([{ name: "_gem_lit", at: [0, 4], shadow: 0, light: false }]))`);
  const plain = glow(`scene("a", { w: 40, h: 40 }, night([{ name: "_gem", at: [0, 4], shadow: 0 }]))`);
  const gem = loadSource(PAL + STAGE + GLOW, "t.px.js").image("_gem_lit").get(1, 1);
  assert.equal(lit.get(19, 18), gem, "its pixels as they are, in the night");
  assert.ok((plain.get(19, 18) >>> 8 & 255) < (gem >>> 8 & 255), "a gem that gives no light is darkened");
  assert.ok((lit.get(20, 23) >>> 8 & 255) > (off.get(20, 23) >>> 8 & 255) + 20, "the floor just in front of it lit blue");
  assert.equal(off.get(20, 23), plain.get(20, 23), "light: false: none");
  assert.equal(lit.get(20, 11), off.get(20, 11), "far away, nothing");
  for (const b of ["{ above: 1, strength: 2, r: 3 }", "{ above: 1, strength: 2, levels: 4 }"]) {
    const bloomed = glow(`scene("a", { w: 40, h: 40 }, night([{ name: "_gem_lit", at: [0, 4], shadow: 0, light: false }]), post({ bloom: ${b} }))`);
    assert.ok((bloomed.get(23, 18) >>> 8 & 255) > (off.get(23, 18) >>> 8 & 255), `${b}: nothing is that bright, but what gives light blooms`);
  }
});

test("mesh emission: light: { color } gives the sprite's light a color of its own, apart from its pixels'", () => {
  const at = (o: string) => glow(`scene("a", { w: 40, h: 40 }, night([{ name: "_gem_lit", at: [0, 4], shadow: 0${o} }]))`);
  const blue = at(""), red = at(', light: { color: "r" }'), ch = (i: Img, sh: number) => (i.get(20, 21) >>> sh) & 255;
  assert.ok(ch(red, 24) > ch(blue, 24) + 10 && ch(red, 8) < ch(blue, 8) - 10, "the floor before the blue gem lit red");
  assert.equal(red.get(19, 18), blue.get(19, 18), "its pixels as they are");
  assert.equal(at(", light: {}").get(20, 23), blue.get(20, 23), "not given: their color");
  assert.match(failure(PAL + STAGE + GLOW + `scene("a", { w: 40, h: 40 }, night([{ name: "_gem_lit", at: [0, 4], light: { color: "." } }]))`, "a").message, /color \(a key or "#hex"\)/);
});

test("mesh dissolve: a face's holes show what is behind it and let the sun through; progress 0 changes nothing", () => {
  const wall = (d: string, sun = "") => rows(`const D = model(); D.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0]); D.box("stone", [-1.5, 3, 0], [1.5, 3.2, 1.5])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, D.faces, { f: { tex: "_white" }, stone: { ramp: "kg"${d} } }, { sprites: [{ name: "s", at: [0, 4], shadow: 0 }]${sun} }))`);
  assert.deepEqual(wall(", dissolve: { progress: 0 }"), wall(""), "progress 0");
  const whole = wall(""), holed = wall(", dissolve: { progress: 0.5, scale: 0.15 }");
  const seen = (r: string[]) => r.slice(5, 20).filter((row) => row.slice(19, 21).includes("r")).length;
  assert.equal(seen(whole), 0, "the figure behind the wall is hidden");
  assert.ok(seen(holed) > 0, "seen through the holes");
  assert.ok(wall(", dissolve: { progress: 0.3, scale: 0.15, edge: \"w\", width: 0.2 }").slice(5, 23).some((row) => row.slice(8, 32).includes("w")), "the burning edge in its key");
  // its looks, as a sprite's: neutral by default (a ring lighter than the face), none with edge: false; acid's green char
  const flat = (d: string) => loadSource(PAL + STAGE + `sprite("_grey", { w: 4, h: 1 }, rect(0, 0, 4, 1, "#707070"), px(3, 0, "#c0c0c0"))
const D = model(); D.box("stone", [-1.5, 3, 0], [1.5, 3.2, 1.5])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, D.faces, { stone: { tex: "_grey"${d} } }))`, "t.px.js").image("a");
  const none = flat(', dissolve: { progress: 0.4, scale: 0.15, edge: false }'), neu = flat(', dissolve: { progress: 0.4, scale: 0.15 }'), acid = flat(', dissolve: { progress: 0.4, scale: 0.15, look: "acid" }');
  const between = (img: Img) => img.data.filter((c) => c >>> 24 > 0x80 && c >>> 24 < 0xb0).length;
  assert.equal(between(none), 0, "edge: false: the face as it is, its two tones");
  assert.ok(between(neu) > 0, "neutral: a ring halfway to its lightest tone");
  assert.ok(acid.data.some((c) => ((c >>> 16) & 255) > (c >>> 24) + 30), "acid: green at the edge");
  // a sweep from the top: its upper half gone, the lower whole
  const top = wall(', dissolve: { progress: 0.5, pattern: "top", ragged: 0 }');
  assert.ok(top.slice(5, 12).every((row) => row[20] === "r") && top.slice(15, 20).every((row) => row[20] !== "r"), top.slice(3, 22).map((r) => r.slice(16, 25)).join("|"));
  // the sun behind the wall: its shadow on the floor in front, with the same holes
  const sun = (d: string) => loadSource(PAL + STAGE + `const D = model(); D.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0]); D.box("stone", [-1.5, 3, 0], [1.5, 3.2, 1.5])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, D.faces, { f: { tex: "_white" }, stone: { tex: "_white"${d} } }, { light: [-0.3, 1, 0.8], sun: "w", sky: { color: "w", strength: 0.2 } }))`, "t.px.js").image("a");
  const light = (img: { get(x: number, y: number): number }) => { let s = 0; for (let y = 25; y < 40; y++) for (let x = 0; x < 40; x++) s += img.get(x, y) >>> 24; return s; };
  assert.ok(light(sun(", dissolve: { progress: 0.6, scale: 0.15 }")) > light(sun("")) * 1.1, "more of the floor lit through the holes in its shadow");
});

test("mesh blend: smoke laid over what is behind by its alpha, hidden by what stands in front, no shadow; a dissolving sprite's shadow has its holes", () => {
  const SM = `sprite("_grey", { w: 1, h: 1 }, px(0, 0, "#606060"))
sprite("_puff", { w: 6, h: 6, pivot: "bottom" }, rect(0, 0, 6, 6, "#ffffff80"))
const P = model(); P.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])
const smoke = (s, wall = false) => (c) => { if (wall) P.box("f", [-1, 3, 0], [1, 3.2, 1]); c.mesh(V, P.faces, { f: { tex: "_grey" } }, { sprites: s }) }
`;
  const at = (s: string, x: number, y: number, wall = false) => loadSource(PAL + STAGE + SM + `scene("a", { w: 40, h: 40 }, smoke(${s}, ${wall}))`, "t.px.js").image("a").get(x, y) >>> 24;
  const floor = at("[]", 20, 18), over = at('[{ name: "_puff", at: [0, 4], blend: "alpha" }]', 20, 18);
  assert.ok(over > floor && over < 0xff, `between the floor and white: ${over}`);
  assert.ok(at('[{ name: "_puff", at: [0, 4], blend: "add" }]', 20, 18) > over, "add: brighter still");
  assert.equal(at('[{ name: "_puff", at: [0, 4], blend: "alpha", opacity: 0 }]', 20, 18), floor, "opacity 0: nothing");
  assert.equal(at('[{ name: "_puff", at: [0, 5], blend: "alpha" }]', 20, 18, true), at("[]", 20, 18, true), "behind a wall: hidden");
  assert.equal(at('[{ name: "_puff", at: [0, 4], blend: "alpha" }]', 20, 21), floor, "no contact shadow under it");
  // the sun behind the slab: its shadow in front of its foot, with its holes when it dissolves
  const slab = (fx: string) => loadSource(PAL + STAGE + `sprite("_slab", { w: 20, h: 10, pivot: "bottom" }, rect(0, 0, 20, 10, "r"))
sprite("_slab_d", { base: "_slab" }${fx})
const F = model(); F.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, F.faces, { f: { tex: "_white" } }, { light: [-1, 1, 0.8], sun: "w", sky: { color: "w", strength: 0.2 }, sprites: [{ name: "_slab_d", at: [0, 4], shadow: 0 }] }))`, "t.px.js").image("a");
  const shaded = (img: { get(x: number, y: number): number }) => { let s = 0; for (let y = 20; y < 26; y++) for (let x = 10; x < 40; x++) if (img.get(x, y) >>> 24 < 200) s++; return s; };
  const whole = shaded(slab("")), holed = shaded(slab(', effect("dissolve", { progress: 0.5, scale: 2 })'));
  assert.ok(whole > 60 && holed < whole * 0.8, `its shadow lets the sun through its holes: ${holed} of ${whole} px still shaded`);
  const holes = slab(', effect("dissolve", { progress: 0.5, scale: 2 })');
  let floorSeen = 0;
  for (let y = 11; y < 20; y++) for (let x = 11; x < 29; x++) if (holes.get(x, y) >>> 24 !== 0xff || ((holes.get(x, y) >>> 16) & 255) > 60) floorSeen++;
  assert.ok(floorSeen > 10, "the floor behind seen through it");
});

test("mesh() in surface()'s orthographic views: the same box covers the same pixels; a field drawn after it at its depth", () => {
  const p = loadSource(PAL + `ramps("kgw", "krr")
const B = sdf.box([1, 1, 1]).at(0, 0, 0.5).mat("m"), M = sdf.mesh(B, { size: 0.25 })
for (const v of ["side", "iso"]) {
  sprite("s_" + v, { w: 32, h: 32 }, surface(B, { view: v, ppm: 12, at: [16, 28], mats: { m: "kgw" } }))
  sprite("m_" + v, { w: 32, h: 32 }, mesh(v, M.faces, { m: { ramp: "kgw" } }, { ppm: 12, at: [16, 28] }))
}
const wall = model(); wall.face("w", [-1, -1, 0], [1, -1, 0], [1, -1, 0.5], [-1, -1, 0.5])
sprite("hid", { w: 32, h: 32 }, mesh("side", wall.faces, { w: { ramp: "krr" } }, { ppm: 12, at: [16, 28] }), surface(B, { view: "side", ppm: 12, at: [16, 28], mats: { m: "kgw" } }))`, "t.px.js");
  const shape = (n: string) => keys(p, n).replace(/[^.\n]/g, "#");
  for (const v of ["side", "iso"]) assert.equal(shape("m_" + v), shape("s_" + v), v);
  const rows = keys(p, "hid").split("\n");
  assert.ok(rows[28].includes("rrrr") && !rows[28].includes("g") && rows[20].includes("g"), "the wall in front hides the box's foot, not its top");
});

test("the HD-2D camera: perspective({ w, h, pitch, fov, ppm }) looks at the picture's middle, ppm px to the meter there; aim, texels, k times as big", () => {
  const C = perspective({ w: 64, h: 36, pitch: -40, fov: 30, ppm: 24 } as View), near = (a: number, b: number, what: string, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${what}: ${a} != ${b}`);
  const [x, y] = C.ground(0, C.z!, 0);
  near(x, 32, "the middle column"); near(y, 18, "the middle row"); near(C.scale(C.z!), 24, "px to the meter there"); near(C.dist!, C.focal / 24, "dist");
  // a texel of the floor (and of a wall) there a pixel tall
  near(C.ground(0, C.z! - C.floor![1] / 2)[1] - C.ground(0, C.z! + C.floor![1] / 2)[1], 1, "a floor texel", 1e-3); near(C.floor![0], 1 / 24, "a texel across");
  const [ax, az, au] = C.aim(1.2, 0.3), [mx, my] = C.ground(ax, az, 1.2);
  near(mx, 32, "aimed"); near(my, 18, "aimed"); assert.equal(au, 0.3, "lifted");
  const B = perspective(scaled(C, 2)), [bx, by] = B.ground(0.7, C.z! + 1, 0.4), [sx, sy] = C.ground(0.7, C.z! + 1, 0.4);
  near(bx, 2 * sx, "k times as big"); near(by, 2 * sy, "k times as big");
  // the picture's size back, for a scene sized { w: cam.w, h: cam.h }
  assert.deepEqual([C.w, C.h, scaled(C, 2).h], [64, 36, 72]);
  assert.throws(() => perspective({ w: 64, h: 36, pitch: 10, ppm: 24 } as View), /looking at the picture's middle/);
  // post() in the art's pixels on a picture k times as big, unless px
  assert.deepEqual(postAt({ blur: 4, focus: [3, 5], bloom: { r: 2, strength: 1 }, sharp: 2 }, 3), { blur: 12, focus: [9, 15], bloom: { r: 6, strength: 1 }, sharp: 2, pixel: 3 });
  assert.deepEqual(postAt({ blur: 4, px: true }, 3), { blur: 4 });
});

test("a scene's sizes: the same scene k times as big (camera, sprites, materials in blocks, meshSocket), post() only there; texel \"screen\"", () => {
  const src = PAL + `ramps("kgw")
const C = perspective({ w: 24, h: 16, pitch: -40, fov: 30, ppm: 16 }), Z = C.z
sprite("s", { w: 2, h: 6, pivot: "bottom", sockets: { tip: [1, 0] } }, rect(0, 0, 2, 6, "r"))
sprite("_t", { w: 2, h: 2 }, rect(0, 0, 1, 1, "w"), rect(1, 1, 1, 1, "w"), rect(1, 0, 1, 1, "g"), rect(0, 1, 1, 1, "g"))
const M = (top, side) => { const m = model(); m.face("floor", [-3, Z - 3, 0], [3, Z - 3, 0], [3, Z + 3, 0], [-3, Z + 3, 0]); m.face(top, [0.3, Z - 0.3, 0.4], [0.9, Z - 0.3, 0.4], [0.9, Z + 0.3, 0.4], [0.3, Z + 0.3, 0.4]); m.face(side, [0.3, Z - 0.3, 0], [0.9, Z - 0.3, 0], [0.9, Z - 0.3, 0.4], [0.3, Z - 0.3, 0.4]); m.box("box", [-0.9, Z - 0.2, 0], [-0.5, Z + 0.2, 0.5]); return m.faces }
// a socket in meters is the same at every size
const S = [{ name: "s", at: [-0.2, Z] }], tips = {}, tip = (c) => { const t = (tips[c.k] = c.meshSocket(C, S[0], "tip")); if (!tips[1] || t.some((x, i) => Math.abs(x - tips[1][i]) > 1e-9)) throw new Error("meshSocket at size " + c.k) }
scene("a", { w: 24, h: 16, sizes: { a2: 2 } }, (c) => { tip(c); c.mesh(C, M("crate", "crate"), { floor: { tex: "_t", texel: "screen" }, crate: { tex: "_t", texel: "screen" }, box: { ramp: "kgw" } }, { sprites: S }) }, post({ vignette: 0.6 }))
const H = (k) => (c) => c.mesh({ w: 24 * k, fov: 30, pitch: -40, eye: C.eye, horizon: C.horizon * k }, M("top", "side"), { floor: { tex: "_t", texel: C.floor, block: k }, top: { tex: "_t", texel: C.floor, block: k }, side: { tex: "_t", texel: C.wall, block: k }, box: { ramp: "kgw", block: k } }, { sprites: S, pixel: k })
scene("h1", { w: 24, h: 16 }, H(1))
scene("h2", { w: 48, h: 32 }, H(2), post({ vignette: 0.6 }))`;
  const p = loadSource(src, "t.px.js");
  assert.equal(p.image("a").hash(), p.image("h1").hash(), "at its own size: texel \"screen\" as the floor's and the wall's texels, no post()");
  assert.deepEqual([p.image("a2").w, p.image("a2").h], [48, 32]);
  assert.equal(p.image("a2").hash(), p.image("h2").hash(), "twice as big: the camera, the sprites, the box and the textures in blocks, post()");
  assert.equal(p.assets.get("a2")!.opts.check, false, "a size isn't checked");
  assert.match(failure(PAL + `scene("a", { w: 4, h: 4, sizes: { b: 1.5 } })`).message, /sizes names the same scene/);
});

test("stand: a sprite's feet on the face looking up under it (or those materials'); check says when they're off it by more than 0.15 m, unless it flies", async () => {
  const { checkProject } = await import("../src/node/check.ts");
  const src = (sprites: string, o = "") => PAL + STAGE + `const M = model()
M.face("g", [-5, 1, 0], [5, 1, 0], [5, 20, 0], [-5, 20, 0]); M.box("deck", [-1, 3, 0], [1, 5, 0.4]); M.box("roof", [0.5, 3.5, 1.6], [1, 4.5, 1.7])
scene("a", { w: 40, h: 40 }, (c) => c.mesh(V, M.faces, { g: { ramp: "w" }, deck: { ramp: "kgw" }, roof: { ramp: "kgw" } }, { sprites: ${sprites}${o} }))`;
  const at = (s: string, o = "") => { const p = loadSource(src(s, o), "t.px.js", { checksOnly: true }); return { r: checkProject(p, { file: "t.px.js" }), q: p.build("a").placements[0] }; };
  // stood on the deck, 0.4 m up; on the roof above it when standing on whatever is highest; on the deck's alone when asked
  const deck = loadSource(src(`[{ name: "s", at: [0, 4], stand: true, shadow: 0 }]`), "t.px.js").image("a").hash();
  assert.equal(deck, loadSource(src(`[{ name: "s", at: [0, 4, 0.4], shadow: 0 }]`), "t.px.js").image("a").hash(), "on the deck");
  assert.equal(loadSource(src(`[{ name: "s", at: [0.7, 4], stand: true, shadow: 0 }]`), "t.px.js").image("a").hash(), loadSource(src(`[{ name: "s", at: [0.7, 4, 1.7], shadow: 0 }]`), "t.px.js").image("a").hash(), "the highest: the roof");
  assert.equal(loadSource(src(`[{ name: "s", at: [0.7, 4], shadow: 0 }]`, `, stand: ["deck"]`), "t.px.js").image("a").hash(), loadSource(src(`[{ name: "s", at: [0.7, 4, 0.4], shadow: 0 }]`), "t.px.js").image("a").hash(), "the mesh's stand, the deck's");
  // check: floating, sinking, flying
  const fl = at(`[{ name: "s", at: [-3, 4, 0.5] }]`);
  assert.match(fl.r.lines.join(), /its feet are 0\.50 m over the model's 'g' under them: it floats/);
  assert.match(at(`[{ name: "s", at: [-3, 4, -0.3] }]`).r.lines.join(), /0\.30 m under the model's 'g'.*sinks/);
  assert.equal(at(`[{ name: "s", at: [0, 4, 0.48] }]`).r.lines.length, 0, "within 0.15 m");
  assert.equal(at(`[{ name: "s", at: [-3, 4, 2], air: true }]`).r.lines.length, 0, "it flies");
  assert.match(fl.r.coverage, /standing on 1/);
  assert.equal(at(`[{ name: "s", at: [0, 4], id: "guy" }]`).q.id, "guy", "its id is its placement's, as a stamp's");
  // many copies of a small thing are texture, unchecked but for where they stand: one floating is said
  const tufts = (u: number) => `[${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `{ name: "s", at: [${-4 + k}, 6${k === 7 ? `, ${u}` : ""}] }`).join()}]`;
  assert.match(at(tufts(0.5), ", stand: true").r.lines.join(), /its feet are 0\.50 m over the model's 'g'/);
  assert.equal(at(tufts(0), ", stand: true").r.lines.length, 0);
});

test("mesh sprites going along at(t), their ghosts back in time, fainter; an emitter's particles as sprites", () => {
  // a white dot 0.5 m up, 4 m ahead, going right 2 m a second: at t = 500 in the middle (col 20, row 14)
  const at = (sp: string, t = 500) => loadSource(PAL + STAGE + `sprite("_dot", { w: 1, h: 1, pivot: "bottom" }, px(0, 0, "w"))
const F = model(); F.face("f", [-9, 1.5, 0], [9, 1.5, 0], [9, 60, 0], [-9, 60, 0])
const E = emitter({ at: [0, 0], burst: 6, from: 0, life: [900, 900], speed: [1, 1], angle: -90, spread: 0, seed: 2 })
scene("a", { w: 40, h: 40, frames: 10, fps: 10 }, (c) => c.mesh(V, F.faces, { f: { ramp: "k" } }, { sprites: ${sp} }))`, "t.px.js").image("a", 0, t);
  const red = (img: { get(x: number, y: number): number }, x: number, y: number) => img.get(x, y) >>> 24;
  const go = at('[{ name: "_dot", at: (t) => [-1 + t / 500, 4, 0.5], ghosts: [2, 250, 0.4] }]');
  assert.equal(red(go, 20, 14), 255, "where at(t) puts it now");
  assert.ok(red(go, 15, 14) > red(go, 10, 14) && red(go, 10, 14) > red(go, 30, 14) && red(go, 15, 14) < 255, "250 ms back fainter, 500 ms back fainter still");
  assert.equal(red(at('[{ name: "_dot", at: (t) => (t < 400 ? null : [0, 4, 0.5]) }]', 300), 20, 14), red(go, 30, 14), "none where at(t) gives none");
  assert.equal(red(at('E.sprites(c.t, { name: "_dot", at: [0, 4, 0.5] })'), 20, 9), 255, "the particles 0.5 m higher after 0.5 s at 1 m/s");
  assert.match(failure(PAL + STAGE + 'const E = emitter({ burst: 1 })\nscene("a", { w: 9, h: 9 }, (c) => c.mesh(V, [], {}, { sprites: E.sprites(c.t, { at: [0, 4] }) }))', "a").message, /sprites\(t, \{ name/);
  assert.match(failure(PAL + STAGE + 'scene("a", { w: 9, h: 9 }, (c) => c.mesh(V, [], {}, { sprites: [{ name: "s", at: [0, 4], ghosts: [2] }] }))', "a").message, /ghosts \[2\]: \[n/);
});

test("a face's normal from its first corners that turn: a plan starting midway along a straight edge", () => {
  // a level quad from the middle of its near edge: the first three corners lie in a line
  const mid = faceNormal([[0.5, 0, 0], [1, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [0, 0, 0]]);
  assert.deepEqual(mid.map((v) => Math.abs(v)), [0, 0, 1]);
  assert.deepEqual(faceNormal([[0, 0, 0], [2, 0, 0], [2, 1, 0]]), [0, 0, 1]);
});

test("sprites3d: depth occlusion, world-light inheritance, unlit sprites & check lit-side suppression", async () => {
  const { checkProject } = await import("../src/node/check.ts");
  // Dark scene lighting so lit sprites visibly darken while unlit / emit-keep sprites preserve full RGB.
  const src = (extra: string) => PAL + `ramps("kgw")
const V = { w: 40, horizon: 10, eye: 1, focal: 40 }
sprite("_white", "w")
sprite("card", { w: 8, h: 12, pivot: "bottom" }, rect(0, 0, 8, 12, "w"), rect(0, 0, 3, 12, "k"), rect(5, 0, 3, 12, "w"))
sprite("flame_card", { w: 8, h: 12, pivot: "bottom" }, rect(0, 0, 8, 12, "r"), rect(0, 0, 3, 12, "k"), rect(5, 0, 3, 12, "w"), effect("emit", { keep: true }))
const F = model()
F.face("g", [-5, 1.5, 0], [5, 1.5, 0], [5, 20, 0], [-5, 20, 0])
F.box("wall", [-1, 3, 0], [1, 3.2, 0.5])
scene("a", { w: 40, h: 40 },
  (c) => c.mesh(V, F.faces, { g: { tex: "_white" }, wall: { ramp: "kgw" } }, { light: [-1, 0, 0.8], sun: { color: "w", strength: 0.4 }, sky: { color: "w", strength: 0.1 } }),
  ${extra})`;
  // 1. Depth occlusion behind the wall + world-light inheritance vs unlit: true
  const lit = loadSource(src(`sprites3d(V, [{ name: "card", at: [0, 4], shadow: 0 }])`), "t.px.js").image("a");
  const unlit = loadSource(src(`sprites3d(V, [{ name: "card", at: [0, 4], shadow: 0 }], { unlit: true })`), "t.px.js").image("a");
  // Row 12 is above the wall top (row 16.25); col 22 is the white side of card
  assert.ok((lit.get(22, 12) >>> 24) < 190, `lit sprite inherits dark scene lighting (${lit.get(22, 12) >>> 24})`);
  assert.equal(unlit.get(22, 12) >>> 24, 255, "unlit: true keeps exact full brightness");
  // Row 18 is below the wall top -> card occluded by wall in both
  assert.notEqual(unlit.get(22, 18) >>> 24, 255, "depth-occluded behind wall");
  // 2. pxl check warns on lit card (shaded opposite to left light), but NOT on unlit: true, blend: "add", or emit-keep sprite
  const warnLit = checkProject(loadSource(src(`sprites3d(V, [{ name: "card", at: [0, 4], shadow: 0 }])`), "t.px.js", { checksOnly: true }));
  assert.ok(warnLit.lines.some((l) => /lit from/.test(l)), `lit card with flipped shading warns: ${warnLit.lines}`);
  for (const okCall of [
    `sprites3d(V, [{ name: "card", at: [0, 4], shadow: 0, unlit: true }])`,
    `sprites3d(V, [{ name: "card", at: [0, 4], shadow: 0 }], { unlit: true })`,
    `sprites3d(V, [{ name: "card", at: [0, 4], blend: "add" }])`,
    `sprites3d(V, [{ name: "flame_card", at: [0, 4], shadow: 0 }])`,
  ]) {
    const r = checkProject(loadSource(src(okCall), "t.px.js", { checksOnly: true }));
    assert.equal(r.lines.filter((l) => /lit from/.test(l)).length, 0, `${okCall} should not warn on lit side: ${r.lines}`);
  }
  // 3. Flat-floor SunMap skip + block > 1 textured fast-path produces exact pixels matching shadows: false and clipped (non-raw) rendering
  const flat = (extraOpts: string, clip = false) => loadSource(PAL + `ramps("kgw")
const V = { w: 36, horizon: 8, eye: 1, focal: 36 }
sprite("_t", "wk\\nkw")
const G = model(); G.face("f", [-6, 1.5, 0], [6, 1.5, 0], [6, 20, 0], [-6, 20, 0])
scene("a", { w: 36, h: 36 }, (c) => { const draw = () => c.mesh(V, G.faces, { f: { tex: "_t", texel: 0.5, block: 3 } }, { light: [-0.5, -0.3, 0.8], sun: "w", sky: { color: "w", strength: 0.2 }${extraOpts} }); ${clip ? "c.clip([0, 0, 36, 36], draw)" : "draw()"} })`, "t.px.js").image("a");
  assert.equal(flat("").hash(), flat(", shadows: false").hash(), "flat floor with shadows enabled matches shadows: false");
  assert.equal(flat("").hash(), flat("", true).hash(), "block > 1 fast raw shading cache matches non-raw path bit-for-bit");
});
