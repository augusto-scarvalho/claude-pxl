// Viewer Annotate Mode feedback writer: validates painted pixel marks and numbered pins from the
// live viewer, enriches each pin with pixel color/key, 3D part name, and painting step/file:line,
// and writes `<out>/_feedback/<slug>.{json,annotated.png,marks.png,current.png}`.
import { join } from "node:path";
import { type Color, TRANSPARENT, channels, pack, toHex } from "../core/color.ts";
import { glyph } from "../core/font.ts";
import { Img } from "../core/image.ts";
import type { Project } from "../core/project.ts";
import { preview, previewScale } from "../core/render.ts";
import { mapPixel } from "../core/steps.ts";
import { decodePng, encodePng } from "./png.ts";
import { writeAtomic } from "./output.ts";
import { frameTime } from "./shot.ts";

export class FeedbackError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface FeedbackNoteInput {
  x: number;
  y: number;
  text: string;
}

export interface FeedbackInput {
  asset: string;
  /** Optional animation frame index when annotating an animated asset. */
  frame?: number;
  comment?: string;
  notes?: FeedbackNoteInput[];
  /** Optional 1:1 base64 PNG of painted marks matching the asset's dimensions. */
  marksPng?: string;
  /** Optional list of hex strings marked as palette-color picks (`#rrggbb`). */
  paletteHexes?: string[];
}

export interface FeedbackResult {
  slug: string;
  jsonPath: string;
  annotatedPath: string;
  marksPath: string;
  currentPath: string;
  noteCount: number;
  paintCount: number;
}

const MAX_PIXELS_PER_COLOR = 4096;

function safeSlug(id: string): string {
  const s = id.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "");
  if (!s || s === "." || s === "..") throw new FeedbackError(`invalid asset id '${id}'`);
  return s;
}

function lastStepAt(trace: { frames: { label: string; loc?: string; w: number; h: number; full?: Uint32Array; changes?: Uint32Array }[] } | undefined, x: number, y: number, final: { w: number; h: number }): { label: string; loc?: string } | undefined {
  if (!trace?.frames.length) return undefined;
  let last: { label: string; loc?: string } | undefined;
  let prevColor: number | undefined;
  for (const f of trace.frames) {
    const idx = mapPixel(x, y, final, f.w, f.h);
    if (idx === undefined) continue;
    if (f.full) {
      const c = f.full[idx];
      if (c !== prevColor && c !== TRANSPARENT) {
        last = { label: f.label, ...(f.loc ? { loc: f.loc } : {}) };
      }
      prevColor = c;
    } else if (f.changes) {
      for (let i = 0; i < f.changes.length; i += 2) {
        if (f.changes[i] === idx) {
          const c = f.changes[i + 1];
          if (c !== prevColor) last = { label: f.label, ...(f.loc ? { loc: f.loc } : {}) };
          prevColor = c;
          break;
        }
      }
    }
  }
  return last;
}

function blendOver(dst: Color, src: Color, alphaScale = 1): Color {
  const sa = ((src & 255) / 255) * alphaScale;
  if (sa <= 0) return dst;
  if (sa >= 1) return (src & 0xffffff00 | 0xff) >>> 0;
  const [dr, dg, db, da] = channels(dst);
  const [sr, sg, sb] = channels(src);
  const oa = sa + (da / 255) * (1 - sa);
  if (oa <= 0) return TRANSPARENT;
  const r = (sr * sa + dr * (da / 255) * (1 - sa)) / oa;
  const g = (sg * sa + dg * (da / 255) * (1 - sa)) / oa;
  const b = (sb * sa + db * (da / 255) * (1 - sa)) / oa;
  return pack(r, g, b, oa * 255);
}

function drawPin(img: Img, cx: number, cy: number, num: number): void {
  const txt = String(num);
  const tw = txt.length * 4 - 1;
  const bw = Math.max(9, tw + 4), bh = 9;
  const bx = Math.max(1, Math.min(img.w - bw - 1, Math.round(cx - bw / 2)));
  const by = Math.max(1, Math.min(img.h - bh - 1, Math.round(cy - bh - 3)));
  const bg = pack(255, 68, 102, 255), border = pack(18, 14, 24, 255), fg = pack(255, 255, 255, 255);
  // Target crosshair dot at (cx, cy)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = Math.round(cx) + dx, py = Math.round(cy) + dy;
      if (px >= 0 && py >= 0 && px < img.w && py < img.h) img.set(px, py, dx === 0 && dy === 0 ? fg : border);
    }
  }
  // Numbered badge above pixel
  for (let y = -1; y <= bh; y++) {
    for (let x = -1; x <= bw; x++) {
      const px = bx + x, py = by + y;
      if (px < 0 || py < 0 || px >= img.w || py >= img.h) continue;
      const edge = x < 0 || y < 0 || x >= bw || y >= bh;
      img.set(px, py, edge ? border : bg);
    }
  }
  const tx0 = bx + Math.floor((bw - tw) / 2), ty0 = by + 2;
  for (let k = 0; k < txt.length; k++) {
    const g = glyph(txt[k]);
    for (let gy = 0; gy < g.length; gy++) {
      for (let gx = 0; gx < g[gy].length; gx++) {
        if (g[gy][gx] === "#") img.set(tx0 + k * 4 + gx, ty0 + gy, fg);
      }
    }
  }
}

export function writeFeedback(
  outDir: string,
  project: Project,
  assetName: string,
  input: FeedbackInput,
  displayId = assetName,
): FeedbackResult {
  const def = project.assets.get(assetName);
  if (!def) throw new FeedbackError(`unknown asset '${displayId}'`, 404);
  const frameIdx = Number.isInteger(input.frame) && (input.frame as number) >= 0 ? (input.frame as number) : 0;
  const t = frameIdx > 0 ? frameTime(project, assetName, frameIdx) : 0;
  const b = project.build(assetName, 0, t);
  const current = b.guide ?? b.img;
  const { w, h } = current;

  let marks = new Img(w, h);
  if (input.marksPng) {
    const raw = input.marksPng.replace(/^data:image\/png;base64,/, "");
    let decoded: Img;
    try {
      decoded = decodePng(Buffer.from(raw, "base64"));
    } catch (e) {
      throw new FeedbackError(`invalid marksPng: ${e instanceof Error ? e.message : String(e)}`, 400);
    }
    if (decoded.w !== w || decoded.h !== h) {
      throw new FeedbackError(`marks size ${decoded.w}x${decoded.h} does not match asset '${displayId}' (${w}x${h})`, 400);
    }
    marks = decoded;
  }

  // Build reverse palette map (RGBA -> preferred key)
  const rev = new Map<Color, string>();
  for (const [k, hex] of Object.entries(def.pal.table())) {
    const c = parseInt(hex.slice(1).padEnd(8, "f"), 16) >>> 0;
    if (!rev.has(c) || /[A-Za-z]/.test(k)) rev.set(c, k);
  }
  const palHint = new Set((input.paletteHexes ?? []).map((s) => s.toLowerCase()));

  // Group painted pixels by color
  const byColor = new Map<Color, { count: number; x0: number; y0: number; x1: number; y1: number; pixels: [number, number][] }>();
  let paintCount = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const c = marks.data[row + x];
      if ((c & 255) === 0) continue;
      paintCount++;
      let g = byColor.get(c);
      if (!g) {
        g = { count: 0, x0: x, y0: y, x1: x, y1: y, pixels: [] };
        byColor.set(c, g);
      }
      g.count++;
      if (x < g.x0) g.x0 = x;
      if (y < g.y0) g.y0 = y;
      if (x > g.x1) g.x1 = x;
      if (y > g.y1) g.y1 = y;
      if (g.pixels.length < MAX_PIXELS_PER_COLOR) g.pixels.push([x, y]);
    }
  }

  const paint = [...byColor.entries()].map(([c, g]) => {
    const hStr = toHex(c);
    const key = rev.get(c);
    const kind = key !== undefined || palHint.has(hStr.slice(0, 7).toLowerCase()) ? "palette" : "markup";
    return {
      hex: hStr,
      ...(key !== undefined ? { key } : {}),
      kind,
      count: g.count,
      bbox: [g.x0, g.y0, g.x1 - g.x0 + 1, g.y1 - g.y0 + 1],
      pixels: g.pixels,
      ...(g.count > g.pixels.length ? { truncated: true } : {}),
    };
  });

  const rawNotes = Array.isArray(input.notes) ? input.notes : [];
  const notes = rawNotes.map((n, i) => {
    const x = Math.round(Number(n.x)), y = Math.round(Number(n.y));
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= w || y >= h) {
      throw new FeedbackError(`note ${i + 1} coordinate (${n.x}, ${n.y}) is outside ${w}x${h}`, 400);
    }
    const underC = b.img.data[y * w + x];
    const underKey = underC === TRANSPARENT ? "." : rev.get(underC);
    const partId = b.img.parts?.ids[y * w + x] ?? -1;
    const part = partId >= 0 ? b.img.parts!.names[partId] : undefined;
    const step = frameIdx === 0 ? lastStepAt(b.trace, x, y, b.img) : undefined;
    return {
      n: i + 1,
      x,
      y,
      text: String(n.text ?? "").trim(),
      under: {
        hex: underC === TRANSPARENT ? "transparent" : toHex(underC),
        ...(underKey !== undefined ? { key: underKey } : {}),
        ...(part ? { part } : {}),
        ...(step ? { step: step.label, ...(step.loc ? { loc: step.loc } : {}) } : {}),
      },
    };
  });

  // Render upscaled annotated PNG: preview(current + marks) + numbered pins
  const composite = current.copy();
  for (let i = 0; i < composite.data.length; i++) {
    const mc = marks.data[i];
    if ((mc & 255) !== 0) composite.data[i] = blendOver(composite.data[i], mc, 0.78);
  }
  const scale = Math.max(2, previewScale(current));
  const annotated = preview(composite, scale);
  for (const n of notes) {
    drawPin(annotated, (n.x + 0.5) * scale, (n.y + 0.5) * scale, n.n);
  }

  const slug = safeSlug(displayId);
  const dir = join(outDir, "_feedback");
  const jsonPath = join(dir, `${slug}.json`);
  const annotatedPath = join(dir, `${slug}.annotated.png`);
  const marksPath = join(dir, `${slug}.marks.png`);
  const currentPath = join(dir, `${slug}.current.png`);

  const payload = {
    asset: displayId,
    ...(displayId !== assetName ? { assetName } : {}),
    ...(frameIdx > 0 ? { frame: frameIdx } : {}),
    w,
    h,
    time: new Date().toISOString(),
    comment: String(input.comment ?? "").trim(),
    notes,
    paint,
    files: {
      annotated: `${slug}.annotated.png`,
      marks: `${slug}.marks.png`,
      current: `${slug}.current.png`,
    },
  };

  writeAtomic(jsonPath, JSON.stringify(payload, null, 2) + "\n");
  writeAtomic(annotatedPath, encodePng(annotated));
  writeAtomic(marksPath, encodePng(marks));
  writeAtomic(currentPath, encodePng(current));

  return { slug, jsonPath, annotatedPath, marksPath, currentPath, noteCount: notes.length, paintCount };
}
