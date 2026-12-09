import { type Color, LIN, TRANSPARENT, oklab, toHex } from "./color.ts";
import { Img, clearVram, parseBlob } from "./image.ts";
import type { Palette, Resolved } from "./palette.ts";
import { PxError } from "./errors.ts";
import { glyph, lineWidth } from "./font.ts";
import type { BubbleOpts, BumpOpts, FormOpts, IsoOpts, LampOpts, PlaceOpts, PoseOpts, RelightOpts, ScatterOpts, TextOpts, TileLayer, Timeline, TilemapOpts, WireOpts } from "./model.ts";
import { applyForm } from "./form.ts";
import { followInk } from "./inked.ts";
import { bump, dirOf, setNormal } from "./normals.ts";
import { LOOKS, dissolveChar, dissolveEdge, lightestOf, runEffect } from "./effects.ts";
import { type SmokeOpts, drawSmoke, inMeters } from "./smoke.ts";
import { type WeatherOpts, type WeatherUsed, drawWeather } from "./weather.ts";
import { type Particle, type TrailOpts, drawParticles, drawTrail } from "./vfx.ts";
import type { Spell } from "./spells.ts";
import { type Perspective, type View, perspective, scaled, side } from "./perspective.ts";
import { type Solid, type SolidCanvas, type SolidOpts, castSolids, drawSolids, penumbra } from "./solids.ts";
import { type SurfaceCanvas, type SurfaceOpts, type SurfaceView, type VoxelOpts, drawSurface, drawVoxels, partIndex } from "./surface.ts";
import { type VolumeOpts, drawVolume } from "./volume.ts";
import { type SplatOpts, drawSplats } from "./splats.ts";
import { type Model3DMesh, type Model3DRenderOpts, type Model3DSource, drawModel3d } from "./model3d-render.ts";
import { type CrittersOpts, type MarkEvent, type MarksOpts, drawCritters, drawMarks } from "./atmosphere.ts";
import { type DecalOpts, drawDecal } from "./decal.ts";
import { type Draw3dOpts, drawWorld } from "./world3d.ts";
import { byHeading } from "./rig3d.ts";
import { rotate } from "./rotate.ts";
import { type Face, type Material, type MeshCanvas, type MeshOpts, type MeshSprite, type MeshWorld, drawMesh, groundOf } from "./mesh.ts";
import type { Lit } from "./sunlight.ts";
import { POSE_BONES, sideColor } from "./pose.ts";
import { closeGaps, lineColors } from "./vision.ts";
import { bayer, colorList, fbmLoop, gridRows, hash, lane, polyBounds, type Region, regionPred, rng, vnoise } from "./util.ts";

/** How a canvas reaches other assets. */
export interface Resolver {
  /**
   * Built image of an asset; seed != 0 rerolls its random choices; t is the time in ms (animated
   * assets). `track` false: don't make the caller animated by this lookup (frozen frames).
   */
  image(name: string, seed: number, t?: number, track?: boolean): Img;
  /** How the asset changes over time, or undefined if it's still. */
  timeline(name: string, seed: number): Timeline | undefined;
  /** Names a reference can stand for: group members, glob matches, or itself. */
  candidates(name: string): string[];
  /** Is there an asset or group of this name? */
  has(name: string): boolean;
  /** Something wrong but not fatal, found while drawing (a shade step that left its ramp). */
  warn?(msg: string, loc?: string): void;
  /** Glyph lookup of a font() (rows of "#" / "."), for text(). */
  glyphs(font: string): (ch: string) => string[];
  /** The palette of the file that defines an asset, and where: a stamp's swap on an included entry reads its keys there. */
  palOf?(name: string): { pal: Palette; loc?: string } | undefined;
}

type Pred = (x: number, y: number) => boolean;

/** c.as(): the picture before each (nested) named drawing, to see what it changed. */
const asBefore: Uint32Array[] = [];
let asDepth = 0;
/** Which way a drawing faces (an asset's `facing`), as a direction on the picture: x right, z away from us. */
export const FACING: Record<string, [number, number, number]> = { right: [1, 0, 0], left: [-1, 0, 0], front: [0, 0, -1], back: [0, 0, 1] };
/** Where stamps landed in an asset (top-left in image coords) with their sockets, by id: for `at`. */
export type Placed = Map<string, { x: number; y: number; sockets?: Record<string, [number, number]>; /** a sprite in mesh(): a socket in its world (m) */ m3?: (socket: string) => [number, number, number];
  /** a stamp: where it was stamped, and its drawing (a shadow's copy: the thing's), for what is placed by a relation to it */ at?: [number, number]; body?: () => Img }>;
/** A stamp's drawing as a relation measures it: not cast, at its own frame 0 (or the frame it's frozen on). */
const still = (o?: PlaceOpts): PlaceOpts => ({ ...o, cast: undefined, ...(o?.frame === undefined && o?.t === undefined ? { frame: 0 } : {}) });
/** The relations a stamp can be placed by (Canvas.related). */
export const RELATIONS = ["beside", "on", "along", "apart"] as const;
/** A stamp placed by a relation: what it was placed by (it follows that), and its relation's numbers a fix may change, each the way it moves the thing (px). */
export type Rel = { to?: string; knobs: { key: "beside" | "along"; i: number; label: string; move: (d: number) => [number, number] }[] };
/** What was stamped where, in drawing order (top-left in asset coords): for `pxl describe`. */
export type Placement = { name: string; x: number; y: number; w: number; h: number; layer?: string; img: Img; /** the light it was drawn under, on the picture (a sprite in mesh()) */ light?: [number, number];
  /** true for self-emitting or unlit 3D sprites: check and describe skip directional lit-side readings */ unlit?: boolean;
  /** a sprite in mesh(): how far its feet are over (under: below 0) the nearest face looking up under them, m, and its material */ stand?: { off: number; on: string };
  /** a stamp's: its id, where the call is in the art file (a stamp() item's, not a function's), its y in a layer sorted by y, its relation (for a scene's expect rules and --fix) */ id?: string; loc?: string; sort?: number; rel?: Rel;
  /** not a stamp: what c.as() named, or a sprite in mesh() */ via?: "as" | "mesh";
  /** where the call that placed it is (a function's own line, for one placed by code), when the project keeps it (pxl inspect, edit) */ code?: string };

/**
 * Drawing surface over an image. Coordinates are relative to (ox, oy); colors are palette
 * keys, "#hex", "." (skip) or "_" (erase). All writes go through plot(), which honours clip().
 */
/** Adds a point to a path drawn a pixel at a time, pixel-perfect: the corner of an L (the middle of three pixels
 * whose ends touch diagonally) is dropped, as it would thicken the line there. */
function addPerfect(path: [number, number][], x: number, y: number): void {
  const p: [number, number] = [Math.round(x), Math.round(y)], q = path[path.length - 1];
  if (q && q[0] === p[0] && q[1] === p[1]) return;
  path.push(p);
  while (path.length >= 3) {
    const [a, b, d] = path.slice(-3);
    if (Math.abs(a[0] - d[0]) === 1 && Math.abs(a[1] - d[1]) === 1 && (b[0] === a[0] || b[1] === a[1]) && (b[0] === d[0] || b[1] === d[1])) path.splice(-2, 1);
    else break;
  }
}

export class Canvas {
  img: Img;
  pal: Palette;
  res: Resolver;
  ox: number;
  oy: number;
  /** Reseed offset applied to every random choice made on this canvas. */
  seed: number;
  /** Time in ms of this build: placed anims show the frame at this time. */
  t = 0;
  /** Inside an anim: the frame being drawn and the frame count (for procedural animation). */
  frame = 0;
  frames = 1;
  /** The loop's length in ms (an anim's, a clocked scene's); 0 when still. */
  loop = 0;
  /** Inside a scene with `loop: "hold"`: shorter placed anims hold frame 0 once their loop ends instead of wrapping. */
  hold = false;
  /** Building an anim (frame() items allowed). */
  inAnim = false;
  /** px to an art pixel (a scene's `pixel`, its `sizes`): mesh(), the 3D ops, meshSocket() and post() draw k times as big. */
  k = 1;
  /** The scene's ground (world.ground) at a column: stamp(name, x, "ground") stands there. */
  groundAt?: (x: number) => number;
  /** look3d()'s light and mats, for the 3D ops that don't say them. */
  look3d?: { light?: number[]; mats?: Record<string, unknown> };
  /** Composite below the current layer (absolute coords), for `below` masks. */
  below?: Img;
  /** In a layer: the pixels "_" cleared of its own, and those it fell on that only the layers below had. */
  erased?: { own: number; under: number };
  /** Seamless tiles: drawing (and reading) past these edges continues on the opposite side. */
  wrap?: { x: boolean; y: boolean };
  /** Where tilemap() records what it placed (the build collects them for a Tiled export). */
  maps?: TileLayer[];
  /** The layer this canvas paints, if any: names exported tile layers. */
  layerName?: string;
  /** Placements log shared by an asset's canvases (stamps, scatter picks, wire hangs). */
  log?: Placement[];
  /** Stamps placed so far in this asset (shared by its layers), for stamp(..., { at }). */
  placed?: Placed;
  /** A layer with sort: its stamps wait here and draw in order on flush(). */
  sorted?: { by: "y" | "z"; queue: { key: number; tie: number; seq: number; draw: () => void }[] };
  /** Called after each top-level (non-nested) op call; used for tracing. */
  onOp?: (name: string, args: unknown[]) => void;
  /** Skip carrying norm/emit/parts metadata when stamping onto declarative scenes during `pxl check` (`checksOnly && !where`). */
  skipMeta = false;
  /** Skip blitting stamped pixels onto the scene canvas for stamp-only declarative scenes during `pxl check` (`checksOnly && !where`): placements, lamps, boxes, relations and warnings stay intact. */
  skipPixels = false;
  /** Art-file location of the op item currently running (set by the builder). */
  loc?: string;
  /** The asset drawn on it and where it is defined: a warning from inside a function still says where. */
  owner?: { name: string; loc?: string };
  private clipPred?: Pred;
  private deformFn?: (x: number, y: number) => [number, number];
  /** Nesting depth of op calls (internal). */
  _depth = 0;
  private rev?: Map<Color, string>;

  constructor(img: Img, pal: Palette, res: Resolver, ox = 0, oy = 0, seed = 0) {
    this.img = img;
    this.pal = pal;
    this.res = res;
    this.ox = ox;
    this.oy = oy;
    this.seed = seed;
  }

  /**
   * Drawing a twin (`twin` on the asset it was made from): every x lands mirrored, so the items run as
   * written and come out facing the other way, and relight takes the light from where it really is.
   * Art functions read it for the few choices a mirror doesn't make by itself.
   */
  mirrored = false;

  /** Inside an anim: frame / frames, 0 (first frame) up to just below 1. */
  get phase(): number { return this.frame / this.frames; }

  get w(): number { return this.img.w; }
  get h(): number { return this.img.h; }
  /** What of this canvas shows on the picture, [x, y, w, h] in its own coordinates (a scene's camera moves it): to skip what is off it. */
  get view(): [number, number, number, number] { return [-this.ox, -this.oy, this.img.w, this.img.h]; }
  /** A scene's camera this frame, [x, y, w, h] in the world, the same in every layer whatever its parallax (--world: the frame's real one); none without a camera. */
  camera?: [number, number, number, number];
  /**
   * On a layer whose parallax goes by row (a floor in perspective): how far the row of this canvas at image
   * row r is cut from it, so what has a pivot is drawn sheared against the rows and goes by whole at its pivot's.
   */
  rowShift?: (r: number) => number;

  color(c: unknown): Resolved {
    return this.pal.resolve(c);
  }

  /** Write an already-resolved color (null = skip); true if it landed. */
  plot(x: number, y: number, c: Resolved): boolean {
    if (c === null) return false;
    x = Math.floor(x);
    y = Math.floor(y);
    if (this.deformFn) {
      const p = this.deformFn(x, y);
      if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
        throw new PxError(`deform: map(x, y) must return [x, y], got ${JSON.stringify(p)} at ${x}, ${y}`);
      x = Math.floor(p[0]);
      y = Math.floor(p[1]);
    }
    if (this.clipPred && !this.clipPred(x, y)) return false;
    const i = this.index(x, y);
    if (i < 0) return false;
    // "_" in a layer: what it cleared of its own, and what it fell on of the layers below (which it can't clear)
    if (c === TRANSPARENT && this.below) {
      const e = (this.erased ??= { own: 0, under: 0 });
      if (this.img.data[i] !== TRANSPARENT) e.own++;
      else if (this.below.data[i] !== TRANSPARENT) e.under++;
    }
    this.img.data[i] = c;
    clearVram(this.img);
    return true;
  }

  /** Image index of canvas (x, y), wrapping around wrapped edges; -1 when outside. */
  index(x: number, y: number): number {
    const { w, h } = this.img;
    let ix = this.ox + Math.floor(x), iy = this.oy + Math.floor(y);
    if (this.mirrored) ix = w - 1 - ix;
    if (this.wrap?.x) ix = ((ix % w) + w) % w;
    if (this.wrap?.y) iy = ((iy % h) + h) % h;
    return ix >= 0 && iy >= 0 && ix < w && iy < h ? iy * w + ix : -1;
  }

  /**
   * The rows (axis "y") or columns ("x") of [lo, hi) that can land on the image: all of them along an
   * edge that wraps, else only those inside. A shape far off the picture then costs nothing.
   */
  span(lo: number, hi: number, axis: "x" | "y"): [number, number] {
    if (this.wrap?.[axis] || this.deformFn) return [lo, hi];
    const o = axis === "x" ? this.ox : this.oy, n = axis === "x" ? this.img.w : this.img.h;
    return [Math.max(lo, -o), Math.min(hi, n - o)];
  }

  get(x: number, y: number): Color {
    const i = this.index(x, y);
    return i < 0 ? TRANSPARENT : this.img.data[i];
  }

  /** Palette key at (x, y): "." when transparent, "?" when not in the palette. */
  key(x: number, y: number): string {
    const c = this.get(x, y);
    if (c === TRANSPARENT) return ".";
    this.rev ??= this.pal.reverse();
    return this.rev.get(c) ?? "?";
  }

  /** Pixel is one of `keys` ("*" = any opaque, "." = transparent). */
  is(x: number, y: number, keys: string): boolean {
    if (keys === ".") return this.get(x, y) === TRANSPARENT;
    return this.colorTest(keys)(this.get(x, y));
  }

  /** Seeded random generator that follows this canvas's reseed offset. */
  rng(seed = 1): () => number {
    return rng(hash(seed, 0, this.seed));
  }

  /** Test for `on` masks: palette keys, "*" any opaque, "." (or "_") an empty pixel. */
  private colorTest(on: string): (c: Color) => boolean {
    if (on === "*") return (c) => c !== TRANSPARENT;
    const set = new Set<Color>();
    for (const k of colorList(on)) {
      const c = k === "." ? TRANSPARENT : this.color(k);
      if (c !== null) set.add(c);
    }
    return (c) => set.has(c);
  }

  /** Mask predicate over canvas coords; `below` reads the composite under this layer. */
  maskAt(on: string | undefined, below = false): Pred {
    if (on === undefined) return () => true;
    const test = this.colorTest(on);
    if (below) {
      const b = this.below;
      if (!b) return (x, y) => test(this.get(x, y));
      return (x, y) => {
        const own = this.get(x, y);
        return test(own !== TRANSPARENT ? own : b.get(this.ox + x, this.oy + y));
      };
    }
    return (x, y) => test(this.get(x, y));
  }

  /**
   * Run `fn` drawing onto a plate of its own, light the plate on its own (relight with `opts`, which
   * reads only the plate's pixels: its own edges take the rim light and the shade, as a plate of armor
   * or a mass of stone does, whatever is under it), then lay it down. Works anywhere, in a layer too.
   */
  plate(fn: () => void, opts: RelightOpts = {}): void {
    const under = this.img, sorted = this.sorted, plate = new Img(under.w, under.h);
    this.img = plate;
    this.sorted = undefined;                     // stamps inside are drawn now, to be lit with it
    try {
      fn();
      this.relight(undefined, opts);
    } finally {
      this.img = under;
      this.sorted = sorted;
    }
    if (plate.lamps?.length) (under.lamps ??= []).push(...plate.lamps);
    if (plate.orient?.text) this.lettered();
    under.blit(plate, 0, 0);
  }

  /**
   * Run `fn` drawing onto a sheet of its own, then lay it down moved by (dx, dy), which may fall
   * between pixels: what `stamp`'s `sub` does for an asset, for parts drawn in code (a body swaying
   * half a pixel at a time); `dir` the way it moves, as `sub`'s.
   */
  subpixel(dx: number, dy: number, fn: () => void, dir: [number, number] = [1, 1]): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new PxError(`subpixel(dx, dy, fn): dx and dy are numbers of px, got ${JSON.stringify([dx, dy])}`);
    const under = this.img, sorted = this.sorted, sheet = new Img(under.w, under.h);
    this.img = sheet;
    this.sorted = undefined;
    try { fn(); } finally { this.img = under; this.sorted = sorted; }
    if (sheet.orient?.text) this.lettered();
    this.subPut(sheet, dx - this.ox, dy - this.oy, dir);
  }

  /**
   * `fn` drawn in its turn among a sorted layer's stamps (or a `c.sort()`'s): at depth `z` (sort: "z")
   * or row `y` (sort: "y", with optional `z` tie-breaker: c.y(y, z, fn)), ties in call order; outside one, now. What it stamps is drawn as it is.
   */
  z(z: number, fn: (c: Canvas) => void): void { this.inTurn("z", z, fn); }
  y(y: number, zOrFn: number | ((c: Canvas) => void), maybeFn?: (c: Canvas) => void): void {
    if (typeof zOrFn === "number") this.inTurn("y", y, maybeFn!, zOrFn);
    else this.inTurn("y", y, zOrFn);
  }
  /** What `fn` stamps and hands to c.z() / c.y() drawn in that order when it is done: a sorted layer inside a function. */
  sort(by: "y" | "z", fn: () => void): void {
    if ((by !== "y" && by !== "z") || typeof fn !== "function") throw new PxError(`c.sort("y" or "z", () => { ... }): stamps and c.${by === "y" ? "y" : "z"}(key, fn) drawings in their order, got ${JSON.stringify(by)}`);
    const prev = this.sorted;
    this.sorted = { by, queue: [] };
    try { fn(); this.flush(); } finally { this.sorted = prev; }
  }
  private inTurn(by: "y" | "z", key: number, fn: (c: Canvas) => void, tie = 0): void {
    if (!Number.isFinite(key) || !Number.isFinite(tie) || typeof fn !== "function") throw new PxError(`c.${by}(${by === "z" ? "depth" : "row[, z]"}, (c) => { ... }), got ${JSON.stringify(key)}`);
    if (!this.sorted) return fn(this);
    if (this.sorted.by !== by) throw new PxError(`c.${by}() in a layer sorted by ${this.sorted.by}: give its ${this.sorted.by} with c.${this.sorted.by}()`);
    // drawn later, in order, under the clip of the call; what it stamps is drawn at once
    const clip = this.clipPred, q = this.sorted.queue;
    q.push({ key, tie, seq: q.length, draw: () => {
      const s = this.sorted, c = this.clipPred;
      this.sorted = undefined; this.clipPred = clip;
      try { fn(this); } finally { this.sorted = s; this.clipPred = c; }
    } });
  }

  /**
   * What `fn` paints, as a placement named `name` (`id`: which one, as a stamp's): describe lists it
   * and check reads it as a stamp, its lit side, its feet (`height` m) and its front (`facing`). It
   * paints as it would without a name; the
   * placement is what it changed (a pixel painted over in its own color doesn't count), kept only when
   * something reads placements (pxl check, describe).
   */
  as(name: string, fn: (c: Canvas) => void, o: { id?: string; height?: number; facing?: string } = {}): void {
    if (typeof name !== "string" || typeof fn !== "function" || !(o.id === undefined || typeof o.id === "string") || !(o.height === undefined || o.height > 0) || !(o.facing === undefined || FACING[o.facing]))
      throw new PxError(`c.as("name", (c) => { ... }, { id?: "which one", height?: m, facing?: "right" | "left" | "front" | "back" }), got ${JSON.stringify([name, o])}`);
    // only read where something reads placements (check, describe): drawing alone, it just draws
    const res = this.res as { checksOnly?: boolean; tracing?: boolean };
    if (!res.checksOnly && !res.tracing) return fn(this);
    const img = this.img, d = img.data, was = (asBefore[asDepth] ??= new Uint32Array(0)).length === d.length ? asBefore[asDepth] : (asBefore[asDepth] = new Uint32Array(d.length));
    was.set(d);
    asDepth++;
    try { fn(this); } finally { asDepth--; }
    // ponytail: a scan of the whole picture per call (~0.07 ms at 320x180); track what plot() touches if it adds up
    let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
    for (let i = 0; i < d.length; i++) if (d[i] !== was[i]) { const x = i % img.w, y = (i / img.w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    if (x1 < 0) return;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, out = new Img(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y0 + y) * img.w + x0 + x; if (d[i] !== was[i]) out.data[y * w + x] = d[i]; }
    if (o.height) out.meters = o.height;
    if (o.facing) out.orient = { f: [...FACING[o.facing]], u: [0, -1, 0], mirrored: false, text: false };
    this.log?.push({ name, x: x0, y: y0, w, h, layer: this.layerName, img: out, via: "as", ...(o.id ? { id: o.id } : {}), ...this.code() });
  }

  /** Run `fn` with drawing restricted to `region` (nests by intersection). */
  clip(region: Region, fn: (c: Canvas) => void): void {
    const prev = this.clipPred, p = regionPred(region);
    this.clipPred = prev ? (x, y) => prev(x, y) && p(x, y) : p;
    try { fn(this); } finally { this.clipPred = prev; }
  }

  /**
   * Run `fn` with every plotted pixel moved by `map(x, y) -> [x', y']` (lean a torso, squash/stretch,
   * shear or bob a sub-part without redrawing it). Nests (inner map runs first); `clip` tests the moved pixel.
   */
  deform(map: (x: number, y: number) => [number, number], fn: (c: Canvas) => void): void {
    if (typeof map !== "function" || typeof fn !== "function")
      throw new PxError("deform((x, y) => [x, y], (c) => { ... })");
    const prev = this.deformFn;
    this.deformFn = prev
      ? (x, y) => {
          const p = map(x, y);
          if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
            throw new PxError(`deform: map(x, y) must return [x, y], got ${JSON.stringify(p)} at ${x}, ${y}`);
          return prev(Math.floor(p[0]), Math.floor(p[1]));
        }
      : map;
    try { fn(this); } finally { this.deformFn = prev; }
  }

  // ---------------------------------------------------------------- shapes

  px(x: number, y: number, c: string): void {
    this.plot(x, y, this.color(c));
  }

  /** The line's gaps along the edge closed: a pixel or two of the edge between two of the line's (`keys`, "qw" or ["q", "#5e2c1a"]; default the colors it lines its edge with: lineColors) takes theirs. */
  closeLine(keys?: string | string[]): void {
    if (keys !== undefined && typeof keys !== "string" && !(Array.isArray(keys) && keys.every((k) => typeof k === "string"))) throw new PxError(`closeLine takes the line's keys ("qw", or ["q", "#5e2c1a"]), got ${JSON.stringify(keys)}`);
    const ink = keys === undefined ? lineColors(this.img) : new Set([...keys].map((k) => this.color(k)).filter((c): c is Color => typeof c === "number" && c !== TRANSPARENT));
    if (ink.size) for (const [x, y, c] of closeGaps(this.img, ink)) this.plot(x, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    const col = this.color(c);
    // only the rows and columns that can land on the image (a level's floor far from a scene's camera costs
    // nothing), stepping from x and y as ever, so a rect at a fraction lands on the same pixels
    const [ya, yb] = this.span(y, y + h, "y"), [xa, xb] = this.span(x, x + w, "x"), x0 = x + Math.max(0, Math.ceil(xa - x));
    for (let yy = y + Math.max(0, Math.ceil(ya - y)); yy < yb; yy++) for (let xx = x0; xx < xb; xx++) this.plot(xx, yy, col);
  }

  box(x: number, y: number, w: number, h: number, c: string): void {
    const col = this.color(c);
    for (let xx = x; xx < x + w; xx++) { this.plot(xx, y, col); this.plot(xx, y + h - 1, col); }
    for (let yy = y + 1; yy < y + h - 1; yy++) { this.plot(x, yy, col); this.plot(x + w - 1, yy, col); }
  }

  /** Bresenham line; width > 1 uses a round brush. */
  line(x0: number, y0: number, x1: number, y1: number, c: string, width = 1): void {
    const col = this.color(c);
    const brush: number[] = [];
    if (width > 1) {
      const f = width % 2 === 0 ? 0.5 : 0, r2 = (width / 2) ** 2;
      const lo = -Math.floor((width - 1) / 2), hi = Math.ceil((width - 1) / 2);
      for (let oy = lo; oy <= hi; oy++)
        for (let ox = lo; ox <= hi; ox++) if ((ox - f) ** 2 + (oy - f) ** 2 <= r2) brush.push(ox, oy);
    } else brush.push(0, 0);
    x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.floor(x1); y1 = Math.floor(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      for (let i = 0; i < brush.length; i += 2) this.plot(x0 + brush[i], y0 + brush[i + 1], col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /**
   * A smooth curve through the points (Catmull-Rom: it passes through every point, no control
   * points). 1px wide it is pixel-perfect: no doubled L-corners. `closed` loops back to the start.
   */
  curve(pts: number[], c: string, opts: { width?: number; closed?: boolean } = {}): void {
    if (!Array.isArray(pts) || pts.length < 4 || pts.length % 2) throw new PxError("curve needs [x0, y0, x1, y1, ...]: two points or more");
    const P: [number, number][] = [];
    for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
    const n = P.length, closed = !!opts.closed && n > 2;
    const at = (i: number) => P[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    const path: [number, number][] = [], add = (x: number, y: number) => addPerfect(path, x, y);
    for (let s = 0; s < (closed ? n : n - 1); s++) {
      const [p0, p1, p2, p3] = [at(s - 1), at(s), at(s + 1), at(s + 2)];
      const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 4));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, t2 = t * t, t3 = t2 * t;
        const f = (a: number, b: number, c2: number, d: number) =>
          0.5 * (2 * b + (c2 - a) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (3 * b - a - 3 * c2 + d) * t3);
        add(f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]));
      }
    }
    const width = opts.width ?? 1;
    if (width > 1) for (let i = 0; i < path.length; i++) { const a = path[i], b = path[Math.min(i + 1, path.length - 1)]; this.line(a[0], a[1], b[0], b[1], c, width); }
    else { const col = this.color(c); for (const [x, y] of path) this.plot(x, y, col); }
  }

  hline(x: number, y: number, len: number, c: string): void { this.rect(x, y, len, 1, c); }
  vline(x: number, y: number, len: number, c: string): void { this.rect(x, y, 1, len, c); }

  /** Ellipse centered at (cx, cy); `ring` draws only the 1px border. */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: string, ring = false): void {
    const col = this.color(c);
    const ax = rx + 0.5, ay = ry + 0.5;
    const inside = (x: number, y: number) => (x / ax) ** 2 + (y / ay) ** 2 <= 1;
    // only the offsets that can land on the image, still stepping from -r as ever
    const [ylo, yhi] = this.span(-Infinity, Infinity, "y"), [xlo, xhi] = this.span(-Infinity, Infinity, "x");
    const ys = -ry + Math.max(0, Math.floor(ylo - cy + ry) - 1), xs = -rx + Math.max(0, Math.floor(xlo - cx + rx) - 1);
    for (let y = ys; y <= ry && cy + y < yhi + 1; y++)
      for (let x = xs; x <= rx && cx + x < xhi + 1; x++)
        if (inside(x, y) && (!ring || !(inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1))))
          this.plot(cx + x, cy + y, col);
  }

  circ(cx: number, cy: number, r: number, c: string): void { this.ellipse(cx, cy, r, r, c); }
  ring(cx: number, cy: number, r: number, c: string): void { this.ellipse(cx, cy, r, r, c, true); }

  /**
   * Part of a ring around (cx, cy), from angle `from` to `to` (degrees, clockwise from pointing right;
   * the sweep goes from one to the other, either way round): 1 px wide, or down to radius `inner`
   * (0: a filled sector). `taper`: its width grows from nothing at `from` to `inner` at `to`, the way a
   * blade's smear thickens toward the blade.
   */
  arc(cx: number, cy: number, r: number, from: number, to: number, c: string, opts: { inner?: number; taper?: boolean } = {}): void {
    const col = this.color(c), sweep = to - from, inner = opts.inner ?? r - 1;
    if (!sweep) return;
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d >= r + 0.5) continue;
        const a = (Math.atan2(y - cy, x - cx) * 180) / Math.PI, t = ((((a - from) * Math.sign(sweep)) % 360) + 360) % 360 / Math.abs(sweep);
        if (t > 1) continue;
        const ri = opts.taper ? r - (r - inner) * t : inner;
        if (ri > 0 && d < ri + 0.5) continue;
        this.plot(x, y, col);
      }
  }

  /** Filled polygon [x0,y0, x1,y1, ...] with vertices on pixel corners. */
  poly(pts: number[], c: string): void {
    if (!Array.isArray(pts) || pts.length < 6 || pts.length % 2) throw new PxError("poly needs [x0,y0, x1,y1, x2,y2, ...]");
    this.polyColor(pts, this.color(c));
  }

  /** Filled organic shape: closed smooth Catmull-Rom curve through [x0,y0, ...]; repeat a vertex for a sharp corner. */
  blob(pts: number[], c: string): void {
    if (!Array.isArray(pts) || pts.length < 6 || pts.length % 2) throw new PxError("blob needs [x0,y0, x1,y1, x2,y2, ...] (at least 3 points)");
    const P: [number, number][] = [];
    for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
    const n = P.length, at = (i: number) => P[(i + n) % n];
    const flat: number[] = [];
    for (let s = 0; s < n; s++) {
      const [p0, p1, p2, p3] = [at(s - 1), at(s), at(s + 1), at(s + 2)];
      const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 3));
      for (let k = 0; k < steps; k++) {
        const t = k / steps, t2 = t * t, t3 = t2 * t;
        const f = (a: number, b: number, c2: number, d: number) =>
          0.5 * (2 * b + (c2 - a) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (3 * b - a - 3 * c2 + d) * t3);
        flat.push(f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]));
      }
    }
    this.polyColor(flat, this.color(c));
  }

  /**
   * 2:1 isometric block in tile units: x runs lower-right, y lower-left, z up; w x d x h tiles;
   * `c` is the top face color, left/right auto-step 1 and 2 shades darker along its ramp unless overridden.
   */
  isobox(x: number, y: number, z: number, w: number, d: number, h: number, c: string, opts: IsoOpts = {}): void {
    const s = opts.size ?? 16, [ox, oy] = opts.at ?? [0, 0];
    if (!(s > 0)) throw new PxError(`isobox size must be > 0, got ${s}`);
    const P = (X: number, Y: number, Z: number) => [ox + ((X - Y) * s) / 2, oy + ((X + Y) * s) / 4 - (Z * s) / 2];
    const top = this.color(c);
    const darker = (steps: number): Resolved => {
      let col = top;
      try {
        const m = this.pal.stepMap(-1);
        for (let i = 0; i < steps; i++) col = col === null ? null : m.get(col) ?? col;
      } catch {
        return top;
      }
      return col;
    };
    const left = opts.left !== undefined ? this.color(opts.left) : darker(1);
    const right = opts.right !== undefined ? this.color(opts.right) : darker(2);
    const topC = opts.top !== undefined ? this.color(opts.top) : top;
    const face = (pts: number[][], col: Resolved) => { if (col !== null) this.polyColor(pts.flat(), col); };
    if (h > 0) {
      face([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], left);
      face([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], right);
    }
    face([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], topC);
  }

  private polyColor(pts: number[], col: Resolved): void {
    if (col === null) return;
    const b = polyBounds(pts), n = pts.length / 2;
    const [y0, y1] = this.span(Math.floor(b.y0), Math.ceil(b.y1), "y"), [x0, x1] = this.span(Math.floor(b.x0), Math.ceil(b.x1), "x");
    const at: number[] = [];
    for (let y = y0; y < y1; y++) {
      const yc = y + 0.5;
      at.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = pts[2 * i], yi = pts[2 * i + 1], xj = pts[2 * j], yj = pts[2 * j + 1];
        if (yi > yc !== yj > yc) at.push(((xj - xi) * (yc - yi)) / (yj - yi) + xi);
      }
      if (!at.length) continue;
      at.sort((p, q) => p - q);
      let k = 0;
      for (let x = x0; x < x1; x++) {
        while (k < at.length && at[k] <= x + 0.5) k++;
        if ((at.length - k) % 2) this.plot(x, y, col);
      }
    }
  }

  /** 4-connected flood fill of the region containing (x, y). */
  fill(x: number, y: number, c: string): void {
    const col = this.color(c);
    if (col === null) return;
    const img = this.img;
    const start = this.index(x, y);
    if (start < 0) return;
    const target = img.data[start];
    if (target === col) return;
    const seen = new Uint8Array(img.w * img.h);
    const stack = [Math.floor(x), Math.floor(y)];
    while (stack.length) {
      const py = stack.pop()!, px = stack.pop()!;
      const i = this.index(px, py);
      if (i < 0 || seen[i] || img.data[i] !== target) continue;
      seen[i] = 1;
      this.plot(px, py, col);
      stack.push(px + 1, py, px - 1, py, px, py + 1, px, py - 1);
    }
  }

  // ---------------------------------------------------------------- texture

  /** Ordered dither: c2 covers `density` of the area, c1 the rest. */
  dither(x: number, y: number, w: number, h: number, c1: string, c2: string, density = 0.5): void {
    const a = this.color(c1), b = this.color(c2);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) this.plot(xx, yy, bayer(xx, yy) < density ? b : a);
  }

  /** Banded gradient through colors with dithered seams. dir "v" (default) or "h"; soft 0..1. */
  grad(x: number, y: number, w: number, h: number, colors: string | string[], dir: "v" | "h" | "r" = "v", soft = 0.5, seam: "dither" | "lines" = "dither"): void {
    if (typeof dir === "string" && dir.startsWith("#"))
      throw new PxError(`grad: pass multiple "#hex" colors as an array: grad(x, y, w, h, [${JSON.stringify(colors)}, ${JSON.stringify(dir)}], dir?), not separate arguments`);
    const cols = colorList(colors).map((c) => this.color(c));
    const n = cols.length;
    if (!n) throw new PxError("grad needs at least one color");
    if (dir !== "v" && dir !== "h" && dir !== "r") throw new PxError(`grad direction must be "v", "h" or "r" (radial), got ${JSON.stringify(dir)}`);
    if (seam !== "dither" && seam !== "lines") throw new PxError(`grad's seam must be "dither" or "lines", got ${JSON.stringify(seam)}`);
    // "lines": the next band's tone comes in by whole rows (columns for "h"), farther apart, then
    // closer (SLYNYRD's skies): a 1D ordered threshold along the gradient instead of the 2D checker
    const LINES = [0, 0.5, 0.25, 0.75];
    const len = dir === "h" ? w : h;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        // Radial: 0 at the center, 1 on the ellipse that fits the box (and past it, in the corners).
        const f = dir === "r"
          ? Math.min(1, Math.hypot((xx + 0.5 - w / 2) / (w / 2), (yy + 0.5 - h / 2) / (h / 2))) * (n - 1)
          : len > 1 ? ((dir === "h" ? xx : yy) / (len - 1)) * (n - 1) : 0;
        const i = Math.floor(f);
        let col: Resolved;
        if (i >= n - 1) col = cols[n - 1];
        else {
          let t = f - i;
          t = soft > 0 ? (t - 0.5) / soft + 0.5 : t >= 0.5 ? 1 : 0;
          const th = seam === "lines" && dir !== "r" ? LINES[((dir === "h" ? x + xx : y + yy) % 4 + 4) % 4] : bayer(x + xx, y + yy);
          col = th < t ? cols[i + 1] : cols[i];
        }
        this.plot(x + xx, y + yy, col);
      }
  }

  /** Deterministic scatter of colors over `density` of the area; `on` limits it to those keys. */
  noise(x: number, y: number, w: number, h: number, colors: string | string[], density = 0.1, seed = 1, on?: string): void {
    const cols = colorList(colors).map((c) => this.color(c));
    const ok = this.maskAt(on);
    if (on !== undefined && !anyIn(ok, x, y, w, h))
      throw new PxError(`'on: ${on}' matched nothing in [${x}, ${y}, ${w}, ${h}]; a layer starts empty, so put the noise in the layer that drew those colors`);
    const r = this.rng(seed);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++)
        if (r() < density) {
          const pick = cols[Math.floor(r() * cols.length)];
          if (ok(xx, yy)) this.plot(xx, yy, pick);
        }
  }

  /** Apply a color map inside a region `steps` times; density < 1 (or `(x, y) => k`) dithers it. */
  remap(map: Map<Color, Color>, where?: Region, steps = 1, density: number | ((x: number, y: number) => number) = 1): void {
    const ok = regionPred(where), dyn = typeof density === "function" ? density : undefined, dConst: number = dyn ? 1 : (density as number);
    for (let y = -this.oy; y < this.img.h - this.oy; y++)
      for (let x = -this.ox; x < this.img.w - this.ox; x++) {
        if (!ok(x, y)) continue;
        const d = dyn ? dyn(x, y) : dConst;
        if (d <= 0 || (d < 1 && bayer(x, y) >= d)) continue;
        const was = this.get(x, y);
        let c = was;
        for (let i = 0; i < steps; i++) c = map.get(c) ?? c;
        // (what it leaves as it was isn't drawn: a layer's clear isn't an erase)
        if (c !== was) this.plot(x, y, c);
      }
  }

  /** Recolor { m: "M" } inside a region; "*" takes every other opaque color ({ "*": "w" }: hit flash). */
  recolor(map: Record<string, string>, where?: Region, density: number | ((x: number, y: number) => number) = 1): void {
    const { "*": any, ...rest } = map;
    const m = this.swapMap(rest);
    followInk(m);
    if (any !== undefined) {
      const to = this.color(any);
      if (to !== null) for (const c of new Set(this.img.data)) if (c !== TRANSPARENT && !m.has(c)) m.set(c, to);
    }
    this.remap(m, where, 1, density);
  }

  /** Cel-style 2D form shading along ramps on opaque pixels matching `on` / `where` (and active clip). */
  form(opts: FormOpts = {}): void {
    const ok = regionPred(opts.where), keys = this.maskAt(opts.on);
    const { w, h, data } = this.img;
    const mask = new Uint8Array(w * h);
    let any = false;
    for (let y = -this.oy; y < h - this.oy; y++) {
      for (let x = -this.ox; x < w - this.ox; x++) {
        if (!ok(x, y) || !keys(x, y)) continue;
        if (this.clipPred && !this.clipPred(x, y)) continue;
        const i = this.index(x, y);
        if (i >= 0 && data[i] !== TRANSPARENT) { mask[i] = 1; any = true; }
      }
    }
    if (!any) return;
    applyForm(this.img, mask, this.pal, opts);
    clearVram(this.img);
  }

  /** Step colors darker along the palette ramps inside a region. */
  shade(where?: Region, steps = 1, density: number | ((x: number, y: number) => number) = 1): void {
    this.clashes(-1, where);
    this.remap(this.pal.stepMap(-1), where, steps, density);
  }

  /** Step colors lighter along the palette ramps inside a region. */
  light(where?: Region, steps = 1, density: number | ((x: number, y: number) => number) = 1): void {
    this.clashes(1, where);
    this.remap(this.pal.stepMap(1), where, steps, density);
  }

  /**
   * Gradient map onto a ramp (Pixelorama's Gradient Map, kept in the palette): the distinct colors
   * in the region, dark to light by luminance, take the ramp's keys in that order, spread from its
   * darkest to its lightest. Tones never merge while there are no more colors than keys (snapping
   * each color to its nearest key can merge two). `hue: [from, to]` (degrees) takes only colors of
   * that hue, so the greens and the browns of an import can go to their own ramps.
   */
  rampmap(ramp: string | string[], opts: { where?: Region; hue?: [number, number] } = {}): void {
    const keys = [...(Array.isArray(ramp) ? ramp.join("") : ramp)].map((k) => {
      const c = this.color(k);
      if (c === null || c === TRANSPARENT) throw new PxError(`rampmap: '${k}' is not a visible color`);
      return c;
    });
    if (!keys.length) throw new PxError('rampmap needs a ramp of keys, dark to light: rampmap("DHGglL")');
    const hue = opts.hue;
    if (hue !== undefined && !(Array.isArray(hue) && hue.length === 2 && hue.every(Number.isFinite)))
      throw new PxError(`rampmap: hue must be [from, to] in degrees, got ${JSON.stringify(hue)}`);
    const ok = regionPred(opts.where), found = new Set<Color>();
    for (let y = -this.oy; y < this.img.h - this.oy; y++)
      for (let x = -this.ox; x < this.img.w - this.ox; x++) {
        const c = this.get(x, y);
        if (c !== TRANSPARENT && ok(x, y) && (!hue || inHue(c, hue))) found.add(c);
      }
    const cols = [...found].sort((a, b) => luma(a) - luma(b)), k = cols.length, n = keys.length;
    const map = new Map<Color, Color>();
    cols.forEach((c, i) => map.set(c, keys[k === 1 ? Math.floor((n - 1) / 2) : k <= n ? Math.round((i * (n - 1)) / (k - 1)) : Math.floor((i * n) / k)]));
    this.remap(map, opts.where);
  }

  /**
   * A foliage brush in screen px (the library lab's 128 px leaves): hand-drawn tufts of steps along
   * `ramp` (+ a tone lighter, = as it is, - darker, . nothing), each pixel stepped from the tone already
   * there, so the tufts keep the light and shadow drawn under them (a surface()'s). Laid in rows from the
   * top, about `step` [across, down] px apart, the lower over the upper like shingles; none where the
   * tone is the ramp's darkest (the crown's holes stay calm) or off the ramp; past its edge a tuft's top
   * half steps from the tone at its middle, so the silhouette breaks into leaf tips. The tufts (five leaf
   * clumps by default, 6 to 13 px wide) are picked at random; `vary` 0..1: how far each gap and place
   * strays from the even rows, and the tufts flipped (0: even rows).
   */
  foliage(ramp: string | string[], opts: { tufts?: string[]; step?: number[]; vary?: number; seed?: number; where?: Region } = {}): void {
    const keys = [...(Array.isArray(ramp) ? ramp.join("") : ramp)], cols = keys.map((k) => this.color(k));
    if (keys.length < 2 || cols.some((c) => c === null || c === TRANSPARENT)) throw new PxError(`foliage: ramp is two or more keys dark to light ("12345"), got ${JSON.stringify(ramp)}`);
    const { step = [7, 4], vary = 0.5, seed = 1 } = opts;
    if (!(Array.isArray(step) && step.length === 2 && step.every((v) => v >= 1)) || !(vary >= 0 && vary <= 1)) throw new PxError(`foliage: step is [across, down] px apart (1 up), vary 0..1, got ${JSON.stringify({ step, vary })}`);
    // each tuft: its cells [dx, dy, step] round its anchor (the middle of its width, its upper middle)
    if (!(opts.tufts === undefined || (Array.isArray(opts.tufts) && opts.tufts.length && opts.tufts.every((g) => typeof g === "string")))) throw new PxError("foliage: tufts is a list of grids of + = - .");
    const tufts = (opts.tufts ?? TUFTS).map((g) => {
      const rows = gridRows(g), cells: number[][] = [];
      rows.forEach((row, y) => [...row].forEach((ch, x) => { const v = { "+": 1, "=": 0, "-": -1 }[ch]; if (v !== undefined) cells.push([x - (row.length >> 1), y - ((rows.length - 1) >> 1), v]); else if (ch !== ".") throw new PxError(`foliage: a tuft is drawn in + (a tone up), = (as it is), - (down) and . (nothing), got '${ch}'`); }));
      return cells;
    });
    const at = new Map(cols.map((c, i) => [c as Color, i])), ok = regionPred(opts.where), W = this.img.w, H = this.img.h, x0 = -this.ox, y0 = -this.oy;
    // the tones under it, read once: every tuft steps from what was drawn, not from the tufts before it
    const under = new Int8Array(W * H).fill(-1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ok(x + x0, y + y0)) under[y * W + x] = at.get(this.get(x + x0, y + y0)) ?? -1;
    const tone = (x: number, y: number) => (x < x0 || y < y0 || x >= x0 + W || y >= y0 + H ? -1 : under[(y - y0) * W + x - x0]);
    const r = this.rng(seed), off = () => (r() * 2 - 1) * vary, n = tufts.length;
    for (let y = y0, row = 0; y < y0 + H; y += Math.max(1, Math.round(step[1] * (1 + 0.5 * off()))), row++)
      for (let x = x0 + (row % 2 ? step[0] >> 1 : 0); x < x0 + W; x += Math.max(2, Math.round(step[0] * (1 + off())))) {
        const tx = x + Math.round(off() * step[0] * 0.5), ty = y + Math.round(off() * step[1] * 0.5), mid = tone(tx, ty);
        const cells = tufts[Math.floor(r() * n)], flip = vary > 0 && r() < 0.5;
        if (mid < 1) continue;
        for (const [dx, dy, s] of cells) {
          const px = tx + (flip ? -dx : dx), py = ty + dy, u = tone(px, py), base = u >= 0 ? u : dy <= 0 && s >= 0 ? mid : -1;
          if (base >= 0) this.plot(px, py, cols[Math.max(0, Math.min(keys.length - 1, base + s))]!);
        }
      }
  }

  /**
   * Flat ground seen in perspective: fn(x, z) gives the color of the ground point seen through each
   * pixel under the horizon ("." or nothing leaves it). `view` is a perspective() or its { horizon,
   * eye, fov | focal, vp, yaw, pitch }; the width defaults to this canvas's. Stripes in x recede into the
   * vanishing point, stripes in z space out toward us; turned (yaw), each set meets at its own point.
   */
  /**
   * Land with relief seen in perspective: height(x, z) is the ground's height in meters (the eye stands
   * `eye` m above height 0, at x 0, z 0); fn(x, z, u, t, col, row) gives the color of the point a pixel
   * sees (u its height, t how far along the ray). Each column is marched from the bottom up, each row
   * starting where the one below landed: seen without roll, land higher up the picture is never nearer.
   * A pixel that sees no land within `far` is sky: opts.sky(col, row) colors it, or it's left. Below the
   * horizon, one that runs out of distance takes the land at `far`. opts: far (m, 10000), top (the
   * land's highest point: a ray rising above it is sky), bound(x, z) and margin (a cheap height the land
   * is never more than `margin` m above: the march steps by it and asks height() only near the land).
   */
  terrain(view: Partial<View>, height: (x: number, z: number) => number, fn: (x: number, z: number, u: number, t: number, col: number, row: number) => string | null | undefined,
    opts: { far?: number; top?: number; bound?: (x: number, z: number) => number; margin?: number; sky?: (col: number, row: number) => string | null | undefined } = {}): void {
    const P = perspective({ ...view, w: view.w ?? this.img.w } as View), far = opts.far ?? 10000, top = opts.top ?? Infinity, margin = opts.margin ?? 0, eye = P.eye;
    // the march goes straight; on a bending way, the land is asked for where the bend puts that point
    const bent = <A extends unknown[]>(g: (x: number, z: number, ...a: A) => any) => (P.bend ? (x: number, z: number, ...a: A) => g(x - side(P.bend, P.bendFrom, z), z, ...a) : g);
    height = bent(height); fn = bent(fn);
    const bound = opts.bound ? bent(opts.bound) : height;
    const put = (col: number, row: number, k: string | null | undefined) => { if (k && k !== ".") this.px(col, row, k); };
    const march = (col: number, row: number, t0: number): number | null => {
      const [dx, dz, du] = P.ray(col, row);
      let t = t0, prev = t0;
      for (let i = 0; i < 4000 && t < far; i++) {
        const x = dx * t, z = dz * t, u = eye + du * t;
        if (du > 0 && u > top + 10) return null;
        let d = u - bound(x, z) - margin;
        if (d < 0) d = u - height(x, z);
        if (d < 0) {
          // between the last step and this one: halve in on the surface
          let lo = prev, hi = t;
          for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (eye + du * m < height(dx * m, dz * m)) hi = m; else lo = m; }
          return hi;
        }
        prev = t;
        // far off, a step needn't be finer than what a pixel covers there
        t += Math.min(t * 0.03, Math.max(d * 0.6, t * 0.007, 0.05));
      }
      return null;
    };
    for (let col = -this.ox; col < this.img.w - this.ox; col++) {
      let t0 = 0.5, open = false;
      for (let row = this.img.h - this.oy - 1; row >= -this.oy; row--) {
        const t = open ? null : march(col, row, t0), [dx, dz, du] = P.ray(col, row);
        if (t !== null) { t0 = t * 0.98; put(col, row, fn(dx * t, dz * t, eye + du * t, t, col, row)); }
        else if (row + 0.5 > P.horizon) put(col, row, fn(dx * far, dz * far, eye + du * far, far, col, row));
        else { open = true; if (opts.sky) put(col, row, opts.sky(col, row)); }
      }
    }
  }

  /**
   * A tapered capsule painted round, in px: from (x0, y0), r0 px thick either side, to (x1, y1), r1.
   * Every pixel is shaded by where it sits across it toward the light (from where `light` points,
   * default the upper left): `ramp` dark to light, its last key only along the lit edge (`rim`,
   * default on). Limbs, logs, pipes, a snake.
   */
  capsule(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, ramp: string, opts: { light?: [number, number]; rim?: boolean } = {}): void {
    const keys = [...ramp], n = keys.length, rim = opts.rim !== false && n > 1, [lx, ly] = opts.light ?? [-0.5, -1], ll = Math.hypot(lx, ly) || 1;
    const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, m = Math.max(r0, r1) + 1;
    for (let y = Math.floor(Math.min(y0, y1) - m); y <= Math.ceil(Math.max(y0, y1) + m); y++)
      for (let x = Math.floor(Math.min(x0, x1) - m); x <= Math.ceil(Math.max(x0, x1) + m); x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2)), R = r0 + (r1 - r0) * t, ox = px - dx * t, oy = py - dy * t;
        if (Math.hypot(ox, oy) > R + 0.2) continue;
        // -1 on the side away from the light, 1 on the side toward it
        const lit = (ox * lx + oy * ly) / ll / Math.max(0.6, R);
        const k = rim && lit > 0.78 ? n - 1 : Math.max(0, Math.min(rim ? n - 2 : n - 1, Math.floor(((lit + 1) / (rim ? 1.78 : 2)) * (rim ? n - 1 : n))));
        this.px(x, y, keys[k]);
      }
  }

  /**
   * Flames rising from (x, y), about `size` px tall.
   * - `style: "tongues"` (default): separate flickering tongues leaning with `wind` (default 0.55), cycling every `period` frames (default 6).
   * - `style: "plume"`: organic seamless-looping fluid fire via cylindrical 3D fBm (`fbmLoop`), with solid heated core, curling body and rising wisps.
   * `keys` runs from hottest core (`keys[0]`) to coolest outer tip/rim (`keys[keys.length - 1]`).
   */
  flame(x: number, y: number, size: number, keys: string, opts: {
    wind?: number; period?: number; seed?: number; frame?: number;
    style?: "tongues" | "plume"; phase?: number; cycles?: number; curl?: number; wide?: number;
  } = {}): void {
    const style = opts.style ?? "tongues";
    if (style !== "tongues" && style !== "plume") throw new PxError(`flame: style is "tongues" or "plume", got ${JSON.stringify(opts.style)}`);
    const k = [...keys];
    if (!k.length) return;
    if (style === "plume") {
      const seed = opts.seed ?? 1, wind = opts.wind ?? 0.25, cycles = opts.cycles ?? 2, curl = opts.curl ?? 0.35, wide = opts.wide ?? 0.42;
      const phase = opts.phase ?? (this.frames > 1 ? this.phase : (opts.frame ?? this.frame) / (opts.period ?? 6));
      if (!(size > 0) || !Number.isFinite(wind) || !Number.isFinite(cycles) || !(curl >= 0) || !(wide > 0))
        throw new PxError(`flame (plume): size > 0, wide > 0, curl >= 0, got ${JSON.stringify(opts)}`);
      const halfW = Math.ceil(size * (wide + Math.abs(wind) + curl) + 2);
      const topH = Math.ceil(size * 1.15) + 1, botH = Math.ceil(size * 0.16) + 1;
      const [x0, x1] = this.span(Math.floor(x) - halfW, Math.ceil(x) + halfW + 1, "x");
      const [y0, y1] = this.span(Math.floor(y) - topH, Math.ceil(y) + botH + 1, "y");
      const warpScale = Math.max(3, size * 0.36), warpPeriod = Math.max(8, size * 1.1);
      const bodyScale = Math.max(2.5, size * 0.28), bodyPeriod = Math.max(8, size * 0.95);
      for (let py = y0; py < y1; py++) {
        const h = (y - py) / size;
        if (h < -0.15 || h > 1.15) continue;
        const hp = Math.max(0, h);
        const lean = hp ** 1.4 * size * wind;
        const baseCap = h < 0 ? Math.sqrt(Math.max(0, 1 - (h / 0.15) ** 2)) : 1;
        const widthAtH = Math.max(0.08, (1 - hp * 0.88) * baseCap);
        const curlAmt = size * curl * hp ** 0.85;
        const turbGain = 0.55 + 0.65 * hp;
        for (let px = x0; px < x1; px++) {
          const flowX = px - x - lean;
          const warp = curl > 0 ? (fbmLoop(flowX, py, phase, { scale: warpScale, period: warpPeriod, cycles, seed: seed + 17, octaves: 2 }) - 0.5) * 2 * curlAmt : 0;
          const nx = (flowX + warp) / (size * wide);
          const radial = Math.hypot(nx / widthAtH, h < 0 ? -h / 0.15 : 0);
          if (radial > 1.55) continue;
          const n = fbmLoop(flowX + warp * 0.5, py, phase, { scale: bodyScale, period: bodyPeriod, cycles, seed, octaves: 3 });
          const T = (1 - hp * 0.72) - radial * radial * 0.76 + (n - 0.36) * turbGain;
          if (T <= 0.16) continue;
          const u = Math.max(0, Math.min(0.9999, (T - 0.16) / 0.84));
          this.px(px, py, k[Math.floor((1 - u) * k.length)]);
        }
      }
      return;
    }
    const core = k.length > 1 ? k.slice(0, -1) : k, edge = k[k.length - 1], m = core.length;
    const r = rng(opts.seed ?? 1), n = Math.max(1, Math.round(size * 0.5)), wind = opts.wind ?? 0.55, frame = opts.frame ?? this.frame, period = opts.period ?? 6;
    for (let i = 0; i < n; i++) {
      const ph = (frame / period + r()) % 1, h = size * (0.7 + 0.6 * Math.sin((ph + i * 0.3) * Math.PI * 2) ** 2) * (0.6 + r() * 0.6);
      const x0 = x + (r() - 0.5) * size * 0.8, w = Math.max(1, size * 0.22);
      for (let j = 0; j < h; j++) {
        const f = j / h, cx = Math.round(x0 + f * f * h * wind + Math.sin(f * 4 + ph * 6.28) * 0.6), cy = Math.round(y - j), ww = Math.max(0, Math.round(w * (1 - f)));
        const key = core[Math.min(m - 1, Math.floor(f * m))];
        for (let d = -ww; d <= ww; d++) this.px(cx + d, cy, Math.abs(d) === ww && ww > 0 ? (f < 0.5 ? core[Math.min(2, m - 1)] : edge) : key);
      }
    }
  }

  /**
   * A strip that wraps (a sprite with `wrap: "x"`) going by: placed at its offset for the frame, and
   * again a strip-width on until the canvas is covered; `per` px a loop, leftward (negative: right).
   * `per` is a whole number of the strip's widths, so the last frame runs into the first. A parallax
   * plane in one call. `axis: "y"`: a strip that wraps in y going down (negative: up), `y` then the
   * column it stands at (a shooter's backdrop scrolling under the player).
   */
  scroll(name: string, y: number, per: number, opts: { x?: number; y?: number; frame?: number; axis?: "x" | "y" } = {}): void {
    if (opts.axis === "y") return this.scrollY(name, y, per, opts);
    const w = this.size(name).w, f = opts.frame ?? this.frame;
    if (!w) return;
    if (this.frames > 1 && per % w !== 0) throw new PxError(`scroll: '${name}' is ${w} px wide, so per (${per}) must be a whole number of ${w}s for the loop to close (e.g. ${w * Math.max(1, Math.round(Math.abs(per) / w))})`);
    // a plane that goes 1.67 px a frame steps 2, 2, 1 and judders: whole px a frame, or 1 px every k frames
    const v = Math.abs(per) / this.frames;
    if (this.frames > 1 && v > 0 && !Number.isInteger(v) && !Number.isInteger(1 / v)) {
      const n = Math.max(1, Math.round(v)), even = n * this.frames;
      // the strip width nearest this one that divides the even per
      let fit = 1;
      for (let d = 1; d <= even; d++) if (even % d === 0 && Math.abs(d - w) < Math.abs(fit - w)) fit = d;
      const steps = v > 1 ? `steps of ${Math.floor(v)} and ${Math.ceil(v)} px` : `1 px every ${Math.floor(1 / v)} or ${Math.ceil(1 / v)} frames`;
      this.res.warn?.(`scroll: '${name}' goes ${+v.toFixed(2)} px a frame (${per} over ${this.frames} frames), in ${steps} by turns, and judders; a plane goes a whole number of px a frame, or 1 px every so many frames: per = ${n} × ${this.frames} = ${even}${even % w ? `, with the strip ${fit} px wide (its width has to divide per)` : ""}`, this.loc);
    }
    let x = (opts.x ?? 0) - ((((Math.floor((f * per) / this.frames)) % w) + w) % w);
    while (x > -this.ox) x -= w;
    for (; x < this.img.w - this.ox; x += w) this.stamp(name, x, y);
  }

  /** How far something going `per` px a loop has moved at this frame, in whole px (floored), as scroll() moves a plane. */
  moved(per: number): number {
    return Math.floor((this.frame * per) / this.frames);
  }

  /**
   * Where something crossing in a loop is at this frame: from `x0`, `per` a loop (default `span`: once
   * across; negative, leftward), wrapped into the strip `span` wide from `from` (default 0), so it leaves
   * on one side and comes back on the other; whole px a frame unless `whole: false` (meters, or 1.5 px a frame).
   */
  cross(x0: number, opts: { per?: number; span: number; from?: number; whole?: boolean }): number {
    const { span, per = span, from = 0, whole = true } = opts ?? {};
    if (!(span > 0) || !Number.isFinite(x0) || per % span !== 0)
      throw new PxError(`cross(x0, { span, per, from }): span the strip's width (above 0) and per a whole number of spans, so the loop closes (got ${JSON.stringify({ x0, span, per })})`);
    const r = (x0 + (whole ? this.moved(per) : (this.frame * per) / this.frames)) % span;
    return from + (r < 0 ? r + span : r);
  }

  /** scroll() down the picture: the strip a whole number of its heights a loop, `x` its column. */
  private scrollY(name: string, x: number, per: number, opts: { y?: number; frame?: number }): void {
    const h = this.size(name).h, f = opts.frame ?? this.frame;
    if (!h) return;
    if (this.frames > 1 && per % h !== 0) throw new PxError(`scroll: '${name}' is ${h} px tall, so per (${per}) must be a whole number of ${h}s for the loop to close (e.g. ${h * Math.max(1, Math.round(Math.abs(per) / h))})`);
    const v = Math.abs(per) / this.frames;
    if (this.frames > 1 && v > 0 && !Number.isInteger(v) && !Number.isInteger(1 / v))
      this.res.warn?.(`scroll: '${name}' goes ${+v.toFixed(2)} px a frame (${per} over ${this.frames} frames) and judders; a plane goes a whole number of px a frame, or 1 px every so many frames: per = ${Math.max(1, Math.round(v))} × ${this.frames}, the strip's height dividing it`, this.loc);
    let y = (opts.y ?? 0) + ((((Math.floor((f * per) / this.frames)) % h) + h) % h);
    while (y > -this.oy) y -= h;
    for (; y < this.img.h - this.oy; y += h) this.stamp(name, x, y);
  }

  /**
   * A lane of cumulus drifting across in a loop that closes: clouds `gap` px apart, each moving one
   * slot along over the loop (rightward; a negative `gap`, leftward) while it turns into the next slot's
   * cloud. `n` designs from `seed`, `w`
   * across and `h` tall, `sizes` scaling each; a slot in `empty` holds none, so a cloud forms out of
   * nothing or thins away there. Cut flat at the base on row `y`. `keys`: the lit top, the gray low
   * down and on the shaded right, the base.
   */
  clouds(opts: { y: number; gap: number; w: number; h: number; n?: number; seed?: number; keys?: string; x?: number; empty?: number[]; sizes?: number[]; frame?: number }): void {
    if (!opts || [opts.y, opts.gap, opts.w, opts.h].some((v) => typeof v !== "number")) throw new PxError("clouds({ y, gap, w, h, n?, seed?, keys?, x?, empty?, sizes? }): the base row, the px between clouds, a cloud's width and height");
    const { y, gap, w, h, n = 4, seed = 1, keys = "Wwv", x = 0 } = opts, [top, mid, base] = [...keys];
    const t = opts.frame === undefined ? this.phase : (((opts.frame % this.frames) + this.frames) % this.frames) / this.frames;
    const designs = Array.from({ length: n }, (_, i) => {
      const r = rng(seed * 31 + i), s = opts.sizes?.[i] ?? 1, none = opts.empty?.includes(i);
      return Array.from({ length: 7 }, () => [(r() - 0.5) * w * s * 0.85, -r() * h * s * 0.45, none ? 0 : h * s * (0.32 + r() * 0.3)]);
    });
    const at = (j: number) => designs[((j % n) + n) % n], right = this.img.w - this.ox, g = Math.abs(gap) || 1;
    // every slot whose cloud can reach the canvas over the loop, rightward from j = -2 as ever
    const [j0, j1] = gap > 0 ? [-2, Math.ceil((right + w - x) / g) + 1] : [Math.floor((x - right - w) / g) - 1, Math.ceil((x + w + this.ox) / g) + 1];
    for (let j = j0; j < j1; j++) {
      const a = at(j), b = at(j + 1);
      // the puffs of one cumulus, cut flat at the base: lit on top, gray low down and on the right
      const cx = x + (j + t) * gap, px = new Map<number, [number, number]>();
      for (let k = 0; k < a.length; k++) {
        const [dx, dy, r] = a[k].map((v, m) => v + (b[k][m] - v) * t);
        if (r < 0.6) continue;
        for (let yy = Math.floor(y + dy - r); yy <= y; yy++)
          for (let xx = Math.floor(cx + dx - r); xx <= Math.ceil(cx + dx + r); xx++)
            if (xx >= -this.ox && xx < right && yy >= -this.oy && (xx + 0.5 - cx - dx) ** 2 + (yy + 0.5 - y - dy) ** 2 <= r * r) px.set(yy * 4096 + xx, [xx, yy]);
      }
      for (const [i, [xx, yy]] of px) this.px(xx, yy, yy >= y ? base : yy >= y - h * 0.3 || !px.has(i + 1) ? mid : top);
    }
  }

  /**
   * Smoke, steam or dust rising from (x, y) in a loop that closes: a puff every `every` frames (2),
   * each living `life` frames (36), rising `rise` px (24), quickly at first (`steady`: at a steady rate), and carried `wind` px a
   * frame ([x, y], or a number for x), which it takes on over its first `inertia` frames (0: at once;
   * smoke from a moving engine keeps the stack's speed a while). It swells from `size[0]` to `size[1]`
   * px in radius ([2, 8]) and thins out in dither, at its rim and with age (`thin: "age"`: with age only, the
   * rim crisp while it is young; `"shrink"`: shrinks away whole, for small puffs a dither breaks up); puffs smaller than the default stray less from the stream, in proportion. `keys`: lit, middle,
   * shaded; `young`: lit and shaded while it is fresh (dark smoke at a stack). Lit from `light` (default
   * the upper left).
   */
  plume(x: number, y: number, keys: string, opts: { every?: number; life?: number; rise?: number; wind?: number | [number, number]; inertia?: number; size?: [number, number]; young?: string; seed?: number; frame?: number; light?: [number, number]; view?: unknown; at?: number[]; thin?: "dither" | "age" | "shrink"; steady?: boolean } = {}): void {
    // through a camera: rise, wind and size in meters where it stands (`at`), each puff on the upright plane there, as near as it is
    const M = opts.view !== undefined ? inMeters(this.viewCam(opts.view, "plume")!, opts.at as number[], "plume") : undefined, m = M ? M.k : 1;
    const every = Math.max(1, opts.every ?? 2), life = opts.life ?? 36, rise = opts.rise !== undefined ? opts.rise * m : 24, tau = opts.inertia ?? 0, [s0, s1] = opts.size ? opts.size.map((v) => v * m) : [2, 8];
    const [wx, wy] = (typeof opts.wind === "number" ? [opts.wind, 0] : opts.wind ?? [0, 0]).map((v) => v * m), f = opts.frame ?? this.frame, frames = this.frames;
    const [lit, mid, shade] = [...keys], young = opts.young ? [...opts.young] : null, [lx, ly] = opts.light ?? [-0.6, -0.8], ll = Math.hypot(lx, ly) || 1;
    const carried = (age: number) => (tau > 0 ? age - tau * (1 - Math.exp(-age / tau)) : age);
    // how far a puff strays: the default's, less for puffs smaller than its [2, 8] (a vent's steam); a whole puff shrinking, not dithered
    const j = Math.min(1, (s0 + s1) / 10), shrink = opts.thin === "shrink", aged = opts.thin === "age";
    if (opts.thin !== undefined && opts.thin !== "dither" && !shrink && !aged) throw new PxError(`plume thin: "dither", "age" or "shrink", got '${opts.thin}'`);
    for (let age = life - 1; age >= 0; age--) {
      const born = f - age;
      if (((born % every) + every) % every) continue;
      const id = ((born % frames) + frames) % frames, r = rng((opts.seed ?? 1) * 7919 + id);
      let cx = x + wx * carried(age) + (r() - 0.5) * 5 * j, cy = y + wy * carried(age) - rise * (opts.steady ? age / life : 1 - Math.exp(-age / (life * 0.37))) - r() * 4 * j + 2 * j;
      let rad = s0 + ((s1 - s0) * age) / life + r() * 2 * j;
      const fade = 1 - age / life;
      if (shrink) rad *= Math.min(1, 2 * fade ** 1.4);
      if (M) { const [px, py, s] = M.place(cx - x, cy - y); cx = x + px; cy = y + py; rad *= s; }
      for (let yy = Math.floor(cy - rad); yy <= cy + rad; yy++)
        for (let xx = Math.floor(cx - rad); xx <= cx + rad; xx++) {
          const dx = (xx + 0.5 - cx) / rad, dy = (yy + 0.5 - cy) / rad;
          const edge = 1 - dx * dx - dy * dy + (vnoise(xx * 0.3 + id * 1.7, yy * 0.3) - 0.5) * 0.6;
          if (edge <= 0 || (!shrink && Math.min(1, 2 * fade ** 1.4) * (aged ? 1 : Math.min(1, edge * 2.5)) < bayer(xx, yy))) continue;
          const l = (dx * lx + dy * ly) / ll, fresh = young && age < life * 0.18;
          this.px(xx, yy, fresh ? (l > 0.3 ? young[0] : young[1]) : l > 0.3 ? lit : l > -0.3 ? mid : young && age < life * 0.47 ? young[1] : shade);
        }
    }
  }

  /** An emitter's particles now, each in the key of its age (young first), a streak `trail` ms back: see vfx.ts. */
  particles(emit: (t: number) => Particle[], keys: string | string[], opts: { x?: number; y?: number; trail?: number; size?: [number, number] } = {}): void {
    drawParticles(this, emit, keys, opts);
  }

  /**
   * A spell (`spell(element, tier, { from, to })`) as it is now: its mark under it, what gives light
   * (marked as emitting by its glow: unlit, blooming), its smoke over it, its lamps (a lighting() item
   * lights the ground with them), its flash and its shake (`shake: false`: none here, for shake() to
   * throw a whole scene): see spells.ts. Through the perspective() camera of a mesh() drawn before it,
   * it is drawn at the depth of where it is now: what stands nearer the eye stays in front of it.
   */
  cast(s: Spell, opts: { shake?: boolean; depth?: "part" | "single" } = {}): void {
    if (!s || typeof s.draw !== "function") throw new PxError('cast(spell("fire", 2, { from: [x, y], to: [x, y] })): a spell');
    const bad = Object.keys(opts ?? {}).find((k) => k !== "shake" && k !== "depth");
    if (bad) throw new PxError(`cast(spell, { shake, depth }): no option '${bad}'`);
    if (opts.depth !== undefined && opts.depth !== "part" && opts.depth !== "single")
      throw new PxError(`cast: depth is "part" (default: per-primitive world depth) or "single" (whole spell at its head), got ${JSON.stringify(opts.depth)}`);
    // in the art's pixel: on a picture k times as big (a scene's sizes) each of its pixels k x k, its view the art's
    const D = this.img.depth, perPart = !!D && !!s.view?.z && opts.depth !== "single";
    let curZ: number | undefined, usedDepth = false;
    const k = this.k;
    const plotPx = (px: number, py: number, col: Color): boolean => {
      if (perPart && curZ !== undefined) {
        const i = this.index(px, py);
        if (i >= 0 && D![i] < curZ) return false;
      }
      return this.plot(px, py, col);
    };
    const sc: Canvas = k === 1 && !perPart ? this : Object.assign(Object.create(this) as Canvas, {
      ...(perPart ? { setDepth: (zv: number | undefined) => { curZ = zv; if (zv !== undefined) usedDepth = true; } } : {}),
      plot: (x: number, y: number, col: Color) => {
        if (k === 1) return plotPx(x, y, col);
        let any = false;
        for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) any = plotPx(x * k + i, y * k + j, col) || any;
        return any;
      },
      ...(k === 1 ? {} : {
        get: (x: number, y: number) => this.get(x * k, y * k),
        socket: (at: string) => this.socket(at).map((v) => v / k) as [number, number],
      }),
    });
    s.bind(sc);
    const z = D ? s.depth?.(this.t) : undefined, before = z !== undefined ? { d: this.img.data.slice(), e: this.img.emit?.slice() } : undefined;
    s.under(sc);
    const d = this.img.data, a = d.slice();
    s.draw(sc);
    const b = d.slice();
    s.over(sc);
    curZ = undefined;
    const g = Math.round(255 * Math.max(0, Math.min(1, s.glow)));
    const e = g ? (this.img.emit ??= new Uint8Array(d.length)) : this.img.emit;
    if (e) for (let i = 0; i < d.length; i++) if (d[i] !== b[i]) e[i] = 0; else if (b[i] !== a[i]) e[i] = Math.max(e[i], g);
    // in mesh()'s depth: if the spell tested per-primitive world depth via setDepth(), occluded pixels were already skipped;
    // otherwise (depth: "single" or custom spells without setDepth), fall back to the single head-depth pass
    if (before && !usedDepth) for (let i = 0; i < d.length; i++) if (D![i] < z! && d[i] !== before.d[i]) { d[i] = before.d[i]; if (e) e[i] = before.e?.[i] ?? 0; }
    clearVram(this.img);
    for (const l of s.lights(this.t)) if (l.power > 0) this.lamp(l.x * k, l.y * k, { r: Math.max(1, l.r * k), power: l.power, color: l.color });
    const f = s.flash(this.t);
    if (f) this.effect("tint", f);
    if (opts.shake !== false) { const [dx, dy] = s.shake(this.t); this.shake(dx * k, dy * k); }
  }

  /** An asset `ms` into its own loop: a spell's piece of the file's art (`once`: none once it has played through). */
  piece(name: string, ms: number, once = false): Img | undefined {
    const tl = once ? this.res.timeline(this.res.candidates(name)[0], this.seed) : undefined;
    return tl && ms >= tl.loop ? undefined : this.asset(name, { t: ms });
  }

  /** All drawn so far thrown [dx, dy] px (a spell's: as it hits, now), the edge it leaves the one before it. */
  shake(by: Spell | number, dy = 0): void {
    const [sx, sy] = typeof by === "number" ? [Math.round(by), Math.round(dy)] : by && typeof by.shake === "function" ? by.shake(this.t) : [NaN, NaN];
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) throw new PxError(`shake(spell) or c.shake(dx, dy): a spell, or px to throw the picture, got ${JSON.stringify([by, dy])}`);
    const d = this.img.data, { w, h } = this.img;
    if (sx || sy) {
      clearVram(this.img);
      for (const arr of [d, this.img.emit]) {
        if (!arr) continue;
        const src = arr.slice();
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) arr[y * w + x] = src[Math.min(h - 1, Math.max(0, y - sy)) * w + Math.min(w - 1, Math.max(0, x - sx))];
      }
      if (this.img.sockets) {
        for (const k of Object.keys(this.img.sockets)) {
          const p = this.img.sockets[k];
          this.img.sockets[k] = [p[0] + sx, p[1] + sy];
        }
      }
      if (this.img.boxes) {
        for (const k of Object.keys(this.img.boxes)) {
          this.img.boxes[k] = this.img.boxes[k].map(([bx, by, bw, bh]) => [bx + sx, by + sy, bw, bh]);
        }
      }
    }
  }

  /** A trail behind what goes along `path` (a function of the time), `length` ms of it now; a blade's, the band its edge swept: see vfx.ts. */
  trail(path: (t: number, i: number) => number[] | number[][], keys: string | string[], opts: TrailOpts = {}): void {
    drawTrail(this, path, keys, opts);
  }

  /**
   * A socket of what is being drawn, here in this frame (a hand that moves with the pose): stamps
   * (`at`), `c.socket()` and `c.meshSocket()` find it as they find one given in `sockets`.
   */
  setSocket(name: string, x: number, y: number): void {
    if (typeof name !== "string" || !Number.isFinite(x) || !Number.isFinite(y)) throw new PxError(`setSocket(name, x, y): a name and a point in the drawing, got ${JSON.stringify([name, x, y])}`);
    (this.img.sockets ??= {})[name] = [this.ox + x, this.oy + y];
  }

  /**
   * A box of this frame an engine reads (a fighter's `hit`, `hurt`, `push`), by kind, in whole px:
   * each call adds one; the sheet's JSON lists them with the frame, pxl check says where one leaves it.
   */
  setBox(kind: string, x: number, y: number, w: number, h: number): void {
    if (typeof kind !== "string" || ![x, y, w, h].every(Number.isFinite) || w < 0 || h < 0) throw new PxError(`setBox(kind, x, y, w, h): a kind ("hit", "hurt") and a box in the drawing, got ${JSON.stringify([kind, x, y, w, h])}`);
    ((this.img.boxes ??= {})[kind] ??= []).push([Math.round(this.ox + x), Math.round(this.oy + y), Math.round(w), Math.round(h)]);
  }

  /** This frame's data for an engine (`{ phase: "active", damage: 8 }`), merged into what it has; the sheet's JSON gives it with the frame. */
  setData(data: Record<string, unknown>): void {
    if (typeof data !== "object" || data === null || Array.isArray(data)) throw new PxError(`setData({ key: value }): the frame's data for an engine, got ${JSON.stringify(data)}`);
    this.img.info = { ...this.img.info, ...data };
  }

  /** Where a socket of an earlier placement is ("hero.hand"), in canvas coords: a spell starts there. */
  socket(at: string): [number, number] {
    return this.socketAt(at, 0, 0);
  }

  /**
   * Where a socket of a sprite standing in mesh() is, in meters [x, z, up]: the sprite as mesh()
   * places it ({ name, at, frame?, flip? }), `pixel` px to its pixels.
   */
  meshSocket(view: Partial<View>, sprite: { name: string; at: number[]; frame?: number; flip?: "x"; delay?: number }, socket: string, pixel = this.k): [number, number, number] {
    return this.socketIn(view, sprite.name, this.asset(sprite.name, { frame: sprite.frame, flip: sprite.flip, delay: sprite.delay }), sprite.at, socket, pixel);
  }

  /** Where a socket of a sprite placed in mesh() with an `id` is ("hero.hand"), in meters; undefined for any other placement. */
  socket3(at: string): [number, number, number] | undefined {
    const i = at.lastIndexOf(".");
    return this.placed?.get(at.slice(0, i))?.m3?.(at.slice(i + 1));
  }

  private socketIn(view: Partial<View>, name: string, img: Img, at: number[], socket: string, pixel: number): [number, number, number] {
    const v = scaled(view, this.k), P = perspective({ ...v, w: v.w ?? this.img.w } as View), s = img.sockets?.[socket];
    if (!s) throw new PxError(`meshSocket: '${name}' has no socket '${socket}'` + (img.sockets ? `; it has: ${Object.keys(img.sockets).join(", ")}` : `; give it { sockets: { ${socket}: [x, y] } }`));
    const [x, z, u = 0] = at, [px, py] = img.pivot ?? [img.w / 2, img.h], m = pixel / P.scale(z, x, u), yaw = ((P.yaw ?? 0) * Math.PI) / 180;
    return [x + Math.cos(yaw) * (s[0] - px) * m, z - Math.sin(yaw) * (s[0] - px) * m, u + (py - s[1]) * m];
  }

  /** Smoke of a shape (a column, a puff, a bank, a ring) at this moment of the loop: see smoke.ts. */
  smoke(x: number, y: number, keys: string | string[], opts: SmokeOpts = {}): void {
    drawSmoke(this as unknown as Parameters<typeof drawSmoke>[0], x, y, keys, opts, this.viewCam(opts?.view, "smoke"));
  }

  /** Snow or rain in the air a perspective() camera looks through, in meters, closing on the loop, hidden behind mesh()'s depth: see weather.ts. */
  weather(view: Partial<View>, opts: WeatherOpts): WeatherUsed {
    return drawWeather(this as unknown as Parameters<typeof drawWeather>[0], view as View, opts);
  }

  /** A view given to a 2D op (smoke, plume): the perspective() camera at this canvas's size (k times as big at a scene's size). */
  private viewCam(view: unknown, what: string): Perspective | undefined {
    if (view === undefined) return undefined;
    if (!view || typeof view !== "object" || !("horizon" in view)) throw new PxError(`${what}: view is a perspective() camera (mesh()'s: { w, horizon, eye, ... }), got ${JSON.stringify(view)}`);
    const v = scaled(view as View, this.k);
    return perspective({ ...v, w: v.w ?? this.img.w });
  }

  /** Shapes in meters (sticks, blobs, boxes, cones, polygons: see solids.ts) drawn far to near through the camera. */
  solids(view: Partial<View>, shapes: Solid[], opts: SolidOpts = {}): void {
    drawSolids(this as unknown as SolidCanvas, perspective({ ...view, w: view.w ?? this.img.w } as View), shapes, opts);
  }

  /** The same shapes' shadows on the ground, from the sun: each ground color turned into its shade by opts.shade. */
  shadows(view: Partial<View>, shapes: Solid[], opts: SolidOpts): void {
    if (!opts?.shade || !opts.sun) throw new PxError("shadows(view, shapes, { sun: { from: [x, z], up: degrees }, shade: { ground: shade, ... } }): where the sun is and what each ground color turns into in shade");
    if (opts.near !== undefined && opts.near !== "drop" && opts.near !== "cut") throw new PxError(`shadows(): near is "cut" (a shadow reaching past the eye cut 0.4 m ahead of the eye, the rest drawn, the default) or "drop" (left out whole), got ${JSON.stringify(opts.near)}`);
    if (opts.thin !== undefined && opts.thin !== "dash" && opts.thin !== "line") throw new PxError(`shadows(): thin is "dash" (a stick's shadow under a px wide sampled at the pixels' middles, dashes far off, the default) or "line" (a line a px wide there, joined along it), got ${JSON.stringify(opts.thin)}`);
    const s = opts.soft;
    if (s !== undefined && !(s && typeof s === "object" && s.shade && typeof s.shade === "object" && (s.px === undefined || (Number.isInteger(s.px) && s.px > 0))))
      throw new PxError(`shadows(): soft is { shade: { ground: middle tone, ... }, px? }, a soft edge px wide round the shadows (default 1) in each ground color's middle tone, got ${JSON.stringify(s)}`);
    const w = this.img.w, h = this.img.h, x0 = -this.ox, y0 = -this.oy, P = perspective({ ...view, w: view.w ?? this.img.w } as View), set = castSolids(P, shapes, opts, w, h, x0, y0);
    const paint = (pixels: Set<number>, shade: Record<string, string>) => {
      for (const i of pixels) {
        const x = (i % w) + x0, y = Math.floor(i / w) + y0, d = shade[this.key(x, y)];
        if (d) this.px(x, y, d);
      }
    };
    paint(set, opts.shade);
    if (s) paint(penumbra(set, w, h, s.px ?? 1, Math.max(0, Math.ceil(P.horizon) + 1 - y0)), s.shade);
  }

  /** Flat faces in meters (model()) drawn through the camera, the nearest kept per pixel, toned along their material's ramp: see mesh.ts. */
  mesh(view: Partial<View> | SurfaceView | ((p: [number, number, number]) => [number, number, number]), faces: Face[], mats: Record<string, Material>, opts: MeshOpts = {}): void {
    this._mesh(view, faces, mats, opts, false);
  }

  /**
   * 3D billboard sprites composited into the existing depth buffer (after `mesh()` and/or `surface()`)
   * without building faces, shadow maps or contact-shadow buffers. Inherits the canvas's existing
   * `world` lighting unless `unlit: true` (or custom `sun`) is given.
   */
  sprites3d(view: Partial<View> | SurfaceView | ((p: [number, number, number]) => [number, number, number]), sprites: MeshSprite[], opts: Omit<MeshOpts, "sprites" | "over" | "ppm" | "at" | "stand"> & { unlit?: boolean } = {}): void {
    if (!Array.isArray(sprites)) throw new PxError(`sprites3d(view, sprites, opts?): sprites must be an array, got ${JSON.stringify(sprites)}`);
    if (opts.unlit !== undefined && typeof opts.unlit !== "boolean") throw new PxError(`sprites3d: unlit is true or false, got ${JSON.stringify(opts.unlit)}`);
    const { unlit, ...rest } = opts;
    const mapped = unlit === undefined ? sprites : sprites.map((s) => (s && s.unlit === undefined ? { ...s, unlit } : s));
    this._mesh(view, [], {}, { ...rest, sprites: mapped, over: true }, !unlit);
  }

  private _mesh(view: Partial<View> | SurfaceView | ((p: [number, number, number]) => [number, number, number]), faces: Face[], mats: Record<string, Material>, opts: MeshOpts, inheritWorld: boolean): void {
    // k times as big: the camera, the sprites' pixel, and the materials in blocks of it, ramps and textures
    // (a texel a block, as pixel art; a material's own block wins)
    const k = this.k, view0 = view;
    if (k > 1) {
      view = scaled(view, k);
      opts = { ...opts, pixel: opts.pixel ?? k };
      mats = Object.fromEntries(Object.entries(mats ?? {}).map(([n, M]) => [n, M && M.block === undefined ? { ...M, block: k } : M]));
    }
    opts = this.in3d(opts, false);
    const tex: Record<string, Img> = {};
    const masks: Record<string, Img> = {}, looks: NonNullable<MeshWorld["looks"]> = {};
    for (const [k, M] of Object.entries(mats ?? {})) {
      if (M?.tex !== undefined) tex[k] = this.asset(M.tex);
      if (typeof M?.dissolve?.mask === "string") masks[k] = this.asset(M.dissolve.mask);
      if (M?.dissolve) {
        // its look, as the dissolve effect's (with neither a look nor an edge, the neutral one), its keys resolved
        const D = M.dissolve, at = `mesh: material '${k}' dissolve`;
        if (D.look !== undefined && !LOOKS[D.look]) throw new PxError(`${at}: look is ${Object.keys(LOOKS).map((l) => `"${l}"`).join(", ")}, got ${JSON.stringify(D.look)}`);
        const o = { ...LOOKS[D.look ?? (D.edge === undefined ? "neutral" : "")], ...D } as Record<string, unknown>;
        const e = dissolveEdge(o.edge, at, this.pal), ch = dissolveChar(o.char, at, this.pal) as { width: number; tones: Color[]; amount: number; desat: number } | undefined;
        const light = M.tex !== undefined ? lightestOf(tex[k]) : this.color([...(M.ramp ?? "")].pop() ?? "#fff") ?? 0xffffffff;
        looks[k] = { ...("over" in e ? { over: e.over } : "neutral" in e ? { neutral: light } : {}), ...(ch ? { char: ch } : {}), glow: typeof o.glow === "number" ? o.glow : 0 };
      }
    }
    // what stands on the model: where a sprite stands on, and how far check finds its feet from the face under them
    // a sprite going along `at(t)` (ms on the clock; none where it gives none) and its ghosts: n of it ms apart back
    // in time, blended (as it is, else "alpha"), each `fade` fainter, giving no light and no shadow
    const S = (opts.sprites ?? []).flatMap((s, k) => {
      if (typeof s?.at !== "function" && s?.ghosts === undefined) return [s];
      const g = s.ghosts ?? [0, 1, 0], at = typeof s.at === "function" ? s.at : () => s.at, out: MeshSprite[] = [];
      if (!(Array.isArray(g) && Number.isInteger(g[0]) && g[0] >= 0 && g[1] > 0 && g[2] >= 0 && g[2] <= 1))
        throw new PxError(`mesh: sprite ${k} has ghosts ${JSON.stringify(s.ghosts)}: [n (how many), ms (apart, back in time), fade (0..1, each fainter by)]`);
      for (let i = g[0]; i >= 0; i--) {
        const q = at(this.t - i * g[1]) as MeshSprite["at"] | null | undefined, o = (s.opacity ?? 1) * (1 - g[2] * i);
        if (q && o > 0) out.push(i ? { ...s, at: q, id: undefined, ghosts: undefined, blend: s.blend ?? "alpha", opacity: o, light: false, shadow: 0 } : { ...s, at: q, ghosts: undefined });
      }
      return out;
    }), ms = opts.stand;
    const ground = faces.length && (S.some((s) => s?.stand) || ms || (this.res as { checksOnly?: boolean }).checksOnly) ? groundOf(faces ?? []) : undefined;
    const mats3 = (v: unknown, what: string) => {
      if (!(v === undefined || typeof v === "boolean" || (Array.isArray(v) && v.every((m) => typeof m === "string")))) throw new PxError(`mesh: ${what} stand is true (on the highest face looking up under it) or materials' names, ["deck", "flags"], got ${JSON.stringify(v)}`);
      return v;
    };
    mats3(ms, "the");
    const sprites = S.map((s, k) => {
      let at = s?.at;
      const st = mats3(s?.stand, `sprite ${k}'s`) ?? (Array.isArray(at) && at.length === 2 && !s.air ? ms : undefined);
      if (st && Array.isArray(at) && ground) {
        // on the highest face looking up under it (of those materials), or where it is
        const hs = ground(at[0], at[1]).filter((h) => st === true || (st as string[]).includes(h.mat));
        if (hs.length) at = [at[0], at[1], Math.max(...hs.map((h) => h.u))];
      }
      if (!s || typeof s.name !== "string" || !Array.isArray(at) || (at.length !== 2 && at.length !== 3) || !at.every(Number.isFinite))
        throw new PxError(`mesh: sprite ${k} is { name, at: [x, z] or [x, z, up] (its feet, in m; or a function of the time giving them), id?, heading?, flip?, frame?, delay?, rdelay?, seed?, reseed?, fx?, shadow?, blend?, opacity?, veil?, light?, stand?, air?, unlit?, ghosts? }, got ${JSON.stringify(s)}`);
      // its own time in its loop and its own random choices, as a stamp's, picked by its id or else where it stands (cm)
      const o = { flip: s.flip, frame: s.frame, delay: s.delay, rdelay: s.rdelay, seed: s.seed, reseed: s.reseed, fx: s.fx, heading: s.heading, id: s.id };
      if (s.blend !== undefined && !["alpha", "add", "screen"].includes(s.blend)) throw new PxError(`mesh: sprite ${k} has blend ${JSON.stringify(s.blend)}: "alpha" (over, lit), "add" or "screen" (light)`);
      if (s.opacity !== undefined && !(s.opacity >= 0 && s.opacity <= 1)) throw new PxError(`mesh: sprite ${k} has opacity ${JSON.stringify(s.opacity)}: 0..1`);
      if (s.veil !== undefined && !(s.veil >= 0 && s.veil <= 1 && s.blend === "alpha")) throw new PxError(`mesh: sprite ${k} has veil ${JSON.stringify(s.veil)}: the share of the sun a sprite blended "alpha" holds back, 0..1`);
      if (s.air !== undefined && typeof s.air !== "boolean") throw new PxError(`mesh: sprite ${k} has air ${JSON.stringify(s.air)}: true when it flies (check doesn't ask its feet to be on the model)`);
      if (s.unlit !== undefined && typeof s.unlit !== "boolean") throw new PxError(`mesh: sprite ${k} has unlit ${JSON.stringify(s.unlit)}: true to draw in its own colors (ignores scene lighting)`);
      if (s.id !== undefined && typeof s.id !== "string") throw new PxError(`mesh: sprite ${k} has id ${JSON.stringify(s.id)}: a name for its sockets ("hero": "hero.hand")`);
      return { name: s.name, img: this.asset(s.name, o, Math.round(at[0] * 100), Math.round(at[1] * 100), true), at: [at[0], at[1], at[2] ?? 0] as [number, number, number], shadow: s.shadow, blend: s.blend, opacity: s.opacity, veil: s.veil, light: s.light, air: s.air, unlit: s.unlit,
        ...(s.light && s.light.color !== undefined ? { tint: this.color(s.light.color) } : {}) };
    });
    // looked up on first use: a palette without ramps has nothing to step (and needs nothing stepped without textures or sprites)
    let maps: Map<Color, Color>[] | undefined;
    const memo = new Map<number, Color>();
    const step = (c: Color, n: number) => {
      if (!n) return c;
      const key = c * 16 + n + 8, got = memo.get(key);
      if (got !== undefined) return got;
      maps ??= [this.pal.stepMap(-1), this.pal.stepMap(1)];
      let s = c;
      for (let k = 0; k < Math.abs(n); k++) s = maps[n < 0 ? 0 : 1].get(s) ?? s;
      memo.set(key, s);
      return s;
    };
    // the light in the world: its colors in linear light, times their strengths (see sunlight.ts)
    // (not when only checking: the checks read what was placed, not the light on it, as with lighting())
    let lit: Lit | undefined;
    const ownSun = opts.sun !== undefined && !(this.res as { checksOnly?: boolean }).checksOnly;
    if (ownSun) {
      const rgb = (v: unknown, what: string): [number, number, number] => {
        const o = (typeof v === "string" ? { color: v } : v) as { color?: unknown; strength?: unknown } | undefined;
        const c = typeof o?.color === "string" ? this.color(o.color) : null, k = o?.strength ?? 1;
        if (c === null || c === TRANSPARENT || typeof k !== "number" || !(k >= 0))
          throw new PxError(`mesh: ${what} is a color, or { color, strength } (a strength from 0), got ${JSON.stringify(v)}`);
        return [LIN[c >>> 24] * k, LIN[(c >>> 16) & 255] * k, LIN[(c >>> 8) & 255] * k];
      };
      if (typeof opts.light === "function") throw new PxError("mesh: with a sun, light is the way toward it, [x, z, up], not a function");
      const sun = rgb(opts.sun, "sun"), sky = opts.sky !== undefined ? rgb(opts.sky, "sky") : ([sun[0] * 0.28, sun[1] * 0.32, sun[2] * 0.4] as [number, number, number]);
      const lamps = (opts.lamps ?? []).map((l, k) => {
        if (!Array.isArray(l?.at) || l.at.length !== 3 || !l.at.every(Number.isFinite) || !(l.r === undefined || l.r > 0))
          throw new PxError(`mesh: lamp ${k} is { at: [x, z, up], color, r? (its reach in m), strength? }, got ${JSON.stringify(l)}`);
        return { at: l.at, rgb: rgb(l, `lamp ${k}`), r: l.r ?? 4 };
      });
      const emit = new Set([...(opts.emit ?? "")].map((k) => this.color(k)).filter((c): c is Color => c !== null));
      lit = { sun, sky, dir: [0, 0, 1], lamps, emit, shadows: opts.shadows !== false };
    } else if (inheritWorld && this.img.world && !(this.res as { checksOnly?: boolean }).checksOnly) {
      lit = { ...this.img.world, lamps: this.img.world.lamps };
    }
    // straight into the pixels when nothing stands between (a clip, a twin's mirror, a wrapped edge)
    const mc = Object.assign(Object.create(this) as MeshCanvas, { raw: this.clipPred || this.mirrored || this.wrap ? undefined : this.img.data });
    const code = this.code();
    for (const p of drawMesh(mc, view, faces, mats, opts, { tex, masks, looks, sprites, step, lit })) {
      // one with an id: its sockets on the picture and in the world, for stamp's `at` and a spell's `from`
      const sp = sprites[p.k!], id = S[p.k!]?.id, K = opts.pixel ?? 1;
      if (id) this.placed?.set(id, { x: this.ox + p.x, y: this.oy + p.y, sockets: Object.fromEntries(Object.entries(sp.img.sockets ?? {}).map(([n, [x, y]]) => [n, [x * K, y * K]])), m3: (sk) => this.socketIn(view0 as Partial<View>, sp.name, sp.img, sp.at, sk, K) });
      // (its feet against the nearest face looking up under them; none under, or flying: not asked)
      const hs = ground && p.at && !p.air ? ground(p.at[0], p.at[1]) : [], h = hs.reduce<{ u: number; mat: string } | undefined>((b, q) => (!b || Math.abs(q.u - p.at![2]) < Math.abs(b.u - p.at![2]) ? q : b), undefined);
      this.log?.push({ name: p.name, x: this.ox + p.x, y: this.oy + p.y, w: p.img.w, h: p.img.h, layer: this.layerName, img: p.img, ...(p.light ? { light: p.light } : {}), ...(p.unlit ? { unlit: true } : {}), ...(h ? { stand: { off: p.at![2] - h.u, on: h.mat } } : {}), via: "mesh", ...(id ? { id } : {}), ...code });
    }
    if (ownSun && lit) this.img.world = lit;
  }

  /**
   * A distance field (sdf.*) drawn as pixel art: its materials' ramps stepped by the light, an outline
   * away from it, the normals and the depth; seen from the side, the top, in iso, or through a
   * perspective() camera after a mesh(), at its depth, its shadow on what is drawn: see surface.ts.
   */
  surface(field: unknown, opts: SurfaceOpts = {}): void {
    drawSurface(this as unknown as SurfaceCanvas, field, this.in3d(opts, true, true));
  }

  /**
   * A 3D op's options, look3d()'s light and mats where they don't say them (mats, unless a ramp is
   * given); `light: "view"` the op's own, from its view's upper left; `light: "mesh"` the light of the
   * mesh() drawn before it with a sun (its way, and its sun, sky and lamps on what the op draws): `scene`,
   * the ops that take it (surface, voxels, volume, draw3d), take it where the call gives no light.
   */
  private in3d<T extends object>(o: T, mats = true, scene = false): T {
    const L = this.look3d, { light: own, ...q } = (o ?? {}) as { light?: unknown; mats?: unknown; ramp?: unknown };
    const light = own === undefined && scene && this.img.world ? "mesh" : own;
    if (!L && light !== "view" && light !== "mesh") return o;
    const w = light === "mesh" ? this.img.world : undefined;
    // (only checking, mesh() lights nothing: the op's own light then, which the checks don't read)
    if (light === "mesh" && !w && !(this.res as { checksOnly?: boolean }).checksOnly)
      throw new PxError('light: "mesh" is the light of a mesh() with a sun drawn before it on this canvas: draw that first (or give the way to the light, [x, y, z])');
    const lt = light === "view" || light === "mesh" ? w?.dir : light ?? L?.light;
    return { ...q, ...(lt !== undefined ? { light: lt } : {}), ...(w ? { world: w } : {}), ...(mats && q.mats === undefined && q.ramp === undefined && L?.mats ? { mats: L.mats } : {}) } as T;
  }

  /** A voxel grid (sdf.voxels), or a field made voxels of `size` m at this moment, a cube to a cell, drawn as surface() draws (iso and top on the pixel grid, a cube `px` wide): see surface.ts. */
  voxels(thing: unknown, opts: VoxelOpts = {}): void {
    drawVoxels(this as unknown as SurfaceCanvas, thing, this.in3d(opts, true, true));
  }

  /** A density (sdf.density): a cloud, mist, smoke, a glowing orb, ray-marched through its light and drawn as pixel art, dithered where thin; through a camera at its depth, its shadow and its glow on what is round it: see volume.ts. */
  volume(density: unknown, opts: VolumeOpts = {}): void {
    drawVolume(this as unknown as SurfaceCanvas, density, this.in3d(opts, false, true));
  }

  /** Gaussian splats (sdf.splats, or a field or density made splats now with spacing) rasterized to pixel art: see splats.ts. */
  splats(set: unknown, opts: SplatOpts = {}): void {
    drawSplats(this as unknown as SurfaceCanvas, set, this.in3d(opts));
  }

  /** External 3D model (.glb, .obj, .stl — preloaded via `model3d.load(...)`) rasterized directly to pixel art with depth, normals (_n.png), and emission (_e.png). */
  model3d(src: Model3DSource | Model3DMesh, opts: Model3DRenderOpts = {}): void {
    if (typeof src === "string")
      throw new PxError(`c.model3d(${JSON.stringify(src)}): load 3D models at the top of the file so pxl caches and watches them — use \`const m = model3d.load(${JSON.stringify(src)})\` then \`c.model3d(m, opts)\`, or top-level \`model3d(${JSON.stringify(src)}, opts)\``);
    drawModel3d(this as unknown as SurfaceCanvas & { pal: Palette; frame?: number; frames?: number; phase?: number; t?: number }, src, opts);
  }

  /** Seamless looping ambient fauna ("butterfly" | "bird" | "firefly" | "fish") matching clouds() and plume(). */
  critters(kind: string, opts: CrittersOpts = {}): void {
    drawCritters(this as unknown as Parameters<typeof drawCritters>[0], kind, opts);
  }

  /** Deterministic accumulated ground marks (footprints, weapon drags, scorch marks, splashes, craters) across loop frames. */
  groundMarks(events: MarkEvent[] | ((f: number) => MarkEvent | MarkEvent[] | { at?: number[]; air?: boolean; dir?: string } | null | undefined), opts: MarksOpts = {}): void {
    drawMarks(this as unknown as Parameters<typeof drawMarks>[0], events, opts);
  }

  /** Hand-drawn pixel art pinned to a field's surface (a face, a rune, an emblem), crisp in any camera, after the surface(): see decal.ts. */
  decal(name: string, opts: DecalOpts = {}): void {
    drawDecal(this as unknown as Parameters<typeof drawDecal>[0], name, this.in3d(opts, false));
  }

  /** A world3d(...) drawn through a view: its solids, their details and decals, its air: see world3d.ts. */
  draw3d(world: unknown, opts: Draw3dOpts = {}): void {
    const self = this as unknown as SurfaceCanvas;
    drawWorld(world, this.in3d(opts, true, true), {
      surface: (f, o) => drawSurface(self, f, o as SurfaceOpts), splats: (s, o) => drawSplats(self, s, o as SplatOpts), voxels: (f, o) => drawVoxels(self, f, o as VoxelOpts),
      mesh: (v, faces, m, o) => this.mesh(v as Partial<View>, faces, m as Record<string, Material>, { ...o, over: true } as MeshOpts),
      volume: (dd, o) => drawVolume(self, dd, o as VolumeOpts), decal: (n, o) => drawDecal(this as unknown as Parameters<typeof drawDecal>[0], n, o as DecalOpts),
      clock: { t: this.t, phase: this.frames > 0 ? this.frame / this.frames : 0, frame: this.frame, frames: this.frames }, k: this.k,
      canvas: { w: this.img.w, h: this.img.h, ox: this.ox, oy: this.oy, k: this.k },
    });
  }

  plane(view: Partial<View>, fn: ((x: number, z: number, col: number, row: number) => string | null | undefined) | { tex: string; texel?: number; at?: number[] }, where?: Region): void {
    const P = perspective({ ...view, w: view.w ?? this.img.w } as View), inside = where === undefined ? undefined : regionPred(where);
    // a drawn asset laid on the ground (a track drawn from above, Mode 7's map): its top left at `at` [x, z], `texel` m a
    // pixel, its rows coming toward the eye (its top the farthest at yaw 0); each pixel the nearest of its pixels, clear
    // ones and off it left as they are
    let tex: ((x: number, z: number) => Color | null) | undefined;
    if (typeof fn !== "function") {
      const { tex: name, texel = 1, at = [0, 0], ...rest } = fn;
      if (typeof name !== "string" || !(texel > 0) || !(Array.isArray(at) && at.length === 2 && at.every(Number.isFinite)) || Object.keys(rest).length)
        throw new PxError(`plane: the ground is (x, z, col, row) => key, or a drawn asset laid on it { tex: "name", texel (m a pixel, default 1), at: [x, z] (its top left, default [0, 0]) }, got ${JSON.stringify(fn)}`);
      const T = this.asset(name, {}, 0, 0, true), [ax, az] = at;
      tex = (x, z) => {
        const u = Math.floor((x - ax) / texel), v = Math.floor((az - z) / texel);
        if (u < 0 || v < 0 || u >= T.w || v >= T.h) return null;
        const c = T.data[v * T.w + u];
        return (c & 255) < 128 ? null : c;
      };
    }
    for (let row = Math.max(-this.oy, Math.floor(P.horizon)); row < this.img.h - this.oy; row++) {
      for (let col = -this.ox; col < this.img.w - this.ox; col++) {
        const g = P.at(col, row);
        if (!g || (inside && !inside(col, row))) continue;
        if (tex) { this.plot(col, row, tex(g[0], g[1])); continue; }
        const k = (fn as (x: number, z: number, col: number, row: number) => string | null | undefined)(g[0], g[1], col, row);
        if (k && k !== ".") this.px(col, row, k);
      }
    }
  }

  /**
   * Move pixels by whole-pixel offsets, for motion drawn once: breathing, hair and tails swaying, a
   * body following a slope. fn(x, y) gives the offset [dx, dy] at a pixel's new place (or nothing:
   * stays); the pixel takes the color found (dx, dy) behind it, so no hole opens and no color is
   * made up. Offsets are rounded. `where` limits it to a region (of new places).
   */
  warp(fn: (x: number, y: number) => unknown, where?: Region): void {
    if (typeof fn !== "function") throw new PxError("warp((x, y) => [dx, dy], where?) needs a function giving each pixel's offset");
    const ok = regionPred(where), src = this.img.copy(), out: [number, number, Color][] = [];
    for (let y = -this.oy; y < this.img.h - this.oy; y++)
      for (let x = -this.ox; x < this.img.w - this.ox; x++) {
        if (!ok(x, y)) continue;
        const d = fn(x, y);
        if (d === undefined || d === null || d === false || d === 0) continue;
        if (!Array.isArray(d) || d.length !== 2 || !d.every(Number.isFinite))
          throw new PxError(`warp: the function must give [dx, dy] (or nothing), got ${JSON.stringify(d)} at ${x}, ${y}`);
        const dx = Math.round(d[0]), dy = Math.round(d[1]);
        if (dx || dy) out.push([x, y, src.get(this.ox + x - dx, this.oy + y - dy)]);
      }
    for (const [x, y, c] of out) this.plot(x, y, c);
  }

  /**
   * A shader's effect (effects.ts) on what the canvas holds so far, in place: dissolve, pixelate,
   * dither, tint, distort, sway, emit. `where` (a region) and `on` (keys) pick the pixels it writes.
   */
  effect(name: string, opts: Record<string, unknown> = {}): void {
    if (typeof opts !== "object" || opts === null || Array.isArray(opts)) throw new PxError(`effect("${name}", { ... }): the options are an object, got ${JSON.stringify(opts)}`);
    const { where, on, ...own } = opts;
    if (on !== undefined && typeof on !== "string") throw new PxError(`effect "${name}": on is keys ("Yy", "*" any opaque), got ${JSON.stringify(on)}`);
    const out = runEffect(name, this.img, own, { frame: this.frame, frames: this.frames, seed: this.seed, ox: this.ox, oy: this.oy, pal: this.pal, wrap: this.wrap, asset: (n) => this.asset(n) });
    // what moved pixels (distort, sway) moved their normals and their light too; emit gives light
    if (where === undefined && on === undefined && !this.clipPred) {
      if (out.w !== this.img.w || out.h !== this.img.h) {
        this.img = out;
        return;
      }
      const n = out.norm && this.img.norm, e = out.emit && (this.img.emit ??= new Uint8Array(this.img.w * this.img.h));
      this.img.data.set(out.data);
      clearVram(this.img);
      if (n) n.set(out.norm!);
      if (e) e.set(out.emit!);
      return;
    }
    const n = out.norm && this.img.norm, e = out.emit && (this.img.emit ??= new Uint8Array(this.img.w * this.img.h));
    const ok = regionPred(where as Region), keys = this.maskAt(on);
    for (let y = -this.oy; y < this.img.h - this.oy; y++)
      for (let x = -this.ox; x < this.img.w - this.ox; x++) {
        const i = this.index(x, y);
        if (!ok(x, y) || !keys(x, y) || !this.plot(x, y, out.data[i])) continue;
        if (n) n.set(out.norm!.subarray(3 * i, 3 * i + 3), 3 * i);
        if (e) e[i] = out.emit![i];
      }
  }

  /**
   * Volume for flat art: each pixel steps along its ramp by where it sits in the shape. An edge
   * facing the light (empty space on that side) gets lighter, one facing away darker; the steps
   * come from the light direction, so with the default top-left light a top edge gets +1, a left
   * edge +0.5, a bottom edge -1, a right edge -0.5 (rounded). Pixels on no ramp are left alone.
   */
  relight(where?: Region | RelightOpts, opts: RelightOpts = {}): void {
    if (where && typeof where === "object" && !Array.isArray(where)) {
      opts = where as RelightOpts;
      where = undefined;
    }
    // drawn mirrored (a twin), x runs the other way: the light keeps its place in the picture
    const [lx0, ly] = opts.light ?? [-0.5, -1], lx = this.mirrored ? -lx0 : lx0, reach = Math.max(1, Math.floor(opts.reach ?? 1)), strength = opts.strength ?? 1;
    const ramps = opts.ramps ?? [...this.pal.ramps];
    if (!ramps.length) throw new PxError('relight: no ramps: add ramps("kDdu", ...) (dark -> light), or pass { ramps: ["kDdu"] }');
    const on = new Map<Color, Color[]>(), at = new Map<Color, number>();
    for (const r of ramps) {
      const cs = [...r].map((k) => this.color(k)).filter((c): c is Color => c !== null && c !== TRANSPARENT);
      cs.forEach((c, i) => { if (!on.has(c)) { on.set(c, cs); at.set(c, i); } });
    }
    const ok = regionPred(where), out: [number, number, Color][] = [];
    const open = (x: number, y: number, ex: number, ey: number) => {
      for (let k = 1; k <= reach; k++) if (this.get(x + ex * k, y + ey * k) === TRANSPARENT) return true;
      return false;
    };
    for (let y = -this.oy; y < this.img.h - this.oy; y++)
      for (let x = -this.ox; x < this.img.w - this.ox; x++) {
        const c = this.get(x, y), ramp = on.get(c);
        if (!ramp || !ok(x, y)) continue;
        let s = 0;
        for (const [ex, ey] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) if (open(x, y, ex, ey)) s += ex * lx + ey * ly;
        const i = opts.glint !== undefined && s >= opts.glint ? ramp.length - 1 : Math.max(0, Math.min(ramp.length - 1, at.get(c)! + Math.round(s * strength)));
        if (ramp[i] !== c) out.push([x, y, ramp[i]]);
      }
    for (const [x, y, c] of out) this.plot(x, y, c);
  }

  /** Before a shade / light step: warn if a pixel it reaches has a color its ramps disagree on. */
  private clashes(dir: -1 | 1, where?: Region): void {
    if (!this.res.warn || !this.pal.ramps.length) return;
    const cl = this.pal.stepClashes(dir);
    if (!cl.size) return;
    const ok = regionPred(where);
    for (let y = -this.oy; y < this.img.h - this.oy; y++)
      for (let x = -this.ox; x < this.img.w - this.ox; x++) {
        const why = cl.get(this.get(x, y));
        if (why && ok(x, y)) { this.res.warn(why, this.loc); cl.delete(this.get(x, y)); }
      }
  }

  /**
   * A swap's colors. With `own` (a stamp of an entry another file defines: an included kit's), its keys
   * are read in that file's palette and the new ones in this one, as a `base` swap's are; a key one
   * palette lacks is read in the other ("#hex" anywhere).
   */
  swapMap(swap: Record<string, string>, own?: Palette): Map<Color, Color> {
    const read = (k: string, a: Palette, b?: Palette) => (b && !a.keys.has(k) && b.keys.has(k) ? b : a).resolve(k);
    const m = new Map<Color, Color>(), by = new Map<Color, string>();
    for (const from of Object.keys(swap)) {
      const a = own ? read(from, own, this.pal) : this.color(from), b = own ? read(swap[from], this.pal, own) : this.color(swap[from]);
      if (a !== null && b !== null) {
        const prev = by.get(a);
        if (prev !== undefined && m.get(a) !== b)
          this.res.warn?.(`swap: keys '${prev}' and '${from}' share the same color ${toHex(a)} and swap to different colors (${toHex(m.get(a)!)} vs ${toHex(b)}); swap maps by color, so '${from}' overwrites '${prev}' — give each swappable role distinct default hex values`, this.loc ?? this.owner?.loc);
        m.set(a, b);
        by.set(a, from);
      }
    }
    return m;
  }

  // ---------------------------------------------------------------- assets

  /** Pick one candidate of `name` and transform it; random choices seeded by (a, b), or by its id: moved, it keeps its look. Direct calls default to `join = false` (read-only: won't join an anim's loop to this canvas's clock); placement ops pass `join = true`. */
  asset(name: string, opts: PlaceOpts = {}, a = 0, b = 0, join = false): Img {
    if (typeof opts.id === "string") { a = [...opts.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7); b = 0; }
    const list = this.res.candidates(name);
    const r = rng(hash(a, b, (opts.seed ?? 0) + this.seed));
    let inner = this.seed;
    if (opts.reseed === true) inner += (hash(a, b, opts.seed ?? 0) % 99991) + 1;
    else if (typeof opts.reseed === "number") inner += opts.reseed;
    let pick = list[Math.floor(r() * list.length)];
    // of a family named by the compass, the view nearest a heading (rig3d.ts)
    if (opts.heading !== undefined) pick = byHeading(list, opts.heading, name);
    if (opts.fit !== undefined) {
      // of a group (sizes of one thing), the member whose drawing is nearest that height, the smaller
      // on a tie: a figure far down a road takes the sprite drawn for its size
      if (!(Number.isFinite(opts.fit) && opts.fit > 0)) throw new PxError(`fit is the height in px to pick the member of '${name}' by, got ${JSON.stringify(opts.fit)}`);
      const tall = (m: string) => { const im = this.res.image(m, inner, 0, false); return im.bounds()?.h ?? im.h; };
      pick = list.map((m) => [m, tall(m)] as const).reduce((a, b) => (Math.abs(b[1] - opts.fit!) < Math.abs(a[1] - opts.fit!) || (Math.abs(b[1] - opts.fit!) === Math.abs(a[1] - opts.fit!) && b[1] < a[1]) ? b : a))[0];
    }
    let t = this.t, track = join;
    if (opts.frame !== undefined || opts.t !== undefined || opts.delay || opts.rdelay || this.hold) {
      const tl = this.res.timeline(pick, inner);
      if (opts.t !== undefined && !Number.isFinite(opts.t)) throw new PxError(`t is ms into the anim's own loop, got ${JSON.stringify(opts.t)}`);
      if (tl) {
        if (opts.frame !== undefined || opts.t !== undefined) {
          t = opts.t ?? frameStart(tl, opts.frame!);
          track = false;
        } else {
          // Shifts snap to the anim's step so combined timelines stay on a frame grid.
          let d = opts.delay ?? 0;
          if (opts.rdelay) d += rng(hash(a, b, (opts.seed ?? 0) + this.seed + 7919))() * tl.loop;
          if (d) t += Math.round(d / tl.step) * tl.step;
          if (this.hold && t >= tl.loop) t = 0;
        }
      }
    }
    let src = this.res.image(pick, inner, t, track);
    const swap = opts.rswap ? opts.rswap[Math.floor(r() * opts.rswap.length)] : opts.swap;
    // an entry of another file (an included kit's): the swap's keys are its own
    const home = swap && this.res.palOf?.(pick), file = (l?: string) => l?.replace(/:\d+(:\d+)?$/, "");
    const own = home && file(home.loc) !== file(this.owner?.loc) ? home.pal : undefined;
    if (opts.floor !== undefined && !opts.shade) throw new PxError("floor stops shade's steps above those keys: add shade: n");
    if (opts.shade) {
      // n steps along the ramps, as shade() would on its pixels; what swap names, swap's
      if (!Number.isInteger(opts.shade)) throw new PxError(`shade is how many steps darker along the ramps this copy is (negative: lighter), got ${JSON.stringify(opts.shade)}`);
      const step = this.pal.stepMap(opts.shade > 0 ? -1 : 1, opts.floor === undefined ? undefined : this.pal.floorOf(opts.floor)), m = new Map<Color, Color>();
      for (const c of step.keys()) { let d = c; for (let i = 0; i < Math.abs(opts.shade); i++) d = step.get(d) ?? d; m.set(c, d); }
      if (swap) for (const [a, b] of this.swapMap(swap, own)) m.set(a, b);
      src = src.remap(m);
    } else if (swap && Object.keys(swap).length) src = src.remap(this.swapMap(swap, own));
    if (opts.silhouette !== undefined) {
      const c = this.color(opts.silhouette);
      if (c !== null) src = src.silhouette(c);
    }
    if (opts.flip) src = src.flip(opts.flip);
    if (opts.rflip) {
      let f = "";
      for (const ax of opts.rflip) if ((ax === "x" || ax === "y") && r() < 0.5) f += ax;
      if (f) src = src.flip(f as "x" | "y" | "xy");
    }
    if (opts.rot) src = src.rot(opts.rot);
    if (opts.angle) {
      // any angle, round the point it is placed by (its pivot, else its top-left): a part turning on its
      // joint. Cut to its pixels first, so a part drawn on a whole frame's canvas turns as fast as a small one
      const b = src.bounds() ?? { x: 0, y: 0, w: src.w, h: src.h }, cut = src.sub(b.x, b.y, b.w, b.h);
      cut.pivot ??= [-b.x, -b.y];
      src = rotate(cut, opts.angle, "auto", true);
    }
    if (opts.cast !== undefined) {
      const k = opts.cast;
      if (k === "ellipse" || (k && typeof k === "object" && !Array.isArray(k) && !("from" in k))) {
        src = src.blob(k === "ellipse" ? {} : parseBlob(k, "cast"));
      } else {
        if (!Array.isArray(k) || k.length !== 2 || !k.every(Number.isFinite))
          throw new PxError(`cast must be [kx, ky], how far a pixel 1px up lands from its base (e.g. [0.6, 0.2]), "ellipse" / { wide?, deep?, right?, down? }, or on a stamp { from: [x, y] or [x, y, h], len? } (away from a light), got ${JSON.stringify(k)}`);
        if (opts.castBase !== undefined && opts.castBase !== "pivot" && opts.castBase !== "column")
          throw new PxError(`castBase must be "pivot" (the pivot's row) or "column" (each column's lowest pixel), got ${JSON.stringify(opts.castBase)}`);
        src = src.cast(k[0], k[1], opts.castBase);
      }
    }
    if (opts.fx !== undefined) {
      // effects on this copy alone, on this canvas's clock and the copy's seed: a dissolve driven by the scene
      const list = Array.isArray(opts.fx) && typeof opts.fx[0] === "string" ? [opts.fx] : opts.fx;
      if (!Array.isArray(list) || !list.every((e) => Array.isArray(e) && typeof e[0] === "string" && (e[1] === undefined || (typeof e[1] === "object" && e[1] !== null))))
        throw new PxError(`fx is an effect, ["dissolve", { progress: 0.5 }], or a list of them, got ${JSON.stringify(opts.fx)}`);
      const c = new Canvas(src.copy(), this.pal, this.res, 0, 0, inner);
      c.t = this.t; c.frame = this.frame; c.frames = this.frames;
      for (const [name, o] of list as [string, Record<string, unknown>?][]) c.effect(name, o ?? {});
      src = c.img;
    }
    return src;
  }

  /** This image now has lettering: describe warns when a mirror turns it backwards. */
  private lettered(): void {
    (this.img.orient ??= { u: [0, -1, 0], mirrored: false, text: false }).text = true;
  }

  /** Draw an image at canvas coords; with a predicate, only onto pixels it accepts. Lamps come along. */
  put(src: Img, x: number, y: number, ok?: Pred): void {
    if (src.orient?.text) this.lettered();
    if (src.lamps?.length) {
      const dx = this.ox + Math.floor(x), dy = this.oy + Math.floor(y), w = this.img.w;
      (this.img.lamps ??= []).push(...src.lamps.map((l) => ({ ...l, x: this.mirrored ? w - 1 - (l.x + dx) : l.x + dx, y: l.y + dy })));
    }
    if (this.skipPixels) return;
    // a twin draws pixel by pixel, each one landing mirrored
    if (!ok && !this.clipPred && !this.wrap && !this.mirrored) {
      this.img.blit(src, this.ox + x, this.oy + y, this.skipMeta);
      if (!this.skipMeta) this.carryParts(src, x, y);
      return;
    }
    for (let yy = 0; yy < src.h; yy++)
      for (let xx = 0; xx < src.w; xx++) {
        const c = src.data[yy * src.w + xx];
        if (c === TRANSPARENT || (ok && !ok(x + xx, y + yy)) || !this.plot(x + xx, y + yy, c)) continue;
        if (this.skipMeta) continue;
        const i = this.index(Math.floor(x) + xx, Math.floor(y) + yy), j = yy * src.w + xx;
        if (src.norm) {
          const n = this.img.normals();
          n.set(src.norm.subarray(j * 3, j * 3 + 3), i * 3);
        } else if (this.img.norm) this.img.norm[i * 3 + 2] = 0;
        if (src.emit || this.img.emit) (this.img.emit ??= new Uint8Array(this.img.w * this.img.h))[i] = src.emit ? src.emit[j] : 0;
      }
    if (!this.skipMeta) this.carryParts(src, x, y);
  }

  /** What painted each pixel of a 3D thing (Img.parts) comes along with a stamp; what it covers no longer says it. */
  private carryParts(src: Img, x: number, y: number): void {
    if (!src.parts && !this.img.parts) return;
    const map = src.parts?.names.map((n) => partIndex(this.img, n)), ids = (this.img.parts ??= { ids: new Int32Array(this.img.w * this.img.h).fill(-1), names: [] }).ids;
    const X = Math.floor(this.ox + x), Y = Math.floor(this.oy + y), W = this.img.w, sw = src.w;
    const ya = Math.max(0, -Y), yb = Math.min(src.h, this.img.h - Y), xa = Math.max(0, -X), xb = Math.min(sw, W - X);
    const sData = src.data, dData = this.img.data, sIds = src.parts?.ids;
    for (let yy = ya; yy < yb; yy++) {
      const so = yy * sw, to = (Y + yy) * W + X;
      for (let xx = xa; xx < xb; xx++) {
        const j = so + xx, i = to + xx, c = sData[j];
        if (c === TRANSPARENT || dData[i] !== c) continue;
        const k = sIds ? sIds[j] : -1;
        ids[i] = k >= 0 ? map![k] : -1;
      }
    }
  }

  /** Is there an asset or group of this name (a part drawn yet)? */
  exists(name: string): boolean {
    return this.res.has(name);
  }

  /** An asset's size as it would be placed (a group's first member): for layouts in drawing code. */
  size(name: string): { w: number; h: number } {
    const img = this.res.image(this.res.candidates(name)[0], 0, 0, false);
    return { w: img.w, h: img.h };
  }

  /** Where the code drawing now is (a function's: its line), when the project keeps it for pxl inspect. */
  private code(): { code?: string } {
    const r = this.res as { where?: boolean; callerLoc?: () => string | undefined }, at = r.where ? this.loc ?? r.callerLoc?.() : undefined;
    return at ? { code: at } : {};
  }

  /** Draw `src` with its pivot (default: `def`, as a fraction of its size) on (x, y). */
  private putAt(src: Img, x: number, y: number, def: [number, number], ok?: Pred, name?: string, sub?: [number, number], meta?: Pick<Placement, "id" | "loc" | "sort" | "rel" | "code">): void {
    const [px, py] = src.pivot ?? [src.w * def[0], src.h * def[1]];
    // on a floor by row: what stands (it has a pivot) goes by at its pivot's row, each of its rows put against its own
    const rs = src.pivot && this.rowShift, top = Math.floor(y) - Math.floor(py), d0 = rs ? rs(this.oy + Math.floor(y)) : 0;
    if (rs) for (let j = 0; j < src.h; j++) {
      const row = src.sub(0, j, src.w, 1);
      if (j) row.lamps = undefined;
      this.put(row, x - Math.floor(px) + rs(this.oy + top + j) - d0, top + j, ok);
    }
    else if (sub) this.subPut(src, x - Math.floor(px), y - Math.floor(py), sub);
    else this.put(src, x - Math.floor(px), y - Math.floor(py), ok);
    // logged where it was drawn: blit floors a fractional position (stamp("p", 282 + 8 * 0.88, y))
    if (name) this.log?.push({ name, x: Math.floor(this.ox + x - Math.floor(px)) - d0, y: Math.floor(this.oy + y - Math.floor(py)), w: src.w, h: src.h, layer: this.layerName, img: src, ...meta });
  }

  stamp(name: string, x: number | PlaceOpts = 0, y: number | "ground" = 0, opts?: PlaceOpts): void {
    // stamp(name, { beside: [...] }): placed by its relation alone
    if (typeof x === "object") { opts = x; x = 0; y = 0; }
    if (y === "ground") {
      if (!this.groundAt) throw new PxError(`stamp('${name}', x, "ground") stands on the scene's ground: give it world: { ground: row or [x0, y0, x1, y1, ...] }`);
      y = this.groundAt(this.ox + x) - this.oy;
    }
    if (opts?.at !== undefined) [x, y] = this.socketAt(opts.at, x, y);
    let rel: Rel | undefined;
    if (opts && RELATIONS.some((k) => opts![k] !== undefined)) ({ x, y, rel } = this.related(name, opts, x, y));
    if (opts?.cast && typeof opts.cast === "object" && !Array.isArray(opts.cast) && "from" in opts.cast) opts = { ...opts, cast: castAt(opts.cast, x, y) };
    const src = this.asset(name, opts, x, y, true), [px, py] = src.pivot ?? [0, 0], X = x, Y = y, o = opts;
    // (what a relation reads of it: where it stands now, and its drawing at its own frame 0, a shadow's
    // copy as the thing it's of: what walks by carries its followers, flames that flicker shake none)
    let body: Img | undefined;
    this.placed?.set(opts?.id ?? name, { x: this.ox + x - Math.floor(px), y: this.oy + y - Math.floor(py), sockets: src.sockets, at: [this.ox + x, this.oy + y], body: () => (body ??= this.asset(name, still(o), X, Y)) });
    this.offCanvas(name, src, x, y);
    let sub = opts?.sub;
    // { from: [x, y] }: the way it moves, from where it was (the frame before)
    const from = (sub as { from?: number[] })?.from;
    if (from !== undefined && Array.isArray(from) && from.length === 2 && from.every(Number.isFinite)) sub = [x < from[0] ? -1 : 1, y < from[1] ? -1 : 1];
    if (sub !== undefined && sub !== true && sub !== false && !(Array.isArray(sub) && sub.length === 2 && sub.every(Number.isFinite)))
      throw new PxError(`sub is true, [dx, dy] the way the part moves (1 right / down, -1 left / up), or { from: [x, y] } where it was, got ${JSON.stringify(sub)}`);
    if (opts?.smear !== undefined) {
      if (sub) throw new PxError("smear and sub don't go together: a smear is a move of more than a pixel");
      return this.place(this.smeared(src, opts.smear, x, y), x, y, [0, 0], undefined, opts?.z, name, undefined, { id: opts?.id, loc: this.loc, rel, ...this.code() }, opts?.sortY);
    }
    this.place(src, x, y, [0, 0], undefined, opts?.z, name, sub ? (Array.isArray(sub) ? (sub as [number, number]) : [1, 1]) : undefined, { id: opts?.id, loc: this.loc, rel, ...this.code() }, opts?.sortY);
  }

  /**
   * Warns of a stamp placed on the canvas whose drawing lands wholly off it: the point it is placed by
   * (its pivot, else its top-left) is far from its pixels (a part cut from a frame keeps the frame's pivot).
   * A thing walking off the picture is placed off it too, and says nothing.
   */
  private offCanvas(name: string, src: Img, x: number, y: number): void {
    const W = this.img.w, H = this.img.h, X = this.ox + Math.floor(x), Y = this.oy + Math.floor(y);
    if (this.wrap || X < 0 || Y < 0 || X >= W || Y >= H) return;
    const [px, py] = src.pivot ?? [0, 0], x0 = X - Math.floor(px), y0 = Y - Math.floor(py);
    if (x0 >= 0 && y0 >= 0 && x0 + src.w <= W && y0 + src.h <= H) return;
    const b = src.bounds();
    if (!b || (x0 + b.x < W && y0 + b.y < H && x0 + b.x + b.w > 0 && y0 + b.y + b.h > 0)) return;
    const by = src.pivot ? `its pivot [${src.pivot.join(", ")}]` : "its top-left";
    this.res.warn?.(`'${this.owner?.name ?? "?"}': stamp('${name}', ${x}, ${y}) drew nothing: placed by ${by}, its pixels land at ${x0 + b.x},${y0 + b.y} (${b.w}x${b.h}), wholly off the ${W}x${H} canvas. A part cut from a sprite (base) keeps that sprite's pivot: give it its own (pivot: [x, y]), or stamp it where its pivot goes`, this.loc ?? this.owner?.loc);
  }

  /**
   * Where a stamp placed by a relation stands (its pivot, as stamp's x, y), so it follows what it is
   * placed by: `beside: [id, side, gap]` its box `gap` px off that side of the other's (left or right:
   * their bottoms on one row; above or below: their middles in line), `on: id` its lowest pixel on the
   * other's highest under it (their middles in line), `on: "ground" | row | profile()` on that at x,
   * `along: [path or lane(), s, u]` s px along it and u to its right as it runs, `apart: [id, gap]` at
   * x, y but out of the other's box (and gap px more) the shorter way. x, y: an offset from where the
   * relation puts it (where it stands, on a surface and apart). Boxes are the drawings' opaque ones at
   * their own frame 0, where each stands now.
   */
  private related(name: string, opts: PlaceOpts, dx: number, dy: number): { x: number; y: number; rel: Rel } {
    const kinds = RELATIONS.filter((k) => opts[k] !== undefined), kind = kinds[0], v = opts[kind] as unknown;
    if (kinds.length > 1) throw new PxError(`a stamp is placed by one relation, got ${kinds.join(" and ")}`);
    const im = this.asset(name, still(opts), dx, dy), tb = im.bounds() ?? { x: 0, y: 0, w: im.w, h: im.h }, [ipx, ipy] = im.pivot ?? [0, 0];
    // its box from where it's stamped, and the middle of a box
    const b = { x0: tb.x - Math.floor(ipx), y0: tb.y - Math.floor(ipy), x1: tb.x - Math.floor(ipx) + tb.w - 1, y1: tb.y - Math.floor(ipy) + tb.h - 1 };
    const mid = (a: number, c: number) => Math.floor((a + c) / 2);
    // the other's box on this canvas, and its drawing's top-left
    const other = (id: unknown) => {
      const p = typeof id === "string" ? this.placed?.get(id) : undefined;
      if (!p?.body || !p.at) throw new PxError(`${kind}: nothing stamped as '${id}' yet in this asset; stamp it first (an earlier layer counts), or name a placement with { id }`);
      const img = p.body(), bb = img.bounds() ?? { x: 0, y: 0, w: img.w, h: img.h }, x = p.at[0] - this.ox - Math.floor(img.pivot?.[0] ?? 0), y = p.at[1] - this.oy - Math.floor(img.pivot?.[1] ?? 0);
      return { img, x, y, x0: x + bb.x, y0: y + bb.y, x1: x + bb.x + bb.w - 1, y1: y + bb.y + bb.h - 1 };
    };
    const num = (n: unknown, what: string) => { if (typeof n !== "number" || !Number.isFinite(n)) throw new PxError(`${kind}: ${what} is a number, got ${JSON.stringify(n)}`); return n; };
    if (kind === "beside") {
      const [id, side, gap = 0] = Array.isArray(v) ? v : [];
      if (!["left", "right", "above", "below"].includes(side)) throw new PxError(`beside is [id, "left" | "right" | "above" | "below", gap px], got ${JSON.stringify(v)}`);
      const r = other(id), g = num(gap, "its gap");
      const x = side === "left" ? r.x0 - g - 1 - b.x1 : side === "right" ? r.x1 + g + 1 - b.x0 : mid(r.x0, r.x1) - mid(b.x0, b.x1);
      const y = side === "above" ? r.y0 - g - 1 - b.y1 : side === "below" ? r.y1 + g + 1 - b.y0 : r.y1 - b.y1;
      const way: [number, number] = side === "left" ? [-1, 0] : side === "right" ? [1, 0] : side === "above" ? [0, -1] : [0, 1];
      return { x: x + dx, y: y + dy, rel: { to: id, knobs: [{ key: "beside", i: 2, label: "beside gap", move: (d) => [way[0] * d, way[1] * d] }] } };
    }
    if (kind === "on") {
      if (typeof v === "string" && v !== "ground") {
        const r = other(v), x = mid(r.x0, r.x1) - mid(b.x0, b.x1) + dx;
        // its highest pixel under it, column by column (a roof's slope, a cairn's top)
        let top = Infinity;
        for (let c = Math.max(x + b.x0, r.x0); c <= Math.min(x + b.x1, r.x1); c++)
          for (let row = r.y0; row <= r.y1 && row < top; row++) if (r.img.data[(row - r.y) * r.img.w + c - r.x] !== TRANSPARENT) { top = row; break; }
        return { x, y: (top === Infinity ? r.y0 : top) - 1 - b.y1 + dy, rel: { to: v, knobs: [] } };
      }
      const c = this.ox + dx + mid(b.x0, b.x1);
      const g = v === "ground" ? this.groundAt?.(c) : typeof v === "number" ? v : typeof v === "function" ? (v as (x: number) => number)(c) : undefined;
      if (typeof g !== "number" || !Number.isFinite(g)) throw new PxError(`on is a stamp's id, "ground" (the scene's world.ground), a row, or a profile([x0, y0, x1, y1, ...]), got ${JSON.stringify(v)}`);
      return { x: dx, y: g - this.oy - 1 - b.y1 + dy, rel: { knobs: [] } };
    }
    if (kind === "along") {
      const [path, s, u = 0] = Array.isArray(v) ? v : [];
      const L = typeof path === "function" && typeof (path as { point?: unknown }).point === "function" ? path as ReturnType<typeof lane> : Array.isArray(path) ? lane(path) : undefined;
      if (!L) throw new PxError(`along is [points [x0, y0, x1, y1, ...] or a lane(), s px along it, u px to its right], got ${JSON.stringify(v)}`);
      const at = (s2: number, u2: number) => L.point(s2, u2), p = at(num(s, "s"), num(u, "u"));
      const step = (q: [number, number]): [number, number] => [q[0] - p[0], q[1] - p[1]];
      return { x: p[0] - this.ox + dx, y: p[1] - this.oy + dy, rel: { knobs: [
        { key: "along", i: 1, label: "along s", move: (d) => step(at(s + d, u)) },
        { key: "along", i: 2, label: "along u", move: (d) => step(at(s, u + d)) }] } };
    }
    // apart: where it stands, moved out of the other's box (and gap px more) the shorter way
    const [id, gap = 0] = Array.isArray(v) ? v : [v];
    const r = other(id), g = num(gap, "its gap");
    let x = dx, y = dy;
    const out = [b.x1 + x - (r.x0 - g - 1), r.x1 + g + 1 - (b.x0 + x), b.y1 + y - (r.y0 - g - 1), r.y1 + g + 1 - (b.y0 + y)];
    if (out.every((m) => m > 0)) {
      const m = Math.min(...out), k = out.indexOf(m);
      if (k < 2) x += k ? m : -m; else y += k === 3 ? m : -m;
    }
    return { x, y, rel: { knobs: [] } };
  }

  /**
   * `src` with its smear under it (Saint11's motion blur: the silhouette swept from where it was to where
   * it is, in one light key), as one image whose pivot stays on `src`'s, so a sorted layer orders it as one.
   */
  private smeared(src: Img, smear: unknown, x: number, y: number): Img {
    const spec = Array.isArray(smear) ? { from: smear } : smear as { from?: unknown; c?: unknown };
    const from = spec?.from;
    if (!(Array.isArray(from) && from.length === 2 && from.every(Number.isFinite)) || (spec.c !== undefined && typeof spec.c !== "string"))
      throw new PxError(`smear is [x, y] where it was (as the stamp's x, y), or { from: [x, y], c: "key" }, got ${JSON.stringify(smear)}`);
    const dx = Math.round(from[0] - x), dy = Math.round(from[1] - y);
    // the key: the one given, else the sprite's lightest color
    let col: Color | null = spec.c !== undefined ? this.color(spec.c as string) : null;
    if (col === null) for (const c of src.data) if ((c & 255) >= 128 && (col === null || oklab(c)[0] > oklab(col)[0])) col = c;
    const cx = Math.max(0, -dx), cy = Math.max(0, -dy), out = new Img(src.w + Math.abs(dx), src.h + Math.abs(dy));
    const n = Math.max(1, 2 * Math.max(Math.abs(dx), Math.abs(dy)));
    for (let s = 0; s <= n; s++) {
      const ox = cx + Math.round((dx * (n - s)) / n), oy = cy + Math.round((dy * (n - s)) / n);
      for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) if ((src.data[j * src.w + i] & 255) >= 128) out.data[(oy + j) * out.w + ox + i] = col!;
    }
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) { const c = src.data[j * src.w + i]; if ((c & 255) >= 128) out.data[(cy + j) * out.w + cx + i] = c; }
    const [px, py] = src.pivot ?? [0, 0];
    out.pivot = [px + cx, py + cy];
    return out;
  }

  /**
   * Put `src` at a place between pixels (sub: true), as pixel artists draw a part half a pixel
   * along. From a third to two thirds of the way it stays at the place it comes from (`dir`, the way
   * it moves: [1, 1] right and down, -1 left or up), and its edges move instead of it:
   * - with an outline (its edge pixel unlike the one behind it), it pushes into its own outline: the
   *   outline ahead takes the key between it and the fill, the fill behind the outline it leaves
   *   takes the key between it and that outline; the silhouette stays (works on clear, as a game
   *   sprite is drawn);
   * - without one, half a pixel of it spills past its edge ahead over what's painted there, in the key
   *   between the two (nothing over clear).
   * The keys: a key between the two in a ramp that holds both, else the palette's nearest their
   * middle (see betweenKey). Nearer a whole place, it's there.
   */
  private subPut(src: Img, x: number, y: number, dir: [number, number] = [1, 1]): void {
    const sx = dir[0] < 0 ? -1 : 1, sy = dir[1] < 0 ? -1 : 1;
    const fx = x - Math.floor(x), fy = y - Math.floor(y), mx = fx >= 1 / 3 && fx <= 2 / 3, my = fy >= 1 / 3 && fy <= 2 / 3;
    // in the middle it's at the place it comes from: the lower one moving right or down, the higher one moving left or up
    const bx = mx ? (sx > 0 ? Math.floor(x) : Math.ceil(x)) : Math.round(x), by = my ? (sy > 0 ? Math.floor(y) : Math.ceil(y)) : Math.round(y);
    this.put(src, bx, by);
    if (!mx && !my) return;
    const opaque = (c: Color) => (c & 255) >= 128, own = (i: number, j: number) => i >= 0 && j >= 0 && i < src.w && j < src.h && opaque(src.data[j * src.w + i]);
    const at = (i: number, j: number) => src.data[j * src.w + i];
    const set = new Map<string, [number, number, Color]>();
    const steps: [number, number][] = [];
    if (mx) steps.push([sx, 0]);
    if (my) steps.push([0, sy]);
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) {
      if (!own(i, j)) continue;
      const c = at(i, j);
      for (const [dx, dy] of steps) {
        // its edge ahead: an outline it pushes into, or nothing, where it spills
        if (!own(i + dx, j + dy)) {
          if (own(i - dx, j - dy) && at(i - dx, j - dy) !== c) {
            const m = betweenKey(this.pal, c, at(i - dx, j - dy));
            if (m !== null) set.set(`${i},${j}`, [i, j, m]);
          } else if (!set.has(`${i + dx},${j + dy}`)) {
            const X = bx + i + dx, Y = by + j + dy, k = this.index(X, Y), under = k < 0 ? TRANSPARENT : this.img.data[k];
            const m = opaque(under) ? betweenKey(this.pal, c, under) : null;
            if (m !== null) set.set(`${i + dx},${j + dy}`, [i + dx, j + dy, m]);
          }
        }
        // the outline behind, that it leaves: the fill next to it darkens toward it
        if (!own(i - dx, j - dy) && own(i + dx, j + dy) && at(i + dx, j + dy) !== c) {
          const m = betweenKey(this.pal, at(i + dx, j + dy), c);
          if (m !== null && !set.has(`${i + dx},${j + dy}`)) set.set(`${i + dx},${j + dy}`, [i + dx, j + dy, m]);
        }
      }
    }
    // going both ways, a convex corner of a part that spills: its corner pixel too
    if (mx && my) for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) {
      if (!own(i, j) || own(i + sx, j) || own(i, j + sy) || own(i + sx, j + sy) || (own(i - sx, j) && at(i - sx, j) !== at(i, j))) continue;
      const X = bx + i + sx, Y = by + j + sy, k = this.index(X, Y), under = k < 0 ? TRANSPARENT : this.img.data[k];
      const m = opaque(under) ? betweenKey(this.pal, at(i, j), under) : null;
      if (m !== null && !set.has(`${i + sx},${j + sy}`)) set.set(`${i + sx},${j + sy}`, [i + sx, j + sy, m]);
    }
    for (const [i, j, m] of set.values()) this.plot(bx + i, by + j, m);
    // half a pixel along and nothing to show it: it would read as standing still
    if (!set.size) this.res.warn?.(`'${this.owner?.name ?? "?"}': a stamp half a pixel along drew no in-between tone: the part has no outline to push into and spills over the clear, or no key lies between its colors and what it meets (a ramp through both); give it an outline or a ramp, or stamp it at a whole pixel`, this.loc ?? this.owner?.loc);
  }

  /**
   * Put a placed asset's pivot on (x, y): drawn now, or in a sorted layer queued and drawn on
   * flush() by y (where it stands, or explicit sortY; ties broken by z, then call order) or z.
   */
  private place(src: Img, x: number, y: number, def: [number, number], ok?: Pred, z = 0, name?: string, sub?: [number, number], meta?: Pick<Placement, "id" | "loc" | "rel" | "code">, sortY?: number): void {
    if (!this.sorted) return this.putAt(src, x, y, def, ok, name, sub, meta);
    if (!Number.isFinite(z)) throw new PxError(`z must be a number, got ${JSON.stringify(z)}`);
    if (sortY !== undefined && !Number.isFinite(sortY)) throw new PxError(`sortY must be a number, got ${JSON.stringify(sortY)}`);
    // Drawn later, in order: keep the clip that was active at the call.
    const clip = this.clipPred, q = this.sorted.queue, byY = this.sorted.by === "y", row = sortY ?? y;
    q.push({ key: byY ? row : z, tie: byY ? z : 0, seq: q.length, draw: () => {
      const prev = this.clipPred;
      this.clipPred = clip;
      try { this.putAt(src, x, y, def, ok, name, sub, meta && byY ? { ...meta, sort: row } : meta); } finally { this.clipPred = prev; }
    } });
  }

  /** Draw the stamps a sorted layer queued: by key (y or z), ties by z (in sort: "y") then call order. */
  flush(): void {
    if (!this.sorted) return;
    const q = this.sorted.queue.splice(0).sort((a, b) => a.key - b.key || a.tie - b.tie || a.seq - b.seq);
    for (const d of q) d.draw();
  }

  /** "id.socket" -> canvas coords of that socket of an earlier placement, plus (dx, dy). */
  private socketAt(at: string, dx: number, dy: number): [number, number] {
    const i = typeof at === "string" ? at.lastIndexOf(".") : -1;
    if (i <= 0 || i === at.length - 1) throw new PxError(`at must be "placement.socket" (e.g. "body.shoulder"), got ${JSON.stringify(at)}`);
    const id = at.slice(0, i), name = at.slice(i + 1), p = this.placed?.get(id);
    if (!p) throw new PxError(`at "${at}": nothing placed as '${id}' yet in this asset; stamp it first (an earlier layer counts), or name a placement with { id }`);
    const s = p.sockets?.[name];
    if (!s) throw new PxError(`at "${at}": '${id}' has no socket '${name}'` + (p.sockets ? `; it has: ${Object.keys(p.sockets).join(", ")}` : `; give its asset { sockets: { ${name}: [x, y] } }`));
    return [p.x + s[0] - this.ox + dx, p.y + s[1] - this.oy + dy];
  }

  tile(name: string, x: number, y: number, cols = 1, rows = 1, opts?: PlaceOpts): void {
    const step = this.res.image(this.res.candidates(name)[0], 0, 0, false);
    const isBlob = opts?.cast === "ellipse" || (!!opts?.cast && typeof opts.cast === "object" && !Array.isArray(opts.cast) && !("from" in opts.cast));
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const tx = x + c * step.w, ty = y + r * step.h;
        const img = this.asset(name, opts, tx, ty, true);
        if (isBlob && img.pivot) {
          const [px, py] = step.pivot ?? [0, 0];
          this.put(img, tx + Math.floor(px) - Math.floor(img.pivot[0]), ty + Math.floor(py) - Math.floor(img.pivot[1]));
        } else this.put(img, tx, ty);
      }
  }

  /** Tile `name` over an area; edge tiles are cut to fit. */
  pattern(name: string, x: number, y: number, w: number, h: number, opts?: PlaceOpts): void {
    const step = this.res.image(this.res.candidates(name)[0], 0, 0, false);
    for (let ty = y; ty < y + h; ty += step.h)
      for (let tx = x; tx < x + w; tx += step.w) {
        let src = this.asset(name, opts, tx, ty, true);
        const cw = Math.min(src.w, x + w - tx), ch = Math.min(src.h, y + h - ty);
        if (cw < src.w || ch < src.h) src = src.sub(0, 0, cw, ch);
        this.put(src, tx, ty);
      }
  }

  /**
   * 9-slice: draw an asset with `slice` margins at any size w x h. Corners stay as drawn; edges and
   * center repeat (never stretch, so pixels keep their shape).
   */
  panel(name: string, x: number, y: number, w: number, h: number, opts?: PlaceOpts): void {
    const src = this.asset(name, opts, x, y, true);
    if (!src.slice) throw new PxError(`panel: '${name}' has no slice margins: give it { slice: n } or { slice: [left, top, right, bottom] }`);
    const [l, t, r, b] = src.slice, cw = src.w - l - r, ch = src.h - t - b;
    w = Math.floor(w); h = Math.floor(h);
    if (w < l + r || h < t + b) throw new PxError(`panel: ${w}x${h} is smaller than '${name}'s corners (${l + r}x${t + b})`);
    const sx = (v: number, size: number, a: number, z: number, mid: number) => (v < a ? v : v >= size - z ? mid + a + z - (size - v) : a + ((v - a) % mid));
    const out = new Img(w, h);
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) out.data[yy * w + xx] = src.get(sx(xx, w, l, r, cw), sx(yy, h, t, b, ch));
    this.put(out, x, y);
  }

  /** Frame metadata set via `c.setData(...)` on an asset (without joining an anim's loop to this canvas's clock). */
  data(name: string, frame?: number): Record<string, unknown> | undefined {
    const pick = this.res.candidates(name)[0];
    let t = 0;
    if (frame !== undefined) {
      if (!Number.isInteger(frame) || frame < 0) throw new PxError(`c.data(name, frame): frame must be a non-negative integer, got ${JSON.stringify(frame)}`);
      const tl = this.res.timeline(pick, this.seed);
      if (tl) t = frameStart(tl, frame);
    }
    const img = this.res.image(pick, this.seed, t, false);
    return img.info ? { ...img.info } : undefined;
  }

  /** Character map of tiles: tilemap(`gg\ndd`, { map: { g: "grass" }, size: 16 }). */
  tilemap(str: string, opts: TilemapOpts): void {
    if (typeof str !== "string") throw new PxError("tilemap(str, { map, size }) needs the map string first");
    if (!opts?.map) throw new PxError("tilemap needs { map: { char: assetName } }");
    if (opts.corners && opts.sides) throw new PxError("tilemap: give either corners or sides, not both");
    const x0 = opts.x ?? 0, y0 = opts.y ?? 0;
    let cells: { r: number; i: number; name: string }[] = [], cols = 0, rowCount = 0;
    if (opts.corners) {
      const r = cornerTiles(str, opts, (n) => this.res.has(n));
      cells = r.cells; cols = r.cols; rowCount = r.rows;
    } else if (opts.sides) {
      const r = sideTiles(str, opts, (n) => this.res.has(n));
      cells = r.cells; cols = r.cols; rowCount = r.rows;
    } else {
      if (typeof opts.map === "string") throw new PxError(`tilemap: map "${opts.map}" as a name prefix needs { corners: ... } or { sides: ... }; a tile map takes { map: { char: assetName } } or (ch, col, row) => assetName`);
      const map = opts.map, rows = gridRows(str);
      rowCount = rows.length;
      cols = Math.max(0, ...rows.map((row) => [...row].length));
      if (opts.iso && !(opts.w && opts.h)) throw new PxError("tilemap { iso: true } needs the floor diamond's size: { w: 32, h: 16 }");
      rows.forEach((row, r) => {
        [...row].forEach((ch, i) => {
          if (ch === "." || ch === " ") return;
          const name = typeof map === "function" ? map(ch, i, r) : map[ch];
          if (!name) {
            if (typeof map === "function") return;
            throw new PxError(`tilemap: no tile for '${ch}' (row ${r}, col ${i}); map has: ${Object.keys(map).join(" ")}`);
          }
          cells.push({ r, i, name });
        });
      });
    }
    // Record what lands in each cell, for exporting the map (Tiled).
    const first = cells.length ? this.res.image(this.res.candidates(cells[0].name)[0], 0, 0, false) : undefined;
    const layer: TileLayer = { name: this.layerName ?? "tilemap", iso: !!opts.iso, cols, rows: rowCount,
      tw: opts.w ?? opts.size ?? first?.w ?? 0, th: opts.h ?? opts.size ?? first?.h ?? 0, x: x0, y: y0, cells: new Array(cols * rowCount) };
    this.maps?.push(layer);
    if (opts.iso) {
      // Columns run down-right, rows down-left; back to front, so nearer tiles cover farther ones.
      // A tile's top-left sits on its diamond's top-left; a tile with a pivot stands it on the
      // diamond's center (trees, props).
      const w = opts.w!, h = opts.h!;
      cells.sort((a, b) => a.i + a.r - (b.i + b.r) || a.r - b.r);
      for (const { r, i, name } of cells) {
        const tx = x0 + ((i - r) * w) / 2, ty = y0 + ((i + r) * h) / 2, src = this.asset(name, opts, tx, ty, true);
        layer.cells[r * cols + i] = src;
        if (src.pivot) this.putAt(src, tx + w / 2, ty + h / 2, [0, 0]);
        else this.put(src, tx, ty);
      }
      return;
    }
    for (const { r, i, name } of cells) {
      const step = opts.w && opts.h ? null : this.res.image(this.res.candidates(name)[0], 0, 0, false);
      const tx = x0 + i * (opts.w ?? opts.size ?? step!.w), ty = y0 + r * (opts.h ?? opts.size ?? step!.h);
      const src = this.asset(name, opts, tx, ty, true);
      layer.cells[r * cols + i] = src;
      this.put(src, tx, ty);
    }
  }

  /** Brush: `count` random picks of `name` centered at random points in the area. */
  scatter(name: string, x: number, y: number, w: number, h: number, count: number, opts: ScatterOpts = {}): void {
    const r = rng(hash(x * 31 + w, y * 17 + h, (opts.seed ?? 0) + this.seed));
    const on = this.maskAt(opts.on, opts.below);
    let ok = on;
    if (opts.near !== undefined) {
      // also within `within` px of a pixel in the `near` keys: grass along a path, moss at a rock's foot
      const near = this.maskAt(opts.near, opts.below), d = opts.within ?? 2, k = Math.ceil(d);
      if (!(d >= 0)) throw new PxError(`scatter: within must be a distance in px, got ${opts.within}`);
      ok = (cx, cy) => {
        if (!on(cx, cy)) return false;
        for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) if (dx * dx + dy * dy <= d * d && near(cx + dx, cy + dy)) return true;
        return false;
      };
    }
    let placed = 0, tries = 0;
    if (opts.even && (opts.on !== undefined || opts.near !== undefined)) {
      // Over a mask: the grid sized so about `count` of its cells hold some of it, a pick at a spot of
      // it in each (a grid over the whole area leaves most cells off a thin mask, and `count` lies).
      const xs: number[] = [], ys: number[] = [];
      for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) if (ok(cx, cy)) { xs.push(cx); ys.push(cy); }
      const grid = (s: number) => {
        const cols = Math.max(1, Math.round(w / s)), rows = Math.max(1, Math.round(h / s)), cells = new Map<number, number[]>();
        xs.forEach((cx, k) => {
          const c = Math.floor(((ys[k] - y) * rows) / h) * cols + Math.floor(((cx - x) * cols) / w), l = cells.get(c);
          if (l) l.push(k); else cells.set(c, [k]);
        });
        return cells;
      };
      let lo = 0.5, hi = Math.max(w, h);
      for (let k = 0; k < 30; k++) { const s = (lo + hi) / 2; if (grid(s).size >= count) lo = s; else hi = s; }
      // the grid jumps a few cells at a time: take count of them, spread along the rows
      const cells = [...grid(lo).values()], n = Math.min(count, cells.length);
      for (let i = 0; i < n; i++) {
        const l = cells[Math.floor((i * cells.length) / n)], k = l[Math.floor(r() * l.length)];
        this.place(this.asset(name, opts, xs[k], ys[k], true), xs[k], ys[k], [0.5, 0.5], opts.clip ? on : undefined, 0, name);
        placed++;
      }
      tries = count * 30;
    } else if (opts.even) {
      // One pick per cell of a grid sized to `count`, at a random spot inside it: spread evenly over
      // the whole area, never in rows (pure random clumps and leaves holes).
      const s = Math.sqrt((w * h) / count), cols = Math.max(1, Math.round(w / s)), rows = Math.max(1, Math.round(h / s));
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++)
          for (let t = 0; t < 30; t++) {
            const cx = x + Math.floor(((i + r()) * w) / cols), cy = y + Math.floor(((j + r()) * h) / rows);
            if (!ok(cx, cy)) continue;
            this.place(this.asset(name, opts, cx, cy, true), cx, cy, [0.5, 0.5], opts.clip ? on : undefined, 0, name);
            placed++;
            break;
          }
      tries = count * 30;
    }
    while (placed < count && tries < count * 30) {
      tries++;
      const cx = x + Math.floor(r() * w), cy = y + Math.floor(r() * h);
      if (!ok(cx, cy)) continue;
      this.place(this.asset(name, opts, cx, cy, true), cx, cy, [0.5, 0.5], opts.clip ? on : undefined, 0, name);
      placed++;
    }
    // A brush that silently paints nothing is the usual sign of an empty layer under `on`.
    if ((opts.on !== undefined || opts.near !== undefined) && count > 0 && placed === 0)
      throw new PxError(`scatter: ${opts.on !== undefined ? `'on: ${opts.on}'` : "nothing"}${opts.near !== undefined ? ` within ${opts.within ?? 2} px of '${opts.near}'` : ""} matched nothing in [${x}, ${y}, ${w}, ${h}] (0 of ${count} placed)` +
        (opts.below || !this.layerName ? "" : "; a layer starts empty: add below: true to read the layers under it"));
  }

  /** Grid string at (x, y): one char per pixel; "." keeps, "_" erases; optional `{ flip: "x" | "y" | "xy" }`. */
  grid(x: number, y: number, s: string, opts?: { flip?: "x" | "y" | "xy" }): void {
    const flip = opts?.flip;
    if (flip !== undefined && flip !== "x" && flip !== "y" && flip !== "xy")
      throw new PxError(`grid: flip must be "x", "y" or "xy", got ${JSON.stringify(flip)}`);
    const raw = gridRows(String(s));
    const maxW = flip === "x" || flip === "xy" ? Math.max(0, ...raw.map((r) => [...r].length)) : 0;
    const rows = flip === "y" || flip === "xy" ? raw.slice().reverse() : raw;
    rows.forEach((row, r) => {
      const chars = [...row];
      if (flip === "x" || flip === "xy") {
        while (chars.length < maxW) chars.push(".");
        chars.reverse();
      }
      chars.forEach((ch, i) => {
        if (ch === "." || ch === " ") return;
        let c: Resolved;
        try { c = this.color(ch); } catch (e) {
          throw new PxError(`${(e as Error).message} at grid row ${r}, col ${i}`);
        }
        this.plot(x + i, y + r, c);
      });
    });
  }

  /**
   * Runs at absolute x, row by row: `{ 30: [[19, "3H3"], [23, "deeR"]] }`. Same keys as grid
   * ("." keeps, "_" erases), but nothing is counted: each run starts where it says.
   */
  runs(rows: Record<string, unknown>): void {
    for (const [ys, list] of Object.entries(rows)) {
      const y = Number(ys);
      if (!Number.isInteger(y) || !Array.isArray(list))
        throw new PxError(`runs: each row is y: [[x, "chars"], ...], got ${JSON.stringify(ys)}: ${JSON.stringify(list)}`);
      list.forEach((run, i) => {
        if (!Array.isArray(run) || run.length !== 2 || !Number.isInteger(run[0]) || typeof run[1] !== "string")
          throw new PxError(`runs: row ${y}, run ${i + 1} must be [x, "chars"], got ${JSON.stringify(run)}`);
        [...(run[1] as string)].forEach((ch, k) => {
          if (ch === ".") return;
          let c: Resolved;
          try { c = this.color(ch); } catch (e) { throw new PxError(`${(e as Error).message} in runs row ${y}, run ${i + 1}`); }
          this.plot((run[0] as number) + k, y, c);
        });
      });
    }
  }

  /**
   * A pose skeleton as a guide: bones as lines, joints as dots. `joints` maps names to [x, y] or
   * [x, y, score] (pose() in an art file reads them from a pose detector's JSON).
   */
  pose(joints: Record<string, unknown>, opts: PoseOpts = {}): void {
    const { x = 0, y = 0, scale = 1, color = "R", joint = "Y", min = 0 } = opts;
    const at = (n: string): [number, number] | undefined => {
      const j = joints[n] as number[] | undefined;
      if (!Array.isArray(j) || !Number.isFinite(j[0]) || !Number.isFinite(j[1]) || (j.length > 2 && j[2] < min)) return undefined;
      return [Math.round(j[0] * scale + x), Math.round(j[1] * scale + y)];
    };
    for (const [a, b] of opts.bones ?? POSE_BONES) {
      const p = at(a), q = at(b);
      if (p && q) this.line(p[0], p[1], q[0], q[1], (opts.sides && sideColor(a, b)) || color);
    }
    if (joint) for (const n of Object.keys(joints)) { const p = at(n); if (p) this.px(p[0], p[1], joint); }
  }

  /** Hanging cable sagging `sag` px; `hang` stamps an asset/group under it every `every` px. */
  wire(x0: number, y0: number, x1: number, y1: number, sag: number, c: string, opts: WireOpts = {}): void {
    const at = (t: number): [number, number] => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + sag * 4 * t * (1 - t)];
    // sampled finer than a pixel, so the path steps one pixel at a time; from each end to the middle, a half
    // rounding toward it, so a level wire comes out symmetric
    const n = 2 * (Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + Math.abs(sag) * 2 + 1), mid = (x0 + x1) / 2;
    const half = (from: number) => {
      const p: [number, number][] = [];
      for (let i = 0; i <= n; i++) { const [fx, fy] = at(from + ((0.5 - from) * i) / n); addPerfect(p, fx < mid ? Math.round(fx) : -Math.round(-fx), fy); }
      return p;
    };
    const path = half(0);
    for (const [x, y] of half(1).reverse()) addPerfect(path, x, y);
    const col = this.color(c);
    for (const [x, y] of path) this.plot(x, y, col);
    if (!opts.hang || x1 === x0) return;
    const every = opts.every ?? 6, span = Math.abs(x1 - x0), dir = Math.sign(x1 - x0);
    for (let d = opts.start ?? Math.floor(every / 2); d < span; d += every) {
      const [, fy] = at(d / span);
      const hx = x0 + dir * d, hy = Math.round(fy);
      const src = this.asset(opts.hang, opts, hx, hy, true);
      this.putAt(src, hx, hy + 1, [0.5, 0], undefined, opts.hang);
    }
  }

  /** Light source at (x, y): lights the scene when a lighting() item runs; travels with stamps. */
  lamp(x: number, y: number, opts: LampOpts = {}): void {
    const c = this.color(opts.color ?? "#fff");
    if (c === null || c === TRANSPARENT) throw new PxError(`lamp color must be a visible color, got '${opts.color}'`);
    const r = opts.r ?? 32;
    if (!(r > 0)) throw new PxError(`lamp r must be > 0, got ${r}`);
    (this.img.lamps ??= []).push({ x: this.ox + Math.floor(x), y: this.oy + Math.floor(y), r, color: c, power: opts.power ?? 1, z: opts.z ?? 8 });
  }

  /** Generate surface normals for this canvas's opaque pixels (see normals.ts). */
  bump(shape: BumpOpts["shape"] = "dome", opts: BumpOpts = {}): void {
    if (this.mirrored) throw new PxError("bump in a twin would put the relief's light on the wrong side: give the twin its own bump");
    const { w, h } = this.img, mask = new Uint8Array(w * h);
    const keys = this.maskAt(opts.on ?? "*"), inside = opts.where === undefined ? undefined : regionPred(opts.where);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const cx = x - this.ox, cy = y - this.oy;
        if (keys(cx, cy) && (!inside || inside(cx, cy)) && (!this.clipPred || this.clipPred(cx, cy))) mask[y * w + x] = 1;
      }
    bump(this.img, mask, { ...opts, shape });
  }

  /** Paint normals with a numpad grid: 8 faces up, 3 down-right, 5 the viewer; qweasdzxc are softer. */
  normals(x: number, y: number, s: string): void {
    if (this.mirrored) throw new PxError("normals in a twin would point the wrong way: give the twin its own");
    gridRows(String(s)).forEach((row, r) => {
      [...row].forEach((ch, i) => {
        let d;
        try { d = dirOf(ch); } catch (e) { throw new PxError(`${(e as Error).message} at row ${r}, col ${i}`); }
        const px = Math.floor(x) + i, py = Math.floor(y) + r;
        const k = this.index(px, py);
        if (d === null || (this.clipPred && !this.clipPred(px, py)) || k < 0) return;
        if (d === "none") { if (this.img.norm) this.img.norm[k * 3 + 2] = 0; }
        else setNormal(this.img.normals(), k, d[0], d[1], d[2]);
      });
    });
  }

  /** Text in the built-in 3x5 font. */
  /** `c` a key, or each letter's: (i, ch) => key (null: not drawn, its place kept), i counting the letters, not the line breaks. */
  text(x: number, y: number, s: string, c: string | ((i: number, ch: string) => string | null | undefined), opts: TextOpts = {}): void {
    if (this.mirrored) throw new PxError("text in a twin would read backwards: letter the twin on its own, or keep the sign out of what's mirrored");
    s = String(s);
    this.lettered();
    if (opts.shadow) this.text(x + 1, y + 1, s, opts.shadow, { ...opts, shadow: undefined });
    const each = typeof c === "function" ? c : undefined, one = each ? null : this.color(c as string);
    const sc = opts.scale ?? 1, gap = opts.gap ?? 1, lead = opts.lead ?? 1;
    const g = opts.font ? this.res.glyphs(opts.font) : glyph, lineH = g(" ").length;
    let ly = y, i = 0;
    for (const line of s.split("\n")) {
      const lw = lineWidth(line, opts, g);
      let cx = opts.align === "c" ? x - Math.floor(lw / 2) : opts.align === "r" ? x - lw + 1 : x;
      for (const ch of line) {
        const rows = g(ch), k = each?.(i++, ch), col = each ? (k == null ? null : this.color(k)) : one;
        rows.forEach((row, r) => {
          for (let b = 0; b < row.length; b++)
            if (row[b] === "#")
              for (let yy = 0; yy < sc; yy++) for (let xx = 0; xx < sc; xx++) this.plot(cx + b * sc + xx, ly + r * sc + yy, col);
        });
        cx += (rows[0].length + gap) * sc;
      }
      ly += (lineH + lead) * sc;
    }
  }

  /**
   * A dialogue box as a game draws one over whoever speaks: `title` over `lines` in the 9-slice `panel`,
   * sized to them, off to one `side` of (x, y) (art px; 1 right, -1 left), its `tail` down to it (the
   * tail's top rows over the panel's bottom border); a `rule` (9-slice) under the title, the prompt
   * `more` in its lower right corner (an anim at frame `t`, the frames since it opened: its blink its
   * own frames). In pixels of max(1, round(k × unit)) px: finer than the art's at a size.
   */
  /**
   * A labelled contact sheet: rows of assets side by side, each `gap` px from the next, from `at` (the
   * first one's size a cell); an entry `[name, label]` writes the label in its top left corner, 3 px in,
   * in `key`; `head` a title over each column (2 px in, on row `y`, default 8 over the first row), `side`
   * one left of each row (at `x`, default 2, by its middle).
   */
  cells(rows: unknown[][], o: { at?: [number, number]; gap?: number; key?: string; head?: { names: string[]; y?: number; key?: string }; side?: { names: string[]; x?: number; key?: string } } = {}): void {
    const entry = (e: unknown) => (Array.isArray(e) ? e : [e]) as [string, (string | number)?];
    if (!Array.isArray(rows) || !rows.length || !rows.every((r) => Array.isArray(r) && r.every((e) => typeof entry(e)[0] === "string")) || (o.head && !Array.isArray(o.head.names)) || (o.side && !Array.isArray(o.side.names)))
      throw new PxError(`cells([[name or [name, label], ...], ...], { at, gap, key, head: { names, y, key }, side: { names, x, key } }): rows of assets, got ${JSON.stringify(rows)?.slice(0, 120)}`);
    const [x0, y0] = o.at ?? [0, 0], gap = o.gap ?? 2, { w, h } = this.size(entry(rows[0][0])[0]), key = o.key ?? "w";
    const X = (i: number) => x0 + i * (w + gap), Y = (j: number) => y0 + j * (h + gap);
    o.head?.names.forEach((n, i) => this.text(X(i) + 2, o.head!.y ?? y0 - 8, n, o.head!.key ?? key));
    rows.forEach((row, j) => {
      if (o.side?.names[j] !== undefined) this.text(o.side.x ?? 2, Y(j) + 2 + h / 2, o.side.names[j], o.side.key ?? key);
      row.forEach((e, i) => {
        const [name, label] = entry(e);
        this.stamp(name, X(i), Y(j));
        if (label !== undefined) this.text(X(i) + 3, Y(j) + 3, String(label), key);
      });
    });
  }

  bubble(x: number, y: number, title: string | number, lines: string | string[], o: BubbleOpts): void {
    if (typeof o?.panel !== "string") throw new PxError("bubble(x, y, title, lines, { panel, tail?, rule?, more?, font?, color?, side?, t?, unit?, pad? }): panel is a sprite with slice margins (a 9-slice)");
    const f = { font: o.font }, g = o.font ? this.res.glyphs(o.font) : glyph, lh = g(" ").length, name = String(title ?? ""), wd = (s: string) => lineWidth(s, {}, g);
    const ls = (Array.isArray(lines) ? lines : String(lines).split("\n")).map(String), [tc, lc] = Array.isArray(o.color) ? o.color : [o.color ?? "k", o.color ?? "k"];
    const P = this.asset(o.panel), tail = o.tail ? this.asset(o.tail) : undefined, more = o.more ? this.asset(o.more, { frame: o.t ?? 0 }) : undefined, rule = o.rule && name ? this.asset(o.rule) : undefined;
    if (!P.slice) throw new PxError(`bubble: panel '${o.panel}' has no slice margins: give it { slice: n }`);
    // the words after the rule's left end (a diamond), the prompt after the last line
    const [sl, st, sr, sb] = P.slice, pad = o.pad ?? 7, tx = pad + (rule?.slice ? rule.slice[0] + 1 : 0), top = name ? lh + 7 : 0;
    const w = Math.max(sl + sr, tx + wd(name) + pad, tx + Math.max(0, ...ls.map(wd)) + (more ? more.w + 4 : 0) + pad), h = Math.max(st + sb, 2 * pad + top + ls.length * (lh + 3) - 3);
    // the tail a fifth of the way in from the side the box goes out from, on its straight edge
    const tw = tail?.w ?? 1, th = tail ? tail.h - sb : 0, U = Math.max(1, Math.round(this.k * (o.unit ?? 1)));
    let at = Math.max(sl, Math.min(w - sr - tw, Math.round(((o.side ?? 1) < 0 ? 0.78 : 0.22) * w) - (tw >> 1)));
    // kept inside the picture: the box slides along its tail (the tail stays on the speaker) as far as the tail goes
    const left = (a: number) => this.ox + Math.round(x * this.k - (a + (tw >> 1) + 0.5) * U), W = this.img.w;
    while (at > sl && left(at) < 0) at--;
    while (at < w - sr - tw && left(at) + w * U > W) at++;
    const off = ([["left", -left(at)], ["right", left(at) + w * U - W], ["top", -(this.oy + Math.round(y * this.k) - (h + th) * U)]] as const).filter(([, d]) => d > 0);
    // (by side only: a box following a speaker would say it once a frame)
    if (off.length) this.res.warn?.(`bubble: '${name || ls[0]}' runs off the picture's ${off.map(([s]) => s).join(" and ")}, its tail as far along it as it goes: turn its side, shorten its lines, or move it`, this.loc ?? this.owner?.loc);
    const sub = new Canvas(new Img(w, h + th), this.pal, this.res);
    sub.panel(o.panel, 0, 0, w, h);
    if (tail) sub.put(tail, at, h - sb);
    if (name) sub.text(tx, pad, name, tc, f);
    if (rule) sub.panel(o.rule!, pad, pad + lh + 2 - (rule.h >> 1), Math.max(tx - pad + wd(name) + 4, Math.round(0.6 * (w - 2 * pad))), rule.h);
    ls.forEach((l, i) => sub.text(tx, pad + top + i * (lh + 3), l, lc, f));
    if (more) sub.put(more, w - pad - more.w, h - pad - more.h + 1);
    this.put(sub.img.scale(U), Math.round(x * this.k - (at + (tw >> 1) + 0.5) * U), Math.round(y * this.k) - (h + th) * U);
    this.lettered();
  }
}

/**
 * A stamp's cast from a light at `from`, its base at (x, y): `[x, y]` on the horizon (a low sun),
 * straight away from it, `len` (1) a px of height; `[x, y, h]` h px over that ground point (a lamp, a
 * fire), the base's way from it over h, at most `len` long (longer, a light lower than the thing).
 */
function castAt(c: unknown, x: number, y: number): [number, number] {
  const o = c as { from?: number[]; len?: number };
  if (!(Array.isArray(o?.from) && (o.from.length === 2 || o.from.length === 3) && o.from.every(Number.isFinite)) || !(o.len === undefined || o.len > 0))
    throw new PxError(`cast is [kx, ky], or { from: [x, y] (a sun on the horizon) or [x, y, h] (a light h px over the ground at x, y), len? }, got ${JSON.stringify(c)}`);
  const len = o.len ?? 1, dx = x - o.from[0], dy = y - o.from[1];
  if (o.from.length === 2) { const d = Math.hypot(dx, dy); return [(len * dx) / d, (len * dy) / d]; }
  let kx = dx / o.from[2], ky = dy / o.from[2];
  const l = Math.hypot(kx, ky);
  if (l > len) { kx = (kx / l) * len; ky = (ky / l) * len; }
  return [kx, ky];
}

/** Start time (ms) of frame `n` of a timeline. */
export function frameStart(tl: Timeline, n: number): number {
  if (!tl.durations) return Math.max(0, Math.floor(n)) * tl.step;
  const d = tl.durations, count = tl.order ? Math.max(...tl.order) + 1 : d.length;
  // n counts drawn frames; reverse / pingpong show frame n first at another playback position.
  let k = ((Math.floor(n) % count) + count) % count;
  if (tl.order) k = tl.order.indexOf(k);
  let t = 0;
  for (let i = 0; i < k; i++) t += d[i];
  return t;
}

/**
 * foliage()'s tufts by default, small to big (6 to 13 px wide; + up, = as it is, - down): each a cluster of two or
 * three lobes, the light a patch on the upper left one, the shade a hook under them and a notch between, each
 * patch 3 px or more (no speck), about as much shade as light (the crown's tone kept): leaf clumps, not the
 * rings of the library lab's domes (bubble wrap). F5's, approved on the 128 px oak.
 */
const TUFTS = [`
  .++...
  ++==..
  =====-
  .===--
  ..---.`, `
  ..++....
  .++==++.
  =====+=-
  .=====--
  ..=---=.
  ...---..`, `
  ...++.....
  ..++==.++.
  .+====+==.
  =========-
  .======---
  ..-====--.
  ..------..`, `
  ...++...++..
  ..++==.++==.
  .+=====+====
  =======+====
  .======-===-
  ..====---=--
  ..-===--=--.
  ...-----....`, `
  ....+++......
  ..++===+.++..
  .+======++==.
  =====-======-
  .====---===--
  ..-==--==---.
  ...---..---..`];

/** Ops callable from art files; each top-level call can be traced as one painting step. */
export const OPS = [
  "px", "closeLine", "rect", "box", "line", "curve", "hline", "vline", "ellipse", "circ", "ring", "arc", "poly", "blob", "isobox", "fill",
  "dither", "grad", "noise", "recolor", "shade", "light", "relight", "form", "rampmap", "foliage", "warp", "effect",
  "stamp", "tile", "pattern", "panel", "tilemap", "scatter", "grid", "runs", "wire", "text", "bubble", "cells", "lamp", "bump", "normals", "pose", "plane", "terrain", "solids", "shadows", "mesh", "sprites3d", "surface", "voxels", "volume", "splats", "model3d", "decal", "draw3d", "capsule", "flame", "scroll", "clouds", "plume", "critters", "groundMarks", "smoke", "weather", "particles", "trail", "cast", "shake",
] as const;
export type OpName = (typeof OPS)[number];

// Wrap ops so only the outermost call reports to onOp (ring -> ellipse, text -> plot, ...).
for (const name of OPS) {
  const proto = Canvas.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const fn = proto[name];
  proto[name] = function (this: Canvas, ...args: unknown[]) {
    this._depth++;
    let ok = false;
    try {
      const r = fn.apply(this, args);
      ok = true;
      return r;
    } finally {
      this._depth--;
      if (ok && this._depth === 0 && this.onOp) this.onOp(name, args);
    }
  };
}

const CORNER_NAMES = ["top-left", "top-right", "bottom-left", "bottom-right"];

/** Perceived brightness of a color, 0..255. */
function luma(c: Color): number {
  return 0.2126 * ((c >>> 24) & 255) + 0.7152 * ((c >>> 16) & 255) + 0.0722 * ((c >>> 8) & 255);
}

/** Is a color's hue within [from, to] degrees (wrapping past 360)? Grays have no hue. */
function inHue(c: Color, [from, to]: [number, number]): boolean {
  const r = ((c >>> 24) & 255) / 255, g = ((c >>> 16) & 255) / 255, b = ((c >>> 8) & 255) / 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (d < 0.04) return false;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const a = ((from % 360) + 360) % 360, z = ((to % 360) + 360) % 360;
  return a <= z ? h >= a && h <= z : h >= a || h <= z;
}

/**
 * A map of tile corners -> the plain tile map and char map for the same tilemap: each tile's mask
 * (1 top-left + 2 top-right + 4 bottom-left + 8 bottom-right) as one hex char, "." where no tile.
 * A prefix map names <prefix><mask>; a mask with no such asset is an error, except 0 (left empty).
 */
function cornerTiles(str: string, opts: TilemapOpts, known: (name: string) => boolean): { cells: { r: number; i: number; name: string }[]; cols: number; rows: number } {
  if (opts.iso) throw new PxError("tilemap: corners work on the square grid only, not with iso");
  const rows = gridRows(str).map((r) => [...r]);
  const set = (ch: string | undefined) => ch !== undefined && (opts.corners === true ? ch !== "." && ch !== " " : (opts.corners as string).includes(ch));
  const resolve = (m: number, i: number, j: number) =>
    typeof opts.map === "function" ? opts.map(m, i, j) ?? undefined
      : typeof opts.map === "string" ? (known(opts.map + m) ? opts.map + m : undefined)
      : opts.map[m];
  const cells: { r: number; i: number; name: string }[] = [];
  let cols = 0;
  const rowCount = Math.max(0, rows.length - 1);
  for (let j = 0; j + 1 < rows.length; j++) {
    const w = Math.max(0, Math.max(rows[j].length, rows[j + 1].length) - 1);
    if (w > cols) cols = w;
    for (let i = 0; i < w; i++) {
      const m = (set(rows[j][i]) ? 1 : 0) | (set(rows[j][i + 1]) ? 2 : 0) | (set(rows[j + 1][i]) ? 4 : 0) | (set(rows[j + 1][i + 1]) ? 8 : 0);
      const n = resolve(m, i, j);
      if (!n) {
        if (m === 0 || typeof opts.map === "function") continue;
        const which = CORNER_NAMES.filter((_, b) => m & (1 << b)).join(" + ");
        throw new PxError(`tilemap: no tile for corner mask ${m} (${which} set) at tile row ${j}, col ${i}; map has: ${typeof opts.map === "string" ? opts.map + "<mask>" : Object.keys(opts.map).join(" ")}`);
      }
      cells.push({ r: j, i, name: n });
    }
  }
  return { cells, cols, rows: rowCount };
}

const SIDE_NAMES = ["N", "E", "S", "W"];
function sideTiles(str: string, opts: TilemapOpts, known: (name: string) => boolean): { cells: { r: number; i: number; name: string }[]; cols: number; rows: number } {
  if (opts.iso) throw new PxError("tilemap: sides work on the square grid only, not with iso");
  const rows = gridRows(str).map((r) => [...r]);
  const set = (ch: string | undefined) => ch !== undefined && (opts.sides === true ? ch !== "." && ch !== " " : (opts.sides as string).includes(ch));
  const resolve = (m: number, i: number, j: number) =>
    typeof opts.map === "function" ? opts.map(m, i, j) ?? undefined
      : typeof opts.map === "string" ? (known(opts.map + m) ? opts.map + m : undefined)
      : opts.map[m];
  const cells: { r: number; i: number; name: string }[] = [];
  const cols = Math.max(0, ...rows.map((r) => r.length));
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i < rows[j].length; i++) {
      if (!set(rows[j][i])) continue;
      // Open sides bitmask: 1 N (top open), 2 E (right open), 4 S (bottom open), 8 W (left open)
      const m = (!set(rows[j - 1]?.[i]) ? 1 : 0) | (!set(rows[j]?.[i + 1]) ? 2 : 0) | (!set(rows[j + 1]?.[i]) ? 4 : 0) | (!set(rows[j]?.[i - 1]) ? 8 : 0);
      const n = resolve(m, i, j);
      if (!n) {
        if (typeof opts.map === "function") continue;
        const which = SIDE_NAMES.filter((_, b) => m & (1 << b)).join(" + ") || "none";
        throw new PxError(`tilemap: no tile for open-side mask ${m} (${which} open) at tile row ${j}, col ${i}; map has: ${typeof opts.map === "string" ? opts.map + "<mask>" : Object.keys(opts.map).join(" ")}`);
      }
      cells.push({ r: j, i, name: n });
    }
  }
  return { cells, cols, rows: rows.length };
}

/** Does any pixel of the area pass the mask? */
function anyIn(ok: (x: number, y: number) => boolean, x: number, y: number, w: number, h: number): boolean {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (ok(xx, yy)) return true;
  return false;
}

// The key between two colors: in a ramp that holds both (a part's own shade toward its outline: the
// ink ends every ramp), the key halfway between them, or none when they're next to each other there;
// in no ramp, the palette's color nearest their middle (in OKLab), on the line from one to the other,
// a fifth to four fifths of the way and close to it (closer than study asks of a hand-picked one), of
// the colors the file chose; null when none is.
const BETWEEN = new WeakMap<Palette, { list: Color[]; memo: Map<string, Color | null> }>();
export function betweenKey(pal: Palette, a: Color, b: Color): Color | null {
  let entry = BETWEEN.get(pal);
  if (!entry) BETWEEN.set(pal, (entry = { list: pal.chosen(), memo: new Map() }));
  const { list, memo } = entry;
  const key = a < b ? `${a},${b}` : `${b},${a}`;
  if (memo.has(key)) return memo.get(key)!;
  for (const r of pal.ramps) {
    const cs = [...r].map((k) => pal.keys.get(k)), ia = cs.indexOf(a), ib = cs.indexOf(b);
    if (ia < 0 || ib < 0) continue;
    const lo = Math.min(ia, ib), hi = Math.max(ia, ib), mid = hi - lo > 1 ? cs[Math.floor((lo + hi) / 2)]! : null;
    memo.set(key, mid);
    return mid;
  }
  const A = oklab(a), B = oklab(b), ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], n2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  let best: Color | null = null, near = Infinity;
  if (n2 >= 0.15 ** 2) for (const c of list) {
    if (c === a || c === b || (c & 255) < 128) continue;
    const P = oklab(c), t = ((P[0] - A[0]) * ab[0] + (P[1] - A[1]) * ab[1] + (P[2] - A[2]) * ab[2]) / n2;
    const off = Math.hypot(P[0] - A[0] - t * ab[0], P[1] - A[1] - t * ab[1], P[2] - A[2] - t * ab[2]);
    const mid = Math.hypot(P[0] - (A[0] + B[0]) / 2, P[1] - (A[1] + B[1]) / 2, P[2] - (A[2] + B[2]) / 2);
    if (t > 0.2 && t < 0.8 && off < Math.min(0.15 * Math.sqrt(n2), 0.08) && mid < near) { near = mid; best = c; }
  }
  memo.set(key, best);
  return best;
}
