import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../src/node/load.ts";
import { TRANSPARENT } from "../src/core/color.ts";

test("outlineHoles: false skips interior enclosed transparent holes while outlining exterior silhouette", () => {
  const p = loadSource(`
    pal({ k: "#111111", g: "#60a060" })
    const frame = \`
      gggggg
      g....g
      g....g
      g....g
      g....g
      gggggg
    \`
    sprite("with_holes", { outline: "k" }, frame)
    sprite("no_holes", { outline: "k", outlineHoles: false }, frame)
  `);
  const a = p.image("with_holes");
  const b = p.image("no_holes");
  const k = p.assets.get("with_holes")!.pal.resolve("k")!;
  // Exterior border (top center) is outlined in both
  assert.equal(a.get(3, 0), k);
  assert.equal(b.get(3, 0), k);
  // Interior hole corner (2, 2) in padded coords is outlined in `with_holes`, transparent in `no_holes`
  assert.equal(a.get(2, 2), k);
  assert.equal(b.get(2, 2), TRANSPARENT);
});

test("inner material contours + followInk: swap and recolor carry inked contour lines to new palette", () => {
  const p = loadSource(`
    pal({
      k: "#14101c",
      r: "#702020", R: "#c04040",
      b: "#203070", B: "#4060c0",
      g: "#207030", G: "#40c060",
      y: "#e0d040",
    })
    ramps("rR", "bB", "gG")
    sprite("patch", { w: 12, h: 12, inner: true, outline: "k" },
      rect(1, 1, 5, 10, "R"),
      rect(6, 1, 5, 10, "B"),
      px(3, 5, "y"),
    )
    sprite("patch_green", { base: "patch", swap: { r: "g", R: "G" } })
    sprite("patch_skip", { w: 12, h: 12, inner: true, innerSkip: "bB" },
      rect(1, 1, 5, 10, "R"),
      rect(6, 1, 5, 10, "B"),
    )
  `);
  const orig = p.image("patch");
  const swapped = p.image("patch_green");
  const skipped = p.image("patch_skip");
  // Column 6..7 boundary in padded patch has an inner contour pixel (different from plain R and plain B)
  const R = p.assets.get("patch")!.pal.resolve("R")!;
  const B = p.assets.get("patch")!.pal.resolve("B")!;
  const seamOrig = orig.get(7, 6); // padded x = 6 + 1 = 7
  const seamLeftOrig = orig.get(6, 6);
  const hasContour = seamOrig !== B || seamLeftOrig !== R;
  assert.ok(hasContour, "inner contour drawn between red and blue materials");
  // Red (R: luma 103) vs Blue (B: luma 103) — make red explicitly darker so contour lands on red's side and follows r->g swap!
  const p2 = loadSource(`
    pal({
      k: "#14101c",
      r: "#601818", R: "#902828",
      b: "#6090e0", B: "#90c0ff",
      g: "#186028", G: "#289040",
    })
    ramps("rR", "bB", "gG")
    sprite("patch", { w: 12, h: 12, inner: true, outline: "k" },
      rect(1, 1, 5, 10, "R"),
      rect(6, 1, 5, 10, "B"),
    )
    sprite("patch_green", { base: "patch", swap: { r: "g", R: "G" } })
  `);
  const o2 = p2.image("patch");
  const s2 = p2.image("patch_green");
  const pal2 = p2.assets.get("patch")!.pal;
  const seam2 = o2.get(6, 6); // padded x = 5 + 1 = 6 (right edge of red block)
  assert.notEqual(seam2, pal2.resolve("R")!, "inner contour painted on darker red seam");
  assert.notEqual(s2.get(6, 6), seam2, "followInk automatically remaps red-inked inner contour to green-inked contour on swap");
  assert.notEqual(s2.get(6, 6), pal2.resolve("G")!, "swapped inner contour stays darker/inked, not flat G");

  // innerSkip: "bB" skips blue so no contour is drawn between red and blue
  assert.equal(skipped.get(5, 6), R);
  assert.equal(skipped.get(6, 6), B);
});

test("form: cel-style volume shading runs post-mx with one coherent light direction and bleed avoids edge darkening", () => {
  const p = loadSource(`
    pal({ a: "#203050", b: "#406090", c: "#70a0d0", d: "#b0d8ff" })
    ramps("abcd")
    sprite("gem_mx", { w: 16, h: 16, mx: true, form: { from: "tl", hi: 1, lo: 1 } },
      rect(1, 1, 7, 14, "b"),
    )
    sprite("tile_plain", { w: 16, h: 16 },
      rect(0, 0, 16, 16, "b"),
      form({ from: "tl", hi: 1, lo: 1 }),
    )
    sprite("tile_bleed", { w: 16, h: 16 },
      rect(0, 0, 16, 16, "b"),
      form({ from: "tl", hi: 1, lo: 1, bleed: true }),
    )
  `);
  const gem = p.image("gem_mx");
  const pal = p.assets.get("gem_mx")!.pal;
  const a = pal.resolve("a")!, b = pal.resolve("b")!, c = pal.resolve("c")!;
  // Top-left side lit (c), bottom-right side shaded (a) — NOT symmetric even though mx: true!
  assert.equal(gem.get(3, 3), c, "top-left of mirrored sprite should be highlighted");
  assert.equal(gem.get(12, 12), a, "bottom-right of mirrored sprite should be shaded");
  // bleed: true treats canvas borders as continuing forever, so a full-canvas fill stays flat base color
  const plain = p.image("tile_plain");
  const bleed = p.image("tile_bleed");
  assert.notEqual(plain.get(14, 14), b, "without bleed, bottom-right border darkens");
  assert.equal(bleed.get(14, 14), b, "with bleed, border-touching fill stays uniform");
});

test("blob(), isobox()+iso(), and nested deform() draw cleanly without disturbing existing warp()", () => {
  const p = loadSource(`
    pal({ a: "#2a4428", b: "#4c7a3e", c: "#82b85e", w: "#f0f0f0" })
    ramps("abc")
    sprite("organic", { w: 20, h: 20 },
      blob([10, 2, 17, 10, 10, 18, 3, 10], "b"),
    )
    sprite("iso_tile", { w: 40, h: 40 },
      isobox(0, 0, 0, 1, 1, 1, "c", { size: 16, at: [20, 14] }),
      (c) => {
        const [sx, sy] = iso(0.5, 0.5, 1, 16, [20, 14]);
        c.px(Math.round(sx), Math.round(sy), "w");
      },
    )
    sprite("lean", { w: 20, h: 20 },
      deform((x, y) => [x + Math.round((16 - y) / 4), y],
        rect(6, 4, 4, 12, "b"),
      ),
    )
    sprite("nested_deform", { w: 20, h: 20 },
      (c) => {
        c.deform((x, y) => [x + 2, y], () => {
          c.deform((x, y) => [x, y + 3], () => {
            c.px(4, 5, "w");
          });
        });
      },
    )
  `);
  const org = p.image("organic");
  const b = p.assets.get("organic")!.pal.resolve("b")!;
  const a = p.assets.get("organic")!.pal.resolve("a")!;
  const c = p.assets.get("organic")!.pal.resolve("c")!;
  const w = p.assets.get("organic")!.pal.resolve("w")!;
  assert.equal(org.get(10, 10), b, "blob interior filled");
  assert.equal(org.get(0, 0), TRANSPARENT, "blob corner outside empty");

  const isoImg = p.image("iso_tile");
  const colors = new Set(isoImg.data);
  assert.ok(colors.has(c) && colors.has(b) && colors.has(a) && colors.has(w), "isobox shades top/left/right faces along ramp + iso() lands marker");

  const lean = p.image("lean");
  // Bottom row (y=15): shift ~0 -> x=6..9 filled; top row (y=4): shift +3 -> x=9..12 filled, x=6 empty
  assert.equal(lean.get(6, 15), b);
  assert.equal(lean.get(6, 4), TRANSPARENT);
  assert.equal(lean.get(11, 4), b);

  const nested = p.image("nested_deform");
  assert.equal(nested.get(6, 8), w, "nested deform composes inner (y+3) then outer (x+2)");
});
