# pxl

**Pixel art as code — deterministic, game-ready, and zero-ML.**

Write a short JavaScript (or TypeScript) file, and `pxl` renders crisp 1× PNGs, tagged sprite sheets,
animated GIFs, OpenGL normal (`_n.png`) and emission (`_e.png`) maps, Tiled `.tmj` maps, `.aseprite`
files, and native **Godot 4 `SpriteFrames` (`.tres`)**. A built-in browser studio rebuilds on every
save, replays each drawing step by step, lets you paint visual feedback pins on exact pixels, and
spins exported 3D models and Gaussian splats interactively at `/3d`.

No blurry AI-generated "pixel mush". No `npm install` or runtime dependencies (just **Node 22.18+**).
Every sprite, palette swap, lighting pass, and 3D turnaround is plain version-controlled code.

<p>
  <img src="docs/gallery/no_magic_night.gif" width="100%" alt="Animated witch's cottage at night: bubbling cauldron, fireplace, cat and frog">
</p>
<p>
  <img src="docs/gallery/sunset_cliff.gif" width="49%" alt="Animated sunset on a sea cliff: an adventurer watches the sun go down beside a glowing tent and a campfire">
  <img src="docs/gallery/sanctuary_3d.gif" width="49%" alt="Floating Astral Sanctuary: animated 3D SDF temple with dual volumetric mist, glowing crystal, astrolabe rings and UnrealBloom">
</p>
<p>
  <img src="docs/gallery/comet_repair.png" width="49%" alt="Comet Repair shop scene">
  <img src="docs/gallery/gull_and_gill.png" width="49%" alt="Gull &amp; Gill bait shop scene">
  <img src="docs/gallery/moon_buns_3d.png" width="49%" alt="Moon Buns bakery scene">
  <img src="docs/gallery/neon_noodle_3d.png" width="49%" alt="Neon noodle bar scene">
</p>
<p>
  <img src="docs/gallery/cave.gif" width="49%" alt="Animated glowing cave">
  <img src="docs/gallery/cat.gif" height="96" alt="Animated cat">
  <img src="docs/gallery/frog.gif" height="96" alt="Animated frog">
  <img src="docs/gallery/clock.gif" height="128" alt="Animated clock">
</p>

Every image above is generated deterministically from [`examples/`](examples). See
[Showcases](#showcases) below for HD-2D dioramas, fighting game rounds, racing tracks, living
atmospheres, and 3D-as-pixel-art worlds.

> This is an actively evolved fork of [crsolver/claude-pxl](https://github.com/crsolver/claude-pxl).
> See **[Fork differences](docs/fork-differences.md)** for the full breakdown of 640+ commits added here.

## Why pxl?

- **Edit structure, not individual pixels.** Draw half a symmetric shape (`mx: true`), recolor a
  whole character or armor set in one line (`base` + `swap`), add cel shading (`form`), selective
  outlines (`selout`, `inner`, `outlineHoles: false`), organic shapes (`blob`), 2:1 isometric blocks
  (`isobox`), autotiles (`corners()`, `sides()`), and deterministic CPU shader effects (`sway`,
  `dissolve`, `aura`, `spell()`).
- **2D, 3D, and HD-2D in one pipeline.** Model forms in meters with signed distance fields (`sdf`,
  `surface()`), voxels (`voxels()`), ray-marched mist/fire (`volume()`), pixel-art Gaussian splats
  (`splats({ vote: true })` from code or `.ply`), or import static and skeletal-animated
  `.glb`/`.obj`/`.stl` meshes (`model3d()`) and `.bvh` mocap (`bvh()`). Pose a 3D character once
  (`rig3d()`) with combo chaining, cape/hair collision, and baked heads to export crisp 4-, 8-, or
  16-direction sprites — or drop them into HD-2D dioramas with `mesh()`, `timeOfDay()`, `critters()`,
  `groundMarks()`, and `post()` (depth of field, UnrealBloom, `.cube` LUTs).
- **Engine-ready exports & live review studio.** Export 1× PNGs, TexturePacker/Aseprite JSON sheets,
  GIFs, `_n.png` normal maps, `_e.png` emission maps, Tiled `.tmj`, `.aseprite`, and **Godot 4
  `SpriteFrames` (`.tres` via `--godot`)**. Run `pxl serve` on a file or an entire folder (`--host`
  for LAN) to watch live step-by-step painting replays, inspect `/3d` exports, and paint pixel-exact
  annotations (`a` key → `_feedback/`).
- **Built for both humans and AI assistants — plus optional up-to-17× GPU speedup.** Runs anywhere
  with Node 22.18+ on plain CPU, plugs straight into **Claude Code, Codex CLI, Antigravity (`agy`),
  Cursor, or any MCP client (`pxl mcp`)**, catches animation/layout glitches deterministically
  (`pxl check --motion`, `shot --focus`, `compare --metrics`, `study --beats`), and accelerates heavy
  HD-2D, 3D SDF, volume, lighting, splat, and GIF builds up to **17×** when you opt in to the native
  Rust `wgpu` GPU addon (`--gpu`).

## Contents

- [Install](#install)
- [Your first sprite in 60 seconds](#your-first-sprite-in-60-seconds)
- [What you can build](#what-you-can-build)
- [Use it with an AI assistant or MCP](#use-it-with-an-ai-assistant-or-mcp)
- [Optional GPU acceleration](#optional-gpu-acceleration)
- [Commands](#commands)
- [Documentation](#documentation)
- [Showcases](#showcases)
- [Development](#development)

## Install

You only need **Node 22.18 or newer** — no `npm install`, no build step, and zero runtime dependencies.

```sh
git clone --depth 1 https://github.com/augusto-scarvalho/claude-pxl.git
cd claude-pxl
node bin/pxl.js serve examples/shop.px.js     # opens the live viewer at http://127.0.0.1:4321/
```

`--depth 1` downloads only the current files (skipping older GIF history, which is much larger);
`git pull` keeps your copy up to date.

Or run it directly without cloning:

```sh
npx github:augusto-scarvalho/claude-pxl build art.px.js
```

Throughout the docs, `pxl` means `node bin/pxl.js` in your clone (or `npx github:augusto-scarvalho/claude-pxl`).

**Optional tools** (only needed for specific workflows):
- **Rust toolchain (`npm run build:gpu`)** — optional native `wgpu` GPU addon for `--gpu` acceleration on heavy 3D, HD-2D, and long-GIF builds (CPU works out of the box everywhere).
- **`ffmpeg`** on your PATH — to inspect JPEG, WebP, or video files with `pxl study`, `pxl shot`, or `pxl compare` (PNG and GIF are built in).
- **Blender** on your PATH — to convert `.blend` ↔ `.glb` or render turnarounds headlessly via `pxl blender`, `pxl shot`, and `pxl study`.

## Your first sprite in 60 seconds

Create `art.px.js`:

```js
pal({ k: "#1b1630", g: "#8ccf63", G: "#4c8a44", w: "#fff6e0", r: "#e2585e", R: "#a63a4c" })
ramps("kGg", "kRr")

// Draw only the left half — mx mirrors it, form adds directional shading, and outline wraps it.
sprite("slime", { mx: true, form: true, outline: "k" }, `
  ....ggg
  ..ggGGg
  .ggGwGg
  gggkwgg
  GGGGGGG`)

// A full recolor in one line:
sprite("slime_red", { base: "slime", swap: { g: "r", G: "R" } })

sheet("chars", ["slime*"], { pad: 1 })
```

Build it (add `--godot` if you want Godot 4 `SpriteFrames` `.tres` files alongside the sheets):

```sh
node bin/pxl.js build art.px.js --godot
```

```
out/sprites/slime.png   out/sprites/slime_red.png    1x game-ready sprites
out/chars.png           out/chars.json  out/chars.tres   packed sheet + JSON + Godot SpriteFrames
out/_preview/*.png                                   enlarged previews with a pixel grid
```

Run `pxl serve art.px.js` (or `pxl serve examples/` for a live folder gallery) to open the browser
studio at `http://127.0.0.1:4321/`. Every save rebuilds and replays the drawing op by op, and
pressing `a` lets you paint markup or drop numbered pixel pins saved directly to `_feedback/`.
Art files can also be `.ts` — [`types/pxl.d.ts`](types/pxl.d.ts) provides full editor autocomplete.

Want a step-by-step walkthrough? Read **[Getting started](docs/getting-started.md)**.

## What you can build

- **2D sprites, craft primitives, palettes, and tilesets.** Paint grids with 1-character keys,
  built-in or Lospec palettes (`pico8`, `sweetie16`, `endesga32`, `.hex`/`.gpl`), and hue-shifted
  ramps (`shades()`). Combine `mx` mirroring, post-mirror cel `form` shading, organic `blob()`
  shapes, scoped `deform()`, 2:1 `isobox()` + `iso()` blocks, `outline`/`selout`/`inline`/`inner`
  contours (with `outlineHoles: false` for grates), one-line `base` + `swap` variants, PNG import
  with OKLab `delight` albedo flattening + `relight()`, top-down (`corners()`) and platformer
  (`sides()`) autotiles, curved paved paths (`lane()`), pixel fonts, and 9-slice UI panels.
- **Animations, living atmosphere, and engine-ready exports.** Animate with `frame()` patches or
  clocked functions, motion smears (`smear`), subpixel motion (`sub`), seamless parallax (`scroll()`,
  `clouds()`, `plume()`, `smoke()`), parametric 24h lighting (`timeOfDay()`), looping ambient fauna
  (`critters()`: birds, butterflies, glowing fireflies, fish), persistent footprints/drags/scorch
  marks (`groundMarks()`), and flexible scene loop modes (`loop: "longest" | "hold"`). Place props
  by relations (`beside`, `on`, `along`, `apart`) guarded by `expect` rules, light scenes with 2D
  lamps, elliptical drop shadows (`shadow: "ellipse"` / `blob`), and `bump("hybrid")` normal maps,
  and export PNGs, GIFs, JSON sheets (`_n` + `_e` atlases), Tiled `.tmj`, `.aseprite`, **Godot 4
  `.tres`**, and clean integer upscales (`--share 4 --bg #hex`).
- **Characters, combat rigs, mocap, and a modular library.** Build big characters skeleton-first
  (`rig()`, `ik`), or pose a 3D figure once (`rig3d()`, `views()`, `gait()`) to render 4-, 8-, or
  16-direction sprites with combo chaining (`rig3d.chain()`), auto-detected projectile release
  metadata (`release: "auto"`), torso-colliding hair strands and capes (`j.strand()`, `j.cape()`),
  and `.bvh`/JSON mocap retargeting (`bvh()`). Browse 65 ready-made library files in
  [`lib/`](lib/README.md) via `pxl lib` — including props, nature kits, buildings, genre profiles,
  the modular fantasy character & 12-move unarmed combat generator (`lib/characters/kit.px.js`,
  complete with `kit.part()` A/B overrides and `kit.stressTest()`), and 8 mount species with riders
  and wagons (`lib/characters/mounts.px.js`).
- **Shader-style effects and spells (deterministic on CPU).** Apply palette-safe effects with
  `effect()`: wind `sway` (gusts + character push), `dissolve` (burn, frost, acid, magic, masks),
  `aura`, `energy`, `distort`, `pixelate`, `dither`, and `tint`. Compose `ability()`, `emitter()`,
  `particles()`, `trail()`, and the 9-element × 3-tier `spell()` kit (including 3D icebergs,
  boulders, quakes, and meteors). Finish HD scenes with `post()` depth of field, UnrealBloom,
  `.cube` LUT color grading, and film grain.
- **True perspective, HD-2D dioramas, and 3D-to-pixel-art.** Build scenes in real meters through
  1-, 2-, or 3-point cameras (`perspective()`, `plane()`, `terrain()`, `solids()`, `mesh()`). Author
  3D forms in code with signed distance fields (`sdf`: primitives, `frustum`, `planeAt`, `lathe`,
  `prism`, blends, noise, two-sided `leaf: true` foliage), render as crisp pixel art (`surface()`),
  voxels (`voxels()`), volumetric mist/smoke (`volume()`), scattered foliage (`sdf.scatter`),
  hand-drawn multi-heading decals (`decal()`), pixel-art Gaussian splats (`splats({ vote: true,
  outline: "self" })`, including `.ply` captures and `.glb` surfel sampling), or **native static &
  skeletal-animated `.glb`/`.obj`/`.stl` meshes (`model3d()`)** writing albedo, `_n.png`, `_e.png`,
  turnarounds, and HD-2D `mesh()` faces. Export `.vox`/`.obj`/`.glb`/`.ply` and inspect them live
  in `/3d`.
- **Studying 2D and 3D references (including `.stl` and Blender).** Point `pxl shot` or `pxl study`
  at any PNG, GIF, video, PNG frame folder, or 3D model (`.stl`, `.glb`, `.obj`, `.blend`). Recover
  native 1× grids, palettes, hue-shifted ramps, outlines, perspective lines, timing beats
  (`study --beats` → `beats.json`), parallax speeds, and isolated moving sprites — or 3D
  orthographic turnarounds, watertight/symmetry stats, 10-band silhouette profiles, and suggested
  sprite sizes. `pxl blender` bridges `.blend` ↔ `.glb` headlessly.

## Use it with an AI assistant or MCP

pxl ships as a battle-tested skill for AI coding assistants — describe what you want in plain
language (subject, size, palette, motion, or a reference file), and the assistant writes `.px.js`
code, previews packed contact sheets (`shot a+b+c --focus head,feet`), runs deterministic quality
gates (`check --motion --edges`, `compare --metrics`), applies surgical source edits (`inspect` /
`edit`), and exports engine-ready files while you watch or paint annotations in `pxl serve`.

### Option A — Agent Skill (Claude Code, Codex CLI, Antigravity `agy`, Cursor)

For **Claude Code**, clone pxl into your skills directory:

```sh
git clone --depth 1 https://github.com/augusto-scarvalho/claude-pxl.git ~/.claude/skills/pxl-pixel-art
```

Update anytime with `git pull` (or symlink/junction your existing clone). Then ask:
*"Use the pxl skill to draw a 32×32 animated campfire with warm lighting and export a Godot SpriteFrames sheet."*

For **Codex CLI**, **Antigravity (`agy`)**, **Cursor**, brief templates, model benchmarks, and
review workflows, see **[Working with an agent](docs/agents.md)**. The compact operating map AI
assistants load is [`SKILL.md`](SKILL.md) (kept strictly under 14 KB).

### Option B — Zero-Dependency MCP Server (`pxl mcp`)

For MCP-first hosts (Claude Desktop, Cursor, custom orchestrators), `pxl mcp` starts a
zero-dependency JSON-RPC 2.0 stdio server exposing **5 fused tools** (`pxl_shot`, `pxl_describe`,
`pxl_check`, `pxl_inspect`, `pxl_edit`) in just **~820 schema tokens**:

```json
{
  "mcpServers": {
    "pxl": {
      "command": "node",
      "args": ["/path/to/claude-pxl/bin/pxl.js", "mcp"]
    }
  }
}
```

## Optional GPU acceleration

pxl is **CPU-first and 100% portable** — small 2D sprites and tiles render in milliseconds on any
laptop with zero native build. For heavy 1080p HD-2D dioramas, 3D SDFs, volumetric fog, normal-mapped
lighting, 33k+ Gaussian splats, and large animated GIFs, you can opt in to the native Rust `wgpu`
GPU addon (Vulkan / DX12 / Metal):

```sh
npm run build:gpu                                    # optional one-time build (requires Rust)
node bin/pxl.js --gpu-list                           # detect GPUs and print CPU vs --gpu verdict
node bin/pxl.js build examples/hd2d/plaza.px.js --only plaza_hd --gpu
node bin/pxl.js serve examples/sanctuary_3d.px.js --gpu
node scripts/bench-gpu.ts                            # benchmark CPU vs --gpu + pixel parity locally
```

Measured on desktop NVIDIA GPUs (see [performance notes](docs/perf-notes.md#optional-gpu-acceleration-with-rust-wgpu-2026-12)
and `pxl help gpu` for full methodology):

| Workload | CPU | `--gpu` (RTX 5070 Ti / 3090) | Speedup | Parity |
| --- | ---: | ---: | ---: | --- |
| `plaza_hd` (1080p × 16f HD-2D `mesh` + `post` + GIF) | 13.8 s | **0.79–0.82 s** | **17×** | 99.999% ≤ 2 LSB / GIF bit-exact |
| `citadel_hd` (1080p × 24f HD-2D + shadows + bloom) | 38.4 s | **2.3–2.5 s** | **16.7×** | 99.94% ≤ 2 LSB |
| `cosmic_spire` (33,097 animated 3DGS splats) | 9.2 s | **1.38–1.43 s** | **6.7×** | **100.000% bit-exact** |
| `sanctuary_3d` (640×360 × 12–24f SDF + dual `volume` + bloom) | 5.9–22.9 s | **1.6–3.8 s** | **3.6–6.1×** | 99.6%+ ≤ 2 LSB |

On CPU-only machines (or software-only adapters), pxl ignores software rasterizers and falls back
cleanly to CPU with zero changes to your `.px.js` files.

## Commands

Run `pxl` with no arguments to print every command and option. See
[Which command, when](docs/getting-started.md#which-command-when) for a quick task-by-task cheat sheet.

| Command | What it does |
| --- | --- |
| `pxl build <art.px.js>` | Export 1× PNGs, sprite sheets + JSON, GIFs, Tiled `.tmj`, Godot 4 `.tres` (`--godot`), `.aseprite` (`--aseprite`), clean upscales (`--share N --bg #hex`), and previews (`--only`, `--every N`, `--profile`, `--gpu`, `--quiet`). |
| `pxl serve <art.px.js \| folder>` | Live browser studio (`--port`, `--host 0.0.0.0`, `--gpu`) with step-by-step replay, folder gallery mode, **Annotate Mode** (`a`: brush + pixel pins saved to `_feedback/`), and interactive `/3d` viewer for `.glb`/`.ply`. |
| `pxl shot <art.px.js> <name>` | Fast visual preview of an asset, frame strip, packed contact sheet (`a+b+c`, `--cols N`, `--labels`), auto 2× close-up strip (`--focus head,feet`), animated GIF (`--gif --hold`), depth map (`--depth`), band slices (`--bands H`), boxes/sockets (`--boxes`, `--sockets`), or before/after diff (`--vs HEAD --diff`). Also previews GIFs, videos, and 3D models (`.stl`, `.glb`, `.obj`, `.blend`). |
| `pxl check <art.px.js>` | Deterministic validation across every scene, rig, frame, and 3D world contact: lighting, ground, boxes, contour edges (`--edges`), animation loop/flicker/foot-slide/head gates (`--motion`), and auto-repaired layout rules (`--fix`). |
| `pxl study <input>` | Reverse-engineer a reference PNG, GIF, video, PNG frame folder, or 3D model (`.stl`, `.glb`, `.obj`, `.blend`): palettes, ramps, outlines, perspective, moving sprites, timing-only beats (`--beats` → `beats.json`), or 3D turnarounds + silhouette proportions. |
| `pxl compare <a...> <b...>` | Compare silhouettes row by row (`--anchor` aligns pivots), diff exact pixel colors (`--pixels`), or measure independent multi-axis scores (`--metrics`: IoU, Chamfer distance, 5-band widths, OKLab ΔE). |
| `pxl describe <art.px.js> <scene>` | Plain-text breakdown of a scene: object positions, gaps, cover, contrast, lighting, and per-frame motion (`--brief`, `--diff`; works on plain PNGs too). |
| `pxl inspect` / `pxl edit` | Find named objects in a scene (`--find`, `--id`) and apply guarded source edits (move, recolor, flip, swap, add) in place (`--dry` previews first). |
| `pxl ascii <art.px.js> <name...>` | Print exact pixels as palette keys with coordinate rulers (`--trim`, `--anchor`, `--parts`, `--at x,y,w,h`). |
| `pxl steps <art.px.js> <name>` | Show the exact drawing step, source line, and 3D part that painted any pixel (`--at x,y`, `--sheet`). |
| `pxl list <art.px.js>` | Quick table of contents for a `.px.js` file with line numbers and comments (`--own`, `--find`). |
| `pxl lib [entry \| subject]` | Browse the 65-file `lib/` catalog (`--genre`, `--cell`, `--all`), view an entry card, or draft a 3D asset into a genre camera (`pxl lib draft`). |
| `pxl blender <in.blend \| in.glb>` | Headless Blender bridge: convert `.blend` ↔ `.glb`, sample animation frames (`--frame N`), or render matching multi-angle turnarounds (`--renders DIR`, `--dry`). |
| `pxl blind <art.px.js> <name...>` | Export unnamed, shuffled character views so a human or second reader can verify facing labels (`--check`). |
| `pxl mcp` | Start the zero-dependency JSON-RPC 2.0 MCP server over stdio (5 fused tools under ~820 schema tokens). |
| `pxl --gpu-list` | List detected hardware GPU adapters and print a CPU vs `--gpu` recommendation. |
| `pxl help [topic]` | Look up any DSL op, option, command, or guide section right in the terminal (`pxl help gpu`, `pxl help model3d`). |

## Documentation

### Start here & reference

| Read | What's inside |
| --- | --- |
| [Getting started](docs/getting-started.md) | Hands-on guide: first sprite, animation, scene, layout rules, 2D vs. 3D, reference studies, and troubleshooting. |
| [DSL reference](reference.md) | Complete reference for every function, option, and export format (also searchable via `pxl help <name>`). |
| [Asset library](lib/README.md) | Reusable props, nature kits, buildings, characters, mounts, stages, and genre profiles (`pxl lib`). |
| [Examples index](examples/README.md) | One-line guide to every finished example in `examples/` and what technique each one shows. |

### Art & technique guides

| Read | What's inside |
| --- | --- |
| [Scenes & 3D](scenes.md) | Layout, terrain & autotiles, texture without filler, perspective, HD-2D dioramas, parallax, loops, 3D fields, and genre profiles. |
| [Characters & rigs](characters.md) | Proportions, measuring 2D/3D references, faces, clean lines, animation timing, 2D skeletons (`rig`), and 3D multi-direction figures (`rig3d`). |
| [Environment art](environment.md) | Grass, trees, bushes, rocks, stone walls, and paths drawn in classic 16-bit style, with reusable nature kits. |
| [Lighting & normals](lighting.md) | Dynamic 2D lamps, light-blocking walls, glow, and Sprite Fusion-style normal maps. |
| [Sprite rotation](rotation.md) | Free-angle rotation, RotSprite cleanup, and 8- or 16-direction turnarounds. |

### Working with AI assistants & studies

| Read | What's inside |
| --- | --- |
| [Working with an agent](docs/agents.md) | Installing the skill (Claude Code, Codex, `agy`, Cursor), MCP setup, writing briefs, reviewing results, session cost tips, and contributor tooling. |
| [Agent skill map](SKILL.md) | The compact operating guide AI assistants load when using pxl (< 14 KB). |
| [Model & workflow studies](docs/model-study.md) | Benchmarks comparing models and effort levels, plus [3D workflow evaluation](docs/evaluation-3d.md) and [scene edit evaluation](docs/evaluation-edit.md). |

### Engineering notes & roadmap

| Read | What's inside |
| --- | --- |
| [Fork differences](docs/fork-differences.md) | Everything this fork adds over the original `crsolver/claude-pxl`. |
| [Performance notes](docs/perf-notes.md) | Profiling, caching, multithreading, optional Rust `wgpu` GPU acceleration (`--gpu`), and render speed measurements. |
| [Feature write-ups](docs/tier1-tier2-improvements.md) | Notes on [engine & DSL upgrades](docs/tier1-tier2-improvements.md), [mounts & cavalry kit](docs/mounts-improvements.md), and [animation/FX upgrades](docs/fire-slime-improvements.md). |
| [Backlog](BACKLOG.md) | Completed wave log and optional future ideas. |

## Showcases

Finished projects built with pxl — every one lives in [`examples/`](examples) so you can inspect,
tweak, or copy its structure. Smaller starter files live in the [Examples index](examples/README.md),
and reusable props, trees, characters, and mounts live in the [Asset library](lib/README.md).

### HD-2D dioramas: a graveyard, a harbor, a clearing

<p>
  <img src="docs/gallery/hd2d_graveyard.gif" width="100%" alt="Animated HD-2D diorama in pixel art: a graveyard on a grassy hill in a pine wood, morning mist, seen from high up through a long lens; a rounded hill held up by a mossy stone wall, stone steps up its front, a flagstone path between headstones, a wooden picket fence following the hill's edge, a dead tree, boulders at the corners, pines and the dead tree swaying in the wind as dead leaves blow across; a young traveler in a green cloak comes in through the wood, climbs the steps, kneels by an old grave and lays a red rose at its foot, crosses to a grey-haired mourner and asks in a parchment dialogue box if she is all right; she turns to him and answers, and he walks back down and away; the near and far edges soft with depth of field">
</p>
<p>
  <img src="docs/gallery/hd2d_harbor.gif" width="100%" alt="Animated HD-2D diorama in pixel art: a harbor on a bright afternoon, seen from high up through a long lens; a galleon moored along a wooden pier, its pale planked hull with a red band of gold ornaments, white balusters, red and white lanterns at the stern, three masts with rope ladders and sails sewn of canvas panels glowing in the sun from behind, bobbing gently; the pier on two levels with a diagonal ramp, a wooden crane with a swinging crate, crates, barrels and sacks, rowboats moored in front, gulls crossing, blue water full of sun glints blurring into bokeh, a striped awning soft in the foreground; dockhands and sailors at work, each with their own hair and clothes; a young traveler in a green cloak walks up beside a grey-haired captain in a long navy coat and asks in a parchment dialogue box if this is the ship to Port Winds; the captain turns to him and answers, and the traveler walks up the gangplank aboard">
</p>
<p>
  <img src="docs/gallery/hd2d_clearing.gif" width="100%" alt="Animated HD-2D diorama in pixel art: a clearing in a pine wood at dusk, seen from high up through a long lens, long shadows across the grass; pines, a dead tree, bushes and tufts of grass swaying in one wind, out of step; a young traveler in a green cloak on a flagstone path draws his hand back as fire gathers at it, an aura of fire flickering round him, and throws a fireball that lights the ground as it flies; it passes behind a ruined stone wall, which hides it, and hits a straw scarecrow, which catches fire at the chest, the flames spreading over it and lighting the grass and the wall, a column of smoke rising, until it burns away to embers and ash; then the scarecrow comes back and the loop closes">
</p>

The look of Octopath Traveler's dioramas, in [`examples/hd2d/`](examples/hd2d): the ground built in
meters with `mesh()` (textured boxes laid a texel to a pixel, a hill with an uneven outline), people,
stones and trees standing in it as sprites, shadows from one sun, `post()`'s depth of field. The
traveler ([`traveler.px.js`](examples/hd2d/traveler.px.js)) is a 34 px figure in 3D (`rig3d()`),
his head modeled, baked once per view and its face painted over by hand: he walks his eight
directions along a `route()`, kneels to lay a rose and talks in `bubble()` boxes. In
`graveyard_3d`, beside the graveyard, its dead tree, a ground mist and the swinging gate are drawn in
3D inside the diorama's light (what they take after its `mesh()`). The harbor's camera was matched by
measuring a screenshot of Octopath Traveler II; its crew ([`crew.px.js`](examples/hd2d/crew.px.js))
is dressed on the traveler's skeleton. The clearing ([`clearing.px.js`](examples/hd2d/clearing.px.js))
has every shader at once: a wood swaying in one wind, a fireball cast from the traveler's hand by the
spell kit, hidden by the wall on its way, a scarecrow burning away, smoke, sparks, bloom and a
`.cube` grade.

### 3D as code: SDF temple, grove, voxels, volumes, splats, decals

<p>
  <img src="docs/gallery/sanctuary_3d.gif" width="49%" alt="Animated pixel-art 3D astral sanctuary: stone pillars with golden rings, floating crystal, counter-rotating astrolabe rings, arcane mist, and plasma plume with bloom">
  <img src="docs/gallery/sdf_grove.gif" width="49%" alt="Animated pixel-art scene seen from high up through a long lens: on a grassy ground, an oak in full leaf sways in the wind, a red mushroom house with a hand-drawn door and smoke rising, mossy boulder, ground mist, and snow spirit turning its head">
</p>

Everything here is described in meters, in code, and drawn as crisp pixel art by pxl itself
([`examples/sanctuary_3d.px.js`](examples/sanctuary_3d.px.js) and [`examples/sdf/`](examples/sdf)):
signed distance fields drawn by `surface()` (with self-shadows, AO, and cast shadows), swirling
densities ray-marched by `volume()`, leaves and moss scattered as pixel-art brushes, and hand-drawn
decals pinned on forms. `world3d` keeps scenes editable by part name (`pxl edit`) and verifies
pairwise 3D assembly contacts automatically. The same fields export to `.vox`, `.obj`, `.glb`, and
`.ply`, turn into game sprite families with `turnaround()` ([`turnaround.px.js`](examples/sdf/turnaround.px.js)),
or run up to **6× faster** with `--gpu`.

### A Japanese shrine in autumn

<p>
  <img src="docs/gallery/shrine_autumn.gif" width="100%" alt="Animated top-down pixel art of a Japanese shrine courtyard in autumn under a low golden sun, long shadows: a vermilion torii with a black lintel at the entrance, a temple path of long granite slabs laid across it, fanning round its bend, curbs and a strip of pebbles along it, raked white gravel in lines and rings round the stone lanterns; a hall with a green copper roof, a thick shimenawa rope with white paper streamers, an offering box and a bell rope, two kitsune statues with red bibs facing each other; red and orange momiji maples, a golden ginkgo with a rope round its trunk over a carpet of yellow leaves, a cloud-pruned black pine, all swaying in gusts; a shrine maiden in a white kosode and red hakama sweeps fallen leaves along the path with a bamboo broom, walks back and bows to the hall while leaves fall again and the lanterns catch at dusk">
</p>

[`examples/shrine/`](examples/shrine): a top-down courtyard whose props are drawn once in 3D and
turned by `turnaround` (the torii, the hall, the lanterns, the foxes), under one sun that lights the
3D, the light rule and the shadows. The miko is a `rig3d` figure with a head modeled, baked per view
and retouched by hand. The path is laid along a polyline by `lane()`; the trees come from a kit of
species ([`nature/trees.px.js`](examples/nature/trees.px.js)) built on one grower, each in its
seasons; the Japanese ground and buildings are a kit too ([`nature/japan.px.js`](examples/nature/japan.px.js)).

### Top-down villages from the library (16 px & 32 px)

<p>
  <img src="docs/gallery/topdown16_village.gif" width="49%" alt="Animated top-down pixel art of a village's edge in the style of a 16-bit action RPG">
  <img src="docs/gallery/topdown32_village.gif" width="49%" alt="Animated top-down pixel art of a village by the water at a 32 px grid">
</p>

[`examples/village.px.js`](examples/village.px.js) and [`examples/village32.px.js`](examples/village32.px.js):
complete action top-down genre demos built straight from `lib/` (`lib/profiles/topdown16.px.js` and
`topdown32.px.js`) with corner-tile terrain, hero `route()` pathing, destructible pots, swaying
foliage gusts, and `expect` layout checks across every frame.

### Racing from above and from behind

<p>
  <img src="docs/gallery/racing_topdown.gif" width="49%" alt="Animated top-down pixel art of a short racing circuit with red and teal cars lapping and passing">
  <img src="docs/gallery/racing_behind.gif" width="49%" alt="Animated pixel art kart racer seen from behind on a perspective asphalt track">
</p>

[`examples/race_topdown.px.js`](examples/race_topdown.px.js) and [`examples/race_behind.px.js`](examples/race_behind.px.js):
32-rotation top-down cars with skid marks and `expect` collision rules, and a behind-the-kart
perspective racer rendered with `plane()`, `perspective({ yaw })`, 48-heading karts, and distance-scaled rivals.

### A platformer from the library

<p>
  <img src="docs/gallery/platformer16_nightfall.gif" width="100%" alt="Animated side-scrolling pixel art of a 16-bit platformer level, the camera following the hero from day to night">
</p>

[`examples/nightfall/`](examples/nightfall/nightfall.px.js): a 4.3-screen platformer level following
the hero from day through dusk to night via `camera`, `route({ px: "side" })`, walkable prop
`sockets()`, and camera-mixed palette swaps.

### Fighting game stages and a full round

<p>
  <img src="docs/gallery/fighting_shrine.gif" width="49%" alt="Animated pixel art of three 2D fighting game Shinto shrine stages (dusk, noon, snowy night)">
  <img src="docs/gallery/fighting_round.gif" width="49%" alt="Animated pixel art of a complete 2D fighting game round with blocks, combos, throws, hitstop, KO, and HUD">
</p>

[`examples/fighting/shrine_round.px.js`](examples/fighting/shrine_round.px.js) and
[`examples/fighting/round.px.js`](examples/fighting/round.px.js): multi-parallax fighting stages
(row-interpolated floors, distant `terrain()`, seasonal loops) and a full 60-tick-per-second bout
driven from fighter frame data (`timeline()`, hit/hurt boxes, hitstop, screen shake, throws, and KO).

### A spell kit: elements, tiers, variants, views

<p>
  <img src="docs/gallery/spells_ice_earth.gif" width="100%" alt="Animated sheet in pixel art of ten spells at their strongest tier: ice spikes, iceberg, glacier, blizzard, frost ring, rock spikes, spire, boulder, quake, rock slide">
</p>

A whole cast in one call, `spell("ice", 3, { from: "hero.hand", to, variant: "iceberg" })`
([`spells.px.js`](examples/spells.px.js), [`spell_variants.px.js`](examples/spell_variants.px.js)):
nine elements at three tiers, volumetric variants, and side/top/iso/perspective views.

### A cyberpunk street at dusk, made two ways

<p>
  <img src="docs/gallery/sodium_hour.gif" width="49%" alt="Animated pixel-art cyberpunk street at dusk in dusty yellow haze, made by one agent">
  <img src="docs/gallery/cyberpunk_city.gif" width="49%" alt="The same brief made by a pipeline of agents: teal shade, sodium lamps, neon signs, hologram, traffic and crowd">
</p>

One brief, a 320×180 street, made twice from the skill alone ([`examples/cyberpunk/`](examples/cyberpunk)):
one agent (85 turns, 31 minutes) vs. a multi-agent pipeline (~5× tokens, ~2× time).

### Knights built skeleton first, at a tournament

<p>
  <img src="docs/gallery/tournament.gif" width="100%" alt="Animated tournament in pixel art: two armored knights fight a 96-frame bout in a sand arena before a grandstand">
</p>

A 72 px knight built skeleton-first ([`examples/rig/`](examples/rig)) with `rig()`, `ik()`,
`plate()`-lit parts, `arc()` blade smears, and `twin` turned views.

### True perspective, parallax, and a cockpit

<p>
  <img src="docs/gallery/road.gif" width="49%" alt="Animated pixel-art road across the Brazilian sertão at sunset in one-point perspective">
  <img src="docs/gallery/park.gif" width="49%" alt="Animated pixel-art park at two in the afternoon in two-point perspective">
  <img src="docs/gallery/extinction.gif" width="49%" alt="Animated pixel-art end of the Cretaceous in three-point perspective">
  <img src="docs/gallery/bend.gif" width="49%" alt="Animated pixel-art winter drive along a winding road from a truck's cab">
</p>
<p>
  <img src="docs/gallery/parallax_train.gif" width="49%" alt="Animated pixel-art steam train crossing the hills of Minas Gerais">
  <img src="docs/gallery/race_cockpit.gif" width="49%" alt="Animated street race at sunset seen from the 3D-modelled driver's seat">
</p>

Scenes laid out in meters through 1-, 2-, and 3-point cameras ([`examples/perspective/`](examples/perspective))
and multi-plane looping parallax ([`examples/parallax/train.px.js`](examples/parallax/train.px.js)).

### Journey's end, a Halloween party, a tropical forest

<p>
  <img src="docs/gallery/sunset_cliff.gif" width="32%" alt="Animated sunset on a sea cliff with backlit adventurer, glowing tent and campfire">
  <img src="docs/gallery/halloween_party.gif" width="32%" alt="Animated Halloween party at night in a cemetery lit by dynamic lamps">
  <img src="docs/gallery/tropical_forest.gif" width="32%" alt="Animated tropical forest seen from above with waterfall, bridge, wildlife and walking girl">
</p>

Backlit silhouettes ([`examples/sunset/`](examples/sunset)), multi-lamp dynamic `lighting()`
([`examples/halloween/`](examples/halloween)), and a 320×240 jungle ([`examples/tropical/`](examples/tropical);
its imported trees/palms come from CC-BY 4.0 LPC art — see [`refs/CREDITS.md`](examples/tropical/refs/CREDITS.md);
all code-drawn art is MIT).

## Development

```sh
npm install                                          # dev only: typescript, @types/node
node --test test/docs.test.ts                        # one test file while iterating
PXL_EXAMPLES=hd2d node --test test/examples.test.ts  # check one folder of examples
npm run test:quick                                   # fast suite (skips the two slowest)
npm run check                                        # typecheck + full test suite
npm run build:gpu                                    # optional: compile native Rust wgpu GPU addon
node bin/pxl.js --gpu-list                           # inspect detected GPU adapters and verdict
node scripts/bench-gpu.ts                            # compare CPU vs --gpu speed & pixel parity
```

How long each takes and how snapshots update: [Tests](docs/agents.md#tests).

```
src/core/     platform-independent engine: image, palette, canvas ops, build, 3D/SDF/model3d, atmosphere, study, godot
src/node/     vm loader, PNG/GIF encoders, CLI, live server + Annotate Mode, compact MCP server, optional GPU bridge
native/       optional Rust wgpu N-API addon (`native/pxl-gpu/`, compiled only via `npm run build:gpu`)
src/viewer/   browser studio (step replay, folder gallery, Annotate Mode, interactive `/3d` viewer; no bundler)
types/        pxl.d.ts globals for editor support in .px.ts files
scripts/      build, GPU packaging/benchmarks, Blender worker, gallery, calibration, hashing, profiling
lib/          65 reusable library files: props, buildings, nature, characters, kit, mounts, vehicles, stages, profiles
examples/     88 example art files
test/         49 node:test suites (674+ tests + 19 hardware GPU parity tests)
```

| Script | What it does |
| --- | --- |
| `scripts/build.js` | writes `dist/` for npm installs |
| `scripts/build-gpu.js` | builds the optional Rust `wgpu` native addon into `native/pxl-gpu/pxl_gpu.node` (`npm run build:gpu`) |
| `scripts/pack-gpu.js` | packages a built `pxl_gpu.node` into an installable `@pxl/gpu-<platform>-<arch>` prebuild directory (`npm run pack:gpu`) |
| `scripts/bench-gpu.ts` | benchmarks CPU vs `--gpu` speedups and measures exact / ≤ 2 LSB pixel parity on real scenes |
| `scripts/blender_pxl.py` | headless Blender worker invoked by `pxl blender` for `.blend` ↔ `.glb` conversion and multi-angle renders |
| `scripts/gallery.ts` | regenerates `docs/gallery/` from the examples (`--out DIR`, `--every N`, `--lib`) |
| `scripts/calibrate.ts` | scores `pxl study` against the examples' own source |
| `scripts/perf.ts` | `pxl check`'s time, processor time and peak memory on every example (`--vs <rev>`) |
| `scripts/hashes.ts` | hashes every asset of every example and `lib/` file (`--vs <rev>`, `--frames`, `--data`, `--png`) |
| `scripts/vs.ts` | shared worktree/revision unpacker for `hashes.ts`, `perf.ts`, and `served.ts` |
| `scripts/served.ts` | measures what the live viewer sends and holds for one asset (`--vs <rev>`) |
| `scripts/pulse.ts` | measures frame-to-frame normal-map flicker on moving parts |
| `scripts/meter.ts` | preloaded test runner telemetry (time, CPU, peak memory per test file) |
| `scripts/cpuprofile.ts` | CPU profile of any pxl command, summed by function |
| `scripts/tokens.ts` | summarizes where an AI agent session's tokens went from its transcript |
| `scripts/model-study.sh` | runs one arm of the [model study](docs/model-study.md) |
| `scripts/eval3d.ts` | evaluates part-level changes in 3D scene edits ([evaluation-3d.md](docs/evaluation-3d.md)) |
| `scripts/evaledit.ts` | evaluates pixel-level containment of `pxl edit` ([evaluation-edit.md](docs/evaluation-edit.md)) |
| `scripts/mhtml.ts` | extracts text and images from saved `.mhtml` tutorials |

In a clone the CLI runs the TypeScript sources directly. When installed as a package it runs
`dist/`, which `npm install` / `npm pack` generate via `scripts/build.js`.

## License

[MIT](LICENSE)
