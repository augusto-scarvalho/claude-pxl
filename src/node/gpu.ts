// Optional GPU acceleration backend (Rust wgpu N-API addon: native/pxl-gpu/pxl_gpu.node).
// Strictly opt-in: never loaded unless `--gpu` / `--gpu-adapter` or `PXL_GPU` is explicitly set.
// When enabled, hooks into core post(), volume(), and surface() (analytical SDFs + j.sweep 2D LUTs),
// isolates disk cache keys in store.ts so CPU golden caches are untouched, and persists a Vulkan
// pipeline cache to disk (~70 ms warm startup). Falls back cleanly to CPU if addon or GPU is absent.
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { isMainThread } from "node:worker_threads";
import { type Color } from "../core/color.ts";
import { type Img } from "../core/image.ts";
import { type PostOpts, gpuPost } from "../core/post.ts";
import { spread } from "../core/surface.ts";
import { gpuVolume } from "../core/volume.ts";
import { SdfBatchBuilder } from "./sdf-gpu.ts";
import { DIR, gpuTag } from "./store.ts";

interface NativeAddon {
  listAdapters(): {
    name: string;
    backend: string;
    deviceType: string;
    vendor: number;
    device: number;
    hasPipelineCache: boolean;
    hasF64: boolean;
  }[];
  init(opts?: { adapter?: string; backend?: string; cacheDir?: string }): {
    adapter: string;
    backend: string;
    initMs: number;
    compileMs: number;
    cacheLoaded: boolean;
    hasPipelineCache: boolean;
    hasF64: boolean;
  };
  shutdown(): void;
  applyPostGpu(
    data: Uint32Array,
    cfg: Record<string, unknown>,
    depth: Float32Array | null,
    emit: Uint8Array | null,
    lut: Float32Array | null,
  ): void;
  volumeGpu(rho: Float32Array, rays: Float32Array, cfg: Record<string, unknown>): Float32Array;
  evalDensityGridGpu(
    ops: Uint32Array,
    params: Float32Array,
    keepBits: Uint32Array,
    cfg: Record<string, unknown>,
  ): Float32Array;
  marchSdfBatchGpu(
    jobsU32: Uint32Array,
    jobsLip: Float32Array,
    ops: Uint32Array,
    params: Float32Array,
    keepBits: Uint32Array,
    rays: Float32Array,
    rayJobs: Uint32Array,
  ): Float32Array;
}

export interface GpuStatus {
  active: boolean;
  adapter?: string;
  backend?: string;
  initMs?: number;
  compileMs?: number;
  cacheLoaded?: boolean;
  reason?: string;
}

export const gpuStats = {
  active: false,
  adapter: "",
  backend: "",
  initMs: 0,
  compileMs: 0,
  cacheLoaded: false,
  postCalls: 0,
  postMs: 0,
  volumeCalls: 0,
  volumeMs: 0,
  sdfCalls: 0,
  sdfRays: 0,
  sdfMs: 0,
  sdfFallbacks: 0,
};

const GPU_POST_MIN_PIXELS = 65_536; // >= 256x256
const GPU_CACHE_TAG = "gpu:wgpu-v1";

let addon: NativeAddon | undefined;
let exitHooked = false;

export const isGpuActive = (): boolean => gpuStats.active;

function addonPath(): string | undefined {
  if (process.env.PXL_GPU_ADDON !== undefined) {
    return process.env.PXL_GPU_ADDON && existsSync(process.env.PXL_GPU_ADDON)
      ? process.env.PXL_GPU_ADDON
      : undefined;
  }
  const root = join(import.meta.dirname, "..", "..");
  const local = join(root, "native", "pxl-gpu", "pxl_gpu.node");
  return existsSync(local) ? local : undefined;
}

function installHooks(native: NativeAddon): void {
  gpuPost.apply = (img: Img, o: PostOpts, fogColor: Color | null, frame: number): boolean => {
    const { w, h } = img;
    if (w * h < GPU_POST_MIN_PIXELS) return false;
    const t0 = performance.now();
    const D = img.depth;
    let fd = 0;
    let sharp = o.sharp ?? 1;
    let softN = 4, softF = 4;
    if (o.blur && D) {
      const [fc, fr] = o.focus ?? [w >> 1, h >> 1];
      fd = D[Math.max(0, Math.min(h - 1, Math.floor(fr))) * w + Math.max(0, Math.min(w - 1, Math.floor(fc)))];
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

    try {
      native.applyPostGpu(
        img.data,
        {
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
        D ?? null,
        img.emit ?? null,
        lut?.cube.data ?? null,
      );
      gpuStats.postCalls++;
      gpuStats.postMs += performance.now() - t0;
      return true;
    } catch {
      return false;
    }
  };

  gpuVolume.eval = (a) => {
    const t0 = performance.now();
    try {
      let rho: Float32Array | undefined;
      const bb = new SdfBatchBuilder();
      const job = bb.addField(a.density.of, a.clock);
      if (job) {
        const { ops, params, keepBits } = bb.finish();
        const o = a.density.o;
        const amp = Math.abs(typeof o.noise === "function" ? o.noise(a.clock) : (o.noise ?? 0));
        const sc = typeof o.scale === "function" ? o.scale(a.clock) : (o.scale ?? 0.5);
        const flowRaw = typeof o.flow === "function" ? o.flow(a.clock) : (o.flow ?? [0, 0, 0]);
        const flow = (flowRaw as unknown[]).map((x) => (typeof x === "function" ? (x as (c: typeof a.clock) => number)(a.clock) : (x as number)));
        const ph = a.clock.phase;
        const w0 = 1 - ph, w1 = ph;
        const norm = 1 / Math.sqrt(w0 * w0 + w1 * w1);
        rho = native.evalDensityGridGpu(ops, params, keepBits, {
          nx: a.n[0], ny: a.n[1], nz: a.n[2],
          opStart: job.opStart, opEnd: job.opEnd,
          octaves: o.octaves ?? 3,
          seed: o.seed ?? 1,
          hasFade: !!o.fade,
          loX: a.lo[0], loY: a.lo[1], loZ: a.lo[2],
          stX: a.st[0], stY: a.st[1], stZ: a.st[2],
          edge: a.density.edge,
          noiseAmp: amp,
          invScale: 1 / sc,
          flowX: flow[0], flowY: flow[1], flowZ: flow[2],
          phase: ph,
          norm,
          fade0: o.fade?.[0] ?? 0,
          fade1: o.fade?.[1] ?? 0,
        });
      } else {
        rho = a.cpuRho();
      }
      const packed = native.volumeGpu(rho, a.rays, {
        nx: a.n[0], ny: a.n[1], nz: a.n[2],
        loX: a.lo[0], loY: a.lo[1], loZ: a.lo[2],
        hiX: a.hi[0], hiY: a.hi[1], hiZ: a.hi[2],
        lx: a.L[0], ly: a.L[1], lz: a.L[2],
        thick: a.thick,
        own: a.own,
        amb: a.amb,
        strength: a.strength,
        rampLen: a.rampLen,
        hasEmit: a.hasEmit,
      });
      const N = a.rays.length / 8;
      const alpha = new Float32Array(N);
      const tone = new Int8Array(N);
      const glow = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const b = i * 4;
        alpha[i] = packed[b];
        tone[i] = packed[b + 1];
        glow[i] = packed[b + 2];
      }
      gpuStats.volumeCalls++;
      gpuStats.volumeMs += performance.now() - t0;
      return { alpha, tone, glow, ...(a.needRho ? { rho } : {}) };
    } catch {
      return undefined;
    }
  };

  spread.gpu = (P, rays) => {
    const t0 = performance.now();
    const bb = new SdfBatchBuilder();
    const job = bb.addField(P.field, P.clock);
    if (!job) {
      gpuStats.sdfFallbacks++;
      return undefined;
    }
    const { ops, params, keepBits } = bb.finish();
    const numRays = rays.length / 9;
    const raysF32 = new Float32Array(rays.length);
    raysF32.set(rays);
    const jobsU32 = new Uint32Array([job.opStart, job.opEnd, 1]);
    const jobsLip = new Float32Array([P.lip]);
    const rayJobs = new Uint32Array(numRays); // all 0
    try {
      const packed = native.marchSdfBatchGpu(jobsU32, jobsLip, ops, params, keepBits, raysF32, rayJobs);
      const t = new Float64Array(numRays);
      const n = new Float32Array(numRays * 3);
      for (let i = 0; i < numRays; i++) {
        const b = i * 4;
        t[i] = packed[b];
        n[i * 3] = packed[b + 1];
        n[i * 3 + 1] = packed[b + 2];
        n[i * 3 + 2] = packed[b + 3];
      }
      const ms = performance.now() - t0;
      gpuStats.sdfCalls++;
      gpuStats.sdfRays += numRays;
      gpuStats.sdfMs += ms;
      return { t, n, ms };
    } catch {
      gpuStats.sdfFallbacks++;
      return undefined;
    }
  };

  gpuTag.value = () => GPU_CACHE_TAG;
}

function uninstallHooks(): void {
  gpuPost.apply = undefined;
  gpuVolume.eval = undefined;
  spread.gpu = undefined;
  gpuTag.value = () => "";
}

/**
 * Explicitly enable optional GPU acceleration. Safe to call multiple times; never throws on
 * missing addon or hardware (logs a concise warning unless `quiet` and falls back to CPU).
 */
export function enableGpu(opts: {
  adapter?: string;
  backend?: string;
  cacheDir?: string;
  quiet?: boolean;
} = {}): GpuStatus {
  if (!isMainThread) {
    return { active: false, reason: "GPU runs on the main thread only" };
  }
  if (gpuStats.active && !opts.adapter && !opts.backend) {
    return {
      active: true,
      adapter: gpuStats.adapter,
      backend: gpuStats.backend,
      initMs: gpuStats.initMs,
      compileMs: gpuStats.compileMs,
      cacheLoaded: gpuStats.cacheLoaded,
    };
  }
  const path = addonPath();
  if (!path) {
    const reason = "GPU addon not built (run `npm run build:gpu` with a Rust toolchain); continuing on CPU";
    if (!opts.quiet) console.error(`pxl --gpu: ${reason}`);
    return { active: false, reason };
  }
  try {
    if (!addon) {
      const req = createRequire(import.meta.url);
      addon = req(path) as NativeAddon;
    }
    const cacheDir = opts.cacheDir ?? join(dirname(DIR), "gpu");
    mkdirSync(cacheDir, { recursive: true });
    const info = addon.init({
      ...(opts.adapter ? { adapter: opts.adapter } : {}),
      ...(opts.backend ? { backend: opts.backend } : {}),
      cacheDir,
    });
    Object.assign(gpuStats, {
      active: true,
      adapter: info.adapter,
      backend: info.backend,
      initMs: info.initMs,
      compileMs: info.compileMs,
      cacheLoaded: info.cacheLoaded,
      postCalls: 0,
      postMs: 0,
      volumeCalls: 0,
      volumeMs: 0,
      sdfCalls: 0,
      sdfRays: 0,
      sdfMs: 0,
      sdfFallbacks: 0,
    });
    installHooks(addon);
    if (!exitHooked) {
      exitHooked = true;
      process.on("exit", () => disableGpu());
    }
    return {
      active: true,
      adapter: info.adapter,
      backend: info.backend,
      initMs: info.initMs,
      compileMs: info.compileMs,
      cacheLoaded: info.cacheLoaded,
    };
  } catch (err) {
    uninstallHooks();
    gpuStats.active = false;
    const msg = err instanceof Error ? err.message : String(err);
    const reason = `GPU init failed (${msg}); continuing on CPU`;
    if (!opts.quiet) console.error(`pxl --gpu: ${reason}`);
    return { active: false, reason };
  }
}

/** Enable GPU if `PXL_GPU` is set to a truthy value or adapter filter substring (e.g. `1`, `5070`, `3090`). */
export function enableGpuFromEnv(quiet = false): GpuStatus | undefined {
  const raw = process.env.PXL_GPU?.trim();
  if (!raw || raw === "0" || raw.toLowerCase() === "false" || raw.toLowerCase() === "off") return undefined;
  const envAdapter = process.env.PXL_GPU_ADAPTER?.trim();
  const isGeneric = raw === "1" || raw.toLowerCase() === "true" || raw.toLowerCase() === "on";
  const adapter = envAdapter || (isGeneric ? undefined : raw);
  const backend = process.env.PXL_GPU_BACKEND?.trim() || undefined;
  return enableGpu({ adapter, backend, quiet });
}

export function disableGpu(): void {
  uninstallHooks();
  gpuStats.active = false;
  if (addon) {
    try {
      addon.shutdown();
    } catch { /* ignore on exit */ }
  }
}

/** Summary line for `pxl build --profile` / `pxl check --profile` (empty string when GPU is off). */
export function gpuSaid(): string {
  if (!gpuStats.active) return "";
  const fmt = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);
  const parts: string[] = [];
  if (gpuStats.postCalls) parts.push(`post ${gpuStats.postCalls} (${fmt(gpuStats.postMs)})`);
  if (gpuStats.volumeCalls) parts.push(`volume ${gpuStats.volumeCalls} (${fmt(gpuStats.volumeMs)})`);
  if (gpuStats.sdfCalls) parts.push(`sdf ${gpuStats.sdfCalls} / ${gpuStats.sdfRays.toLocaleString()} rays (${fmt(gpuStats.sdfMs)})`);
  if (gpuStats.sdfFallbacks) parts.push(`${gpuStats.sdfFallbacks} sdf CPU fallback${gpuStats.sdfFallbacks === 1 ? "" : "s"}`);
  const work = parts.length ? parts.join(", ") : "no eligible GPU ops ran";
  return `gpu: ${gpuStats.adapter} (${gpuStats.backend}, init ${Math.round(gpuStats.initMs)} ms + compile ${Math.round(gpuStats.compileMs)} ms${gpuStats.cacheLoaded ? " cached" : " cold"}): ${work}`;
}
