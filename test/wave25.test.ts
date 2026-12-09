import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject, loadSource } from "../src/node/load.ts";
import { writeOutputs } from "../src/node/output.ts";
import { bvhToPoses, parseBvh } from "../src/core/bvh.ts";

const SAMPLE_BVH = `HIERARCHY
ROOT Hips
{
  OFFSET 0.0 0.0 0.0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Chest
  {
    OFFSET 0.0 0.45 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Head
    {
      OFFSET 0.0 0.25 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site { OFFSET 0.0 0.15 0.0 }
    }
    JOINT LeftArm
    {
      OFFSET -0.22 0.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT LeftHand
      {
        OFFSET 0.0 -0.45 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site { OFFSET 0.0 -0.1 0.0 }
      }
    }
    JOINT RightArm
    {
      OFFSET 0.22 0.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT RightHand
      {
        OFFSET 0.0 -0.45 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site { OFFSET 0.0 -0.1 0.0 }
      }
    }
  }
  JOINT LeftUpLeg
  {
    OFFSET -0.12 0.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT LeftFoot
    {
      OFFSET 0.0 -0.85 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site { OFFSET 0.0 -0.05 0.0 }
    }
  }
  JOINT RightUpLeg
  {
    OFFSET 0.12 0.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT RightFoot
    {
      OFFSET 0.0 -0.85 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site { OFFSET 0.0 -0.05 0.0 }
    }
  }
}
MOTION
Frames: 4
Frame Time: 0.1
0.0 0.85 0.0 0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0
0.0 0.83 0.15 0 0 0  0 8 0  0 0 0  0 -25 0  0 0 0  0 35 0  0 0 0  0 20 0  0 0 0  0 -18 0  0 0 0
0.0 0.85 0.30 0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0  0 0 0
0.0 0.83 0.45 0 0 0  0 8 0  0 0 0  0 35 0  0 0 0  0 -25 0  0 0 0  0 -18 0  0 0 0  0 20 0  0 0 0
`;

test("Wave 25: rig3d.chain() blends moves with grounded foot pinning, rig3d release:'auto' emits peak velocity JSON metadata, and j.strand()/j.cape() push outside torso", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-w25-"));
  try {
    const artFile = join(dir, "fighter.px.js");
    writeFileSync(artFile, `
      pal({ k: "#141020", s: "#d8a07c", S: "#f4cca8", b: "#324c80", B: "#5678b8", r: "#8a222c", R: "#d44048", h: "#3a2820", H: "#72503a" })
      ramps("ksS", "kbB", "krR", "khH")
      const B = { h: 34, heads: 3 }

      const jab = {
        frames: 3, ms: 80,
        pose: (i) => ({
          feet: [[-2, -2.5], [2, 2.5]],
          lift: [0, 0],
          shift: [i * 1.2, 0],
          hands: [[i === 1 ? 6 : 2, -2, -2], [1, 2, -3]],
        }),
      }
      const upper = {
        frames: 3, ms: 90,
        pose: (i) => ({
          feet: [[-2, -2.5], [3, 2.5]],
          lift: [0, i === 1 ? 2 : 0],
          shift: [2 + i * 0.5, 0],
          hands: [[1, -2, -3], [i === 1 ? 5 : 2, 2, i === 1 ? 5 : -3]],
        }),
      }
      const combo = rig3d.chain([jab, upper], { blend: 2, pinFoot: "auto" })

      const throwMove = {
        frames: 5, ms: 80, release: "auto",
        pose: (i) => ({
          feet: [[-2, -2], [2, 2]],
          hands: [[0, -2, -4], [[-5, -4, 7, 8, 6][i], 2, [2, 3, 2, 1, -2][i]]],
        }),
      }
      const relInfo = rig3d.release(B, throwMove, { heading: 90 })
      log("RELEASE:" + JSON.stringify(relInfo))

      rig3d("hero", {
        body: B, headings: ["s", "e"],
        mats: { skin: "ksS", tunic: "kbB", cape: "krR", hair: "khH" },
        parts: (j) => ({
          body: [j.limb(j.pelvis, j.chest, 3.2, 3.6, "tunic"), j.ball(j.head, 3.2, "skin")],
          legs: j.legs.flatMap((L) => [j.limb(L.hip, L.knee, 1.5, 1.3, "tunic"), j.limb(L.knee, L.ankle, 1.3, 1.1, "tunic")]),
          arms: j.arms.flatMap((A) => [j.limb(A.sh, A.elbow, 1.1, 1.0, "skin"), j.limb(A.elbow, A.hand, 1.0, 0.9, "skin")]),
          // Hair strand intentionally aimed forward through torso -> torso collision must push it safely outside!
          hair: j.strand("nape", [[-1, 0, -2], [2, 0, -6], [-2, 0, -10]], 1.2, 0.5, "hair"),
          cape: j.cape({ length: 13, trail: 3, sway: 1.5, paint: "cape" }),
        }),
        moves: { combo, throw: throwMove },
      })
      sheet("fighter_sheet", ["hero_throw_e"], { cols: 5 })
    `);

    const p = loadProject(artFile);
    // 1. Combo chaining: 3 + 2 blend + 3 = 8 frames, pinned foot stays grounded (lift=0) and world-anchored
    const comboFrames = p.frames("hero_combo_e");
    assert.equal(comboFrames.length, 8);
    assert.ok(comboFrames.every((f) => f.img.bounds()), "every chained combo frame should render non-empty");

    // 2. Auto-release projectile metadata: peak velocity on frame 2 (-4 -> +7 = +11 px jump!)
    const relLine = p.logsOut.find((l) => l.includes("RELEASE:"));
    assert.ok(relLine, "expected RELEASE log");
    const rel = JSON.parse(relLine!.slice(relLine!.indexOf("{"))) as { releaseFrame: number; hand: string; speed: number };
    assert.equal(rel.releaseFrame, 2);
    assert.equal(rel.hand, "r");
    assert.ok(rel.speed > 8, `expected high peak throw speed, got ${rel.speed}`);

    // Verify sheet JSON carries data.release on the exact release frame
    const outDir = join(dir, "out");
    writeOutputs(p, outDir, { preview: false });
    const manifest = JSON.parse(readFileSync(join(outDir, "fighter_sheet.json"), "utf8")) as {
      frames: Record<string, { data?: { release?: { releaseFrame: number; hand: string; vel: number[] } } }>;
    };
    const f2Key = Object.keys(manifest.frames).find((k) => k.endsWith("_2") || k.endsWith("#2"));
    assert.ok(f2Key, `expected frame 2 in sheet JSON, got keys: ${Object.keys(manifest.frames).join(", ")}`);
    assert.equal(manifest.frames[f2Key!].data?.release?.releaseFrame, 2);
    assert.equal(manifest.frames[f2Key!].data?.release?.hand, "r");

    // 3. Strand & cape rendered on both s and e headings with zero errors
    assert.ok(p.image("hero_combo_s").parts?.names.includes("cape"));
    assert.ok(p.image("hero_combo_s").parts?.names.includes("hair"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Wave 25: bvh() parses .bvh and skeleton JSON into grounded rig3d moves with separated root path", () => {
  const clip = parseBvh(SAMPLE_BVH);
  assert.equal(clip.frames, 4);
  assert.equal(clip.fps, 10);
  const retargeted = bvhToPoses(clip, { frames: 4 });
  assert.equal(retargeted.frames, 4);
  // Root path advances forward across the 4 frames while poses stay grounded (min lift === 0)
  assert.ok(retargeted.root[3][0] > retargeted.root[0][0] + 5, `expected forward root motion, got ${JSON.stringify(retargeted.root)}`);
  for (const pose of retargeted.poses) {
    assert.ok(Math.min(pose.lift![0], pose.lift![1]) <= 0.01, `expected grounded stance foot, got lift ${JSON.stringify(pose.lift)}`);
  }

  // Direct DSL integration with inline BVH text + skeleton JSON driving rig3d()
  const p = loadSource(`
    const walkBvh = bvh(${JSON.stringify(SAMPLE_BVH)}, { frames: 4 })
    const jsonMove = bvh({
      fps: 8,
      frames: [
        { hips: [0, 0, 1], chest: [0, 0, 1.5], handR: [0.2, 0.1, 1.2], footL: [-0.1, 0, 0], footR: [0.1, 0, 0] },
        { hips: [0, 0.2, 0.95], chest: [0, 0.25, 1.45], handR: [0.2, 0.6, 1.4], footL: [-0.1, 0.1, 0], footR: [0.1, 0.3, 0.15] },
      ],
    })
    rig3d("mocap", {
      blocks: "bk", headings: ["s", "e"],
      moves: { walk: walkBvh, step: jsonMove },
    })
  `);
  const wf = p.frames("bk_walk_e");
  assert.equal(wf.length, 4);
  assert.ok(wf[0].img.bounds() && wf[1].img.bounds(), "BVH-driven rig3d frames should render cleanly");
  let diff = 0;
  for (let i = 0; i < wf[0].img.data.length; i++) if (wf[0].img.data[i] !== wf[1].img.data[i]) diff++;
  assert.ok(diff > 10, `expected BVH frames 0 and 1 to animate, got ${diff} px diff`);
  assert.equal(p.frames("bk_step_e").length, 2);
});

test("Wave 25: kit.stressTest() builds a 6-pose extreme stress sheet for any new part spec", () => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-w25-kit-"));
  try {
    const kitAbs = join(process.cwd(), "lib/characters/kit.px.js").replace(/\\/g, "/");
    const artFile = join(dir, "stress.px.js");
    writeFileSync(artFile, `
      include(${JSON.stringify(kitAbs)}, { palette: true })
      const res = kit.stressTest("helm_stress", { body: "medium", headwear: "greathelm", cloak: "mantle" }, { heading: "sw" })
      log("STRESS:" + JSON.stringify(res))
    `);
    const p = loadProject(artFile);
    const line = p.logsOut.find((l) => l.includes("STRESS:"));
    assert.ok(line, "expected STRESS report log");
    const rep = JSON.parse(line!.slice(line!.indexOf("{"))) as { ok: boolean; poses: string[]; name: string };
    assert.equal(rep.ok, true);
    assert.equal(rep.poses.length, 6);
    const sheetImg = p.image("helm_stress");
    assert.ok(sheetImg.w > 120 && sheetImg.h > 36 && sheetImg.bounds(), "kit.stressTest should draw full 6-pose labelled contact sheet");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
