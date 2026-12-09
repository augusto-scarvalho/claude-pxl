// Packages the compiled native Rust wgpu addon (`native/pxl-gpu/pxl_gpu.node`) into a
// publishable optional platform npm package layout (`@pxl/gpu-<platform>-<arch>...`).
//
// Usage:
//   node scripts/pack-gpu.js [--in <path/to/pxl_gpu.node>] [--out <dir>] [--platform <p>] [--arch <a>] [--libc <gnu|musl>] [--dry]
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

function parseArgs(argv) {
  const out = {
    inFile: join(root, "native", "pxl-gpu", "pxl_gpu.node"),
    outDir: undefined,
    platform: process.platform,
    arch: process.arch,
    libc: undefined,
    dry: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--in" && argv[i + 1]) out.inFile = resolve(argv[++i]);
    else if (a === "--out" && argv[i + 1]) out.outDir = resolve(argv[++i]);
    else if (a === "--platform" && argv[i + 1]) out.platform = argv[++i];
    else if (a === "--arch" && argv[i + 1]) out.arch = argv[++i];
    else if (a === "--libc" && argv[i + 1]) out.libc = argv[++i];
    else if (a === "--dry") out.dry = true;
    else {
      console.error(`pxl pack:gpu: unknown argument '${a}'`);
      process.exit(2);
    }
  }
  return out;
}

function targetSpec(platform, arch, libc) {
  if (platform === "win32" && (arch === "x64" || arch === "arm64")) {
    return { name: `@pxl/gpu-win32-${arch}-msvc`, slug: `gpu-win32-${arch}-msvc`, os: ["win32"], cpu: [arch] };
  }
  if (platform === "darwin" && (arch === "arm64" || arch === "x64")) {
    return { name: `@pxl/gpu-darwin-${arch}`, slug: `gpu-darwin-${arch}`, os: ["darwin"], cpu: [arch] };
  }
  if (platform === "linux" && (arch === "x64" || arch === "arm64")) {
    const abi = libc === "musl" ? "musl" : "gnu";
    return {
      name: `@pxl/gpu-linux-${arch}-${abi}`,
      slug: `gpu-linux-${arch}-${abi}`,
      os: ["linux"],
      cpu: [arch],
      libc: [abi === "musl" ? "musl" : "glibc"],
    };
  }
  return { name: `@pxl/gpu-${platform}-${arch}`, slug: `gpu-${platform}-${arch}`, os: [platform], cpu: [arch] };
}

const args = parseArgs(process.argv.slice(2));
const spec = targetSpec(args.platform, args.arch, args.libc);
const outDir = args.outDir ?? join(root, "native", "pxl-gpu", "dist", spec.slug);

const manifest = {
  name: spec.name,
  version: rootPkg.version,
  description: `Optional prebuilt Rust wgpu GPU addon for pxl-pixelart (${args.platform}/${args.arch}).`,
  license: rootPkg.license ?? "MIT",
  main: "index.cjs",
  files: ["pxl_gpu.node", "index.cjs", "README.md"],
  os: spec.os,
  cpu: spec.cpu,
  ...(spec.libc ? { libc: spec.libc } : {}),
  engines: rootPkg.engines,
  repository: rootPkg.repository,
};

if (args.dry) {
  console.log(JSON.stringify({ outDir, inFile: args.inFile, manifest }, null, 2));
  process.exit(0);
}

if (!existsSync(args.inFile)) {
  console.error(`pxl pack:gpu: binary not found at ${args.inFile} (run \`npm run build:gpu\` first)`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
copyFileSync(args.inFile, join(outDir, "pxl_gpu.node"));
writeFileSync(join(outDir, "index.cjs"), "module.exports = require(\"./pxl_gpu.node\");\n");
writeFileSync(join(outDir, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(
  join(outDir, "README.md"),
  `# ${spec.name}\n\nOptional prebuilt native wgpu GPU acceleration addon for \`pxl-pixelart\` (${args.platform}/${args.arch}).\n\nWhen installed alongside \`pxl-pixelart\`, \`pxl ... --gpu\` and \`PXL_GPU=1\` auto-discover this binary without requiring a local Rust toolchain.\n`,
);
console.log(`pxl pack:gpu: packaged ${spec.name}@${manifest.version} -> ${outDir}`);
