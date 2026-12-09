---
name: pxl-pixel-art
description: Creates pixel art (game sprites, characters, animations, items, icons, tiles and tilesets, scenes, sprite sheets) with pxl, a compact JavaScript DSL that renders PNGs, GIFs and engine-ready sheets and lets the user watch the painting live in a browser. Use when asked to draw, design, animate or iterate on pixel art or 2D game assets.
---

# pxl: pixel art as code

Write a `.px.js` file; pxl renders PNGs, GIFs and upscaled previews you can inspect. `PXL` below
means `node <this skill's directory>/bin/pxl.js` (Node ≥ 22.18, no install). `PXL --help` lists
every command and flag. (`PXL mcp` exposes 5 compact fused tools over stdio for MCP-first clients.)

## Workflow

If `LOCAL.md` exists in this skill's directory, read it first for host-specific setup.

1. Reuse first: browse `PXL lib` or the closest example ([below](#examples)). Map large files with
   `PXL list <file> --own --find <words>` and read only needed line ranges. Reference inputs: `PXL shot`
   or `PXL study` reads images, GIFs, video (JPEG/WebP/video need ffmpeg), PNG frame folders (`--px 1`),
   timing beats (`study --beats` → `beats.json`), and 3D models (`.stl`/`.glb`/`.obj`/`.blend`,
   `--up z|y`, `--yaw N`, `--bg #hex`; `PXL help "characters 2"`). `PXL blender` bridges `.blend` ↔ `.glb`.
2. Look in one call: `PXL shot art.px.js <name>` renders to `out/_shot/<name>.png` (or `--out FILE.png`/`.gif`),
   reports changes since the last shot, and prints `check` warnings. Pack multiple views into **one**
   contact sheet: `a+b+c` joins labelled cells on one row (spaces = new rows), `--cols N` wraps
   entries/globs/GIFs, `--labels` adds row/cell labels, `--focus head,feet` appends 2× auto-zoomed
   close-ups, `--bg #hex` overrides matte background (also `build --share N --bg #hex`), `--quiet`
   drops chatter. Also: `--frames 0,12,30`, `--at x,y,w,h`, `--gif` (`--hold` rests shorter clips),
   `--depth`, `--bands H`, `--grey`, `--ref`, `--boxes`, `--sockets`, `--gpu`. Exact pixels:
   `PXL ascii art.px.js <name...>` (`--trim`, `--anchor`, `--parts`, `--at`). Scenes:
   `PXL describe art.px.js <scene>` (`--brief` when busy) gives layout/gaps/contrast/motion as text.
3. Prototype 2–3 small variants (`a+b+c` or `--at`) before painting full scenes. Batch all fixes from
   one look in one turn (edit in place; never rewrite whole files). `describe --diff`, `shot --vs <HEAD|file|dir> --diff`
   (and `--gif --vs`), `log(...)`, and `PXL steps art.px.js <name> --at x,y` (source line + 3D part,
   following `base` chains) speed debugging.
4. Small scene edits (move, add, recolor, flip, turn): `PXL inspect art.px.js <scene> --find stall`
   (`--id <id>`), preview with `PXL edit art.px.js <scene> '{ "op": "move", "target": "<id>", "by": [-3, 0] }' --dry`,
   then apply (`PXL help "inspect and edit"`).
5. `PXL build art.px.js` writes PNGs, sheets, GIFs (`--only`, `--all`, `--no-preview`, `--quiet`,
   `--godot` for Godot 4 `.tres`, `--aseprite`, `--share N`, `--profile`). Not every PC has a GPU:
   stay on CPU for small 2D sprites; before heavy 3D/HD-2D/GIF work, probe `PXL --gpu-list` once —
   use `--gpu` (or `PXL_GPU=1`) consistently if a hardware GPU is available, or stay on CPU with
   `pure()` and `--every` (`PXL help gpu`).
6. Check before handing over: `PXL check art.px.js` across every scene/rig/frame (`--motion` for
   loop/flicker/foot-slide/head consistency, `--edges`, `--fix` for `expect`/`expect3d`). Treat
   metrics (`check`, `--motion`, `PXL compare --metrics` IoU/Chamfer/width-bands/OKLab ΔE, `--anchor`,
   `--pixels`) as confirmation, never a substitute for visually inspecting the PNG/GIF; list any
   remaining visual flaws explicitly. Verify `"not run: lit side"` didn't skip lighting (`PXL help "scenes 14"`).
7. Live preview: `PXL serve <art.px.js | folder>` (`--host 0.0.0.0`, `--gpu` on heavy scenes) opens
   step replay, `/3d`, and Annotate Mode (`a`: brush + pixel pins saved to `_feedback/`). Share the
   URL and stop it when done. Never open a headless browser; run one heavy job at a time.

## A big scene: ask how to make it

For a big scene (320×180+, many props, animated), ask first with session length: **one agent**
(default, cheapest, most coherent; or a fresh agent with a brief) vs **a pipeline** (forks per part:
denser, less coherent, ~5× tokens, ~2× time): [docs/agents.md](docs/agents.md#a-big-scene-one-agent-a-fresh-one-or-a-pipeline).
Approve stages: camera + ground blocks, props, then people; new moves as flat blocks first
(`bk_<move>_<dir>` in `lib/characters/traveler.px.js`).

## Looking things up

Never `read_file` whole guides or `reference.md` to look up an option (early reads are paid every
turn). `PXL help` is the index; `PXL help <name>` prints an op's reference and example uses;
`PXL help "<guide> <numbers or words>"` prints only those sections:

| Making | Read |
|---|---|
| game sprites (platformer, top-down, fighting, racing, HD-2D) | pick the profile first: `PXL help "scenes 18 19"` (`genre()`; draw a new density simpler, never scale) |
| studying a 2D/3D reference (.png, .gif, .mp4, .stl, .glb, .obj, .blend) | `PXL help "characters 2"`, `PXL help study`, `PXL help blender` |
| a person or humanoid | `PXL help "characters 1 4 7 basics"`; by need "three quarters", "new head", "four directions", "turned to a diagonal"; 2-3 ref, 8 variants, 10 limbs, 12 timing, 13 game look, 14 fighting |
| a small animal | `PXL help "characters 1 9"` |
| a big figure or prop (48 px+), part by part on a skeleton | `PXL help "characters 11"` (`rig`) |
| a 4- or 8-direction walking field sprite | `PXL help "a body that turns"` (`rig3d`, blocks first; baked head + hand face retouch), then `PXL help "characters 5 6 idles"`; by need "attacks", "subpixel" |
| a story: figures walking and talking | `PXL help route`, `PXL help bubble`, `"story in a diorama"` |
| a scene, level, building or environment | `PXL help "scenes 1 3 11 shot describe and check"`; by need: 2 ground, 4 trees, 5 water, 6 distance, 7 perspective (HD-2D "diorama"), 8-10 loops/parallax, 16 projections; kit: `PXL help "environment 10"` |
| lamps, night, light blocked by walls | [lighting.md](lighting.md) (~3.5k tokens) |
| non-quarter turns; 8/16 directions | `PXL help "rotation short version"`, then "rotation angles" |
| 3D fields, `.glb`/`.ply`/`.bvh`, turns, sways | `PXL help "scenes 17"`, `PXL help model3d`, `PXL help bvh`, `turnaround` |
| shader-like effects, particles, smoke, spells | `PXL help effect`, `emitter`, `smoke`, `spell`; hits/explosions `PXL help "effect cards"`; custom `"designing an element"` |
| heavy 3D/HD-2D renders, long GIFs, CPU vs GPU | `PXL help gpu` (probe `PXL --gpu-list` once; when `--gpu` helps vs CPU-only hosts, portable `pure()`) |

## Template

```js
pal({ k: "#1b1630", l: "#c8f0a0", g: "#8ccf63", G: "#4c8a44", t: "#2a5560", w: "#fff6e0", r: "#e2585e", R: "#a63a4c", D: "#6b2a44" })
ramps("ktGgl", "kDRr")                  // dark -> light for shade()/light(); keep keys in one ramp (ends shared)

sprite("slime", { mx: true, outline: "k", pivot: "bottom" }, `   // mirror left half + outline
  ....ggg
  ..gglgg
  .gglllg
  gggkwgg
  gggkkgg
  tgggggg
  .tttttt`)
sprite("slime_red", { base: "slime", swap: { g: "r", G: "R", l: "#f6b0a8" } })   // 1-line variant

sprite("_eye", "wk\nkk")   // "_" = internal part, not exported
sprite("chest", { w: 16, h: 12, outline: "k" },
  rect(0, 3, 16, 9, "R"), rect(0, 0, 16, 4, "r"), stamp("_eye", 7, 4), shade([0, 9, 16, 3]))

scene("meadow", { w: 160, h: 96, bg: "w" },
  layer("ground", { y: 64 }, rect(0, 0, 160, 32, "G")),
  layer("props", { sort: "y" }, stamp("slime", 40, 64), stamp("slime_red", 70, 64, { flip: "x" })),
  layer("shadow", { shade: true }, poly([38, 64, 88, 64, 92, 67, 34, 67], "k")))

sheet("chars", ["slime*", "chest"], { pad: 1 })
```

## Essentials

One line per area; `PXL help <name>` prints full details for any op or option.

- **Colors**: 1-char `pal` keys, `"#hex"`, `"."` skip, `"_"` erase. `use("pico8" | "sweetie16" |
  "endesga32" | "palette.hex")`; `shades("HGgl", "#5aa040")` builds hue-shifted ramps.
- **2D Craft & Order**: grids, ops (`blob`, `isobox`+`iso`, `deform`, `form`, `relight({ light })`),
  `(c, fi) => {}`, `layer(...)`; then mirror → swap → flip → rot → angle → `form` → `inner` (`innerSkip`,
  `followInk`) → aa → inline/outline/outline8 (`outlineHoles: false`) → crop.
- **Regions** (`where`, `clip`): `[cx, cy, r]`, `[x, y, w, h]`, polygon, or `(x, y) => bool`.
  `shade`/`light(region, steps, density)` step along `ramps` (`density` can be `(x, y) => k`).
- **Reuse**: `base` + `swap`; `_parts` + `stamp` + `grid(x, y, s, { flip })`; `bg`; `own()`/`own.prefix` +
  `group`; `pivot`, `id`, relations (`beside`, `on`, `along`, `apart`) + `expect`; `scatter`; `tilemap`/`corners()`/`sides()`.
- **Animation & Atmosphere**: `anim` with `frame()` patches or `frames: n` (`ms`) + `(c, fi)` reading
  `fi`/`c.phase`/`c.data()`/`c.asset()`; `scene({ loop: "longest" | "hold" })`; seamless `scroll()`,
  `clouds()`, `plume()`, `critters()` (`butterfly`/`bird`/`firefly`/`fish`), `groundMarks()`, `timeOfDay()`,
  `c.cross()`, `tween()`, `route()`.
- **Existing art**: `sprite("x", { png, delight, normals, area, key, shrink, palettize })`, `anim(..., { png, frames })`, `rampmap`.
- **Out**: `sheet()` (JSON tags, `cell`, `format`, `scale`, `slots`, `normalSuffix`/`emitSuffix`),
  GIFs, Tiled `.tmj`, `build --aseprite`, `build --godot`, `build --share 4`.
- **Light**: `shade:`/`light:` layers, `cast` shadows (`of` layer, `"sun"`, `shadow: "ellipse"`/`blob`),
  `relight`/`plate()`, `glow`, `lighting()` ([lighting.md](lighting.md)).
- **Text**: 3×5 `text()`, `lib/ui/font5x7.px.js` `{ font: "5x7" }`, `bubble()`.
- **Meters & HD-2D**: `perspective()`, `plane()`, `terrain()`, `solids()`/`shadows()`, `mesh()` +
  `model()`, `sprites3d()`, `sizes`, `post()` (DoF, bloom, `lut`, `grain`); `capsule`, `flame({ style: "plume" })`
  (`PXL help "scenes 7"`). In `sort: "y"` layers, `z` breaks ties and `sortY` overrides the row.
- **Effects & spells**: `effect(kind)` (dissolve, pixelate, dither, tint, distort, emit, aura,
  `sway({ pad, profile, lag })`, energy), per-copy `fx`; `smoke()`, `emitter()`, `particles()`,
  `trail()`, `ability()`, `cast(spell(...))`.
- **3D & Rigs**: `sdf` (`frustum`, `planeAt`, `lathe`, `prism`, `orient`, `grow`, `mat({ override: true })`) via
  `surface()` (`leaf: true`), `voxels()`, `mesh()`, `volume()`, `draw3d()`, `sdf.scatter`,
  `sdf.splats("file.ply" | "model.glb")` + `splats({ vote, cast, outline: "self", palette: "hue" })`,
  `model3d("file.glb")` (`.load`/`.turnaround`/`.faces`, skinned anims, `_n`/`_e`), `decal({ views, snap })`,
  `world3d` (`.clearance`, `.section`, `.contacts`) + `make3d` + `expect3d`, `turnaround`,
  `rig3d` (`rig3d.chain`, `.release`/`release: "auto"`, `.joints`, `.field`, `j.strand`, `j.cape`, `j.frustum`,
  `j.rod`/`j.smear`, `views` `{ grid, on }`), `bvh()`, `kit.stressTest()`, `export3d` (`PXL help "scenes 17"`).
- **Procedural texture**: `hash`, `vnoise`, `fbm`, `fbmLoop`, `bayer`, `seamless` (`PXL help vnoise`).

## Examples

[examples/README.md](examples/README.md) indexes all examples. Copy the closest structure:

- **First files & 2D craft**: `basics.px.js`, `craft_and_life.px.js`, `platformer.px.js`, `topdown.px.js`, `isometric.px.js`.
- **Library** (`lib/` — `include` instead of redrawing): `PXL lib` lists subjects/genres/cells;
  `PXL lib <entry>` shows card + `include`; `PXL lib draft <entry> --genre topdown16` drafts 3D into a genre.
- **Characters & mounts** (`lib/characters/`): `hero`, `knight` (`rig`), `traveler`/`crew`/`miko` (`rig3d`),
  `kit` (modular HD-2D + `kit.stressTest`, `hd2d/character_kit.px.js`), `mounts` (8 species, `hd2d/mounts.px.js`), `rig/warden.px.js`.
- **Scenes & HD-2D**: `sunset/`, `tropical/`, `halloween/`, `cyberpunk/`, `no_magic.px.js`, `shrine/`,
  `lighting.px.js`, `parallax/train.px.js`, `perspective/`, `hd2d/{plaza,graveyard,harbor,clearing}.px.js`.
- **Effects & 3D**: `spells.px.js`, `sanctuary_3d.px.js`, `sdf/` (start from `world.px.js`).

Every command on an example writes `out/` next to it — pass `--out <scratch dir>`.

## Habits that give better art

- Mirror symmetric shapes (`mx`) and let `outline`/`selout`/`inline`/`outline8` draw lines. Shine is a
  lighter tone of the color, not white (except metal/gem glints; pure black only as outline, never in shadow).
- Small organic shapes (faces, leaves, icons) are grids, pixel by pixel; primitives for structure and
  large areas. Never big hand grids.
- Every surface mark needs a cause (seams, weathering, story): no filler `noise` or `dither`.
- New subject: `PXL study` a reference sheet and your drawing, and compare numbers (`PXL help "environment 1"`).
- 2–4 shades per material, mnemonic keys (`g`/`G`); reuse tones across materials. Light and shadow are
  two families (biggest jump across the terminator); no pillow shading; flippable sprites lit from above.
- Lines step diagonally without L-corners, runs in order; drop outlines at ≤16 px (unless 8-bit).
  Lines, clusters, banding, shared ramps: `PXL help "characters 7"`.

## When pxl gets in your way

If something costs a rebuild or workaround (misleading error, missing op, bad doc, trap), add one
line to `FEEDBACK.md` in this skill's directory: date, asset kind, what happened in pxl, what would
have helped (pxl's side only).
