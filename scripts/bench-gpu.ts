// Reproducible CPU vs optional Rust wgpu GPU benchmark and pixel-parity harness.
// Usage: node scripts/bench-gpu.ts [--adapter <name>] [--only plaza,sanctuary,world,lighting]
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { decodePng } from "../src/node/png.ts";
import { listGpuAdapters, recommendGpu } from "../src/node/gpu.ts";

interface CaseDef {
  id: string;
  file: string;
  only: string;
  outRel: string;
  note: string;
}

const CASES: CaseDef[] = [
  { id: "plaza", file: "examples/hd2d/plaza.px.js", only: "plaza_hd", outRel: "scenes/plaza_hd.png", note: "1080p HD-2D mesh + SunMap + VRAM post + GIF" },
  { id: "sanctuary", file: "examples/sanctuary_3d.px.js", only: "sanctuary_hd", outRel: "scenes/sanctuary_hd.png", note: "640x360x12f SDF + dual 3D volume + UnrealBloom" },
  { id: "world", file: "examples/sdf/world.px.js", only: "grove_showcase", outRel: "scenes/grove_showcase.png", note: "48f 3D SDF + volume + world3d" },
  { id: "lighting", file: "examples/lighting.px.js", only: "tavern", outRel: "scenes/tavern.png", note: "2D lamps + normal-map lighting + glow" },
];

function parseCli(argv: string[]) {
  let adapter: string | undefined;
  let only: string[] | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--adapter") adapter = argv[++i];
    else if (argv[i] === "--only") only = argv[++i]?.split(",").map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === "-h" || argv[i] === "--help") {
      console.log("Usage: node scripts/bench-gpu.ts [--adapter <name>] [--only plaza,sanctuary,world,lighting]");
      process.exit(0);
    }
  }
  return { adapter, only };
}

function comparePngs(aPath: string, bPath: string) {
  const a = decodePng(readFileSync(aPath));
  const b = decodePng(readFileSync(bPath));
  if (a.w !== b.w || a.h !== b.h) return { exact: 0, lsb1: 0, lsb2: 0, maxDiff: 255 };
  const n = a.data.length;
  let exact = 0, lsb1 = 0, lsb2 = 0, maxDiff = 0;
  for (let i = 0; i < n; i++) {
    const ca = a.data[i], cb = b.data[i];
    if (ca === cb) { exact++; lsb1++; lsb2++; continue; }
    const dr = Math.abs(((ca >>> 24) & 255) - ((cb >>> 24) & 255));
    const dg = Math.abs(((ca >>> 16) & 255) - ((cb >>> 16) & 255));
    const db = Math.abs(((ca >>> 8) & 255) - ((cb >>> 8) & 255));
    const da = Math.abs((ca & 255) - (cb & 255));
    const d = Math.max(dr, dg, db, da);
    if (d > maxDiff) maxDiff = d;
    if (d <= 1) lsb1++;
    if (d <= 2) lsb2++;
  }
  return { exact: (exact / n) * 100, lsb1: (lsb1 / n) * 100, lsb2: (lsb2 / n) * 100, maxDiff };
}

function runBuild(c: CaseDef, outDir: string, gpu: boolean, adapter?: string) {
  const args = [
    resolve("bin/pxl.js"), "build", resolve(c.file),
    "--only", c.only, "--no-preview", "--no-cache", "--quiet", "--out", outDir,
  ];
  if (gpu) {
    args.push("--gpu");
    if (adapter) args.push("--gpu-adapter", adapter);
  }
  const t0 = performance.now();
  const r = spawnSync(process.execPath, args, { encoding: "utf8" });
  const ms = performance.now() - t0;
  if (r.status !== 0) {
    throw new Error(`${c.id} (${gpu ? "GPU" : "CPU"}) failed (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
  }
  return ms;
}

const { adapter, only } = parseCli(process.argv.slice(2));
const info = listGpuAdapters();
if (info.missing || info.error) {
  console.error(`GPU addon unavailable (${info.error ?? "not installed"}). Build it first with: npm run build:gpu`);
  process.exit(1);
}
const rec = recommendGpu(info.adapters);
console.log(`Addon: ${info.path}`);
console.log(`Adapters: ${info.adapters.map((a) => `[${a.backend}] ${a.name} (${a.deviceType})`).join(" | ")}`);
console.log(`Recommendation: ${rec.note}`);
if (adapter) console.log(`Selected adapter filter: ${adapter}`);

const selected = only?.length ? CASES.filter((c) => only.includes(c.id)) : CASES;
if (!selected.length) {
  console.error(`No matching benchmark cases. Available: ${CASES.map((c) => c.id).join(", ")}`);
  process.exit(2);
}

const tmp = mkdtempSync(join(tmpdir(), "pxl-bench-gpu-"));
try {
  console.log("\nCase       |     CPU |     GPU | Speedup | Exact%  | <=2 LSB | MaxDiff | Notes");
  console.log("-----------|---------|---------|---------|---------|---------|---------|------------------------------");
  for (const c of selected) {
    const cpuDir = join(tmp, `${c.id}_cpu`), gpuDir = join(tmp, `${c.id}_gpu`);
    const cpuMs = runBuild(c, cpuDir, false);
    const gpuMs = runBuild(c, gpuDir, true, adapter);
    const cpuPng = join(cpuDir, c.outRel), gpuPng = join(gpuDir, c.outRel);
    const p = existsSync(cpuPng) && existsSync(gpuPng) ? comparePngs(cpuPng, gpuPng) : { exact: 0, lsb1: 0, lsb2: 0, maxDiff: -1 };
    const speedup = cpuMs / Math.max(1, gpuMs);
    console.log(
      `${c.id.padEnd(10)} | ${(cpuMs / 1000).toFixed(2).padStart(6)}s | ${(gpuMs / 1000).toFixed(2).padStart(6)}s | ${speedup.toFixed(2).padStart(6)}x | ${p.exact.toFixed(2).padStart(6)}% | ${p.lsb2.toFixed(2).padStart(6)}% | ${String(p.maxDiff).padStart(7)} | ${c.note}`,
    );
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
