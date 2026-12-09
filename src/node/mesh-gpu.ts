// Packs pxl drawMesh() geometry, textures, SunMap, lamps, contact shadows, and 3D billboard
// sprites into flat TypedArrays + 16x16 screen tile lists for native/pxl-gpu's mesh compute shaders.
import { TRANSPARENT } from "../core/color.ts";
import { type Img, markVram } from "../core/image.ts";
import { type GpuMeshArgs } from "../core/mesh.ts";

export interface MeshNativeAddon {
  meshRasterGpu(
    cfg: {
      w: number;
      h: number;
      x0: number;
      y0: number;
      camOff: number;
      wantSunBounds: boolean;
      e1X: number;
      e1Y: number;
      e1Z: number;
      e2X: number;
      e2Y: number;
      e2Z: number;
    },
    trisU32: Uint32Array,
    tileData: Uint32Array,
    texData: Uint32Array,
    prevDepth: Float32Array | null,
  ): Float32Array;
  meshFinishGpu(
    rgba: Uint32Array,
    outDepth: Float32Array | null,
    outEmit: Uint8Array | null,
    prevDepth: Float32Array | null,
    prevEmit: Uint8Array | null,
    directDepth: boolean,
    camOff: number,
    lightUniU32: Uint32Array,
    facesU32: Uint32Array,
    texRamps: Uint32Array,
    sunLamps: Uint32Array,
    shadowsU32: Uint32Array,
    stepLut: Uint32Array,
    spritesU32: Uint32Array,
    spriteTiles: Uint32Array,
    spriteAtlas: Uint32Array,
    latchForPost: boolean,
  ): number;
}

const f32ToU32Buf = new ArrayBuffer(4);
const f32View = new Float32Array(f32ToU32Buf);
const u32View = new Uint32Array(f32ToU32Buf);
const f2u = (v: number): number => {
  f32View[0] = v;
  return u32View[0];
};

function buildTileData(
  tilesX: number,
  tilesY: number,
  boxes: { idx: number; tx0: number; tx1: number; ty0: number; ty1: number }[],
): Uint32Array {
  const numTiles = tilesX * tilesY;
  const counts = new Uint32Array(numTiles);
  let total = 0;
  for (let b = 0; b < boxes.length; b++) {
    const { tx0, tx1, ty0, ty1 } = boxes[b];
    for (let ty = ty0; ty <= ty1; ty++) {
      const row = ty * tilesX;
      for (let tx = tx0; tx <= tx1; tx++) {
        counts[row + tx]++;
        total++;
      }
    }
  }
  const out = new Uint32Array(numTiles + 1 + total);
  let sum = 0;
  for (let t = 0; t < numTiles; t++) {
    out[t] = sum;
    sum += counts[t];
  }
  out[numTiles] = sum;
  const cursor = out.subarray(0, numTiles).slice();
  const listBase = numTiles + 1;
  for (let b = 0; b < boxes.length; b++) {
    const { idx, tx0, tx1, ty0, ty1 } = boxes[b];
    for (let ty = ty0; ty <= ty1; ty++) {
      const row = ty * tilesX;
      for (let tx = tx0; tx <= tx1; tx++) {
        const ti = row + tx;
        out[listBase + cursor[ti]++] = idx;
      }
    }
  }
  return out;
}

export function runDrawMeshGpu(native: MeshNativeAddon, a: GpuMeshArgs): boolean {
  const {
    c, W, H, x0, y0, cam, sunDir, sunE1, sunE2, away, right, front, K, L,
    faces, mats, ramps, normals, lights, texOf, clipped, feet, perM, world, opts,
    hasFaces, directDepth, willBuildSunMap, buildSunMap,
  } = a;

  const n = W * H;
  const tilesX = (W + 15) >> 4;
  const tilesY = (H + 15) >> 4;
  const prevDepth = opts.over && c.img.depth ? c.img.depth : null;

  // ---- Pack unique face textures for Pass 1 (alpha-hole test) & Pass 2 (shading) ----
  const texOffsets = new Map<Uint32Array, number>();
  const texChunks: Uint32Array[] = [];
  let texWordLen = 0;
  const addTexBuf = (data: Uint32Array): number => {
    const hit = texOffsets.get(data);
    if (hit !== undefined) return hit;
    const off = texWordLen;
    texOffsets.set(data, off);
    texChunks.push(data);
    texWordLen += data.length;
    return off;
  };

  // Pre-compute stepped textures for non-Lit textured faces (exact match to mesh.ts:572-579)
  const litTexMap = new Map<string, Uint32Array>();
  const faceTexOff = new Uint32Array(faces.length);
  const faceShadeTexOff = new Uint32Array(faces.length);
  if (hasFaces) {
    for (let k = 0; k < faces.length; k++) {
      const tk = texOf[k];
      if (!tk) continue;
      faceTexOff[k] = addTexBuf(tk.T.data);
      if (L) {
        faceShadeTexOff[k] = faceTexOff[k];
      } else {
        const stepN = Math.round((lights[k] - 0.75) * 5);
        const key = `${faces[k].mat}|${stepN}`;
        let stepped = litTexMap.get(key);
        if (!stepped) {
          const src = tk.T.data;
          stepped = new Uint32Array(src.length);
          for (let q = 0; q < src.length; q++) {
            stepped[q] = src[q] === TRANSPARENT ? TRANSPARENT : world!.step(src[q], stepN);
          }
          litTexMap.set(key, stepped);
        }
        faceShadeTexOff[k] = addTexBuf(stepped);
      }
    }
  }

  // Pack ramp colors right after textures in the same tex_ramps buffer
  const matIds = new Map<string, number>();
  const matRampOff = new Map<string, number>();
  const rampColors: number[] = [];
  let nextMatId = 0;
  for (const name of Object.keys(mats)) {
    matIds.set(name, nextMatId++);
    const r = ramps[name];
    matRampOff.set(name, texWordLen + rampColors.length);
    for (let i = 0; i < r.length; i++) {
      const col = c.color!(r[i]);
      if (col === null) return false;
      rampColors.push(col >>> 0);
    }
  }
  const texRamps = new Uint32Array(Math.max(1, texWordLen + rampColors.length));
  {
    let off = 0;
    for (const ch of texChunks) {
      texRamps.set(ch, off);
      off += ch.length;
    }
    for (let i = 0; i < rampColors.length; i++) texRamps[off + i] = rampColors[i];
  }

  // ---- Pass 1: GPU Face Rasterization ----
  let uvInit: [number, number, number, number] | undefined;
  if (hasFaces) {
    const triRaw: number[] = [];
    const triBoxes: { idx: number; tx0: number; tx1: number; ty0: number; ty1: number }[] = [];
    let triIdx = 0;

    for (let k = 0; k < faces.length; k++) {
      const F = faces[k];
      const M = mats[F.mat];
      const tk = texOf[k];
      const Bk = M.block ?? 1;
      const { pts, P } = clipped[k];
      const lo = (v: number) => Math.floor(Math.floor(v) / Bk) * Bk;
      const hi = (v: number) => Math.ceil((Math.ceil(v) + 1) / Bk) * Bk - 1;
      const texWh = tk ? ((tk.T.h & 0xffff) << 16) | (tk.T.w & 0xffff) : 0;
      const uvFlags = tk ? (tk.ua & 3) | ((tk.va & 3) << 2) | (tk.holes ? 16 : 0) : 0;

      for (let t = 1; t + 1 < P.length; t++) {
        const aP = P[0], bP = P[t], dP = P[t + 1];
        const A = pts[0], B = pts[t], D = pts[t + 1];
        const area = (bP[0] - aP[0]) * (dP[1] - aP[1]) - (bP[1] - aP[1]) * (dP[0] - aP[0]);
        if (Math.abs(area) < 1e-6) continue;
        const xa = Math.max(x0, lo(Math.min(aP[0], bP[0], dP[0])));
        const xb = Math.min(x0 + W - 1, hi(Math.max(aP[0], bP[0], dP[0])));
        const ya = Math.max(y0, lo(Math.min(aP[1], bP[1], dP[1])));
        const yb = Math.min(y0 + H - 1, hi(Math.max(aP[1], bP[1], dP[1])));
        if (xa > xb || ya > yb) continue;

        const az = 1 / aP[2], bz = 1 / bP[2], dz = 1 / dP[2];
        const invA = 1 / area;
        const ax = aP[0], ay = aP[1];
        const bax = bP[0] - ax, bay = bP[1] - ay;
        const dax = dP[0] - ax, day = dP[1] - ay;

        triRaw.push(
          k >>> 0,
          Bk >>> 0,
          faceTexOff[k] >>> 0,
          texWh >>> 0,
          uvFlags >>> 0,
          xa | 0,
          xb | 0,
          ya | 0,
          yb | 0,
          f2u(tk ? tk.su : 0),
          f2u(tk ? tk.sv : 0),
          f2u(tk ? tk.u0 : 0),
          f2u(tk ? tk.v0 : 0),
          f2u(ax),
          f2u(ay),
          f2u(az),
          f2u(bax),
          f2u(bay),
          f2u(bz),
          f2u(invA),
          f2u(dax),
          f2u(day),
          f2u(dz),
          0,
          f2u(A[0] * az),
          f2u(A[1] * az),
          f2u(A[2] * az),
          f2u(B[0] * bz),
          f2u(B[1] * bz),
          f2u(B[2] * bz),
          f2u(D[0] * dz),
          f2u(D[1] * dz),
          f2u(D[2] * dz),
          0,
          0,
          0,
        );

        triBoxes.push({
          idx: triIdx++,
          tx0: Math.max(0, (xa - x0) >> 4),
          tx1: Math.min(tilesX - 1, (xb - x0) >> 4),
          ty0: Math.max(0, (ya - y0) >> 4),
          ty1: Math.min(tilesY - 1, (yb - y0) >> 4),
        });
      }
    }

    const trisU32 = new Uint32Array(triRaw);
    const tileData = buildTileData(tilesX, tilesY, triBoxes);
    const uv = native.meshRasterGpu(
      {
        w: W,
        h: H,
        x0,
        y0,
        camOff: cam.off,
        wantSunBounds: willBuildSunMap,
        e1X: sunE1[0],
        e1Y: sunE1[1],
        e1Z: sunE1[2],
        e2X: sunE2[0],
        e2Y: sunE2[1],
        e2Z: sunE2[2],
      },
      trisU32,
      tileData,
      texRamps,
      prevDepth,
    );
    if (willBuildSunMap) {
      uvInit = [uv[0], uv[1], uv[2], uv[3]];
    }
  }

  // ---- Build SunMap on CPU (exact parity + populates L.map for downstream surface()/volume()) ----
  const sunMap = buildSunMap(uvInit);

  // ---- Pack SunMap + Lamps into one sunLamps u32 buffer ----
  const sunN = sunMap ? sunMap.w * sunMap.h : 0;
  const hasVeil = !!(sunMap?.vdepth && sunMap?.valpha);
  const lamps = L?.lamps ?? [];
  const sunWhoOff = sunN;
  const sunVdOff = sunN * 2;
  const sunVaOff = hasVeil ? sunN * 3 : sunVdOff;
  const lampsOff = hasVeil ? sunN * 4 : sunN * 2;
  const sunLamps = new Uint32Array(Math.max(1, lampsOff + lamps.length * 8));
  if (sunMap) {
    sunLamps.set(new Uint32Array(sunMap.depth.buffer, sunMap.depth.byteOffset, sunN), 0);
    sunLamps.set(new Uint32Array(sunMap.who.buffer, sunMap.who.byteOffset, sunN), sunWhoOff);
    if (hasVeil) {
      sunLamps.set(new Uint32Array(sunMap.vdepth!.buffer, sunMap.vdepth!.byteOffset, sunN), sunVdOff);
      sunLamps.set(new Uint32Array(sunMap.valpha!.buffer, sunMap.valpha!.byteOffset, sunN), sunVaOff);
    }
  }
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    const lb = lampsOff + i * 8;
    sunLamps[lb + 0] = f2u(l.at[0]);
    sunLamps[lb + 1] = f2u(l.at[1]);
    sunLamps[lb + 2] = f2u(l.at[2]);
    sunLamps[lb + 3] = f2u(l.r);
    sunLamps[lb + 4] = f2u(l.rgb[0]);
    sunLamps[lb + 5] = f2u(l.rgb[1]);
    sunLamps[lb + 6] = f2u(l.rgb[2]);
    sunLamps[lb + 7] = 0;
  }

  // ---- Pack FaceDesc[] ----
  const facesU32 = new Uint32Array(faces.length * 20);
  for (let k = 0; k < faces.length; k++) {
    const F = faces[k], M = mats[F.mat], N = normals[k], tk = texOf[k];
    const b = k * 20;
    const isTex = M.tex !== undefined ? 1 : 0;
    const hasEdge = M.edge !== undefined ? 1 : 0;
    const hasTop = M.top !== undefined ? 1 : 0;
    const smooth = M.smooth ? 1 : 0;
    let edgeCol = 0;
    if (hasEdge) {
      const ec = c.color!(M.edge!);
      if (ec === null) return false;
      edgeCol = ec >>> 0;
    }
    let topCol = 0;
    if (hasTop) {
      const tc = c.color!(M.top!);
      if (tc === null) return false;
      topCol = tc >>> 0;
    }
    const flags =
      isTex |
      (hasEdge << 1) |
      (hasTop << 2) |
      (smooth << 3) |
      ((tk ? tk.ua & 3 : 0) << 4) |
      ((tk ? tk.va & 3 : 0) << 6);

    facesU32[b + 0] = f2u(N[0]);
    facesU32[b + 1] = f2u(N[1]);
    facesU32[b + 2] = f2u(N[2]);
    facesU32[b + 3] = f2u(lights[k]);
    facesU32[b + 4] = f2u(tk ? tk.su : 0);
    facesU32[b + 5] = f2u(tk ? tk.sv : 0);
    facesU32[b + 6] = f2u(tk ? tk.u0 : 0);
    facesU32[b + 7] = f2u(tk ? tk.v0 : 0);
    facesU32[b + 8] = tk ? faceShadeTexOff[k] : 0;
    facesU32[b + 9] = tk ? ((tk.T.h & 0xffff) << 16) | (tk.T.w & 0xffff) : 0;
    facesU32[b + 10] = matRampOff.get(F.mat) ?? 0;
    facesU32[b + 11] = ramps[F.mat].length;
    facesU32[b + 12] = edgeCol;
    facesU32[b + 13] = topCol;
    facesU32[b + 14] = matIds.get(F.mat) ?? 0;
    facesU32[b + 15] = M.block ?? 1;
    facesU32[b + 16] = flags;
    facesU32[b + 17] = f2u(M.dither ?? 0);
  }

  // ---- Pack Contact Shadows ----
  const shadowsRaw: number[] = [];
  if (hasFaces && world?.sprites.length) {
    for (let k = 0; k < world.sprites.length; k++) {
      const s = world.sprites[k];
      const [fx, fz, fu] = s.at;
      const R = s.shadow ?? (s.blend ? 0 : (s.img.w * K) / 2.5 / perM[k]);
      if (!(R > 0)) continue;
      const b0 = cam.project([fx - R, fz - R, fu]);
      const b1 = cam.project([fx + R, fz - R, fu]);
      const b2 = cam.project([fx - R, fz + R, fu]);
      const b3 = cam.project([fx + R, fz + R, fu]);
      const xa = Math.max(0, Math.floor(Math.min(b0[0], b1[0], b2[0], b3[0])) - x0);
      const xb = Math.min(W - 1, Math.ceil(Math.max(b0[0], b1[0], b2[0], b3[0])) - x0);
      const ya = Math.max(0, Math.floor(Math.min(b0[1], b1[1], b2[1], b3[1])) - y0);
      const yb = Math.min(H - 1, Math.ceil(Math.max(b0[1], b1[1], b2[1], b3[1])) - y0);
      if (xa > xb || ya > yb) continue;
      shadowsRaw.push(f2u(fx), f2u(fz), f2u(fu), f2u(R), xa | 0, xb | 0, ya | 0, yb | 0);
    }
  }
  const shadowsU32 = new Uint32Array(shadowsRaw);

  // Step LUT for non-Lit contact shadows (collect unique colors from texRamps)
  let stepLut = new Uint32Array(0);
  if (!L && shadowsU32.length > 0 && world) {
    const uniq = new Set<number>();
    for (let i = 0; i < texRamps.length; i++) if (texRamps[i] !== TRANSPARENT) uniq.add(texRamps[i]);
    const sl: number[] = [];
    for (const col of uniq) sl.push(col >>> 0, world.step(col, -1) >>> 0, world.step(col, -2) >>> 0);
    stepLut = new Uint32Array(sl);
  }

  // ---- Pack 3D Billboard Sprites (deduplicated atlas + 16x16 tile lists) ----
  const spList = world?.sprites ?? [];
  const order = spList.map((_, k) => k).filter((k) => !spList[k].blend);
  order.push(...spList.map((_, k) => k).filter((k) => spList[k].blend).sort((ia, ib) => feet[ib][2] - feet[ia][2]));

  const spAtlasMap = new Map<Img, { rgbaOff: number; normOff: number; emitOff: number }>();
  const spAtlasChunks: Uint32Array[] = [];
  let spAtlasLen = 0;
  let anySpriteEmit = !!c.img.emit;

  const packSpriteImg = (img: Img) => {
    const hit = spAtlasMap.get(img);
    if (hit) return hit;
    const rgbaOff = spAtlasLen;
    spAtlasChunks.push(img.data);
    spAtlasLen += img.data.length;

    let normOff = 0;
    if (img.norm) {
      normOff = spAtlasLen;
      const npix = img.w * img.h;
      const pk = new Uint32Array(npix);
      const nm = img.norm;
      for (let q = 0; q < npix; q++) {
        pk[q] =
          (((nm[q * 3] + 128) & 255) |
            (((nm[q * 3 + 1] + 128) & 255) << 8) |
            (((nm[q * 3 + 2] + 128) & 255) << 16)) >>> 0;
      }
      spAtlasChunks.push(pk);
      spAtlasLen += pk.length;
    }

    let emitOff = 0;
    if (img.emit) {
      anySpriteEmit = true;
      emitOff = spAtlasLen;
      const em = img.emit;
      const words = (em.length + 3) >> 2;
      const pk = new Uint32Array(words);
      for (let w = 0; w < words; w++) {
        const b = w * 4;
        pk[w] =
          ((em[b] ?? 0) |
            ((em[b + 1] ?? 0) << 8) |
            ((em[b + 2] ?? 0) << 16) |
            ((em[b + 3] ?? 0) << 24)) >>> 0;
      }
      spAtlasChunks.push(pk);
      spAtlasLen += pk.length;
    }
    const entry = { rgbaOff, normOff, emitOff };
    spAtlasMap.set(img, entry);
    return entry;
  };

  const spritesU32 = new Uint32Array(order.length * 20);
  const spBoxes: { idx: number; tx0: number; tx1: number; ty0: number; ty1: number }[] = [];
  for (let oi = 0; oi < order.length; oi++) {
    const k = order[oi];
    const s = spList[k];
    const img = s.img;
    const [px, py] = img.pivot ?? [img.w / 2, img.h];
    const m = K / perM[k];
    const sx0 = Math.round(feet[k][0] - px * K) - x0;
    const sy0 = Math.round(feet[k][1] - py * K) - y0;
    const swK = img.w * K;
    const shK = img.h * K;
    const atl = packSpriteImg(img);

    const d0 = cam.project([s.at[0], s.at[1], s.at[2] + (py * K - 0.5) / perM[k]])[2] - 0.02;
    const d1 = cam.project([s.at[0], s.at[1], s.at[2] + (py * K - 1.5) / perM[k]])[2] - 0.02;
    const dd = d1 - d0;

    const blendCode = s.blend === "alpha" ? 1 : s.blend === "add" ? 2 : s.blend === "screen" ? 3 : 0;
    const flags =
      blendCode |
      (s.unlit ? 4 : 0) |
      (img.norm ? 8 : 0) |
      (img.emit ? 16 : 0);

    const b = oi * 20;
    spritesU32[b + 0] = sx0 | 0;
    spritesU32[b + 1] = sy0 | 0;
    spritesU32[b + 2] = img.w >>> 0;
    spritesU32[b + 3] = img.h >>> 0;
    spritesU32[b + 4] = K >>> 0;
    spritesU32[b + 5] = atl.rgbaOff >>> 0;
    spritesU32[b + 6] = atl.normOff >>> 0;
    spritesU32[b + 7] = atl.emitOff >>> 0;
    spritesU32[b + 8] = flags >>> 0;
    spritesU32[b + 9] = k | 0;
    spritesU32[b + 10] = f2u(s.opacity ?? 1);
    spritesU32[b + 11] = f2u(m);
    spritesU32[b + 12] = f2u(px);
    spritesU32[b + 13] = f2u(py);
    spritesU32[b + 14] = f2u(d0);
    spritesU32[b + 15] = f2u(dd);
    spritesU32[b + 16] = f2u(s.at[0]);
    spritesU32[b + 17] = f2u(s.at[1]);
    spritesU32[b + 18] = f2u(s.at[2]);
    spritesU32[b + 19] = 0;

    const xLo = Math.max(0, sx0);
    const xHi = Math.min(W - 1, sx0 + swK - 1);
    const yLo = Math.max(0, sy0);
    const yHi = Math.min(H - 1, sy0 + shK - 1);
    if (xLo <= xHi && yLo <= yHi) {
      spBoxes.push({
        idx: oi,
        tx0: xLo >> 4,
        tx1: xHi >> 4,
        ty0: yLo >> 4,
        ty1: yHi >> 4,
      });
    }
  }

  const spriteAtlas = new Uint32Array(Math.max(1, spAtlasLen));
  {
    let off = 0;
    for (const ch of spAtlasChunks) {
      spriteAtlas.set(ch, off);
      off += ch.length;
    }
  }
  const spriteTiles = order.length > 0 ? buildTileData(tilesX, tilesY, spBoxes) : new Uint32Array(1);

  // ---- Pack LightUni (88 u32s) ----
  const hasSolidSprite = spList.some((s) => !s.blend);
  const hasDepthTest = hasFaces || !directDepth || !!c.img.depth || hasSolidSprite;
  const lightUni = new Uint32Array(88);
  lightUni[0] = W >>> 0;
  lightUni[1] = H >>> 0;
  lightUni[2] = x0 | 0;
  lightUni[3] = y0 | 0;
  lightUni[4] = tilesX >>> 0;
  lightUni[5] = tilesY >>> 0;
  lightUni[6] = away | 0;
  lightUni[7] = L ? 1 : 0;
  lightUni[8] = sunMap ? 1 : 0;
  lightUni[9] = hasVeil ? 1 : 0;
  lightUni[10] = sunMap ? sunMap.w >>> 0 : 0;
  lightUni[11] = sunMap ? sunMap.h >>> 0 : 0;
  lightUni[12] = f2u(sunMap ? sunMap.u0 : 0);
  lightUni[13] = f2u(sunMap ? sunMap.v0 : 0);
  lightUni[14] = f2u(sunMap ? sunMap.cell : 1);
  lightUni[15] = 0;
  lightUni[16] = f2u(sunMap ? sunMap.e1[0] : sunE1[0]);
  lightUni[17] = f2u(sunMap ? sunMap.e1[1] : sunE1[1]);
  lightUni[18] = f2u(sunMap ? sunMap.e1[2] : sunE1[2]);
  lightUni[19] = 0;
  lightUni[20] = f2u(sunMap ? sunMap.e2[0] : sunE2[0]);
  lightUni[21] = f2u(sunMap ? sunMap.e2[1] : sunE2[1]);
  lightUni[22] = f2u(sunMap ? sunMap.e2[2] : sunE2[2]);
  lightUni[23] = 0;
  const sdir = L ? L.dir : sunDir;
  lightUni[24] = f2u(sdir[0]);
  lightUni[25] = f2u(sdir[1]);
  lightUni[26] = f2u(sdir[2]);
  lightUni[27] = 0;
  lightUni[28] = f2u(L ? L.sun[0] : 0);
  lightUni[29] = f2u(L ? L.sun[1] : 0);
  lightUni[30] = f2u(L ? L.sun[2] : 0);
  lightUni[31] = 0;
  lightUni[32] = f2u(L ? L.sky[0] : 0);
  lightUni[33] = f2u(L ? L.sky[1] : 0);
  lightUni[34] = f2u(L ? L.sky[2] : 0);
  lightUni[35] = 0;
  lightUni[36] = f2u(cam.up[0]);
  lightUni[37] = f2u(cam.up[1]);
  lightUni[38] = f2u(cam.up[2]);
  lightUni[39] = 0;
  lightUni[40] = f2u(right[0]);
  lightUni[41] = f2u(right[1]);
  lightUni[42] = f2u(right[2]);
  lightUni[43] = 0;
  lightUni[44] = f2u(front[0]);
  lightUni[45] = f2u(front[1]);
  lightUni[46] = f2u(front[2]);
  lightUni[47] = 0;
  lightUni[48] = sunWhoOff >>> 0;
  lightUni[49] = sunVdOff >>> 0;
  lightUni[50] = sunVaOff >>> 0;
  lightUni[51] = lampsOff >>> 0;
  lightUni[52] = lamps.length >>> 0;
  const emitColors = L ? [...L.emit] : [];
  lightUni[53] = emitColors.length >>> 0;
  lightUni[54] = hasDepthTest ? 1 : 0;
  lightUni[55] = hasFaces ? 1 : 0;
  for (let i = 0; i < emitColors.length && i < 32; i++) {
    lightUni[56 + i] = emitColors[i] >>> 0;
  }

  // Output depth & emit arrays on c.img
  const wantOutDepth = !directDepth || hasSolidSprite || !!c.img.depth;
  const prevDepthForMerge = c.img.depth ?? null;
  const outDepth = wantOutDepth ? (c.img.depth ??= new Float32Array(n).fill(Infinity)) : null;
  const prevEmit = c.img.emit ?? null;
  const outEmit = anySpriteEmit ? (c.img.emit ??= new Uint8Array(n)) : null;

  const residentId = native.meshFinishGpu(
    c.raw!,
    outDepth,
    outEmit,
    prevDepthForMerge,
    prevEmit,
    directDepth,
    cam.off,
    lightUni,
    facesU32,
    texRamps,
    sunLamps,
    shadowsU32,
    stepLut,
    spritesU32,
    spriteTiles,
    spriteAtlas,
    true, // latch rgba + depth + emit in PostScratch VRAM for zero-upload mesh -> post chaining
  );

  markVram(c.img, residentId);
  return true;
}
