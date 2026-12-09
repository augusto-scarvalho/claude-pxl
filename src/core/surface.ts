// A distance field's surface drawn as pixel art (sdf.ts): each pixel a ray marched to the surface
// (sphere tracing), its material's ramp stepped by the light (a sun, its shadows inside the field, a
// sky from above, the creases darker), so tones come in clusters; an outline on the contour away from
// the light and a lit rim on the side toward it, as the nature kit's volumes are drawn; the normals
// written for normals()/lighting()/mesh(), the depth for post(), what isn't there left clear. Seen
// through a view: from the side (3/4, 20 degrees down), from the top, in isometric 2:1, any of them
// turned (yaw), all orthographic, `ppm` px to the meter; or through a perspective() camera (mesh()'s),
// the field standing in its world `at` [x, z, up]: there it is drawn behind what is nearer the eye
// (the depth mesh() leaves), its shadow falls on what is drawn, and with `pixel: K` a ray to each
// K x K block, the size of a sprite's pixel in an HD picture. A voxel grid (grids.ts) is drawn the same
// way, its rays stepping cell to cell (voxels()); in iso and top it is laid on the pixel grid, a cube
// `px` wide drawn the same everywhere (2:1 iso: its top half as tall as it is wide, its sides as tall;
// top: a 3/4 view from above and in front, its top and its front face), a tone to each face.
import { type Color, LIN, TRANSPARENT, fromLinear } from "./color.ts";
import { PxError } from "./errors.ts";
import { type Img, clearVram } from "./image.ts";
import { setNormal } from "./normals.ts";
import type { Palette } from "./palette.ts";
import { type Perspective, type View, perspective, scaled } from "./perspective.ts";
import { type Clock, type Compiled, Sdf, type V3, article, boundsOf, compile, isEmpty } from "./sdf.ts";
import { Voxels, sizeOf, voxelize } from "./grids.ts";
import { atPpm, drawnPpm } from "./builders.ts";
import { type Lit, shine } from "./sunlight.ts";

/** A view: a name, or { kind, yaw, pitch, origin, grid } (`origin`: where the world's [0, 0, 0] lands, px; with it `at` is [x, y, z] m; `grid`: on voxels' pixel grid), or a perspective() view. */
export type SurfaceView = "side" | "top" | "iso" | { kind?: "side" | "top" | "iso"; yaw?: number; pitch?: number; origin?: [number, number]; grid?: boolean } | View;
/**
 * A material: its ramp dark to light; `shine` a glint where the light reflects toward the eye (0..1);
 * `strokes` its sunlit part a step lighter in strokes that far apart (m), a quarter of that wide, across
 * the way round its upright (needles along a branch); `hem` px of it hanging in points under it where
 * nothing is below, every other column, a step darker a px (a conifer's tiers); `emit` self-luminous
 * (true or 0..1: keeps its own ramp colors under `light: "mesh"` and marks the emission map for bloom)
 */
export interface SurfaceMat { ramp: string | string[]; shine?: number; strokes?: number; hem?: number; emit?: boolean | number; /** true: flatten per-pixel checker speckle on thin (1-2 px) parts by snapping each part's pixels of this material to their dominant tone */ flat?: boolean; /** true: two-sided foliage translucency (abs(dot(n, L)) + 50% shadow attenuation + softer AO) */ leaf?: boolean }
export interface SurfaceOpts {
  view?: SurfaceView;
  /** px to the meter (an orthographic view; default 16) */
  ppm?: number;
  /** an orthographic view: where the field's origin lands, [x, y] px (default the middle of the bottom edge, pivot "bottom"), or [x, y, z] m in the view's world (its `origin` where [0, 0, 0] lands), so things drawn on one canvas stand at their depths; through a camera: where it stands, [x, z, up] m */
  at?: number[];
  /** its materials' ramps, dark to light ("asdf" or keys), or { ramp, shine (a glint where the light reflects toward the eye, 0..1) }; what has no material takes the first */
  mats?: Record<string, string | string[] | SurfaceMat>;
  /** the way toward the light, [x, y, z] in the world (default the upper left, toward the viewer) */
  light?: number[];
  /** the contour away from the light: true (each material's darkest), a key, or false */
  outline?: boolean | string;
  /** a line of this key all round outside what it draws, a px wide (the sprite needs the room: turnaround's pad); true: each line pixel its material's line tone, the ramp's first key (the fill and `tones` from the rest of it); 2: its first two, the second where the line faces the light */
  ink?: string | boolean | number;
  /** each material's ramp cut to this many tones, spread from its darkest to its lightest (a genre's tones at a density: 3 at 16-32 px) */
  tones?: number;
  /** a line where one part lies in front of another, on the one behind (each part outlined against the others, as a figure's limbs): a key, true (the outline's), or "dark" (the darkest tone of the part behind, as pixel art parts a figure's limbs, joints and hems inside its line); between pieces of one part (`.part()`s inside it: locks of hair) its own darkest tone */
  inner?: boolean | string;
  /** the contour toward the light a step lighter (default true); a number: where it is open both ways the light comes from (across and up or down), at least that share up its ramp (0..1: a sun behind lighting its edge, 0.85) */
  rim?: boolean | number;
  /** the light wrapped round the form, 0..1 (default 0): a side square to it lit as much as `soft` / (1 + soft) of the full (a figure's broad light) */
  soft?: number;
  /** shadows the field casts on itself (default true) */
  shadows?: boolean;
  /** how much the creases darken, 0..1 (default 0.5) */
  ao?: number;
  /** through a camera: px to a ray, in blocks (an HD picture's sprite pixel) */
  pixel?: number;
  /** through a camera: its shadow on what is drawn, the share of light it takes (default 0.4; 0 none) */
  cast?: number;
  /** through a camera: nothing drawn but its shadow (a mesh made of it stands in its place) */
  hide?: boolean;
  /** the name of the part it is (pxl steps --at says what part painted a pixel; a field's own .part() names go after it) */
  part?: string;
  /** a pixel artist's pass before its lines (default true; voxels() false): boolean or { slivers?, specks?, keepGlint? } */
  clean?: boolean | { slivers?: boolean; specks?: boolean; keepGlint?: boolean };
  /** true: skip scene world sun/sky/lamp multiplication (`light: "mesh"`) while preserving the field's own ramp shading (for fire, lava, magic) */
  unlit?: boolean;
  /** (light: "mesh": the light of the mesh() drawn before it, on what it draws as on mesh()'s sprites) */
  world?: Lit;
}
export const SURFACE_OPTS = ["view", "ppm", "at", "mats", "light", "soft", "outline", "inner", "rim", "shadows", "ao", "pixel", "cast", "hide", "part", "clean", "ink", "tones", "unlit"];
/** The index of a part's name in the picture's list of what painted each pixel (see Img.parts). */
export function partIndex(img: Img, name: string): number {
  if (typeof name !== "string" || !name) throw new PxError(`part is a name, got ${JSON.stringify(name)}`);
  const P = (img.parts ??= { ids: new Int32Array(img.w * img.h).fill(-1), names: [] });
  const k = P.names.indexOf(name);
  return k >= 0 ? k : P.names.push(name) - 1;
}
/** voxels()'s: surface()'s (ao 0.25 unless given: the creases a cube face's corners make, the steps read without banding a fine grid), and a cell's `size` (when it is given a field) and `px` (a cube's width on the picture) */
export interface VoxelOpts extends SurfaceOpts { size?: number | number[]; px?: number }
export const VOXEL_OPTS = ["size", "px", ...SURFACE_OPTS];
export interface SurfaceCanvas {
  img: Img;
  ox: number;
  oy: number;
  pal: Palette;
  t: number;
  frame: number;
  frames: number;
  color(k: unknown): Color | null;
  index(x: number, y: number): number;
  plot(x: number, y: number, c: Color): boolean;
  /** px to an art pixel (a scene's size): a camera's px k times, a ray to k x k px unless `pixel` says */
  k?: number;
  /** the asset drawn on it */
  owner?: { name: string };
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: readonly number[]): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const RAD = Math.PI / 180;
export const corners = (lo: V3, hi: V3): V3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);

/** An orthographic camera: right, up and forward (into the picture) in the world, turned `yaw` right and tilted `pitch` down. */
export function orthoBasis(view: SurfaceView | undefined): { R: V3; U: V3; F: V3 } {
  const o = typeof view === "string" || view === undefined ? { kind: view ?? "side" } : (view as { kind?: string; yaw?: number; pitch?: number });
  const kind = o.kind ?? "side";
  if (!["side", "top", "iso"].includes(kind)) throw new PxError(`surface: view is "side", "top", "iso", { kind, yaw, pitch, origin } or a perspective() view ({ w, horizon, eye, ... }), got ${JSON.stringify(view)}`);
  const p = (o.pitch ?? (kind === "top" ? 90 : kind === "iso" ? 30 : 20)) * RAD, y = (o.yaw ?? (kind === "iso" ? 45 : 0)) * RAD;
  if (!(p > -Math.PI / 2 - 1e-9 && p <= Math.PI / 2 + 1e-9) || !Number.isFinite(y)) throw new PxError(`surface: pitch is degrees down, -90 to 90, yaw degrees turned right, got ${JSON.stringify(view)}`);
  // turned right by yaw about the upright: the camera's own axes, then turned
  const c = Math.cos(y), s = Math.sin(y), rot = (v: V3): V3 => [v[0] * c + v[1] * s, -v[0] * s + v[1] * c, v[2]];
  return { R: rot([1, 0, 0]), U: rot([0, Math.sin(p), Math.cos(p)]), F: rot([0, Math.cos(p), -Math.sin(p)]) };
}

/**
 * The size a sprite needs for a field (or a voxel grid) in an orthographic view, `pad` px round it, and
 * its pivot (where the origin lands): over `frames` moments of its loop. With `size` (a cell's, m) or
 * a grid, as voxels() draws it: iso and top on the pixel grid, `px` a cube's width.
 */
export function surfaceSize(thing: Sdf | Voxels, o: { view?: SurfaceView; ppm?: number; px?: number; size?: number | number[]; pad?: number; frames?: number } = {}): { w: number; h: number; pivot: [number, number] } {
  if (!(thing instanceof Sdf || thing instanceof Voxels)) throw new PxError("sdf.size(field or voxels, { view, ppm, px, size, pad, frames }): a distance field or a voxel grid");
  const pad = o.pad ?? 2, n = thing instanceof Voxels ? 1 : Math.max(1, Math.round(o.frames ?? 1));
  const cell = thing instanceof Voxels ? thing.size : o.size !== undefined ? sizeOf(o.size, "sdf.size") : undefined;
  const pr = projection(o.view, o.ppm, o.px, cell, "sdf.size");
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let f = 0; f < n; f++) {
    let lo: V3, hi: V3;
    if (thing instanceof Voxels) [lo, hi] = thing.bounds();
    else { [lo, hi] = boundsOf(thing, { t: 0, phase: f / n, frame: f, frames: n }); if (isEmpty(lo, hi)) continue; finite({ lo, hi }); }
    for (const p of corners(lo, hi)) {
      const sx = pr.grid ? dot(p, pr.a) : dot(p, pr.R) * pr.k, sy = pr.grid ? dot(p, pr.b) : -dot(p, pr.U) * pr.k;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
  }
  if (x0 === Infinity) return { w: 2 * pad, h: 2 * pad, pivot: [pad, pad] };
  const L = Math.floor(x0) - pad, T = Math.floor(y0) - pad;
  return { w: Math.ceil(x1) + pad - L, h: Math.ceil(y1) + pad - T, pivot: [-L, -T] };
}
/**
 * An orthographic view as a parallel projection: a point p lands dot(p, a) px right and dot(p, b) px
 * down of where the origin does, seen along D (into the picture); R, U, F the camera's right, up and
 * forward (the light's default and the normals' frame), k its px to the meter. A field's views are
 * true orthographic (`ppm`); a voxel grid's iso and top (given its cell's size) are on the pixel grid,
 * a cube `px` wide.
 */
export function projection(view: SurfaceView | undefined, ppm: number | undefined, px: number | undefined, cell: V3 | undefined, who: string): { a: V3; b: V3; D: V3; R: V3; U: V3; F: V3; k: number; grid: boolean } {
  if (ppm !== undefined && px !== undefined) throw new PxError(`${who}: give ppm (px to the meter) or px (a cube's width), not both`);
  if ((ppm !== undefined && !(ppm > 0)) || (px !== undefined && !(px > 0))) throw new PxError(`${who}: ppm and px are above 0, got ${JSON.stringify(ppm ?? px)}`);
  const o = typeof view === "string" || view === undefined ? { kind: view ?? "side" } : (view as { kind?: string; yaw?: number; pitch?: number; grid?: boolean });
  const kind = o.kind ?? "side", plain = o.yaw === undefined && o.pitch === undefined;
  if (o.grid !== undefined && (typeof o.grid !== "boolean" || (o.grid && !plain))) throw new PxError(`${who}: grid (on voxels' pixel grid) is true or false, on a view without yaw or pitch, got ${JSON.stringify(view)}`);
  // a voxel grid's iso and top are on the pixel grid unless told not to; anything's side, iso or top when told to
  const grid = plain && (o.grid ?? (!!cell && (kind === "iso" || kind === "top")));
  if (grid) {
    const [sx, sy] = cell ?? [1, 1, 1], iso = kind === "iso", side = kind === "side", k = ppm ?? (cell ? (px ?? 4) / (iso ? sx + sy : sx) : 16);
    // iso: x up to the right, y up to the left (both away), z up, a meter k px across; top: x right, y
    // (away) and z up alike, a meter k px; side: x right, z up, y (away) a quarter as far up (a cube's
    // front and a sliver of its top)
    const a: V3 = iso ? [k, -k, 0] : [k, 0, 0], b: V3 = iso ? [-k / 2, -k / 2, -k] : side ? [0, -k / 4, -k] : [0, -k, -k], D = unit(iso ? [1, 1, -1] : side ? [0, 4, -1] : [0, 1, -1]);
    return { a, b, D, R: unit(a), U: unit([-b[0], -b[1], -b[2]]), F: D, k, grid };
  }
  const { R, U, F } = orthoBasis(view), k = ppm ?? (px !== undefined && cell ? px / cell[0] : 16);
  return { a: [R[0] * k, R[1] * k, R[2] * k], b: [-U[0] * k, -U[1] * k, -U[2] * k], D: F, R, U, F, k, grid };
}

function finite(C: { lo: V3; hi: V3 }) {
  if (![...C.lo, ...C.hi].every(Number.isFinite)) throw new PxError("surface: the field goes on without end (a plane): intersect it with something that ends (sdf.box(...).intersect(sdf.plane()))");
}

/** Zero-allocation ray-AABB slab test that writes `[ox, oy, oz, dx, dy, dz, t0, t1, e]` into `out[off..off+8]`. */
function slabInto(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  lo: V3, hi: V3,
  persp: boolean,
  near: (t: number) => number,
  out: Float64Array,
  off: number,
): boolean {
  let t0 = -Infinity, t1 = Infinity;
  if (Math.abs(dx) < 1e-12) { if (ox < lo[0] || ox > hi[0]) return false; }
  else {
    const a = (lo[0] - ox) / dx, b = (hi[0] - ox) / dx;
    if (a < b) { if (a > t0) t0 = a; if (b < t1) t1 = b; }
    else { if (b > t0) t0 = b; if (a < t1) t1 = a; }
  }
  if (Math.abs(dy) < 1e-12) { if (oy < lo[1] || oy > hi[1]) return false; }
  else {
    const a = (lo[1] - oy) / dy, b = (hi[1] - oy) / dy;
    if (a < b) { if (a > t0) t0 = a; if (b < t1) t1 = b; }
    else { if (b > t0) t0 = b; if (a < t1) t1 = a; }
  }
  if (Math.abs(dz) < 1e-12) { if (oz < lo[2] || oz > hi[2]) return false; }
  else {
    const a = (lo[2] - oz) / dz, b = (hi[2] - oz) / dz;
    if (a < b) { if (a > t0) t0 = a; if (b < t1) t1 = b; }
    else { if (b > t0) t0 = b; if (a < t1) t1 = a; }
  }
  if (!(t0 <= t1)) return false;
  out[off] = ox; out[off + 1] = oy; out[off + 2] = oz;
  out[off + 3] = dx; out[off + 4] = dy; out[off + 5] = dz;
  out[off + 6] = persp && t0 < 0.05 ? 0.05 : t0;
  out[off + 7] = t1;
  out[off + 8] = near(t0 > 0.05 ? t0 : 0.05);
  return true;
}

/** Where a ray o + d t enters and leaves a box, or null. */
export function slab(o: number[], d: number[], lo: V3, hi: V3): [number, number] | null {
  let t0 = -Infinity, t1 = Infinity;
  for (let e = 0; e < 3; e++) {
    if (Math.abs(d[e]) < 1e-12) { if (o[e] < lo[e] || o[e] > hi[e]) return null; continue; }
    const a = (lo[e] - o[e]) / d[e], b = (hi[e] - o[e]) / d[e];
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** What the rays look for: a field's surface or a grid's cells, in their own frame, its box, its materials ("" none). */
interface Tracer {
  lo: V3;
  hi: V3;
  names: string[];
  /** its own parts' names (a field's .part()) */
  parts?: string[];
  /** the first hit along o + d t for t in t0..t1, to within e: t, or -1 (it keeps what it hit for shade()) */
  hit(o: V3, d: V3, t0: number, t1: number, e: number): number;
  /** the last hit's normal, material and part (-1 none) */
  shade(p: V3, e: number): { n: V3; m: number; part?: number };
  /** shade with an already-computed normal (GPU march returns both hit t and tetrahedron normal) */
  shadeN?(p: V3, n: V3): { n: V3; m: number; part?: number };
  /** how far off a surface a ray to the light starts */
  lift(e: number): number;
  /** how shut in a point is (creases), 0..1, if it says */
  ao?(p: V3, n: V3): number;
  /** a cell's size, for a voxel grid */
  cell?: V3;
  /** what hit() reads besides its rays, when that is all it reads (a pure field's key and its stretch): what it finds kept by it */
  key?: string;
  /** with a key: undefined while the pure functions it calls hold their data as given (their only state), else what changed */
  intact?: (seen?: Set<unknown>) => string | undefined;
  /** a field that has no key, a function in it not pure (sdf.ts's notPure): for kept.left */
  impure?: Sdf;
  /** a pure field, compiled, and its march's stretch: what another thread marches it by (spread) */
  pure?: { C: Compiled; lip: number };
  /** an SDF field with its clock and compiled form, for optional GPU ray-marching */
  sdf?: { field: Sdf; clock: Clock; C: Compiled; lip: number };
  /**
   * a pure field's shade in two, kept with its hits (what is the field's alone, then the paint): `field` the normal into
   * n and which child each of its `slots` joins takes there into w, at the i-th hit; `again` those read back; `paint`
   * the material and part there as one number, read down the joins' last choices (the art's paint functions), `shade`
   * the normal with it; `looks` what else that reads, when its paint functions are pure (sdf.ts's Compiled.looks); `of`
   * the field
   */
  own?: {
    slots: number; field(p: V3, e: number, n: Float64Array, w: Int32Array, i: number): V3;
    fieldN?(p: V3, n: V3, nk: Float64Array, wk: Int32Array, i: number): V3;
    again(n: Float64Array, w: Slots, i: number): V3;
    paint(p: V3, n: V3): number; shade(n: V3, v: number): { n: V3; m: number; part?: number }; looks(): Compiled["looks"]; of: Sdf;
  };
}
/** which child each join of a field took at its hits, as kept (narrowed to the bytes it needs: the same numbers) */
export type Slots = Uint8Array | Uint16Array | Int32Array;

/**
 * What the march finds, kept between commands (set by src/node/store.ts): `trace(key, rays)` for a tracer's key and
 * the rays asked of it (each one's origin, way, t0, t1 and nearness, in order), the hits kept (each ray's t, or -1),
 * and at each hit in order its normal (`n`, three numbers) and which child each join took there (`w`, Tracer's own),
 * and where to keep them once made. hit(), the normal's taps and the joins' choices read nothing else (the field's
 * code and numbers, the rays), so the same field through the same rays finds the same.
 * `paint(looks)` beside it: what the paint gave at each hit in order (`v`, Tracer's own.paint), the names of materials
 * it gave that the field didn't have (`names`, after its `base` many), and where to keep them once made, under the
 * trace's key and Compiled.looks: the paint reads nothing else (its point and normal, the joins' choices there, its
 * functions' source and data, the field's code and numbers).
 * `on()` false: nothing is kept now, and a trace builds neither its key nor its rays. `left`, set only while pxl build
 * --profile runs (src/node/profile.ts): told of each trace of a field that can't be kept, a function in it not pure,
 * who drew it and how long its rays marched (each timed then; without it the march is as it was); `paint` true: a
 * trace kept whose paint can't be, a paint function not pure, and how long it painted.
 */
export const kept: {
  on?: () => boolean;
  trace?: (key: string, rays: Float64Array) => {
    t?: Float64Array; n?: Float64Array; w?: Slots; put(t: Float64Array, ms: number, n?: Float64Array, w?: Int32Array): void;
    paint?(looks: string): { v?: Slots; names: string[]; base: number; put(v: Int32Array, names: string[], base: number, ms: number): void };
  } | undefined;
  left?: (who: string, field: Sdf, ms: number, paint?: boolean) => void;
} = {};

/**
 * More threads for a pure field's march (set by src/node/threads.ts): `threads()` how many march a trace (1: this
 * thread alone, as always), `march` each ray's hit (t or -1, as hit() finds it) for the rays asked (their nine numbers,
 * as kept's) and the ms the threads marched in all, or undefined (then marched here); `timed`, while the number is
 * being measured, told how long each trace big enough took in all (its cells).
 */
export interface GpuMarchReq {
  normals?: boolean;
  shadows?: boolean;
  ao?: boolean;
  light?: V3;
  soft?: number;
  lo?: V3;
  hi?: V3;
}
export interface GpuMarchResult {
  t: Float64Array;
  n?: Float32Array;
  shadow?: Uint8Array;
  ao?: Float32Array;
  ms: number;
}
export interface GpuBatchItem {
  field: Sdf;
  clock: Clock;
  C: Compiled;
  lip: number;
  rays: Float64Array;
  req: GpuMarchReq;
}
export const spread: {
  threads?: () => number; march?: (P: { C: Compiled; lip: number }, rays: Float64Array) => { t: Float64Array; ms: number } | undefined;
  gpu?: (P: { field: Sdf; clock: Clock; C: Compiled; lip: number }, rays: Float64Array, req?: GpuMarchReq) => GpuMarchResult | undefined;
  gpuBatch?: (items: GpuBatchItem[]) => (GpuMarchResult | undefined)[];
  timed?: (P: { C: Compiled; lip: number }, cells: number, ms: number) => void;
} = {};
/** (a trace of fewer cells is marched here: not worth the handover) */
export const SPREAD_MIN = 4096;

const PRECOMPILED = new WeakMap<Sdf, { clock: Clock; C: Compiled }>();
const PREMARCHED = new WeakMap<Compiled, { rays: Float64Array; res: GpuMarchResult }[]>();
const sameClock = (a: Clock, b: Clock) => a.t === b.t && a.phase === b.phase && a.frame === b.frame && a.frames === b.frames;
const sameRays = (a: Float64Array, b: Float64Array): boolean => {
  const n = a.length;
  if (n !== b.length) return false;
  if (n === 0) return true;
  if (a[0] !== b[0] || a[n - 1] !== b[n - 1] || a[n >> 1] !== b[n >> 1]) return false;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
};

/**
 * Aim rays for a surface() draw without mutating any canvas, matching drawTraced() bit-for-bit.
 * Used by multi-pose / multi-frame / multi-part GPU pre-march batching.
 */
export function collectSurfaceRays(
  cv: { w: number; h: number; ox: number; oy: number; k?: number },
  lo: V3,
  hi: V3,
  o: SurfaceOpts,
): { rays: Float64Array; light: V3; soft: number; shadows: boolean; ao: boolean; N: number } | undefined {
  const persp = !!o.view && typeof o.view === "object" && "horizon" in o.view;
  const K = o.pixel ?? cv.k ?? 1;
  const origin = !persp && o.view && typeof o.view === "object" ? (o.view as { origin?: unknown }).origin : undefined;
  const fake = { img: { w: cv.w, h: cv.h } as Img, ox: cv.ox, oy: cv.oy, k: cv.k } as SurfaceCanvas;
  const cam = viewOf(fake, o, lo, hi, undefined, "surface", persp, K, origin);
  const { W, H, x0, y0, ray, toScreen, near, L } = cam;
  const pts = corners(lo, hi).map(toScreen);
  let bx0 = x0, bx1 = x0 + W, by0 = y0, by1 = y0 + H;
  if (pts.every((p) => p)) {
    bx0 = Math.max(bx0, Math.floor(Math.min(...pts.map((p) => p![0]))) - 1);
    bx1 = Math.min(bx1, Math.ceil(Math.max(...pts.map((p) => p![0]))) + 1);
    by0 = Math.max(by0, Math.floor(Math.min(...pts.map((p) => p![1]))) - 1);
    by1 = Math.min(by1, Math.ceil(Math.max(...pts.map((p) => p![1]))) + 1);
  }
  const gx0 = Math.floor(bx0 / K), gy0 = Math.floor(by0 / K);
  const GW = Math.ceil(bx1 / K) - gx0, GH = Math.ceil(by1 / K) - gy0;
  if (GW <= 0 || GH <= 0) return undefined;
  const all = new Float64Array(GW * GH * 9);
  const rayInto = cam.rayInto;
  let n = 0;
  const halfK = K / 2;
  for (let gy = 0; gy < GH; gy++) {
    const py = (gy0 + gy) * K + halfK;
    for (let gx = 0; gx < GW; gx++) {
      if (rayInto((gx0 + gx) * K + halfK, py, lo, hi, all, n)) n += 9;
    }
  }
  if (n === 0) return undefined;
  return { rays: all.slice(0, n), light: L, soft: o.soft ?? 0, shadows: o.shadows !== false, ao: (o.ao ?? 0.5) > 0, N: GW * GH };
}

/**
 * Pre-march a batch of SDF traces (even tiny < 4096-cell poses) in chunked single GPU dispatches.
 * Results are attached weakly to each field/Compiled and consumed automatically by drawSurface().
 */
export function preMarchBatch(items: GpuBatchItem[]): number {
  if (!spread.gpuBatch || items.length === 0) return 0;
  const MAX_ITEMS = 128;
  const MAX_RAYS = 512_000;
  let marched = 0;
  let i = 0;
  while (i < items.length) {
    const chunk: GpuBatchItem[] = [];
    let chunkRays = 0;
    while (i < items.length && chunk.length < MAX_ITEMS) {
      const r = items[i].rays.length / 9;
      if (chunk.length > 0 && chunkRays + r > MAX_RAYS) break;
      chunk.push(items[i]);
      chunkRays += r;
      i++;
    }
    const results = spread.gpuBatch(chunk);
    for (let j = 0; j < chunk.length; j++) {
      const res = results[j];
      if (!res) continue;
      const it = chunk[j];
      PRECOMPILED.set(it.field, { clock: it.clock, C: it.C });
      let list = PREMARCHED.get(it.C);
      if (!list) PREMARCHED.set(it.C, (list = []));
      list.push({ rays: it.rays, res });
      marched++;
    }
  }
  return marched;
}

/** A march along o + d t through distance d (stepping v / lip): the first t in t0..t1 where it comes within e, or -1. */
export const marchOf = (d: (x: number, y: number, z: number) => number, lip: number) =>
  (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number, e: number): number => {
    let t = t0;
    for (let i = 0; i < 160 && t <= t1; i++) {
      const v = d(ox + dx * t, oy + dy * t, oz + dz * t);
      if (v < e) return t;
      t += Math.max(v / lip, e * 0.5);
    }
    return -1;
  };

/** A field's surface: marched by its distance. */
function fieldTracer(C: Compiled, f: Sdf, clock: Clock): Tracer {
  const lip = C.lip * 1.05, d = C.d, march = marchOf(d, lip), R = C.route, S = R ? R.W.length : 0;
  // the normal (four taps, Inigo Quilez's tetrahedron); the material there (mp: the joins' choices worked out, then read)
  const normal = (p: V3, e: number) => {
    const h = Math.max(1e-4, e * 0.6), a = d(p[0] + h, p[1] - h, p[2] - h), b = d(p[0] - h, p[1] - h, p[2] + h), cc = d(p[0] - h, p[1] + h, p[2] - h), dd = d(p[0] + h, p[1] + h, p[2] + h);
    return unit([a - b - cc + dd, -a - b + cc + dd, -a + b - cc + dd]);
  };
  const split = (n: V3, v: number) => ({ n, m: (v % 1024) - 1, part: C.parts.length ? Math.floor(v / 1024) - 1 : -1 });
  const at = (p: V3, n: V3, mp: Compiled["mp"]) => split(n, mp(p[0], p[1], p[2], n[0], n[1], n[2]));
  return {
    lo: C.lo, hi: C.hi, names: C.mats, parts: C.parts, get key() { return C.pure ? `${C.key}|${lip}` : undefined; }, intact: C.intact, impure: C.pure ? undefined : f,
    pure: C.pure ? { C, lip } : undefined,
    sdf: { field: f, clock, C, lip },
    hit: (o, r, t0, t1, e) => march(o[0], o[1], o[2], r[0], r[1], r[2], t0, t1, e),
    shade: (p, e) => at(p, normal(p, e), C.mp),
    shadeN: (p, n) => at(p, n, C.mp),
    // (the same steps as shade's, the field's kept: the normal as computed, W as the tracking pass left it)
    own: {
      slots: S,
      field: (p, e, nk, wk, i) => { const n = normal(p, e); nk[3 * i] = n[0]; nk[3 * i + 1] = n[1]; nk[3 * i + 2] = n[2]; if (R) { R.track(p[0], p[1], p[2]); wk.set(R.W, i * S); } return n; },
      fieldN: (p, n, nk, wk, i) => { nk[3 * i] = n[0]; nk[3 * i + 1] = n[1]; nk[3 * i + 2] = n[2]; if (R) { R.track(p[0], p[1], p[2]); wk.set(R.W, i * S); } return n; },
      again: (nk, wk, i) => { if (R) R.W.set(wk.subarray(i * S, i * S + S)); return [nk[3 * i], nk[3 * i + 1], nk[3 * i + 2]]; },
      paint: (p, n) => (R ? R.raw : C.mp)(p[0], p[1], p[2], n[0], n[1], n[2]),
      shade: split, looks: () => C.looks, of: f,
    },
    lift: (e) => 2 * e,
    // creases: how much nearer the field comes than the open air along the normal, a few steps out
    ao: (p, n) => { let occ = 0; for (let j = 1; j <= 3; j++) { const hh = 0.07 * j; occ += (hh - d(p[0] + n[0] * hh, p[1] + n[1] * hh, p[2] + n[2] * hh)) / hh / 2 ** j; } return occ; },
  };
}

/** A voxel grid: a ray steps cell to cell (Amanatides and Woo) to the first filled one, its normal the face it came in by. */
function voxelTracer(V: Voxels): Tracer {
  const [lo, hi] = V.bounds(), { n, size: s, origin: o, cells } = V, X = n[0], XY = n[0] * n[1];
  let last = 0, axis = 0, sign = 1;
  const i = [0, 0, 0], step = [0, 0, 0], tMax = [0, 0, 0], tDelta = [0, 0, 0];
  return {
    lo, hi, names: V.mats, cell: s,
    hit: (org, d, t0, t1) => {
      // the face it comes in by: the box's, where it starts on the box
      let ax = 0, te = -Infinity;
      for (let e = 0; e < 3; e++) if (Math.abs(d[e]) > 1e-12) { const t = ((d[e] > 0 ? lo[e] : hi[e]) - org[e]) / d[e]; if (t > te) { te = t; ax = e; } }
      for (let e = 0; e < 3; e++) {
        const p = org[e] + d[e] * (t0 + 1e-9);
        i[e] = Math.max(0, Math.min(n[e] - 1, Math.floor((p - o[e]) / s[e])));
        step[e] = d[e] > 0 ? 1 : -1;
        tMax[e] = Math.abs(d[e]) > 1e-12 ? (o[e] + (i[e] + (d[e] > 0 ? 1 : 0)) * s[e] - org[e]) / d[e] : Infinity;
        tDelta[e] = Math.abs(d[e]) > 1e-12 ? s[e] / Math.abs(d[e]) : Infinity;
      }
      let t = t0;
      for (let guard = n[0] + n[1] + n[2] + 3; guard > 0; guard--) {
        const q = i[2] * XY + i[1] * X + i[0];
        if (cells[q]) { last = q; axis = ax; sign = -step[ax]; return t; }
        ax = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
        t = tMax[ax];
        if (t > t1) return -1;
        i[ax] += step[ax];
        if (i[ax] < 0 || i[ax] >= n[ax]) return -1;
        tMax[ax] += tDelta[ax];
      }
      return -1;
    },
    shade: () => { const nn: V3 = [0, 0, 0]; nn[axis] = sign; return { n: nn, m: cells[last] - 1 }; },
    // (off the face into the empty cell beside it, never past it)
    lift: (e) => Math.min(2 * e, 0.25 * Math.min(s[0], s[1], s[2])),
    // creases, as block games shade a face's corners: at each corner of the face, the cells over it
    // beside and across (both sides filled: shut), mixed by where on the face the point is
    ao: (p, nn) => {
      const ax = nn[0] ? 0 : nn[1] ? 1 : 2, u = (ax + 1) % 3, v = (ax + 2) % 3, c = [0, 0, 0], f = [0, 0, 0];
      for (let e = 0; e < 3; e++) { const g = (p[e] - nn[e] * 0.5 * s[e] - o[e]) / s[e]; c[e] = Math.floor(g); f[e] = g - c[e]; }
      c[ax] += nn[ax];
      const full = (du: number, dv: number) => { const q = [...c]; q[u] += du; q[v] += dv; return V.at(q[0], q[1], q[2]) ? 1 : 0; };
      const corner = (du: number, dv: number) => { const a = full(du, 0), b = full(0, dv); return a && b ? 3 : a + b + full(du, dv); };
      const lo = (1 - f[v]) * corner(-1, -1) + f[v] * corner(-1, 1), hi = (1 - f[v]) * corner(1, -1) + f[v] * corner(1, 1);
      return ((1 - f[u]) * lo + f[u] * hi) / 3;
    },
  };
}

/** Draw a distance field's surface on the canvas (see the top of this file). */
export function drawSurface(c: SurfaceCanvas, field: unknown, o: SurfaceOpts = {}): void {
  if (!(field instanceof Sdf)) throw new PxError(`surface(field, opts) draws a distance field (sdf.sphere(...) and the rest)${field && typeof field === "object" && "kind" in field ? `, not ${article((field as { kind: string }).kind)}` : ""}`);
  // a builder's field made without a ppm: made again at the one it is drawn at, its texture in screen px
  const f = atPpm(field, drawnPpm(o.view, o.ppm, o.at, o.pixel ?? c.k ?? 1))?.field ?? field;
  const clk = clockOf(c), pre = PRECOMPILED.get(f), C = pre && sameClock(pre.clock, clk) ? pre.C : compile(f, clk);
  if (isEmpty(C.lo, C.hi)) return;
  finite(C);
  drawTraced(c, fieldTracer(C, f, clk), { ...o, clean: o.clean ?? true }, "surface");
}

/** Draw a voxel grid, or a field made voxels of `size` m at this moment, a cube to a cell (see the top of this file). */
export function drawVoxels(c: SurfaceCanvas, thing: unknown, o: VoxelOpts = {}): void {
  let V: Voxels;
  if (thing instanceof Voxels) { if (o.size !== undefined) throw new PxError("voxels: a grid has its size already (size is for a field)"); V = thing; }
  else if (thing instanceof Sdf) { if (o.size === undefined) throw new PxError("voxels(field, { size }): a cell's size in m, one number or [x, y, z]"); V = voxelize(thing, { size: o.size, clock: clockOf(c) }); }
  else throw new PxError(`voxels(grid or field, opts) draws a voxel grid (sdf.voxels(field, { size })) or a distance field${thing && typeof thing === "object" && "kind" in thing ? `, not ${article((thing as { kind: string }).kind)}` : ""}`);
  drawTraced(c, voxelTracer(V), { ...o, ao: o.ao ?? 0.25 }, "voxels");
}

export const clockOf = (c: SurfaceCanvas): Clock => ({ t: c.t, phase: c.frames > 0 ? c.frame / c.frames : 0, frame: c.frame, frames: c.frames });

/** The view's camera on a canvas: a ray through a cell's middle, a point's depth along the camera's axis and where it lands, how near a march must come, the camera's axes, the light (the way to it, and on the picture). */
export interface ViewCam {
  W: number; H: number; x0: number; y0: number;
  ray(cx: number, cy: number): { o: V3; d: V3 } | null;
  /** Zero-allocation ray + AABB slab writer directly into `out[off..off+8]`. */
  rayInto(cx: number, cy: number, lo: V3, hi: V3, out: Float64Array, off: number): boolean;
  axisDepth(p: V3): number;
  toScreen(p: V3): [number, number] | null;
  near(t: number): number;
  R: V3; U: V3; F: V3; at: V3; L: V3; lx: number; ly: number; scale: number;
  /** through a camera: the perspective and the eye in the thing's own frame */
  P?: Perspective; eye: V3;
}
/** The camera for a thing with box lo..hi (its own frame; `cell` a voxel's size) drawn with options o: see drawTraced. */
export function viewOf(c: SurfaceCanvas, o: SurfaceOpts & { px?: number }, lo: V3, hi: V3, cell: V3 | undefined, who: string, persp: boolean, K: number, origin: unknown): ViewCam {
  const W = c.img.w, H = c.img.h, x0 = -c.ox, y0 = -c.oy;
  let ray: (cx: number, cy: number) => { o: V3; d: V3 } | null;
  let rayInto: (cx: number, cy: number, lo: V3, hi: V3, out: Float64Array, off: number) => boolean;
  let R: V3, U: V3, F: V3, at: V3 = [0, 0, 0], axisDepth: (p: V3) => number, toScreen: (p: V3) => [number, number] | null, lx = 0, ly = 0, scale = 0;
  // how near the march must come: a fraction of a cell, which through a camera grows with the distance
  let near: (t: number) => number;
  let P: Perspective | undefined, eye: V3 = [0, 0, 0];
  if (persp) {
    const V = scaled(o.view as View, c.k ?? 1);
    P = perspective({ ...V, w: V.w ?? W });
    const cy = P.horizon - P.focal * Math.tan(P.pitch * RAD), Pp = P;
    at = (o.at ?? [0, 0, 0]) as V3;
    eye = [-at[0], -at[1], P.eye - at[2]];
    const E = eye;
    const vp = Pp.vp, invFocal = 1 / Pp.focal;
    const cosY = Math.cos(Pp.yaw * RAD), sinY = Math.sin(Pp.yaw * RAD);
    const cp = Math.cos(Pp.pitch * RAD), sp = Math.sin(Pp.pitch * RAD);
    const ex = E[0], ey = E[1], ez = E[2];
    F = unit(P.ray(P.vp - 0.5, cy - 0.5));
    R = unit([cosY, -sinY, 0]);
    U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    ray = (cx, cy2) => ({ o: E, d: Pp.ray(cx - 0.5, cy2 - 0.5) as V3 });
    axisDepth = (p) => dot([p[0] - E[0], p[1] - E[1], p[2] - E[2]], F);
    toScreen = (p) => (axisDepth(p) > 0.05 ? Pp.ground(p[0] + at[0], p[1] + at[1], p[2] + at[2]) : null);
    near = (t) => Math.max(0.002, (0.3 * K * t) * invFocal);
    rayInto = (cx, cy2, lo, hi, out, off) => {
      const a = (cx - vp) * invFocal, b = (cy - cy2) * invFocal;
      const h = cp - b * sp, u = sp + b * cp;
      const invL = 1 / Math.hypot(a, h, u);
      return slabInto(ex, ey, ez, (a * cosY + h * sinY) * invL, (h * cosY - a * sinY) * invL, u * invL, lo, hi, true, near, out, off);
    };
  } else {
    const pr = projection(o.view, o.ppm, o.px, cell, who), ppm = pr.k, { a, b, D } = pr;
    ({ R, U, F } = pr);
    scale = ppm;
    // where its origin lands: given, or where it stands in the view's world (and its depth there)
    const [ox, oy] = (origin ?? [W / 2 + x0, H + y0]) as number[];
    const world = o.at?.length === 3 ? (o.at as V3) : undefined, [ax, ay] = world ? [ox + dot(world, a), oy + dot(world, b)] : ((o.at ?? [ox, oy]) as number[]);
    const lift = world ? dot(world, D) : 0, back = Math.max(...corners(lo, hi).map((p) => Math.abs(dot(p, F)))) + 1;
    near = () => 0.3 / ppm;
    if (!pr.grid) {
      const invPpm = 1 / ppm;
      const rx = R[0], ry = R[1], rz = R[2], ux = U[0], uy = U[1], uz = U[2], fx = F[0], fy = F[1], fz = F[2];
      const bx = fx * back, by = fy * back, bz = fz * back;
      ray = (cx, cy) => {
        const u = (cx - ax) * invPpm, v = (ay - cy) * invPpm;
        return { o: [rx * u + ux * v - bx, ry * u + uy * v - by, rz * u + uz * v - bz], d: F };
      };
      rayInto = (cx, cy, lo2, hi2, out, off) => {
        const u = (cx - ax) * invPpm, v = (ay - cy) * invPpm;
        return slabInto(rx * u + ux * v - bx, ry * u + uy * v - by, rz * u + uz * v - bz, fx, fy, fz, lo2, hi2, false, near, out, off);
      };
      toScreen = (p) => [ax + dot(p, R) * ppm, ay - dot(p, U) * ppm];
    } else {
      // a point on the ray: in the plane of a and b, where it lands on (u, v)
      const aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), det = aa * bb - ab * ab, invDet = 1 / det;
      const dx = D[0], dy = D[1], dz = D[2], bx = dx * back, by = dy * back, bz = dz * back;
      ray = (cx, cy) => {
        const u = cx - ax, v = cy - ay, al = (u * bb - v * ab) * invDet, be = (v * aa - u * ab) * invDet;
        return { o: [a[0] * al + b[0] * be - bx, a[1] * al + b[1] * be - by, a[2] * al + b[2] * be - bz], d: D };
      };
      rayInto = (cx, cy, lo2, hi2, out, off) => {
        const u = cx - ax, v = cy - ay, al = (u * bb - v * ab) * invDet, be = (v * aa - u * ab) * invDet;
        return slabInto(a[0] * al + b[0] * be - bx, a[1] * al + b[1] * be - by, a[2] * al + b[2] * be - bz, dx, dy, dz, lo2, hi2, false, near, out, off);
      };
      toScreen = (p) => [ax + dot(p, a), ay + dot(p, b)];
    }
    // (the depth from the plane through its origin across the view: things drawn on one canvas at
    // their own px `at` stand as if side by side; at [x, y, z] m, at their depths in one world)
    axisDepth = lift ? (p) => dot(p, F) + lift : (p) => dot(p, F);
  }
  const L = unit(o.light ?? [-0.55 * R[0] + 0.55 * U[0] - 0.6 * F[0], -0.55 * R[1] + 0.55 * U[1] - 0.6 * F[1], -0.55 * R[2] + 0.55 * U[2] - 0.6 * F[2]]);
  if (o.light !== undefined && !(Array.isArray(o.light) && o.light.length === 3 && o.light.every(Number.isFinite) && Math.hypot(...o.light) > 0)) throw new PxError(`${who}: light is the way toward it, [x, y, z], got ${JSON.stringify(o.light)}`);
  // which way the light is on the picture: the contour on that side is lit, the other outlined
  lx = dot(L, R); ly = -dot(L, U);
  return { W, H, x0, y0, ray, rayInto, axisDepth, toScreen, near, R, U, F, at, L, lx, ly, scale, P, eye };

}

/** What both draw: the rays through the cells, the light, the clusters, the contour, the normals and depth, the shadow on what is drawn. */
function drawTraced(c: SurfaceCanvas, T: Tracer, o: SurfaceOpts & { px?: number }, who: string): void {
  const persp = !!o.view && typeof o.view === "object" && "horizon" in o.view;
  const K = o.pixel ?? c.k ?? 1, aoK = o.ao ?? 0.5, castK = o.cast ?? 0.4;
  if (!(Number.isInteger(K) && K >= 1)) throw new PxError(`${who}: pixel is px to a ray, a whole number from 1, got ${JSON.stringify(o.pixel)}`);
  if (!(aoK >= 0 && aoK <= 1) || !(castK >= 0 && castK <= 1)) throw new PxError(`${who}: ao and cast are 0..1, got ${JSON.stringify([o.ao, o.cast])}`);
  const soft = o.soft ?? 0;
  if (!(soft >= 0 && soft <= 1)) throw new PxError(`${who}: soft is 0..1, how far the light wraps round the form, got ${JSON.stringify(o.soft)}`);
  if (!(o.rim === undefined || typeof o.rim === "boolean" || (typeof o.rim === "number" && o.rim >= 0 && o.rim <= 1))) throw new PxError(`${who}: rim is true, false or 0..1 (the share up its ramp the lit edge takes at least), got ${JSON.stringify(o.rim)}`);
  let cleanSlivers = false, cleanSpecks = false, keepGlint = false;
  if (o.clean === true) { cleanSlivers = true; cleanSpecks = true; }
  else if (o.clean && typeof o.clean === "object" && !Array.isArray(o.clean)) {
    const co = o.clean as Record<string, unknown>;
    for (const k of Object.keys(co)) if (!["slivers", "specks", "keepGlint"].includes(k)) throw new PxError(`${who}: clean takes true, false, or { slivers?, specks?, keepGlint? }, not '${k}'`);
    cleanSlivers = co.slivers !== false;
    cleanSpecks = co.specks !== false;
    keepGlint = co.keepGlint === true;
  } else if (o.clean !== undefined && typeof o.clean !== "boolean") {
    throw new PxError(`${who}: clean is true, false, or { slivers?, specks?, keepGlint? }, got ${JSON.stringify(o.clean)}`);
  }
  const cleanAny = cleanSlivers || cleanSpecks;
  if (o.unlit !== undefined && typeof o.unlit !== "boolean") throw new PxError(`${who}: unlit is true or false, got ${JSON.stringify(o.unlit)}`);
  if (o.tones !== undefined && !(Number.isInteger(o.tones) && o.tones >= 2)) throw new PxError(`${who}: tones is how many of each ramp's tones it draws in, a whole number from 2, got ${JSON.stringify(o.tones)}`);
  const origin = !persp && o.view && typeof o.view === "object" ? (o.view as { origin?: unknown }).origin : undefined;
  if (origin !== undefined && !(Array.isArray(origin) && origin.length === 2 && origin.every(Number.isFinite))) throw new PxError(`${who}: view's origin is where the world's [0, 0, 0] lands, [x, y] px, got ${JSON.stringify(origin)}`);
  if (o.at !== undefined && !(Array.isArray(o.at) && (o.at.length === 3 || (!persp && o.at.length === 2)) && o.at.every(Number.isFinite)))
    throw new PxError(`${who}: at is ${persp ? "where it stands, [x, z, up] m" : "where its origin lands, [x, y] px, or where it stands in the view's world, [x, y, z] m"}, got ${JSON.stringify(o.at)}`);
  // the materials: each a ramp of resolved colors, dark to light, and its glint
  const names = Object.keys(o.mats ?? {});
  const ramps: Color[][] = [], shines: number[] = [], strokes: number[] = [], hems: number[] = [], emits: number[] = [], flats: boolean[] = [], leaves: boolean[] = [], lines: Color[][] = [];
  // ink true or 2: each material's line tones are its ramp's first one or two keys, its fill the rest
  if (!(o.ink === undefined || typeof o.ink === "string" || typeof o.ink === "boolean" || o.ink === 1 || o.ink === 2)) throw new PxError(`${who}: ink is a key (a line of it all round), true (each material's line tone, its ramp's first key) or 2 (its first two, the second facing the light), got ${JSON.stringify(o.ink)}`);
  const lineN = o.ink === true ? 1 : typeof o.ink === "number" ? o.ink : 0, short = new Map<number, string>();
  const mat = (spec: unknown, name: string) => {
    const s = (typeof spec === "string" || Array.isArray(spec) ? { ramp: spec } : spec) as SurfaceMat;
    let keys = typeof s?.ramp === "string" ? [...s.ramp] : s?.ramp;
    if (!Array.isArray(keys) || !keys.length) throw new PxError(`${who}: material '${name}' is a ramp of keys dark to light ("asdf"), or { ramp, shine, emit }, got ${JSON.stringify(spec)}`);
    // (one too short for its line only an error where the field draws it: a shared table of mats)
    if (keys.length <= lineN) short.set(ramps.length, name);
    const tone = (k: string) => { const col = c.color(k); if (col === null || col === TRANSPARENT) throw new PxError(`${who}: material '${name}': '${k}' is not a color`); return col; };
    lines.push(keys.slice(0, lineN).map(tone));
    keys = keys.slice(lineN);
    // (tones: n of its keys, its darkest and lightest kept, the rest spread evenly between)
    const nt = o.tones, all = keys;
    if (nt && all.length > nt) keys = Array.from({ length: nt }, (_, i) => all[Math.round((i * (all.length - 1)) / (nt - 1))]);
    ramps.push(keys.map(tone));
    shines.push(s.shine ?? 0);
    if (!(s.strokes === undefined || s.strokes > 0) || !(s.hem === undefined || (Number.isInteger(s.hem) && s.hem >= 0))) throw new PxError(`${who}: material '${name}': strokes is m apart (above 0), hem whole px (0 up), got ${JSON.stringify([s.strokes, s.hem])}`);
    const em = s.emit === undefined || s.emit === false ? 0 : s.emit === true ? 1 : s.emit;
    if (!(typeof em === "number" && em >= 0 && em <= 1)) throw new PxError(`${who}: material '${name}': emit is true, false or 0..1, got ${JSON.stringify(s.emit)}`);
    if (s.flat !== undefined && typeof s.flat !== "boolean") throw new PxError(`${who}: material '${name}': flat is true or false, got ${JSON.stringify(s.flat)}`);
    if (s.leaf !== undefined && typeof s.leaf !== "boolean") throw new PxError(`${who}: material '${name}': leaf is true or false, got ${JSON.stringify(s.leaf)}`);
    strokes.push(s.strokes ?? 0);
    hems.push(s.hem ?? 0);
    emits.push(em);
    flats.push(s.flat === true);
    leaves.push(s.leaf === true);
  };
  if (names.length) names.forEach((n) => mat(o.mats![n], n));
  else if (c.pal.ramps.length) mat(c.pal.ramps[0], "the palette's first ramp");
  else throw new PxError(`${who}: give mats: { name: ramp } (or the palette a ramp)`);
  // a material not in mats whose name is a ramp of keys ("RPp") is that ramp; a paint() function's
  // names are looked up as they come
  const asRamp = (m: string) => [...m].every((k) => { try { const col = c.color(k); return col !== null && col !== TRANSPARENT; } catch { return false; } });
  const missing = T.names.filter((m) => m && !names.includes(m) && !asRamp(m));
  if (names.length && missing.length) throw new PxError(`${who}: the field's material ${missing.map((m) => `'${m}'`).join(", ")} is not in mats (it has: ${names.join(", ")})`);
  // (with no mats, what the field names before it is drawn takes the first ramp, as it always has)
  const matOf: number[] = [], rampOf = new Map(names.map((n, i) => [n, i])), known = T.names.length;
  const drawn = (k: number) => {
    if (short.has(k)) throw new PxError(`${who}: material '${short.get(k)}': with ink ${o.ink} its ramp's first ${lineN} key${lineN > 1 ? "s are" : " is"} the line, its fill the rest: give it more than ${lineN}`);
    return k;
  };
  const matIndex = (mi: number): number => {
    if (matOf[mi] !== undefined) return matOf[mi];
    const nm = T.names[mi];
    let k = rampOf.get(nm) ?? -1;
    if (k < 0 && nm && (names.length || mi >= known)) {
      if (asRamp(nm)) { mat(nm, nm); k = ramps.length - 1; rampOf.set(nm, k); }
      else if (names.length) throw new PxError(`${who}: the field's material '${nm}' is not in mats (it has: ${names.join(", ")}), nor a ramp of keys`);
    }
    return (matOf[mi] = drawn(Math.max(0, k)));
  };
  T.names.forEach((_, mi) => matIndex(mi));
  const outKey = typeof o.outline === "string" ? c.color(o.outline) : null;
  if (typeof o.outline === "string" && (outKey === null || outKey === TRANSPARENT)) throw new PxError(`${who}: outline '${o.outline}' is not a color`);
  const inkKey = typeof o.ink === "string" ? c.color(o.ink) : null;
  if (typeof o.ink === "string" && (inkKey === null || inkKey === TRANSPARENT)) throw new PxError(`${who}: ink is a key, the line all round outside it, got ${JSON.stringify(o.ink)}`);
  // (inner "dark": the line between parts in the darkest tone of the part behind, as between pieces of one part)
  const innerOn = !!o.inner, dark = o.inner === "dark", innerKey = dark ? null : typeof o.inner === "string" ? c.color(o.inner) : outKey;
  if (typeof o.inner === "string" && !dark && (innerKey === null || innerKey === TRANSPARENT)) throw new PxError(`${who}: inner is a key, true or "dark", got '${o.inner}'`);

  const cam = viewOf(c, o, T.lo, T.hi, T.cell, who, persp, K, origin), { W, H, x0, y0, ray, axisDepth, toScreen, near, R, U, F, L, lx, ly, scale } = cam;

  // the cells the field's box covers on the picture
  const pts = corners(T.lo, T.hi).map(toScreen);
  let bx0 = x0, bx1 = x0 + W, by0 = y0, by1 = y0 + H;
  if (pts.every((p) => p)) {
    bx0 = Math.max(bx0, Math.floor(Math.min(...pts.map((p) => p![0]))) - 1); bx1 = Math.min(bx1, Math.ceil(Math.max(...pts.map((p) => p![0]))) + 1);
    by0 = Math.max(by0, Math.floor(Math.min(...pts.map((p) => p![1]))) - 1); by1 = Math.min(by1, Math.ceil(Math.max(...pts.map((p) => p![1]))) + 1);
  }
  const gx0 = Math.floor(bx0 / K), gy0 = Math.floor(by0 / K), GW = Math.ceil(bx1 / K) - gx0, GH = Math.ceil(by1 / K) - gy0;
  if (GW <= 0 || GH <= 0) return;
  const N = GW * GH, m = new Int16Array(N).fill(-1), tone = new Int8Array(N), depth = new Float32Array(N), nrm = new Float32Array(N * 3), hidden = new Uint8Array(N), pt = new Int16Array(N).fill(-1);
  // in the world's light (light: "mesh"): where each cell is in the world and whether the sun reaches it
  const Wl = o.world, wpos = Wl ? new Float32Array(N * 3) : undefined, wsun = Wl ? new Uint8Array(N) : undefined;

  // something of it between a point and the light, from t0 on
  const blocks = (p: V3, t0: number, e: number): boolean => {
    const s = slab(p, L, T.lo, T.hi);
    return !!s && s[1] >= t0 && T.hit(p, L, Math.max(t0, s[0]), s[1], e) >= 0;
  };
  const vis = c.img.depth;
  // a cell's ray, where it enters and leaves the box, and how near the march must come
  // (left in these, not in an object a cell)
  let ar: NonNullable<ReturnType<typeof ray>>, at0 = 0, at1 = 0, ae = 0;
  const aim = (gx: number, gy: number): boolean => {
    const a = ray((gx0 + gx) * K + K / 2, (gy0 + gy) * K + K / 2), s = a && slab(a.o, a.d, T.lo, T.hi);
    if (!a || !s) return false;
    ar = a; at0 = Math.max(s[0], persp ? 0.05 : -Infinity); at1 = s[1]; ae = near(Math.max(s[0], 0.05));
    return true;
  };
  // what the march found, kept under the field's key and these rays (kept): read back, or kept once made
  // (each cell aimed once: its ray, and its nine numbers in `rays`, the trace's key; the hits read back, or all
  // marched here, timed as one: the cells below then take theirs in order, shading as they did)
  let hits: Float64Array | undefined, gn: Float32Array | undefined, gsh: Uint8Array | undefined, gao: Float32Array | undefined, cellMask: Uint8Array | undefined, rays: Float64Array | undefined, ri = 0;
  // (and with them, at each hit in order, what of its shade is the field's alone (T.own): its normal and the joins'
  // choices, read back (kn, kw), or worked out as shade() does, timed, and kept with the hits after the cells below)
  let kn: Float64Array | undefined, kw: Slots | undefined, keepHits: (() => void) | undefined, hi = 0, ownMs = 0;
  const hitsIn = (t: Float64Array) => { let h = 0; for (let i = 0; i < t.length; i++) if (!(t[i] < 0)) h++; return h; };
  // (a pure function's data as it was given: then the march is what a fresh one would be, and leaves it so; one
  // that wrote into it, here or between traces, is an error, nothing kept)
  const intact = () => { const bad = T.intact?.(); if (bad) throw new PxError(`${who}: ${bad}`); };
  const key = kept.trace && kept.on?.() !== false ? T.key : undefined;
  // (a pure field's trace big enough, where more threads march faster (spread): its rays aimed first, as for the store,
  // and marched there, or here when they can't be; each such trace timed while the number is measured)
  const big = !!T.pure && N >= SPREAD_MIN, th = big ? spread.threads?.() ?? 1 : 1, many = th > 1;
  const preList = T.sdf ? PREMARCHED.get(T.sdf.C) : undefined;
  const wantGpu = !!T.sdf && !!spread.gpu && (N >= SPREAD_MIN || !!preList);
  let w0 = big && !wantGpu && spread.timed ? performance.now() : 0, k: ReturnType<NonNullable<typeof kept.trace>> = undefined;
  if (key || many || wantGpu) {
    const all = new Float64Array(GW * GH * 9), mask = new Uint8Array(GW * GH);
    const rayInto = cam.rayInto, halfK = K / 2;
    let n = 0;
    for (let gy = 0; gy < GH; gy++) {
      const py = (gy0 + gy) * K + halfK, row = gy * GW;
      for (let gx = 0; gx < GW; gx++) {
        if (rayInto((gx0 + gx) * K + halfK, py, T.lo, T.hi, all, n)) {
          mask[row + gx] = 1;
          n += 9;
        }
      }
    }
    const mine = all.slice(0, n);
    k = key ? kept.trace!(key, mine) : undefined;
    if (k || many || wantGpu) {
      if (k) intact();
      cellMask = mask; rays = mine;
      // (read back only whole: a hit's three numbers and its joins' choices for each hit, or all of it made again)
      const S = T.own!.slots, H = k?.t?.length === n / 9 ? hitsIn(k.t) : -1;
      if (H >= 0 && k!.n?.length === 3 * H && k!.w?.length === S * H) { hits = k!.t; kn = k!.n; kw = k!.w; w0 = 0; }
      else {
        const m0 = performance.now();
        const preHit = preList && n > 0 ? preList.find((e) => sameRays(e.rays, mine)) : undefined;
        const gs = preHit
          ? preHit.res
          : wantGpu && N >= SPREAD_MIN && n > 0
            ? spread.gpu!(T.sdf!, mine, {
                normals: true,
                shadows: o.shadows !== false,
                ao: aoK > 0 && !!T.ao,
                light: L,
                soft,
                lo: T.lo,
                hi: T.hi,
              })
            : undefined;
        const s = !gs && many ? spread.march!(T.pure!, mine) : undefined;
        let ms = gs?.ms ?? s?.ms ?? 0;
        if (gs) { hits = gs.t; gn = gs.n; gsh = gs.shadow; gao = gs.ao; w0 = 0; }
        else if (s) hits = s.t;
        else {
          const cnt = n / 9, t = (hits = new Float64Array(cnt));
          const o3: V3 = [0, 0, 0], d3: V3 = [0, 0, 0];
          for (let j = 0; j < cnt; j++) {
            const b = j * 9;
            o3[0] = mine[b]; o3[1] = mine[b + 1]; o3[2] = mine[b + 2];
            d3[0] = mine[b + 3]; d3[1] = mine[b + 4]; d3[2] = mine[b + 5];
            t[j] = T.hit(o3, d3, mine[b + 6], mine[b + 7], mine[b + 8]);
          }
          ms = performance.now() - m0;
        }
        if (k) {
          intact();
          const H = hitsIn(hits), tk = hits, nk = new Float64Array(3 * H), wk = new Int32Array(S * H), kk = k;
          kn = nk; kw = wk;
          keepHits = () => { if (hi === H) { intact(); kk.put(tk, ms + ownMs, nk, wk); } };
        }
      }
    }
  }
  // (and at each hit what the paint gives, the material and the part as one number, under the trace's key and the
  // field's looks, when its paint functions are pure: read back whole (the names it gave that the field hadn't joining
  // its materials, as giving them did), or made, each timed, and kept after the cells below; their data as given before
  // and after. A pure field painted by a function that isn't: timed and told under --profile, kept.left)
  const looks = k?.paint && kn ? T.own!.looks() : undefined, base = T.names.length;
  let pv: Slots | undefined, pk: Int32Array | undefined, keepPaint: (() => void) | undefined, paintMs = 0;
  const painted = () => { const bad = looks!.intact(); if (bad) throw new PxError(`${who}: ${bad}`); };
  if (looks) {
    painted();
    const P = k!.paint!(looks.key), H = kn!.length / 3;
    if (P.v?.length === H && P.base === base) { pv = P.v; T.names.push(...P.names); }
    else { const v = (pk = new Int32Array(H)); keepPaint = () => { if (hi === H) { painted(); P.put(v, T.names.slice(base), base, paintMs); } }; }
  }
  const timePaint = !!pk || (!!k?.paint && !!kn && !looks && !!kept.left);
  // (pxl build --profile, kept.left: a field that can't be kept, each ray's march timed and told; else T.hit itself)
  const left = T.impure && kept.left;
  let marched = 0;
  const hit = left ? (q: V3, w: V3, a: number, b: number, e: number) => { const m0 = performance.now(), t = T.hit(q, w, a, b, e); marched += performance.now() - m0; return t; } : T.hit;
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      let ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, e: number, t: number, rIdx = -1;
      if (hits) {
        if (!cellMask![gy * GW + gx]) continue;
        rIdx = ri++;
        const b = 9 * rIdx;
        ox = rays![b]; oy = rays![b + 1]; oz = rays![b + 2];
        dx = rays![b + 3]; dy = rays![b + 4]; dz = rays![b + 5];
        e = rays![b + 8]; t = hits[rIdx];
      } else {
        if (!aim(gx, gy)) continue;
        ox = ar!.o[0]; oy = ar!.o[1]; oz = ar!.o[2];
        dx = ar!.d[0]; dy = ar!.d[1]; dz = ar!.d[2];
        e = ae; t = hit(ar!.o, ar!.d, at0, at1, e);
      }
      const cx = (gx0 + gx) * K + K / 2, cy = (gy0 + gy) * K + K / 2;
      if (t < 0) continue;
      const p: V3 = [ox + dx * t, oy + dy * t, oz + dz * t], i = gy * GW + gx;
      depth[i] = axisDepth(p);
      // drawn already nearer the eye (mesh()'s depth): there, but hidden
      if (vis) { const q = c.index(cx - K / 2, cy - K / 2); if (q >= 0 && vis[q] < depth[i]) hidden[i] = 1; }
      // the normal, the material there, the light
      let s: ReturnType<Tracer["shade"]>;
      if (!kn) s = gn ? T.shadeN!(p, [gn[3 * rIdx], gn[3 * rIdx + 1], gn[3 * rIdx + 2]]) : T.shade(p, e);
      else {
        let nn: V3, v: number;
        if (keepHits) {
          const m0 = performance.now();
          nn = gn ? T.own!.fieldN!(p, [gn[3 * rIdx], gn[3 * rIdx + 1], gn[3 * rIdx + 2]], kn, kw as Int32Array, hi) : T.own!.field(p, e, kn, kw as Int32Array, hi);
          ownMs += performance.now() - m0;
        }
        else nn = pv ? [kn[3 * hi], kn[3 * hi + 1], kn[3 * hi + 2]] : T.own!.again(kn, kw!, hi);
        if (pv) v = pv[hi];
        else if (timePaint) { const m0 = performance.now(); v = T.own!.paint(p, nn); paintMs += performance.now() - m0; if (pk) pk[hi] = v; }
        else v = T.own!.paint(p, nn);
        hi++;
        s = T.own!.shade(nn, v);
      }
      const { n, m: mi, part } = s, k = mi < 0 ? drawn(0) : matIndex(mi);
      pt[i] = part ?? -1;
      nrm[i * 3] = n[0]; nrm[i * 3 + 1] = n[1]; nrm[i * 3 + 2] = n[2];
      m[i] = k;
      const ramp = ramps[k], up = T.lift(e), q: V3 = [p[0] + n[0] * up, p[1] + n[1] * up, p[2] + n[2] * up];
      const isLeaf = leaves[k];
      const rawDot = isLeaf ? Math.abs(dot(n, L)) : dot(n, L);
      const diffuse = Math.max(0, (rawDot + soft) / (1 + soft));
      const blocked = diffuse > 0 && o.shadows !== false && (gsh ? gsh[rIdx] !== 0 : blocks(q, 0, e));
      const sun = diffuse > 0 ? (blocked ? (isLeaf ? diffuse * 0.5 : 0) : diffuse) : 0;
      if (wpos) { wpos[i * 3] = p[0] + cam.at[0]; wpos[i * 3 + 1] = p[1] + cam.at[1]; wpos[i * 3 + 2] = p[2] + cam.at[2]; wsun![i] = sun > 0 && (!Wl!.map || Wl!.map.sees(wpos[i * 3], wpos[i * 3 + 1], wpos[i * 3 + 2], -1, Math.max(0.2, diffuse))) ? 1 : 0; }
      const occ = aoK > 0 && T.ao ? (gao ? gao[rIdx] : T.ao(p, n)) : 0;
      let lv = 0.1 + 0.65 * sun + 0.2 * (0.5 + 0.5 * n[2]) - aoK * (isLeaf ? 0.175 : 0.35) * Math.max(0, Math.min(1, occ));
      if (shines[k] > 0) {
        // the light mirrored by the surface, toward the eye: a glint
        const dn = dx * n[0] + dy * n[1] + dz * n[2];
        const rfl = (dx - 2 * dn * n[0]) * L[0] + (dy - 2 * dn * n[1]) * L[1] + (dz - 2 * dn * n[2]) * L[2];
        if (sun > 0 && rfl > 0) lv += shines[k] * rfl ** 12;
      }
      // needles in strokes: the sunlit part a step lighter in bands across the way round the upright
      if (strokes[k] > 0 && sun > 0.15 && lv < 0.85) {
        const th = Math.hypot(n[0], n[1]) || 1, u = (p[0] * -n[1] + p[1] * n[0]) / th / strokes[k];
        if (u - Math.floor(u) < 0.25) lv += 0.09;
      }
      tone[i] = Math.max(0, Math.min(ramp.length - 1, Math.round(lv * (ramp.length - 1))));
    }
  keepHits?.();
  keepPaint?.();
  const by = `${c.owner?.name ?? "?"}${o.part ? `, part ${o.part}` : ""}`;
  if (left) left(by, T.impure!, marched);
  if (timePaint && !pk) kept.left!(by, T.own!.of, paintMs, true);
  if (w0) spread.timed!(T.pure!, N, performance.now() - w0);
  // flat materials (e.g. 2 px blades): snap each (part, material) group to its dominant tone to eliminate per-pixel checker speckle
  if (flats.some(Boolean)) {
    const counts = new Map<string, Map<number, number>>();
    for (let i = 0; i < N; i++) {
      const k = m[i];
      if (k < 0 || !flats[k]) continue;
      const gk = `${pt[i]}:${k}`;
      let cm = counts.get(gk);
      if (!cm) counts.set(gk, (cm = new Map()));
      cm.set(tone[i], (cm.get(tone[i]) ?? 0) + 1);
    }
    const mode = new Map<string, number>();
    for (const [gk, cm] of counts) {
      let bestT = 0, bestN = -1;
      for (const [t, cnt] of cm) if (cnt > bestN || (cnt === bestN && t > bestT)) { bestN = cnt; bestT = t; }
      mode.set(gk, bestT);
    }
    for (let i = 0; i < N; i++) {
      const k = m[i];
      if (k < 0 || !flats[k]) continue;
      if (keepGlint && tone[i] === ramps[k].length - 1) continue;
      tone[i] = mode.get(`${pt[i]}:${k}`)!;
    }
  }
  // tones in clusters: a cell whose tone none of its four neighbours of the same material share takes
  // the one most of them have (three or four); with clean: { keepGlint: true }, isolated top-ramp glints are preserved
  const was = tone.slice();
  for (let gy = 1; gy < GH - 1; gy++)
    for (let gx = 1; gx < GW - 1; gx++) {
      const i = gy * GW + gx, k = m[i];
      if (k < 0) continue;
      if (keepGlint && was[i] === ramps[k].length - 1) continue;
      const nb = [i - 1, i + 1, i - GW, i + GW].filter((j) => m[j] === k).map((j) => was[j]);
      if (nb.length < 3 || nb.includes(was[i])) continue;
      const best = nb.find((v) => nb.filter((u) => u === v).length >= 3) ?? (nb.length === 4 && nb.filter((u) => u === nb[0]).length === 2 ? nb[0] : undefined);
      if (best !== undefined) tone[i] = best;
    }

  // the contour: a cell with nothing beside it, or something far behind; lit toward the light,
  // outlined away from it (not a part a cell thin: it keeps its tone)
  const gap = persp ? 0.25 : Math.max(0.15, 3 / scale);
  // (with inner lines, another part beside it is never open: the line between them is the one behind's)
  const open = (gx: number, gy: number, i: number) => gx < 0 || gy < 0 || gx >= GW || gy >= GH || m[gy * GW + gx] < 0 || (depth[gy * GW + gx] > depth[i] + gap && !(innerOn && pt[gy * GW + gx] !== pt[i]));
  // a part's pixel next to another part nearer by half a pixel: the line round that one
  const nearBy = persp ? 0.05 : 0.5 / scale;
  // (pieces of one part, `.part()`s inside it, are parted by its own darkest tone, as locks of hair are;
  // parts from each other by the line: 2 and 1)
  const top = (T.parts ?? []).map((n) => n.split(".")[0]);
  const behind = (gx: number, gy: number, i: number) => {
    let seam = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = gx + dx, y = gy + dy, j = y * GW + x;
      if (!(x >= 0 && y >= 0 && x < GW && y < GH && m[j] >= 0 && !hidden[j] && pt[j] !== pt[i] && depth[j] < depth[i] - nearBy)) continue;
      if (pt[j] < 0 || pt[i] < 0 || top[pt[j]] !== top[pt[i]]) return 1;
      seam = 2;
    }
    return seam;
  };
  // clean, a pixel artist's pass over a small thing before its lines: no black run 2 px thick, the
  // outline whole. A cell of an inner line along the outline (the clear on one side, the part in front
  // on the other: a sliver) is cut, the outline taking its place; then a cell alone or sticking out a
  // pixel (its one neighbour inside, with three or four of its own: a nose smaller than a pixel, a
  // tuft's tip); an inner line under a nearer part's own line is left out, that one line enough
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // (j at x, y in front of i by an inner line, not a seam between pieces of one part)
  const inkBy = (i: number, x: number, y: number) => {
    const j = y * GW + x;
    return x >= 0 && y >= 0 && x < GW && y < GH && m[j] >= 0 && !hidden[j] && pt[j] !== pt[i] && depth[j] < depth[i] - nearBy && (pt[j] < 0 || pt[i] < 0 || top[pt[j]] !== top[pt[i]]);
  };
  if (cleanAny) {
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH && m[y * GW + x] >= 0;
    const cutAll = (f: (gx: number, gy: number, i: number) => boolean) => {
      const cut: number[] = [];
      for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) { const i = gy * GW + gx; if (m[i] >= 0 && f(gx, gy, i)) cut.push(i); }
      for (const i of cut) m[i] = -1;
    };
    if (cleanSlivers && innerOn && !dark) cutAll((gx, gy, i) => D4.some(([dx, dy]) => inkBy(i, gx + dx, gy + dy) && !on(gx - dx, gy - dy)));
    if (cleanSpecks) {
      const nbs = (x: number, y: number) => +on(x - 1, y) + +on(x + 1, y) + +on(x, y - 1) + +on(x, y + 1);
      cutAll((gx, gy) => { const n = nbs(gx, gy); return !n || (n === 1 && D4.some(([dx, dy]) => on(gx + dx, gy + dy) && nbs(gx + dx, gy + dy) >= 3)); });
    }
  }
  // hems: under a material that hangs, where nothing is below, every other column a point of it 1 to
  // `hem` px long, a step darker each px, as deep as what it hangs from (after clean: points, not
  // pixels sticking out)
  if (hems.some((v) => v > 0))
    for (let gy = GH - 2; gy >= 0; gy--)
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx, k = m[i];
        if (k < 0 || !hems[k] || m[i + GW] >= 0 || (gx + gy) % 2) continue;
        for (let d = 1, n = 1 + (((gx >> 1) + gy) % hems[k]); d <= n && gy + d < GH && m[i + d * GW] < 0; d++) {
          const j = i + d * GW;
          m[j] = k; tone[j] = Math.max(0, tone[i] - d); depth[j] = depth[i]; hidden[j] = hidden[i]; pt[j] = pt[i];
          nrm[j * 3] = nrm[i * 3]; nrm[j * 3 + 1] = nrm[i * 3 + 1]; nrm[j * 3 + 2] = nrm[i * 3 + 2];
          if (wpos) { wpos.set(wpos.subarray(i * 3, i * 3 + 3), j * 3); wsun![j] = wsun![i]; }
        }
      }
  // (every part in front of it there has a line of its own the same way: 2 px of line)
  const twice = (gx: number, gy: number, i: number) => {
    const by = D4.filter(([dx, dy]) => inkBy(i, gx + dx, gy + dy));
    return by.length > 0 && by.every(([dx, dy]) => inkBy((gy + dy) * GW + gx + dx, gx + 2 * dx, gy + 2 * dy));
  };
  const norm = c.img.normals(), zbuf = (c.img.depth ??= new Float32Array(W * H).fill(Infinity));
  // what each part is called on the picture: the drawing's part, then the field's own
  const own = (T.parts ?? []).map((n) => partIndex(c.img, o.part ? `${o.part}.${n}` : n)), whole = o.part !== undefined ? partIndex(c.img, o.part) : -1;
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const i = gy * GW + gx;
      if (m[i] < 0 || hidden[i] || o.hide) continue;
      const ramp = ramps[m[i]];
      let col = ramp[tone[i]];
      let toward = false, away = false, both = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!open(gx + dx, gy + dy, i)) continue;
        if (dx * lx + dy * ly > 0) { toward = true; both += dx * lx > 0 || dy * ly > 0 ? (dx ? 1 : 2) : 0; }
        else if (!open(gx - dx, gy - dy, i)) away = true;
      }
      const seam = innerOn && !(cleanSlivers && twice(gx, gy, i)) ? behind(gx, gy, i) : 0;
      if (seam) col = seam === 2 ? ramp[0] : innerKey ?? ramp[0];
      else if (away && o.outline !== false) col = outKey ?? ramp[0];
      else if (toward && o.rim !== false) col = ramp[Math.min(ramp.length - 1, Math.max(tone[i] + 1, typeof o.rim === "number" && both === 3 ? Math.round(o.rim * (ramp.length - 1)) : 0))];
      // the normal as the picture sees it (x right, y down, z toward the eye)
      const n: V3 = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], nx = dot(n, R), ny = -dot(n, U), nz = -dot(n, F);
      const em = emits[m[i]];
      // in the world's light, as mesh() lights its sprites: the art's tone times the sky's and the sun's (skipped when unlit or self-emitting)
      if (Wl && !o.unlit && !em) col = shine(col, n, wpos![i * 3], wpos![i * 3 + 1], wpos![i * 3 + 2], Wl, wsun![i], 0.5);
      for (let y = 0; y < K; y++)
        for (let x = 0; x < K; x++) {
          const px = (gx0 + gx) * K + x, py = (gy0 + gy) * K + y, j = c.index(px, py);
          if (j < 0 || (vis && vis[j] < depth[i])) continue;
          if (!c.plot(px, py, col)) continue;
          setNormal(norm, j, nx, ny, nz);
          zbuf[j] = depth[i];
          if (em > 0) (c.img.emit ??= new Uint8Array(W * H))[j] = Math.round(255 * em);
          else if (c.img.emit) c.img.emit[j] = 0;
          const pk = pt[i] >= 0 ? own[pt[i]] : whole;
          if (pk >= 0) c.img.parts!.ids[j] = pk;
        }
    }
  // ink: a line all round outside it, on each cell beside one it drew (not behind what is nearer there);
  // ink true or 2: the line tone of the nearest cell's material, its second where the line faces the light
  if ((inkKey !== null || lineN) && !o.hide)
    for (let gy = 0; gy < GH; gy++)
      for (let gx = 0; gx < GW; gx++) {
        if (m[gy * GW + gx] >= 0) continue;
        let z = Infinity, by = -1, lit = false;
        for (const [dx, dy] of D4) { const x = gx + dx, y = gy + dy, j = y * GW + x; if (x >= 0 && y >= 0 && x < GW && y < GH && m[j] >= 0 && !hidden[j] && depth[j] < z) { z = depth[j]; by = j; lit = -dx * lx - dy * ly > 0; } }
        if (z === Infinity) continue;
        const col = inkKey ?? lines[m[by]][lineN === 2 && lit ? 1 : 0];
        for (let y = 0; y < K; y++)
          for (let x = 0; x < K; x++) {
            const px = (gx0 + gx) * K + x, py = (gy0 + gy) * K + y, j = c.index(px, py);
            if (j >= 0 && !(vis && vis[j] < z)) c.plot(px, py, col);
          }
      }

  // through a camera, its shadow on what is drawn: each block of what has a depth, put back in the
  // world, and the way from it to the light marched through the field
  if (o.hide && !persp) throw new PxError(`${who}: hide (its shadow alone) is through a perspective() camera`);
  if (!persp || castK <= 0 || !vis) return;
  clearVram(c.img);
  const { P, eye } = cam;
  const steps = c.pal.stepMap(-1);
  // in the world's light, the sun's share taken away, as mesh()'s shadows on a floor do (the sky's light
  // left; ponytail: a floor's share on walls and sprites too, the receiving normal unknown here)
  const upk = Wl && o.cast === undefined ? Math.max(0, Wl.dir[2]) : -1, keep = Wl && upk >= 0 ? Wl.sky.map((s, k) => s / (s + Wl.sun[k] * upk || 1)) : undefined;
  const down = (col: Color) => {
    if (keep) return fromLinear(LIN[col >>> 24] * keep[0], LIN[(col >>> 16) & 255] * keep[1], LIN[(col >>> 8) & 255] * keep[2], col);
    const st = steps.get(col);
    return st !== undefined && st !== col ? st : fromLinear(LIN[col >>> 24] * (1 - castK), LIN[(col >>> 16) & 255] * (1 - castK), LIN[(col >>> 8) & 255] * (1 - castK), col);
  };
  // where the shadow can fall: the box, and the box carried away from the light down to the ground (z_world = 0, or its own foot if lower)
  const foot = Math.min(T.lo[2], -cam.at[2]);
  const away: V3[] = corners(T.lo, T.hi).flatMap((p) => { const s = L[2] > 0.05 ? Math.max(0, (p[2] - foot) / L[2]) : 0; return [p, [p[0] - L[0] * s, p[1] - L[1] * s, foot] as V3]; });
  const sp = away.map(toScreen);
  if (!sp.some((p) => p)) return;
  const all = sp.every((p) => p);
  const sx0 = all ? Math.max(x0, Math.floor(Math.min(...sp.map((p) => p![0]))) - K) : x0, sx1 = all ? Math.min(x0 + W, Math.ceil(Math.max(...sp.map((p) => p![0]))) + K) : x0 + W;
  const sy0 = all ? Math.max(y0, Math.floor(Math.min(...sp.map((p) => p![1]))) - K) : y0, sy1 = all ? Math.min(y0 + H, Math.ceil(Math.max(...sp.map((p) => p![1]))) + K) : y0 + H;
  if (T.sdf && spread.gpu) {
    const cbx: number[] = [], cby: number[] = [], cq: number[] = [], crays: number[] = [];
    for (let by = Math.floor(sy0 / K); by * K < sy1; by++)
      for (let bx = Math.floor(sx0 / K); bx * K < sx1; bx++) {
        const cx = bx * K + K / 2, cy = by * K + K / 2, q = c.index(cx - K / 2, cy - K / 2);
        if (q < 0 || !Number.isFinite(vis[q])) continue;
        const g = bx - gx0, gyy = by - gy0;
        if (g >= 0 && gyy >= 0 && g < GW && gyy < GH && m[gyy * GW + g] >= 0 && !hidden[gyy * GW + g]) continue;
        const dir = P!.ray(cx - 0.5, cy - 0.5), t = vis[q] / dot(dir, F), p: V3 = [eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t];
        const s = slab(p, L, T.lo, T.hi);
        if (!s || s[1] < 0.02) continue;
        cbx.push(bx); cby.push(by); cq.push(q);
        crays.push(p[0], p[1], p[2], L[0], L[1], L[2], Math.max(0.02, s[0]), s[1], 0.01);
      }
    if (cbx.length >= 64) {
      const gs = spread.gpu!(T.sdf, Float64Array.from(crays), { normals: false, shadows: false, ao: false });
      if (gs) {
        for (let ci = 0; ci < cbx.length; ci++) {
          if (gs.t[ci] < 0) continue;
          const bx = cbx[ci], by = cby[ci], q = cq[ci];
          for (let y = 0; y < K; y++)
            for (let x = 0; x < K; x++) {
              const j = c.index(bx * K + x, by * K + y);
              if (j >= 0 && Math.abs(vis[j] - vis[q]) < 0.5) c.img.data[j] = down(c.img.data[j]);
            }
        }
        return;
      }
    }
    for (let ci = 0; ci < cbx.length; ci++) {
      const b = ci * 9;
      if (T.hit([crays[b], crays[b + 1], crays[b + 2]], L, crays[b + 6], crays[b + 7], 0.01) < 0) continue;
      const bx = cbx[ci], by = cby[ci], q = cq[ci];
      for (let y = 0; y < K; y++)
        for (let x = 0; x < K; x++) {
          const j = c.index(bx * K + x, by * K + y);
          if (j >= 0 && Math.abs(vis[j] - vis[q]) < 0.5) c.img.data[j] = down(c.img.data[j]);
        }
    }
    return;
  }
  for (let by = Math.floor(sy0 / K); by * K < sy1; by++)
    for (let bx = Math.floor(sx0 / K); bx * K < sx1; bx++) {
      const cx = bx * K + K / 2, cy = by * K + K / 2, q = c.index(cx - K / 2, cy - K / 2);
      if (q < 0 || !Number.isFinite(vis[q])) continue;
      const g = bx - gx0, gyy = by - gy0;
      if (g >= 0 && gyy >= 0 && g < GW && gyy < GH && m[gyy * GW + g] >= 0 && !hidden[gyy * GW + g]) continue;
      const dir = P!.ray(cx - 0.5, cy - 0.5), t = vis[q] / dot(dir, F), p: V3 = [eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t];
      if (!blocks(p, 0.02, 0.01)) continue;
      for (let y = 0; y < K; y++)
        for (let x = 0; x < K; x++) {
          const j = c.index(bx * K + x, by * K + y);
          if (j >= 0 && Math.abs(vis[j] - vis[q]) < 0.5) c.img.data[j] = down(c.img.data[j]);
        }
    }
}
