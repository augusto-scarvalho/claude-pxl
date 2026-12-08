import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { Img } from "../src/core/image.ts";
import { TRANSPARENT, pack } from "../src/core/color.ts";
import { Palette } from "../src/core/palette.ts";
import { decodePng, encodePng } from "../src/node/png.ts";
import { encodeGif, medianCut } from "../src/node/gif.ts";
import { decodeGif } from "../src/node/gifread.ts";
import { main } from "../src/node/cli.ts";
import { loadProject, loadSource } from "../src/node/load.ts";
import { latticeHash } from "../src/core/util.ts";
import { writeOutputs, writePng } from "../src/node/output.ts";
import { serve } from "../src/node/server.ts";
import { checkProject } from "../src/node/check.ts";
import { kept } from "../src/core/surface.ts";
import { artFiles, revTree } from "../scripts/vs.ts";

function chunks(buf: Buffer): { type: string; data: Buffer; crcOk: boolean }[] {
  const out = [];
  let o = 8;
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString("ascii", o + 4, o + 8);
    const data = buf.subarray(o + 8, o + 8 + len);
    out.push({ type, data, crcOk: (crc32(buf.subarray(o + 4, o + 8 + len)) >>> 0) === buf.readUInt32BE(o + 8 + len) });
    o += 12 + len;
  }
  return out;
}

test("png: indexed with transparency, valid CRCs, inflatable", () => {
  const img = new Img(2, 2);
  img.set(0, 0, pack(255, 0, 0));
  img.set(1, 1, pack(0, 0, 255, 128));
  const c = chunks(encodePng(img));
  assert.deepEqual(c.map((x) => x.type), ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
  assert.ok(c.every((x) => x.crcOk));
  assert.equal(inflateSync(c[3].data).length, 2 * 3);
});

test("png: RGBA when more than 256 colors", () => {
  const img = new Img(20, 20);
  for (let i = 0; i < 400; i++) img.data[i] = pack(i % 256, Math.floor(i / 256), 7);
  const c = chunks(encodePng(img));
  assert.equal(c[0].data[9], 6);
  assert.equal(inflateSync(c.find((x) => x.type === "IDAT")!.data).length, 20 * (20 * 4 + 1));
});

test("png: runs of one color, some clear, some across rows, round-trip indexed and RGBA", () => {
  for (const n of [200, 1000]) {
    const img = new Img(60, 40);
    for (let i = 0; i < img.data.length; i++) { const r = (i >> 3) % n; img.data[i] = r % 7 === 0 ? TRANSPARENT : pack(r & 255, (r * 5) & 255, r >> 2, r % 3 ? 255 : 90); }
    const c = chunks(encodePng(img));
    assert.equal(c[0].data[9], n === 200 ? 3 : 6);
    assert.deepEqual([...decodePng(encodePng(img)).data], [...img.data]);
  }
});

test("png: two colors at every other pixel between runs (a preview's checker at 1x) round-trip indexed", () => {
  const img = new Img(60, 40);
  for (let i = 0; i < img.data.length; i++) img.data[i] = i & 1 ? ((i >> 6) & 1 ? pack(228, 228, 228) : pack(200, 200, 200)) : pack((i >> 3) % 200, 9, 9);
  assert.equal(chunks(encodePng(img))[0].data[9], 3);
  assert.deepEqual([...decodePng(encodePng(img)).data], [...img.data]);
});

/** A PNG from raw (unfiltered) rows, each row filtered with `filter(row)`, as other encoders write them. */
function rawPng(w: number, h: number, type: number, depth: number, rows: number[][], filter: (y: number) => number, extra: [string, number[]][] = []): Buffer {
  const chunk = (t: string, d: Buffer) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(d.length); head.write(t, 4, "ascii");
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), d])) >>> 0);
    return Buffer.concat([head, d, crc]);
  };
  const bpp = Math.max(1, ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type] * depth >> 3);
  let prev = new Array(rows[0].length).fill(0);
  const body = rows.flatMap((row, y) => {
    const f = filter(y);
    const out = row.map((v, i) => {
      const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      return (v - pred) & 255;
    });
    prev = row;
    return [f, ...out];
  });
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    ...extra.map(([t, d]) => chunk(t, Buffer.from(d))), chunk("IDAT", deflateSync(Buffer.from(body))), chunk("IEND", Buffer.alloc(0))]);
}

test("png decode: round-trips the encoder (indexed + RGBA), all filters, gray / 16-bit / tRNS", () => {
  const small = new Img(3, 2);
  small.data.set([pack(255, 0, 0), 0, pack(0, 0, 255, 128), pack(1, 2, 3), pack(255, 0, 0), 0]);
  assert.deepEqual([...decodePng(encodePng(small)).data], [...small.data]);
  const big = new Img(20, 20);
  for (let i = 0; i < 400; i++) big.data[i] = pack(i % 256, Math.floor(i / 256), 7);
  assert.deepEqual([...decodePng(encodePng(big)).data], [...big.data]);
  // RGB 8-bit, 3x5, one row per filter type; tRNS makes (9, 9, 9) transparent.
  const rows = [0, 1, 2, 3, 4].map((y) => [10 * y, 200, 9, 30 + y, 40, 50, 9, 9, 9].map((v, i) => (i < 3 && y === 2 ? 9 : v)));
  const rgb = decodePng(rawPng(3, 5, 2, 8, rows, (y) => y, [["tRNS", [0, 9, 0, 9, 0, 9]]]));
  assert.equal(rgb.data[0], pack(0, 200, 9));
  assert.equal(rgb.data[3 * 3 + 1], pack(33, 40, 50));
  assert.equal(rgb.data[2 * 3], 0, "the tRNS color is transparent");
  assert.equal(rgb.data[4 * 3 + 2], 0);
  // 2-bit gray: 0..3 -> 0, 85, 170, 255
  assert.deepEqual([...decodePng(rawPng(4, 1, 0, 2, [[0b00011011]], () => 0)).data], [0, 85, 170, 255].map((v) => pack(v, v, v)));
  // 16-bit RGBA keeps the high bytes
  assert.equal(decodePng(rawPng(1, 1, 6, 16, [[0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xff, 0xff]], () => 4)).data[0], pack(0x12, 0x56, 0x9a));
  // indexed 4-bit with a palette
  assert.deepEqual([...decodePng(rawPng(2, 1, 3, 4, [[0x10]], () => 0, [["PLTE", [1, 2, 3, 4, 5, 6]]])).data], [pack(4, 5, 6), pack(1, 2, 3)]);
  assert.throws(() => decodePng(Buffer.from("nope, not a png")), /not a PNG/);
});

test("png assets: { png, area }, strip anims, palettize, a color key, use(\"x.png\"), errors", () => {
  const { dir, file } = tmpArt(`pal({ R: "#ff0000", B: "#0000ff" })
sprite("whole", { png: "sheet.png", outline: "0" })
sprite("part", { png: "sheet.png", area: [2, 0, 2, 1] })
anim("strip", { png: "sheet.png", frames: 2, fps: 10 })
sprite("snap", { png: "near.png", palettize: true })
sprite("keyed", { png: "sheet.png", key: "#00ff00", palettize: true })`);
  const sheet = new Img(4, 1);
  sheet.data.set([pack(255, 0, 0), pack(0, 255, 0), pack(0, 0, 255), 0]);
  writeFileSync(join(dir, "sheet.png"), encodePng(sheet));
  const near = new Img(2, 1);
  near.data.set([pack(250, 10, 5), pack(20, 0, 230)]);
  writeFileSync(join(dir, "near.png"), encodePng(near));
  const p = loadProject(file);
  assert.equal(p.image("whole").w, 6, "asset options apply (outline grows it)");
  assert.deepEqual([...p.image("part").data], [pack(0, 0, 255), 0]);
  assert.deepEqual(p.frames("strip").map((f) => [...f.img.data]), [[pack(255, 0, 0), pack(0, 255, 0)], [pack(0, 0, 255), 0]]);
  assert.deepEqual([...p.image("snap").data], [pack(255, 0, 0), pack(0, 0, 255)]);
  assert.deepEqual([...p.image("keyed").data], [pack(255, 0, 0), 0, pack(0, 0, 255), 0], "the key clear, before palettize");
  assert.ok(p.files.some((f) => f.endsWith("sheet.png")), "watched for live rebuilds");

  // use("x.png"): the image's colors, keyed in order of first appearance
  const u = tmpArt(`use("sheet.png")\nsprite("t", "210")`);
  writeFileSync(join(u.dir, "sheet.png"), encodePng(sheet));
  assert.deepEqual([...loadProject(u.file).image("t").data], [pack(0, 0, 255), pack(0, 255, 0), pack(255, 0, 0)]);

  const bad = (src: string, re: RegExp) => { const t = tmpArt(src); writeFileSync(join(t.dir, "s.png"), encodePng(sheet)); assert.throws(() => loadProject(t.file), re); };
  bad(`sprite("a", { png: "s.png", area: [3, 0, 2, 1] })`, /area must be \[x, y, w, h\] inside the 4x1 image/);
  bad(`sprite("a", { png: "missing.png" })`, /cannot read .*missing\.png/);
  bad(`sprite("a", { png: "s.png", key: "m" })`, /key is the "#rrggbb" read as clear/);
  bad(`sprite("b", "r"); sprite("a", { png: "s.png", base: "b" })`, /png and base both set the starting image/);
});

test("png shrink, pose from a JSON file, reference layers in previews only", () => {
  const { dir, file } = tmpArt(`pal({ R: "#ff0000", B: "#0000ff", k: "#000000", w: "#ffffff" })
sprite("small", { png: "big.png", shrink: 2 })
sprite("posed", { w: 4, h: 2 }, pose("pose.json", { scale: 0.5, color: "R", joint: "w", bones: [["a", "b"]] }))
sprite("guided", { w: 2, h: 1 }, "R", layer("guide", { ref: true }, ".B"))`);
  const big = new Img(4, 2);
  big.data.set([pack(255, 0, 0), pack(255, 0, 0), pack(0, 0, 255), 0, pack(255, 0, 0), pack(0, 0, 255), 0, 0]);
  writeFileSync(join(dir, "big.png"), encodePng(big));
  writeFileSync(join(dir, "pose.json"), JSON.stringify({ a: [0, 2, 0.9], b: [6, 2, 0.8] }));
  const p = loadProject(file);
  assert.deepEqual([...p.image("small").data], [pack(255, 0, 0), 0], "majority per 2x2 block; a quarter-filled block is empty");
  writeFileSync(join(dir, "same.px.js"), `sprite("same", { png: "big.png", shrink: 1 })`);
  assert.equal(loadProject(join(dir, "same.px.js")).image("same").w, 4, "shrink 1: as it is");
  assert.deepEqual([...p.image("posed").data].slice(4, 8), [pack(255, 255, 255), pack(255, 0, 0), pack(255, 0, 0), pack(255, 255, 255)]);
  assert.ok(p.files.some((f) => f.endsWith("pose.json")), "watched for live rebuilds");
  assert.deepEqual([...p.image("guided").data], [pack(255, 0, 0), 0], "the art leaves the reference layer out");
  const out = join(dir, "out");
  writeOutputs(p, out, { only: ["guided"], scale: 1 });
  assert.deepEqual([...decodePng(readFileSync(join(out, "sprites", "guided.png"))).data], [pack(255, 0, 0), 0]);
  assert.equal(decodePng(readFileSync(join(out, "_preview", "guided.png"))).data[1], pack(0, 0, 255), "the preview shows it");

  const bad = (src: string, re: RegExp) => { const t = tmpArt(src); writeFileSync(join(t.dir, "big.png"), encodePng(big)); assert.throws(() => loadProject(t.file), re); };
  bad(`sprite("a", { png: "big.png", shrink: 3 })`, /shrink must be a whole factor from 1 \(as it is\) to 2/);
  bad(`sprite("a", pose("missing.json"))`, /cannot read .*missing\.json/);
});

test("cli compare: the asset's rows against a reference PNG, shrunk and offset", async () => {
  const { dir, file } = tmpArt(`pal({ R: "#ff0000" })\nsprite("t", { w: 4, h: 1 }, "RRRR")`);
  const ref = new Img(4, 2);
  ref.data.set([0, pack(9, 9, 9), pack(9, 9, 9), 0, 0, pack(9, 9, 9), pack(9, 9, 9), 0]);
  writeFileSync(join(dir, "ref.png"), encodePng(ref));
  const lines: string[] = [], log = console.log;
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["compare", file, "t", join(dir, "ref.png"), "--shrink", "2", "--offset", "1,0"]), 0); } finally { console.log = log; }
  const text = lines.join("\n");
  assert.match(text, /^ {2}0 {2}1-2 +0-3 +\+1 +\+1$/m);
  assert.match(text, /wider on 1/);
  // against another asset of the file, or of another file: a head held to an approved one, row by row
  writeFileSync(join(dir, "b.px.js"), `pal({ R: "#ff0000" })\nsprite("u", "RR\\n.R")`);
  writeFileSync(file, `pal({ R: "#ff0000" })\nsprite("t", { w: 4, h: 1 }, "RRRR")\nsprite("_v", ".R")`);
  lines.length = 0;
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["compare", file, "t", "_v"]), 0); assert.equal(await main(["compare", file, "t", `${join(dir, "b.px.js")}:u`]), 0); } finally { console.log = log; }
  assert.match(lines[1], /^ {2}0 {2}1 +0-3 +\+1 +\+2$/m);
  assert.match(lines[3], /^ {2}0 {2}0-1 +0-3 +0 +\+2$/m);
});

function tmpArt(src: string): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), "pxl-"));
  const file = join(dir, "a.px.js");
  writeFileSync(file, src);
  return { dir, file };
}

test("cli build --profile names the slow function in the art file and the slowest asset", async () => {
  const { file } = tmpArt(`use("pico8")
function slow(n) { let s = 0; for (let i = 0; i < n; i++) s += Math.sin(i) * Math.cos(i); return s }
sprite("busy", { w: 4, h: 4 }, (c) => { if (slow(1e6) > -1e9) c.rect(0, 0, 4, 4, "8") })
sprite("quick", "7")`);
  const log = console.log;
  const lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["build", file, "--profile", "--no-preview"]), 0); } finally { console.log = log; }
  const out = lines.join("\n");
  assert.match(out, /profile: .* in all; slowest assets: busy/);
  assert.match(out, /^peak memory: [1-9]\d* MB, the most this process held/m);
  assert.match(out, /slow +a\.px\.js:2/);
  assert.doesNotMatch(out, /pure functions/);
});

test("cli build --profile names a traced field a plain closure keeps from being kept, not a pure one; without it no march is timed", async () => {
  const art = () => tmpArt(`pal({ k: "#101010", a: "#404040", b: "#808080", c: "#c0c0c0" })
ramps("kabc")
const R = 3, slow = (x, y, z) => { let s = 0; for (let i = 0; i < 300; i++) s += Math.sin(i) * 1e-12; return Math.hypot(x, y, z - R) - R + s }
const d = pure({ R, SALT: ${Math.random()} }, (x, y, z) => { let s = 0; for (let i = 0; i < 300; i++) s += Math.sin(i) * 1e-12; return Math.hypot(x, y, z - R) - R + s })
sprite("closure", { w: 48, h: 48 }, surface(sdf.field(slow, [-R, -R, 0], [R, R, 2 * R]).part("orb"), { ppm: 6 }))
sprite("pured", { w: 48, h: 48 }, surface(sdf.field(d, [-R, -R, 0], [R, R, 2 * R]), { ppm: 6 }))
const tone = (p, n) => { let s = 0; for (let i = 0; i < 2000; i++) s += Math.sin(i) * 1e-12; return n[2] + s > 0.5 ? "c" : undefined }
sprite("painted", { w: 48, h: 48 }, surface(sdf.field(d, [-R, -R, 0], [R, R, 2 * R]).paint(tone), { ppm: 6 }))
sprite("purely", { w: 48, h: 48 }, surface(sdf.field(d, [-R, -R, 0], [R, R, 2 * R]).paint(pure({}, tone)), { ppm: 6 }))`).file;
  // (surface.ts's hook, set by --profile alone and unset after)
  let left: unknown, sets = 0;
  Object.defineProperty(kept, "left", { configurable: true, enumerable: true, get: () => left, set: (v) => { sets++; left = v; } });
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["build", art(), "--no-preview"]), 0);
    assert.equal(sets, 0, "no hook without --profile");
    assert.equal(await main(["build", art(), "--profile", "--no-preview"]), 0);
  } finally { console.log = log; delete kept.left; }
  assert.deepEqual([sets, left], [2, undefined]);
  const out = lines.join("\n").split("traced again at every build")[1] ?? "";
  assert.match(out, /^, not kept: .*\n +[\d.]+ m?s +1 trace +closure\n +sdf\.field \(part orb\): a\.px\.js:3 \(x, y, z\) => \{ let s/);
  assert.match(out, /pxl help pure/);
  assert.doesNotMatch(out.split("painted again")[0], /pured|painted/);
  // (a pure field painted by a plain closure: its trace kept, its paint named; the same paint pure, not)
  const paint = out.split("painted again at every build")[1] ?? "";
  assert.match(paint, /^, its trace kept: .*\n +[\d.]+ m?s +1 trace +painted\n +a paint function: a\.px\.js:\d+ \(p, n\) => \{ let s/);
  assert.match(paint, /what it paints is kept on disk: pxl help pure/);
  assert.doesNotMatch(paint, /purely/);
  // (what making pure functions took, and the draws whose paint was under the store's floor: nothing of theirs kept)
  assert.match(lines.join("\n"), /\npure functions: \d+ made, \d+ given back made already \(the same source and data\), [\d.]+ s in all; their paint read back at 0 draws, 0\.0 s of painting saved; \d+ draws? painted under 10 ms, nothing of theirs kept/);
});

test("cli build writes sprites, previews, layered exports and sheets", async () => {
  const { dir, file } = tmpArt(`use("pico8")
sprite("dot", { outline: "0" }, "8")
sprite("lay", { w: 2, h: 1, layers: true }, layer("a", px(0, 0, "7")), layer("b", px(1, 0, "8")))
sprite("_part", "7")
sheet("all", ["*"], { pad: 1 })`);
  const log = console.log;
  const lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["build", file]), 0); } finally { console.log = log; }
  for (const p of ["sprites/dot.png", "sprites/lay.png", "sprites/lay/a.png", "sprites/lay/b.png", "_preview/dot.png", "all.png", "all.json"])
    assert.ok(existsSync(join(dir, "out", p)), p);
  assert.ok(!existsSync(join(dir, "out", "sprites", "_part.png")));
  const json = JSON.parse(readFileSync(join(dir, "out", "all.json"), "utf8"));
  assert.deepEqual(Object.keys(json.frames), ["dot", "lay"]);
  assert.deepEqual(json.frames.dot.frame, { x: 0, y: 0, w: 3, h: 3 });
  assert.ok(lines.some((l) => l.startsWith("sprite dot 3x3")));
});

test("include keeps each file's palette to itself", () => {
  const { dir, file } = tmpArt(`pal({ q: "#00ff00" })\ninclude("lib.px.js")\nsprite("b", "q")\nsprite("c", "z")`);
  writeFileSync(join(dir, "lib.px.js"), `use("sweetie16")\npal({ z: "#ff0000" })\nsprite("a", "z")`);
  const p = loadProject(file);
  assert.equal(p.image("a").data[0], pack(255, 0, 0));
  assert.equal(p.image("b").data[0], pack(0, 255, 0));
  // the error names the file whose palette has the key, and the option that shares it
  assert.throws(() => p.image("c"), /unknown color key 'z' .*'z' is in the palette of lib\.px\.js, included at a\.px\.js:2:1 without \{ palette: true \}.*include\("lib\.px\.js", \{ palette: true \}\)/);
  writeFileSync(file, `include("lib.px.js")\nramps("zq")`);
  assert.throws(() => loadProject(file), /ramp "zq" uses unknown key 'z'.*in the palette of lib\.px\.js/);
});

test("include { as }: an included file's names go under it, its own drawing finds its own first; two files of the same names side by side", () => {
  const { dir, file } = tmpArt(`use("pico8")
include("a/kit.px.js", { as: "a" })
include("b/kit.px.js", { as: "b" })
sprite("lamp", "7")
scene("all", { w: 9, h: 1 }, stamp("a.lamp", 0, 0), stamp("b.lamp", 3, 0), stamp("lamp", 6, 0), stamp("a.rocks", 7, 0))
sheet("kits", ["a.*", "b.lamp"])`);
  const kit = (key: string) => `use("pico8")\nsprite("_dot", "${key}")\nsprite("lamp", { w: 2, h: 1 }, stamp("_dot", 0, 0), (c) => c.stamp("_dot", 1, 0))\nsprite("rock1", "${key}")\ngroup("rocks", ["rock*"])\nsheet("own", ["lamp"])\nfont("tiny", "_dot", { chars: "A", w: 1, h: 1 })\nsprite("word", { w: 1, h: 1 }, text(0, 0, "A", "${key}", { font: "tiny" }))`;
  for (const [d, key] of [["a", "8"], ["b", "b"]]) { mkdirSync(join(dir, d)); writeFileSync(join(dir, d, "kit.px.js"), kit(key)); }
  const p = loadProject(file), c = (k: string) => Palette.builtin("pico8").resolve(k);
  assert.deepEqual([...p.image("all").data], [c("8"), c("8"), 0, c("b"), c("b"), 0, c("7"), c("8"), 0]);
  assert.deepEqual([p.image("b.word").data[0], [...p.groups.get("a.rocks")!.members], p.sheets.map((s) => s.name)], [c("b"), ["rock*"], ["a.own", "b.own", "kits"]]);
  assert.deepEqual(p.sheetNames(p.sheets[0]), ["a.lamp"]);
  assert.deepEqual(p.sheetNames(p.sheets[2]), ["a.lamp", "a.rock1", "a.word", "b.lamp"], "a part (a._dot) isn't exported");
  // pxl list: each kit.px.js its own, by its path from the main file's folder; locations say it too
  assert.equal(p.assets.get("b.lamp")!.loc, "b/kit.px.js:3:1");
  assert.equal(p.fileOf("b/kit.px.js:3:1"), join(dir, "b", "kit.px.js"));
  assert.throws(() => loadProject(tmpArt(`include("x.px.js", { as: "a.b" })`).file), /as is the name its assets go under/);
});

test("include { as }: own() gives a kit's names in full for its constants; a swap on another file's base reads its keys in the base's palette", () => {
  // R is green here and blue in the kit; G only the kit has
  const main = (as: string) => `pal({ R: "#00ff00" })
include("kit.px.js"${as})
sprite("red", { base: "${as ? "ui." : ""}lamp", swap: { R: "#ff0000", G: "R" } })
sprite("green", { base: "${as ? "ui." : ""}lamp", swap: roleSwap({ body: "RG" }, { body: "RR" }) })
scene("box", { w: 1, h: 1 }, (c) => c.stamp(BOX.panel, 0, 0))`;
  const { dir, file } = tmpArt(main(`, { as: "ui" }`));
  writeFileSync(join(dir, "kit.px.js"), `pal({ R: "#0000ff", G: "#888888" })\nsprite("_panel", "G")\nsprite("lamp", "RG")\nconst BOX = { panel: own("_panel") }`);
  for (const src of [main(`, { as: "ui" }`), main("")]) {
    writeFileSync(file, src);
    const p = loadProject(file);
    assert.deepEqual([...p.image("red").data], [pack(255, 0, 0), pack(0, 255, 0)], "the kit's blue red, its grey the includer's green");
    assert.deepEqual([...p.image("green").data], [pack(0, 255, 0), pack(0, 255, 0)], "a roleSwap's R to R: the kit's blue to the includer's green");
    assert.equal(p.image("box").data[0], pack(136, 136, 136), "BOX.panel is ui._panel under as, _panel without");
  }
  // a key the base's file doesn't have (q is the includer's, after the include) says where it was read
  writeFileSync(file, `include("kit.px.js", { as: "ui" })\npal({ q: "#00ff00" })\nsprite("x", { base: "ui.lamp", swap: { q: "#ff0000" } })`);
  assert.throws(() => loadProject(file).image("x"), /swap on 'ui\.lamp' \(its keys read in the palette of the file that defines it\): unknown color key 'q'/);
});

test("a layer's swap recolors all it draws (a stamp, a tilemap, a scroll strip, a function); a stamp's swap on an included entry reads its keys in the entry's palette", () => {
  // R is green here and blue in the kit; G only the kit has
  const { dir, file } = tmpArt(`pal({ R: "#00ff00", k: "#000000" })
include("kit.px.js", { as: "ui" })
const NIGHT = { "#0000ff": "#000080", "#888888": "#444444", R: "#ffffff" }
scene("stamped", { w: 2, h: 1 }, stamp("ui.lamp", 0, 0, { swap: { R: "#ff0000", G: "R" } }))
scene("night", { w: 2, h: 4, bg: "k" }, layer("n", { swap: NIGHT }, stamp("ui.lamp", 0, 0), tilemap("ab", { map: { a: "ui.dot", b: "ui.lamp" }, size: 1, y: 1 }), scroll("ui.strip", 2, 0), px(0, 3, "R"), (c) => c.px(1, 3, "#0000ff")))`);
  writeFileSync(join(dir, "kit.px.js"), `pal({ R: "#0000ff", G: "#888888" })\nsprite("lamp", "RG")\nsprite("dot", "G")\nsprite("strip", { w: 2, h: 1, wrap: "x" }, "GR")`);
  const p = loadProject(file), navy = pack(0, 0, 128), grey = pack(68, 68, 68);
  assert.deepEqual([...p.image("stamped").data], [pack(255, 0, 0), pack(0, 255, 0)], "the kit's R (blue) to red, its G to the includer's R (green)");
  assert.deepEqual([...p.image("night").data], [navy, grey, grey, navy, grey, navy, pack(255, 255, 255), navy],
    "the stamp, the tilemap, the strip and the function: the kit's colors by hex, the scene's R by its key");
  assert.throws(() => loadProject(tmpArt(`pal({ k: "#000000" })\nscene("s", { w: 1, h: 1 }, layer("a", { swap: "dusk" }, px(0, 0, "k")))`).file).image("s"), /layer 'a': swap is a palette map/);
});

test("use() reads palette files next to the art file: .hex, .gpl, .pal, .txt", () => {
  const files: Record<string, string> = {
    "a.hex": "ff0000\n00ff00\n",
    "a.gpl": "GIMP Palette\nName: t\nColumns: 2\n#\n255   0   0\tred\n  0 255   0\tgreen\n",
    "a.pal": "JASC-PAL\n0100\n2\n255 0 0\n0 255 0\n",
    "a.txt": "; paint.net\nFFFF0000\nFF00FF00\n",
  };
  for (const [name, text] of Object.entries(files)) {
    const { dir, file } = tmpArt(`use("${name}")\nsprite("t", "01")`);
    writeFileSync(join(dir, name), text);
    const p = loadProject(file);
    assert.deepEqual([...p.image("t").data], [pack(255, 0, 0), pack(0, 255, 0)], name);
    assert.ok(p.files.some((f) => f.endsWith(name)), "watched for live rebuilds");
  }
  const { file } = tmpArt(`use("missing.hex")`);
  assert.throws(() => loadProject(file), /cannot read .*missing\.hex/);
});

test("palette files name keys next to their colors: '1a1626 k ink', .gpl names", () => {
  const cases: Record<string, string> = {
    "k.hex": "ff0000 r  red, the rest is a comment\n00ff00\n0000ff b\n",
    "k.gpl": "GIMP Palette\nName: t\n255 0 0\tr\n0 255 0\tGreen\n0 0 255\tb\n",
  };
  for (const [name, text] of Object.entries(cases)) {
    const { dir, file } = tmpArt(`use("${name}")\npal({ g: 1 })\nsprite("t", "rgb")`);
    writeFileSync(join(dir, name), text);
    const p = loadProject(file);
    assert.deepEqual([...p.image("t").data], [pack(255, 0, 0), pack(0, 255, 0), pack(0, 0, 255)], name);
    assert.deepEqual([...p.assets.get("t")!.pal.keys.keys()].sort(), ["b", "g", "r"], "named files have only the named keys (+ pal)");
  }
  const { dir, file } = tmpArt(`use("d.hex")`);
  writeFileSync(join(dir, "d.hex"), "ff0000 r\n00ff00 r\n");
  assert.throws(() => loadProject(file), /d\.hex line 2: key 'r' is already used/);
});

test("include: a top-level name declared in two files says that included files share one scope", () => {
  const { dir, file } = tmpArt(`const SIZE = 1\ninclude("lib.px.js")`);
  writeFileSync(join(dir, "lib.px.js"), `const SIZE = 2`);
  assert.throws(() => loadProject(file), /lib\.px\.js: Identifier 'SIZE' has already been declared\. Included files share one scope/);
  // the includer's name, declared after the include (still uninitialized when the included file runs)
  writeFileSync(file, `include("lib.px.js")\nconst SIZE = 1`);
  assert.throws(() => loadProject(file), /Included files share one scope/);
  // a name declared twice inside one function of the included file is that file's own error, with its line
  writeFileSync(join(dir, "lib.px.js"), `const f = () => {\n  const top = 1\n  const top = 2\n}`);
  assert.throws(() => loadProject(file), (e) => /lib\.px\.js:3/.test(String(e)) && !/share one scope/.test(String(e)));
});

test("include: one file reached by two include paths under the same names runs once; under others, the error names both paths", () => {
  // the side kit's case: a scene includes a kit and another file that includes it too
  const { dir, file } = tmpArt(`include("kit.px.js", { as: "kit" })\ninclude("other.px.js")\nsprite("mine", { base: "kit.dot" })`);
  writeFileSync(join(dir, "kit.px.js"), `const kit = {}\nsprite("dot", "r")\n`);
  writeFileSync(join(dir, "other.px.js"), `include("kit.px.js", { as: "kit" })\nsprite("theirs", { base: "kit.dot" })\n`);
  assert.deepEqual([...loadProject(file).assets.keys()].sort(), ["kit.dot", "mine", "theirs"]);
  // other names (another `as`): both can't hold, and the error says the two paths that reach it
  writeFileSync(join(dir, "other.px.js"), `include("kit.px.js", { as: "k2" })\n`);
  assert.throws(() => loadProject(file), /kit\.px\.js: Identifier 'kit' has already been declared: the file is reached by two include paths, a\.px\.js -> kit\.px\.js \(as "kit"\) and a\.px\.js -> other\.px\.js -> kit\.px\.js \(as "k2"\)/);
  // a kit that sets no palette draws in its includer's: under another palette it runs again (and says so), never once
  // in the first one's colors
  writeFileSync(join(dir, "other.px.js"), `pal({ r: "#0000ff" })\ninclude("kit.px.js", { as: "kit" })\n`);
  assert.throws(() => loadProject(file), /reached by two include paths/);
  writeFileSync(join(dir, "kit.px.js"), `pal({ r: "#00ff00" })\nconst kit = {}\nsprite("dot", "r")\n`);
  assert.deepEqual([...loadProject(file).assets.keys()].sort(), ["kit.dot", "mine"]);
});

test("include { palette: true } shares the included palette", () => {
  const { dir, file } = tmpArt(`include("pal.px.js", { palette: true })\nsprite("b", "z")`);
  writeFileSync(join(dir, "pal.px.js"), `pal({ z: "#ff0000" })`);
  assert.equal(loadProject(file).image("b").data[0], pack(255, 0, 0));
});

test('include { palette: "mine" }: its assets in your colors where you set the key (before or after it), its own elsewhere', () => {
  const src = `pal({ p: "#00ff00" })\ninclude("v3.px.js", { palette: "mine", as: "v3" })\npal({ q: "#0000ff" })\n`, { dir, file } = tmpArt(src);
  writeFileSync(join(dir, "v3.px.js"), `pal({ p: "#ff0000", q: "#ff0000", z: "#ff0000" })\nsprite("part", "pqz")`);
  const p = loadProject(file);
  assert.deepEqual([...p.image("v3.part").data], [pack(0, 255, 0), pack(0, 0, 255), pack(255, 0, 0)]);
  assert.match(checkProject(p).notes.join("\n"), /include 'v3\.px\.js' \(palette: "mine"\) › LOOK: its keys z keep its colors/);
  writeFileSync(file, src + `sprite("x", "z")`);
  assert.throws(() => loadProject(file).image("x"), /unknown color key 'z'/, "your grids don't gain its keys");
});

test("cli steps: the painting log, --at follows one pixel, --sheet writes thumbnails", async () => {
  const { dir, file } = tmpArt(`use("pico8")\nsprite("t", { w: 3, h: 1, outline: "0" },\n  rect(0, 0, 3, 1, "8"), px(1, 0, "7"), px(9, 9, "7"))`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["steps", file, "t", "--sheet"]), 0);
    assert.equal(await main(["steps", file, "t", "--at", "2,1"]), 0);
  } finally { console.log = log; }
  const out = lines.join("\n");
  assert.match(out, /t: 4 steps \(sprite 5x3\)/);
  assert.match(out, /1  rect\(0, 0, 3, 1, "8"\).*a\.px\.js:3:3 +3px at 0,0 3x1 \(canvas 3x1\)/);
  assert.match(out, /3  px\(9, 9, "7"\).*no change/, "an op that paints nothing says so");
  assert.match(out, /4  outline 0.*canvas resized to 5x3/);
  // final (2, 1) is (1, 0) before the outline: painted 8, then 7
  const at = lines.slice(lines.findIndex((l) => l.startsWith("t pixel (2, 1)")) + 1);
  assert.deepEqual(at.map((l) => l.trim().split(/\s+/)[0] + " " + l.trim().split(" ").pop()), ["1 8", "2 7"]);
  assert.ok(existsSync(join(dir, "out", "_preview", "t_steps.png")));
});

test("tilemaps export to Tiled: redrawing the .tmj the way Tiled does gives back the layer", () => {
  // 2x2 cells of 2x2; the "t" tile is 2x3, taller than its cell (Tiled bottom-aligns it).
  const { dir, file } = tmpArt(`use("pico8")
sprite("a", { w: 2, h: 2 }, rect(0, 0, 2, 2, "8"))
sprite("b", { w: 2, h: 2 }, rect(0, 0, 2, 2, "b"), px(0, 0, "7"))
sprite("t", { w: 2, h: 3 }, rect(0, 0, 2, 3, "c"))
scene("s", { w: 8, h: 8, layers: true }, layer("ground", tilemap("ab\\nba", { size: 2, x: 1, y: 1, map: { a: "a", b: "b" } })),
  layer("tall", tilemap("t.\\n.t", { w: 2, h: 2, x: 4, y: 2, map: { t: "t" } })))`);
  const p = loadProject(file);
  writeOutputs(p, join(dir, "out"), { preview: false });
  const tmj = JSON.parse(readFileSync(join(dir, "out", "scenes", "s.tmj"), "utf8"));
  assert.equal(tmj.orientation, "orthogonal");
  assert.deepEqual(tmj.layers.map((l: { name: string }) => l.name), ["ground", "tall"]);
  assert.equal(tmj.tilesets[0].tilecount, 2, "a and b, each once");
  for (const [li, layer] of tmj.layers.entries()) {
    const ts = [...tmj.tilesets].reverse().find((t: { firstgid: number }) => t.firstgid <= Math.max(...layer.data));
    const sheet = decodePng(readFileSync(join(dir, "out", "scenes", ts.image)));
    const redrawn = new Img(8, 8);
    layer.data.forEach((gid: number, k: number) => {
      if (!gid) return;
      const id = gid - ts.firstgid, sx = (id % ts.columns) * ts.tilewidth, sy = Math.floor(id / ts.columns) * ts.tileheight;
      // Tiled: tile bottom on the cell bottom, then the tileset's tileoffset.
      const x = layer.offsetx + (k % layer.width) * tmj.tilewidth + (ts.tileoffset?.x ?? 0);
      const y = layer.offsety + (Math.floor(k / layer.width) + 1) * tmj.tileheight - ts.tileheight + (ts.tileoffset?.y ?? 0);
      for (let yy = 0; yy < ts.tileheight; yy++) for (let xx = 0; xx < ts.tilewidth; xx++) redrawn.set(x + xx, y + yy, sheet.get(sx + xx, sy + yy));
    });
    const drawn = decodePng(readFileSync(join(dir, "out", "scenes", "s", ["ground", "tall"][li] + ".png")));
    assert.deepEqual([...redrawn.data], [...drawn.data], `layer ${layer.name}`);
  }
});

const said = async (...argv: string[]) => {
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { await main(argv); } finally { console.log = log; }
  return lines.join("\n");
};

test("cli build of a whole file counts what it wrote; --list (or --only) gives a line each", async () => {
  const { file } = tmpArt(`use("pico8")\nfor (let i = 0; i < 13; i++) sprite("d" + i, "8")`);
  assert.match(await said("build", file), /^13 written: 13 sprites \(--list: one line each\)$/m);
  assert.match(await said("build", file, "--list"), /^sprite d12 1x1 @16x$/m);
  assert.match(await said("build", file, "--only", "d3"), /^sprite d3 1x1 @16x$/m);
});

test("cli build writes the file's own assets, sheets and scenes, not what it includes (--only names one, --all writes all; a stub writes its include's)", async () => {
  const { dir, file } = tmpArt(`use("pico8")\ninclude("kit.px.js", { as: "kit" })\nsprite("mine", "7")\nscene("s", { w: 4, h: 4 }, stamp("kit.lamp", 1, 1))\nsheet("both", ["mine", "kit.lamp"])`);
  writeFileSync(join(dir, "kit.px.js"), `use("pico8")\nsprite("lamp", "8")\nsprite("post", "9")\nsheet("kit_sheet", ["lamp", "post"])`);
  writeFileSync(join(dir, "stub.px.js"), `include("kit.px.js")`);
  const files = (out: string) => (readdirSync(out, { recursive: true }) as string[]).filter((f) => f.endsWith(".png") && !f.includes("_preview")).map((f) => f.split("\\").join("/")).sort();
  const run = async (f: string, out: string, ...flags: string[]) => { const s = await said("build", f, "--out", join(dir, out), ...flags); return { s, files: files(join(dir, out)) }; };
  const own = await run(file, "own");
  assert.deepEqual(own.files, ["both.png", "scenes/s.png", "sprites/mine.png"]);
  assert.match(own.s, /\(3 defined by its includes not written: --only names them, --all writes them\)/);
  assert.deepEqual((await run(file, "only", "--only", "kit.post")).files, ["sprites/kit.post.png"]);
  assert.deepEqual((await run(file, "all", "--all")).files, ["both.png", "kit.kit_sheet.png", "scenes/s.png", "sprites/kit.lamp.png", "sprites/kit.post.png", "sprites/mine.png"]);
  assert.deepEqual((await run(join(dir, "stub.px.js"), "stub")).files, ["kit_sheet.png", "sprites/lamp.png", "sprites/post.png"]);
});

test("cli ascii: a color a swap brought in prints as the key the swap gave it (else a free one), said under the grid", async () => {
  const { file } = tmpArt(`use("pico8")\nsprite("a", { w: 3, h: 1 }, px(0, 0, "8"), px(1, 0, "7"), px(2, 0, "c"))\nsprite("b", { base: "a", swap: { 8: "#123456", 7: "#abcdef" } })\nsprite("b_l", { base: "b", flip: "x" })`);
  const b = await said("ascii", file, "b");
  assert.match(b, /^ {2}0 87c$/m);
  assert.match(b, /^not in the palette \(a swap's\): 8 #123456, 7 #abcdef$/m);
  assert.match(await said("ascii", file, "b_l"), /^ {2}0 c78\n/m, "a flip of it reads its base's swap");
  assert.doesNotMatch(await said("ascii", file, "a"), /not in the palette|\?/);
});

test("cli shot of a sheet shows it as packed; of a group or a glob, its members in a row, each labelled", async () => {
  const { dir, file } = tmpArt(`use("pico8")\nfor (const d of ["n", "e", "s", "w"]) sprite("car_" + d, { w: 3, h: 4 }, rect(0, 0, 3, 4, "8"))\ngroup("car", ["car_n", "car_e", "car_s", "car_w"])\nsheet("cars", ["car"], { pad: 1, cols: 4 })`);
  const out = join(dir, "out"), png = (n: string) => decodePng(readFileSync(join(out, "_shot", n + ".png")));
  assert.match(await said("shot", file, "cars", "--out", out, "--scale", "1"), /cars: the sheet, 15x4, 4 entries/);
  assert.equal(png("cars").w, 15);
  assert.match(await said("shot", file, "car", "--out", out, "--scale", "1"), /car: 4 members, left to right/);
  const row = png("car");
  assert.deepEqual([row.w, row.h], [4 * 3 + 3 * 2, 4 + 7], "4 cells of 3 px, 2 apart; the art over a row for its label");
  assert.ok(row.data.slice(5 * row.w, 11 * row.w).some((c) => c === 0xd8d8e0ff), "the labels (N, E, S, W) drawn under the art");
  assert.match(await said("shot", file, "car_*", "--out", out), /car_\*: 4 members/);
});

test("cli shot: one call per look: the picture, what changed since the last shot, check's warnings", async () => {
  // a figure whose pivot is 3 px under its sole: it floats, and the shot says so
  const { dir, file } = tmpArt(`use("pico8")
sprite("man", { w: 3, h: 12, height: 1.8, pivot: [1.5, 12] }, rect(0, 0, 3, 9, "8"))
scene("s", { w: 30, h: 30, bg: "1", world: { scale: 5, ground: 26 } }, stamp("man", 10, 26))`);
  const first = await said("shot", file, "s");
  assert.ok(existsSync(join(dir, "out", "_shot", "s.png")));
  assert.doesNotMatch(first, /since the last shot/);
  assert.match(first, /^s › man @-, feet 11,22 › WARNING: its feet are 3 px above where it stands/m);
  assert.match(first, /^2 warnings; ran: feet on 1/m);
  // moved 2 px right: what changed is the old place and the new one; the same shot again: nothing
  writeFileSync(file, readFileSync(file, "utf8").replace('stamp("man", 10, 26)', 'stamp("man", 12, 26)'));
  assert.match(await said("shot", file, "s"), /^since the last shot: 36 px changed in 9,14 5x9$/m);
  assert.match(await said("shot", file, "s"), /^since the last shot: no change$/m);
  // another region is another shot: not compared
  assert.doesNotMatch(await said("shot", file, "s", "--at", "0,0,10,10"), /since the last shot/);
});

test("cli shot of several assets, one from another file: a row each, top down, and each one's warnings", async () => {
  const { dir, file } = tmpArt(`use("pico8")\nsprite("a", { w: 3, h: 2 }, rect(0, 0, 3, 2, "8"))`);
  const other = join(dir, "b.px.js");
  writeFileSync(other, `use("pico8")\nsprite("b", { w: 3, h: 2 }, rect(0, 0, 3, 2, "c"))`);
  const text = await said("shot", file, "a", `${other}:b`, "--scale", "1");
  assert.match(text, /rows, top down: a, .*b\.px\.js:b; 1x\)/);
  const png = decodePng(readFileSync(join(dir, "out", "_shot", "a+b.png")));
  assert.deepEqual([png.w, png.h], [3, 2 + 2 + 2], "two rows of 2 with a 2 px gap");
  assert.notEqual(png.data[0], png.data[4 * 3], "the second row is the other file's sprite");
  await assert.rejects(main(["shot", file, "a", `${other}:b`, "--vs", "HEAD"]).then((c) => { if (c) throw new Error("refused"); }), /refused/);
});

test("cli shot --vs a revision reads what the file includes as it was there too", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js"), part = join(dir, "part.px.js");
  writeFileSync(file, `use("pico8")
include("part.px.js")
sprite("a", { w: 2, h: 2 }, rect(0, 0, 2, 2, KEY))`);
  writeFileSync(part, `const KEY = "8"`);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
  git("init", "-q"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "a");
  writeFileSync(part, `const KEY = "c"`);
  assert.match(await said("shot", file, "a", "--vs", "HEAD", "--diff"), /^4 px changed in 0,0 2x2$/m);
});

test("cli shot --diff between two rows of one size: per frame what changed, unchanged frames in one; two sizes refused", async () => {
  const anim = (k: string) => `use("pico8")\nanim("a", { w: 3, h: 2, frames: 4, fps: 4 }, (c) => c.px(1, 1, c.frame === 2 ? "${k}" : "8"))\nsprite("b", { w: 3, h: 2 }, px(0, 0, "8"))`;
  const { dir, file } = tmpArt(anim("8")), other = join(dir, "b.px.js");
  writeFileSync(other, anim("c"));
  const text = await said("shot", file, "a", `${other}:a`, "--frames", "all", "--diff", "--scale", "1");
  assert.match(text, /below: what changed; 1x\)\n1 of 4 frames changed: frames 0-1: no change; frame 2: 1 px changed in 1,1 1x1; frame 3: no change$/m);
  assert.equal(decodePng(readFileSync(join(dir, "out", "_shot", "a+a.png"))).h, 3 * 2 + 2 * 2, "the two rows and the diff's");
  const err = console.error, errors: string[] = [];
  console.error = (s: string) => errors.push(s);
  try { assert.equal(await main(["shot", file, "a", "b", "--frames", "all", "--diff"]), 1); } finally { console.error = err; }
  assert.match(errors.join("\n"), /a is 18x2 and b 3x2: it compares two rows of one size/);
});

test("cli shot --frames N on an anim: the frame one loop on, drawn at its time (its code sees frame N); --diff of two frames, its seam", async () => {
  const { file } = tmpArt(`use("pico8")
anim("a", { w: 3, h: 2, frames: 4, fps: 4 }, (c) => c.px(1, 1, c.frame === 4 ? "c" : "8"))
anim("b", { w: 3, h: 2, frames: 4, fps: 4 }, (c) => c.px(1, 1, c.frame % 4 ? "c" : "8"))
anim("f", { w: 3, h: 2, fps: 4 }, frame(px(1, 1, "8")), frame(px(1, 1, "c")))`);
  assert.match(await said("shot", file, "f", "--frames", "1,3", "--diff", "--scale", "1"), /^frame 3 against frame 1: no change$/m, "frame() items one loop on");
  assert.match(await said("shot", file, "a", "--frames", "3,0,4", "--scale", "1"), /\(frames 3,0,4; 1x\)/);
  assert.match(await said("shot", file, "a", "--frames", "0,4", "--diff", "--scale", "1"), /^frame 4 against frame 0: 1 px changed in 1,1 1x1$/m);
  assert.match(await said("shot", file, "b", "--frames", "0,4", "--diff", "--scale", "1"), /^frame 4 against frame 0: no change$/m);
});

test("cli shot --boxes outlines each kind; frames past a clip's end or an anim played once are said; a row's own frame (clip.gif@2)", async () => {
  const { dir, file } = tmpArt(`use("pico8")
anim("a", { w: 4, h: 4, frames: 3, fps: 4, loop: false }, (c) => { c.rect(1, 1, 2 + (c.frame % 2), 2, "8"); c.setBox("hurt", 1, 1, 2, 2); if (c.frame === 1) c.setBox("hit", 2, 0, 4, 2) })`);
  const s = await said("shot", file, "a", "--frames", "0,1,5", "--boxes", "--scale", "1");
  assert.match(s, /^boxes: hurt blue, hit red; past the frame, clipped: hit \[2, 0, 4, 2\] on a frame 1$/m);
  assert.match(s, /^a: it has 3 frames \(0-2\), played once: 5 left out$/m);
  assert.equal(decodePng(readFileSync(join(dir, "out", "_shot", "a.png"))).get(1, 1), 0x3c78ffff, "frame 0's hurt box, blue");
  await said("build", file, "--no-preview");
  const gif = join(dir, "out", "anims", "a.gif");
  assert.match(await said("shot", gif, "--frames", "0,7", "--scale", "1"), /^a\.gif: GIF, frames 0, ms \d+; it has 3 frames \(0-2\): 7 left out$/m);
  assert.match(await said("shot", `${gif}@2`, `${file}:a@1`, "--scale", "1"), /\(frames 1; rows, top down: a\.gif@2, .*a\.px\.js:a@1; 1x\)/);
});

test("scripts/hashes.ts: an asset's frames a line each; --vs builds them with the last commit's pxl too and counts what differs", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js");
  writeFileSync(file, `use("pico8"); pal({ k: 0, r: 8 })
sprite("dot", { w: 4, h: 4 }, (c) => c.rect(1, 1, 2, 2, "r"))
anim("blink", { w: 4, h: 4, frames: 3, fps: 4 }, (c) => c.rect(c.frame, 0, 1, 1, "k"))`);
  const run = (...a: string[]) => execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/hashes.ts", ...a, file], { cwd: join(import.meta.dirname, ".."), encoding: "utf8" });
  assert.deepEqual(run("--frames").split("\n").map((l) => l.split(" ")[1]), ["dot", "blink", "blink@1", "blink@2", undefined]);
  assert.equal(run("--vs", "HEAD", "--all", "--frames", "2"), "3 the same, 0 differ (HEAD against the working tree)\n");
  // without --all, a file isn't built when all it reads and pxl's src are the same at the revision (so: when src/ has no change)
  assert.match(run("--vs", "HEAD", "--frames", "2"), /^(3 the same, 0 differ \(HEAD against the working tree\)|0 the same, 0 differ \(HEAD against the working tree\); 1 file not built: what it reads and pxl's src are the same at HEAD)\n$/);
  // --cache: the store as the environment has it, the same lines
  assert.equal(run("--cache", "--frames"), run("--frames"));
  // no files: every example and lib/ file, as the examples test lists them (a stub at an old path is its lib file's)
  const repo = join(import.meta.dirname, ".."), art = artFiles();
  assert.ok(art.includes("lib/nature/kit.px.js") && art.includes("examples/basics.px.js") && !art.some((f) => readFileSync(join(repo, f), "utf8").startsWith("// Moved to lib/")));
  // a frame that differs says where, and --png writes the two (a file in the repo's out/, another version of it in the revision's tree)
  const rel = `out/_hashes_${process.pid}.px.js`, mine = join(repo, rel), theirs = join(revTree("HEAD"), rel), pngs = join(dir, "png");
  for (const [f, src] of [[theirs, readFileSync(file, "utf8")], [mine, readFileSync(file, "utf8").replace("c.rect(1, 1, 2, 2", "c.rect(1, 1, 2, 1")]]) { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, src); }
  let said = "";
  try { execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/hashes.ts", "--vs", "HEAD", "--png", pngs, mine], { cwd: repo, encoding: "utf8" }); } catch (e) { said = (e as { stdout: string }).stdout; } finally { rmSync(mine); rmSync(theirs); }
  assert.match(said, new RegExp(`^${rel} dot: 2 px changed in 1,2 2x1\\n.*\\n1 the same, 1 differ \\(HEAD against the working tree\\)\\n$`));
  assert.deepEqual(readdirSync(pngs).sort(), [`_hashes_${process.pid}.dot@0_HEAD.png`, `_hashes_${process.pid}.dot@0_here.png`]);
  // --data: a frame's boxes (sockets, pivot, ms, data) hashed with its pixels, and a line that differs names them
  assert.match(run("--data"), /^\S+ dot \w+ data [0-9a-f]{8}$/m);
  for (const [f, w] of [[theirs, 1], [mine, 2]]) writeFileSync(f as string, `sprite("b", { w: 2, h: 2 }, (c) => c.setBox("hit", 0, 0, ${w}, 1))`);
  try { execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/hashes.ts", "--vs", "HEAD", "--data", mine], { cwd: repo, encoding: "utf8" }); } catch (e) { said = (e as { stdout: string }).stdout; } finally { rmSync(mine); rmSync(theirs); }
  assert.match(said, new RegExp(`^${rel} b: the same pixels; not the same: boxes$`, "m"));
});

test("scripts/pulse.ts and served.ts: a blob carried along keeps its normals, one that grows turns them; what the viewer sends", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js");
  writeFileSync(file, `use("pico8"); pal({ k: 0, r: 8 })
anim("moved", { w: 20, h: 12, frames: 2, fps: 4 }, (c) => c.ellipse(8 + c.frame, 6, 5, 4, "r"), bump("dome"))
anim("grown", { w: 20, h: 12, frames: 2, fps: 4 }, (c) => c.ellipse(9, 6, 5 + 3 * c.frame, 4, "r"), bump("dome"))`);
  const run = (script: string, ...a: string[]) => execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", `scripts/${script}`, file, ...a], { cwd: join(import.meta.dirname, ".."), encoding: "utf8" });
  const pulse = run("pulse.ts", "moved", "grown");
  assert.match(pulse, /^moved: .*\(shifts 1,0 -1,0\)\n  their normals turned by more than 10°: 0%/m);
  assert.match(pulse, /^grown: .*\n  their normals turned by more than 10°: [1-9]\d*%/m);
  assert.match(run("served.ts", "grown"), /grown 20x12, 2 painting steps, 2 frames inline as PNGs\n  select: [\d.]+ kB in \d+ ms;.*\n  the page holds [\d.]+ kB/);
});

test("cli shot of PNGs from anywhere, several regions: a row per image, a column per region", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), a = join(dir, "a.png"), b = join(dir, "b.png");
  const img = (c: number) => { const i = new Img(8, 6); i.fill(c); return i; };
  writePng(a, img(pack(255, 0, 0)));
  writePng(b, img(pack(0, 0, 255)));
  const text = await said("shot", a, b, "--at", "0,0,4,3", "--at", "4,3,2,2", "--scale", "1");
  assert.match(text, /rows, top down: a\.png, b\.png; columns: 0,0,4,3 \| 4,3,2,2; 1x\)/);
  const png = decodePng(readFileSync(join(dir, "out", "_shot", "a+b.png")));
  // two cells a row (4 wide, a gap of 2, then 2), two rows of 3 with a gap of 2
  assert.deepEqual([png.w, png.h], [4 + 2 + 2, 3 + 2 + 3]);
  assert.deepEqual([png.data[0], png.data[5 * 8]], [pack(255, 0, 0), pack(0, 0, 255)]);
});

test("cli shot --gif: animations side by side, each its own loop on one clock as long as the longest", async () => {
  const { dir, file } = tmpArt(`use("pico8")
anim("a", { w: 2, h: 2, frames: 2, fps: 10 }, (c) => c.rect(0, 0, 2, 2, c.phase < 0.5 ? "8" : "7"))
anim("b", { w: 2, h: 2, frames: 3, fps: 10 }, (c) => c.rect(0, 0, 2, 2, ["8", "7", "9"][Math.round(c.phase * 3)]))`);
  const text = await said("shot", file, "a", "b", "--gif", "--scale", "1");
  assert.match(text, /a\+b\.gif \([\d.]+ MB, 3 frames, a loop of 300 ms: 200, 300 ms each, the shorter starting over; across: a, b; 1x\)/);
  const g = decodeGif(readFileSync(join(dir, "out", "_shot", "a+b.gif")));
  assert.deepEqual([g.w, g.h, g.frames.map((f) => f.ms)], [2 + 2 + 2, 2, [100, 100, 100]]);
  // the third: a over again (red), b on its third (orange)
  assert.deepEqual([g.frames[2].img.get(0, 0), g.frames[2].img.get(4, 0)], [g.frames[0].img.get(0, 0), pack(255, 163, 0)]);
  // --every 2: b's frames 0 and 2 built, the first lasting until the second
  await said("shot", file, "b", "--gif", "--every", "2", "--scale", "1");
  assert.deepEqual(decodeGif(readFileSync(join(dir, "out", "_shot", "b.gif"))).frames.map((f) => f.ms), [200, 100]);
});

test("cli compare with a picture alone: each row's opaque extents and width", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), f = join(dir, "ref.png"), img = new Img(6, 4);
  for (const [x, y] of [[2, 0], [3, 0], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [1, 3], [4, 3]]) img.set(x, y, pack(9, 9, 9));
  writePng(f, img);
  const text = await said("compare", f), rows = text.split("\n").filter((l) => /^ +\d+  /.test(l)).map((l) => l.trim().split(/ {2,}/));
  assert.match(text, /ref\.png \(6x4\)/);
  assert.deepEqual(rows, [["0", "2-3", "2"], ["2", "0-5", "6"], ["3", "1 4", "4"]]);
  assert.match(text, /opaque from row 0 to 3: 4 rows/);
});

test("cli shot --ref: the asset's ref: true layers drawn over it (guide rows), as the previews have them", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js");
  writeFileSync(file, `pal({ r: "#ff0000", w: "#ffffff" })
sprite("a", { w: 2, h: 1 }, px(0, 0, "r"), layer("guide", { ref: true }, px(1, 0, "w")))
`);
  const at = async (...flags: string[]) => { await said("shot", file, "a", "--scale", "1", ...flags); return decodePng(readFileSync(join(dir, "out", "_shot", "a.png"))).data[1]; };
  assert.notEqual(await at(), pack(255, 255, 255));
  assert.equal(await at("--ref"), pack(255, 255, 255));
});

test("cli shot --grey: under the picture, the same in values only (each pixel's lightness as a grey)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), a = join(dir, "a.png"), img = new Img(2, 1);
  img.set(0, 0, pack(255, 255, 255)); img.set(1, 0, pack(0, 0, 255));
  writePng(a, img);
  assert.match(await said("shot", a, "--grey", "--scale", "1"), /a\.png/);
  const png = decodePng(readFileSync(join(dir, "out", "_shot", "a.png")));
  // the picture, a gap of 2, its values: white stays white, a pure blue is a dark grey (OKLab L 0.45)
  assert.deepEqual([png.w, png.h], [2, 1 + 2 + 1]);
  assert.equal(png.data[3 * 2], pack(255, 255, 255));
  const v = (png.data[3 * 2 + 1] >>> 24) & 255;
  assert.ok(v > 100 && v < 130 && ((png.data[3 * 2 + 1] >>> 8) & 255) === v, `blue's value ${v}`);
});

test("pxl list maps a file: each statement that defines assets, its lines, the comment above, a loop's assets on one line", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), file = join(dir, "a.px.js");
  writeFileSync(join(dir, "parts.px.js"), `use("pico8")\n// a dot\nsprite("dot", "8")\n`);
  writeFileSync(file, [
    `include("parts.px.js", { palette: true })`,
    `const part = (n) => sprite(n, { w: 2, h: 1 },`,
    `  px(0, 0, "8"), px(1, 0, "7"))`,
    `// the gems: one per color`,
    `for (const c of ["r", "g", "b", "y", "w"])`,
    `  part("gem_" + c)`,
    // a regex with a bracket in it, and a template with an expression, don't throw the count off
    `sprite("slash", { w: 1, h: 1 }, (c) => c.px(0, 0, /[(]/.test("(") ? "8" : "7"))`,
    "scene(`s${\"\" + \"\"}`, { w: 4, h: 4 }, stamp(\"dot\", 0, 0))",
  ].join("\n"));
  const text = await said("list", file);
  // the helper's sprite() call is not where the gems are made: the loop that calls it is
  assert.match(text, /^parts\.px\.js \(\d+ lines\)\n {2}3-3 +sprite: dot {2}\/\/ a dot$/m);
  assert.match(text, /^ {2}5-6 +sprite x5: gem_r, gem_g, gem_b, gem_y \(\+1\) {2}\/\/ the gems: one per color$/m);
  assert.match(text, /^ {2}7-7 +sprite: slash$/m);
  assert.match(text, /^ {2}8-8 +scene: s$/m);
  // functions too; and a file meant to be included, which doesn't run alone, is mapped from its text
  const part = join(dir, "part.px.js");
  writeFileSync(part, `// the gem's shine\nfunction shine(c) {\n  c.px(0, 0, KEY)\n}\nsprite("gem", { w: 1, h: 1 }, (c) => shine(c))\nconst KEY = W > 2 ? "7" : "8"`);
  const alone = await said("list", part);
  assert.match(alone, /^part\.px\.js \(6 lines; not run on its own \(.*W is not defined\)/m);
  assert.match(alone, /^ {2}2-4 +function: shine {2}\/\/ the gem's shine$/m);
  assert.match(alone, /^ {2}5-5 +sprite: gem$/m);
});

test("cli build reports per-asset errors and still writes the rest", async () => {
  const { dir, file } = tmpArt(`use("pico8")\nsprite("good", "8")\nsprite("bad", "z")`);
  const err = console.error, log = console.log;
  const errors: string[] = [];
  console.error = (s: string) => errors.push(s);
  console.log = () => {};
  try { assert.equal(await main(["build", file]), 1); } finally { console.error = err; console.log = log; }
  assert.ok(existsSync(join(dir, "out", "sprites", "good.png")));
  assert.ok(errors.some((e) => e.includes("a.px.js:3:1") && e.includes("unknown color key 'z'")), errors.join("\n"));
});

test("server: state, asset frames, rebuild on change", async () => {
  const { file } = tmpArt(`use("pico8")\nsprite("a", { w: 2, h: 1 }, px(0, 0, "8"), px(1, 0, "7"), px(1, 0, "7"))`);
  const logs: string[] = [];
  const s = await serve(file, { port: 0, out: false, log: (l) => logs.push(l) });
  try {
    const state = await (await fetch(s.url + "api/state")).json();
    assert.equal(state.assets[0].name, "a");
    const a = await (await fetch(s.url + "api/asset?name=a")).json();
    assert.deepEqual(a.frames.map((f: { label: string }) => f.label), ['px(0, 0, "8")', 'px(1, 0, "7")', 'px(1, 0, "7")']);
    assert.equal(a.frames[2].changes, "", "a step that changed nothing: no pixels, which the page reads as such and dims");
    assert.equal(a.frames[1].loc, "a.px.js:2:44");
    const html = await (await fetch(s.url)).text();
    assert.ok(html.includes("/app.js"));
    const js = await (await fetch(s.url + "app.js")).text();
    assert.ok(js.includes("EventSource") && !js.includes("interface AssetInfo"));
    assert.match(await (await fetch(s.url + "3d")).text(), /three@0\.169\.0/);
    assert.equal((await fetch(s.url + "files/a.glb")).status, 404, "only the models it lists");

    writeFileSync(file, `use("pico8")\nsprite("a", { w: 1, h: 1 }, px(0, 0, "9"))`);
    const t0 = Date.now();
    let v = 1;
    while (Date.now() - t0 < 5000) {
      await new Promise((r) => setTimeout(r, 100));
      const st = await (await fetch(s.url + "api/state")).json();
      v = st.version;
      if (v > 1) {
        assert.equal(st.assets[0].w, 1);
        assert.equal(st.assets[0].edited, true);
        break;
      }
    }
    assert.ok(v > 1, "rebuild did not happen");
  } finally {
    s.close();
  }
});

test("server: frames as PNGs, a short loop's with the asset, a long loop's one at a time when asked", async () => {
  // long: 80 frames of 512x512 (21 million pixels); its frames aren't built until the page asks
  const { file } = tmpArt(`use("pico8")\nanim("blink", { w: 2, h: 1, frames: 3 }, (c) => c.px(c.frame % 2, 0, "8"))\n` +
    `scene("long", { w: 512, h: 512, bg: "1", frames: 80, fps: 10 }, (c) => c.rect(c.frame, 0, 4, 4, "8"))`);
  const s = await serve(file, { port: 0, out: false, log: () => {} });
  try {
    const p = loadProject(file), png = (b64: string) => decodePng(Buffer.from(b64, "base64"));
    const blink = await (await fetch(s.url + "api/asset?name=blink&frames=1")).json();
    assert.equal(blink.anim.ms.length, 3);
    assert.deepEqual(blink.anim.images.map((b: string) => png(b).hash()), [0, 125, 250].map((t) => p.image("blink", 0, t).hash()));
    assert.equal(png(blink.image).hash(), p.image("blink").hash());
    assert.equal((await (await fetch(s.url + "api/asset?name=blink&frames=0")).json()).anim.images, undefined, "a thumbnail gets no frames");
    const long = await (await fetch(s.url + "api/asset?name=long&frames=1")).json();
    assert.equal(long.anim.ms.length, 80);
    assert.equal(long.anim.images, undefined);
    // its painting steps: the background (1 MB of pixels) as a PNG of the picture after it, the square as its changes
    assert.deepEqual(long.frames.map((f: Record<string, string>) => [!!f.png, !!f.full, !!f.changes]), [[true, false, false], [false, false, true]]);
    assert.ok(png(long.frames[0].png).data.every((c) => c === p.pal.resolve("1")));
    assert.ok(blink.frames.every((f: Record<string, string>) => !f.png), "a small asset's steps as they were");
    const r = await fetch(s.url + "api/frame?name=long&i=7");
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.equal(decodePng(new Uint8Array(await r.arrayBuffer())).hash(), p.image("long", 0, 700).hash());
    assert.equal((await fetch(s.url + "api/frame?name=nope&i=0")).status, 404);
  } finally {
    s.close();
  }
});

test("server: /3d lists the models export3d wrote and serves them, nothing else of the folder", async () => {
  const { dir, file } = tmpArt(`use("pico8"); pal({ g: 11 }); ramps("g")\nexport3d("ball", sdf.mesh(sdf.sphere(0.5).mat("m"), { size: 0.25 }), { mats: { m: "g" }, as: ["glb"] })`);
  const s = await serve(file, { port: 0, out: join(dir, "out"), log: () => {} });
  try {
    const state = await (await fetch(s.url + "api/state")).json();
    assert.deepEqual(state.models, ["ball.glb"]);
    const glb = new Uint8Array(await (await fetch(s.url + "files/ball.glb")).arrayBuffer());
    assert.equal(new TextDecoder().decode(glb.subarray(0, 4)), "glTF");
    assert.equal((await fetch(s.url + "files/..%2Fa.px.js")).status, 404);
  } finally {
    s.close();
  }
});

test("aseprite export: redrawing its visible layers the way Aseprite does gives back every frame", () => {
  // outline (its own layer), a shade layer (hidden; its effect goes over), a hidden and a reference layer,
  // a body that never changes (linked cels), pingpong; a mirrored sprite comes out as one layer
  const { dir, file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63", G: "#4c8a44", w: "#fff6e0" }); ramps("kGg")
anim("blink", { w: 6, h: 6, fps: 5, dir: "pingpong", outline: "k" },
  layer("body", rect(0, 0, 6, 6, "g")),
  layer("eye", frame(px(2, 2, "w")), frame(px(3, 2, "w")), frame(px(4, 2, "w"))),
  layer("shadow", { shade: true }, rect(0, 4, 6, 2, "k")),
  layer("mask", { hidden: true }, rect(0, 0, 2, 2, "w")),
  layer("guide", { ref: 0.5 }, px(0, 0, "w")))
sprite("half", { mx: true }, layer("a", "gG"))`);
  const p = loadProject(file), out = join(dir, "out");
  const r = writeOutputs(p, out, { preview: false, aseprite: true });
  assert.ok(r.lines.some((l) => l.includes("half.aseprite (one layer: mx moves the art away from its layers)")), r.lines.join("\n"));
  const b = readFileSync(join(out, "anims", "blink.aseprite"));
  assert.equal(b.readUInt32LE(0), b.length);
  assert.equal(b.readUInt16LE(4), 0xa5e0);
  const [frames, w, h] = [b.readUInt16LE(6), b.readUInt16LE(8), b.readUInt16LE(10)];
  const layers: { name: string; flags: number }[] = [], cels: Img[][] = [], ms: number[] = [];
  let tag: { from: number; to: number; dir: number; name: string } | undefined, linked = 0;
  for (let f = 0, o = 128; f < frames; f++) {
    const end = o + b.readUInt32LE(o), n = b.readUInt32LE(o + 12);
    ms.push(b.readUInt16LE(o + 8));
    cels.push([]);
    for (let c = 0, q = o + 16; c < n; c++) {
      const size = b.readUInt32LE(q), type = b.readUInt16LE(q + 4), d = b.subarray(q + 6, q + size);
      if (type === 0x2004) layers.push({ flags: d.readUInt16LE(0), name: d.toString("utf8", 18, 18 + d.readUInt16LE(16)) });
      if (type === 0x2018) tag = { from: d.readUInt16LE(10), to: d.readUInt16LE(12), dir: d[14], name: d.toString("utf8", 29, 29 + d.readUInt16LE(27)) };
      if (type === 0x2005) {
        const li = d.readUInt16LE(0), x = d.readInt16LE(2), y = d.readInt16LE(4), kind = d.readUInt16LE(7), img = new Img(w, h);
        if (kind === 1) { linked++; cels[f][li] = cels[d.readUInt16LE(16)][li]; }
        else {
          assert.equal(kind, 2);
          const cw = d.readUInt16LE(16), ch = d.readUInt16LE(18), px = inflateSync(d.subarray(20));
          for (let i = 0; i < cw * ch; i++) img.set(x + (i % cw), y + Math.floor(i / cw), px.readUInt32BE(i * 4));
          cels[f][li] = img;
        }
      }
      q += size;
    }
    o = end;
  }
  assert.deepEqual(layers.map((l) => `${l.name}:${l.flags}`), ["body:3", "eye:3", "shadow:2", "mask:2", "outline + effects:3", "guide:67"]);
  assert.deepEqual(tag, { from: 0, to: 2, dir: 2, name: "blink" });
  assert.ok(linked >= 2, "the unchanged body links to frame 0");
  const drawn = p.drawn("blink");
  assert.deepEqual(ms, drawn.map((f) => f.ms));
  drawn.forEach((f, i) => {
    const redrawn = new Img(w, h);
    layers.forEach((l, li) => { if (l.flags === 3 && cels[i][li]) redrawn.blit(cels[i][li], 0, 0); });
    assert.deepEqual([...redrawn.data], [...f.img.data], `frame ${i}`);
  });
});

test("gif palette: a small, distinct figure keeps its color next to big lit areas", () => {
  // a night sky's shades and a warm glow, hundreds of pixels each, and a pale figure of 40 px
  // next to the glow in color: weighting by count alone averaged the figure into the glow (60 off)
  const counts = new Map<number, number>(), rgb = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;
  for (let i = 0; i < 900; i++) counts.set(rgb(10 + (i % 30), 10 + Math.floor(i / 30), 40 + (i % 60)), 3000);
  for (let i = 0; i < 400; i++) counts.set(rgb(170 + (i % 20) * 2, 130 + Math.floor(i / 20) * 2, 60 + (i % 7) * 3), 800);
  for (let i = 0; i < 8; i++) counts.set(rgb(150 + i, 140 + i, 125 + i), 5);
  const pal = medianCut(counts, 64);
  const d = Math.min(...pal.map((c) => Math.hypot(((c >> 16) & 255) - 154, ((c >> 8) & 255) - 144, (c & 255) - 129)));
  assert.ok(d < 8, `nearest entry to the figure is ${d.toFixed(0)} away`);
});

test("cli describe: repeats folded, cell maps, exact pixels on request; any PNG by its tiles", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63", w: "#fff6e0" })
sprite("rock", "kk\\nkk")
scene("s", { w: 16, h: 8, bg: "g" }, layer("props", stamp("rock", 0, 0), stamp("rock", 8, 0), stamp("rock", 12, 4)), px(5, 5, "w"))`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["describe", file, "s", "--cell", "4", "--at", "4,4,4,2"]), 0);
    writePng(join(dir, "tiles.png"), loadProject(file).image("s"));
    assert.equal(await main(["describe", join(dir, "tiles.png"), "--at", "0,0,2,1"]), 0);
  } finally { console.log = log; }
  const [scene, png] = lines;
  assert.match(scene, /A rock #1 @props: x 0-1, y 0-1 \(2x2\), feet 1,1; colors k\n\s+nearest: rock #2 6px right/);   // ranges worked out
  assert.match(scene, /ON TOP[^\n]*\n[^\n]*\n[^\n]*\n {2}0 A.A.\n {2}4 \.\.\.A/);  // the rock on top of its cells
  assert.match(scene, /PIXELS 4,4 4x2[^\n]*\n[^\n]*\n[^\n]*\n {2}4 gggg\n {2}5 gwgg/);
  assert.match(png, /REGIONS[^\n]*\n {2}\w=#8ccf63 \d+px over x 0-15, y 0-7/);   // the ground, as background
  assert.match(png, /PIXELS 0,0 2x1[^\n]*\n[^\n]*\n[^\n]*\n {2}0 \w\w/);
});

test("describe --diff: what changed since the last describe (moved, recolored, regions)", async () => {
  const art = (x: number, g: string) => `pal({ k: "#1b1630", g: "${g}" })
sprite("rock", "kk\\nkk")
scene("s", { w: 32, h: 20, bg: "g" }, layer("props", stamp("rock", 2, 2), stamp("rock", ${x}, 10)))`;
  const { dir, file } = tmpArt(art(10, "#8ccf63"));
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["describe", file, "s"]), 0);
    writeFileSync(file, art(13, "#7cc053"));
    assert.equal(await main(["describe", file, "s", "--diff"]), 0);
  } finally { console.log = log; }
  assert.ok(existsSync(join(dir, "out", "_describe", "a.s.json")));   // kept by file and name: two files' "s" in one out dir don't mix
  const diff = lines[1];
  assert.match(diff, /recolor: #8ccf63 -> g=#7cc053 on \d+ px/);
  assert.match(diff, /region x 10-14, y 10-11: 8 px \([^)]*rock #2 4px[^)]*\)/);   // where it left and where it went
  assert.match(diff, /rock #2: moved \+3,\+0/);
  assert.doesNotMatch(diff, /rock #1:/);   // the other rock did not change
});

test("ids: describe, --diff and steps --at name a placement by its id (a stamp's, c.as's); its random picks follow the id, not the place", async () => {
  const art = (more: string, x: number) => `pal({ k: "#1b1630", g: "#8ccf63", w: "#fff6e0", r: "#e2585e" })
sprite("rock", "kk\\nkk"); sprite("gem_w", "ww"); sprite("gem_r", "rr"); group("gem", ["gem_w", "gem_r"])
for (let x = 0; x < 8; x++) { scene("id" + x, { w: 10, h: 1 }, stamp("gem", x, 0, { id: "g" })); scene("at" + x, { w: 10, h: 1 }, stamp("gem", x, 0)) }
scene("s", { w: 40, h: 12, bg: "g" }, layer("props", ${more}stamp("rock", ${x}, 2, { id: "keeper" }), stamp("rock", 30, 2), (c) => c.as("mark", () => c.rect(20, 8, 2, 2, "w"), { id: "x_mark" })))`;
  const { file } = tmpArt(art("", 10)), p = loadProject(file), picks = (n: string) => new Set([...Array(8).keys()].map((x) => p.image(n + x).data[x]));
  assert.equal(picks("id").size, 1, "moved, it keeps its member");
  assert.equal(picks("at").size, 2, "without an id, where it stands picks");
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["describe", file, "s"]), 0);
    writeFileSync(file, art(`stamp("rock", 2, 6), `, 13));   // another rock stamped before it, and it moved
    assert.equal(await main(["describe", file, "s", "--diff"]), 0);
    assert.equal(await main(["steps", file, "s", "--at", "14,3"]), 0);
  } finally { console.log = log; }
  assert.match(lines[0], /A keeper \(rock\) @props: x 10-11/);
  assert.match(lines[0], /B x_mark \(mark\) @props: x 20-21, y 8-9/);
  assert.match(lines[0], /A rock #2 @props: x 30-31/);   // no id: numbered among its copies
  assert.match(lines[1], /keeper: moved \+3,\+0/);
  assert.doesNotMatch(lines[1], /(added|removed) keeper/);
  assert.match(lines.at(-1)!, /^placement: keeper \(rock\) @props$/);
});

test("describe: a stamp at a fractional position is placed where it was drawn", async () => {
  const { file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63" }); ramps("kg")
sprite("rock", "kk\\nkk")
scene("s", { w: 16, h: 8, bg: "g" }, layer("props", stamp("rock", 3.7, 2.2)), layer("sh", { shade: true }, stamp("rock", 8.5, 4.9)))`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["describe", file, "s", "--no-out"]), 0); } finally { console.log = log; }
  assert.match(lines[0], /A rock @props: x 3-4, y 2-3 \(2x2\)/);
});

test("describe --brief: one line per object, no color or light maps, no steps", async () => {
  const { file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63" })
sprite("rock", "kk\\nkk")
scene("s", { w: 16, h: 8, bg: "g" }, layer("props", stamp("rock", 0, 0), stamp("rock", 1, 1)))`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["describe", file, "s", "--brief", "--no-out"]), 0); } finally { console.log = log; }
  assert.match(lines[0], /A rock #1 @props: x 0-1, y 0-1 \(2x2\), feet 1,1; 75% shows; near rock #2 touching right; behind rock #2; lum \d\/\d dE \d+\n/);
  assert.doesNotMatch(lines[0], /COLOR|LIGHT|PAINTED|nearest:/);
});

test("describe an opaque PNG: large one-color patches are the background, the rest are objects", async () => {
  // a dithered sky over grass (patches stay whole), two identical rocks, one bush, a few specks
  const { dir, file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63", s: "#3b5dc9", S: "#29366f", w: "#fff6e0", r: "#b13e53" })
sprite("rock", "kk\\nkk")
sprite("bush", ".rr.\\nrrrr\\nrrrr")
scene("s", { w: 40, h: 24, bg: "g" }, dither(0, 0, 40, 12, "s", "S", 0.5), px(5, 3, "w"), px(30, 5, "w"),
  stamp("rock", 4, 16), stamp("rock", 20, 18), stamp("bush", 30, 15))`);
  writePng(join(dir, "s.png"), loadProject(file).image("s"));
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try { assert.equal(await main(["describe", join(dir, "s.png"), "--no-out"]), 0); } finally { console.log = log; }
  const out = lines[0];
  assert.match(out, /REGIONS[^\n]*\n {2}\w=#8ccf63 \d+px over x 0-39, y 12-23/);   // the grass
  assert.match(out, /x 30-33, y 15-17 \(4x3\), 10px, colors \w/);                  // the bush
  assert.match(out, /repeated \(identical or mirrored\):\n {4}2x2 x2, colors \w: 4,16 {2}20,18/);
  assert.match(out, /and 2 specks of 1-3 px/);
  assert.doesNotMatch(out, /TILES/);                                               // no grid repeats here
});

test("describe: objects with their ranges, gaps and cover; shapes on a clear background, mirrored ones too", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63", w: "#fff6e0" })
sprite("rock", "kk\\nkk")
sprite("arrow", "kw\\nk.")
scene("s", { w: 16, h: 8, bg: "g" }, layer("props", stamp("rock", 0, 0), stamp("rock", 1, 1), stamp("arrow", 8, 4)))
scene("sheet", { w: 16, h: 8 }, stamp("rock", 0, 0), stamp("rock", 4, 0), stamp("arrow", 8, 0), stamp("arrow", 12, 0, { flip: "x" }))`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["describe", file, "s"]), 0);
    writePng(join(dir, "sheet.png"), loadProject(file).image("sheet"));
    assert.equal(await main(["describe", join(dir, "sheet.png")]), 0);
  } finally { console.log = log; }
  const [scene, sheet] = lines;
  // the second rock covers 1 px of the first
  assert.match(scene, /A rock #1 @props: x 0-1, y 0-1 \(2x2\), feet 1,1; 75% shows; colors k\n\s+behind rock #2 \(1px\); nearest: rock #2 touching right/);
  assert.match(scene, /B arrow @props: x 8-9, y 4-5 \(2x2\)[^\n]*\n\s+nearest: rock #2 5px left/);
  assert.match(sheet, /SHAPES[^\n]*2 distinct of 4[^\n]*\n {2}A 2x2 x2: 0,0 {2}4,0\n {2}B 2x2 x2: 8,0 {2}12,0 flipped/);
});

test("pxl help: an index of the reference, or what it says about one name and where examples use it", async () => {
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    assert.equal(await main(["help"]), 0);
    assert.equal(await main(["help", "wrap"]), 0);
    assert.equal(await main(["help", "scater"]), 0);
  } finally { console.log = log; }
  const [index, wrap, typo] = lines;
  assert.match(index, /Ops > Shapes: px grid rect box line curve/);
  assert.match(index, /scenes\.md: 1\. Layout and scale \(\d\.\d\);/);
  assert.match(wrap, /\[reference\.md: Assets > Sprite \/ scene options\]\n\| `wrap: true/);
  assert.match(wrap, /\[examples: \d+ uses[^\]]*\]\n {2}examples\/[\w/]+\.px\.js:\d+:/);
  assert.match(typo, /nothing about 'scater'.*did you mean 'scatter'/);
});

test("pxl help is short: other mentions a line each, a guide section by its heading, --all for everything", async () => {
  const said = async (...argv: string[]) => {
    const log = console.log, lines: string[] = [];
    console.log = (s: string) => lines.push(s);
    try { await main(argv); } finally { console.log = log; }
    return lines.join("\n");
  };
  const stamp = await said("help", "stamp"), full = await said("help", "stamp", "--all");
  // the row that defines it whole; every other place one line, a few of them; three example uses
  assert.match(stamp, /^\| `stamp\(name, x = 0, y = 0, opts\?\)` \|/m);
  assert.match(stamp, /^ {2}\(…\d+ more: pxl help stamp --all\)$/m);
  assert.match(stamp, /\[examples: \d+ uses, 3 shown\]/);
  assert.ok(stamp.length < 2500 && full.length > 2 * stamp.length, `${stamp.length} vs ${full.length}`);
  // words of a heading: that section, whole; a guide's name narrows to it
  assert.match(await said("help", "small animals"), /^\[characters\.md\]\n## 9\. Small animals\n/);
  assert.match(await said("help", "characters 9"), /^\[characters\.md\]\n## 9\. Small animals\n/);
  // a name that is an op: its rows, and the sections that share its words named, not printed
  assert.match(await said("help", "light"), /\[guides: 3 sections\]\n {2}pxl help "scenes 11. Shadows and light"/);
  // heading words are whole words: "anim" is the reference's Animation, not "Small animals"
  const anim = await said("help", "anim");
  assert.match(anim, /^\[reference\.md: Animation\]/m);
  assert.doesNotMatch(anim, /Small animals/);
  assert.match(await said("help", "glow"), /^\[reference\.md: Glow\][^]*`keep`/m);
  assert.match(await said("help", "castBase"), /^\| `castBase: "pivot" \\| "column"` \|/m);
  // an op written up in prose (no row of its own), found by its name first
  assert.match(await said("help", "corners"), /^\[reference\.md: Ops > Terrain tilesets\]\nDraw the 16 pieces from one function: `corners\(/);
  // an op whose reference is its signature in a code block (sheet under Assets): that line first, before a guide section sharing its word
  const sheet = await said("help", "sheet");
  assert.match(sheet, /^\[reference\.md: Assets\]\nsheet\(name, \["slime\*", "heart", groupName\], \{ cols\?, pad\?, extrude\?, rows\?, slots\?, cell\?, pivot\?, format\?, scale\?, normalSuffix\?, emitSuffix\?, meta\?, names\?, sockets\? \}\)/);
  assert.match(sheet, /\[guides: 2 sections\]\n {2}pxl help "environment 1\. Learning from a game's sheet" \([^)]*\)\n {2}pxl help "lib The sheets"/);
  // directions(): its signature, then the paragraph that says how its poses' pivots are placed, with an example
  assert.match(await said("help", "directions"), /^directions\("ship", 16, [^\n]*\n`directions\("car", 16, [^]*Each direction keeps its pose's pivot, turned with it/m);
  // a row split by subject (rig3d's): its two words print that row alone; the name its main row and a line a sub-row
  // (--all: whole); a subject that is an op's name too (mesh()'s light) prints no sub-row whole
  const head = await said("help", "rig3d head");
  assert.match(head, /^\[reference\.md: [^\]\n]*\]\n\| `rig3d` `head` \|/);
  assert.equal(head.match(/^\| /gm)?.length, 1);
  const rig = await said("help", "rig3d");
  assert.match(rig, /^\| `rig3d\(name, [^]*\n\[reference\.md: by subject\]\n {2}pxl help "rig3d moves" \(~[\d.]+k tokens\)\n {2}pxl help "rig3d parts"/m);
  assert.doesNotMatch(rig, /^\| `rig3d` `/m);
  assert.match(await said("help", "rig3d", "--all"), /^\| `rig3d` `head` \|/m);
  const light = await said("help", "light");
  assert.match(light, /^ {2}pxl help "mesh light" \(/m);
  assert.doesNotMatch(light, /^\| `mesh` `light` \|/m);
});

test("cli shot of a GIF: drawn larger, read at 1x; all its frames in rows of 12; a range picks some", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-")), gif = join(dir, "clip.gif");
  const colors = [pack(200, 40, 40), pack(40, 160, 60), pack(40, 60, 200), pack(230, 210, 60), pack(20, 20, 30)];
  const frames = Array.from({ length: 14 }, (_, f) => {
    // big enough to show its grid: eight of its pixels a side at least
    const img = new Img(16, 12);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) img.set(x, y, colors[(Math.floor(latticeHash(Math.floor(x / (1 + ((y * 7) % 3))), y) * 5) + f) % 5]);
    return { img: img.scale(3), ms: 100 };
  });
  writeFileSync(gif, encodeGif(frames));
  const text = await said("shot", gif, "--scale", "1");
  assert.match(text, /clip\.gif: GIF, drawn at 3x, shown at 1x, frames all 14/);
  const png = decodePng(readFileSync(join(dir, "out", "_shot", "clip.png")));
  assert.deepEqual([png.w, png.h], [12 * 16 + 11 * 2, 12 + 2 + 12], "two rows: 12 frames, then 2");
  assert.match(await said("shot", gif, "--frames", "2-4", "--scale", "1"), /frames 2,3,4/);
  const some = decodePng(readFileSync(join(dir, "out", "_shot", "clip.png")));
  assert.deepEqual([some.w, some.h], [3 * 16 + 2 * 2, 12]);
});

test("package.json ships every example folder and every file of the library (the skill points to them all)", () => {
  const root = join(import.meta.dirname, ".."), files: string[] = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).files;
  const dirs = execFileSync("git", ["ls-files", "examples"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f.split("/").length > 2).map((f) => f.split("/")[1]);
  for (const d of new Set(dirs)) assert.ok(files.some((f) => f.startsWith(`examples/${d}/`)), `examples/${d}/ is not in package.json files`);
  const shipped = new Set(files.flatMap((f) => globSync(f, { cwd: root })).map((f) => f.split("\\").join("/")));
  for (const f of (readdirSync(join(root, "lib"), { recursive: true }) as string[]).map((f) => `lib/${f.split("\\").join("/")}`))
    if (f.endsWith(".px.js")) assert.ok(shipped.has(f), `${f} is not in package.json files`);
});

test("--scale is a whole number: at 2.5x a picture's pixels would come out 2 and 3 px wide by turns", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-scale-")), file = join(dir, "a.px.js");
  writeFileSync(file, 'pal({ k: "#000000" }); sprite("a", { w: 2, h: 2 }, rect(0, 0, 2, 2, "k"))');
  const err = console.error, said: string[] = [];
  console.error = (s: string) => said.push(String(s));
  try { await main(["build", file, "--scale", "2.5", "--out", join(dir, "out")]); } catch (e) { said.push(String((e as Error).message)); } finally { console.error = err; }
  assert.match(said.join("\n"), /--scale is a whole number/);
});

test("build --share N: each asset N times bigger in out/share, clear kept, a GIF when it moves; a whole number only", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#1b1630", g: "#8ccf63" })
sprite("dot", "gk\\n.g")
anim("blink", { w: 2, h: 1, frames: 2, fps: 4 }, (c) => c.px(c.frame, 0, "g"))`);
  const log = console.log;
  console.log = () => {};
  try { assert.equal(await main(["build", file, "--share", "3"]), 0); } finally { console.log = log; }
  const dot = decodePng(readFileSync(join(dir, "out", "share", "dot.png")));
  assert.deepEqual([dot.w, dot.h, dot.get(1, 4) & 255, dot.get(4, 4) & 255], [6, 6, 0, 255]);   // the clear corner stays clear
  assert.ok(existsSync(join(dir, "out", "share", "blink.gif")));
  const err = console.error, said: string[] = [];
  console.error = (s: string) => said.push(String(s));
  try { await main(["build", file, "--share", "2.5"]); } catch (e) { said.push(String((e as Error).message)); } finally { console.error = err; }
  assert.match(said.join("\n"), /--share is a whole number/);
});

test("build --share N: an anim whose strip is past an image's size once scaled writes its GIF (its size said, not read as the preview's @Nx) and says the PNG it left out", async () => {
  const { dir, file } = tmpArt(`pal({ g: "#8ccf63" }); anim("blink", { w: 1, h: 1, frames: 2, fps: 4 }, (c) => { if (c.frame) c.px(0, 0, "g") })`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(String(s));
  try { assert.equal(await main(["build", file, "--share", "2897", "--no-preview"]), 0); } finally { console.log = log; }
  assert.match(lines.join("\n"), /^anim blink 1x1 \(2 frames, 500ms\) -- share\/blink\.png not written: its 2 frames in one strip at 2897x would be 5794x2897 px, past the 16,777,216 an image holds; share\/blink\.gif written, 2897x2897$/m);
  assert.ok(existsSync(join(dir, "out", "share", "blink.gif")) && !existsSync(join(dir, "out", "share", "blink.png")));
});

test("shot: a hand-drawn sprite's LOOK lines, their pixels ringed in <name>_look.png", async () => {
  const rows = ["kk..............", "..kk............", "....kkk.........", "......kkk.......", ".........kkk....", "............kkkk"];
  const { dir, file } = tmpArt(`pal({ k: "#1b1630" }); sprite("hand", ${JSON.stringify(rows.join("\n"))})`);
  const log = console.log, lines: string[] = [];
  console.log = (s: string) => lines.push(String(s));
  try { await main(["shot", file, "hand"]); } finally { console.log = log; }
  assert.match(lines.join("\n"), /hand › LOOK: 1 L-corner/);
  assert.ok(existsSync(join(dir, "out", "_shot", "hand_look.png")));
});

test("cli ascii --anchor, views() retouch outline-gap detection, and check --profile", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#141016", g: "#3c8c38", G: "#74cc54" })
views("head", sdf.sphere(4).mat("gG"), { ink: "k", anchor: [2, 5], retouch: { s: "GGG\\n...\\n...\\n...\\n...\\n..." } })`);
  const run = async (argv: string[]) => {
    const lines: string[] = [], log = console.log;
    console.log = (s: string) => lines.push(String(s));
    try { const code = await main(argv); return { code, out: lines.join("\n") }; } finally { console.log = log; }
  };
  const asc = await run(["ascii", file, "head_s", "--anchor"]);
  assert.equal(asc.code, 0);
  assert.match(asc.out, /^bounds: .*pivot: \[8\.5, 8\.5\]  rel: x=-5\.\.5, y=-5\.\.5/m);
  assert.match(asc.out, /^ -5 /m);
  const sh = await run(["shot", file, "head_s"]);
  assert.equal(sh.code, 0);
  assert.match(sh.out, /head_s › LOOK: retouch broke 3 outer outline px \(anchor-rel -2,-5; -1,-5; 0,-5\)/);
  assert.ok(existsSync(join(dir, "out", "_shot", "head_s_look.png")));
  const chk = await run(["check", file, "head_s", "--edges", "--profile"]);
  assert.equal(chk.code, 0);
  assert.match(chk.out, /LOOK: retouch broke/);
  assert.match(chk.out, /^profile: /m);
});

test("cli ergonomics: ascii --parts/--at, steps --at base-chain & --frame, compare --pixels (asset & PNG), shot --out file.png", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#141016", g: "#3c8c38", G: "#74cc54", r: "#c83838", R: "#f06858", b: "#3868c8" })
rig3d("_f", {
  w: 20, h: 28, pivot: [10, 26], headings: ["s", "w", "e"], ink: "k",
  parts: (j) => ({ torso: j.limb(j.pelvis, j.chest, 3.5, 3.5, "gG"), head: j.ball(j.head, 4, "b") }),
  moves: { walk: { frames: 2, ms: 100, pose: (i) => ({ down: i ? 2 : 0 }) } }
})
anim("hero_s", { base: "_f_walk_s", swap: { g: "r", G: "R" } })
anim("hero_e", { base: "_f_walk_e", swap: { g: "r", G: "R" } })
sprite("box_a", "kkkk\\nkggk\\nkggk\\nkkkk")
sprite("box_b", "kkkk\\nkgrk\\nkggk\\nkkkk")`);
  const run = async (argv: string[]) => {
    const lines: string[] = [], log = console.log;
    console.log = (s: string) => lines.push(String(s));
    try { const code = await main(argv); return { code, out: lines.join("\n") }; } finally { console.log = log; }
  };
  // 1. ascii --parts + --at + --anchor on a base+swap anim
  const parts = await run(["ascii", file, "hero_s", "--frame", "0", "--parts", "--anchor"]);
  assert.equal(parts.code, 0);
  assert.match(parts.out, /parts: .*torso \(\d+px\).*head \(\d+px\)/);
  assert.match(parts.out, /#=unparted\/outline/);
  const crop = await run(["ascii", file, "hero_s", "--frame", "0", "--at", "6,8,8,8"]);
  assert.equal(crop.code, 0);
  assert.match(crop.out, /^  8 /m);
  assert.doesNotMatch(crop.out, /^  7 /m);

  // 2. steps --at on a base+swap+flip anim follows the base chain and supports --frame
  const p = loadProject(file);
  const imgE = p.image("hero_e", 0, 100);
  let tx = -1, ty = -1;
  for (let i = 0; i < imgE.data.length; i++) if (imgE.parts && imgE.parts.names[imgE.parts.ids[i]] === "torso") { tx = i % imgE.w; ty = Math.floor(i / imgE.w); break; }
  assert.ok(tx >= 0, "found torso pixel on mirrored swap anim");
  const st = await run(["steps", file, "hero_e", "--frame", "1", "--at", `${tx},${ty}`]);
  assert.equal(st.code, 0);
  assert.match(st.out, /hero_e pixel .*frame 1/);
  assert.match(st.out, /part: torso/);
  assert.match(st.out, /from base _f_walk_e pixel/);
  assert.match(st.out, /from base _f_walk_w pixel .* \(flip x\):/);
  assert.match(st.out, /surface\(/);

  // 3. compare --pixels on two assets AND two PNGs (plus direct --out file.png in shot!)
  const cmpAsset = await run(["compare", file, "box_a", "box_b", "--pixels"]);
  assert.equal(cmpAsset.code, 0);
  assert.match(cmpAsset.out, /1 pixels differ in 2,1 1x1 \(\+0 added, -0 removed, ~1 recolored\)/);
  assert.match(cmpAsset.out, /LEFT\s+\| RIGHT\s+\| DIFF/);

  const pngA = join(dir, "direct", "a.png"), pngB = join(dir, "direct", "b.png");
  const shA = await run(["shot", file, "box_a", "--scale", "1", "--out", pngA]);
  const shB = await run(["shot", file, "box_b", "--scale", "1", "--out", pngB]);
  assert.equal(shA.code, 0);
  assert.equal(shB.code, 0);
  assert.ok(existsSync(pngA) && existsSync(pngB), "shot --out file.png writes directly to target path");
  assert.ok(!existsSync(join(dir, "direct", "_shot")), "shot --out file.png skips _shot/ wrapper and .last.* clutter");

  const cmpPng = await run(["compare", pngA, pngB, "--pixels"]);
  assert.equal(cmpPng.code, 0);
  assert.match(cmpPng.out, /1 pixels differ in 2,1 1x1/);

  // 4. scripts/build.js rewrites all relative .ts imports (including bare side-effect imports) in dist/
  const distLoad = join(import.meta.dirname, "..", "dist", "node", "load.js");
  if (existsSync(distLoad)) {
    const src = readFileSync(distLoad, "utf8");
    assert.doesNotMatch(src, /import\s+["']\.\/[^"']+\.ts["']/, "dist/node/load.js has no bare .ts side-effect imports");
  }
});

test("cli shot 3D models (.glb and .obj): orthographic turnaround, proportions, flags", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#141016", b: "#8a5a36", B: "#c88a50", g: "#3c8c38", G: "#74cc54" })
ramps("kbB", "kgG")
const shape = sdf.box([0.8, 1.4, 1.0]).at(0, 0, 0.5).mat("wood").union(sdf.cone(0.35, 0.5).at(0, -0.4, 1.0).mat("leaf"))
export3d("crate", sdf.mesh(shape, { size: 0.2 }), { mats: { wood: "kbB", leaf: "kgG" }, as: ["glb", "obj"] })`);
  const run = async (argv: string[]) => {
    const lines: string[] = [], log = console.log;
    console.log = (s: string) => lines.push(String(s));
    try { const code = await main(argv); return { code, out: lines.join("\n") }; } finally { console.log = log; }
  };
  const outDir = join(dir, "out");
  assert.equal((await run(["build", file, "--no-preview", "--out", outDir])).code, 0);
  const glbPath = join(outDir, "crate.glb");
  const objPath = join(outDir, "crate.obj");
  assert.ok(existsSync(glbPath) && existsSync(objPath));

  // Default 5-dir GLB turnaround with direct --out file.png
  const turnPng = join(dir, "turn.png");
  const g = await run(["shot", glbPath, "--out", turnPng]);
  assert.equal(g.code, 0);
  assert.match(g.out, /3D turnaround: S, SW, W, NW, N; pitch 20 deg, 160px; 1x/);
  assert.match(g.out, /crate\.glb: \d+ vertices, \d+ triangles, 2 materials/);
  assert.match(g.out, /bounds \(W x D x H\): .* \(ratios: W\/H=.*, D\/H=.*, D\/W=.*\)/);
  const gImg = decodePng(readFileSync(turnPng));
  assert.equal(gImg.w, 160 * 5 + 2 * 4);
  assert.equal(gImg.h, 160 + 7);
  // Every one of the 5 view cells has shaded non-background pixels
  for (let v = 0; v < 5; v++) {
    let shaded = 0;
    const x0 = v * 162;
    for (let y = 0; y < 160; y++) for (let x = x0; x < x0 + 160; x++) if (gImg.get(x, y) !== 0x8c8c96ff) shaded++;
    assert.ok(shaded > 500, `view ${v} has ${shaded} shaded pixels`);
  }

  // Custom 4-dir OBJ turnaround with --pitch, --size, --grey
  const objPng = join(dir, "obj_turn.png");
  const o = await run(["shot", objPath, "--dirs", "4", "--pitch", "30", "--size", "64", "--grey", "--out", objPng]);
  assert.equal(o.code, 0);
  assert.match(o.out, /3D turnaround: S, W, N, E; pitch 30 deg, 64px; below: values; 1x/);
  const oImg = decodePng(readFileSync(objPng));
  assert.equal(oImg.w, 64 * 4 + 2 * 3);
  assert.equal(oImg.h, (64 + 7) * 2 + 2);
});

test("cli shot --sockets and static-GIF warning in build & shot --gif", async () => {
  const { dir, file } = tmpArt(`pal({ k: "#141016", r: "#c83838", g: "#3c8c38", b: "#3868c8" })
sprite("mount", { w: 12, h: 12, sockets: { seat: [6, 5], bridle: [3, 4] } }, rect(2, 2, 8, 8, "r"))
anim("frozen", { w: 8, h: 8, frames: 4, fps: 8 }, (c) => {
  c.rect(1, 1, 6, 6, "g")
  c.setSocket("hand", 4, 4)
  c.setSocket("far", 20, 2)
})
anim("moving", { w: 8, h: 8, frames: 3, fps: 8 }, (c, fi) => {
  c.rect(1, 1, 6, 6, "b")
  c.px(2 + fi, 3, "r")
  c.setSocket("tip", 2 + fi, 3)
})`);
  const run = async (argv: string[]) => {
    const lines: string[] = [], log = console.log;
    console.log = (s: string) => lines.push(String(s));
    try { const code = await main(argv); return { code, out: lines.join("\n") }; } finally { console.log = log; }
  };

  // --sockets on a still sprite draws centered white pixel + colored cross arms
  const sPng = join(dir, "sock.png");
  const s1 = await run(["shot", file, "mount", "--sockets", "--scale", "1", "--out", sPng]);
  assert.equal(s1.code, 0);
  assert.match(s1.out, /sockets: seat cyan \[6,5\], bridle magenta \[3,4\]/);
  const sImg = decodePng(readFileSync(sPng));
  assert.equal(sImg.get(6, 5), 0xffffffff, "socket exact center is white");
  assert.equal(sImg.get(7, 5), 0x20e8ffff, "seat cross arm is cyan");
  assert.equal(sImg.get(3, 3), 0xff40ffff, "bridle cross arm is magenta");

  // --sockets on an anim reports out-of-frame sockets and --gif warns on static anims
  const staticGif = join(dir, "frozen.gif");
  const gStatic = await run(["shot", file, "frozen", "--gif", "--sockets", "--scale", "1", "--out", staticGif]);
  assert.equal(gStatic.code, 0);
  assert.match(gStatic.out, /warning: all 4 frames are identical \(static GIF\)/);
  assert.match(gStatic.out, /sockets: hand cyan \[4,4\], far magenta \[20,2\]; outside the frame: far \[20, 2\]/);

  // Moving anim emits no static GIF warning; moving socket omits fixed [x,y] since it changes per frame
  const moveGif = join(dir, "moving.gif");
  const gMove = await run(["shot", file, "moving", "--gif", "--sockets", "--scale", "1", "--out", moveGif]);
  assert.equal(gMove.code, 0);
  assert.doesNotMatch(gMove.out, /static GIF/);
  assert.match(gMove.out, /sockets: tip cyan$/m);

  // pxl build reports static multi-frame anim in its output line
  const b = await run(["build", file, "--list", "--no-preview", "--out", join(dir, "out")]);
  assert.equal(b.code, 0);
  assert.match(b.out, /anim frozen .* -- static: all 4 frames identical/);
  assert.doesNotMatch(b.out, /anim moving .* -- static:/);
});

test("profile: anonymous compiled SDF Function samples are attributed to src/core/sdf.ts (generated)", async () => {
  const { profileReport } = await import("../src/node/profile.ts");
  const fakeProfile = {
    nodes: [
      { id: 1, callFrame: { functionName: "(root)", url: "", lineNumber: -1 } },
      { id: 2, callFrame: { functionName: "anonymous", url: "", lineNumber: 42 } },
      { id: 3, callFrame: { functionName: "", url: "", lineNumber: 7 } },
      { id: 4, callFrame: { functionName: "readFileUtf8", url: "", lineNumber: -1 } },
      { id: 5, callFrame: { functionName: "(idle)", url: "", lineNumber: -1 } },
    ],
    samples: [2, 2, 3, 4, 5],
    timeDeltas: [20000, 20000, 20000, 25000, 10000],
  };
  const report = profileReport(fakeProfile as never, [], []);
  assert.match(report, /60 ms.*\(compiled sdf\).*src\/core\/sdf\.ts \(generated\)/);
  assert.doesNotMatch(report, /readFileUtf8/);
});

test("cli token-economy flags: shot a+b / --cols / --quiet, ascii --trim, list --own --find, build --quiet", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-tok-"));
  const inc = join(dir, "part.px.js");
  const mainFile = join(dir, "main.px.js");
  writeFileSync(inc, `pal({ k: "#141016", r: "#c83838", g: "#3c8c38", b: "#3868c8" })
function helperFromInclude() { return 1 }
sprite("inc_gem", { w: 4, h: 4 }, rect(1, 1, 2, 2, "g"))`);
  writeFileSync(mainFile, `include("./part.px.js", { palette: true })
{
// wagon wheel builder
function buildWheel() { return 42 }
sprite("m_wolf_s", { w: 8, h: 8 }, rect(2, 3, 3, 3, "r"))
sprite("m_wolf_w", { w: 8, h: 8 }, rect(1, 2, 4, 4, "r"))
sprite("m_horse_s", { w: 8, h: 8 }, rect(2, 2, 4, 4, "b"))
sprite("m_horse_w", { w: 8, h: 8 }, rect(1, 3, 5, 3, "b"))
sprite("empty_pad", { w: 6, h: 6 })
anim("static_a", { w: 4, h: 4, frames: 3, fps: 8 }, (c) => c.rect(1, 1, 2, 2, "g"))
}`);
  const run = async (argv: string[]) => {
    const out: string[] = [], err: string[] = [], log = console.log, cerr = console.error;
    console.log = (s: string) => out.push(String(s));
    console.error = (s: string) => err.push(String(s));
    try { const code = await main(argv); return { code, out: out.join("\n"), err: err.join("\n") }; }
    finally { console.log = log; console.error = cerr; }
  };

  // 1. pxl list --own and --find
  const lAll = await run(["list", mainFile]);
  assert.equal(lAll.code, 0);
  assert.match(lAll.out, /part\.px\.js/);
  assert.match(lAll.out, /helperFromInclude/);
  const lOwn = await run(["list", mainFile, "--own"]);
  assert.equal(lOwn.code, 0);
  assert.doesNotMatch(lOwn.out, /part\.px\.js/);
  assert.match(lOwn.out, /buildWheel/);
  const lFind = await run(["list", mainFile, "--own", "--find", "wagon", "wheel"]);
  assert.equal(lFind.code, 0);
  assert.match(lFind.out, /buildWheel/);
  assert.doesNotMatch(lFind.out, /m_wolf_s/);
  const lNone = await run(["list", mainFile, "--own", "--find", "nonexistent_xyz"]);
  assert.match(lNone.out, /no matches/);

  // 2. pxl ascii --trim (keeps absolute coordinates, crops empty margins, handles empty)
  const aTrim = await run(["ascii", mainFile, "m_wolf_s", "--trim"]);
  assert.equal(aTrim.code, 0);
  assert.match(aTrim.out, /^bounds: 2,3 3x3 \(of 8x8\)/);
  assert.match(aTrim.out, /\n  3 rrr\n  4 rrr\n  5 rrr$/);
  const aEmpty = await run(["ascii", mainFile, "empty_pad", "--trim"]);
  assert.equal(aEmpty.code, 0);
  assert.match(aEmpty.out, /\(empty 6x6\)/);

  // 3. pxl shot a+b multi-row labelled contact sheet (2 rows x 2 cols, shared prefix m_ stripped)
  const packPng = join(dir, "pack.png");
  const sPack = await run(["shot", mainFile, "m_wolf_s+m_wolf_w", "m_horse_s+m_horse_w", "--scale", "1", "--out", packPng]);
  assert.equal(sPack.code, 0);
  assert.ok(existsSync(packPng));
  const pImg = decodePng(readFileSync(packPng));
  // Each cell is max(8, labelWidth) wide and 8+7=15 tall; 2 stacked rows -> height 15 + 2 + 15 = 32
  assert.equal(pImg.h, 32);
  assert.ok(pImg.w > 16, `2 side-by-side labelled cells expected wider than 16, got ${pImg.w}`);

  // 4. pxl shot --cols 2 packs 4 entries into a 2x2 labelled grid in one shot
  const colsPng = join(dir, "cols.png");
  const sCols = await run(["shot", mainFile, "m_wolf_s", "m_wolf_w", "m_horse_s", "m_horse_w", "--cols", "2", "--scale", "1", "--quiet", "--out", colsPng]);
  assert.equal(sCols.code, 0);
  const cImg = decodePng(readFileSync(colsPng));
  assert.equal(cImg.h, 32);
  assert.equal(cImg.w, pImg.w, "a+b c+d and a b c d --cols 2 produce identical 2x2 layout");
  assert.equal(sCols.out.split("\n").length, 1, "--quiet prints a single compact path line when there are no warnings");

  // 5. pxl build --quiet suppresses per-asset chatter while preserving static-GIF notes and summary
  const bQuiet = await run(["build", mainFile, "--no-preview", "--quiet", "--out", join(dir, "out")]);
  assert.equal(bQuiet.code, 0);
  assert.doesNotMatch(bQuiet.out, /sprite m_wolf_s/);
  assert.match(bQuiet.out, /static_a.*-- static: all 3 frames identical/);
  assert.match(bQuiet.out, /-> .* \(6 written\)/);
});

test("include idempotency, look3d scoping across includes, kit-generated check coverage, and early map clash warnings", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-w1-"));
  try {
    // 1. Style file (pure palette/ramps/look3d) included in a diamond across `as` runs once and replays pal/ramps/look3d;
    //    an asset-defining file runs once under the same `as`, errors under conflicting `as`;
    //    and a non-shared library's own look3d({ mats }) stays scoped and does not leak into the caller.
    writeFileSync(join(dir, "style.px.js"), `
const STYLE_VER = 1
pal({ k: "#111111", r: "#cc3333", g: "#33aa33", w: "#eeeeee" })
ramps("krw", "kgw")
look3d({ mats: { wood: "krw" } })`);
    writeFileSync(join(dir, "part.px.js"), `
const PART_VER = 1
pal({ k: "#111111", r: "#cc3333" })
sprite("tag_part", "r")`);
    writeFileSync(join(dir, "kitlib.px.js"), `
include("./style.px.js", { palette: true })
look3d({ mats: { leaked: "kgw" } })
function makeHero(name) {
  rig3d(name, {
    headings: ["s"], ink: "k", blocks: true,
    moves: {
      idle: { frames: 1, pose: () => ({}) },
      reach: { frames: 1, pose: () => ({ hands: [[0, 0, -2], [18, 0, 0]] }) },
    },
  })
  views(name + "_v", sdf.sphere(0.4).mat("wood"), { n: 8, ink: "k" })
  group(name + "_g", [name + "_idle_s"])
}`);
    const mainFile = join(dir, "main.px.js");
    writeFileSync(mainFile, `
include("./style.px.js", { palette: true })
include("./part.px.js", { as: "pt", palette: true })
include("./part.px.js", { as: "pt", palette: true })
include("./kitlib.px.js", { as: "kit" })
makeHero("hero")
sprite("from_style", { w: 12, h: 12 }, surface(sdf.sphere(0.35).at(0, 0, 0.35).mat("wood"), { view: "side", ppm: 12 }))
sprite("box", { w: 4, h: 4 }, rect(0, 0, 4, 4, "r"), bump("hybrid"))
sprite("box_n", "rr")`);

    const p = loadProject(mainFile);
    // Replayed style.px.js look3d({ mats: { wood } }) works in mainFile
    assert.ok(p.image("from_style").bounds() !== null, "shared palette: true include replays look3d mats");

    // Non-shared kitlib.px.js look3d({ mats: { leaked } }) did NOT leak into caller
    const leakFile = join(dir, "leak.px.js");
    writeFileSync(leakFile, `include("./style.px.js", { palette: true })\ninclude("./kitlib.px.js", { as: "kit" })\nsprite("bad_leak", { w: 12, h: 12 }, surface(sdf.sphere(0.35).at(0, 0, 0.35).mat("leaked"), { view: "side", ppm: 12 }))`);
    assert.throws(() => loadProject(leakFile).image("bad_leak"), /material 'leaked'/);

    // Conflicting `as` name for the same asset-defining included file still throws
    const conflictFile = join(dir, "conflict.px.js");
    writeFileSync(conflictFile, `include("./part.px.js", { as: "pt", palette: true })\ninclude("./part.px.js", { as: "other", palette: true })`);
    assert.throws(() => loadProject(conflictFile), /two include paths|already been declared/);

    // 2. pxl check covers kit-generated figures and views, and warns early on box + box_n clash
    const chk = checkProject(p, { file: mainFile });
    assert.match(chk.coverage, /figures' feet/);
    assert.match(chk.coverage, /views' rows/);
    assert.ok(chk.lines.some((l) => l.includes("hero") && l.includes("arm longer than its bones")), chk.lines.join("\n"));
    assert.ok(chk.lines.some((l) => l.includes("normal map") && l.includes("box_n")), chk.lines.join("\n"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Project cacheBytes LRU eviction and evict(name) bound cache memory and rebuild cleanly on demand", () => {
  const src = `pal({ k: "#111111", r: "#cc3333", g: "#33aa33" })
let built = 0
for (let i = 0; i < 6; i++) sprite("s" + i, { w: 32, h: 32 }, (c) => { built++; c.rect(0, 0, 32, 32, i % 2 ? "r" : "g"); })
sprite("count", { w: 1, h: 1 }, (c) => c.px(0, 0, built > 6 ? "r" : "g"))`;
  // Each 32x32 RGBA Img is ~4 KB. Setting cacheBytes to 9 KB holds at most 2 images before evicting oldest.
  const p = loadSource(src, "lru.px.js", { cacheBytes: 9000 });
  for (let i = 0; i < 6; i++) assert.equal(p.image("s" + i).w, 32);
  // s0 was evicted by LRU, so requesting s0 again rebuilds it (incrementing `built` past 6)
  assert.equal(p.image("s0").get(0, 0), p.pal.resolve("g"));
  assert.equal(p.image("count").get(0, 0), p.pal.resolve("r"), "evicted asset rebuilt cleanly on demand");

  // Explicit p.evict(name) drops frame-0 cache entry and rebuilds on next read
  const p2 = loadSource(`pal({ r: "#cc3333", g: "#33aa33" })
let n = 0
sprite("a", { w: 4, h: 4 }, (c) => { n++; c.rect(0, 0, 4, 4, n === 1 ? "r" : "g"); })`, "ev.px.js");
  assert.equal(p2.image("a").get(0, 0), p2.pal.resolve("r"));
  assert.equal(p2.image("a").get(0, 0), p2.pal.resolve("r"), "cached before evict");
  p2.evict("a");
  assert.equal(p2.image("a").get(0, 0), p2.pal.resolve("g"), "rebuilt after evict");
});

test("Wave C CLI: log(), multi-name ascii, compare --anchor/auto-anchor, shot --vs <dir> & --gif --vs, normWinSpec, build --profile slowest files", async () => {
  const { normWinSpec } = await import("../src/node/cli.ts");
  assert.equal(normWinSpec("/c/projects/art.px.js:hero"), "C:/projects/art.px.js:hero");
  assert.equal(normWinSpec("/d/foo/bar.png"), "D:/foo/bar.png");
  assert.equal(normWinSpec("relative/a.px.js:s"), "relative/a.px.js:s");

  const dir = mkdtempSync(join(tmpdir(), "pxl-wc-"));
  const run = async (argv: string[]) => {
    const out: string[] = [], logFn = console.log;
    console.log = (s: string) => out.push(String(s));
    try { const code = await main(argv); return { code, out: out.join("\n") }; } finally { console.log = logFn; }
  };
  try {
    const f1 = join(dir, "a.px.js");
    writeFileSync(f1, `pal({ k: "#111111", r: "#cc3333", g: "#33aa33", w: "#eeeeee" })
log("hello-from-dsl", 42)
sprite("s1", { w: 4, h: 4, pivot: [2, 4] }, rect(1, 1, 2, 3, "r"))
sprite("s2", { w: 8, h: 6, pivot: [4, 6] }, rect(3, 3, 2, 3, "g"))
anim("mv", { w: 4, h: 4, frames: 2, fps: 4 }, (c, fi) => c.px(fi, 0, "r"))`);
    const out1 = join(dir, "out1"), out2 = join(dir, "out2");

    // 1. log() printed by build & shot + profileReport reports slowest files written
    const b1 = await run(["build", f1, "--no-preview", "--profile", "--out", out1]);
    assert.equal(b1.code, 0);
    assert.match(b1.out, /hello-from-dsl 42/);
    const { profileReport } = await import("../src/node/profile.ts");
    const rep = profileReport({ nodes: [{ id: 1, callFrame: { functionName: "(root)", url: "", lineNumber: -1 } }], samples: [1], timeDeltas: [1000] } as never, [], [], undefined, undefined, undefined, 10, [{ file: "anims/hero.gif", bytes: 245000, ms: 42 }]);
    assert.match(rep, /slowest files written: anims\/hero\.gif \(239 KB, 42 ms\)/);
    const shLog = await run(["shot", f1, "s1", "--scale", "1", "--out", join(dir, "s1.png")]);
    assert.equal(shLog.code, 0);
    assert.match(shLog.out, /hello-from-dsl 42/);

    // 2. Multi-name pxl ascii
    const asc = await run(["ascii", f1, "s1", "s2", "--trim"]);
    assert.equal(asc.code, 0);
    assert.match(asc.out, /=== s1 ===/);
    assert.match(asc.out, /=== s2 ===/);

    // 3. pxl compare auto-anchor for differing-size pivoted assets & explicit --anchor
    const cmpAuto = await run(["compare", f1, "s1", "s2", "--pixels"]);
    assert.equal(cmpAuto.code, 0);
    assert.match(cmpAuto.out, /aligned by pivot/i);
    const cmpExp = await run(["compare", f1, "s1", "s2", "--anchor"]);
    assert.equal(cmpExp.code, 0);
    assert.match(cmpExp.out, /aligned by pivot/i);

    // 4. pxl shot --vs <dir> and pxl shot --gif --vs <file|dir>
    const f2 = join(dir, "b.px.js");
    writeFileSync(f2, `pal({ k: "#111111", r: "#cc3333", g: "#33aa33", w: "#eeeeee" })
sprite("s1", { w: 4, h: 4, pivot: [2, 4] }, rect(1, 1, 2, 3, "w"))
anim("mv", { w: 4, h: 4, frames: 2, fps: 4 }, (c, fi) => c.px(fi, 1, "g"))`);
    const vsDir = await run(["shot", f2, "s1", "--vs", out1, "--diff", "--scale", "1", "--out", join(dir, "vsdir.png")]);
    assert.equal(vsDir.code, 0);
    assert.match(vsDir.out, /changed/);
    const vsGif = await run(["shot", f2, "mv", "--gif", "--vs", out1, "--scale", "1", "--out", join(dir, "vsgif.gif")]);
    assert.equal(vsGif.code, 0);
    assert.ok(existsSync(join(dir, "vsgif.gif")));
    assert.ok(decodeGif(readFileSync(join(dir, "vsgif.gif"))).frames.length >= 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Wave D 3D formats: .stl (ASCII, binary, VisCAM color, analyzeMesh, shot & study), 3DGS .ply (SH0-3, sdf.splats, cast shadows), Blender CLI (--dry + mocked exec)", async () => {
  const { loadModel3d, analyzeMesh } = await import("../src/node/model3d.ts");
  const { parsePlySplats } = await import("../src/core/files3d.ts");
  const { blenderArgs, exportBlendToGlb, importGlbToBlend } = await import("../src/node/blender.ts");

  const dir = mkdtempSync(join(tmpdir(), "pxl-wd-"));
  const run = async (argv: string[]) => {
    const out: string[] = [], logFn = console.log;
    console.log = (s: string) => out.push(String(s));
    try { const code = await main(argv); return { code, out: out.join("\n") }; } finally { console.log = logFn; }
  };
  try {
    // 1. Build a watertight unit cube in Z-up (x: -0.5..0.5, y: -0.5..0.5, z: 0..1) as both ASCII and VisCAM colored binary STL
    const cubeTris: [number[], number[], number[]][] = [
      [[-0.5,-0.5,0],[0.5,0.5,0],[0.5,-0.5,0]], [[-0.5,-0.5,0],[-0.5,0.5,0],[0.5,0.5,0]], // bottom z=0
      [[-0.5,-0.5,1],[0.5,-0.5,1],[0.5,0.5,1]], [[-0.5,-0.5,1],[0.5,0.5,1],[-0.5,0.5,1]], // top z=1
      [[-0.5,-0.5,0],[0.5,-0.5,0],[0.5,-0.5,1]], [[-0.5,-0.5,0],[0.5,-0.5,1],[-0.5,-0.5,1]], // front y=-0.5
      [[-0.5,0.5,0],[0.5,0.5,1],[0.5,0.5,0]], [[-0.5,0.5,0],[-0.5,0.5,1],[0.5,0.5,1]], // back y=0.5
      [[-0.5,-0.5,0],[-0.5,-0.5,1],[-0.5,0.5,1]], [[-0.5,-0.5,0],[-0.5,0.5,1],[-0.5,0.5,0]], // left x=-0.5
      [[0.5,-0.5,0],[0.5,0.5,1],[0.5,-0.5,1]], [[0.5,-0.5,0],[0.5,0.5,0],[0.5,0.5,1]], // right x=0.5
    ];
    const asciiLines = ["solid cube"];
    for (const [a, b, c] of cubeTris) {
      asciiLines.push(`  facet normal 0 0 1`, `    outer loop`, `      vertex ${a.join(" ")}`, `      vertex ${b.join(" ")}`, `      vertex ${c.join(" ")}`, `    endloop`, `  endfacet`);
    }
    asciiLines.push("endsolid cube");
    const asciiStl = join(dir, "cube_ascii.stl");
    writeFileSync(asciiStl, asciiLines.join("\n"));

    const binBuf = Buffer.alloc(84 + cubeTris.length * 50);
    binBuf.write("VisCAM binary stl test", 0, "ascii");
    binBuf.writeUInt32LE(cubeTris.length, 80);
    cubeTris.forEach(([a, b, c], ti) => {
      const off = 84 + ti * 50;
      const vs = [...a, ...b, ...c];
      for (let i = 0; i < 9; i++) binBuf.writeFloatLE(vs[i], off + 12 + i * 4);
      // VisCAM valid bit (0x8000) + pure red (r=31, g=0, b=0) in RGB555: (31 << 10) | 0x8000
      binBuf.writeUInt16LE(0x8000 | (31 << 10), off + 48);
    });
    const binStl = join(dir, "cube_bin.stl");
    writeFileSync(binStl, binBuf);

    const mAscii = loadModel3d(asciiStl);
    const mBin = loadModel3d(binStl);
    assert.equal(mAscii.triangles, 12);
    assert.equal(mBin.triangles, 12);
    const mat0 = mBin.mats[mBin.matIds[0]];
    assert.ok(mat0 && mat0.r > 240 && mat0.g < 10 && mat0.b < 10, `VisCAM 16-bit binary STL face color decoded (${JSON.stringify(mat0)})`);
    const stats = analyzeMesh(mAscii);
    assert.equal(stats.watertight, true, "unit cube STL is watertight");
    assert.equal(stats.boundaryEdges, 0);
    assert.ok(Math.abs(stats.volume - 1) < 1e-4, `unit cube volume ~1, got ${stats.volume}`);
    assert.ok(stats.symmetry > 0.95, `symmetric cube L/R symmetry > 0.95, got ${stats.symmetry}`);

    // pxl shot & pxl study on .stl
    const stlShot = await run(["shot", binStl, "--dirs", "4", "--size", "48", "--out", join(dir, "stl.png")]);
    assert.equal(stlShot.code, 0);
    assert.ok(existsSync(join(dir, "stl.png")));
    const stlStudy = await run(["study", binStl, "--no-out"]);
    assert.equal(stlStudy.code, 0);
    assert.match(stlStudy.out, /3D MODEL STUDY/);
    assert.match(stlStudy.out, /watertight solid/);
    assert.match(stlStudy.out, /HEIGHT PROFILE/);

    // 2. 3DGS .ply (ASCII with SH degree 1 + binary LE) + sdf.splats("file.ply") + splats(..., { cast })
    const asciiPly = [
      "ply", "format ascii 1.0", "element vertex 2",
      "property float x", "property float y", "property float z",
      "property float f_dc_0", "property float f_dc_1", "property float f_dc_2",
      "property float f_rest_0", "property float f_rest_1", "property float f_rest_2",
      "property float f_rest_3", "property float f_rest_4", "property float f_rest_5",
      "property float f_rest_6", "property float f_rest_7", "property float f_rest_8",
      "property float opacity",
      "property float scale_0", "property float scale_1", "property float scale_2",
      "property float rot_0", "property float rot_1", "property float rot_2", "property float rot_3",
      "end_header",
      "0 0.5 0 1.5 -1.5 -1.5 0.5 0 0 0 0 0 0 0 0 3.0 -1.6 -1.6 -1.6 1 0 0 0",
      "0.3 0.5 0 -1.5 1.5 -1.5 0 0 0 0 0 0 0 0 0 3.0 -1.6 -1.6 -1.6 1 0 0 0",
    ].join("\n") + "\n";
    const plyPath = join(dir, "cloud.ply");
    writeFileSync(plyPath, asciiPly);
    const spSet = parsePlySplats(readFileSync(plyPath));
    assert.equal(spSet.n, 2);
    assert.equal(spSet.shDeg, 1, "detects SH degree 1 from 9 f_rest coefficients");
    assert.ok(spSet.shRest && spSet.shRest.length === 18);

    const artPly = join(dir, "splat_art.px.js");
    writeFileSync(artPly, `pal({ k: "#111111", r: "#cc3333", g: "#33aa33", w: "#eeeeee", s: "#444444" })
ramps("krw", "kgw")
const S = sdf.splats("cloud.ply")
sprite("plain", { w: 32, h: 32, bg: "w" }, splats(S, { view: "side", ppm: 16, at: [16, 26] }))
sprite("casted", { w: 32, h: 32, bg: "w" }, splats(S, { view: "side", ppm: 16, at: [16, 26], cast: "s" }))`);
    const pSplat = loadProject(artPly);
    const imPlain = pSplat.image("plain"), imCast = pSplat.image("casted");
    const sCol = pSplat.pal.resolve("s")!;
    assert.equal([...imPlain.data].filter((c) => c === sCol).length, 0);
    assert.ok([...imCast.data].filter((c) => c === sCol).length > 2, "splats(..., { cast }) draws ground cast shadow");

    // 3. Headless Blender bridge (--dry and mocked exec)
    const fakeBlend = join(dir, "prop.blend"), fakeGlb = join(dir, "prop.glb");
    writeFileSync(fakeBlend, "BLENDER-v300");
    writeFileSync(fakeGlb, "glTF");
    const args = blenderArgs("export", fakeBlend, fakeGlb, { pitch: 25, frame: 3, dirs: 5, size: 128 });
    assert.ok(args.includes("--background") && args.includes("--python") && args.includes("--mode") && args.includes("export"));
    const dryRes = await run(["blender", fakeBlend, "--dry"]);
    assert.equal(dryRes.code, 0);
    assert.match(dryRes.out, /--background.*--python.*blender_pxl\.py/);
    const mockExport = exportBlendToGlb(fakeBlend, join(dir, "out.glb"), {
      bin: "blender-mock",
      exec: (_bin, a) => { const idx = a.indexOf("--out"); writeFileSync(a[idx + 1], "glTF-mock"); return { status: 0, stdout: "ok", stderr: "" }; },
    });
    assert.ok(existsSync(mockExport.out));
    const mockImport = importGlbToBlend(fakeGlb, join(dir, "out.blend"), {
      bin: "blender-mock",
      exec: (_bin, a) => { const idx = a.indexOf("--out"); writeFileSync(a[idx + 1], "BLENDER-mock"); return { status: 0, stdout: "ok", stderr: "" }; },
    });
    assert.ok(existsSync(mockImport.out));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Wave E CLI: pxl study --px 1 and frame-folder PNG sequence input", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-we-"));
  const run = async (argv: string[]) => {
    const out: string[] = [], logFn = console.log;
    console.log = (s: string) => out.push(String(s));
    try { const code = await main(argv); return { code, out: out.join("\n") }; } finally { console.log = logFn; }
  };
  try {
    const seqDir = join(dir, "frames");
    mkdirSync(seqDir);
    for (let f = 0; f < 6; f++) {
      const im = new Img(32, 24);
      im.fill(pack(24, 28, 40));
      for (let y = 8; y < 14; y++) for (let x = 2 + f * 4; x < 8 + f * 4; x++) im.set(x, y, pack(230, 80, 60));
      writePng(join(seqDir, `frame_${f + 1}.png`), im);
    }
    const rFolder = await run(["study", seqDir, "--fps", "10", "--px", "1", "--no-out"]);
    assert.equal(rFolder.code, 0);
    assert.match(rFolder.out, /6 frames/);
    assert.match(rFolder.out, /pixel art/);
    assert.match(rFolder.out, /right at 4\.00 px\/frame/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("CLI review ergonomics: --bg, --labels (PNG rows & uniform GIF grids + globs), --yaw 3D, build --share --bg, and friendly hints", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-rev-"));
  const run = async (argv: string[]) => {
    const out: string[] = [], err: string[] = [], logFn = console.log, errFn = console.error;
    console.log = (s: string) => out.push(String(s));
    console.error = (s: string) => err.push(String(s));
    try { const code = await main(argv); return { code, out: out.join("\n"), err: err.join("\n") }; }
    finally { console.log = logFn; console.error = errFn; }
  };
  try {
    const file = join(dir, "art.px.js");
    writeFileSync(file, `use("pico8")
sprite("hero_idle", { w: 4, h: 4 }, (c) => c.px(2, 2, "8"))
anim("hero_a", { w: 4, h: 4, frames: 2, fps: 8 }, (c) => c.px(1 + c.frame, 2, "8"))
anim("hero_b", { w: 6, h: 5, frames: 2, fps: 8 }, (c) => c.px(2 + c.frame, 3, "b"))
`);
    const bgHex = "#363a44", bgPx = pack(0x36, 0x3a, 0x44);

    // 1. shot --bg on PNG and --labels on multi-row --frames all
    const pngPlain = join(dir, "plain.png"), pngLabeled = join(dir, "labeled.png");
    const rPlain = await run(["shot", file, "hero_a", "hero_b", "--frames", "all", "--scale", "1", "--bg", bgHex, "--out", pngPlain]);
    assert.equal(rPlain.code, 0, rPlain.err);
    const rLab = await run(["shot", file, "hero_a", "hero_b", "--frames", "all", "--scale", "1", "--bg", bgHex, "--labels", "--out", pngLabeled]);
    assert.equal(rLab.code, 0, rLab.err);
    const imPlain = decodePng(readFileSync(pngPlain)), imLab = decodePng(readFileSync(pngLabeled));
    assert.equal(imPlain.get(0, 0), bgPx, "transparent sprite pixel matted onto --bg");
    assert.ok(imLab.w > imPlain.w, "--labels adds a left label gutter to multi-row PNG shots");

    // 2. shot --gif --cols 2 --labels --bg (uniform cells across mixed sizes + glob expansion)
    const gifPath = join(dir, "grid.gif");
    const rGif = await run(["shot", file, "hero_*", "--gif", "--cols", "2", "--labels", "--bg", bgHex, "--scale", "1", "--out", gifPath]);
    assert.equal(rGif.code, 0, rGif.err);
    const g = decodeGif(readFileSync(gifPath));
    assert.match(rGif.out, /across: hero_idle, hero_a, hero_b/, "glob expands into individual clips under --gif");
    assert.ok(g.frames.length >= 2, "expanded glob animates");
    assert.equal(g.frames[0].img.get(0, 0), bgPx, "GIF cell background matches --bg");
    // 3 cells in 2 columns -> 2 rows, each cell uniformly padded to max(6, labelW) x (5 + 7)
    assert.ok(g.h >= (5 + 7) * 2 + 2, `2 uniform labelled rows expected, got h=${g.h}`);

    // 3. build --share 2 --bg #363a44 vs default transparent share
    const outTrans = join(dir, "out_t"), outBg = join(dir, "out_bg");
    assert.equal((await run(["build", file, "--out", outTrans, "--share", "2", "--no-preview", "--quiet"])).code, 0);
    assert.equal((await run(["build", file, "--out", outBg, "--share", "2", "--bg", bgHex, "--no-preview", "--quiet"])).code, 0);
    const shPngT = decodePng(readFileSync(join(outTrans, "share", "hero_idle.png")));
    const shPngB = decodePng(readFileSync(join(outBg, "share", "hero_idle.png")));
    const shGifB = decodeGif(readFileSync(join(outBg, "share", "hero_a.gif")));
    assert.equal(shPngT.get(0, 0), TRANSPARENT, "default --share keeps corners transparent");
    assert.equal(shPngB.get(0, 0), bgPx, "--share --bg composites PNG corners onto bg");
    assert.equal(shGifB.frames[0].img.get(0, 0), bgPx, "--share --bg composites GIF corners onto bg");

    // 4. 3D model shot & study with --yaw and --bg (asymmetric rectangular slab: 2 wide x 0.4 deep x 1 tall)
    const objPath = join(dir, "slab.obj");
    writeFileSync(objPath, [
      "v -1 0 -0.2", "v 1 0 -0.2", "v 1 1 -0.2", "v -1 1 -0.2",
      "v -1 0 0.2", "v 1 0 0.2", "v 1 1 0.2", "v -1 1 0.2",
      "f 1 2 3 4", "f 5 8 7 6", "f 1 5 6 2", "f 4 3 7 8", "f 1 4 8 5", "f 2 6 7 3",
    ].join("\n") + "\n");
    const m0 = join(dir, "m0.png"), m90 = join(dir, "m90.png");
    assert.equal((await run(["shot", objPath, "--dirs", "1", "--size", "32", "--scale", "1", "--bg", bgHex, "--out", m0])).code, 0);
    assert.equal((await run(["shot", objPath, "--dirs", "1", "--size", "32", "--scale", "1", "--bg", bgHex, "--yaw", "90", "--out", m90])).code, 0);
    const im0 = decodePng(readFileSync(m0)), im90 = decodePng(readFileSync(m90));
    assert.equal(im0.get(0, 0), bgPx, "3D turnaround shot uses --bg fill");
    const fgCols = (im: Img) => {
      let minX = im.w, maxX = -1;
      for (let y = 0; y < 32; y++) for (let x = 0; x < im.w; x++) if (im.get(x, y) !== bgPx) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
      return maxX - minX + 1;
    };
    assert.ok(fgCols(im0) > fgCols(im90) * 2, `--yaw 90 rotates slab edge-on: yaw0=${fgCols(im0)}px vs yaw90=${fgCols(im90)}px`);
    const stYaw = await run(["study", objPath, "--dirs", "1", "--size", "32", "--yaw", "90", "--bg", bgHex, "--no-out"]);
    assert.equal(stYaw.code, 0, stYaw.err);

    // 5. Friendly CLI hints for ascii --only and unknown commands
    const rAsc = await run(["ascii", file, "--only", "hero_idle"]);
    assert.equal(rAsc.code, 1);
    assert.match(rAsc.err, /asset names positionally/);
    const rRen = await run(["render", file]);
    assert.equal(rRen.code, 2);
    assert.match(rRen.err, /did you mean 'build' or 'shot'/);
    const rTypo = await run(["shott", file]);
    assert.equal(rTypo.code, 2);
    assert.match(rTypo.err, /did you mean 'shot'/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Wave 5 CLI diagnostics: shot --gif --hold, --bands H, --depth, --vs multi --at, and describe FRAMES cx", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-w5-"));
  const run = async (argv: string[]) => {
    const out: string[] = [], err: string[] = [], logFn = console.log, errFn = console.error;
    console.log = (s: string) => out.push(String(s));
    console.error = (s: string) => err.push(String(s));
    try { const code = await main(argv); return { code, out: out.join("\n"), err: err.join("\n") }; }
    finally { console.log = logFn; console.error = errFn; }
  };
  try {
    const fileA = join(dir, "a.px.js"), fileB = join(dir, "b.px.js");
    writeFileSync(fileA, `use("pico8")
anim("short_mv", { w: 4, h: 4, ms: [100, 100] }, (c) => c.rect(0, 0, 4, 4, c.frame === 0 ? "8" : "b"))
anim("long_mv",  { w: 4, h: 4, ms: [100, 100, 100] }, (c) => c.rect(c.frame, 1, 2, 2, "7"))
sprite("ball3d", { w: 12, h: 12 }, surface(sdf.sphere(4).mat("s"), { view: "side", ppm: 1, at: [6, 6], mats: { s: "287" }, outline: "0" }), (c) => c.px(1, 1, "9"))
sprite("flat2d", { w: 12, h: 12 }, (c) => { c.rect(1, 1, 4, 4, "8"); c.rect(7, 1, 4, 4, "b") })
`);
    writeFileSync(fileB, `use("pico8")
sprite("flat2d", { w: 12, h: 12 }, (c) => { c.rect(1, 1, 4, 4, "8"); c.rect(7, 1, 4, 4, "7") })
`);

    // 1. shot --gif --hold holds shorter clip at its final frame instead of cutting mid-loop
    const gifLoop = join(dir, "loop.gif"), gifHold = join(dir, "hold.gif");
    const rLoop = await run(["shot", fileA, "short_mv", "long_mv", "--gif", "--scale", "1", "--out", gifLoop]);
    assert.equal(rLoop.code, 0, rLoop.err);
    assert.match(rLoop.out, /hint: shorter clips cut mid-loop/);
    const rHold = await run(["shot", fileA, "short_mv", "long_mv", "--gif", "--hold", "--scale", "1", "--out", gifHold]);
    assert.equal(rHold.code, 0, rHold.err);
    assert.match(rHold.out, /the shorter held at their last frame/);
    assert.doesNotMatch(rHold.out, /hint: shorter clips cut/);
    const gLoop = decodeGif(readFileSync(gifLoop)), gHold = decodeGif(readFileSync(gifHold));
    // At t=200ms (frame 2): short_mv restarted to frame 0 ("8" red) under loop, but held frame 1 ("b" green) under --hold!
    assert.notEqual(gLoop.frames[2].img.get(0, 0), gHold.frames[2].img.get(0, 0));
    assert.equal(gHold.frames[1].img.get(0, 0), gHold.frames[2].img.get(0, 0), "--hold keeps short_mv at its last frame during t=200..300ms");
    // --hold without --gif errors cleanly
    const rHoldErr = await run(["shot", fileA, "short_mv", "--hold"]);
    assert.equal(rHoldErr.code, 1);
    assert.match(rHoldErr.err, /--hold is for shot --gif/);

    // 2. shot <tall.png> --bands H slices oversized reference PNG into exact native-pixel horizontal bands
    const tallPng = join(dir, "refsheet.png");
    const tall = new Img(20, 45).fill(pack(0x20, 0x30, 0x40));
    tall.set(5, 25, pack(0xff, 0x00, 0x00));
    writePng(tallPng, tall);
    const bandDir = join(dir, "bands");
    const rBands = await run(["shot", tallPng, "--bands", "20", "--out", bandDir]);
    assert.equal(rBands.code, 0, rBands.err);
    assert.match(rBands.out, /3 bands \(20x45 sliced every 20 px, 1x\)/);
    const b0 = decodePng(readFileSync(join(bandDir, "refsheet_0.png")));
    const b1 = decodePng(readFileSync(join(bandDir, "refsheet_1.png")));
    const b2 = decodePng(readFileSync(join(bandDir, "refsheet_2.png")));
    assert.deepEqual([b0.h, b1.h, b2.h], [20, 20, 5]);
    assert.equal(b1.get(5, 5), pack(0xff, 0x00, 0x00), "band 1 preserves exact native pixel at y=25");

    // 3. shot --depth renders 3D surface depth gradient + amber overlay marker, and notes 2D assets
    const d3d = join(dir, "d3d.png"), d2d = join(dir, "d2d.png");
    const rD3 = await run(["shot", fileA, "ball3d", "--depth", "--scale", "1", "--out", d3d]);
    assert.equal(rD3.code, 0, rD3.err);
    assert.match(rD3.out, /below: 3D depth/);
    assert.doesNotMatch(rD3.out, /has no 3D depth buffer/);
    const imD3 = decodePng(readFileSync(d3d));
    assert.equal(imD3.h, 12 + 2 + 12, "color row + 2px gap + depth row");
    // 2D overlay pixel at (1, 1) on the depth row (y = 14 + 1 = 15) is marked in amber (#e6a438)
    assert.equal(imD3.get(1, 15), pack(0xe6, 0xa4, 0x38), "2D overlay pixel without depth renders in amber");
    // Center of sphere (6, 6 -> y=20) has bright grayscale depth (nearest surface > far rim)
    const cCenter = imD3.get(6, 20) >>> 24;
    assert.ok(cCenter > 200, `nearest sphere center should be bright grayscale, got ${cCenter}`);
    const rD2 = await run(["shot", fileA, "flat2d", "--depth", "--scale", "1", "--out", d2d]);
    assert.equal(rD2.code, 0, rD2.err);
    assert.match(rD2.out, /has no 3D depth buffer/);

    // 4. shot --vs with multiple --at regions builds baseline once with side-by-side columns
    const vsMulti = join(dir, "vs_multi.png");
    const rVs = await run(["shot", fileB, "flat2d", "--vs", fileA, "--at", "1,1,4,4", "--at", "7,1,4,4", "--diff", "--scale", "1", "--out", vsMulti]);
    assert.equal(rVs.code, 0, rVs.err);
    assert.match(rVs.out, /columns: 1,1,4,4 \| 7,1,4,4/);
    const imVs = decodePng(readFileSync(vsMulti));
    assert.equal(imVs.w, 4 + 2 + 4, "two 4px --at columns separated by 2px gap");
    assert.equal(imVs.h, 4 + 2 + 4 + 2 + 4, "was + now + diff rows");

    // 5. describe on an animated asset emits compact FRAMES per-frame bounds and cx/delta-cx summary
    const rDesc = await run(["describe", fileA, "long_mv", "--no-out"]);
    assert.equal(rDesc.code, 0, rDesc.err);
    assert.match(rDesc.out, /FRAMES \(3 frames, 300 ms;/);
    assert.match(rDesc.out, /f0 \(100ms\): x 0-1, y 1-2 \(2x2\), cx=0\.5/);
    assert.match(rDesc.out, /f1 \(100ms\): x 1-2, y 1-2 \(2x2\), cx=1\.5 \(\+1\.0\)/);
    assert.match(rDesc.out, /f2 \(100ms\): x 2-3, y 1-2 \(2x2\), cx=2\.5 \(\+1\.0\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
