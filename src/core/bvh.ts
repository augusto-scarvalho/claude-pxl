// Pure-TS Biovision Hierarchy (.bvh) and lightweight skeleton JSON -> rig3d Pose[] retargeter.
// Converts standard Y-up humanoid BVH motion clips (Hips, Spine/Chest, Head, Left/Right Arm/Hand,
// Left/Right UpLeg/Leg/Foot) or external mocap JSON trajectories into grounded rig3d poses with
// separated root horizontal path (zero foot-skating).
import { PxError } from "./errors.ts";
import { type Body, type Pose, bodyOf } from "./rig3d.ts";
import type { V3 } from "./sdf.ts";

export interface BvhJoint {
  name: string;
  parent: number;
  offset: V3;
  channels: string[];
  channelOffset: number;
  endSite?: V3;
}

export interface BvhClip {
  joints: BvhJoint[];
  frames: number;
  frameTime: number;
  fps: number;
  data: Float64Array[];
}

export interface SkeletonJsonFrame {
  hips?: V3;
  pelvis?: V3;
  chest?: V3;
  head?: V3;
  handL?: V3;
  handR?: V3;
  footL?: V3;
  footR?: V3;
  shift?: [number, number];
}

export interface SkeletonJsonClip {
  fps?: number;
  up?: "y" | "z";
  frames: SkeletonJsonFrame[];
}

export interface BvhRetargetOpts {
  /** Target rig3d body spec (default standard 34 px body). */
  body?: Partial<Body> & { h?: number; heads?: number };
  /** Target frame count to resample into (default all source frames, capped at 120 unless specified). */
  frames?: number;
  /** Source frame range [start, end) (default full clip). */
  range?: [number, number];
  /** Override source up-axis ("y" default for BVH, "z" optional). */
  up?: "y" | "z";
  /** Pin lowest stance foot to z = 0 (default true). */
  ground?: boolean;
  /** Keep horizontal root translation in pose.shift (default false = in-place with root returned separately). */
  keepRoot?: boolean;
}

export interface RetargetedMove {
  frames: number;
  fps: number;
  ms: number;
  poses: Pose[];
  /** Extracted horizontal root trajectory `[forward, right]` in px per frame. */
  root: [number, number][];
  /** Ready-to-use `rig3d` move pose callback `(fi) => Pose`. */
  pose: (fi: number) => Pose;
}

/** Parse a Biovision Hierarchy (.bvh) text file into joint tree + motion frame vectors. */
export function parseBvh(text: string): BvhClip {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  let i = 0;
  if (!lines.length || !/^HIERARCHY\b/i.test(lines[i])) throw new PxError("bvh: missing HIERARCHY header");
  i++;

  const joints: BvhJoint[] = [];
  const stack: number[] = [];
  let inEndSite = false;
  let totalChannels = 0;

  while (i < lines.length && !/^MOTION\b/i.test(lines[i])) {
    const line = lines[i++];
    const toks = line.split(/\s+/);
    const kw = toks[0].toUpperCase();
    if (kw === "ROOT" || kw === "JOINT") {
      const parent = stack.length ? stack[stack.length - 1] : -1;
      const idx = joints.length;
      joints.push({ name: toks.slice(1).join(" ") || `joint_${idx}`, parent, offset: [0, 0, 0], channels: [], channelOffset: totalChannels });
      stack.push(idx);
      inEndSite = false;
    } else if (kw === "END" && toks[1]?.toUpperCase() === "SITE") {
      inEndSite = true;
    } else if (kw === "OFFSET" && toks.length >= 4) {
      const off: V3 = [Number(toks[1]) || 0, Number(toks[2]) || 0, Number(toks[3]) || 0];
      if (stack.length) {
        const cur = joints[stack[stack.length - 1]];
        if (inEndSite) cur.endSite = off;
        else cur.offset = off;
      }
    } else if (kw === "CHANNELS" && toks.length >= 2) {
      const cnt = parseInt(toks[1], 10);
      const chs = toks.slice(2, 2 + cnt);
      if (stack.length) {
        const cur = joints[stack[stack.length - 1]];
        cur.channels = chs;
        cur.channelOffset = totalChannels;
      }
      totalChannels += chs.length;
    } else if (kw === "}") {
      if (inEndSite) inEndSite = false;
      else stack.pop();
    }
  }

  if (!joints.length) throw new PxError("bvh: no joints found in HIERARCHY");
  if (i >= lines.length || !/^MOTION\b/i.test(lines[i])) throw new PxError("bvh: missing MOTION section");
  i++;

  let frameCount = 0;
  let frameTime = 1 / 30;
  while (i < lines.length) {
    const line = lines[i];
    if (/^Frames:/i.test(line)) { frameCount = parseInt(line.split(":")[1].trim(), 10) || 0; i++; }
    else if (/^Frame\s+Time:/i.test(line)) { frameTime = parseFloat(line.split(":")[1].trim()) || (1 / 30); i++; }
    else break;
  }

  const data: Float64Array[] = [];
  for (; i < lines.length && (frameCount === 0 || data.length < frameCount); i++) {
    const nums = lines[i].split(/\s+/).map(Number);
    if (nums.length < totalChannels || nums.some((n) => !Number.isFinite(n))) continue;
    data.push(Float64Array.from(nums.slice(0, totalChannels)));
  }
  if (!data.length) throw new PxError("bvh: no valid motion frames found");

  return {
    joints,
    frames: data.length,
    frameTime,
    fps: Math.max(1, Math.round(1 / Math.max(1e-4, frameTime))),
    data,
  };
}

// 3x3 rotation matrix helpers (row-major 9 floats)
type M3 = [number, number, number, number, number, number, number, number, number];
const m3Id = (): M3 => [1, 0, 0, 0, 1, 0, 0, 0, 1];
function m3Mul(a: M3, b: M3): M3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}
function m3Rot(axis: "x" | "y" | "z", deg: number): M3 {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  if (axis === "x") return [1, 0, 0, 0, c, -s, 0, s, c];
  if (axis === "y") return [c, 0, s, 0, 1, 0, -s, 0, c];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}
const m3Vec = (m: M3, v: V3): V3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

/** Evaluate world-space joint positions for one frame of a parsed BvhClip. */
export function evalBvhFrame(clip: BvhClip, frameIdx: number, up: "y" | "z" = "y"): V3[] {
  const row = clip.data[Math.max(0, Math.min(clip.data.length - 1, frameIdx))];
  const worldPos: V3[] = new Array(clip.joints.length);
  const worldRot: M3[] = new Array(clip.joints.length);

  for (let j = 0; j < clip.joints.length; j++) {
    const jt = clip.joints[j];
    let tx = jt.offset[0], ty = jt.offset[1], tz = jt.offset[2];
    let rot = m3Id();
    for (let c = 0; c < jt.channels.length; c++) {
      const ch = jt.channels[c].toLowerCase();
      const val = row[jt.channelOffset + c] ?? 0;
      if (ch === "xposition") tx += val;
      else if (ch === "yposition") ty += val;
      else if (ch === "zposition") tz += val;
      else if (ch === "xrotation") rot = m3Mul(rot, m3Rot("x", val));
      else if (ch === "yrotation") rot = m3Mul(rot, m3Rot("y", val));
      else if (ch === "zrotation") rot = m3Mul(rot, m3Rot("z", val));
    }
    if (jt.parent < 0) {
      worldPos[j] = [tx, ty, tz];
      worldRot[j] = rot;
    } else {
      const pPos = worldPos[jt.parent];
      const pRot = worldRot[jt.parent];
      const off = m3Vec(pRot, [tx, ty, tz]);
      worldPos[j] = [pPos[0] + off[0], pPos[1] + off[1], pPos[2] + off[2]];
      worldRot[j] = m3Mul(pRot, rot);
    }
  }
  if (up === "y") {
    // Convert standard BVH Y-up (+Z forward, +X left/right) -> pxl Z-up (+Y forward, +X right, +Z up)
    return worldPos.map(([x, y, z]) => [x, z, y]);
  }
  return worldPos;
}

function findJoint(joints: BvhJoint[], patterns: RegExp[]): number {
  for (const re of patterns) {
    const idx = joints.findIndex((j) => re.test(j.name));
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * Retarget a parsed BVH clip (or skeleton JSON `{ fps, frames }`) into grounded `rig3d` `Pose[]` keyframes.
 * Returns `{ frames, fps, ms, poses, root, pose(fi) }` ready to pass straight into `rig3d({ moves })`.
 */
export function bvhToPoses(source: BvhClip | SkeletonJsonClip, opts: BvhRetargetOpts = {}): RetargetedMove {
  const B = bodyOf((opts.body ?? {}) as Record<string, unknown>);
  const ground = opts.ground !== false;
  const keepRoot = !!opts.keepRoot;

  let rawFrames: { hips: V3; chest: V3; head: V3; shL: V3; shR: V3; handL: V3; handR: V3; footL: V3; footR: V3 }[] = [];
  let srcFps = 12;

  if ("joints" in source) {
    const up = opts.up ?? "y";
    srcFps = source.fps;
    const J = source.joints;
    const iHips = Math.max(0, findJoint(J, [/^hips?$/i, /pelvis/i, /root/i]));
    const iChest = findJoint(J, [/chest/i, /spine2/i, /spine1/i, /spine/i, /torso/i]);
    const iHead = findJoint(J, [/^head$/i, /neck/i]);
    const iShL = findJoint(J, [/left.*(shoulder|upperarm|arm)/i, /l_?(shoulder|arm|uparm)/i]);
    const iShR = findJoint(J, [/right.*(shoulder|upperarm|arm)/i, /r_?(shoulder|arm|uparm)/i]);
    const iHandL = findJoint(J, [/left.*(hand|wrist)/i, /l_?(hand|wrist)/i, /left.*forearm/i]);
    const iHandR = findJoint(J, [/right.*(hand|wrist)/i, /r_?(hand|wrist)/i, /right.*forearm/i]);
    const iFootL = findJoint(J, [/left.*(foot|ankle|toe)/i, /l_?(foot|ankle)/i, /left.*leg/i]);
    const iFootR = findJoint(J, [/right.*(foot|ankle|toe)/i, /r_?(foot|ankle)/i, /right.*leg/i]);

    const [r0, r1] = opts.range ?? [0, source.frames];
    const lo = Math.max(0, Math.min(source.frames - 1, Math.floor(r0)));
    const hi = Math.max(lo + 1, Math.min(source.frames, Math.ceil(r1)));
    const span = hi - lo;
    const targetN = opts.frames ? Math.max(1, Math.round(opts.frames)) : Math.min(span, 120);

    for (let k = 0; k < targetN; k++) {
      const fi = lo + Math.min(span - 1, Math.floor((k * span) / targetN));
      const P = evalBvhFrame(source, fi, up);
      const hips = P[iHips];
      const chest = iChest >= 0 ? P[iChest] : [hips[0], hips[1], hips[2] + 0.5] as V3;
      const head = iHead >= 0 ? P[iHead] : [chest[0], chest[1], chest[2] + 0.25] as V3;
      const shL = iShL >= 0 ? P[iShL] : [chest[0] - 0.2, chest[1], chest[2]] as V3;
      const shR = iShR >= 0 ? P[iShR] : [chest[0] + 0.2, chest[1], chest[2]] as V3;
      const handL = iHandL >= 0 ? P[iHandL] : [shL[0], shL[1], shL[2] - 0.5] as V3;
      const handR = iHandR >= 0 ? P[iHandR] : [shR[0], shR[1], shR[2] - 0.5] as V3;
      const footL = iFootL >= 0 ? P[iFootL] : [hips[0] - 0.12, hips[1], hips[2] - 0.8] as V3;
      const footR = iFootR >= 0 ? P[iFootR] : [hips[0] + 0.12, hips[1], hips[2] - 0.8] as V3;
      rawFrames.push({ hips, chest, head, shL, shR, handL, handR, footL, footR });
    }
  } else {
    const up = opts.up ?? source.up ?? "z";
    srcFps = source.fps ?? 12;
    const conv = (v: V3 | undefined, fb: V3): V3 => {
      if (!v) return fb;
      return up === "y" ? [v[0], v[2], v[1]] : [v[0], v[1], v[2]];
    };
    const [r0, r1] = opts.range ?? [0, source.frames.length];
    const lo = Math.max(0, Math.min(source.frames.length - 1, Math.floor(r0)));
    const hi = Math.max(lo + 1, Math.min(source.frames.length, Math.ceil(r1)));
    const span = hi - lo;
    const targetN = opts.frames ? Math.max(1, Math.round(opts.frames)) : span;
    for (let k = 0; k < targetN; k++) {
      const src = source.frames[lo + Math.min(span - 1, Math.floor((k * span) / targetN))];
      const hips = conv(src.hips ?? src.pelvis, [0, 0, 1]);
      const chest = conv(src.chest, [hips[0], hips[1], hips[2] + 0.5]);
      const head = conv(src.head, [chest[0], chest[1], chest[2] + 0.25]);
      const shL: V3 = [chest[0] - 0.2, chest[1], chest[2]];
      const shR: V3 = [chest[0] + 0.2, chest[1], chest[2]];
      const handL = conv(src.handL, [shL[0], shL[1], shL[2] - 0.4]);
      const handR = conv(src.handR, [shR[0], shR[1], shR[2] - 0.4]);
      const footL = conv(src.footL, [hips[0] - 0.12, hips[1], 0]);
      const footR = conv(src.footR, [hips[0] + 0.12, hips[1], 0]);
      rawFrames.push({ hips, chest, head, shL, shR, handL, handR, footL, footR });
    }
  }

  if (!rawFrames.length) throw new PxError("bvh: clip has no frames to retarget");

  // Compute scale factor from source hip height -> target Body hip height
  const f0 = rawFrames[0];
  const minFootZ0 = Math.min(f0.footL[2], f0.footR[2]);
  const srcHipH = Math.max(1e-4, f0.hips[2] - minFootZ0);
  const scale = B.hip / srcHipH;
  const originX = f0.hips[0], originY = f0.hips[1];

  const poses: Pose[] = [];
  const root: [number, number][] = [];

  for (const fr of rawFrames) {
    const rootFwd = (fr.hips[1] - originY) * scale;
    const rootRight = (fr.hips[0] - originX) * scale;
    root.push([+rootFwd.toFixed(2), +rootRight.toFixed(2)]);

    const floorZ = ground ? Math.min(fr.footL[2], fr.footR[2]) : minFootZ0;
    const hipH = (fr.hips[2] - floorZ) * scale;
    const down = Math.max(-4, Math.min(B.hip * 0.65, B.hip - hipH));

    // Spine lean & tilt in degrees
    const spX = (fr.chest[0] - fr.hips[0]) * scale;
    const spY = (fr.chest[1] - fr.hips[1]) * scale;
    const spZ = Math.max(0.5, (fr.chest[2] - fr.hips[2]) * scale);
    const lean = Math.max(-45, Math.min(55, (Math.atan2(spY, spZ) * 180) / Math.PI));
    const tilt = Math.max(-35, Math.min(35, (Math.atan2(spX, spZ) * 180) / Math.PI));

    // Shoulder twist yaw (degrees) from shoulder line
    const shDx = fr.shR[0] - fr.shL[0], shDy = fr.shR[1] - fr.shL[1];
    const twist = Math.hypot(shDx, shDy) > 1e-4
      ? Math.max(-75, Math.min(75, (-Math.atan2(shDy, shDx) * 180) / Math.PI))
      : 0;

    // Local feet relative to pelvis [forward, right] and grounded lift >= 0
    const flFwd = (fr.footL[1] - fr.hips[1]) * scale;
    const flRt = (fr.footL[0] - fr.hips[0]) * scale;
    const frFwd = (fr.footR[1] - fr.hips[1]) * scale;
    const frRt = (fr.footR[0] - fr.hips[0]) * scale;
    const liftL = Math.max(0, (fr.footL[2] - floorZ) * scale);
    const liftR = Math.max(0, (fr.footR[2] - floorZ) * scale);

    // Local hands relative to shoulders [forward, right, up], clamped safely within arm reach
    const maxArm = (B.upper + B.fore) * 0.96;
    const clampHand = (h: V3, sh: V3): [number, number, number] => {
      let fw = (h[1] - sh[1]) * scale;
      let rt = (h[0] - sh[0]) * scale;
      let up = (h[2] - sh[2]) * scale;
      const d = Math.hypot(fw, rt, up);
      if (d > maxArm) { const k = maxArm / d; fw *= k; rt *= k; up *= k; }
      return [+fw.toFixed(2), +rt.toFixed(2), +up.toFixed(2)];
    };

    const pose: Pose = {
      feet: [[+flFwd.toFixed(2), +flRt.toFixed(2)], [+frFwd.toFixed(2), +frRt.toFixed(2)]],
      lift: [+liftL.toFixed(2), +liftR.toFixed(2)],
      down: +down.toFixed(2),
      lean: +lean.toFixed(1),
      tilt: +tilt.toFixed(1),
      twist: +twist.toFixed(1),
      hands: [clampHand(fr.handL, fr.shL), clampHand(fr.handR, fr.shR)],
      ...(keepRoot ? { shift: [+rootFwd.toFixed(2), +rootRight.toFixed(2)] } : {}),
    };
    poses.push(pose);
  }

  const ms = Math.max(30, Math.round(1000 / Math.max(1, srcFps)));
  return {
    frames: poses.length,
    fps: srcFps,
    ms,
    poses,
    root,
    pose: (fi: number) => poses[((Math.floor(fi) % poses.length) + poses.length) % poses.length],
  };
}
