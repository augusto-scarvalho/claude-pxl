import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { spriteFramesTres } from "../src/core/godot.ts";
import { loadSource } from "../src/node/load.ts";
import { writeOutputs } from "../src/node/output.ts";
import { serve } from "../src/node/server.ts";

describe("Godot 4 SpriteFrames (.tres) export and serve --host (Wave 18)", () => {
  it("exports Godot 4 SpriteFrames .tres for anim strips, sheets, pingpong/reverse, loop:false, normal maps, and _preview/.gdignore", () => {
    const src = `
      pal({ k: "#111122", a: "#5577cc", b: "#99ccff", y: "#ffdd55" })
      sprite("gem", { w: 8, h: 8 }, rect(1, 1, 6, 6, "b"), bump("dome"))
      anim("walk", { w: 8, h: 8, frames: 3, ms: [100, 200, 100], dir: "pingpong" }, (c, fi) => {
        c.rect(1 + fi, 1, 4, 6, "a")
      }, bump("dome"))
      anim("slash", { w: 8, h: 8, frames: 2, fps: 10, loop: false }, (c, fi) => {
        c.rect(fi * 2, 2, 5, 4, "y")
      })
      sheet("hero", ["gem", "walk", "slash"], { pad: 1 })
    `;
    const dir = mkdtempSync(join(tmpdir(), "pxl-godot-"));
    try {
      const p = loadSource(src);
      const r = writeOutputs(p, dir, { godot: true });
      assert.deepEqual(r.errors, []);
      assert.ok(existsSync(join(dir, "_preview", ".gdignore")), "expected _preview/.gdignore");
      assert.ok(existsSync(join(dir, "anims", "walk.tres")), "expected anims/walk.tres");
      assert.ok(existsSync(join(dir, "anims", "slash.tres")), "expected anims/slash.tres");
      assert.ok(existsSync(join(dir, "hero.tres")), "expected hero.tres");

      // Anim with normal map + pingpong -> CanvasTexture + 4 expanded frames (0,1,2,1)
      const walkTres = readFileSync(join(dir, "anims", "walk.tres"), "utf8");
      assert.match(walkTres, /\[gd_resource type="SpriteFrames" load_steps=7 format=3\]/);
      assert.match(walkTres, /path="walk\.png" id="1"/);
      assert.match(walkTres, /path="walk_n\.png" id="2"/);
      assert.match(walkTres, /type="CanvasTexture" id="canvas_tex"/);
      assert.match(walkTres, /texture_filter = 1/);
      assert.match(walkTres, /"name": &"walk"/);
      assert.match(walkTres, /"loop": true/);
      assert.match(walkTres, /"speed": 10/);
      // Pingpong on 3 frames expands to f0, f1, f2, f1 with durations 1, 2, 1, 2
      assert.equal((walkTres.match(/"texture": SubResource\("f\d+"\)/g) ?? []).length, 4);
      assert.match(walkTres, /"duration": 2/);

      // One-shot anim (loop: false -> repeat: "1") without normal map -> direct ExtResource("1")
      const slashTres = readFileSync(join(dir, "anims", "slash.tres"), "utf8");
      assert.doesNotMatch(slashTres, /CanvasTexture/);
      assert.match(slashTres, /atlas = ExtResource\("1"\)/);
      assert.match(slashTres, /"loop": false/);

      // Sheet combines still sprite + pingpong anim + one-shot anim + normal map CanvasTexture
      const heroTres = readFileSync(join(dir, "hero.tres"), "utf8");
      assert.match(heroTres, /path="hero\.png" id="1"/);
      assert.match(heroTres, /path="hero_n\.png" id="2"/);
      assert.match(heroTres, /"name": &"gem"/);
      assert.match(heroTres, /"name": &"walk"/);
      assert.match(heroTres, /"name": &"slash"/);

      // Works directly on grid and array sheet JSON formats too
      const gridJson = JSON.stringify({
        grid: { cols: 2, rows: 1, cell: { w: 16, h: 16 }, pad: 1, extrude: 0 },
        animations: [{ name: "idle", from: 0, to: 1, direction: "reverse", durations: [120, 240] }],
        meta: { image: "grid.png" },
      });
      const gridTres = spriteFramesTres(gridJson);
      assert.match(gridTres, /region = Rect2\(17, 0, 16, 16\)/);
      assert.match(gridTres, /"name": &"idle"/);
      const texOrder = [...gridTres.matchAll(/"texture": SubResource\("(f\d+)"\)/g)].map((m) => m[1]);
      assert.deepEqual(texOrder, ["f1", "f0"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports serve({ host }) option cleanly", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pxl-host-"));
    const artFile = join(dir, "mini.px.js");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(artFile, `pal({ a: "#44aa88" }); sprite("dot", { w: 4, h: 4 }, rect(0, 0, 4, 4, "a"))`);
    const s = await serve(artFile, { port: 0, host: "127.0.0.1", out: false, log: () => {} });
    try {
      assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
      const res = await fetch(`${s.url}api/state`);
      assert.equal(res.status, 200);
      const st = (await res.json()) as { assets: { name: string }[] };
      assert.equal(st.assets[0]?.name, "dot");
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
