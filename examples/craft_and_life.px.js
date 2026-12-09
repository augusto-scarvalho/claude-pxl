// 2D craft & living atmosphere showcase:
// Demonstrates form (post-mx cel shading), inner material contours + followInk swaps, outlineHoles: false,
// blob(), scoped deform(), isobox() + iso(), timeOfDay(), critters(), and groundMarks().
pal({
  k: "#161224",
  // Stone & iron
  s: "#3b3850", S: "#646182", t: "#9592b5", T: "#c9c7e2",
  i: "#2c2a3a", I: "#525068", m: "#82809c",
  // Ruby / Emerald / Sapphire / Gold
  r: "#6e1c30", R: "#b82d46", q: "#eb5c68", Q: "#ffaba6",
  g: "#1c5a38", G: "#2e9654", e: "#63cc72", E: "#b4f2a8",
  b: "#1d356e", B: "#3361b5", u: "#5ea3eb", U: "#b0e0ff",
  o: "#78481c", O: "#c48428", y: "#f0c848", Y: "#fff2a8",
  w: "#f4f6fc",
})
ramps("ksStT", "kiIm", "krRqQ", "kgGeE", "kbBuU", "koOyY")

// 1. Mirrored ruby crest with post-mx form shading + inner material contour + followInk swap to emerald
sprite("crest_ruby", { w: 28, h: 32, mx: true, form: { shape: "dome", from: "tl", hi: 1, lo: 1 }, inner: true, outline: "k" },
  blob([14, 3, 4, 6, 4, 18, 14, 29, 14, 29], "O"),
  blob([14, 6, 7, 8, 7, 17, 14, 25, 14, 25], "R"),
  rect(11, 12, 3, 5, "B"),
)
sprite("crest_emerald", { base: "crest_ruby", swap: { r: "g", R: "G", q: "e", Q: "E" } })

// 2. Wrought-iron window grate keeping interior holes open (outlineHoles: false)
sprite("grate_clean", { w: 24, h: 24, outline: "k", outlineHoles: false }, (c) => {
  c.rect(2, 2, 20, 20, "I")
  c.rect(5, 5, 5, 5, "_")
  c.rect(14, 5, 5, 5, "_")
  c.rect(5, 14, 5, 5, "_")
  c.rect(14, 14, 5, 5, "_")
  c.form({ shape: "bevel", from: "tl", hi: 1, lo: 1, w: 2 })
})

// 3. Organic blob slime leaning via nestable scoped deform()
const slimeBody = (c) => {
  c.blob([16, 10, 26, 16, 26, 26, 16, 28, 6, 26, 6, 16], "G")
  c.form({ shape: "dome", from: "tl", hi: 2, lo: 1 })
  c.px(12, 18, "k"); c.px(19, 18, "k")
  c.px(12, 17, "Y"); c.px(19, 17, "Y")
}
sprite("slime_rest", { w: 32, h: 32, outline: "k" }, slimeBody)
sprite("slime_lean", { w: 32, h: 32, outline: "k" },
  deform((x, y) => [x + Math.round((28 - y) * 0.28), y], slimeBody),
)

// 4. 2:1 isometric altar with isobox() + iso() floating gem
sprite("iso_altar", { w: 64, h: 64, outline: "k" },
  isobox(0, 0, 0, 2, 2, 0.5, "t", { size: 16, at: [32, 34] }),
  isobox(0, 0, 0.5, 1, 1, 1.4, "T", { size: 16, at: [32, 34] }),
  isobox(1, 0, 0.5, 0.9, 0.9, 0.6, "y", { size: 16, at: [32, 34] }),
  (c) => {
    const [gx, gy] = iso(0.5, 0.5, 2.35, 16, [32, 34])
    const cx = Math.round(gx), cy = Math.round(gy)
    c.blob([cx, cy - 6, cx, cy - 6, cx + 4, cy, cx, cy + 6, cx, cy + 6, cx - 4, cy], "u")
    c.form({ shape: "dome", from: "tl", hi: 1, lo: 1, on: "bBuU" })
  },
)

// 5. Living meadow at dusk: timeOfDay(), critters() (birds, fireflies, fish), and groundMarks()
const DUSK = timeOfDay("dusk")
scene("dusk_meadow", { w: 160, h: 90, frames: 8, fps: 8, world: { scale: 16, light: DUSK.light2d } }, (c) => {
  c.grad(0, 0, 160, 40, [DUSK.skyTop, DUSK.skyHorizon])
  c.rect(0, 40, 160, 30, "G")
  c.rect(0, 70, 160, 20, "b")
  c.hline(0, 70, 160, "B")
  const walk = (f) => ({ at: [16 + f * 15, 54], dir: [1, 0] })
  c.groundMarks(walk, { kind: "footprint", shade: 1, life: 8 })
  c.groundMarks([{ at: [112, 52], frame: 0, kind: "scorch", size: 1.3 }], { keys: "ky", life: 8 })
  c.critters("bird", { count: 3, y: 6, h: 24, keys: "kw", seed: 7 })
  c.critters("firefly", { count: 8, y: 34, h: 30, keys: "oy", seed: 11 })
  c.critters("fish", { count: 3, y: 73, h: 14, keys: "Bu", seed: 13 })
},
  layer("props", { sort: "y" },
    stamp("crest_ruby", 10, 34, { id: "ruby" }),
    stamp("crest_emerald", 44, 34, { id: "emerald" }),
    stamp("slime_rest", 122, 34, { id: "slime" }),
  ),
  glow("y", { r: 4, strength: 0.65 }),
)
