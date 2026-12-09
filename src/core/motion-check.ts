// Deterministic animation motion, loop-closure, pixel-boil/flicker, foot-slide, and 8-direction
// head-size consistency checks (zero-LLM gate for `pxl check --motion`).
import { TRANSPARENT } from "./color.ts";
import type { Img } from "./image.ts";

const COMPASS_SET = new Set(["n", "nne", "ne", "ene", "e", "ese", "se", "sse", "s", "ssw", "sw", "wsw", "w", "wnw", "nw", "nnw"]);

interface FrameStats {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  count: number;
  footCx: number;
  footW: number;
  footCount: number;
}

function frameStats(raw: Img): FrameStats | undefined {
  const im = raw.figureImg ?? raw;
  const { w, h, data } = im;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  let sx = 0, sy = 0, count = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if ((data[row + x] & 255) < 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      sx += x; sy += y; count++;
    }
  }
  if (!count) return undefined;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const bandTop = Math.max(y0, y1 - Math.max(2, Math.floor(bh * 0.16)));
  let fx0 = w, fx1 = -1, fsx = 0, fcount = 0;
  for (let y = bandTop; y <= y1; y++) {
    const row = y * w;
    for (let x = x0; x <= x1; x++) {
      if ((data[row + x] & 255) < 128) continue;
      if (x < fx0) fx0 = x;
      if (x > fx1) fx1 = x;
      fsx += x; fcount++;
    }
  }
  return {
    x0, y0, x1, y1, w: bw, h: bh,
    cx: sx / count, cy: sy / count, count,
    footCx: fcount ? fsx / fcount : sx / count,
    footW: fcount ? fx1 - fx0 + 1 : 0,
    footCount: fcount,
  };
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Check looping animation wrap seam (last frame -> frame 0 centroid/bbox jump). */
export function checkLoopClosure(name: string, frames: Img[], isLoop: boolean): string | undefined {
  if (!isLoop || frames.length < 3) return undefined;
  const stats = frames.map(frameStats);
  if (stats.some((s) => !s)) return undefined;
  const S = stats as FrameStats[];
  const delta = (a: FrameStats, b: FrameStats) => Math.max(
    Math.abs(b.cx - a.cx),
    Math.abs(b.cy - a.cy),
    Math.abs(b.w - a.w) * 0.5,
    Math.abs(b.h - a.h) * 0.5,
  );
  const steps: number[] = [];
  for (let i = 0; i + 1 < S.length; i++) steps.push(delta(S[i], S[i + 1]));
  const med = median(steps);
  const seam = delta(S[S.length - 1], S[0]);
  if (seam > Math.max(3.5, med * 2.5 + 1.5)) {
    return `${name} › WARNING: motion: loop closure jump of ${seam.toFixed(1)} px at wrap (frame ${S.length - 1} -> 0; median consecutive step ${med.toFixed(1)} px)`;
  }
  return undefined;
}

function matchesShiftedPatch(cur: Img, ref: Img, x: number, y: number, dx: number, dy: number): boolean {
  const { w, h, data: cd } = cur;
  const rd = ref.data;
  const rx = x - dx, ry = y - dy;
  if (rx < 0 || rx >= w || ry < 0 || ry >= h) return false;
  if (cd[y * w + x] !== rd[ry * w + rx]) return false;
  let same = 0, total = 0;
  for (let oy = -1; oy <= 1; oy++) {
    const cy = y + oy, py = ry + oy;
    if (cy < 0 || cy >= h || py < 0 || py >= h) continue;
    for (let ox = -1; ox <= 1; ox++) {
      const cx = x + ox, px = rx + ox;
      if (cx < 0 || cx >= w || px < 0 || px >= w) continue;
      total++;
      if (cd[cy * w + cx] === rd[py * w + px]) same++;
    }
  }
  return total > 0 && same * 3 >= total * 2;
}

function isLocalPartShift(cur: Img, prev: Img, next: Img, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (matchesShiftedPatch(cur, prev, x, y, dx, dy) && matchesShiftedPatch(cur, next, x, y, dx, dy)) return true;
    }
  }
  return false;
}

/**
 * Detect high-frequency pixel-boil / strobing across consecutive animation frames while compensating
 * for legitimate 1 px rigid body/part bobs (walk/run bounce, breathing).
 * Catches two real failure modes:
 * 1) Stationary-silhouette interior A -> B -> A color strobe (IoU >= 0.92, >= 12 px and >= 12%).
 * 2) 4-frame period-2 oscillation A -> B -> A -> B (Nyquist flicker) not explained by a 1 px part shift.
 */
export function checkFlicker(name: string, frames: Img[], isLoop: boolean): string | undefined {
  const n = frames.length;
  if (n < 3) return undefined;
  const w = frames[0].w, h = frames[0].h;
  if (frames.some((f) => f.w !== w || f.h !== h)) return undefined;

  let worstFrame = -1, worstBoil = 0, worstRatio = 0;
  let wx0 = w, wy0 = h, wx1 = -1, wy1 = -1;
  const start = isLoop ? 0 : 1, end = isLoop ? n : n - 1;

  // Mode 1: stationary-silhouette interior A -> B -> A strobe
  for (let f = start; f < end; f++) {
    const prev = frames[(f - 1 + n) % n];
    const cur = frames[f];
    const next = frames[(f + 1) % n];
    let silInter = 0, silUnion = 0;
    for (let i = 0; i < cur.data.length; i++) {
      const aOn = prev.data[i] !== TRANSPARENT, bOn = cur.data[i] !== TRANSPARENT, cOn = next.data[i] !== TRANSPARENT;
      if (aOn || bOn || cOn) {
        silUnion++;
        if (aOn && bOn && cOn) silInter++;
      }
    }
    const iou = silUnion > 0 ? silInter / silUnion : 0;
    if (iou < 0.92) continue;
    const allowShift = silInter < silUnion; // frozen silhouette (IoU === 1.0) can't hide checkerboard boil behind a fake shift
    let boil = 0, active = 0;
    let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        const a = prev.data[idx], b = cur.data[idx], c = next.data[idx];
        if (a === TRANSPARENT || b === TRANSPARENT || c === TRANSPARENT) continue;
        active++;
        if (a === c && b !== a && (!allowShift || !isLocalPartShift(cur, prev, next, x, y))) {
          boil++;
          if (x < bx0) bx0 = x;
          if (x > bx1) bx1 = x;
          if (y < by0) by0 = y;
          if (y > by1) by1 = y;
        }
      }
    }
    const ratio = active > 0 ? boil / active : 0;
    if (boil >= 12 && ratio >= 0.12 && (ratio > worstRatio || (ratio === worstRatio && boil > worstBoil))) {
      worstFrame = f;
      worstBoil = boil;
      worstRatio = ratio;
      wx0 = bx0; wy0 = by0; wx1 = bx1; wy1 = by1;
    }
  }

  // Mode 2: 4-frame period-2 oscillation A -> B -> A -> B (Nyquist pixel-boil)
  if (worstFrame < 0 && n >= 4) {
    const end4 = isLoop ? n : n - 3;
    for (let f = 0; f < end4; f++) {
      const f0 = frames[f], f1 = frames[(f + 1) % n], f2 = frames[(f + 2) % n], f3 = frames[(f + 3) % n];
      let silDiff = false;
      for (let i = 0; i < f0.data.length; i++) {
        if ((f0.data[i] !== TRANSPARENT) !== (f1.data[i] !== TRANSPARENT)) { silDiff = true; break; }
      }
      let osc = 0, active = 0;
      let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const idx = row + x;
          const v0 = f0.data[idx], v1 = f1.data[idx], v2 = f2.data[idx], v3 = f3.data[idx];
          if (v0 !== TRANSPARENT || v1 !== TRANSPARENT) active++;
          if (v0 !== TRANSPARENT && v0 === v2 && v1 === v3 && v0 !== v1) {
            if (silDiff && isLocalPartShift(f1, f0, f2, x, y)) continue;
            osc++;
            if (x < bx0) bx0 = x;
            if (x > bx1) bx1 = x;
            if (y < by0) by0 = y;
            if (y > by1) by1 = y;
          }
        }
      }
      const ratio = active > 0 ? osc / active : 0;
      if (osc >= 12 && ratio >= 0.12 && (ratio > worstRatio || (ratio === worstRatio && osc > worstBoil))) {
        worstFrame = (f + 1) % n;
        worstBoil = osc;
        worstRatio = ratio;
        wx0 = bx0; wy0 = by0; wx1 = bx1; wy1 = by1;
      }
    }
  }

  if (worstFrame >= 0) {
    return `${name} › WARNING: motion: pixel-boil/flicker on frame ${worstFrame}: ${worstBoil} px (${Math.round(worstRatio * 100)}%) strobe A->B->A at [${wx0},${wy0} ${wx1 - wx0 + 1}x${wy1 - wy0 + 1}]`;
  }
  return undefined;
}

/** Detect unexpected horizontal foot-sliding on grounded idle or stance frames. */
export function checkFootSlide(name: string, frames: Img[]): string | undefined {
  if (frames.length < 4) return undefined;
  const stats = frames.map(frameStats);
  if (stats.some((s) => !s || s.h < 12 || s.footCount < 2)) return undefined;
  const S = stats as FrameStats[];
  const isIdle = /(^|[._-])(idle|stand|rest|breathe)([._-]|$)/i.test(name);
  if (isIdle) {
    const fxs = S.map((s) => s.footCx);
    const drift = Math.max(...fxs) - Math.min(...fxs);
    const ySpan = Math.max(...S.map((s) => s.y1)) - Math.min(...S.map((s) => s.y1));
    if (ySpan <= 1 && drift > 2.5) {
      return `${name} › WARNING: motion: foot-sliding on grounded idle: bottom band drifts ${drift.toFixed(1)} px horizontally while feet stay on row ${S[0].y1}`;
    }
    return undefined;
  }
  // For non-idle cycles (walk/run/etc.): flag monotonic unidirectional drift across the entire loop when feet stay on one row
  const ySpan = Math.max(...S.map((s) => s.y1)) - Math.min(...S.map((s) => s.y1));
  if (ySpan <= 1) {
    let pos = 0, neg = 0;
    for (let i = 0; i + 1 < S.length; i++) {
      const dx = S[i + 1].footCx - S[i].footCx;
      if (dx > 0.35) pos++;
      else if (dx < -0.35) neg++;
    }
    const net = Math.abs(S[S.length - 1].footCx - S[0].footCx);
    // All steps drifting in one direction with large net drift (> 4 px) and no return swing suggests unanchored sliding
    if (net > 4.0 && (pos === 0 || neg === 0) && Math.max(pos, neg) >= S.length - 2) {
      return `${name} › WARNING: motion: unidirectional foot-sliding of ${net.toFixed(1)} px across frames 0-${S.length - 1} on row ${S[0].y1}`;
    }
  }
  return undefined;
}

/**
 * Check upper-third head width and crown height consistency across compass heading families
 * (`<prefix>_n.._nw` with >= 4 directions).
 */
export function checkHeadConsistency(family: string, members: { dir: string; img: Img }[]): string[] {
  if (members.length < 4) return [];
  const measured: { dir: string; hw: number; crown: number }[] = [];
  for (const m of members) {
    const im = m.img.figureImg ?? m.img;
    const b = im.bounds();
    if (!b || b.h < 12) continue;
    const headEnd = b.y + Math.max(4, Math.round(b.h * 0.35));
    let x0 = im.w, x1 = -1;
    for (let y = b.y; y < Math.min(im.h, headEnd); y++) {
      const row = y * im.w;
      for (let x = b.x; x < b.x + b.w; x++) {
        if ((im.data[row + x] & 255) >= 128) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
        }
      }
    }
    if (x1 < x0) continue;
    const crown = m.img.pivot ? Math.round(m.img.pivot[1] - b.y) : b.h;
    measured.push({ dir: m.dir, hw: x1 - x0 + 1, crown });
  }
  if (measured.length < 4) return [];
  const medW = median(measured.map((x) => x.hw));
  const medC = median(measured.map((x) => x.crown));
  const out: string[] = [];
  const badW = measured.filter((x) => Math.abs(x.hw - medW) >= 3 && Math.abs(x.hw - medW) / Math.max(1, medW) > 0.25);
  if (badW.length) {
    out.push(`${family} › WARNING: motion: head width varies across headings (median ${medW.toFixed(1)} px; outliers: ${badW.map((x) => `${x.dir} ${x.hw}px`).join(", ")})`);
  }
  const badC = measured.filter((x) => Math.abs(x.crown - medC) >= 3);
  if (badC.length) {
    out.push(`${family} › WARNING: motion: head crown height varies across headings (median ${medC.toFixed(1)} px; outliers: ${badC.map((x) => `${x.dir} ${x.crown}px`).join(", ")})`);
  }
  return out;
}

/** Extract `[familyPrefix, compassDir]` from an asset name like `hero_walk_sw` -> `["hero_walk", "sw"]`. */
export function compassParts(name: string): [string, string] | undefined {
  const idx = name.lastIndexOf("_");
  if (idx <= 0) return undefined;
  const dir = name.slice(idx + 1).toLowerCase();
  return COMPASS_SET.has(dir) ? [name.slice(0, idx), dir] : undefined;
}
