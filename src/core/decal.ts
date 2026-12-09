// Decals: hand-drawn pixel art (a face, eyes, a rune, an emblem, a sign, windows and a door) pinned to a
// field's surface, so it goes where the form goes, in any camera, and stays crisp. The anchor: a point
// on the field (in its own frame: carried by its moves, then put back on the surface), an up, a size.
// `pin` (small details): drawn square to the picture at the anchor's point, a texel to a pixel (or to
// a K x K block), clipped by the surface (only where the picture shows that surface there: hidden behind
// what is nearer, cut at its silhouette, gone when the anchor turns away), its tones stepped along the
// palette's ramps by the light there, or unlit (a glowing rune). `wrap` (big emblems, bands): its texels
// laid on the surface along its tangents, each a little quad put back on the surface and filled where
// it lands, so it follows the curve and the foreshortening with no holes. Views, as the traveler's
// heads: a grid for the front, three quarters and the profile (drawn looking to the picture's right,
// mirrored for the left), picked by the angle between the anchor's normal and the eye. An anim decal
// plays on the clock (a blink).
import type { Color } from "./color.ts";
import { PxError } from "./errors.ts";
import type { Img } from "./image.ts";
import { peelMoves } from "./scatter.ts";
import { STILL, Sdf, type V3, compile, isEmpty } from "./sdf.ts";
import { type SurfaceCanvas, type SurfaceView, clockOf, partIndex, viewOf } from "./surface.ts";
import { COMPASS } from "./turnaround.ts";

/** Decal view selector: angle-from-eye `{ three?, profile? }` (mirrored on the left) or per-heading map keyed by compass name (`"n"`, `"nne"`, ...) or degrees (`"0"`, `"22"`, `"45"`, ...). */
export type DecalViews = { three?: string; profile?: string } | Record<string, string>;

export interface DecalOpts {
  /** the field it lies on */
  on?: unknown;
  /** where, [x, y, z] in the field's own frame (put back on its surface) */
  point?: number[];
  /** its up on the surface, [x, y, z] (default the world's up) */
  up?: number[];
  /** "pin" (default: square to the picture, a texel to a pixel) or "wrap" (laid on the surface) */
  mode?: "pin" | "wrap";
  /** m across: wrap's width (default a texel to 1/16 m); pin's, texels grown by a whole number to it; "px": a texel to a px where it lies (pin's default) */
  size?: number | "px";
  /** other views' assets: `{ three?, profile? }` drawn looking right (mirrored for left), or per-heading art keyed by compass name (`"n"`, `"nne"`, ...) or degrees (`"0"`, `"22"`, `"45"`, ...) */
  views?: DecalViews;
  /** wrap: snap the decal's in-plane screen turn to multiples of this many degrees (`true` = 90; `false` keeps raw surface tangents even with per-heading `views`) */
  snap?: boolean | number;
  /** pin: how far (m) what is drawn under a texel may lie in front of or behind its point and still take it (default its own width: a lock of hair a little nearer, a surface seen edge on) */
  depth?: number;
  /** its tones stepped by the light there (default true); false: drawn as it is, glowing; "surface": each texel the tone surface() left under it, stepped as far as the texel stands from the art's own commonest tone (a clump drawn + = - takes the form's light and shadow) */
  lit?: boolean | "surface";
  /** marked as giving light (the emission map): default with lit: false only */
  glow?: boolean;
  view?: SurfaceView; ppm?: number; at?: number[]; pixel?: number; light?: number[];
  /** the name of the part it is (pxl steps --at; default "decal <name>") */
  part?: string;
  /** none of it where the surface under it turns edge on to the eye (an eye's pixel on the silhouette of a face turned away), and lit, never darkened into a ramp's darkest (the outline's ink) */
  clean?: boolean;
}
export const DECAL_OPTS = ["on", "point", "up", "mode", "size", "views", "snap", "depth", "lit", "glow", "view", "ppm", "at", "pixel", "light", "part", "clean"];
/** True when a decal's `views` map uses per-heading compass/degree keys rather than `{ three, profile }`. */
export function hasHeadingViews(views: unknown): boolean {
  return !!views && typeof views === "object" && !Array.isArray(views) && Object.keys(views).some((k) => k !== "three" && k !== "profile");
}
type ParsedViews = { kind: "angle"; three?: string; profile?: string } | { kind: "heading"; entries: [number, string][] };
function parseViews(views: unknown, who: string): ParsedViews | undefined {
  if (views === undefined) return undefined;
  if (!views || typeof views !== "object" || Array.isArray(views))
    throw new PxError(`${who}: views must be { three?, profile? } or a per-heading map ({ "0": a, "22": b, ... } or { n: a, ne: b, ... }), got ${JSON.stringify(views)}`);
  const rec = views as Record<string, unknown>, keys = Object.keys(rec);
  if (!keys.length) return { kind: "angle" };
  const angleKeys = keys.filter((k) => k === "three" || k === "profile");
  const headKeys = keys.filter((k) => k !== "three" && k !== "profile");
  if (angleKeys.length && headKeys.length)
    throw new PxError(`${who}: views cannot mix three/profile with heading keys (${headKeys.join(", ")})`);
  for (const k of keys)
    if (rec[k] !== undefined && (typeof rec[k] !== "string" || !rec[k]))
      throw new PxError(`${who}: views['${k}'] must be an asset name string, got ${JSON.stringify(rec[k])}`);
  if (!headKeys.length) return { kind: "angle", three: rec.three as string | undefined, profile: rec.profile as string | undefined };
  const entries: [number, string][] = [];
  for (const k of headKeys) {
    if (rec[k] === undefined) continue;
    const low = k.trim().toLowerCase(), ci = COMPASS.indexOf(low);
    let deg: number;
    if (ci >= 0) deg = ci * 22.5;
    else if (/^-?\d+(?:\.\d+)?$/.test(low) && Number.isFinite(Number(low))) deg = ((Number(low) % 360) + 360) % 360;
    else throw new PxError(`${who}: views key '${k}' must be "three", "profile", a compass name (${COMPASS.join(", ")}), or heading degrees (e.g. "0", "22", "90")`);
    entries.push([deg, rec[k] as string]);
  }
  return { kind: "heading", entries };
}
/** clean: how far toward the eye the surface under a texel must face (the normal's share along the view) */
const EDGE = 0.3;
interface DecalCanvas extends SurfaceCanvas { asset(name: string): Img }

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Draw a decal on the canvas (see the top of this file), after the surface it lies on. */
export function drawDecal(c: DecalCanvas, name: string, o: DecalOpts = {}): void {
  const who = `decal '${name}'`;
  if (!(o.on instanceof Sdf)) throw new PxError(`${who}: on is the distance field it lies on (drawn by surface() before it)`);
  if (!(Array.isArray(o.point) && o.point.length === 3 && o.point.every(Number.isFinite))) throw new PxError(`${who}: point is where it lies, [x, y, z] in the field's own frame, got ${JSON.stringify(o.point)}`);
  const mode = o.mode ?? "pin", K = o.pixel ?? c.k ?? 1, lit = o.lit !== false, under = o.lit === "surface", px = o.size === "px";
  if (mode !== "pin" && mode !== "wrap") throw new PxError(`${who}: mode is "pin" or "wrap", got ${JSON.stringify(o.mode)}`);
  if (o.size !== undefined && !px && !((o.size as number) > 0)) throw new PxError(`${who}: size is m across, above 0, or "px" (a texel to a px), got ${JSON.stringify(o.size)}`);
  if (![undefined, true, false, "surface"].includes(o.lit as never) || ![undefined, true, false].includes(o.glow)) throw new PxError(`${who}: lit is true, false or "surface", glow true or false, got ${JSON.stringify({ lit: o.lit, glow: o.glow })}`);
  if (o.depth !== undefined && !(o.depth > 0)) throw new PxError(`${who}: depth is m in front of or behind its point it may be laid on, above 0, got ${JSON.stringify(o.depth)}`);
  if (o.snap !== undefined && typeof o.snap !== "boolean" && !(typeof o.snap === "number" && Number.isFinite(o.snap) && o.snap > 0 && o.snap <= 360))
    throw new PxError(`${who}: snap is true (90 degrees), false, or degrees between 0 and 360 (e.g. 90, 45), got ${JSON.stringify(o.snap)}`);
  const parsedViews = parseViews(o.views, who);
  const persp = !!o.view && typeof o.view === "object" && "horizon" in o.view, origin = !persp && o.view && typeof o.view === "object" ? (o.view as { origin?: unknown }).origin : undefined;
  const clock = clockOf(c), C = compile(o.on, clock), d = C.d;
  if (isEmpty(C.lo, C.hi)) return;
  // the anchor: a point of the field as it stands at rest, carried by its moves to this moment, put back
  // on its surface; its normal there
  const { carry, back } = peelMoves(o.on);
  let p = carry(clock)(back(STILL)(o.point as V3));
  const h = 0.005, grad = (q: V3): V3 => {
    const a = d(q[0] + h, q[1] - h, q[2] - h), b = d(q[0] - h, q[1] - h, q[2] + h), cc = d(q[0] - h, q[1] + h, q[2] - h), e = d(q[0] + h, q[1] + h, q[2] + h);
    return unit([a - b - cc + e, -a - b + cc + e, -a + b - cc + e]);
  };
  const onto = (q: V3): V3 => { for (let it = 0; it < 3; it++) { const v = d(q[0], q[1], q[2]), g = grad(q); q = [q[0] - g[0] * v, q[1] - g[1] * v, q[2] - g[2] * v]; } return q; };
  p = onto(p);
  const n = grad(p), cam = viewOf(c, o as never, C.lo, C.hi, undefined, who, persp, K, origin), { W, H, toScreen, axisDepth, R, U, F, L } = cam;
  const toEye = (q: V3): V3 => (persp ? unit([cam.eye[0] - q[0], cam.eye[1] - q[1], cam.eye[2] - q[2]]) : [-F[0], -F[1], -F[2]]);
  const facing = dot(n, toEye(p));
  if (facing < 0.08) return;
  // which view: per-heading map (compass name or degrees, unmirrored), or angle from eye (left side mirrored)
  const perHeading = parsedViews?.kind === "heading" && parsedViews.entries.length > 0;
  let vname = name;
  if (perHeading) {
    const c0 = carry(clock)([0, 0, 0]), c1 = carry(clock)([0, -1, 0]);
    let fx = c1[0] - c0[0], fy = c1[1] - c0[1];
    if (Math.hypot(fx, fy) < 1e-6) { fx = 0; fy = -1; }
    const east = fx * R[0] + fy * R[1], north = fx * -R[1] + fy * R[0];
    const heading = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
    let bd = Infinity;
    for (const [deg, asset] of parsedViews.entries) {
      const diff = Math.abs(((((heading - deg) % 360) + 540) % 360) - 180);
      if (diff < bd - 1e-9) { vname = asset; bd = diff; }
    }
  } else if (parsedViews?.kind === "angle") {
    const ang = (Math.acos(Math.min(1, facing)) * 180) / Math.PI;
    vname = ang < 25 ? name : ang < 65 ? parsedViews.three ?? name : parsedViews.profile ?? parsedViews.three ?? name;
  }
  const right = dot(n, R) >= 0;
  let img = c.asset(vname);
  if (!perHeading && vname !== name && !right) img = img.flip("x");
  const vis = c.img.depth, steps = lit ? [c.pal.stepMap(-1), c.pal.stepMap(1)] : undefined;
  const light = (q: V3, nn: V3) => 0.1 + 0.65 * Math.max(0, dot(nn, L)) + 0.2 * (0.5 + 0.5 * nn[2]);
  // k steps along its ramp (clean: never down into a ramp's darkest, the outline's ink: a mouth in shadow stays a mouth)
  const walk = (col: Color, k: number) => {
    while (k && steps) { const s = steps[k < 0 ? 0 : 1].get(col); if (s === undefined || s === col || (o.clean && k < 0 && !steps[0].has(s))) break; col = s; k -= Math.sign(k); }
    return col;
  };
  const tone = (col: Color, lv: number) => (!lit || under ? col : walk(col, Math.max(-2, Math.min(2, Math.round((lv - 0.62) * 4)))));
  // lit "surface": each texel's steps from the art's commonest tone (a color's place on its ramp: its steps down to the darkest)
  const rank = (col: Color) => { let n = 0; if (steps) for (let s = steps[0].get(col); s !== undefined && s !== col && n < 64; s = steps[0].get((col = s))) n++; return n; };
  if (o.clean !== undefined && typeof o.clean !== "boolean") throw new PxError(`${who}: clean is true or false, got ${JSON.stringify(o.clean)}`);
  const pk = partIndex(c.img, o.part ?? `decal ${name}`), emit = o.glow ?? !lit, nrm = o.clean ? c.img.normals() : undefined;
  let mid = 0;
  if (under) {
    const n = new Map<Color, number>();
    for (const col of img.data) if ((col & 255) >= 128) n.set(col, (n.get(col) ?? 0) + 1);
    mid = rank([...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
  }
  const put = (x: number, y: number, col: Color, z: number, tol: number) => {
    const q = c.index(x, y);
    if (q < 0 || !vis || !(Math.abs(vis[q] - z) < tol)) return;
    // (the normal surface() wrote there, its z toward the eye)
    if (nrm && nrm[q * 3 + 2] < EDGE * 127) return;
    if (under) col = walk(c.img.data[q], rank(col) - mid);
    if (!c.plot(x, y, col)) return;
    c.img.parts!.ids[q] = pk;
    if (emit) (c.img.emit ??= new Uint8Array(W * H))[q] = 255;
  };
  const [pvx, pvy] = img.pivot ?? [img.w / 2, img.h / 2];
  if (mode === "pin") {
    const s0 = toScreen(p);
    if (!s0) return;
    // a texel to a pixel (or block), or grown by a whole number to its size in m there
    const sx = toScreen([p[0] + R[0] * 0.1, p[1] + R[1] * 0.1, p[2] + R[2] * 0.1]), ppm = sx ? Math.hypot(sx[0] - s0[0], sx[1] - s0[1]) / 0.1 : 1;
    const s = o.size && !px ? Math.max(1, Math.round(((o.size as number) * ppm) / img.w)) : K, z = axisDepth(p), tol = o.depth ?? Math.max(0.12, (img.w * s) / ppm), lv = light(p, n);
    const X0 = Math.round(s0[0] - pvx * s), Y0 = Math.round(s0[1] - pvy * s);
    for (let j = 0; j < img.h; j++)
      for (let i = 0; i < img.w; i++) {
        const col = img.data[j * img.w + i];
        if ((col & 255) < 128) continue;
        const t = tone(col, lv);
        for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) put(X0 + i * s + x, Y0 + j * s + y, t, z, tol);
      }
    return;
  }
  // wrap: the texels on the surface along its tangents (B up it, T across), each corner put back on it
  let up = unit(o.up ?? [0, 0, 1]);
  let bx = up[0] - n[0] * dot(up, n), by = up[1] - n[1] * dot(up, n), bz = up[2] - n[2] * dot(up, n);
  if (Math.hypot(bx, by, bz) < 1e-6) { up = [0, 1, 0]; bx = up[0] - n[0] * dot(up, n); by = up[1] - n[1] * dot(up, n); bz = up[2] - n[2] * dot(up, n); }
  let B0 = unit([bx, by, bz]), T = cross(B0, n);
  // snap: quantize the in-plane screen turn (e.g. 90 deg so tiny 3x5 digits don't resample at 22.5 deg);
  // per-heading views default to screen-upright (0 deg) so pre-rotated heading art isn't double-rotated
  let snapRad: number | undefined;
  if (o.snap !== undefined && o.snap !== false) {
    const step = ((o.snap === true ? 90 : o.snap) * Math.PI) / 180;
    const theta = Math.atan2(dot(B0, R), dot(B0, U));
    snapRad = Math.round(theta / step) * step;
  } else if (perHeading && o.snap !== false) {
    snapRad = 0;
  }
  if (snapRad !== undefined) {
    const cs = Math.cos(snapRad), sn = Math.sin(snapRad);
    const rs: V3 = [cs * R[0] - sn * U[0], cs * R[1] - sn * U[1], cs * R[2] - sn * U[2]];
    const us: V3 = [sn * R[0] + cs * U[0], sn * R[1] + cs * U[1], sn * R[2] + cs * U[2]];
    const k1 = dot(T, rs), k2 = dot(B0, rs);
    const vx = k1 * B0[0] - k2 * T[0], vy = k1 * B0[1] - k2 * T[1], vz = k1 * B0[2] - k2 * T[2];
    if (Math.hypot(vx, vy, vz) > 1e-6) {
      let B1 = unit([vx, vy, vz]);
      if (dot(B1, us) < 0) B1 = [-B1[0], -B1[1], -B1[2]];
      B0 = B1; T = cross(B0, n);
    }
  }
  const eps = snapRad !== undefined ? 1e-4 : 0;
  // ("px": a texel to a px, or to a K x K block, how far a step along the picture's right goes there)
  const s1 = px ? toScreen(p) : null, s2 = px ? toScreen([p[0] + R[0] * 0.1, p[1] + R[1] * 0.1, p[2] + R[2] * 0.1]) : null;
  const ts = px ? (s1 && s2 ? (0.1 * K) / Math.hypot(s2[0] - s1[0], s2[1] - s1[1]) : 1 / 16) : ((o.size as number | undefined) ?? img.w / 16) / img.w, cw = img.w + 1, corner: (V3 | null)[] = [], scr: ([number, number] | null)[] = [], cn: V3[] = [];
  for (let j = 0; j <= img.h; j++)
    for (let i = 0; i <= img.w; i++) {
      const u = (i - pvx) * ts, v = (pvy - j) * ts, q = onto([p[0] + T[0] * u + B0[0] * v, p[1] + T[1] * u + B0[1] * v, p[2] + T[2] * u + B0[2] * v]);
      corner.push(q); cn.push(grad(q)); scr.push(toScreen(q));
    }
  for (let j = 0; j < img.h; j++)
    for (let i = 0; i < img.w; i++) {
      const col = img.data[j * img.w + i];
      if ((col & 255) < 128) continue;
      const ks = [j * cw + i, j * cw + i + 1, (j + 1) * cw + i + 1, (j + 1) * cw + i], P = ks.map((k) => scr[k]);
      if (P.some((q) => !q)) continue;
      const mid = [0, 1, 2].map((e) => ks.reduce((t, k) => t + corner[k]![e], 0) / 4) as V3, nm = unit([0, 1, 2].map((e) => ks.reduce((t, k) => t + cn[k][e], 0)));
      if (dot(nm, toEye(mid)) < 0.05) continue;
      const t = tone(col, light(mid, nm)), z = axisDepth(mid);
      // the quad's pixels: those whose middle falls in it (two triangles), at least the one its middle is on
      const xs = P.map((q) => q![0]), ys = P.map((q) => q![1]);
      let any = false;
      const inTri = (x: number, y: number, a: number[], b: number[], cc: number[]) => {
        const d1 = (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]), d2 = (x - cc[0]) * (b[1] - cc[1]) - (b[0] - cc[0]) * (y - cc[1]), d3 = (x - a[0]) * (cc[1] - a[1]) - (cc[0] - a[0]) * (y - a[1]);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
      };
      for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
        for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++)
          if (inTri(x + 0.5 + eps, y + 0.5 + eps, P[0]!, P[1]!, P[2]!) || inTri(x + 0.5 + eps, y + 0.5 + eps, P[0]!, P[2]!, P[3]!)) { put(x, y, t, z, 0.15); any = true; }
      if (!any) { const cx = xs.reduce((a, b) => a + b) / 4, cy = ys.reduce((a, b) => a + b) / 4; put(Math.floor(cx), Math.floor(cy), t, z, 0.15); }
    }
}
