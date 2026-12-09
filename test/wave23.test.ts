import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject } from "../src/node/load.ts";
import { writeOutputs } from "../src/node/output.ts";
import { loadModelSource } from "../src/node/model3d.ts";

/** Build a valid glTF 2.0 binary (.glb) containing a 2-bone skinned golem + emissive crystal + "Wave" animation clip. */
function makeSkinnedAnimatedGlb(): Uint8Array {
  // Helper: unit box geometry centered at [cx, cy, cz] with half-extents [hx, hy, hz]
  const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, joint: number) => {
    const pos: number[] = [], nrm: number[] = [], idx: number[] = [], jnt: number[] = [], wgt: number[] = [];
    const faces: [number[], number[][]][] = [
      [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
      [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
      [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
      [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
      [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
      [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
    ];
    for (const [n, cs] of faces) {
      const base = pos.length / 3;
      for (const c of cs) {
        pos.push(cx + c[0] * hx, cy + c[1] * hy, cz + c[2] * hz);
        nrm.push(n[0], n[1], n[2]);
        jnt.push(joint, 0, 0, 0);
        wgt.push(1, 0, 0, 0);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return { pos, nrm, idx, jnt, wgt };
  };

  // Armor torso (joint 0) + waving arm (joint 1) combined into primitive 0; emissive core (joint 0) in primitive 1
  const torso = box(0, 0.5, 0, 0.35, 0.45, 0.25, 0);
  const arm = box(0.55, 0.72, 0, 0.22, 0.14, 0.14, 1);
  const baseOff = torso.pos.length / 3;
  const armorPos = new Float32Array([...torso.pos, ...arm.pos]);
  const armorNrm = new Float32Array([...torso.nrm, ...arm.nrm]);
  const armorIdx = new Uint16Array([...torso.idx, ...arm.idx.map((i) => i + baseOff)]);
  const armorJnt = new Uint8Array([...torso.jnt, ...arm.jnt]);
  const armorWgt = new Float32Array([...torso.wgt, ...arm.wgt]);

  const core = box(0, 0.56, 0.28, 0.14, 0.14, 0.08, 0);
  const corePos = new Float32Array(core.pos);
  const coreNrm = new Float32Array(core.nrm);
  const coreIdx = new Uint16Array(core.idx);
  const coreJnt = new Uint8Array(core.jnt);
  const coreWgt = new Float32Array(core.wgt);

  // Two inverseBindMatrices: joint 0 at origin, joint 1 at shoulder (0.35, 0.72, 0)
  const ibm = new Float32Array([
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -0.35, -0.72, 0, 1,
  ]);
  // Animation "Wave" over [0, 0.5, 1.0]: rotates joint 1 around Z by 0 -> +60deg -> 0
  const times = new Float32Array([0, 0.5, 1.0]);
  const ang = (60 * Math.PI) / 180;
  const rots = new Float32Array([
    0, 0, 0, 1,
    0, 0, Math.sin(ang / 2), Math.cos(ang / 2),
    0, 0, 0, 1,
  ]);
  const trans = new Float32Array([
    0, 0, 0,
    0, 0.12, 0,
    0, 0, 0,
  ]);

  const chunks: Uint8Array[] = [];
  const bufferViews: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  let byteOffset = 0;
  const pushView = (arr: ArrayBufferView): number => {
    const pad = (4 - (byteOffset & 3)) & 3;
    if (pad) { chunks.push(new Uint8Array(pad)); byteOffset += pad; }
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const id = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: u8.byteLength });
    chunks.push(u8);
    byteOffset += u8.byteLength;
    return id;
  };

  const bvArmorPos = pushView(armorPos);
  const bvArmorNrm = pushView(armorNrm);
  const bvArmorIdx = pushView(armorIdx);
  const bvArmorJnt = pushView(armorJnt);
  const bvArmorWgt = pushView(armorWgt);
  const bvCorePos = pushView(corePos);
  const bvCoreNrm = pushView(coreNrm);
  const bvCoreIdx = pushView(coreIdx);
  const bvCoreJnt = pushView(coreJnt);
  const bvCoreWgt = pushView(coreWgt);
  const bvIbm = pushView(ibm);
  const bvTimes = pushView(times);
  const bvRots = pushView(rots);
  const bvTrans = pushView(trans);

  const binPad = (4 - (byteOffset & 3)) & 3;
  if (binPad) { chunks.push(new Uint8Array(binPad)); byteOffset += binPad; }
  const binBuf = new Uint8Array(byteOffset);
  let p = 0;
  for (const c of chunks) { binBuf.set(c, p); p += c.byteLength; }

  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 2] }],
    nodes: [
      { name: "RootJoint", translation: [0, 0, 0], children: [1] },
      { name: "ArmJoint", translation: [0.35, 0.72, 0] },
      { name: "GolemMesh", mesh: 0, skin: 0 },
    ],
    skins: [{ inverseBindMatrices: 10, joints: [0, 1] }],
    materials: [
      { name: "armor", pbrMetallicRoughness: { baseColorFactor: [0.35, 0.45, 0.65, 1] } },
      { name: "core", pbrMetallicRoughness: { baseColorFactor: [0.1, 0.7, 0.9, 1] }, emissiveFactor: [0.2, 0.9, 1.0] },
    ],
    meshes: [{
      primitives: [
        { attributes: { POSITION: 0, NORMAL: 1, JOINTS_0: 3, WEIGHTS_0: 4 }, indices: 2, material: 0 },
        { attributes: { POSITION: 5, NORMAL: 6, JOINTS_0: 8, WEIGHTS_0: 9 }, indices: 7, material: 1 },
      ],
    }],
    animations: [{
      name: "Wave",
      samplers: [
        { input: 11, output: 12, interpolation: "LINEAR" },
        { input: 11, output: 13, interpolation: "LINEAR" },
      ],
      channels: [
        { sampler: 0, target: { node: 1, path: "rotation" } },
        { sampler: 1, target: { node: 0, path: "translation" } },
      ],
    }],
    accessors: [
      { bufferView: bvArmorPos, componentType: 5126, count: armorPos.length / 3, type: "VEC3" },
      { bufferView: bvArmorNrm, componentType: 5126, count: armorNrm.length / 3, type: "VEC3" },
      { bufferView: bvArmorIdx, componentType: 5123, count: armorIdx.length, type: "SCALAR" },
      { bufferView: bvArmorJnt, componentType: 5121, count: armorJnt.length / 4, type: "VEC4" },
      { bufferView: bvArmorWgt, componentType: 5126, count: armorWgt.length / 4, type: "VEC4" },
      { bufferView: bvCorePos, componentType: 5126, count: corePos.length / 3, type: "VEC3" },
      { bufferView: bvCoreNrm, componentType: 5126, count: coreNrm.length / 3, type: "VEC3" },
      { bufferView: bvCoreIdx, componentType: 5123, count: coreIdx.length, type: "SCALAR" },
      { bufferView: bvCoreJnt, componentType: 5121, count: coreJnt.length / 4, type: "VEC4" },
      { bufferView: bvCoreWgt, componentType: 5126, count: coreWgt.length / 4, type: "VEC4" },
      { bufferView: bvIbm, componentType: 5126, count: 2, type: "MAT4" },
      { bufferView: bvTimes, componentType: 5126, count: 3, type: "SCALAR" },
      { bufferView: bvRots, componentType: 5126, count: 3, type: "VEC4" },
      { bufferView: bvTrans, componentType: 5126, count: 3, type: "VEC3" },
    ],
    bufferViews,
    buffers: [{ byteLength: binBuf.byteLength }],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonRaw.byteLength & 3)) & 3;
  const jsonBuf = new Uint8Array(jsonRaw.byteLength + jsonPad);
  jsonBuf.set(jsonRaw);
  jsonBuf.fill(0x20, jsonRaw.byteLength);

  const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + binBuf.byteLength;
  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonBuf.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBuf, 20);
  const binOff = 20 + jsonBuf.byteLength;
  dv.setUint32(binOff, binBuf.byteLength, true);
  dv.setUint32(binOff + 4, 0x004e4942, true);
  out.set(binBuf, binOff + 8);
  return out;
}

test("Wave 23: skinned animated .glb -> pixel art anim (_n.png + _e.png + parts), turnaround, HD-2D mesh() faces & animated splats", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-w23-"));
  try {
    const glbPath = join(dir, "golem.glb");
    writeFileSync(glbPath, makeSkinnedAnimatedGlb());

    // 1. Direct loader check: clips metadata + skinned arm moves upward at phase 0.5
    const src = loadModelSource(glbPath);
    assert.equal(src.clips.length, 1);
    assert.equal(src.clips[0].name, "Wave");
    assert.ok(Math.abs(src.clips[0].duration - 1.0) < 1e-5);
    const f0 = src.eval({ clip: "Wave", phase: 0 });
    const fHalf = src.eval({ clip: "Wave", phase: 0.5 });
    assert.ok(fHalf.max[2] > f0.max[2] + 0.15, `skinned arm should lift significantly at phase 0.5 (${f0.max[2]} -> ${fHalf.max[2]})`);

    // 2. Full DSL integration: anim + turnaround + HD-2D mesh() faces + animated sdf.splats
    const artFile = join(dir, "golem.px.js");
    writeFileSync(artFile, `
      pal({ k: "#141020", s: "#3e4b66", S: "#6c80a6", W: "#b8cce6", c: "#1888b0", C: "#40e0ff", g: "#3a5a40", G: "#5a8860" })
      ramps("ksSW", "kcCW", "kgG")
      const G = model3d.load("golem.glb")
      log("CLIPS:" + JSON.stringify(G.clips))

      anim("golem_wave", { w: 40, h: 40, frames: 4, fps: 8, pivot: "bottom" },
        model3d(G, { clip: "Wave", vote: true, outline: "self", mats: { armor: "ksSW", core: "kcCW" } })
      )

      model3d.turnaround("golem", G, { w: 32, h: 32, n: 8, vote: true, outline: "k", mats: { armor: "ksSW", core: "kcCW" } })

      scene("diorama", { w: 96, h: 72 }, (c) => {
        const cam = perspective({ w: 96, h: 72, pitch: -28, fov: 40, ppm: 24 })
        const g = model3d.faces(G, { clip: "Wave", phase: 0.5, scale: "unit", at: [0, cam.z, 0], mats: { armor: "ksSW", core: "kcCW" } })
        c.mesh(cam, g.faces, g.mats, { light: [-0.5, -0.5, 0.8] })
      })

      sprite("splat_pose", { w: 40, h: 40 },
        splats(sdf.splats("golem.glb", { clip: "Wave", phase: 0.5, scale: "unit", spacing: 0.04 }), { view: "side", ppm: 26, at: [20, 34], vote: true, outline: "self", palette: "hue" })
      )
    `);

    const p = loadProject(artFile);
    assert.ok(p.logsOut.some((l) => l.includes('"Wave"')));

    // Check anim frames differ + carry normals, emission, and 3D material parts
    const frames = p.frames("golem_wave");
    assert.equal(frames.length, 4);
    let diff = 0;
    for (let i = 0; i < frames[0].img.data.length; i++) if (frames[0].img.data[i] !== frames[2].img.data[i]) diff++;
    assert.ok(diff > 15, `animated skinned frames 0 and 2 should differ substantially, got ${diff} px`);
    assert.ok(frames[0].img.norm, "model3d should write OpenGL normal map");
    assert.ok(frames[0].img.emit && frames[0].img.emit.some((v) => v > 0), "model3d should write glTF emission map");
    assert.ok(frames[0].img.parts?.names.includes("armor") && frames[0].img.parts?.names.includes("core"), "model3d should tag 3D material part names");

    // Check turnaround created 8 directions + group
    assert.equal(p.candidates("golem").length, 8);
    const south = p.image("golem_s"), west = p.image("golem_w");
    let turnDiff = 0;
    for (let i = 0; i < south.data.length; i++) if (south.data[i] !== west.data[i]) turnDiff++;
    assert.ok(turnDiff > 20, "turnaround south and west headings should differ");

    // Check HD-2D mesh() diorama and animated splat pose render non-empty
    assert.ok(p.image("diorama").bounds(), "HD-2D mesh() diorama from model3d.faces() should draw pixels");
    assert.ok(p.image("splat_pose").bounds(), "animated sdf.splats('.glb') should draw pixels");

    // Check pxl build writes diffuse + _n.png + _e.png
    const outDir = join(dir, "out");
    writeOutputs(p, outDir, { preview: false });
    assert.ok(existsSync(join(outDir, "anims", "golem_wave.png")), "should export golem_wave.png");
    assert.ok(existsSync(join(outDir, "anims", "golem_wave_n.png")), "should export golem_wave_n.png normal map");
    assert.ok(existsSync(join(outDir, "anims", "golem_wave_e.png")), "should export golem_wave_e.png emission map");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
