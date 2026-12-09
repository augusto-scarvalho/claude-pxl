// Serializes pxl Sdf ASTs into the static bytecode stream evaluated by native/pxl-gpu's
// WGSL uber-shader (zero shader compilation). Supports all analytical primitives, booleans
// with AABB skipping, transforms, deforms, bit-exact lattice fbm3, and rig3d j.sweep() via
// 2D (h, a) LUTs. Returns null when a field contains an arbitrary custom sdf.field() closure
// (unless allowGrid3d is set for benchmarking) or exceeds the GPU VM's fixed stack depth.
import { SWEEPS } from "../core/rig3d.ts";
import {
  type Clock,
  HOW,
  STILL,
  Sdf,
  type V3,
  boundsOf,
  isEmpty,
  num,
  orientBasis,
  vec,
} from "../core/sdf.ts";

// Opcode constants matching native/pxl-gpu/src/shaders/sdf.wgsl
const OP_SPHERE = 1;
const OP_BOX = 2;
const OP_CAPSULE = 3;
const OP_FRUSTUM = 4;
const OP_CYLINDER = 5;
const OP_CONE = 6;
const OP_TORUS = 7;
const OP_PLANE = 8;
const OP_ELLIPSOID = 9;
const OP_LATHE = 10;
const OP_PRISM = 11;
const OP_SWEEP = 12;
const OP_GRID3D = 13;
const OP_CONST_INF = 14;
const OP_UNION_SKIP = 15;
const OP_UNION_COMBINE = 16;
const OP_INTERSECT_COMBINE = 17;
const OP_SUB_SKIP = 18;
const OP_SUB_COMBINE = 19;
const OP_GROW = 20;
const OP_PUSH_AT = 21;
const OP_PUSH_MAT3 = 22;
const OP_PUSH_ORIENT = 23;
const OP_PUSH_SCALE = 24;
const OP_POP_SCALE = 25;
const OP_PUSH_TWIST = 26;
const OP_PUSH_BEND = 27;
const OP_PUSH_MIRROR = 28;
const OP_PUSH_REPEAT = 29;
const OP_POP_P = 30;
const OP_NOISE = 31;

const MAX_STACK = 16;
const MOVES_ITSELF = new Set([
  "sphere",
  "box",
  "cylinder",
  "cone",
  "torus",
  "ellipsoid",
  "lathe",
  "prism",
]);

const INF = Infinity;
const EMPTY_LO: V3 = [INF, INF, INF];
const EMPTY_HI: V3 = [-INF, -INF, -INF];

export interface SerializeOpts {
  sweepNh?: number;
  sweepNa?: number;
  /** Optional 3D grid fallback for custom sdf.field() closures (disabled by default: thin shells alias). */
  allowGrid3d?: boolean;
  gridRes?: number;
}

export interface SerializedJob {
  opStart: number;
  opEnd: number;
  lip: number;
  lo: V3;
  hi: V3;
  prims: number;
  sweeps: number;
  grids3d: number;
  sampleMs: number;
}

interface NodeMeta {
  lo: V3;
  hi: V3;
  lip: number;
  empty: boolean;
}

const corners = (lo: V3, hi: V3): V3[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
    i & 1 ? hi[0] : lo[0],
    i & 2 ? hi[1] : lo[1],
    i & 4 ? hi[2] : lo[2],
  ]);

const boxOf = (pts: V3[]): [V3, V3] => [
  [0, 1, 2].map((e) => Math.min(...pts.map((p) => p[e]))) as V3,
  [0, 1, 2].map((e) => Math.max(...pts.map((p) => p[e]))) as V3,
];

const UNSUPPORTED = Symbol("unsupported-sdf");

export class SdfBatchBuilder {
  ops: number[] = [];
  params: number[] = [];
  keepWords: number[] = [];
  keepBitLen = 0;
  /** Short diagnostic reason set when the most recent `addField()` returned `null`. */
  lastReason = "";

  private emitOp(op: number, aux: number, pidx: number): number {
    const pc = this.ops.length >> 1;
    this.ops.push((op & 0xff) | ((aux & 0xffffff) << 8), pidx >>> 0);
    return pc;
  }

  private patchAux(pc: number, aux: number): void {
    const i = pc * 2;
    this.ops[i] = (this.ops[i] & 0xff) | ((aux & 0xffffff) << 8);
  }

  private pushParams(...vals: number[]): number {
    const base = this.params.length;
    for (let i = 0; i < vals.length; i++) this.params.push(vals[i]);
    return base;
  }

  private pushKeepBit(bit: number): void {
    const w = this.keepBitLen >> 5;
    if (w >= this.keepWords.length) this.keepWords.push(0);
    if (bit) this.keepWords[w] = (this.keepWords[w] | (1 << (this.keepBitLen & 31))) >>> 0;
    this.keepBitLen++;
  }

  /**
   * Append `f` at `clock` to the bytecode batch. Returns `null` (and rolls back any partial writes)
   * if the tree contains an unsupported custom `sdf.field()` or exceeds the GPU VM's stack depth.
   */
  addField(f: Sdf, clock: Clock = STILL, opts: SerializeOpts = {}): SerializedJob | null {
    const sweepNh = opts.sweepNh ?? 33;
    const sweepNa = opts.sweepNa ?? 64;
    const allowGrid3d = opts.allowGrid3d ?? false;
    const gridRes = opts.gridRes ?? 24;

    const snapOps = this.ops.length;
    const snapParams = this.params.length;
    const snapKeepWords = this.keepWords.length;
    const snapKeepBitLen = this.keepBitLen;
    const snapLastKeepWord = snapKeepWords > 0 ? this.keepWords[snapKeepWords - 1] : 0;

    const rollback = (): null => {
      this.ops.length = snapOps;
      this.params.length = snapParams;
      this.keepWords.length = snapKeepWords;
      if (snapKeepWords > 0) this.keepWords[snapKeepWords - 1] = snapLastKeepWord;
      this.keepBitLen = snapKeepBitLen;
      return null;
    };

    const opStart = snapOps >> 1;
    let prims = 0;
    let sweeps = 0;
    let grids3d = 0;
    let sampleMs = 0;
    let pDepth = 0;
    let dDepth = 0;

    this.lastReason = "";
    const fail = (reason: string): never => {
      this.lastReason = reason;
      throw UNSUPPORTED;
    };
    const pushP = () => {
      if (++pDepth > MAX_STACK) fail(`stack depth > ${MAX_STACK}`);
    };
    const popP = () => {
      pDepth--;
    };
    const pushD = () => {
      if (++dDepth > MAX_STACK) fail(`stack depth > ${MAX_STACK}`);
    };
    const popD = () => {
      dDepth--;
    };

    const metaMap = new WeakMap<object, NodeMeta>();
    const getMeta = (s: Sdf, ox = 0, oy = 0, oz = 0): NodeMeta => {
      if (ox === 0 && oy === 0 && oz === 0) {
        const hit = metaMap.get(s);
        if (hit) return hit;
      }
      const m = computeMeta(s, ox, oy, oz);
      if (ox === 0 && oy === 0 && oz === 0) metaMap.set(s, m);
      return m;
    };

    const computeMeta = (s: Sdf, ox: number, oy: number, oz: number): NodeMeta => {
      const n = s.node as any;
      const shift = (lo: V3, hi: V3): [V3, V3] => [
        [lo[0] + ox, lo[1] + oy, lo[2] + oz],
        [hi[0] + ox, hi[1] + oy, hi[2] + oz],
      ];
      switch (n.op) {
        case "sphere": {
          const r = num(n.r, clock, "sphere's r");
          const [lo, hi] = shift([-r, -r, -r], [r, r, r]);
          return { lo, hi, lip: 1, empty: false };
        }
        case "box": {
          const sz = vec(n.size, clock, "box's size").map((v) => v / 2);
          const [lo, hi] = shift([-sz[0], -sz[1], -sz[2]], [sz[0], sz[1], sz[2]]);
          return { lo, hi, lip: 1, empty: false };
        }
        case "capsule": {
          const a = vec(n.a, clock, "capsule's a");
          const b = vec(n.b, clock, "capsule's b");
          const r1 = num(n.r, clock, "capsule's r");
          const r2 = n.r2 === undefined ? r1 : Math.max(0, num(n.r2, clock, "capsule's r2"));
          const R = Math.max(r1, r2);
          const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
          const bb = bax * bax + bay * bay + baz * baz || 1e-12;
          return {
            lo: [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R],
            hi: [Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R],
            lip: Math.hypot(1, (r1 - r2) / Math.sqrt(bb)),
            empty: false,
          };
        }
        case "frustum": {
          const [lo, hi] = boundsOf(s, clock);
          return { lo, hi, lip: 1, empty: isEmpty(lo, hi) };
        }
        case "cylinder": {
          const r = num(n.r, clock, "cylinder's r");
          const h = num(n.h, clock, "cylinder's h");
          const [lo, hi] = shift([-r, -r, 0], [r, r, h]);
          return { lo, hi, lip: 1, empty: false };
        }
        case "cone": {
          const r1 = num(n.r, clock, "cone's r");
          const H = num(n.h, clock, "cone's h");
          const r2 = Math.max(0, num(n.top, clock, "cone's top"));
          const R = Math.max(r1, r2);
          const [lo, hi] = shift([-R, -R, 0], [R, R, H]);
          return { lo, hi, lip: 1, empty: false };
        }
        case "torus": {
          const R = num(n.R, clock, "torus's R");
          const r = num(n.r, clock, "torus's r");
          const [lo, hi] = shift([-R - r, -R - r, -r], [R + r, R + r, r]);
          return { lo, hi, lip: 1, empty: false };
        }
        case "plane": {
          const [lo, hi] = boundsOf(s, clock);
          return { lo, hi, lip: 1, empty: false };
        }
        case "ellipsoid": {
          const [a, b, c] = vec(n.r, clock, "ellipsoid's r");
          const [lo, hi] = shift([-a, -b, -c], [a, b, c]);
          return { lo, hi, lip: 1.1, empty: false };
        }
        case "lathe":
        case "prism": {
          const [lo0, hi0] = boundsOf(s, clock);
          const [lo, hi] = shift(lo0, hi0);
          return { lo, hi, lip: 1, empty: isEmpty(lo, hi) };
        }
        case "union":
        case "intersect": {
          const raw = (n.of as Sdf[]).map((c) => getMeta(c));
          const uni = n.op === "union";
          const ps = uni ? raw.filter((p) => !p.empty) : raw;
          if (uni) {
            if (!ps.length) return { lo: EMPTY_LO, hi: EMPTY_HI, lip: 1, empty: true };
            if (ps.length === 1) return ps[0];
          } else if (ps.some((p) => p.empty)) {
            return { lo: EMPTY_LO, hi: EMPTY_HI, lip: 1, empty: true };
          }
          const lip = Math.max(...ps.map((p) => p.lip));
          const [lo, hi] = boundsOf(s, clock);
          return { lo, hi, lip, empty: isEmpty(lo, hi) };
        }
        case "subtract": {
          const A = getMeta(n.of[0]);
          const B = getMeta(n.of[1]);
          if (A.empty) return { lo: EMPTY_LO, hi: EMPTY_HI, lip: 1, empty: true };
          if (B.empty) return A;
          return { lo: A.lo, hi: A.hi, lip: Math.max(A.lip, B.lip), empty: false };
        }
        case "at": {
          const [vx, vy, vz] = vec(n.v, clock, "at's [x, y, z]");
          if (MOVES_ITSELF.has(n.of.node.op)) return getMeta(n.of, vx, vy, vz);
          const C = getMeta(n.of);
          if (C.empty) return C;
          return {
            lo: [C.lo[0] + vx, C.lo[1] + vy, C.lo[2] + vz],
            hi: [C.hi[0] + vx, C.hi[1] + vy, C.hi[2] + vz],
            lip: C.lip,
            empty: false,
          };
        }
        case "rotate": {
          const ax = vec(n.axis, clock, "rotate's axis");
          const l = Math.hypot(ax[0], ax[1], ax[2]);
          const C = getMeta(n.of);
          if (C.empty) return C;
          const [u, v, w] = ax.map((e) => e / l);
          const g = (num(n.deg, clock, "rotate's deg") * Math.PI) / 180;
          const co = Math.cos(g), si = Math.sin(g), t = 1 - co;
          const M = [
            t * u * u + co, t * u * v - si * w, t * u * w + si * v,
            t * u * v + si * w, t * v * v + co, t * v * w - si * u,
            t * u * w - si * v, t * v * w + si * u, t * w * w + co,
          ];
          const [lo, hi] = Number.isFinite(C.lo[0] + C.lo[1] + C.lo[2] + C.hi[0] + C.hi[1] + C.hi[2])
            ? boxOf(corners(C.lo, C.hi).map((p) => [
                M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
                M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
                M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
              ] as V3))
            : ([[-INF, -INF, -INF], [INF, INF, INF]] as [V3, V3]);
          return { lo, hi, lip: C.lip, empty: false };
        }
        case "orient": {
          const o = vec(n.o, clock, "orient's origin");
          const u = vec(n.u, clock, "orient's U");
          const e = n.e !== undefined ? vec(n.e, clock, "orient's E") : undefined;
          const [X, Y, Z] = orientBasis(u, e);
          const C = getMeta(n.of);
          if (C.empty) return C;
          const [lo, hi] = Number.isFinite(C.lo[0] + C.lo[1] + C.lo[2] + C.hi[0] + C.hi[1] + C.hi[2])
            ? boxOf(corners(C.lo, C.hi).map((p) => [
                o[0] + p[0] * X[0] + p[1] * Y[0] + p[2] * Z[0],
                o[1] + p[0] * X[1] + p[1] * Y[1] + p[2] * Z[1],
                o[2] + p[0] * X[2] + p[1] * Y[2] + p[2] * Z[2],
              ] as V3))
            : ([[-INF, -INF, -INF], [INF, INF, INF]] as [V3, V3]);
          return { lo, hi, lip: C.lip, empty: false };
        }
        case "grow": {
          const t = num(n.t, clock, "grow's t");
          const C = getMeta(n.of);
          if (C.empty) return C;
          const lo: V3 = [C.lo[0] - t, C.lo[1] - t, C.lo[2] - t];
          const hi: V3 = [C.hi[0] + t, C.hi[1] + t, C.hi[2] + t];
          return isEmpty(lo, hi) ? { lo: EMPTY_LO, hi: EMPTY_HI, lip: 1, empty: true } : { lo, hi, lip: C.lip, empty: false };
        }
        case "scale": {
          const [sx, sy, sz] = vec(n.s, clock, "scale");
          if (sx === 0 || sy === 0 || sz === 0) return { lo: EMPTY_LO, hi: EMPTY_HI, lip: 1, empty: true };
          const C = getMeta(n.of);
          if (C.empty) return C;
          return {
            lo: [C.lo[0] * sx, C.lo[1] * sy, C.lo[2] * sz],
            hi: [C.hi[0] * sx, C.hi[1] * sy, C.hi[2] * sz],
            lip: C.lip,
            empty: false,
          };
        }
        case "twist": {
          const k = (num(n.deg, clock, "twist's deg") * Math.PI) / 180;
          const C = getMeta(n.of);
          if (C.empty) return C;
          const R = Math.max(Math.abs(C.lo[0]), Math.abs(C.lo[1]), Math.abs(C.hi[0]), Math.abs(C.hi[1])) * Math.SQRT2;
          return { lo: [-R, -R, C.lo[2]], hi: [R, R, C.hi[2]], lip: C.lip * Math.hypot(1, k * R), empty: false };
        }
        case "bend": {
          const kv = typeof n.k === "function" ? n.k(clock) : n.k;
          const [kx, ky] = typeof kv === "object" ? vec(kv, clock, "bend", 2) : [num(kv, clock, "bend"), 0];
          const C = getMeta(n.of);
          if (C.empty) return C;
          const Z = Math.max(0, C.hi[2]);
          const o = Z > 0 ? (Z * Z) / 2 : 0;
          const ex = kx * o, ey = ky * o;
          return {
            lo: [C.lo[0] + Math.min(0, ex), C.lo[1] + Math.min(0, ey), C.lo[2]],
            hi: [C.hi[0] + Math.max(0, ex), C.hi[1] + Math.max(0, ey), C.hi[2]],
            lip: C.lip * Math.hypot(1, Math.hypot(kx, ky) * Z),
            empty: false,
          };
        }
        case "mirror": {
          const C = getMeta(n.of);
          if (C.empty) return C;
          const lo: V3 = [...C.lo], hi: V3 = [...C.hi];
          [n.axes.includes("x"), n.axes.includes("y"), n.axes.includes("z")].forEach((on, e) => {
            if (on) {
              const r = Math.max(Math.abs(lo[e]), Math.abs(hi[e]));
              lo[e] = -r;
              hi[e] = r;
            }
          });
          return { lo, hi, lip: C.lip, empty: false };
        }
        case "repeat": {
          const st = vec(n.step, clock, "repeat's step");
          const cnt = vec(n.count, clock, "repeat's count").map((v) => Math.max(0, Math.round(v)));
          const C = getMeta(n.of);
          if (C.empty) return C;
          return {
            lo: C.lo.map((v, e) => v - (st[e] > 0 ? st[e] * cnt[e] : 0)) as V3,
            hi: C.hi.map((v, e) => v + (st[e] > 0 ? st[e] * cnt[e] : 0)) as V3,
            lip: C.lip,
            empty: false,
          };
        }
        case "noise": {
          const amp = num(n.amp, clock, "noise's amp");
          const sc = num(n.scale, clock, "noise's scale");
          const C = getMeta(n.of);
          if (C.empty) return C;
          const A = Math.abs(amp);
          let S = 0;
          for (let o = 0, a = 0.5, fq = 1; o < n.octaves; o++, a *= 0.5, fq *= 2.03) S += a * fq;
          S /= 1 - 0.5 ** n.octaves;
          const L = 1 + (2 * A * 1.5 * S) / sc;
          return {
            lo: C.lo.map((v) => v - A) as V3,
            hi: C.hi.map((v) => v + A) as V3,
            lip: C.lip * L,
            empty: false,
          };
        }
        case "when": {
          const on = typeof n.show === "function" ? !!n.show(clock) : n.show;
          return on ? getMeta(n.of, ox, oy, oz) : { lo: EMPTY_LO, hi: EMPTY_HI, lip: 1, empty: true };
        }
        case "mat":
        case "paint":
        case "paintBy":
        case "part":
          return getMeta(n.of);
        case "fn": {
          const [lo, hi] = shift(n.lo, n.hi);
          return { lo, hi, lip: n.lip, empty: isEmpty(lo, hi) };
        }
        default:
          return fail(`unsupported op '${String(n.op)}'`);
      }
    };

    const emitNode = (s: Sdf, ox = 0, oy = 0, oz = 0): void => {
      const n = s.node as any;
      switch (n.op) {
        case "sphere": {
          prims++;
          pushD();
          const r = num(n.r, clock, "sphere's r");
          this.emitOp(OP_SPHERE, 0, this.pushParams(ox, oy, oz, r));
          return;
        }
        case "box": {
          prims++;
          pushD();
          const sz = vec(n.size, clock, "box's size").map((v) => v / 2);
          const rd = Math.max(0, Math.min(num(n.round, clock, "box's round"), ...sz));
          this.emitOp(OP_BOX, 0, this.pushParams(ox, oy, oz, sz[0] - rd, sz[1] - rd, sz[2] - rd, rd));
          return;
        }
        case "capsule": {
          prims++;
          pushD();
          const a = vec(n.a, clock, "capsule's a");
          const b = vec(n.b, clock, "capsule's b");
          const r1 = num(n.r, clock, "capsule's r");
          const r2 = n.r2 === undefined ? r1 : Math.max(0, num(n.r2, clock, "capsule's r2"));
          const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
          const bb = bax * bax + bay * bay + baz * baz || 1e-12;
          this.emitOp(OP_CAPSULE, 0, this.pushParams(a[0], a[1], a[2], bax, bay, baz, 1 / bb, r1, r2 - r1));
          return;
        }
        case "frustum": {
          prims++;
          pushD();
          const a = vec(n.a, clock, "frustum's a");
          const b = vec(n.b, clock, "frustum's b");
          const r0 = num(n.r0, clock, "frustum's r0");
          const r1 = num(n.r1, clock, "frustum's r1");
          const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
          const H = Math.hypot(bax, bay, baz);
          const ux = bax / H, uy = bay / H, uz = baz / H, hh = H / 2;
          const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
          const k2x = r1 - r0, k2y = H, kk = k2x * k2x + k2y * k2y;
          this.emitOp(OP_FRUSTUM, 0, this.pushParams(mx, my, mz, ux, uy, uz, hh, r0, r1, k2x, k2y, 1 / kk));
          return;
        }
        case "cylinder": {
          prims++;
          pushD();
          const r = num(n.r, clock, "cylinder's r");
          const h = num(n.h, clock, "cylinder's h") / 2;
          this.emitOp(OP_CYLINDER, 0, this.pushParams(ox, oy, oz, r, h));
          return;
        }
        case "cone": {
          prims++;
          pushD();
          const r1 = num(n.r, clock, "cone's r");
          const H = num(n.h, clock, "cone's h");
          const r2 = Math.max(0, num(n.top, clock, "cone's top"));
          const hh = H / 2, k2x = r2 - r1, k2y = H, kk = k2x * k2x + k2y * k2y;
          this.emitOp(OP_CONE, 0, this.pushParams(ox, oy, oz, r1, r2, hh, k2x, k2y, 1 / kk));
          return;
        }
        case "torus": {
          prims++;
          pushD();
          const R = num(n.R, clock, "torus's R");
          const r = num(n.r, clock, "torus's r");
          this.emitOp(OP_TORUS, 0, this.pushParams(ox, oy, oz, R, r));
          return;
        }
        case "plane": {
          prims++;
          pushD();
          const v = vec(n.n, clock, "plane's normal");
          const l = Math.hypot(v[0], v[1], v[2]);
          const h = num(n.h, clock, "plane's h");
          this.emitOp(OP_PLANE, 0, this.pushParams(v[0] / l, v[1] / l, v[2] / l, h));
          return;
        }
        case "ellipsoid": {
          prims++;
          pushD();
          const [a, b, c] = vec(n.r, clock, "ellipsoid's r");
          this.emitOp(OP_ELLIPSOID, 0, this.pushParams(ox, oy, oz, 1 / a, 1 / b, 1 / c, -Math.min(a, b, c)));
          return;
        }
        case "lathe": {
          prims++;
          pushD();
          const pts: [number, number][] = n.pts.map((p: [any, any], i: number) => [
            num(p[0], clock, `lathe[${i}][0]`),
            num(p[1], clock, `lathe[${i}][1]`),
          ]);
          const closed =
            !!n.closed ||
            (pts.length >= 3 &&
              Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 &&
              Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9);
          const segs: [number, number, number, number][] = [];
          if (closed) {
            const end =
              Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 &&
              Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9
                ? pts.length - 1
                : pts.length;
            for (let i = 0; i < end; i++) {
              const a = pts[i], b = pts[(i + 1) % end];
              segs.push([a[0], a[1], b[0], b[1]]);
            }
          } else {
            if (pts[0][0] > 1e-9) segs.push([0, pts[0][1], pts[0][0], pts[0][1]]);
            for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
            const last = pts[pts.length - 1];
            if (last[0] > 1e-9) segs.push([last[0], last[1], 0, last[1]]);
          }
          const base = this.pushParams(ox, oy, oz);
          let count = 0;
          for (const [a0, b0, a1, b1] of segs) {
            const ex = a1 - a0, ey = b1 - b0, ee = ex * ex + ey * ey;
            if (!(ee > 1e-18)) continue;
            this.pushParams(a0, b0, ex, ey, 1 / ee, Math.abs(ey) > 1e-12 ? ex / ey : 0);
            count++;
          }
          this.emitOp(OP_LATHE, count, base);
          return;
        }
        case "prism": {
          prims++;
          pushD();
          const pts: [number, number][] = n.pts.map((p: [any, any], i: number) => [
            num(p[0], clock, `prism[${i}][0]`),
            num(p[1], clock, `prism[${i}][1]`),
          ]);
          const hh = num(n.h, clock, "prism's depth") / 2;
          const base = this.pushParams(ox, oy, oz, hh);
          let count = 0;
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            const ex = b[0] - a[0], ey = b[1] - a[1], ee = ex * ex + ey * ey;
            if (!(ee > 1e-18)) continue;
            this.pushParams(a[0], a[1], ex, ey, 1 / ee, Math.abs(ey) > 1e-12 ? ex / ey : 0);
            count++;
          }
          this.emitOp(OP_PRISM, count, base);
          return;
        }
        case "fn": {
          const t0 = performance.now();
          const sw = SWEEPS.get(n.d) ?? (HOW.get(n.d) as { sweep?: number[]; fns?: any[] } | undefined);
          if (sw?.sweep) {
            sweeps++;
            pushD();
            const [bx, by, z0, z1, fx, fy, rx, ry, shell] = sw.sweep;
            if (!(z1 > z0)) fail("degenerate j.sweep");
            const [radiusFn, keepFn, shiftFn] = sw.fns!;
            const hasShift = shiftFn ? 1 : 0;
            const hasKeep = keepFn ? 1 : 0;
            const keepBitOff = this.keepBitLen;
            const base = this.pushParams(
              bx, by, z0, z1, 1 / (z1 - z0), fx, fy, rx, ry, shell, keepBitOff,
            );
            for (let ih = 0; ih < sweepNh; ih++) {
              const hv = ih / (sweepNh - 1);
              for (let ia = 0; ia < sweepNa; ia++) {
                const av = -Math.PI + (ia / sweepNa) * (2 * Math.PI);
                this.params.push(radiusFn(hv, av) as number);
              }
            }
            if (hasShift) {
              for (let ih = 0; ih < sweepNh; ih++) {
                const sv = shiftFn(ih / (sweepNh - 1)) as number[];
                this.params.push(sv[0], sv[1]);
              }
            }
            if (hasKeep) {
              for (let ih = 0; ih < sweepNh; ih++) {
                const hv = ih / (sweepNh - 1);
                for (let ia = 0; ia < sweepNa; ia++) {
                  const av = -Math.PI + (ia / sweepNa) * (2 * Math.PI);
                  this.pushKeepBit(keepFn(hv, av) ? 1 : 0);
                }
              }
            }
            const aux = (sweepNh & 0xff) | ((sweepNa & 0xff) << 8) | (hasShift << 16) | (hasKeep << 17);
            this.emitOp(OP_SWEEP, aux, base);
            sampleMs += performance.now() - t0;
            return;
          }
          if (!allowGrid3d) fail("custom sdf.field()");
          grids3d++;
          pushD();
          const lo = n.lo as V3;
          const hi = n.hi as V3;
          const ext = [
            Math.max(1e-4, hi[0] - lo[0]),
            Math.max(1e-4, hi[1] - lo[1]),
            Math.max(1e-4, hi[2] - lo[2]),
          ];
          const maxE = Math.max(ext[0], ext[1], ext[2]);
          const nx = Math.max(6, Math.min(gridRes, Math.ceil((ext[0] / maxE) * gridRes) + 1));
          const ny = Math.max(6, Math.min(gridRes, Math.ceil((ext[1] / maxE) * gridRes) + 1));
          const nz = Math.max(6, Math.min(gridRes, Math.ceil((ext[2] / maxE) * gridRes) + 1));
          const stx = ext[0] / (nx - 1), sty = ext[1] / (ny - 1), stz = ext[2] / (nz - 1);
          const base = this.pushParams(
            lo[0], lo[1], lo[2],
            hi[0], hi[1], hi[2],
            1 / stx, 1 / sty, 1 / stz,
          );
          const fnD = n.d as (x: number, y: number, z: number) => number;
          for (let k = 0; k < nz; k++) {
            const z = lo[2] + k * stz;
            for (let j = 0; j < ny; j++) {
              const y = lo[1] + j * sty;
              for (let i = 0; i < nx; i++) {
                this.params.push(fnD(lo[0] + i * stx, y, z));
              }
            }
          }
          const aux = (nx & 0xff) | ((ny & 0xff) << 8) | ((nz & 0xff) << 16);
          this.emitOp(OP_GRID3D, aux, base);
          sampleMs += performance.now() - t0;
          return;
        }
        case "union": {
          const kids: { s: Sdf; m: NodeMeta }[] = [];
          for (const c of n.of as Sdf[]) {
            const m = getMeta(c);
            if (!m.empty) kids.push({ s: c, m });
          }
          if (!kids.length) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const k = Math.max(0, num(n.k, clock, "union's smooth"));
          const kPidx = k > 0 ? this.pushParams(k) : 0;
          emitNode(kids[0].s);
          if (kids.length === 1) return;

          const rest = kids.slice(1);
          const emitChild = (item: { s: Sdf; m: NodeMeta }) => {
            const finiteBox = Number.isFinite(
              item.m.lo[0] + item.m.lo[1] + item.m.lo[2] + item.m.hi[0] + item.m.hi[1] + item.m.hi[2],
            );
            let skipPc = -1;
            if (finiteBox) {
              const sp = this.pushParams(
                item.m.lo[0], item.m.lo[1], item.m.lo[2],
                item.m.hi[0], item.m.hi[1], item.m.hi[2],
                item.m.lip * item.m.lip, k,
              );
              skipPc = this.emitOp(OP_UNION_SKIP, 0, sp);
            }
            emitNode(item.s);
            this.emitOp(OP_UNION_COMBINE, k > 0 ? 1 : 0, kPidx);
            popD();
            if (skipPc >= 0) {
              const afterPc = this.ops.length >> 1;
              this.patchAux(skipPc, afterPc - (skipPc + 1));
            }
          };

          if (rest.length <= 8) {
            for (const item of rest) emitChild(item);
          } else {
            for (let g0 = 0; g0 < rest.length; g0 += 8) {
              const grp = rest.slice(g0, g0 + 8);
              if (grp.length < 2) {
                emitChild(grp[0]);
                continue;
              }
              const glo: V3 = [
                Math.min(...grp.map((x) => x.m.lo[0])),
                Math.min(...grp.map((x) => x.m.lo[1])),
                Math.min(...grp.map((x) => x.m.lo[2])),
              ];
              const ghi: V3 = [
                Math.max(...grp.map((x) => x.m.hi[0])),
                Math.max(...grp.map((x) => x.m.hi[1])),
                Math.max(...grp.map((x) => x.m.hi[2])),
              ];
              const minLip = Math.min(...grp.map((x) => x.m.lip));
              const finiteBox = Number.isFinite(glo[0] + glo[1] + glo[2] + ghi[0] + ghi[1] + ghi[2]);
              let grpSkipPc = -1;
              if (finiteBox) {
                const sp = this.pushParams(glo[0], glo[1], glo[2], ghi[0], ghi[1], ghi[2], minLip * minLip, k);
                grpSkipPc = this.emitOp(OP_UNION_SKIP, 0, sp);
              }
              for (const item of grp) emitChild(item);
              if (grpSkipPc >= 0) {
                const afterPc = this.ops.length >> 1;
                this.patchAux(grpSkipPc, afterPc - (grpSkipPc + 1));
              }
            }
          }
          return;
        }
        case "intersect": {
          const kids = (n.of as Sdf[]).map((c) => ({ s: c, m: getMeta(c) }));
          if (!kids.length || kids.some((c) => c.m.empty)) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const k = Math.max(0, num(n.k, clock, "intersect's smooth"));
          const kPidx = k > 0 ? this.pushParams(k) : 0;
          emitNode(kids[0].s);
          for (let i = 1; i < kids.length; i++) {
            emitNode(kids[i].s);
            this.emitOp(OP_INTERSECT_COMBINE, k > 0 ? 1 : 0, kPidx);
            popD();
          }
          return;
        }
        case "subtract": {
          const A = getMeta(n.of[0]);
          const B = getMeta(n.of[1]);
          if (A.empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          emitNode(n.of[0]);
          if (B.empty) return;
          const k = Math.max(0, num(n.k, clock, "subtract's smooth"));
          const kPidx = k > 0 ? this.pushParams(k) : 0;
          const finiteB = Number.isFinite(B.lo[0] + B.lo[1] + B.lo[2] + B.hi[0] + B.hi[1] + B.hi[2]);
          let skipPc = -1;
          if (finiteB) {
            const sp = this.pushParams(B.lo[0], B.lo[1], B.lo[2], B.hi[0], B.hi[1], B.hi[2], B.lip, k);
            skipPc = this.emitOp(OP_SUB_SKIP, 0, sp);
          }
          emitNode(n.of[1]);
          this.emitOp(OP_SUB_COMBINE, k > 0 ? 1 : 0, kPidx);
          popD();
          if (skipPc >= 0) {
            const afterPc = this.ops.length >> 1;
            this.patchAux(skipPc, afterPc - (skipPc + 1));
          }
          return;
        }
        case "at": {
          const [vx, vy, vz] = vec(n.v, clock, "at's [x, y, z]");
          if (MOVES_ITSELF.has(n.of.node.op)) {
            emitNode(n.of, vx, vy, vz);
            return;
          }
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          pushP();
          this.emitOp(OP_PUSH_AT, 0, this.pushParams(vx, vy, vz));
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "rotate": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const ax = vec(n.axis, clock, "rotate's axis");
          const l = Math.hypot(ax[0], ax[1], ax[2]);
          const [u, v, w] = ax.map((e) => e / l);
          const g = (num(n.deg, clock, "rotate's deg") * Math.PI) / 180;
          const co = Math.cos(g), si = Math.sin(g), t = 1 - co;
          const M = [
            t * u * u + co, t * u * v - si * w, t * u * w + si * v,
            t * u * v + si * w, t * v * v + co, t * v * w - si * u,
            t * u * w - si * v, t * v * w + si * u, t * w * w + co,
          ];
          pushP();
          this.emitOp(
            OP_PUSH_MAT3,
            0,
            this.pushParams(M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]),
          );
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "orient": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const o = vec(n.o, clock, "orient's origin");
          const u = vec(n.u, clock, "orient's U");
          const e = n.e !== undefined ? vec(n.e, clock, "orient's E") : undefined;
          const [X, Y, Z] = orientBasis(u, e);
          pushP();
          this.emitOp(
            OP_PUSH_ORIENT,
            0,
            this.pushParams(o[0], o[1], o[2], X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2]),
          );
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "grow": {
          const t = num(n.t, clock, "grow's t");
          if (getMeta(s).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          emitNode(n.of);
          this.emitOp(OP_GROW, 0, this.pushParams(t));
          return;
        }
        case "scale": {
          const [sx, sy, sz] = vec(n.s, clock, "scale");
          if (sx === 0 || sy === 0 || sz === 0 || getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          pushP();
          this.emitOp(OP_PUSH_SCALE, 0, this.pushParams(1 / sx, 1 / sy, 1 / sz));
          emitNode(n.of);
          this.emitOp(OP_POP_SCALE, 0, this.pushParams(Math.min(sx, sy, sz)));
          popP();
          return;
        }
        case "twist": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const k = (num(n.deg, clock, "twist's deg") * Math.PI) / 180;
          pushP();
          this.emitOp(OP_PUSH_TWIST, 0, this.pushParams(k));
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "bend": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const kv = typeof n.k === "function" ? n.k(clock) : n.k;
          const [kx, ky] = typeof kv === "object" ? vec(kv, clock, "bend", 2) : [num(kv, clock, "bend"), 0];
          pushP();
          this.emitOp(OP_PUSH_BEND, 0, this.pushParams(kx, ky));
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "mirror": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const mask =
            (n.axes.includes("x") ? 1 : 0) |
            (n.axes.includes("y") ? 2 : 0) |
            (n.axes.includes("z") ? 4 : 0);
          pushP();
          this.emitOp(OP_PUSH_MIRROR, mask, 0);
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "repeat": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const st = vec(n.step, clock, "repeat's step");
          const cnt = vec(n.count, clock, "repeat's count").map((v) => Math.max(0, Math.round(v)));
          pushP();
          this.emitOp(OP_PUSH_REPEAT, 0, this.pushParams(st[0], st[1], st[2], cnt[0], cnt[1], cnt[2]));
          emitNode(n.of);
          this.emitOp(OP_POP_P, 0, 0);
          popP();
          return;
        }
        case "noise": {
          if (getMeta(n.of).empty) {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
            return;
          }
          const amp = num(n.amp, clock, "noise's amp");
          const sc = num(n.scale, clock, "noise's scale");
          emitNode(n.of);
          this.emitOp(OP_NOISE, n.octaves, this.pushParams(amp, Math.abs(amp), 1 / sc, n.seed));
          return;
        }
        case "when": {
          const on = typeof n.show === "function" ? !!n.show(clock) : n.show;
          if (on) emitNode(n.of, ox, oy, oz);
          else {
            pushD();
            this.emitOp(OP_CONST_INF, 0, 0);
          }
          return;
        }
        case "mat":
        case "paint":
        case "paintBy":
        case "part":
          emitNode(n.of);
          return;
        default:
          return fail(`unsupported op '${String(n.op)}'`);
      }
    };

    try {
      const rootMeta = getMeta(f);
      if (rootMeta.empty) {
        this.emitOp(OP_CONST_INF, 0, 0);
      } else {
        emitNode(f);
      }
      const opEnd = this.ops.length >> 1;
      if (opEnd >= 0xffffff) {
        this.lastReason = "bytecode size limit";
        return rollback();
      }
      return {
        opStart,
        opEnd,
        lip: rootMeta.lip * 1.05,
        lo: rootMeta.lo,
        hi: rootMeta.hi,
        prims,
        sweeps,
        grids3d,
        sampleMs,
      };
    } catch (err) {
      if (err === UNSUPPORTED) return rollback();
      throw err;
    }
  }

  finish(): { ops: Uint32Array; params: Float32Array; keepBits: Uint32Array } {
    return {
      ops: Uint32Array.from(this.ops),
      params: Float32Array.from(this.params),
      keepBits: Uint32Array.from(this.keepWords),
    };
  }
}
