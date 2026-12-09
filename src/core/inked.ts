// Registry of tinted/inked line colors derived from a material color + ink color, so swap and
// recolor automatically carry selective/inner contours to new palette variants.
import { type Color, TRANSPARENT, channels, pack } from "./color.ts";
import type { Img } from "./image.ts";
import type { Palette } from "./palette.ts";

const MAX_TRACKED = 4096;
const made = new Map<Color, { src: Color; ink: Color; t: number }>();

export function mixRgb(a: Color, b: Color, t: number): Color {
  const [r1, g1, b1] = channels(a), [r2, g2, b2] = channels(b);
  return pack(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/** Mix `src` toward `ink` by `t` (0..1) and remember the derivation for `followInk()`. */
export function inked(src: Color, ink: Color, t: number): Color {
  const c = mixRgb(src, ink, t);
  if (c !== src && !made.has(c)) {
    if (made.size >= MAX_TRACKED) made.clear();
    made.set(c, { src, ink, t });
  }
  return c;
}

/** Extend a color swap/recolor map so tracked inked colors follow mapped source/ink targets. */
export function followInk(m: Map<Color, Color>): void {
  if (!made.size || !m.size) return;
  for (const [c, info] of made) {
    if (m.has(c)) continue;
    const toSrc = m.get(info.src);
    const toInk = m.get(info.ink);
    if (toSrc !== undefined || toInk !== undefined) {
      m.set(c, inked(toSrc ?? info.src, toInk ?? info.ink, info.t));
    }
  }
}

function luma(c: Color): number {
  const [r, g, b] = channels(c);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Draw 1px inner material contours between touching pixels of distinct palette ramps (never between
 * tones of the same ramp, and never ringing tiny <= 3px decals like eyes or rivets). The contour is
 * placed on the darker material's side using `inked(darkTone, inkColor, strength)` so swaps follow it.
 */
export function innerLines(img: Img, pal: Palette, inkColor: Color, strength = 0.65, skip?: Set<Color>): Img {
  if (!(strength > 0)) return img;
  const o = img.copy();
  const { w, h, data } = img;
  const fam = (c: Color) => (c === TRANSPARENT || skip?.has(c) ? undefined : pal.rampOf(c)?.ramp);
  // Size of each 4-connected same-material component so <= 3px decals stay clean
  const comp = new Int32Array(w * h).fill(-1);
  const size: number[] = [];
  for (let i0 = 0; i0 < w * h; i0++) {
    if (comp[i0] >= 0) continue;
    const f0 = fam(data[i0]);
    if (!f0) continue;
    const id = size.length;
    const stack = [i0];
    comp[i0] = id;
    let n = 0;
    while (stack.length) {
      const q = stack.pop()!;
      n++;
      const qx = q % w, qy = (q - qx) / w;
      if (qx + 1 < w && comp[q + 1] < 0 && fam(data[q + 1]) === f0) { comp[q + 1] = id; stack.push(q + 1); }
      if (qx > 0 && comp[q - 1] < 0 && fam(data[q - 1]) === f0) { comp[q - 1] = id; stack.push(q - 1); }
      if (qy + 1 < h && comp[q + w] < 0 && fam(data[q + w]) === f0) { comp[q + w] = id; stack.push(q + w); }
      if (qy > 0 && comp[q - w] < 0 && fam(data[q - w]) === f0) { comp[q - w] = id; stack.push(q - w); }
    }
    size.push(n);
  }
  const tiny = (i: number) => comp[i] >= 0 && size[comp[i]] <= 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, a = data[i];
      if (a === TRANSPARENT) continue;
      const fa = fam(a);
      if (!fa) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        if (x + dx >= w || y + dy >= h) continue;
        const j = (y + dy) * w + x + dx, b = data[j], fb = fam(b);
        if (!fb || fb === fa || tiny(i) || tiny(j)) continue;
        const [ti, tr] = luma(a) <= luma(b) ? [i, fa] : [j, fb];
        // Use darkest non-ink tone (index 0 or 1 when ramp starts with shared ink)
        const dark = tr[0] === inkColor && tr.length > 1 ? tr[1] : tr[0];
        o.data[ti] = inked(dark, inkColor, Math.min(1, strength));
      }
    }
  }
  return o;
}
