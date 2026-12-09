// Multi-axis image comparison metrics (`pxl compare --metrics`):
// Reports independent axes (silhouette IoU, symmetric Chamfer/outline distance, 5-band width/height
// ratios, and OKLab perceptual color/palette delta) instead of collapsing into one deceptive score.
import { type Color, TRANSPARENT } from "./color.ts";
import type { Img } from "./image.ts";
import { lab } from "./vision.ts";

export interface BandMetric {
  band: string;
  leftW: number;
  rightW: number;
  deltaW: number;
  ratio: number;
}

export interface CompareMetrics {
  iou: number;
  leftArea: number;
  rightArea: number;
  areaRatio: number;
  chamferMean: number;
  chamferP95: number;
  chamferMax: number;
  bands: BandMetric[];
  overlapPx: number;
  oklabMeanDe: number;
  oklabMaxDe: number;
  leftColors: number;
  rightColors: number;
  sharedColors: number;
}

function boundaryPts(img: Img, ox = 0, oy = 0): [number, number][] {
  const { w, h, data } = img;
  const pts: [number, number][] = [];
  const on = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && (data[y * w + x] & 255) >= 128;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) {
        pts.push([x + ox, y + oy]);
      }
    }
  }
  return pts;
}

function nearestDists(a: [number, number][], b: [number, number][]): number[] {
  if (!a.length || !b.length) return [];
  const out: number[] = new Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const [ax, ay] = a[i];
    let best = Infinity;
    for (let j = 0; j < b.length; j++) {
      const dx = ax - b[j][0], dy = ay - b[j][1];
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    out[i] = Math.sqrt(best);
  }
  return out;
}

function bandWidths(img: Img, nBands = 5): number[] {
  const b = img.bounds();
  if (!b) return new Array(nBands).fill(0);
  const { w, data } = img;
  const widths: number[] = [];
  for (let bi = 0; bi < nBands; bi++) {
    const y0 = b.y + Math.floor((bi * b.h) / nBands);
    const y1 = Math.max(y0 + 1, b.y + Math.floor(((bi + 1) * b.h) / nBands));
    let x0 = w, x1 = -1;
    for (let y = y0; y < y1; y++) {
      const row = y * w;
      for (let x = b.x; x < b.x + b.w; x++) {
        if ((data[row + x] & 255) >= 128) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
        }
      }
    }
    widths.push(x1 >= x0 ? x1 - x0 + 1 : 0);
  }
  return widths;
}

/** Compute independent multi-axis comparison metrics between `left` and `right` (with `right` shifted by `ox, oy`). */
export function computeCompareMetrics(left: Img, right: Img, ox = 0, oy = 0): CompareMetrics {
  const x0 = Math.min(0, ox), y0 = Math.min(0, oy);
  const x1 = Math.max(left.w, ox + right.w), y1 = Math.max(left.h, oy + right.h);

  let inter = 0, union = 0, leftArea = 0, rightArea = 0;
  let overlapPx = 0, sumDe = 0, maxDe = 0;
  const leftCols = new Set<Color>(), rightCols = new Set<Color>();

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const lc = x >= 0 && x < left.w && y >= 0 && y < left.h ? left.data[y * left.w + x] : TRANSPARENT;
      const rx = x - ox, ry = y - oy;
      const rc = rx >= 0 && rx < right.w && ry >= 0 && ry < right.h ? right.data[ry * right.w + rx] : TRANSPARENT;
      const lOn = (lc & 255) >= 128;
      const rOn = (rc & 255) >= 128;
      if (lOn) { leftArea++; leftCols.add(lc); }
      if (rOn) { rightArea++; rightCols.add(rc); }
      if (lOn || rOn) union++;
      if (lOn && rOn) {
        inter++;
        overlapPx++;
        if (lc !== rc) {
          const [L1, a1, b1] = lab(lc);
          const [L2, a2, b2] = lab(rc);
          const de = Math.hypot(L1 - L2, a1 - a2, b1 - b2) * 100;
          sumDe += de;
          if (de > maxDe) maxDe = de;
        }
      }
    }
  }

  let sharedColors = 0;
  for (const c of leftCols) if (rightCols.has(c)) sharedColors++;

  // Symmetric Chamfer distance between silhouette boundaries
  const bL = boundaryPts(left, 0, 0);
  const bR = boundaryPts(right, ox, oy);
  const dLR = nearestDists(bL, bR);
  const dRL = nearestDists(bR, bL);
  const allD = [...dLR, ...dRL].sort((a, b) => a - b);
  const chamferMean = allD.length ? allD.reduce((s, v) => s + v, 0) / allD.length : 0;
  const chamferP95 = allD.length ? allD[Math.min(allD.length - 1, Math.floor(allD.length * 0.95))] : 0;
  const chamferMax = allD.length ? allD[allD.length - 1] : 0;

  // 5-band vertical width profile comparison (crown 0-20% down to feet 80-100%)
  const wL = bandWidths(left, 5);
  const wR = bandWidths(right, 5);
  const bands: BandMetric[] = [];
  for (let i = 0; i < 5; i++) {
    bands.push({
      band: `${i * 20}-${(i + 1) * 20}%`,
      leftW: wL[i],
      rightW: wR[i],
      deltaW: wL[i] - wR[i],
      ratio: wR[i] > 0 ? +(wL[i] / wR[i]).toFixed(2) : (wL[i] > 0 ? Infinity : 1),
    });
  }

  return {
    iou: union > 0 ? inter / union : 1,
    leftArea,
    rightArea,
    areaRatio: rightArea > 0 ? leftArea / rightArea : (leftArea > 0 ? Infinity : 1),
    chamferMean,
    chamferP95,
    chamferMax,
    bands,
    overlapPx,
    oklabMeanDe: overlapPx > 0 ? sumDe / overlapPx : 0,
    oklabMaxDe: maxDe,
    leftColors: leftCols.size,
    rightColors: rightCols.size,
    sharedColors,
  };
}

/** Format multi-axis comparison metrics into crisp, independent human/agent-readable lines. */
export function formatCompareMetrics(m: CompareMetrics): string {
  const lines = [
    `METRICS (independent axes):`,
    `  silhouette IoU: ${(m.iou * 100).toFixed(1)}% (area ${m.leftArea} vs ${m.rightArea} px, ratio ${Number.isFinite(m.areaRatio) ? m.areaRatio.toFixed(2) : "inf"}x)`,
    `  outline chamfer: mean ${m.chamferMean.toFixed(2)} px, p95 ${m.chamferP95.toFixed(2)} px, max ${m.chamferMax.toFixed(2)} px`,
    `  color/palette (OKLab): mean dE ${m.oklabMeanDe.toFixed(2)}, max dE ${m.oklabMaxDe.toFixed(2)} (${m.overlapPx} overlap px; colors ${m.leftColors} vs ${m.rightColors}, ${m.sharedColors} exact shared)`,
    `  width bands (top -> bottom):`,
    ...m.bands.map((b) => `    ${b.band.padStart(7)}: ${String(b.leftW).padStart(3)} vs ${String(b.rightW).padStart(3)} px (delta ${b.deltaW >= 0 ? "+" : ""}${b.deltaW} px, ratio ${Number.isFinite(b.ratio) ? b.ratio.toFixed(2) : "inf"}x)`),
  ];
  return lines.join("\n");
}
