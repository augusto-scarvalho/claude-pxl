// Project: the registry an art file fills in, plus the lazy, cached, cycle-checked resolver.
import { type BuildCtx, type BuildOut, animTimeline, buildAsset, drawnFrames, drawsWithFunctions, frameAt, gcd, shrinkBy } from "./build.ts";
import { type Canvas, OPS, frameStart } from "./canvas.ts";
import { type RigDef, drawGuide, drawParts, figure, ik, readRig, turnRig } from "./rig.ts";
import { type View, perspective, road } from "./perspective.ts";
import { solid } from "./solids.ts";
import { model, turnFaces, turnPoint } from "./mesh.ts";
import { type Clock, type Compiled, Sdf, type V3, bare, boundsOf, compile, isEmpty, sdf } from "./sdf.ts";
import { COMPASS, clocksOf, contactOf, headingsOf, mirrorSymmetric, topOf, turnLight, turnViews } from "./turnaround.ts";
import { BLOCK_MATS, type Body, type ChainMovesOpts, type Joints, type MoveSpec, type Pose, blocksOf, bodyOf, byHeading, chainMoves, detectRelease, gait, ik3, jointsOf, partsOf, solesOf, turned } from "./rig3d.ts";
import { type BvhRetargetOpts, type SkeletonJsonClip, bvhToPoses, parseBvh } from "./bvh.ts";
import { type GpuBatchItem, SURFACE_OPTS, type SurfaceOpts, VOXEL_OPTS, collectSurfaceRays, preMarchBatch, projection, spread, surfaceSize } from "./surface.ts";
import { Mesh3, Voxels, surfaceNets, voxelize } from "./grids.ts";
import { parsePlySplats } from "./files3d.ts";
import { FORM_OPTS } from "./form.ts";
import { VOLUME_OPTS } from "./volume.ts";
import { SPLAT_OPTS, Splats, makeSplats } from "./splats.ts";
import { type Model3DFacesOpts, type Model3DMesh, type Model3DRenderOpts, type Model3DSource, modelToMeshFaces } from "./model3d-render.ts";
import { CRITTERS_OPTS, MARKS_OPTS, type TimeOfDayOpts, timeOfDay } from "./atmosphere.ts";
import { delightImg } from "./delight.ts";
import { scatter } from "./scatter.ts";
import { DECAL_OPTS, hasHeadingViews } from "./decal.ts";
import { BUILDERS, type Built, PX, atPpm, defineBuilder, remakeable } from "./builders.ts";
import { DRAW3D_OPTS, type Rule, World, runExpects } from "./world3d.ts";
import { checkExpect } from "./expect.ts";
import type { Color } from "./color.ts";
import { TRANSPARENT, oklab, parseHex, shadeRamp, toHex } from "./color.ts";
import { PxError, didYouMean, wrap } from "./errors.ts";
import { Img } from "./image.ts";
import {
  type AssetDef, type AssetKind, type AssetOpts, type GroupDef, type Item, type Layer, type LayerOpts, type Op,
  type FontDef, type SheetDef, type SheetOpts, type Timeline, isLayer, isOp,
} from "./model.ts";
import { PALETTE_FILE, Palette, paletteFromFile, roleSwap } from "./palette.ts";
import { type Motion, readJoints, readMotion } from "./pose.ts";
import { type ChainOpts, chain } from "./chain.ts";
import { Trace } from "./trace.ts";
import { readNormals } from "./normals.ts";
import { type Lut, readCube, readStrip } from "./post.ts";
import { SMOKE_OPTS } from "./smoke.ts";
import { WEATHER_OPTS } from "./weather.ts";
import { ability, emitter, follow, route, turnToward, tween, unroll } from "./vfx.ts";
import { SPELL_OPTS, spell } from "./spells.ts";
import { bayer, fbm, fbmLoop, globRe, gridRows, lane, latticeHash, profile, rng, vec, vnoise, seamless } from "./util.ts";

/**
 * Op signatures: name:type, "?" marks the first optional argument.
 * n number, c color, s string, t text (string|number), S colors ("abc" or array),
 * a point array, r region, o object, b boolean, f function, v a camera (object or function), G a ground (function or
 * { tex } object), I items (rest).
 */
export const SIGNATURES: Record<string, string> = {
  px: "x:n y:n c:c",
  rect: "x:n y:n w:n h:n c:c",
  box: "x:n y:n w:n h:n c:c",
  line: "x0:n y0:n x1:n y1:n c:c ?width:n",
  hline: "x:n y:n len:n c:c",
  vline: "x:n y:n len:n c:c",
  ellipse: "cx:n cy:n rx:n ry:n c:c ?ring:b",
  circ: "cx:n cy:n r:n c:c",
  ring: "cx:n cy:n r:n c:c",
  arc: "cx:n cy:n r:n from:n to:n c:c ?opts:o",
  poly: "points:a c:c",
  blob: "points:a c:c",
  isobox: "x:n y:n z:n w:n d:n h:n c:c ?opts:o",
  curve: "points:a c:c ?opts:o",
  fill: "x:n y:n c:c",
  dither: "x:n y:n w:n h:n c1:c c2:c ?density:n",
  grad: "x:n y:n w:n h:n colors:S ?dir:s soft:n seam:s",
  noise: "x:n y:n w:n h:n colors:S ?density:n seed:n on:s",
  recolor: "map:o ?where:r density:D",
  shade: "?where:r steps:n density:D",
  light: "?where:r steps:n density:D",
  relight: "?where:r opts:o",
  form: "?opts:o",
  warp: "fn:f ?where:r",
  effect: "name:s ?opts:o",
  plane: "view:o fn:G ?where:r",
  terrain: "view:o height:f fn:f ?opts:o",
  solids: "view:o shapes:a ?opts:o",
  shadows: "view:o shapes:a opts:o",
  mesh: "view:v faces:a mats:o ?opts:o",
  sprites3d: "view:v sprites:a ?opts:o",
  surface: "field:o ?opts:o",
  voxels: "grid:o ?opts:o",
  volume: "density:o ?opts:o",
  splats: "set:o ?opts:o",
  model3d: "src:o ?opts:o",
  decal: "name:s ?opts:o",
  draw3d: "world:o ?opts:o",
  capsule: "x0:n y0:n r0:n x1:n y1:n r1:n ramp:s ?opts:o",
  flame: "x:n y:n size:n keys:s ?opts:o",
  scroll: "name:s y:n per:n ?opts:o",
  clouds: "opts:o",
  plume: "x:n y:n keys:s ?opts:o",
  critters: "kind:s ?opts:o",
  groundMarks: "events:E ?opts:o",
  smoke: "x:n y:n keys:S ?opts:o",
  weather: "view:o opts:o",
  particles: "emit:f keys:S ?opts:o",
  trail: "path:f keys:S ?opts:o",
  cast: "spell:o ?opts:o",
  shake: "spell:o",
  rampmap: "ramp:S ?opts:o",
  foliage: "ramp:S ?opts:o",
  stamp: "name:s ?x:n y:Y opts:o",
  tile: "name:s x:n y:n ?cols:n rows:n opts:o",
  pattern: "name:s x:n y:n w:n h:n ?opts:o",
  panel: "name:s x:n y:n w:n h:n ?opts:o",
  tilemap: "map:s opts:o",
  scatter: "name:s x:n y:n w:n h:n count:n ?opts:o",
  grid: "x:n y:n str:s ?opts:o",
  runs: "rows:o",
  wire: "x0:n y0:n x1:n y1:n sag:n c:c ?opts:o",
  text: "x:n y:n str:t c:K ?opts:o",
  bubble: "x:n y:n title:t lines:L opts:o",
  cells: "rows:R ?opts:o",
  clip: "where:r ...items:I",
  deform: "map:f ...items:I",
  lamp: "x:n y:n ?opts:o",
  bump: "?shape:s opts:o",
  normals: "x:n y:n str:s",
  lighting: "?opts:o",
  glow: "keys:M ?opts:o",
  post: "?opts:o",
};

/** A function among these items whose code reads its canvas's frame or phase (c.frame, c.phase) or takes a second frame-index argument `(c, fi)`. */
function readsClock(items: Item[]): boolean {
  return items.some((v) => (typeof v === "function" && (v.length >= 2 || /\b[a-zA-Z_$][\w$]*\.(frame|phase)\b/.test(String(v)))) || (isLayer(v) && readsClock(v.items)));
}

/** Options every placement takes (stamp, tile, pattern, panel, scatter, tilemap, wire hangs). */
const PLACE = ["fit", "flip", "rot", "swap", "rflip", "rswap", "shade", "floor", "silhouette", "cast", "castBase", "seed", "reseed", "frame", "delay", "rdelay", "fx"];
/** Allowed option keys of ops whose last argument is an options object. */
export const OP_OPTS: Record<string, string[]> = {
  stamp: [...PLACE, "angle", "sub", "smear", "at", "id", "z", "sortY", "heading", "shadow", "t", "beside", "on", "along", "apart"],
  tile: [...PLACE, "shadow"],
  pattern: PLACE,
  panel: PLACE,
  scatter: [...PLACE, "on", "clip", "below", "even", "near", "within"],
  tilemap: [...PLACE, "map", "corners", "sides", "iso", "size", "w", "h", "x", "y"],
  grid: ["flip"],
  wire: [...PLACE, "hang", "every", "start"],
  text: ["scale", "gap", "lead", "align", "shadow", "font"],
  bubble: ["panel", "tail", "rule", "more", "font", "color", "side", "t", "unit", "pad"],
  cells: ["at", "gap", "key", "head", "side"],
  lamp: ["r", "color", "power", "z"],
  curve: ["width", "closed"],
  arc: ["inner", "taper"],
  relight: ["light", "reach", "strength", "ramps", "glint"],
  form: FORM_OPTS,
  isobox: ["size", "at", "top", "left", "right"],
  rampmap: ["where", "hue"],
  foliage: ["tufts", "step", "vary", "seed", "where"],
  bump: ["w", "depth", "on", "where", "shapeRadius", "shapeStrength", "shapeSoftness", "detailStrength", "detailScale"],
  lighting: ["cell", "ambient", "ambientColor", "sky", "skyColor", "skyReach", "block", "smooth", "emit", "emitLight", "shape", "relief", "skyDir"],
  glow: ["where", "r", "strength", "color", "bands", "ramp", "keep", "pixel", "px"],
  post: ["focus", "sharp", "soft", "blur", "bloom", "fog", "vignette", "pixel", "sharpen", "lut", "grain", "palette", "px"],
  terrain: ["far", "top", "bound", "margin", "sky"],
  // one options object serves both: solids ignores shade, near, thin and soft, shadows ramps and light
  solids: ["at", "sun", "scale", "ramps", "light", "shade", "near", "thin", "soft"],
  shadows: ["at", "sun", "scale", "shade", "ramps", "light", "near", "thin", "soft"],
  mesh: ["light", "sprites", "pixel", "sun", "sky", "lamps", "emit", "shadows", "ppm", "at", "stand"],
  sprites3d: ["pixel", "light", "sun", "sky", "lamps", "emit", "shadows", "unlit"],
  surface: SURFACE_OPTS,
  voxels: VOXEL_OPTS,
  volume: VOLUME_OPTS,
  splats: SPLAT_OPTS,
  model3d: ["clip", "t", "phase", "up", "heading", "yaw", "pitch", "view", "scale", "pad", "ppm", "at", "light", "tones", "dither", "mats", "palette", "normals", "emit", "outline", "vote", "over"],
  decal: DECAL_OPTS,
  draw3d: DRAW3D_OPTS,
  capsule: ["light", "rim"],
  flame: ["wind", "period", "seed", "frame", "style", "phase", "cycles", "curl", "wide"],
  scroll: ["x", "y", "frame", "axis"],
  clouds: ["y", "gap", "w", "h", "n", "seed", "keys", "x", "empty", "sizes", "frame"],
  plume: ["every", "life", "rise", "wind", "inertia", "size", "young", "seed", "frame", "light", "view", "at", "thin", "steady"],
  critters: CRITTERS_OPTS,
  groundMarks: MARKS_OPTS,
  smoke: SMOKE_OPTS,
  weather: WEATHER_OPTS,
  particles: ["x", "y", "trail", "size"],
  trail: ["length", "width", "fade", "step", "from", "t", "taper", "side"],
};

export const ASSET_OPTS: Record<AssetKind, string[]> = {
  sprite: ["w", "h", "bg", "base", "frame", "mx", "my", "swap", "flip", "rot", "angle", "rotate", "outline", "outline8", "outlineHoles", "ink", "inline", "selout", "caps", "floor", "inner", "innerSkip", "form", "aa", "crop", "layers", "pivot", "sockets", "wrap", "slice", "png", "frozen", "normals", "area", "key", "delight", "palettize", "shrink", "facing", "height", "twin", "register", "genre", "category"],
  scene: ["w", "h", "bg", "mx", "my", "swap", "flip", "rot", "angle", "rotate", "outline", "outline8", "outlineHoles", "inline", "selout", "floor", "inner", "innerSkip", "form", "crop", "layers", "pivot", "wrap", "world", "frames", "fps", "loop", "check", "expect", "pixel", "sizes", "camera"],
  anim: ["w", "h", "bg", "base", "mx", "my", "swap", "flip", "rot", "angle", "rotate", "outline", "outline8", "outlineHoles", "ink", "inline", "selout", "caps", "floor", "inner", "innerSkip", "form", "aa", "crop", "layers", "pivot", "sockets", "wrap", "slice", "png", "normals", "area", "key", "delight", "palettize", "shrink", "fps", "frames", "ms", "loop", "dir", "facing", "height", "twin", "register", "world", "check", "genre", "category", "camera"],
};
const FRAME_OPTS = ["ms", "hold"];
/** Longest loop a combined timeline may have (ms); longer ones are cut. */
const MAX_LOOP = 60000;
/** How many bytes of builds at a time other than 0 the project keeps (see Project.timed). */
const TIMED_BYTES = 1 << 30;
/** How many bytes of frame-0 builds the project keeps before LRU eviction (see Project.cache). */
const CACHE_BYTES = 512 << 20;

/**
 * Roughly what a build holds in memory: each image it keeps once (its own, its layers', the ones beside
 * them, and what it placed: a figure or a mesh sprite drawn for this frame lives only there), with
 * their normals, emission, depth and part IDs. Counting the art alone kept ~5 times the budget (a 960x540
 * graveyard: 1 GB counted, past 5 GB held).
 */
function buildBytes(b: BuildOut): number {
  const seen = new Set<Img>();
  const px = (i?: Img) => {
    if (!i || seen.has(i)) return 0;
    seen.add(i);
    return i.data.byteLength + (i.norm?.byteLength ?? 0) + (i.emit?.byteLength ?? 0) + (i.depth?.byteLength ?? 0) + (i.parts?.ids.byteLength ?? 0);
  };
  return px(b.img) + px(b.guide) + px(b.under) + b.layers.reduce((s, l) => s + px(l.img), 0) + (b.refs ?? []).reduce((s, r) => s + px(r.img), 0) + b.placements.reduce((s, p) => s + 64 + px(p.img), 0);
}
export const LAYER_OPTS = ["x", "y", "sort", "hidden", "shade", "light", "of", "cast", "shadow", "blob", "except", "density", "blend", "opacity", "palettize", "solid", "wall", "unlit", "ref", "outline", "selout", "floor", "parallax", "swap", "mix"];
const SHEET_OPTS = ["cols", "pad", "extrude", "rows", "slots", "cell", "pivot", "format", "scale", "meta", "names", "sockets", "normalSuffix", "emitSuffix"];
/** The checks a genre() can ask pxl check for (check.ts runs them on the assets naming it). */
export const GENRE_CHECKS = ["ground", "height", "footprint"];
/** A card's cells: the cameras, and the statuses (approved; a 3D render to look at; by hand over a 3D draft). */
export const CAMERAS = ["side", "topdown", "iso", "hd2d", "behind"], STATUSES = ["✓", "◐", "✎"];
/** A cell, "<camera>/<density>": the density a tile's px (16), px a meter (24ppm), or ? (drawn for one scene). */
export const CELL = /^(\w+)\/(\d+(?:ppm)?|\?)$/;
/** A genre's cell: its camera's kind, and its grid, else its px a meter. */
export const cellOf = (g: Record<string, unknown>) => `${(g.camera as { kind?: string } | undefined)?.kind ?? "?"}/${g.grid ?? (g.ppm ? `${g.ppm}ppm` : "?")}`;
/** A library entry's card (card()): what it is, the cells it exists at, how it varies; the rest pxl lib reads off a build. */
export interface Card {
  name: string; kind: string; is: string; cells: Record<string, { status: string; asset?: string }>;
  vary?: string | Record<string, string>; draw?: Record<string, unknown>; loc?: string; ns: string; data: Record<string, unknown>;
  /** a builder's box in tiles, [tall, wide], or its height alone */
  tiles?: number | [number, number];
  /** what it is on a genre's scale curve (tree, bush, lamp: a key of genre()'s scale): its drafts sized by that box */
  category?: string;
  /** a builder's colors by role: each role's materials ({ leaf: ["oak_summer"], bark: ["bark"] }), a material named as a role being that role; pxl lib draft paints them in a genre's `roles` */
  roles?: Record<string, string[]>;
}

function checkArgs(name: string, args: unknown[]): void {
  const sig = SIGNATURES[name];
  if (!sig) return;
  let optional = false;
  sig.split(" ").forEach((part, i) => {
    if (part.startsWith("?")) { optional = true; part = part.slice(1); }
    const [pname, type] = part.split(":");
    if (pname.startsWith("...")) return;
    const v = args[i];
    if (v === undefined) {
      if (!optional) throw new PxError(`${name}: missing argument ${i + 1} (${pname}); usage: ${name}(${usage(sig)})`);
      return;
    }
    const bad = (want: string) => {
      throw new PxError(`${name}: argument ${i + 1} (${pname}) must be ${want}, got ${JSON.stringify(v) ?? typeof v}; usage: ${name}(${usage(sig)})`);
    };
    switch (type) {
      case "n": if (typeof v !== "number" || !Number.isFinite(v)) bad("a number"); break;
      case "D": if (typeof v !== "function" && (typeof v !== "number" || !Number.isFinite(v))) bad("a density number (0..1) or (x, y) => number"); break;
      case "Y": if (v !== "ground" && (typeof v !== "number" || !Number.isFinite(v))) bad('a number, or "ground" (world.ground under x)'); break;
      case "c": if (typeof v !== "string") bad('a color key or "#hex"'); break;
      case "K": if (typeof v !== "string" && typeof v !== "function") bad('a color key or "#hex", or (i, ch) => one for each letter'); break;
      case "s": if (typeof v !== "string") bad("a string"); break;
      case "t": if (typeof v !== "string" && typeof v !== "number") bad("text"); break;
      case "S": if (typeof v !== "string" && !Array.isArray(v)) bad('colors like "abc" or ["a","b"]'); break;
      case "M": if (typeof v !== "string" && !Array.isArray(v) && !(typeof (v as { ramp?: unknown })?.ramp === "string" || Array.isArray((v as { ramp?: unknown })?.ramp))) bad('colors like "abc" or ["a","#f2b450"], or a 3D material ({ ramp })'); break;
      case "a": if (!Array.isArray(v)) bad("an array of numbers"); break;
      case "o": if (typeof v !== "object" || v === null || Array.isArray(v)) bad("an options object"); break;
      case "b": if (typeof v !== "boolean") bad("true/false"); break;
      case "f": if (typeof v !== "function") bad("a function"); break;
      case "E": if (!Array.isArray(v) && typeof v !== "function") bad("an array of mark events or a function/route (f) => event"); break;
      case "G": if (typeof v !== "function" && (typeof v !== "object" || v === null || Array.isArray(v))) bad("(x, z, col, row) => key, or a drawn asset laid on the ground: { tex, texel?, at? }"); break;
      case "v": if (typeof v !== "function" && !["side", "top", "iso"].includes(v as string) && (typeof v !== "object" || v === null || Array.isArray(v))) bad("a camera: perspective(...) or its { w, horizon, eye, ... }, an orthographic view (\"side\", \"top\", \"iso\" or { kind, yaw, pitch, origin, grid }), or a function from a point to [col, row, depth]"); break;
    }
  });
}

function usage(sig: string): string {
  return sig.split(" ").map((p) => p.replace(/:.*/, "").replace(/^\?/, "[")).join(", ") + (sig.includes("?") ? "]" : "");
}

function checkKeys(what: string, obj: object, allowed: string[], loc?: string): void {
  for (const k of Object.keys(obj))
    if (!allowed.includes(k)) throw new PxError(`${what}: unknown option '${k}'${didYouMean(k, allowed)} (allowed: ${allowed.join(", ")})`, loc);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !isOp(v) && !isLayer(v);
}

function checkItems(where: string, items: unknown[], loc?: string): Item[] {
  items.forEach((v, i) => {
    const ok = typeof v === "string" || typeof v === "function" || isOp(v) || isLayer(v);
    if (!ok) {
      const what = Array.isArray(v) ? "an array (use ...spread)" : v === undefined ? "undefined (missing comma or op name?)" : `a ${typeof v}`;
      throw new PxError(`${where}: item ${i + 1} is ${what}; items are grid strings, ops, functions or layers`, loc);
    }
  });
  return items as Item[];
}

export interface ProjectOptions {
  /** Record painting traces for seed-0 builds (live viewer). */
  trace?: boolean;
  /** What code places (a function's stamp, c.as, a mesh() sprite) keeps where that code is (Placement.code): pxl inspect and edit say it. */
  where?: boolean;
  /** Bytes of builds at times other than 0 to keep (default 1 GB; see Project.timed). */
  timedBytes?: number;
  /** Bytes of frame-0 builds to keep before LRU eviction (default 512 MB; see Project.cache). */
  cacheBytes?: number;
  /** For pxl check: skip the whole-image passes (lighting, glow), which no check reads. */
  checksOnly?: boolean;
  /** A scene with a camera built as its whole world, the camera's box on it (shot and build --world). */
  wholeWorld?: boolean;
}

export class Project implements BuildCtx {
  readonly assets = new Map<string, AssetDef>();
  readonly order: string[] = [];
  readonly groups = new Map<string, GroupDef>();
  readonly sheets: SheetDef[] = [];
  /** 3D files to write (export3d): a voxel grid or a mesh, its materials' colors, the formats */
  /** expect3d's rules, run by pxl check */
  readonly expects: { name: string; world: World; rules: Rule[]; frames: number; ms: number; loc?: string }[] = [];
  /** world3d()'s worlds as the file writes them (not world.edit()'s), for pxl inspect and edit */
  readonly worlds: { world: World; loc?: string }[] = [];
  /** Run expect3d's rules: each its name, text, whether it held and where not. */
  runExpects() { return this.expects.flatMap((e) => runExpects(e.world, e.rules, e.frames, e.ms).map((r) => ({ ...r, name: e.name, loc: e.loc }))); }
  readonly models: { name: string; thing: Voxels | Mesh3 | Splats; colors: Color[]; ramps: Color[][]; as: ("vox" | "obj" | "glb" | "ply")[]; loc?: string; frames?: (Voxels | Mesh3 | Splats)[] | (() => (Voxels | Mesh3 | Splats)[]); fps?: number; paint?: (t: Voxels | Mesh3 | Splats) => { colors: Color[]; ramps: Color[][] } }[] = [];
  readonly fonts = new Map<string, FontDef>();
  /** rig() skeletons by name, for describe's RIG section. */
  readonly rigs = new Map<string, RigDef>();
  /** views() sets: each drawn view's sprite, the set its rows are held against, pxl check reads them */
  readonly views = new Map<string, { drawn: string[]; like?: string; chin?: Record<string, number>; baked?: boolean; loc?: string; top?: string; included?: boolean }>();
  /** rig3d() figures: the body and each move's poses at its headings, pxl check reads their joints */
  readonly figures = new Map<string, { body: Body; moves: { m: string; frames: number; pose: (i: number, h: number) => Pose; heads: { deg: number; name: string }[] }[]; loc?: string; top?: string; included?: boolean }>();
  /** turnaround() families: each member's heading (`${family}_${name}`) and the call, for pxl edit (a flip turns a member) */
  readonly turnarounds = new Map<string, { heads: { deg: number; name: string }[]; loc?: string }>();
  /** genre() profiles by name: their data as the file gave it, the checks pxl check runs on the assets naming them */
  readonly genres = new Map<string, Record<string, unknown> & { name: string; checks: string[]; loc?: string }>();
  /** card()s by full name: a library entry, what it is (`kind`: an asset's kind, group, rig3d, turnaround, font, builder), its cells, how it varies */
  readonly cards = new Map<string, Card>();
  /** make3d.define()'s builders by name: their declared params, where (pxl lib reads them) */
  readonly builders = new Map<string, { params?: Record<string, unknown>; loc?: string }>();
  /** Set by a loader: runs code in the art file's scope, for a kit's constants (`lamps.ROLES`). */
  scope?: (code: string) => unknown;
  /** What building found wrong but not fatal (a shade step that left its ramp): the CLI prints them, pxl check counts them; `by` the assets being built when it was found. */
  readonly warnings: { msg: string; loc?: string; by?: Set<string> }[] = [];

  warn(msg: string, loc?: string): void { this.warnAs(msg, loc, this.inner()); }
  private warnAs(msg: string, loc: string | undefined, by: string | undefined): void {
    let w = this.warnings.find((v) => v.msg === msg && v.loc === loc);
    if (!w) this.warnings.push((w = { msg, loc }));
    if (by !== undefined) (w.by ??= new Set()).add(by);
    if (!this.logs.length) return;
    const f = JSON.stringify([msg, loc, by]);
    this.said.add(f);
    for (const l of this.logs) l.fx.add(f);
  }
  /**
   * What each asset's builds read: the assets they built or found built, the groups, globs and names
   * they asked for (pxl edit keeps the builds of what its edit can't reach).
   */
  readonly reads = new Map<string, Set<string>>();
  /** The asset being built innermost, if any. */
  private inner(): string | undefined { let last: string | undefined; for (const b of this.building) last = b; return last; }
  private read(name: string): void {
    const by = this.inner();
    if (by !== undefined && by !== name) (this.reads.get(by) ?? this.reads.set(by, new Set()).get(by)!).add(name);
  }
  /** Take another load's builds of the assets `keep` names (pxl edit: what its edit can't change), with the warnings they found. */
  adopt(from: Project, keep: (name: string) => boolean): void {
    const of = (key: string) => key.replace(/(@[^#@]*)?(#[^#@]*)?$/, "");
    for (const [k, v] of from.cache) if (keep(of(k))) this.cache.set(k, v);
    for (const [k, v] of from.timed) if (keep(of(k)) && !this.timed.has(k)) { this.timed.set(k, v); this.timedBytes += v.bytes; }
    for (const w of from.warnings) if (w.by && [...w.by].some(keep)) for (const b of w.by) if (keep(b)) {
      let v = this.warnings.find((u) => u.msg === w.msg && u.loc === w.loc);
      if (!v) this.warnings.push((v = { msg: w.msg, loc: w.loc }));
      (v.by ??= new Set()).add(b);
    }
  }
  private glyphCache = new Map<string, (ch: string) => string[]>();
  /** Art files loaded so far (absolute paths or virtual names), for locations and watching. */
  readonly files: string[] = [];
  private fileSet = new Set<string>();
  /** The assets, sheets and 3D files an include() defined (and what it included): a build writes them only when asked. */
  readonly included = new Set<string>();
  pal: Palette = Palette.builtin("pico8").asDefault();
  /** Where each ramp was first made (ramps(), shades()), for pal()'s warning when it recolors one. */
  private rampLoc = new Map<string, string | undefined>();
  /** The includer's ramps while a file it includes (without `palette`) runs: that file's pal() may recolor them, they aren't its own. */
  private outerRamps = new Set<string>();
  /** look3d()'s light and mats: the 3D ops' when they don't say them, taken by each asset defined after it, as the palette is. */
  look3d?: { light?: number[]; mats?: Record<string, unknown> };
  /** Set by a loader to support include(); `once`: the names it goes under (its `as` path), a file run once for them; `sharePal`: replay palette/look3d when included with palette: true. */
  includeHook?: (path: string, once?: string, sharePal?: boolean) => void;
  /** A loaded file as locations name it: the loader's (its path from the main file's folder), else its own name. */
  short: (file: string) => string = shortName;
  /** include's `as`: what the names the running file defines go under ("nature." while nature's runs). */
  private ns = "";
  /** An include had an `as`: names are looked up in their namespace first (until then, no lookup at all). */
  private spaced = false;
  /** The palettes of the files included without `palette` (each stayed with its own assets), for an unknown key's error. */
  private kept: { path: string; loc?: string; pal: Palette }[] = [];
  /** How deep in includes the running file is (the main file 0), and the includes with palette: "mine" whose includer (at `depth`) is still running. */
  private depth = 0;
  private mineAt: { names: string[]; path: string; loc?: string; depth: number; pal: Palette }[] = [];
  /** The includes with palette: "mine": the keys the file sets that its includer doesn't, which keep its colors (pxl check's LOOK line). */
  readonly mines: { path: string; loc?: string; keys: string[] }[] = [];
  /** The includer at `depth` has run: what it included with "mine" draws in its palette, laid over the file's. */
  private overlay(depth: number): void {
    const top = this.pal, set = top.own(), now = this.mineAt.filter((m) => m.depth === depth);
    for (const m of now) {
      const done = new Map<Palette, Palette>();
      for (const n of m.names) { const a = this.assets.get(n); if (a) a.pal = done.get(a.pal) ?? done.set(a.pal, a.pal.under(top)).get(a.pal)!; }
      this.mines.push({ path: m.path, loc: m.loc, keys: [...m.pal.own()].filter((k) => !set.has(k) && m.pal.keys.get(k) !== top.keys.get(k)) });
    }
    // ponytail: a base + swap of a "mine" asset keeps reading its keys in the file's own colors (swapPal); overlay it too if that's ever used
    if (now.length) { this.mineAt = this.mineAt.filter((m) => m.depth !== depth); this.forgetAll(); }
  }
  /** Called by the loader when the main file has run. */
  loaded(): void { this.overlay(0); }
  /** Set by a loader to support palette files in use(): the file's text, path relative to the art file. */
  readHook?: (path: string) => string;
  /** Set by a loader to support binary 3D files (e.g. `sdf.splats("capture.ply")`): raw bytes, path relative to the art file. */
  binHook?: (path: string) => Uint8Array;
  model3dHook?: (path: string, opts?: Record<string, unknown>) => Splats;
  model3dLoadHook?: (path: string, opts?: Record<string, unknown>) => Model3DSource;
  private model3dCache = new Map<string, Model3DSource>();
  /** Load and cache an external 3D model source by path + up axis so per-frame `c.model3d(path)` parses once. */
  loadModel3d(path: string, opts?: Record<string, unknown>): Model3DSource {
    if (!this.model3dLoadHook) throw new PxError("model3d(path) needs an art file on disk");
    const key = `${path}|${opts?.up ?? ""}`;
    let cached = this.model3dCache.get(key);
    if (!cached) {
      cached = this.model3dLoadHook(path, opts);
      this.model3dCache.set(key, cached);
    }
    return cached;
  }
  /** Set by a loader to support { png } and use("x.png"): the decoded image, path relative to the art file. */
  pngHook?: (path: string) => Img;
  /** Set by a loader for { frozen }: a path relative to the art file, absolute, and whether a file is there. */
  whereHook?: (path: string) => { abs: string; there: boolean };

  /** The tones of the genre an asset names (`genre: "fighting"`), what its surface() draws in where the call gives none. */
  genreTones(name: string | undefined): { tones?: number } {
    const t = name === undefined ? undefined : this.genres.get(name)?.tones;
    return Number.isInteger(t) && (t as number) >= 2 ? { tones: t as number } : {};
  }

  /** The image an asset's { png, area } starts from. */
  private readPng(what: string, o: AssetOpts, loc?: string): { img: Img; shrunk?: number } {
    try {
      if (typeof o.png !== "string" || !/\.png$/i.test(o.png)) throw new PxError(`png must be a .png path, got ${JSON.stringify(o.png)}`);
      if (o.base) throw new PxError("png and base both set the starting image: use one");
      if (!this.pngHook) throw new PxError("png needs an art file on disk");
      let img = this.pngHook(o.png);
      if (o.normals !== undefined) {
        // its normal map, laid out as the art, goes through area with it (a frame or a sprite of a sheet)
        if (typeof o.normals !== "string" || !/\.png$/i.test(o.normals)) throw new PxError(`normals must be a .png path (a normal map laid out as the png), got ${JSON.stringify(o.normals)}`);
        if (o.shrink !== undefined && o.shrink !== 1) throw new PxError("normals and shrink: a normal map's directions aren't colors to shrink by votes; shrink the art, then make its normal map at that size");
        readNormals(img, this.pngHook(o.normals), o.normals);
      }
      if (o.key !== undefined) {
        // a color key: a ripped sheet's cell fill read as clear
        const c = typeof o.key === "string" ? parseHex(o.key) : undefined;
        if (c === undefined || !o.key.startsWith("#")) throw new PxError(`key is the "#rrggbb" read as clear (a ripped sheet's cell fill, "#ff00ff"), got ${JSON.stringify(o.key)}`);
        img = img.remap(new Map([[c, TRANSPARENT]]));
      }
      const a = o.area;
      if (a) {
        if (!Array.isArray(a) || a.length !== 4 || !a.every(Number.isInteger) || a[2] < 1 || a[3] < 1 || a[0] < 0 || a[1] < 0 || a[0] + a[2] > img.w || a[1] + a[3] > img.h)
          throw new PxError(`area must be [x, y, w, h] inside the ${img.w}x${img.h} image, got ${JSON.stringify(a)}`);
        img = img.sub(a[0], a[1], a[2], a[3]);
      }
      if (o.delight !== undefined && o.delight !== false) {
        const k = o.delight === true ? 0.75 : o.delight;
        if (typeof k !== "number" || !Number.isFinite(k) || k <= 0 || k > 1)
          throw new PxError(`delight must be true or a strength in (0, 1], got ${JSON.stringify(o.delight)}`);
        img = delightImg(img, k);
      }
      if (o.shrink !== undefined) {
        const k = typeof o.shrink === "number" ? o.shrink : (o.shrink as { by: number }).by, out = shrinkBy(img, o.shrink, this.pal);
        if (out !== img) return { img: out, shrunk: img.mixedBlocks(k) };
      }
      return { img };
    } catch (e) {
      throw wrap(e).within(what, loc);
    }
  }

  private cache = new Map<string, BuildOut>();
  private cacheSize = new Map<string, number>();
  private cacheBytes = 0;
  private readonly cacheBudget: number;
  /**
   * Builds at a time other than 0 (a frame of an animated scene, an anim placed at that time), the
   * most recently used kept up to timedBudget bytes. Unbounded, a long loop checked frame by frame
   * kept thousands of big ones used once (a 360-frame city: 3803 builds, 2.7 GB). The sunset's seven
   * scenes reuse the same anims at the same times (~700 MB of them): a cap by count, or a smaller
   * budget, threw those out between scenes and its check went from 14 s to 100 s and more.
   */
  private timed = new Map<string, { out: BuildOut; bytes: number }>();
  private timedBytes = 0;
  private readonly timedBudget: number;
  /**
   * The options a build can branch on. Each read is noted on the builds in progress: one kept on disk is served
   * only where those it read are the same (a figure's frame, which reads none, to check and shot alike).
   */
  private readonly opt: Record<Opt, boolean>;
  /** Builds for checking only (see BuildCtx.checksOnly). */
  get checksOnly(): boolean { return this.uses("checksOnly"); }
  get wholeWorld(): boolean { return this.uses("wholeWorld"); }
  get tracing(): boolean { return this.uses("tracing"); }
  private uses(k: Opt): boolean {
    const v = this.opt[k];
    for (const l of this.logs) l.needs[k] = v;
    // (read while the file loads, outside a build: what it defines may hang on it, which no build would note)
    if (!this.logs.length && !this.disk) this.early = true;
    return v;
  }
  /** An option was read while the art file loaded (or offDisk() said so): the loader keeps no build on disk. */
  early = false;
  /**
   * Builds stop being a function of the files from here (the art threw dice or read the clock, or read a file after
   * it loaded): nothing more read from or kept on disk, nor the builds in progress; as the file loads, none at all.
   */
  offDisk(): void {
    this.early = true;
    this.disk = undefined;
    for (const l of this.logs) l.bad = true;
  }
  /**
   * Set by a loader: builds kept on disk between commands (src/node/store.ts) under a key of all the project
   * read; `key` adds the asset's name, seed, time and clock. A build is kept with what it did (DiskLog).
   */
  disk?: { has?(key: string, opt: Record<string, boolean>): boolean; get(key: string, opt: Record<string, boolean>): { out: BuildOut; log: DiskLog } | undefined; put(key: string, out: BuildOut, log: DiskLog, ms: number, skip?: (ms: number) => boolean): void };
  /**
   * Set by a loader: a digest of what each of the art's top-level names holds (load.ts). Taken before the first build
   * made here, and again where a build would be found made or kept once art code ran since: changed, a build wrote what
   * another may read, which no key holds (served, its code wouldn't run and what it writes would stay unwritten), and
   * the disk and the workers' builds are let go from there, as for the art's dice.
   */
  state?: () => Record<string, string>;
  private state0?: Record<string, string>;
  private stateAt = -1;
  /** Counter of art JS callback entries/exits and active nesting depth: declarative builds (stamp, base+swap, flip) never increment it, so moved() skips redundant top-level digests when no art JS has run. */
  private artRan = 0;
  private inArt = 0;
  runArt<T>(fn: () => T): T {
    this.inArt++;
    this.artRan++;
    try { return fn(); } finally { this.inArt--; this.artRan++; }
  }
  /** (the ms the last digest took: a build that took less isn't worth keeping, as reading it back costs one) */
  private stateMs = 0;
  /** Why the art's state let the disk go (pxl build --profile says it). */
  offWhy?: string;
  /** Has the art's state changed since the first build made here? Then the disk is let go, at `name`. */
  moved(name: string): boolean {
    if (!this.state0 || (this.stateAt === this.artRan && !this.inArt)) return false;
    this.stateAt = this.artRan;
    const t = performance.now(), now = this.state!(), was = this.state0;
    this.stateMs = performance.now() - t;
    const changed = Object.keys(now).filter((k) => now[k] !== was[k]);
    if (!changed.length) return false;
    this.offDisk();
    this.offWhy = `builds kept on disk let go at '${name}': the art's ${changed.join(", ")} changed as it was made (a build found made runs no code: what it writes would stay unwritten for the builds after it)`;
    return true;
  }
  /** The builds in progress' logs, innermost last (`inner`: the ms of the builds made inside it), and each build's log once made. */
  private logs: { needs: Record<string, boolean>; fx: Set<string>; bad?: boolean; inner: number }[] = [];
  private logOf = new WeakMap<BuildOut, DiskLog>();
  /**
   * The warnings given so far by the builds made (and those in their logs), in order. A build is kept only if those
   * there when it began are in its own log: its art code may reach an earlier build's work through a memo of its own
   * (the round's bout), and made first, in another command, it would give them itself.
   */
  private said = new Set<string>();
  /** The options the builds made read so far (theirs and those in their logs): one kept goes with them too, for the same reason. */
  private opted: Record<string, boolean> = {};
  /** A build found made, in memory or on disk: its log on the builds around it. One without (adopt()'s) spoils them: what it did isn't known. */
  private joined(log: DiskLog | undefined): void {
    // (found by art code that is running, which may keep it in a memo: what it read and said counts from here, not
    // from the end of the build that found it, for the builds made inside that one)
    if (log && this.logs.length) { Object.assign(this.opted, log.needs); for (const f of log.fx) this.said.add(f); }
    for (const l of this.logs) {
      if (!log || log.bad) { l.bad = true; continue; }
      Object.assign(l.needs, log.needs);
      for (const f of log.fx) l.fx.add(f);
    }
  }
  /** Timelines gathered from animated assets placed by the builds in progress (innermost last). */
  private collect: Acc[] = [];
  private building = new Set<string>();
  private cands = new Map<string, string[]>();
  private failed = new Map<string, PxError>();
  /** Populates lazy rig3d() bounds directly from cached/worker Img results without running boundsOf(). */
  private rigHits = new WeakMap<AssetDef, (img: Img) => void>();
  /** Multi-pose GPU pre-march collectors registered by rig3d() anims (active only when spread.gpuBatch is set). */
  private rigPrep = new Map<string, { rigId: object; frames: number; collect: (frames: number[], seenPose: Set<string>, isCached: (fi: number) => boolean) => GpuBatchItem[] }>();
  /** Non-zero timestamp currently traced by traceFrame() (pxl steps --frame N / describe --frame N). */
  private traceT: number | undefined;
  /** Diagnostic messages emitted by art-file `log(...)` calls (printed by `pxl build` and `pxl shot`). */
  readonly logsOut: string[] = [];
  readonly where: boolean;
  /**
   * pxl inspect --id: what the asset being built stamps itself is drawn as nothing (its clock kept, an
   * anim's) when this says so, so a scene built for one thing draws only what its place and rules read.
   */
  stub?: (name: string) => boolean;

  constructor(opts: ProjectOptions = {}) {
    this.opt = { checksOnly: !!opts.checksOnly, wholeWorld: !!opts.wholeWorld, tracing: !!opts.trace };
    this.where = !!opts.where;
    this.timedBudget = opts.timedBytes ?? TIMED_BYTES;
    this.cacheBudget = opts.cacheBytes ?? CACHE_BYTES;
  }

  // ---------------------------------------------------------------- locations

  addFile(file: string): void {
    if (!this.fileSet.has(file)) { this.fileSet.add(file); this.files.push(file); }
  }

  /**
   * The art-file location a stack was called from: its innermost frame in an art file, or with
   * `outer`, the outermost frame in that same file (the top-level statement that led to the call,
   * through helper functions and callbacks).
   */
  locFromStack(stack: string, outer = false): string | undefined {
    let found: string | undefined, file: string | undefined;
    for (const line of stack.split("\n")) {
      for (const f of this.files) {
        const i = line.indexOf(f + ":");
        if (i < 0 || (file && f !== file)) continue;
        const m = /^:(\d+):(\d+)/.exec(line.slice(i + f.length));
        if (!m) continue;
        found = `${this.short(f)}:${m[1]}:${m[2]}`;
        if (!outer) return found;
        file = f;
      }
    }
    return found;
  }

  /** Innermost and outermost call-site locations in the art file from a single stack capture. */
  callerLocs(): [string | undefined, string | undefined] {
    if (!this.files.length) return [undefined, undefined];
    const E = Error as typeof Error & {
      prepareStackTrace?: (err: Error, sites: { getFileName(): string | null | undefined; getLineNumber(): number | null; getColumnNumber(): number | null }[]) => unknown;
      captureStackTrace?: (target: object, ctor?: (...a: never[]) => unknown) => void;
    };
    if (typeof E.captureStackTrace === "function") {
      const limit = Error.stackTraceLimit, prev = E.prepareStackTrace;
      Error.stackTraceLimit = 60;
      E.prepareStackTrace = (_, sites) => sites;
      try {
        const holder: { stack?: { getFileName(): string | null | undefined; getLineNumber(): number | null; getColumnNumber(): number | null }[] } = {};
        E.captureStackTrace(holder, this.callerLocs as (...a: never[]) => unknown);
        const sites = holder.stack;
        if (!Array.isArray(sites)) return [undefined, undefined];
        let inner: string | undefined, outer: string | undefined, file: string | undefined;
        for (let i = 0; i < sites.length; i++) {
          const fn = sites[i].getFileName();
          if (!fn || !this.fileSet.has(fn) || (file && fn !== file)) continue;
          const line = sites[i].getLineNumber(), col = sites[i].getColumnNumber();
          if (line == null || col == null) continue;
          const at = `${this.short(fn)}:${line}:${col}`;
          inner ??= at;
          outer = at;
          file = fn;
        }
        return [inner, outer];
      } finally {
        E.prepareStackTrace = prev;
        Error.stackTraceLimit = limit;
      }
    }
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const stack = new Error().stack ?? "";
    Error.stackTraceLimit = limit;
    return [this.locFromStack(stack, false), this.locFromStack(stack, true)];
  }

  callerLoc(outer = false): string | undefined {
    if (!this.files.length) return undefined;
    if (outer) return this.callerLocs()[1];
    const E = Error as typeof Error & {
      prepareStackTrace?: (err: Error, sites: { getFileName(): string | null | undefined; getLineNumber(): number | null; getColumnNumber(): number | null }[]) => unknown;
      captureStackTrace?: (target: object, ctor?: (...a: never[]) => unknown) => void;
    };
    if (typeof E.captureStackTrace === "function") {
      const scan = (depth: number): string | undefined => {
        const limit = Error.stackTraceLimit, prev = E.prepareStackTrace;
        Error.stackTraceLimit = depth;
        E.prepareStackTrace = (_, sites) => sites;
        try {
          const holder: { stack?: { getFileName(): string | null | undefined; getLineNumber(): number | null; getColumnNumber(): number | null }[] } = {};
          E.captureStackTrace(holder, this.callerLoc as (...a: never[]) => unknown);
          const sites = holder.stack;
          if (!Array.isArray(sites)) return undefined;
          for (let i = 0; i < sites.length; i++) {
            const fn = sites[i].getFileName();
            if (!fn || !this.fileSet.has(fn)) continue;
            const line = sites[i].getLineNumber(), col = sites[i].getColumnNumber();
            if (line == null || col == null) continue;
            return `${this.short(fn)}:${line}:${col}`;
          }
          return undefined;
        } finally {
          E.prepareStackTrace = prev;
          Error.stackTraceLimit = limit;
        }
      };
      return scan(8) ?? scan(60);
    }
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const stack = new Error().stack ?? "";
    Error.stackTraceLimit = limit;
    return this.locFromStack(stack, false);
  }

  /** The loaded file a location ("kit.px.js:13:3", "../nature/kit.px.js:13") points into. */
  fileOf(loc: string): string | undefined {
    const f = loc.replace(/:\d+(:\d+)?$/, "");
    return this.files.find((a) => this.short(a) === f);
  }

  /** A name the running file defines, under its include's `as` ("lamp" in nature's is "nature.lamp"; one already under it stays). */
  private qualify(name: string): string {
    return !this.ns || name.startsWith(this.ns) ? name : this.ns + name;
  }

  /**
   * A name as the code at hand means it: in a namespace (include's `as`), its own names first, then
   * the outer ones' ("lamp" asked for by nature's assets is "nature.lamp" when there is one). The code at
   * hand: the asset being built innermost, else the file running.
   */
  private resolve(name: string, ns?: string, has?: (n: string) => boolean): string {
    if (!this.spaced || typeof name !== "string") return name;
    has ??= (n) => this.assets.has(n) || this.groups.has(n);
    if (ns === undefined) { const by = this.inner(); ns = by === undefined ? this.ns : this.assets.get(by)?.ns ?? ""; }
    // ponytail: a glob in a namespace scans every name each time; a cache when a kit's globs get hot
    for (let p = ns; p; p = p.replace(/[^.]*\.$/, "")) {
      const q = p + name, re = q.includes("*") ? globRe(q) : undefined;
      if (re ? this.order.some((n) => re.test(n)) : has(q)) return q;
    }
    return name;
  }

  /** An unknown key's error: the file included without `palette` whose palette has the key (its palette stayed with its own assets). */
  private keyHint(e: PxError): PxError {
    const k = /unknown (?:color )?key '(.+?)'/.exec(e.detail)?.[1], f = k === undefined ? undefined : this.kept.find((f) => f.pal.keys.has(k));
    if (f && !e.detail.includes("{ palette: true }")) {
      e.detail += `; '${k}' is in the palette of ${f.path}, included${f.loc ? ` at ${f.loc}` : ""} without { palette: true }: an included file's palette stays with its own assets. include("${f.path}", { palette: true }) draws with it from there on`;
      e.message = e.format();
    }
    return e;
  }

  // ---------------------------------------------------------------- DSL

  /** Functions visible to art files. */
  env(): Record<string, unknown> {
    const env: Record<string, unknown> = {};
    env.log = (...args: unknown[]) => {
      if (this.logsOut.length >= 500) return;
      const loc = this.callerLoc();
      const fmt = (v: unknown) => typeof v === "string" ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
      this.logsOut.push(`${loc ? `[${loc}] ` : ""}${args.map(fmt).join(" ")}`);
    };
    const define = (kind: AssetKind, given: unknown, rest: unknown[], locOverride?: string, topOverride?: string) => {
      let loc: string | undefined, top: string | undefined;
      if (locOverride !== undefined) { loc = locOverride; top = topOverride ?? this.callerLoc(true); }
      else [loc, top] = this.callerLocs();
      if (typeof given !== "string" || !given) throw new PxError(`${kind} needs a name string first`, loc);
      const name = this.qualify(given);
      const prev = this.assets.get(name) ?? this.groups.get(name);
      if (prev) throw new PxError(`'${name}' is already defined at ${prev.loc}`, loc);
      const opts = (isPlainObject(rest[0]) ? rest.shift() : {}) as AssetOpts;
      checkKeys(`${kind} '${name}'`, opts, ASSET_OPTS[kind], loc);
      // Copy an option descriptor without invoking lazy getters (e.g. rig3d()'s deferred pivot).
      const inheritOpt = (dst: AssetOpts, src: AssetOpts, k: keyof AssetOpts) => {
        const ownD = Object.getOwnPropertyDescriptor(dst, k);
        if (ownD && (ownD.get || ownD.value !== undefined)) return;
        const srcD = Object.getOwnPropertyDescriptor(src, k);
        if (!srcD) return;
        if (srcD.get) Object.defineProperty(dst, k, srcD);
        else if (srcD.value !== undefined) (dst as Record<string, unknown>)[k] = srcD.value;
      };
      // a variant of an anim (base + swap) plays as it does: its clock and pivot, unless it says
      // otherwise (it drew one frame at 8 fps, still, where its base moved)
      const from = kind === "anim" && typeof opts.base === "string" ? this.assets.get(this.resolve(opts.base)) : undefined;
      if (from?.kind === "anim" && !rest.some((v) => isOp(v) && v.name === "frame")) {
        const said = opts.fps !== undefined || opts.ms !== undefined;
        for (const k of ["fps", "frames", "loop", "dir", "pivot"] as const) inheritOpt(opts, from.opts, k);
        // the frames it draws, each as long as its base's (reverse and pingpong play some again, in their order)
        const tl = animTimeline(from), d = tl.order ? Array.from({ length: drawnFrames(tl) }, (_, k) => tl.durations![tl.order!.indexOf(k)]) : tl.durations!;
        if (opts.frames === undefined) opts.frames = d.length;
        // (a base timed by its frame()s' ms, all alike: that pace, not 8 fps; a walk at 110 ms and its
        // variant at 125 made a 22 s loop of 4400 frames. Unlike, each its own: 100/50/150 evened out to
        // 125 x3 showed other frames than the base at the same time)
        if (!said) { if (d.every((v) => v === d[0])) opts.fps ??= 1000 / d[0]; else opts.ms = d; }
      }
      // the sun of look3d() on things standing up: one sun for the 3D ops, the lit side and the shadows (cast: "sun")
      if ((opts.world?.light as unknown) === "sun") {
        const L = this.look3d?.light;
        if (!L) throw new PxError(`${kind} '${name}': world.light "sun" is look3d()'s light: call look3d({ light: [x, y, z] }) before it`, loc);
        opts.world = { ...opts.world, light: [L[0], -L[2]] };
      }
      if (opts.world?.view !== undefined && !["top", "side"].includes(opts.world.view)) throw new PxError(`${kind} '${name}': world.view is "top" (a flat world seen from above: a map, its up away from us) or "side", got ${JSON.stringify(opts.world.view)}`, loc);
      const light = opts.world?.light, pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
      if (light !== undefined && light !== false && !pair(light) && !(isPlainObject(light) && pair((light as { at?: unknown }).at)))
        throw new PxError(`${kind} '${name}': world.light is where the light comes from, [x, y] (e.g. [0.6, -1]: the top right), "sun" (look3d()'s), or a point light in the scene, { at: [x, y] } (false: none read); got ${JSON.stringify(light)}`, loc);
      const items = checkItems(`${kind} '${name}'`, rest, loc);
      if (opts.genre !== undefined && (typeof opts.genre !== "string" || !opts.genre)) throw new PxError(`${kind} '${name}': genre names a genre() it is made for ("fighting"): pxl check runs that genre's checks on it, got ${JSON.stringify(opts.genre)}`, loc);
      if (opts.category !== undefined && (typeof opts.category !== "string" || !/^\w+$/.test(opts.category) || opts.genre === undefined)) throw new PxError(`${kind} '${name}': category is what it is by its genre's ink, a key of it (character, tree, prop), beside genre: pxl check reads its edge by that key, got ${JSON.stringify(opts.category)}${opts.genre === undefined ? " and no genre" : ""}`, loc);
      if (opts.expect !== undefined) try { checkExpect(opts.expect, opts.world); } catch (e) { throw wrap(e).within(`${kind} '${name}'`, loc); }
      if (opts.normals !== undefined && opts.png === undefined) throw new PxError(`${kind} '${name}': normals is the normal map of its png: give png too`, loc);
      if (opts.frame !== undefined && opts.base === undefined) throw new PxError(`${kind} '${name}': frame ${JSON.stringify(opts.frame)} is a frame of the anim its base names: give base too`, loc);
      // frozen: a render of another asset kept as its PNG (the build reads it; check renders the live one); none yet, that one's image, written by the build
      let frozen = {};
      if (opts.frozen !== undefined) {
        const bad = Object.keys(opts).filter((k) => !["png", "frozen", "pivot", "sockets", "height", "genre", "category", "facing"].includes(k));
        if (kind !== "sprite" || typeof opts.frozen !== "string" || typeof opts.png !== "string" || items.length || bad.length)
          throw new PxError(`${kind} '${name}': frozen names the asset its png is a render of: sprite("${name}", { png: "${name}.png", frozen: "_${name}_live" }) (a sprite, no items; with pivot, sockets, height, genre or facing at most${bad.length ? `, not ${bad.join(", ")}` : ""})`, loc);
        const live = this.qualify(opts.frozen), of = this.assets.get(live), where = this.whereHook?.(opts.png);
        if (!of) throw new PxError(`${kind} '${name}': frozen '${live}' is no asset defined before it (the live one its png is a render of)`, loc);
        if (!where) throw new PxError(`${kind} '${name}': frozen needs an art file on disk`, loc);
        inheritOpt(opts, of.opts, "pivot");
        frozen = { live, ...(where.there ? {} : { freeze: where.abs }) };
        if (!where.there) { delete opts.png; opts.base = live; }
      }
      const read = opts.png === undefined ? undefined : this.readPng(`${kind} '${name}'`, opts, loc), png = read?.img, look3d = this.look3d, ns = this.ns ? { ns: this.ns } : {};
      // a swap on a base from another file recolors that file's drawing: its keys are read in the base's
      // palette (a kit's lamp by the kit's own keys, which yours needn't have, or has as other colors)
      const b = opts.swap && typeof opts.base === "string" ? this.assets.get(this.resolve(opts.base)) : undefined, file = (l?: string) => l?.replace(/:\d+(:\d+)?$/, "");
      const sp = b && file(b.loc) !== file(loc) ? { swapPal: b.pal } : {};
      this.assets.set(name, { kind, name, opts, items, pal: this.pal, loc, top, png, ...(read?.shrunk !== undefined ? { shrunk: read.shrunk } : {}), look3d, ...ns, ...sp, ...frozen });
      this.order.push(name);
      // a scene's pixel: px to an art pixel; its sizes: the same scene k times as big under other names, not checked
      const whole = (k: unknown) => Number.isInteger(k) && (k as number) >= 1;
      if (opts.pixel !== undefined && !whole(opts.pixel)) throw new PxError(`${kind} '${name}': pixel is px to an art pixel (mesh(), the 3D ops and post() draw that many times as big), a whole number from 1, got ${JSON.stringify(opts.pixel)}`, loc);
      if (opts.sizes !== undefined) {
        if (!isPlainObject(opts.sizes) || !Object.values(opts.sizes).every(whole) || opts.pixel !== undefined) throw new PxError(`${kind} '${name}': sizes names the same scene k times as big, { ${name}_hd: 4 } (whole numbers; the scene itself at pixel 1), got ${JSON.stringify(opts.sizes)}`, loc);
        for (const [s, k] of Object.entries(opts.sizes as Record<string, number>)) {
          const n = this.qualify(s), other = this.assets.get(n) ?? this.groups.get(n);
          if (other) throw new PxError(`'${n}' (a size of '${name}') is already defined at ${other.loc}`, loc);
          const { sizes: _, ...so } = opts;
          this.assets.set(n, { kind, name: n, opts: { ...so, w: opts.w! * k, h: opts.h! * k, pixel: k, check: false }, items, pal: this.pal, loc, top, look3d, ...ns });
          this.order.push(n);
        }
      }
      // twin: the same items drawn mirrored before they're lit, facing the other way
      const tw = (opts as { twin?: unknown }).twin;
      if (tw === undefined) return;
      const twin = typeof tw === "string" && tw ? this.qualify(tw) : "";
      if (!twin || twin === name) throw new PxError(`${kind} '${name}': twin names the asset facing the other way (e.g. twin: "${name}_l")`, loc);
      const other = this.assets.get(twin) ?? this.groups.get(twin);
      if (other) throw new PxError(`'${twin}' (the twin of '${name}') is already defined at ${other.loc}`, loc);
      const { twin: _, ...topts } = opts as AssetOpts & { twin?: string };
      this.assets.set(twin, { kind, name: twin, opts: topts, items, pal: this.pal, loc, top, png, mirror: true, ...ns, ...sp });
      this.order.push(twin);
    };

    env.use = (p: unknown) => {
      const loc = this.callerLoc();
      if (Array.isArray(p)) this.pal = Palette.fromColors(p as (string | number)[]);
      else if (typeof p === "string" && /\.png$/i.test(p)) {
        // The image's own colors, keyed 0-9a-zA-Z in the order they first appear.
        if (!this.pngHook) throw new PxError("png palettes need an art file on disk", loc);
        try { this.pal = Palette.fromColors([...new Set(this.pngHook(p).data)].filter((c) => c !== TRANSPARENT)); } catch (e) { throw wrap(e).within("use", loc); }
      } else if (typeof p === "string" && PALETTE_FILE.test(p)) {
        if (!this.readHook) throw new PxError("palette files need an art file on disk", loc);
        try { this.pal = paletteFromFile(this.readHook(p), p); } catch (e) { throw wrap(e).within("use", loc); }
      } else if (typeof p === "string") this.pal = Palette.builtin(p);
      else throw new PxError('use("pico8"), use("colors.hex" | ".gpl" | ".pal" | ".txt") or use(["#000", "#fff", ...])', loc);
    };
    env.pal = (aliases: Record<string, string | number>) => {
      const loc = this.callerLoc(), was = this.pal;
      try { this.pal = this.pal.extend(aliases); } catch (e) { throw this.keyHint(wrap(e).within("pal", loc)); }
      // a key a ramp runs through given another color: shade() and light() step along the new colors
      // (a file reusing an included kit's keys 1-8 for its own turned the kit's ramps into its colors)
      for (const r of new Set(this.pal.ramps)) {
        if (this.outerRamps.has(r)) continue;
        const ks = [...new Set(r)].filter((k) => k in aliases && was.keys.get(k) !== this.pal.keys.get(k));
        if (!ks.length) continue;
        const L = [...r].map((k) => oklab(this.pal.keys.get(k)!)[0]), dark = L.findIndex((l, i) => i > 0 && l < L[i - 1] - 0.02) > 0;
        this.warn(`pal: ${ks.map((k) => `'${k}'`).join(", ")} given another color, but the ramp "${r}"${this.rampLoc.get(r) ? ` (made at ${this.rampLoc.get(r)})` : ""} runs through ${ks.length > 1 ? "them" : "it"}: shade() and light() now step along the new colors${dark ? ", and the ramp no longer runs dark to light" : ""}. A new color wants a key no ramp uses`, loc);
      }
    };
    env.shades = (keys: unknown, base: unknown, opts: { hue?: number; at?: number; sat?: number } = {}) => {
      const loc = this.callerLoc();
      try {
        const ks = typeof keys === "string" ? [...keys] : [];
        if (ks.length < 2) throw new PxError('shades("HGgl", "#5aa040"): two or more keys, dark to light, then the base color');
        checkKeys("shades", opts, ["hue", "at", "sat"]);
        if (opts.sat !== undefined && !(typeof opts.sat === "number" && opts.sat >= -1 && opts.sat <= 1)) throw new PxError(`sat is how much more saturated the lights get (the darks as much less), -1..1, got ${JSON.stringify(opts.sat)}`);
        const c = this.pal.resolve(base);
        if (c === null || c === TRANSPARENT) throw new PxError(`shades needs a visible base color, got ${JSON.stringify(base)}`);
        const at = opts.at ?? Math.floor(ks.length / 2);
        if (!(Number.isInteger(at) && at >= 0 && at < ks.length)) throw new PxError(`at must be a key index 0..${ks.length - 1}, got ${at}`);
        const cols = shadeRamp(c, ks.length, at, opts.hue ?? 20, opts.sat);
        this.pal = this.pal.extend(Object.fromEntries(ks.map((k, i) => [k, toHex(cols[i])]))).withRamps([ks.join("")]);
        if (!this.rampLoc.has(ks.join(""))) this.rampLoc.set(ks.join(""), loc);
      } catch (e) { throw this.keyHint(wrap(e).within("shades", loc)); }
    };
    env.ramps = (...ramps: string[]) => {
      try { this.pal = this.pal.withRamps(ramps); } catch (e) { throw this.keyHint(wrap(e).within("ramps", this.callerLoc())); }
      for (const r of ramps) if (!this.rampLoc.has(r)) this.rampLoc.set(r, this.callerLoc());
      // a ramp runs dark to light: written the other way, shade() lightens and light() darkens
      for (const r of ramps) {
        const L = [...r].map((k) => oklab(this.pal.keys.get(k)!)[0]);
        const at = L.findIndex((l, i) => i > 0 && l < L[i - 1] - 0.02);
        if (at > 0) this.warn(`ramp "${r}" isn't dark to light: '${r[at - 1]}' to '${r[at]}' gets darker (lightness ${L[at - 1].toFixed(2)} to ${L[at].toFixed(2)}); shade() steps toward a ramp's start and light() toward its end, so write it darkest first`, this.callerLoc());
      }
    };
    env.sprite = (name: unknown, ...rest: unknown[]) => define("sprite", name, rest);
    env.anim = (name: unknown, ...rest: unknown[]) => define("anim", name, rest);
    env.frame = (...args: unknown[]): Op => {
      const loc = this.callerLoc();
      if (isPlainObject(args[0])) checkKeys("frame", args[0], FRAME_OPTS, loc);
      checkItems("frame", isPlainObject(args[0]) ? args.slice(1) : args, loc);
      return { __op: true, name: "frame", args, loc };
    };
    // plate(relight opts?, ...items): the items drawn and lit on their own, then laid down; anywhere
    env.plate = (...args: unknown[]): Op => {
      const loc = this.callerLoc();
      if (isPlainObject(args[0])) checkKeys("plate", args[0], OP_OPTS.relight, loc);
      checkItems("plate", isPlainObject(args[0]) ? args.slice(1) : args, loc);
      return { __op: true, name: "plate", args, loc };
    };
    env.scene = (name: unknown, ...rest: unknown[]) => define("scene", name, rest);
    env.layer = (name: unknown, ...rest: unknown[]): Layer => {
      const loc = this.callerLoc();
      if (typeof name !== "string") throw new PxError("layer needs a name string first", loc);
      const opts = (isPlainObject(rest[0]) ? rest.shift() : {}) as LayerOpts;
      checkKeys(`layer '${name}'`, opts, LAYER_OPTS, loc);
      return { __layer: true, name, opts, items: checkItems(`layer '${name}'`, rest, loc), loc };
    };
    const addGroup = (given: unknown, members: unknown, locOverride?: string, topOverride?: string) => {
      let loc: string | undefined, top: string | undefined;
      if (locOverride !== undefined) { loc = locOverride; top = topOverride ?? this.callerLoc(true); }
      else [loc, top] = this.callerLocs();
      if (typeof given !== "string" || !Array.isArray(members) || !members.every((m) => typeof m === "string"))
        throw new PxError('group("name", ["a", "b*", ...])', loc);
      const name = this.qualify(given);
      const prev = this.assets.get(name) ?? this.groups.get(name);
      if (prev) throw new PxError(`'${name}' is already defined at ${prev.loc}`, loc);
      this.groups.set(name, { name, members, loc, top, included: this.depth > 0, ...(this.ns ? { ns: this.ns } : {}) });
    };
    env.group = (given: unknown, members: unknown) => addGroup(given, members);
    // corners(prefix, { size, variants, smooth }, (x, y, t, v) => key): a corner terrain's 16 pieces, `prefix_<mask>`
    env.corners = (prefix: unknown, opts: unknown, fn: unknown) => {
      const loc = this.callerLoc();
      try {
        if (typeof prefix !== "string" || !isPlainObject(opts) || typeof fn !== "function")
          throw new PxError('corners("dirt", { size: 16, variants?: 3, smooth?: true }, (x, y, t, v) => key or null): t how much of the terrain the corners give that pixel, 0..1');
        checkKeys("corners", opts, ["size", "variants", "smooth"]);
        const { size: S, variants: V = 1, smooth } = opts as { size?: number; variants?: number; smooth?: boolean };
        if (!(Number.isInteger(S) && S! > 0) || !(Number.isInteger(V) && V >= 1)) throw new PxError(`corners: size is the tile's px and variants how many of each piece, whole numbers, got ${JSON.stringify([S, V])}`);
        // corner bits 1 top-left, 2 top-right, 4 bottom-left, 8 bottom-right: blended over the tile (smooth: eased in and out)
        const ease = (s: number) => (smooth ? s * s * (3 - 2 * s) : s), size = S!;
        for (let m = 0; m < 16; m++) {
          const pieces = Array.from({ length: V }, (_, v) => {
            const keys: (string | null)[] = [];
            for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
              const u = ease((x + 0.5) / size), w = ease((y + 0.5) / size);
              const t = (m & 1) * (1 - u) * (1 - w) + ((m >> 1) & 1) * u * (1 - w) + ((m >> 2) & 1) * (1 - u) * w + ((m >> 3) & 1) * u * w;
              keys.push(((fn as (x: number, y: number, t: number, v: number, mask: number) => unknown)(x, y, t, v, m) ?? null) as string | null);
            }
            return keys;
          });
          if (pieces.every((k) => k.every((c) => c === null))) continue;   // a piece with nothing in it (no terrain at any corner) isn't made
          const names = pieces.map((_, v) => (V > 1 ? `${prefix}_${m}_${v}` : `${prefix}_${m}`));
          pieces.forEach((keys, v) => define("sprite", names[v], [{ w: size, h: size }, (c: Canvas) => keys.forEach((k, i) => { if (k !== null) c.px(i % size, Math.floor(i / size), k); })]));
          if (V > 1) (env.group as (n: string, m: string[]) => void)(`${prefix}_${m}`, names);
        }
      } catch (e) { throw wrap(e).within("corners", loc); }
    };
    // sides(prefix, { size, variants }, (x, y, open, dist, v, mask) => key): 16 open-side tiles (bits 1 N, 2 E, 4 S, 8 W), `prefix_<mask>`
    env.sides = (prefix: unknown, opts: unknown, fn: unknown) => {
      const loc = this.callerLoc();
      try {
        if (typeof prefix !== "string" || !isPlainObject(opts) || typeof fn !== "function")
          throw new PxError('sides("wall", { size: 16, variants?: 3 }, (x, y, open, dist, v, mask) => key or null): open { n, e, s, w }, dist { n, e, s, w, edge }');
        checkKeys("sides", opts, ["size", "variants"]);
        const { size: S, variants: V = 1 } = opts as { size?: number; variants?: number };
        if (!(Number.isInteger(S) && S! > 0) || !(Number.isInteger(V) && V >= 1))
          throw new PxError(`sides: size is the tile's px and variants how many of each piece, whole numbers, got ${JSON.stringify([S, V])}`);
        const size = S!;
        for (let m = 0; m < 16; m++) {
          const open = { n: !!(m & 1), e: !!(m & 2), s: !!(m & 4), w: !!(m & 8) };
          const pieces = Array.from({ length: V }, (_, v) => {
            const keys: (string | null)[] = [];
            for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
              const dn = open.n ? y : Infinity, de = open.e ? size - 1 - x : Infinity, ds = open.s ? size - 1 - y : Infinity, dw = open.w ? x : Infinity;
              const dist = { n: dn, e: de, s: ds, w: dw, edge: Math.min(dn, de, ds, dw) };
              keys.push(((fn as (x: number, y: number, open: { n: boolean; e: boolean; s: boolean; w: boolean }, dist: { n: number; e: number; s: number; w: number; edge: number }, v: number, mask: number) => unknown)(x, y, open, dist, v, m) ?? null) as string | null);
            }
            return keys;
          });
          if (pieces.every((k) => k.every((c) => c === null))) continue;
          const names = pieces.map((_, v) => (V > 1 ? `${prefix}_${m}_${v}` : `${prefix}_${m}`));
          pieces.forEach((keys, v) => define("sprite", names[v], [{ w: size, h: size }, (c: Canvas) => keys.forEach((k, i) => { if (k !== null) c.px(i % size, Math.floor(i / size), k); })]));
          if (V > 1) (env.group as (n: string, m: string[]) => void)(`${prefix}_${m}`, names);
        }
      } catch (e) { throw wrap(e).within("sides", loc); }
    };
    env.directions = (name: unknown, n: unknown, opts: Record<string, unknown> = {}) => {
      const loc = this.callerLoc();
      try {
        if (typeof name !== "string" || !Number.isInteger(n) || (n as number) < 1 || (n as number) > 360)
          throw new PxError('directions("ship", 16, { from: "_ship_body", outline: "k", symmetric: true })');
        checkKeys("directions", opts, ["from", "outline", "outline8", "symmetric", "rotate", "draw", "pivot"]);
        const { from, symmetric, rotate, draw = {}, pivot, outline, outline8 } = opts as {
          from?: string; symmetric?: boolean; rotate?: string; draw?: Record<string, string>; pivot?: unknown; outline?: string; outline8?: string };
        if (typeof from !== "string") throw new PxError("directions needs { from: sprite } (the pose at 0 degrees, pointing up, best without its outline)");
        const line = { ...(outline ? { outline } : {}), ...(outline8 ? { outline8 } : {}) };
        // One finished sprite per angle within a quarter turn; every direction is a quarter turn of one.
        const part = (r: number) => `_${name}@${r}`, made = new Set<number>();
        const want = [...Array(n as number).keys()].map((i) => (i * 360) / (n as number));
        const rests = [...new Set(want.map((a) => +(a % 90).toFixed(6)))].sort((a, b) => a - b);
        const hand = (r: number) => draw[String(r)];
        const make = (r: number) => {
          if (made.has(r)) return;
          made.add(r);
          // A hand-drawn pose wins; a symmetric sprite mirrors 90 - r across the diagonal (exact);
          // otherwise rotate the source and outline the result.
          if (hand(r)) define("sprite", part(r), [{ base: hand(r) }]);
          else if (symmetric && r > 45 && (rests.includes(+(90 - r).toFixed(6)) || hand(+(90 - r).toFixed(6)))) {
            make(+(90 - r).toFixed(6));
            define("sprite", part(r), [{ base: part(+(90 - r).toFixed(6)), flip: "x", rot: 90 }]);
          } else define("sprite", part(r), [{ base: from, ...(r ? { angle: r } : {}), ...(rotate ? { rotate } : {}), ...line }]);
        };
        rests.forEach(make);
        want.forEach((a, i) => {
          const r = +(a % 90).toFixed(6), q = Math.round((a - r) / 90) % 4;
          define("sprite", `${name}_${i}`, [{ base: part(r), ...(q ? { rot: q * 90 } : {}), ...(pivot ? { pivot } : {}) }]);
        });
        (env.group as (n: string, m: string[]) => void)(name, want.map((_, i) => `${name}_${i}`));
      } catch (e) { throw wrap(e).within("directions", loc); }
    };
    // turnaround(name, thing, { view, ppm, n, headings, part, ... }): a thing in 3D seen from N headings,
    // a sprite (or anim) each, named by the compass, the east mirrored from the west where it can be (turnaround.ts)
    env.turnaround = (given: unknown, thing: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (typeof given !== "string" || !given || !isPlainObject(opts)) throw new PxError('turnaround("house", make3d.house(), { view: "iso", n: 8, ppm: 16 })');
        const name = this.qualify(given);
        checkKeys("turnaround", opts, ["view", "ppm", "n", "headings", "part", "mats", "light", "as", "size", "spacing", "surface", "draw", "frames", "fps", "mirror", "pad", "pivot", "sockets", "genre", "category"]);
        const o = opts as { view?: unknown; ppm?: number; n?: number; headings?: unknown; part?: string; mats?: unknown; light?: unknown; as?: string; size?: number; spacing?: number; surface?: unknown; draw?: unknown; frames?: number; fps?: number; mirror?: unknown; pad?: number; pivot?: unknown; sockets?: unknown; genre?: string; category?: string };
        if (!(o.pivot === undefined || o.pivot === "foot" || o.pivot === "front")) throw new PxError(`turnaround: pivot "foot" puts each sprite's pivot on its drawn foot, "front" on its ground footprint's front edge; without it, the thing's origin. Got ${JSON.stringify(o.pivot)}`);
        if (!(o.draw === undefined || typeof o.draw === "function")) throw new PxError(`turnaround: draw is (c, v) => { ... }, drawing by hand over each heading (v.screen(p), v.depth(p) of a point in m), got ${JSON.stringify(o.draw)}`);
        if (!(o.surface === undefined || isPlainObject(o.surface))) throw new PxError(`turnaround: surface is more of surface()'s options ({ soft, outline, rim, ao, shadows }), got ${JSON.stringify(o.surface)}`);
        if (o.sockets !== undefined && typeof o.sockets !== "boolean" && !isPlainObject(o.sockets))
          throw new PxError(`turnaround: sockets is true (carry the builder's 3D sockets) or { name: [x, y, z], ... } (m, projected to each heading), got ${JSON.stringify(o.sockets)}`);
        const { frames, fps = 8, ppm = 16, pad = 2, mirror = "auto", view = "iso" } = o;
        if (!(frames === undefined || (Number.isInteger(frames) && frames >= 1)) || !(fps > 0) || !(ppm > 0) || !(Number.isInteger(pad) && pad >= 0) || ![true, false, "auto"].includes(mirror as boolean))
          throw new PxError(`turnaround: frames (an anim's, when the thing moves on the clock), fps above 0, ppm above 0, pad (px, whole), mirror true, false or "auto", got ${JSON.stringify({ frames, fps, ppm, pad, mirror })}`);
        const persp = !!view && typeof view === "object" && "horizon" in view, kind = typeof view === "string" ? view : (view as { kind?: string })?.kind;
        // what is turned: a field or a built thing, or a world's part standing at the origin; a builder's
        // made without a ppm, made at this one (its texture in screen px; through a camera, draw3d's)
        let b: Partial<Built> | undefined, only: string[] | undefined, at0 = [0, 0, 0];
        if (thing instanceof World) {
          if (typeof o.part !== "string" || !thing.spec.parts[o.part]) throw new PxError(`turnaround: a world's part is { part: "name" } (it has: ${thing.names.join(", ")}), got ${JSON.stringify(o.part)}`);
          const p = thing.place(o.part);
          b = thing.built(o.part, persp ? undefined : ppm); only = [o.part]; at0 = [-p[0], -p[1], -p[2]];
        } else {
          if (!persp) thing = atPpm(thing, ppm) ?? thing;
          b = thing instanceof Sdf ? { field: thing } : (thing as Built);
        }
        const field = b?.field;
        if (!(field instanceof Sdf)) throw new PxError("turnaround: a field (sdf.*), a built thing (make3d.house(...)) or a world with { part }: something solid");
        if (persp && o.draw) throw new PxError("turnaround: draw (by hand over each heading) is for an orthographic view (\"side\", \"top\", \"iso\" or { kind, pitch })");
        if (persp && o.pivot) throw new PxError("turnaround: pivot \"foot\" is for an orthographic view (\"side\", \"top\", \"iso\" or { kind, pitch }): through a camera, where it stands is where it looks");
        const H = headingsOf(o.n ?? 8, o.headings, !persp && kind === "iso"), clocks = clocksOf(frames, fps);
        const T = turnViews(view, ppm, field, H.map((h) => h.deg), clocks, pad);
        const sockEntries: [string, V3][] = [];
        if (o.sockets === true) {
          for (const [k, v] of Object.entries(b.sockets ?? {})) sockEntries.push([k, v]);
        } else if (isPlainObject(o.sockets)) {
          for (const [k, v] of Object.entries(o.sockets)) {
            if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
              throw new PxError(`turnaround: socket '${k}' must be a 3D point [x, y, z] in meters, got ${JSON.stringify(v)}`);
            sockEntries.push([k, v as V3]);
          }
        }
        // mirrored (the east from the west, as the traveler's) where the thing is its own mirror and its light
        // comes from the picture's middle (above, in front, behind): what a flip keeps
        const L = o.light ?? this.look3d?.light, y0 = persp ? (view as View).yaw ?? 0 : (view as { yaw?: number })?.yaw ?? (kind === "iso" ? 45 : 0);
        const level = Array.isArray(L) && Math.abs(L[0] * Math.cos((y0 * Math.PI) / 180) - L[1] * Math.sin((y0 * Math.PI) / 180)) < 0.05 * Math.hypot(...(L as number[]));
        const sym = mirror === true || (mirror === "auto" && !o.draw && level && !Object.keys(b.details ?? {}).length && Object.values(b.decals ?? {}).every((d) => Math.abs(d.point[0]) < 0.01 && !hasHeadingViews(d.views) && !d.snap) && sockEntries.every(([, q]) => Math.abs(q[0]) < 0.01) && mirrorSymmetric(field, clocks));
        const kindA = frames ? "anim" : "sprite", names = H.map((h) => `${name}_${h.name}`);
        // its height over the ground it stands on (its origin's), for pxl check and describe
        const top = topOf(field) + at0[2], height = Number.isFinite(top) && top > 0 ? { height: Math.round(top * 100) / 100 } : {};
        const twin = H.map((h) => (sym && h.deg > 0 && h.deg < 180 ? H.findIndex((g) => Math.abs(g.deg - (360 - h.deg)) < 1e-9) : -1));
        const genre = o.genre !== undefined ? { genre: o.genre, ...(o.category !== undefined ? { category: o.category } : {}) } : {}, contact: number[][][] = [];
        // its footprint, a box of each frame an engine reads: where it meets the ground (its origin's), as
        // this heading sees it (orthographic views; through a perspective() camera, none)
        const footprint = (c: Canvas, k: number, screen: (p: number[]) => number[]) => {
          const pts = (contact[k] ??= contactOf(field, clocks[k] ?? clocks[0], ppm, -at0[2]));
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          // (each point the middle of a cell a px across: its corners)
          const e = 0.5 / ppm;
          for (const q of pts) for (const d of [[-e, -e], [e, -e], [-e, e], [e, e]]) {
            const [x, y] = screen([q[0] + d[0], q[1] + d[1], q[2]]);
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
          // (the pixels whose middles it covers: its edges rounded; seen level, a line 0 px tall)
          const [l, t, r, b] = [x0, y0, x1, y1].map(Math.round);
          if (pts.length) c.setBox("footprint", l, t, r - l, b - t);
        };
        // its drawn foot, the frame's data (and its pivot by pivot: "foot"): the lowest row drawn over where it meets
        // the ground (the footprint's columns; none: the origin's), at the origin's x. At pitch 10 a trunk's near
        // side reaches 6-8 px under the origin: stamped by the origin on a bed's row, it went into the paving under it
        const foot = (c: Canvas) => {
          const img = c.img, fp = img.boxes?.footprint?.[0], px = Math.floor(T.pivot[0]);
          const [a, b] = fp ? [Math.max(0, fp[0]), Math.min(img.w - 1, fp[0] + fp[2])] : [px - 1, px];
          if (o.pivot === "front" && fp) {
            const fy = fp[1] + fp[3];
            c.setData({ foot: [T.pivot[0], fy], front: [T.pivot[0], fy] });
            img.pivot = [T.pivot[0], fy];
            return;
          }
          for (let y = img.h - 1; y >= 0; y--) for (let x = a; x <= b; x++) if (img.data[y * img.w + x] !== TRANSPARENT) {
            c.setData({ foot: [T.pivot[0], y], ...(o.pivot === "front" ? { front: [T.pivot[0], y] } : {}) });
            if (o.pivot) img.pivot = [T.pivot[0], y];
            return;
          }
        };
        H.forEach((_, i) => {
          if (twin[i] >= 0) return;
          const v = T.views[i], light = Array.isArray(L) ? turnLight(L as number[], v.turn) : L;
          const draw = { view: v.view, at: [v.at[0] + at0[0], v.at[1] + at0[1], v.at[2] + at0[2]], ...(persp ? {} : { ppm }), ...(o.mats !== undefined ? { mats: o.mats } : {}), ...(light !== undefined ? { light } : {}),
            ...(o.as !== undefined ? { as: o.as } : {}), ...(o.size !== undefined ? { size: o.size } : {}), ...(o.spacing !== undefined ? { spacing: o.spacing } : {}), ...(o.surface !== undefined ? { surface: o.surface } : {}), ...(only ? { only } : {}) };
          // drawn by hand over it, a point p (m, the thing's) landing at v.screen(p), nearer us the more v.depth(p)
          const pr = persp ? undefined : projection(v.view as never, ppm, undefined, undefined, "turnaround"), org = (v.view as { origin: number[] }).origin;
          const lay = (p: number[], q: number[]) => (p[0] + at0[0]) * q[0] + (p[1] + at0[1]) * q[1] + (p[2] + at0[2]) * q[2];
          const screen = pr && ((p: number[]) => [org[0] + lay(p, pr.a), org[1] + lay(p, pr.b)]);
          const perspScreen = persp ? (() => { const P = perspective(v.view as View); return (p: number[]) => P.ground(p[0] + v.at[0] + at0[0], p[1] + v.at[1] + at0[1], p[2] + v.at[2] + at0[2]); })() : undefined;
          const sockProj = screen ?? perspScreen;
          const hand = pr && o.draw ? { heading: H[i].name, screen, depth: (p: number[]) => -lay(p, pr.D) } : undefined;
          define(kindA, names[i], [{ w: T.w, h: T.h, ...(o.pivot ? {} : { pivot: T.pivot }), ...height, ...genre, ...(frames ? { frames, fps } : {}) }, (c: Canvas) => {
            const gt = this.genreTones(o.genre);
            c.draw3d(thing, ("tones" in gt ? { ...draw, surface: { ...gt, ...(o.surface as object) } } : draw) as never);
            if (hand) (o.draw as (c: Canvas, v: unknown) => void)(c, hand);
            if (sockProj && sockEntries.length) for (const [sk, pt] of sockEntries) { const [sx, sy] = sockProj(pt); c.setSocket(sk, Math.round(sx), Math.round(sy)); }
            if (screen) { footprint(c, c.frame, screen); foot(c); }
          }]);
        });
        // (a mirror's foot mirrored with it: the flip carries the data as it is; by pivot: "foot", its pivot is its twin's, flipped)
        const mirrorFoot = (c: Canvas) => { const f = c.img.info?.foot as number[] | undefined; if (f) c.setData({ foot: [c.img.w - f[0], f[1]] }); };
        H.forEach((_, i) => { if (twin[i] >= 0) define(kindA, names[i], [{ base: names[twin[i]], flip: "x", ...(o.pivot ? {} : { pivot: T.pivot }), ...genre }, mirrorFoot]); });
        for (const n of names) this.assets.get(n)!.grounded = true;
        (env.group as (n: string, m: string[]) => void)(name, names);
        this.turnarounds.set(name, { heads: H, loc });
        return { names, headings: H.map((h) => h.name), w: T.w, h: T.h, pivot: T.pivot, mirrored: names.filter((_, i) => twin[i] >= 0) };
      } catch (e) { throw wrap(e).within("turnaround", loc); }
    };
    // views(name, { s: grid, sw: grid, ... }, { anchor, like }): hand-drawn views of a thing (a head), a
    // sprite each pivoted on its anchor, the views not drawn the mirrors of those across; a group to
    // stamp by heading (rig3d.ts); pxl check holds their rows together
    env.views = (given: unknown, grids: unknown, opts: unknown = {}) => {
      const [loc, top] = this.callerLocs();
      try {
        const model = grids instanceof Sdf ? grids : undefined;
        if (typeof given !== "string" || !given || !(model || isPlainObject(grids)) || !isPlainObject(opts)) throw new PxError('views("_head", { s: grid, sw: grid, w: grid, nw: grid, n: grid } or a field (the head modeled), { anchor: [x, y] (or { s: [x, y], ... }), like: "_other_head" })');
        const name = this.qualify(given);
        const BAKE = ["n", "pitch", "light", "mats", "surface", "ink", "jaw", "jowl", "crown", "retouch", "on"];
        checkKeys("views", opts, ["anchor", "like", "chin", "swap", "outline", "outline8", "inline", "selout", ...(model ? BAKE : [])]);
        type RetouchEntry = string | { grid: string; on?: string | string[] | false };
        const { anchor, like, chin, n: nv, pitch, light, mats, surface: sopts, ink, jaw, jowl, crown, retouch, on: retouchOn, ...so } = opts as { anchor?: unknown; like?: unknown; chin?: unknown; n?: number; pitch?: number; light?: number[]; mats?: Record<string, unknown>; surface?: Record<string, unknown>; ink?: string; jaw?: string[]; jowl?: number; crown?: number; retouch?: Record<string, RetouchEntry> | false; on?: string | string[] };
        // a head modeled (a field in its own frame: x its right, y ahead, z up, px, its middle where it is
        // stamped), drawn once per view as rig3d draws a figure (surface(), the line all round it, `jaw`'s
        // line under the skin), then each view's `retouch` painted over it by hand ("." keeps the render's
        // pixel, "_" erases one), its `anchor` pixel on the head's middle
        let baked: Record<string, (c: Canvas) => void> | undefined, R = 0;
        if (model) {
          const checkPartFilter = (v: unknown, what: string): string[] | undefined => {
            if (v === undefined || v === false) return undefined;
            if (typeof v === "string" && v) return [v];
            if (Array.isArray(v) && v.length && v.every((s) => typeof s === "string" && s)) return v;
            throw new PxError(`views: ${what} is a part name or list of part names (e.g. "skull" or ["skull", "face"]), got ${JSON.stringify(v)}`);
          };
          const topOn = checkPartFilter(retouchOn, "on");
          if (nv !== undefined && nv !== 8 && nv !== 16) throw new PxError(`views: n is 8 or 16, the directions it is drawn for, got ${JSON.stringify(nv)}`);
          if (sopts !== undefined) { if (!isPlainObject(sopts)) throw new PxError("views: surface is surface()'s options ({ soft, clean, ... })"); checkKeys("views surface", sopts, SURFACE_OPTS.filter((k) => !["view", "ppm", "at", "part"].includes(k))); }
          if (jaw !== undefined && !(Array.isArray(jaw) && jaw.length === 2 && jaw.every((k) => typeof k === "string" && k))) throw new PxError(`views: jaw is [key, the skin's ramp]: the line of key under the skin, where the line round it is under the face, got ${JSON.stringify(jaw)}`);
          if (jowl !== undefined && !(Number.isInteger(jowl) && jowl > 0 && jaw && ink !== undefined)) throw new PxError(`views: jowl is the px the cheek closes into the chin, turned 45 to 90 degrees (2: the hand heads'), with ink and jaw (where the skin is), got ${JSON.stringify(jowl)}`);
          if (crown !== undefined && !(Number.isInteger(crown) && crown > 0 && jaw)) throw new PxError(`views: crown is the px of the bald crown's shine, a dash under its top (3: the crew's bald head), with jaw (the skin's ramp), got ${JSON.stringify(crown)}`);
          const retouchMap = new Map<string, { grid: string; on?: string[] }>();
          if (retouch !== undefined && retouch !== false) {
            if (!isPlainObject(retouch)) throw new PxError('views: retouch is false or { s: grid | { grid, on? }, ... }: per view, pixels painted over the render ("." keeps it, "_" erases)');
            for (const [d, entry] of Object.entries(retouch)) {
              if (!COMPASS.includes(d)) throw new PxError(`views: retouch view '${d}' is not a compass direction`);
              if (typeof entry === "string") retouchMap.set(d, { grid: entry, on: topOn });
              else if (isPlainObject(entry) && typeof entry.grid === "string") {
                checkKeys(`views retouch '${d}'`, entry, ["grid", "on"]);
                const von = entry.on === false ? undefined : entry.on !== undefined ? checkPartFilter(entry.on, `retouch '${d}' on`) : topOn;
                retouchMap.set(d, { grid: entry.grid, on: von });
              } else throw new PxError(`views: retouch '${d}' is a grid string or { grid, on? }, got ${JSON.stringify(entry)}`);
            }
          }
          const sp = Math.sin(((pitch ?? 20) * Math.PI) / 180), cp = Math.cos(((pitch ?? 20) * Math.PI) / 180), { lo, hi, mats: names } = compile(model);
          // one size for every view: the farthest the head reaches from its middle, turned any way, and a pixel of line round it
          R = Math.ceil(Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => Math.hypot(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1]) * sp + Math.abs(i & 4 ? hi[2] : lo[2]) * cp), ...[lo[0], hi[0], lo[1], hi[1]].map(Math.abs))) + 2;
          // its materials: the look's, those it names that are ramps of keys ("JjhH"), what is given
          const look = (this.look3d?.mats ?? {}) as Record<string, unknown>, M = { ...look, ...Object.fromEntries(names.filter((m) => m && !(m in look)).map((m) => [m, m])), ...mats };
          // palette keys declared with `emit > 0` in `mats` also emit when hand-painted via `retouch` (and non-emitting keys clear emit)
          const emitKey = new Map<string, number>();
          for (const v of Object.values(M)) {
            if (isPlainObject(v) && typeof v.ramp === "string" && typeof v.emit === "number" && v.emit > 0) {
              const e = Math.min(255, Math.round(v.emit * 255));
              for (const ch of v.ramp) emitKey.set(ch, Math.max(emitKey.get(ch) ?? 0, e));
            }
          }
          const L = light ?? this.look3d?.light ?? [0, -0.6, 0.75], line = ink !== undefined ? { outline: false, rim: false, inner: ink } : { outline: true, inner: true };
          const bake = (d: string) => (c: Canvas) => {
            c.surface(model.rotate(-COMPASS.indexOf(d) * 22.5, "z"), { view: { kind: "side", pitch: pitch ?? 20 }, ppm: 1, at: [R + 0.5, R + 0.5], mats: M, light: L, ...line, shadows: false, ao: 0, ...sopts } as never);
            const { w: W, h: Hh, data } = c.img, on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < Hh && (data[y * W + x] & 255) >= 128;
            if (ink !== undefined) {
              const skin = new Set([...(jaw?.[1] ?? "")].map((k) => c.color(k))), out: [number, number, string][] = [];
              for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (!on(x, y) && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) out.push([x, y, jaw && on(x, y - 1) && skin.has(data[(y - 1) * W + x]) ? jaw[0] : ink]);
              for (const [x, y, k] of out) c.px(x - c.ox, y - c.oy, k);
            }
            // `jowl`: turned 45 to 90 degrees from the front, the cheek closed into the chin n px deep (the round
            // skull leaves a jowl under the ear): the chin 3 px wide (2 in profile), the jaw's line up from its
            // back, the skin behind that the darkest (the neck in shadow), the chin's row behind it cleared (the
            // line under hair kept) and the line under it
            const ci = COMPASS.indexOf(d), turn = Math.abs(ci - 8) * 22.5;
            if (jowl && jaw && turn >= 45 && turn <= 90) {
              const skin = new Set([...jaw[1]].map((k) => c.color(k))), J = c.color(jaw[0]), dark = c.color(jaw[1][0]), K = c.color(ink);
              const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < Hh ? data[y * W + x] : TRANSPARENT);
              let yb = Hh - 1;
              while (yb > 0 && !data.subarray(yb * W, yb * W + W).some((p) => skin.has(p))) yb--;
              const row = [...Array(W).keys()].filter((x) => skin.has(at(x, yb))), s = ci > 8 ? 1 : -1, xj = (s > 0 ? row[0] : row.at(-1)!) + s * (turn < 60 ? 3 : 2);
              for (let y = yb - jowl + 1; row.length && y <= yb + 1; y++) for (let x = xj; x >= 0 && x < W; x += s) {
                const p = at(x, y), up = at(x, y - 1), set = (k: typeof J) => c.plot(x - c.ox, y - c.oy, k);
                if (x === xj && y <= yb) { if (p !== TRANSPARENT) set(J); }
                else if (y < yb) { if (skin.has(p)) set(dark); }
                else if (y === yb ? skin.has(p) || p === J : p === J) set(y === yb && up !== TRANSPARENT && up !== J && !skin.has(up) ? K : TRANSPARENT);
              }
            }
            // `crown`: a bald crown's shine. The render lights the dome as a blob of the skin's lightest as wide as
            // the light falls; of it only a dash n px long on its second row (a pixel under its top) is kept,
            // centred on the blob there, the rest a step down the skin's ramp, and on its rows under the dash the
            // skin at each end of the row a step down again (the dome's sides turning from the light)
            if (crown && jaw) {
              const ramp = [...jaw[1]].map((k) => c.color(k)), top = ramp.at(-1)!, blob: number[] = [], seen = new Set<number>(), todo = [data.indexOf(top)];
              while (todo.length) { const i = todo.pop()!; if (i < 0 || i >= data.length || seen.has(i) || data[i] !== top) continue; seen.add(i); blob.push(i); todo.push(i - W, i + W, ...(i % W ? [i - 1] : []), ...((i + 1) % W ? [i + 1] : [])); }
              const row = (y: number) => blob.filter((i) => Math.floor(i / W) === y).map((i) => i % W), y1 = Math.floor(Math.min(...blob) / W) + 1, dash = row(y1);
              const x0 = Math.round((Math.min(...dash) + Math.max(...dash)) / 2 - (crown - 1) / 2), set = (x: number, y: number, k: typeof top) => c.plot(x - c.ox, y - c.oy, k);
              for (const i of blob) if (Math.floor(i / W) !== y1 || i % W < x0 || i % W >= x0 + crown) set(i % W, Math.floor(i / W), ramp.at(-2)!);
              for (let y = y1 + 1, xs = row(y); xs.length; xs = row(++y)) for (const s of [-1, 1]) {
                let x = s < 0 ? Math.min(...xs) : Math.max(...xs);
                while (x + s >= 0 && x + s < W && ramp.includes(data[y * W + x + s])) x += s;
                const k = ramp.indexOf(data[y * W + x]);
                if (k > 0) set(x, y, ramp[k - 1]!);
              }
            }
            const rv = retouchMap.get(d);
            if (!rv) return;
            const g = rv.grid, partFilter = rv.on;
            const a = isPlainObject(anchor) ? anchor[d] : anchor;
            if (!(Array.isArray(a) && a.length === 2 && a.every(Number.isInteger))) throw new PxError(`views: retouch '${d}' needs its anchor, the pixel [col, row] of its grid on the head's middle`);
            const inkCol = ink !== undefined ? c.color(ink) : null, jawCol = jaw ? c.color(jaw[0]) : null;
            const before = inkCol !== null ? data.slice() : undefined;
            const parts = c.img.parts;
            const touchedPx: [number, number][] = [];
            gridRows(g).forEach((row, y) => [...row].forEach((k, x) => {
              if (k === ".") return;
              const px = R + x - a[0], py = R + y - a[1], ix = px + c.ox, iy = py + c.oy;
              if (partFilter) {
                const pid = parts && ix >= 0 && iy >= 0 && ix < W && iy < Hh ? parts.ids[iy * W + ix] : -1;
                const pname = pid >= 0 ? parts!.names[pid] : "";
                if (!partFilter.some((f) => pname === f || pname.startsWith(f + "."))) return;
              }
              if (k === "_") {
                c.plot(px, py, TRANSPARENT);
                if (c.img.emit && ix >= 0 && iy >= 0 && ix < W && iy < Hh) c.img.emit[iy * W + ix] = 0;
              } else {
                c.px(px, py, k);
                if (ix >= 0 && iy >= 0 && ix < W && iy < Hh) {
                  const ev = emitKey.get(k);
                  if (ev) (c.img.emit ??= new Uint8Array(W * Hh))[iy * W + ix] = ev;
                  else if (c.img.emit) c.img.emit[iy * W + ix] = 0;
                }
                if (before) touchedPx.push([ix, iy]);
              }
            }));
            // Detect outer silhouette outline pixels overwritten with a non-ink/non-jaw fill color (surfaced by `pxl check --edges` / `pxl shot`)
            if (before && inkCol !== null) {
              const gaps: [number, number][] = [];
              for (const [x, y] of touchedPx) {
                if (x < 0 || y < 0 || x >= W || y >= Hh) continue;
                const col = data[y * W + x], prev = before[y * W + x];
                if (col === inkCol || col === jawCol || (prev !== inkCol && prev !== TRANSPARENT)) continue;
                if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) gaps.push([x, y]);
              }
              if (gaps.length) c.img.retouchGaps = gaps;
            }
          };
          // the west drawn and the east its mirror where the light comes from the middle (as rig3d's), else every one
          const all = COMPASS.filter((_, i) => nv === 16 || i % 2 === 0), level = Math.abs(L[0]) < 0.05 * Math.hypot(...L);
          baked = Object.fromEntries(all.filter((d) => !level || d === "n" || COMPASS.indexOf(d) >= 8).map((d) => [d, bake(d)]));
        }
        const G = (baked ?? grids) as Record<string, unknown>;
        if (chin !== undefined && !(Number.isInteger(chin) && (chin as number) >= 0)) throw new PxError(`views: chin is the row of the chin in every view's grid (0 its top row), for a set whose lowest rows aren't the chin (a beard, a braid), got ${JSON.stringify(chin)}`);
        const drawn = Object.keys(G), bad = drawn.filter((d) => !COMPASS.includes(d));
        if (!drawn.length || bad.length) throw new PxError(`views: the views are named by the compass (${COMPASS.join(", ")}), got ${JSON.stringify(bad.length ? bad : drawn)}`);
        if (like !== undefined && typeof like !== "string") throw new PxError(`views: like names another views() set whose rows these keep to, got ${JSON.stringify(like)}`);
        // a pixel [col, row] lands on the anchor (its middle, so a mirror keeps it there); "center", "bottom"
        const pivotOf = (d: string) => {
          const a = isPlainObject(anchor) ? anchor[d] : anchor;
          if (a === undefined || a === "center" || a === "bottom") return a === undefined ? {} : { pivot: a };
          if (Array.isArray(a) && a.length === 2 && a.every(Number.isInteger)) return { pivot: [a[0] + 0.5, a[1] + 0.5] };
          throw new PxError(`views: an anchor is the pixel [col, row] of the view that lands where it is stamped, "center" or "bottom" (one for all, or { ${d}: [col, row], ... }), got ${JSON.stringify(a)}`);
        };
        for (const d of drawn) {
          if (baked) { define("sprite", `${name}_${d}`, [{ ...so, w: 2 * R + 1, h: 2 * R + 1, pivot: [R + 0.5, R + 0.5] }, baked[d]], loc, top); continue; }
          const g = G[d], rows = Array.isArray(g) && g.every((r) => typeof r === "string" && !r.includes("\n"));
          // rows padded to one width, a grid string, or items (a grid and runs())
          const items = typeof g === "string" ? [g] : rows ? [(g as string[]).map((r) => r.padEnd(Math.max(...(g as string[]).map((q) => q.length)), ".")).join("\n")] : Array.isArray(g) ? g : undefined;
          if (!items) throw new PxError(`views: view '${d}' is a grid (a string, or its rows), or items ([grid, runs(...)]), got ${JSON.stringify(g)?.slice(0, 60)}`);
          define("sprite", `${name}_${d}`, [{ ...so, ...pivotOf(d) }, ...items], loc, top);
        }
        const names: string[] = [];
        for (const [i, d] of COMPASS.entries()) {
          const twin = COMPASS[(16 - i) % 16];
          if (!drawn.includes(d) && !drawn.includes(twin)) continue;
          if (!drawn.includes(d)) define("sprite", `${name}_${d}`, [{ base: `${name}_${twin}`, flip: "x" }], loc, top);
          names.push(`${name}_${d}`);
        }
        addGroup(name, names, loc, top);
        // the chin from each view's anchor (its pixel's row)
        const chins = chin === undefined ? undefined : Object.fromEntries(drawn.map((d) => {
          const a = isPlainObject(anchor) ? anchor[d] : anchor;
          if (!Array.isArray(a)) throw new PxError("views: chin needs the anchors as pixels [col, row] (the rows are counted from them)");
          return [`${name}_${d}`, (chin as number) - (a[1] as number)];
        }));
        this.views.set(name, { drawn: drawn.map((d) => `${name}_${d}`), like: typeof like === "string" ? this.qualify(like) : undefined, ...(chins ? { chin: chins } : {}), ...(model ? { baked: true } : {}), loc, top, included: this.depth > 0 });
        return names;
      } catch (e) { throw wrap(e).within("views", loc); }
    };
    // rig3d(name, { body, moves, n, parts, head, blocks, ... }): a figure on the 3D layer, its moves in
    // every direction asked, drawn by surface(); its flat blocks to judge a move (rig3d.ts)
    const rig3dFn = (given: unknown, opts: unknown) => {
      const [loc, top] = this.callerLocs(), rigIncluded = this.depth > 0, rigNs = this.ns;
      try {
        if (typeof given !== "string" || !given || !isPlainObject(opts)) throw new PxError('rig3d("tr", { body: { h: 34, heads: 3 }, moves: { walk: { frames: 8, ms: 110, pose: (i, heading) => ({ feet, lift, hands }) } }, n: 8, blocks: true })');
        const name = this.qualify(given);
        checkKeys("rig3d", opts, ["body", "moves", "n", "headings", "pitch", "w", "h", "pivot", "parts", "mats", "light", "outline", "inner", "ink", "surface", "head", "over", "chin", "blocks", "mirror", "draw", "genre", "category", "soles"]);
        const o = opts as { body?: Record<string, unknown>; moves?: unknown; n?: number; headings?: unknown; pitch?: number; w?: number; h?: number; pivot?: number[]; parts?: unknown; mats?: Record<string, unknown>; light?: number[]; outline?: unknown; inner?: unknown; ink?: unknown; surface?: Record<string, unknown>; head?: unknown; over?: string[] | "depth" | { parts: string[]; mode?: "part" | "pixel" }; chin?: unknown; blocks?: unknown; mirror?: unknown; draw?: unknown; genre?: string; category?: string; soles?: unknown };
        if (o.surface !== undefined) { if (!isPlainObject(o.surface)) throw new PxError("rig3d: surface is surface()'s options for the painted figure ({ soft, shadows, ao, rim, ... })"); checkKeys("rig3d surface", o.surface, SURFACE_OPTS.filter((k) => !["view", "ppm", "at", "part"].includes(k))); }
        if (o.chin !== undefined && typeof o.chin !== "string" && !(Array.isArray(o.chin) && o.chin.length === 2 && o.chin.every((k) => typeof k === "string" && k) && !o.head))
          throw new PxError(`rig3d: chin is a key (the line under the head), or with a head modeled [key, the skin's ramp] (the line under the jaw only), got ${JSON.stringify(o.chin)}`);
        if (o.ink !== undefined && typeof o.ink !== "string") throw new PxError(`rig3d: ink is a key: the line round the figure outside and round each part on the one behind (instead of surface()'s outline on the shadow side), got ${JSON.stringify(o.ink)}`);
        const B: Body = bodyOf(o.body ?? {}), H = headingsOf(o.n ?? 8, o.headings, false), pitch = o.pitch ?? 20;
        if (!(pitch >= 0 && pitch <= 90)) throw new PxError(`rig3d: pitch is degrees down, 0 to 90 (20: a field sprite's), got ${JSON.stringify(pitch)}`);
        if (![true, false, undefined].includes(o.soles as boolean)) throw new PxError(`rig3d: soles is true (each heading's feet moved along the view's depth so the soles end on the row they do facing us) or false, got ${JSON.stringify(o.soles)}`);
        let prefix = o.blocks === true ? "bk" : o.blocks === false || o.blocks === undefined ? undefined : o.blocks;
        if (prefix !== undefined && (typeof prefix !== "string" || !prefix)) throw new PxError(`rig3d: blocks is true (bk_<move>_<dir>) or a prefix for their names, got ${JSON.stringify(o.blocks)}`);
        if (prefix !== undefined) prefix = this.qualify(prefix);
        if (o.parts !== undefined && typeof o.parts !== "function") throw new PxError("rig3d: parts is (j, pose) => ({ name: piece or [pieces] }): j.limb(a, b, r0, r1, paint), j.ball(c, r, paint) or fields");
        if (!o.parts && prefix === undefined) throw new PxError("rig3d: give it parts (the figure painted) or blocks (its flat blocks), or both");
        for (const k of ["draw"] as const) if (o[k] !== undefined && typeof o[k] !== "function") throw new PxError(`rig3d: ${k} is (c, j, pose) => { ... }`);
        if (o.head !== undefined && typeof o.head !== "string" && typeof o.head !== "function") throw new PxError(`rig3d: head names a views() set (or a group of compass-named views) stamped on the head, or is (pose, j) => that name, got ${JSON.stringify(o.head)}`);
        let overSpec: { parts?: string[]; pixel: boolean } | undefined;
        if (o.over !== undefined) {
          if (!o.head) throw new PxError(`rig3d: over names the parts kept over the head where they are nearer than it (["axe", "tail"], "depth", or { parts, mode }), with a head, got ${JSON.stringify(o.over)}`);
          if (o.over === "depth") overSpec = { pixel: true };
          else if (Array.isArray(o.over) && o.over.every((n) => typeof n === "string")) overSpec = { parts: o.over, pixel: false };
          else if (isPlainObject(o.over) && Array.isArray((o.over as { parts?: unknown }).parts) && ((o.over as { parts: unknown[] }).parts).every((n) => typeof n === "string")
            && [undefined, "part", "pixel"].includes((o.over as { mode?: unknown }).mode as string)) {
            checkKeys("rig3d over", o.over, ["parts", "mode"], loc);
            overSpec = { parts: (o.over as { parts: string[] }).parts, pixel: (o.over as { mode?: string }).mode === "pixel" };
          } else throw new PxError(`rig3d: over names the parts kept over the head where they are nearer than it (["axe", "tail"], "depth", or { parts: [...], mode?: "part" | "pixel" }), got ${JSON.stringify(o.over)}`);
        }
        if (!isPlainObject(o.moves) || !Object.keys(o.moves).length) throw new PxError("rig3d: moves is { walk: { frames, ms, pose: (i, heading) => pose, dirs?, headings?, draw?, w?, h?, pivot?, release? }, ... }");
        const rawMoves = Object.entries(o.moves).map(([m, M]) => {
          if (!isPlainObject(M)) throw new PxError(`rig3d: move '${m}' is { frames, ms, pose, dirs?, headings?, draw?, w?, h?, pivot?, release? }`);
          checkKeys(`rig3d move '${m}'`, M, ["frames", "ms", "pose", "dirs", "headings", "draw", "w", "h", "pivot", "release", "root", "poses", "fps"]);
          const { frames, ms = 100, pose, dirs, headings: mHeadings, draw, w: mw, h: mh, pivot: mpv, release } = M as { frames?: number; ms?: number | number[]; pose?: unknown; dirs?: unknown; headings?: unknown; draw?: unknown; w?: number; h?: number; pivot?: number[]; release?: unknown };
          if (!(Number.isInteger(frames) && frames! >= 1) || !(Array.isArray(ms) ? ms.length === frames && ms.every((v) => v > 0) : ms > 0) || typeof pose !== "function" || (draw !== undefined && typeof draw !== "function"))
            throw new PxError(`rig3d: move '${m}' is { frames (a whole number), ms (each frame's, or a list, a number a frame: [60, 40, 60, 80]), pose: (i, heading) => pose, dirs?, headings?, draw?, w?, h?, pivot?, release? }, got ${JSON.stringify(M)}`);
          if (release !== undefined && release !== "auto" && release !== "l" && release !== "r")
            throw new PxError(`rig3d: move '${m}' release must be "auto", "l", or "r", got ${JSON.stringify(release)}`);
          if ((mw !== undefined && !(Number.isInteger(mw) && mw > 0)) || (mh !== undefined && !(Number.isInteger(mh) && mh > 0))
            || (mpv !== undefined && !(Array.isArray(mpv) && mpv.length === 2 && mpv.every(Number.isInteger))))
            throw new PxError(`rig3d: move '${m}' w, h and pivot must be whole numbers, got ${JSON.stringify({ w: mw, h: mh, pivot: mpv })}`);
          if (dirs !== undefined && mHeadings !== undefined) throw new PxError(`rig3d: move '${m}': give either dirs (subset of rig headings) or headings (custom headings), not both`);
          if (dirs !== undefined && !(Array.isArray(dirs) && dirs.every((d) => H.some((h) => h.name === d)))) throw new PxError(`rig3d: move '${m}''s dirs are some of its headings (${H.map((h) => h.name).join(", ")}), got ${JSON.stringify(dirs)}`);
          const heads = mHeadings !== undefined ? headingsOf(8, mHeadings, false) : H.filter((h) => !dirs || (dirs as string[]).includes(h.name));
          return { m, frames: frames!, ms, posed: pose as (i: number, h: number) => Pose, heads, draw: draw as ((c: Canvas, j: Joints, p: Pose) => void) | undefined, w: mw, h: mh, pivot: mpv as [number, number] | undefined, release: release as "auto" | "l" | "r" | undefined };
        });
        // soles: every pose's feet moved by its heading's share (rig3d.ts solesOf), including any per-move custom headings
        const allDegs = [...new Set([...H.map((hd) => hd.deg), ...rawMoves.flatMap((m) => m.heads.map((hd) => hd.deg))])];
        const away = o.soles ? solesOf(B, allDegs, pitch) : undefined;
        const moves = rawMoves.map(({ posed, ...rest }) => ({
          ...rest,
          pose: away ? (i: number, hd: number) => { const q = posed(i, hd); return { ...q, away: (q.away ?? 0) + (away.get(hd) ?? 0) }; } : posed,
        }));
        const SP = Math.sin((pitch * Math.PI) / 180), CP = Math.cos((pitch * Math.PI) / 180);
        // where a point lands on the sprite (its foot point at the pivot) and how near us it is: the joints' escape hatch
        const project = (px: number, py: number) => (q: number[]): [number, number] => [px + q[0], py - q[1] * SP - q[2] * CP], depth = (q: number[]) => q[2] * SP - q[1] * CP;
        const fields = (j: Joints, p: Pose) => [...(prefix !== undefined ? [blocksOf(B, j)] : []), ...(o.parts ? [partsOf((o.parts as (j: Joints, p: Pose) => unknown)(j, p), j).field, sdf.sphere(B.r.head).at(turned(j).head)] : [])];
        // one size for all: given, or lazily computed on first build / size access as every field's box seen at every frame and heading, a pixel round it
        if ((o.w !== undefined && !Number.isInteger(o.w)) || (o.h !== undefined && !Number.isInteger(o.h))
          || (o.pivot !== undefined && !(Array.isArray(o.pivot) && o.pivot.length === 2 && o.pivot.every(Number.isInteger))))
          throw new PxError(`rig3d: w, h and pivot (the pixel the figure's foot point lands on, [x, y]) are whole numbers, got ${JSON.stringify({ w: o.w, h: o.h, pivot: o.pivot })}`);
        type RigSize = { w: number; h: number; pivot: [number, number] };
        let sized: RigSize | undefined = o.w !== undefined && o.h !== undefined && o.pivot !== undefined ? { w: o.w, h: o.h, pivot: o.pivot as [number, number] } : undefined;
        const size = (): RigSize => {
          if (sized) return sized;
          try {
            let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
            const headExt = new Map<string, [number, number, number, number] | null>();
            const headBounds = (hName: string, deg: number): [number, number, number, number] | null => {
              const key = `${hName}|${deg}`;
              if (headExt.has(key)) return headExt.get(key)!;
              let ext: [number, number, number, number] | null = null;
              try {
                const qn = rigNs && !this.groups.has(hName) && !this.assets.has(hName) ? `${rigNs}${hName}` : hName;
                const pick = byHeading(this.candidates(qn), deg, qn);
                const img = this.image(pick);
                const b = img.bounds();
                if (b) {
                  const [ax, ay] = (img.pivot ?? [0, 0]).map(Math.floor);
                  // Head sprites already include their 1px outline, so inset by 1px relative to field bounds (which add 2-3px margin).
                  ext = [b.x - ax + 1, b.x + b.w - 1 - ax - 1, b.y - ay + 1, b.y + b.h - 1 - ay - 1];
                }
              } catch { /* head not defined yet or dynamic; fall back to body.r.head */ }
              headExt.set(key, ext);
              return ext;
            };
            for (const M of moves) for (const hd of M.heads) for (let i = 0; i < M.frames; i++) {
              // (the parts given the joints they're drawn with: those that read j.depth or j.screen too, the foot point at 0, 0)
              const p = M.pose(i, hd.deg), j = Object.assign(jointsOf(B, p, hd.deg), { screen: project(0, 0), depth });
              for (const f of fields(j, p)) {
                const [lo, hi] = boundsOf(f);
                for (let c = 0; c < 8; c++) {
                  const q = [c & 1 ? hi[0] : lo[0], c & 2 ? hi[1] : lo[1], c & 4 ? hi[2] : lo[2]], sx = q[0], sy = -q[1] * SP - q[2] * CP;
                  x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
                }
              }
              if (o.head !== undefined) {
                const jt = j.roll ? Object.assign(turned(j), { screen: project(0, 0), depth }) : j;
                const hName = typeof o.head === "function" ? (o.head as (p: Pose, j: Joints) => unknown)(p, jt) : o.head;
                if (typeof hName === "string" && hName) {
                  const ext = headBounds(hName, jt.hd.heading);
                  if (ext) {
                    const hx = jt.head[0], hy = -jt.head[1] * SP - jt.head[2] * CP;
                    x0 = Math.min(x0, hx + ext[0]); x1 = Math.max(x1, hx + ext[1]);
                    y0 = Math.min(y0, hy + ext[2]); y1 = Math.max(y1, hy + ext[3]);
                  }
                }
              }
            }
            const L = Math.ceil(-x0) + 2, T = Math.ceil(-y0) + 2;
            const pv = (o.pivot ?? [L, T]) as [number, number];
            const W = o.w ?? pv[0] + Math.ceil(x1) + 3, Hh = o.h ?? pv[1] + Math.ceil(y1) + 3;
            return (sized = { w: W, h: Hh, pivot: pv });
          } catch (e) { throw wrap(e).within("rig3d", loc); }
        };
        const screen = (q: number[]): [number, number] => { const [px, py] = size().pivot; return [px + q[0], py - q[1] * SP - q[2] * CP]; };
        // (as drawn: a pose's roll turns them; parts() is given them upright, its fields turned after)
        const joints = (p: Pose, heading: number) => Object.assign(turned(jointsOf(B, p, heading)), { screen, depth });
        const field = (p: Pose = {}, heading = 180) => {
          try {
            if (!isPlainObject(p)) throw new PxError("rig3d: field(pose, heading): pose is a pose object");
            if (typeof heading !== "number" || !Number.isFinite(heading)) throw new PxError(`rig3d: field(pose, heading): heading is compass degrees, got ${JSON.stringify(heading)}`);
            const j0 = Object.assign(jointsOf(B, p, heading), { screen, depth });
            return o.parts ? partsOf((o.parts as (j: Joints, p: Pose) => unknown)(j0, p), j0).field : blocksOf(B, j0);
          } catch (e) { throw wrap(e).within("rig3d.field", loc); }
        };
        const view = { kind: "side" as const, pitch }, ink = typeof o.ink === "string" ? o.ink : typeof o.outline === "string" ? o.outline : this.pal.keys.has("k") ? "k" : "#000000";
        const look = this.look3d, light = o.light ?? look?.light ?? [0, -0.6, 0.75];
        // the east drawn as the west's mirror where the light comes from the picture's middle (as turnaround's)
        const level = Array.isArray(light) && Math.abs(light[0]) < 0.05 * Math.hypot(...light), sym = o.mirror === true || ((o.mirror ?? "auto") === "auto" && level);
        if (![true, false, "auto", undefined].includes(o.mirror as boolean)) throw new PxError(`rig3d: mirror is true, false or "auto", got ${JSON.stringify(o.mirror)}`);
        // the line round what is drawn, outside it, in the sprite's size
        const ring = (c: Canvas) => {
          const { w: W, h: Hh, data } = c.img, on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < Hh && (data[y * W + x] & 255) >= 128;
          const out: number[] = [];
          for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (!on(x, y) && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) out.push(x, y);
          for (let i = 0; i < out.length; i += 2) c.px(out[i] - c.ox, out[i + 1] - c.oy, ink);
        };
        // j.rod(a, b, paint, { behind? }) and j.smear(path, width, paint, { behind? }) in a draw hook: depth-tested
        // against the figure's surface depth, stamped head, and outer ink line (behind: true draws only on clear pixels)
        const depthHooks = (c: Canvas, scr: (q: number[]) => [number, number], head?: { at: (x: number, y: number) => boolean; z: number }) => {
          const Z = c.img.depth, data = c.img.data, own = new Map<number, number>();
          const zAt = (x: number, y: number, i: number) => {
            if (own.has(i)) return own.get(i)!;
            if (head?.at(x, y)) return head.z;
            if (Z && Number.isFinite(Z[i])) return Z[i];
            if ((data[i] & 255) < 128 || !Z) return Infinity;
            let m = Infinity;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const k = c.index(x + dx, y + dy); if (k >= 0 && Z[k] < m) m = Z[k]; }
            return m;
          };
          const plot3 = (x: number, y: number, z: number, k: unknown, mode: 0 | 1 | 2) => {
            if (typeof k !== "string" || k === ".") return;
            const i = c.index(x, y);
            if (i < 0) return;
            if (mode === 1) { if ((data[i] & 255) >= 128 && !own.has(i)) return; if (own.has(i) && z > own.get(i)!) return; }
            else if (mode === 2) { if (own.has(i) && z > own.get(i)!) return; }
            else if (z > zAt(x, y, i)) return;
            c.px(x, y, k);
            own.set(i, z);
          };
          const hookMode = (opts: { behind?: boolean; over?: boolean } | undefined, what: string): 0 | 1 | 2 => {
            if (opts?.behind && opts?.over) throw new PxError(`rig3d: ${what} cannot take both behind: true and over: true`);
            return opts?.behind ? 1 : opts?.over ? 2 : 0;
          };
          const rod = (a: number[], b: number[], key: unknown, ro?: { behind?: boolean; over?: boolean }) => {
            if (![a, b].every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)) || !(typeof key === "string" || typeof key === "function"))
              throw new PxError("rig3d: j.rod(a, b, paint, { behind?, over? }) draws a line from a to b ([x, y, z] px, as the joints) in a draw hook, paint a key or (t) => key along it (t 0 at a, 1 at b)");
            const [x0, y0] = scr(a), [x1, y1] = scr(b), n = Math.max(1, Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0))), mode = hookMode(ro, "j.rod");
            let last = -1;
            for (let s = 0; s <= n; s++) {
              const t = s / n, q = [0, 1, 2].map((e) => a[e] + (b[e] - a[e]) * t), [x, y] = scr(q).map(Math.round), i = c.index(x, y);
              if (i < 0 || i === last) continue;
              last = i;
              plot3(x, y, -depth(q), typeof key === "function" ? key(t) : key, mode);
            }
          };
          const smear = (path: (V3 | [V3, V3])[], width: number | ((t: number) => number), key: unknown, so?: { behind?: boolean; over?: boolean }) => {
            if (!Array.isArray(path) || path.length < 2) throw new PxError("rig3d: j.smear(path, width, paint, { behind?, over? }) needs a path of at least 2 points ([x,y,z][]) or [root, tip] pairs");
            if (!(typeof width === "function" || (typeof width === "number" && Number.isFinite(width) && width > 0)))
              throw new PxError("rig3d: j.smear width must be a positive number or (t) => number");
            if (!(typeof key === "string" || typeof key === "function")) throw new PxError("rig3d: j.smear paint must be a color key or (t, u) => key");
            const mode = hookMode(so, "j.smear"), segs = Array.isArray(path[0][0]);
            const colorOf = (t: number, u: number) => (typeof key === "function" ? (key as (t: number, u: number) => unknown)(t, u) : key);
            const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            const M = path.length - 1;
            for (let si = 0; si < M; si++) {
              if (segs) {
                const [r0, t0] = path[si] as [V3, V3], [r1, t1] = path[si + 1] as [V3, V3];
                const [sr0x, sr0y] = scr(r0), [st0x, st0y] = scr(t0), [sr1x, sr1y] = scr(r1), [st1x, st1y] = scr(t1);
                const stepsT = Math.max(2, Math.ceil(2 * Math.max(Math.hypot(sr1x - sr0x, sr1y - sr0y), Math.hypot(st1x - st0x, st1y - st0y))));
                const stepsU = Math.max(2, Math.ceil(2 * Math.max(Math.hypot(st0x - sr0x, st0y - sr0y), Math.hypot(st1x - sr1x, st1y - sr1y))));
                for (let a = 0; a <= stepsT; a++) {
                  const lt = a / stepsT, gt = (si + lt) / M, ra = lerp3(r0, r1, lt), ta = lerp3(t0, t1, lt);
                  for (let b = 0; b <= stepsU; b++) {
                    const u = b / stepsU, q = lerp3(ra, ta, u), [x, y] = scr(q).map(Math.round);
                    plot3(x, y, -depth(q), colorOf(gt, u), mode);
                  }
                }
              } else {
                const p0 = path[si] as V3, p1 = path[si + 1] as V3, [x0, y0] = scr(p0), [x1, y1] = scr(p1);
                const steps = Math.max(2, Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0)));
                for (let a = 0; a <= steps; a++) {
                  const lt = a / steps, gt = (si + lt) / M, q = lerp3(p0, p1, lt), [cx, cy] = scr(q), rad = (typeof width === "function" ? width(gt) : width) * 0.5;
                  if (!(rad > 0)) continue;
                  const R = Math.ceil(rad), z = -depth(q);
                  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
                    const d = Math.hypot(dx, dy);
                    if (d > rad + 0.25) continue;
                    plot3(Math.round(cx) + dx, Math.round(cy) + dy, z, colorOf(gt, rad > 0 ? Math.min(1, d / rad) : 0), mode);
                  }
                }
              }
            }
          };
          return { rod, smear };
        };
        const moveSize = (M: (typeof moves)[number]): RigSize => {
          if (M.w === undefined && M.h === undefined && M.pivot === undefined) return size();
          if (M.w !== undefined && M.h !== undefined && M.pivot !== undefined) return { w: M.w, h: M.h, pivot: M.pivot };
          const s = size();
          return { w: M.w ?? s.w, h: M.h ?? s.h, pivot: M.pivot ?? s.pivot };
        };
        // Pose deduplication: frames within the same rig whose pose, heading, canvas size, and draw hooks are identical
        // reuse the rendered frame directly instead of ray-marching the exact same SDF again (holds in idle, cast, block, turn).
        const canonPose = (v: unknown): string | undefined => {
          if (v === null) return "null";
          if (v === undefined) return "u";
          if (typeof v === "boolean") return v ? "1" : "0";
          if (typeof v === "number") return Number.isFinite(v) ? (Object.is(v, -0) ? "-0" : String(v)) : undefined;
          if (typeof v === "string") return JSON.stringify(v);
          if (Array.isArray(v)) {
            const out: string[] = [];
            for (let i = 0; i < v.length; i++) { const s = canonPose(v[i]); if (s === undefined) return undefined; out.push(s); }
            return `[${out.join(",")}]`;
          }
          if (typeof v === "object") {
            const keys = Object.keys(v as object).sort(), out: string[] = [];
            for (const k of keys) { const s = canonPose((v as Record<string, unknown>)[k]); if (s === undefined) return undefined; out.push(`${JSON.stringify(k)}:${s}`); }
            return `{${out.join(",")}}`;
          }
          return undefined;
        };
        const stillHook = (fn: unknown) => !fn || !/\.\s*(frame|phase|t|rand)\b|\brandom\b/.test(String(fn));
        const stillRig = stillHook(o.draw) && !(o.parts && /\.animate\b|\.\s*(frame|phase|t|rand)\b/.test(String(o.parts)))
          && !(o.surface && Object.values(o.surface).some((v) => typeof v === "function"));
        const poseCache = new Map<string, { img: Img; headRef?: [string, number] }>();
        const prepCache = new Map<string, { j0: Joints; P?: ReturnType<typeof partsOf>; field: Sdf }>();
        const rigId = {};
        const copyImgInto = (dst: Img, src: Img) => {
          dst.data.set(src.data);
          if (src.norm) dst.norm = src.norm.slice();
          if (src.emit) dst.emit = src.emit.slice();
          if (src.depth) dst.depth = src.depth.slice();
          if (src.parts) dst.parts = { ids: src.parts.ids.slice(), names: src.parts.names.slice() };
          if (src.lamps) dst.lamps = src.lamps.map((l) => ({ ...l }));
          if (src.sockets) dst.sockets = Object.fromEntries(Object.entries(src.sockets).map(([k, v]) => [k, [v[0], v[1]] as [number, number]]));
          if (src.boxes) dst.boxes = Object.fromEntries(Object.entries(src.boxes).map(([k, v]) => [k, v.map((b) => [...b] as [number, number, number, number])]));
          if (src.info) dst.info = { ...src.info };
          if (src.figure) dst.figure = [...src.figure];
          if (src.figureImg) dst.figureImg = src.figureImg.copy();
        };
        const paint = (c: Canvas, p: Pose, deg: number, flat: boolean, M: (typeof moves)[number]) => {
          if (typeof o.ink === "string") try { if (c.pal.resolve(o.ink) === null) throw new PxError("'.' is no color for ink"); } catch (e) { throw this.keyHint(wrap(e).within(`rig3d '${name}' ink`, loc)); }
          const ms = moveSize(M), [px, py] = ms.pivot, at = [px + 0.5, py + 0.5];
          const pKey = stillRig && stillHook(M.draw) && c.ox === 0 && c.oy === 0 && c.img.w === ms.w && c.img.h === ms.h
            ? canonPose(p) : undefined;
          const cacheKey = pKey !== undefined && !M.release ? `${flat ? 1 : 0}|${deg}|${ms.w}x${ms.h}@${px},${py}|${M.draw ? M.m : ""}|${pKey}` : undefined;
          if (cacheKey !== undefined) {
            const hit = poseCache.get(cacheKey);
            if (hit) {
              if (hit.headRef) c.asset(hit.headRef[0], { heading: hit.headRef[1] });
              copyImgInto(c.img, hit.img);
              return;
            }
          }
          const scr = (q: number[]): [number, number] => [px + q[0], py - q[1] * SP - q[2] * CP];
          const prepKey = c.ox === 0 && c.oy === 0 && c.img.w === ms.w && c.img.h === ms.h
            ? `${flat ? 1 : 0}|${deg}|${M.m}|${c.frame}` : undefined;
          const pre = prepKey !== undefined ? prepCache.get(prepKey) : undefined;
          if (pre) prepCache.delete(prepKey!);
          const j0 = pre ? pre.j0 : Object.assign(jointsOf(B, p, deg), { screen: scr, depth });
          const j = j0.roll ? Object.assign(turned(jointsOf(B, p, deg)), { screen: scr, depth }) : j0;
          let hd: { at: (x: number, y: number) => boolean; z: number } | undefined;
          let drawnField: Sdf | undefined;
          let headRef: [string, number] | undefined;
          if (flat) {
            drawnField = pre ? pre.field : blocksOf(B, j0);
            c.surface(drawnField, { view, ppm: 1, at, mats: BLOCK_MATS, outline: false, rim: false, shadows: false, ao: 0, inner: ink });
            ring(c);
          } else {
            const P = pre?.P ?? partsOf((o.parts as (j: Joints, p: Pose) => unknown)(j0, p), j0);
            drawnField = P.field;
            // ink: a line all round outside and on the part behind (the traveler's; `inner: "dark"` there the darkest tone of
            // the part behind instead); else surface()'s, on the shadow side
            const line = o.ink !== undefined ? { outline: false, rim: false, inner: o.inner ?? o.ink } : { outline: o.outline ?? true, inner: o.inner ?? true };
            const mats = { ...(look?.mats ?? {}), ...Object.fromEntries(P.ramps.map((r) => [r, r])), ...o.mats } as never;
            c.surface(P.field, { view, ppm: 1, at, mats, light, ...(line as object), shadows: false, ao: 0, ...this.genreTones(o.genre), ...o.surface });
            // a head modeled (a part named head, no views): the line of `chin` under its jaw where it meets the
            // body, under the head's pixels of the skin (chin: [key, the skin's ramp]; a key alone: its own
            // ramp but its darkest), not under the hair
            const parts = c.img.parts;
            if (!o.head && o.chin !== undefined && parts) {
              const [key, skin] = Array.isArray(o.chin) ? o.chin : [o.chin, [...(c.pal.ramps.find((r) => r.includes(o.chin as string)) ?? `.${o.chin}`)].slice(1).join("")];
              const { w: W, h: Hh, data } = c.img, part = (x: number, y: number) => parts.names[parts.ids[y * W + x]] ?? "", head = (x: number, y: number) => /^head(\.|$)/.test(part(x, y));
              const under = new Set([...(skin as string)].map((k) => c.color(k)));
              for (let x = 0; x < W; x++) {
                let y = Hh - 2;
                while (y >= 0 && !head(x, y)) y--;
                if (y >= 0 && under.has(data[y * W + x]) && part(x, y + 1) && !head(x, y + 1)) c.px(x - c.ox, y + 1 - c.oy, key);
              }
            }
            // brushes on it (tufts, strands: no line of their own, the line round it all takes them in), decals
            // pinned on it (a face drawn by hand), then the line round it all
            for (const S of P.brushes) {
              const set = scatter(S.field, { light, ...S.o } as never), own = Object.fromEntries(set.mats.filter((m) => m && !(m in (mats as object))).map((m) => [m, m]));
              c.splats(set, { view, ppm: 1, at, mats: { ...(mats as object), ...own } as never, light: (S.o.light as number[] | undefined) ?? light, part: S.part });
            }
            for (const D of P.decals) c.decal(D.asset, { on: D.on ?? P.field, point: D.point, ...(D.views ? { views: D.views } : {}), ...(D.up ? { up: D.up } : {}), ...(D.lit !== undefined ? { lit: D.lit } : {}), ...(D.glow !== undefined ? { glow: D.glow } : {}), ...(D.depth !== undefined ? { depth: D.depth } : {}), ...(D.mode !== undefined ? { mode: D.mode } : {}), ...(D.size !== undefined ? { size: D.size } : {}), ...(D.snap !== undefined ? { snap: D.snap } : {}), ...(o.surface?.clean !== false ? { clean: true } : {}), view, ppm: 1, at, light, part: D.part });
            if (o.ink !== undefined) ring(c);
            const head = typeof o.head === "function" ? (o.head as (p: Pose, j: Joints) => unknown)(p, j) : o.head;
            if (head !== undefined) {
              // the head by hand over all (its set by the pose where head is a function), the view its heading's; a line of
              // `chin` under it where it meets the body
              let img: Img;
              try {
                if (typeof head !== "string" || !head) throw new PxError(`head(pose, j) gives a views() set's name, got ${JSON.stringify(head)}`);
                img = c.asset(head, { heading: j.hd.heading });
                headRef = [head, j.hd.heading];
              } catch (e) { throw wrap(e).within(`rig3d head at frame ${c.frame}`); }
              const [hx, hy] = scr(j.head).map(Math.round), [ax, ay] = img.pivot ?? [0, 0], x0 = hx - Math.floor(ax), y0 = hy - Math.floor(ay);
              const ids = overSpec && c.img.parts?.ids.slice(), was = ids && c.img.data.slice();
              c.stamp(head, hx, hy, { heading: j.hd.heading });
              if (typeof o.chin === "string") for (let x = 0; x < img.w; x++) {
                let r = img.h - 1;
                while (r >= 0 && (img.data[r * img.w + x] & 255) < 128) r--;
                if (r >= 0 && c.get(x0 + x, y0 + r + 1)) c.px(x0 + x, y0 + r + 1, o.chin);
              }
              // `over`: parts kept over the head where nearer than it (sub-parts match by prefix: "held" matches "held.guard").
              // Default mode compares each part's mean depth; mode: "pixel" or over: "depth" compares per pixel.
              if (ids && was) {
                const { data, w: W } = c.img, Z = c.img.depth!, names = c.img.parts!.names, kept = new Set<number>(), hz = -depth(j.head), line = c.color(ink)!;
                const matchPart = (id: number) => {
                  if (id < 0) return false;
                  if (!overSpec!.parts) return true;
                  const pn = names[id] ?? "";
                  return overSpec!.parts.some((q) => pn === q || pn.startsWith(q + "."));
                };
                if (overSpec!.pixel) {
                  for (let i = 0; i < data.length; i++) if (matchPart(ids[i]) && data[i] !== was[i] && Z[i] < hz) { kept.add(i); data[i] = was[i]; }
                } else {
                  const at = new Map<number, number[]>();
                  for (let i = 0; i < data.length; i++) if (matchPart(ids[i]) && data[i] !== was[i]) { const a = at.get(ids[i]) ?? [0, 0]; a[0] += Z[i]; a[1]++; at.set(ids[i], a); }
                  const near = new Set([...at].filter(([, [s, n]]) => s / n < hz).map(([k]) => k));
                  for (let i = 0; i < data.length; i++) if (near.has(ids[i]) && data[i] !== was[i]) { kept.add(i); data[i] = was[i]; }
                }
                for (const i of kept) for (const d of [1, -1, W, -W]) if (!kept.has(i + d) && data[i + d] !== was[i + d]) data[i + d] = line;
              }
              hd = { at: (x, y) => x >= x0 && y >= y0 && x < x0 + img.w && y < y0 + img.h && (img.data[(y - y0) * img.w + x - x0] & 255) >= 128, z: -depth(j.head) };
            }
          }
          const hooks = depthHooks(c, scr, hd);
          j.rod = hooks.rod;
          j.smear = hooks.smear;
          // what the figure is before its hooks draw what it holds (a sword): the genre's height check reads it; with a
          // category, its pixels for the genre's ink: what the move's hook paints (the sword, a slash's crescent) left
          // out, what the rig's own does after it (a throat's line) kept
          if (M.draw || o.draw) { const b = c.img.bounds(); if (b) c.img.figure = [b.x, b.y, b.w, b.h]; }
          // warn when an explicit frame size (w/h on the rig or move) clips the 3D figure at a canvas edge (own / kit-made rigs only)
          if (!rigIncluded && drawnField && (o.w !== undefined || o.h !== undefined || M.w !== undefined || M.h !== undefined)) {
            const [lo, hi] = boundsOf(drawnField), W = c.img.w, Hh = c.img.h, d = c.img.data;
            const inkCol = o.ink !== undefined || flat ? c.color(ink) : null;
            let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
            for (let k = 0; k < 8; k++) {
              const [sx, sy] = scr([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : Math.max(0, lo[2])]);
              if (sx < bx0) bx0 = sx; if (sx > bx1) bx1 = sx; if (sy < by0) by0 = sy; if (sy > by1) by1 = sy;
            }
            const clipped: string[] = [];
            const rowHit = (y: number, over: boolean) => { for (let x = 0; x < W; x++) { const px = d[y * W + x]; if ((px & 255) >= 128 && (inkCol !== null ? px !== inkCol : over)) return true; } return false; };
            const colHit = (x: number, over: boolean) => { for (let y = 0; y < Hh; y++) { const px = d[y * W + x]; if ((px & 255) >= 128 && (inkCol !== null ? px !== inkCol : over)) return true; } return false; };
            if (colHit(0, bx0 < -1.5)) clipped.push("left");
            if (colHit(W - 1, bx1 > W + 0.5)) clipped.push("right");
            if (rowHit(0, by0 < -1.5)) clipped.push("top");
            if (rowHit(Hh - 1, by1 > Hh + 0.5)) clipped.push("bottom");
            if (clipped.length) this.warn(`rig3d: '${name}' (${M.m}): pose clipped at ${clipped.join(", ")} of its ${W}x${Hh} frame; widen w/h or omit them to auto-size`, loc);
          }
          if (p.air === true) c.setData({ air: true });
          if (M.release) {
            const rel = detectRelease(B, M, { hand: M.release, heading: deg });
            if (c.frame === rel.releaseFrame) c.setData({ release: rel });
          }
          const own = M.draw && !flat && o.category !== undefined ? c.img.data.slice() : undefined;
          M.draw?.(c, j, p);
          const held = own && c.img.data.slice();
          (o.draw as ((c: Canvas, j: Joints, p: Pose) => void) | undefined)?.(c, j, p);
          if (own && held) { const d = c.img.data; for (let i = 0; i < d.length; i++) if (d[i] !== held[i]) own[i] = d[i]; c.img.figureImg = new Img(c.img.w, c.img.h, own); }
          if (cacheKey !== undefined) {
            if (poseCache.size >= 256) poseCache.clear();
            const snap = new Img(c.img.w, c.img.h);
            copyImgInto(snap, c.img);
            poseCache.set(cacheKey, { img: snap, ...(headRef ? { headRef } : {}) });
          }
        };
        const names: string[] = [], frameOps = (M: (typeof moves)[number]) => Array.from({ length: M.frames }, (_, i) => ({ __op: true, name: "frame", args: [{ ms: Array.isArray(M.ms) ? M.ms[i] : M.ms }], loc }));
        for (const M of moves) {
          const groups: [string, string[]][] = [];
          for (const [flat, pre] of [[false, o.parts ? name : undefined], [true, prefix]] as const) {
            if (pre === undefined) continue;
            const fam = `${pre}_${M.m}`, list = M.heads.map((hd) => `${fam}_${hd.name}`);
            const twin = M.heads.map((hd) => (!flat && sym && hd.deg > 0 && hd.deg < 180 ? M.heads.findIndex((g) => Math.abs(g.deg - (360 - hd.deg)) < 1e-9) : -1));
            // (a move of one frame never reads the clock: a still pose)
            const draw = (hd: (typeof H)[number]) => (M.frames > 1 ? (c: Canvas) => paint(c, M.pose(c.frame, hd.deg), hd.deg, flat, M) : (c: Canvas) => paint(c, M.pose(0, hd.deg), hd.deg, flat, M));
            const genre = !flat && o.genre !== undefined ? { genre: o.genre, ...(o.category !== undefined ? { category: o.category } : {}) } : {};
            const pureRig = !(o.draw && /\.\s*t\b/.test(String(o.draw))) && !(M.draw && /\.\s*t\b/.test(String(M.draw))) && !(o.parts && /\.animate\b|\.\s*t\b/.test(String(o.parts)));
            const customSize = M.w !== undefined || M.h !== undefined || M.pivot !== undefined;
            const fixedMove = M.w !== undefined && M.h !== undefined && M.pivot !== undefined ? { w: M.w, h: M.h, pivot: M.pivot } : undefined;
            M.heads.forEach((hd, i) => {
              if (twin[i] < 0) {
                const known = fixedMove ?? (!customSize ? sized : undefined);
                const aopts: AssetOpts = known ? { w: known.w, h: known.h, pivot: known.pivot, ...genre } : { ...genre };
                if (!known) Object.defineProperties(aopts, {
                  w: { get: () => moveSize(M).w, enumerable: true, configurable: true },
                  h: { get: () => moveSize(M).h, enumerable: true, configurable: true },
                  pivot: { get: () => moveSize(M).pivot, enumerable: true, configurable: true },
                });
                define("anim", list[i], [aopts, draw(hd), ...frameOps(M)], loc, top);
                const def = this.assets.get(list[i])!;
                if (pureRig) def.framePure = true;
                if (!sized && !customSize) this.rigHits.set(def, (img) => { if (!sized && img.pivot) sized = { w: img.w, h: img.h, pivot: [img.pivot[0], img.pivot[1]] }; });
                this.rigPrep.set(list[i], {
                  rigId,
                  frames: M.frames,
                  collect: (frames, seenPose, isCached) => {
                    const items: GpuBatchItem[] = [];
                    try {
                      const ms = moveSize(M), [px, py] = ms.pivot, at = [px + 0.5, py + 0.5];
                      const scr = (q: number[]): [number, number] => [px + q[0], py - q[1] * SP - q[2] * CP];
                      const surfOpts: SurfaceOpts = flat
                        ? { view, ppm: 1, at, shadows: false, ao: 0 }
                        : { view, ppm: 1, at, light, shadows: false, ao: 0, ...(o.surface as SurfaceOpts | undefined) };
                      for (const fi of frames) {
                        if (fi < 0 || fi >= M.frames || isCached(fi)) continue;
                        const prepKey = `${flat ? 1 : 0}|${hd.deg}|${M.m}|${fi}`;
                        if (prepCache.has(prepKey)) continue;
                        const p = M.pose(M.frames > 1 ? fi : 0, hd.deg);
                        if (stillRig && stillHook(M.draw)) {
                          const pk = canonPose(p);
                          if (pk !== undefined) {
                            const ck = `${flat ? 1 : 0}|${hd.deg}|${ms.w}x${ms.h}@${px},${py}|${M.draw ? M.m : ""}|${pk}`;
                            if (poseCache.has(ck) || seenPose.has(ck)) continue;
                            seenPose.add(ck);
                          }
                        }
                        let ft = 0;
                        for (let k = 0; k < fi; k++) ft += Array.isArray(M.ms) ? M.ms[k] : M.ms;
                        const clk: Clock = { t: ft, phase: M.frames > 0 ? fi / M.frames : 0, frame: fi, frames: M.frames };
                        const j0 = Object.assign(jointsOf(B, p, hd.deg), { screen: scr, depth });
                        const P = flat ? undefined : partsOf((o.parts as (j: Joints, p: Pose) => unknown)(j0, p), j0);
                        const fld = flat ? blocksOf(B, j0) : P!.field;
                        const C: Compiled = compile(fld, clk);
                        if (isEmpty(C.lo, C.hi) || ![...C.lo, ...C.hi].every(Number.isFinite)) continue;
                        const aimed = collectSurfaceRays({ w: ms.w, h: ms.h, ox: 0, oy: 0, k: 1 }, C.lo, C.hi, surfOpts);
                        if (!aimed) continue;
                        prepCache.set(prepKey, { j0, P, field: fld });
                        items.push({
                          field: fld,
                          clock: clk,
                          C,
                          lip: C.lip * 1.05,
                          rays: aimed.rays,
                          req: { normals: true, shadows: aimed.shadows, ao: aimed.ao, light: aimed.light, soft: aimed.soft, lo: C.lo, hi: C.hi },
                        });
                      }
                    } catch { /* let normal build surface exact user errors */ }
                    return items;
                  },
                });
              }
            });
            // (the mirrors after what they mirror, so they play as it does)
            M.heads.forEach((hd, i) => {
              if (twin[i] >= 0) {
                const known = fixedMove ?? (!customSize ? sized : undefined);
                const mirrorPv = (ms: RigSize): [number, number] => (customSize ? [ms.w - ms.pivot[0], ms.pivot[1]] : [ms.pivot[0] + 1, ms.pivot[1]]);
                const mopts: AssetOpts = known ? { base: list[twin[i]], flip: "x", pivot: mirrorPv(known), ...genre } : { base: list[twin[i]], flip: "x", ...genre };
                if (!known) Object.defineProperty(mopts, "pivot", { get: () => mirrorPv(moveSize(M)), enumerable: true, configurable: true });
                define("anim", list[i], [mopts], loc, top);
                const def = this.assets.get(list[i])!;
                if (!sized && !customSize) this.rigHits.set(def, (img) => { if (!sized && img.pivot) sized = { w: img.w, h: img.h, pivot: [img.w - 1 - img.pivot[0], img.pivot[1]] }; });
              }
            });
            // standing on its foot point: pxl check reads its feet there (in px, it has no height in meters)
            for (const n of list) this.assets.get(n)!.grounded = true;
            groups.push([fam, list]);
            names.push(...list);
          }
          for (const [g, l] of groups) addGroup(g, l, loc, top);
        }
        this.figures.set(name, { body: B, moves: moves.map(({ m, frames, pose, heads }) => ({ m, frames, pose, heads })), loc, top, included: this.depth > 0 });
        return { names, headings: H.map((hd) => hd.name), joints, field, screen, depth, get w() { return size().w; }, get h() { return size().h; }, get pivot() { return size().pivot; }, body: B };
      } catch (e) { throw wrap(e).within("rig3d", loc); }
    };
    env.rig3d = Object.assign(rig3dFn, {
      joints: (body: unknown, pose: unknown = {}, heading: unknown = 180) => {
        try {
          if (body !== undefined && !isPlainObject(body)) throw new PxError("rig3d.joints(body, pose, heading): body is a rig3d body object");
          if (!isPlainObject(pose)) throw new PxError("rig3d.joints(body, pose, heading): pose is a pose object");
          if (typeof heading !== "number" || !Number.isFinite(heading)) throw new PxError(`rig3d.joints(body, pose, heading): heading is compass degrees, got ${JSON.stringify(heading)}`);
          return jointsOf(bodyOf((body ?? {}) as Record<string, unknown>), pose as Pose, heading);
        } catch (e) { throw wrap(e).within("rig3d.joints", this.callerLoc()); }
      },
      chain: (moves: unknown, opts: unknown = {}) => {
        try {
          if (!isPlainObject(opts)) throw new PxError("rig3d.chain(moves, { blend?, pinFoot?, ms? })");
          checkKeys("rig3d.chain", opts, ["blend", "pinFoot", "ms"]);
          return chainMoves(moves as MoveSpec[], opts as ChainMovesOpts);
        } catch (e) { throw wrap(e).within("rig3d.chain", this.callerLoc()); }
      },
      release: (body: unknown, move: unknown, opts: unknown = {}) => {
        try {
          if (!isPlainObject(move) || !isPlainObject(opts)) throw new PxError("rig3d.release(body, move, { hand?, heading? })");
          checkKeys("rig3d.release", opts, ["hand", "heading"]);
          return detectRelease((body ?? {}) as Record<string, unknown>, move as { frames: number; pose: (fi: number, heading?: number) => Pose }, opts as { hand?: "auto" | "l" | "r"; heading?: number });
        } catch (e) { throw wrap(e).within("rig3d.release", this.callerLoc()); }
      },
    });
    // bvh("walk.bvh" | bvhText | skeletonJson, opts?): retarget BVH / skeleton JSON mocap into grounded rig3d Pose[] moves
    env.bvh = (src: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('bvh("walk.bvh" | json, { body?, frames?, range?, up?, ground?, keepRoot? })');
        checkKeys("bvh", opts, ["body", "frames", "range", "up", "ground", "keepRoot"]);
        if (typeof src === "string") {
          const isInlineBvh = /^\s*HIERARCHY\b/i.test(src);
          if (isInlineBvh) return bvhToPoses(parseBvh(src), opts as BvhRetargetOpts);
          if (!this.readHook) throw new PxError("bvh(path) needs an art file on disk");
          const raw = this.readHook(src);
          if (/\.json$/i.test(src) || raw.trim().startsWith("{")) {
            return bvhToPoses(JSON.parse(raw) as SkeletonJsonClip, opts as BvhRetargetOpts);
          }
          return bvhToPoses(parseBvh(raw), opts as BvhRetargetOpts);
        }
        if (isPlainObject(src) && Array.isArray((src as { frames?: unknown }).frames)) {
          return bvhToPoses(src as unknown as SkeletonJsonClip, opts as BvhRetargetOpts);
        }
        throw new PxError('bvh(src, opts?): pass a .bvh/.json path, inline BVH text, or { fps?, frames: [...] } skeleton JSON');
      } catch (e) { throw wrap(e).within("bvh", loc); }
    };
    // gait(t, { heading | view, stride, lift, bob, hands, front: {...}, ... }): a walk's numbers by the view (rig3d.ts)
    env.gait = (t: unknown, o: unknown = {}) => {
      try { if (!isPlainObject(o)) throw new PxError("gait(t, { heading, stride, lift, bob, hands })"); return gait(t as number, o); } catch (e) { throw wrap(e).within("gait", this.callerLoc()); }
    };
    env.ik3 = (a: unknown, b: unknown, l1: unknown, l2: unknown, hint: unknown) => {
      try { return ik3(a as never, b as never, l1 as number, l2 as number, hint as never); } catch (e) { throw wrap(e).within("ik3", this.callerLoc()); }
    };
    env.font = (given: unknown, asset: unknown, opts: Partial<FontDef> = {}) => {
      const loc = this.callerLoc();
      if (typeof given !== "string" || typeof asset !== "string") throw new PxError('font("name", "glyph_sprite", { chars, w, h, cols?, mono? })', loc);
      checkKeys(`font '${given}'`, opts, ["chars", "w", "h", "cols", "mono"], loc);
      const { chars, w, h, cols, mono } = opts;
      if (typeof chars !== "string" || !chars || !(Number.isInteger(w) && w! > 0 && Number.isInteger(h) && h! > 0))
        throw new PxError(`font '${given}' needs { chars: "ABC...", w, h }: the glyph cell size and the characters in cell order`, loc);
      const name = this.qualify(given);
      if (this.fonts.has(name)) throw new PxError(`font '${name}' is already defined at ${this.fonts.get(name)!.loc}`, loc);
      this.fonts.set(name, { name, asset, chars, w: w!, h: h!, cols, mono: !!mono, loc, ...(this.ns ? { ns: this.ns } : {}) });
    };
    env.sheet = (name: unknown, entries: unknown, opts: SheetOpts = {}) => {
      const loc = this.callerLoc();
      if (typeof name !== "string" || !Array.isArray(entries)) throw new PxError('sheet("name", ["a", "b*"], { cols, pad })', loc);
      checkKeys(`sheet '${name}'`, opts, SHEET_OPTS, loc);
      const cell = opts.cell as unknown;
      if (cell !== undefined && cell !== "auto" && !(Array.isArray(cell) && cell.length === 2 && cell.every((v) => Number.isInteger(v) && v > 0)))
        throw new PxError(`sheet '${name}': cell is each frame's [w, h] in px, or "auto" (cell: [20, 20]), got ${JSON.stringify(cell)}`, loc);
      const pv = opts.pivot as unknown;
      if (pv !== undefined) {
        if (cell === undefined) throw new PxError(`sheet '${name}': pivot places each frame inside its cell: add cell: [w, h] or cell: "auto"`, loc);
        if (!(pv === "center" || pv === "bottom" || (Array.isArray(pv) && pv.length === 2 && pv.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0))))
          throw new PxError(`sheet '${name}': pivot must be "center", "bottom" or [x, y] in cell px, got ${JSON.stringify(pv)}`, loc);
      }
      if (opts.format !== undefined && !["hash", "array", "grid"].includes(opts.format))
        throw new PxError(`sheet '${name}': format must be "hash", "array" or "grid", got ${JSON.stringify(opts.format)}`, loc);
      if (opts.scale !== undefined && !(Number.isInteger(opts.scale) && opts.scale >= 1))
        throw new PxError(`sheet '${name}': scale must be a whole number >= 1, got ${JSON.stringify(opts.scale)}`, loc);
      if (opts.meta !== undefined && !isPlainObject(opts.meta))
        throw new PxError(`sheet '${name}': meta must be a plain object, got ${JSON.stringify(opts.meta)}`, loc);
      for (const field of ["names", "sockets"] as const) {
        const map = opts[field] as unknown;
        if (map !== undefined && !(isPlainObject(map) && Object.values(map).every((v) => typeof v === "string" && v.length > 0)))
          throw new PxError(`sheet '${name}': ${field} must be { from: "to", ... } of non-empty strings, got ${JSON.stringify(map)}`, loc);
      }
      for (const field of ["normalSuffix", "emitSuffix"] as const) {
        const suf = opts[field] as unknown;
        if (suf !== undefined && !(typeof suf === "string" && suf.length > 0 && !/[\\/]/.test(suf)))
          throw new PxError(`sheet '${name}': ${field} must be a non-empty filename suffix without path separators (e.g. ".normal"), got ${JSON.stringify(suf)}`, loc);
      }
      // palette slots: each a swap ({ R: "#30544b" }, roleSwap(...)) in the palette here, exported as a palette a slot
      const sl = opts.slots;
      if (sl !== undefined && !(isPlainObject(sl) && Object.keys(sl).length && Object.values(sl).every(isPlainObject)))
        throw new PxError(`sheet '${name}': slots is { name: swap }, each a swap of keys to colors ({ jade: { R: "#30544b" } } or roleSwap(...)), got ${JSON.stringify(sl)}`, loc);
      let slots: [string, Map<Color, Color>][] | undefined;
      const col = (c: unknown) => { const v = this.pal.resolve(c); if (v === null) throw new PxError("'.' is no color"); return v; };
      try {
        slots = sl && Object.entries(sl).map(([n, sw]) => {
          const m = new Map<Color, Color>(), by = new Map<Color, string>();
          for (const [k, c] of Object.entries(sw as Record<string, unknown>)) {
            const a = col(k), b = col(c), prev = by.get(a);
            if (prev !== undefined && m.get(a) !== b)
              this.warn(`sheet '${name}' slot '${n}': keys '${prev}' and '${k}' share the same color ${toHex(a)} and swap to different colors (${toHex(m.get(a)!)} vs ${toHex(b)}); swap maps by color, so '${k}' overwrites '${prev}'`, loc);
            m.set(a, b); by.set(a, k);
          }
          return [n, m] as [string, Map<Color, Color>];
        });
      } catch (e) { throw this.keyHint(wrap(e).within(`sheet '${name}' slots`, loc)); }
      this.sheets.push({ name: this.qualify(name), entries, opts, loc, ...(slots ? { slots } : {}), ...(this.ns ? { ns: this.ns } : {}) });
    };
    env.include = (path: unknown, opts: { palette?: boolean | "mine"; as?: string } = {}) => {
      const loc = this.callerLoc();
      if (typeof path !== "string") throw new PxError('include("other.px.js", { palette?, as? })', loc);
      checkKeys("include", opts, ["palette", "as"], loc);
      if (opts.as !== undefined && !(typeof opts.as === "string" && /^[A-Za-z_$][\w$]*$/.test(opts.as)))
        throw new PxError(`include: as is the name its assets go under (as: "nature": its "lamp" is "nature.lamp" here), letters, digits and _, got ${JSON.stringify(opts.as)}`, loc);
      if (![undefined, true, false, "mine"].includes(opts.palette)) throw new PxError(`include: palette is true (its use()/pal() go on in yours), "mine" (its assets in your colors where you set the key) or false, got ${JSON.stringify(opts.palette)}`, loc);
      if (!this.includeHook) throw new PxError("include() is not available here", loc);
      // The included file's use()/pal()/ramps() stay with its own assets, unless the includer
      // asks for them ({ palette: true }: a shared palette file). Its names go under `as`, if given.
      const pal = this.pal, outer = this.outerRamps, prevLook = this.look3d, ns = this.ns, shared = opts.palette === true, from = this.order.length, sheets = this.sheets.length, models = this.models.length;
      if (!shared) { this.outerRamps = new Set(pal.ramps); this.look3d = undefined; }
      if (opts.as !== undefined) { this.ns = `${ns}${opts.as}.`; this.spaced = true; }
      this.depth++;
      // (its palette its own or shared with palette: true: the loader runs it once for these names, replaying its
      // palette/look3d additions when shared; palette: "mine" re-overlays the includer's palette so it runs at each)
      try { this.includeHook(path, opts.palette === "mine" ? undefined : this.ns, shared); } finally {
        for (const n of [...this.order.slice(from), ...this.sheets.slice(sheets).map((s) => s.name), ...this.models.slice(models).map((m) => m.name)]) this.included.add(n);
        this.ns = ns;
        // what the file included with "mine" takes its palette now it has run; this one's, once its includer has
        this.overlay(this.depth--);
        if (opts.palette === "mine") this.mineAt.push({ names: this.order.slice(from), path, loc, depth: this.depth, pal: this.pal });
        if (!shared) { if (this.pal !== pal) this.kept.push({ path, loc, pal: this.pal }); this.pal = pal; this.outerRamps = outer; this.look3d = prevLook; }
      }
    };
    // own("_parchment"): the full name of an asset this file defines, under the `as` it was included
    // with ("dialog._parchment"; without one, the name itself), for the names a kit hands out in constants;
    // own() with no argument (or own.prefix) returns the current namespace prefix ("dialog." or "").
    const ownFn = (given?: unknown) => {
      if (given === undefined) return this.ns;
      if (typeof given !== "string" || !given) throw new PxError('own("_parchment"): the name of an asset, group or font this file defines (or own() for the namespace prefix)', this.callerLoc());
      return this.qualify(given);
    };
    Object.defineProperty(ownFn, "prefix", { get: () => this.ns, enumerable: true });
    env.own = ownFn;
    env.rng = (seed?: number) => rng(seed);
    env.roleSwap = (from: unknown, to: unknown) => { try { return roleSwap(from, to); } catch (e) { throw wrap(e).within("roleSwap", this.callerLoc()); } };
    // genre(name, { camera, grid or ppm, scale, heads, dirs, states, contract, pitch, tones, ink, mix, checks }): a
    // profile as data; the file reads its fields, pxl check runs its checks on the assets that name it (genre: "fighting")
    env.genre = (name: unknown, spec: unknown) => {
      const loc = this.callerLoc(), had = typeof name === "string" ? this.genres.get(name) : undefined;
      // genre(name): its data, as card(name) gives a card's (a kit reads its profile's pitch from one place)
      if (spec === undefined && typeof name === "string" && name) {
        if (!had) throw new PxError(`genre '${name}' is no genre() defined before it${didYouMean(name, this.genres.keys())}`, loc);
        const { loc: _, ...g } = had; return g;
      }
      if (typeof name !== "string" || !name || !isPlainObject(spec)) throw new PxError('genre("fighting", { camera, grid, scale: { character: [tall, wide] }, heads, dirs, states, contract: { boxes }, pitch, checks: ["ground"] }), or genre(name): its data', loc);
      // (the same line again: the profile included twice, by a scene and by an entry it includes)
      if (had && had.loc === loc) { const { loc: _, ...g } = had; return g; }
      if (had) throw new PxError(`genre '${name}' is already defined at ${had.loc}`, loc);
      const { checks = [], scale, grid, ppm, mix } = spec as { checks?: unknown; scale?: unknown; grid?: unknown; ppm?: unknown; mix?: unknown };
      if (!(Array.isArray(checks) && checks.every((c) => GENRE_CHECKS.includes(c)))) throw new PxError(`genre '${name}': checks are some of ${GENRE_CHECKS.join(", ")}, got ${JSON.stringify(checks)}`, loc);
      if (!(grid === undefined || grid === null || (typeof grid === "number" && grid > 0))) throw new PxError(`genre '${name}': grid is a tile's px (16), or null for none, got ${JSON.stringify(grid)}`, loc);
      if (!(ppm === undefined || (typeof ppm === "number" && ppm > 0))) throw new PxError(`genre '${name}': ppm is its px a meter where it has no tile grid (HD-2D's 24), got ${JSON.stringify(ppm)}`, loc);
      if (!(mix === undefined || typeof mix === "boolean")) throw new PxError(`genre '${name}': mix: true declares densities mixed on purpose (HD-2D's sprites in a finer world), got ${JSON.stringify(mix)}`, loc);
      if (!(scale === undefined || (isPlainObject(scale) && Object.values(scale).every((b) => Array.isArray(b) && b.length === 2 && b.every((v) => typeof v === "number" && v > 0)))))
        throw new PxError(`genre '${name}': scale is a box per category, [tall, wide] in tiles (px with no grid): { character: [1.5, 1], tree: [2.5, 2] }, got ${JSON.stringify(scale)}`, loc);
      const g = { ...(spec as Record<string, unknown>), name, checks: checks as string[] };
      this.genres.set(name, { ...g, loc });
      return g;
    };
    // card(name, { is, cells: { "hd2d/24": "✓" | [status, asset] }, vary?, tiles?, category?, draw? }): a library entry's card, just
    // after what it describes (pxl lib reads the rest off a build); card(name): its data, as genre() gives it
    env.card = (given: unknown, spec?: unknown) => {
      const loc = this.callerLoc(), use = 'card("_lamp", { is: "what it is, a line", cells: { "hd2d/24": "✓" }, vary?, tiles?, category?, draw?, roles? }), or card(name): its data';
      if (typeof given !== "string" || !given) throw new PxError(use, loc);
      const builder = given.startsWith("make3d."), has = (n: string) => this.assets.has(n) || this.groups.has(n) || this.figures.has(n) || this.turnarounds.has(n) || this.fonts.has(n);
      if (spec === undefined) {
        const c = this.cards.get(builder ? given : this.resolve(given, undefined, (n) => this.cards.has(n)));
        if (!c) throw new PxError(`card '${given}' is no card() defined before it${didYouMean(given, this.cards.keys())}`, loc);
        return c.data;
      }
      const name = builder ? given : this.qualify(given), what = `card '${name}'`;
      if (!isPlainObject(spec)) throw new PxError(use, loc);
      checkKeys(what, spec, ["is", "cells", "vary", "tiles", "category", "draw", "roles"], loc);
      const had = this.cards.get(name);
      if (had) throw new PxError(`${what} is already defined at ${had.loc}`, loc);
      const kind = builder ? (makers[given.slice(7)] ? "builder" : undefined) : this.figures.has(name) ? "rig3d" : this.turnarounds.has(name) ? "turnaround"
        : this.assets.get(name)?.kind ?? (this.groups.has(name) ? "group" : this.fonts.has(name) ? "font" : undefined);
      if (!kind) throw new PxError(`${what}: ${builder ? `${given} is no builder (make3d.define)` : `'${name}' is no asset, group, rig3d figure, turnaround or font defined before it`}${didYouMean(builder ? given.slice(7) : name, builder ? Object.keys(makers) : [...this.assets.keys(), ...this.groups.keys(), ...this.figures.keys()])}`, loc);
      const { is, cells, vary, tiles, category, draw, roles } = spec as { is?: unknown; cells?: unknown; vary?: unknown; tiles?: unknown; category?: unknown; draw?: unknown; roles?: unknown };
      if (typeof is !== "string" || !is) throw new PxError(`${what}: is says what it is in a line (its silhouette, its parts, its look), got ${JSON.stringify(is)}`, loc);
      if (!isPlainObject(cells) || !Object.keys(cells).length) throw new PxError(`${what}: cells are where it exists, { "<camera>/<grid>": status or [status, asset] }: { "hd2d/24": "✓" }, got ${JSON.stringify(cells)}`, loc);
      const out: Card["cells"] = {};
      for (const [k, v] of Object.entries(cells)) {
        const m = CELL.exec(k), [status, asset] = Array.isArray(v) ? v : [v];
        if (!m || !CAMERAS.includes(m[1])) throw new PxError(`${what}: a cell is "<camera>/<density>", the camera one of ${CAMERAS.join(", ")}, the density a tile's px (16), px a meter (24ppm) or ? (drawn for one scene, neither), got "${k}"`, loc);
        if (!STATUSES.includes(status) || (Array.isArray(v) && (v.length !== 2 || typeof asset !== "string")))
          throw new PxError(`${what}: cell ${k} is a status, "✓" (approved), "◐" (a 3D render to look at) or "✎" (by hand over a 3D draft), or [status, asset], got ${JSON.stringify(v)}`, loc);
        const a = asset === undefined ? (builder ? undefined : name) : this.qualify(asset);
        if (a === undefined && status !== "◐") throw new PxError(`${what}: cell ${k} names no asset: only a builder's ◐ cell may (pxl lib draft draws it)`, loc);
        if (a !== undefined && !has(a)) throw new PxError(`${what}: cell ${k}'s asset '${a}' is no asset, group, figure or font defined before it${didYouMean(a, this.assets.keys())}`, loc);
        out[k] = { status, ...(a !== undefined ? { asset: a } : {}) };
      }
      if (!(vary === undefined || typeof vary === "string" || (isPlainObject(vary) && Object.entries(vary).every(([k, t]) => ["color", "part", "shape", "seed"].includes(k) && typeof t === "string"))))
        throw new PxError(`${what}: vary is what varies that its code doesn't show, a line, or one a channel: { color, part, shape, seed }, got ${JSON.stringify(vary)}`, loc);
      if ((tiles !== undefined || draw !== undefined || roles !== undefined) && !builder) throw new PxError(`${what}: tiles, draw and roles are a builder's (make3d.<name>): its box in tiles, its drawing call's options, its materials by role`, loc);
      if (!(roles === undefined || (isPlainObject(roles) && Object.values(roles).every((m) => Array.isArray(m) && m.every((n) => typeof n === "string" && n)))))
        throw new PxError(`${what}: roles are its materials by role, { leaf: ["oak_summer"], bark: ["bark"] } (a material named as a role is that role), got ${JSON.stringify(roles)}`, loc);
      const pos = (t: unknown) => typeof t === "number" && t > 0;
      if (!(tiles === undefined || pos(tiles) || (Array.isArray(tiles) && tiles.length === 2 && tiles.every(pos)))) throw new PxError(`${what}: tiles is its box in tiles, [tall, wide] ([2.5, 2.5]), or how many tall alone (2.5), got ${JSON.stringify(tiles)}`, loc);
      if (!(draw === undefined || isPlainObject(draw))) throw new PxError(`${what}: draw is its drawing call's options ({ mats, surface, light }), got ${JSON.stringify(draw)}`, loc);
      if (!(category === undefined || (typeof category === "string" && /^\w+$/.test(category)))) throw new PxError(`${what}: category is a key of a genre's scale (tree, bush, rock, lamp, house, character), got ${JSON.stringify(category)}`, loc);
      const data = { ...(spec as Record<string, unknown>), name };
      this.cards.set(name, { name, kind, is, cells: out, ...(vary !== undefined ? { vary: vary as Card["vary"] } : {}), ...(tiles !== undefined ? { tiles: tiles as Card["tiles"] } : {}), ...(category !== undefined ? { category: category as string } : {}), ...(draw !== undefined ? { draw: draw as Record<string, unknown> } : {}), ...(roles !== undefined ? { roles: roles as Card["roles"] } : {}), loc, ns: this.ns, data });
      return data;
    };
    // procedural texture, the same in every file: hash(i, j), vnoise(x, y), fbm(x, y, octaves), bayer(x, y)
    // (a third number, a seed, makes another draw at the same point: hash(i, j, 1), hash(i, j, 2); two as they always were)
    env.hash = (...a: number[]) => {
      if (a.length < 2 || a.length > 3) throw new PxError(`hash(i, j) or hash(i, j, seed): a number in [0, 1) for a lattice point, got ${a.length} numbers`);
      return a.length === 2 ? latticeHash(a[0], a[1]) : latticeHash(Math.floor(latticeHash(a[0], a[1]) * 2147483648), a[2]);
    };
    env.vnoise = vnoise;
    env.fbm = fbm;
    env.fbmLoop = fbmLoop;
    env.bayer = bayer;
    env.seamless = seamless;
    // vectors as arrays: vec.add, sub, mul, dot, cross, len, unit
    env.vec = vec;
    // a ground as a polyline: profile([x0, y0, x1, y1, ...])(x) its row there
    env.profile = (pts: unknown) => { try { return profile(pts as number[]); } catch (e) { throw wrap(e).within("profile", this.callerLoc()); } };
    // a path as a polyline: lane([x0, y0, ...], { round })(x, y) how far along it and to its side, [s, u]
    env.lane = (pts: unknown, o: unknown = {}) => { try { return lane(pts as number[], o as { round?: number }); } catch (e) { throw wrap(e).within("lane", this.callerLoc()); } };
    // shapes in meters for solids() and shadows(): solid.stick, blob, box, cone, poly
    env.solid = solid;
    // a model for mesh(): faces, strips, lofts and boxes in meters, each of a material
    // model.turn(faces, c, axis, th, lift) and model.turnPoint(p, ...): a hull on its bob and what rides it
    env.model = Object.assign(() => model(), { turn: turnFaces, turnPoint });
    // pure(data, fn): fn rebuilt in a scope of Math and its data alone (src/node/pure.ts), so a field drawn of it is kept by its key
    env.pure = (data: Record<string, unknown>, fn: (...a: never[]) => unknown) => {
      if (!bare.pure) throw new PxError("pure() needs Node (its bare scope)", this.callerLoc());
      try { return bare.pure(data, fn); } catch (e) { throw wrap(e).within("pure", this.callerLoc()); }
    };
    // fields in 3D, in meters: sdf.sphere(r), .union(...), .bend(k), ... drawn by surface(); sdf.size(field, { view, ppm }) a sprite's size for it
    // sdf.voxels(field, { size, clock }) a voxel grid, sdf.mesh(field, { size, clock }) a mesh by surface nets
    env.sdf = {
      ...sdf, size: (f: unknown, o: { ppm?: number } = {}) => surfaceSize((atPpm(f, o?.ppm ?? 16)?.field ?? f) as never, o as never),
      voxels: (f: unknown, o: unknown = {}) => { try { return voxelize(f, o as never); } catch (e) { throw wrap(e).within("sdf.voxels", this.callerLoc()); } },
      mesh: (f: unknown, o: unknown = {}) => { try { return surfaceNets(f, o as never); } catch (e) { throw wrap(e).within("sdf.mesh", this.callerLoc()); } },
      splats: (f: unknown, o: unknown = {}) => {
        try {
          if (typeof f === "string") {
            if (/\.ply$/i.test(f)) {
              if (!this.binHook) throw new PxError("sdf.splats(path) needs an art file on disk");
              return parsePlySplats(this.binHook(f), (o ?? {}) as never);
            }
            if (/\.(glb|gltf|obj|stl)$/i.test(f)) {
              if (!this.model3dHook) throw new PxError("sdf.splats(model) needs an art file on disk");
              return this.model3dHook(f, (o ?? {}) as Record<string, unknown>);
            }
            throw new PxError(`sdf.splats(path): expected a .ply, .glb, .gltf, .obj, or .stl file path, got ${JSON.stringify(f)}`);
          }
          return makeSplats(f, o as never);
        } catch (e) { throw wrap(e).within("sdf.splats", this.callerLoc()); }
      },
      scatter: (f: unknown, o: unknown = {}) => { try { return scatter(f, o as never); } catch (e) { throw wrap(e).within("sdf.scatter", this.callerLoc()); } },
    };
    // make3d.tree({ canopy, twist, wind, ... }) and the rest: builders with semantic parameters (builders.ts);
    // make3d.define(name, fn, { params, wind }) adds the file's own, for its worlds and as make3d.<name>
    const makers: Record<string, (p: Record<string, unknown>) => Built> = { ...BUILDERS };
    // (one that takes a ppm and isn't given one: drawn, it is made again at the drawing call's)
    const make = (k: string) => (o: unknown = {}) => { try { return remakeable(makers[k](o as never), makers[k], o as never); } catch (e) { throw wrap(e).within(`make3d.${k}`, this.callerLoc()); } };
    const m3: Record<string, unknown> = Object.fromEntries(Object.keys(BUILDERS).map((k) => [k, make(k)]));
    m3.define = (name: unknown, fn: unknown, o: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(o)) throw new PxError('make3d.define("name", (params) => ({ field }), { params: { size: [0.3, 2], season: ["summer", "bare"] }, wind })');
        checkKeys("make3d.define", o, ["params", "wind"]);
        if (typeof name === "string" && makers[name] && !BUILDERS[name]) throw new PxError(`make3d.${name} is already defined`);
        makers[name as string] = defineBuilder(name, fn, o as never);
        m3[name as string] = make(name as string);
        this.builders.set(name as string, { params: (o as { params?: Record<string, unknown> }).params, loc });
      } catch (e) { throw wrap(e).within("make3d.define", loc); }
    };
    // make3d.px: texture in screen px (a cluster's px across, grain, marks apart, an edge, a leaf), what builders given a ppm hold to
    m3.px = Object.freeze({ ...PX });
    env.make3d = m3;
    // world3d({ seed, wind, parts }): a scene of named parts (world3d.ts); world.edit({ "part.param": v }), world.changed(other)
    env.world3d = (spec: unknown) => {
      const loc = this.callerLoc();
      try { const world = new World(spec as never, makers); this.worlds.push({ world, loc }); return world; } catch (e) { throw wrap(e).within("world3d", loc); }
    };
    // expect3d(name, world, rules, { frames }): rules over the loop, run by pxl check
    env.expect3d = (name: unknown, world: unknown, rules: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      if (typeof name !== "string" || !(world instanceof World) || !Array.isArray(rules) || !isPlainObject(opts)) throw new PxError('expect3d("name", world, [{ above: ["oak.canopy", "oak.trunk"] }, { on: ["rock", "ground"] }, ...], { frames })', loc);
      checkKeys(`expect3d '${name}'`, opts, ["frames", "ms"], loc);
      this.expects.push({ name, world, rules: rules as Rule[], frames: (opts as { frames?: number }).frames ?? 8, ms: (opts as { ms?: number }).ms ?? 3600, loc });
    };
    // export3d(name, grid or mesh, { mats, as }): .vox, .obj, .glb written by build; a function of the
    // clock and frames: n, the loop's moments (an animated .glb, a file a moment for the others)
    env.export3d = (name: unknown, thing: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      const USAGE = 'export3d("name", sdf.voxels(field, { size }), sdf.mesh(field, { size }) or sdf.splats(field, { spacing }), { mats: { name: ramp }, as: ["vox"], ["obj", "glb"] or ["ply"] }), or a function of the clock, (c) => sdf.mesh(field, { size, clock: c }), with { frames: n, fps }';
      if (typeof name !== "string" || !name || !isPlainObject(opts)) throw new PxError(USAGE, loc);
      checkKeys(`export3d '${name}'`, opts, ["mats", "as", "frames", "fps"], loc);
      const { mats = this.look3d?.mats ?? {}, frames, fps = 8 } = opts as { mats?: Record<string, unknown>; frames?: number; fps?: number };
      const kind = (t: unknown) => (t instanceof Voxels ? "a grid" : t instanceof Mesh3 ? "a mesh" : t instanceof Splats ? "splats" : undefined);
      let make: ((f: number) => unknown) | undefined;
      if (typeof thing === "function") {
        if (!(Number.isInteger(frames) && frames! >= 2) || !(fps > 0)) throw new PxError(`export3d '${name}': a function of the clock is made at frames: n moments of its loop (2 or more, fps 8 unless given), got ${JSON.stringify({ frames, fps })}`, loc);
        const f0 = thing as (c: unknown) => unknown;
        make = (f) => { const t = f0({ t: (f * 1000) / fps, phase: f / frames!, frame: f, frames }); if (kind(t) !== kind(first)) throw new PxError(`export3d '${name}': its function gave ${kind(t) ?? JSON.stringify(t)} at frame ${f}, ${kind(first)} at frame 0`, loc); return t as Voxels | Mesh3 | Splats; };
        const first = f0({ t: 0, phase: 0, frame: 0, frames });
        thing = first;
      } else if (frames !== undefined) throw new PxError(`export3d '${name}': frames is for a function of the clock, (c) => sdf.mesh(field, { size, clock: c })`, loc);
      if (!kind(thing)) throw new PxError(USAGE, loc);
      const T = thing as Voxels | Mesh3 | Splats, as = ((opts as { as?: unknown }).as ?? (T instanceof Voxels ? ["vox"] : T instanceof Splats ? ["ply"] : ["obj", "glb"])) as unknown;
      const splat = T instanceof Splats;
      if (!Array.isArray(as) || !as.length || as.some((f) => !["vox", "obj", "glb", "ply"].includes(f)) || (!(T instanceof Voxels) && as.includes("vox")) || splat !== as.includes("ply") || (splat && as.length > 1))
        throw new PxError(`export3d '${name}': as is a list of "vox" (a voxel grid), "obj", "glb" (a grid or a mesh), or ["ply"] (splats), got ${JSON.stringify(as)}`, loc);
      // each material's color: a light middle tone of its ramp (what another tool lights itself)
      const paint = (t: Voxels | Mesh3 | Splats) => {
        const ramps = t.mats.map((m) => {
          const spec = mats[m] ?? Object.values(mats)[0] ?? this.pal.ramps[0];
          const keys = typeof spec === "string" ? [...spec] : Array.isArray(spec) ? spec : isPlainObject(spec) && "ramp" in spec ? [...(spec as { ramp: string })["ramp"]] : undefined;
          const cs = (keys ?? []).map((k) => this.pal.resolve(k));
          if (!cs.length || cs.some((c) => c === null || c === undefined)) throw new PxError(`export3d '${name}': material '${m || "(none)"}' needs a ramp in mats (it has: ${Object.keys(mats).join(", ") || "none"})`, loc);
          return cs as Color[];
        });
        return { ramps, colors: ramps.map((r) => r[Math.ceil((r.length - 1) * 0.6)]) };
      };
      const { colors, ramps } = paint(T);
      if (this.models.some((x) => x.name === name)) throw new PxError(`export3d '${name}' is already defined`, loc);
      // the other moments made when build writes them (check and shot don't)
      const moments = make ? () => Array.from({ length: frames! }, (_, f) => (f ? make!(f) : T)) as (Voxels | Mesh3 | Splats)[] : undefined;
      this.models.push({ name, thing: T, colors, ramps, as: as as ("vox" | "obj" | "glb" | "ply")[], loc, ...(moments ? { frames: moments, fps, paint } : {}) });
    };
    // look3d({ light, mats }): what the 3D ops (mesh's light, surface, voxels, volume, splats, decal, draw3d, export3d) take when a call doesn't say it
    env.look3d = (o: unknown) => {
      const loc = this.callerLoc(), L = (o ?? {}) as { light?: unknown; mats?: unknown };
      if (!isPlainObject(o)) throw new PxError("look3d({ light: [x, y, z], mats: { name: ramp } }): the 3D ops' light and materials when a call doesn't give them", loc);
      checkKeys("look3d", o, ["light", "mats"], loc);
      if (L.light !== undefined && !(Array.isArray(L.light) && L.light.length === 3 && L.light.every(Number.isFinite))) throw new PxError(`look3d: light is the way toward it, [x, y, z], got ${JSON.stringify(L.light)}`, loc);
      if (L.mats !== undefined && !isPlainObject(L.mats)) throw new PxError(`look3d: mats is { name: ramp }, got ${JSON.stringify(L.mats)}`, loc);
      this.look3d = { ...this.look3d, ...(L.light ? { light: L.light as number[] } : {}), ...(L.mats ? { mats: L.mats as Record<string, unknown> } : {}) };
    };
    // perspective({ w, horizon, eye, fov | focal, vp, yaw, pitch }) or ({ w, h, pitch, fov, ppm }): ground(x, z, up), at(col, row), scale(z, x, up), vanish(angle), vertical(), aim(mid, up)
    env.perspective = (view: unknown) => {
      try { return perspective(view as View); } catch (e) { throw wrap(e).within("perspective", this.callerLoc()); }
    };
    // road(sections, loop)(s): a road laid out once, at s m along the sections ahead as perspective()'s bend and the heading
    env.road = (sections: unknown, loop: unknown) => {
      try { return road(sections as [number, number][], loop as number); } catch (e) { throw wrap(e).within("road", this.callerLoc()); }
    };
    env.ik = (a: unknown, b: unknown, target: unknown, bend: unknown = 1) => {
      try { return ik(a as number, b as number, target as [number, number], bend as number); } catch (e) { throw wrap(e).within("ik", this.callerLoc()); }
    };
    // has("name"): is there an asset or a group of that name yet (a generated part made once)
    env.has = (name: unknown) => typeof name === "string" && (this.assets.has(this.resolve(name)) || this.groups.has(this.resolve(name)));
    // sockets("name"): an asset's sockets from where a stamp puts it (its pivot), read as the file loads (a route's point on a prop's top)
    env.sockets = (name: unknown) => {
      if (typeof name !== "string" || !this.assets.has(this.resolve(name))) throw new PxError(`sockets: the name of an asset defined so far, got ${JSON.stringify(name)}`, this.callerLoc());
      const img = this.image(name, 0, 0, false), [px, py] = img.pivot ?? [0, 0];
      return Object.fromEntries(Object.entries(img.sockets ?? {}).map(([k, [x, y]]) => [k, [x - Math.floor(px), y - Math.floor(py)]]));
    };
    // timeline("name"): an anim's frames as an engine reads them, in playback order (a still: one), each { ms, w, h, pivot,
    // bounds, boxes, data }, not its pixels (bounds: the drawn pixels' box); read when called, as the file loads or from a
    // scene's function (a fight played from them)
    env.timeline = (name: unknown) => {
      if (typeof name !== "string" || !this.has(name)) throw new PxError(`timeline: the name of an asset defined so far, got ${JSON.stringify(name)}`, this.callerLoc());
      const pick = this.candidates(name)[0];
      // (every frame of it read: handed out to the workers, if any)
      this.handOut(pick);
      const tl = this.timeline(pick), ms = tl ? tl.durations ?? Array.from({ length: Math.round(tl.loop / tl.step) }, () => tl.step) : [0];
      let t = 0;
      return ms.map((d) => {
        const im = this.image(pick, 0, t, false), b = im.bounds();
        t += d;
        return { ms: d, w: im.w, h: im.h, ...(im.pivot ? { pivot: [...im.pivot] } : {}), ...(b ? { bounds: [b.x, b.y, b.w, b.h] } : {}), ...(im.boxes ? { boxes: structuredClone(im.boxes) } : {}), ...(im.info ? { data: structuredClone(im.info) } : {}) };
      });
    };
    env.figure = (h: unknown, heads?: unknown) => {
      try { return figure(h as number, heads as number | undefined); } catch (e) { throw wrap(e).within("figure", this.callerLoc()); }
    };
    env.rig = (name: unknown, opts: unknown, ...retouch: unknown[]) => {
      const loc = this.callerLoc();
      if (typeof name !== "string" || !name || !isPlainObject(opts)) throw new PxError('rig("name", { w, h, facing, slots: { torso: { at, size }, ... } }, ...retouch items)', loc);
      const { slots, guide = true, parts, light, turn, far, ...rest } = opts as Record<string, unknown>;
      const rig = readRig(name, rest.facing, slots, parts, light, far, loc);
      checkKeys(`rig '${name}'`, rest, ASSET_OPTS.sprite.filter((k) => !["base", "frame", "png", "normals", "area", "key", "palettize", "shrink", "flip", "rot", "angle", "mx", "my"].includes(k)), loc);
      const layer = (n: string, o: LayerOpts, items: Item[]): Layer => ({ __layer: true, name: n, opts: o, items, loc });
      const stampOp = (...args: unknown[]): Op => ({ __op: true, name: "stamp", args, loc });
      // the retouch is a sprite of its own, the rig's size, so a turned rig can stamp it mirrored
      const touch = `_${name}_retouch`;
      if (retouch.length) define("sprite", touch, [{ w: rest.w, h: rest.h }, ...checkItems(`rig '${name}' retouch`, retouch, loc)]);
      const make = (r: RigDef, o: Record<string, unknown>, flip: boolean) => {
        const items: Item[] = [layer("parts", {}, [(c: Canvas) => drawParts(r, c)])];
        if (guide) items.push(layer("skeleton", { ref: true }, [(c: Canvas) => drawGuide(r, c)]));
        if (retouch.length) items.push(layer("retouch", {}, [stampOp(touch, 0, 0, flip ? { flip: "x" } : {})]));
        define("sprite", r.name, [o, ...items]);
        this.rigs.set(this.qualify(r.name), r);
      };
      make(rig, rest, false);
      if (turn === undefined) return;
      // turned: the same rig mirrored, facing the other way; and both side by side
      const W = rest.w as number, H = rest.h as number;
      // turn: "name", or { name, parts: ["knight_", "knight_l_"] } when slots name their parts (shared
      // by many rigs): the turned rig looks each one up under the other prefix
      const tn = isPlainObject(turn) ? (turn as { name?: unknown }).name : turn, tp = isPlainObject(turn) ? (turn as { parts?: unknown }).parts : undefined;
      if (typeof tn !== "string" || !tn) throw new PxError(`rig '${name}': turn names the rig facing the other way (e.g. turn: "${name}_l", or { name, parts: ["a_", "a_l_"] }), got ${JSON.stringify(turn)}`, loc);
      if (isPlainObject(turn)) checkKeys(`rig '${name}' turn`, turn, ["name", "parts"], loc);
      if (tp !== undefined && !(Array.isArray(tp) && tp.length === 2 && tp.every((x) => typeof x === "string")))
        throw new PxError(`rig '${name}': turn.parts maps part names by prefix: [from, to] (e.g. ["knight_", "knight_l_"]), got ${JSON.stringify(tp)}`, loc);
      if (!(Number.isInteger(W) && Number.isInteger(H))) throw new PxError(`rig '${name}': turn needs { w, h }`, loc);
      const t = turnRig(rig, tn, W, tp as [string, string] | undefined), pv = rest.pivot, mp = (p: unknown) => (Array.isArray(p) ? [W - p[0], p[1]] : p);
      const so = rest.sockets as Record<string, [number, number]> | undefined;
      make(t, { ...rest, facing: t.facing, pivot: mp(pv), ...(so ? { sockets: Object.fromEntries(Object.entries(so).map(([k, p]) => [k, mp(p)])) } : {}) }, true);
      define("sprite", `${name}_turnaround`, [{ w: 2 * W + 4, h: H }, (c: Canvas) => { c.put(c.asset(name), 0, 0); c.put(c.asset(tn), W + 4, 0); }]);
    };

    /** Screen position [sx, sy] of a 2:1 isometric tile coordinate (x, y, z), matching isobox(). */
    env.iso = (x: unknown, y: unknown, z: unknown = 0, size: unknown = 16, at: unknown = [0, 0]): [number, number] => {
      if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number" || typeof size !== "number" || !(size > 0) || !Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite))
        throw new PxError(`iso(x, y, z = 0, size = 16, at = [0, 0]): invalid arguments`, this.callerLoc());
      return [at[0] + ((x - y) * size) / 2, at[1] + ((x + y) * size) / 4 - (z * size) / 2];
    };
    /** Parametric 24h lighting & atmosphere bundle (`0..1` or `"dawn" | "noon" | "golden" | "dusk" | "night"`). */
    env.timeOfDay = (t: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('timeOfDay(t, { side?, azimuth?, elevation?, haze? })');
        checkKeys("timeOfDay", opts, ["side", "azimuth", "elevation", "haze"]);
        return timeOfDay(t as number | string, opts as TimeOfDayOpts);
      } catch (e) { throw wrap(e).within("timeOfDay", loc); }
    };

    for (const name of [...OPS, "clip", "deform", "lighting", "glow", "post"]) {
      env[name] = (...args: unknown[]): Op => {
        const loc = this.callerLoc();
        // stamp(name, { beside: [...] }): placed by its relation alone, at no offset
        if (name === "stamp" && isPlainObject(args[1])) args = [args[0], 0, 0, args[1], ...args.slice(2)];
        // relight({ light, reach, ... }): allow omitting the optional region argument
        if (name === "relight" && isPlainObject(args[0])) args = [undefined, args[0], ...args.slice(1)];
        try {
          checkArgs(name, args);
          const o = name === "mesh" ? args[3] : name === "surface" || name === "voxels" || name === "volume" || name === "splats" || name === "draw3d" ? args[1] : args[args.length - 1];
          if (OP_OPTS[name] && isPlainObject(o)) checkKeys(name, o, OP_OPTS[name]);
        } catch (e) { throw wrap(e).within(name, loc); }
        if (name === "clip") checkItems("clip", args.slice(1), loc);
        if (name === "deform") checkItems("deform", args.slice(1), loc);
        // post's lut names a .cube file next to the art file: read once, here
        if (name === "post" && isPlainObject(args[0]) && args[0].lut !== undefined) {
          try { args = [{ ...args[0], lut: this.cube(args[0].lut) }]; } catch (e) { throw wrap(e).within(name, loc); }
        }
        return { __op: true, name, args, loc };
      };
    }
    // pose("pose.json" | { name: [x, y, score] }, opts): joints from a pose detector, drawn as a guide.
    env.pose = (src: unknown, opts: unknown = {}): Op => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('pose("pose.json", { x, y, scale, color, joint, min, bones })');
        checkKeys("pose", opts, ["x", "y", "scale", "color", "joint", "min", "bones", "sides"]);
        let data = src;
        if (typeof src === "string") {
          if (!this.readHook) throw new PxError("pose files need an art file on disk");
          try { data = JSON.parse(this.readHook(src)); } catch (e) { throw e instanceof PxError ? e : new PxError(`${src}: not JSON (${(e as Error).message})`); }
        }
        return { __op: true, name: "pose", args: [readJoints(data), opts], loc };
      } catch (e) { throw wrap(e).within("pose", loc); }
    };
    // model3d("model.glb" | handle, opts): render static or animated/skinned .glb/.obj/.stl directly to pixel art (+ _n.png + _e.png)
    const resolveModelSrc = (src: unknown, opts: Record<string, unknown>, loc?: string): Model3DSource | Model3DMesh => {
      if (typeof src === "string") {
        try { return this.loadModel3d(src, opts); }
        catch (e) { throw wrap(e).within("model3d", loc); }
      }
      if (src && typeof src === "object" && ("__model3d" in src || ("verts" in src && "tris" in src))) return src as Model3DSource | Model3DMesh;
      throw new PxError('model3d("model.glb" | handle, { clip?, heading?, pitch?, scale?, mats?, palette?, vote?, normals?, emit?, outline? })', loc);
    };
    const model3dOp = (src: unknown, opts: unknown = {}): Op => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('model3d("model.glb", { clip?, heading?, pitch?, scale?, mats?, palette?, vote?, normals?, emit?, outline? })');
        checkKeys("model3d", opts, OP_OPTS.model3d);
        const loaded = resolveModelSrc(src, opts, loc);
        return { __op: true, name: "model3d", args: [loaded, opts], loc };
      } catch (e) { throw wrap(e).within("model3d", loc); }
    };
    env.model3d = Object.assign(model3dOp, {
      load: (path: unknown, opts: unknown = {}) => {
        const loc = this.callerLoc();
        try {
          if (typeof path !== "string" || !path) throw new PxError('model3d.load("model.glb", { up? })');
          if (!isPlainObject(opts)) throw new PxError('model3d.load("model.glb", { up? })');
          checkKeys("model3d.load", opts, ["up", "clip", "t", "phase"]);
          return resolveModelSrc(path, opts, loc) as Model3DSource;
        } catch (e) { throw wrap(e).within("model3d.load", loc); }
      },
      faces: (src: unknown, opts: unknown = {}) => {
        const loc = this.callerLoc();
        try {
          if (!isPlainObject(opts)) throw new PxError('model3d.faces("model.glb", { clip?, t?, phase?, up?, scale?, at?, yaw?, mats?, ramp? })');
          checkKeys("model3d.faces", opts, ["clip", "t", "phase", "up", "scale", "at", "yaw", "mats", "ramp"]);
          const loaded = resolveModelSrc(src, opts, loc);
          return modelToMeshFaces(loaded, this.pal, opts as Model3DFacesOpts);
        } catch (e) { throw wrap(e).within("model3d.faces", loc); }
      },
      turnaround: (name: unknown, src: unknown, opts: unknown = {}) => {
        const loc = this.callerLoc();
        try {
          if (typeof name !== "string" || !name || !isPlainObject(opts))
            throw new PxError('model3d.turnaround("name", "model.glb", { w, h, n?, headings?, frames?, fps?, clip?, pitch?, ... })');
          const {
            w = 48, h = 48, n = 8, headings, frames, fps = 10, pivot = "bottom",
            outline: assetOutline, selout, floor, loop,
            ...renderOpts
          } = opts as Record<string, unknown>;
          checkKeys(`model3d.turnaround '${name}'`, renderOpts, OP_OPTS.model3d);
          const loaded = resolveModelSrc(src, renderOpts, loc);
          const dirs: { label: string; deg: number }[] = Array.isArray(headings)
            ? (headings as (string | number)[]).map((hd) => ({
                label: typeof hd === "string" ? hd.toLowerCase() : String(hd),
                deg: typeof hd === "number" ? hd : ({ n: 0, nne: 22.5, ne: 45, ene: 67.5, e: 90, ese: 112.5, se: 135, sse: 157.5, s: 180, ssw: 202.5, sw: 225, wsw: 247.5, w: 270, wnw: 292.5, nw: 315, nnw: 337.5 }[hd.toLowerCase()] ?? 180),
              }))
            : n === 4 ? [{ label: "s", deg: 180 }, { label: "w", deg: 270 }, { label: "n", deg: 0 }, { label: "e", deg: 90 }]
            : n === 8 ? [{ label: "s", deg: 180 }, { label: "sw", deg: 225 }, { label: "w", deg: 270 }, { label: "nw", deg: 315 }, { label: "n", deg: 0 }, { label: "ne", deg: 45 }, { label: "e", deg: 90 }, { label: "se", deg: 135 }]
            : n === 16 ? COMPASS.map((label, i) => ({ label, deg: i * 22.5 }))
            : Array.from({ length: Number(n) || 8 }, (_, i) => ({ label: String(i), deg: (i * 360) / (Number(n) || 8) }));
          const animated = typeof frames === "number" && frames > 1;
          const names: string[] = [];
          for (const d of dirs) {
            const aname = `${name}_${d.label}`;
            names.push(aname);
            const item: Op = { __op: true, name: "model3d", args: [loaded, { ...renderOpts, heading: d.deg }], loc };
            const baseOpts: Record<string, unknown> = {
              w, h, pivot,
              ...(assetOutline !== undefined && assetOutline !== "self" ? { outline: assetOutline } : {}),
              ...(selout !== undefined ? { selout } : {}),
              ...(floor !== undefined ? { floor } : {}),
              ...(loop !== undefined ? { loop } : {}),
            };
            if (assetOutline === "self") (item.args[1] as Model3DRenderOpts).outline = "self";
            if (animated) define("anim", aname, [{ ...baseOpts, frames, fps }, item]);
            else define("sprite", aname, [baseOpts, item]);
          }
          this.groups.set(this.qualify(name), { name: this.qualify(name), members: names.map((x) => this.qualify(x)), loc });
        } catch (e) { throw wrap(e).within("model3d.turnaround", loc); }
      },
    });
    // ability(phases, opts) and emitter(opts): a spell's phases on the clock, and seeded particles (vfx.ts)
    env.ability = (phases: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError("ability(phases, { start, events })");
        checkKeys("ability", opts, ["start", "events"]);
        return ability(phases as never, opts as never);
      } catch (e) { throw wrap(e).within("ability", loc); }
    };
    // route(opts, steps): a figure's legs and holds on the clock; turnToward(anim, at, target, opts): one turning to another (vfx.ts)
    env.route = (opts: unknown, steps: unknown) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError("route({ pace, origin, ground, climb, walk, idle, loop, round, px, gravity, rise, air, hang, landing }, [[x, z], ...steps])");
        checkKeys("route", opts, ["pace", "origin", "ground", "climb", "walk", "idle", "loop", "round", "px", "gravity", "rise", "air", "hang", "landing"]);
        return route(opts as never, steps as never);
      } catch (e) { throw wrap(e).within("route", loc); }
    };
    env.turnToward = (anim: unknown, at: unknown, target: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('turnToward("mo_idle", [x, z], target, { every, rest, within, from, frame })');
        checkKeys("turnToward", opts, ["every", "rest", "within", "from", "frame"]);
        return turnToward(anim as never, at as never, target, opts as never);
      } catch (e) { throw wrap(e).within("turnToward", loc); }
    };
    // tween(keys, { moments }): values keyed in time, at(t); unroll(runs): [frames, value] runs as a value a frame (vfx.ts)
    env.tween = (keys: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('tween([{ t: 0, ...values }, { t: 4, ... }], { moments: ["smear"] })');
        checkKeys("tween", opts, ["moments"]);
        return tween(keys as never, opts as never);
      } catch (e) { throw wrap(e).within("tween", loc); }
    };
    env.unroll = (runs: unknown) => { try { return unroll(runs as never); } catch (e) { throw wrap(e).within("unroll", this.callerLoc()); } };
    env.follow = (values: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError("follow(values, { damp, peak })");
        checkKeys("follow", opts, ["damp", "peak"]);
        return follow(values as number[], opts as never);
      } catch (e) { throw wrap(e).within("follow", loc); }
    };
    env.emitter = (opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError("emitter({ at, rate | burst, from, to, life, speed, angle, spread, gravity, drag, loop, seed })");
        checkKeys("emitter", opts, ["at", "rate", "burst", "from", "to", "life", "speed", "angle", "spread", "gravity", "drag", "loop", "seed"]);
        return emitter(opts as never);
      } catch (e) { throw wrap(e).within("emitter", loc); }
    };
    // spell(element, tier, { from, to, ... }): a whole cast of an element at a tier (spells.ts), drawn by cast()
    env.spell = (el: unknown, tier: unknown, opts: unknown = {}) => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError('spell("fire", 1 | 2 | 3, { from: [x, y], to: [x, y], ground, start, seed, ... })');
        checkKeys("spell", opts, SPELL_OPTS);
        return spell(el as never, tier as never, opts as never);
      } catch (e) { throw wrap(e).within("spell", loc); }
    };
    // chain(anchors, opts): hair / tail points per frame, following the anchors with lag (chain.ts).
    env.chain = (anchors: unknown, opts: unknown = {}): number[][][] => {
      const loc = this.callerLoc();
      try {
        if (!isPlainObject(opts)) throw new PxError("chain(anchors, { links, length, gravity, drag, rest, stiff, follow, step, max, move, steps, loops })");
        checkKeys("chain", opts, ["links", "length", "gravity", "drag", "rest", "stiff", "follow", "step", "max", "move", "steps", "loops"]);
        return chain(anchors as [number, number][], opts as ChainOpts);
      } catch (e) { throw wrap(e).within("chain", loc); }
    };
    // motion("walk.json", { dir, scale, at }): a motion guide's frames for one direction, as joints
    // to draw with pose() in an anim and to place parts with.
    env.motion = (src: unknown, opts: unknown = {}): Motion => {
      const loc = this.callerLoc();
      try {
        if (typeof src !== "string") throw new PxError('motion("walk.json", { dir: "SE", scale: 0.25, at: [x, y] })');
        if (!isPlainObject(opts)) throw new PxError("motion: options must be { dir, scale, at }");
        checkKeys("motion", opts, ["dir", "scale", "at"]);
        if (!this.readHook) throw new PxError("motion files need an art file on disk");
        let data: unknown;
        try { data = JSON.parse(this.readHook(src)); } catch (e) { throw e instanceof PxError ? e : new PxError(`${src}: not JSON (${(e as Error).message})`); }
        return readMotion(data, opts as { dir?: string; scale?: number; at?: [number, number] });
      } catch (e) { throw wrap(e).within("motion", loc); }
    };
    return env;
  }

  // ---------------------------------------------------------------- resolving

  /**
   * A font's glyphs as rows of "#" / ".", cut from its asset once. Each glyph is trimmed to its
   * opaque columns (a proportional font); a space not in `chars` is half a cell wide. `mono`: every
   * glyph centered in the widest one's width, so a score or a timer keeps its place as it counts.
   */
  /** post()'s lut: "dusk.cube" or a strip "dusk.png" (a file next to the art file), or { cube: "dusk.cube", amount }, read into a LUT once. */
  cube(spec: unknown): Lut | { cube: Lut; amount?: number } {
    const file = typeof spec === "string" ? spec : isPlainObject(spec) && typeof spec.cube === "string" ? spec.cube : undefined;
    if (file === undefined) throw new PxError(`lut is a .cube file ("dusk.cube") or a LUT strip ("dusk.png", 256x16), or { cube: "dusk.cube", amount (0..1) }, got ${JSON.stringify(spec)}`);
    if (isPlainObject(spec)) checkKeys("lut", spec, ["cube", "amount"]);
    const strip = /\.png$/i.test(file);
    if (!(strip ? this.pngHook : this.readHook)) throw new PxError(`${strip ? "LUT strips" : ".cube files"} need an art file on disk`);
    let lut = this.cubes.get(file);
    if (!lut) this.cubes.set(file, (lut = strip ? readStrip(this.pngHook!(file), file) : readCube(this.readHook!(file), file)));
    return typeof spec === "string" ? lut : { ...(spec as object), cube: lut };
  }
  private cubes = new Map<string, Lut>();

  glyphs(font: string): (ch: string) => string[] {
    font = this.resolve(font, undefined, (n) => this.fonts.has(n));
    const hit = this.glyphCache.get(font);
    if (hit) return hit;
    const f = this.fonts.get(font);
    if (!f) throw new PxError(`unknown font '${font}'${didYouMean(font, [...this.fonts.keys()])}`);
    const img = this.image(this.resolve(f.asset, f.ns ?? ""), 0, 0, false), cols = f.cols ?? Math.max(1, Math.floor(img.w / f.w));
    const map = new Map<string, string[]>();
    [...f.chars].forEach((ch, i) => {
      const x0 = (i % cols) * f.w, y0 = Math.floor(i / cols) * f.h;
      let rows = Array.from({ length: f.h }, (_, y) => Array.from({ length: f.w }, (_, x) => (img.get(x0 + x, y0 + y) !== TRANSPARENT ? "#" : ".")).join(""));
      const used = [...Array(f.w).keys()].filter((x) => rows.some((r) => r[x] === "#"));
      if (used.length) rows = rows.map((r) => r.slice(used[0], used[used.length - 1] + 1));
      map.set(ch, rows);
    });
    if (f.mono) {
      const m = Math.max(...[...map.values()].map((r) => r[0].length));
      for (const [ch, rows] of map) { const l = (m - rows[0].length) >> 1; map.set(ch, rows.map((r) => ".".repeat(l) + r + ".".repeat(m - rows[0].length - l))); }
      if (!map.has(" ")) map.set(" ", Array(f.h).fill(".".repeat(m)));
    }
    if (!map.has(" ")) map.set(" ", Array(f.h).fill(".".repeat(Math.ceil(f.w / 2))));
    const g = (ch: string) => {
      const rows = map.get(ch) ?? map.get(ch.toUpperCase()) ?? map.get(ch.toLowerCase());
      if (!rows) throw new PxError(`font '${font}' has no glyph for '${ch}' (it has: ${f.chars})`);
      return rows;
    };
    this.glyphCache.set(font, g);
    return g;
  }

  palOf(name: string): { pal: Palette; loc?: string } | undefined {
    const d = this.assets.get(name);
    return d && { pal: d.pal, loc: d.loc };
  }

  has(name: string): boolean {
    name = this.resolve(name);
    this.read(name);
    return this.assets.has(name) || this.groups.has(name);
  }

  candidates(name: string, depth = 0): string[] {
    if (!depth) this.read((name = this.resolve(name)));
    const hit = this.cands.get(name);
    if (hit) return hit;
    if (typeof name !== "string") throw new PxError(`asset name must be a string, got ${typeof name}`);
    if (depth > 8) throw new PxError(`group nesting too deep at '${name}'`);
    let list: string[] = [];
    const g = this.groups.get(name);
    if (g) for (const m of g.members) list.push(...this.candidates(this.resolve(m, g.ns ?? ""), depth + 1));
    else if (name.includes("*")) {
      const re = globRe(name);
      list = this.order.filter((n) => re.test(n));
    } else list = [name];
    if (!list.length) throw new PxError(`'${name}' matches no assets`);
    this.cands.set(name, list);
    return list;
  }

  image(name: string, seed = 0, t = 0, track = true): Img {
    return this.build(name, seed, t, track).img;
  }

  timeline(name: string, seed = 0): Timeline | undefined {
    // (in a worker, an anim of more than one frame whose frame 0 it hasn't made: from its definition, as that frame
    // gives it, noting it was asked; workers.ts)
    if (this.skipped) {
      const nm = this.resolve(name), def = this.assets.get(nm), k0 = seed === 0 ? nm : `${nm}@${seed}`;
      if (def?.kind === "anim" && !this.cache.has(k0)) {
        const tl = animTimeline(def);
        if (tl.durations!.length > 1) { this.skipped.add(k0); return tl; }
      }
    }
    return this.build(name, seed, 0, false).anim;
  }

  /**
   * Build an asset at time t (ms). Still assets ignore t. Unless `track` is false, an animated
   * result makes the asset being built around this call animated too. `past`: an anim's t past its loop kept as it is,
   * its code seeing the frame one loop on (shot --frames N: a seam proved on the file), its loops and what it places as ever.
   */
  build(name: string, seed = 0, t = 0, track = true, past = false): BuildOut {
    name = this.resolve(name);
    const def = this.assets.get(name), k0 = seed === 0 ? name : `${name}@${seed}`;
    // (a worker asked an anim's frame other than 0 takes its timeline from its definition, as frame 0 gives it, when it
    // hasn't made that frame: noted, workers.ts)
    let first: BuildOut | undefined = this.skipped && t !== 0 && def?.kind === "anim" && !this.cache.has(k0) ? undefined : this.buildAt(name, seed, 0);
    if (!first) this.skipped!.add(k0);
    const tl = first ? first.anim : animTimeline(def!);
    // animated by what it places: its functions run on that loop. The loop is known once built, so a
    // first frame drawn by functions is drawn again knowing it (c.frames)
    if (tl && def && def.kind !== "anim" && !first!.clocked && drawsWithFunctions(def.items)) first = this.buildAt(name, seed, 0, tl, true);
    // an anim of one frame is still: its clock (8 fps unless it says) doesn't join the loop of what
    // places it (with a scene at 12 fps, 125 ms and 83 ms made a 1 ms step and a 60,000-frame loop);
    // and if its code reads its frame or phase, it was meant to move: say so
    const oneFrame = !!tl && def?.kind === "anim" && Math.round(tl.loop / tl.step) <= 1 && (tl.durations?.length ?? 1) <= 1;
    if (oneFrame && def && readsClock(def.items))
      this.warn(`anim '${name}' has one frame (no frames: and no frame() items) but its code reads c.frame or c.phase: it draws frame 0 only and never moves; give it frames: N and the fps of the loop it belongs to (the scene's other anims')`, def.loc);
    if (tl && !oneFrame && track && this.collect.length) {
      const acc = this.collect[this.collect.length - 1];
      (acc.by ??= new Map()).set(name, tl.loop);
      (acc.tls ??= new Map()).set(name, tl);
      if (acc.mode) {
        acc.loop = Math.max(acc.loop ?? 0, tl.loop);
        acc.step = acc.step ? gcd(acc.step, tl.step) : tl.step;
      } else {
        if (tl.capped || (acc.loop && lcm(acc.loop, tl.loop) > MAX_LOOP)) acc.capped = true;
        acc.loop = acc.loop ? Math.min(MAX_LOOP, lcm(acc.loop, tl.loop)) : tl.loop;
        acc.step = acc.step ? gcd(acc.step, tl.step) : tl.step;
      }
    }
    if (!tl || t === 0) return first!;
    let tt = tl.once ? Math.min(Math.max(0, t), tl.loop) : past && def?.kind === "anim" && t >= tl.loop ? t : ((t % tl.loop) + tl.loop) % tl.loop;
    // Snap sub-frame times on pure frame-indexed anims (e.g. rig3d moves and their swap/flip variants) to the canonical
    // start time of the drawn frame so repeated timestamps inside the same frame share one memory & disk cache entry.
    if (def?.kind === "anim" && tl.durations && !past && (tl.once || tt < tl.loop) && this.isFramePure(def)) {
      const at = frameAt(tl, tt);
      tt = frameStart(tl, tl.order ? tl.order[at] : at);
    }
    return tt === 0 ? (first ?? this.buildAt(name, seed, 0)) : this.buildAt(name, seed, tt, def?.kind !== "anim" ? tl : undefined);
  }

  /** Whether an anim's output depends only on its drawn frame index (never raw sub-frame `c.t`). */
  private isFramePure(def: AssetDef, depth = 0): boolean {
    if (def.framePure !== undefined) return def.framePure;
    if (depth > 8 || def.kind !== "anim" || def.opts.camera != null) return (def.framePure = false);
    if (def.opts.base !== undefined && def.opts.frame === undefined) {
      if (def.items.length) return (def.framePure = false);
      const b = this.assets.get(this.resolve(def.opts.base, def.ns ?? ""));
      if (!b) return (def.framePure = false);
      if (b.kind !== "anim") return (def.framePure = true);
      const aTl = animTimeline(def), bTl = animTimeline(b);
      const same = !!aTl.durations && !!bTl.durations && aTl.once === bTl.once && aTl.durations.length === bTl.durations.length
        && aTl.durations.every((d, i) => d === bTl.durations![i])
        && (aTl.order?.length ?? 0) === (bTl.order?.length ?? 0)
        && (!aTl.order || aTl.order.every((v, i) => v === bTl.order![i]));
      return (def.framePure = same && this.isFramePure(b, depth + 1));
    }
    if (drawsWithFunctions(def.items)) return (def.framePure = false);
    const hasPlace = (items: Item[]): boolean => items.some((v) => isLayer(v) ? hasPlace(v.items) : isOp(v) && (["stamp", "tile", "pattern", "panel", "scatter", "tilemap", "wire", "mesh", "sprites3d"].includes(v.name) || hasPlace(v.args as Item[])));
    return (def.framePure = !hasPlace(def.items));
  }
  /**
   * An anim's frames that will be asked handed out to the workers, if any (workers.ts): those at `ts` (ms), or its first
   * `max`. Only by what is sure to ask them all (frames(), timeline(), a check's or a build's list): never on a guess.
   */
  handOut(name: string, seed = 0, ts?: number[], max = Infinity): void {
    const def = this.elsewhere && !this.inJob ? this.assets.get(name) : undefined;
    if (def?.kind !== "anim") return;
    if (!ts) {
      ts = [];
      let s = 0;
      for (const d of animTimeline(def).durations!) { if (ts.length >= max) break; ts.push(s); s += d; }
    }
    this.elsewhere!.ahead(ts.map((x) => [name, seed, x]));
  }
  /**
   * Set by workers.ts: whole builds made by worker threads. ahead() hands out builds this thread will ask (by key);
   * get() a key's, if made there (waiting while one is making it); zero() a frame 0 a worker made inside one, sent
   * with it; built() the ms of one handed out and made here after all; end() stops the workers (nothing more to ask:
   * what they hold goes), and anything asked after is made here.
   */
  elsewhere?: {
    ahead(list: [string, number, number][]): void; isJob(key: string): boolean; built(key: string, ms: number): void;
    get(key: string): (Kept & { need: string[]; skipped: string[] }) | undefined; zero(key: string): Kept | undefined; end(): void;
  };
  /** Inside a build handed out and made here after all: what it asks is its own work, handed out to none. */
  private inJob = 0;
  /**
   * In a worker (workers.ts): the frames 0 its job asked for a timeline and didn't make (undefined elsewhere), and
   * every build at time 0 it asked: what this thread must hold to serve it as made here.
   */
  skipped?: Set<string>;
  touched?: Set<string>;
  /** Builds made here (not found made), and builds made by a worker not served (what they asked isn't held here). */
  made = 0;
  refused = 0;
  /** A build at time 0 held in memory, with its log (workers.ts sends it). */
  held(key: string): Kept | undefined { const out = this.cache.get(key), log = out && this.logOf.get(out); return out && log ? { out, log } : undefined; }

  /** Drop a build at time t from the cache (a scene's frame checked once: kept, it would push out the anims its frames share). */
  forget(name: string, t: number): void {
    const tl = this.cache.get(name)?.anim;
    if (!tl || !t) return;
    const tt = tl.once ? Math.min(Math.max(0, t), tl.loop) : ((t % tl.loop) + tl.loop) % tl.loop, key = `${name}#${tt}`, v = this.timed.get(key);
    if (v) { this.timed.delete(key); this.timedBytes -= v.bytes; }
  }
  /** Drop all cached frames (frame 0 and timed) of an asset once it has been exported and nothing remaining needs it. */
  evict(name: string): void {
    const dropKey = (k: string) => {
      const sz = this.cacheSize.get(k);
      if (sz !== undefined) { this.cacheSize.delete(k); this.cacheBytes -= sz; }
      this.cache.delete(k);
    };
    if (this.cache.has(name)) dropKey(name);
    const seedPre = `${name}@`, timePre = `${name}#`;
    for (const k of [...this.cache.keys()]) if (k.startsWith(seedPre)) dropKey(k);
    for (const [k, v] of [...this.timed.entries()]) {
      if (k.startsWith(timePre) || k.startsWith(seedPre)) { this.timed.delete(k); this.timedBytes -= v.bytes; }
    }
  }
  /** Forget every build (pxl inspect --id: a scene drawn with stubs, drawn again with what they hid). */
  forgetAll(): void {
    this.cache.clear(); this.cacheSize.clear(); this.cacheBytes = 0; this.timed.clear(); this.timedBytes = 0; this.failed.clear();
  }
  /** Does another asset name this one (stamps it, as a zoom on a scene does)? Read off its ops and its functions' code. */
  named(name: string): boolean {
    const quoted = [`"${name}"`, `'${name}'`, `\`${name}\``], says = (f: unknown) => quoted.some((q) => String(f).includes(q));
    const has = (items: Item[]): boolean => items.some((v) => typeof v === "function" ? says(v) : isLayer(v) ? has(v.items) : isOp(v) ? v.args.some((a) => a === name || (Array.isArray(a) && has(a as Item[])) || (typeof a === "function" && says(a))) : false);
    return [...this.assets.values()].some((d) => d.name !== name && has(d.items));
  }

  private resolveRigBase(raw: string): string | undefined {
    let name = this.resolve(raw);
    for (let d = 0; d < 6; d++) {
      if (this.rigPrep.has(name)) return name;
      const def = this.assets.get(name);
      if (!def?.opts.base) return undefined;
      name = this.resolve(def.opts.base, def.ns ?? "");
    }
    return undefined;
  }

  /**
   * Pre-march a batch of rig3d anim poses on GPU in chunked single dispatches (active only when --gpu is on).
   * Skips frames already cached in memory or on disk, and deduplicates identical hold poses.
   */
  preMarchAssets(names: string[], opts: { frames?: number[]; maxFrames?: number; seed?: number } = {}): number {
    if (!spread.gpuBatch || !this.rigPrep.size || (opts.seed ?? 0) !== 0) return 0;
    const maxFrames = opts.maxFrames ?? 600;
    const seenAssets = new Set<string>();
    const seenByRig = new Map<object, Set<string>>();
    const batch: GpuBatchItem[] = [];
    for (const raw of names) {
      const name = this.resolveRigBase(raw);
      if (!name || seenAssets.has(name)) continue;
      const entry = this.rigPrep.get(name)!;
      seenAssets.add(name);
      const adef = this.assets.get(name)!;
      const tl = animTimeline(adef);
      const durs = tl.durations ?? [];
      const n = Math.min(entry.frames, maxFrames);
      const frames = opts.frames ? opts.frames.filter((f) => f >= 0 && f < n) : Array.from({ length: n }, (_, k) => k);
      if (!frames.length) continue;
      let seenPose = seenByRig.get(entry.rigId);
      if (!seenPose) seenByRig.set(entry.rigId, (seenPose = new Set()));
      const isCached = (fi: number): boolean => {
        let t = 0;
        for (let k = 0; k < fi; k++) t += durs[k] ?? tl.step;
        const key = name + (t ? `#${t}` : "");
        if (this.cache.has(key) || this.timed.has(key)) return true;
        if (this.disk?.has && !this.stub && this.disk.has(key, this.opt)) return true;
        return false;
      };
      batch.push(...entry.collect(frames, seenPose, isCached));
    }
    return batch.length ? preMarchBatch(batch) : 0;
  }

  /** Whether an asset (or its mirrored/base ancestor) has a registered GPU multi-pose pre-march collector. */
  hasRigBatch(name: string): boolean {
    return this.rigPrep.size > 0 && this.resolveRigBase(name) !== undefined;
  }

  /**
   * One full loop of an animated asset as [{ img, ms }]; [] for still assets. `guide` is the frame
   * with its reference layers over it, when it has any (previews only).
   */
  frames(name: string, seed = 0, max = 600): { img: Img; ms: number; t: number; guide?: Img }[] {
    const resolved = this.resolve(name);
    this.handOut(resolved, seed, undefined, max);
    if (seed === 0 && spread.gpuBatch) this.preMarchAssets([resolved], { maxFrames: max });
    const tl = this.build(name, seed).anim;
    if (!tl) return [];
    const at = (t: number, ms: number) => {
      const b = this.build(name, seed, t);
      return { img: b.img, ms, t, ...(b.guide ? { guide: b.guide } : {}) };
    };
    if (tl.durations) {
      let t = 0;
      return tl.durations.map((ms) => {
        const f = at(t, ms);
        t += ms;
        return f;
      });
    }
    const n = Math.max(1, Math.min(max, Math.round(tl.loop / tl.step)));
    return Array.from({ length: n }, (_, i) => at(i * tl.step, tl.step));
  }

  /**
   * The frames an anim draws, once each and in drawing order: what sheets export, with the
   * direction in the tag. Same as frames() unless the anim plays reverse / pingpong.
   */
  drawn(name: string, seed = 0): { img: Img; ms: number; t: number }[] {
    const all = this.frames(name, seed), tl = this.build(name, seed).anim;
    if (!tl?.order) return all;
    return Array.from({ length: drawnFrames(tl) }, (_, k) => all[tl.order!.indexOf(k)]);
  }

  /** Playback direction of an anim, for export ("forward" unless it says otherwise). */
  direction(name: string): "forward" | "reverse" | "pingpong" {
    return this.build(name).anim?.dir ?? "forward";
  }

  /** Build an asset at time t (ms) with a painting Trace (pxl steps --frame N, describe --frame N). */
  traceFrame(name: string, t = 0): BuildOut {
    const prev = this.traceT;
    this.traceT = t;
    try { return this.build(name, 0, t); } finally { this.traceT = prev; }
  }

  private buildAt(name: string, seed: number, t: number, clock?: Timeline, again = false): BuildOut {
    const key = (seed === 0 ? name : `${name}@${seed}`) + (t ? `#${t}` : "");
    this.read(name);
    if (this.touched && t === 0 && !clock) this.touched.add(key);
    const wantTrace = this.opt.tracing && seed === 0 && (t === 0 || this.traceT === t);
    const kept = this.cache.get(key), timed = kept ? undefined : this.timed.get(key);
    if ((kept || timed) && !again && (!wantTrace || (kept ?? timed!.out).trace)) {
      // most recently used last, so the oldest goes first when the cache is full
      if (kept) { this.cache.delete(key); this.cache.set(key, kept); }
      if (timed) { this.timed.delete(key); this.timed.set(key, timed); }
      const out = kept ?? timed!.out;
      this.joined(this.logOf.get(out));
      return out;
    }
    const def = this.assets.get(name);
    if (!def) {
      if (this.groups.has(name) || name.includes("*"))
        throw new PxError(`'${name}' is a group/glob: use it in stamp, tile, pattern, tilemap, scatter or wire hang`);
      throw new PxError(`unknown asset '${name}'${didYouMean(name, this.order)}`);
    }
    const failed = this.failed.get(key);
    if (failed) { this.joined(undefined); throw new PxError(`depends on '${name}', which failed`); }
    if (this.building.has(name)) throw new PxError(`reference cycle through '${name}'`);
    // ponytail: a sprite animated by the anims it stamps, stubbed, leaves the scene's clock (not one anim)
    if (this.stub && this.building.size === 1 && this.stub(name)) return { img: new Img(1, 1), layers: [], placements: [], ...(def.kind === "anim" ? { anim: animTimeline(def) } : {}) };
    // on disk: not a build traced (its trace isn't kept), nor one with stubs
    const t0 = performance.now(), up = this.logs[this.logs.length - 1];
    const dk = this.disk && !this.stub && !wantTrace ? key + (clock ? ` ${JSON.stringify(clock)}` : "") : undefined;
    // or made by a worker (workers.ts), served as from the disk, under the same conditions, and as made here: each build
    // at time 0 it asked held here, or sent with it (then held, as made inside it), and the frames 0 it took a timeline
    // from without making them, their logs joined to its own, as found here. Else made here, as always
    const ek = this.elsewhere && !this.early && !this.stub && !clock && !wantTrace ? key : undefined;
    let hit: Kept | undefined = dk ? this.disk!.get(dk, this.opt) : undefined;
    if (hit && this.moved(name)) hit = undefined;
    const w = !hit && ek && !this.early ? this.elsewhere!.get(ek) : undefined;
    if (w && this.moved(name)) this.refused++;
    else if (w) {
      const zs = w.need.map((k) => (this.cache.has(k) ? null : this.elsewhere!.zero(k)));
      if (zs.every((z) => z !== undefined)) {
        zs.forEach((z, i) => { if (z) { this.putCache(w.need[i], z.out); this.logOf.set(z.out, z.log); } });
        const logs = w.skipped.map((k) => this.logOf.get(this.cache.get(k)!));
        hit = { out: w.out, log: logs.reduce<DiskLog>((a, l) => (l ? { ...a, needs: { ...l.needs, ...a.needs }, fx: [...new Set([...a.fx, ...l.fx])], ...(l.bad ? { bad: true } : {}) } : { ...a, bad: true }), w.log) };
      } else this.refused++;
    }
    const said = dk ? [...this.said] : [], opted = { ...this.opted };
    if (hit && Object.entries(hit.log.needs).every(([k, v]) => this.opt[k as Opt] === v)) {
      this.rigHits.get(def)?.(hit.out.img);
      for (const f of hit.log.fx) { const [msg, loc, by] = JSON.parse(f); this.warnAs(msg, loc ?? undefined, by ?? undefined); }
      this.joined(hit.log);
      this.logOf.set(hit.out, hit.log);
      this.keep(key, hit.out, t);
      if (up) up.inner += performance.now() - t0;
      return hit.out;
    }
    if (this.state && !this.state0 && (this.disk || this.elsewhere)) { const t = performance.now(); this.state0 = this.state(); this.stateMs = performance.now() - t; this.stateAt = this.artRan; }
    this.building.add(name);
    this.made++;
    const job = !!ek && this.elsewhere!.isJob(ek);
    if (job) this.inJob++;
    const log: Project["logs"][number] = { needs: {}, fx: new Set<string>(), inner: 0 };
    this.logs.push(log);
    const acc: Acc = {};
    if (def.kind === "scene" && def.opts.loop !== undefined) {
      if (def.opts.loop !== "longest" && def.opts.loop !== "hold")
        throw new PxError(`scene '${name}': loop must be "longest" (cut at the longest anim, shorter ones wrap) or "hold" (cut at the longest anim, shorter ones hold frame 0), got ${JSON.stringify(def.opts.loop)}`);
      acc.mode = def.opts.loop;
    }
    // a scene may keep a clock of its own, as an anim does ({ frames, fps }): its functions read it
    // (c.t, c.frame), and the anims it stamps join it (one stamped at a frame it picks doesn't)
    if (def.kind === "scene" && def.opts.frames !== undefined) {
      const fps = def.opts.fps ?? 8, n = Math.floor(def.opts.frames);
      if (!(fps > 0) || !(n >= 1)) throw new PxError(`scene '${name}': frames must be 1 or more and fps above 0, got frames ${def.opts.frames}, fps ${fps}`);
      acc.step = Math.round(1000 / fps); acc.loop = n * acc.step; acc.by = new Map([["its own frames", acc.loop]]);
      acc.tls = new Map([["its own frames", { loop: acc.loop, step: acc.step }]]);
    }
    this.collect.push(acc);
    try {
      const out = buildAsset(this, def, seed, wantTrace ? new Trace() : undefined, t, clock);
      // Anims keep their own frame timing; other assets are as animated as what they place.
      if (!out.anim && acc.loop) {
        if (acc.mode) out.anim = sceneLongestTimeline(acc);
        else out.anim = { loop: acc.loop, step: acc.step!, ...(acc.capped ? { capped: true, ...cappedSummary(acc) } : {}), ...longLoop(acc) };
      }
      this.keep(key, out, t);
      const done: DiskLog = { needs: { ...opted, ...log.needs }, fx: [...log.fx], ...(log.bad ? { bad: true } : {}) };
      this.logOf.set(out, done);
      if (dk && this.disk && !log.bad && said.every((f) => log.fx.has(f))) this.disk.put(dk, out, done, performance.now() - t0 - log.inner, (ms) => ms < this.stateMs || this.moved(name));
      if (job) this.elsewhere!.built(ek!, performance.now() - t0);
      return out;
    } catch (e) {
      const err = this.keyHint(wrap(e, (s) => this.locFromStack(s)).within(`${def.kind} '${name}'`, def.loc));
      this.failed.set(key, err);
      // (a build that caught a failure inside it isn't kept: a later build of what failed says so, not the error)
      for (const l of this.logs) l.bad = true;
      throw err;
    } finally {
      if (job) this.inJob--;
      this.logs.pop();
      for (const f of log.fx) this.said.add(f);
      Object.assign(this.opted, log.needs);
      if (up) up.inner += performance.now() - t0;
      this.collect.pop();
      this.building.delete(name);
    }
  }

  /** Store a frame-0 build in Project.cache with LRU eviction once cacheBytes exceeds cacheBudget. */
  private putCache(key: string, out: BuildOut): void {
    const old = this.cacheSize.get(key), bytes = buildBytes(out);
    if (old !== undefined) { this.cacheBytes -= old; this.cache.delete(key); }
    this.cache.set(key, out);
    this.cacheSize.set(key, bytes);
    this.cacheBytes += bytes;
    if (this.cacheBytes > this.cacheBudget && this.cache.size > 1) {
      for (const k of this.cache.keys()) {
        if (this.cacheBytes <= this.cacheBudget || this.cache.size <= 1) break;
        if (k === key) continue;
        const base = k.includes("@") ? k.slice(0, k.indexOf("@")) : k;
        if (this.building.has(base)) continue;
        const sz = this.cacheSize.get(k) ?? 0;
        this.cache.delete(k);
        this.cacheSize.delete(k);
        this.cacheBytes -= sz;
      }
    }
  }

  /** A build in memory: frame-0 builds in Project.cache (LRU-bounded), timed builds in Project.timed. */
  private keep(key: string, out: BuildOut, t: number): void {
    if (!t) { this.putCache(key, out); return; }
    const old = this.timed.get(key), bytes = buildBytes(out);
    if (old) { this.timedBytes -= old.bytes; this.timed.delete(key); }
    this.timed.set(key, { out, bytes });
    this.timedBytes += bytes;
    for (const [k, v] of this.timed) {
      if (this.timedBytes <= this.timedBudget || this.timed.size <= 1) break;
      this.timed.delete(k);
      this.timedBytes -= v.bytes;
    }
  }

  /** Exported asset names (no "_" prefix), in definition order. */
  exported(): string[] {
    // (a part of a namespace too: nature._grass)
    return this.order.filter((n) => !n.startsWith("_") && !n.includes("._"));
  }

  /** Expand a sheet's entries: globs match exported names, groups expand to members. */
  sheetNames(s: SheetDef): string[] {
    const out: string[] = [];
    const add = (n: string) => { if (!out.includes(n)) out.push(n); };
    for (const e0 of s.entries) {
      const e = this.resolve(e0, s.ns ?? "");
      if (e.includes("*")) {
        const re = globRe(e);
        this.exported().filter((n) => re.test(n)).forEach(add);
      } else if (this.groups.has(e)) this.candidates(e).forEach(add);
      else add(e);
    }
    return out;
  }
}

/** The options a build can branch on (Project.opt). */
type Opt = "checksOnly" | "wholeWorld" | "tracing";
/**
 * What a build did besides its result, kept with it on disk: the options it read and their values (it holds where
 * they're the same), the warnings it gave, its own and those of the builds inside it (given again when it is read
 * back), and whether something in it failed (then it isn't kept).
 */
export interface DiskLog { needs: Record<string, boolean>; fx: string[]; bad?: boolean }
/** A build found made (on disk, or by a worker), with its log. */
export type Kept = { out: BuildOut; log: DiskLog };
/** A combined timeline being gathered, and the loop of each thing joining it. */
type Acc = Partial<Timeline> & { by?: Map<string, number>; tls?: Map<string, Timeline>; mode?: "longest" | "hold" };
/** Past this many frames, a loop longer than all it plays (their loops don't divide) is said. */
const LONG_FRAMES = 600;
/** Build an exact cut-timestamp timeline for `scene({ loop: "longest" | "hold" })` capped at the longest placed anim. */
function sceneLongestTimeline(acc: Acc): Timeline {
  const T = acc.loop!, step = acc.step ?? 100, hold = acc.mode === "hold";
  const cuts = new Set<number>([0]);
  let overflow = false;
  for (const tl of acc.tls?.values() ?? []) {
    const end = hold ? Math.min(T, tl.loop) : T;
    if (tl.durations?.length) {
      for (let base = 0; base < end; base += tl.loop) {
        let t = base;
        for (const ms of tl.durations) {
          if (t < end) { cuts.add(t); if (cuts.size > LONG_FRAMES) { overflow = true; break; } }
          t += ms;
        }
        if (overflow) break;
      }
    } else if (tl.step > 0) {
      for (let t = 0; t < end; t += tl.step) {
        cuts.add(t);
        if (cuts.size > LONG_FRAMES) { overflow = true; break; }
      }
    }
    if (hold && tl.loop < T) cuts.add(tl.loop);
    if (overflow) break;
  }
  if (!overflow && cuts.size > 0 && cuts.size <= LONG_FRAMES) {
    const sorted = [...cuts].sort((a, b) => a - b);
    const durations = sorted.map((t, i) => (sorted[i + 1] ?? T) - t);
    return { loop: T, step, durations };
  }
  return { loop: T, step };
}
/** Summarize the top contributing anim loops when a combined timeline hits the 60s LCM cap. */
function cappedSummary(acc: Acc): { cappedBy?: string } {
  if (!acc.capped || !acc.by?.size) return {};
  const entries = [...acc.by].sort((a, b) => b[1] - a[1]);
  const shown = entries.slice(0, 6).map(([n, ms]) => `${n} (${ms}ms)`);
  const more = entries.length > 6 ? `, +${entries.length - 6} more` : "";
  return { cappedBy: shown.join(", ") + more };
}
/**
 * A loop longer than any it plays, of many frames: what doesn't divide what (an idle of 1000 ms beside a
 * walk of 880: 22 s and 2200 frames of 10 ms, built and checked frame by frame, said nowhere below 60 s).
 */
function longLoop(acc: Acc): { long?: string } {
  const n = Math.round(acc.loop! / acc.step!), by = [...(acc.by ?? [])], top = by.reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0]);
  if (acc.capped || n <= LONG_FRAMES || acc.loop! <= top[1]) return {};
  const off = by.filter(([, l]) => top[1] % l !== 0).map(([k, l]) => `${k} (${l} ms)`);
  return { long: `its loop is ${+(acc.loop! / 1000).toFixed(2)} s, ${n} frames of ${acc.step} ms: ${off.join(", ")} ${off.length > 1 ? "don't" : "doesn't"} divide ${top[0]} (${top[1]} ms). Loops that divide one another keep it short (8 x 125 ms beside 4 x 250 ms: 1 s)` };
}

function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b;
}

function shortName(f: string): string {
  return f.replace(/^.*[\\/]/, "");
}
