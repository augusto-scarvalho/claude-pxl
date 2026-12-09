// Comprehensive real-asset CPU vs GPU benchmark & parity harness for pxl-gpu PoC.
// Zero edits to src/: captures real inputs directly from pxl examples and runs
// alternating CPU / GPU rounds with exact pixel / ray / normal parity checks.
//
// Usage:
//   node --experimental-strip-types native/pxl-gpu/bench.ts --adapter 5070 --backend vulkan --suite all
import { createRequire } from "node:module";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { Canvas } from "../../src/core/canvas.ts";
import { Img } from "../../src/core/image.ts";
import { type Lut, type PostOpts, applyPost, postAt } from "../../src/core/post.ts";
import { type Clock, Density, HOW, STILL, Sdf, compile, compileDensity, isEmpty } from "../../src/core/sdf.ts";
import {
  type SurfaceCanvas,
  type SurfaceOpts,
  clockOf,
  corners,
  drawSurface,
  marchOf,
  slab,
  spread,
  viewOf,
} from "../../src/core/surface.ts";
import { type VolumeOpts, drawVolume } from "../../src/core/volume.ts";
import { drawWorld } from "../../src/core/world3d.ts";
import { loadProject } from "../../src/node/load.ts";
import { SdfBatchBuilder } from "../../src/node/sdf-gpu.ts";

const require = createRequire(import.meta.url);
const gpu = require("./pxl_gpu.node");

// ---------------------------------------------------------------- CLI args
const args = process.argv.slice(2);
const arg = (k: string, def: string) => {
  const i = args.indexOf(k);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const ADAPTER = arg("--adapter", "5070");
const BACKEND = arg("--backend", "vulkan");
const SUITE = arg("--suite", "all");
const CACHE_DIR = arg("--cache-dir", join(tmpdir(), `pxl-gpu-bench-cache-${ADAPTER}-${BACKEND}`));
const ROOT = resolve(import.meta.dirname, "../..");

const fmt = (ms: number) => `${ms.toFixed(2)} ms`;
const pct = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(3)}%` : "n/a");
const spd = (cpuMs: number, gpuMs: number) => `${(cpuMs / Math.max(gpuMs, 0.001)).toFixed(2)}x`;

// ---------------------------------------------------------------- Helpers
function postToGpuCfg(w: number, h: number, o: PostOpts, fogColor: number | null, depth: Float32Array | undefined, frame: number) {
  let fd = 0;
  let sharp = o.sharp ?? 1;
  let softN = 4, softF = 4;
  if (o.blur && depth) {
    const [fc, fr] = o.focus ?? [w >> 1, h >> 1];
    fd = depth[Math.max(0, Math.min(h - 1, Math.floor(fr))) * w + Math.max(0, Math.min(w - 1, Math.floor(fc)))];
    [softN, softF] = Array.isArray(o.soft) ? o.soft : [o.soft ?? 4, o.soft ?? 4];
  }
  let bloomMode = 0, bloomAbove = 0.75, bloomR = w / 40, bloomStrength = 0.6, bloomLevels = 0, bloomSpread = 0.4;
  if (o.bloom) {
    const bo = typeof o.bloom === "number" ? { strength: o.bloom } : o.bloom;
    bloomAbove = bo.above ?? 0.75;
    bloomStrength = bo.strength ?? 0.6;
    if (bo.levels) {
      bloomMode = 2;
      bloomLevels = bo.levels;
      bloomSpread = bo.spread ?? 0.4;
    } else {
      bloomMode = 1;
      bloomR = bo.r ?? w / 40;
    }
  }
  const lut = o.lut === undefined ? undefined : "cube" in o.lut ? o.lut : { cube: o.lut, amount: 1 };
  const go = o.grain === undefined ? undefined : typeof o.grain === "number" ? { amount: o.grain } : o.grain;
  const grainAmount = go ? (go.amount ?? 0.05) : 0;
  const grainSeed = go ? (((go.animated ? frame : 0) * 7919 + (go.seed ?? 0)) | 0) : 0;

  return {
    cfg: {
      w,
      h,
      hasFog: !!o.fog && fogColor !== null,
      fogColor: (fogColor ?? 0) >>> 0,
      fogFrom: o.fog?.from ?? 0,
      fogTo: o.fog?.to ?? 1,
      fogMax: o.fog?.max ?? 0.6,
      blur: o.blur ?? 0,
      fd,
      sharp,
      softN,
      softF,
      bloomMode,
      bloomAbove,
      bloomR,
      bloomStrength,
      bloomLevels,
      bloomSpread,
      vignette: o.vignette ?? 0,
      pixel: o.pixel ?? 1,
      sharpen: o.sharpen ?? 0,
      lutSize: lut?.cube.size ?? 0,
      lutAmount: lut?.amount ?? 0,
      grainAmount,
      grainSeed,
    },
    lutData: lut?.cube.data ?? null,
  };
}

function diffImages(a: Uint32Array, b: Uint32Array) {
  let exact = 0, within1 = 0, maxCh = 0, sumAbs = 0;
  const n = a.length;
  for (let i = 0; i < n; i++) {
    const ca = a[i], cb = b[i];
    if (ca === cb) {
      exact++;
      within1++;
      continue;
    }
    const dr = Math.abs((ca >>> 24) - (cb >>> 24));
    const dg = Math.abs(((ca >>> 16) & 255) - ((cb >>> 16) & 255));
    const db = Math.abs(((ca >>> 8) & 255) - ((cb >>> 8) & 255));
    const da = Math.abs((ca & 255) - (cb & 255));
    const m = Math.max(dr, dg, db, da);
    if (m <= 1) within1++;
    if (m > maxCh) maxCh = m;
    sumAbs += (dr + dg + db + da) / 4;
  }
  return { exact, within1, maxCh, mae: sumAbs / n, total: n };
}

function makeWarmLut(size = 16): Lut {
  const data = new Float32Array(3 * size * size * size);
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const i = 3 * (r + size * (g + size * b));
        const rn = r / (size - 1), gn = g / (size - 1), bn = b / (size - 1);
        // Subtle warm cinema grade curve
        data[i + 0] = Math.min(1, Math.pow(rn, 0.94) * 1.04);
        data[i + 1] = Math.min(1, Math.pow(gn, 0.98) * 1.01);
        data[i + 2] = Math.min(1, Math.pow(bn, 1.06) * 0.95);
      }
    }
  }
  return { size, data };
}

function cloneImg(img: Img): Img {
  const out = new Img(img.w, img.h);
  out.data.set(img.data);
  if (img.depth) out.depth = img.depth.slice();
  if (img.emit) out.emit = img.emit.slice();
  return out;
}

// ---------------------------------------------------------------- Suite 0: Init & PipelineCache
function runInitSuite() {
  console.log("\n================================================================");
  console.log("SUITE 0: ADAPTERS & COLD / WARM PIPELINE CACHE");
  console.log("================================================================");
  for (const a of gpu.listAdapters()) {
    console.log(`  [${a.backend}] ${a.name} (${a.deviceType}) cache=${a.hasPipelineCache} f64=${a.hasF64}`);
  }
  rmSync(CACHE_DIR, { recursive: true, force: true });
  mkdirSync(CACHE_DIR, { recursive: true });

  const cold = gpu.init({ adapter: ADAPTER, backend: BACKEND, cacheDir: CACHE_DIR });
  console.log(`COLD init: adapter=${cold.adapter} backend=${cold.backend} init=${fmt(cold.initMs)} compile=${fmt(cold.compileMs)} cacheLoaded=${cold.cacheLoaded} f64=${cold.hasF64}`);
  gpu.shutdown();

  const warm = gpu.init({ adapter: ADAPTER, backend: BACKEND, cacheDir: CACHE_DIR });
  console.log(`WARM init: adapter=${warm.adapter} backend=${warm.backend} init=${fmt(warm.initMs)} compile=${fmt(warm.compileMs)} cacheLoaded=${warm.cacheLoaded}`);
  const files = readdirSync(CACHE_DIR).map((f) => `${f} (${(statSync(join(CACHE_DIR, f)).size / 1024).toFixed(1)} KB)`);
  console.log(`Cache disk files: ${files.join(", ") || "(none)"}`);
}

// ---------------------------------------------------------------- Suite 1: Vertical A1 (post)
function capturePrePostFrames(fileRel: string, assetName: string, frameIndices: number[]) {
  const proj = loadProject(join(ROOT, fileRel));
  proj.offDisk();
  const def = proj.assets.get(assetName);
  if (!def) throw new Error(`Asset '${assetName}' not found in ${fileRel}`);
  // Find & temporarily slice items up to (excluding) the post op
  const origItems = def.items.slice();
  let postOpts: PostOpts = {};
  const postIdx = origItems.findIndex((it: any) => it && typeof it === "object" && it.__op && it.name === "post");
  if (postIdx >= 0) {
    postOpts = (origItems[postIdx] as any).args?.[0] ?? {};
    def.items = origItems.slice(0, postIdx);
  }
  const k = (def.opts as any).pixel ?? 1;
  const scaledOpts = postAt(postOpts, k);
  const fogColor = scaledOpts.fog ? proj.pal.resolve(scaledOpts.fog.color) : null;
  const tl = proj.build(assetName, 0, 0).anim;
  const step = tl?.step ?? 100;
  const frames: { frame: number; img: Img }[] = [];
  for (const fi of frameIndices) {
    const b = proj.build(assetName, 0, fi * step);
    frames.push({ frame: fi, img: b.img });
  }
  def.items = origItems;
  return { frames, opts: scaledOpts, fogColor, pal: proj.pal };
}

function benchPostCase(
  label: string,
  frames: { frame: number; img: Img }[],
  opts: PostOpts,
  fogColor: number | null,
  rounds = 4,
) {
  // Warmup 1 call each so V8 JIT & GPU scratch buffers are primed
  const wCpu = cloneImg(frames[0].img);
  applyPost(wCpu, opts, fogColor, undefined, frames[0].frame);
  const wGpu = cloneImg(frames[0].img);
  const wPrep = postToGpuCfg(wGpu.w, wGpu.h, opts, fogColor, wGpu.depth, frames[0].frame);
  gpu.applyPostGpu(wGpu.data, wPrep.cfg, wGpu.depth ?? null, wGpu.emit ?? null, wPrep.lutData);

  const parity = diffImages(wCpu.data, wGpu.data);

  // Alternating CPU / GPU rounds
  let cpuTotal = 0, gpuTotal = 0;
  const totalFrames = rounds * frames.length;
  for (let r = 0; r < rounds; r++) {
    const cpuFirst = (r & 1) === 0;
    const runCpu = () => {
      for (const f of frames) {
        const img = cloneImg(f.img);
        const t0 = performance.now();
        applyPost(img, opts, fogColor, undefined, f.frame);
        cpuTotal += performance.now() - t0;
      }
    };
    const runGpu = () => {
      for (const f of frames) {
        const img = cloneImg(f.img);
        const prep = postToGpuCfg(img.w, img.h, opts, fogColor, img.depth, f.frame);
        const t0 = performance.now();
        gpu.applyPostGpu(img.data, prep.cfg, img.depth ?? null, img.emit ?? null, prep.lutData);
        gpuTotal += performance.now() - t0;
      }
    };
    if (cpuFirst) { runCpu(); runGpu(); } else { runGpu(); runCpu(); }
  }
  const cpuPer = cpuTotal / totalFrames;
  const gpuPer = gpuTotal / totalFrames;
  console.log(`\n[${label}] ${frames[0].img.w}x${frames[0].img.h} (${totalFrames} frames, alternating)`);
  console.log(`  CPU: ${fmt(cpuPer)}/frame  (${fmt(cpuTotal)} total)`);
  console.log(`  GPU: ${fmt(gpuPer)}/frame  (${fmt(gpuTotal)} total)  --> ${spd(cpuPer, gpuPer)} faster`);
  console.log(`  Parity: exact=${pct(parity.exact, parity.total)}, <=1 LSB=${pct(parity.within1, parity.total)}, maxChDiff=${parity.maxCh}, MAE=${parity.mae.toFixed(4)}`);
}

function runPostSuite() {
  console.log("\n================================================================");
  console.log("SUITE 1: VERTICAL A1 — post() ON REAL 1920x1080 HD-2D SCENES");
  console.log("================================================================");

  const plaza = capturePrePostFrames("examples/hd2d/plaza.px.js", "plaza_hd", [0, 4, 8, 12]);
  benchPostCase("plaza_hd (fog + DoF + dual-bloom + vignette)", plaza.frames, plaza.opts, plaza.fogColor, 4);

  const gy = capturePrePostFrames("examples/hd2d/graveyard.px.js", "graveyard_hd", [0, 24]);
  benchPostCase("graveyard_hd (fog + asym-DoF + dual-bloom + vignette)", gy.frames, gy.opts, gy.fogColor, 4);

  // Full feature stress test on real plaza_hd 1080p frame: UnrealBloom (5 levels) + sharpen + 3D LUT + animated grain
  const fullOpts: PostOpts = {
    ...plaza.opts,
    bloom: { above: 0.65, strength: 0.8, levels: 5, spread: 0.45 },
    sharpen: 0.25,
    lut: { cube: makeWarmLut(16), amount: 0.85 },
    grain: { amount: 0.06, seed: 7, animated: true },
  };
  benchPostCase("plaza_hd FULL (fog + DoF + UnrealBloom5 + vig + sharpen + LUT16 + grain)", plaza.frames.slice(0, 2), fullOpts, plaza.fogColor, 4);
}

// ---------------------------------------------------------------- Suite 2: Vertical A2 (volume)
interface CapturedVolume {
  label: string;
  density: Density;
  clock: Clock;
  opts: VolumeOpts;
  w: number;
  h: number;
  ox: number;
  oy: number;
  k: number;
  depth?: Float32Array;
  rampLen: number;
  hasEmit: boolean;
  strength: number;
}

function captureVolumes(fileRel: string, assetName: string, frameIndices: number[]): CapturedVolume[] {
  const captured: CapturedVolume[] = [];
  const origVol = Canvas.prototype.volume;
  const origDraw3d = Canvas.prototype.draw3d;

  const record = (self: any, density: unknown, o: VolumeOpts) => {
    if (!(density instanceof Density)) return;
    const rampSpec = o.ramp ?? self.pal.ramps[0];
    const rampLen = typeof rampSpec === "string" ? [...rampSpec].length : (rampSpec as string[]).length;
    captured.push({
      label: `${assetName}@f${self.frame}`,
      density,
      clock: clockOf(self as SurfaceCanvas),
      opts: o,
      w: self.img.w,
      h: self.img.h,
      ox: self.ox,
      oy: self.oy,
      k: self.k,
      depth: self.img.depth ? self.img.depth.slice() : undefined,
      rampLen,
      hasEmit: !!o.emit,
      strength: o.emit?.strength ?? 1,
    });
  };

  Canvas.prototype.volume = function (density: unknown, opts: VolumeOpts = {}) {
    const resolved = (this as any).in3d(opts, false, true);
    record(this, density, resolved);
    return origVol.call(this, density, opts);
  };
  Canvas.prototype.draw3d = function (world: unknown, opts: any = {}) {
    const self = this as any;
    const resolved = self.in3d(opts, true, true);
    drawWorld(world, resolved, {
      surface: (f, o) => drawSurface(self, f, o as SurfaceOpts),
      splats: () => {},
      voxels: () => {},
      mesh: (v, faces, m, o) => self.mesh(v, faces, m, { ...o, over: true }),
      volume: (dd, o) => {
        record(self, dd, o as VolumeOpts);
        drawVolume(self, dd, o as VolumeOpts);
      },
      decal: () => {},
      clock: { t: self.t, phase: self.frames > 0 ? self.frame / self.frames : 0, frame: self.frame, frames: self.frames },
      k: self.k,
    });
  };

  try {
    const proj = loadProject(join(ROOT, fileRel));
    proj.offDisk();
    const b0 = proj.build(assetName, 0, 0);
    const step = b0.anim?.step ?? 100;
    for (const fi of frameIndices) {
      if (fi === 0) continue; // already captured by b0
      proj.build(assetName, 0, fi * step);
    }
  } finally {
    Canvas.prototype.volume = origVol;
    Canvas.prototype.draw3d = origDraw3d;
  }
  return captured;
}

function benchVolumeSet(label: string, vols: CapturedVolume[], rounds = 3) {
  if (!vols.length) {
    console.log(`\n[${label}] no volumes captured`);
    return;
  }
  // Prepare camera & rays helper matching src/core/volume.ts exactly
  const prepareVol = (v: CapturedVolume) => {
    const o = v.opts;
    const persp = !!o.view && typeof o.view === "object" && "horizon" in o.view;
    const K = o.pixel ?? v.k ?? 1;
    const thick = o.thickness ?? 3;
    const amb = o.ambient ?? 0.35;
    const own = o.shadow ?? 0.4;
    const Dn = compileDensity(v.density, v.clock);
    const lo = Dn.lo, hi = Dn.hi;
    const ext = [0, 1, 2].map((e) => Math.max(1e-6, hi[e] - lo[e]));
    const cell = o.cell ?? Math.max(...ext) / 40;
    const n = ext.map((x) => Math.max(2, Math.min(128, Math.ceil(x / cell) + 1)));
    const st = ext.map((x, e) => x / (n[e] - 1));
    const fakeCanvas = {
      img: { w: v.w, h: v.h, depth: v.depth },
      ox: v.ox,
      oy: v.oy,
      k: v.k,
      index: (x: number, y: number) => {
        const px = Math.floor(x + v.ox), py = Math.floor(y + v.oy);
        return px >= 0 && py >= 0 && px < v.w && py < v.h ? py * v.w + px : -1;
      },
    } as unknown as SurfaceCanvas;
    const origin = !persp && o.view && typeof o.view === "object" ? (o.view as { origin?: unknown }).origin : undefined;
    const cam = viewOf(fakeCanvas, o as never, lo, hi, undefined, "volume", persp, K, origin);
    const pts = corners(lo, hi).map(cam.toScreen);
    let bx0 = cam.x0, bx1 = cam.x0 + cam.W, by0 = cam.y0, by1 = cam.y0 + cam.H;
    if (pts.every((p) => p)) {
      bx0 = Math.max(bx0, Math.floor(Math.min(...pts.map((p) => p![0]))) - 1);
      bx1 = Math.min(bx1, Math.ceil(Math.max(...pts.map((p) => p![0]))) + 1);
      by0 = Math.max(by0, Math.floor(Math.min(...pts.map((p) => p![1]))) - 1);
      by1 = Math.min(by1, Math.ceil(Math.max(...pts.map((p) => p![1]))) + 1);
    }
    const gx0 = Math.floor(bx0 / K), gy0 = Math.floor(by0 / K);
    const GW = Math.ceil(bx1 / K) - gx0, GH = Math.ceil(by1 / K) - gy0;
    const N = GW * GH;
    const rays = new Float32Array(N * 8);
    const vis = v.depth;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        const cx = (gx0 + gx) * K + K / 2, cy = (gy0 + gy) * K + K / 2;
        const r = cam.ray(cx, cy);
        if (!r) continue;
        const s = slab(r.o, r.d, lo, hi);
        if (!s) continue;
        let t0 = Math.max(s[0], persp ? 0.05 : -Infinity), t1 = s[1];
        if (t1 <= t0) continue;
        if (vis) {
          const q = fakeCanvas.index(cx - K / 2, cy - K / 2);
          const a0 = cam.axisDepth([r.o[0] + r.d[0] * t0, r.o[1] + r.d[1] * t0, r.o[2] + r.d[2] * t0]);
          const a1 = cam.axisDepth([r.o[0] + r.d[0] * t1, r.o[1] + r.d[1] * t1, r.o[2] + r.d[2] * t1]);
          if (q >= 0 && Number.isFinite(vis[q]) && a1 > a0) {
            t1 = Math.min(t1, t0 + ((vis[q] - a0) / (a1 - a0)) * (t1 - t0));
          }
          if (t1 <= t0) continue;
        }
        const b = i * 8;
        rays[b] = r.o[0]; rays[b + 1] = r.o[1]; rays[b + 2] = r.o[2];
        rays[b + 3] = r.d[0]; rays[b + 4] = r.d[1]; rays[b + 5] = r.d[2];
        rays[b + 6] = t0; rays[b + 7] = t1;
      }
    }
    return { v, Dn, lo, hi, n, st, cam, rays, N, thick, amb, own };
  };

  const prepped = vols.map(prepareVol);

  const runCpuVol = (p: ReturnType<typeof prepareVol>) => {
    const { Dn, lo, hi, n, st, cam, rays, N, thick, amb, own, v } = p;
    const NX = n[0], NXY = n[0] * n[1];
    const t0 = performance.now();
    const rho = new Float32Array(n[0] * n[1] * n[2]);
    for (let k = 0, q = 0; k < n[2]; k++) {
      for (let j = 0; j < n[1]; j++) {
        for (let i = 0; i < n[0]; i++, q++) {
          rho[q] = Dn.rho(lo[0] + i * st[0], lo[1] + j * st[1], lo[2] + k * st[2]);
        }
      }
    }
    const tRho = performance.now() - t0;

    const at = (g: Float32Array, x: number, y: number, z: number): number => {
      const fx = (x - lo[0]) / st[0], fy = (y - lo[1]) / st[1], fz = (z - lo[2]) / st[2];
      if (fx < 0 || fy < 0 || fz < 0 || fx > n[0] - 1 || fy > n[1] - 1 || fz > n[2] - 1) return 0;
      const i = Math.min(n[0] - 2, Math.floor(fx)), j = Math.min(n[1] - 2, Math.floor(fy)), k = Math.min(n[2] - 2, Math.floor(fz));
      const u = fx - i, vv = fy - j, w = fz - k, q = k * NXY + j * NX + i;
      const a = g[q] + (g[q + 1] - g[q]) * u, b = g[q + NX] + (g[q + NX + 1] - g[q + NX]) * u;
      const cc = g[q + NXY] + (g[q + NXY + 1] - g[q + NXY]) * u, d = g[q + NXY + NX] + (g[q + NXY + NX + 1] - g[q + NXY + NX]) * u;
      const ab = a + (b - a) * vv, cd = cc + (d - cc) * vv;
      return ab + (cd - ab) * w;
    };

    const t1 = performance.now();
    const lit = new Float32Array(rho.length).fill(1);
    const sl = Math.min(...st), L = cam.L;
    for (let k = 0, q = 0; k < n[2]; k++) {
      for (let j = 0; j < n[1]; j++) {
        for (let i = 0; i < n[0]; i++, q++) {
          if (rho[q] > 0 || (i && rho[q - 1] > 0) || (j && rho[q - NX] > 0) || (k && rho[q - NXY] > 0)) {
            let s = 0;
            const x = lo[0] + i * st[0], y = lo[1] + j * st[1], z = lo[2] + k * st[2];
            for (let t = sl; ; t += sl) {
              const px = x + L[0] * t, py = y + L[1] * t, pz = z + L[2] * t;
              if (px < lo[0] || py < lo[1] || pz < lo[2] || px > hi[0] || py > hi[1] || pz > hi[2]) break;
              s += at(rho, px, py, pz);
            }
            lit[q] = Math.exp(-own * thick * s * sl);
          }
        }
      }
    }
    const dt = sl * 0.5;
    const out = new Float32Array(N * 4);
    for (let idx = 0; idx < N; idx++) {
      const b = idx * 8;
      const rt0 = rays[b + 6], rt1 = rays[b + 7];
      if (rt1 <= rt0) continue;
      let T = 1, B = 0, G = 0;
      for (let t = rt0 + dt * 0.5; t < rt1; t += dt) {
        const x = rays[b] + rays[b + 3] * t, y = rays[b + 1] + rays[b + 4] * t, z = rays[b + 2] + rays[b + 5] * t;
        const m = at(rho, x, y, z);
        if (m <= 0.002) continue;
        const a = 1 - Math.exp(-thick * m * dt), w = T * a;
        B += w * (amb + (1 - amb) * at(lit, x, y, z));
        if (v.hasEmit) G += w * m * v.strength;
        T -= w;
        if (T < 0.02) break;
      }
      const A = 1 - T;
      if (A < 0.02) continue;
      out[idx * 4] = A;
      out[idx * 4 + 1] = Math.max(0, Math.min(v.rampLen - 1, Math.round((B / A) * (v.rampLen - 1))));
      out[idx * 4 + 2] = G / A;
    }
    const tLitMarch = performance.now() - t1;
    return { rho, out, tRho, tLitMarch };
  };

  const runGpuFull = (p: ReturnType<typeof prepareVol>) => {
    const { lo, hi, n, st, cam, rays, thick, amb, own, v } = p;
    const o = v.density.o;
    const t0 = performance.now();
    const bb = new SdfBatchBuilder();
    const job = bb.addField(v.density.of, v.clock)!;
    const { ops, params, keepBits } = bb.finish();
    const amp = Math.abs(typeof o.noise === "function" ? o.noise(v.clock) : (o.noise ?? 0));
    const sc = typeof o.scale === "function" ? o.scale(v.clock) : (o.scale ?? 0.5);
    const flowRaw = typeof o.flow === "function" ? o.flow(v.clock) : (o.flow ?? [0, 0, 0]);
    const flow = flowRaw.map((x: any) => (typeof x === "function" ? x(v.clock) : x));
    const ph = v.clock.phase;
    const w0 = 1 - ph, w1 = ph;
    const norm = 1 / Math.sqrt(w0 * w0 + w1 * w1);
    const rhoGpu: Float32Array = gpu.evalDensityGridGpu(ops, params, keepBits, {
      nx: n[0], ny: n[1], nz: n[2],
      opStart: job.opStart, opEnd: job.opEnd,
      octaves: o.octaves ?? 3,
      seed: o.seed ?? 1,
      hasFade: !!o.fade,
      loX: lo[0], loY: lo[1], loZ: lo[2],
      stX: st[0], stY: st[1], stZ: st[2],
      edge: v.density.edge,
      noiseAmp: amp,
      invScale: 1 / sc,
      flowX: flow[0], flowY: flow[1], flowZ: flow[2],
      phase: ph,
      norm,
      fade0: o.fade?.[0] ?? 0,
      fade1: o.fade?.[1] ?? 0,
    });
    const tRhoGpu = performance.now() - t0;

    const t1 = performance.now();
    const outGpu: Float32Array = gpu.volumeGpu(rhoGpu, rays, {
      nx: n[0], ny: n[1], nz: n[2],
      loX: lo[0], loY: lo[1], loZ: lo[2],
      hiX: hi[0], hiY: hi[1], hiZ: hi[2],
      lx: cam.L[0], ly: cam.L[1], lz: cam.L[2],
      thick, own, amb,
      strength: v.strength,
      rampLen: v.rampLen,
      hasEmit: v.hasEmit,
    });
    const tLitMarchGpu = performance.now() - t1;
    return { rhoGpu, outGpu, tRhoGpu, tLitMarchGpu };
  };

  // Parity on first volume
  const c0 = runCpuVol(prepped[0]);
  const g0 = runGpuFull(prepped[0]);
  let maxRho = 0, maxAlpha = 0, toneEq = 0, activeRays = 0;
  for (let i = 0; i < c0.rho.length; i++) maxRho = Math.max(maxRho, Math.abs(c0.rho[i] - g0.rhoGpu[i]));
  for (let i = 0; i < prepped[0].N; i++) {
    const ca = c0.out[i * 4], ga = g0.outGpu[i * 4];
    maxAlpha = Math.max(maxAlpha, Math.abs(ca - ga));
    if (ca > 0 || ga > 0) {
      activeRays++;
      if (c0.out[i * 4 + 1] === g0.outGpu[i * 4 + 1]) toneEq++;
    }
  }

  let cpuRho = 0, cpuLM = 0, gpuRho = 0, gpuLM = 0;
  for (let r = 0; r < rounds; r++) {
    for (const p of prepped) {
      if ((r & 1) === 0) {
        const c = runCpuVol(p); cpuRho += c.tRho; cpuLM += c.tLitMarch;
        const g = runGpuFull(p); gpuRho += g.tRhoGpu; gpuLM += g.tLitMarchGpu;
      } else {
        const g = runGpuFull(p); gpuRho += g.tRhoGpu; gpuLM += g.tLitMarchGpu;
        const c = runCpuVol(p); cpuRho += c.tRho; cpuLM += c.tLitMarch;
      }
    }
  }
  const cnt = rounds * prepped.length;
  const p0 = prepped[0];
  console.log(`\n[${label}] grid=${p0.n.join("x")} rays=${p0.N} (${cnt} calls, alternating)`);
  console.log(`  CPU total: ${fmt((cpuRho + cpuLM) / cnt)}/call  (rho=${fmt(cpuRho / cnt)}, lit+march=${fmt(cpuLM / cnt)})`);
  console.log(`  GPU full:  ${fmt((gpuRho + gpuLM) / cnt)}/call  (rho=${fmt(gpuRho / cnt)}, lit+march=${fmt(gpuLM / cnt)})  --> ${spd(cpuRho + cpuLM, gpuRho + gpuLM)} faster`);
  console.log(`  GPU hybrid (CPU rho + GPU lit/march): ${fmt((cpuRho + gpuLM) / cnt)}/call  --> ${spd(cpuRho + cpuLM, cpuRho + gpuLM)} faster`);
  console.log(`  Parity: max|dRho|=${maxRho.toExponential(2)}, max|dAlpha|=${maxAlpha.toExponential(2)}, toneMatch=${pct(toneEq, activeRays)} (${activeRays} active rays)`);
}

function runVolumeSuite() {
  console.log("\n================================================================");
  console.log("SUITE 2: VERTICAL A2 — volume() ON REAL VOLUMETRIC SCENES");
  console.log("================================================================");

  const gyVols = captureVolumes("examples/hd2d/graveyard.px.js", "graveyard_3d", [0, 1]);
  benchVolumeSet("graveyard_3d MIST_3D (480x270 + depth occlusion)", gyVols, 4);

  const worldVols = captureVolumes("examples/sdf/world.px.js", "grove", [0, 8, 16]);
  benchVolumeSet("sdf/world grove mist+smoke (320x180, 3 frames)", worldVols, 3);
}

// ---------------------------------------------------------------- Suite 3: Vertical B1 (SDF)
interface CapturedSurface {
  label: string;
  field: Sdf;
  clock: Clock;
  rays: Float64Array; // 9*N: ox,oy,oz,dx,dy,dz,t0,t1,e
  light: [number, number, number];
}

function captureSurfaces(
  fileRel: string,
  pickAssets: (order: string[]) => { name: string; frames: number[] }[],
  maxTraces = 128,
): CapturedSurface[] {
  const captured: CapturedSurface[] = [];
  const origSurf = Canvas.prototype.surface;
  const origDraw3d = Canvas.prototype.draw3d;

  const extractRays = (self: any, field: unknown, o: SurfaceOpts) => {
    if (!(field instanceof Sdf) || captured.length >= maxTraces) return;
    const clock = clockOf(self as SurfaceCanvas);
    const C = compile(field, clock);
    if (isEmpty(C.lo, C.hi)) return;
    const persp = !!o.view && typeof o.view === "object" && "horizon" in o.view;
    const K = o.pixel ?? self.k ?? 1;
    const origin = !persp && o.view && typeof o.view === "object" ? (o.view as { origin?: unknown }).origin : undefined;
    const cam = viewOf(self as SurfaceCanvas, o, C.lo, C.hi, undefined, "surface", persp, K, origin);
    const pts = corners(C.lo, C.hi).map(cam.toScreen);
    let bx0 = cam.x0, bx1 = cam.x0 + cam.W, by0 = cam.y0, by1 = cam.y0 + cam.H;
    if (pts.every((p) => p)) {
      bx0 = Math.max(bx0, Math.floor(Math.min(...pts.map((p) => p![0]))) - 1);
      bx1 = Math.min(bx1, Math.ceil(Math.max(...pts.map((p) => p![0]))) + 1);
      by0 = Math.max(by0, Math.floor(Math.min(...pts.map((p) => p![1]))) - 1);
      by1 = Math.min(by1, Math.ceil(Math.max(...pts.map((p) => p![1]))) + 1);
    }
    const gx0 = Math.floor(bx0 / K), gy0 = Math.floor(by0 / K);
    const GW = Math.ceil(bx1 / K) - gx0, GH = Math.ceil(by1 / K) - gy0;
    if (GW <= 0 || GH <= 0) return;
    const all = new Float64Array(GW * GH * 9);
    let n = 0;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const a = cam.ray((gx0 + gx) * K + K / 2, (gy0 + gy) * K + K / 2);
        const s = a && slab(a.o, a.d, C.lo, C.hi);
        if (!a || !s) continue;
        all[n] = a.o[0]; all[n + 1] = a.o[1]; all[n + 2] = a.o[2];
        all[n + 3] = a.d[0]; all[n + 4] = a.d[1]; all[n + 5] = a.d[2];
        all[n + 6] = Math.max(s[0], persp ? 0.05 : -Infinity);
        all[n + 7] = s[1];
        all[n + 8] = cam.near(Math.max(s[0], 0.05));
        n += 9;
      }
    }
    if (n > 0) {
      captured.push({
        label: `${field.node.op}@f${self.frame}`,
        field,
        clock,
        rays: all.slice(0, n),
        light: [cam.L[0], cam.L[1], cam.L[2]],
      });
    }
  };

  // Capture WITHOUT running expensive CPU drawSurface during capture!
  Canvas.prototype.surface = function (field: unknown, opts: SurfaceOpts = {}) {
    extractRays(this, field, (this as any).in3d(opts, true, true));
  };
  Canvas.prototype.draw3d = function (world: unknown, opts: any = {}) {
    const self = this as any;
    const resolved = self.in3d(opts, true, true);
    drawWorld(world, resolved, {
      surface: (f, o) => extractRays(self, f, o as SurfaceOpts),
      splats: () => {},
      voxels: () => {},
      mesh: () => {},
      volume: () => {},
      decal: () => {},
      clock: { t: self.t, phase: self.frames > 0 ? self.frame / self.frames : 0, frame: self.frame, frames: self.frames },
      k: self.k,
    });
  };

  try {
    const proj = loadProject(join(ROOT, fileRel));
    proj.offDisk();
    const picks = pickAssets(proj.order);
    for (const p of picks) {
      if (captured.length >= maxTraces) break;
      const def = proj.assets.get(p.name);
      if (!def) continue;
      const b0 = proj.build(p.name, 0, 0);
      const step = b0.anim?.step ?? 100;
      for (const fi of p.frames) {
        if (fi === 0) continue; // already captured by b0
        if (captured.length >= maxTraces) break;
        proj.build(p.name, 0, fi * step);
      }
    }
  } finally {
    Canvas.prototype.surface = origSurf;
    Canvas.prototype.draw3d = origDraw3d;
  }
  return captured;
}

function cpuMarchAndNormals(c: CapturedSurface, useSpread: boolean) {
  const C = compile(c.field, c.clock);
  const lip = C.lip * 1.05;
  const rays = c.rays;
  const numRays = rays.length / 9;
  const t0 = performance.now();
  let hits: Float64Array;
  if (useSpread && C.pure && spread.march) {
    const res = spread.march({ C, lip }, rays);
    if (res) {
      hits = res.t;
    } else {
      const m = marchOf(C.d, lip);
      hits = new Float64Array(numRays);
      for (let i = 0; i < numRays; i++) {
        const j = i * 9;
        hits[i] = m(rays[j], rays[j + 1], rays[j + 2], rays[j + 3], rays[j + 4], rays[j + 5], rays[j + 6], rays[j + 7], rays[j + 8]);
      }
    }
  } else {
    const m = marchOf(C.d, lip);
    hits = new Float64Array(numRays);
    for (let i = 0; i < numRays; i++) {
      const j = i * 9;
      hits[i] = m(rays[j], rays[j + 1], rays[j + 2], rays[j + 3], rays[j + 4], rays[j + 5], rays[j + 6], rays[j + 7], rays[j + 8]);
    }
  }
  const tMarch = performance.now() - t0;

  const t1 = performance.now();
  const norms = new Float32Array(numRays * 3);
  const d = C.d;
  for (let i = 0; i < numRays; i++) {
    const t = hits[i];
    if (t < 0) continue;
    const j = i * 9;
    const px = rays[j] + rays[j + 3] * t;
    const py = rays[j + 1] + rays[j + 4] * t;
    const pz = rays[j + 2] + rays[j + 5] * t;
    const h = Math.max(1e-4, rays[j + 8] * 0.6);
    const a = d(px + h, py - h, pz - h);
    const b = d(px - h, py - h, pz + h);
    const cc = d(px - h, py + h, pz - h);
    const dd = d(px + h, py + h, pz + h);
    const nx = a - b - cc + dd, ny = -a - b + cc + dd, nz = -a + b - cc + dd;
    const l = Math.hypot(nx, ny, nz) || 1;
    norms[i * 3] = nx / l; norms[i * 3 + 1] = ny / l; norms[i * 3 + 2] = nz / l;
  }
  const tNorm = performance.now() - t1;
  return { hits, norms, tMarch, tNorm };
}

function gpuMarchBatch(
  traces: CapturedSurface[],
  opts: { sweepNh?: number; sweepNa?: number; allowGrid3d?: boolean; gridRes?: number } = {},
) {
  const tSer0 = performance.now();
  const bb = new SdfBatchBuilder();
  const jobsU32 = new Uint32Array(traces.length * 3);
  const jobsLip = new Float32Array(traces.length);
  let totalRays = 0, prims = 0, sweeps = 0, grids3d = 0, sampleMs = 0;
  for (let i = 0; i < traces.length; i++) {
    const j = bb.addField(traces[i].field, traces[i].clock, opts)!;
    jobsU32[i * 3] = j.opStart;
    jobsU32[i * 3 + 1] = j.opEnd;
    jobsU32[i * 3 + 2] = 1; // compute normals on GPU!
    jobsLip[i] = j.lip;
    totalRays += traces[i].rays.length / 9;
    prims += j.prims;
    sweeps += j.sweeps;
    grids3d += j.grids3d;
    sampleMs += j.sampleMs;
  }
  const { ops, params, keepBits } = bb.finish();
  const raysF32 = new Float32Array(totalRays * 9);
  const rayJobs = new Uint32Array(totalRays);
  let off = 0;
  for (let i = 0; i < traces.length; i++) {
    const r = traces[i].rays;
    const n = r.length / 9;
    raysF32.set(r, off * 9);
    rayJobs.fill(i, off, off + n);
    off += n;
  }
  const serMs = performance.now() - tSer0;

  const tGpu0 = performance.now();
  const out: Float32Array = gpu.marchSdfBatchGpu(jobsU32, jobsLip, ops, params, keepBits, raysF32, rayJobs);
  const gpuMs = performance.now() - tGpu0;

  return {
    out,
    serMs,
    sampleMs,
    gpuMs,
    totalMs: serMs + gpuMs,
    totalRays,
    prims,
    sweeps,
    grids3d,
    opsCount: ops.length >> 1,
    paramsKB: (params.byteLength / 1024).toFixed(1),
  };
}

function compareSdfParity(
  traces: CapturedSurface[],
  cpuRes: ReturnType<typeof cpuMarchAndNormals>[],
  gpuOut: Float32Array,
) {
  let total = 0, bothMiss = 0, bothHit = 0, hitMismatch = 0;
  let sumDt = 0, sumAng = 0, toneMatch = 0;
  const dts: number[] = [];
  let off = 0;
  for (let ti = 0; ti < traces.length; ti++) {
    const cr = cpuRes[ti];
    const L = traces[ti].light;
    const n = cr.hits.length;
    for (let i = 0; i < n; i++) {
      total++;
      const ct = cr.hits[i];
      const gt = gpuOut[(off + i) * 8];
      const ch = ct >= 0, gh = gt >= 0;
      if (!ch && !gh) { bothMiss++; continue; }
      if (ch !== gh) { hitMismatch++; continue; }
      bothHit++;
      const dt = Math.abs(ct - gt);
      sumDt += dt;
      dts.push(dt);
      const cnx = cr.norms[i * 3], cny = cr.norms[i * 3 + 1], cnz = cr.norms[i * 3 + 2];
      const gnx = gpuOut[(off + i) * 8 + 1], gny = gpuOut[(off + i) * 8 + 2], gnz = gpuOut[(off + i) * 8 + 3];
      const dotN = Math.max(-1, Math.min(1, cnx * gnx + cny * gny + cnz * gnz));
      sumAng += (Math.acos(dotN) * 180) / Math.PI;
      // Check 4-tone quantized Lambertian ramp parity (how pixel art actually shades normals!)
      const cLum = Math.max(0, cnx * L[0] + cny * L[1] + cnz * L[2]);
      const gLum = Math.max(0, gnx * L[0] + gny * L[1] + gnz * L[2]);
      const cTone = Math.min(3, Math.round(cLum * 3));
      const gTone = Math.min(3, Math.round(gLum * 3));
      if (cTone === gTone) toneMatch++;
    }
    off += n;
  }
  dts.sort((a, b) => a - b);
  const p99 = dts.length ? dts[Math.min(dts.length - 1, Math.floor(dts.length * 0.99))] : 0;
  return {
    total,
    bothHit,
    hitAgreePct: pct(bothHit + bothMiss, total),
    hitMismatch,
    meanDt: bothHit ? sumDt / bothHit : 0,
    p99Dt: p99,
    meanAngDeg: bothHit ? sumAng / bothHit : 0,
    toneMatchPct: pct(toneMatch, bothHit),
    overallPxParityPct: pct(bothMiss + toneMatch, total),
  };
}

function benchSdfBatch(
  label: string,
  traces: CapturedSurface[],
  opts: { sweepNh?: number; sweepNa?: number; allowGrid3d?: boolean; gridRes?: number; runSpread?: boolean; rounds?: number } = {},
) {
  const rounds = opts.rounds ?? 2;
  // Warmup GPU once
  const gWarm = gpuMarchBatch(traces, opts);

  // Measure CPU 1-thread
  let cpu1March = 0, cpu1Norm = 0;
  let cpu1Last: ReturnType<typeof cpuMarchAndNormals>[] = [];
  let cpu6Total = 0;
  let gpuSer = 0, gpuSample = 0, gpuRun = 0;

  for (let r = 0; r < rounds; r++) {
    const runC1 = () => {
      const res: ReturnType<typeof cpuMarchAndNormals>[] = [];
      for (const tr of traces) {
        const c = cpuMarchAndNormals(tr, false);
        cpu1March += c.tMarch;
        cpu1Norm += c.tNorm;
        res.push(c);
      }
      cpu1Last = res;
    };
    const runG = () => {
      const g = gpuMarchBatch(traces, opts);
      gpuSer += g.serMs;
      gpuSample += g.sampleMs;
      gpuRun += g.gpuMs;
    };
    if ((r & 1) === 0) { runC1(); runG(); } else { runG(); runC1(); }
  }
  if (opts.runSpread) {
    for (const tr of traces) {
      const c6 = cpuMarchAndNormals(tr, true);
      cpu6Total += c6.tMarch + c6.tNorm;
    }
  }

  const c1Avg = (cpu1March + cpu1Norm) / rounds;
  const gSerAvg = gpuSer / rounds;
  const gSamAvg = gpuSample / rounds;
  const gRunAvg = gpuRun / rounds;
  const gTotAvg = gSerAvg + gRunAvg;
  const par = compareSdfParity(traces, cpu1Last, gWarm.out);

  console.log(`\n[${label}] jobs=${traces.length} rays=${gWarm.totalRays.toLocaleString()} (prims=${gWarm.prims}, sweeps=${gWarm.sweeps}, grids3d=${gWarm.grids3d}, ops=${gWarm.opsCount}, params=${gWarm.paramsKB} KB)`);
  console.log(`  CPU 1-thread: ${fmt(c1Avg)}  (march=${fmt(cpu1March / rounds)}, norm=${fmt(cpu1Norm / rounds)})`);
  if (opts.runSpread) {
    console.log(`  CPU 6-thread: ${fmt(cpu6Total)}  (${spd(c1Avg, cpu6Total)} vs 1t)`);
  }
  console.log(`  GPU total:    ${fmt(gTotAvg)}  (serialize=${fmt(gSerAvg)} [LUT/grid=${fmt(gSamAvg)}], GPU=${fmt(gRunAvg)})`);
  console.log(`  Speedup:      ${spd(c1Avg, gTotAvg)} vs 1t (GPU-only ${spd(c1Avg, gRunAvg)})${opts.runSpread ? ` | ${spd(cpu6Total, gTotAvg)} vs 6t` : ""}`);
  console.log(`  Parity:       hitAgree=${par.hitAgreePct} (mismatch=${par.hitMismatch}), mean|dt|=${par.meanDt.toExponential(2)}, p99|dt|=${par.p99Dt.toExponential(2)}, meanAng=${par.meanAngDeg.toFixed(2)}°, 4-tone=${par.toneMatchPct}, overallPx=${par.overallPxParityPct}`);
}

function runSdfSuite() {
  console.log("\n================================================================");
  console.log("SUITE 3: VERTICAL B1 — BATCHED SDF RAY-MARCHER + SWEEP LUT");
  console.log("================================================================");

  // 1. examples/sdf/world.px.js (pure analytical + noise + bend + twist)
  const worldTraces = captureSurfaces(
    "examples/sdf/world.px.js",
    () => [{ name: "grove", frames: [0, 4, 8, 12, 16, 20] }],
    30,
  );
  if (worldTraces.length) {
    // 1 frame (oak+house+rock = first 3 traces) and 6-frame batch (18 traces)
    benchSdfBatch("sdf/world 1 frame (oak+house+rock)", worldTraces.slice(0, 3), { runSpread: true, rounds: 2 });
    benchSdfBatch("sdf/world 6-frame batch (18 traces)", worldTraces.slice(0, 18), { runSpread: true, rounds: 2 });
  }

  // 2. lib/characters/haldor_fighter.px.js (150x150, sweeps + custom sdf.field bibF/lappet!)
  const haldorTraces = captureSurfaces(
    "lib/characters/haldor_fighter.px.js",
    (order) => {
      const anims = order.filter((n) => !n.startsWith("_") && !n.includes("sheet") && !n.includes("contact"));
      return anims.slice(0, 16).map((name) => ({ name, frames: [1, 2, 3, 4] }));
    },
    64,
  );
  if (haldorTraces.length) {
    // Isolate OP_SWEEP accuracy vs OP_GRID3D thin-shell aliasing by also stripping non-sweep custom fn nodes
    const stripCustomFn = (s: Sdf): Sdf | null => {
      const n = s.node as any;
      if (n.op === "fn") {
        // Keep sweeps (in HOW), drop non-sweep arbitrary closures
        return (HOW.get(n.d) as any)?.sweep ? s : null;
      }
      if (n.op === "union" || n.op === "intersect") {
        const kids = (n.of as Sdf[]).map(stripCustomFn).filter((x): x is Sdf => x !== null);
        if (!kids.length) return null;
        return kids.length === 1 ? kids[0] : new Sdf({ ...n, of: kids });
      }
      if (n.op === "subtract") {
        const a = stripCustomFn(n.of[0]);
        if (!a) return null;
        const b = stripCustomFn(n.of[1]);
        return b ? new Sdf({ ...n, of: [a, b] }) : a;
      }
      if (n.of instanceof Sdf) {
        const c = stripCustomFn(n.of);
        return c ? new Sdf({ ...n, of: c }) : null;
      }
      return s;
    };
    const haldorSweepOnly = haldorTraces.map((tr) => ({ ...tr, field: stripCustomFn(tr.field) ?? tr.field }));

    benchSdfBatch("haldor_fighter 1 frame WITH custom sdf.field (sweep 33x64, grid 20)", haldorTraces.slice(0, 1), { sweepNh: 33, sweepNa: 64, allowGrid3d: true, gridRes: 20, runSpread: true, rounds: 2 });
    benchSdfBatch("haldor_fighter 1 frame SWEEP-ONLY (33x64, no thin-shell grid3d)", haldorSweepOnly.slice(0, 1), { sweepNh: 33, sweepNa: 64, runSpread: true, rounds: 2 });
    benchSdfBatch("haldor_fighter 1 frame SWEEP-ONLY (49x128, no thin-shell grid3d)", haldorSweepOnly.slice(0, 1), { sweepNh: 49, sweepNa: 128, runSpread: false, rounds: 2 });
    const nBatch = Math.min(32, haldorTraces.length);
    benchSdfBatch(`haldor_fighter ${nBatch}-frame batch WITH grid3d (sweep 33x64, grid 20)`, haldorTraces.slice(0, nBatch), { sweepNh: 33, sweepNa: 64, allowGrid3d: true, gridRes: 20, runSpread: true, rounds: 1 });
    benchSdfBatch(`haldor_fighter ${nBatch}-frame batch SWEEP-ONLY (sweep 33x64)`, haldorSweepOnly.slice(0, nBatch), { sweepNh: 33, sweepNa: 64, runSpread: true, rounds: 1 });
  }

  // 3. examples/hd2d/character_kit.px.js (small ~34x48 dressed character poses WITH sweeps!)
  const kitDressedTraces = captureSurfaces(
    "examples/hd2d/character_kit.px.js",
    (order) => {
      const dressed = order.filter((n) => (n.startsWith("cl_") || n.startsWith("ft_") || n.startsWith("st_")) && !n.endsWith("_ck"));
      return dressed.slice(0, 256).map((name) => ({ name, frames: [0] }));
    },
    256,
  );
  if (kitDressedTraces.length) {
    benchSdfBatch("character_kit DRESSED 1 pose (sweep 33x64)", kitDressedTraces.slice(0, 1), { sweepNh: 33, sweepNa: 64, gridRes: 16, rounds: 3 });
    const k64 = Math.min(64, kitDressedTraces.length);
    benchSdfBatch(`character_kit DRESSED ${k64}-pose batch (sweep 33x64)`, kitDressedTraces.slice(0, k64), { sweepNh: 33, sweepNa: 64, gridRes: 16, rounds: 2 });
    if (kitDressedTraces.length >= 128) {
      benchSdfBatch(`character_kit DRESSED ${kitDressedTraces.length}-pose batch (sweep 33x64)`, kitDressedTraces, { sweepNh: 33, sweepNa: 64, gridRes: 16, rounds: 1 });
    }
  }
}

// ---------------------------------------------------------------- Main
try {
  if (SUITE === "all" || SUITE === "init") {
    runInitSuite();
  } else {
    mkdirSync(CACHE_DIR, { recursive: true });
    const info = gpu.init({ adapter: ADAPTER, backend: BACKEND, cacheDir: CACHE_DIR });
    console.log(`GPU ready: ${info.adapter} (${info.backend}) init=${fmt(info.initMs)} compile=${fmt(info.compileMs)} cacheLoaded=${info.cacheLoaded}`);
  }
  if (SUITE === "all" || SUITE === "post") runPostSuite();
  if (SUITE === "all" || SUITE === "volume") runVolumeSuite();
  if (SUITE === "all" || SUITE === "sdf") runSdfSuite();
} finally {
  gpu.shutdown();
}
