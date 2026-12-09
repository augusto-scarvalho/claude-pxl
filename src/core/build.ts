// Turns an asset definition into an image: base -> items (ops, grids, functions, layers)
// -> post-processing (mirror, swap, flip, rot, outline, crop). Optionally traced.
import { Canvas, FACING, type Placed, type Placement, type Resolver, betweenKey, frameStart } from "./canvas.ts";
import { type Color, MIXES, TRANSPARENT, oklab, pack, toHex } from "./color.ts";
import { PxError, wrap } from "./errors.ts";
import { Img, type Lamp, clearVram, mapPoints, moveBoxes, parseBlob } from "./image.ts";
import { reduceEdges } from "./vision.ts";
import { applyGlow } from "./glow.ts";
import { applyLighting } from "./light.ts";
import { rotate } from "./rotate.ts";
import { normalImage } from "./normals.ts";
import { type PostOpts, applyPost, postAt } from "./post.ts";
import { applyForm } from "./form.ts";
import { followInk, innerLines } from "./inked.ts";
import { type AssetDef, type FrameOpts, type GlowOpts, type Item, type Layer, type LayerOpts, type LightingOpts, type Op, type PlaceOpts, type RelightOpts, type TileLayer, type Timeline, isLayer, isOp } from "./model.ts";
import type { Palette } from "./palette.ts";
import { Trace } from "./trace.ts";
import { bayer, fmtArgs, gridRows, gridSize, profile, type Region } from "./util.ts";
import { CAMERA_OPTS, type CameraOpts, cameraPath } from "./camera.ts";

export interface BuildCtx extends Resolver {
  /** Art-file location from an error stack, if any frame points into an art file. */
  locFromStack(stack: string): string | undefined;
  /** Art-file location of the current call site. */
  callerLoc(): string | undefined;
  /** Builds for checking only: the whole-image passes (lighting, glow) are skipped; no check reads them. */
  readonly checksOnly?: boolean;
  /** A scene with a camera is built as its whole world, the camera's box drawn on it (shot --world). */
  readonly wholeWorld?: boolean;
  /** Keeping per-call source lines and pixel part ids (pxl inspect / pxl edit). */
  readonly where?: boolean;
  /** Assets defined inside an include(): host scenes don't re-emit their swap warnings. */
  readonly included?: ReadonlySet<string>;
  /** Runs an art-supplied callback so Project.moved() only re-digests top-level state when art JS may have mutated it. */
  runArt?<T>(fn: () => T): T;
}

/** Ops that read the frame and the loop (c.frame, c.frames), as a function can. */
const CLOCKED = new Set(["surface", "voxels", "volume", "splats", "model3d", "decal", "draw3d", "flame", "scroll", "clouds", "plume", "critters", "groundMarks", "effect", "smoke", "weather", "particles", "trail", "cast", "shake"]);
/** Does any item draw with a function or a clocked op (top level, in layers, frames, clips, plates)? */
export function drawsWithFunctions(items: Item[]): boolean {
  return items.some((v) => typeof v === "function" || (isLayer(v) && drawsWithFunctions(v.items)) || (isOp(v) && (CLOCKED.has(v.name) || drawsWithFunctions(v.args as Item[]))));
}
/** Ops whose arguments may hold user JS closures (fields, shaders, emitters, paths). */
const ART_OPS = new Set(["warp", "plane", "terrain", "mesh", "sprites3d", "surface", "voxels", "volume", "splats", "decal", "draw3d", "groundMarks", "particles", "trail", "cast", "shake", "weather"]);
function hasFunc(v: unknown, depth = 0): boolean {
  if (typeof v === "function") return true;
  if (!v || typeof v !== "object" || depth > 2) return false;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (hasFunc(v[i], depth + 1)) return true; return false; }
  for (const k in v) if (hasFunc((v as Record<string, unknown>)[k], depth + 1)) return true;
  return false;
}

export interface LayerOut {
  name: string;
  img: Img;
  /** How it reached the art: drawn as it is (unset), not at all, or blended (shade, light, blend, opacity, density). */
  how?: "hidden" | "blended";
  /** Its pixels ignore lighting (the layer's `unlit`): sparks, glows, skies; describe doesn't judge their lit side. */
  unlit?: boolean;
  /** A blended layer's mode in words ("opacity 0.45", "shade 2"), for describe. */
  mode?: string;
}

export interface BuildOut {
  img: Img;
  layers: LayerOut[];
  trace?: Trace;
  /** The ops it painted with (the outermost calls, its layers' too), in the order first used: what pxl lib and check's cards read it is drawn with. */
  ops?: Set<string>;
  /** Set when the asset is animated (an anim, or places one). */
  anim?: Timeline;
  /** The tilemaps it placed, cell by cell (for a Tiled export). */
  tilemaps?: TileLayer[];
  /** Reference layers composited over the art, for previews only (the art itself leaves them out). */
  guide?: Img;
  /** The reference layers themselves (strength k), in drawing coordinates. */
  refs?: { name: string; img: Img; k: number }[];
  /** What the layers were drawn over: the canvas as it was when the first layer began. */
  under?: Img;
  /** Everything stamped, scattered or hung, in drawing order. */
  placements: Placement[];
  /** Built with the loop of what it places as its clock (its functions saw the real frame). */
  clocked?: boolean;
  /** The lamps its lighting() lit by (drawing coordinates). */
  lamps?: Lamp[];
  /** A scene's camera at this frame: its top-left in the world, the world's size, and how far each layer was moved ("" the top level's): a placement's world place is its own plus its layer's. */
  camera?: { at: [number, number]; world: [number, number]; shift: Record<string, [number, number]> };
}

/** A placement's place in the world, seen through a camera (its layer's shift added back), and whether any of its box is on the picture. */
export function inWorld(b: BuildOut, p: Placement): { x: number; y: number; seen: boolean } {
  const [sx, sy] = b.camera?.shift[p.layer ?? ""] ?? [0, 0];
  return { x: p.x + sx, y: p.y + sy, seen: p.x < b.img.w && p.y < b.img.h && p.x + p.w > 0 && p.y + p.h > 0 };
}

/** Each scene's camera path on each clock it is built on (it is worked out frame by frame from 0): a scene's first build has none yet. */
const paths = new WeakMap<AssetDef, Map<string, (f: number) => [number, number]>>();
/**
 * The scene's camera (`camera: { world, follow, ... }`) at frame f: its top-left in the world. A stamp's id
 * to follow is found by building the frame with the camera at 0, 0, where the scene's coordinates are the world's.
 */
function cameraAt(ctx: BuildCtx, def: AssetDef, seed: number, f: number, tOf: (f: number) => number, ms: number, clock?: Timeline): [number, number] {
  const kept = paths.get(def) ?? paths.set(def, new Map()).get(def)!, key = `${ms}/${clock?.loop}`;
  let path = kept.get(key);
  if (!path) {
    const o = def.opts.camera as CameraOpts;
    if (typeof o !== "object" || o === null || Array.isArray(o)) throw new PxError(`camera is { world: [w, h], follow, ... }, got ${fmtArgs([o])}`);
    for (const k of Object.keys(o)) if (!CAMERA_OPTS.includes(k)) throw new PxError(`camera: unknown option '${k}' (allowed: ${CAMERA_OPTS.join(", ")})`);
    // (camera null: built with the camera at 0, 0)
    const id = o.follow, still = { ...def, opts: { ...def.opts, camera: null } } as unknown as AssetDef;
    // ponytail: following an id builds each frame once more; a function of the frame (a route's at) is free
    const target = typeof id === "function" ? (g: number) => (ctx.runArt ? ctx.runArt(() => id(g)) : id(g)) : typeof id === "string" ? (g: number) => {
      const p = buildAsset(ctx, still, seed, undefined, tOf(g), clock).placements.findLast((q) => q.id === id);
      // (where it was stamped: its pivot, else its top-left)
      return p && [p.x + Math.floor(p.img.pivot?.[0] ?? 0), p.y + Math.floor(p.img.pivot?.[1] ?? 0)];
    } : id === undefined ? () => null : undefined;
    if (!target) throw new PxError(`camera: follow is a function of the frame giving [x, y] (a route's at) or [x, y, onGround], or a stamp's id, got ${fmtArgs([id])}`);
    kept.set(key, (path = cameraPath(o, [def.opts.w!, def.opts.h!], ms, target)));
  }
  return path(f);
}

/** An anim's frames: count and durations (ms), from its frame() items or { frames, fps }. */
export function animTimeline(def: AssetDef): Timeline {
  const fps = def.opts.fps ?? 8, ms = def.opts.ms;
  if (!(fps > 0)) throw new PxError(`fps must be > 0, got ${fps}`);
  if (ms !== undefined && !(typeof ms === "number" ? ms > 0 : Array.isArray(ms) && ms.length && ms.every((v) => v > 0)))
    throw new PxError(`ms is a frame's duration, or each frame's ([200, 200, 400]), above 0, got ${fmtArgs([ms])}`);
  // a frame's duration: its frame()'s ms, else the anim's ms (one for all, or a list, frame by frame), else 1000 / fps
  const unit = typeof ms === "number" ? ms : 1000 / fps, each = Array.isArray(ms) ? ms : undefined;
  // frame() items may sit at the top level or inside layers; frame k of every list plays together.
  let lists: Op[][] = [];
  const walk = (items: Item[]) => {
    lists.push(items.filter((v): v is Op => isOp(v) && v.name === "frame"));
    for (const v of items) if (isLayer(v)) walk(v.items);
  };
  walk(def.items);
  lists = lists.filter((l) => l.length);
  const n = lists.length ? Math.max(...lists.map((l) => l.length)) : Math.max(1, Math.floor(def.opts.frames ?? each?.length ?? 1));
  if (!lists.length && each && def.opts.frames !== undefined && Math.floor(def.opts.frames) !== each.length)
    throw new PxError(`frames (${Math.floor(def.opts.frames)}) and ms (${each.length} entries) disagree: give one duration per frame or omit frames`, def.loc);
  const durations: number[] = [];
  for (let i = 0; i < n; i++) {
    // The first list that has frame i sets its duration.
    const f = lists.find((l) => l[i])?.[i];
    const fo = (f && isFrameOpts(f.args[0]) ? f.args[0] : {}) as FrameOpts;
    const d = fo.ms ?? ((fo.hold === undefined && each?.[i]) || unit * (fo.hold ?? 1));
    if (!(d > 0)) throw new PxError(`frame ${i} duration must be > 0`, f?.loc);
    durations.push(Math.round(d));
  }
  // reverse / pingpong play the drawn frames in another order: 0 1 2 3 2 1, 0 1 2 3 2 1, ...
  const dir = def.opts.dir ?? "forward";
  if (dir !== "forward" && dir !== "reverse" && dir !== "pingpong") throw new PxError(`dir must be "forward", "reverse" or "pingpong", got ${fmtArgs([dir])}`);
  const order = dir === "reverse" ? durations.map((_, i) => n - 1 - i)
    : dir === "pingpong" && n > 2 ? [...durations.keys(), ...durations.slice(1, -1).map((_, i) => n - 2 - i)] : undefined;
  const play = order ? order.map((k) => durations[k]) : durations;
  const loop = play.reduce((a, d) => a + d, 0);
  return { loop, step: play.reduce(gcd), durations: play, once: def.opts.loop === false, ...(order ? { order } : {}), ...(dir !== "forward" ? { dir } : {}) };
}

/** How many frames an anim draws (pingpong plays some of them twice). */
export function drawnFrames(tl: Timeline): number {
  return tl.order ? Math.max(...tl.order) + 1 : tl.durations!.length;
}

/** A sprite's `frame: n` of the anim its base names: when that frame starts in it. */
function frameOf(ctx: BuildCtx, base: string, seed: number, n: unknown): number {
  const tl = ctx.timeline(base, seed);
  if (!tl?.durations) throw new PxError(`frame ${fmtArgs([n])}: base '${base}' is ${tl ? "animated by what it places" : "still"}, not an anim (frame takes one of an anim's frames)`);
  const count = drawnFrames(tl);
  if (!Number.isInteger(n) || (n as number) < 0 || (n as number) >= count) throw new PxError(`frame ${fmtArgs([n])} of '${base}': its frames are 0 to ${count - 1}`);
  return frameStart(tl, n as number);
}

/** Index of the frame showing at time t. */
export function frameAt(tl: Timeline, t: number): number {
  const d = tl.durations!;
  let tt = tl.once ? Math.min(Math.max(0, t), tl.loop - 1) : ((t % tl.loop) + tl.loop) % tl.loop;
  for (let i = 0; i < d.length; i++) {
    if (tt < d[i]) return i;
    tt -= d[i];
  }
  return d.length - 1;
}

export function gcd(a: number, b: number): number {
  a = Math.round(a); b = Math.round(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/**
 * A shade layer's shadows of other layers (`of`): each of their stamps and tiles again, silhouetted
 * and laid on the ground by the layer's `cast` (or its own `shadow`), unless `shadow: false` or its
 * name is in `except`; a function's too (run again, only what it stamps or tiles lands: a route's
 * walker, an anim stamped by the frame). One list of what stands: moved once, its shadow follows.
 */
function castsOf(def: AssetDef, l: Layer): Item[] {
  if (l.opts.shade === undefined || l.opts.shade === false) throw new PxError(`layer '${l.name}': of draws shadows, on a shade layer ({ shade: true or n })`, l.loc);
  if (l.opts.shadow !== undefined && l.opts.shadow !== "ellipse")
    throw new PxError(`layer '${l.name}': shadow must be "ellipse" (elliptical ground drop shadow on an of shade layer), got ${fmtArgs([l.opts.shadow])}`, l.loc);
  if (l.opts.shadow === "ellipse" && l.opts.cast !== undefined)
    throw new PxError(`layer '${l.name}': use cast (projected silhouette) or shadow: "ellipse" (elliptical ground blob), not both`, l.loc);
  const layerBlob = l.opts.blob !== undefined ? parseBlob(l.opts.blob, `layer '${l.name}': blob`, l.loc) : undefined;
  const defaultEllipse = l.opts.shadow === "ellipse" || (layerBlob !== undefined && l.opts.cast === undefined);
  // a copy's options as its shadow's, or none
  const shadowOf = (name: unknown, opts: unknown): PlaceOpts | undefined => {
    const { shadow, ...o } = (opts ?? {}) as { shadow?: unknown };
    if (shadow === false || l.opts.except?.includes(name as string)) return undefined;
    if (shadow === "ellipse" || (shadow && typeof shadow === "object" && !Array.isArray(shadow) && !("from" in shadow))) {
      const over = shadow === "ellipse" ? {} : parseBlob(shadow, `shadow of '${name}'`, l.loc);
      return { ...o, cast: { ...(layerBlob ?? {}), ...over }, silhouette: "#000000" } as PlaceOpts;
    }
    if (shadow === undefined && defaultEllipse) return { ...o, cast: { ...(layerBlob ?? {}) }, silhouette: "#000000" } as PlaceOpts;
    const k = shadow ?? l.opts.cast;
    return { ...o, cast: k === "sun" ? sunCast(def, l) : k, silhouette: "#000000" } as PlaceOpts;
  };
  return [l.opts.of].flat().flatMap((n) => {
    const src = def.items.find((v) => isLayer(v) && v.name === n) as Layer | undefined;
    if (!src) throw new PxError(`layer '${l.name}': of names no layer '${n}' of ${def.kind} '${def.name}'`, l.loc);
    return src.items.flatMap((v): Item[] => {
      if (typeof v === "function") return [(c: Canvas) => {
        // on a canvas of its own, so what else it draws lands nowhere; its stamps and tiles come here as shadows
        const s = Object.assign(Object.create(c) as Canvas, { img: new Img(c.img.w, c.img.h), log: undefined, maps: undefined, sorted: undefined, onOp: undefined });
        s.stamp = (name, x, y, o) => { if (typeof x === "object") [x, y, o] = [0, 0, x]; const k = shadowOf(name, o); if (k) c.stamp(name, x, y, k); else unseen(c, name, x, y, o); };
        s.tile = (name, x, y, cols, rows, o) => { const k = shadowOf(name, o); if (k) c.tile(name, x, y, cols, rows, k); };
        v(s);
      }];
      if (!isOp(v) || (v.name !== "stamp" && v.name !== "tile")) return [];
      const args = [...v.args], at = v.name === "stamp" ? (typeof args[1] === "object" && args[1] !== null ? 1 : 3) : 5, k = shadowOf(args[0], args[at]);
      if (!k) return v.name === "stamp" ? [(c: Canvas) => unseen(c, ...(args as Parameters<Canvas["stamp"]>))] : [];
      while (args.length < at) args.push(v.name === "stamp" ? 0 : 1);
      args[at] = k;
      return [{ ...v, args }];
    });
  });
}

/** A stamp with no shadow, stamped where nothing shows: what is placed by a relation to it finds it (its shadow beside it). */
function unseen(c: Canvas, ...a: Parameters<Canvas["stamp"]>): void {
  Canvas.prototype.stamp.apply(Object.assign(Object.create(c) as Canvas, { img: new Img(1, 1), log: undefined, maps: undefined, sorted: undefined, onOp: undefined }), a);
}

/** cast: "sun": look3d()'s light laid on a ground seen from above, what is h px up landing h * [kx, ky] away (long under a low sun). */
function sunCast(def: AssetDef, l: Layer): [number, number] {
  const L = def.look3d?.light;
  if (!L) throw new PxError(`layer '${l.name}': cast "sun" is look3d()'s light: call look3d({ light: [x, y, z] }) before the ${def.kind}`, l.loc);
  if (def.opts.world?.view !== "top") throw new PxError(`layer '${l.name}': cast "sun" lays the shadows on a ground seen from above: give the ${def.kind} world: { view: "top" } (seen from the side, cast is [kx, ky])`, l.loc);
  if (!(L[2] > 0)) throw new PxError(`layer '${l.name}': cast "sun": look3d()'s light ${JSON.stringify(L)} is at or under the horizon (its z, up, is 0 or less)`, l.loc);
  return [-L[0] / L[2], L[1] / L[2]];
}

/**
 * A layer's parallax by row, a floor in perspective: `{ top, bottom, rows: [y0, y1] }` (top at row y0 and above,
 * bottom at y1 and below, in line between) or `(y) => k`, y the layer's own row; undefined for a number or [x, y].
 */
function rowParallax(name: string, k: unknown, ctx: BuildCtx): ((y: number) => number) | undefined {
  if (typeof k === "function") return (y) => (ctx.runArt ? ctx.runArt(() => (k as (y: number) => number)(y)) : (k as (y: number) => number)(y));
  if (typeof k !== "object" || k === null || Array.isArray(k)) return undefined;
  const { top, bottom, rows } = k as { top?: number; bottom?: number; rows?: number[] };
  if (!(Number.isFinite(top) && Number.isFinite(bottom) && Array.isArray(rows) && rows.length === 2 && rows.every(Number.isFinite) && rows[1] > rows[0]) || Object.keys(k).length !== 3)
    throw new PxError(`layer '${name}': parallax by row is { top, bottom, rows: [y0, y1] } (top at row y0 and above, bottom at y1 and below: a floor 0.75 at its back, 1 at the fighters' line) or (y) => k, got ${fmtArgs([k])}`);
  return (y) => top! + (bottom! - top!) * Math.min(1, Math.max(0, (y - rows[0]) / (rows[1] - rows[0])));
}

function isFrameOpts(v: unknown): boolean {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !isOp(v) && !isLayer(v);
}

/**
 * `clock`: the loop of a sprite or scene that is animated by what it places, so its functions get
 * c.frame / c.frames / c.phase over it (an anim has its own frames).
 */
export function buildAsset(ctx: BuildCtx, def: AssetDef, seed: number, trace?: Trace, t = 0, clock?: Timeline): BuildOut {
  const { opts, pal } = def;
  const tl = def.kind === "anim" ? animTimeline(def) : undefined, g = opts.world?.ground;
  // (several: the first is what "ground" stands on; each made once here so a bad one says so)
  const groundAt = Array.isArray(g) ? (Array.isArray(g[0]) ? (g as number[][]).map(profile)[0] : profile(g as number[])) : typeof g === "number" ? () => g : undefined;
  const at = tl ? frameAt(tl, t) : 0;
  const frame = tl?.order ? tl.order[at] : at, frames = tl ? drawnFrames(tl) : 1;
  const tick = !tl && clock ? { frame: Math.round(t / clock.step), frames: Math.max(1, Math.round(clock.loop / clock.step)) } : undefined;
  // a camera: the picture a window onto a bigger world, its top-left there this frame (--world: the whole world, the camera's box on it)
  const cam = opts.camera == null ? undefined : cameraAt(ctx, def, seed, tick?.frame ?? at,
    (f) => (tl ? tl.durations!.slice(0, f).reduce((a, d) => a + d, 0) : f * (clock?.step ?? 0)), clock?.step ?? (tl ? tl.loop / tl.durations!.length : 1000 / (opts.fps ?? 8)), clock);
  const whole = cam && ctx.wholeWorld ? (opts.camera as CameraOpts).world : undefined, look = whole || opts.camera === null ? [0, 0] : cam;
  // how far a layer moves with it: by its parallax (1 the world, 0 the screen)
  const shift: Record<string, [number, number]> = {}, moved = (name: string, k: unknown = 1): [number, number] => {
    if (!look) { if (k !== 1) throw new PxError(`layer '${name}': parallax moves a layer with the scene's camera: give the ${def.kind} camera: { world, follow }`); return [0, 0]; }
    const [kx, ky] = typeof k === "number" ? [k, k] : Array.isArray(k) ? k : [NaN, NaN];
    if (!(Number.isFinite(kx) && Number.isFinite(ky))) throw new PxError(`layer '${name}': parallax is how much it moves with the camera, a number (1 the world, 0.2 far off, 0 the screen) or [x, y], got ${fmtArgs([k])}`);
    return (shift[name] = [Math.round(look[0] * kx), Math.round(look[1] * ky)]);
  };
  // Declarative scenes checked by `pxl check` (`checksOnly && !where`) never run lighting/glow/post and never read
  // scene-level norm/emit/parts buffers — and stamp-only declarative scenes never need their scene canvas filled/blitted
  // (all checks read placements, lamps, layers and rules, not the composited scene pixels).
  const onlyStamps = def.kind === "scene" && !opts.mx && !opts.my && !opts.swap && !opts.flip && !opts.rot && !opts.angle
    && !opts.outline && !opts.outline8 && !opts.inline && !opts.ink && !opts.form && !opts.inner && !opts.crop && !opts.register && !opts.palettize
    && def.items.some((v) => isOp(v) && v.name === "stamp")
    && def.items.every((v) => isOp(v) && (v.name === "stamp" || v.name === "text" || v.name === "rect" || v.name === "box" || v.name === "hline" || v.name === "vline" || v.name === "line" || v.name === "px" || v.name === "lamp" || v.name === "lighting" || v.name === "glow" || v.name === "post"));
  const skipMeta = def.kind === "scene" && !drawsWithFunctions(def.items) && !ctx.where && !!ctx.checksOnly;
  const skipPixels = onlyStamps && skipMeta;
  let base: Img;
  if (def.kind === "scene") {
    if (!opts.w || !opts.h) throw new PxError("scene needs { w, h }");
    base = whole ? new Img(whole[0], whole[1]) : new Img(opts.w, opts.h);
    if (opts.bg) {
      const bg = pal.resolve(opts.bg);
      if (bg !== null && !skipPixels) base.fill(bg);
    }
  } else if (opts.base) {
    // frame: n, that frame of the anim it names, a still (without it, a sprite made from an anim plays it)
    const from = opts.frame === undefined ? ctx.image(opts.base, seed, t) : ctx.image(opts.base, seed, frameOf(ctx, opts.base, seed, opts.frame), false);
    base = def.mirror ? from.flip("x") : from.copy();
    // a finer drawing (a 3D draft drawn k times over) brought down to its own pixels, its blocks lined up on its pivot
    // (where a render's origin lands: drawn at 1x, on a pixel's corner) and its pivot with it
    if (opts.shrink !== undefined) {
      const pv = base.pivot, k = typeof opts.shrink === "number" ? opts.shrink : opts.shrink.by, o = pv ? pv.map((v) => ((Math.round(v) % k) + k) % k) : [0, 0];
      if (o[0] || o[1]) base = base.sub(o[0], o[1], base.w - o[0], base.h - o[1]);
      const { sockets, boxes, grounded } = base, down = (f: (v: number) => number) => (x: number, y: number): [number, number] => [f(x / k), f(y / k)];
      base = shrinkBy(base, opts.shrink, pal);
      if (pv) base.pivot = [Math.floor((pv[0] - o[0]) / k), Math.floor((pv[1] - o[1]) / k)];
      // its sockets and boxes (a turnaround's footprint) with it: a socket in its pixel's block, as the pivot is; a
      // box's edges to the nearest block's; and that it stands on its pivot (a turnaround's drawing)
      if (sockets) base.sockets = mapPoints(sockets, down(Math.floor));
      if (boxes) base.boxes = moveBoxes(boxes, down(Math.round));
      if (grounded) base.grounded = true;
    }
  } else if (def.png) {
    // A strip anim ({ frames: n }) shows the n-th equal slice; anything else the whole image.
    const n = def.kind === "anim" && opts.frames ? frames : 1, fw = Math.floor(def.png.w / n);
    if (fw < 1) throw new PxError(`png is ${def.png.w}px wide: too narrow for ${n} frames`);
    base = n > 1 ? def.png.sub(frame * fw, 0, fw, def.png.h) : def.png.copy();
    if (def.mirror) base = base.flip("x");
    if (opts.palettize === true) base = base.remap(pal.snapMap(base.data));
  } else {
    let { w, h } = opts;
    if (!w || !h) {
      const s = inferSize(def.items);
      if (opts.mx) s.w = opts.mx === "c" ? 2 * s.w - 1 : 2 * s.w;
      if (opts.my) s.h = opts.my === "c" ? 2 * s.h - 1 : 2 * s.h;
      w ??= s.w;
      h ??= s.h;
    }
    if (!(w >= 1 && h >= 1)) throw new PxError("no size: give { w, h } or a grid string");
    base = whole ? new Img(whole[0], whole[1]) : new Img(w, h);
    if (opts.bg) {
      const bg = pal.resolve(opts.bg);
      if (bg !== null && !skipPixels) base.fill(bg);
    }
  }

  // Current layer being painted, so traced frames show the composite in progress.
  let cur: { img: Img; opts: LayerOpts } | undefined;
  const snap = trace
    ? (label: string, loc?: string) => {
        if (!cur) return trace.record(label, loc, base);
        const o = base.copy();
        blend(o, cur.img, cur.opts, pal);
        trace.record(label, loc, o);
      }
    : undefined;
  if (snap && def.kind === "scene") snap("background", def.loc);

  const ops = new Set<string>();
  const hook = (c: Canvas, tag = "") => {
    c.onOp = snap ? (name, args) => { ops.add(name); snap(`${name}(${fmtArgs(args)})${tag}`, c.loc ?? ctx.callerLoc()); } : (name) => ops.add(name);
  };

  const layers: LayerOut[] = [];
  const refs: { name: string; img: Img; k: number }[] = [];
  let under: Img | undefined;
  // Pixels of solid / wall layers, for lighting().
  let solid: Uint8Array | undefined, wall: Uint8Array | undefined, unlit: Uint8Array | undefined;
  // Pixels of `outline: false` layers still showing (the asset's outline isn't drawn around them), and of layers with
  // their own selout / floor: each its layer's place in `tags`, 1 up.
  let loose: Uint8Array | undefined;
  const tags: LayerOpts[] = [];
  if (![undefined, true, false, "rest"].includes(opts.palettize)) throw new PxError(`palettize is true (a png's colors to the nearest keys, before the items) or "rest" (after them, what they left off the palette), got ${fmtArgs([opts.palettize])}`);
  if (![undefined, true, false, "x", "y"].includes(opts.wrap)) throw new PxError(`wrap must be true, "x" or "y", got ${fmtArgs([opts.wrap])}`);
  const edges = opts.wrap ? { x: opts.wrap !== "y", y: opts.wrap !== "x" } : undefined;
  const maps: TileLayer[] = [];
  const placed: Placed = new Map(), log: Placement[] = [];
  const timed = (c: Canvas) => {
    c.maps = maps;
    c.placed = placed;
    c.log = log;
    c.wrap = edges;
    c.t = t;
    // (an anim's t past its loop, as shot --frames N asks: the frame one loop on, a whole loop's frames more)
    c.frame = tick?.frame ?? frame + (tl && !tl.once ? Math.floor(t / tl.loop) * frames : 0);
    c.frames = tick?.frames ?? frames;
    c.loop = tl ? tl.loop : clock?.loop ?? 0;
    c.hold = def.kind === "scene" && opts.loop === "hold";
    c.inAnim = !!tl;
    c.mirrored = !!def.mirror;
    c.k = opts.pixel ?? 1;
    c.look3d = def.look3d;
    c.owner = { name: def.name, loc: def.loc };
    c.groundAt = groundAt;
    c.skipMeta = skipMeta;
    c.skipPixels = skipPixels;
    if (cam) c.camera = [cam[0], cam[1], opts.w!, opts.h!];
    return c;
  };
  // moved by the camera: drawn at the world's coordinates less its shift, the ground still the world's
  const onCamera = (c: Canvas, [sx, sy]: [number, number]) => {
    c.ox -= sx; c.oy -= sy;
    if (groundAt && (sx || sy)) c.groundAt = (x) => groundAt(x + sx) - sy;
    return c;
  };
  const main = onCamera(timed(new Canvas(base, pal, ctx, 0, 0, seed)), moved(""));
  // Seed asset-level `sockets` before items run so c.shake() shifts them and c.setSocket() merges cleanly
  if (opts.sockets !== undefined) {
    const so = opts.sockets as unknown;
    if (typeof so !== "object" || so === null || Array.isArray(so) || !Object.values(so).every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
      throw new PxError(`sockets must be { name: [x, y], ... } in drawing coords, got ${fmtArgs([so])}`);
    base.sockets = Object.fromEntries(Object.entries(so as Record<string, number[]>).map(([k, p]) => [k, [def.mirror ? base.w - p[0] : p[0], p[1]] as [number, number]]));
  }
  hook(main);
  // After lighting(), pixels it changed still count as their palette color for glow().
  let preLight: { before: Uint32Array; after: Uint32Array } | undefined, lamps: Lamp[] | undefined;
  const keyed = () => {
    if (!preLight) return base.data;
    const k = base.data.slice();
    for (let i = 0; i < k.length; i++) if (k[i] === preLight.after[i]) k[i] = preLight.before[i];
    return k;
  };
  const onPass: OnPass = (name, args, loc) => {
    // the lamps lighting() lights by: the lit-side check reads each thing against the strongest
    if (name === "lighting" && base.lamps?.length) (lamps ??= []).push(...base.lamps.map((l) => ({ ...l })));
    // the checks read what was placed and how, not the lit pixels: 2/3 of a lit city frame's time
    if (ctx.checksOnly) return;
    if (name === "post") {
      // a scene with sizes: what the camera does is for them, not for the art at its own size
      if (opts.sizes) return;
      const o = postAt((args[0] ?? {}) as PostOpts, main.k);
      applyPost(base, o, o.fog ? pal.resolve(o.fog.color) : null, pal, main.frame);
      clearVram(base);
      snap?.("post", loc);
      return;
    }
    if (name === "glow") {
      const go = (args[1] ?? {}) as GlowOpts;
      const gOpts = main.k > 1 && !go.px && go.pixel === undefined ? { ...go, pixel: main.k } : go;
      base.data.set(applyGlow(base, args[0] as Parameters<typeof applyGlow>[1], gOpts, pal, keyed()).data);
      clearVram(base);
      snap?.("glow", loc);
      return;
    }
    const lo = (args[0] ?? {}) as LightingOpts;
    const none = () => new Uint8Array(base.data.length);
    // what gives light (effect("emit")) is drawn as it is, as an unlit layer is
    let un = unlit;
    if (base.emit) { un = un ? un.slice() : none(); for (let i = 0; i < un.length; i++) if (base.emit[i]) un[i] = 1; }
    const lit = applyLighting(base, { solid: solid ?? none(), wall: wall ?? none(), unlit: un }, base.lamps ?? [], lo, pal);
    if (base.norm) trace?.record("normal map", loc, normalImage(base));
    trace?.record("light map", loc, lit.map);
    const before = preLight ? keyed() : base.data.slice();
    base.data.set(lit.img.data);
    clearVram(base);
    preLight = { before, after: base.data.slice() };
    base.lamps = undefined; // consumed: stamping this lit asset elsewhere doesn't light twice
    snap?.("lighting", loc);
  };
  runItems(ctx, def.items, main, def.loc, onPass, (l) => {
    // the whole world: what stays on the screen (parallax 0: a sky, a HUD, a fade) isn't in it
    if (whole && [l.opts.parallax].flat().every((k) => k === 0)) return;
    under ??= base.copy();
    const limg = new Img(base.w, base.h), byRow = rowParallax(l.name, l.opts.parallax, ctx);
    // a floor in perspective (MUGEN's xscale): drawn on a canvas as wide as its rows' shifts reach, each
    // row then cut from it at its own; what has a pivot goes by whole at its pivot's row (Canvas.rowShift)
    let lc: Canvas, wide: Img | undefined;
    if (byRow && look) {
      const oy = (l.opts.y ?? 0) - look[1], at = (r: number) => {
        const k = byRow(r - oy);
        if (!Number.isFinite(k)) throw new PxError(`layer '${l.name}': parallax (y) => k gave ${fmtArgs([k])} for row ${r - oy}: a number (1 the world, 0.75 a floor's back)`, l.loc);
        return Math.round(look[0] * k);
      };
      const s = Array.from({ length: base.h }, (_, r) => at(r)), s0 = Math.min(...s);
      wide = new Img(base.w + Math.max(...s) - s0, base.h);
      lc = timed(new Canvas(wide, pal, ctx, (l.opts.x ?? 0) - s0, oy, seed));
      lc.rowShift = (r) => at(r) - s0;
      // ponytail: describe's world place of a stamp on it takes its bottom row's shift; per stamp if one misreads
      shift[l.name] = [s[base.h - 1], look[1]];
    } else {
      lc = onCamera(timed(new Canvas(limg, pal, ctx, l.opts.x ?? 0, l.opts.y ?? 0, seed)), moved(l.name, l.opts.parallax));
      lc.below = base;
    }
    lc.layerName = l.name;
    if (l.opts.sort !== undefined) {
      if (l.opts.sort !== "y" && l.opts.sort !== "z") throw new PxError(`layer '${l.name}': sort must be "y" or "z", got ${fmtArgs([l.opts.sort])}`, l.loc);
      lc.sorted = { by: l.opts.sort, queue: [] };
    }
    // what is drawn in a shade or light layer steps what's under it: the painting log says so
    const steps = l.opts.shade !== undefined && l.opts.shade !== false ? "shade" : l.opts.light !== undefined && l.opts.light !== false ? "light" : "";
    hook(lc, steps ? ` in ${steps} layer '${l.name}'` : "");
    cur = { img: limg, opts: l.opts };
    try {
      if (l.opts.of === undefined && (l.opts.shadow !== undefined || l.opts.blob !== undefined))
        throw new PxError(`layer '${l.name}': shadow and blob draw shadows of another layer: add of: "layer" on a shade layer`, l.loc);
      runItems(ctx, l.opts.of === undefined ? l.items : [...l.items, ...castsOf(def, l)], lc, l.loc);
      lc.flush();
      if (wide) for (let r = 0; r < base.h; r++) limg.blit(wide.sub(lc.rowShift!(r), r, base.w, 1), 0, r);
      // a palette map on all it drew (stamps, tiles, strips, functions): the same art at another time of day
      if (l.opts.swap !== undefined) {
        const list = [l.opts.swap].flat(), plain = (m: unknown) => !!m && typeof m === "object" && !Array.isArray(m);
        if (!list.length || !list.every(plain)) throw new PxError(`layer '${l.name}': swap is a palette map, { key or "#hex": key or "#hex" } (a kit's time of day, side.DUSK), or a list of them mixed by mix, got ${fmtArgs([l.opts.swap])}`, l.loc);
        // a list: two neighbours by mix (1.25: a quarter of the third over the second), the later one ordered-dithered in, the dither held to the layer's own coordinates
        const mix = typeof l.opts.mix === "function" ? (ctx.runArt ? ctx.runArt(() => (l.opts.mix as (c: Canvas) => number)(lc)) : l.opts.mix(lc)) : l.opts.mix ?? 0;
        if (!Number.isFinite(mix)) throw new PxError(`layer '${l.name}': mix is where it is along swap's maps, 0 the first, 1 the second (1.5 halfway to the third), or (c) => that (c.frame, c.camera), got ${fmtArgs([mix])}`, l.loc);
        const t = Math.min(list.length - 1, Math.max(0, mix)), i = Math.min(list.length - 2, Math.floor(t)), s = t - i, maps = list.map((m) => lc.swapMap(m as Record<string, string>));
        if (list.length < 2 || s <= 0 || s >= 1) limg.data.set(limg.remap(maps[list.length < 2 ? 0 : s >= 1 ? i + 1 : i]).data);
        else for (let j = 0; j < limg.data.length; j++) {
          const x = j % limg.w, y = (j - x) / limg.w, to = maps[bayer(x - lc.ox, y - lc.oy) < s ? i + 1 : i].get(limg.data[j]);
          if (to !== undefined) limg.data[j] = to;
        }
      } else if (l.opts.mix !== undefined) throw new PxError(`layer '${l.name}': mix goes with swap: [map, map, ...]`, l.loc);
    } catch (e) {
      throw wrap(e, (st) => ctx.locFromStack(st)).within(`layer '${l.name}'`, l.loc);
    } finally {
      cur = undefined;
    }
    if (lc.erased && !lc.erased.own && lc.erased.under && !l.opts.ref && !l.opts.hidden)
      ctx.warn?.(`layer '${l.name}': its "_" cleared nothing, it fell on what the layers below drew: in a layer, "_" clears that layer's own pixels only; to erase what is below, erase at the asset's top level after the layers, or draw it in this layer`, l.loc);
    if (l.opts.ref) {
      const k = l.opts.ref === true ? 1 : l.opts.ref;
      if (!(typeof k === "number" && k > 0 && k <= 1)) throw new PxError(`layer '${l.name}': ref must be true or a strength from 0 to 1, got ${fmtArgs([l.opts.ref])}`, l.loc);
      refs.push({ name: l.name, img: limg, k });
      snap?.(`reference layer '${l.name}' (previews only)`, l.loc);
      return;
    }
    if (!l.opts.hidden) {
      blend(base, limg, l.opts, pal, (msg) => ctx.warn?.(msg, l.loc));
      clearVram(base);
      if (l.opts.solid || l.opts.wall) {
        const m = l.opts.solid ? (solid ??= new Uint8Array(base.data.length)) : (wall ??= new Uint8Array(base.data.length));
        for (let i = 0; i < m.length; i++) if (limg.data[i] !== TRANSPARENT) m[i] = 1;
      }
      // Track which visible pixels came from unlit layers (later layers cover them again).
      if (l.opts.unlit || unlit) {
        unlit ??= new Uint8Array(base.data.length);
        const v = l.opts.unlit ? 1 : 0;
        for (let i = 0; i < unlit.length; i++) if (limg.data[i] !== TRANSPARENT) unlit[i] = v;
      }
      if (l.opts.outline !== undefined && l.opts.outline !== false)
        throw new PxError(`layer '${l.name}': outline can only be false (its pixels left out of the asset's outline), got ${fmtArgs([l.opts.outline])}`, l.loc);
      // a line of its own (left out of it, or its own selout / floor): its pixels tagged with its opts, 1 up
      const own = l.opts.outline === false || l.opts.selout !== undefined || l.opts.floor !== undefined;
      if (own || loose) {
        loose ??= new Uint8Array(base.data.length);
        const v = own ? tags.push(l.opts) : 0;
        for (let i = 0; i < loose.length; i++) if (limg.data[i] !== TRANSPARENT) loose[i] = v;
      }
    }
    // drawn as it is: what blend() blits (an Aseprite export keeps it as its own layer)
    const o = l.opts, mode = o.shade ?? o.light;
    const plain = o.blend === undefined && o.opacity === undefined && (o.density ?? 1) >= 1 && (mode === undefined || mode === false);
    const words = [o.blend !== undefined && `blend ${o.blend}`, o.opacity !== undefined && `opacity ${o.opacity}`,
      o.shade !== undefined && o.shade !== false && (typeof o.shade === "number" ? `shade ${o.shade}` : "shade"),
      o.light !== undefined && o.light !== false && (typeof o.light === "number" ? `light ${o.light}` : "light"),
      o.density !== undefined && o.density < 1 && `density ${o.density}`].filter(Boolean).join(", ");
    layers.push({ name: l.name, img: limg, ...(o.hidden ? { how: "hidden" as const } : plain ? {} : { how: "blended" as const, mode: words }), ...(o.unlit ? { unlit: true } : {}) });
    snap?.(`layer '${l.name}'${l.opts.hidden ? " (hidden)" : ""}`, l.loc);
  });
  if (main.img !== base) base = main.img;

  if (opts.register !== undefined) {
    register(base, refs.map((r) => r.img), opts.register, pal, frame);
    snap?.(`register on '${typeof opts.register === "string" ? opts.register : opts.register.key}'`, def.loc);
  }
  // palettize "rest": what the items left off the palette (the colors no rampmap took) to the nearest key
  if (opts.palettize === "rest") { base = base.remap(pal.snapMap(base.data)); snap?.("palettize rest", def.loc); }
  const img = finish(base, def, pal, trace, loose, tags, ctx.warn && !ctx.included?.has(def.name) ? (msg) => ctx.warn!(msg, def.loc) : undefined);
  // the whole world: the camera's box on it, a magenta line round what it shows this frame
  if (whole && cam) for (let i = 0; i < opts.w!; i++) for (let j = 0; j < opts.h!; j++) if (!i || !j || i === opts.w! - 1 || j === opts.h! - 1) img.set(cam[0] + i, cam[1] + j, pack(255, 0, 255));
  trace?.finish(img);
  const guide = refs.length ? guideOver(img, refs, def) : undefined;
  return { img, layers, trace, ops, anim: tl, placements: log, ...(lamps ? { lamps } : {}), ...(tick ? { clocked: true } : {}), ...(maps.length ? { tilemaps: maps } : {}), ...(guide ? { guide, refs } : {}), ...(under ? { under } : {}),
    ...(cam ? { camera: { at: cam, world: (opts.camera as CameraOpts).world, shift } } : {}) };
}

/**
 * The art with its reference layers over it: full color where the art is empty, and over drawn
 * pixels at the layer's strength (`ref: true` = 1, `ref: 0.5` = half, to see the art through).
 * Reference layers are in drawing coordinates: an outline's 1px growth is followed, other
 * transforms of the art would move it away from them.
 */
function guideOver(img: Img, refs: { img: Img; k: number }[], def: AssetDef): Img {
  const o = def.opts;
  const moved = ["mx", "my", "flip", "rot", "angle", "crop"].filter((k) => o[k as keyof typeof o]);
  if (moved.length) throw new PxError(`reference layers stay in drawing coordinates; ${moved.join(", ")} would move the art away from them`, def.loc);
  const d = o.outline || o.outline8 ? 1 : 0, out = img.copy();
  for (const { img: r, k } of refs)
    for (let y = 0; y < r.h; y++)
      for (let x = 0; x < r.w; x++) {
        const c = r.data[y * r.w + x];
        if (c === TRANSPARENT) continue;
        const i = (y + d) * out.w + x + d, under = out.data[i];
        out.data[i] = under === TRANSPARENT || k >= 1 ? c
          : pack(...([24, 16, 8].map((sh) => Math.round(((c >>> sh) & 255) * k + ((under >>> sh) & 255) * (1 - k))) as [number, number, number]));
      }
  return out;
}

/**
 * Register a frame by a marked point (the pelvis): move the whole drawing sideways so the marker's
 * pixel lands on x (default the middle), never by the bounding box (an arm reaching out moves that),
 * and leave y alone (the bob stays). The marker is a key used for nothing else, best drawn in a
 * `ref: true` layer; drawn in the art itself, it is erased once found.
 */
function register(base: Img, refs: Img[], spec: string | { key: string; x?: number }, pal: Palette, frame: number): void {
  const { key, x } = typeof spec === "string" ? { key: spec, x: undefined } : spec;
  if (typeof key !== "string" || (x !== undefined && !Number.isFinite(x)))
    throw new PxError(`register: "key" of the marker (e.g. register: "m"), or { key, x }, got ${fmtArgs([spec])}`);
  const c = pal.resolve(key);
  if (c === null || c === TRANSPARENT) throw new PxError(`register: '${key}' must be a visible palette key`);
  const find = (img: Img) => { const xs: number[] = []; img.data.forEach((v, i) => { if (v === c) xs.push(i % img.w); }); return xs; };
  let xs: number[] = [];
  for (const r of refs) if (!xs.length) xs = find(r);
  const inArt = !xs.length;
  if (inArt) xs = find(base);
  if (!xs.length) throw new PxError(`register: frame ${frame} has no '${key}' marker`);
  if (inArt) for (let i = 0; i < base.data.length; i++) if (base.data[i] === c) base.data[i] = TRANSPARENT;
  const dx = Math.round((x ?? Math.floor(base.w / 2)) - xs.reduce((a, b) => a + b, 0) / xs.length);
  if (!dx) return;
  for (const img of [base, ...refs]) {
    const moved = new Img(img.w, img.h);
    moved.blit(img, dx, 0);
    img.data.set(moved.data);
    if (moved.norm) img.norm = moved.norm;
    if (moved.emit) img.emit = moved.emit;
  }
  if (base.lamps) for (const l of base.lamps) l.x += dx;
}

/** Whole-image passes (lighting, glow) that run on everything drawn before them. */
type OnPass = (name: "lighting" | "glow" | "post", args: unknown[], loc?: string) => void;

/** Run body items in order on a canvas. Layers go to `onLayer` (not allowed inside layers). */
function runItems(
  ctx: BuildCtx, items: Item[], c: Canvas, ownerLoc: string | undefined,
  onPass?: OnPass, onLayer?: (l: Layer) => void, inFrame = false,
): void {
  let frameNo = 0;
  items.forEach((item, i) => {
    if (inFrame && isOp(item) && item.name === "frame") throw new PxError("frame() can't be nested in another frame()", item.loc);
    if (typeof item === "string") {
      c.loc = ownerLoc;
      try { c.grid(0, 0, item); } catch (e) { throw wrap(e).within(`grid #${i + 1}`, ownerLoc); }
    } else if (isOp(item)) {
      c.loc = item.loc;
      try {
        if (item.name === "frame") {
          if (!c.inAnim) throw new PxError("frame() only goes inside an anim (directly or in its layers)");
          if (frameNo++ === c.frame % c.frames) {
            const inner = (isFrameOpts(item.args[0]) ? item.args.slice(1) : item.args) as Item[];
            runItems(ctx, inner, c, item.loc, undefined, undefined, true);
          }
        } else if (item.name === "clip") {
          const [region, ...inner] = item.args as [Region, ...Item[]];
          if (typeof region === "function" && ctx.runArt) ctx.runArt(() => c.clip(region, () => runItems(ctx, inner, c, item.loc)));
          else c.clip(region, () => runItems(ctx, inner, c, item.loc));
        } else if (item.name === "deform") {
          const [map, ...inner] = item.args as [(x: number, y: number) => [number, number], ...Item[]];
          if (ctx.runArt) ctx.runArt(() => c.deform(map, () => runItems(ctx, inner, c, item.loc, undefined, undefined, inFrame)));
          else c.deform(map, () => runItems(ctx, inner, c, item.loc, undefined, undefined, inFrame));
        } else if (item.name === "plate") {
          const o = (isFrameOpts(item.args[0]) ? item.args[0] : {}) as RelightOpts;
          const inner = (isFrameOpts(item.args[0]) ? item.args.slice(1) : item.args) as Item[];
          c.plate(() => runItems(ctx, inner, c, item.loc, undefined, undefined, inFrame), o);
        } else if (item.name === "lighting" || item.name === "glow" || item.name === "post") {
          if (!onPass) throw new PxError(`${item.name}() goes directly in a sprite or scene, after what it affects, not inside a layer or clip`);
          onPass(item.name, item.args, item.loc);
        } else {
          const fn = (c as unknown as Record<string, (...a: unknown[]) => void>)[item.name];
          if (ctx.runArt && (ART_OPS.has(item.name) || hasFunc(item.args))) ctx.runArt(() => fn.apply(c, item.args));
          else fn.apply(c, item.args);
        }
      } catch (e) {
        throw wrap(e, (st) => ctx.locFromStack(st)).within(item.name, item.loc);
      }
    } else if (typeof item === "function") {
      c.loc = undefined;
      try { if (ctx.runArt) ctx.runArt(() => (item as (c: Canvas, frame: number) => void)(c, c.frame)); else (item as (c: Canvas, frame: number) => void)(c, c.frame); } catch (e) { throw wrap(e, (st) => ctx.locFromStack(st)).within("function", ownerLoc); }
    } else if (isLayer(item)) {
      if (!onLayer) throw new PxError(`layer '${item.name}' can't be nested inside another layer`, item.loc);
      onLayer(item);
    } else {
      throw new PxError(`item #${i + 1} is ${describe(item)}; expected a grid string, an op, a function or a layer`, ownerLoc);
    }
  });
}

function describe(v: unknown): string {
  if (Array.isArray(v)) return "an array (spread it, or pass items directly)";
  return v === null ? "null" : `a ${typeof v}`;
}

/** Size from grid strings, including those inside layers (offset by the layer position). */
function inferSize(items: Item[]): { w: number; h: number } {
  let w = 0, h = 0;
  const walk = (list: Item[], ox: number, oy: number) => {
    for (const v of list) {
      if (typeof v === "string") {
        const s = gridSize(gridRows(v));
        w = Math.max(w, s.w + ox);
        h = Math.max(h, s.h + oy);
      } else if (isLayer(v)) walk(v.items, ox + (v.opts.x ?? 0), oy + (v.opts.y ?? 0));
      else if (isOp(v) && v.name === "frame") walk((isFrameOpts(v.args[0]) ? v.args.slice(1) : v.args) as Item[], ox, oy);
    }
  };
  walk(items, 0, 0);
  return { w, h };
}

/** facing -> the front's direction in picture space (x right, y down, z into the picture). */

function finish(img: Img, def: AssetDef, pal: Palette, trace?: Trace, loose?: Uint8Array, tags: LayerOpts[] = [], warn?: (msg: string) => void): Img {
  const o = def.opts;
  // the layers with a line of their own: their pixels, each its tag (an opaque color), as a mask moved along with the
  // art until the line is drawn
  let mask: Img | undefined;
  if (loose?.some((v) => v) && (o.outline || o.outline8 || o.inline)) {
    mask = new Img(img.w, img.h);
    for (let i = 0; i < loose.length; i++) if (loose[i]) mask.data[i] = (loose[i] << 8) | 255;
  }
  const tag = (x: number, y: number) => (mask ? mask.get(x, y) >>> 8 : 0);
  const step = (label: string, f: () => Img | void, m?: (k: Img) => Img) => {
    const r = f();
    if (r) img = r;
    if (mask && m) mask = m(mask);
    trace?.record(label, def.loc, img);
  };
  const skip = () => mask && Uint8Array.from(mask.data, (c) => (tags[(c >>> 8) - 1]?.outline === false ? 1 : 0));
  // [x, y] is in drawing coords and moves with flip/rot/outline/crop; keywords use the final size.
  const pv = o.pivot;
  if (pv !== undefined && !(pv === "bottom" || pv === "center" || (Array.isArray(pv) && pv.length === 2 && pv.every(Number.isFinite))))
    throw new PxError(`pivot must be "bottom", "center" or [x, y], got ${fmtArgs([pv])}`);
  // a twin: drawn mirrored, its pivot and sockets mirrored with it (drawing coords: x -> w - x)
  const mx = (p: number[]): [number, number] => [def.mirror ? img.w - p[0] : p[0], p[1]];
  if (Array.isArray(pv)) img.pivot = mx(pv);
  if (o.facing !== undefined) {
    const f = FACING[(def.mirror ? { right: "left", left: "right" }[o.facing as string] : undefined) ?? (o.facing as string)];
    if (!f) throw new PxError(`facing must be "right", "left", "front" (toward us) or "back", got ${fmtArgs([o.facing])}`);
    img.orient = { f: [...f], u: [0, -1, 0], mirrored: false, text: img.orient?.text ?? false };
  }
  if (o.height !== undefined) {
    if (!(typeof o.height === "number" && o.height > 0)) throw new PxError(`height is its real height in meters (e.g. 1.8), got ${fmtArgs([o.height])}`);
    img.meters = o.height;
  }
  if (def.grounded) img.grounded = true;
  if (o.mx) step("mirror x", () => img.mirror("x"), (k) => { k.mirror("x"); return k; });
  if (o.my) step("mirror y", () => img.mirror("y"), (k) => { k.mirror("y"); return k; });
  if (o.swap) {
    const sw = o.swap;
    step(`swap ${fmtArgs([sw])}`, () => {
      const m = new Map<Color, Color>(), by = new Map<Color, string>();
      for (const k of Object.keys(sw)) {
        let a;
        try { a = (def.swapPal ?? pal).resolve(k); } catch (e) { throw def.swapPal ? wrap(e).within(`swap on '${def.opts.base}' (its keys read in the palette of the file that defines it)`) : e; }
        const b = pal.resolve(sw[k]);
        if (a !== null && b !== null) {
          const prev = by.get(a);
          if (prev !== undefined && m.get(a) !== b)
            warn?.(`swap: keys '${prev}' and '${k}' share the same color ${toHex(a)} and swap to different colors (${toHex(m.get(a)!)} vs ${toHex(b)}); swap maps by color, so '${k}' overwrites '${prev}' — give each swappable role distinct default hex values`);
          m.set(a, b);
          by.set(a, k);
        }
      }
      followInk(m);
      return img.remap(m);
    });
  }
  if (o.flip) step(`flip ${o.flip}`, () => img.flip(o.flip!), (k) => k.flip(o.flip!));
  if (o.rot) step(`rot ${o.rot}`, () => img.rot(o.rot!), (k) => k.rot(o.rot!));
  // Any angle, before the outline so the line is drawn fresh around the turned shape.
  if (o.angle) step(`angle ${o.angle}${o.rotate ? ` (${o.rotate})` : ""}`, () => rotate(img, o.angle!, o.rotate), (k) => rotate(k, o.angle!, o.rotate));
  else if (o.rotate) throw new PxError("rotate picks how `angle` turns the sprite: add angle: degrees");
  if (o.form !== undefined && o.form !== false) {
    const fopts = o.form === true ? {} : o.form;
    if (typeof fopts !== "object" || fopts === null || Array.isArray(fopts))
      throw new PxError(`form must be true or { shape, from, hi, lo, depth, bias, soft, w, bleed }, got ${fmtArgs([o.form])}`);
    step("form", () => {
      const m = new Uint8Array(img.w * img.h);
      for (let i = 0; i < img.data.length; i++) if (img.data[i] !== TRANSPARENT) m[i] = 1;
      applyForm(img, m, pal, fopts);
    });
  }
  if (o.aa !== undefined && typeof o.aa !== "boolean") throw new PxError(`aa is true or false, got ${fmtArgs([o.aa])}`);
  if (o.aa) step("aa", () => antialias(img, pal));
  if (o.inner !== undefined && o.inner !== false) {
    if (typeof o.inner !== "boolean" && typeof o.inner !== "number" && typeof o.inner !== "string")
      throw new PxError(`inner must be true, a 0..1 strength, or a color key/"#hex", got ${fmtArgs([o.inner])}`);
    if (o.innerSkip !== undefined && typeof o.innerSkip !== "string")
      throw new PxError(`innerSkip must be a string of palette keys, got ${fmtArgs([o.innerSkip])}`);
    const inlineSpec = typeof o.inline === "string" ? o.inline : o.inline?.color;
    const inkSpec = typeof o.inner === "string" ? o.inner : (o.outline ?? o.outline8 ?? inlineSpec ?? (pal.keys.has("k") ? "k" : "#14101c"));
    const inkColor = solid(pal, inkSpec);
    const strength = typeof o.inner === "number" ? o.inner : 0.65;
    const innerSkip = o.innerSkip ? new Set([...o.innerSkip].map((k) => solid(pal, k))) : undefined;
    step(`inner${typeof o.inner === "string" ? ` ${o.inner}` : ""}`, () => innerLines(img, pal, inkColor, strength, innerSkip));
  }
  if (o.outlineHoles !== undefined && typeof o.outlineHoles !== "boolean")
    throw new PxError(`outlineHoles must be true or false, got ${fmtArgs([o.outlineHoles])}`);
  const holes = o.outlineHoles !== false;
  // selout: the line takes the color it touches, `selout` steps darker along the ramps (colors
  // without a ramp keep the line color).
  // floor: keys the steps never land on (ramps that all start at the ink stop a key above it)
  if (o.floor !== undefined && !o.selout && !o.caps) throw new PxError("floor stops selout's and caps' steps above those keys: add selout or caps");
  const floor = o.floor === undefined ? undefined : pal.floorOf(o.floor);
  const sel = o.selout ? seloutPick(pal, o.selout === true ? 2 : o.selout, floor) : undefined;
  if (o.selout && !o.outline && !o.outline8 && !o.inline) throw new PxError(`selout recolors a line: add outline, outline8 or inline${o.base ? " (a base's line is already in its pixels, and a variant's outline would go round it: to compare with and without selout, base both on one drawing without a line, a `_` sprite, each with its own outline)" : ""}`);
  // a layer's own selout / floor, over the asset's, for the line round its pixels (false: none)
  const mine = tags.map((t) => {
    const s = t.selout ?? o.selout, f = t.floor ?? o.floor;
    if ((t.selout !== undefined || t.floor !== undefined) && !o.outline && !o.outline8 && !o.inline) throw new PxError("a layer's selout and floor recolor the asset's line: add outline, outline8 or inline");
    if (t.floor && !s) throw new PxError("a layer's floor stops selout's steps above those keys: give the layer or the asset selout");
    return s ? seloutPick(pal, s === true ? 2 : s, f ? pal.floorOf(f) : undefined) : undefined;
  });
  const as = (c: Color) => (sel || mine.some(Boolean) ? (t: Color, x: number, y: number) => { const p = tag(x, y) ? mine[tag(x, y) - 1] : sel; return p ? p(t, c) : c; } : undefined);
  if (o.inline) {
    // inline: "k", or { color: "k", keep: "Kk12" } to close only the gaps of an outline already there
    const spec = typeof o.inline === "string" ? { color: o.inline } : o.inline;
    if (typeof spec !== "object" || spec === null || typeof spec.color !== "string" || Object.keys(spec).some((k) => k !== "color" && k !== "keep") || (spec.keep !== undefined && typeof spec.keep !== "string"))
      throw new PxError(`inline must be a color, or { color, keep: "keys" }, got ${fmtArgs([o.inline])}`);
    const keep = spec.keep === undefined ? undefined : new Set([...spec.keep].map((k) => {
      let c;
      try { c = pal.resolve(k); } catch (e) { throw new PxError(`inline keep: ${(e as Error).message}`); }
      if (c === null) throw new PxError(`inline keep: '${k}' is not a palette key`);
      return c;
    }));
    step(`inline ${spec.color}${keep ? ` keep ${spec.keep}` : ""}${sel ? " (selout)" : ""}`, () => { const c = solid(pal, spec.color); return img.inline(c, false, as(c), keep, skip()); });
  }
  if (o.outline) step(`outline ${o.outline}${sel ? " (selout)" : ""}`, () => { const c = solid(pal, o.outline!); return img.outline(c, false, as(c), skip(), holes); }, (k) => k.pad(1));
  if (o.outline8) step(`outline8 ${o.outline8}${sel ? " (selout)" : ""}`, () => { const c = solid(pal, o.outline8!); return img.outline(c, true, as(c), skip(), holes); }, (k) => k.pad(1));
  if (o.ink !== undefined) step("ink", () => inkLine(img, pal, o.ink, holes), (k) => k.pad(1));
  // caps (So You Want To Be A Pixel Artist's fighters): where a run of the line along the edge ends and
  // steps on diagonally, its end pixel goes `caps` steps darker along its ramp, so a light selective
  // outline holds on any ground; with no outline, the sprite's own edge (Capcom vs SNK's look)
  if (o.caps !== undefined && o.caps !== false) {
    const n = o.caps === true ? 1 : o.caps;
    if (!(Number.isInteger(n) && n >= 1)) throw new PxError(`caps is true or a number of steps >= 1, got ${fmtArgs([o.caps])}`);
    if (!pal.ramps.length) throw new PxError('caps darkens along the ramps: add ramps("kDdu", ...) first');
    step(`caps ${n}`, () => capEnds(img, pal.stepMap(-1, floor), n));
  }
  if (o.crop) step("crop", () => img.crop());
  if (pv === "bottom" || pv === "center") img.pivot = [img.w / 2, pv === "bottom" ? img.h : img.h / 2];
  if (o.slice !== undefined) {
    // 9-slice margins of the final image (outline included): corners stay, edges and center repeat.
    const s = typeof o.slice === "number" ? [o.slice, o.slice, o.slice, o.slice] : o.slice;
    if (!Array.isArray(s) || s.length !== 4 || !s.every((v) => Number.isInteger(v) && v >= 0) || s[0] + s[2] >= img.w || s[1] + s[3] >= img.h)
      throw new PxError(`slice must be n or [left, top, right, bottom] leaving a center inside the ${img.w}x${img.h} image, got ${fmtArgs([o.slice])}`);
    img.slice = [s[0], s[1], s[2], s[3]];
  }
  return img;
}

/**
 * ink: [ramps]: a line all round outside (the canvas a px bigger each side, as outline), each pixel the line of the
 * ramp holding the color it touches (its first key; its second where it faces the light, the upper left: what it
 * lines lies below it or to its right): the same geometry all round, so a symmetric shape stays symmetric.
 */
function inkLine(img: Img, pal: Palette, spec: unknown, holes = true): Img {
  const say = `ink is [ramps], each dark to light, keys or "#hex" ("qwoOP" or ["#6e2420", ...]): its first two its line (away from the light, facing it), the rest its fill`;
  if (!Array.isArray(spec) || !spec.length || !spec.every((r) => typeof r === "string" || (Array.isArray(r) && r.every((k) => typeof k === "string")))) throw new PxError(`${say}, got ${fmtArgs([spec])}`);
  const of = new Map<Color, Color[]>();
  for (const r of spec as (string | string[])[]) {
    const ks = (typeof r === "string" ? [...r] : r).map((k) => solid(pal, k));
    if (ks.length < 3) throw new PxError(`${say}: ${fmtArgs([r])} has no fill`);
    for (const c of ks.slice(2)) if (!of.has(c)) of.set(c, ks);
  }
  const src = img.pad(1), out = src.copy(), none = new Set<string>();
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
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    if (src.get(x, y) !== TRANSPARENT || (outside && !outside[y * src.w + x])) continue;
    let ramp: Color[] | undefined, lit = 0;
    for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
      const c = src.get(x + dx, y + dy);
      if (c === TRANSPARENT) continue;
      if (!of.has(c)) none.add(toHex(c));
      ramp ??= of.get(c);
      lit += dx + dy;
    }
    if (ramp) out.set(x, y, ramp[lit > 0 ? 1 : 0]);
  }
  // an L's elbow (the line round a step two px each way: the shape on two sides of it, the line on the other two, not
  // both going on straight, which a real corner does) takes the fill beside it: the line steps diagonally, pixel-perfect
  // (again where taking one made another, down a slit)
  const fill = src.copy(), line = (x: number, y: number) => fill.get(x, y) === TRANSPARENT && out.get(x, y) !== TRANSPARENT;
  for (let more = true; more; ) {
    const elbows: [number, number, Color][] = [];
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      if (!line(x, y)) continue;
      const L = [[1, 1], [1, -1], [-1, 1], [-1, -1]].find(([h, v]) => fill.get(x - h, y) !== TRANSPARENT && fill.get(x, y - v) !== TRANSPARENT && line(x + h, y) && line(x, y + v) && !(line(x + 2 * h, y) && line(x, y + 2 * v)));
      if (L) elbows.push([x, y, fill.get(x - L[0], y)]);
    }
    for (const [x, y, c] of elbows) { out.set(x, y, c); fill.set(x, y, c); }
    more = elbows.length > 0;
  }
  if (none.size) throw new PxError(`ink: ${[...none].join(", ")} at its edge ${none.size > 1 ? "are" : "is"} in none of its ramps: give each color at its edge a ramp (${say})`);
  return out;
}

function seloutPick(pal: Palette, steps: number, floor?: Set<Color>): (touching: Color, line: Color) => Color {
  if (!(Number.isInteger(steps) && steps >= 1)) throw new PxError(`selout must be true or a number of steps >= 1, got ${steps}`);
  if (!pal.ramps.length) throw new PxError('selout darkens along the ramps: add ramps("kDdu", ...) first');
  const dark = pal.stepMap(-1, floor), all = floor ? pal.stepMap(-1) : dark;
  return (t, line) => {
    let c = t;
    for (let i = 0; i < steps; i++) c = dark.get(c) ?? c;
    // (a color already on the floor keeps its own: the line is the ramp's darkest above the ink)
    return c === t && !(floor && all.has(t)) ? line : c;
  };
}

/**
 * The end pixel of each straight run of the edge (pixels touching the clear) where the line steps on
 * diagonally, `n` steps darker along `dark` (a ramp's one step down). A 1:1 diagonal (no run) stays.
 */
/**
 * An image brought down by `shrink`: a number, each n x n block its commonest color, drawn where half of it is (Img.shrink);
 * { by, cover, ink }, its edges treated (reduceEdges): the silhouette from the coverage, evened, the inner tones by vote,
 * the line by its own vote on the edge, its gaps closed (`ink` its keys, by default the colors it lines its edge with; false none).
 */
export function shrinkBy(img: Img, spec: unknown, pal: Palette): Img {
  const o = (typeof spec === "number" ? { by: spec } : spec) as { by: number; cover?: number; ink?: string | false };
  const bad = typeof o === "object" && o ? Object.keys(o).filter((k) => !["by", "cover", "ink"].includes(k)) : [];
  if (!o || typeof o !== "object" || bad.length || !(Number.isInteger(o.by) && o.by >= 1 && o.by <= Math.min(img.w, img.h)))
    throw new PxError(`shrink must be a whole factor from 1 (as it is) to ${Math.min(img.w, img.h)}, or { by, cover, ink } (its edges treated)${bad.length ? `, not ${bad.join(", ")}` : ""}, got ${JSON.stringify(spec)}`);
  if (typeof spec === "number") return spec > 1 ? img.shrink(spec) : img;
  if (o.cover !== undefined && !(o.cover > 0 && o.cover <= 1)) throw new PxError(`shrink's cover is the share of a block drawn for it to be in, above 0 to 1, got ${JSON.stringify(o.cover)}`);
  if (o.ink !== undefined && o.ink !== false && typeof o.ink !== "string") throw new PxError(`shrink's ink is the line's keys ("qw"), or false (none), got ${JSON.stringify(o.ink)}`);
  const ink = o.ink === undefined ? undefined : new Set((o.ink === false ? [] : [...o.ink]).map((k) => pal.resolve(k)).filter((c): c is Color => typeof c === "number" && c !== TRANSPARENT));
  return reduceEdges(img, o.by, { cover: o.cover, ink });
}

export function capEnds(img: Img, dark: Map<Color, Color>, n: number): Img {
  const W = img.w, H = img.h, at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? TRANSPARENT : img.get(x, y));
  const edge = (x: number, y: number) => at(x, y) !== TRANSPARENT && [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((c) => c === TRANSPARENT);
  const out = img.copy();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!edge(x, y)) continue;
    const four = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => edge(x + dx, y + dy));
    if (four.length !== 1) continue;
    // the line goes on diagonally from here, not through its run's other pixel
    const [rx, ry] = four[0];
    const steps = [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dy]) => edge(x + dx, y + dy) && !(dx === rx || dy === ry));
    if (!steps) continue;
    let c = img.get(x, y);
    for (let i = 0; i < n; i++) c = dark.get(c) ?? c;
    out.set(x, y, c);
  }
  return out;
}

function solid(pal: Palette, spec: string): Color {
  const c = pal.resolve(spec);
  if (c === null || c === TRANSPARENT) throw new PxError(`outline color must be a visible color, got '${spec}'`);
  return c;
}

/** Mark an image as having lettering (a mirror would turn it backwards). */

/**
 * Hand-style anti-aliasing of the edges between two colors inside a sprite (Saint11, Pixel Joint): on
 * every step of a staircase 2 px long and more, a strip half the step's length, along it from the
 * corner, on the lighter color's side, in the key between the two (as `stamp`'s `sub` picks it).
 * Nothing against the clear, nothing on 1:1 diagonals or straight edges.
 */
export function antialias(img: Img, pal: Palette): Img {
  const out = img.copy(), set = new Set<number>();
  const L = (c: Color) => oklab(c)[0];
  // the same reading across rows and, turned, across columns: (u, v) along and across
  const pass = (W: number, H: number, at: (u: number, v: number) => Color, idx: (u: number, v: number) => number) => {
    const px = (u: number, v: number) => (u < 0 || v < 0 || u >= W || v >= H ? TRANSPARENT : at(u, v));
    for (let v = 0; v + 1 < H; v++) for (let u = 0; u < W; ) {
      const U = px(u, v), D = px(u, v + 1);
      if (U === D || (U & 255) < 128 || (D & 255) < 128) { u++; continue; }
      let e = u;
      while (e + 1 < W && px(e + 1, v) === U && px(e + 1, v + 1) === D) e++;
      const n = e - u + 1, k = n >> 1, M = n >= 2 ? betweenKey(pal, U, D) : null;
      if (M !== null) {
        const strip = (row: number, from: number, dir: number, want: Color) => {
          for (let j = 0; j < k; j++) { const i = idx(from + dir * j, row); if (!set.has(i) && img.data[i] === want) { set.add(i); out.data[i] = M; } }
        };
        const upLight = L(U) > L(D);
        // a step at either end: the lower color going on up, or the upper going on down
        if (px(u - 1, v) === D && upLight) strip(v, u, 1, U);
        if (px(u - 1, v + 1) === U && !upLight) strip(v + 1, u, 1, D);
        if (px(e + 1, v) === D && upLight) strip(v, e, -1, U);
        if (px(e + 1, v + 1) === U && !upLight) strip(v + 1, e, -1, D);
      }
      u = e + 1;
    }
  };
  pass(img.w, img.h, (u, v) => img.data[v * img.w + u], (u, v) => v * img.w + u);
  pass(img.h, img.w, (u, v) => img.data[u * img.w + v], (u, v) => u * img.w + v);
  return out;
}

export function lettered(img: Img): void {
  (img.orient ??= { u: [0, -1, 0], mirrored: false, text: false }).text = true;
}

/** Composite a layer onto img: draw it, or (shade/light) step what's below where it's opaque. */
export function blend(img: Img, limg: Img, l: LayerOpts, pal: Palette, warn?: (msg: string) => void): void {
  if (limg.lamps?.length) (img.lamps ??= []).push(...limg.lamps);
  if (limg.orient?.text) lettered(img);
  if (l.blend !== undefined || l.opacity !== undefined) return mix(img, limg, l, pal);
  const density = l.density ?? 1;
  const mode = l.shade ?? l.light;
  if (mode === undefined || mode === false) {
    if (density >= 1) return img.blit(limg, 0, 0);
    for (let i = 0; i < img.data.length; i++) {
      const c = limg.data[i];
      if (c === TRANSPARENT || bayer(i % img.w, Math.floor(i / img.w)) >= density) continue;
      img.data[i] = c;
      if (limg.norm) img.normals().set(limg.norm.subarray(i * 3, i * 3 + 3), i * 3);
      else if (img.norm) img.norm[i * 3 + 2] = 0;
      if (limg.emit || img.emit) (img.emit ??= new Uint8Array(img.data.length))[i] = limg.emit ? limg.emit[i] : 0;
    }
    return;
  }
  let map: Map<Color, Color>, steps = 1;
  if (typeof mode === "object") {
    map = new Map();
    for (const k of Object.keys(mode)) {
      const a = pal.resolve(k), b = pal.resolve(mode[k]);
      if (a !== null && b !== null) map.set(a, b);
    }
  } else {
    map = pal.stepMap(l.shade !== undefined && l.shade !== false ? -1 : 1);
    if (typeof mode === "number") steps = mode;
  }
  // a step through a color its ramps disagree on: say which ramp it went along (once per color)
  const clash = warn && typeof mode !== "object" ? pal.stepClashes(l.shade !== undefined && l.shade !== false ? -1 : 1) : undefined;
  for (let i = 0; i < img.data.length; i++) {
    if (limg.data[i] === TRANSPARENT) continue;
    if (density < 1 && bayer(i % img.w, Math.floor(i / img.w)) >= density) continue;
    let c = img.data[i];
    for (let s = 0; s < steps; s++) {
      const why = clash?.get(c);
      if (why) { warn!(why); clash!.delete(c); }
      c = map.get(c) ?? c;
    }
    img.data[i] = c;
  }
}

/**
 * Color-math layers (`blend`, `opacity`), as image editors have them. The results are new colors,
 * outside the palette, unless `palettize` snaps them back to the nearest keyed color. Over empty
 * pixels only a "normal" layer leaves anything (with its opacity as alpha).
 */
function mix(img: Img, limg: Img, l: LayerOpts, pal: Palette): void {
  const f = MIXES[l.blend ?? "normal"];
  if (!f) throw new PxError(`layer blend must be ${Object.keys(MIXES).map((k) => `"${k}"`).join(", ")}, got ${JSON.stringify(l.blend)}`);
  const op = l.opacity ?? 1, density = l.density ?? 1;
  if (!(op >= 0 && op <= 1)) throw new PxError(`layer opacity must be 0..1, got ${l.opacity}`);
  // (the pixels mixed are kept only to be snapped back to the palette: a map of every pixel of every
  // such layer of every frame was most of a long scene's check)
  const out = l.palettize ? new Map<number, Color>() : undefined;
  for (let i = 0; i < img.data.length; i++) {
    const s = limg.data[i];
    if (s === TRANSPARENT || (density < 1 && bayer(i % img.w, Math.floor(i / img.w)) >= density)) continue;
    const d = img.data[i];
    if (d === TRANSPARENT) {
      if (!l.blend || l.blend === "normal") img.data[i] = op >= 1 ? s : ((s & ~255) | Math.round((s & 255) * op)) >>> 0;
      continue;
    }
    const sr = s >>> 24, sg = (s >>> 16) & 255, sb = (s >>> 8) & 255, dr = d >>> 24, dg = (d >>> 16) & 255, db = (d >>> 8) & 255;
    img.data[i] = pack(Math.round(dr + (f(sr, dr) - dr) * op), Math.round(dg + (f(sg, dg) - dg) * op), Math.round(db + (f(sb, db) - db) * op), d & 255);
    out?.set(i, img.data[i]);
  }
  if (out) {
    const snap = pal.snapMap(out.values());
    for (const [i, c] of out) img.data[i] = snap.get(c) ?? c;
  }
}
