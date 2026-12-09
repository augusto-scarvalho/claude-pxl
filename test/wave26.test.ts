import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Img } from "../src/core/image.ts";
import { oklab, pack } from "../src/core/color.ts";
import { computeCompareMetrics, formatCompareMetrics } from "../src/core/compare-metrics.ts";
import { delightImg } from "../src/core/delight.ts";
import { extractBeats, type BeatsReport } from "../src/node/beats.ts";
import { encodeGif } from "../src/node/gif.ts";
import { writePng } from "../src/node/output.ts";
import { loadProject } from "../src/node/load.ts";
import { main as cliMain } from "../src/node/cli.ts";
import { MCP_TOOLS, handleMcpMessage } from "../src/node/mcp.ts";

async function runCli(argv: string[]): Promise<{ code: number; out: string }> {
  const lines: string[] = [];
  const origLog = console.log, origErr = console.error;
  console.log = (...a: unknown[]) => lines.push(a.map(String).join(" "));
  console.error = (...a: unknown[]) => lines.push(a.map(String).join(" "));
  try {
    const code = await cliMain(argv);
    return { code, out: lines.join("\n") };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

describe("Wave 26: compare --metrics, PNG delight, study --beats & compact MCP server", () => {
  it("computes independent multi-axis metrics (IoU, Chamfer, 5-band widths, OKLab dE)", async () => {
    const a = new Img(20, 20);
    const b = new Img(20, 20);
    const blue = pack(50, 110, 220);
    const teal = pack(40, 180, 160);
    for (let y = 4; y < 16; y++) for (let x = 5; x < 15; x++) a.set(x, y, blue);
    for (let y = 4; y < 16; y++) for (let x = 5; x < 15; x++) b.set(x, y, blue);

    const exact = computeCompareMetrics(a, b);
    assert.equal(exact.iou, 1);
    assert.equal(exact.chamferMean, 0);
    assert.equal(exact.chamferMax, 0);
    assert.equal(exact.oklabMeanDe, 0);
    assert.equal(exact.bands.length, 5);
    assert.equal(exact.sharedColors, 1);

    // Widen top rows of `b` and change color to teal
    for (let y = 4; y < 16; y++) {
      const extra = y < 10 ? 2 : 0;
      for (let x = 5 - extra; x < 15 + extra; x++) b.set(x, y, teal);
    }
    const diff = computeCompareMetrics(a, b);
    assert.ok(diff.iou > 0.6 && diff.iou < 0.95, `expected partial IoU, got ${diff.iou}`);
    assert.ok(diff.chamferMean > 0.2, `expected non-zero Chamfer, got ${diff.chamferMean}`);
    assert.ok(diff.oklabMeanDe > 5, `expected clear OKLab color delta, got ${diff.oklabMeanDe}`);
    assert.equal(diff.sharedColors, 0);
    assert.ok(diff.bands[0].deltaW < 0, `expected top band narrower on left vs widened right: ${diff.bands[0].deltaW}`);
    assert.equal(diff.bands[4].deltaW, 0, "expected bottom band unchanged");

    const text = formatCompareMetrics(diff);
    assert.match(text, /silhouette IoU:/);
    assert.match(text, /outline chamfer:/);
    assert.match(text, /color\/palette \(OKLab\):/);
    assert.match(text, /width bands \(top -> bottom\):/);
  });

  it("delights baked directional lighting on PNG import while preserving outlines and per-material contrast", () => {
    const dir = mkdtempSync(join(tmpdir(), "pxl-w26-delight-"));
    try {
      const img = new Img(32, 32);
      const outline = pack(16, 16, 24); // L < 0.18 -> protected
      // Shaded sphere: left half deep blue steel, right half bright warm gold; strong top-to-bottom directional lighting across BOTH materials
      for (let y = 2; y < 30; y++) {
        for (let x = 2; x < 30; x++) {
          const dx = (x - 15.5) / 13, dy = (y - 15.5) / 13;
          const r2 = dx * dx + dy * dy;
          if (r2 > 1.0) continue;
          if (r2 > 0.84) {
            img.set(x, y, outline);
            continue;
          }
          const shade = Math.max(0.32, Math.min(1.0, 0.72 - 0.38 * dy - 0.12 * dx));
          if (x < 16) {
            // Blue steel (darker material)
            img.set(x, y, pack(Math.round(50 * shade), Math.round(105 * shade), Math.round(205 * shade)));
          } else {
            // Warm gold (brighter material)
            img.set(x, y, pack(Math.round(250 * shade), Math.round(215 * shade), Math.round(90 * shade)));
          }
        }
      }
      const pngPath = join(dir, "shaded.png");
      writePng(pngPath, img);

      const artPath = join(dir, "art.px.js");
      writeFileSync(artPath, `
        sprite("raw", { png: "shaded.png" });
        sprite("flat", { png: "shaded.png", delight: 0.85 });
      `);
      const p = loadProject(artPath);
      const raw = p.image("raw");
      const flat = p.image("flat");
      const direct = delightImg(raw, 0.85);
      assert.deepEqual(flat.data, direct.data);

      // Measure lightness variance inside the blue interior and check outline preservation + blue vs gold contrast
      const stats = (im: Img) => {
        const blueL: number[] = [], goldL: number[] = [];
        let outlineMatches = 0, outlineTotal = 0;
        for (let y = 2; y < 30; y++) {
          for (let x = 2; x < 30; x++) {
            const c0 = raw.get(x, y), c1 = im.get(x, y);
            if (c0 === outline) { outlineTotal++; if (c1 === outline) outlineMatches++; continue; }
            if ((c0 & 255) < 128) continue;
            const [L] = oklab(c1);
            if (x < 15) blueL.push(L);
            else if (x > 16) goldL.push(L);
          }
        }
        const mean = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / arr.length;
        const std = (arr: number[]) => {
          const m = mean(arr);
          return Math.sqrt(arr.reduce((s, v) => s + (v - m) * (v - m), 0) / arr.length);
        };
        return { blueStd: std(blueL), blueMean: mean(blueL), goldMean: mean(goldL), outlineMatches, outlineTotal };
      };
      const sRaw = stats(raw);
      const sFlat = stats(flat);

      assert.equal(sFlat.outlineMatches, sFlat.outlineTotal, "dark outline pixels must stay intact");
      assert.ok(sFlat.blueStd < sRaw.blueStd * 0.60, `expected >40% drop in interior lightness std: ${sRaw.blueStd.toFixed(3)} -> ${sFlat.blueStd.toFixed(3)}`);
      assert.ok(sFlat.goldMean - sFlat.blueMean > 0.10, `expected blue vs gold material value contrast preserved: gold ${sFlat.goldMean.toFixed(3)} vs blue ${sFlat.blueMean.toFixed(3)}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("extracts timing-only beats.json via pxl study --beats (file and --no-out JSON)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pxl-w26-beats-"));
    try {
      const makeFrame = (x0: number, w: number) => {
        const im = new Img(24, 16);
        const col = pack(240, 120, 40);
        for (let y = 4; y < 12; y++) for (let x = x0; x < x0 + w; x++) im.set(x, y, col);
        return im;
      };
      // f0, f1 hold; f2 small anticipation; f3 huge burst/peak; f4 recovery; f5 settle
      const frames = [
        makeFrame(4, 5),
        makeFrame(4, 5),
        makeFrame(3, 5),
        makeFrame(12, 10),
        makeFrame(8, 6),
        makeFrame(5, 5),
      ];
      const ms = [100, 100, 80, 120, 90, 110];
      const direct = extractBeats("slash", frames, ms);
      assert.equal(direct.frameCount, 6);
      assert.equal(direct.totalMs, 600);
      assert.ok(direct.peakFrames.includes(3), `expected peak at frame 3, got ${direct.peakFrames}`);
      assert.equal(direct.frames[1].beat, "hold");

      const gifPath = join(dir, "slash.gif");
      writeFileSync(gifPath, encodeGif(frames.map((img, i) => ({ img, ms: ms[i] }))));

      const outDir = join(dir, "out");
      const r1 = await runCli(["study", gifPath, "--beats", "--out", outDir]);
      assert.equal(r1.code, 0, r1.out);
      const beatsPath = join(outDir, "_study", "slash_beats.json");
      assert.ok(existsSync(beatsPath), "expected slash_beats.json written");
      const saved = JSON.parse(readFileSync(beatsPath, "utf8")) as BeatsReport;
      // encodeGif coalesces identical frames f0+f1 (100+100 ms) into one 200 ms held frame
      assert.equal(saved.frameCount, 5);
      assert.equal(saved.totalMs, 600);
      assert.ok(saved.holdRuns.some((h) => h.start === 0 && h.totalMs === 200), `expected coalesced 200ms hold on f0: ${JSON.stringify(saved.holdRuns)}`);
      assert.ok(saved.peakFrames.includes(2), `expected peak at coalesced frame 2, got ${saved.peakFrames}`);

      const r2 = await runCli(["study", gifPath, "--beats", "--no-out"]);
      assert.equal(r2.code, 0, r2.out);
      const stdoutJson = JSON.parse(r2.out) as BeatsReport;
      assert.equal(stdoutJson.frameCount, 5);
      assert.equal(stdoutJson.totalMs, 600);
      assert.equal(stdoutJson.name, "slash");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes 5 compact fused MCP tools under token budget and handles JSON-RPC calls", async () => {
    assert.equal(MCP_TOOLS.length, 5);
    const schemaChars = JSON.stringify(MCP_TOOLS).length;
    assert.ok(schemaChars < 3600, `MCP tool schema too large (${schemaChars} chars; want < 3600 chars / ~900 tokens)`);

    const init = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    assert.equal((init?.result as { serverInfo?: { name?: string } })?.serverInfo?.name, "pxl-mcp");

    const list = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.equal(((list?.result as { tools?: unknown[] })?.tools ?? []).length, 5);

    const notif = await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(notif, null);

    const dir = mkdtempSync(join(tmpdir(), "pxl-w26-mcp-"));
    try {
      const artPath = join(dir, "mini.px.js");
      writeFileSync(artPath, `
        pal({ k: "#181820", b: "#4080d0", r: "#d04040" });
        sprite("a", { w: 12, h: 12, outline: "k" }, rect(2, 2, 8, 8, "b"));
        sprite("b", { w: 12, h: 12, outline: "k" }, rect(2, 2, 8, 8, "r"));
      `);

      // Also verify CLI compare --metrics on a .px.js file
      const cmp = await runCli(["compare", artPath, "a", "b", "--metrics"]);
      assert.equal(cmp.code, 0, cmp.out);
      assert.match(cmp.out, /silhouette IoU: 100\.0%/);
      assert.match(cmp.out, /outline chamfer: mean 0\.00 px/);
      assert.match(cmp.out, /color\/palette \(OKLab\):/);

      const chk = await handleMcpMessage({
        jsonrpc: "2.0", id: 3, method: "tools/call",
        params: { name: "pxl_check", arguments: { file: artPath } },
      });
      assert.equal((chk?.result as { isError?: boolean })?.isError, false);

      const desc = await handleMcpMessage({
        jsonrpc: "2.0", id: 4, method: "tools/call",
        params: { name: "pxl_describe", arguments: { file: artPath, asset: "a", brief: true } },
      });
      assert.equal((desc?.result as { isError?: boolean })?.isError, false);
      const descText = ((desc?.result as { content?: { text: string }[] })?.content ?? [])[0]?.text ?? "";
      assert.match(descText, /a/);

      const shotOut = join(dir, "shot_a.png");
      const sh = await handleMcpMessage({
        jsonrpc: "2.0", id: 5, method: "tools/call",
        params: { name: "pxl_shot", arguments: { file: artPath, asset: "a", bg: "#20222b", labels: true, out: shotOut } },
      });
      assert.equal((sh?.result as { isError?: boolean })?.isError, false);
      assert.ok(existsSync(shotOut), "pxl_shot via MCP should write PNG output");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports ergonomic relight(opts), single-hex colorList, grad() hex-arg hint, and c.model3d(path)", () => {
    const dir = mkdtempSync(join(tmpdir(), "pxl-w26-ergo-"));
    try {
      // Minimal valid ASCII OBJ triangle for c.model3d(path) test
      writeFileSync(join(dir, "tri.obj"), "v -0.5 0 0\nv 0.5 0 0\nv 0 1 0\nf 1 2 3\n");
      const artPath = join(dir, "ergo.px.js");
      writeFileSync(artPath, `
        pal({ k: "#181820", b: "#204080", B: "#4080d0", c: "#80c0ff" });
        ramps("kbBc");
        // relight({ light }) without needing undefined as arg 1 (both op and c.relight)
        sprite("relit_op", { w: 10, h: 10 }, rect(2, 2, 6, 6, "B"), relight({ light: [1, -0.5], reach: 1 }));
        sprite("relit_fn", { w: 10, h: 10 }, (c) => { c.rect(2, 2, 6, 6, "B"); c.relight({ light: [1, -0.5], reach: 1 }); });
        // single "#rrggbb" passed to glow/noise/grad works without splitting char-by-char
        sprite("hex_glow", { w: 12, h: 12, bg: "#101018" }, rect(4, 4, 4, 4, "#ffaa00"), glow("#ffaa00", { r: 3 }));
        // top-level model3d("tri.obj") loads & caches automatically; c.model3d(loaded) draws inside functions
        const tri = model3d.load("tri.obj");
        sprite("tri_op", { w: 16, h: 16 }, model3d("tri.obj", { scale: 12, outline: "k" }));
        sprite("tri_fn", { w: 16, h: 16 }, (c) => { c.model3d(tri, { scale: 12, outline: "k" }); });
        sprite("tri_bad", { w: 16, h: 16 }, (c) => { c.model3d("tri.obj", { scale: 12 }); });
      `);
      const p = loadProject(artPath);
      assert.deepEqual(p.image("relit_op").data, p.image("relit_fn").data);
      const glowImg = p.image("hex_glow");
      assert.notEqual(glowImg.get(3, 5), pack(0x10, 0x10, 0x18), "single #hex glow should brighten surrounding opaque background");
      assert.deepEqual(p.image("tri_op").data, p.image("tri_fn").data);
      assert.ok((p.image("tri_fn").bounds()?.w ?? 0) >= 6, "model3d('tri.obj') should draw triangle");
      assert.throws(() => p.image("tri_bad"), /model3d\.load\("tri\.obj"\)/);

      // grad(x,y,w,h, "#hex1", "#hex2") throws actionable array hint
      const badPath = join(dir, "bad_grad.px.js");
      writeFileSync(badPath, `sprite("g", { w: 8, h: 8 }, (c) => c.grad(0, 0, 8, 8, "#112233", "#445566"));`);
      const bp = loadProject(badPath);
      assert.throws(() => bp.image("g"), /pass multiple "#hex" colors as an array/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
