import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pack } from "../src/core/color.ts";
import { Img } from "../src/core/image.ts";
import { decodePng, encodePng } from "../src/node/png.ts";
import { serve } from "../src/node/server.ts";

test("serve(folder): discovers *.px.js, skips included libs, isolates errors, disambiguates duplicates", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-serve-folder-"));
  try {
    writeFileSync(join(dir, "shared.px.js"), `
      pal({ r: "#d04040" })
      sprite("_helper", { w: 4, h: 4 }, rect(0, 0, 4, 4, "r"))
    `);
    writeFileSync(join(dir, "alpha.px.js"), `
      include("shared.px.js")
      pal({ g: "#30b050" })
      sprite("hero", { w: 8, h: 8 }, rect(1, 1, 6, 6, "g"))
      sprite("only_a", { w: 6, h: 6 }, rect(0, 0, 6, 6, "g"))
    `);
    writeFileSync(join(dir, "beta.px.js"), `
      pal({ b: "#3060d0" })
      sprite("hero", { w: 8, h: 8 }, rect(2, 2, 4, 4, "b"))
    `);
    writeFileSync(join(dir, "broken.px.js"), `
      sprite("boom", { w: 4, h: 4 }, () => { throw new Error("kaboom") })
      this is a syntax error {{{
    `);

    const s = await serve(dir, { port: 0, out: false, log: () => {} });
    try {
      const state = await fetch(`${s.url}api/state`).then((r) => r.json()) as {
        folder?: boolean;
        assets: { name: string; file?: string; dup?: boolean }[];
        errors: { message: string }[];
        canFeedback: boolean;
      };
      assert.equal(state.folder, true);
      assert.equal(state.canFeedback, true);
      const names = state.assets.map((a) => a.name).sort();
      // shared.px.js is included by alpha.px.js so it must be skipped; duplicate "hero" becomes alpha:hero / beta:hero
      assert.deepEqual(names, ["alpha:hero", "beta:hero", "only_a"]);
      assert.ok(state.assets.find((a) => a.name === "alpha:hero")?.dup);
      assert.equal(state.assets.find((a) => a.name === "alpha:hero")?.file, "alpha.px.js");
      assert.equal(state.assets.find((a) => a.name === "beta:hero")?.file, "beta.px.js");
      assert.ok(state.errors.some((e) => e.message.includes("broken.px.js")), "broken file error isolated");

      const assetRes = await fetch(`${s.url}api/asset?name=alpha:hero`);
      assert.equal(assetRes.status, 200);
      const payload = await assetRes.json() as { name: string; w: number; h: number; file?: string };
      assert.equal(payload.name, "alpha:hero");
      assert.equal(payload.w, 8);
      assert.equal(payload.h, 8);
      assert.equal(payload.file, "alpha.px.js");
    } finally {
      s.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("POST /api/feedback: saves JSON + PNGs with 3D part, source step/loc, palette vs markup paint, and validates inputs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-feedback-"));
  const outDir = join(dir, "out");
  try {
    writeFileSync(join(dir, "art.px.js"), `
      pal({ k: "#181425", r: "#d04040", R: "#f08080", b: "#3060c0", B: "#70a0f0" })
      ramps("rR", "bB")
      sprite("gem", { w: 12, h: 12 },
        rect(2, 2, 8, 8, "r"),
        rect(4, 4, 4, 4, "b"),
      )
      const F = sdf.union(
        sdf.sphere(0.35).at([0, 0, 0.7]).mat("red").part("core"),
        sdf.box([0.5, 0.5, 0.25]).at([0, 0, 0.15]).mat("blue").part("plinth"),
      )
      sprite("statue", { w: 24, h: 24 },
        surface(F, { view: { kind: "side", pitch: 25 }, ppm: 18, mats: { red: "rR", blue: "bB" }, outline: "k" }),
      )
    `);

    const s = await serve(join(dir, "art.px.js"), { port: 0, out: outDir, preview: false, log: () => {} });
    try {
      // 1. 2D sprite feedback with 1 palette-color pixel and 2 markup-color pixels + 2 pins
      const marks = new Img(12, 12);
      marks.set(3, 3, pack(0xf0, 0x80, 0x80, 255)); // palette key "R"
      marks.set(6, 6, pack(0xff, 0x22, 0x66, 255)); // markup magenta
      marks.set(7, 6, pack(0xff, 0x22, 0x66, 255));
      const res2d = await fetch(`${s.url}api/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          asset: "gem",
          comment: "brighten inner bevel",
          marksPng: `data:image/png;base64,${encodePng(marks).toString("base64")}`,
          paletteHexes: ["#f08080"],
          notes: [
            { x: 5, y: 5, text: "center square" },
            { x: 0, y: 0, text: "empty corner" },
          ],
        }),
      });
      assert.equal(res2d.status, 200);
      const body2d = await res2d.json() as { ok: boolean; jsonPath: string; annotatedPath: string; marksPath: string; currentPath: string; noteCount: number; paintCount: number };
      assert.equal(body2d.ok, true);
      assert.equal(body2d.noteCount, 2);
      assert.equal(body2d.paintCount, 3);
      assert.ok(existsSync(body2d.jsonPath));
      assert.ok(existsSync(body2d.annotatedPath));
      assert.ok(existsSync(body2d.marksPath));
      assert.ok(existsSync(body2d.currentPath));

      const data2d = JSON.parse(readFileSync(body2d.jsonPath, "utf8")) as {
        comment: string;
        notes: { n: number; x: number; y: number; text: string; under: { hex: string; key?: string; step?: string; loc?: string } }[];
        paint: { hex: string; key?: string; kind: string; count: number; bbox: number[] }[];
      };
      assert.equal(data2d.comment, "brighten inner bevel");
      assert.equal(data2d.notes[0].under.key, "b");
      assert.ok(data2d.notes[0].under.step?.includes("rect"), `expected rect step, got ${data2d.notes[0].under.step}`);
      assert.ok(data2d.notes[0].under.loc?.includes("art.px.js"), `expected art.px.js loc, got ${data2d.notes[0].under.loc}`);
      assert.equal(data2d.notes[1].under.hex, "transparent");
      assert.equal(data2d.notes[1].under.key, ".");
      const palPaint = data2d.paint.find((p) => p.kind === "palette");
      const markPaint = data2d.paint.find((p) => p.kind === "markup");
      assert.equal(palPaint?.key, "R");
      assert.equal(palPaint?.count, 1);
      assert.equal(markPaint?.count, 2);
      assert.deepEqual(markPaint?.bbox, [6, 6, 2, 1]);

      const annImg = decodePng(readFileSync(body2d.annotatedPath));
      const mrkImg = decodePng(readFileSync(body2d.marksPath));
      const curImg = decodePng(readFileSync(body2d.currentPath));
      assert.ok(annImg.w >= 24 && annImg.h >= 24);
      assert.equal(mrkImg.w, 12);
      assert.equal(curImg.w, 12);

      // 2. 3D surface() asset feedback enriches pin with `under.part`
      const res3d = await fetch(`${s.url}api/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          asset: "statue",
          notes: [{ x: 12, y: 12, text: "sphere dome" }],
        }),
      });
      assert.equal(res3d.status, 200);
      const body3d = await res3d.json() as { jsonPath: string };
      const data3d = JSON.parse(readFileSync(body3d.jsonPath, "utf8")) as {
        notes: { under: { part?: string; step?: string } }[];
      };
      assert.equal(data3d.notes[0].under.part, "core");
      assert.ok(data3d.notes[0].under.step?.includes("surface"));

      // 3. Validation errors
      const badAsset = await fetch(`${s.url}api/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ asset: "missing" }),
      });
      assert.equal(badAsset.status, 404);

      const wrongSize = new Img(4, 4);
      const badMarks = await fetch(`${s.url}api/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ asset: "gem", marksPng: encodePng(wrongSize).toString("base64") }),
      });
      assert.equal(badMarks.status, 400);

      const badNote = await fetch(`${s.url}api/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ asset: "gem", notes: [{ x: 99, y: 0, text: "oob" }] }),
      });
      assert.equal(badNote.status, 400);
    } finally {
      s.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
