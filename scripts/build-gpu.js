// Builds the optional native Rust wgpu N-API addon (native/pxl-gpu/pxl_gpu.node).
// Default pxl never requires this; run `npm run build:gpu` if you have a Rust toolchain
// and want to use `pxl ... --gpu` or `PXL_GPU=1`.
import { copyFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const crateDir = join(root, "native", "pxl-gpu");

const res = spawnSync("cargo", ["build", "--release"], {
  cwd: crateDir,
  stdio: "inherit",
});
if (res.error) {
  console.error(`pxl build:gpu: failed to run cargo (${res.error.message}). Install Rust from https://rustup.rs/`);
  process.exit(1);
}
if (res.status !== 0) {
  process.exit(res.status ?? 1);
}

const libName =
  process.platform === "win32"
    ? "pxl_gpu.dll"
    : process.platform === "darwin"
      ? "libpxl_gpu.dylib"
      : "libpxl_gpu.so";
const src = join(crateDir, "target", "release", libName);
const dst = join(crateDir, "pxl_gpu.node");
if (!existsSync(src)) {
  console.error(`pxl build:gpu: expected compiled library at ${src}`);
  process.exit(1);
}
copyFileSync(src, dst);
console.log(`pxl build:gpu: built ${dst}`);
