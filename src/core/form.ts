// Form shading: gives flat 2D shapes cel-shaded volume without leaving the palette. The masked
// pixels are read as one rounded ("dome") or bevelled ("bevel") solid, lit from a direction, and
// each pixel steps lighter or darker along its own ramp in clean bands.
import { TRANSPARENT } from "./color.ts";
import { PxError } from "./errors.ts";
import type { Img } from "./image.ts";
import type { FormOpts } from "./model.ts";
import { heightField } from "./normals.ts";
import type { Palette } from "./palette.ts";
import { bayer } from "./util.ts";

const DIRS: Record<string, [number, number]> = {
  tl: [-1, -1], t: [0, -1], tr: [1, -1], l: [-1, 0], r: [1, 0], bl: [-1, 1], b: [0, 1], br: [1, 1],
};

export const FORM_OPTS = ["shape", "from", "hi", "lo", "depth", "bias", "soft", "w", "bleed", "on", "where"];

/** Shade `mask0` pixels of `img` in place along palette ramps. */
export function applyForm(img: Img, mask0: Uint8Array, pal: Palette, o: FormOpts = {}): void {
  if (typeof o !== "object" || o === null || Array.isArray(o))
    throw new PxError(`form options must be an object, got ${JSON.stringify(o)}`);
  const bad = Object.keys(o).filter((k) => !FORM_OPTS.includes(k));
  if (bad.length) throw new PxError(`form: unknown option ${bad.join(", ")} (allowed: ${FORM_OPTS.join(", ")})`);

  // bleed: the form continues past canvas edges so border-touching shapes aren't falsely darkened.
  const P = o.bleed ? Math.min(64, Math.max(img.w, img.h)) : 0;
  const w = img.w + 2 * P, h = img.h + 2 * P, n = w * h;
  let mask = mask0;
  if (P) {
    mask = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      const sy = Math.min(img.h - 1, Math.max(0, y - P));
      for (let x = 0; x < w; x++) mask[y * w + x] = mask0[sy * img.w + Math.min(img.w - 1, Math.max(0, x - P))];
    }
  }

  const from = typeof o.from === "string" ? DIRS[o.from] : o.from ?? DIRS.tl;
  if (!Array.isArray(from) || from.length !== 2 || !from.every(Number.isFinite) || !(Math.hypot(from[0], from[1]) > 0))
    throw new PxError(`form from must be one of ${Object.keys(DIRS).join(" ")} or [dx, dy], got ${JSON.stringify(o.from)}`);
  const hi = Math.max(0, Math.floor(o.hi ?? 1)), lo = Math.max(0, Math.floor(o.lo ?? 1));
  const shape = o.shape ?? "dome";
  if (shape !== "dome" && shape !== "bevel") throw new PxError(`form shape must be "dome" or "bevel", got '${shape}'`);
  const depth = o.depth ?? 1, bias = o.bias ?? 0, soft = o.soft ?? 0;

  const ht = heightField(mask, w, h, shape, o.w ?? 2);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h || !mask[y * w + x] ? 0 : ht[y * w + x]);

  // Light leans toward the viewer so highlights sit inside the form and front-facing faces keep base color.
  const fl = Math.hypot(from[0], from[1]), ll = Math.hypot(1, 1.3);
  const lx = from[0] / fl / ll, ly = from[1] / fl / ll, lz = 1.3 / ll;

  let f = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const gx = ((at(x + 1, y) - at(x - 1, y)) / 2) * depth;
      const gy = ((at(x, y + 1) - at(x, y - 1)) / 2) * depth;
      f[i] = (-gx * lx - gy * ly + lz) / Math.hypot(gx, gy, 1);
    }
  }

  // Smooth dome field so cel band edges follow clean curves instead of medial-axis ridges.
  for (let pass = 0; pass < (shape === "dome" ? 2 : 0); pass++) {
    const nf = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        let s = f[i] * 2, cnt = 2;
        if (x > 0 && mask[i - 1]) { s += f[i - 1]; cnt++; }
        if (x + 1 < w && mask[i + 1]) { s += f[i + 1]; cnt++; }
        if (y > 0 && mask[i - w]) { s += f[i - w]; cnt++; }
        if (y + 1 < h && mask[i + w]) { s += f[i + w]; cnt++; }
        nf[i] = s / cnt;
      }
    }
    f = nf;
  }

  const hiAt = (k: number) => lz + (1 - lz) * (0.3 + (0.6 * (k - 1)) / Math.max(1, hi)) - bias * 0.2;
  const loAt = (k: number) => lz - 0.3 - (0.75 * (k - 1)) / Math.max(1, lo) - bias * 0.2;
  const delta = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    const x = i % w, y = (i - x) / w;
    const v = f[i] + (soft ? (bayer(x - P, y - P) - 0.5) * 0.16 * soft : 0);
    let d = 0;
    for (let k = 1; k <= hi && v >= hiAt(k); k++) d = k;
    for (let k = 1; k <= lo && v <= loAt(k); k++) d = -k;
    delta[i] = d;
  }

  // Tidy crisp bands: an isolated 1px orphan takes its neighbours' majority band.
  if (!soft) {
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!mask[i]) continue;
          const nb: number[] = [];
          if (x > 0 && mask[i - 1]) nb.push(delta[i - 1]);
          if (x + 1 < w && mask[i + 1]) nb.push(delta[i + 1]);
          if (y > 0 && mask[i - w]) nb.push(delta[i - w]);
          if (y + 1 < h && mask[i + w]) nb.push(delta[i + w]);
          if (!nb.length || nb.includes(delta[i])) continue;
          let best = nb[0], bestC = 0;
          for (const v of nb) {
            const cnt = nb.filter((q) => q === v).length;
            if (cnt > bestC) { bestC = cnt; best = v; }
          }
          delta[i] = best;
        }
      }
    }
  }

  const up = hi > 0 ? pal.stepMap(1) : undefined;
  const dn = lo > 0 ? pal.stepMap(-1) : undefined;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const i = y * img.w + x;
      if (!mask0[i]) continue;
      let c = img.data[i];
      if (c === TRANSPARENT) continue;
      const d = delta[(y + P) * w + (x + P)];
      const m = d > 0 ? up : d < 0 ? dn : undefined;
      if (!m) continue;
      for (let k = Math.abs(d); k > 0; k--) c = m.get(c) ?? c;
      img.data[i] = c;
    }
  }
}
