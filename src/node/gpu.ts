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
import { gpuGlow } from "../core/glow.ts";
import { Img, clearVram, gpuScale, vramResident } from "../core/image.ts";
import { gpuLighting } from "../core/light.ts";
import { gpuMesh } from "../core/mesh.ts";
import { type PostOpts, gpuPost } from "../core/post.ts";
import { type Clock, type Compiled, type Sdf } from "../core/sdf.ts";
import { gpuSplats } from "../core/splats.ts";
import { type GpuMarchResult, spread } from "../core/surface.ts";
import { gpuVolume } from "../core/volume.ts";
import { type MeshNativeAddon, runDrawMeshGpu } from "./mesh-gpu.ts";
import { gpuGif } from "./gif.ts";
import { SdfBatchBuilder } from "./sdf-gpu.ts";
import { DIR, gpuTag } from "./store.ts";

interface NativeAddon extends MeshNativeAddon {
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
  probeF64(): { supported: boolean; detail: string };
  applyPostGpu(
    data: Uint32Array,
    cfg: Record<string, unknown>,
    depth: Float32Array | null,
    emit: Uint8Array | null,
    lut: Float32Array | null,
  ): boolean;
  scaleImgGpu(
    srcRgba: Uint32Array,
    dstRgba: Uint32Array,
    srcW: number,
    srcH: number,
    s: number,
    srcEmit: Uint8Array | null,
    dstEmit: Uint8Array | null,
    srcNorm: Int8Array | null,
    dstNorm: Int8Array | null,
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
    jobsF32: Float32Array,
    ops: Uint32Array,
    params: Float32Array,
    keepBits: Uint32Array,
    rays: Float32Array,
    rayJobs: Uint32Array,
  ): Float32Array;
  applyLightingGpu(
    imgData: Uint32Array,
    outData: Uint32Array,
    mapData: Uint32Array,
    fields: Float32Array,
    sourcesF32: Float32Array,
    norm: Int8Array | null,
    emitColors: Uint32Array,
    unlit: Uint8Array | null,
    cfg: Record<string, unknown>,
  ): void;
  applyGlowGpu(
    cellSrc: Uint32Array,
    tileHas: Uint32Array,
    imgData: Uint32Array | null,
    keyedData: Uint32Array | null,
    skipColors: Uint32Array,
    outRgba: Uint32Array | null,
    outWeight: Float32Array | null,
    cfg: Record<string, unknown>,
  ): void;
  rasterSplatsGpu(
    splatsU32: Uint32Array,
    tileData: Uint32Array,
    behind: Float32Array | null,
    outMain: Float32Array,
    outSh: Float32Array | null,
    gw: number,
    gh: number,
    tilesX: number,
    tilesY: number,
    numMats: number,
    hardDisc?: boolean,
  ): void;
  encodeGifGpu(
    frames: Uint32Array[],
    widths: number[],
    heights: number[],
    ms: number[],
    scale: number,
    palette: number[] | null,
  ): { data: Buffer; palette: number[]; unique: number };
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
  inits: 0,
  adapter: "",
  backend: "",
  initMs: 0,
  compileMs: 0,
  cacheLoaded: false,
  postCalls: 0,
  postMs: 0,
  vramChainHits: 0,
  meshCalls: 0,
  meshMs: 0,
  scaleCalls: 0,
  scaleMs: 0,
  lightCalls: 0,
  lightMs: 0,
  glowCalls: 0,
  glowMs: 0,
  splatsCalls: 0,
  splatsMs: 0,
  gifCalls: 0,
  gifFrames: 0,
  gifMs: 0,
  volumeCalls: 0,
  volumeMs: 0,
  sdfCalls: 0,
  sdfBatches: 0,
  sdfBatchItems: 0,
  sdfRays: 0,
  sdfMs: 0,
  sdfCacheHits: 0,
  sdfFallbacks: 0,
  sdfFallbackReasons: {} as Record<string, number>,
};

function recordSdfFallback(reason: string, count = 1): void {
  gpuStats.sdfFallbacks += count;
  const key = reason || "unsupported SDF";
  gpuStats.sdfFallbackReasons[key] = (gpuStats.sdfFallbackReasons[key] ?? 0) + count;
}

const GPU_POST_MIN_PIXELS = 65_536; // >= 256x256
const GPU_CACHE_TAG = "gpu:wgpu-v1";
const BYTECODE_LRU_MAX = 64;

interface CachedBytecode {
  opStart: number;
  opEnd: number;
  ops: Uint32Array;
  params: Float32Array;
  keepBits: Uint32Array;
}

type CachedSdfEntry = { ok: true; data: CachedBytecode } | { ok: false; reason: string };

const bytecodeByKey = new Map<string, CachedSdfEntry>();
let bytecodeByCompiled = new WeakMap<Compiled, CachedSdfEntry>();

function getSerializedSdf(field: Sdf, clock: Clock, C: Compiled): CachedSdfEntry {
  if (C.pure) {
    const hit = bytecodeByKey.get(C.key);
    if (hit !== undefined) {
      bytecodeByKey.delete(C.key);
      bytecodeByKey.set(C.key, hit);
      gpuStats.sdfCacheHits++;
      return hit;
    }
  } else {
    const hit = bytecodeByCompiled.get(C);
    if (hit !== undefined) {
      gpuStats.sdfCacheHits++;
      return hit;
    }
  }
  const bb = new SdfBatchBuilder();
  const job = bb.addField(field, clock);
  const entry: CachedSdfEntry = job
    ? { ok: true, data: { opStart: job.opStart, opEnd: job.opEnd, ...bb.finish() } }
    : { ok: false, reason: bb.lastReason || "unsupported SDF" };
  if (C.pure) {
    if (bytecodeByKey.size >= BYTECODE_LRU_MAX) {
      const oldest = bytecodeByKey.keys().next().value;
      if (oldest !== undefined) bytecodeByKey.delete(oldest);
    }
    bytecodeByKey.set(C.key, entry);
  } else {
    bytecodeByCompiled.set(C, entry);
  }
  return entry;
}

let addon: NativeAddon | undefined;
let exitHooked = false;

export const isGpuActive = (): boolean => gpuStats.active;

/** Candidate optional prebuild npm package names for a given platform/arch (in priority order). */
export function platformGpuPackages(platform: string = process.platform, arch: string = process.arch): string[] {
  if (platform === "win32" && arch === "x64") return ["@pxl/gpu-win32-x64-msvc"];
  if (platform === "win32" && arch === "arm64") return ["@pxl/gpu-win32-arm64-msvc"];
  if (platform === "darwin" && arch === "arm64") return ["@pxl/gpu-darwin-arm64"];
  if (platform === "darwin" && arch === "x64") return ["@pxl/gpu-darwin-x64"];
  if (platform === "linux" && arch === "x64") return ["@pxl/gpu-linux-x64-gnu", "@pxl/gpu-linux-x64-musl"];
  if (platform === "linux" && arch === "arm64") return ["@pxl/gpu-linux-arm64-gnu", "@pxl/gpu-linux-arm64-musl"];
  return [`@pxl/gpu-${platform}-${arch}`];
}

/**
 * Locate the native GPU addon binary:
 * 1. Explicit `PXL_GPU_ADDON` env override (strict: never falls through when set).
 * 2. Local developer build `native/pxl-gpu/pxl_gpu.node`.
 * 3. Optional prebuilt platform package (`@pxl/gpu-<platform>-<arch>...`).
 */
export function resolveAddonPath(opts: {
  platform?: string;
  arch?: string;
  rootDir?: string;
  envAddon?: string;
  resolvePkg?: (spec: string) => string;
} = {}): string | undefined {
  const envAddon = "envAddon" in opts ? opts.envAddon : process.env.PXL_GPU_ADDON;
  if (envAddon !== undefined) {
    return envAddon && existsSync(envAddon) ? envAddon : undefined;
  }
  const root = opts.rootDir ?? join(import.meta.dirname, "..", "..");
  const local = join(root, "native", "pxl-gpu", "pxl_gpu.node");
  if (existsSync(local)) return local;

  const resolver = opts.resolvePkg ?? ((spec: string) => createRequire(import.meta.url).resolve(spec));
  for (const pkg of platformGpuPackages(opts.platform, opts.arch)) {
    for (const spec of [`${pkg}/pxl_gpu.node`, pkg]) {
      try {
        const found = resolver(spec);
        if (found && existsSync(found)) return found;
      } catch { /* optional package not installed */ }
    }
  }
  return undefined;
}

function addonPath(): string | undefined {
  return resolveAddonPath();
}

/** Empirically probe WGSL `f64` shader support on the active GPU device (undefined if GPU inactive). */
export function probeGpuF64(): { supported: boolean; detail: string } | undefined {
  if (!gpuStats.active || !addon) return undefined;
  try {
    return addon.probeF64();
  } catch (err) {
    return { supported: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

export type GpuAdapterInfo = ReturnType<NativeAddon["listAdapters"]>[number];

/** Recommend CPU vs `--gpu` from enumerated adapters (ignores software `Cpu` rasterizers). */
export function recommendGpu(adapters: GpuAdapterInfo[]): {
  mode: "gpu" | "cpu";
  adapter?: GpuAdapterInfo;
  discreteCount: number;
  note: string;
} {
  const hw = adapters.filter((a) => a.deviceType !== "Cpu");
  if (!hw.length) {
    return {
      mode: "cpu",
      discreteCount: 0,
      note: adapters.length
        ? "CPU (no hardware GPU detected; only software/CPU rasterizers present)"
        : "CPU (no compatible GPU adapters found)",
    };
  }
  const score = (a: GpuAdapterInfo) =>
    (a.deviceType === "DiscreteGpu" ? 100 : a.deviceType === "IntegratedGpu" ? 50 : 20) +
    (a.backend === "Vulkan" ? 30 : a.backend === "Metal" ? 25 : a.backend === "Dx12" ? 20 : 5);
  const best = hw.reduce((b, a) => (score(a) > score(b) ? a : b), hw[0]);
  const discreteNames = new Set(hw.filter((a) => a.deviceType === "DiscreteGpu").map((a) => a.name));
  const discreteCount = discreteNames.size;
  if (best.deviceType === "DiscreteGpu") {
    const multi = discreteCount > 1 ? `; ${discreteCount} discrete GPUs — pick one with --gpu-adapter <name>` : "";
    return {
      mode: "gpu",
      adapter: best,
      discreteCount,
      note: `--gpu for heavy 3D/HD-2D/GIF scenes (${best.deviceType}: ${best.name} [${best.backend}]${multi}); stay on CPU for small 2D sprites`,
    };
  }
  return {
    mode: "gpu",
    adapter: best,
    discreteCount,
    note: `--gpu optional (${best.deviceType}: ${best.name} [${best.backend}] — verify gain with --profile; stay on CPU for small 2D sprites)`,
  };
}

/** Enumerate all visible GPU adapters without initializing a device (for `pxl --gpu-list`). */
export function listGpuAdapters(): {
  path?: string;
  adapters: GpuAdapterInfo[];
  missing?: boolean;
  error?: string;
} {
  const path = addonPath();
  if (!path) {
    const pkg = platformGpuPackages()[0];
    return {
      adapters: [],
      missing: true,
      error: `GPU addon not installed (optional ${pkg} or \`npm run build:gpu\` with a Rust toolchain)`,
    };
  }
  try {
    const native = addon ?? (createRequire(import.meta.url)(path) as NativeAddon);
    return { path, adapters: native.listAdapters() };
  } catch (err) {
    return { path, adapters: [], error: err instanceof Error ? err.message : String(err) };
  }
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
      const residentId = vramResident.get(img) ?? 0;
      const chained = native.applyPostGpu(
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
          residentId,
        },
        D ?? null,
        img.emit ?? null,
        lut?.cube.data ?? null,
      );
      clearVram(img);
      if (chained) gpuStats.vramChainHits++;
      gpuStats.postCalls++;
      gpuStats.postMs += performance.now() - t0;
      return true;
    } catch {
      return false;
    }
  };

  gpuMesh.draw = (a) => {
    const t0 = performance.now();
    try {
      const ok = runDrawMeshGpu(native, a);
      if (ok) {
        gpuStats.meshCalls++;
        gpuStats.meshMs += performance.now() - t0;
      }
      return ok;
    } catch {
      return false;
    }
  };

  gpuScale.apply = (src, s) => {
    const t0 = performance.now();
    try {
      const o = new Img(src.w * s, src.h * s);
      const dstEmit = src.emit ? (o.emit = new Uint8Array(o.w * o.h)) : null;
      const dstNorm = src.norm ? (o.norm = new Int8Array(o.w * o.h * 3)) : null;
      native.scaleImgGpu(
        src.data,
        o.data,
        src.w,
        src.h,
        s,
        src.emit ?? null,
        dstEmit,
        src.norm ?? null,
        dstNorm,
      );
      gpuStats.scaleCalls++;
      gpuStats.scaleMs += performance.now() - t0;
      return o;
    } catch {
      return undefined;
    }
  };

  gpuLighting.apply = (a) => {
    const t0 = performance.now();
    try {
      const { img, L, sources, emit, unlit, gw, gh, cell, smooth, relief, amb } = a;
      const nCells = gw * gh;
      const fields = new Float32Array(nCells * (3 + sources.length));
      fields.set(L, 0);
      const sourcesF32 = new Float32Array(sources.length * 8);
      for (let s = 0; s < sources.length; s++) {
        const src = sources[s];
        fields.set(src.f, nCells * (3 + s));
        const b = s * 8;
        sourcesF32[b] = src.p[0];
        sourcesF32[b + 1] = src.p[1];
        sourcesF32[b + 2] = src.p[2];
        sourcesF32[b + 3] = src.kind;
        sourcesF32[b + 4] = src.rgb[0];
        sourcesF32[b + 5] = src.rgb[1];
        sourcesF32[b + 6] = src.rgb[2];
        sourcesF32[b + 7] = 0;
      }
      const emitColors = new Uint32Array(emit.size);
      let ei = 0;
      for (const c of emit) emitColors[ei++] = c >>> 0;
      const out = new Img(img.w, img.h);
      const map = new Img(img.w, img.h);
      native.applyLightingGpu(
        img.data,
        out.data,
        map.data,
        fields,
        sourcesF32,
        img.norm ?? null,
        emitColors,
        unlit ?? null,
        {
          w: img.w,
          h: img.h,
          gw,
          gh,
          cell,
          smooth,
          relief,
          ambR: amb[0],
          ambG: amb[1],
          ambB: amb[2],
        },
      );
      gpuStats.lightCalls++;
      gpuStats.lightMs += performance.now() - t0;
      return { img: out, map };
    } catch {
      return undefined;
    }
  };

  gpuGlow.apply = (a) => {
    const t0 = performance.now();
    try {
      const { img, keyed, cellSrc, tileHas, tw, th, gw, gh, K, r, R, bands, strength, singleColor, tintRgb, src, kept, rampMode } = a;
      const skipColors = new Uint32Array(src.size + kept.size);
      let si = 0;
      for (const c of src) skipColors[si++] = c >>> 0;
      for (const c of kept) skipColors[si++] = c >>> 0;
      const cfg = {
        w: img.w,
        h: img.h,
        gw,
        gh,
        kPix: K,
        rInt: R,
        tw,
        th,
        bands,
        singleColor,
        rF: r,
        strength,
        tr: tintRgb[0],
        tg: tintRgb[1],
        tb: tintRgb[2],
      };
      if (!rampMode) {
        const out = img.copy();
        native.applyGlowGpu(
          cellSrc,
          tileHas,
          img.data,
          keyed === img.data ? null : keyed,
          skipColors,
          out.data,
          null,
          cfg,
        );
        gpuStats.glowCalls++;
        gpuStats.glowMs += performance.now() - t0;
        return { img: out };
      }
      const weight = new Float32Array(gw * gh);
      native.applyGlowGpu(
        cellSrc,
        tileHas,
        null,
        null,
        skipColors,
        null,
        weight,
        cfg,
      );
      gpuStats.glowCalls++;
      gpuStats.glowMs += performance.now() - t0;
      return { weight };
    } catch {
      return undefined;
    }
  };

  gpuSplats.raster = (a) => {
    const t0 = performance.now();
    try {
      const { keep, cx, cy, dep, conic, rad, tone, opacity, matIdx, matOf, shRgb, behind, gx0, gy0, GW, GH, M, useShColor, hardDisc } = a;
      const tilesX = (GW + 15) >> 4;
      const tilesY = (GH + 15) >> 4;
      const numTiles = tilesX * tilesY;
      const tileCounts = new Uint32Array(numTiles);
      const nKeep = keep.length;
      const boxes = new Int32Array(nKeep * 4);
      let estOps = 0;
      let totalRefs = 0;
      let visCount = 0;
      for (let k = 0; k < nKeep; k++) {
        const i = keep[k];
        const ux = cx[i] - gx0, uy = cy[i] - gy0, r = rad[i];
        const x0 = Math.max(0, Math.floor(ux - r));
        const x1 = Math.min(GW - 1, Math.ceil(ux + r));
        const y0 = Math.max(0, Math.floor(uy - r));
        const y1 = Math.min(GH - 1, Math.ceil(uy + r));
        if (x0 > x1 || y0 > y1) {
          boxes[k * 4] = -1;
          continue;
        }
        boxes[k * 4] = x0;
        boxes[k * 4 + 1] = y0;
        boxes[k * 4 + 2] = x1;
        boxes[k * 4 + 3] = y1;
        estOps += (x1 - x0 + 1) * (y1 - y0 + 1);
        visCount++;
        const tx0 = x0 >> 4, tx1 = x1 >> 4, ty0 = y0 >> 4, ty1 = y1 >> 4;
        for (let ty = ty0; ty <= ty1; ty++) {
          const row = ty * tilesX;
          for (let tx = tx0; tx <= tx1; tx++) {
            tileCounts[row + tx]++;
            totalRefs++;
          }
        }
      }
      if (visCount === 0 || estOps < 65_536) return undefined;

      const spBuf = new ArrayBuffer(visCount * 64);
      const spF32 = new Float32Array(spBuf);
      const spI32 = new Int32Array(spBuf);
      const spU32 = new Uint32Array(spBuf);
      const tileData = new Uint32Array(numTiles + 1 + totalRefs);
      let sum = 0;
      for (let t = 0; t < numTiles; t++) {
        tileData[t] = sum;
        sum += tileCounts[t];
      }
      tileData[numTiles] = sum;
      const cursors = tileData.slice(0, numTiles);
      const idxBase = numTiles + 1;

      let si = 0;
      for (let k = 0; k < nKeep; k++) {
        const x0 = boxes[k * 4];
        if (x0 < 0) continue;
        const y0 = boxes[k * 4 + 1], x1 = boxes[k * 4 + 2], y1 = boxes[k * 4 + 3];
        const i = keep[k];
        const b = si * 16;
        spF32[b] = cx[i] - gx0;
        spF32[b + 1] = cy[i] - gy0;
        spF32[b + 2] = dep[i];
        spF32[b + 3] = opacity[i];
        spF32[b + 4] = conic[i * 3];
        spF32[b + 5] = conic[i * 3 + 1];
        spF32[b + 6] = conic[i * 3 + 2];
        spF32[b + 7] = tone[i];
        if (shRgb) {
          spF32[b + 8] = shRgb[i * 3];
          spF32[b + 9] = shRgb[i * 3 + 1];
          spF32[b + 10] = shRgb[i * 3 + 2];
        }
        spF32[b + 11] = matOf[matIdx[i]];
        spI32[b + 12] = x0;
        spI32[b + 13] = y0;
        spI32[b + 14] = x1;
        spI32[b + 15] = y1;
        const tx0 = x0 >> 4, tx1 = x1 >> 4, ty0 = y0 >> 4, ty1 = y1 >> 4;
        for (let ty = ty0; ty <= ty1; ty++) {
          const row = ty * tilesX;
          for (let tx = tx0; tx <= tx1; tx++) {
            const ti = row + tx;
            tileData[idxBase + cursors[ti]++] = si;
          }
        }
        si++;
      }

      const N = GW * GH;
      let cleanBehind: Float32Array | null = null;
      if (behind) {
        cleanBehind = new Float32Array(N);
        for (let j = 0; j < N; j++) cleanBehind[j] = Number.isFinite(behind[j]) ? behind[j] : 1e37;
      }
      const outMain = new Float32Array(N * 4);
      const outSh = useShColor ? new Float32Array(N * 4) : null;
      native.rasterSplatsGpu(spU32, tileData, cleanBehind, outMain, outSh, GW, GH, tilesX, tilesY, M, !!hardDisc);
      gpuStats.splatsCalls++;
      gpuStats.splatsMs += performance.now() - t0;
      return { outMain, outSh: outSh ?? undefined };
    } catch {
      return undefined;
    }
  };

  gpuGif.encode = (frames, opts) => {
    const t0 = performance.now();
    try {
      const scale = Math.max(1, Math.floor(opts.scale ?? 1));
      const bufs = frames.map((f) => f.img.data);
      const widths = frames.map((f) => f.img.w);
      const heights = frames.map((f) => f.img.h);
      const ms = frames.map((f) => f.ms);
      const pal = opts.palette ?? null;
      const res = native.encodeGifGpu(bufs, widths, heights, ms, scale, pal);
      opts.onInfo?.({ frames: frames.length, unique: res.unique });
      opts.onPalette?.(res.palette);
      gpuStats.gifCalls++;
      gpuStats.gifFrames += frames.length;
      gpuStats.gifMs += performance.now() - t0;
      return res.data;
    } catch {
      return undefined;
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

  spread.gpu = (P, rays, req) => {
    const t0 = performance.now();
    const ser = getSerializedSdf(P.field, P.clock, P.C);
    if (!ser.ok) {
      recordSdfFallback(ser.reason);
      return undefined;
    }
    const { opStart, opEnd, ops, params, keepBits } = ser.data;
    const numRays = rays.length / 9;
    const raysF32 = new Float32Array(rays.length);
    raysF32.set(rays);
    const wantNormals = req?.normals !== false;
    const wantShadows = !!req?.shadows && !!req.light && !!req.lo && !!req.hi;
    const wantAo = !!req?.ao;
    const flags = (wantNormals || wantShadows || wantAo ? 1 : 0) | (wantShadows ? 2 : 0) | (wantAo ? 4 : 0);
    const jobsU32 = new Uint32Array([opStart, opEnd, flags]);
    const jobsF32 = wantShadows
      ? new Float32Array([
          P.lip,
          req!.lo![0], req!.lo![1], req!.lo![2],
          req!.hi![0], req!.hi![1], req!.hi![2],
          req!.light![0], req!.light![1], req!.light![2],
          req!.soft ?? 0,
        ])
      : new Float32Array([P.lip]);
    const rayJobs = new Uint32Array(numRays); // all 0
    try {
      const packed = native.marchSdfBatchGpu(jobsU32, jobsF32, ops, params, keepBits, raysF32, rayJobs);
      const t = new Float64Array(numRays);
      const n = wantNormals ? new Float32Array(numRays * 3) : undefined;
      const shadow = wantShadows ? new Uint8Array(numRays) : undefined;
      const ao = wantAo ? new Float32Array(numRays) : undefined;
      for (let i = 0; i < numRays; i++) {
        const b = i * 8;
        t[i] = packed[b];
        if (n) {
          n[i * 3] = packed[b + 1];
          n[i * 3 + 1] = packed[b + 2];
          n[i * 3 + 2] = packed[b + 3];
        }
        if (shadow) shadow[i] = packed[b + 4] > 0.5 ? 1 : 0;
        if (ao) ao[i] = packed[b + 5];
      }
      const ms = performance.now() - t0;
      gpuStats.sdfCalls++;
      gpuStats.sdfRays += numRays;
      gpuStats.sdfMs += ms;
      return { t, n, shadow, ao, ms };
    } catch {
      recordSdfFallback("GPU dispatch error");
      return undefined;
    }
  };

  spread.gpuBatch = (items) => {
    const out: (GpuMarchResult | undefined)[] = new Array(items.length);
    if (!items.length) return out;
    const t0 = performance.now();
    const bb = new SdfBatchBuilder();
    const dedup = new Map<string, { opStart: number; opEnd: number }>();
    const accepted: { idx: number; opStart: number; opEnd: number; flags: number; numRays: number; wantNormals: boolean; wantShadows: boolean; wantAo: boolean }[] = [];
    let totalRays = 0;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const numRays = it.rays.length / 9;
      if (numRays === 0) continue;
      let span = it.C.pure ? dedup.get(it.C.key) : undefined;
      if (!span) {
        const job = bb.addField(it.field, it.clock);
        if (!job) {
          recordSdfFallback(bb.lastReason || "unsupported SDF");
          continue;
        }
        span = { opStart: job.opStart, opEnd: job.opEnd };
        if (it.C.pure) dedup.set(it.C.key, span);
      } else {
        gpuStats.sdfCacheHits++;
      }
      const req = it.req;
      const wantNormals = req.normals !== false;
      const wantShadows = !!req.shadows && !!req.light && !!req.lo && !!req.hi;
      const wantAo = !!req.ao;
      const flags = (wantNormals || wantShadows || wantAo ? 1 : 0) | (wantShadows ? 2 : 0) | (wantAo ? 4 : 0);
      accepted.push({ idx: i, opStart: span.opStart, opEnd: span.opEnd, flags, numRays, wantNormals, wantShadows, wantAo });
      totalRays += numRays;
    }

    if (!accepted.length) return out;

    const { ops, params, keepBits } = bb.finish();
    const jobsU32 = new Uint32Array(accepted.length * 3);
    const jobsF32 = new Float32Array(accepted.length * 11);
    const raysF32 = new Float32Array(totalRays * 9);
    const rayJobs = new Uint32Array(totalRays);
    let rayOff = 0;

    for (let j = 0; j < accepted.length; j++) {
      const a = accepted[j];
      const it = items[a.idx];
      const req = it.req;
      jobsU32[j * 3] = a.opStart;
      jobsU32[j * 3 + 1] = a.opEnd;
      jobsU32[j * 3 + 2] = a.flags;
      const fb = j * 11;
      jobsF32[fb] = it.lip;
      if (a.wantShadows) {
        jobsF32[fb + 1] = req.lo![0];
        jobsF32[fb + 2] = req.lo![1];
        jobsF32[fb + 3] = req.lo![2];
        jobsF32[fb + 4] = req.hi![0];
        jobsF32[fb + 5] = req.hi![1];
        jobsF32[fb + 6] = req.hi![2];
        jobsF32[fb + 7] = req.light![0];
        jobsF32[fb + 8] = req.light![1];
        jobsF32[fb + 9] = req.light![2];
        jobsF32[fb + 10] = req.soft ?? 0;
      }
      raysF32.set(it.rays, rayOff * 9);
      rayJobs.fill(j, rayOff, rayOff + a.numRays);
      rayOff += a.numRays;
    }

    try {
      const packed = native.marchSdfBatchGpu(jobsU32, jobsF32, ops, params, keepBits, raysF32, rayJobs);
      const ms = performance.now() - t0;
      const perItemMs = ms / accepted.length;
      let off = 0;
      for (let j = 0; j < accepted.length; j++) {
        const a = accepted[j];
        const nr = a.numRays;
        const t = new Float64Array(nr);
        const n = a.wantNormals ? new Float32Array(nr * 3) : undefined;
        const shadow = a.wantShadows ? new Uint8Array(nr) : undefined;
        const ao = a.wantAo ? new Float32Array(nr) : undefined;
        for (let r = 0; r < nr; r++) {
          const b = (off + r) * 8;
          t[r] = packed[b];
          if (n) {
            n[r * 3] = packed[b + 1];
            n[r * 3 + 1] = packed[b + 2];
            n[r * 3 + 2] = packed[b + 3];
          }
          if (shadow) shadow[r] = packed[b + 4] > 0.5 ? 1 : 0;
          if (ao) ao[r] = packed[b + 5];
        }
        out[a.idx] = { t, n, shadow, ao, ms: perItemMs };
        off += nr;
      }
      gpuStats.sdfCalls++;
      gpuStats.sdfBatches++;
      gpuStats.sdfBatchItems += accepted.length;
      gpuStats.sdfRays += totalRays;
      gpuStats.sdfMs += ms;
    } catch {
      recordSdfFallback("GPU dispatch error", accepted.length);
    }
    return out;
  };

  gpuTag.value = () => GPU_CACHE_TAG;
}

function uninstallHooks(): void {
  gpuPost.apply = undefined;
  gpuMesh.draw = undefined;
  gpuScale.apply = undefined;
  gpuLighting.apply = undefined;
  gpuGlow.apply = undefined;
  gpuSplats.raster = undefined;
  gpuGif.encode = undefined;
  gpuVolume.eval = undefined;
  spread.gpu = undefined;
  spread.gpuBatch = undefined;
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
  if (
    gpuStats.active &&
    (!opts.adapter || gpuStats.adapter.toLowerCase().includes(opts.adapter.toLowerCase())) &&
    (!opts.backend || gpuStats.backend.toLowerCase() === opts.backend.toLowerCase())
  ) {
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
    const pkg = platformGpuPackages()[0];
    const reason = `GPU addon not found (install optional ${pkg} or run \`npm run build:gpu\` with a Rust toolchain); continuing on CPU`;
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
      inits: gpuStats.inits + 1,
      adapter: info.adapter,
      backend: info.backend,
      initMs: info.initMs,
      compileMs: info.compileMs,
      cacheLoaded: info.cacheLoaded,
      postCalls: 0,
      postMs: 0,
      vramChainHits: 0,
      meshCalls: 0,
      meshMs: 0,
      scaleCalls: 0,
      scaleMs: 0,
      lightCalls: 0,
      lightMs: 0,
      glowCalls: 0,
      glowMs: 0,
      splatsCalls: 0,
      splatsMs: 0,
      gifCalls: 0,
      gifFrames: 0,
      gifMs: 0,
      volumeCalls: 0,
      volumeMs: 0,
      sdfCalls: 0,
      sdfBatches: 0,
      sdfBatchItems: 0,
      sdfRays: 0,
      sdfMs: 0,
      sdfCacheHits: 0,
      sdfFallbacks: 0,
      sdfFallbackReasons: {},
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
  bytecodeByKey.clear();
  bytecodeByCompiled = new WeakMap();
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
  if (gpuStats.meshCalls) parts.push(`mesh ${gpuStats.meshCalls} (${fmt(gpuStats.meshMs)})`);
  if (gpuStats.postCalls) {
    const ch = gpuStats.vramChainHits ? `, ${gpuStats.vramChainHits} VRAM-chained` : "";
    parts.push(`post ${gpuStats.postCalls} (${fmt(gpuStats.postMs)}${ch})`);
  }
  if (gpuStats.scaleCalls) parts.push(`scale ${gpuStats.scaleCalls} (${fmt(gpuStats.scaleMs)})`);
  if (gpuStats.lightCalls) parts.push(`lighting ${gpuStats.lightCalls} (${fmt(gpuStats.lightMs)})`);
  if (gpuStats.glowCalls) parts.push(`glow ${gpuStats.glowCalls} (${fmt(gpuStats.glowMs)})`);
  if (gpuStats.splatsCalls) parts.push(`splats ${gpuStats.splatsCalls} (${fmt(gpuStats.splatsMs)})`);
  if (gpuStats.gifCalls) parts.push(`gif ${gpuStats.gifCalls} / ${gpuStats.gifFrames}f (${fmt(gpuStats.gifMs)})`);
  if (gpuStats.volumeCalls) parts.push(`volume ${gpuStats.volumeCalls} (${fmt(gpuStats.volumeMs)})`);
  if (gpuStats.sdfCalls) {
    const batchNote = gpuStats.sdfBatches ? ` (${gpuStats.sdfBatches} batch${gpuStats.sdfBatches === 1 ? "" : "es"} / ${gpuStats.sdfBatchItems} traces)` : "";
    const cacheNote = gpuStats.sdfCacheHits ? `, ${gpuStats.sdfCacheHits} cache hits` : "";
    parts.push(`sdf ${gpuStats.sdfCalls}${batchNote} / ${gpuStats.sdfRays.toLocaleString()} rays (${fmt(gpuStats.sdfMs)}${cacheNote})`);
  }
  if (gpuStats.sdfFallbacks) {
    const reasons = Object.entries(gpuStats.sdfFallbackReasons)
      .sort((a, b) => b[1] - a[1])
      .map(([r, c]) => `${r} x${c}`)
      .join(", ");
    const hint = gpuStats.sdfFallbackReasons["custom sdf.field()"]
      ? " — use analytical primitives or j.sweep() for GPU"
      : "";
    parts.push(`${gpuStats.sdfFallbacks} sdf CPU fallback${gpuStats.sdfFallbacks === 1 ? "" : "s"}${reasons ? ` (${reasons}${hint})` : ""}`);
  }
  const work = parts.length ? parts.join(", ") : "no eligible GPU ops ran";
  return `gpu: ${gpuStats.adapter} (${gpuStats.backend}, init ${Math.round(gpuStats.initMs)} ms + compile ${Math.round(gpuStats.compileMs)} ms${gpuStats.cacheLoaded ? " cached" : " cold"}): ${work}`;
}

const GPU_HOT_RE = /\b(?:mesh|sunlight|post|surface|volume|light|glow|splats|gif|sdf)\.ts\b|\(compiled sdf\)/;

/**
 * Hardware-aware hint for `pxl build --profile` / `pxl check --profile` when GPU is OFF.
 * Stays completely silent on machines without the optional GPU addon or on fast/2D builds.
 */
export function gpuProfileHint(totalMs: number, hotPxlRows: string[], addonPresent = !!addonPath()): string {
  if (gpuStats.active || totalMs < 2000 || !addonPresent) return "";
  if (!hotPxlRows.some((r) => GPU_HOT_RE.test(r))) return "";
  return "tip: optional GPU addon is available on this machine — re-run with --gpu (or check adapters via `pxl --gpu-list`, rules in `pxl help gpu`)";
}
