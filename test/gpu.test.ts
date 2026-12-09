import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Img } from "../src/core/image.ts";
import { Palette } from "../src/core/palette.ts";
import { type Lut, type PostOpts, applyPost, gpuPost } from "../src/core/post.ts";
import { bodyOf, jointsOf } from "../src/core/rig3d.ts";
import { Sdf, STILL, sdf } from "../src/core/sdf.ts";
import { loadSource } from "../src/node/load.ts";
import { disableGpu, enableGpu, gpuStats } from "../src/node/gpu.ts";
import { SdfBatchBuilder } from "../src/node/sdf-gpu.ts";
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
});
