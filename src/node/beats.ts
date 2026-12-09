// Timing-only animation beat extraction (`pxl study --beats`):
// Extracts per-frame motion energy, hold runs, anticipation/burst/peak/recovery beat labels,
// and total loop duration into a clean `beats.json` structure for retiming animations.
import type { Img } from "../core/image.ts";

export type BeatLabel = "hold" | "anticipation" | "burst" | "peak" | "recovery" | "settle";

export interface BeatFrame {
  frame: number;
  tMs: number;
  ms: number;
  changedPx: number;
  energy: number;
  cx: number | null;
  cy: number | null;
  dcx: number;
  dcy: number;
  beat: BeatLabel;
}

export interface BeatsReport {
  name: string;
  frameCount: number;
  totalMs: number;
  avgFps: number;
  peakFrames: number[];
  holdRuns: { start: number; end: number; count: number; totalMs: number }[];
  frames: BeatFrame[];
}

function centroid(im: Img): [number, number, number] | null {
  let sx = 0, sy = 0, cnt = 0;
  const { w, h, data } = im;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if ((data[row + x] & 255) >= 128) { sx += x; sy += y; cnt++; }
    }
  }
  return cnt ? [sx / cnt, sy / cnt, cnt] : null;
}

/** Extract timing beats, motion energy, hold runs, and peak action frames from a media clip. */
export function extractBeats(name: string, frames: Img[], ms: number[]): BeatsReport {
  const n = frames.length;
  const totalMs = ms.reduce((a, b) => a + b, 0);
  const cents = frames.map(centroid);

  const rawChanged: number[] = new Array(n).fill(0);
  const rawEnergy: number[] = new Array(n).fill(0);
  const dcxArr: number[] = new Array(n).fill(0);
  const dcyArr: number[] = new Array(n).fill(0);

  for (let f = 0; f < n; f++) {
    const prev = frames[(f - 1 + n) % n];
    const cur = frames[f];
    let diff = 0, active = 0, dsx = 0, dsy = 0;
    const len = Math.min(prev.data.length, cur.data.length);
    const { w } = cur;
    for (let i = 0; i < len; i++) {
      const a = prev.data[i], b = cur.data[i];
      if ((a & 255) >= 128 || (b & 255) >= 128) active++;
      if (a !== b) {
        diff++;
        dsx += i % w;
        dsy += (i / w) | 0;
      }
    }
    rawChanged[f] = diff;
    rawEnergy[f] = active > 0 ? diff / active : 0;
    // On opaque/matted clips where every pixel is solid, track the changed-pixel action center instead of constant canvas center
    const fullOpaque = cents[f] !== null && cents[f]![2] >= cur.w * cur.h;
    if (fullOpaque && diff > 0) cents[f] = [dsx / diff, dsy / diff, diff];
  }
  for (let f = 0; f < n; f++) {
    const cp = cents[(f - 1 + n) % n], cc = cents[f];
    if (cp && cc) {
      dcxArr[f] = +(cc[0] - cp[0]).toFixed(2);
      dcyArr[f] = +(cc[1] - cp[1]).toFixed(2);
    }
  }

  const maxE = Math.max(1e-6, ...rawEnergy);
  const normE = rawEnergy.map((e) => +(e / maxE).toFixed(3));
  const sortedMs = [...ms].sort((a, b) => a - b);
  const medianMs = sortedMs.length ? sortedMs[sortedMs.length >> 1] : 100;
  const peakFrames: number[] = [];
  const holdRuns: BeatsReport["holdRuns"] = [];

  // Classify beats per frame
  const beatFrames: BeatFrame[] = [];
  let tMs = 0;
  let holdStart = -1;
  for (let f = 0; f < n; f++) {
    const e = normE[f];
    const prevE = normE[(f - 1 + n) % n];
    const nextE = normE[(f + 1) % n];
    const dur = ms[f] ?? 100;
    let beat: BeatLabel;
    if (rawChanged[f] === 0 || e < 0.08) {
      beat = "hold";
      if (holdStart < 0) holdStart = f;
    } else {
      if (holdStart >= 0) {
        const count = f - holdStart;
        if (count >= 2) {
          const hm = ms.slice(holdStart, f).reduce((a, b) => a + b, 0);
          holdRuns.push({ start: holdStart, end: f - 1, count, totalMs: hm });
        }
        holdStart = -1;
      }
      if (e >= 0.78 && e >= prevE && e >= nextE) {
        beat = "peak";
        peakFrames.push(f);
      } else if (nextE >= 0.78 && e < nextE) {
        beat = "anticipation";
      } else if (e >= 0.5) {
        beat = "burst";
      } else if (prevE >= 0.5) {
        beat = "recovery";
      } else if (dur >= Math.max(160, medianMs * 1.75)) {
        beat = "hold";
      } else {
        beat = "settle";
      }
      // GIF / Aseprite encoders coalesce duplicate held frames into one longer-duration frame
      if (dur >= Math.max(160, medianMs * 1.75)) {
        holdRuns.push({ start: f, end: f, count: 1, totalMs: dur });
      }
    }
    const c = cents[f];
    beatFrames.push({
      frame: f,
      tMs,
      ms: dur,
      changedPx: rawChanged[f],
      energy: e,
      cx: c ? +c[0].toFixed(2) : null,
      cy: c ? +c[1].toFixed(2) : null,
      dcx: dcxArr[f],
      dcy: dcyArr[f],
      beat,
    });
    tMs += dur;
  }
  if (holdStart >= 0 && n - holdStart >= 2) {
    const hm = ms.slice(holdStart, n).reduce((a, b) => a + b, 0);
    holdRuns.push({ start: holdStart, end: n - 1, count: n - holdStart, totalMs: hm });
  }

  return {
    name,
    frameCount: n,
    totalMs,
    avgFps: totalMs > 0 ? +((n * 1000) / totalMs).toFixed(2) : 0,
    peakFrames,
    holdRuns,
    frames: beatFrames,
  };
}

export function formatBeatsSummary(b: BeatsReport): string[] {
  const out = [
    `BEATS (${b.frameCount} frames, ${b.totalMs} ms total, avg ${b.avgFps} fps; peaks: ${b.peakFrames.length ? b.peakFrames.join(", ") : "none"})`,
  ];
  if (b.holdRuns.length) {
    out.push(`  holds: ${b.holdRuns.map((h) => `f${h.start}-${h.end} (${h.count}f, ${h.totalMs}ms)`).join(", ")}`);
  }
  for (const fr of b.frames.slice(0, 24)) {
    const bar = "#".repeat(Math.round(fr.energy * 10)).padEnd(10, ".");
    out.push(`  f${String(fr.frame).padStart(2)} @${String(fr.tMs).padStart(4)}ms (${String(fr.ms).padStart(3)}ms) [${bar}] ${fr.beat.padEnd(12)} dPx=${fr.changedPx} dcx=${fr.dcx}`);
  }
  if (b.frames.length > 24) out.push(`  ... (${b.frames.length - 24} more frames in beats.json)`);
  return out;
}
