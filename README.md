# pxl

Pixel art for AI coding agents (Claude Code, Codex CLI, Antigravity `agy`, Cursor, and MCP), drawn
as code instead of generated as blurry images.

Image models output mixed-size pixels, drifting palettes, and animation frames you cannot easily
edit. With `pxl`, your agent writes a short JavaScript file, reads back the rendered scene and its
motion as plain text, runs deterministic checks, and exports crisp 1× PNGs, GIFs, sprite sheets,
normal/emission maps, Tiled maps, `.aseprite`, and Godot 4 `SpriteFrames` (`.tres`).

Requires **Node 22.18+**, zero runtime dependencies, no `npm install`. Fork of
[crsolver/claude-pxl](https://github.com/crsolver/claude-pxl) ([what this fork adds](docs/fork-differences.md)).

<p>
  <img src="docs/gallery/no_magic_night.gif" width="100%" alt="Animated witch's cottage at night: bubbling cauldron, fireplace, cat and frog">
</p>
<p>
  <img src="docs/gallery/sunset_cliff.gif" width="49%" alt="Animated sunset on a sea cliff: an adventurer watches the sun go down beside a glowing tent and a campfire">
  <img src="docs/gallery/sanctuary_3d.gif" width="49%" alt="Floating Astral Sanctuary: animated 3D SDF temple with dual volumetric mist, glowing crystal, astrolabe rings and bloom">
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

Every image above was rendered deterministically from a `.px.js` file in [`examples/`](examples).

## Setup

**Claude Code**

```sh
git clone --depth 1 https://github.com/augusto-scarvalho/tare.tools.pxl.git ~/.claude/skills/pxl-pixel-art
```

**Codex CLI**

```sh
git clone --depth 1 https://github.com/augusto-scarvalho/tare.tools.pxl.git ~/.codex/skills/pxl-pixel-art
```

**Antigravity (`agy`)** — clone anywhere and add it to `~/.gemini/config/skills.json`:

```json
{ "entries": [{ "path": "/path/to/parent-folder", "include_only": ["tare.tools.pxl"] }] }
```

**MCP (Claude Desktop, Cursor, or any MCP client)** — `pxl mcp` exposes 5 compact tools over stdio (~820 schema tokens):

```json
{
  "mcpServers": {
    "pxl": {
      "command": "node",
      "args": ["/path/to/tare.tools.pxl/bin/pxl.js", "mcp"]
    }
  }
}
```

Once connected, just ask in plain language:

- *"Use the pxl skill to draw a 32×32 animated slime with a red variant and export a Godot 4 SpriteFrames sheet."*
- *"Study `ref_walk.gif` and make an 8-direction top-down knight with an unarmed combo and a cape."*
- *"Start the live viewer so I can watch. Move the lantern 4 px left, switch the scene to dusk, and add fireflies."*
- *"Turn `hero.glb` into an 8-direction pixel-art sprite sheet with normal and emission maps."*

Update anytime with `git pull` inside the clone. More setup details and prompt tips live in
[docs/agents.md](docs/agents.md).

## Why agents do well with it

When an agent writes raw drawing code in a normal tool, it is mostly blind: it guesses coordinates,
looks at a screenshot, and rewrites half the file when something is off by 3 pixels. `pxl` gives the
agent text readouts of what it just drew alongside visual previews.

For example, when the agent runs `pxl describe` on `comet_repair` (above), it gets this back as text:

```text
comet_repair 192x192.
  dome     @roof:      x 75-132, y 36-66 (58x31), 80% shows; behind scope,shop
  shop     @buildings: x 45-150, y 67-168 (106x102), front of dome,shed; behind _cat #1,crate #1
  crate #1 @street:    x 150-162, y 158-169 (13x12), near shop touching left, crate #2 touching above
  lamp     @street:    x 170-182, y 111-170 (13x60), front of crate #3; lum 4/2 dE 23
```

Because the agent can read positions, overlaps, contrast, light direction, and frame-by-frame motion
directly in text, the whole loop becomes concrete:

- **Inspect at any zoom level.** `pxl describe` summarizes layout and animation motion; `pxl ascii`
  prints exact pixel keys and 3D part IDs; `pxl steps --at x,y` traces a single pixel back to the
  exact source line that painted it; `pxl shot` packs multi-angle contact sheets, 2× close-ups of
  heads/feet (`--focus`), and before/after diffs (`--vs HEAD --diff`).
- **Catch mistakes automatically.** `pxl check` verifies lighting, grounded feet, contour edges
  (`--edges`), animation loop seams, pixel-boil flicker, foot sliding, 8-direction head consistency
  (`--motion`), and 3D part collisions. Failing layout rules can be fixed numerically with `--fix`.
- **Edit one thing without breaking the rest.** Ask to move a stall or recolor a roof and the agent
  finds it by name (`pxl inspect`) and patches only that value (`pxl edit`), refusing any edit that
  disturbs unrelated pixels.
- **Watch and mark up in the browser.** Run `pxl serve` (on a file or a whole folder) to watch each
  save replay stroke by stroke, spin exported 3D models at `/3d`, or press `a` to draw marks and
  numbered pixel pins. Saving writes `_feedback/<asset>.json` with the exact pixel, 3D part, and
  source line so the agent can address every note in one pass.
- **Learn from references.** Hand the agent a PNG, GIF, video, or 3D file (`.stl`, `.glb`, `.obj`,
  `.blend`) and `pxl study` extracts the true 1× pixel grid, palette, lighting, perspective, timing
  beats (`--beats`), or 3D proportions.

## What it can make

- **2D art and animation:** sprites, icons, autotiled maps, palette swaps, dynamic 2D lamps, normal
  maps, shader-style CPU effects (wind sway, dissolve, aura, spells), and scenes with time-of-day
  lighting, ambient wildlife, and persistent ground marks.
- **3D rendered as crisp pixel art:** 3D distance fields, voxels, volumetric mist, Gaussian splats
  (`.ply`), and static or skeletal-animated `.glb`/`.obj`/`.stl` meshes plus `.bvh` motion capture,
  from 8-direction characters to HD-2D dioramas with depth of field and bloom.
- **65-file reusable library (`lib/`):** props, buildings, trees, genre profiles, modular fantasy
  characters with unarmed combat moves, and 8 mount species so the agent remixes existing assets
  instead of starting from zero (`pxl lib`).
- **Game-engine exports:** 1× PNGs, TexturePacker/Aseprite JSON sprite sheets (with `_n.png` normal
  and `_e.png` emission maps), GIFs, Tiled `.tmj`, `.aseprite`, and Godot 4 `SpriteFrames` (`.tres`
  via `--godot`).

## Speed, models, and optional GPU

- **Works on plain CPU.** Small sprites and tiles render in milliseconds on any laptop.
- **Real costs and limits.** Complex animated scenes take multiple turns and depend heavily on the
  model. We ran 17 trials across Claude, Codex, and Antigravity and published the actual times,
  token costs, and visual results in [docs/model-study.md](docs/model-study.md).
- **Optional GPU acceleration (`--gpu`).** If you have a dedicated GPU and Rust installed,
  `npm run build:gpu` compiles an optional native `wgpu` addon (Vulkan, DX12, or Metal) that speeds
  up heavy 1080p HD-2D, 3D SDF, volume, splat, and GIF renders by **4–17×**
  ([benchmarks](docs/perf-notes.md#optional-gpu-acceleration-with-rust-wgpu-2026-12)). Agents check
  `pxl --gpu-list` and enable `--gpu` when appropriate, falling back cleanly to CPU otherwise.
- **Optional external tools:** `ffmpeg` (only if studying JPEG, WebP, or video files) and Blender
  (only for `.blend` conversion via `pxl blender`).

## Showcases

All source files live in [`examples/`](examples).

**HD-2D dioramas** ([`examples/hd2d/`](examples/hd2d))

<p>
  <img src="docs/gallery/hd2d_graveyard.gif" width="100%" alt="Animated HD-2D graveyard diorama on a misty hill with a walking traveler and dialogue">
</p>
<p>
  <img src="docs/gallery/hd2d_harbor.gif" width="49%" alt="Animated HD-2D harbor diorama with a bobbing galleon, pier, crew and bokeh water">
  <img src="docs/gallery/hd2d_clearing.gif" width="49%" alt="Animated HD-2D clearing at dusk with wind sway, fireball spell, burning scarecrow and bloom">
</p>

**Game genres from `lib/`** ([`village32.px.js`](examples/village32.px.js), [`nightfall/`](examples/nightfall/nightfall.px.js), [`fighting/round.px.js`](examples/fighting/round.px.js), [`race_behind.px.js`](examples/race_behind.px.js))

<p>
  <img src="docs/gallery/topdown32_village.gif" width="49%" alt="Animated 32px top-down action RPG village">
  <img src="docs/gallery/platformer16_nightfall.gif" width="49%" alt="Animated 16px side-scrolling platformer level from day to night">
</p>
<p>
  <img src="docs/gallery/fighting_round.gif" width="49%" alt="Animated 2D fighting game round with combos, throws, hitstop and KO">
  <img src="docs/gallery/racing_behind.gif" width="49%" alt="Animated kart racer seen from behind in perspective">
</p>

**3D as code, spells, and scenes** ([`examples/sdf/`](examples/sdf), [`shrine/`](examples/shrine), [`spells.px.js`](examples/spells.px.js), [`parallax/train.px.js`](examples/parallax/train.px.js))

<p>
  <img src="docs/gallery/sdf_grove.gif" width="49%" alt="Animated 3D SDF grove with swaying oak, mushroom house, mist and snow spirit">
  <img src="docs/gallery/shrine_autumn.gif" width="49%" alt="Animated top-down Japanese shrine in autumn with sweeping shrine maiden">
</p>
<p>
  <img src="docs/gallery/spells_ice_earth.gif" width="49%" alt="Animated sheet of ten tier-3 ice and earth spells">
  <img src="docs/gallery/parallax_train.gif" width="49%" alt="Animated steam train crossing misty hills with six parallax layers">
</p>

<details>
<summary>More showcases (perspective, tournament, cyberpunk, racing, Halloween, tropical)</summary>

<p>
  <img src="docs/gallery/tournament.gif" width="49%" alt="Animated 96-frame tournament bout between two armored knights">
  <img src="docs/gallery/fighting_shrine.gif" width="49%" alt="Three animated 2D fighting game shrine stages">
</p>
<p>
  <img src="docs/gallery/sodium_hour.gif" width="49%" alt="Cyberpunk street at dusk made by one agent">
  <img src="docs/gallery/cyberpunk_city.gif" width="49%" alt="The same cyberpunk brief made by a multi-agent pipeline">
</p>
<p>
  <img src="docs/gallery/road.gif" width="49%" alt="One-point perspective road across the sertão at sunset">
  <img src="docs/gallery/park.gif" width="49%" alt="Two-point perspective park with children playing tag">
</p>
<p>
  <img src="docs/gallery/extinction.gif" width="49%" alt="Three-point perspective volcano and dinosaurs">
  <img src="docs/gallery/bend.gif" width="49%" alt="Winding winter road seen from a truck cab in snow">
</p>
<p>
  <img src="docs/gallery/race_cockpit.gif" width="49%" alt="Sunset highway race from a 3D-modelled cockpit">
  <img src="docs/gallery/racing_topdown.gif" width="49%" alt="Top-down racing circuit with two cars passing">
</p>
<p>
  <img src="docs/gallery/topdown16_village.gif" width="32%" alt="16px top-down village">
  <img src="docs/gallery/halloween_party.gif" width="32%" alt="Animated Halloween party lit by dynamic lamps">
  <img src="docs/gallery/tropical_forest.gif" width="32%" alt="Animated tropical forest (imported trees CC-BY 4.0 LPC, see examples/tropical/refs/CREDITS.md)">
</p>

</details>

## Documentation

- **[Working with an agent](docs/agents.md)** — skill setup, MCP, writing briefs, Annotate Mode, token costs, contributor tools
- **[Agent skill map (`SKILL.md`)](SKILL.md)** — the compact file agents load (< 14 KB)
- **[Getting started](docs/getting-started.md)** — hands-on guide if you want to write or tweak `.px.js` files yourself
- **[DSL reference](reference.md)** — every function, option, and CLI flag (searchable via `pxl help <name>`)
- **[Asset library](lib/README.md)** and **[Examples index](examples/README.md)** — browseable catalogs
- **Art guides:** [scenes & 3D](scenes.md), [characters & rigs](characters.md), [environment](environment.md), [lighting](lighting.md), [rotation](rotation.md)
- **Engineering & studies:** [fork differences](docs/fork-differences.md), [model study](docs/model-study.md), [3D eval](docs/evaluation-3d.md), [edit eval](docs/evaluation-edit.md), [performance & GPU](docs/perf-notes.md), [backlog](BACKLOG.md)

<details>
<summary>Using pxl directly from the terminal / Contributing</summary>

Every `.px.js` file is plain JavaScript you can version in Git or edit by hand (`.ts` files get full
autocomplete from [`types/pxl.d.ts`](types/pxl.d.ts)):

```js
pal({ k: "#1b1630", g: "#8ccf63", G: "#4c8a44", w: "#fff6e0", r: "#e2585e", R: "#a63a4c" })
ramps("kGg", "kRr")

sprite("slime", { mx: true, form: true, outline: "k" }, `
  ....ggg
  ..ggGGg
  .ggGwGg
  gggkwgg
  GGGGGGG`)
sprite("slime_red", { base: "slime", swap: { g: "r", G: "R" } })
sheet("chars", ["slime*"], { pad: 1 })
```

Run commands directly with `node bin/pxl.js` (or `npx github:augusto-scarvalho/tare.tools.pxl`):

```sh
node bin/pxl.js                         # print all 17 commands and options
node bin/pxl.js serve examples/shop.px.js
node bin/pxl.js build art.px.js --godot
node bin/pxl.js shot art.px.js slime --focus head,feet
node bin/pxl.js check art.px.js --motion --edges
node bin/pxl.js compare art.px.js slime slime_red --metrics
```

</details>

## Development

`npm install` is only needed for dev TypeScript checks and tests:

```sh
npm install
npm run test:quick                      # fast test subset
npm run check                           # typecheck + full test suite (674+ tests)
npm run build:gpu                       # optional: build native Rust wgpu addon
node bin/pxl.js --gpu-list              # inspect detected GPU adapters
node scripts/bench-gpu.ts               # benchmark CPU vs --gpu + pixel parity
```

## License

[MIT](LICENSE) (note: imported jungle trees in [`examples/tropical/`](examples/tropical/refs/CREDITS.md) are CC-BY 4.0 LPC; all code-drawn art is MIT).
