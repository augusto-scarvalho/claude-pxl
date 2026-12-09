import { type Color, TRANSPARENT } from "./color.ts";
import { PxError } from "./errors.ts";
import type { Lit } from "./sunlight.ts";

/** Transient GPU VRAM residency tokens (WeakMap keeps Img serialization/hashing 100% untouched). */
export const vramResident = new WeakMap<Img, number>();
let vramActive = false;
export function markVram(img: Img, id: number): void {
  if (id > 0) {
    vramActive = true;
    vramResident.set(img, id);
  } else if (vramActive) {
    vramResident.delete(img);
  }
}
export function clearVram(img: Img): void {
  if (vramActive) vramResident.delete(img);
}

/** Optional GPU hook for Img.scale() on large images (set by src/node/gpu.ts when --gpu is active). */
export const gpuScale: { apply?: (src: Img, s: number) => Img | undefined } = {};

/** Dimensions and offset of an elliptical ground drop shadow, as fractions of the sprite's opaque width. */
export interface ShadowBlob {
  wide?: number;
  deep?: number;
  right?: number;
  down?: number;
}
const BLOB_KEYS = ["wide", "deep", "right", "down"];

/** Validate a blob shadow spec `{ wide?, deep?, right?, down? }` (fractions of opaque width). */
export function parseBlob(raw: unknown, who: string, loc?: string): ShadowBlob {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new PxError(`${who}: expected { wide?, deep?, right?, down? } (fractions of sprite width), got ${JSON.stringify(raw)}`, loc);
  const o = raw as Record<string, unknown>;
  const bad = Object.keys(o).filter((k) => !BLOB_KEYS.includes(k));
  if (bad.length) throw new PxError(`${who}: unknown option ${bad.join(", ")} (takes wide, deep, right, down)`, loc);
  if (o.wide !== undefined && !(typeof o.wide === "number" && Number.isFinite(o.wide) && o.wide > 0))
    throw new PxError(`${who}: wide must be a positive number (fraction of sprite width, default 0.8), got ${JSON.stringify(o.wide)}`, loc);
  if (o.deep !== undefined && !(typeof o.deep === "number" && Number.isFinite(o.deep) && o.deep > 0))
    throw new PxError(`${who}: deep must be a positive number (fraction of sprite width, default 0.4), got ${JSON.stringify(o.deep)}`, loc);
  if (o.right !== undefined && !(typeof o.right === "number" && Number.isFinite(o.right)))
    throw new PxError(`${who}: right must be a finite number (fraction of sprite width, default 0), got ${JSON.stringify(o.right)}`, loc);
  if (o.down !== undefined && !(typeof o.down === "number" && Number.isFinite(o.down)))
    throw new PxError(`${who}: down must be a finite number (fraction of sprite width, default 0), got ${JSON.stringify(o.down)}`, loc);
  return { ...(o.wide !== undefined ? { wide: o.wide as number } : {}), ...(o.deep !== undefined ? { deep: o.deep as number } : {}), ...(o.right !== undefined ? { right: o.right as number } : {}), ...(o.down !== undefined ? { down: o.down as number } : {}) };
}

export type Axis = "x" | "y" | "xy";

/** A light source carried by an image (pixel coords); consumed by lighting(). */
export interface Lamp {
  x: number;
  y: number;
  /** Reach in pixels through open space. */
  r: number;
  color: Color;
  power: number;
  /** Height above the picture plane in px (how much it rakes across normal-mapped surfaces). */
  z: number;
}

/**
 * Which way a placed thing is turned, in picture space: x right, y down, z into the picture (so a
 * body's right is forward x up). From the asset's `facing`; flips and rotations turn it.
 */
export interface Orient {
  /** Where its front points: [1, 0, 0] facing right, [0, 0, -1] facing us. Unset: no front given. */
  f?: [number, number, number];
  /** Where its top points: [0, -1, 0] upright. */
  u: [number, number, number];
  /** Flipped an odd number of times: a mirror image, its drawn right side now plays its left. */
  mirrored: boolean;
  /** It has lettering, which a mirror turns backwards. */
  text: boolean;
}

/** RGBA image as packed colors. Out-of-bounds reads are transparent, writes are ignored. */
export class Img {
  readonly w: number;
  readonly h: number;
  readonly data: Uint32Array;
  /** Light sources placed in this image; they travel with it through transforms and stamps. */
  lamps?: Lamp[];
  /**
   * Per-pixel surface normals (nx, ny, nz) * 127, ny pointing down the image; nz = 0 = none
   * (lit flat). Set by bump() / normals(); travels with the pixels like lamps do.
   */
  norm?: Int8Array;
  /**
   * Per-pixel light it gives, 0 none to 255 (effect("emit")): mesh() draws those pixels as they are
   * and lights what is near them, lighting() leaves them as they are, post()'s bloom takes them.
   * Travels with the pixels as the normals do.
   */
  emit?: Uint8Array;
  /**
   * Per-pixel distance from the camera along its axis, in m, where mesh() drew (Infinity elsewhere):
   * what post() blurs and hazes by. Only the image mesh() drew into has it; it doesn't travel.
   */
  depth?: Float32Array;
  /** The light of the mesh() drawn into it with a sun (its way, sun, sky, lamps): what the 3D ops after it take with `light: "mesh"`. It doesn't travel. */
  world?: Lit;
  /**
   * The point placements line up with (stamp's x, y), in pixel-corner coords: [w / 2, h] is the
   * middle of the bottom edge. Set from the asset's `pivot`; travels through transforms.
   */
  pivot?: [number, number];
  /** Named points (pixel-corner coords) other placements attach to, from the asset's `sockets`; they travel like the pivot. */
  sockets?: Record<string, [number, number]>;
  /** 9-slice margins [left, top, right, bottom] from the asset's `slice`; flips and rotations turn them. */
  slice?: [number, number, number, number];
  /** Which way it faces and which way is up, from the asset's `facing`; travels like the pivot. */
  orient?: Orient;
  /**
   * Which named part of a 3D thing each pixel shows (surface(), voxels(), volume(), splats(), decal()
   * with a `part`, or a field's .part() names): an index into `names`, -1 none. For pxl steps --at;
   * it travels with a copy, a flip and a stamp (a stamp over it covers it), not through other ops.
   */
  parts?: { ids: Int32Array; names: string[] };
  /** Its real height in meters, from the asset's `height` (for a scene's `world` scale). */
  meters?: number;
  /** Drawn in 3D standing on its origin (turnaround(), rig3d()): its pivot is where it meets the ground, its feet for pxl check. */
  grounded?: boolean;
  /** Boxes an engine reads off this frame (a fighter's hit and hurt boxes), by kind: [x, y, w, h] in pixel-corner coords, from `c.setBox`; they travel like the pivot. */
  boxes?: Record<string, [number, number, number, number][]>;
  /** Outer silhouette outline pixels overwritten with non-ink colors by `views()` `retouch`, as `[x, y]` in image coords (read by `pxl check --edges` and `pxl shot`). */
  retouchGaps?: [number, number][];
  /** This frame's data for an engine (`c.setData`: a move's phase, its damage), exported with the frame. */
  info?: Record<string, unknown>;
  /** A rig3d() figure's box before its draw hooks (without the sword it holds): the genre's height check reads it. It travels like the boxes, never exported. */
  figure?: [number, number, number, number];
  /** Its pixels without what the move's hook drew (the sword, a slash's crescent), with what the rig's own did: the genre's ink reads them. A copy, a flip and a swap keep it; other ops drop it (read whole), never exported. */
  figureImg?: Img;

  constructor(w: number, h: number, data?: Uint32Array) {
    w = Math.floor(w);
    h = Math.floor(h);
    if (!(w >= 1 && h >= 1)) throw new Error(`image size must be positive, got ${w}x${h}`);
    if (w * h > 16_777_216) throw new Error(`image too large: ${w}x${h}`);
    this.w = w;
    this.h = h;
    this.data = data ?? new Uint32Array(w * h);
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): Color {
    x = Math.floor(x);
    y = Math.floor(y);
    return this.inside(x, y) ? this.data[y * this.w + x] : TRANSPARENT;
  }

  set(x: number, y: number, c: Color): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (this.inside(x, y)) this.data[y * this.w + x] = c;
  }

  copy(): Img {
    const o = new Img(this.w, this.h, this.data.slice());
    if (this.lamps) o.lamps = this.lamps.map((l) => ({ ...l }));
    if (this.norm) o.norm = this.norm.slice();
    if (this.emit) o.emit = this.emit.slice();
    if (this.pivot) o.pivot = [...this.pivot];
    if (this.sockets) o.sockets = mapPoints(this.sockets, (x, y) => [x, y]);
    if (this.slice) o.slice = [...this.slice];
    if (this.orient) o.orient = { ...this.orient, f: this.orient.f && [...this.orient.f], u: [...this.orient.u] };
    if (this.meters) o.meters = this.meters;
    if (this.grounded) o.grounded = true;
    if (this.parts) o.parts = { ids: this.parts.ids.slice(), names: [...this.parts.names] };
    if (this.depth) o.depth = this.depth.slice();
    if (this.boxes) o.boxes = moveBoxes(this.boxes, (x, y) => [x, y]);
    if (this.info) o.info = { ...this.info };
    if (this.figure) o.figure = [...this.figure];
    if (this.figureImg) o.figureImg = this.figureImg;
    return o;
  }

  /**
   * Carry the pivot, sockets and orientation into `o` through a transform of pixel-corner coords.
   * The orientation turns with the transform's linear part; a negative determinant is a mirror.
   */
  movePivot(o: Img, f: (x: number, y: number) => [number, number]): Img {
    if (this.pivot) o.pivot = f(...this.pivot);
    if (this.sockets) o.sockets = mapPoints(this.sockets, f);
    if (this.boxes) o.boxes = moveBoxes(this.boxes, f);
    if (this.info) o.info = { ...this.info };
    if (this.figure) o.figure = moveBoxes({ f: [this.figure] }, f).f[0];
    if (this.meters) o.meters = this.meters;
    if (this.grounded) o.grounded = true;
    if (this.orient) {
      const [ox, oy] = f(0, 0), [ax, ay] = f(1, 0), [bx, by] = f(0, 1);
      const m = [ax - ox, ay - oy, bx - ox, by - oy];
      const turn = (v: [number, number, number]): [number, number, number] => {
        const x = m[0] * v[0] + m[2] * v[1], y = m[1] * v[0] + m[3] * v[1], n = Math.hypot(x, y, v[2]) || 1;
        return [x / n, y / n, v[2] / n];
      };
      const o0 = this.orient;
      o.orient = { f: o0.f && turn(o0.f), u: turn(o0.u), mirrored: m[0] * m[3] - m[1] * m[2] < 0 ? !o0.mirrored : o0.mirrored, text: o0.text };
    }
    return o;
  }

  /** Normal channel, allocated (all "none") on first use. */
  normals(): Int8Array {
    return (this.norm ??= new Int8Array(this.w * this.h * 3));
  }

  /** Copy pixel i's normal from src pixel j, transforming its x/y (flip: sx/sy = -1, swap = rotate). */
  private static moveNorm(src: Int8Array, j: number, dst: Int8Array, i: number, sx = 1, sy = 1, rot = 0): void {
    let nx = src[j * 3], ny = src[j * 3 + 1];
    if (rot === 90) [nx, ny] = [-ny, nx];
    else if (rot === 270) [nx, ny] = [ny, -nx];
    dst[i * 3] = nx * sx;
    dst[i * 3 + 1] = ny * sy;
    dst[i * 3 + 2] = src[j * 3 + 2];
  }

  /** Copy lamps into `o` through a position transform (dropping ones it maps outside). */
  private moveLamps(o: Img, f: (x: number, y: number) => [number, number]): Img {
    if (!this.lamps?.length) return o;
    o.lamps = [];
    for (const l of this.lamps) {
      const [x, y] = f(l.x, l.y);
      if (o.inside(x, y)) o.lamps.push({ ...l, x, y });
    }
    return o;
  }

  fill(c: Color): this {
    this.data.fill(c);
    return this;
  }

  /** Draw src at (dx, dy); transparent source pixels are skipped. */
  /** A copy with the pixels `skip` marks made transparent. */
  without(skip: Uint8Array): Img {
    const o = this.copy();
    for (let i = 0; i < o.data.length; i++) if (skip[i]) o.data[i] = TRANSPARENT;
    return o;
  }

  blit(src: Img, dx: number, dy: number, pixelsOnly = false): void {
    dx = Math.floor(dx);
    dy = Math.floor(dy);
    const xa = Math.max(0, -dx), xb = Math.min(src.w, this.w - dx);
    const ya = Math.max(0, -dy), yb = Math.min(src.h, this.h - dy);
    if (xa >= xb || ya >= yb) return;
    const s = src.data, d = this.data, sw = src.w, tw = this.w;
    if (pixelsOnly || (!src.norm && !this.norm && !src.emit && !this.emit)) {
      // (no normals or light either side: just the overlap, row by row)
      for (let y = ya; y < yb; y++) {
        const so = y * sw, to = (dy + y) * tw + dx;
        for (let x = xa; x < xb; x++) { const c = s[so + x]; if (c !== TRANSPARENT) d[to + x] = c; }
      }
      return;
    }
    const sn = src.norm, dn = sn ? this.normals() : this.norm;
    const se = src.emit, de = se || this.emit ? (this.emit ??= new Uint8Array(tw * this.h)) : undefined;
    for (let y = ya; y < yb; y++) {
      const so = y * sw, to = (dy + y) * tw + dx;
      for (let x = xa; x < xb; x++) {
        const j = so + x, c = s[j];
        if (c === TRANSPARENT) continue;
        const i = to + x;
        d[i] = c;
        // Normals come along; flat art drawn over a bumped surface clears it.
        if (sn) { const j3 = j * 3, i3 = i * 3; dn![i3] = sn[j3]; dn![i3 + 1] = sn[j3 + 1]; dn![i3 + 2] = sn[j3 + 2]; }
        else if (dn) dn[i * 3 + 2] = 0;
        // what it draws over gives no light unless it does
        if (de) de[i] = se ? se[j] : 0;
      }
    }
  }

  flip(axis: Axis): Img {
    const o = new Img(this.w, this.h);
    const fx = axis.includes("x"), fy = axis.includes("y");
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const j = (fy ? this.h - 1 - y : y) * this.w + (fx ? this.w - 1 - x : x);
        o.data[y * this.w + x] = this.data[j];
        if (this.norm) Img.moveNorm(this.norm, j, o.normals(), y * this.w + x, fx ? -1 : 1, fy ? -1 : 1);
        if (this.emit) (o.emit ??= new Uint8Array(this.w * this.h))[y * this.w + x] = this.emit[j];
        if (this.parts) (o.parts ??= { ids: new Int32Array(this.w * this.h), names: [...this.parts.names] }).ids[y * this.w + x] = this.parts.ids[j];
        if (this.depth) (o.depth ??= new Float32Array(this.w * this.h))[y * this.w + x] = this.depth[j];
      }
    this.movePivot(o, (x, y) => [fx ? this.w - x : x, fy ? this.h - y : y]);
    if (this.figureImg) o.figureImg = this.figureImg.flip(axis);
    if (this.slice) { const [l, t, r, b] = this.slice; o.slice = [fx ? r : l, fy ? b : t, fx ? l : r, fy ? t : b]; }
    return this.moveLamps(o, (x, y) => [fx ? this.w - 1 - x : x, fy ? this.h - 1 - y : y]);
  }

  /** Clockwise rotation by a multiple of 90 degrees. */
  rot(deg: number): Img {
    const d = ((deg % 360) + 360) % 360;
    if (d === 0) return this.copy();
    if (d === 180) return this.flip("xy");
    if (d !== 90 && d !== 270) throw new Error(`rot must be a multiple of 90, got ${deg}`);
    const o = new Img(this.h, this.w);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.data[y * this.w + x];
        const [tx, ty] = d === 90 ? [this.h - 1 - y, x] : [y, this.w - 1 - x];
        o.set(tx, ty, c);
        if (this.norm) Img.moveNorm(this.norm, y * this.w + x, o.normals(), ty * o.w + tx, 1, 1, d);
        if (this.emit) (o.emit ??= new Uint8Array(o.w * o.h))[ty * o.w + tx] = this.emit[y * this.w + x];
      }
    this.movePivot(o, (x, y) => (d === 90 ? [this.h - y, x] : [y, this.w - x]));
    if (this.slice) { const [l, t, r, b] = this.slice; o.slice = d === 90 ? [b, l, t, r] : [t, r, b, l]; }
    return this.moveLamps(o, (x, y) => (d === 90 ? [this.h - 1 - y, x] : [y, this.w - 1 - x]));
  }

  /** Copy the left half onto the right ("x") or the top onto the bottom ("y"), in place. */
  mirror(axis: "x" | "y"): void {
    const n = this.norm;
    if (axis === "x") {
      for (let y = 0; y < this.h; y++)
        for (let x = 0; x < Math.floor(this.w / 2); x++) {
          this.set(this.w - 1 - x, y, this.get(x, y));
          if (n) Img.moveNorm(n, y * this.w + x, n, y * this.w + this.w - 1 - x, -1, 1);
          if (this.emit) this.emit[y * this.w + this.w - 1 - x] = this.emit[y * this.w + x];
        }
    } else {
      for (let y = 0; y < Math.floor(this.h / 2); y++)
        for (let x = 0; x < this.w; x++) {
          this.set(x, this.h - 1 - y, this.get(x, y));
          if (n) Img.moveNorm(n, y * this.w + x, n, (this.h - 1 - y) * this.w + x, 1, -1);
          if (this.emit) this.emit[(this.h - 1 - y) * this.w + x] = this.emit[y * this.w + x];
        }
    }
    if (this.lamps) {
      const half = axis === "x" ? Math.floor(this.w / 2) : Math.floor(this.h / 2);
      for (const l of [...this.lamps]) {
        if (axis === "x" && l.x < half) this.lamps.push({ ...l, x: this.w - 1 - l.x });
        if (axis === "y" && l.y < half) this.lamps.push({ ...l, y: this.h - 1 - l.y });
      }
    }
  }

  /** Bounding box of opaque pixels, or undefined when empty. */
  bounds(): { x: number; y: number; w: number; h: number } | undefined {
    // the first and last rows with anything in them, then each row in between only as far in from
    // either side as the box hasn't reached yet
    const { w, h, data } = this, any = (y: number) => { for (let i = y * w; i < (y + 1) * w; i++) if (data[i] !== TRANSPARENT) return true; return false; };
    let y0 = 0, y1 = h - 1;
    while (y0 < h && !any(y0)) y0++;
    if (y0 === h) return undefined;
    while (!any(y1)) y1--;
    let x0 = w, x1 = -1;
    for (let y = y0; y <= y1; y++) {
      const r = y * w;
      for (let x = 0; x < x0; x++) if (data[r + x] !== TRANSPARENT) { x0 = x; break; }
      for (let x = w - 1; x > x1; x--) if (data[r + x] !== TRANSPARENT) { x1 = x; break; }
    }
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  sub(x: number, y: number, w: number, h: number): Img {
    const o = new Img(w, h);
    if (this.parts) o.parts = { ids: new Int32Array(w * h).fill(-1), names: [...this.parts.names] };
    if (this.depth) o.depth = new Float32Array(w * h).fill(Infinity);
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        o.data[yy * w + xx] = this.get(x + xx, y + yy);
        if (this.inside(x + xx, y + yy)) {
          const j = (y + yy) * this.w + x + xx, i = yy * w + xx;
          if (this.norm) Img.moveNorm(this.norm, j, o.normals(), i);
          if (this.emit) (o.emit ??= new Uint8Array(w * h))[i] = this.emit[j];
          if (this.parts) o.parts!.ids[i] = this.parts.ids[j];
          if (this.depth) o.depth![i] = this.depth[j];
        }
      }
    this.movePivot(o, (px, py) => [px - x, py - y]);
    return this.moveLamps(o, (lx, ly) => [lx - x, ly - y]);
  }

  crop(): Img {
    const b = this.bounds();
    return b ? this.sub(b.x, b.y, b.w, b.h) : this.copy();
  }

  pad(n: number): Img {
    const o = new Img(this.w + 2 * n, this.h + 2 * n);
    o.blit(this, n, n);
    this.movePivot(o, (x, y) => [x + n, y + n]);
    return this.moveLamps(o, (x, y) => [x + n, y + n]);
  }

  /**
   * 1px outline around opaque pixels; grows the canvas by 1 on every side. With `pick`, each
   * outline pixel takes pick(the sprite color it touches, where that is in this image) instead of `c` (selout).
   * When `holes` is false, interior enclosed transparent holes are skipped (only exterior transparent pixels get outlined).
   */
  outline(c: Color, diagonal = false, pick?: (touching: Color, x: number, y: number) => Color, skip?: Uint8Array, holes = true): Img {
    const src = this.pad(1), o = src.copy();
    // `skip`: pixels the line isn't drawn around (they stay, but don't count as the shape's edge)
    const shape = skip ? this.without(skip).pad(1) : src;
    let outside: Uint8Array | undefined;
    if (!holes) {
      outside = new Uint8Array(src.w * src.h);
      const st: number[] = [0];
      outside[0] = 1;
      while (st.length) {
        const q = st.pop()!, qx = q % src.w, qy = (q - qx) / src.w;
        if (qx + 1 < src.w && !outside[q + 1] && src.data[q + 1] === TRANSPARENT) { outside[q + 1] = 1; st.push(q + 1); }
        if (qx > 0 && !outside[q - 1] && src.data[q - 1] === TRANSPARENT) { outside[q - 1] = 1; st.push(q - 1); }
        if (qy + 1 < src.h && !outside[q + src.w] && src.data[q + src.w] === TRANSPARENT) { outside[q + src.w] = 1; st.push(q + src.w); }
        if (qy > 0 && !outside[q - src.w] && src.data[q - src.w] === TRANSPARENT) { outside[q - src.w] = 1; st.push(q - src.w); }
      }
    }
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        if (src.get(x, y) !== TRANSPARENT || (outside && !outside[y * src.w + x])) continue;
        const i = touching(shape, x, y, diagonal, (p) => p !== TRANSPARENT), X = x + NEAR8[i], Y = y + NEAR8[i + 1];
        if (i >= 0) o.set(x, y, pick ? pick(shape.get(X, Y), X - 1, Y - 1) : c);
      }
    return o;
  }

  /** 1px line over the sprite's own edge pixels (an inside outline): the canvas keeps its size. */
  /** Edge pixels become the line; colors in `keep` stay as they are (an outline already there). */
  inline(c: Color, diagonal = false, pick?: (under: Color, x: number, y: number) => Color, keep?: Set<Color>, skip?: Uint8Array): Img {
    const o = this.copy(), shape = skip ? this.without(skip) : this;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const p = shape.get(x, y);
        if (p === TRANSPARENT || keep?.has(p)) continue;
        if (touching(shape, x, y, diagonal, (q) => q === TRANSPARENT) >= 0) o.set(x, y, pick ? pick(p, x, y) : c);
      }
    return o;
  }

  /** The share of its n x n blocks (from its corner, those with ink) that aren't one color: 0, a drawing blown up n times. */
  mixedBlocks(n: number): number {
    let ink = 0, mixed = 0;
    for (let y = 0; y + n <= this.h; y += n) for (let x = 0; x + n <= this.w; x += n) {
      const c = this.data[y * this.w + x];
      let one = true, any = false;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = this.data[(y + j) * this.w + x + i]; one &&= v === c; any ||= (v & 255) >= 128; }
      if (any) { ink++; if (!one) mixed++; }
    }
    return ink ? mixed / ink : 0;
  }

  /**
   * Shrink by a whole factor: each n x n block becomes its most common opaque color (ties: the
   * first, scanning the block column by column), or transparent when fewer than half of its
   * pixels are opaque. Keeps silhouettes and thin features better than sampling one pixel.
   */
  shrink(n: number): Img {
    const o = new Img(Math.floor(this.w / n), Math.floor(this.h / n));
    for (let by = 0; by < o.h; by++)
      for (let bx = 0; bx < o.w; bx++) {
        const count = new Map<Color, number>();
        let solid = 0;
        for (let dx = 0; dx < n; dx++)
          for (let dy = 0; dy < n; dy++) {
            const c = this.data[(by * n + dy) * this.w + bx * n + dx];
            if (c === TRANSPARENT) continue;
            solid++;
            count.set(c, (count.get(c) ?? 0) + 1);
          }
        if (solid * 2 < n * n) continue;
        let best = TRANSPARENT, most = 0;
        for (const [c, k] of count) if (k > most) { best = c; most = k; }
        o.data[by * o.w + bx] = best;
      }
    return o;
  }

  /** Replace colors through a map. */
  remap(map: Map<Color, Color>): Img {
    const o = this.copy();
    for (let i = 0; i < o.data.length; i++) {
      const to = map.get(o.data[i]);
      if (to !== undefined) o.data[i] = to;
    }
    if (o.figureImg) o.figureImg = o.figureImg.remap(map);
    return o;
  }

  /** Every opaque pixel in one color: hit flashes, cast shadows. A shape only: no normals or lamps. */
  silhouette(c: Color): Img {
    const o = new Img(this.w, this.h);
    for (let i = 0; i < o.data.length; i++) if (this.data[i] !== TRANSPARENT) o.data[i] = c;
    return this.movePivot(o, (x, y) => [x, y]);
  }

  /**
   * The image laid flat on the ground, as its cast shadow: a pixel at height h above the base (the
   * pivot's row, else the bottom edge) lands h * (kx, ky) away from where it stands. The pivot
   * stays on the base; colors are kept (add `silhouette` for a flat shadow).
   */
  cast(kx: number, ky: number, from: "pivot" | "column" = "pivot"): Img {
    const [px, py] = this.pivot ?? [this.w / 2, this.h];
    const pts: number[] = [];
    // where each column stands: the pivot's row, or (a base that isn't level: a tent seen at an angle,
    // its hem higher at the back) the column's own lowest pixel
    const foot = new Int32Array(this.w).fill(Math.floor(py) - 1);
    if (from === "column")
      for (let x = 0; x < this.w; x++)
        for (let y = this.h - 1; y >= 0; y--) if (this.data[y * this.w + x] !== TRANSPARENT) { foot[x] = y; break; }
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.data[y * this.w + x];
        if (c === TRANSPARENT) continue;
        // a row of height h covers the ground from h * ky to (h + 1) * ky: at least one row, no gaps
        const base = foot[x], h = base - y, a = h * ky, b = (h + 1) * ky, lo = Math.floor(Math.min(a, b));
        const hi = Math.max(lo + 1, Math.floor(Math.max(a, b)));
        for (let yy = lo; yy < hi; yy++) pts.push(x + Math.round(h * kx), base + yy, c);
      }
    if (!pts.length) return this.copy();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 3) {
      x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
    }
    const o = new Img(x1 - x0 + 1, y1 - y0 + 1);
    for (let i = 0; i < pts.length; i += 3) o.data[(pts[i + 1] - y0) * o.w + pts[i] - x0] = pts[i + 2];
    o.pivot = [px - x0, py - y0];
    return o;
  }

  /**
   * An elliptical ground drop shadow under the image: `wide` (default 0.8) and `deep` (default 0.4)
   * are its horizontal and vertical diameters as fractions of the opaque bounding box width, shifted
   * by `right` and `down` (fractions of opaque width, default 0). Anchored at the pivot (or opaque
   * bottom-center when unpivoted), carrying the pivot so stamp() and tile() align cleanly.
   */
  blob(opts: ShadowBlob = {}, color?: Color): Img {
    const b = this.bounds();
    if (!b) return this.copy();
    let col = color;
    if (col === undefined) {
      for (let i = 0; i < this.data.length; i++) if (this.data[i] !== TRANSPARENT) { col = this.data[i]; break; }
      if (col === undefined) return this.copy();
    }
    const wide = opts.wide ?? 0.8, deep = opts.deep ?? 0.4, right = opts.right ?? 0, down = opts.down ?? 0;
    const rx = Math.max(0.5, (b.w * wide) / 2), ry = Math.max(0.5, (b.w * deep) / 2);
    const cx = (this.pivot ? this.pivot[0] : b.x + b.w / 2) + right * b.w;
    const cy = (this.pivot ? this.pivot[1] : b.y + b.h) - 0.5 + down * b.w;
    const x0 = Math.floor(cx - rx - 0.5), x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry - 0.5), y1 = Math.ceil(cy + ry);
    const pts: number[] = [];
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - cy) / ry;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) / rx;
        if (dx * dx + dy * dy <= 1) pts.push(x, y);
      }
    }
    if (!pts.length) pts.push(Math.floor(cx), Math.floor(cy));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      if (pts[i] < minX) minX = pts[i];
      if (pts[i] > maxX) maxX = pts[i];
      if (pts[i + 1] < minY) minY = pts[i + 1];
      if (pts[i + 1] > maxY) maxY = pts[i + 1];
    }
    const o = new Img(maxX - minX + 1, maxY - minY + 1);
    for (let i = 0; i < pts.length; i += 2) o.data[(pts[i + 1] - minY) * o.w + (pts[i] - minX)] = col;
    const [px, py] = this.pivot ?? [0, 0];
    o.pivot = [px - minX, py - minY];
    return o;
  }

  /** Nearest-neighbour upscale; the normals and what gives light go with the pixels. */
  scale(s: number): Img {
    if (s === 1) return this.copy();
    const sw = this.w, sh = this.h, ow = sw * s, oh = sh * s;
    if (gpuScale.apply && ow * oh >= 262_144 && s >= 2) {
      const go = gpuScale.apply(this, s);
      if (go) {
        this.movePivot(go, (x, y) => [x * s, y * s]);
        if (this.slice) go.slice = this.slice.map((v) => v * s) as [number, number, number, number];
        return this.moveLamps(go, (x, y) => [x * s, y * s]);
      }
    }
    const o = new Img(ow, oh), sd = this.data, dd = o.data, n = this.norm, e = this.emit;
    const on = n ? (o.norm = new Int8Array(ow * oh * 3)) : undefined;
    const oe = e ? (o.emit = new Uint8Array(ow * oh)) : undefined;
    for (let sy = 0; sy < sh; sy++) {
      const srow = sy * sw, dy0 = sy * s * ow;
      for (let sx = 0; sx < sw; sx++) {
        const j = srow + sx, col = sd[j], dx0 = dy0 + sx * s;
        for (let kx = 0; kx < s; kx++) dd[dx0 + kx] = col;
        if (oe) {
          const ev = e![j];
          for (let kx = 0; kx < s; kx++) oe[dx0 + kx] = ev;
        }
        if (on) {
          const j3 = j * 3, nx = n![j3], ny = n![j3 + 1], nz = n![j3 + 2];
          for (let kx = 0; kx < s; kx++) {
            const d3 = (dx0 + kx) * 3;
            on[d3] = nx; on[d3 + 1] = ny; on[d3 + 2] = nz;
          }
        }
      }
      const firstRow = dd.subarray(dy0, dy0 + ow);
      for (let ky = 1; ky < s; ky++) dd.set(firstRow, dy0 + ky * ow);
      if (oe) {
        const firstEmit = oe.subarray(dy0, dy0 + ow);
        for (let ky = 1; ky < s; ky++) oe.set(firstEmit, dy0 + ky * ow);
      }
      if (on) {
        const firstNorm = on.subarray(dy0 * 3, (dy0 + ow) * 3);
        for (let ky = 1; ky < s; ky++) on.set(firstNorm, (dy0 + ky * ow) * 3);
      }
    }
    this.movePivot(o, (x, y) => [x * s, y * s]);
    if (this.slice) o.slice = this.slice.map((v) => v * s) as [number, number, number, number];
    return this.moveLamps(o, (x, y) => [x * s, y * s]);
  }

  /** FNV-1a over size + pixels, for change detection. */
  hash(): string {
    let h = 0x811c9dc5 ^ this.w ^ (this.h << 16);
    for (let i = 0; i < this.data.length; i++) {
      h ^= this.data[i];
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }
}

/** A copy of named points, each moved by f. */
export function mapPoints(pts: Record<string, [number, number]>, f: (x: number, y: number) => [number, number]): Record<string, [number, number]> {
  const o: Record<string, [number, number]> = {};
  for (const k of Object.keys(pts)) o[k] = f(...pts[k]);
  return o;
}

/** A copy of boxes, each moved by f: the box round its four corners moved (a flip, a quarter turn, a shift keep it exact). */
export function moveBoxes(boxes: NonNullable<Img["boxes"]>, f: (x: number, y: number) => [number, number]): NonNullable<Img["boxes"]> {
  return Object.fromEntries(Object.entries(boxes).map(([k, bs]) => [k, bs.map(([x, y, w, h]) => {
    const c = [f(x, y), f(x + w, y), f(x, y + h), f(x + w, y + h)], xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0] as [number, number, number, number];
  })]));
}

/** The first 4-neighbour (then diagonal) of (x, y) that `want` accepts, as its place in NEAR8, or -1. */
function touching(img: Img, x: number, y: number, diagonal: boolean, want: (c: Color) => boolean): number {
  for (let i = 0; i < (diagonal ? 16 : 8); i += 2) if (want(img.get(x + NEAR8[i], y + NEAR8[i + 1]))) return i;
  return -1;
}
const NEAR8 = [0, 1, 0, -1, -1, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1];
