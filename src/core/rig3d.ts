// A figure on the 3D layer: a skeleton posed in 3D (in the sprite's px: x across, y away from us, z up,
// as the fields are), its limbs distance fields along the bones (capsules, balls, what the file adds),
// drawn by surface() from the side as a field sprite is (20 degrees down), turned to each heading of
// the compass. What lib/characters/traveler.px.js and rig/warden.px.js each carried as a private engine
// (a camera, two-bone IK, a z-buffer of tubes and balls) becomes a field and a camera like any other.
// rig3d() makes the moves in every direction asked; its flat-blocks mode (the head yellow with a red
// face, the body orange, the right limbs light and the left dark) is how a new move is judged before
// it is painted. gait() gives a walk's numbers by the view, views() places hand-drawn heads.
import type { DecalViews } from "./decal.ts";
import { PxError } from "./errors.ts";
import { HOW, INTACT, PURE, Sdf, bare, exact, fieldOf, onceEach, sdf, type V3 } from "./sdf.ts";
import { figure } from "./rig.ts";

/** A sweep's numbers: its base [x, y], z0, z1, the ways the body faces [x, y] and its right [x, y], its shell. */
export type Sweep = [number, number, number, number, number, number, number, number, number];
type Fn = (...a: number[]) => unknown;
/** Every sweep's parameters and callbacks (for GPU 2D LUT sampling, even when not wrapped in pure()). */
export const SWEEPS = new WeakMap<object, { sweep: Sweep; fns: [Fn, Fn | undefined, Fn | undefined] }>();
/**
 * A sweep's distance: across to the swept rim (a cloth: its two faces), and up to its ends; where it is cut away, at
 * least a step (ponytail: a bound only while the radius changes slowly: lip 1.5). Made here and, for a sweep of pure
 * functions, again in another thread of the same numbers and functions (src/node/threads.ts).
 */
export function sweepDist([bx, by, z0, z1, fx, fy, rx, ry, shell]: Sweep, radius: Fn, keep?: Fn, shift?: Fn) {
  const invH = 1 / (z1 - z0);
  return (x: number, y: number, z: number) => {
    let h = (z - z0) * invH;
    if (h < 0) h = 0; else if (h > 1) h = 1;
    const s = shift ? shift(h) as number[] : undefined, vx = x - bx - (s ? s[0] : 0), vy = y - by - (s ? s[1] : 0);
    const a = Math.atan2(vx * rx + vy * ry, vx * fx + vy * fy), rr = Math.sqrt(vx * vx + vy * vy), Rr = radius(h, a) as number;
    const side = shell ? Math.abs(rr - Rr) - shell : rr - Rr, cap = z0 - z > z - z1 ? z0 - z : z - z1;
    const ms = side > 0 ? side : 0, mc = cap > 0 ? cap : 0;
    const v = (side > cap ? (side < 0 ? side : 0) : (cap < 0 ? cap : 0)) + (ms === 0 ? mc : mc === 0 ? ms : Math.sqrt(ms * ms + mc * mc));
    return keep && !keep(h, a) ? (v > 0.3 ? v : 0.3) : v;
  };
}

// 3D vectors, written out: a pose is a few dozen of them
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3) => mul(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const RAD = Math.PI / 180, UP: V3 = [0, 0, 1];
const SWEEP_A = Array.from({ length: 24 }, (_, k) => (k / 24) * 2 * Math.PI - Math.PI);
const v3 = (v: unknown, what: string): V3 => {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) throw new PxError(`${what} is a point [x, y, z], got ${JSON.stringify(v)}`);
  return v as V3;
};

/**
 * Two bones of lengths l1 and l2 from a reaching for b, in 3D: the joint between them, pushed toward
 * `hint` (a way: a knee forward, an elbow back and out). Out of reach, the bones lie straight toward b.
 */
export function ik3(a: V3, b: V3, l1: number, l2: number, hint: V3): V3 {
  if (!(l1 > 0 && l2 > 0)) throw new PxError(`ik3(a, b, l1, l2, hint): two bone lengths above 0, got ${l1}, ${l2}`);
  const d = sub(b, a), dl = Math.min(len(d), l1 + l2 - 0.01), u = unit(d);
  const x = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = unit(sub(hint, mul(u, dot(hint, u))));
  return add(add(a, mul(u, x)), mul(side, y));
}

/** A body: lengths in px (heights over the sole, bones), the half-widths, and its thickness for the blocks. */
export interface Body {
  /** the hip joints' height over the sole, the spine from them to the shoulders' line, from there to the head's middle */
  hip: number; torso: number; neck: number;
  thigh: number; shin: number; upper: number; fore: number;
  /** the ankle's height over the sole */
  ankle: number;
  /** half the hips' width (the hip joints), and the shoulders: [forward, half the width, down] from the spine's top */
  hips: number; shoulders: V3;
  /** the blocks' thickness: legs and arms [at the root, the joint, the end], the body [hips, chest], the head, a hand, a foot [across, ahead, up] */
  r: { leg: V3; arm: V3; body: [number, number]; head: number; hand: number; foot: V3 };
}
const BODY_KEYS = ["h", "heads", "hip", "torso", "neck", "thigh", "shin", "upper", "fore", "ankle", "hips", "shoulders", "r"];

/**
 * A body from a height and heads (figure()'s landmarks: the crotch, the knees, the ankles, the
 * shoulders, the wrists), its thickness scaled from the traveler's (34 px, 3 heads); every number given wins.
 */
export function bodyOf(spec: Record<string, unknown> = {}): Body {
  const bad = Object.keys(spec).filter((k) => !BODY_KEYS.includes(k));
  if (bad.length) throw new PxError(`rig3d: body has no ${bad.join(", ")} (it takes ${BODY_KEYS.join(", ")})`);
  const h = (spec.h ?? 34) as number, heads = (spec.heads ?? 3) as number, F = figure(h, heads), k = h / 34;
  const up = (row: number) => h - row, headR = F.head / 2, chest = up(F.shoulders) + 1;
  const hip = up(F.crotch), knee = up(F.knees), ankle = up(F.ankles), wrist = up(F.wrists);
  const r = { leg: [1.6 * k, 1.5 * k, 1.4 * k] as V3, arm: [1.1 * k, 1 * k, 0.9 * k] as V3, body: [3.6 * k, 3.9 * k] as [number, number], head: headR, hand: k, foot: [1.6 * k, 2.3 * k, 1.1 * k] as V3, ...(spec.r as object) };
  const B: Body = {
    hip, torso: chest - hip, neck: h - headR - chest, thigh: hip - knee, shin: knee - ankle, upper: (chest - 1 - wrist) / 2, fore: (chest - 1 - wrist) / 2, ankle,
    // (the arms against the body, never out past it: at few heads figure()'s shoulders are wider than its torso)
    hips: Math.max(r.leg[0], F.hipW / 2 - r.leg[0]), shoulders: [0, Math.max(r.arm[0] + 1, Math.min(F.shoulderW / 2 - r.arm[0], r.body[1] + r.arm[0])), -1], r,
  };
  for (const key of BODY_KEYS.slice(2, -1)) if (spec[key] !== undefined) (B as unknown as Record<string, unknown>)[key] = spec[key];
  for (const key of ["hip", "torso", "neck", "thigh", "shin", "upper", "fore", "ankle", "hips"] as const) if (!(Number.isFinite(B[key]) && B[key] >= 0)) throw new PxError(`rig3d: body's ${key} is a length in px, got ${JSON.stringify(B[key])}`);
  v3(B.shoulders, "rig3d: body's shoulders ([forward, half the width, down])");
  return B;
}

/**
 * A pose: the file's own numbers, each with a default. feet: [[forward, right], ...] of each foot
 * (left, right) on the floor from under the pelvis; lift: each foot up (the whole foot: a step); toes: each foot's
 * heading, degrees out from the hips' forward (its knee aims over it); heel: px each heel is raised, the foot turned
 * on its ball (the toes on the floor, the ankle up on the arc round it); point: degrees each foot off the floor
 * turns at its ankle from square to its shin (+ pointed, - flexed; null the rig's level foot), its toes the way its
 * knee points; down: the pelvis lowered; rise: the chest and the head raised along the spine over a still pelvis (a breath; a head that lags the bob); lean:
 * degrees forward, tilt: to the right; turn: the hips turned from the heading (degrees, clockwise from
 * above), twist: the shoulders against the hips, head: the head against the shoulders; hands:
 * [[forward, right, up], ...] of each hand from its shoulder; grip: both hands on one line instead (a
 * broom, a staff), `from` and `to` [forward, right, up] from under the pelvis as the shoulders face, each
 * hand `at` [left, right] of the way; elbow: the way the elbows bend, [forward, out, up] in the shoulders'
 * frame (out mirrored for the left arm; default [-0.4, 0.5, -1], mostly down); air: in the air (a jump's
 * frames: pxl check doesn't ask its feet to be on the ground, the frame's data says air); away: both feet moved
 * that far from us along the view's depth (px; rig3d's soles sets it by heading); roll: degrees the whole figure,
 * posed as the rest says (its feet on a floor of its own, down its pelvis's height), is then turned in the picture's
 * plane about its pelvis, + its head toward the picture's left (back, for a figure facing right: a fall, lying on
 * the floor): its parts are built on it upright and turned with it; nod: degrees the neck (the chest to the head's
 * middle) stands from upright as drawn, turned to it in the picture's plane about the chest, + its head toward the
 * picture's right (forward, for a figure facing right: lying back, the head stands over the chest, the chin on it).
 */
export interface Pose { feet?: number[][]; lift?: number[]; toes?: number[]; heel?: number[]; point?: (number | null)[]; down?: number; rise?: number; away?: number; shift?: number[]; lean?: number; tilt?: number; turn?: number; twist?: number; head?: number; hands?: number[][]; elbow?: number[] | number[][] | { l?: number[]; r?: number[] }; grip?: { from: number[]; to: number[]; at: number[] }; air?: boolean; roll?: number; nod?: number; [k: string]: unknown }

/** A piece of a part: its field, and where on it a point is: h along it (0..1) and a round it (radians from the way the body faces, toward its right), and its paint. */
export interface Piece { field: Sdf; at: (p: V3) => [number, number, V3]; paint?: unknown }
const isPiece = (v: unknown): v is Piece => typeof v === "object" && v !== null && (v as Piece).field instanceof Sdf;

/** The joints a pose puts where, turned to a heading (compass degrees: 0 away from us, 90 right, 180 toward us). */
export interface Joints {
  heading: number; f: V3; r: V3; up: V3; spine: V3; pelvis: V3; chest: V3; head: V3;
  /** the shoulders' and the head's frames (twist, head) */
  sh: { f: V3; r: V3 }; hd: { f: V3; r: V3; heading: number };
  /** each leg: its sole's heel, ball and toe (on the floor, up with lift, the heel with heel), foot its middle along the foot's own heading */
  legs: { hip: V3; knee: V3; ankle: V3; foot: V3; heel: V3; ball: V3; toe: V3; heading: number; point?: number }[];
  arms: { sh: V3; elbow: V3; hand: V3 }[];
  /** the pose's grip, [from, to]: the line the hands hold */
  grip?: [V3, V3];
  /** the pose's roll: these joints upright, as the parts are built on them; turned() gives them as drawn */
  roll?: number;
  /** in a draw hook: a line of pixels from a to b in the figure's own depth (a held broom, a staff); `{ behind: true }` draws only where the figure has no opaque pixel, `{ over: true }` draws unconditionally in front */
  rod?(a: V3, b: V3, paint: unknown, opts?: { behind?: boolean; over?: boolean }): void;
  /** in a draw hook: a 3D motion smear along a path of tip points `V3[]` or `[root, tip][]` segments, depth-tested against the figure (`{ behind: true }` only behind, `{ over: true }` unconditionally in front) */
  smear?(path: (V3 | [V3, V3])[], width: number | ((t: number) => number), paint: unknown, opts?: { behind?: boolean; over?: boolean }): void;
  /** a limb along a bone, a flat-ended frustum (greave/gauntlet/cuff), a ball turned with the body: pieces for parts() */
  limb(a: V3, b: V3, r0: number, r1?: number, paint?: unknown): Piece;
  frustum(a: V3, b: V3, r0: number, r1?: number, paint?: unknown): Piece;
  ball(c: V3, r: number | number[], paint?: unknown): Piece;
  /** a surface swept round an upright through `base` from z0 up to z1 (a tunic, a cloak), see SweepOpts */
  sweep(base: V3, z0: number, z1: number, radius: (h: number, a: number) => number, o?: SweepOpts): Piece;
  /** smoothly (or sharply) melt multiple pieces/fields into one field, optionally naming a sub-part */
  union(pieces: (Piece | Sdf)[], opts?: { smooth?: number; part?: string }): Sdf;
  /** a hand-drawn decal pinned on the figure at `point` (a face's eyes), its other views by the angle; `on` the field it lies on (default the whole figure: an eye on the skull, not on the lock nearest) */
  decal(asset: string, point: V3, o?: { views?: DecalViews; up?: V3; on?: Sdf; lit?: boolean | "surface"; glow?: boolean; depth?: number; mode?: "pin" | "wrap"; size?: number | "px"; snap?: boolean | number }): DecalPiece;
  /** brushes scattered on a field (sdf.scatter's: tufts, strands), drawn on the figure before its line round */
  scatter(field: Sdf, o?: Record<string, unknown>): ScatterPiece;
  /** scalp/shoulder-anchored procedural 3D hair or cloth strand with torso capsule collision push-out */
  strand(root: V3 | "scalp" | "nape", pts: V3[], r0: number, r1?: number, paint?: unknown, opts?: { collide?: boolean; pad?: number; smooth?: number }): Sdf;
  /** shoulder-anchored 3D cape draped behind the shoulders with analytical torso capsule collision push-out across all 8 headings */
  cape(opts?: { width?: number; length?: number; sway?: number; trail?: number; lift?: number; thickness?: number; pad?: number; paint?: unknown; ribs?: number }): Sdf;
}
/** A sweep's shape: `keep(h, a)` which of it there is (a cloak open in front), `shift(h)` the way that height of it is carried off the axis (trailing), `shell` half its thickness (a cloth; none: solid), `paint` as a piece's. */
export interface SweepOpts { keep?: (h: number, a: number) => unknown; shift?: (h: number) => number[]; shell?: number; paint?: unknown }
export interface DecalPiece { decal: { asset: string; point: V3; views?: DecalViews; up?: V3; on?: Sdf; lit?: boolean | "surface"; glow?: boolean; depth?: number; mode?: "pin" | "wrap"; size?: number | "px"; snap?: boolean | number } }
export interface ScatterPiece { scatter: { field: Sdf; o: Record<string, unknown> } }
const frameAt = (deg: number) => { const s = Math.sin(deg * RAD), c = Math.cos(deg * RAD); return { f: [s, c, 0] as V3, r: [c, -s, 0] as V3 }; };
const num = (v: unknown, d: number, what: string) => { const x = v ?? d; if (!Number.isFinite(x)) throw new PxError(`rig3d: a pose's ${what} is a number, got ${JSON.stringify(v)}`); return x as number; };
const pairs = (v: unknown, d: number[][], n: number, what: string) => {
  const a = (v ?? d) as number[][];
  if (!Array.isArray(a) || a.length !== 2 || !a.every((q) => Array.isArray(q) && q.length === n && q.every(Number.isFinite))) throw new PxError(`rig3d: a pose's ${what} is [left, right], each [${n === 2 ? "forward, right" : "forward, right, up"}], got ${JSON.stringify(v)}`);
  return a;
};

export function jointsOf(B: Body, p: Pose, heading: number): Joints {
  const turn = num(p.turn, 0, "turn"), twist = num(p.twist, 0, "twist"), hdeg = num(p.head, 0, "head");
  const { f, r } = frameAt(heading + turn), sh = frameAt(heading + turn + twist), hd = { ...frameAt(heading + turn + twist + hdeg), heading: heading + turn + twist + hdeg };
  const lean = num(p.lean, 0, "lean") * RAD, tilt = num(p.tilt, 0, "tilt") * RAD, down = num(p.down, 0, "down"), rise = num(p.rise, 0, "rise"), away = num(p.away, 0, "away"), roll = num(p.roll, 0, "roll");
  const two = (key: "lift" | "toes" | "heel", what = "") => {
    const v = p[key] ?? [0, 0];
    if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite) || (key === "heel" && !v.every((x) => x >= 0))) throw new PxError(`rig3d: a pose's ${key} is [left, right]${what}, got ${JSON.stringify(p[key])}`);
    return v;
  };
  const lift = two("lift"), toes = two("toes", ", each foot's heading in degrees out from the hips' forward"), heel = two("heel", ", px each heel is raised (0 or more), the foot turned on its ball");
  const point = (p.point ?? [null, null]) as (number | null)[];
  if (!Array.isArray(point) || point.length !== 2 || !point.every((v) => v === null || Number.isFinite(v))) throw new PxError(`rig3d: a pose's point is [left, right], degrees each foot off the floor turns at its ankle from square to its shin (+ pointed, - flexed; null keeps the rig's level foot), got ${JSON.stringify(p.point)}`);
  const feet = pairs(p.feet, [[0, -B.hips], [0, B.hips]], 2, "feet"), reach = B.upper + B.fore;
  const hands = pairs(p.hands, [[0, -B.r.arm[0], -reach], [0, B.r.arm[0], -reach]], 3, "hands");
  // the way the elbows bend: a hint [forward, out, up] in the shoulders' frame, or per-arm [left, right] / { l, r } (mostly down by default)
  const DEF_ELBOW: V3 = [-0.4, 0.5, -1];
  let eh: [V3, V3];
  if (p.elbow === undefined) eh = [DEF_ELBOW, DEF_ELBOW];
  else if (Array.isArray(p.elbow) && p.elbow.length === 2 && Array.isArray(p.elbow[0])) {
    eh = [v3(p.elbow[0], "rig3d: pose elbow[0] (left [forward, out, up])"), v3(p.elbow[1], "rig3d: pose elbow[1] (right [forward, out, up])")];
  } else if (typeof p.elbow === "object" && p.elbow !== null && !Array.isArray(p.elbow)) {
    const eo = p.elbow as Record<string, unknown>;
    const bad = Object.keys(eo).filter((k) => k !== "l" && k !== "r");
    if (bad.length) throw new PxError(`rig3d: a pose's elbow object takes { l?, r? }, not ${bad.join(", ")}`);
    eh = [eo.l !== undefined ? v3(eo.l, "rig3d: pose elbow.l") : DEF_ELBOW, eo.r !== undefined ? v3(eo.r, "rig3d: pose elbow.r") : DEF_ELBOW];
  } else {
    const e = v3(p.elbow, "rig3d: a pose's elbow (the way the elbows bend, [forward, out, up], [left, right], or { l, r })");
    eh = [e, e];
  }
  const local = (o: V3, fr: { f: V3; r: V3 }, a: number, b: number, c: number) => add(o, add(add(mul(fr.f, a), mul(fr.r, b)), mul(UP, c)));
  // a grip: both hands on one line, its ends from under the pelvis as the shoulders face
  const g = p.grip as { from: V3; to: V3; at: number[] } | undefined;
  if (g !== undefined && !(g && typeof g === "object" && [g.from, g.to].every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)) && Array.isArray(g.at) && g.at.length === 2 && g.at.every(Number.isFinite)))
    throw new PxError(`rig3d: a pose's grip is { from: [forward, right, up], to: [...] (px from under the pelvis), at: [left, right] (each hand's share of the way) }, got ${JSON.stringify(p.grip)}`);
  const grip = g && ([local([0, 0, 0], sh, ...g.from), local([0, 0, 0], sh, ...g.to)] as [V3, V3]);
  const shift = p.shift ?? [0, 0];
  if (!Array.isArray(shift) || shift.length !== 2 || !shift.every(Number.isFinite)) throw new PxError(`rig3d: a pose's shift is [forward, right] (px), got ${JSON.stringify(p.shift)}`);
  const spine = unit(add(add(mul(UP, Math.cos(lean)), mul(sh.f, Math.sin(lean))), mul(sh.r, Math.sin(tilt))));
  const pelvis: V3 = local([0, 0, B.hip - down], { f, r }, shift[0], shift[1], 0), chest = add(pelvis, mul(spine, B.torso + rise));
  // the neck along the spine, or turned about the chest to stand `nod` from upright once roll has turned the figure
  let head = add(chest, mul(spine, B.neck));
  if (p.nod !== undefined) {
    const n = sub(head, chest), b = (num(p.nod, 0, "nod") + roll) * RAD - Math.atan2(n[0], n[2]);
    head = add(chest, [n[0] * Math.cos(b) + n[2] * Math.sin(b), n[1], n[2] * Math.cos(b) - n[0] * Math.sin(b)]);
  }
  // a foot along its own heading (toes out from the hips': its knee aimed over it), its sole on the floor under the
  // ankle as the blocks' foot runs: the heel `back` behind the ankle, the toe `ahead`, the ball halfway from the foot's
  // middle to the toe; a heel raised turns the foot on its ball, the ankle on the arc round it (lift raises it all)
  const k = B.r.foot[1] / 2.3, back = B.r.foot[1] - 1.1 * k, ahead = 1.1 * k + B.r.foot[1], bd = (1.1 * k + ahead) / 2;
  const legs = [0, 1].map((i) => {
    const hip = local(pelvis, { f, r }, 0, i ? B.hips : -B.hips, 0), fh = heading + turn + (i ? toes[1] : -toes[0]), ff = frameAt(fh).f;
    let ankle = local([0, away, B.ankle + lift[i]], { f, r }, feet[i][0], feet[i][1], 0), way = ff;
    const sole = (d: number): V3 => [ankle[0] + ff[0] * d, ankle[1] + ff[1] * d, ankle[2] - B.ankle], ball = sole(bd), toe = sole(ahead);
    let hl = sole(-back);
    if (heel[i] > 0) {
      // (a point `a` along the foot and `u` up from the ball turned up by the angle that raises the heel that much)
      const s = Math.min(1, heel[i] / (bd + back)), c = Math.sqrt(1 - s * s), on = (a: number, u: number) => add(ball, add(mul(ff, a * c + u * s), [0, 0, u * c - a * s]));
      ankle = on(-bd, B.ankle); hl = on(-bd - back, 0); way = add(mul(ff, c), [0, 0, -s]);
    }
    const hint = add(ff, [0, 0, 0.3]), knee = ik3(hip, ankle, B.thigh, B.shin, hint), pt = point[i];
    if (pt === null) return { hip, ankle, knee, foot: add(ankle, mul(way, 1.1 * k)), heel: hl, ball, toe, heading: fh };
    if (heel[i] > 0) throw new PxError(`rig3d: a pose's heel turns a foot on its ball on the floor, its point a foot off it at the ankle: give the ${i ? "right" : "left"} foot one of them`);
    // a free foot: square to its shin in the knee's plane (its toes the way the knee points, as ik3 bends it), turned
    // round the knee's hinge toward the shin's line by point; its sole B.ankle under the ankle along it
    const u = unit(sub(ankle, hip)), hinge = cross(u, unit(sub(hint, mul(u, dot(hint, u))))), s = unit(sub(ankle, knee)), sq = cross(hinge, s);
    const c = Math.cos(pt * RAD), sn = Math.sin(pt * RAD), fw = add(mul(sq, c), mul(s, sn)), dn = sub(mul(s, c), mul(sq, sn)), at = (d: number) => add(add(ankle, mul(fw, d)), mul(dn, B.ankle));
    return { hip, ankle, knee, foot: add(ankle, mul(fw, 1.1 * k)), heel: at(-back), ball: at(bd), toe: at(ahead), heading: fh, point: pt };
  });
  const arms = [0, 1].map((i) => {
    const s = local(chest, sh, B.shoulders[0], i ? B.shoulders[1] : -B.shoulders[1], B.shoulders[2]);
    const hand = grip ? add(grip[0], mul(sub(grip[1], grip[0]), g!.at[i])) : local(s, sh, hands[i][0], hands[i][1], hands[i][2]);
    const e = eh[i];
    return { sh: s, hand, elbow: ik3(s, hand, B.upper, B.fore, local([0, 0, 0], sh, e[0], i ? e[1] : -e[1], e[2])) };
  });
  // where on a piece a point is: along its bone (or up a ball) and round it, from the way the body faces
  const round = (q: V3) => Math.atan2(dot(q, r), dot(q, f));
  const paintOf = (v: unknown, what: string) => {
    if (v !== undefined && typeof v !== "string" && typeof v !== "function") throw new PxError(`rig3d: ${what}'s paint is a material (a ramp of keys, "RPp", or a name in mats) or (h, a, outside) => one, got ${JSON.stringify(v)}`);
    return v;
  };
  return {
    heading, f, r, up: UP, spine, pelvis, chest, head, sh, hd, legs, arms, ...(grip ? { grip } : {}), ...(roll ? { roll } : {}),
    limb: (a, b, r0, r1 = r0, paint) => {
      v3(a, "limb(a, b, r0, r1, paint): a"); v3(b, "limb: b");
      if (!(r0 > 0) || !(r1 >= 0)) throw new PxError(`limb(a, b, r0, r1, paint): radii in px, above 0, got ${r0}, ${r1}`);
      const d = sub(b, a), dd = dot(d, d) || 1e-12;
      return { field: sdf.capsule(a, b, r0, r1), paint: paintOf(paint, "a limb"), at: (q) => { const t = Math.max(0, Math.min(1, dot(sub(q, a), d) / dd)), out = sub(q, add(a, mul(d, t))); return [t, round(out), out]; } };
    },
    frustum: (a, b, r0, r1 = r0, paint) => {
      v3(a, "frustum(a, b, r0, r1, paint): a"); v3(b, "frustum: b");
      if (!(r0 >= 0) || !(r1 >= 0) || !(Math.max(r0, r1) > 0)) throw new PxError(`frustum(a, b, r0, r1, paint): radii in px, >= 0 with at least one > 0, got ${r0}, ${r1}`);
      const d = sub(b, a), dd = dot(d, d) || 1e-12;
      return { field: sdf.frustum(a, b, r0, r1), paint: paintOf(paint, "a frustum"), at: (q) => { const t = Math.max(0, Math.min(1, dot(sub(q, a), d) / dd)), out = sub(q, add(a, mul(d, t))); return [t, round(out), out]; } };
    },
    ball: (c, rr, paint) => {
      v3(c, "ball(c, r, paint): c");
      const R = (typeof rr === "number" ? [rr, rr, rr] : rr) as V3;
      if (!(Array.isArray(R) && R.length === 3 && R.every((x) => x > 0))) throw new PxError(`ball(c, r, paint): r is a radius or [across, ahead, up] in px, got ${JSON.stringify(rr)}`);
      return { field: sdf.ellipsoid(R).rotate(-(heading + turn), "z").at(c), paint: paintOf(paint, "a ball"), at: (q) => { const o = sub(q, c); return [Math.max(0, Math.min(1, (o[2] + R[2]) / (2 * R[2]))), round(o), o]; } };
    },
    sweep: (base, z0, z1, radius, so = {}) => {
      v3(base, "sweep(base, z0, z1, radius, opts): base");
      const { keep, shift, shell = 0, paint } = so;
      if (!(z1 > z0) || typeof radius !== "function" || (keep !== undefined && typeof keep !== "function") || (shift !== undefined && typeof shift !== "function") || !(shell >= 0))
        throw new PxError("sweep(base, z0, z1, (h, a) => radius, { keep?, shift?, shell?, paint? }): from z0 up to z1 (px), its radius at height h (0..1) and angle a (0 the way the body faces)");
      const H = z1 - z0, fx = f[0], fy = f[1], rx = r[0], ry = r[1], bx = base[0], by = base[1];
      // its box: the radius and the shift sampled over it
      let R = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0;
      for (let i = 0; i <= 8; i++) {
        const h = i * 0.125, s = shift?.(h);
        if (s) { if (s[0] < x0) x0 = s[0]; if (s[0] > x1) x1 = s[0]; if (s[1] < y0) y0 = s[1]; if (s[1] > y1) y1 = s[1]; }
        for (let k = 0; k < 24; k++) { const r2 = radius(h, SWEEP_A[k]); if (r2 > R) R = r2; }
      }
      const pad = R * 1.25 + shell + 0.5, nums: Sweep = [bx, by, z0, z1, fx, fy, rx, ry, shell], d = sweepDist(nums, radius, keep, shift);
      SWEEPS.set(d, { sweep: nums, fns: [radius, keep, shift] });
      // (its radius, keep and shift pure, pure(): d reads nothing but them and these numbers, which name it, and its `at`
      // is pure too, the same steps, for a pure function to read; made again of them in another thread, HOW)
      const fns = [radius, keep, shift].map((g) => (g === undefined ? "-" : PURE.get(g))), key = fns.every((k) => k) ? `sweep(${exact(nums)};${fns.join(";")})` : undefined;
      if (key) HOW.set(d, { sweep: nums, fns: [radius, keep, shift] });
      const checks = [radius, keep, shift].flatMap((g) => (g && INTACT.get(g)) || []);
      const field = fieldOf(d, [bx + x0 - pad, by + y0 - pad, z0 - 0.5], [bx + x1 + pad, by + y1 + pad, z1 + 0.5], 1.5, key, key ? (seen) => onceEach(checks, seen) : undefined,
        key ? undefined : [radius, keep, shift].flatMap((g, i): [string, unknown][] => (fns[i] ? [] : [[`a sweep's ${["radius", "keep", "shift"][i]}`, g]])));
      return { field, paint: paintOf(paint, "a sweep"), at: key && bare.pure ? bare.pure({ z0, H, bx, by, shift, f, r }, (q: V3): [number, number, V3] => {
        const h = Math.max(0, Math.min(1, (q[2] - z0) / H)), s = shift?.(h) ?? [0, 0, 0], o: V3 = [q[0] - bx - s[0], q[1] - by - s[1], 0];
        return [h, Math.atan2(o[0] * r[0] + o[1] * r[1] + o[2] * r[2], o[0] * f[0] + o[1] * f[1] + o[2] * f[2]), o];
      }) : (q) => {
        const h = Math.max(0, Math.min(1, (q[2] - z0) / H)), s = shift?.(h) ?? [0, 0, 0], o: V3 = [q[0] - bx - s[0], q[1] - by - s[1], 0];
        return [h, round(o), o];
      } };
    },
    decal: (asset, point, o = {}) => {
      if (typeof asset !== "string" || !asset) throw new PxError(`decal(asset, point, { views, up, on, lit, mode, size, snap }): a sprite's name, got ${JSON.stringify(asset)}`);
      if (o.on !== undefined && !(o.on instanceof Sdf)) throw new PxError("decal(asset, point, { on }): on is the field it lies on");
      return { decal: { asset, point: v3(point, "decal(asset, point): point"), views: o.views, up: o.up, on: o.on, lit: o.lit, glow: o.glow, depth: o.depth, mode: o.mode, size: o.size, snap: o.snap } };
    },
    scatter: (field, o = {}) => {
      if (!(field instanceof Sdf)) throw new PxError("scatter(field, opts): brushes scattered on a field (sdf.scatter's options)");
      return { scatter: { field, o } };
    },
    union: (pieces, uo = {}) => {
      if (!Array.isArray(pieces) || !pieces.length) throw new PxError("j.union(pieces, { smooth?, part? }): needs a non-empty array of pieces (j.limb, j.ball, j.sweep) or fields");
      if (uo && typeof uo === "object") {
        const bad = Object.keys(uo).filter((k) => k !== "smooth" && k !== "part");
        if (bad.length) throw new PxError(`j.union: unknown option ${bad.join(", ")} (takes smooth, part)`);
      }
      const ramps = new Set<string>();
      const fields = pieces.map((q) => pieceToField(q, ramps, "j.union"));
      let f = sdf.union(fields, uo?.smooth !== undefined ? { smooth: uo.smooth } : {});
      if (uo?.part !== undefined) f = f.part(uo.part);
      if (ramps.size) UNION_RAMPS.set(f, [...ramps]);
      return f;
    },
    strand: (root, pts, r0, r1 = r0 * 0.5, paint, so = {}) => {
      if (!Array.isArray(pts) || !pts.length) throw new PxError("j.strand(root, pts, r0, r1?, paint?, opts?): needs a non-empty array of offsets/points");
      if (!(r0 > 0) || !(r1 >= 0)) throw new PxError(`j.strand: radii must be > 0, got ${r0}, ${r1}`);
      const collide = so.collide !== false;
      const pad = so.pad ?? 0.6;
      const smooth = so.smooth ?? 0.5;
      const origin: V3 = root === "scalp"
        ? add(head, mul(UP, B.r.head * 0.72))
        : root === "nape"
        ? add(add(head, mul(hd.f, -B.r.head * 0.88)), mul(UP, -B.r.head * 0.35))
        : v3(root, "j.strand: root");
      const torsoR = Math.max(B.r.body[0], B.r.body[1]) + pad;
      const pushOut = (pt: V3, rad: number): V3 => {
        if (!collide) return pt;
        const ab = sub(chest, pelvis);
        const ab2 = dot(ab, ab) || 1e-9;
        const u = Math.max(0, Math.min(1, dot(sub(pt, pelvis), ab) / ab2));
        const closest = add(pelvis, mul(ab, u));
        const diff = sub(pt, closest);
        const dist = len(diff);
        const minDist = torsoR + rad;
        if (dist >= minDist) return pt;
        const outDir = dist > 1e-4 ? mul(diff, 1 / dist) : unit(mul(sh.f, -1));
        return add(closest, mul(outDir, minDist));
      };
      const chain: V3[] = [origin];
      for (let i = 0; i < pts.length; i++) {
        const off = v3(pts[i], `j.strand: pts[${i}]`);
        // Interpret points as [forward, right, up] offsets from root in head/shoulder frame
        const worldPt = local(origin, root === "scalp" || root === "nape" ? hd : sh, off[0], off[1], off[2]);
        const frac = (i + 1) / pts.length;
        const rAt = r0 + (r1 - r0) * frac;
        chain.push(pushOut(worldPt, rAt));
      }
      const segs: Sdf[] = [];
      for (let i = 0; i + 1 < chain.length; i++) {
        const fa = i / (chain.length - 1), fb = (i + 1) / (chain.length - 1);
        const ra = Math.max(0.25, r0 + (r1 - r0) * fa);
        const rb = Math.max(0.25, r0 + (r1 - r0) * fb);
        segs.push(sdf.capsule(chain[i], chain[i + 1], ra, rb));
      }
      let f = segs.length === 1 ? segs[0] : sdf.union(segs, { smooth });
      const ptSpec = paintOf(paint, "j.strand");
      if (typeof ptSpec === "string") f = f.mat(ptSpec);
      return f;
    },
    cape: (co = {}) => {
      const length = co.length ?? B.torso + B.hip * 0.65;
      const width = co.width ?? B.shoulders[1] * 2.1;
      const sway = co.sway ?? 0;
      const trail = co.trail ?? 2.2;
      const lift = co.lift ?? 0;
      const thick = co.thickness ?? 0.9;
      const pad = co.pad ?? 0.7;
      const ribs = Math.max(3, Math.min(7, Math.round(co.ribs ?? 5)));
      const torsoR = Math.max(B.r.body[0], B.r.body[1]) + pad;
      const pushBack = (pt: V3): V3 => {
        const ab = sub(chest, pelvis);
        const ab2 = dot(ab, ab) || 1e-9;
        const u = Math.max(0, Math.min(1, dot(sub(pt, pelvis), ab) / ab2));
        const closest = add(pelvis, mul(ab, u));
        const diff = sub(pt, closest);
        const dist = len(diff);
        const minDist = torsoR + thick;
        if (dist >= minDist) return pt;
        const dir = dist > 1e-4 ? mul(diff, 1 / dist) : unit(mul(sh.f, -1));
        return add(closest, mul(dir, minDist));
      };
      // Anchor across left..right shoulder collar behind chest and sweep vertical cloth strips down
      const segs: Sdf[] = [];
      const steps = 4;
      for (let ri = 0; ri < ribs; ri++) {
        const uLat = ribs > 1 ? (ri / (ribs - 1)) * 2 - 1 : 0; // -1 (left) .. +1 (right)
        const shRoot = add(
          add(chest, mul(sh.r, uLat * width * 0.45)),
          add(mul(sh.f, -(B.r.body[1] * 0.78)), mul(UP, -0.5)),
        );
        const pts: V3[] = [shRoot];
        for (let s = 1; s <= steps; s++) {
          const frac = s / steps;
          const flare = 1 + 0.35 * frac;
          const lat = uLat * width * 0.48 * flare + sway * frac * frac;
          const back = -(B.r.body[1] * 0.85 + trail * frac * frac);
          const dz = -(length * frac) + lift * frac * frac;
          const raw = add(add(chest, mul(sh.r, lat)), add(mul(sh.f, back), mul(UP, Math.max(-chest[2] + 0.8, dz))));
          pts.push(pushBack(raw));
        }
        for (let s = 0; s < steps; s++) {
          segs.push(sdf.capsule(pts[s], pts[s + 1], thick, thick * 1.05));
        }
      }
      let f = sdf.union(segs, { smooth: 1.1 });
      const ptSpec = paintOf(co.paint, "j.cape");
      if (typeof ptSpec === "string") f = f.mat(ptSpec);
      return f;
    },
  };
}

// ---------------------------------------------------------------- roll: the whole figure turned
// about its pelvis in the picture's plane (round the view's depth, y), + its top toward -x
const turn = (j: Joints) => {
  const c = Math.cos((j.roll ?? 0) * RAD), s = Math.sin((j.roll ?? 0) * RAD), v = (q: V3): V3 => [q[0] * c - q[2] * s, q[1], q[0] * s + q[2] * c];
  return { v, p: (q: V3) => add(j.pelvis, v(sub(q, j.pelvis))) };
};
/** The joints as drawn: turned by the pose's roll (the joints jointsOf gives are upright, as the parts are built on them). */
export function turned(j: Joints): Joints {
  if (!j.roll) return j;
  const { v, p } = turn(j);
  return { ...j, roll: 0, f: v(j.f), r: v(j.r), up: v(j.up), spine: v(j.spine), chest: p(j.chest), head: p(j.head), sh: { f: v(j.sh.f), r: v(j.sh.r) }, hd: { ...j.hd, f: v(j.hd.f), r: v(j.hd.r) },
    legs: j.legs.map((L) => ({ ...L, hip: p(L.hip), knee: p(L.knee), ankle: p(L.ankle), foot: p(L.foot), heel: p(L.heel), ball: p(L.ball), toe: p(L.toe) })),
    arms: j.arms.map((A) => ({ sh: p(A.sh), elbow: p(A.elbow), hand: p(A.hand) })), ...(j.grip ? { grip: [p(j.grip[0]), p(j.grip[1])] as [V3, V3] } : {}) };
}
/** A field built on the joints upright, turned with them. */
export const turnField = (j: Joints, f: Sdf): Sdf => (j.roll ? f.at(mul(j.pelvis, -1)).rotate(-j.roll, "y").at(j.pelvis) : f);

/** The flat blocks' colors: the head, the face patch, the body, the right limbs (light), the left (dark). */
export const BLOCKS = { head: "#f2cd3a", face: "#d8402e", body: "#e7763a", right: "#98e2ec", left: "#2b6b91" };
/** Nothing below the ground: what lies on it stops there. */
const GROUND = sdf.plane([0, 0, -1], 0.2);

/** A tube from a to b, its ends flat (a capped cone turned onto the bone): a body that ends at the hips, not in a point between the legs. */
function tube(a: V3, b: V3, r0: number, r1: number): Sdf {
  const d = sub(b, a), l = len(d), u = mul(d, 1 / (l || 1)), ax: V3 = [-u[1], u[0], 0], s = len(ax);
  const f = sdf.cone(r0, Math.max(l, 1e-3), r1);
  return (s > 1e-9 ? f.rotate((Math.atan2(s, u[2]) * 180) / Math.PI, mul(ax, 1 / s)) : u[2] < 0 ? f.rotate(180, "x") : f).at(a);
}
/** The skeleton as flat blocks: a material and a part each, the head a ball with a red patch where the face is. */
export function blocksOf(B: Body, j: Joints): Sdf {
  const R = B.r, side = (i: number) => (i ? "right" : "left");
  // a foot: heel to toe along its heading; its heel up, what is behind the ball turned up on it (jointsOf's angle)
  const foot = (L: Joints["legs"][number]) => {
    const e = sdf.ellipsoid(R.foot), up = L.heel[2] - L.ball[2];
    // a free foot (point): along its own heel-toe line
    if (L.point !== undefined) { const d = unit(sub(L.toe, L.heel)); return e.rotate((Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180) / Math.PI, "x").rotate((-Math.atan2(d[0], d[1]) * 180) / Math.PI, "z").at(L.foot); }
    if (!(up > 0)) return e.rotate(-L.heading, "z").at(L.foot);
    const mid = e.at(0, -R.foot[1] / 2, B.ankle), deg = (Math.asin(Math.min(1, up / (1.5 * R.foot[1]))) * 180) / Math.PI;
    return sdf.union(mid.intersect(sdf.plane([0, -1, 0])), mid.intersect(sdf.plane([0, 1, 0])).rotate(-deg, "x")).rotate(-L.heading, "z").at(L.ball);
  };
  const parts: Sdf[] = [];
  j.legs.forEach((L, i) => parts.push(sdf.union(sdf.capsule(L.hip, L.knee, R.leg[0], R.leg[1]), sdf.capsule(L.knee, L.ankle, R.leg[1], R.leg[2]), foot(L)).mat(side(i)).part(`leg${i}`)));
  parts.push(tube(j.pelvis, j.chest, R.body[0], R.body[1]).mat("body").part("body"));
  j.arms.forEach((A, i) => parts.push(sdf.union(sdf.capsule(A.sh, A.elbow, R.arm[0], R.arm[1]), sdf.capsule(A.elbow, A.hand, R.arm[1], R.arm[2]), sdf.sphere(R.hand).at(A.hand)).mat(side(i)).part(`arm${i}`)));
  const k = R.head / 5.5;
  parts.push(sdf.sphere(R.head).at(j.head).mat("head").part("head"));
  parts.push(sdf.ellipsoid([2.4 * k, 2.4 * k, 2 * k]).rotate(-j.hd.heading, "z").at(add(j.head, mul(j.hd.f, R.head * 0.85))).mat("face").part("face"));
  return turnField(j, sdf.union(parts)).intersect(GROUND);
}
export const BLOCK_MATS = Object.fromEntries(Object.entries(BLOCKS).map(([k, v]) => [k, [v]]));

/**
 * rig3d's soles: how far (px, away from us) each heading's feet stand along the view's depth so that the rest
 * pose's lowest foot point (the blocks' foot: its ball and the shin's end round the ankle, down to the ground) lands
 * on the row it does facing us:
 * seen from above, a foot nearer us stands lower, so a profile's near foot (the hips' width nearer) and a heel
 * toward us (facing away, the toes ahead) end on rows of their own.
 */
const solesCache = new Map<string, Map<number, number>>();
export function solesOf(B: Body, headings: number[], pitch: number): Map<number, number> {
  const [a, b, c] = B.r.foot, e = B.r.leg[2];
  const key = `${B.hip},${B.torso},${B.neck},${B.thigh},${B.shin},${B.upper},${B.fore},${B.ankle},${B.hips},${B.shoulders[0]},${B.shoulders[1]},${B.shoulders[2]},${a},${b},${c},${e},${pitch}|${headings.join(",")}`;
  const hit = solesCache.get(key);
  if (hit) return hit;
  const SP = Math.sin(pitch * RAD), CP = Math.cos(pitch * RAD);
  const cu = new Float64Array(48), su = new Float64Array(48), sv = new Float64Array(25), cv = new Float64Array(25);
  for (let u = 0; u < 48; u++) { const ang = (u * Math.PI) / 24; cu[u] = Math.cos(ang); su[u] = Math.sin(ang); }
  for (let v = 0; v <= 24; v++) { const ang = (v * Math.PI) / 24; sv[v] = Math.sin(ang); cv[v] = Math.cos(ang); }
  // the lowest point on the screen (more is lower) of the feet's ellipsoids and the shins' ends above the ground, sampled
  const low = (deg: number) => {
    const j = jointsOf(B, {}, deg), rx = j.r[0], ry = j.r[1], rz = j.r[2], fx = j.f[0], fy = j.f[1], fz = j.f[2];
    let m = -Infinity;
    for (let li = 0; li < j.legs.length; li++) {
      const L = j.legs[li], fy0 = L.foot[1], fz0 = L.foot[2], ay0 = L.ankle[1], az0 = L.ankle[2];
      for (let u = 0; u < 48; u++) {
        const ccu = cu[u], ssu = su[u];
        const dyFoot = ry * a * ccu + fy * b * ssu, dzFoot = rz * a * ccu + fz * b * ssu;
        const dyAnkle = e * ssu;
        for (let v = 0; v <= 24; v++) {
          const ssv = sv[v], ccv = cv[v];
          const qz1 = fz0 + dzFoot * ssv + c * ccv;
          if (qz1 >= -0.2) { const s = -(fy0 + dyFoot * ssv) * SP - qz1 * CP; if (s > m) m = s; }
          const qz2 = az0 + e * ccv;
          if (qz2 >= -0.2) { const s = -(ay0 + dyAnkle * ssv) * SP - qz2 * CP; if (s > m) m = s; }
        }
      }
    }
    return m;
  };
  const ref = low(180);
  const out = new Map(headings.map((d) => [d, (low(d) - ref) / (SP || 1)]));
  if (solesCache.size >= 512) solesCache.clear();
  solesCache.set(key, out);
  return out;
}

const UNION_RAMPS = new WeakMap<Sdf, string[]>();
function pieceToField(q: unknown, ramps: Set<string>, where: string): Sdf {
  if (q instanceof Sdf) {
    const ur = UNION_RAMPS.get(q);
    if (ur) for (const r of ur) ramps.add(r);
    return q;
  }
  if (!isPiece(q)) throw new PxError(`rig3d: ${where} is a piece (j.limb, j.ball, j.sweep), a field (sdf.*) or a list of them, got ${JSON.stringify(q)?.slice(0, 80)}`);
  const P = q.paint;
  if (typeof P === "string") { ramps.add(P); return q.field.mat(P); }
  if (typeof P !== "function") return q.field;
  const at = q.at, pf = P as (h: number, a: number, o: boolean, n: V3) => unknown;
  const paintFn = bare.pure && PURE.get(at) && PURE.get(pf)
    ? bare.pure({ at, pf }, (p: V3, n: V3) => {
        const [h, a, out] = at(p);
        return pf(h, a, n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0, n);
      })
    : (p: V3, n: V3) => { const [h, a, out] = at(p); return pf(h, a, dot(n, out) >= 0, n); };
  return q.field.paint(paintFn);
}

/**
 * What parts(j, pose) gives, as one field: { name: piece, field or a list of them }, each piece its
 * paint (a material, or (h, a, outside, normal) => one: h along it, a round it, outside its face away from
 * its middle, normal its unit world normal); the materials it names that are ramps of keys, for surface()'s mats.
 */
export function partsOf(spec: unknown, j: Joints): { field: Sdf; ramps: string[]; decals: (DecalPiece["decal"] & { part: string })[]; brushes: (ScatterPiece["scatter"] & { part: string })[] } {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new PxError(`rig3d: parts(j, pose) gives { name: piece or [pieces] } (j.limb(a, b, r0, r1, paint), j.ball(c, r, paint), or a field), got ${JSON.stringify(spec)?.slice(0, 80)}`);
  const ramps = new Set<string>(), all: Sdf[] = [], decals: (DecalPiece["decal"] & { part: string })[] = [], brushes: (ScatterPiece["scatter"] & { part: string })[] = [];
  for (const [name, v] of Object.entries(spec as Record<string, unknown>)) {
    const list = (Array.isArray(v) ? v : [v]).filter((q) => {
      if (q && typeof q === "object" && "decal" in q) { decals.push({ ...(q as DecalPiece).decal, part: name }); return false; }
      if (q && typeof q === "object" && "scatter" in q) { brushes.push({ ...(q as ScatterPiece).scatter, part: name }); return false; }
      return true;
    }).map((q) => pieceToField(q, ramps, `part '${name}'`));
    if (list.length) all.push(sdf.union(list).part(name));
  }
  if (!all.length) throw new PxError("rig3d: parts(j, pose) gave no parts");
  // (a pose's roll turns what is pinned and scattered on it too)
  const { v, p } = turn(j), rolled = !!j.roll;
  return { field: turnField(j, sdf.union(all)).intersect(GROUND), ramps: [...ramps],
    decals: rolled ? decals.map((d) => ({ ...d, point: p(d.point), ...(d.up ? { up: v(d.up) } : {}), ...(d.on ? { on: turnField(j, d.on) } : {}) })) : decals,
    brushes: rolled ? brushes.map((b) => ({ ...b, field: turnField(j, b.field) })) : brushes };
}

// ---------------------------------------------------------------- the walk's numbers
/** A walk's view from a heading: facing us or away, turned to a diagonal, or in profile; and how side-on (0..1). */
export function viewOf(heading: number): { view: "front" | "back" | "diagonal" | "profile"; a: number } {
  const a = Math.abs(Math.sin(heading * RAD));
  return { view: a < 0.1 ? (Math.cos(heading * RAD) < 0 ? "front" : "back") : a > 0.9 ? "profile" : "diagonal", a };
}
type Table = number | number[];
interface GaitView { stride: Table; lift: Table; bob: number[]; hands: number[][] }
/**
 * The guide's measured walk (characters §6, §10), by the view, in tables of 8 frames, the traveler's
 * timing (the hands [forward, up] from hanging: [ahead, behind] in profile, [forward, back] facing us).
 */
export const GAIT: Record<"front" | "diagonal" | "profile", GaitView> = {
  // the feet step in their own columns, the lifted one up 1, 3, 1 while the other stays planted, the
  // hand across from it forward and up, the body down a pixel at each contact
  front: { stride: 0.6, lift: [0, 0, 0, 0, 0, 1, 3, 1], bob: [1, 0, 0, 0, 1, 0, 0, 0], hands: [[0.8, 1.4], [-0.4, 0]] },
  // between the two: the feet part 8-9 px at a contact, the body a pixel lower there
  diagonal: { stride: 3.4, lift: 1.8, bob: [0, 0, 1, 0, 0, 0, 1, 0], hands: [[4.4, 1.4], [3.6, -0.3]] },
  // a long stride, the foot lifted as it swings through, the body a 2 px triangle lowest at the
  // contacts, the hands forward and back past the body
  profile: { stride: 4.6, lift: 2.5, bob: [0, 1, 2, 1, 0, 1, 2, 1], hands: [[4.4, 1.4], [3.6, -0.3]] },
};
const GAIT_KEYS = ["heading", "view", "stride", "lift", "bob", "hands", "front", "diagonal", "profile"];

/**
 * A walk's numbers at t (0..1 over the cycle; at 0 both feet down facing us, the left foot passing in
 * profile): `heading` (compass degrees) or `view`; each of GAIT's numbers overridable, for every view (`stride: 4`) or one
 * (`profile: { stride: 4 }`); a number of stride the foot planted half the cycle going back at an even
 * speed and swung through the other half, of lift a swing (cos over the cycle), a list one value a
 * frame. Returns { view, a, feet: [[forward, up], ...], bob, hands: [[forward, up], ...], pace }:
 * numbers, placing nothing (the right foot half a cycle after the left; pace the px a cycle the body
 * goes over a planted foot).
 */
export function gait(t: number, o: Record<string, unknown> = {}) {
  if (!Number.isFinite(t)) throw new PxError(`gait(t, opts): t is 0..1 over the cycle, got ${JSON.stringify(t)}`);
  const bad = Object.keys(o).filter((k) => !GAIT_KEYS.includes(k));
  if (bad.length) throw new PxError(`gait: no option ${bad.join(", ")} (it takes ${GAIT_KEYS.join(", ")})`);
  const hd = o.heading ?? 180;
  if (typeof hd !== "number" || !Number.isFinite(hd)) throw new PxError(`gait: heading is compass degrees (0 away from us, 90 right, 180 toward us), got ${JSON.stringify(o.heading)}`);
  const vw = o.view !== undefined ? { view: o.view as string, a: o.view === "profile" ? 1 : o.view === "diagonal" ? Math.SQRT1_2 : 0 } : viewOf(hd);
  if (!["front", "back", "diagonal", "profile"].includes(vw.view)) throw new PxError(`gait: view is "front", "back", "diagonal" or "profile", got ${JSON.stringify(o.view)}`);
  const key = vw.view === "back" ? "front" : (vw.view as "front" | "diagonal" | "profile");
  const G = { ...GAIT[key], ...Object.fromEntries(["stride", "lift", "bob", "hands"].filter((k) => o[k] !== undefined).map((k) => [k, o[k]])), ...(o[key] as object) } as GaitView;
  const ph = 2 * Math.PI * t, sn = Math.sin(ph), cs = Math.cos(ph);
  // a table's value at t (and half a cycle later), or a number's swing
  const at = (v: number[], half = 0) => v[(((Math.round(t * v.length) + (half ? v.length / 2 : 0)) % v.length) + v.length) % v.length];
  // a number of stride: the foot planted from its reach ahead back to its reach behind at an even speed
  // (half the cycle, as the body goes over it), then swung through (eased, lifted)
  const stride = (k: number) => {
    if (typeof G.stride !== "number") return at(G.stride, k);
    const u = (((t + (k ? 0.5 : 0) - 0.25) % 1) + 1) % 1;
    return u < 0.5 ? G.stride * (1 - 4 * u) : -G.stride * Math.cos(2 * Math.PI * (u - 0.5));
  };
  const lift = (k: number) => (typeof G.lift === "number" ? G.lift * Math.max(0, k ? -cs : cs) : at(G.lift, k));
  const feet = [0, 1].map((k) => [stride(k), lift(k)]);
  let hands: number[][];
  if (key === "front") {
    // the hand across from the lifted foot comes forward and up
    const up = [lift(0) > 0, lift(1) > 0];
    hands = [0, 1].map((k) => [...G.hands[up[1 - k] ? 0 : 1]]);
  } else {
    // ahead and up, or behind and a little down, as far as the foot across from it
    const hand = (s: number) => (s > 0 ? [G.hands[0][0] * s, G.hands[0][1] * s] : [G.hands[1][0] * s, G.hands[1][1] * s]);
    hands = [hand(-sn), hand(sn)];
  }
  // how far the body goes over a planted foot in a cycle (px): a figure moved this fast keeps its feet planted
  const S = G.stride, pace = typeof S === "number" ? 4 * S : 2 * S.reduce((s, v, i) => s + Math.max(0, v - S[(i + 1) % S.length]), 0);
  return { view: vw.view, a: vw.a, feet, bob: at(G.bob), hands, pace };
}

// ---------------------------------------------------------------- views' rows
type Rows = { crown: number; chin: number; runs: Map<number, [number, number]>; rows: Map<number, [number, number]> };
/**
 * A view's rows from its anchor: the crown (its top row), the chin (the row given, or its lowest row with
 * a third as many pixels as its fullest: a lock hanging below isn't the chin), each row's run through the anchor's
 * column (or nearest it: what hangs apart, a braid beside the jaw, isn't the head's) and its extent.
 */
export function viewRows(img: { w: number; h: number; data: Uint32Array; pivot?: number[] }, chin?: number): Rows | undefined {
  const [ax, ay] = (img.pivot ?? [0, 0]).map(Math.floor), on = (x: number, y: number) => (img.data[y * img.w + x] & 255) >= 128;
  const runs = new Map<number, [number, number]>(), rows = new Map<number, [number, number]>(), count: [number, number][] = [];
  for (let y = 0; y < img.h; y++) {
    let best: [number, number] | undefined, l = -1, r = -1, n = 0, first = -1, last = -1;
    for (let x = 0; x <= img.w; x++) {
      if (x < img.w && on(x, y)) { if (l < 0) l = x; r = x; n++; if (first < 0) first = x; last = x; continue; }
      if (l >= 0 && (!best || Math.abs(Math.max(l, Math.min(r, ax)) - ax) < Math.abs(Math.max(best[0], Math.min(best[1], ax)) - ax))) best = [l, r];
      l = -1;
    }
    if (best) { runs.set(y - ay, [best[0] - ax, best[1] - ax]); rows.set(y - ay, [first - ax, last - ax]); count.push([y - ay, n]); }
  }
  if (!count.length) return undefined;
  const most = Math.max(...count.map((e) => e[1]));
  return { crown: count[0][0], chin: chin ?? Math.max(...count.filter((e) => e[1] >= most / 3).map((e) => e[0])), runs, rows };
}
/**
 * What pxl check says about a views() set: the views whose crown or chin isn't on the others' row
 * (from the anchor: a head that turns doesn't bob), and with `like`, the rows from its crown to above
 * its chin that stick out past the other set's same view by more than a pixel.
 */
export function viewWarnings(set: { name: string; views: [string, Rows | undefined][]; like?: { name: string; views: Map<string, Rows | undefined> }; baked?: boolean }): string[] {
  const out: string[] = [], seen = set.views.filter((v): v is [string, Rows] => !!v[1]);
  // (views drawn from one modeled head keep their rows by being one head: the line under a jaw that
  // turns may reach a row lower, and that is the jaw, not a bob)
  if (!set.baked) for (const k of ["crown", "chin"] as const) {
    const at = new Map<number, string[]>();
    for (const [v, R] of seen) at.set(R[k], [...(at.get(R[k]) ?? []), v]);
    if (at.size > 1) out.push(`its ${k} isn't on one row in every view (from the anchor: ${[...at].map(([r, vs]) => `${r} in ${vs.join(", ")}`).join("; ")}): a head that turns bobs`);
  }
  if (!set.like) return out;
  for (const [v, R] of seen) {
    const L = set.like.views.get(v);
    if (!L) continue;
    // its head's run against the other's whole row, down to above its chin (where a beard or a braid may hang)
    const bad: string[] = [];
    for (let y = L.crown; y < L.chin; y++) {
      const a = R.runs.get(y), b = L.rows.get(y);
      if (!a) continue;
      const left = b ? b[0] - a[0] : Infinity, right = b ? a[1] - b[1] : Infinity;
      if (left > 1 || right > 1) bad.push(b ? `${y} (${left > 1 ? `${left} px left` : ""}${left > 1 && right > 1 ? ", " : ""}${right > 1 ? `${right} px right` : ""})` : `${y} (a row ${set.like.name} hasn't)`);
    }
    if (bad.length) out.push(`${v}: row${bad.length > 1 ? "s" : ""} ${bad.join(", ")} from the anchor stick${bad.length > 1 ? "" : "s"} out past ${set.like.name}_${v} by more than a pixel`);
  }
  return out;
}

// ---------------------------------------------------------------- nothing floats
/**
 * What pxl check reads in a pose, px: how far its lower foot is off the ground (each sole's lowest point, the toe
 * when its heel is up; both up: it floats), how
 * much longer than its two bones a leg is pulled (the foot out of its reach: the shin stretches), and how
 * far an elbow lies on the wrong side of its shoulder-hand line: ahead of it as he faces, while the hand is
 * below the shoulder (seen from the side, the elbow's side turns with the arm: under the line of a hand
 * raised ahead, ahead of a hand overhead; an arm out sideways isn't read); and in degrees, how far a foot is bent
 * past its ankle: the shin's lean along the foot from square, over the toes up to 40 (an ankle with the weight on
 * it and its knee bent, as in every standing pose; 20 off the ground with the knee straight), back (the heel up) to
 * 45; a foot turned by `point`, against its shin: square is 90 degrees, pointed to 60 past it, flexed to 30. More
 * than half a pixel (or a degree) warns: `FLAWS` says each. A pose turned by roll floats by its lowest bone (the blocks'
 * thickness round it) past 3 px, its other flaws read upright.
 */
export function poseFlaws(B: Body, j: Joints): { floats: number; reach: number; armReach: number; elbow: number; ankle: number } {
  const elbow = Math.max(...j.arms.map((A) => { const back = cross(unit(sub(A.hand, A.sh)), j.sh.r), n = len(back); return n < 0.3 ? 0 : -dot(sub(A.elbow, A.sh), back) / n; }));
  const ankle = Math.max(...j.legs.map((L) => {
    const fw = unit(sub(L.ball, L.heel)), s = sub(L.knee, L.ankle);
    if (L.point !== undefined) { const p = (Math.acos(Math.max(-1, Math.min(1, dot(fw, unit(s))))) * 180) / Math.PI - 90; return Math.max(0, p - 60, -30 - p); }
    const up = unit(sub(UP, mul(fw, fw[2]))), a = (Math.atan2(dot(s, fw), dot(s, up)) * 180) / Math.PI;
    return Math.max(0, a - 40, -45 - a);
  }));
  // (a pose turned by roll: how far its lowest bone, the blocks' thickness round it, is off the ground, past the 3 px
  // that thickness is a guess at a painted figure's: the genre's ground rule reads the drawing itself)
  const t = turned(j), R = B.r, low = (q: V3, r: number) => q[2] - r;
  const floats = j.roll ? -3 + Math.min(low(t.pelvis, R.body[0]), low(t.chest, R.body[1]), low(t.head, R.head), ...t.legs.flatMap((L) => [low(L.knee, R.leg[1]), low(L.ankle, R.leg[2]), L.heel[2], L.toe[2]]), ...t.arms.flatMap((A) => [low(A.elbow, R.arm[1]), low(A.hand, R.hand)]))
    : Math.min(...j.legs.map((L) => Math.min(L.heel[2], L.toe[2])));
  return {
    floats,
    reach: Math.max(...j.legs.map((L) => len(sub(L.ankle, L.hip)) - B.thigh - B.shin)),
    armReach: Math.max(...j.arms.map((A) => len(sub(A.hand, A.sh)) - B.upper - B.fore)),
    elbow,
    ankle,
  };
}
export const FLAWS = {
  floats: (v: number) => `both feet off the ground (up to ${v.toFixed(1)} px; a pose turned by roll: its lowest part): it floats`,
  reach: (v: number) => `a leg longer than its bones (by up to ${v.toFixed(1)} px): its foot out of reach; lower the pelvis or bring the foot in`,
  armReach: (v: number) => `an arm longer than its bones (by up to ${v.toFixed(1)} px): its hand out of reach; bring the hand or grip closer to the shoulder`,
  ankle: (v: number) => `a foot bent past its ankle (up to ${Math.round(v)} degrees past what an ankle bends: 40 up with the weight on it, 45 down from square; a foot turned by point, 60 pointed and 30 flexed from square to its shin): a shin leaning far over its toes wants its heel up (heel), one leaning back the foot under the knee or the heel lower`,
  elbow: (v: number) => `an elbow bent the wrong way (up to ${v.toFixed(1)} px ahead of its shoulder-hand line): give the pose an elbow hint behind him: elbow: [-1, 0.5, 0] ([-1, 0.5, -1] with the hand at or over the shoulder)`,
};

// ---------------------------------------------------------------- picking a view by heading
const COMPASS16 = ["n", "nne", "ne", "ene", "e", "ese", "se", "sse", "s", "ssw", "sw", "wsw", "w", "wnw", "nw", "nnw"];
/**
 * Of a family named by the compass (name_n, name_ne, ...: a turnaround, rig3d's moves, views()), the
 * member nearest a heading: compass degrees (0 away from us, 90 right), or a way on the ground [dx, dz]
 * (dz away from us). A tie goes to the one listed first.
 */
export function byHeading(names: string[], heading: unknown, who: string): string {
  const deg = Array.isArray(heading) && heading.length === 2 && heading.every(Number.isFinite) ? (Math.atan2(heading[0], heading[1]) * 180) / Math.PI : heading;
  if (typeof deg !== "number" || !Number.isFinite(deg)) throw new PxError(`heading is compass degrees (0 away from us, 90 right) or a way on the ground [dx, dz], got ${JSON.stringify(heading)}`);
  let best: string | undefined, bd = Infinity;
  for (const n of names) {
    const i = COMPASS16.indexOf(n.slice(n.lastIndexOf("_") + 1));
    if (i < 0) continue;
    const d = Math.abs(((((deg - i * 22.5) % 360) + 540) % 360) - 180);
    if (d < bd - 1e-9) { best = n; bd = d; }
  }
  if (!best) throw new PxError(`heading: '${who}' has no members named by the compass (${who}_n, ${who}_ne, ...): it has ${names.slice(0, 4).join(", ")}${names.length > 4 ? ", ..." : ""}`);
  return best;
}

// ---------------------------------------------------------------- Wave 25: Combo chaining, foot grounding & auto-release projectile metadata

export interface MoveSpec {
  frames: number;
  ms?: number | number[];
  pose: ((fi: number, heading: number) => Pose) | Pose[];
}

export interface ChainMovesOpts {
  /** Number of transition blend frames between consecutive moves (default 2). */
  blend?: number;
  /** Pin planted stance foot (lift <= 0.25) to z = 0 without skating across transitions ("auto" | "l" | "r" | false, default "auto"). */
  pinFoot?: "auto" | "l" | "r" | false;
  /** Default ms per frame when a move omits ms (default 100). */
  ms?: number;
}

export interface ChainedMove {
  frames: number;
  ms: number[];
  pose: (fi: number, heading?: number) => Pose;
  /** Separated horizontal root trajectory `[forward, right]` in px per frame. */
  root: (fi: number, heading?: number) => [number, number];
}

function lerpNum(a: number | undefined, b: number | undefined, t: number, def = 0): number {
  const va = a ?? def, vb = b ?? def;
  return va + (vb - va) * t;
}

function blendPose(a: Pose, b: Pose, t: number, pinIdx: number): Pose {
  const s = t * t * (3 - 2 * t); // smoothstep
  const af = a.feet ?? [[0, -2], [0, 2]], bf = b.feet ?? [[0, -2], [0, 2]];
  const al = a.lift ?? [0, 0], bl = b.lift ?? [0, 0];
  const ah = a.hands ?? [[0, -2, -6], [0, 2, -6]], bh = b.hands ?? [[0, -2, -6], [0, 2, -6]];
  const ash = a.shift ?? [0, 0], bsh = b.shift ?? [0, 0];
  const feet: number[][] = [
    [lerpNum(af[0][0], bf[0][0], s), lerpNum(af[0][1], bf[0][1], s)],
    [lerpNum(af[1][0], bf[1][0], s), lerpNum(af[1][1], bf[1][1], s)],
  ];
  const lift: number[] = [lerpNum(al[0], bl[0], s), lerpNum(al[1], bl[1], s)];
  let shift: [number, number] = [lerpNum(ash[0], bsh[0], s), lerpNum(ash[1], bsh[1], s)];

  // Foot grounding: lock pinned stance foot at z = 0 and prevent horizontal world skating during transition
  if (pinIdx === 0 || pinIdx === 1) {
    lift[pinIdx] = 0;
    const anchorFwd = af[pinIdx][0] + ash[0];
    const anchorRt = af[pinIdx][1] + ash[1];
    // Adjust feet[pinIdx] so world position (feet + shift) stays anchored on the planted contact point
    feet[pinIdx] = [anchorFwd - shift[0], anchorRt - shift[1]];
  }

  return {
    feet,
    lift,
    down: lerpNum(a.down, b.down, s),
    rise: lerpNum(a.rise, b.rise, s),
    lean: lerpNum(a.lean, b.lean, s),
    tilt: lerpNum(a.tilt, b.tilt, s),
    turn: lerpNum(a.turn, b.turn, s),
    twist: lerpNum(a.twist, b.twist, s),
    head: lerpNum(a.head, b.head, s),
    hands: [
      [lerpNum(ah[0][0], bh[0][0], s), lerpNum(ah[0][1], bh[0][1], s), lerpNum(ah[0][2], bh[0][2], s)],
      [lerpNum(ah[1][0], bh[1][0], s), lerpNum(ah[1][1], bh[1][1], s), lerpNum(ah[1][2], bh[1][2], s)],
    ],
    shift,
    ...(a.elbow !== undefined ? { elbow: a.elbow } : b.elbow !== undefined ? { elbow: b.elbow } : {}),
  };
}

/**
 * Chain multiple rig3d combat/locomotion moves into one continuous sequence with smooth pose blending,
 * planted-foot grounding (z = 0, zero horizontal skating), and separated root trajectory.
 */
export function chainMoves(moves: MoveSpec[], opts: ChainMovesOpts = {}): ChainedMove {
  if (!Array.isArray(moves) || !moves.length) throw new PxError("rig3d.chain(moves, opts?): needs a non-empty array of moves");
  const blend = Math.max(0, Math.round(opts.blend ?? 2));
  const pinFoot = opts.pinFoot ?? "auto";
  const defMs = opts.ms ?? 100;

  const evalMove = (m: MoveSpec, fi: number, heading = 180): Pose =>
    Array.isArray(m.pose) ? m.pose[Math.max(0, Math.min(m.pose.length - 1, fi))] : m.pose(fi, heading);
  const moveMs = (m: MoveSpec, fi: number): number =>
    Array.isArray(m.ms) ? (m.ms[fi] ?? defMs) : (m.ms ?? defMs);

  // Build flat segment table: { kind: "move" | "blend", ... }
  type Slot =
    | { kind: "move"; mi: number; fi: number; ms: number }
    | { kind: "blend"; from: number; to: number; t: number; ms: number };
  const slots: Slot[] = [];
  for (let mi = 0; mi < moves.length; mi++) {
    const m = moves[mi];
    if (!(Number.isInteger(m.frames) && m.frames >= 1)) throw new PxError(`rig3d.chain: move[${mi}].frames must be >= 1`);
    for (let fi = 0; fi < m.frames; fi++) slots.push({ kind: "move", mi, fi, ms: moveMs(m, fi) });
    if (mi + 1 < moves.length && blend > 0) {
      const bMs = Math.round((moveMs(m, m.frames - 1) + moveMs(moves[mi + 1], 0)) * 0.5);
      for (let bi = 0; bi < blend; bi++) {
        slots.push({ kind: "blend", from: mi, to: mi + 1, t: (bi + 1) / (blend + 1), ms: bMs });
      }
    }
  }

  const poseAt = (rawFi: number, heading = 180): Pose => {
    const fi = ((Math.floor(rawFi) % slots.length) + slots.length) % slots.length;
    const sl = slots[fi];
    if (sl.kind === "move") return evalMove(moves[sl.mi], sl.fi, heading);
    const pA = evalMove(moves[sl.from], moves[sl.from].frames - 1, heading);
    const pB = evalMove(moves[sl.to], 0, heading);
    let pinIdx = -1;
    if (pinFoot === "l") pinIdx = 0;
    else if (pinFoot === "r") pinIdx = 1;
    else if (pinFoot === "auto") {
      const lA = pA.lift ?? [0, 0];
      if (lA[0] <= 0.25 && lA[0] <= lA[1]) pinIdx = 0;
      else if (lA[1] <= 0.25) pinIdx = 1;
    }
    return blendPose(pA, pB, sl.t, pinIdx);
  };

  return {
    frames: slots.length,
    ms: slots.map((s) => s.ms),
    pose: poseAt,
    root: (fi: number, heading = 180): [number, number] => {
      const sh = poseAt(fi, heading).shift;
      return sh ? [sh[0], sh[1]] : [0, 0];
    },
  };
}

export interface ReleaseInfo {
  releaseFrame: number;
  hand: "l" | "r";
  pos: V3;
  vel: V3;
  speed: number;
}

/**
 * Detect the peak hand-socket velocity frame across a rig3d move (`release: "auto" | "l" | "r"`),
 * returning `{ releaseFrame, hand, pos, vel, speed }` so game engines can spawn projectiles accurately.
 */
export function detectRelease(
  body: Body | Record<string, unknown>,
  move: { frames: number; pose: ((fi: number, heading: number) => Pose) | Pose[] },
  opts: { hand?: "auto" | "l" | "r"; heading?: number } = {},
): ReleaseInfo {
  const B = "thigh" in body && "upper" in body ? (body as Body) : bodyOf(body as Record<string, unknown>);
  const heading = opts.heading ?? 180;
  const want = opts.hand ?? "auto";
  const n = Math.max(1, move.frames);
  const evalP = (fi: number) => Array.isArray(move.pose) ? move.pose[Math.min(fi, move.pose.length - 1)] : move.pose(fi, heading);

  const handsL: V3[] = [], handsR: V3[] = [];
  for (let f = 0; f < n; f++) {
    const j = jointsOf(B, evalP(f), heading);
    handsL.push(j.arms[0].hand);
    handsR.push(j.arms[1].hand);
  }

  let bestFrame = 0, bestHand: "l" | "r" = want === "l" ? "l" : "r", bestSpeed = -1;
  let bestPos: V3 = bestHand === "l" ? handsL[0] : handsR[0];
  let bestVel: V3 = [0, 0, 0];

  const evalSide = (side: "l" | "r", arr: V3[]) => {
    for (let f = 0; f < n; f++) {
      const prev = arr[f > 0 ? f - 1 : 0];
      const cur = arr[f];
      const v: V3 = f > 0 ? sub(cur, prev) : (n > 1 ? sub(arr[1], cur) : [0, 0, 0]);
      const sp = len(v);
      if (sp > bestSpeed + 1e-6) {
        bestSpeed = sp;
        bestFrame = f;
        bestHand = side;
        bestPos = cur;
        bestVel = v;
      }
    }
  };
  if (want === "l" || want === "auto") evalSide("l", handsL);
  if (want === "r" || want === "auto") evalSide("r", handsR);

  return {
    releaseFrame: bestFrame,
    hand: bestHand,
    pos: [+bestPos[0].toFixed(2), +bestPos[1].toFixed(2), +bestPos[2].toFixed(2)],
    vel: [+bestVel[0].toFixed(2), +bestVel[1].toFixed(2), +bestVel[2].toFixed(2)],
    speed: +bestSpeed.toFixed(2),
  };
}
