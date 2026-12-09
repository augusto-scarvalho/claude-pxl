// PNG import "delighting" heuristic (`sprite(name, { png, delight: true | 0..1 })`):
// Flattens baked-in directional/dome lighting gradients toward uniform flat albedo per material in OKLab
// using illumination-invariant chromaticity (a/L, b/L) so bright and shadowed pixels of the same material
// group seamlessly while preserving inter-material contrast, dark outlines, and bright specular accents.
import { TRANSPARENT, oklab, pack } from "./color.ts";
import { Img } from "./image.ts";

/** Convert OKLab (L, a, b) back to clamped sRGB [0..255]. */
function oklabToSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  const toByte = (v: number) => {
    const c = Math.max(0, Math.min(1, v));
    const srgb = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(srgb * 255)));
  };
  return [toByte(rLin), toByte(gLin), toByte(bLin)];
}

/**
 * Normalize baked directional shading out of an imported sprite PNG toward flatter albedo.
 * `strength` in `(0, 1]` controls how aggressively low-frequency lightness gradients are flattened (default `0.75`).
 * Because multiplying linear RGB by irradiance `s` scales OKLab `(L, a, b)` uniformly by `s^(1/3)`,
 * the normalized chromaticity `(a/L, b/L)` is illumination-invariant: bright and shadowed pixels of the
 * same material share one bin while distinct materials (skin, gold, steel, ruby) keep their own value contrast.
 * Dark lineart (`L < 0.18`) and bright specular highlights (`L > 0.94`) stay protected.
 */
export function delightImg(src: Img, strength = 0.75): Img {
  const k = Math.max(0, Math.min(1, strength));
  if (k <= 0) return src.copy();
  const { w, h, data } = src;
  const n = w * h;
  const Ls = new Float32Array(n);
  const As = new Float32Array(n);
  const Bs = new Float32Array(n);
  const Us = new Float32Array(n); // illumination-invariant a / L
  const Vs = new Float32Array(n); // illumination-invariant b / L
  const mask = new Uint8Array(n); // 1 = interior delightable pixel, 2 = protected outline/specular
  let interiorCount = 0;

  // 2D illumination-invariant chromaticity histogram (16x16 bins covering a/L, b/L in [-0.6, 0.6])
  const BINS = 16;
  const binSumL = new Float64Array(BINS * BINS);
  const binCnt = new Int32Array(BINS * BINS);
  const binIdx = (v: number) => Math.max(0, Math.min(BINS - 1, Math.floor(((v + 0.6) / 1.2) * BINS)));

  for (let i = 0; i < n; i++) {
    const c = data[i];
    if (c === TRANSPARENT || (c & 255) < 128) continue;
    const [L, a, b] = oklab(c);
    Ls[i] = L; As[i] = a; Bs[i] = b;
    if (L < 0.18 || L > 0.94) {
      mask[i] = 2;
    } else {
      mask[i] = 1;
      interiorCount++;
      const u = a / L, v = b / L;
      Us[i] = u; Vs[i] = v;
      const bi = binIdx(v) * BINS + binIdx(u);
      binSumL[bi] += L;
      binCnt[bi]++;
    }
  }
  if (interiorCount < 4) return src.copy();

  // Per-material target lightness (3x3 smoothed in illumination-invariant (a/L, b/L) space)
  const binMeanL = new Float32Array(BINS * BINS);
  for (let by = 0; by < BINS; by++) {
    for (let bx = 0; bx < BINS; bx++) {
      let s = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = by + dy;
        if (yy < 0 || yy >= BINS) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = bx + dx;
          if (xx < 0 || xx >= BINS) continue;
          const wt = dx === 0 && dy === 0 ? 3 : 1;
          const idx = yy * BINS + xx;
          s += binSumL[idx] * wt;
          cnt += binCnt[idx] * wt;
        }
      }
      binMeanL[by * BINS + bx] = cnt > 0 ? s / cnt : 0.5;
    }
  }

  // Illumination-invariant chromaticity-guided local illumination estimate
  const rad = Math.max(2, Math.min(8, Math.round(Math.min(w, h) * 0.12)));
  const step = n > 16384 ? Math.max(1, Math.floor(rad / 3)) : 1;
  const UV_TOL = 0.14;
  const out = src.copy();

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (mask[idx] !== 1) continue;
      const u0 = Us[idx], v0 = Vs[idx];
      const targetL = binMeanL[binIdx(v0) * BINS + binIdx(u0)];
      let s = 0, cnt = 0;
      const y0 = Math.max(0, y - rad), y1 = Math.min(h - 1, y + rad);
      const x0 = Math.max(0, x - rad), x1 = Math.min(w - 1, x + rad);
      for (let yy = y0; yy <= y1; yy += step) {
        const rrow = yy * w;
        for (let xx = x0; xx <= x1; xx += step) {
          const j = rrow + xx;
          if (mask[j] !== 1) continue;
          if (Math.abs(Us[j] - u0) + Math.abs(Vs[j] - v0) <= UV_TOL) {
            s += Ls[j];
            cnt++;
          }
        }
      }
      const localL = cnt > 0 ? s / cnt : Ls[idx];
      const newL = Math.max(0.20, Math.min(0.92, Ls[idx] + k * (targetL - localL)));
      // Scale chroma proportionally with lightness change (preserving physical reflectance ratio a/L, b/L)
      const cScale = Math.max(0.55, Math.min(1.65, newL / Ls[idx]));
      const [r, g, b] = oklabToSrgb(newL, As[idx] * cScale, Bs[idx] * cScale);
      out.data[idx] = pack(r, g, b, data[idx] & 255);
    }
  }
  return out;
}
