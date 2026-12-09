// Pure-TS pixel-art rasterizer and HD-2D mesh adapter for imported 3D models (.glb, .obj, .stl).
// Supports static & animated/skinned Model3DMesh snapshots, quantized cel shading, per-material pxl
// ramps, OKLab hue-locked palette snapping, 2x2 supersampled majority palette voting, OpenGL screen-
// space normal maps (_n.png), emission maps (_e.png), 3D part IDs, and auto-selout outlines.
import { type Color, TRANSPARENT, pack } from "./color.ts";
import { PxError } from "./errors.ts";
import { Img } from "./image.ts";
import type { Face, Material, V3 } from "./mesh.ts";
import { setNormal } from "./normals.ts";
import type { Palette } from "./palette.ts";
import { orthoBasis, type SurfaceCanvas } from "./surface.ts";
import { bayer } from "./util.ts";
import { lab } from "./vision.ts";

export interface Model3DMaterial {
  name?: string;
  r: number;
  g: number;
  b: number;
  tex?: Img;
  /** Emissive color in sRGB 0..255 (from glTF emissiveFactor). */
  er?: number;
  eg?: number;
  eb?: number;
  emissiveTex?: Img;
  /** Peak emissive strength scalar (default 1 when emissive is non-zero). */
  emissiveStrength?: number;
}

export interface Model3DClipInfo {
  name: string;
  duration: number;
}

export interface Model3DMesh {
  /** Vertex positions in pxl Z-up world coordinates, 3 floats per vertex. */
  verts: Float32Array;
  /** Unit vertex normals (or 0,0,0 when absent; flat face normal used), 3 floats per vertex. */
  norms: Float32Array;
  /** Vertex texture coordinates (u, v), 2 floats per vertex. */
  uvs: Float32Array;
  hasUv: boolean;
  /** Triangle vertex indices, 3 uint32 per triangle. */
  tris: Uint32Array;
  /** Material index per triangle. */
  matIds: Uint16Array;
  mats: Model3DMaterial[];
  min: [number, number, number];
  max: [number, number, number];
  vertices: number;
  triangles: number;
  textures: number;
  format?: string;
  upAxis?: "y" | "z";
  clips?: Model3DClipInfo[];
}

export interface Model3DEvalOpts {
  clip?: string | number;
  t?: number;
  phase?: number;
  up?: "y" | "z";
}

export interface Model3DSource {
  readonly __model3d: true;
  readonly path: string;
  readonly clips: Model3DClipInfo[];
  eval(opts?: Model3DEvalOpts): Model3DMesh;
}

export interface Model3DRenderOpts {
  clip?: string | number;
  t?: number;
  phase?: number;
  up?: "y" | "z";
  heading?: string | number;
  yaw?: number;
  pitch?: number;
  view?: string | { kind?: "side" | "top" | "iso"; yaw?: number; pitch?: number };
  scale?: "fit" | "unit" | number;
  pad?: number;
  ppm?: number;
  at?: [number, number];
  light?: [number, number, number];
  tones?: number;
  dither?: number;
  mats?: Record<string, string | string[]>;
  palette?: boolean | "hue";
  normals?: boolean;
  emit?: boolean;
  outline?: boolean | string;
  vote?: boolean;
  over?: boolean;
}

export interface Model3DFacesOpts {
  clip?: string | number;
  t?: number;
  phase?: number;
  up?: "y" | "z";
  scale?: "unit" | number;
  at?: [number, number, number];
  yaw?: number;
  mats?: Record<string, string | string[]>;
  ramp?: string | string[];
}

const COMPASS_DEG: Record<string, number> = {
  n: 0, nne: 22.5, ne: 45, ene: 67.5,
  e: 90, ese: 112.5, se: 135, sse: 157.5,
  s: 180, ssw: 202.5, sw: 225, wsw: 247.5,
  w: 270, wnw: 292.5, nw: 315, nnw: 337.5,
};

export function parseModelHeading(heading: string | number | undefined): number {
  if (heading === undefined) return 180;
  if (typeof heading === "number") {
    if (!Number.isFinite(heading)) throw new PxError(`model3d: heading must be a compass string or number, got ${heading}`);
    return heading;
  }
  const key = heading.trim().toLowerCase();
  const deg = COMPASS_DEG[key];
  if (deg === undefined) throw new PxError(`model3d: unknown heading '${heading}' (use n, ne, e, se, s, sw, w, nw, or degrees)`);
  return deg;
}

function snapHueLocked(r: number, g: number, b: number, palCols: Color[], palLabs: [number, number, number][]): Color {
  const [L, a, lb] = lab(pack(r, g, b));
  const c1 = Math.hypot(a, lb);
  let best = palCols[0];
  let bestD = Infinity;
  for (let i = 0; i < palCols.length; i++) {
    const [pL, pa, pb] = palLabs[i];
    const dL = L - pL, da = a - pa, db = lb - pb;
    let d = dL * dL + da * da + db * db;
    // Penalize hue angle drift when both source and candidate have chroma
    const c2 = Math.hypot(pa, pb);
    if (c1 > 0.025 && c2 > 0.025) {
      const cosH = (a * pa + lb * pb) / (c1 * c2);
      const hPenalty = Math.max(0, 1 - cosH);
      d += hPenalty * 0.06;
    }
    if (d < bestD) { bestD = d; best = palCols[i]; }
  }
  return best;
}

function snapNearest(r: number, g: number, b: number, palCols: Color[], palLabs: [number, number, number][]): Color {
  const [L, a, lb] = lab(pack(r, g, b));
  let best = palCols[0];
  let bestD = Infinity;
  for (let i = 0; i < palCols.length; i++) {
    const [pL, pa, pb] = palLabs[i];
    const dL = L - pL, da = a - pa, db = lb - pb;
    const d = dL * dL + da * da + db * db;
    if (d < bestD) { bestD = d; best = palCols[i]; }
  }
  return best;
}

function resolveRamp(spec: string | string[], pal: Palette): Color[] {
  const keys = Array.isArray(spec) ? spec : [...spec];
  const cols: Color[] = [];
  for (const k of keys) {
    const c = pal.resolve(k);
    if (c !== null && c !== TRANSPARENT) cols.push(c);
  }
  if (!cols.length) throw new PxError(`model3d: empty material ramp '${String(spec)}'`);
  return cols;
}

function darkerColor(c: Color, pal: Palette): Color {
  const rInfo = pal.rampOf(c);
  if (rInfo && rInfo.index > 0) return rInfo.ramp[rInfo.index - 1];
  const r = c >>> 24, g = (c >>> 16) & 255, b = (c >>> 8) & 255, a = c & 255;
  return pack(Math.round(r * 0.58), Math.round(g * 0.58), Math.round(b * 0.64), a);
}

/**
 * Rasterize a Model3DSource (or evaluated Model3DMesh) directly onto a pxl Canvas with pixel-art
 * cel shading, per-material ramps, OKLab hue-locked palette snapping, optional 2x2 majority voting,
 * OpenGL normal maps (_n.png), emission maps (_e.png), depth buffer, and 3D part IDs.
 */
export function drawModel3d(
  c: SurfaceCanvas & { pal: Palette; frame?: number; frames?: number; phase?: number; t?: number },
  src: Model3DSource | Model3DMesh,
  opts: Model3DRenderOpts = {},
): void {
  const phase = opts.phase ?? (c.frames && c.frames > 1 ? (c.phase ?? 0) : undefined);
  const mesh = "__model3d" in src
    ? src.eval({ clip: opts.clip, t: opts.t, phase, up: opts.up })
    : src;

  const { verts, norms, uvs, hasUv, tris, matIds, mats, min, max, vertices, triangles } = mesh;
  if (!triangles) return;

  const dstW = c.img.w, dstH = c.img.h;
  const vote = !!opts.vote;
  const ss = vote ? 2 : 1;
  const rw = dstW * ss, rh = dstH * ss;

  // Camera basis matching pxl's orthoBasis convention
  let kind: "side" | "top" | "iso" = "side";
  let pitch = opts.pitch ?? 20;
  let yawDeg = 180 - parseModelHeading(opts.heading) + (opts.yaw ?? 0);
  if (typeof opts.view === "string") {
    if (opts.view === "top") { kind = "top"; pitch = opts.pitch ?? 90; }
    else if (opts.view === "iso") { kind = "iso"; pitch = opts.pitch ?? 30; }
    else if (opts.view !== "side") throw new PxError(`model3d: view must be "side", "top", "iso", or { kind, yaw, pitch }, got '${opts.view}'`);
  } else if (opts.view && typeof opts.view === "object") {
    if (opts.view.kind) kind = opts.view.kind;
    if (opts.view.pitch !== undefined) pitch = opts.view.pitch;
    if (opts.view.yaw !== undefined) yawDeg = opts.view.yaw + (opts.yaw ?? 0);
  }
  const basis = orthoBasis({ kind, yaw: yawDeg, pitch });
  const [rx, ry, rz] = basis.R, [ux, uy, uz] = basis.U, [fx, fy, fz] = basis.F;

  // Compute model center and projection scale
  const cx = (min[0] + max[0]) * 0.5;
  const cy = (min[1] + max[1]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  const extMax = Math.max(1e-6, max[0] - min[0], max[1] - min[1], max[2] - min[2]);

  const projX = new Float32Array(vertices);
  const projY = new Float32Array(vertices);
  const projZ = new Float32Array(vertices);

  let scalePx: number;
  let anchorX: number, anchorY: number;
  let refX = cx, refY = cy, refZ = cz;

  if (opts.ppm !== undefined && opts.ppm > 0) {
    const unitMul = opts.scale === "unit" ? 1 / extMax : (typeof opts.scale === "number" ? opts.scale : 1);
    scalePx = opts.ppm * unitMul * ss;
    refX = cx; refY = cy; refZ = min[2]; // ground feet origin when using ppm
    const [ax, ay] = opts.at ?? [dstW * 0.5, dstH - (opts.pad ?? 2)];
    anchorX = ax * ss;
    anchorY = ay * ss;
  } else {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < vertices; i++) {
      const dx = verts[i * 3] - cx, dy = verts[i * 3 + 1] - cy, dz = verts[i * 3 + 2] - cz;
      const u = dx * rx + dy * ry + dz * rz;
      const v = dx * ux + dy * uy + dz * uz;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const spanU = Math.max(1e-6, maxU - minU);
    const spanV = Math.max(1e-6, maxV - minV);
    const pad = (opts.pad ?? 2) * ss;
    const fitScale = Math.min((rw - pad * 2) / spanU, (rh - pad * 2) / spanV);
    scalePx = typeof opts.scale === "number" && opts.scale > 0 ? fitScale * opts.scale : fitScale;
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const [ax, ay] = opts.at ?? [dstW * 0.5, dstH * 0.5];
    anchorX = ax * ss - midU * scalePx;
    anchorY = ay * ss + midV * scalePx;
  }

  for (let i = 0; i < vertices; i++) {
    const dx = verts[i * 3] - refX, dy = verts[i * 3 + 1] - refY, dz = verts[i * 3 + 2] - refZ;
    projX[i] = anchorX + (dx * rx + dy * ry + dz * rz) * scalePx;
    projY[i] = anchorY - (dx * ux + dy * uy + dz * uz) * scalePx;
    projZ[i] = dx * fx + dy * fy + dz * fz;
  }

  // Light direction (default upper-left key in camera space, matching surface() & model3d turnaround)
  let lx: number, ly: number, lz: number;
  if (opts.light && opts.light.length === 3) {
    const ll = Math.hypot(opts.light[0], opts.light[1], opts.light[2]) || 1;
    lx = opts.light[0] / ll; ly = opts.light[1] / ll; lz = opts.light[2] / ll;
  } else {
    const lx0 = -0.55 * rx + 0.65 * ux - 0.52 * fx;
    const ly0 = -0.55 * ry + 0.65 * uy - 0.52 * fy;
    const lz0 = -0.55 * rz + 0.65 * uz - 0.52 * fz;
    const ll = Math.hypot(lx0, ly0, lz0) || 1;
    lx = lx0 / ll; ly = ly0 / ll; lz = lz0 / ll;
  }
  const bx0 = 0.5 * rx - 0.25 * ux - 0.4 * fx;
  const by0 = 0.5 * ry - 0.25 * uy - 0.4 * fy;
  const bz0 = 0.5 * rz - 0.25 * uz - 0.4 * fz;
  const bl = Math.hypot(bx0, by0, bz0) || 1;
  const bx = bx0 / bl, by = by0 / bl, bz = bz0 / bl;

  // Prepare material ramp overrides & palette LUT for OKLab snapping
  const pal = c.pal;
  const matRamps: (Color[] | undefined)[] = mats.map((m, i) => {
    const spec = (m.name && opts.mats?.[m.name]) ?? opts.mats?.[String(i)] ?? opts.mats?.["*"];
    return spec ? resolveRamp(spec, pal) : undefined;
  });

  const palMode = opts.palette ?? "hue";
  const palCols: Color[] = [];
  const palLabs: [number, number, number][] = [];
  if (palMode !== false) {
    const seen = new Set<Color>();
    for (const col of pal.keys.values()) {
      if (col === TRANSPARENT || seen.has(col)) continue;
      seen.add(col);
      palCols.push(col);
      palLabs.push(lab(col));
    }
  }
  const snapCache = new Map<number, Color>();
  const quantizeColor = (r: number, g: number, b: number): Color => {
    if (palMode === false || !palCols.length) return pack(r, g, b);
    // 6-bit-per-channel cache key cuts repeated OKLab evaluations across flat faces
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let hit = snapCache.get(key);
    if (hit === undefined) {
      hit = palMode === "hue" ? snapHueLocked(r, g, b, palCols, palLabs) : snapNearest(r, g, b, palCols, palLabs);
      snapCache.set(key, hit);
    }
    return hit;
  };

  const tones = opts.tones ?? 4;
  const dither = opts.dither ?? 0;
  const writeNorms = opts.normals !== false;
  const writeEmit = opts.emit !== false;

  // Rasterization buffers (at ss x ss resolution)
  const totalPx = rw * rh;
  const colorBuf = new Uint32Array(totalPx);
  const zBuf = new Float32Array(totalPx).fill(Infinity);
  const normBuf = writeNorms ? new Int8Array(totalPx * 3) : undefined;
  const emitBuf = writeEmit ? new Uint8Array(totalPx) : undefined;
  const partBuf = new Int32Array(totalPx).fill(-1);

  for (let t = 0; t < triangles; t++) {
    const i0 = tris[t * 3], i1 = tris[t * 3 + 1], i2 = tris[t * 3 + 2];
    const x0 = projX[i0], y0 = projY[i0], z0 = projZ[i0];
    const x1 = projX[i1], y1 = projY[i1], z1 = projZ[i1];
    const x2 = projX[i2], y2 = projY[i2], z2 = projZ[i2];

    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (area > -1e-6 && area < 1e-6) continue;
    const invArea = 1 / area;

    let minX = Math.floor(Math.min(x0, x1, x2));
    let maxX = Math.ceil(Math.max(x0, x1, x2));
    let minY = Math.floor(Math.min(y0, y1, y2));
    let maxY = Math.ceil(Math.max(y0, y1, y2));
    if (maxX < 0 || minX >= rw || maxY < 0 || minY >= rh) continue;
    if (minX < 0) minX = 0; if (maxX >= rw) maxX = rw - 1;
    if (minY < 0) minY = 0; if (maxY >= rh) maxY = rh - 1;

    const mid = matIds[t] ?? 0;
    const mat = mats[mid] ?? { r: 204, g: 204, b: 204 };
    const ramp = matRamps[mid];
    const mr = mat.r, mg = mat.g, mb = mat.b;
    const tex = hasUv ? mat.tex : undefined;
    const etex = hasUv ? mat.emissiveTex : undefined;
    const er = mat.er ?? 0, eg = mat.eg ?? 0, eb = mat.eb ?? 0;
    const hasEmitConst = er > 0 || eg > 0 || eb > 0 || !!etex;
    const eStr = mat.emissiveStrength ?? 1;

    const n0x = norms[i0 * 3], n0y = norms[i0 * 3 + 1], n0z = norms[i0 * 3 + 2];
    const n1x = norms[i1 * 3], n1y = norms[i1 * 3 + 1], n1z = norms[i1 * 3 + 2];
    const n2x = norms[i2 * 3], n2y = norms[i2 * 3 + 1], n2z = norms[i2 * 3 + 2];
    const hasNorm = (n0x !== 0 || n0y !== 0 || n0z !== 0) && (n1x !== 0 || n1y !== 0 || n1z !== 0) && (n2x !== 0 || n2y !== 0 || n2z !== 0);

    let fnx = 0, fny = 0, fnz = 0;
    if (!hasNorm) {
      const ax = verts[i1 * 3] - verts[i0 * 3], ay = verts[i1 * 3 + 1] - verts[i0 * 3 + 1], az = verts[i1 * 3 + 2] - verts[i0 * 3 + 2];
      const cxv = verts[i2 * 3] - verts[i0 * 3], cyv = verts[i2 * 3 + 1] - verts[i0 * 3 + 1], czv = verts[i2 * 3 + 2] - verts[i0 * 3 + 2];
      fnx = ay * czv - az * cyv; fny = az * cxv - ax * czv; fnz = ax * cyv - ay * cxv;
      const fl = Math.hypot(fnx, fny, fnz) || 1;
      fnx /= fl; fny /= fl; fnz /= fl;
      if (fnx * fx + fny * fy + fnz * fz > 0) { fnx = -fnx; fny = -fny; fnz = -fnz; }
    }

    const needUv = !!(tex || etex);
    const u0 = needUv ? uvs[i0 * 2] : 0, v0 = needUv ? uvs[i0 * 2 + 1] : 0;
    const u1 = needUv ? uvs[i1 * 2] : 0, v1 = needUv ? uvs[i1 * 2 + 1] : 0;
    const u2 = needUv ? uvs[i2 * 2] : 0, v2 = needUv ? uvs[i2 * 2 + 1] : 0;
    const tw = tex ? tex.w : 0, th = tex ? tex.h : 0, td = tex?.data;
    const ew = etex ? etex.w : 0, eh = etex ? etex.h : 0, ed = etex?.data;

    const a12 = y1 - y2, b12 = x2 - x1;
    const a20 = y2 - y0, b20 = x0 - x2;
    const a01 = y0 - y1, b01 = x1 - x0;
    const startX = minX + 0.5, startY = minY + 0.5;
    let e0Row = (x1 - startX) * (y2 - startY) - (y1 - startY) * (x2 - startX);
    let e1Row = (x2 - startX) * (y0 - startY) - (y2 - startY) * (x0 - startX);
    let e2Row = (x0 - startX) * (y1 - startY) - (y0 - startY) * (x1 - startX);

    for (let py = minY; py <= maxY; py++) {
      let e0 = e0Row, e1 = e1Row, e2 = e2Row;
      const rowOff = py * rw;
      for (let px = minX; px <= maxX; px++) {
        const w0 = e0 * invArea, w1 = e1 * invArea, w2 = e2 * invArea;
        if (w0 >= -1e-5 && w1 >= -1e-5 && w2 >= -1e-5) {
          const z = w0 * z0 + w1 * z1 + w2 * z2;
          const idx = rowOff + px;
          if (z < zBuf[idx]) {
            let u = 0, v = 0;
            if (needUv) {
              u = w0 * u0 + w1 * u1 + w2 * u2;
              v = w0 * v0 + w1 * v1 + w2 * v2;
            }
            let cr = mr, cg = mg, cb = mb;
            if (td) {
              const tx = Math.min(tw - 1, Math.floor((u - Math.floor(u)) * tw));
              const ty = Math.min(th - 1, Math.floor((v - Math.floor(v)) * th));
              const tc = td[ty * tw + tx];
              if ((tc & 255) < 128) { e0 += a12; e1 += a20; e2 += a01; continue; } // alpha cutout
              cr = ((tc >>> 24) * mr) / 255;
              cg = (((tc >>> 16) & 255) * mg) / 255;
              cb = (((tc >>> 8) & 255) * mb) / 255;
            }

            zBuf[idx] = z;
            partBuf[idx] = mid;

            let nx: number, ny: number, nz: number;
            if (hasNorm) {
              nx = w0 * n0x + w1 * n1x + w2 * n2x;
              ny = w0 * n0y + w1 * n1y + w2 * n2y;
              nz = w0 * n0z + w1 * n1z + w2 * n2z;
              const nl = Math.hypot(nx, ny, nz) || 1;
              nx /= nl; ny /= nl; nz /= nl;
              if (nx * fx + ny * fy + nz * fz > 0) { nx = -nx; ny = -ny; nz = -nz; }
            } else {
              nx = fnx; ny = fny; nz = fnz;
            }

            // Screen-space OpenGL normal: +R right, +U up, -F toward camera (Int8Array -127..127)
            if (normBuf) {
              const srx = nx * rx + ny * ry + nz * rz;
              const sry = nx * ux + ny * uy + nz * uz;
              const srz = Math.max(0.01, -(nx * fx + ny * fy + nz * fz));
              setNormal(normBuf, idx, srx, sry, srz);
            }

            // Emission evaluation
            let emVal = 0, emR = 0, emG = 0, emB = 0;
            if (hasEmitConst) {
              emR = er; emG = eg; emB = eb;
              if (ed) {
                const ex = Math.min(ew - 1, Math.floor((u - Math.floor(u)) * ew));
                const ey = Math.min(eh - 1, Math.floor((v - Math.floor(v)) * eh));
                const ec = ed[ey * ew + ex];
                const tr = ec >>> 24, tg = (ec >>> 16) & 255, tb = (ec >>> 8) & 255;
                emR = er > 0 ? (tr * er) / 255 : tr;
                emG = eg > 0 ? (tg * eg) / 255 : tg;
                emB = eb > 0 ? (tb * eb) / 255 : tb;
              }
              const lum = Math.max(emR, emG, emB) * eStr;
              if (lum >= 8) emVal = Math.min(255, Math.round(lum));
            }
            if (emitBuf) emitBuf[idx] = emVal;

            // Compute final pixel color
            let col: Color;
            if (emVal >= 32) {
              // Emissive pixels stay unlit (self-illuminated) so bloom/lighting leave them crisp
              const pr = Math.min(255, Math.round(Math.max(cr * 0.25, emR)));
              const pg = Math.min(255, Math.round(Math.max(cg * 0.25, emG)));
              const pb = Math.min(255, Math.round(Math.max(cb * 0.25, emB)));
              col = ramp ? ramp[ramp.length - 1] : quantizeColor(pr, pg, pb);
            } else {
              const key = Math.max(0, nx * lx + ny * ly + nz * lz);
              const fill = Math.max(0, nx * bx + ny * by + nz * bz);
              let shade01 = Math.max(0, Math.min(1, 0.12 + 0.74 * key + 0.14 * fill));
              if (dither > 0) shade01 = Math.max(0, Math.min(1, shade01 + (bayer(px, py) - 0.5) * dither));
              if (ramp) {
                const step = Math.min(ramp.length - 1, Math.max(0, Math.floor(shade01 * ramp.length)));
                col = ramp[step];
              } else {
                const q = tones > 1 ? Math.floor(shade01 * tones) / (tones - 1) : shade01;
                const lit = 0.32 + 0.74 * Math.min(1, q);
                col = quantizeColor(
                  Math.min(255, Math.round(cr * lit)),
                  Math.min(255, Math.round(cg * lit)),
                  Math.min(255, Math.round(cb * lit)),
                );
              }
            }
            colorBuf[idx] = col;
          }
        }
        e0 += a12; e1 += a20; e2 += a01;
      }
      e0Row += b12; e1Row += b20; e2Row += b01;
    }
  }

  // Downsample (with 2x2 majority palette voting when vote: true) and composite into canvas
  const img = c.img;
  const over = !!opts.over;
  const dstDepth = img.depth ?? (img.depth = new Float32Array(dstW * dstH).fill(Infinity));
  const dstNorm = writeNorms ? (img.norm ?? (img.norm = new Int8Array(dstW * dstH * 3))) : undefined;
  let anyEmit = false;
  if (emitBuf) for (let i = 0; i < emitBuf.length; i++) if (emitBuf[i]) { anyEmit = true; break; }
  const dstEmit = anyEmit ? (img.emit ?? (img.emit = new Uint8Array(dstW * dstH))) : undefined;

  // Register material names in img.parts for `pxl ascii --parts` and Viewer Annotate Mode
  const partNames = mats.map((m, i) => m.name || `mat_${i}`);
  const dstParts = img.parts ?? (img.parts = { ids: new Int32Array(dstW * dstH).fill(-1), names: [] });
  const partMap = partNames.map((nm) => {
    let idx = dstParts.names.indexOf(nm);
    if (idx < 0) { idx = dstParts.names.length; dstParts.names.push(nm); }
    return idx;
  });

  const drawnMask = opts.outline ? new Uint8Array(dstW * dstH) : undefined;

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      let winIdx = -1;
      let winCol = TRANSPARENT;
      if (!vote) {
        const i = y * rw + x;
        if (colorBuf[i] !== TRANSPARENT) { winIdx = i; winCol = colorBuf[i]; }
      } else {
        // 2x2 supersampled majority vote (matches Wave 21 splats vote: true)
        const s0 = (y * 2) * rw + (x * 2);
        const s1 = s0 + 1;
        const s2 = s0 + rw;
        const s3 = s2 + 1;
        const idxs = [s0, s1, s2, s3];
        let cov = 0;
        for (let k = 0; k < 4; k++) if (colorBuf[idxs[k]] !== TRANSPARENT) cov++;
        if (cov >= 2) {
          let bestVotes = 0, bestZ = Infinity;
          for (let k = 0; k < 4; k++) {
            const ci = idxs[k];
            const col = colorBuf[ci];
            if (col === TRANSPARENT) continue;
            let votes = 0;
            for (let m = 0; m < 4; m++) if (colorBuf[idxs[m]] === col) votes++;
            if (votes > bestVotes || (votes === bestVotes && zBuf[ci] < bestZ)) {
              bestVotes = votes;
              bestZ = zBuf[ci];
              winIdx = ci;
              winCol = col;
            }
          }
        }
      }
      if (winIdx < 0 || winCol === TRANSPARENT) continue;
      const di = y * dstW + x;
      if (over && zBuf[winIdx] >= dstDepth[di]) continue;
      dstDepth[di] = zBuf[winIdx];
      c.plot(x - c.ox, y - c.oy, winCol);
      if (drawnMask) drawnMask[di] = 1;
      const pid = partBuf[winIdx];
      if (pid >= 0) dstParts.ids[di] = partMap[pid];
      if (dstNorm && normBuf) {
        dstNorm[di * 3] = normBuf[winIdx * 3];
        dstNorm[di * 3 + 1] = normBuf[winIdx * 3 + 1];
        dstNorm[di * 3 + 2] = normBuf[winIdx * 3 + 2];
      }
      if (dstEmit && emitBuf) dstEmit[di] = emitBuf[winIdx];
    }
  }

  // Optional per-op outline or auto-selout (`outline: "self"` | `"k"`)
  if (drawnMask && opts.outline) {
    const isSelf = opts.outline === "self" || opts.outline === true;
    const fixedCol = isSelf ? TRANSPARENT : (pal.resolve(String(opts.outline)) ?? TRANSPARENT);
    const outlinePixels: [number, number, Color, number][] = [];
    for (let y = 0; y < dstH; y++) {
      for (let x = 0; x < dstW; x++) {
        const di = y * dstW + x;
        if (drawnMask[di]) continue;
        let nearC = TRANSPARENT, nearZ = Infinity;
        for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= dstW || ny < 0 || ny >= dstH) continue;
          const ni = ny * dstW + nx;
          if (!drawnMask[ni]) continue;
          if (dstDepth[ni] < nearZ) { nearZ = dstDepth[ni]; nearC = img.data[ni]; }
        }
        if (nearC === TRANSPARENT) continue;
        if (over && nearZ >= dstDepth[di]) continue;
        outlinePixels.push([x, y, isSelf ? darkerColor(nearC, pal) : fixedCol, nearZ]);
      }
    }
    for (const [x, y, col, z] of outlinePixels) {
      const di = y * dstW + x;
      dstDepth[di] = z;
      c.plot(x - c.ox, y - c.oy, col);
    }
  }
}

/**
 * Convert a static or animated Model3DSource / Model3DMesh into native `mesh()` `Face[]` + `mats`
 * so external `.glb`/`.obj`/`.stl` assets render directly inside HD-2D `mesh()` scenes (and
 * automatically accelerate on GPU via `mesh_raster.wgsl` + `SunMap` + VRAM-chained `post()`).
 */
export function modelToMeshFaces(
  src: Model3DSource | Model3DMesh,
  pal: Palette,
  opts: Model3DFacesOpts = {},
): { faces: Face[]; mats: Record<string, Material> } {
  const mesh = "__model3d" in src
    ? src.eval({ clip: opts.clip, t: opts.t, phase: opts.phase, up: opts.up })
    : src;
  const { verts, tris, matIds, mats: srcMats, min, max, triangles } = mesh;
  const extMax = Math.max(1e-6, max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const s = opts.scale === "unit" ? 1 / extMax : (typeof opts.scale === "number" && opts.scale > 0 ? opts.scale : 1);
  const cx = (min[0] + max[0]) * 0.5;
  const cy = (min[1] + max[1]) * 0.5;
  const baseZ = min[2];
  const [tx, ty, tz] = opts.at ?? [0, 0, 0];
  const rad = ((opts.yaw ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);

  // Build mesh() materials for each source material, using explicit ramp overrides or nearest palette ramp
  const matsOut: Record<string, Material> = {};
  const matNames: string[] = [];
  const palCols = [...pal.keys.entries()].filter(([, c]) => c !== TRANSPARENT);
  const palLabs = palCols.map(([, c]) => lab(c));

  for (let i = 0; i < srcMats.length; i++) {
    const m = srcMats[i];
    const name = m.name && !matsOut[m.name] ? m.name : `m_${i}`;
    matNames.push(name);
    const override = (m.name && opts.mats?.[m.name]) ?? opts.mats?.[String(i)] ?? opts.mats?.["*"] ?? opts.ramp;
    if (override) {
      matsOut[name] = { ramp: override };
    } else if (palCols.length) {
      // Pick closest palette key and expand along its ramp (or dark/mid/light hex ramp fallback)
      const [L, a, lb] = lab(pack(m.r, m.g, m.b));
      let bestK = palCols[0][0], bestD = Infinity;
      for (let j = 0; j < palCols.length; j++) {
        const [pL, pa, pb] = palLabs[j];
        const d = (L - pL) ** 2 + (a - pa) ** 2 + (lb - pb) ** 2;
        if (d < bestD) { bestD = d; bestK = palCols[j][0]; }
      }
      const c0 = pal.resolve(bestK);
      const rInfo = c0 !== null ? pal.rampOf(c0) : undefined;
      if (rInfo) {
        const keys = rInfo.ramp.map((col) => {
          for (const [k, v] of pal.keys) if (v === col) return k;
          return bestK;
        });
        matsOut[name] = { ramp: keys };
      } else {
        matsOut[name] = { ramp: [bestK] };
      }
    } else {
      matsOut[name] = { ramp: ["#404048", "#909098", "#d8d8e0"] };
    }
  }

  // Note: pxl's `mesh()` perspective world uses [x, z_depth, up_y] while ortho/surface uses [x, y_back, z_up].
  // Model3D verts are Z-up [x, y_back, z_up]; map to mesh() coordinates [x, y_back, z_up] (pxl mesh() V3 is [x, z, up] = [right, depth, up]).
  const xform = (vi: number): V3 => {
    const x0 = (verts[vi * 3] - cx) * s;
    const y0 = (verts[vi * 3 + 1] - cy) * s;
    const z0 = (verts[vi * 3 + 2] - baseZ) * s;
    const xr = x0 * cos - y0 * sin + tx;
    const yr = x0 * sin + y0 * cos + ty;
    return [xr, yr, z0 + tz];
  };

  const faces: Face[] = [];
  for (let t = 0; t < triangles; t++) {
    const i0 = tris[t * 3], i1 = tris[t * 3 + 1], i2 = tris[t * 3 + 2];
    const mid = matIds[t] ?? 0;
    faces.push({ mat: matNames[mid] ?? matNames[0] ?? "m_0", pts: [xform(i0), xform(i1), xform(i2)] });
  }
  return { faces, mats: matsOut };
}
