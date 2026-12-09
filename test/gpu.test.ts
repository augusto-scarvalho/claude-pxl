import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Canvas } from "../src/core/canvas.ts";
import { applyGlow, gpuGlow } from "../src/core/glow.ts";
import { Img, clearVram, markVram, vramResident } from "../src/core/image.ts";
import { applyLighting, gpuLighting } from "../src/core/light.ts";
import { Palette } from "../src/core/palette.ts";
import { type Lut, type PostOpts, applyPost, gpuPost } from "../src/core/post.ts";
import { bodyOf, jointsOf } from "../src/core/rig3d.ts";
import { Sdf, STILL, sdf } from "../src/core/sdf.ts";
import { Splats, drawSplats, gpuSplats, makeSplats } from "../src/core/splats.ts";
import { loadProject, loadSource } from "../src/node/load.ts";
import { encodeGif } from "../src/node/gif.ts";
import { disableGpu, enableGpu, gpuProfileHint, gpuStats, listGpuAdapters, platformGpuPackages, probeGpuF64, recommendGpu, resolveAddonPath } from "../src/node/gpu.ts";
import { SdfBatchBuilder } from "../src/node/sdf-gpu.ts";
import { serve } from "../src/node/server.ts";
import { gpuTag, traceKey } from "../src/node/store.ts";

describe("GPU bytecode serializer (CPU-only)", () => {
  it("serializes all analytical primitives, booleans, transforms, and noise", () => {
    const bb = new SdfBatchBuilder();
    const parts = [
      sdf.sphere(1).at(1, 0, 0),
      sdf.box([1, 2, 1], { round: 0.1 }).rotate(30, "z"),
      sdf.capsule([0, 0, 0], [0, 0, 2], 0.4, 0.2),
      sdf.frustum([0, 0, 0], [0, 1, 1], 0.5, 0.2),
      sdf.cylinder(0.5, 2).orient([1, 2, 0], [0, 0, 1], [1, 0, 0]),
      sdf.cone(0.6, 1.5, 0.1).grow(0.05),
      sdf.torus(1, 0.2).scale([1, 1.2, 0.8]),
      sdf.ellipsoid([0.5, 0.8, 1.2]).twist(20),
      sdf.lathe([[0.2, 0], [0.5, 0.5], [0.3, 1]]).bend([0.1, -0.05]),
      sdf.prism([[-0.5, -0.5], [0.5, -0.5], [0, 0.6]], 0.4).mirror("x"),
      sdf.sphere(0.3).repeat([1, 0, 0], [2, 0, 0]).noise({ amp: 0.05, scale: 0.4, seed: 7, octaves: 2 }),
    ];
    // >8 children exercises grouped union AABB skipping, intersect + subtract + plane
    const scene = sdf.union(parts, { smooth: 0.1 })
      .intersect(sdf.plane([0, 0, 1], 5))
      .subtract(sdf.box([0.5, 0.5, 0.5]).at(0, 0, 0.5), { smooth: 0.05 });

    const job = bb.addField(scene, STILL);
    assert.ok(job !== null, "expected valid bytecode job");
    assert.equal(job.prims, 13);
    assert.equal(job.sweeps, 0);
    assert.equal(job.grids3d, 0);
    assert.ok(job.opEnd > job.opStart);
    const { ops, params } = bb.finish();
    assert.equal(ops.length, job.opEnd * 2);
    assert.ok(params.length > 0);
  });

  it("serializes rig3d j.sweep() (including non-pure sweeps with shift, keep, shell)", () => {
    const j = jointsOf(bodyOf(), {}, 0);
    const sw = j.sweep(
      [0, 0, 0],
      0,
      10,
      (h, a) => 3 + Math.sin(a) * 0.4 + h,
      {
        keep: (_h, a) => Math.abs(a) < 2.2,
        shift: (h) => [h * 0.5, -h * 0.2],
        shell: 0.4,
      },
    );
    const bb = new SdfBatchBuilder();
    const job = bb.addField(sw.field, STILL);
    assert.ok(job !== null, "expected sweep to serialize via SWEEPS WeakMap");
    assert.equal(job.sweeps, 1);
    assert.equal(job.grids3d, 0);
    const { params, keepBits } = bb.finish();
    assert.ok(params.length >= 11 + 33 * 64 + 33 * 2);
    assert.ok(keepBits.length >= Math.ceil((33 * 64) / 32));
  });

  it("returns null and rolls back cleanly on custom non-sweep sdf.field() or excessive stack depth", () => {
    const bb = new SdfBatchBuilder();
    const okJob = bb.addField(sdf.sphere(1), STILL);
    assert.ok(okJob !== null);
    const opsBefore = bb.ops.length;
    const paramsBefore = bb.params.length;

    const custom = sdf.field((x, y, z) => Math.hypot(x, y, z) - 1, [-1, -1, -1], [1, 1, 1]);
    assert.equal(bb.addField(sdf.union(sdf.sphere(1), custom), STILL), null);
    assert.equal(bb.ops.length, opsBefore);
    assert.equal(bb.params.length, paramsBefore);

    // Exceed MAX_STACK = 16 transforms
    let deep: Sdf = sdf.sphere(1);
    for (let i = 0; i < 18; i++) deep = deep.rotate(5, "z").at(0.1, 0, 0);
    assert.equal(bb.addField(deep, STILL), null);
    assert.equal(bb.ops.length, opsBefore);
  });
});

describe("GPU opt-in lifecycle, fallback, and cache isolation (CPU-only)", () => {
  it("falls back cleanly without throwing when addon path does not exist", () => {
    const prev = process.env.PXL_GPU_ADDON;
    // Test missing addon fallback only when addon is not already active
    try {
      process.env.PXL_GPU_ADDON = "/nonexistent/pxl_gpu_missing.node";
      disableGpu();
      const st = enableGpu({ quiet: true });
      assert.equal(st.active, false);
      assert.match(st.reason ?? "", /build:gpu/);
      assert.equal(gpuStats.active, false);
      assert.equal(gpuPost.apply, undefined);
      assert.equal(gpuTag.value(), "");
    } finally {
      if (prev === undefined) delete process.env.PXL_GPU_ADDON;
      else process.env.PXL_GPU_ADDON = prev;
      disableGpu();
    }
  });

  it("isolates store traceKey when gpuTag is active while keeping CPU key unchanged", () => {
    const rays = new Float64Array([0, 0, 0, 0, 1, 0, 0, 10, 0.01]);
    const prevCache = process.env.PXL_CACHE;
    const prevTag = gpuTag.value;
    try {
      delete process.env.PXL_CACHE;
      gpuTag.value = () => "";
      const cpuKey = traceKey("sphere(1)", rays);
      gpuTag.value = () => "gpu:wgpu-v1";
      const gpuKey = traceKey("sphere(1)", rays);
      assert.ok(cpuKey && gpuKey);
      assert.notEqual(cpuKey, gpuKey);
      assert.ok(gpuKey.includes("gpu:wgpu-v1"));
      assert.ok(!cpuKey.includes("gpu:wgpu-v1"));
    } finally {
      gpuTag.value = prevTag;
      if (prevCache === undefined) delete process.env.PXL_CACHE;
      else process.env.PXL_CACHE = prevCache;
    }
  });

  it("preserves exact applyPost validation errors before invoking gpuPost hook", () => {
    let called = false;
    const prevHook = gpuPost.apply;
    try {
      gpuPost.apply = () => { called = true; return true; };
      const img = new Img(320, 320);
      assert.throws(() => applyPost(img, { blur: 4 }, null), /depth mesh\(\)/);
      assert.throws(() => applyPost(img, { bloom: { levels: 3, r: 8 } }, null), /levels or r, not both/);
      assert.throws(() => applyPost(img, { sharpen: 9 }, null), /sharpen/);
      assert.equal(called, false);
    } finally {
      gpuPost.apply = prevHook;
    }
  });

  it("preserves validation errors before invoking lighting, glow, and splats GPU hooks", () => {
    const pal = Palette.builtin("sweetie16");
    const img = new Img(300, 300);
    img.fill(pal.resolve("1")!);
    let called = false;
    const prevL = gpuLighting.apply, prevG = gpuGlow.apply, prevS = gpuSplats.raster;
    try {
      gpuLighting.apply = () => { called = true; return undefined; };
      gpuGlow.apply = () => { called = true; return undefined; };
      gpuSplats.raster = () => { called = true; return undefined; };
      const z = new Uint8Array(img.w * img.h);
      assert.throws(() => applyLighting(img, { solid: z, wall: z }, [], { emitLight: 0 }, pal), /emitLight/);
      assert.throws(() => applyGlow(img, "1", { r: 0 }, pal), /glow r/);
      assert.throws(() => applyGlow(img, "1", { r: 4, keep: "_" }, pal), /glow keep/);
      const c = new Canvas(new Img(128, 128), pal, {} as never);
      assert.throws(() => drawSplats(c, new Splats(4, ["a"]), { blend: "bogus" as never }), /blend/);
      assert.equal(called, false);
    } finally {
      gpuLighting.apply = prevL;
      gpuGlow.apply = prevG;
      gpuSplats.raster = prevS;
    }
  });

  it("keeps vramResident WeakMap isolated from Img own keys and clears on pixel writes", () => {
    const pal = Palette.builtin("sweetie16");
    const img = new Img(32, 32);
    const keysBefore = Object.keys(img);
    markVram(img, 77);
    assert.equal(vramResident.get(img), 77);
    assert.deepEqual(Object.keys(img), keysBefore);
    const c = new Canvas(img, pal, {} as never);
    c.plot(1, 1, pal.resolve("1")!);
    assert.equal(vramResident.get(img), undefined);
    clearVram(img);
  });

  it("resolves prebuild package names and packs a valid @pxl/gpu platform layout", () => {
    assert.deepEqual(platformGpuPackages("win32", "x64"), ["@pxl/gpu-win32-x64-msvc"]);
    assert.deepEqual(platformGpuPackages("darwin", "arm64"), ["@pxl/gpu-darwin-arm64"]);
    assert.deepEqual(platformGpuPackages("linux", "x64"), ["@pxl/gpu-linux-x64-gnu", "@pxl/gpu-linux-x64-musl"]);

    const dir = mkdtempSync(join(tmpdir(), "pxl-gpu-pack-"));
    try {
      const dummyNode = join(dir, "dummy.node");
      const pkgOut = join(dir, "pkg");
      writeFileSync(dummyNode, "fake-napi-binary");
      // Strict PXL_GPU_ADDON must never fall through to prebuild resolver
      assert.equal(
        resolveAddonPath({ envAddon: join(dir, "missing.node"), rootDir: dir, resolvePkg: () => dummyNode }),
        undefined,
      );
      // Without local build, falls back to prebuild package resolver
      assert.equal(
        resolveAddonPath({ envAddon: undefined, rootDir: dir, resolvePkg: (s) => (s.endsWith("pxl_gpu.node") ? dummyNode : "") }),
        dummyNode,
      );
      // Run scripts/pack-gpu.js into temp dir
      const res = spawnSync(
        process.execPath,
        ["scripts/pack-gpu.js", "--in", dummyNode, "--out", pkgOut, "--platform", "linux", "--arch", "x64", "--libc", "gnu"],
        { encoding: "utf8" },
      );
      assert.equal(res.status, 0, res.stderr);
      assert.ok(existsSync(join(pkgOut, "pxl_gpu.node")));
      assert.ok(existsSync(join(pkgOut, "index.cjs")));
      const pkgJson = JSON.parse(readFileSync(join(pkgOut, "package.json"), "utf8"));
      assert.equal(pkgJson.name, "@pxl/gpu-linux-x64-gnu");
      assert.deepEqual(pkgJson.os, ["linux"]);
      assert.deepEqual(pkgJson.cpu, ["x64"]);
      assert.deepEqual(pkgJson.libc, ["glibc"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("recommends CPU vs --gpu accurately across heterogeneous machines and emits hardware-aware profile hints", () => {
    // 1. Software-only / empty adapters -> CPU
    const swOnly = recommendGpu([
      { name: "Microsoft Basic Render Driver", backend: "Dx12", deviceType: "Cpu", vendor: 0, device: 0, hasPipelineCache: false, hasF64: false },
    ]);
    assert.equal(swOnly.mode, "cpu");
    assert.match(swOnly.note, /software\/CPU/i);
    assert.equal(recommendGpu([]).mode, "cpu");

    // 2. Integrated GPU -> optional GPU with --profile caveat
    const igpu = recommendGpu([
      { name: "Intel UHD 770", backend: "Vulkan", deviceType: "IntegratedGpu", vendor: 0, device: 0, hasPipelineCache: true, hasF64: false },
      { name: "llvmpipe", backend: "Vulkan", deviceType: "Cpu", vendor: 0, device: 0, hasPipelineCache: false, hasF64: false },
    ]);
    assert.equal(igpu.mode, "gpu");
    assert.equal(igpu.adapter?.name, "Intel UHD 770");
    assert.match(igpu.note, /verify gain with --profile/);

    // 3. Multiple discrete GPUs -> prefers Vulkan DiscreteGpu and mentions --gpu-adapter
    const multi = recommendGpu([
      { name: "RTX 3090", backend: "Dx12", deviceType: "DiscreteGpu", vendor: 0, device: 0, hasPipelineCache: false, hasF64: false },
      { name: "RTX 5070 Ti", backend: "Vulkan", deviceType: "DiscreteGpu", vendor: 0, device: 0, hasPipelineCache: true, hasF64: true },
      { name: "RTX 3090", backend: "Vulkan", deviceType: "DiscreteGpu", vendor: 0, device: 0, hasPipelineCache: true, hasF64: true },
    ]);
    assert.equal(multi.mode, "gpu");
    assert.equal(multi.discreteCount, 2);
    assert.match(multi.note, /--gpu-adapter/);

    // 4. Hardware-aware profile hint: completely silent when addon absent, fast, or 2D-only
    assert.equal(gpuProfileHint(5000, ["drawMesh src/core/mesh.ts:10"], false), "");
    assert.equal(gpuProfileHint(800, ["drawMesh src/core/mesh.ts:10"], true), "");
    assert.equal(gpuProfileHint(5000, ["fill src/core/canvas.ts:10"], true), "");
    assert.match(gpuProfileHint(5000, ["drawMesh src/core/mesh.ts:10"], true), /--gpu-list/);

    // 5. SdfBatchBuilder records actionable fallback reason
    const bb = new SdfBatchBuilder();
    const custom = sdf.field((x, y, z) => Math.hypot(x, y, z) - 1, [-1, -1, -1], [1, 1, 1]);
    assert.equal(bb.addField(custom, STILL), null);
    assert.equal(bb.lastReason, "custom sdf.field()");

    // 6. CLI `pxl --gpu-list` exits 0 with CPU recommendation when addon is not installed
    const res = spawnSync(process.execPath, ["bin/pxl.js", "--gpu-list"], {
      encoding: "utf8",
      env: { ...process.env, PXL_GPU_ADDON: "" },
    });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /addon: not installed/);
    assert.match(res.stdout, /recommended: CPU/);
  });
});

// Real GPU hardware parity tests — run explicitly under the GPU coordinator with PXL_TEST_GPU=1
const runHwGpu = process.env.PXL_TEST_GPU === "1";

describe("GPU hardware parity (PXL_TEST_GPU=1)", { skip: !runHwGpu }, () => {
  it("matches CPU applyPost across fog, DoF, UnrealBloom, vignette, sharpen, 3D LUT, grain, and palette", () => {
    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, `expected GPU init to succeed: ${st.reason}`);
    try {
      const w = 320, h = 240, n = w * h;
      const makeTestImg = () => {
        const img = new Img(w, h);
        img.depth = new Float32Array(n);
        img.emit = new Uint8Array(n);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = y * w + x;
            const r = (x * 255) / (w - 1);
            const g = (y * 255) / (h - 1);
            const b = ((x + y) * 127) / (w + h);
            img.data[i] = (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | 255) >>> 0;
            img.depth[i] = y < 20 ? Infinity : 2 + (y / h) * 18;
            if (x > 140 && x < 170 && y > 100 && y < 130) img.emit[i] = 220;
          }
        }
        return img;
      };
      const lutSize = 8;
      const lutData = new Float32Array(3 * lutSize ** 3);
      for (let b = 0; b < lutSize; b++)
        for (let g = 0; g < lutSize; g++)
          for (let r = 0; r < lutSize; r++) {
            const i = 3 * (r + lutSize * (g + lutSize * b));
            lutData[i] = Math.min(1, (r / (lutSize - 1)) * 1.05);
            lutData[i + 1] = g / (lutSize - 1);
            lutData[i + 2] = (b / (lutSize - 1)) * 0.92;
          }
      const lut: Lut = { size: lutSize, data: lutData };
      const pal = Palette.builtin("sweetie16");
      const opts: PostOpts = {
        fog: { color: "#a0b4c8", from: 6, to: 20, max: 0.5 },
        blur: 10,
        focus: [160, 120],
        sharp: 1.5,
        soft: [3, 6],
        bloom: { above: 0.65, strength: 0.8, levels: 4, spread: 0.4 },
        vignette: 0.3,
        pixel: 2,
        sharpen: 0.2,
        lut: { cube: lut, amount: 0.8 },
        grain: { amount: 0.05, seed: 11, animated: true },
      };
      const fogCol = 0xa0b4c8ff;

      const gpuImg = makeTestImg();
      applyPost(gpuImg, opts, fogCol, pal, 3);
      assert.ok(gpuStats.postCalls >= 1);

      disableGpu();
      const cpuImg = makeTestImg();
      applyPost(cpuImg, opts, fogCol, pal, 3);

      let maxDiff = 0, within1 = 0;
      for (let i = 0; i < n; i++) {
        const a = cpuImg.data[i], b = gpuImg.data[i];
        const m = Math.max(
          Math.abs((a >>> 24) - (b >>> 24)),
          Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
          Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
          Math.abs((a & 255) - (b & 255)),
        );
        if (m <= 1) within1++;
        if (m > maxDiff) maxDiff = m;
      }
      assert.ok(within1 / n > 0.999, `expected >99.9% <=1 LSB match, got ${(within1 / n) * 100}%`);
      assert.ok(maxDiff <= 3, `expected maxDiff <= 3, got ${maxDiff}`);
    } finally {
      disableGpu();
    }
  });

  it("matches CPU surface() (analytical SDF + j.sweep) and volume() end-to-end", () => {
    const src = `
      pal({ a: "#1b1c26", b: "#3c4158", c: "#727b99", d: "#c7cfe0", e: "#f4f6fa" })
      sprite("ball", { w: 96, h: 96 }, (c) => {
        const shape = sdf.sphere(1.1).union(sdf.box([1.2, 1.2, 0.8]).at(0, 0, -0.7), { smooth: 0.2 }).noise({ amp: 0.06, scale: 0.5, seed: 3, octaves: 2 });
        c.surface(shape, { view: "iso", ppm: 28, mats: { _: "abcde" }, outline: "a" });
      })
      sprite("cloud", { w: 96, h: 96 }, (c) => {
        const d = sdf.density(sdf.sphere(1.2), { edge: 0.25, noise: 0.35, scale: 0.6, seed: 5, octaves: 2 });
        c.volume(d, { view: "iso", ppm: 28, ramp: "bcde", thickness: 2.5, cell: 0.15 });
      })
    `;
    const cpuProj = loadSource(src);
    const cpuBall = cpuProj.build("ball").img;
    const cpuCloud = cpuProj.build("cloud").img;

    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, `expected GPU init to succeed: ${st.reason}`);
    try {
      const gpuProj = loadSource(src);
      const gpuBall = gpuProj.build("ball").img;
      const gpuCloud = gpuProj.build("cloud").img;
      assert.ok(gpuStats.sdfCalls >= 1, "expected GPU surface() dispatch");
      assert.ok(gpuStats.volumeCalls >= 1, "expected GPU volume() dispatch");

      let ballDiff = 0, cloudDiff = 0;
      for (let i = 0; i < cpuBall.data.length; i++) if (cpuBall.data[i] !== gpuBall.data[i]) ballDiff++;
      for (let i = 0; i < cpuCloud.data.length; i++) if (cpuCloud.data[i] !== gpuCloud.data[i]) cloudDiff++;
      assert.ok(ballDiff / cpuBall.data.length < 0.005, `surface diff too high: ${ballDiff}/${cpuBall.data.length}`);
      assert.ok(cloudDiff / cpuCloud.data.length < 0.005, `volume diff too high: ${cloudDiff}/${cpuCloud.data.length}`);
    } finally {
      disableGpu();
    }
  });

  it("matches CPU surface() shadows, AO, cast shadows, and hits bytecode LRU cache (Wave 10)", () => {
    const src = `
      pal({ a: "#1b1c26", b: "#3c4158", c: "#727b99", d: "#c7cfe0", e: "#f4f6fa", g: "#2a352c" })
      const shape = sdf.union(
        sdf.sphere(0.6).at(0, 0, 0.7),
        sdf.box([1.2, 1.2, 0.3]).at(0, 0, 0.15),
        sdf.cylinder(0.2, 0.9).at(0.45, -0.25, 0.55),
      )
      const cam = perspective({ w: 120, h: 120, pitch: -30, fov: 38, ppm: 45 })
      sprite("sh1", { w: 120, h: 120, bg: "g" }, (c) => {
        c.surface(shape, { view: cam, at: [0, cam.z, 0], mats: { _: "abcde" }, shadows: true, ao: 0.5, cast: 0.5, outline: "a" })
      })
      sprite("sh2", { w: 120, h: 120, bg: "g" }, (c) => {
        c.surface(shape, { view: cam, at: [0, cam.z, 0], mats: { _: "abcde" }, shadows: true, ao: 0.5, cast: 0.5, outline: "a" })
      })
    `;
    const cpuImg = loadSource(src).build("sh1").img;
    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    try {
      const gp = loadSource(src);
      const gpu1 = gp.build("sh1").img;
      const gpu2 = gp.build("sh2").img;
      assert.ok(gpuStats.sdfCalls >= 2, "expected surface + cast-shadow GPU calls");
      assert.ok(gpuStats.sdfCacheHits >= 1, `expected bytecode LRU cache hit, got ${gpuStats.sdfCacheHits}`);
      assert.deepEqual(gpu1.data, gpu2.data);
      let diff = 0;
      for (let i = 0; i < cpuImg.data.length; i++) if (cpuImg.data[i] !== gpu1.data[i]) diff++;
      assert.ok(diff / cpuImg.data.length < 0.005, `Wave 10 shadow+AO diff too high: ${diff}/${cpuImg.data.length}`);
    } finally {
      disableGpu();
    }
  });

  it("batches multi-pose rig3d traces on GPU via preMarchAssets() (Wave 11)", () => {
    const src = `
      pal({ a: "#181a24", b: "#3e4660", c: "#7a86a8", d: "#cad4ec", e: "#f2f5fc" })
      rig3d("bot", {
        w: 36, h: 48, headings: ["s", "e", "n"],
        mats: { _: "abcde" }, outline: "a",
        moves: {
          idle: { frames: 1, ms: 200, pose: () => ({}) },
          walk: { frames: 2, ms: 200, pose: (p) => ({ feet: p < 0.5 ? [[3, 0], [-3, 0]] : [[-3, 0], [3, 0]], lean: 6 }) },
        },
        parts: (j) => ({
          _: [
            j.limb(j.pelvis, j.chest, 3.5),
            j.ball(j.head, 4),
            j.limb(j.arms[0].sh, j.arms[0].hand, 1.8),
            j.limb(j.arms[1].sh, j.arms[1].hand, 1.8),
            j.limb(j.legs[0].hip, j.legs[0].foot, 2),
            j.limb(j.legs[1].hip, j.legs[1].foot, 2),
          ],
        }),
      })
    `;
    const names = ["bot_idle_s", "bot_idle_e", "bot_idle_n", "bot_walk_s", "bot_walk_e"];
    const cpuProj = loadSource(src);
    const cpuImgs = names.map((n) => cpuProj.build(n).img);

    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    try {
      const gpuProj = loadSource(src);
      gpuProj.preMarchAssets(names);
      assert.ok(gpuStats.sdfBatches >= 1, "expected multi-pose GPU batch");
      assert.ok(gpuStats.sdfBatchItems >= 5, `expected >= 5 batched items, got ${gpuStats.sdfBatchItems}`);
      const gpuImgs = names.map((n) => gpuProj.build(n).img);
      for (let k = 0; k < names.length; k++) {
        let diff = 0;
        for (let i = 0; i < cpuImgs[k].data.length; i++) if (cpuImgs[k].data[i] !== gpuImgs[k].data[i]) diff++;
        assert.ok(diff / cpuImgs[k].data.length < 0.01, `${names[k]} diff too high: ${diff}`);
      }
    } finally {
      disableGpu();
    }
  });

  it("matches CPU HD-2D mesh() + post() with VRAM chaining and GPU Img.scale() (Wave 12)", () => {
    const src = `
      pal({
        a: "#141824", b: "#2c344c", c: "#58688c", d: "#9eb0d0", e: "#e4ecfa",
        g: "#264830", h: "#3f7444", i: "#6ea458",
        l: "#ffaa33", m: "#ffe077",
      })
      sprite("_tile", { w: 16, h: 16, bg: "g" }, (c) => {
        c.rect(2, 2, 12, 12, "h")
        c.rect(5, 5, 6, 6, "i")
      })
      sprite("_lamp", { w: 12, h: 18, pivot: [6, 18], height: 1.2 }, (c) => {
        c.rect(4, 6, 4, 12, "b")
        c.rect(3, 1, 6, 6, "m")
      })
      const CAM = perspective({ w: 320, h: 240, pitch: -45, fov: 34, ppm: 24 }), Z = CAM.z
      const M = model()
      M.face("floor", [-8, Z - 8, 0], [8, Z - 8, 0], [8, Z + 8, 0], [-8, Z + 8, 0])
      const addBox = (mat, x0, z0, x1, z1, y0, y1) => {
        M.face(mat, [x0, z0, y1], [x1, z0, y1], [x1, z1, y1], [x0, z1, y1])
        M.face(mat, [x0, z0, y0], [x1, z0, y0], [x1, z0, y1], [x0, z0, y1])
        M.face(mat, [x1, z0, y0], [x1, z1, y0], [x1, z1, y1], [x1, z0, y1])
        M.face(mat, [x0, z1, y0], [x0, z0, y0], [x0, z0, y1], [x0, z1, y1])
      }
      addBox("stone", -2.2, Z + 0.5, -0.6, Z + 2.0, 0, 1.3)
      addBox("stone", 1.2, Z - 0.8, 2.4, Z + 0.4, 0, 0.9)
      scene("plaza", { w: 320, h: 240, bg: "a" },
        (c) => c.mesh(CAM, M.faces, {
          floor: { tex: "_tile" },
          stone: { ramp: "bcde", outline: "a" },
        }, {
          light: [-0.7, 0.4, 0.6],
          sun: { color: "#ffd8a0", strength: 1.3 },
          sky: { color: "#6882b4", strength: 0.45 },
          emit: "m",
          lamps: [{ at: [0.2, Z - 1.2, 1.0], color: "#ffaa33", r: 4, strength: 1.5 }],
          sprites: [{ name: "_lamp", at: [0.2, Z - 1.2] }],
        }),
        post({
          fog: { color: "#28324c", from: CAM.dist + 2, to: CAM.dist + 12, max: 0.45 },
          bloom: { above: 0.7, strength: 0.6, levels: 3 },
          vignette: 0.25,
        }),
      )
    `;
    const cpuImg = loadSource(src).build("plaza").img;
    // Also test GPU Img.scale() at >= 262,144 output px
    const small = new Img(256, 256);
    small.emit = new Uint8Array(256 * 256);
    small.norm = new Int8Array(256 * 256 * 3);
    for (let i = 0; i < small.data.length; i++) {
      small.data[i] = ((i * 73) & 0xffffff00) | 0xff;
      small.emit[i] = i & 255;
      small.norm[i * 3] = (i % 127) - 63;
      small.norm[i * 3 + 1] = ((i * 3) % 127) - 63;
      small.norm[i * 3 + 2] = 90;
    }
    const cpuScaled = small.scale(2);

    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    try {
      const gpuImg = loadSource(src).build("plaza").img;
      assert.ok(gpuStats.meshCalls >= 1, "expected GPU mesh() dispatch");
      assert.ok(gpuStats.postCalls >= 1, "expected GPU post() dispatch");
      assert.ok(gpuStats.vramChainHits >= 1, `expected VRAM mesh->post chain hit, got ${gpuStats.vramChainHits}`);

      let le1 = 0, maxCh = 0;
      const n = cpuImg.data.length;
      for (let i = 0; i < n; i++) {
        const a = cpuImg.data[i], b = gpuImg.data[i];
        const m = Math.max(
          Math.abs((a >>> 24) - (b >>> 24)),
          Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
          Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
          Math.abs((a & 255) - (b & 255)),
        );
        if (m <= 1) le1++;
        if (m > maxCh) maxCh = m;
      }
      assert.ok(le1 / n > 0.995, `mesh+post <=1 LSB too low: ${((le1 / n) * 100).toFixed(3)}% (maxCh=${maxCh})`);

      const gpuScaled = small.scale(2);
      assert.ok(gpuStats.scaleCalls >= 1, "expected GPU Img.scale() dispatch");
      assert.deepEqual(gpuScaled.data, cpuScaled.data);
      assert.deepEqual(gpuScaled.emit, cpuScaled.emit);
      assert.deepEqual(gpuScaled.norm, cpuScaled.norm);
      // Also verify GPU Img.scale() when emit & norm are absent (no dummy_u32 RO/RW aliasing!)
      const plain = new Img(256, 256);
      plain.data.set(small.data);
      const cpuPlain = plain.scale(2);
      const gpuPlain = plain.scale(2);
      assert.deepEqual(gpuPlain.data, cpuPlain.data);
    } finally {
      disableGpu();
    }
  });

  it("matches CPU applyLighting(), applyGlow(), and drawSplats() on GPU (Wave 13)", () => {
    const pal = Palette.fromColors([]).extend({
      a: "#1b1e2e", b: "#3a4060", c: "#687298", d: "#a8b2d0",
      e: "#ff6a22", f: "#ffcc44", g: "#fff6cc",
      h: "#226644", i: "#44aa66", j: "#88ee99",
    }).withRamps(["abcd", "efg", "hij"]);

    const W = 320, H = 240, N = W * H;
    const lImg = new Img(W, H);
    lImg.norm = new Int8Array(N * 3);
    const solid = new Uint8Array(N), wall = new Uint8Array(N), unlit = new Uint8Array(N);
    const colB = pal.resolve("b")!, colC = pal.resolve("c")!, colE = pal.resolve("e")!, colJ = pal.resolve("j")!;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        lImg.data[idx] = y > 180 ? colB : colC;
        if (y > 180) solid[idx] = 1;
        else if (y > 80) wall[idx] = 1;
        if ((x - 160) ** 2 + (y - 110) ** 2 < 16) lImg.data[idx] = colE;
        if (x < 24 && y < 24) unlit[idx] = 1;
        const nx = Math.sin(x * 0.1) * 0.5, ny = Math.cos(y * 0.1) * 0.5;
        lImg.norm[idx * 3] = Math.round(nx * 127);
        lImg.norm[idx * 3 + 1] = Math.round(ny * 127);
        lImg.norm[idx * 3 + 2] = Math.round(Math.sqrt(1 - nx * nx - ny * ny) * 127);
      }
    }
    const lamps = [
      { x: 90, y: 120, r: 100, color: pal.resolve("f")!, power: 1.1, z: 14 },
      { x: 230, y: 110, r: 90, color: colJ, power: 1.0, z: 12 },
    ];
    const lOpts = { cell: 4, smooth: true, relief: 1.2, sky: 0.6, skyColor: "#88aaff", ambient: 0.15, emit: "e", emitLight: 32 };
    const cpuLight = applyLighting(lImg, { solid, wall, unlit }, lamps, lOpts, pal);

    const gImg = new Img(W, H);
    gImg.fill(colB);
    for (let y = 100; y < 114; y++) for (let x = 100; x < 114; x++) gImg.set(x, y, colE);
    for (let y = 100; y < 114; y++) for (let x = 200; x < 214; x++) gImg.set(x, y, colJ);
    const cpuGlowScreen = applyGlow(gImg, "ej", { r: 14, strength: 0.6 }, pal);
    const cpuGlowRamp = applyGlow(gImg, "e", { r: 12, ramp: 2, bands: 3 }, pal);

    const field = sdf.union(
      sdf.sphere(0.45).at(0, 0, 0.25).mat("leaf"),
      sdf.capsule([0, 0, -0.4], [0, 0, 0.1], 0.14).mat("bark"),
    );
    const splats = makeSplats(field, { spacing: 0.04, size: 0.04, seed: 5 });
    const runSplats = (vote = false) => {
      const c = new Canvas(new Img(256, 256), pal, {} as never);
      c.img.depth = new Float32Array(256 * 256).fill(Infinity);
      for (let y = 110; y < 140; y++) for (let x = 100; x < 156; x++) c.img.depth[y * 256 + x] = 0.0;
      drawSplats(c, splats, {
        view: "iso",
        ppm: 140,
        mats: { leaf: { ramp: "hij", leaf: vote }, bark: "abcd" },
        ...(vote ? { vote: true, outline: "self", blend: "cut" as const } : {}),
      });
      return c.img;
    };
    const cpuSp = runSplats(false);
    const cpuSpVote = runSplats(true);

    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    try {
      const gpuLight = applyLighting(lImg, { solid, wall, unlit }, lamps, lOpts, pal);
      const gpuGlowScreen = applyGlow(gImg, "ej", { r: 14, strength: 0.6 }, pal);
      const gpuGlowRamp = applyGlow(gImg, "e", { r: 12, ramp: 2, bands: 3 }, pal);
      const gpuSp = runSplats(false);
      const gpuSpVote = runSplats(true);

      assert.ok(gpuStats.lightCalls >= 1, "expected GPU lighting dispatch");
      assert.ok(gpuStats.glowCalls >= 2, "expected GPU glow dispatches (screen + ramp)");
      assert.ok(gpuStats.splatsCalls >= 2, "expected GPU splats dispatches (standard + vote:true)");

      let maxLightDiff = 0;
      for (let i = 0; i < N; i++) {
        const a = cpuLight.img.data[i], b = gpuLight.img.data[i];
        maxLightDiff = Math.max(
          maxLightDiff,
          Math.abs((a >>> 24) - (b >>> 24)),
          Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
          Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
        );
      }
      assert.ok(maxLightDiff <= 1, `lighting max channel diff ${maxLightDiff} > 1`);
      assert.deepEqual(gpuGlowScreen.data, cpuGlowScreen.data);
      assert.deepEqual(gpuGlowRamp.data, cpuGlowRamp.data);
      assert.deepEqual(gpuSp.data, cpuSp.data);
      assert.deepEqual(gpuSpVote.data, cpuSpVote.data);
    } finally {
      disableGpu();
    }
  });

  it("keeps GPU context warm across pxl serve reloads and reports f64 probe (Wave 14)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pxl-serve-gpu-"));
    const artFile = join(dir, "live.px.js");
    writeFileSync(
      artFile,
      `pal({ a: "#1b1c26", b: "#4c5472", c: "#9ca6c8", d: "#f0f4ff" })
sprite("orb", { w: 96, h: 96 }, (c) => {
  c.surface(sdf.sphere(1.0), { view: "iso", ppm: 30, mats: { _: "abcd" } })
})
`,
    );
    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    const initsBefore = gpuStats.inits;
    let srv: { url: string; close: () => void } | undefined;
    try {
      const f64 = probeGpuF64();
      assert.ok(f64 && typeof f64.supported === "boolean" && f64.detail.length > 0);
      // Calling enableGpu again with matching adapter must stay warm (no re-init)
      enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
      assert.equal(gpuStats.inits, initsBefore);

      srv = await serve(artFile, { port: 0, out: false, log: () => {} });
      const r1 = await fetch(`${srv.url}api/state`).then((r) => r.json()) as { version: number; gpu?: string };
      assert.equal(r1.version, 1);
      assert.ok(r1.gpu && r1.gpu.includes(gpuStats.adapter), `expected gpu in /api/state, got ${r1.gpu}`);
      // Load project a second time (simulating reload) — GPU stays warm with zero extra inits and hits bytecode cache
      const p2 = loadProject(artFile);
      p2.build("orb");
      assert.equal(gpuStats.inits, initsBefore);
      assert.ok(gpuStats.sdfCacheHits >= 1, "expected warm bytecode cache hit across reload");
    } finally {
      srv?.close();
      disableGpu();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("matches CPU procedural M.texture + GPU SunMap + lazy SunMap hydration (Wave 15)", () => {
    const src = `
      pal({
        a: "#141824", b: "#2c344c", c: "#58688c", d: "#9eb0d0", e: "#e4ecfa",
        g: "#264830", h: "#3f7444", i: "#6ea458",
        w: "#3b281c", x: "#6a4830", y: "#9e704c", z: "#d0a47c",
      })
      ramps("abcde", "ghi", "wxyz")
      sprite("_tile", { w: 16, h: 16, bg: "g" }, (c) => {
        c.rect(2, 2, 12, 12, "h")
        c.rect(5, 5, 6, 6, "i")
      })
      const CAM = perspective({ w: 320, h: 240, pitch: -42, fov: 34, ppm: 24 }), Z = CAM.z
      const M = model()
      M.face("floor", [-8, Z - 8, 0], [8, Z - 8, 0], [8, Z + 8, 0], [-8, Z + 8, 0])
      const addBox = (mat, x0, z0, x1, z1, y0, y1) => {
        M.face(mat, [x0, z0, y1], [x1, z0, y1], [x1, z1, y1], [x0, z1, y1])
        M.face(mat, [x0, z0, y0], [x1, z0, y0], [x1, z0, y1], [x0, z0, y1])
        M.face(mat, [x1, z0, y0], [x1, z1, y0], [x1, z1, y1], [x1, z0, y1])
        M.face(mat, [x0, z1, y0], [x0, z0, y0], [x0, z0, y1], [x0, z1, y1])
      }
      addBox("wood", -2.2, Z + 0.5, -0.4, Z + 2.0, 0, 1.4)
      addBox("rail", 0.8, Z - 0.6, 2.4, Z + 0.6, 0, 1.0)
      scene("yard", { w: 320, h: 240, bg: "a" }, (c) => {
        c.mesh(CAM, M.faces, {
          floor: { tex: "_tile" },
          wood: { ramp: "wxyz", edge: "w", bias: 0.08, texture: (x, y) => (hash(x, y >> 2) < 0.2 ? -1 : 0) },
          rail: { ramp: "bcde", edge: "a", texture: (x, y) => (hash(x >> 2, y) < 0.25 ? -1 : 0) },
        }, {
          light: [-0.7, 0.4, 0.6],
          sun: { color: "#ffd8a0", strength: 1.3 },
          sky: { color: "#6882b4", strength: 0.45 },
        })
        // Downstream surface() with inherited light: "mesh" forces lazy GPU SunMap hydration!
        c.surface(sdf.sphere(0.55).at(0, 0, 0.55), { view: CAM, at: [0.1, Z - 1.2, 0], mats: { _: "bcde" }, outline: "a" })
      })
    `;
    const cpuImg = loadSource(src).build("yard").img;
    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    try {
      const gpuImg = loadSource(src).build("yard").img;
      assert.ok(gpuStats.meshCalls >= 1, "expected procedural M.texture mesh() to run on GPU");
      let le1 = 0, le2 = 0, maxCh = 0;
      const n = cpuImg.data.length;
      for (let i = 0; i < n; i++) {
        const a = cpuImg.data[i], b = gpuImg.data[i];
        const m = Math.max(
          Math.abs((a >>> 24) - (b >>> 24)),
          Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
          Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
          Math.abs((a & 255) - (b & 255)),
        );
        if (m <= 1) le1++;
        if (m <= 2) le2++;
        if (m > maxCh) maxCh = m;
      }
      assert.ok(le1 / n > 0.995, `Wave 15 <=1 LSB too low: ${((le1 / n) * 100).toFixed(3)}% (le2=${((le2 / n) * 100).toFixed(3)}%, maxCh=${maxCh})`);
    } finally {
      disableGpu();
    }
  });

  it("matches CPU encodeGif() byte-for-byte with GPU k-means, indexing, and Rust LZW (Wave 16)", () => {
    const W = 320, H = 240;
    const opaqueFrames = Array.from({ length: 6 }, (_, f) => {
      const img = new Img(W, H);
      const ff = f === 5 ? 4 : f; // duplicate last frame tests dedup
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          let r = ((x * 255) / W) | 0, g = ((y * 255) / H) | 0, b = (((x + y) * 127) / (W + H)) | 0;
          if ((x - (80 + ff * 28)) ** 2 + (y - 120) ** 2 < 24 ** 2) { r = 250; g = 140 + ff * 12; b = 40; }
          img.data[y * W + x] = ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
        }
      }
      return { img, ms: 83 };
    });
    const transFrames = Array.from({ length: 5 }, (_, f) => {
      const img = new Img(256, 256);
      for (let y = 40; y < 180; y++)
        for (let x = 40 + f * 12; x < 140 + f * 12; x++)
          img.set(x, y, ((((x & 3) * 60 + 40) << 24) | (((y & 3) * 60 + 20) << 16) | (180 << 8) | 255) >>> 0);
      return { img, ms: 100 };
    });

    let cpuPal: number[] | undefined, gpuPal: number[] | undefined;
    const cpuOpaque = encodeGif(opaqueFrames, { onPalette: (p) => { cpuPal = p; } });
    const cpuTrans = encodeGif(transFrames, { scale: 2 });

    const st = enableGpu({ adapter: process.env.PXL_GPU_ADAPTER, quiet: true });
    assert.equal(st.active, true, st.reason);
    try {
      const adapters = listGpuAdapters();
      assert.ok(adapters.adapters.length >= 1, "expected listGpuAdapters() to find hardware adapter");
      const gpuOpaque = encodeGif(opaqueFrames, { onPalette: (p) => { gpuPal = p; } });
      const gpuTrans = encodeGif(transFrames, { scale: 2 });
      assert.ok(gpuStats.gifCalls >= 2, "expected GPU GIF encoder to run");
      assert.deepEqual(gpuPal, cpuPal);
      assert.equal(gpuOpaque.equals(cpuOpaque), true, "opaque multi-color GIF must be byte-identical");
      assert.equal(gpuTrans.equals(cpuTrans), true, "transparent scaled GIF must be byte-identical");
    } finally {
      disableGpu();
    }
  });
});
