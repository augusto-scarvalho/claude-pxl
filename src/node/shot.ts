// pxl shot: frames of an asset, cropped, side by side, enlarged; under another version of the file
// for a before/after, and the pixels that changed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { readMedia } from "./media.ts";
import type { Project } from "../core/project.ts";
import { Img } from "../core/image.ts";
import { TRANSPARENT, parseHex } from "../core/color.ts";
import { PxError } from "../core/errors.ts";
import { lab } from "../core/vision.ts";
import { glyph, lineWidth } from "../core/font.ts";

/** How many frames an asset's loop has, as `frames()` numbers them, read off its clock (nothing drawn). */
export function frameCount(p: Project, name: string): number {
  const tl = p.timeline(name);
  return !tl ? 1 : tl.durations ? tl.durations.length : Math.max(1, Math.round(tl.loop / tl.step));
}

/** Frame n of an asset's loop, as `frames()` numbers them (a scene: each step of its clock): its time. */
export function frameTime(p: Project, name: string, n: number): number {
  const tl = p.timeline(name);
  const count = !tl ? 1 : tl.durations ? tl.durations.length : Math.max(1, Math.round(tl.loop / tl.step));
  if (!Number.isInteger(n) || n < 0 || n >= count) throw new PxError(`${name} has ${count} frame${count > 1 ? "s" : ""} (0-${count - 1}), not ${n}`);
  if (!tl) return 0;
  return tl.durations ? tl.durations.slice(0, n).reduce((a, b) => a + b, 0) : n * tl.step;
}

// clear shows as a mid grey (OKLab L 0.64): a near-black line and a dark tyre read on it, and so does white
const GAP = 2, GAP_C = 0x1b1b22ff, EMPTY = 0x8c8c96ff, LABEL = 0xd8d8e0ff;

/** Parse a solid hex matte color for `--bg` (`#rgb`, `#rrggbb`, `#rrggbbaa`). */
export function parseBgColor(s: string): number {
  const c = parseHex(s.trim());
  if (!c || (c & 255) === 0) throw new PxError(`--bg takes a solid hex color (e.g. --bg #363a44), got ${JSON.stringify(s)}`);
  return c;
}

/** Composite an image over a solid opaque background color `bg`, keeping opaque pixels byte-identical. */
export function matte(img: Img, bg: number): Img {
  const out = img.copy();
  for (let i = 0; i < out.data.length; i++) if (out.data[i] === TRANSPARENT) out.data[i] = bg;
  return out;
}

/** Draw a single-line 3x5 bitmap label at (x, y) on `dst`. */
function drawLabel(dst: Img, text: string, x0: number, y0: number, color = LABEL): void {
  let x = x0;
  for (const ch of text) {
    const g = glyph(ch);
    for (let j = 0; j < g.length; j++) for (let i = 0; i < g[j].length; i++) if (g[j][i] === "#") dst.set(x + i, y0 + j, color);
    x += g[0].length + 1;
  }
}

/**
 * Frames to a row: all of them when they fit the 1568 px a model is shown at 1x, else rows as even as
 * can be within it (a contact sheet of a big scene's key frames).
 */
export function perRow(n: number, w: number): number {
  const fit = Math.max(1, Math.floor((1568 + GAP) / (w + GAP)));
  return n <= fit ? n : Math.ceil(n / Math.ceil(n / fit));
}

/** The frames side by side (gaps between), in rows when they are too wide for one, cropped to `at` (or multiple `--at` regions as columns); transparent shows as `bg` (default flat gray). */
export function shotRow(p: Project, name: string, frames: number[], at?: number[] | (number[] | undefined)[], ref = false, boxes?: Boxes, sockets?: Sockets, bg = EMPTY): Img {
  const imgs = frames.map((f) => shotFrame(p, name, f, ref, boxes, sockets));
  const regs: (number[] | undefined)[] = Array.isArray(at) && (at.length === 0 || Array.isArray(at[0]) || at[0] === undefined) ? (at as (number[] | undefined)[]) : [at as number[] | undefined];
  if (regs.length > 1) return stack(imgs.map((im) => cellRow([im], regs, bg)));
  const cols = perRow(imgs.length, regs[0]?.[2] ?? imgs[0].w);
  return stack(Array.from({ length: Math.ceil(imgs.length / cols) }, (_, r) => cellRow(imgs.slice(r * cols, (r + 1) * cols), regs, bg)));
}

/** Whether `img` carries any finite 3D surface depth values. */
export function hasDepth(img: Img): boolean {
  if (!img.depth) return false;
  for (let i = 0; i < img.depth.length; i++) if (Number.isFinite(img.depth[i])) return true;
  return false;
}

const DEPTH_OVERLAY = 0xe6a438ff;
/**
 * Render an image's 3D depth buffer as a diagnostic map: finite depth scales from bright white (nearest)
 * to dark slate (farthest); opaque pixels without finite depth (2D overlays, hand-painted heads, outer ink)
 * show in warm amber; transparent pixels take `bg`.
 */
export function depthImg(img: Img, bg = EMPTY, range?: [number, number]): Img {
  const out = new Img(img.w, img.h).fill(bg), Z = img.depth;
  let zMin = range ? range[0] : Infinity, zMax = range ? range[1] : -Infinity;
  if (!range && Z) {
    for (let i = 0; i < Z.length; i++) if ((img.data[i] & 255) >= 128 && Number.isFinite(Z[i])) { if (Z[i] < zMin) zMin = Z[i]; if (Z[i] > zMax) zMax = Z[i]; }
  }
  const span = Number.isFinite(zMin) && zMax > zMin ? zMax - zMin : 1;
  for (let i = 0; i < img.data.length; i++) {
    if ((img.data[i] & 255) < 128) continue;
    const z = Z ? Z[i] : Infinity;
    if (!Number.isFinite(z)) { out.data[i] = DEPTH_OVERLAY; continue; }
    const t = Math.max(0, Math.min(1, (z - zMin) / span));
    const v = Math.round(245 - t * 203);
    out.data[i] = ((v << 24) | (v << 16) | (v << 8) | 255) >>> 0;
  }
  return out;
}

/** Build a row of 3D depth diagnostic frames aligned with `shotRow`, sharing one [zMin, zMax] range across frames. */
export function shotDepthRow(p: Project, name: string, frames: number[], at?: number[] | (number[] | undefined)[], bg = EMPTY): { img: Img; has3d: boolean } {
  const raw = frames.map((f) => shotFrame(p, name, f, false));
  let zMin = Infinity, zMax = -Infinity;
  for (const im of raw) if (im.depth) for (let i = 0; i < im.depth.length; i++) if ((im.data[i] & 255) >= 128 && Number.isFinite(im.depth[i])) { if (im.depth[i] < zMin) zMin = im.depth[i]; if (im.depth[i] > zMax) zMax = im.depth[i]; }
  const has3d = Number.isFinite(zMin);
  const range: [number, number] | undefined = has3d ? [zMin, zMax] : undefined;
  const imgs = raw.map((im) => depthImg(im, bg, range));
  const regs: (number[] | undefined)[] = Array.isArray(at) && (at.length === 0 || Array.isArray(at[0]) || at[0] === undefined) ? (at as (number[] | undefined)[]) : [at as number[] | undefined];
  if (regs.length > 1) return { img: stack(imgs.map((im) => cellRow([im], regs, bg))), has3d };
  const cols = perRow(imgs.length, regs[0]?.[2] ?? imgs[0].w);
  return { img: stack(Array.from({ length: Math.ceil(imgs.length / cols) }, (_, r) => cellRow(imgs.slice(r * cols, (r + 1) * cols), regs, bg))), has3d };
}

/** Does shot draw this asset's frames past its loop (an anim of more than one frame that loops)? */
export const pastLoop = (p: Project, name: string) => p.assets.get(name)?.kind === "anim" && !p.timeline(name)!.once && frameCount(p, name) > 1;

/**
 * Frame f of an asset as shot shows it: with its `ref: true` layers over it (guide rows, a skeleton) when asked. An anim
 * that loops draws f from its frame count on too, at its own time (f = its count: the frame one loop on, its seam).
 */
export function shotFrame(p: Project, name: string, f: number, ref = false, boxes?: Boxes, sockets?: Sockets): Img {
  const n = frameCount(p, name), past = f >= n && pastLoop(p, name);
  const b = past ? p.build(name, 0, Math.floor(f / n) * p.timeline(name)!.loop + frameTime(p, name, f % n), true, true) : p.build(name, 0, frameTime(p, name, f));
  let img = ref && b.guide ? b.guide : b.img;
  if (boxes && b.img.boxes) img = boxed(img, b.img.boxes, `${name} frame ${f}`, boxes);
  if (sockets && b.img.sockets) img = socketed(img, b.img.sockets, `${name} frame ${f}`, sockets);
  return img;
}

/** shot --boxes: each kind's colour as met (hit red, hurt blue, others in turn), and the boxes that leave their frame. */
export type Boxes = { kinds: Map<string, string>; clipped: string[] };
const BOX_RGB: Record<string, number> = { red: 0xff3030ff, blue: 0x3c78ffff, yellow: 0xffe040ff, green: 0x40e060ff, magenta: 0xff40ffff, orange: 0xff9020ff };
/** A copy of the frame with each box (c.setBox) outlined 1 px inside its edge, clipped to the frame. */
function boxed(img: Img, all: Record<string, number[][]>, where: string, seen: Boxes): Img {
  const out = img.copy();
  for (const [k, bs] of Object.entries(all)) {
    const name = seen.kinds.get(k) ?? ({ hit: "red", hurt: "blue" } as Record<string, string>)[k] ?? ["yellow", "green", "magenta", "orange"][seen.kinds.size % 4], c = BOX_RGB[name];
    seen.kinds.set(k, name);
    for (const [x, y, w, h] of bs) {
      if (x < 0 || y < 0 || x + w > img.w || y + h > img.h) seen.clipped.push(`${k} [${x}, ${y}, ${w}, ${h}] on ${where}`);
      for (let i = x; i < x + w; i++) { out.set(i, y, c); out.set(i, y + h - 1, c); }
      for (let j = y; j < y + h; j++) { out.set(x, j, c); out.set(x + w - 1, j, c); }
    }
  }
  return out;
}

/** shot --sockets: each socket's colour as met, coordinates seen across frames, and sockets outside their frame. */
export type Sockets = { kinds: Map<string, string>; coords: Map<string, Set<string>>; clipped: string[] };
const SOCK_NAMES = ["cyan", "magenta", "yellow", "green", "orange", "red"];
const SOCK_RGB: Record<string, number> = { cyan: 0x20e8ffff, magenta: 0xff40ffff, yellow: 0xffe040ff, green: 0x40e060ff, orange: 0xff9020ff, red: 0xff3030ff };
const SOCK_HALO = 0x101018ff, SOCK_CENTER = 0xffffffff;
/** A copy of the frame with a compact colored 5x5 crosshair at each socket point, clipped to the frame. */
function socketed(img: Img, all: Record<string, [number, number]>, where: string, seen: Sockets): Img {
  const out = img.copy();
  const centers: [number, number][] = [];
  for (const [k, [sx, sy]] of Object.entries(all)) {
    const name = seen.kinds.get(k) ?? SOCK_NAMES[seen.kinds.size % SOCK_NAMES.length], c = SOCK_RGB[name];
    seen.kinds.set(k, name);
    let set = seen.coords.get(k);
    if (!set) seen.coords.set(k, set = new Set());
    set.add(`${sx},${sy}`);
    const x = Math.round(sx), y = Math.round(sy);
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) seen.clipped.push(`${k} [${sx}, ${sy}] on ${where}`);
    // dark diagonal halo keeps the colored cross legible over both dark outlines and bright highlights
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.set(x + dx, y + dy, SOCK_HALO);
    for (const [dx, dy] of [[-2, 0], [-1, 0], [1, 0], [2, 0], [0, -2], [0, -1], [0, 1], [0, 2]]) out.set(x + dx, y + dy, c);
    centers.push([x, y]);
  }
  for (const [x, y] of centers) out.set(x, y, SOCK_CENTER);
  return out;
}

/**
 * Labelled cells laid out side by side (`cols` to a row, wrapped into stacked rows), each with its
 * label drawn underneath and transparent pixels shown as `bg` (default flat mid grey).
 * With `uniform = true`, every cell shares the widest/tallest image box (centered horizontally,
 * bottom-aligned vertically) so animated grids of mixed-size moves stay cleanly aligned.
 */
export function labelledCells(items: { img: Img; label: string }[], cols = 16, bg = EMPTY, uniform = false): Img {
  const uniW = uniform ? Math.max(...items.map((it) => Math.max(it.img.w, lineWidth(it.label)))) : 0;
  const uniH = uniform ? Math.max(...items.map((it) => it.img.h)) : 0;
  const cells = items.map(({ img, label }) => {
    const cw = uniform ? uniW : Math.max(img.w, lineWidth(label));
    const ch = uniform ? uniH : img.h;
    const cell = new Img(cw, ch + 7).fill(GAP_C);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) cell.data[y * cw + x] = bg;
    const ox = uniform ? Math.floor((cw - img.w) / 2) : 0;
    const oy = uniform ? ch - img.h : 0;
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const c = img.data[y * img.w + x];
      if (c !== TRANSPARENT) cell.data[(oy + y) * cw + ox + x] = c;
    }
    const lx = uniform ? Math.max(0, Math.floor((cw - lineWidth(label)) / 2)) : 0;
    drawLabel(cell, label, lx, ch + 2, LABEL);
    return cell;
  });
  const step = Math.max(1, cols);
  return stack(Array.from({ length: Math.ceil(cells.length / step) }, (_, r) => cellRow(cells.slice(r * step, (r + 1) * step), [undefined], bg)));
}

/** Stack pre-rendered rows with a crisp left-aligned label gutter beside each row (e.g. `--frames all --labels`). */
export function labelledRows(items: { img: Img; label: string }[]): Img {
  const gutter = Math.max(8, ...items.map((it) => lineWidth(it.label))) + 6;
  const rows = items.map(({ img, label }) => {
    const h = Math.max(img.h, 9);
    const row = new Img(gutter + img.w, h).fill(GAP_C);
    drawLabel(row, label, 2, Math.floor((h - 5) / 2), LABEL);
    row.blit(img, gutter, Math.floor((h - img.h) / 2));
    return row;
  });
  return stack(rows);
}

/** Shared prefix up to the last "_" or "." across a set of names ("" when only one name or none shared). */
export function commonPrefix(names: string[]): string {
  if (names.length <= 1) return "";
  const pre = names.reduce((a, n) => { let i = 0; while (i < a.length && a[i] === n[i]) i++; return a.slice(0, i); });
  return pre.slice(0, Math.max(pre.lastIndexOf("_"), pre.lastIndexOf(".")) + 1);
}

/**
 * A group's or a glob's members side by side, frame f of each (its last when it has fewer), each
 * labelled under it with what its name adds to the others' (n, nne, ne, ...: a turn's headings).
 */
export function membersRow(p: Project, names: string[], f: number, ref = false, boxes?: Boxes, sockets?: Sockets, cols = 16, bg = EMPTY): Img {
  const pre = commonPrefix(names);
  return labelledCells(names.map((n) => ({
    img: shotFrame(p, n, Math.min(f, frameCount(p, n) - 1), ref, boxes, sockets),
    label: n.slice(pre.length) || n,
  })), cols, bg);
}

/**
 * Each image cropped to each region (the whole image without one), side by side in that order, the
 * regions of one image together; a gap between, transparent as `bg` (default flat gray).
 */
export function cellRow(imgs: Img[], regions: (number[] | undefined)[], bg = EMPTY): Img {
  const cells = imgs.flatMap((im) => regions.map((r) => ({ im, r: r ?? [0, 0, im.w, im.h] })));
  const row = new Img(cells.reduce((s, c) => s + c.r[2], 0) + GAP * (cells.length - 1), Math.max(...cells.map((c) => c.r[3]))).fill(GAP_C);
  let at = 0;
  for (const { im, r: [x0, y0, w, h] } of cells) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = x0 + x, sy = y0 + y;
      const c = sx < im.w && sy < im.h && sx >= 0 && sy >= 0 ? im.data[sy * im.w + sx] : TRANSPARENT;
      row.data[y * row.w + at + x] = c === TRANSPARENT ? bg : c;
    }
    at += w + GAP;
  }
  return row;
}

/** `now` grayed, with every pixel that differs from `was` in red. */
export function diffRow(was: Img, now: Img): { img: Img; changed: number } {
  const out = new Img(now.w, now.h);
  let changed = 0;
  for (let i = 0; i < now.data.length; i++) {
    const c = now.data[i], g = Math.round((((c >>> 24) & 255) + ((c >>> 16) & 255) + ((c >>> 8) & 255)) / 3 * 0.5 + 40);
    const diff = i < was.data.length && was.data[i] !== c && c !== GAP_C;
    if (diff) changed++;
    out.data[i] = diff ? 0xff3030ff : ((g << 24) | (g << 16) | (g << 8) | 255) >>> 0;
  }
  return { img: out, changed };
}

/**
 * What changed between two shots of the same frames and region: per frame, how many pixels and the
 * box around them, in the asset's coordinates (so an edit that did nothing, or hit the wrong place, shows);
 * frames unchanged side by side in one ("frames 4-9: no change"). `cols`: frames to a row (else shotRow's).
 */
export function shotChanges(was: Img, now: Img, frames: number[], at?: number[], cols?: number): string {
  if (was.w !== now.w || was.h !== now.h) return `size ${was.w}x${was.h} -> ${now.w}x${now.h}`;
  // the frames' grid as shotRow laid it out: the most to a row whose cells' width fits
  const N = frames.length;
  cols ??= Array.from({ length: N }, (_, i) => N - i).find((c) => { const w = (now.w + GAP) / c - GAP; return Number.isInteger(w) && perRow(N, w) === c; }) ?? N;
  const rows = Math.ceil(N / cols), w = (now.w + GAP) / cols - GAP, h = (now.h + GAP) / rows - GAP, [ox, oy] = at ?? [0, 0];
  const per = frames.map((f, i) => {
    let n = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (Math.floor(i / cols) * (h + GAP) + y) * now.w + (i % cols) * (w + GAP) + x;
      if (was.data[k] === now.data[k]) continue;
      n++;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return n ? `${n} px changed in ${ox + x0},${oy + y0} ${x1 - x0 + 1}x${y1 - y0 + 1}` : "no change";
  });
  if (N === 1) return per[0];
  const runs: [number[], string][] = [];
  per.forEach((what, i) => { const l = runs.at(-1); if (l && what === "no change" && l[1] === what) l[0].push(frames[i]); else runs.push([[frames[i]], what]); });
  const moved = per.filter((s) => s !== "no change").length;
  return `${moved ? `${moved} of ${N} frames changed: ` : ""}${runs.map(([f, what]) => `${f.length > 1 ? `frames ${f.every((v, i) => v === f[0] + i) ? `${f[0]}-${f.at(-1)}` : f.join(",")}` : `frame ${f[0]}`}: ${what}`).join("; ")}`;
}

/**
 * The picture in values only: each pixel's OKLab lightness as a grey, clear left clear, the gaps
 * between frames as they are. To check that the values and the planes read before the color does
 * (the squint test the tutorials ask for), and that the ground stays quieter than the figures.
 */
export function greyRow(img: Img): Img {
  const out = new Img(img.w, img.h);
  for (let i = 0; i < img.data.length; i++) {
    const c = img.data[i];
    if ((c & 255) === 0 || c === GAP_C) { out.data[i] = c; continue; }
    const v = Math.max(0, Math.min(255, Math.round(lab(c)[0] * 255)));
    out.data[i] = ((v << 24) | (v << 16) | (v << 8) | (c & 255)) >>> 0;
  }
  return out;
}

/** Rows stacked, a gap between. */
export function stack(rows: Img[]): Img {
  const w = Math.max(...rows.map((r) => r.w)), h = rows.reduce((s, r) => s + r.h, 0) + GAP * (rows.length - 1);
  const out = new Img(w, h).fill(GAP_C);
  let y = 0;
  for (const r of rows) { out.blit(r, 0, y); y += r.h + GAP; }
  return out;
}

/**
 * Another version of an art file to load: a file path, a directory of built outputs, or a git revision.
 * At a revision the file and every art file it includes are read as they were there (one the revision doesn't have, as it is now).
 */
export function otherVersion(file: string, vs: string): { path: string; dir?: string; read?: (abs: string) => string } {
  const abs = resolve(vs);
  if (existsSync(abs)) {
    if (statSync(abs).isDirectory()) return { path: abs, dir: abs };
    return { path: abs };
  }
  let root = "", rel = "";
  const show = (r: string) => execFileSync("git", ["show", `${vs}:${r}`], { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
  try {
    root = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: dirname(file), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    rel = relative(root, file).split(sep).join("/");
    show(rel);
  } catch {
    throw new PxError(`--vs ${vs}: not a file or folder here, and git has no ${rel || basename(file)} at '${vs}'`);
  }
  return {
    path: file,
    read: (p) => {
      const r = relative(root, p).split(sep).join("/");
      try { return show(r); } catch { return readFileSync(p, "utf8"); }
    },
  };
}

/** Find a built asset's GIF or PNG inside an output directory (for `pxl shot --vs <dir>`). */
export function findInDir(dir: string, name: string, preferGif = false): string {
  const exts = preferGif ? [".gif", ".png"] : [".png", ".gif"];
  const subs = ["", "anims", "scenes", "sprites", "_preview"];
  for (const ext of exts) {
    for (const sub of subs) {
      const p = sub ? join(dir, sub, name + ext) : join(dir, name + ext);
      if (existsSync(p)) return p;
    }
  }
  throw new PxError(`--vs ${dir}: could not find '${name}.png' or '${name}.gif' in ${dir} (checked root, sprites/, anims/, scenes/, _preview/)`);
}

/** Read a built strip/GIF from a folder into a shot row matching `frames` and optional crop `at` (or multiple `--at` regions). */
export function shotRowFromDir(dir: string, name: string, frames: number[], at?: number[] | (number[] | undefined)[], bg = EMPTY): Img {
  const p = findInDir(dir, name, frames.length > 1 || frames[0] > 0);
  const m = readMedia(p);
  let imgs = m.frames;
  // If a horizontal strip PNG was found for a multi-frame anim, slice it if JSON exists alongside it
  if (imgs.length === 1 && p.endsWith(".png")) {
    const jsonPath = p.replace(/\.png$/i, ".json");
    if (existsSync(jsonPath)) {
      try {
        const meta = JSON.parse(readFileSync(jsonPath, "utf8")) as { frames?: Record<string, { frame: { x: number; y: number; w: number; h: number } }> };
        const entries = meta.frames ? Object.values(meta.frames) : [];
        if (entries.length > 1) imgs = entries.map((e) => m.frames[0].sub(e.frame.x, e.frame.y, e.frame.w, e.frame.h));
      } catch { /* fall back to single image */ }
    }
  }
  const picked = frames.map((f) => imgs[Math.min(f, imgs.length - 1)]);
  const regs: (number[] | undefined)[] = Array.isArray(at) && (at.length === 0 || Array.isArray(at[0]) || at[0] === undefined) ? (at as (number[] | undefined)[]) : [at as number[] | undefined];
  if (regs.length > 1) return stack(picked.map((im) => cellRow([im], regs, bg)));
  return cellRow(picked, regs, bg);
}

/** Read an animated clip (frames + ms) for `name` from a folder (for `pxl shot --gif --vs <dir>`). */
export function clipFromDir(dir: string, name: string): { imgs: Img[]; ms: number[] } {
  const p = findInDir(dir, name, true);
  const m = readMedia(p);
  return { imgs: m.frames, ms: m.ms };
}

export type FocusBand = "head" | "feet" | "torso" | "center";
const FOCUS_ALIASES: Record<string, FocusBand> = {
  head: "head", face: "head",
  feet: "feet", foot: "feet",
  torso: "torso", body: "torso",
  center: "center",
};

/** Parse `--focus head,feet` into validated canonical focus bands. */
export function parseFocus(raw: string): FocusBand[] {
  const parts = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) throw new PxError("--focus takes comma-separated bands: head, feet, torso, center (e.g. --focus head,feet)");
  const out: FocusBand[] = [];
  for (const p of parts) {
    const f = FOCUS_ALIASES[p];
    if (!f) throw new PxError(`--focus: unknown band '${p}' (use head, feet, torso, or center)`);
    if (!out.includes(f)) out.push(f);
  }
  return out;
}

/**
 * Extract 2x zoomed close-up crops (head/feet/torso/center) from one or more frames using opaque
 * bounding boxes (zero manual `--at` coordinate math) and lay them out as a labelled focus strip.
 */
export function focusStrip(items: { name?: string; img: Img }[], bands: FocusBand[], bg = EMPTY): Img {
  const cells: { img: Img; label: string }[] = [];
  const multi = items.length > 1;
  const pre = multi ? commonPrefix(items.map((it) => it.name ?? "")) : "";
  for (const it of items) {
    const b = it.img.bounds() ?? { x: 0, y: 0, w: it.img.w, h: it.img.h };
    const pad = 2;
    const x0 = Math.max(0, b.x - pad), x1 = Math.min(it.img.w, b.x + b.w + pad);
    const crop = (ry0: number, ry1: number, rx0 = x0, rx1 = x1): Img => {
      const cx0 = Math.max(0, Math.min(it.img.w - 1, rx0));
      const cy0 = Math.max(0, Math.min(it.img.h - 1, ry0));
      const cw = Math.max(1, Math.min(it.img.w - cx0, rx1 - cx0));
      const ch = Math.max(1, Math.min(it.img.h - cy0, ry1 - cy0));
      return it.img.sub(cx0, cy0, cw, ch).scale(2);
    };
    const tag = multi && it.name ? `${it.name.slice(pre.length) || it.name} ` : "";
    for (const band of bands) {
      let sub: Img;
      if (band === "head") {
        const y0 = Math.max(0, b.y - pad);
        const y1 = Math.min(it.img.h, b.y + Math.max(8, Math.ceil(b.h * 0.46)) + pad);
        sub = crop(y0, y1);
      } else if (band === "feet") {
        const y0 = Math.max(0, b.y + b.h - Math.max(6, Math.ceil(b.h * 0.32)) - pad);
        const y1 = Math.min(it.img.h, b.y + b.h + pad);
        sub = crop(y0, y1);
      } else if (band === "torso") {
        const y0 = Math.max(0, b.y + Math.floor(b.h * 0.32) - pad);
        const y1 = Math.min(it.img.h, b.y + Math.ceil(b.h * 0.72) + pad);
        sub = crop(y0, y1);
      } else {
        const cw = Math.max(8, Math.ceil(b.w * 0.45)), ch = Math.max(8, Math.ceil(b.h * 0.45));
        const cx = b.x + Math.floor(b.w / 2), cy = b.y + Math.floor(b.h / 2);
        sub = crop(cy - Math.floor(ch / 2) - pad, cy + Math.ceil(ch / 2) + pad, cx - Math.floor(cw / 2) - pad, cx + Math.ceil(cw / 2) + pad);
      }
      cells.push({ img: sub, label: `${tag}${band.toUpperCase()} 2X` });
    }
  }
  return labelledCells(cells, Math.max(2, Math.min(8, cells.length)), bg);
}
