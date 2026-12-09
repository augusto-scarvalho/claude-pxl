# pxl

**Deterministic pixel art for AI coding agents — built for Claude Code, Antigravity (`agy`), Codex CLI, Cursor, and MCP.**

Stop fighting blurry AI image generators that produce inconsistent "mixels", broken animation loops,
and uneditable raster dead ends. Plug `pxl` into your coding agent, describe what you want in plain
language, and watch it craft crisp 1× pixel art, multi-direction characters, animated scenes, and
3D-to-pixel-art HD-2D dioramas — all backed by clean, version-controlled JavaScript code.

**Why this works where image generation fails:** `pxl` doesn't just give your agent a compact
pixel-art DSL to write — it gives the agent **semantic eyes to understand its own artwork, motion,
lighting, and geometry in plain text**, plus deterministic quality gates and surgical source edits.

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

Every image and animation above was generated deterministically from code in [`examples/`](examples)
— zero generative-image models, zero runtime dependencies (just **Node 22.18+**).

> This is an actively evolved fork of [crsolver/claude-pxl](https://github.com/crsolver/claude-pxl).
> See **[Fork differences](docs/fork-differences.md)** for the full breakdown of 640+ commits added here.

## Contents

- [Connect pxl to your AI agent in 30 seconds](#connect-pxl-to-your-ai-agent-in-30-seconds)
- [How your agent actually sees and understands the art](#how-your-agent-actually-sees-and-understands-the-art)
- [What your agent can build for you](#what-your-agent-can-build-for-you)
- [Under the hood: clean code you own in Git](#under-the-hood-clean-code-you-own-in-git)
- [Optional GPU acceleration](#optional-gpu-acceleration)
- [The toolkit (used by your agent or in your terminal)](#the-toolkit-used-by-your-agent-or-in-your-terminal)
- [Documentation](#documentation)
- [Showcases](#showcases)
- [Development](#development)

## Connect pxl to your AI agent in 30 seconds

All you need is **Node 22.18 or newer** — no `npm install`, no build step, no API keys.

### Claude Code

```sh
git clone --depth 1 https://github.com/augusto-scarvalho/claude-pxl.git ~/.claude/skills/pxl-pixel-art
```

### Codex CLI

```sh
git clone --depth 1 https://github.com/augusto-scarvalho/claude-pxl.git ~/.codex/skills/pxl-pixel-art
```

### Antigravity (`agy`)

Clone anywhere, then register it in `~/.gemini/config/skills.json`:

```json
{ "entries": [{ "path": "/path/to/parent-folder", "include_only": ["claude-pxl"] }] }
```

### Any MCP client (Claude Desktop, Cursor, custom agents)

`pxl mcp` runs a zero-dependency JSON-RPC 2.0 stdio server exposing **5 fused tools**
(`pxl_shot`, `pxl_describe`, `pxl_check`, `pxl_inspect`, `pxl_edit`) in just **~820 schema tokens**:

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

### Just ask your agent

Once connected, talk to your agent in plain language — no need to memorize DSL commands:

- *"Use the pxl skill to create a 32×32 animated slime with a red variant and export a Godot 4 SpriteFrames `.tres` sheet."*
- *"Study `ref_walk.gif` and build an 8-direction top-down knight with an unarmed jab-uppercut combo and a flowing cape."*
- *"Start the live viewer so I can watch — then move the lantern 4 px left, shift the scene to dusk, and add glowing fireflies."*
- *"Convert `hero.glb` into an 8-direction pixel-art sprite sheet with normal and emission maps."*

Update anytime with `git pull` inside your clone. See **[Working with an agent](docs/agents.md)** for
brief templates, model benchmarks, and review workflows.

## How your agent actually sees and understands the art

Most code-based graphics tools leave AI agents blind: the agent writes blind coordinates, screenshots
a giant PNG, burns tokens guessing what went wrong, and rewrites the whole file. `pxl` solves this
by giving the agent a **text-first semantic feedback loop** alongside crisp visual shots:

- **Semantic scene & motion understanding in pure text (`pxl describe`).** Instead of guessing layout
  from a blurry thumbnail, your agent reads a structured text report of the entire scene: every named
  object's bounding box, exact pixel gaps between props, occlusion/cover, contrast against its
  background, facing direction, lit side, and per-frame animation kinematics (`ms`, opaque bounds,
  horizontal center of mass `cx`, and frame-to-frame velocity `Δcx`). Diffs (`--diff`) tell the agent
  literally what moved, grew, or recolored after an edit.
- **Exact pixel, coordinate, and 3D-part X-ray (`pxl ascii`, `pxl steps`).** When an agent needs
  pixel-level precision (e.g., aligning a hand socket or fixing one stray eye pixel), `pxl ascii
  --trim --anchor --parts` prints the exact palette-key grid with pivot-relative rulers and 3D part
  IDs in text — and `pxl steps --at x,y` traces any pixel back to the exact drawing op, 3D part, and
  `file:line` that painted it.
- **Reverse-engineering 2D, video, and 3D references into numbers (`pxl study`).** Hand your agent a
  PNG, GIF, video, folder of frames, or 3D mesh (`.stl`, `.glb`, `.obj`, `.blend`). `pxl study`
  extracts the native 1× pixel grid, palette and hue-shifted ramps, outlines, perspective vanishing
  points, parallax speeds, isolated moving sprites, timing-only rhythm beats (`--beats` → `beats.json`),
  and 3D 10-band silhouette profiles — so your agent builds from measured numbers, not guesswork.
- **One-call visual inspection & independent metrics (`pxl shot`, `pxl compare`).** When the agent
  looks visually, one command packs multi-angle contact sheets (`a+b+c`, `--labels`), appends 2×
  auto-zoomed close-ups of faces/feet (`--focus head,feet`), visualizes 3D depth (`--depth`), stacks
  before/after diffs (`--vs HEAD --diff`, `--gif --vs`), or reports independent multi-axis metrics
  (`compare --metrics`: silhouette IoU, symmetric Chamfer distance, 5-band widths, OKLab ΔE) without
  collapsing art quality into one deceptive score.
- **Deterministic quality gates & auto-repair (`pxl check`).** Before handing anything back to you,
  the agent runs deterministic checks across every frame, rig, and 3D part: lighting consistency,
  grounded feet, jagged lines/L-corners/detached islands (`--edges`), animation loop closure,
  motion-compensated pixel-boil/flicker, foot-sliding, and 8-direction head consistency (`--motion`),
  pairwise 3D assembly contact checks (`world.contacts()`), and layout rules (`expect` / `expect3d`)
  that `pxl check --fix` can repair numerically with zero extra LLM turns.
- **Surgical edits & visual human-in-the-loop review (`pxl inspect`, `pxl edit`, `pxl serve`).** Ask
  *"move the fish stall left and make the awning red"* and your agent locates the exact object by
  name/comment (`inspect --find`), previews the diff (`edit --dry`), and patches only that value in
  source code — automatically refusing any edit that disturbs unrelated pixels. Want to give visual
  notes? Open `pxl serve` in your browser, watch live op-by-op replays, and press `a` (**Annotate Mode**)
  to paint markup and drop numbered pixel pins; `pxl` writes `_feedback/<asset>.json` enriched with
  the exact 3D part and `file:line` so your agent fixes every pin in one turn.

## What your agent can build for you

- **2D sprites, craft primitives, palettes, and tilesets.** 1-character grids, built-in/Lospec
  palettes (`pico8`, `sweetie16`, `endesga32`, `.hex`/`.gpl`), hue-shifted ramps (`shades()`), `mx`
  mirroring, post-mirror cel shading (`form`), organic `blob()` shapes, scoped `deform()`, 2:1
  `isobox()` + `iso()` blocks, `outline`/`selout`/`inline`/`inner` contours (`outlineHoles: false`
  for grates), one-line `base` + `swap` variants, PNG import with illumination-invariant OKLab
  `delight` albedo flattening + `relight()`, top-down (`corners()`) and platformer (`sides()`)
  autotiles, curved paved paths (`lane()`), pixel fonts, and 9-slice UI panels.
- **Living animations, atmosphere, and engine-ready exports.** `frame()` patches or clocked
  animations, motion smears (`smear`), subpixel motion (`sub`), seamless parallax (`scroll()`,
  `clouds()`, `plume()`, `smoke()`), parametric 24h lighting (`timeOfDay()`), looping ambient fauna
  (`critters()`: birds, butterflies, glowing fireflies, fish), persistent footprints/drags/scorch
  marks (`groundMarks()`), 2D dynamic lamps & elliptical drop shadows (`lighting()`, `shadow: "ellipse"`),
  Sprite Fusion-style normal maps (`bump("hybrid")`), and exports to **1× PNGs, TexturePacker/Aseprite
  JSON sheets (with `_n.png` normal & `_e.png` emission atlases), GIFs, Tiled `.tmj`, `.aseprite`,
  and native Godot 4 `SpriteFrames` (`.tres` via `--godot`)**.
- **Characters, combat rigs, mocap, and a 65-file reusable library.** 2D skeletons + IK (`rig()`,
  `ik`), or 3D-posed multi-direction characters (`rig3d()`, `views()`, `gait()`) with combo chaining
  (`rig3d.chain()`), auto-detected projectile release metadata (`release: "auto"`), torso-colliding
  hair strands and capes (`j.strand()`, `j.cape()`), and `.bvh`/JSON mocap retargeting (`bvh()`).
  Your agent also browses [`lib/`](lib/README.md) (`pxl lib`) to reuse or remix ready-made props,
  trees, buildings, genre profiles, the modular fantasy character & 12-move unarmed combat kit
  (`lib/characters/kit.px.js`, with `kit.part()` A/B overrides and 6-pose `kit.stressTest()`), and
  8 mount species with riders and wagons (`lib/characters/mounts.px.js`).
- **Deterministic shader-style VFX and spells.** `effect()`: wind `sway` (gusts + character push),
  `dissolve` (burn, frost, acid, magic, masks), `aura`, `energy`, `distort`, `pixelate`, `dither`,
  and `tint`. Compose `ability()`, `emitter()`, `particles()`, `trail()`, and the 9-element × 3-tier
  `spell()` kit (including 3D icebergs, boulders, quakes, and meteors), finished with `post()` depth
  of field, UnrealBloom, `.cube` LUTs, and film grain.
- **True perspective, HD-2D dioramas, and 3D-to-pixel-art.** 1-, 2-, and 3-point cameras in meters
  (`perspective()`, `plane()`, `terrain()`, `solids()`, `mesh()`). Build 3D forms in code (`sdf`,
  `surface()` with two-sided `leaf: true` foliage, `voxels()`, ray-marched `volume()`, scattered
  brushes, multi-heading `decal()`, pixel-art Gaussian `splats({ vote: true, outline: "self" })` from
  code or `.ply`/`.glb`), or render **static & skeletal-animated `.glb`/`.obj`/`.stl` models directly
  to pixel art (`model3d()`)** with `_n.png`, `_e.png`, turnarounds, and HD-2D `mesh()` faces. Export
  `.vox`/`.obj`/`.glb`/`.ply` and spin them interactively in `/3d` (or bridge `.blend` via `pxl blender`).

## Under the hood: clean code you own in Git

Everything your agent creates is a readable `.px.js` (or `.px.ts` with [`types/pxl.d.ts`](types/pxl.d.ts))
file — never a black box. You can diff changes in Git, review how every shape was constructed, or
tweak a palette/parameter yourself in seconds:

```js
pal({ k: "#1b1630", g: "#8ccf63", G: "#4c8a44", w: "#fff6e0", r: "#e2585e", R: "#a63a4c" })
ramps("kGg", "kRr")

// Draw only the left half — mx mirrors it, form adds directional cel shading, outline wraps it.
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

Prefer drawing or tweaking sprites by hand? Run `node bin/pxl.js serve art.px.js` (or
`npx github:augusto-scarvalho/claude-pxl build art.px.js`) and read **[Getting started](docs/getting-started.md)**.

**Optional external tools** (only needed if you give your agent specific input formats):
- **`ffmpeg`** on PATH — for JPEG, WebP, or video inputs to `pxl study` / `pxl shot` (PNG and GIF are built in).
- **Blender** on PATH — for `.blend` ↔ `.glb` conversion and headless turnarounds via `pxl blender`.

## Optional GPU acceleration

`pxl` is **CPU-first and 100% portable** — your agent runs effortlessly on any CPU-only laptop with
zero native compilation. If your workstation has a discrete GPU (Vulkan / DX12 / Metal), compile the
optional Rust `wgpu` addon once (`npm run build:gpu`); your agent automatically checks `pxl --gpu-list`
and passes `--gpu` on heavy 3D, HD-2D, and long-GIF builds while staying on CPU for lightweight 2D work:

| Workload | CPU | `--gpu` (RTX 5070 Ti / 3090) | Speedup | Parity |
| --- | ---: | ---: | ---: | --- |
| `plaza_hd` (1080p × 16f HD-2D `mesh` + `post` + GIF) | 13.8 s | **0.79–0.82 s** | **17×** | 99.999% ≤ 2 LSB / GIF bit-exact |
| `citadel_hd` (1080p × 24f HD-2D + shadows + bloom) | 38.4 s | **2.3–2.5 s** | **16.7×** | 99.94% ≤ 2 LSB |
| `cosmic_spire` (33,097 animated 3DGS splats) | 9.2 s | **1.38–1.43 s** | **6.7×** | **100.000% bit-exact** |
| `sanctuary_3d` (640×360 × 12–24f SDF + dual `volume` + bloom) | 5.9–22.9 s | **1.6–3.8 s** | **3.6–6.1×** | 99.6%+ ≤ 2 LSB |

Verify on your own hardware anytime with `node bin/pxl.js --gpu-list` and `node scripts/bench-gpu.ts`
(full methodology in [performance notes](docs/perf-notes.md#optional-gpu-acceleration-with-rust-wgpu-2026-12) and `pxl help gpu`).

## The toolkit (used by your agent or in your terminal)

Your agent invokes these automatically through [`SKILL.md`](SKILL.md) or `pxl mcp` — and you can run
any of them directly (`pxl` = `node bin/pxl.js`):

| Command | How the agent (or human) uses it |
| --- | --- |
| `pxl describe <art.px.js> <scene>` | **Semantic text vision:** reads positions, pixel gaps, occlusion, contrast, lit side, and per-frame motion (`Δcx`) as text (`--brief`, `--diff`; works on plain PNGs too). |
| `pxl shot <art.px.js> <name>` | **One-call visual look:** renders an asset, packed contact sheet (`a+b+c`, `--cols N`, `--labels`), 2× auto close-ups (`--focus head,feet`), animated GIF (`--gif --hold`), 3D depth (`--depth`), boxes/sockets (`--boxes`, `--sockets`), or visual diff (`--vs HEAD --diff`). Also previews GIFs, videos, and 3D models (`.stl`, `.glb`, `.obj`, `.blend`). |
| `pxl check <art.px.js>` | **Deterministic QA gate:** validates lighting, feet, contours/islands (`--edges`), animation loop/flicker/foot-slide/head consistency (`--motion`), pairwise 3D contacts, and auto-repairs layout rules (`--fix`). |
| `pxl study <input>` | **Reference analyzer:** reads any PNG, GIF, video, PNG frame folder, or 3D mesh (`.stl`/`.glb`/`.obj`/`.blend`) into palettes, ramps, outlines, perspective, moving sprites, timing beats (`--beats` → `beats.json`), or 3D turnarounds + silhouette ratios. |
| `pxl inspect` / `pxl edit` | **Surgical edits by name:** finds objects by ID/comment (`--find`, `--id`) and applies guarded source-code edits (`move`, `recolor`, `flip`, `swap`, `add`, `--dry`) without touching unrelated art. |
| `pxl compare <a...> <b...>` | **Objective comparison:** row-by-row silhouettes (`--anchor`), pixel-by-pixel diffs (`--pixels`), or multi-axis metrics (`--metrics`: IoU, Chamfer distance, 5-band widths, OKLab ΔE). |
| `pxl ascii <art.px.js> <name...>` | **Pixel-exact text grid:** palette keys with coordinate rulers (`--trim`, `--anchor`, `--parts`, `--at x,y,w,h`). |
| `pxl steps <art.px.js> <name>` | **Pixel provenance:** traces any pixel (`--at x,y`) back to the exact drawing op, 3D part, and source line (`--sheet`). |
| `pxl serve <art.px.js \| folder>` | **Live browser studio:** op-by-op replay, multi-file folder gallery (`--host 0.0.0.0`, `--gpu`), **Annotate Mode** (`a`: brush + pixel pins saved to `_feedback/`), and interactive `/3d` viewer. |
| `pxl build <art.px.js>` | **Game-ready export:** 1× PNGs, JSON sprite sheets, GIFs, `_n.png`/`_e.png` maps, Tiled `.tmj`, Godot 4 `.tres` (`--godot`), `.aseprite` (`--aseprite`), clean upscales (`--share N --bg #hex`), and profiling (`--profile`, `--gpu`, `--quiet`). |
| `pxl lib [entry \| subject]` | **Asset library browser:** searches 65 reusable `lib/` files (`--genre`, `--cell`) or drafts a 3D library builder into a genre camera (`pxl lib draft`). |
| `pxl list <art.px.js>` | **Low-token file map:** lists definitions with line ranges and comments (`--own`, `--find`) so agents read only the lines they need. |
| `pxl help [topic]` | **On-demand docs lookup:** prints exact op/option references, guide sections, and live example uses without dumping whole docs into context (`pxl help gpu`, `pxl help model3d`). |
| `pxl blender <in.blend \| in.glb>` | **Headless Blender bridge:** converts `.blend` ↔ `.glb`, samples animation frames (`--frame N`), or renders matching multi-angle turnarounds (`--renders DIR`, `--dry`). |
| `pxl blind <art.px.js> <name...>` | **Unbiased facing check:** exports shuffled, unnamed character views for blind verification (`--check`). |
| `pxl mcp` | **Compact MCP server:** zero-dependency JSON-RPC 2.0 stdio server exposing 5 fused tools under ~820 schema tokens. |
| `pxl --gpu-list` | **Hardware probe:** lists detected GPU adapters and prints a CPU vs `--gpu` recommendation. |

## Documentation

### Start here & agent setup

| Read | What's inside |
| --- | --- |
| [Working with an agent](docs/agents.md) | Installing the skill (Claude Code, Codex, `agy`, Cursor), MCP setup, writing great briefs, reviewing with Annotate Mode, session cost tips, and contributor tooling. |
| [Agent skill map](SKILL.md) | The compact operating guide AI assistants load when using pxl (< 14 KB). |
| [Getting started](docs/getting-started.md) | Hands-on guide for drawing or tweaking `.px.js` files directly: first sprite, animation, scene, layout rules, 2D vs. 3D, and troubleshooting. |
| [DSL reference](reference.md) | Complete reference for every function, option, and export format (also searchable via `pxl help <name>`). |
| [Asset library](lib/README.md) | Reusable props, nature kits, buildings, characters, mounts, stages, and genre profiles (`pxl lib`). |
| [Examples index](examples/README.md) | One-line guide to every finished example in `examples/` and what technique each one shows. |

### Art & technique guides (loaded on demand by agents via `pxl help`)

| Read | What's inside |
| --- | --- |
| [Scenes & 3D](scenes.md) | Layout, terrain & autotiles, texture without filler, perspective, HD-2D dioramas, parallax, loops, 3D fields, and genre profiles. |
| [Characters & rigs](characters.md) | Proportions, measuring 2D/3D references, faces, clean lines, animation timing, 2D skeletons (`rig`), and 3D multi-direction figures (`rig3d`). |
| [Environment art](environment.md) | Grass, trees, bushes, rocks, stone walls, and paths drawn in classic 16-bit style, with reusable nature kits. |
| [Lighting & normals](lighting.md) | Dynamic 2D lamps, light-blocking walls, glow, and Sprite Fusion-style normal maps. |
| [Sprite rotation](rotation.md) | Free-angle rotation, RotSprite cleanup, and 8- or 16-direction turnarounds. |

### Studies, engineering notes & roadmap

| Read | What's inside |
| --- | --- |
| [Model & workflow studies](docs/model-study.md) | Benchmarks comparing Claude, Codex, and Antigravity models/efforts, plus [3D workflow evaluation](docs/evaluation-3d.md) and [scene edit evaluation](docs/evaluation-edit.md). |
| [Fork differences](docs/fork-differences.md) | Everything this fork adds over the original `crsolver/claude-pxl`. |
| [Performance notes](docs/perf-notes.md) | Profiling, caching, multithreading, optional Rust `wgpu` GPU acceleration (`--gpu`), and render speed measurements. |
| [Feature write-ups](docs/tier1-tier2-improvements.md) | Notes on [engine & DSL upgrades](docs/tier1-tier2-improvements.md), [mounts & cavalry kit](docs/mounts-improvements.md), and [animation/FX upgrades](docs/fire-slime-improvements.md). |
| [Backlog](BACKLOG.md) | Completed wave log and optional future ideas. |

## Showcases

Finished projects built with AI agents using `pxl` — every one lives in [`examples/`](examples) so
your agent (or you) can inspect, remix, or copy its structure. Smaller starter files live in the
[Examples index](examples/README.md), and reusable assets live in the [Asset library](lib/README.md).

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

The look of Octopath Traveler's dioramas, in [`examples/hd2d/`](examples/hd2d): ground built in
meters with `mesh()`, sprites standing in real depth under one sun, `rig3d()` figures walking along
`route()`s with `bubble()` dialogue, and `post()` depth of field, UnrealBloom, and `.cube` LUTs.

### 3D as code: SDF temple, grove, voxels, volumes, splats, decals

<p>
  <img src="docs/gallery/sanctuary_3d.gif" width="49%" alt="Animated pixel-art 3D astral sanctuary: stone pillars with golden rings, floating crystal, counter-rotating astrolabe rings, arcane mist, and plasma plume with bloom">
  <img src="docs/gallery/sdf_grove.gif" width="49%" alt="Animated pixel-art scene seen from high up through a long lens: on a grassy ground, an oak in full leaf sways in the wind, a red mushroom house with a hand-drawn door and smoke rising, mossy boulder, ground mist, and snow spirit turning its head">
</p>

Everything here is described in meters in code and rendered as crisp pixel art by `pxl` itself
([`examples/sanctuary_3d.px.js`](examples/sanctuary_3d.px.js) and [`examples/sdf/`](examples/sdf)):
signed distance fields (`surface()`), swirling 3D densities (`volume()`), scattered foliage brushes,
and hand-drawn decals pinned on forms. `world3d` keeps scenes editable by part name (`pxl edit`) and
verifies pairwise 3D assembly contacts automatically. The same fields export to `.vox`, `.obj`, `.glb`,
and `.ply`, turn into game sprite families with `turnaround()` ([`turnaround.px.js`](examples/sdf/turnaround.px.js)),
or run up to **6× faster** with `--gpu`.

### A Japanese shrine in autumn

<p>
  <img src="docs/gallery/shrine_autumn.gif" width="100%" alt="Animated top-down pixel art of a Japanese shrine courtyard in autumn under a low golden sun, long shadows: a vermilion torii with a black lintel at the entrance, a temple path of long granite slabs laid across it, fanning round its bend, curbs and a strip of pebbles along it, raked white gravel in lines and rings round the stone lanterns; a hall with a green copper roof, a thick shimenawa rope with white paper streamers, an offering box and a bell rope, two kitsune statues with red bibs facing each other; red and orange momiji maples, a golden ginkgo with a rope round its trunk over a carpet of yellow leaves, a cloud-pruned black pine, all swaying in gusts; a shrine maiden in a white kosode and red hakama sweeps fallen leaves along the path with a bamboo broom, walks back and bows to the hall while leaves fall again and the lanterns catch at dusk">
</p>

[`examples/shrine/`](examples/shrine): generated from the skill and refined in stages — props turned
in 3D (`turnaround`), a `rig3d` shrine maiden with baked head + hand-painted face, `lane()` granite
slabs, and seasonal trees from `lib/nature/trees.px.js`.

### Top-down villages from the library (16 px & 32 px)

<p>
  <img src="docs/gallery/topdown16_village.gif" width="49%" alt="Animated top-down pixel art of a village's edge in the style of a 16-bit action RPG">
  <img src="docs/gallery/topdown32_village.gif" width="49%" alt="Animated top-down pixel art of a village by the water at a 32 px grid">
</p>

[`examples/village.px.js`](examples/village.px.js) and [`examples/village32.px.js`](examples/village32.px.js):
complete action top-down genre demos assembled straight from `lib/` with corner-tile terrain, hero
`route()` pathing, destructible pots, swaying foliage gusts, and `expect` layout checks every frame.

### Racing from above and from behind

<p>
  <img src="docs/gallery/racing_topdown.gif" width="49%" alt="Animated top-down pixel art of a short racing circuit with red and teal cars lapping and passing">
  <img src="docs/gallery/racing_behind.gif" width="49%" alt="Animated pixel art kart racer seen from behind on a perspective asphalt track">
</p>

[`examples/race_topdown.px.js`](examples/race_topdown.px.js) and [`examples/race_behind.px.js`](examples/race_behind.px.js):
32-rotation top-down cars with skid marks and `expect` collision rules, plus a behind-the-kart
perspective racer rendered with `plane()`, `perspective({ yaw })`, and 48-heading karts.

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
[`examples/fighting/round.px.js`](examples/fighting/round.px.js): multi-parallax fighting stages and
a full 60-tick-per-second bout driven from fighter frame data (`timeline()`, hit/hurt boxes, hitstop,
screen shake, throws, and KO).

### A spell kit: elements, tiers, variants, views

<p>
  <img src="docs/gallery/spells_ice_earth.gif" width="100%" alt="Animated sheet in pixel art of ten spells at their strongest tier: ice spikes, iceberg, glacier, blizzard, frost ring, rock spikes, spire, boulder, quake, rock slide">
</p>

A whole cast in one call, `spell("ice", 3, { from: "hero.hand", to, variant: "iceberg" })`
([`spells.px.js`](examples/spells.px.js), [`spell_variants.px.js`](examples/spell_variants.px.js)):
nine elements at three tiers, volumetric variants, and side/top/iso/perspective views.

### A cyberpunk street at dusk, made two ways by agents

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
