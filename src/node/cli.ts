// pxl command line.
import { basename, dirname, join, resolve } from "node:path";
import { PxError, didYouMean, wrap } from "../core/errors.ts";
import { type Color, TRANSPARENT, pack, toHex } from "../core/color.ts";
import { edgeFlaws, lineFlaws } from "../core/vision.ts";
import { Palette } from "../core/palette.ts";
import { Img } from "../core/image.ts";
import { type Snapshot, describe, labelOf } from "../core/describe.ts";
import type { BuildOut } from "../core/build.ts";
import type { World } from "../core/model.ts";
import type { Project } from "../core/project.ts";
import { rigLines } from "../core/rig.ts";
import { rampSteps } from "../core/checks.ts";
import { ascii, asciiParts, comparePixels, compareSilhouettes, preview, rowExtents } from "../core/render.ts";
import { mapPixel, replay, stepSheet } from "../core/steps.ts";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { loadProject } from "./load.ts";
import { decodePng } from "./png.ts";
import { encodeGif, reduceColors } from "./gif.ts";
import { packedSheet, writeAtomic, writeOutputs, writePng } from "./output.ts";
import { serve } from "./server.ts";
import { checkProject, newHoles, writeMoves } from "./check.ts";
import { startWorkers } from "./workers.ts";
import { storeLines } from "./store.ts";

/** The edge flaws ringed in shot's look image, by kind. */
const EDGE_RINGS: ["steps" | "doubled" | "tips" | "bridges" | "notches" | "gaps" | "corners", number][] = [["steps", 0xe8202aff], ["doubled", 0xff8c14ff], ["tips", 0xd020d0ff], ["bridges", 0xd020d0ff], ["notches", 0x10c8e0ff], ["gaps", 0xffe020ff], ["corners", 0x20c040ff]];
import { edit, inspect } from "./edit.ts";
import { setKnobInSource } from "../core/world3d.ts";
import { type Boxes, type FocusBand, type Sockets, cellRow, clipFromDir, commonPrefix, diffRow, focusStrip, frameCount, frameTime, greyRow, labelledCells, labelledRows, membersRow, otherVersion, parseBgColor, parseFocus, pastLoop, shotChanges, shotDepthRow, shotFrame, shotRow, shotRowFromDir, stack } from "./shot.ts";
import { analyzeMesh, loadModel3d, renderModelTurnaround, studyModel3d } from "./model3d.ts";
import { exportBlendToGlb, importGlbToBlend } from "./blender.ts";
import { help } from "./help.ts";
import { libCard, libDraft, libList } from "./lib.ts";
import { listProject, listText } from "./list.ts";
import { readMedia } from "./media.ts";
import { study } from "../core/study.ts";
import { computeCompareMetrics, formatCompareMetrics } from "../core/compare-metrics.ts";
import { extractBeats, formatBeatsSummary } from "./beats.ts";
import { startMcpServer } from "./mcp.ts";
import { profileReport, profiled } from "./profile.ts";
import { enableGpu, enableGpuFromEnv, gpuStats, isGpuActive, listGpuAdapters, recommendGpu } from "./gpu.ts";

const USAGE = `pxl — pixel-art DSL

  pxl help [name | "words of a heading"] [--all]
      What the reference says about an op or option: the rows that define it, a line for each other
      mention, and a few uses in the examples (--all: everything in full). Words of a guide's
      heading print that section ("characters 9", "small animals"; lib: lib/README.md); numbers and
      words in one term, both ("characters 1 4 7 basics": 1, 4, 7 and the headings with basics). A method by
      its name after the dot (box: box() and sdf.box); a row split by subject by both words ("rig3d
      head"); a command's name: its block here and the reference's paragraphs on it. No name: an index.
  pxl lib [entry | subject] [--genre <name>] [--cell <camera>/<density>] [--all]
      pxl's library (lib/). Alone: its subjects, the entries each has, the genres and cells to filter
      by. --all, a subject (props) or a filter: its entries by subject, a line each (its cells: camera/density, a tile's
      px or px a meter (hd2d/24ppm), ✓ approved, ◐ a 3D render to look at, ✎ by hand over a 3D draft),
      only those at the genre's cell or naming it (a genre() of lib/profiles), or at that cell (--cell
      side: any density). An entry (its full name, or its last part when one entry alone has it: car
      is make3d.car; else the near names): its card
      (what it is, its source, its cells, size, pivot, footprint, sockets, boxes, frames, roles, what
      varies) and the include that takes it.
  pxl lib draft <entry> --genre <name> | --cell <camera>/<density> [--out DIR]
      A 3D entry (a make3d builder) at a cell it lacks: an art file that includes it and turns it to
      the genre's camera (what stands at its stand pitch, else its figure's: 30 degrees on topdown16's 45
      ground, hd2d's billboards from 20), fitted (neither side over) to the genre's box [tall, wide] for its card's
      category (tiles on its grid, m at its px a meter), else to the card's tiles on the grid, else at
      its own height at the px a meter; in the genre's tones and ink; a cell alone (side, topdown at 45 degrees, iso, hd2d):
      3 tones at 16-32 px. Built to out/_draft/ (or DIR): the ✎ draft to clean by hand, or ◐ to look
      at. A 2D entry is redrawn simpler at a new density, never drafted.
  pxl build <art.px.js> [--out DIR] [--only a,b] [--all] [--scale N] [--share N [--bg #hex]] [--no-preview] [--aseprite] [--godot] [--list] [--every N] [--profile] [--world] [--gpu] [--gpu-adapter NAME] [--quiet | -q]
      Build PNGs (out/sprites, out/scenes, out/anims strips + JSON + GIF, sheets + JSON) and
      previews (out/_preview; animated assets also get a .gif): the file's own assets, sheets and
      scenes (what they use from its includes drawn in them); what an included file defines only
      when --only names it, or all of it with --all (a file of includes alone writes theirs). --share N also writes out/share/:
      each asset N times bigger, nearest neighbour, clear kept (or matted onto --bg #hex so dark
      outlines stay legible on dark GIF viewers), no checker or grid (and a GIF when
      it moves), to post; a PNG past 16,777,216 px after the scale (4096x4096; an anim's PNG is its
      frames in one sheet) is not written, said in its line (the GIF is). A whole file of more than 12 assets
      prints a count of what it wrote; --only and --list print a line per asset (size, frames,
      preview scale); --quiet (-q) prints only warnings, static-GIF notes, errors and the final summary.
      --every N: preview GIFs keep one frame in N (a long loop's runs to many MB).
      --aseprite also writes each asset as <name>.aseprite (layers, frames, tag, palette) to keep
      editing in Aseprite; pxl never reads it back and the next --aseprite build overwrites it, so
      copy it out of out/. --godot also writes a Godot 4 SpriteFrames (.tres) beside every anim strip
      and sheet (wiring CanvasTexture normal maps when _n.png exists) plus _preview/.gdignore. --profile: where the time went, read off the CPU profiler: the slowest
      assets, the most memory held, then the functions that spent the most time themselves, in the
      art file (what to make faster: work done again every frame, a noise called millions of times)
      and in pxl, the slowest files written (bytes and ms), and the traced fields marched again at every build, not kept: a function in them
      not pure(). --world: a scene with a camera as its whole world, the camera's box on it (a
      magenta line) each frame.
  pxl serve <art.px.js | folder> [--port 4321] [--host 127.0.0.1] [--out DIR | --no-out] [--no-preview] [--gpu] [--gpu-adapter NAME]
      Live viewer: rebuilds on save, replays painting steps, and supports Annotate Mode (painted marks & pixel pins saved to _feedback/). A folder serves every *.px.js in it (skipping included files) with a live gallery (--host 0.0.0.0 for LAN; --gpu keeps GPU warm across reloads).
  pxl ascii <art.px.js> <name...> [--frame N] [--trim] [--anchor] [--parts] [--at x,y,w,h]
      Print one or more assets as palette keys with x/y rulers (multiple names separated by === name ===; anims: every frame; --frame N: that one); a color
      the palette hasn't (a swap's) as the key the swap gave it, else a free one, said under the grid.
      --trim crops tightly to the opaque bounds while keeping absolute canvas x/y coordinates.
      --anchor crops to the opaque bounds and numbers axes relative to the asset's pivot (ready for views() retouch / runs()).
      --parts prints the 3D part-ID map instead of colors ("." clear, "#" unparted/outline, a char per part with pixel counts).
      --at x,y,w,h crops to that region (for inspecting part of a sprite or scene).
  pxl list  <art.px.js> [--own] [--find words]
      A map of the file (and what it includes): each top-level statement that defines assets, each
      function and each const of 5 lines or more, its line range, the comment above it and what it
      defines (a loop's many assets on one line); then groups and sheets. --own maps only the named
      file (skipping includes); --find words keeps only entries whose name, comment or file matches
      every word. An included file is named by its path from the file's folder (../nature/kit.px.js),
      as in errors. A file that doesn't run on its own (one meant to be included) is mapped from its
      text. Read those lines, not the file.
  pxl describe <art.px.js> <name> [--cell N] [--at x,y,w,h] [--frame N] [--diff] [--brief] [--gpu] [--gpu-adapter NAME] [--out DIR | --no-out]   (or: pxl describe <image.png> [...])
      A whole scene as text to read at once: what was painted (steps grouped by source line), what
      was placed where, cell maps (object on top, color before lighting, brightness after it), how
      each placement stands out from its surroundings; --at adds that region's exact pixels; --frame
      reads an animated asset at frame N of its loop (a scene: each step of its clock), not the
      first. A placement is named by its id (a stamp's, c.as's, a mesh() sprite's), else by its
      asset's name, "#n" among its copies; --diff says what moved, was redrawn, added or removed
      since the last describe, by those names. Any PNG works too: its colors get keys, and repeats
      are found as identical 16x16 tiles.
  pxl inspect <art.px.js> <scene> [--id x | --find words] [--frame N] [--json]
      What an edit can name in a scene, a line each: its stamps (by id, else name #n), what c.as()
      names, its mesh() sprites, the world3d parts it draws; where each is and the operations it
      takes. --find stone lantern: only those whose id, asset or the comment above their call or
      their asset's definition has the words (the most first, with the comment). --id x: that one
      in full, in a few hundred tokens: what it is, its box and feet, its values and where the file
      writes each (in its call, a table it reads, or code), its relation, what is placed by it, the
      scene's rules on it, its parts, its colors, and each operation it takes with what that takes
      (swap: its <name>_<x> siblings, each with its facing); the scene drawn with only what that
      thing's place and rules read (a second or two where the whole takes ten). --json for a
      program choosing among the edits.
  pxl edit <art.px.js> <scene> <edits.json | '{ "op": ..., "target": "id", ... }' | [...]> [--frame N] [--dry] [--allow ids]
      Small edits written into the art file where each value lives: move (by [dx, dy] px; a part's
      m; a stamp its relation alone places gets x, y in its call, an offset from there), set (an
      option, a part's parameter), recolor (a swap), flip (a turnaround's sprite turned to its mirror
      heading, lit as it was), frame (or t), relation (on, beside, along, apart, at; a part's around,
      attach), swap (another asset; a part's builder), as (a part drawn as voxels...), add (a new
      stamp: target its new id, asset or like: an id, by beside, on or at another stamp, written as a
      line after that one's, in its layer); scope "asset" writes the asset's own options. A stamp's
      number in its call or the table it reads, an option added to its call, a part's spec; what
      code computes, or a call that places several things, is refused with where it is. All are
      written or none: the scene is rebuilt first (what the edit can't reach kept from the first
      build). It prints what changed in the drawing at that frame (its light passes left out:
      describe --diff, by id; the pixels changed by id), then writes and runs pxl check. Guarded: an
      edit changes its targets and what is placed by relation to them; anything else changing
      (pixels outside them, another thing moved) refuses it, saying what (--allow a,b lets those).
      One that changes nothing says so; one that never will (a flip of its own mirror, z in a layer
      sorted by y) is refused, saying why. --dry: the source lines it would change (- now, + after)
      and what would change in the picture, nothing written.
  pxl check <art.px.js> [name...] [--frame N] [--readings] [--fix] [--edges] [--motion] [--profile] [--gpu] [--gpu-adapter NAME]
      Every check describe makes that can warn (facing, front marker, lit side, parallel parts, feet
      on the ground, lettering), on every scene and rig the file defines (not those it includes, or
      just the named assets) and the front marker of any other asset that has one, from one load: the
      warnings only, one line each. An animated scene is checked at every frame of its loop, each
      distinct placement once, and a warning says at which frames (--frame N: that one only). Exits 1
      when there is any. LOOK lines, which don't fail it: the L-corners and jaggies in the 1 px
      lines of every sprite drawn by hand (grids, runs()), a doubled step or a corner the shape has
      (a line whose steps are nearly all L's is drawn square on purpose: none), and tones side by side
      too close to tell apart. A card()'s cells are checked against how their assets are drawn (a ✎
      that is the 3D render alone, a ◐ drawn by hand, a ✓ live 3D sprite not frozen). An asset that
      names a genre() gets the checks the genre lists (ground, footprint; height across a family's
      directions) and its ink by its category (scenes 18); a frozen cell is held to its live render
      (a drift is a warning). --edges: a LOOK
      line on every sprite and anim, by hand or over a base (a 3D draft and its pass), naming what a
      reduction leaves at its edges: steps out of order, doubled line, tips, bridges, notches, gaps in
      the line, clipped corners (pxl help edges; shot rings them); on an anim, the holes that open
      (clear pixels its figure encloses on frames where the first frame has none). --motion runs
      deterministic animation checks: loop closure wrap jump, A->B->A pixel-boil/flicker, grounded
      foot-sliding, and 8-direction head width/crown consistency across compass families. Pairwise
      world3d assembly contact checks (INTERSECTING / floating NEAR_GAP) also run automatically with
      zero output on clean scenes. --readings also lists what the lit-side rule read on every placement,
      warning or not, with a tally: to see where it agrees and where it can't tell; and each "own" line's room
      against the ground its genre says (on): its lightest, the ground's darkest, the gap and the floor. A scene's
      expect rules (beside, before, apart, inside, onGround, while) run at the frames it checks.
      --fix: each expect3d rule that fails, fixed by one number of the parts it names (where one
      stands, its gap beside another, then a parameter), and each scene rule by one number of a
      placement it names (its relation's: beside's gap, along's s or u; else x or y; the fewest px;
      what is placed by a relation to it moves too), searched without a model and written into the file
      where the number is (a computed one is said and left); it says each change, and the rules
      that held still hold (a scene's checked rebuilt before anything is written).
  pxl shot <art.px.js> <name | a+b | sheet | group | glob> [<name> | <other.px.js>:<name> | <image or clip> ...] [--frames a,b,c | a-b | all] [--at x,y,w,h ...] [--focus head,feet] [--cols N] [--scale N] [--bg #hex] [--labels] [--vs <git rev | file | dir>] [--diff] [--grey] [--depth] [--bands H] [--ref] [--boxes] [--sockets] [--gif [--every N] [--hold]] [--world [--every N]] [--gpu] [--gpu-adapter NAME] [--quiet | -q] [--out DIR | FILE.png | FILE.gif]
  pxl shot <image or clip> [<image or clip> ...] [--frames a,b,c | a-b | all] [--at x,y,w,h ...] [--cols N] [--scale N] [--bg #hex] [--labels] [--grey] [--bands H] [--gif [--hold]] [--quiet | -q] [--out DIR | FILE.png | FILE.gif]
  pxl shot <model.glb | model.obj | model.stl | file.blend> [--pitch N] [--yaw N] [--dirs 1|4|5|8] [--size N] [--up z|y] [--bg #hex] [--scale N] [--grey] [--quiet | -q] [--out DIR | FILE.png]
      A picture to look at: those frames of the asset (numbered as for --frame; default 0; an anim's
      past its loop too, at their own time: N, its frame count, is the frame one loop on; a clip's or an
      anim's that plays once past its end are said, "it has 4 frames (0-3): 6, 9 left out") cropped
      to the region, side by side (in rows when too wide for one: a contact sheet), enlarged,
      written to <out>/_shot/<name>.png (or straight to FILE.png / FILE.gif when --out ends in .png/.gif); clear shows as a mid grey (override with --bg #hex). A sheet: as the build packs it; a
      group or a glob ("car_*"): its members side by side, each labelled with what its name adds (n,
      nne, ne...), checked together. Join names with "+" (a+b+c) to put labelled cells side by side
      on one row (spaces start new rows: wolf_s+wolf_w horse_s+horse_w); --cols N wraps entries,
      glob members or --gif cells into N columns per row. --labels adds a left label gutter to each
      multi-row strip (great with --frames all) and draws centred uniform-cell labels under --gif grid
      cells (stripping shared name prefixes). --quiet (-q) prints only the path, warnings
      and explicit --diff/--boxes/--sockets output (omitting LOOK lines and non-warning notes). --vs puts the same
      shot of another version above it (a git revision, another .px.js file, or a folder of built strips/PNGs;
      supports several --at regions as side-by-side columns in one baseline build, and --gif to stack before/after animated GIFs on one clock); --diff adds a row with the pixels that changed in red and says per frame how many
      and where (without --vs: between exactly two rows of one size, a frozen cell and its live
      render, or two frames of one asset, --frames 0,N: its loop's seam); --grey adds it all again in
      values only (each pixel's lightness), to see the planes read before the color; --depth adds a
      3D depth diagnostic row (white nearest, dark farthest, amber for 2D overlays/heads/ink without
      depth) to diagnose Z-buffer occlusion; --focus head,feet appends automatic 2x close-up crops
      of the opaque figure's head/face, feet, torso, or center bands beneath the sheet (zero manual
      --at coordinate math); --bands H splits a tall PNG/sheet vertically into
      numbered H-px bands (<stem>_0.png, _1.png...) for inspecting oversized reference sprite sheets; --ref draws
      the asset's ref: true layers over it (guide rows, a skeleton), as the build's previews do;
      --boxes outlines each shown frame's boxes (c.setBox), a colour a kind (hit red, hurt blue),
      the kinds named in a line, a box past the frame clipped and said; --sockets marks each named
      socket with a coloured crosshair and prints its coordinates (a socket outside the frame said). It
      also prints what changed since the last shot of the same frames and region (one asset, one
      region: pixels, where) and the warnings pxl check finds on the asset at those frames (its
      LOOK lines too, the pixels they name ringed in <name>_look.png; loose pixels, as particles and
      grass, said in one line instead of their edges): one call per look. A clip's
      note gives each shown frame's ms. Several names (another file's as other.px.js:name, or any PNG) make a row each, one
      under the other, and several --at a column each: two versions, two agents' scenes, details of
      a big one. A row's own frame instead of --frames: clip.gif@82, name@3, other.px.js:name@3.
      Give PNGs at 1x (out/scenes/x.png): rows are enlarged together.
      --gif plays them instead, side by side (8 to a row), each its own loop on one clock, to
      <out>/_shot/<names>.gif: a walk in 8 directions, two versions of a scene moving; --hold holds
      shorter clips at their last resting frame after their full cycles instead of restarting and
      cutting mid-loop (ideal for comparing mixed-length combat moves); --every N
      builds and plays one frame in N (a long scene's preview before a build, its size printed);
      warns when a multi-frame GIF renders all identical frames.
      --world: a scene with a camera as its whole world, the camera's box on it (a magenta line), the
      screen's layers (parallax 0) left out, to judge the framing (--frames for a strip of moments;
      --every N: one world, the camera's box every N frames on it, each showing its own frame there).
      A 3D reference model (.glb, .obj, .stl or .blend via headless Blender): renders an orthographic multi-angle turnaround sheet
      (default 5 directions S/SW/W/NW/N, --pitch 20 degrees down, --size 160 px per cell; .stl defaults to --up z, pass --up y if tipped) with
      embedded textures/VisCAM colors and prints its vertex/triangle counts, watertight/volume stats (.stl), and W x D x H bounding ratios.
  pxl blender <in.blend | in.glb> [--out FILE] [--pitch N] [--frame N] [--dirs N] [--size N] [--renders DIR] [--dry]
      Headless Blender bridge: converts .blend <-> .glb (optional --frame N for animation pose, --renders DIR for
      orthographic multi-angle PNG turnarounds matching pxl's --pitch/--dirs/--size; --dry prints the Blender command without running it).
  pxl steps <art.px.js> <name> [--at x,y] [--frame N] [--sheet] [--out DIR]
      How an asset was painted: every step (op, file:line, pixels changed, where), in order (--frame N: that frame of an anim).
      --at x,y lists only the steps that changed that pixel of the final image, and its color
      after each, then its 3D part, its placement on top as describe names it (its id, else name #n),
      and follows base chains (swap/flip variants) down to the underlying paint steps;
      --sheet also writes a thumbnail per step to _preview/<name>_steps.png.
  pxl blind <art.px.js> <name...> [--out DIR]   |   pxl blind <art.px.js> --check answers.json
      Check facing labels against the drawings with a reader who doesn't know them: writes each
      asset (a rig: each of its parts) to <out>/_blind/<n>.png, shuffled and unnamed, and the
      labels to key.json. Show only the images to the reader, ask which way each one faces (right,
      left, front = toward us, back), save the answers as {"1": "right", ...}; --check compares.
  pxl compare <art.px.js> <name> <other name | other.px.js:name | ref.png> [--shrink N] [--offset x,y] [--anchor] [--pixels] [--metrics] [--at x,y,w,h] [--frame N]
  pxl compare <picture or clip> [<other picture or clip>] [--frame N] [--shrink N] [--offset x,y] [--anchor] [--pixels] [--metrics] [--at x,y,w,h]
      Silhouette check: each row's opaque extents in the asset and in a reference (a PNG shrunk by N
      first, or another asset: a new head against an approved one), placed at x,y (or aligned by pivot with --anchor,
      automatic when comparing two pivoted assets of different sizes), and how many px
      wider the asset is on each side. A picture alone: its own rows' extents and widths (an upscale
      read at 1x), the rows to draw a figure to; two pictures compare against each other. --pixels
      prints a pixel-by-pixel color diff (changed count, bbox, LEFT | RIGHT | DIFF and color hex legend;
      --at x,y,w,h crops the diff window). --metrics reports independent multi-axis measurements
      (silhouette IoU, symmetric Chamfer outline distance, 5-band vertical width ratios, and OKLab
      perceptual color/palette delta) instead of a single collapsed score.
  pxl study <picture | gif | video | folder | model.glb | model.obj | model.stl | file.blend> [--at x,y,w,h] [--from S] [--seconds S] [--fps N] [--colors N] [--to WxH] [--px N] [--up z|y] [--yaw N] [--bg #hex] [--beats] [--out DIR | --no-out]
      Learn from finished art or a reference: what it is made of and what to use in pxl to make the
      same. Pixel art (an upscale found by its grid, blurred or not; --px 1 forces 1x native pixel art,
      or --px N when the size it finds is wrong, as on a blurred copy read at half its pixel) is read at 1x: its palette and ramps
      (hue shifts), near twins, outlines (black, selective), a line's L-corners and jaggies,
      dithering, anti-aliasing, clusters, banding, pillow shading, where the light comes from,
      tiles. Anything else (a photo, a painting, a
      render) is read for its masses of light and dark, its colors as ramps, the light's color
      against the shadows', the haze with distance, and translated by superpixels into a small
      picture in few colors to draw over (--to, --colors). An editor's transparency checker exported
      with it is taken for clear, and so is a ripped sheet's cell fill (#ff00ff round each sprite) with
      the lines between the cells; a reflection under it is told (its row and opacity) and set aside.
      Both: straight edges and where they meet (one, two or three points, the horizon). Animated
      (a GIF, a video): timing, a cycle, whether it loops, planes going by and their speeds
      (parallax), a scene opening out from the point it moves toward; and its pieces, each with what to
      build it with: the backdrop, sprites carried along a path, walks, things going across, anims in
      place, rigs (parts moving against a still body), actions (an attack, with the frames of its
      smears), effects (fire, water), and the lights (told
      apart first: where each shines from, how strongly, its color). Writes _study/<name>.png (a sheet
      to look at), the picture at 1x (or the translation) and <name>.hex; animated, each piece cut out
      of its background (<name>_pieces.png, a strip each in <name>_piece<N>.png, the tracks in
      <name>_pieces.json); --no-out prints the text only. --at is in the drawing's own pixels, as
      shot's and the positions study prints are (a 2x picture's 10,10 is its file's 20,20); on a
      clip it also follows what moves in that region, its box every frame, its spacing (one mover
      in the region reads best). A folder of PNG frames is read as an animation in natural filename order
      (--fps N). A 3D model (.stl, .glb, .obj, .blend) prints geometry/watertight/symmetry stats, a 10-band
      height silhouette profile, suggested pixel-art sizes, and writes a multi-angle turnaround sheet (--up z|y).
      PNG and GIF are read by pxl; JPEG, WebP and video through ffmpeg if on PATH. --beats extracts
      timing-only frame energy, hold runs, centroid velocity, and anticipation/burst/peak/recovery beat
      labels into <name>_beats.json (or stdout JSON with --no-out) without full visual study.
  pxl mcp
      Start the zero-dependency JSON-RPC 2.0 MCP server over stdio exposing 5 compact fused tools
      (pxl_shot, pxl_describe, pxl_check, pxl_inspect, pxl_edit) under ~800 schema tokens.

Art files may be .js or .ts. Default out dir: <art file dir>/out. A build that took long (a 3D figure's
frame) is kept on disk and read back by a later command making the same build; --no-cache (any command)
or PXL_CACHE=0 builds everything. PXL_THREADS=N forces how many threads march a big trace of a pure()
field, PXL_WORKERS=N how many worker threads check and build share a file's builds among (1: one thread).
--gpu (or PXL_GPU=1) enables optional Rust wgpu GPU acceleration for post(), mesh() (including GPU
SunMap and baked procedural M.texture), Img.scale(), lighting(), glow(), splats(), volume(), GIF
quantization/indexing/LZW, and surface() SDFs (with multi-pose batching and warm persistence across
pxl serve --gpu reloads) when the native addon or @pxl/gpu-<platform>-<arch> package is available
(npm run build:gpu); --gpu-adapter <name> (or PXL_GPU=<name>) picks a specific GPU adapter;
--gpu-list prints detected adapters and a CPU vs --gpu recommendation and exits. What is kept and
when not, where, and how those numbers are found: pxl help "kept builds" (GPU rules: pxl help gpu).`;

interface Args {
  cmd?: string;
  file?: string;
  rest: string[];
  out?: string | false;
  only?: string[];
  scale?: number;
  share?: number;
  preview?: boolean;
  aseprite?: boolean;
  godot?: boolean;
  profile?: boolean;
  port?: number;
  host?: string;
  at?: number[];
  /** Every --at given (shot: a column each). */
  ats: number[][];
  /** describe's cell size; lib's camera/grid */
  cell?: string;
  genre?: string;
  diff?: boolean;
  grey?: boolean;
  gif?: boolean;
  ref?: boolean;
  boxes?: boolean;
  sockets?: boolean;
  pitch?: number;
  yaw?: number;
  dirs?: number;
  size?: number;
  up?: "y" | "z";
  bg?: number;
  labels?: boolean;
  renders?: string;
  brief?: boolean;
  trim?: boolean;
  anchor?: boolean;
  parts?: boolean;
  pixels?: boolean;
  metrics?: boolean;
  beats?: boolean;
  own?: boolean;
  quiet?: boolean;
  cols?: number;
  sheet?: boolean;
  shrink?: number;
  offset?: [number, number];
  check?: string;
  frame?: number;
  frames?: number[];
  allFrames?: boolean;
  vs?: string;
  list?: boolean;
  all?: boolean;
  every?: number;
  hold?: boolean;
  depth?: boolean;
  bands?: number;
  readings?: boolean;
  edges?: boolean;
  motion?: boolean;
  focus?: FocusBand[];
  fix?: boolean;
  id?: string;
  find?: string;
  json?: boolean;
  dry?: boolean;
  allow?: string[];
  colors?: number;
  to?: [number, number];
  from?: number;
  seconds?: number;
  fps?: number;
  px?: number;
  world?: boolean;
  gpu?: boolean;
  gpuAdapter?: string;
}

function parse(argv: string[]): Args {
  const a: Args = { rest: [], ats: [] };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    const val = () => {
      const x = argv[++i];
      if (x === undefined) throw new PxError(`${v} needs a value`);
      return x;
    };
    if (v === "--out") a.out = val();
    else if (v === "--no-out") a.out = false;
    else if (v === "--only") a.only = val().split(",").map((s) => s.trim()).filter(Boolean);
    else if (v === "--scale") {
      // pixel art scales by whole numbers only: 2.5x makes its pixels 2 and 3 px wide by turns
      const n = Number(val());
      if (!Number.isInteger(n) || n < 1) throw new PxError(`--scale is a whole number of times (1, 2, 3...): at a fraction some pixels come out a px wider than others; got ${argv[i]}`);
      a.scale = n;
    }
    else if (v === "--share") {
      const n = Number(val());
      if (!Number.isInteger(n) || n < 1) throw new PxError(`--share is a whole number of times (1, 2, 3...), as pixel art only scales so; got ${argv[i]}`);
      a.share = n;
    }
    else if (v === "--port") a.port = Number(val());
    else if (v === "--host") a.host = val();
    else if (v === "--no-preview") a.preview = false;
    else if (v === "--aseprite") a.aseprite = true;
    else if (v === "--godot") a.godot = true;
    else if (v === "--sheet") a.sheet = true;
    else if (v === "--shrink") a.shrink = Number(val());
    else if (v === "--offset") {
      const m = /^(-?\d+),(-?\d+)$/.exec(val().replace(/\s/g, ""));
      if (!m) throw new PxError("--offset needs x,y (e.g. --offset 8,-1)");
      a.offset = [Number(m[1]), Number(m[2])];
    }
    else if (v === "--at") {
      const m = /^(\d+),(\d+)(?:,(\d+),(\d+))?$/.exec(val().replace(/\s/g, ""));
      if (!m) throw new PxError("--at needs x,y (steps) or x,y,w,h (describe), e.g. --at 5,3");
      a.at = m.slice(1).filter((s) => s !== undefined).map(Number);
      a.ats.push(a.at);
    }
    else if (v === "--cell") a.cell = val();
    else if (v === "--genre") a.genre = val();
    else if (v === "--diff") a.diff = true;
    else if (v === "--grey" || v === "--gray") a.grey = true;
    else if (v === "--depth") a.depth = true;
    else if (v === "--bands") {
      const n = Number(val());
      if (!Number.isInteger(n) || n < 16) throw new PxError(`--bands needs a band height in px (integer >= 16), got ${argv[i]}`);
      a.bands = n;
    }
    else if (v === "--gif") a.gif = true;
    else if (v === "--hold") a.hold = true;
    else if (v === "--ref") a.ref = true;
    else if (v === "--boxes") a.boxes = true;
    else if (v === "--sockets") a.sockets = true;
    else if (v === "--pitch") a.pitch = Number(val());
    else if (v === "--yaw") a.yaw = Number(val());
    else if (v === "--dirs") a.dirs = Number(val());
    else if (v === "--size") a.size = Number(val());
    else if (v === "--bg") a.bg = parseBgColor(val());
    else if (v === "--labels") a.labels = true;
    else if (v === "--up") {
      const u = val().toLowerCase();
      if (u !== "y" && u !== "z") throw new PxError(`--up must be "z" or "y", got ${JSON.stringify(u)}`);
      a.up = u;
    }
    else if (v === "--renders") a.renders = val();
    else if (v === "--brief") a.brief = true;
    else if (v === "--trim") a.trim = true;
    else if (v === "--anchor") a.anchor = true;
    else if (v === "--parts") a.parts = true;
    else if (v === "--pixels") a.pixels = true;
    else if (v === "--metrics") a.metrics = true;
    else if (v === "--beats") a.beats = true;
    else if (v === "--own") a.own = true;
    else if (v === "--quiet" || v === "-q") a.quiet = true;
    else if (v === "--cols") {
      const n = Number(val());
      if (!Number.isInteger(n) || n < 1) throw new PxError(`--cols must be a whole number >= 1, got ${argv[i]}`);
      a.cols = n;
    }
    else if (v === "--check") a.check = val();
    else if (v === "--frame") a.frame = Number(val());
    else if (v === "--frames") { const f = val().trim(); if (f === "all") a.allFrames = true; else a.frames = framesFrom(f); }
    else if (v === "--vs") a.vs = val();
    else if (v === "--list") a.list = true;
    else if (v === "--all") a.all = true;
    else if (v === "--every") a.every = Number(val());
    else if (v === "--readings") a.readings = true;
    else if (v === "--edges") a.edges = true;
    else if (v === "--motion") a.motion = true;
    else if (v === "--focus") a.focus = parseFocus(val());
    else if (v === "--fix") a.fix = true;
    else if (v === "--id") a.id = val();
    else if (v === "--find") a.find = val();
    else if (v === "--json") a.json = true;
    else if (v === "--dry") a.dry = true;
    else if (v === "--allow") a.allow = val().split(",").map((s) => s.trim()).filter(Boolean);
    else if (v === "--profile") a.profile = true;
    else if (v === "--world") a.world = true;
    else if (v === "--no-cache") process.env.PXL_CACHE = "0";
    else if (v === "--gpu") a.gpu = true;
    else if (v === "--gpu-adapter") { a.gpu = true; a.gpuAdapter = val(); }
    else if (v === "--gpu-list") a.cmd = "gpu-list";
    else if (v === "--colors") a.colors = Number(val());
    else if (v === "--to") {
      const m = /^(\d+)x(\d+)$/.exec(val().trim());
      if (!m) throw new PxError("--to needs WxH (e.g. --to 320x180)");
      a.to = [Number(m[1]), Number(m[2])];
    }
    else if (v === "--from") a.from = Number(val());
    else if (v === "--seconds") a.seconds = Number(val());
    else if (v === "--fps") a.fps = Number(val());
    else if (v === "--px") { a.px = Number(val()); if (!(Number.isInteger(a.px) && a.px >= 1 && a.px <= 64)) throw new PxError(`--px is the size of a pixel in the picture, a whole number 1..64, got ${a.px}`); }
    else if (v === "-h" || v === "--help") a.cmd = "usage";
    else if (v.startsWith("--")) throw new PxError(`unknown flag ${v}\n\n${USAGE}`);
    else if (!a.cmd) a.cmd = v;
    else if (!a.file) a.file = v;
    else a.rest.push(v);
  }
  return a;
}

/** `--frames 0,4,8` or `0-17` or both (`0-3,12`), as frame numbers. */
function framesFrom(spec: string): number[] {
  return spec.split(",").flatMap((part) => {
    const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(part);
    if (m) { const [a, b] = [Number(m[1]), Number(m[2])]; return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a <= b ? a + i : a - i)); }
    const n = Number(part.trim());
    if (!Number.isInteger(n) || n < 0) throw new PxError(`--frames takes frame numbers, ranges or all (e.g. --frames 0,4,8 or 0-17): not "${part.trim()}"`);
    return [n];
  });
}
// a picture or a clip given to shot instead of an asset: read like study reads it
const MEDIA = /\.(png|gif|jpe?g|webp|bmp|mp4|webm|mov|mkv|avi)$/i;
// a 3D reference model given to shot / study: rendered as an orthographic multi-angle turnaround
const MODEL3D = /\.(glb|obj|stl)$/i;
const BLEND3D = /\.blend$/i;
/** 100, 100, 100, 300 -> "100x3, 300": a clip's frame times, as a row of them reads. */
const runs = (v: number[]) => v.reduce<[number, number][]>((r, x) => { const l = r[r.length - 1]; if (l && l[0] === x) l[1]++; else r.push([x, 1]); return r; }, []).map(([x, k]) => (k > 1 ? `${x}x${k}` : `${x}`)).join(", ");
/** An art file's name, for what a look keeps for the next one (two files' "meadow" in one out dir). */
const fileTag = (f: string) => basename(f).replace(/\.(px\.)?[jt]s$/, "").replace(/[^\w.-]/g, "_");
/** Cells in rows of `cols` at most: a long clip as lines of frames, not one strip. */
const wrapRow = (imgs: Img[], regions: (number[] | undefined)[], cols = 12, bg?: number) => (imgs.length <= cols || regions.length > 1 ? cellRow(imgs, regions, bg) : stack(Array.from({ length: Math.ceil(imgs.length / cols) }, (_, r) => cellRow(imgs.slice(r * cols, (r + 1) * cols), regions, bg))));

/** Normalize Git Bash / MSYS POSIX drive paths (`/c/foo/bar` -> `C:/foo/bar`) on Windows, including `path:asset` specs. */
export function normWinSpec(s: string): string {
  if (process.platform !== "win32") return s;
  return s.replace(/^\/([a-zA-Z])\/(.*)$/, (_, d: string, rest: string) => `${d.toUpperCase()}:/${rest}`);
}

export async function main(argv: string[]): Promise<number> {
  let a: Args;
  try { a = parse(argv); } catch (e) { console.error(wrap(e).message); return 2; }
  if (a.cmd === "gpu-list") {
    const info = listGpuAdapters();
    if (info.missing) {
      console.log(`addon: not installed (${info.error})`);
      console.log("recommended: CPU (use pure() for 3D disk cache + threads, --only / --no-preview / --every while iterating; pxl help gpu)");
      return 0;
    }
    if (info.error) {
      console.error(`pxl --gpu-list: ${info.error}`);
      return 1;
    }
    console.log(`addon: ${info.path}`);
    if (!info.adapters.length) {
      console.log("no compatible GPU adapters found");
    } else {
      for (const ad of info.adapters) {
        const feats = [
          ad.hasPipelineCache ? "PIPELINE_CACHE" : null,
          ad.hasF64 ? "SHADER_F64" : null,
        ].filter(Boolean).join(", ") || "none";
        console.log(`  [${ad.backend}] ${ad.name} (${ad.deviceType}, features: ${feats})`);
      }
    }
    const rec = recommendGpu(info.adapters);
    console.log(`recommended: ${rec.note}`);
    return 0;
  }
  if (a.cmd === "help") {
    // the reference looked up, not read: an index, or what it says about one name
    console.log(help(a.file, { all: a.all, usage: USAGE }) + (a.file ? "" : "\n\nCommands: pxl build | serve | ascii | list | steps | describe | inspect | edit | check | shot | compare | blind | study | mcp | lib | help (pxl --help for their options)"));
    return 0;
  }
  if (a.cmd === "mcp") {
    return await startMcpServer();
  }
  if (a.cmd === "lib") {
    // no art file: the library's own
    try {
      const out = a.file === "draft" ? libDraft(a.rest[0], { cell: a.cell, genre: a.genre }, typeof a.out === "string" ? normWinSpec(a.out) : undefined) : a.file ? libCard(a.file) : libList({ genre: a.genre, cell: a.cell, all: a.all });
      for (const l of out) console.log(l);
      return 0;
    } catch (e) { console.error("error: " + wrap(e).message); return 1; }
  }
  if (!a.cmd || a.cmd === "usage" || !a.file) {
    console.log(USAGE);
    return a.cmd === "usage" ? 0 : 2;
  }
  if (a.gpu) {
    enableGpu({ adapter: a.gpuAdapter ?? process.env.PXL_GPU_ADAPTER, backend: process.env.PXL_GPU_BACKEND, quiet: a.quiet });
  } else {
    enableGpuFromEnv(a.quiet);
  }
  const file = resolve(normWinSpec(a.file));
  const outDir = typeof a.out === "string" ? resolve(normWinSpec(a.out)) : join(dirname(file), "out");
  try {
    switch (a.cmd) {
      case "build": {
        const build = () => { const p = loadProject(file, { wholeWorld: a.world }); startWorkers(p, file, { wholeWorld: a.world }, "build"); return { p, r: writeOutputs(p, outDir, { only: a.only, all: a.all, preview: a.preview, scale: a.scale, aseprite: a.aseprite, godot: a.godot, every: a.every, share: a.share, shareBg: a.bg }) }; };
        let report = "";
        const { p, r } = a.profile ? await profiled(build).then(({ result, profile, left }) => { report = profileReport(profile, [file, ...result.p.files], result.r.times, left, result.p.offWhy, result.p.made, 10, result.r.fileWrites); return result; }) : build();
        for (const l of p.logsOut) console.log(`log: ${l}`);
        for (const w of p.warnings) console.error(`warning: ${w.loc ? w.loc + ": " : ""}${w.msg}`);
        if (a.quiet) {
          for (const l of r.lines) if (/ -- static:/.test(l)) console.log(l);
        } else if (a.only || a.list || r.lines.length <= 12) for (const l of r.lines) console.log(l);
        else {
          // a whole file: what it wrote, counted (a rig file makes hundreds of parts and poses), and
          // the lines that carry a note
          const kinds = new Map<string, number>();
          for (const l of r.lines) kinds.set(l.split(" ")[0], (kinds.get(l.split(" ")[0]) ?? 0) + 1);
          for (const l of r.lines) if (/ -- |\(tiled: /.test(l)) console.log(l);
          console.log(`${r.lines.length} written: ${[...kinds].map(([k, n]) => `${n} ${k}${n > 1 ? "s" : ""}`).join(", ")} (--list: one line each)`);
        }
        if (!a.quiet && r.left) console.log(`(${r.left} defined by its includes not written: --only names them, --all writes them)`);
        for (const e of r.errors) console.error("error: " + e.message);
        if (report) console.log(report);
        const tail = a.quiet ? ` (${r.lines.length} written${r.errors.length ? `, ${r.errors.length} error${r.errors.length > 1 ? "s" : ""}` : ""})` : r.errors.length ? ` (${r.errors.length} error${r.errors.length > 1 ? "s" : ""})` : "";
        console.log(`-> ${outDir}${tail}`);
        return r.errors.length ? 1 : 0;
      }
      case "ascii": {
        if (a.only) throw new PxError("ascii takes asset names positionally, not --only: pxl ascii <file> <name> [<name> ...]");
        if (!a.rest.length) throw new PxError("ascii needs an asset name: pxl ascii <file> <name> [<name> ...]");
        if (a.at && a.at.length !== 4) throw new PxError("ascii --at needs a region x,y,w,h (e.g. --at 0,10,20,24)");
        const p = loadProject(file);
        const ao = a.anchor || a.trim || a.at ? { ...(a.anchor ? { anchor: true } : {}), ...(a.trim ? { trim: true } : {}), ...(a.at ? { at: a.at as [number, number, number, number] } : {}) } : undefined;
        a.rest.forEach((name, idx) => {
          if (a.rest.length > 1) console.log(`${idx > 0 ? "\n" : ""}=== ${name} ===`);
          const pal = p.assets.get(name)?.pal ?? p.pal, swap: Record<string, unknown> = {};
          // the swaps along its bases (a flip of a recolored walk): the keys they gave their colors
          for (let d = p.assets.get(name), i = 0; d && i < 8; d = typeof d.opts.base === "string" ? p.assets.get(d.opts.base) ?? p.assets.get((d.ns ?? "") + d.opts.base) : undefined, i++) Object.assign(swap, d.opts.swap, swap);
          const show = (img: Img) => (a.parts ? asciiParts(img, ao) : ascii(img, pal, swap, ao));
          if (a.frame !== undefined) console.log(`frame ${a.frame}\n${show(p.image(name, 0, frameTime(p, name, a.frame)))}`);
          else if (p.assets.get(name)?.kind === "anim")
            p.drawn(name).forEach((f, i) => console.log(`frame ${i} (${f.ms}ms)\n${show(f.img)}\n`));
          else console.log(show(p.image(name)));
        });
        return 0;
      }
      case "study": {
        // 3D reference model (.stl, .glb, .obj, .blend): orthographic turnaround + proportion & height-band study
        if (MODEL3D.test(file) || BLEND3D.test(file)) {
          let target = file, tmpDir: string | undefined;
          try {
            if (BLEND3D.test(file)) {
              tmpDir = mkdtempSync(join(tmpdir(), "pxl-blend-"));
              target = join(tmpDir, "export.glb");
              exportBlendToGlb(file, target, { frame: a.frame });
            }
            const r = studyModel3d(target, { up: a.up, pitch: a.pitch, yaw: a.yaw, dirs: a.dirs, size: a.size, bg: a.bg });
            // Preserve the original filename in header when exported from .blend
            if (BLEND3D.test(file) && r.text.length) r.text[0] = r.text[0].replace(basename(target), basename(file));
            if (a.out === false) { for (const l of r.text) console.log(l); return 0; }
            const name = basename(file).replace(/\.(stl|glb|obj|blend)$/i, "").replace(/[^\w.-]+/g, "_");
            const dir = join(typeof a.out === "string" ? resolve(normWinSpec(a.out)) : join(dirname(file), "out"), "_study");
            mkdirSync(dir, { recursive: true });
            const sheetPath = join(dir, `${name}.png`), hexPath = join(dir, `${name}.hex`);
            writePng(sheetPath, r.sheet);
            writeFileSync(hexPath, r.palette.map((c) => toHex(c).slice(1, 7)).join("\n") + "\n");
            for (const l of r.text) console.log(l);
            console.log(`\nFILES\n  ${sheetPath}: orthographic turnaround sheet\n  ${hexPath}: model material palette`);
            return 0;
          } finally { if (tmpDir) rmSync(tmpDir, { recursive: true, force: true }); }
        }
        const m = readMedia(file, { at: a.at, from: a.from, seconds: a.seconds, fps: a.fps, px: a.px });
        const name = basename(file).replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_");
        if (a.beats) {
          const beats = extractBeats(name, m.frames, m.ms);
          if (a.out === false) { console.log(JSON.stringify(beats, null, 2)); return 0; }
          const dir = join(a.out ?? join(dirname(file), "out"), "_study");
          mkdirSync(dir, { recursive: true });
          const beatsPath = join(dir, `${name}_beats.json`);
          writeFileSync(beatsPath, JSON.stringify(beats, null, 2) + "\n");
          for (const l of formatBeatsSummary(beats)) console.log(l);
          console.log(`\nFILES\n  ${beatsPath}: timing-only frame energy, holds, and beat labels`);
          return 0;
        }
        const r = study({ name, frames: m.frames, ms: m.ms, kind: m.kind, drawnAt: m.drawnAt }, { colors: a.colors, to: a.to, px: a.px, region: a.at ? [a.at[0], a.at[1]] : undefined });
        // --no-out: the text only, no files written
        if (a.out === false) { for (const l of r.text) console.log(l); return 0; }
        const dir = join(a.out ?? join(dirname(file), "out"), "_study");
        mkdirSync(dir, { recursive: true });
        const pic = join(dir, `${name}${r.pixelArt ? "_1x" : "_px"}.png`), sheetPath = join(dir, `${name}.png`), hexPath = join(dir, `${name}.hex`);
        writePng(sheetPath, r.sheet); writePng(pic, r.picture);
        const piecesPng = join(dir, `${name}_pieces.png`), piecesJson = join(dir, `${name}_pieces.json`);
        if (r.pieces) { writePng(piecesPng, r.pieces.sheet); writeFileSync(piecesJson, JSON.stringify(r.pieces.json)); r.pieces.strips.forEach((s, i) => writePng(join(dir, `${name}_piece${i + 1}.png`), s)); }
        writeFileSync(hexPath, r.palette.map((c) => toHex(c).slice(1, 7)).join("\n") + "\n");
        for (const l of r.text) console.log(l);
        for (const l of ["", "FILES", `  ${sheetPath}: the sheet (the picture; ${r.pixelArt ? "its techniques marked; " : ""}its edges and vanishing points; the ramps${m.frames.length > 1 ? "; frames; the flow" : ""})`, `  ${pic}: ${r.pixelArt ? "the drawing at 1x" : "the translation, to draw over"}`, `  ${hexPath}: the palette, ramp by ramp, dark to light`, ...(r.pieces ? [`  ${piecesPng}: each piece alone, numbered as in PIECES, its background taken away`, `  ${join(dir, `${name}_piece<N>.png`)}: each piece's frames in a strip (a whole cycle when it has one), clear behind it`, `  ${piecesJson}: each piece's kind and its box in every frame (its track)`] : [])]) console.log(l);
        return 0;
      }
      case "list": {
        const lo = { own: a.own, find: a.find === undefined ? undefined : [a.find, ...a.rest].join(" ") };
        let lines: string[];
        try { lines = listProject(loadProject(file), lo); } catch (e) { lines = listText(file, (e as Error).message.split("\n")[0], lo); }
        for (const l of lines) console.log(l);
        return 0;
      }
      case "describe": {
        if (a.at && a.at.length !== 4) throw new PxError("describe --at needs a region x,y,w,h (e.g. --at 120,140,40,30)");
        const at = a.at as [number, number, number, number] | undefined;
        let name: string, b: BuildOut, pal: Palette, frames: BuildOut[] | undefined, frameMs: number[] | undefined, note: string | undefined, world: World | undefined, extra: string[] | undefined;
        if (/\.png$/i.test(file)) {
          // any image: its colors get index keys, most common first (past 62 they show as "~")
          let img: Img;
          try { img = decodePng(readFileSync(file)); } catch (e) { throw new PxError(`${a.file}: ${(e as Error).message}`); }
          const n = new Map<Color, number>();
          for (const c of img.data) if (c !== TRANSPARENT) n.set(c, (n.get(c) ?? 0) + 1);
          name = basename(file);
          if (n.size > 64 && !img.data.some((c) => c === TRANSPARENT)) {
            // many colors (a lit render, a painting): read it in 32, or every pixel is its own patch
            const from = n.size;
            img = reduceColors(img, 32);
            n.clear();
            for (const c of img.data) n.set(c, (n.get(c) ?? 0) + 1);
            note = `(read in ${n.size} colors, reduced from ${from})`;
          }
          b = { img, layers: [], placements: [] };
          pal = Palette.fromColors([...n].sort((x, y) => y[1] - x[1]).slice(0, 62).map(([c]) => c));
        } else {
          name = a.rest[0];
          if (!name) throw new PxError("describe needs an asset name: pxl describe <file> <name> [--cell N] [--at x,y,w,h] [--diff]");
          const p = loadProject(file, { trace: true });
          const def = p.assets.get(name);
          if (!def) throw new PxError(`unknown asset '${name}'`);
          b = a.frame ? p.traceFrame(name, frameTime(p, name, a.frame)) : p.build(name, 0, 0);
          pal = def.pal;
          world = def.opts.world;
          const rig = p.rigs.get(name);
          if (rig) extra = rigLines(rig, { has: (part) => p.has(part), image: (part, flip) => (flip ? p.image(part).flip("x") : p.image(part)) }, rampSteps(def.pal));
          if (b.anim) {
            const fl = p.frames(name, 0, 64);
            frames = fl.map((f) => p.build(name, 0, f.t));
            frameMs = fl.map((f) => f.ms);
          }
        }
        // each describe keeps what it saw in <out>/_describe; --diff compares with the last one
        const keep = join(outDir, "_describe", `${fileTag(file)}.${name.replace(/[^\w.-]/g, "_")}`);
        let prev: Snapshot | undefined;
        if (a.diff) {
          if (!existsSync(keep + ".json")) console.log(`(no earlier describe of ${name} in ${join(outDir, "_describe")}: this one is kept for the next --diff)\n`);
          else prev = { objects: JSON.parse(readFileSync(keep + ".json", "utf8")).objects, img: decodePng(readFileSync(keep + ".png")), unlit: decodePng(readFileSync(keep + ".unlit.png")) };
        }
        const r = describe(name, b, pal, { cell: a.cell === undefined ? undefined : Number(a.cell), at, frames, frameMs, prev, note, brief: a.brief, world, extra, frame: a.frame });
        console.log(r.text);
        if (a.out !== false) {
          writePng(keep + ".png", r.snap.img);
          writePng(keep + ".unlit.png", r.snap.unlit);
          writeAtomic(keep + ".json", JSON.stringify({ name, time: new Date().toISOString(), objects: r.snap.objects }, null, 1) + "\n");
        }
        return 0;
      }
      case "inspect": {
        const [scene, ...words] = a.rest;
        if (!scene) throw new PxError("inspect needs a scene: pxl inspect <file> <scene> [--id x | --find words] [--frame N] [--json]");
        // --find cat crates, unquoted: the words after the scene are --find's too
        if (words.length && a.find === undefined) throw new PxError(`inspect takes one scene, got ${a.rest.join(" ")} (words to look for: --find "${words.join(" ")}")`);
        console.log(inspect(file, scene, { id: a.id, json: a.json, frame: a.frame, find: a.find === undefined ? undefined : [a.find, ...words].join(" ") }));
        return 0;
      }
      case "edit": {
        const [name, spec] = a.rest;
        if (!name || !spec) throw new PxError(`edit needs a scene and the edits: pxl edit <file> <scene> <edits.json | '{ "op": "move", "target": "lantern_2", "by": [-3, 0] }'>`);
        let given: unknown;
        try { given = JSON.parse(/^\s*[[{]/.test(spec) ? spec : readFileSync(resolve(spec), "utf8")); }
        catch (e) { throw new PxError(`edit: the edits are JSON, inline or a file: ${(e as Error).message}`); }
        const r = edit(file, name, given, { frame: a.frame, dry: a.dry, allow: a.allow });
        for (const l of r.lines) console.log(l);
        return r.ok ? 0 : 1;
      }
      case "steps": {
        const name = a.rest[0];
        if (!name) throw new PxError("steps needs an asset name: pxl steps <file> <name> [--at x,y] [--frame N] [--sheet]");
        const p = loadProject(file, { trace: true });
        const def = p.assets.get(name);
        const t0 = a.frame !== undefined ? frameTime(p, name, a.frame) : 0;
        const b = a.frame !== undefined ? p.traceFrame(name, t0) : p.build(name);
        if (!def || !b.trace) throw new PxError(`no painting log for '${name}'`);
        const label = (s: string) => (s.length > 48 ? s.slice(0, 47) + "…" : s).padEnd(48);
        const row = (n: number, text: string, loc: string | undefined, info: string) =>
          console.log(`${String(n).padStart(4)}  ${label(text)}  ${(loc ?? "").padEnd(22)}  ${info}`);
        const final = { w: b.img.w, h: b.img.h }, frameNote = b.anim ? `, frame ${a.frame ?? 0}` : "";
        if (a.at) {
          const [x, y] = a.at;
          if (x >= final.w || y >= final.h) throw new PxError(`(${x}, ${y}) is outside ${name} (${final.w}x${final.h})`);
          const dumpAt = (curName: string, cx: number, cy: number, ct: number, header: string, depth: number, firstBuild?: BuildOut) => {
            const cdef = p.assets.get(curName);
            if (!cdef) return;
            const cb = firstBuild ?? p.traceFrame(curName, ct);
            if (!cb.trace) return;
            const cf = { w: cb.img.w, h: cb.img.h };
            if (cx < 0 || cy < 0 || cx >= cf.w || cy >= cf.h) { console.log(`${header} (outside ${curName} ${cf.w}x${cf.h})`); return; }
            const crev = cdef.pal.reverse();
            const ckey = (c: Color) => (c === TRANSPARENT ? "." : crev.get(c) ?? toHex(c));
            const cvia = (from: Color, to: Color, lbl: string) => {
              if (from === TRANSPARENT || !cdef.pal.ramps.length || !/^(shade|light)\(| in (shade|light) layer '/.test(lbl)) return "";
              const path = cdef.pal.stepPath(from, to, -1) ?? cdef.pal.stepPath(from, to, 1);
              return path ? `  (${path})` : "";
            };
            console.log(header);
            let prev: Color = TRANSPARENT, lost = false, last = "", hits = 0;
            replay(cb.trace, (s, img) => {
              const i = mapPixel(cx, cy, cf, s.w, s.h);
              if (i === undefined) {
                if (!lost) row(s.n, s.label, s.loc, "(canvas cropped here: the pixel can't be followed)");
                lost = true;
                return;
              }
              lost = false;
              if (img.data[i] !== prev) { row(s.n, s.label, s.loc, `-> ${ckey(img.data[i])}${cvia(prev, img.data[i], s.label)}`); last = s.label; hits++; }
              prev = img.data[i];
            });
            if (!hits && cdef.opts.base) console.log("  (unchanged from base)");
            // a 3D thing's named part there (surface(), voxels(), volume(), splats(), decal(), stamp, or a swap/flip over one)
            const pk = cb.img.parts?.ids[cy * cf.w + cx] ?? -1;
            if (pk >= 0 && (!last || /^(surface|voxels|volume|splats|decal|draw3d|stamp)\(|^(swap|flip|rot|mirror)\b/.test(last))) console.log(`part: ${cb.img.parts!.names[pk]}`);
            // the placement on top there, as describe names it (a shadow or a light only changes what is under it)
            const blended = new Set(cb.layers.filter((l) => l.how === "blended").map((l) => l.name));
            const on = cb.placements.filter((q) => !blended.has(q.layer ?? "") && cx >= q.x && cy >= q.y && cx < q.x + q.img.w && cy < q.y + q.img.h && q.img.data[(cy - q.y) * q.img.w + cx - q.x] !== TRANSPARENT).at(-1);
            if (on) console.log(`placement: ${labelOf(on, cb.placements.filter((q) => q.name === on.name && q.layer === on.layer))}${on.id ? ` (${on.name})` : ""} @${on.layer ?? "-"}`);
            const baseOpt = cdef.opts.base;
            if (depth < 8 && typeof baseOpt === "string") {
              const o = cdef.opts;
              if (o.crop || o.rot || o.angle || o.shrink || o.outline || o.outline8 || o.ink) return;
              const bName = p.assets.has(baseOpt) ? baseOpt : (cdef.ns ?? "") + baseOpt;
              if (!p.assets.has(bName)) return;
              let bx = cx, by = cy;
              if (o.flip?.includes("x")) bx = cf.w - 1 - bx;
              if (o.flip?.includes("y")) by = cf.h - 1 - by;
              if (cdef.mirror) bx = cf.w - 1 - bx;
              const bt = o.frame !== undefined ? frameTime(p, bName, o.frame) : ct;
              const xform = [o.flip ? `flip ${o.flip}` : "", cdef.mirror ? "mirror" : "", o.frame !== undefined ? `frame ${o.frame}` : ""].filter(Boolean).join(", ");
              dumpAt(bName, bx, by, bt, `from base ${bName} pixel (${bx}, ${by})${xform ? ` (${xform})` : ""}:`, depth + 1);
            }
          };
          dumpAt(name, x, y, t0, `${name} pixel (${x}, ${y}): the steps that changed it${frameNote}`, 0, b);
          return 0;
        }
        console.log(`${name}: ${b.trace.frames.length} steps (${def.kind} ${final.w}x${final.h}${frameNote})`);
        // A sheet holds up to 120 steps: every k-th one (and the last) when there are more.
        const thumbs: { n: number; img: Img }[] = [], total = b.trace.frames.length, every = Math.ceil(total / 120);
        replay(b.trace, (s, img) => {
          const at = s.box ? `${s.changed}px at ${s.box.x},${s.box.y} ${s.box.w}x${s.box.h}` : "no change";
          row(s.n, s.label, s.loc, !s.fresh ? at : s.n === 1 ? `${at} (canvas ${s.w}x${s.h})` : `canvas resized to ${s.w}x${s.h}`);
          if (a.sheet && ((s.n - 1) % every === 0 || s.n === total)) thumbs.push({ n: s.n, img: img.copy() });
        });
        if (a.sheet) {
          const path = join(outDir, "_preview", name + "_steps.png"), sheet = stepSheet(thumbs);
          writePng(path, preview(sheet, Math.max(1, Math.min(3, Math.floor(2400 / Math.max(sheet.w, sheet.h))))));
          console.log(`-> ${path}${every > 1 ? ` (every ${every}th of ${total} steps)` : ""}`);
        }
        return 0;
      }
      case "check": {
        const runCheck = () => {
          const p = loadProject(file, { checksOnly: true });
          startWorkers(p, file, { checksOnly: true }, "check");
          return { p, r: checkProject(p, { names: a.rest.length ? a.rest : undefined, frame: a.frame, file: basename(file), readings: a.readings, fix: a.fix, edges: a.edges, motion: a.motion }) };
        };
        let report = "";
        const { p, r } = a.profile ? await profiled(runCheck).then(({ result, profile, left }) => { report = profileReport(profile, [file, ...result.p.files], [], left, result.p.offWhy, result.p.made); return result; }) : runCheck();
        for (const l of [...r.lines, ...r.notes]) console.log(l);
        // --fix: each failing rule's number written into the file, where the part's spec is written there
        if (r.fixes) {
          let src = readFileSync(file, "utf8"), wrote = 0;
          for (const f of r.fixes) {
            if (f.held) { console.log(`fix: ${f.text}: holds after the changes above`); continue; }
            // a scene's rule: a placement moved (written below, once checked rebuilt), or why not
            if (f.why || f.move) { console.log(`fix: ${f.text}: ${f.why ?? `${f.move!.part}'s ${f.move!.label} ${f.move!.by > 0 ? "+" : ""}${f.move!.by} px`}`); continue; }
            if (!f.knob) { console.log(`fix: ${f.text}: no one number of its parts makes it hold`); continue; }
            const k = f.knob, what = `${k.part} ${k.key === "at" ? `at[${k.i}]` : k.key === "beside" ? "beside's gap" : k.key} ${+k.value.toFixed(3)} -> ${f.to}`, next = setKnobInSource(src, k, f.to!);
            if (next === undefined) { console.log(`fix: ${f.text}: ${what} (not written: its spec isn't written out once in ${basename(file)}; change it by hand)`); continue; }
            src = next; wrote++;
            console.log(`fix: ${f.text}: ${what}`);
          }
          if (wrote) { writeFileSync(file, src); console.log(`fix: wrote ${wrote} change${wrote > 1 ? "s" : ""} to ${basename(file)}; check again`); }
          for (const l of writeMoves(file, p, r, a.frame)) console.log(l);
        }
        console.log(`${r.warnings ? `${r.warnings} warning${r.warnings > 1 ? "s" : ""}` : "no warnings"}${r.notes.length ? `, ${r.notes.length} to look at` : ""} (checked ${r.checked}${a.frame ? `, at frame ${a.frame}` : ""})`);
        console.log(r.coverage);
        if (r.readings) console.log(["", "readings (each placement's lit side against its light, and each genre's \"own\" line's room against its ground, warning or not):", ...r.readings.map((l) => "  " + l), r.tally].join("\n"));
        if (report) console.log(report);
        return r.warnings ? 1 : 0;
      }
      case "blender": {
        const isBlend = BLEND3D.test(file), isGlb = /\.glb$/i.test(file);
        if (!isBlend && !isGlb) throw new PxError("blender takes a .blend file (exports .glb) or a .glb file (imports into .blend): pxl blender <in.blend|in.glb> [--out FILE] [--pitch N] [--frame N] [--renders DIR] [--dry]");
        const mode = isBlend ? "export" : "import";
        const defaultOut = isBlend ? file.replace(/\.blend$/i, ".glb") : file.replace(/\.glb$/i, ".blend");
        const outPath = typeof a.out === "string" ? resolve(normWinSpec(a.out)) : defaultOut;
        const r = isBlend
          ? exportBlendToGlb(file, outPath, { frame: a.frame, pitch: a.pitch, renders: a.renders ? resolve(normWinSpec(a.renders)) : undefined, dirs: a.dirs, size: a.size, dry: a.dry })
          : importGlbToBlend(file, outPath, { pitch: a.pitch, dry: a.dry });
        if (r.dry) console.log(`[dry] ${r.bin} ${r.args.map((x) => (/\s/.test(x) ? JSON.stringify(x) : x)).join(" ")}`);
        else console.log(`-> ${r.out} (blender ${mode} from ${basename(file)})`);
        return 0;
      }
      case "shot": {
        // 3D reference model (.glb / .obj / .stl / .blend): orthographic multi-angle turnaround + proportions summary
        if (MODEL3D.test(file) || BLEND3D.test(file)) {
          let target = file, tmpDir: string | undefined;
          try {
            if (BLEND3D.test(file)) {
              tmpDir = mkdtempSync(join(tmpdir(), "pxl-blend-"));
              target = join(tmpDir, "export.glb");
              exportBlendToGlb(file, target, { frame: a.frame });
            }
            const model = loadModel3d(target, { up: a.up });
            const { img, labels, pitch, size } = renderModelTurnaround(model, { pitch: a.pitch, yaw: a.yaw, dirs: a.dirs, size: a.size, bg: a.bg });
            const sheet = a.grey ? stack([img, greyRow(img)]) : img;
            const k = a.scale ?? 1;
            const direct = typeof a.out === "string" && /\.png$/i.test(a.out) ? resolve(normWinSpec(a.out)) : undefined;
            const stem = basename(file).replace(/\.(glb|obj|stl|blend)$/i, "").replace(/[^\w.-]/g, "_");
            const path = direct ?? join(outDir, "_shot", `${stem}_turnaround.png`);
            writePng(path, k > 1 ? sheet.scale(k) : sheet);
            const dx = model.max[0] - model.min[0], dy = model.max[1] - model.min[1], dz = model.max[2] - model.min[2];
            const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : "0.00");
            if (a.quiet) {
              console.log(`-> ${path} (${labels.join(",")}; ${k}x; W/H=${fmt(dz ? dx / dz : 0)}, D/H=${fmt(dz ? dy / dz : 0)}, D/W=${fmt(dx ? dy / dx : 0)})`);
            } else {
              console.log(`-> ${path} (3D turnaround: ${labels.join(", ")}; pitch ${pitch} deg, ${size}px${a.up ? `, ${a.up}-up` : ""}${a.grey ? "; below: values" : ""}; ${k}x)`);
              const matCount = model.format?.startsWith("stl") ? model.mats.length : Math.max(1, model.mats.length - 1);
              console.log(`${basename(file)}: ${model.vertices} vertices, ${model.triangles} triangles, ${matCount} material${matCount === 1 ? "" : "s"}${model.textures ? ` (${model.textures} textured)` : ""}`);
              console.log(`bounds (W x D x H): ${fmt(dx)} x ${fmt(dy)} x ${fmt(dz)}  (ratios: W/H=${fmt(dz ? dx / dz : 0)}, D/H=${fmt(dz ? dy / dz : 0)}, D/W=${fmt(dx ? dy / dx : 0)})`);
              if (model.format?.startsWith("stl")) {
                const st = analyzeMesh(model);
                console.log(`stl (${model.format.slice(4)}): ${st.watertight ? `watertight (vol ${st.volume.toFixed(2)}, area ${st.area.toFixed(2)})` : `${st.boundaryEdges} boundary, ${st.nonManifoldEdges} non-manifold edges (area ${st.area.toFixed(2)})`}; symmetry ${Math.round(st.symmetry * 100)}%`);
              }
            }
            return 0;
          } finally { if (tmpDir) rmSync(tmpDir, { recursive: true, force: true }); }
        }
        // what to shoot: assets of this file, another's (`other.px.js:name`), or any picture or clip
        // (`a.png`, `ref.gif`, a JPEG, a video: a clip shows all its frames, drawn larger it is read at 1x)
        // (a row's own frame: clip.gif@82, other.px.js:name@3; a+b joins labelled cells side by side on one row)
        const bare = (e: string) => e.replace(/@\d+$/, ""), png = MEDIA.test(bare(file)), entries = png ? [file, ...a.rest] : a.rest;
        if (!entries.length) throw new PxError("shot needs an asset name: pxl shot <file> <name> [<name> | <other.px.js>:<name> | <image or clip> ...] [--frames a,b | a-b | all] [--at x,y,w,h ...] [--cols N] [--scale N] [--vs rev] [--diff]");
        if (a.ats.some((r) => r.length !== 4)) throw new PxError("shot --at needs a region x,y,w,h (e.g. --at 120,140,40,30)");
        if (a.diff && !a.vs && ((entries.length !== 2 && !(entries.length === 1 && !png && a.frames?.length === 2)) || a.ats.length > 1)) throw new PxError("shot --diff compares with another version (--vs <git rev | file>), two rows of one size (two names, name other.px.js:name or two PNGs, one region), or two frames of one asset (--frames 0,N: its loop's seam)");
        const regions = a.ats.length ? a.ats : [undefined];
        const isPackExpr = (e: string) => e.includes("+") && !MEDIA.test(bare(e)) && !existsSync(resolve(bare(e)));
        // each name its own frames: all of its loop, or those asked for that it has (a still sprite in a
        // row of anims shows its one frame); an anim that loops has them past its loop too, drawn at their
        // time (N, its frame count: the frame one loop on, its seam), and checked where they fall in it
        const framesFor = (p: Project, name: string) => {
          const n = frameCount(p, name), asked = a.allFrames ? Array.from({ length: n }, (_, i) => i) : a.frames ?? (a.frame !== undefined ? [a.frame] : [0]);
          const have = asked.filter((f) => f < n || pastLoop(p, name));
          return have.length ? have : [0];
        };
        const looped = (p: Project, name: string, fs: number[]) => [...new Set(fs.map((f) => f % frameCount(p, name)))];
        // frames asked past the end of a clip or of an anim that doesn't loop: said, not left out in silence (an anim
        // that loops draws them, one loop on)
        const past = (n: number, fs: number[], once = "") => { const out = fs.filter((f) => f >= n); return out.length ? `it has ${n} frame${n > 1 ? "s" : ""} (0-${n - 1})${once}: ${out.join(", ")} left out` : ""; };
        const pastOf = (p: Project, name: string) => (p.assets.get(name)?.kind === "anim" && !pastLoop(p, name) ? past(frameCount(p, name), a.frames ?? (a.frame !== undefined ? [a.frame] : []), p.timeline(name)?.once ? ", played once" : "") : "");
        const boxes: Boxes | undefined = a.boxes ? { kinds: new Map(), clipped: [] } : undefined;
        const boxLine = () => boxes && `boxes: ${boxes.kinds.size ? [...boxes.kinds].map(([k, c]) => `${k} ${c}`).join(", ") : "none on these frames"}${boxes.clipped.length ? `; past the frame, clipped: ${boxes.clipped.join("; ")}` : ""}`;
        const sockets: Sockets | undefined = a.sockets ? { kinds: new Map(), coords: new Map(), clipped: [] } : undefined;
        const socketLine = () => sockets && `sockets: ${sockets.kinds.size ? [...sockets.kinds].map(([k, c]) => { const cs = sockets.coords.get(k); return `${k} ${c}${cs?.size === 1 ? ` [${[...cs][0]}]` : ""}`; }).join(", ") : "none on these frames"}${sockets.clipped.length ? `; outside the frame: ${sockets.clipped.join("; ")}` : ""}`;
        const projects = new Map<string, Project>(), proj = (f: string) => projects.get(f) ?? projects.set(f, loadProject(f, { wholeWorld: a.world })).get(f)!;
        const flushLogs = () => { for (const pr of projects.values()) for (const l of pr.logsOut) console.log(`log: ${l}`); };
        const directOut = typeof a.out === "string" && (a.gif ? /\.gif$/i.test(a.out) : /\.png$/i.test(a.out)) ? resolve(normWinSpec(a.out)) : undefined;
        // a+b side-by-side labelled rows, or --cols N packing multiple entries into one labelled contact sheet
        const hasPack = entries.some(isPackExpr);
        if (!a.gif && !a.world && (hasPack || (a.cols !== undefined && entries.length > 1))) {
          if (a.vs || a.diff) throw new PxError("shot a+b / --cols packs labelled cells into one contact sheet (not for --vs or --diff)");
          type PackCell = { img: Img; name: string; file?: string; checkNames?: string[] };
          const expandCells = (items: string[]): PackCell[] => {
            const out: PackCell[] = [];
            for (const at of items) {
              const e = normWinSpec(bare(at)), own = bare(at) !== at ? [Number(at.slice(bare(at).length + 1))] : undefined;
              if (MEDIA.test(e)) {
                const m = readMedia(resolve(e)), want = own ?? a.frames;
                const pick = (a.allFrames && !own) || (!want && m.frames.length > 1) ? m.frames.map((_, i) => i) : (want ?? [0]).filter((f) => f < m.frames.length);
                if (!pick.length) throw new PxError(`${e}: it has ${m.frames.length} frame${m.frames.length === 1 ? "" : "s"} (0-${m.frames.length - 1})`);
                out.push({ img: wrapRow(pick.map((f) => m.frames[f]), regions, 12, a.bg), name: basename(e).replace(MEDIA, "") });
                continue;
              }
              const m = /^(.+\.px\.(?:js|ts)):([^:]+)$/.exec(e), s = m ? { file: resolve(m[1]), name: m[2] } : { file, name: e };
              const p = proj(s.file);
              if (p.assets.has(s.name)) {
                const frames = own ?? framesFor(p, s.name);
                const img = frames.length > 1 || regions.length > 1
                  ? wrapRow(frames.map((f) => shotFrame(p, s.name, f, a.ref, boxes, sockets)), regions, 12, a.bg)
                  : a.at ? cellRow([shotFrame(p, s.name, frames[0], a.ref, boxes, sockets)], [a.at], a.bg)
                  : shotFrame(p, s.name, frames[0], a.ref, boxes, sockets);
                out.push({ img, name: s.name, file: s.file, checkNames: [s.name] });
                continue;
              }
              const sh = p.sheets.find((x) => x.name === s.name);
              if (sh) { out.push({ img: packedSheet(p, sh).sheet, name: s.name, file: s.file, checkNames: p.sheetNames(sh) }); continue; }
              if (p.groups.has(s.name) || s.name.includes("*")) {
                const names = [...new Set(p.candidates(s.name))], f0 = own?.[0] ?? a.frames?.[0] ?? a.frame ?? 0;
                for (const nm of names) {
                  const raw = shotFrame(p, nm, Math.min(f0, frameCount(p, nm) - 1), a.ref, boxes, sockets);
                  out.push({ img: a.at ? cellRow([raw], [a.at], a.bg) : raw, name: nm, file: s.file, checkNames: [nm] });
                }
                continue;
              }
              shotFrame(p, s.name, 0); // throws unknown asset cleanly
            }
            return out;
          };
          const rowGroups = hasPack ? entries.map((e) => expandCells(isPackExpr(e) ? e.split("+").filter(Boolean) : [e])) : [expandCells(entries)];
          const allCells = rowGroups.flat();
          const pre = commonPrefix(allCells.map((c) => c.name));
          const cols = a.cols ?? 16;
          const rows = rowGroups.map((grp) => labelledCells(grp.map((c) => ({ img: c.img, label: c.name.slice(pre.length) || c.name })), cols, a.bg));
          const sheet = a.grey ? stack([stack(rows), greyRow(stack(rows))]) : stack(rows);
          const k = a.scale ?? Math.max(1, Math.min(16, Math.floor(Math.sqrt(600000 / (sheet.w * sheet.h))), Math.floor(1568 / Math.max(sheet.w, sheet.h))));
          const path = directOut ?? join(outDir, "_shot", allCells.map((c) => c.name).join("+").replace(/[^\w.+-]/g, "_").slice(0, 100) + ".png");
          writePng(path, sheet.scale(k));
          if (a.quiet) console.log(`-> ${path} (${allCells.length} cells, ${k}x)`);
          else console.log(`-> ${path} (${allCells.length} cells in ${rows.length} row${rows.length > 1 ? "s" : ""}${pre ? `, prefix "${pre}"` : ""}${a.grey ? "; below: values" : ""}; ${k}x)`);
          if (boxes) console.log(boxLine());
          if (sockets) console.log(socketLine());
          const byFile = new Map<string, Set<string>>();
          for (const c of allCells) if (c.file && c.checkNames) {
            const set = byFile.get(c.file) ?? byFile.set(c.file, new Set()).get(c.file)!;
            for (const nm of c.checkNames) set.add(nm);
          }
          for (const [f, set] of byFile) {
            const r = checkProject(proj(f), { names: [...set] });
            for (const l of (a.quiet ? r.lines : [...r.lines, ...r.notes])) console.log(l);
            if (r.warnings) console.log(`${r.warnings} warning${r.warnings > 1 ? "s" : ""}; ${r.coverage}`);
          }
          flushLogs();
          return 0;
        }
        const flatEntries = a.gif ? entries.flatMap((e) => (isPackExpr(e) ? e.split("+").filter(Boolean) : [e])) : entries;
        type ShotEntry = { png?: string; file?: string; name: string; img?: Img; names?: string[]; members?: boolean; own?: number[] };
        const shots: ShotEntry[] = flatEntries.flatMap((at): ShotEntry[] => {
          const e = normWinSpec(bare(at)), own = bare(at) !== at ? [Number(at.slice(bare(at).length + 1))] : undefined;
          if (MEDIA.test(e)) return [{ png: resolve(e), name: basename(e).replace(MEDIA, ""), own }];
          const m = /^(.+\.px\.(?:js|ts)):([^:]+)$/.exec(e), s: ShotEntry = m ? { file: resolve(m[1]), name: m[2], own } : { file, name: e, own };
          // a sheet as it is packed; a group's or a glob's members (expanded as clips under --gif, else labelled row)
          const p = proj(s.file!);
          if (p.assets.has(s.name)) return [s];
          const sh = p.sheets.find((x) => x.name === s.name);
          if (sh) return [{ ...s, img: packedSheet(p, sh).sheet, names: p.sheetNames(sh) }];
          if (!(p.groups.has(s.name) || s.name.includes("*"))) return [s];
          const names = [...new Set(p.candidates(s.name))];
          if (a.gif) return names.map((nm) => ({ file: s.file, name: nm, own }));
          return [{ ...s, img: membersRow(p, names, s.own?.[0] ?? a.frames?.[0] ?? a.frame ?? 0, a.ref, boxes, sockets, a.cols ?? 16, a.bg), names, members: true }];
        });
        if (a.hold && !a.gif) throw new PxError("--hold is for shot --gif (holds shorter clips at their last frame instead of cutting mid-loop)");
        const writeBands = (img: Img, basePath: string, bandH: number, scale: number) => {
          const outPaths: string[] = [], count = Math.max(1, Math.ceil(img.h / bandH));
          for (let b = 0; b < count; b++) {
            const y0 = b * bandH, h = Math.min(bandH, img.h - y0);
            const band = img.sub(0, y0, img.w, h);
            const bp = `${basePath}_${b}.png`;
            writePng(bp, scale > 1 ? band.scale(scale) : band);
            outPaths.push(bp);
          }
          return outPaths;
        };
        // --bands H on a standalone image file: slice an oversized reference sprite sheet into readable horizontal bands at exact native pixels
        if (a.bands !== undefined && !a.gif && png && shots.length === 1 && "png" in shots[0]) {
          const srcPath = shots[0].png!;
          const rawImg = /\.png$/i.test(srcPath) ? decodePng(readFileSync(srcPath)) : readMedia(srcPath).frames[0];
          const cropped = a.at ? rawImg.sub(a.at[0], a.at[1], a.at[2], a.at[3]) : rawImg;
          const k = a.scale ?? 1;
          const stem = basename(srcPath).replace(/\.[^.]+$/, "").replace(/[^\w.-]/g, "_");
          const basePath = directOut ? directOut.replace(/\.png$/i, "") : typeof a.out === "string" ? join(resolve(normWinSpec(a.out)), stem) : join(outDir, "_shot", stem);
          const written = writeBands(cropped, basePath, a.bands, k);
          if (a.quiet) for (const wp of written) console.log(`-> ${wp}`);
          else console.log(`-> ${written.length} band${written.length === 1 ? "" : "s"} (${cropped.w}x${cropped.h} sliced every ${a.bands} px, ${k}x):\n${written.map((wp) => `   ${wp}`).join("\n")}`);
          return 0;
        }
        // --gif: the same things playing side by side (8 to a row, or --cols N), each its own loop on one clock as long
        // as the longest, a shorter one starting over (or held at its last frame with --hold); a cell per thing, its regions together in it.
        // With --vs <rev|file|dir>, stacks the previous version above the current one (and optional --diff below) in an animated GIF.
        if (a.gif) {
          const clipOfProject = (p: Project, nm: string) => {
            const n = frameCount(p, nm), tl = p.timeline(nm), k = Math.max(1, Math.floor(a.every ?? 1)), keep = Array.from({ length: Math.ceil(n / k) }, (_, i) => i * k), t = keep.map((f) => frameTime(p, nm, f));
            return { imgs: keep.map((f) => shotFrame(p, nm, f, a.ref, boxes, sockets)), ms: t.map((v, i) => (i + 1 < keep.length ? t[i + 1] : (tl?.loop ?? 1000)) - v) };
          };
          const syncClips = (clips: { imgs: Img[]; ms: number[] }[], hold: boolean) => {
            const loops = clips.map((c) => c.ms.reduce((x, y) => x + y, 0)), T = Math.max(...loops);
            const endOf = (i: number) => (hold ? Math.max(1, Math.floor(T / loops[i])) * loops[i] : T);
            const cuts = [...new Set(clips.flatMap((c, i) => {
              const out: number[] = [], lim = endOf(i);
              for (let st = 0; st < lim; st += loops[i]) { let t = st; for (const m of c.ms) { if (t < lim) out.push(t); t += m; } }
              if (hold && lim < T) out.push(lim);
              return out;
            }))].sort((x, y) => x - y);
            const at = (i: number, t: number) => {
              if (hold && t >= endOf(i)) return clips[i].imgs.length - 1;
              let r = t % loops[i], f = 0;
              while (r >= clips[i].ms[f] && f < clips[i].ms.length - 1) r -= clips[i].ms[f++];
              return f;
            };
            const cutMid = loops.some((L) => T % L !== 0);
            return { loops, T, cuts, at, cutMid };
          };
          if (a.vs) {
            if (shots.length !== 1 || !("file" in shots[0])) throw new PxError("shot --gif --vs compares one asset against another version: give it one asset name");
            const s = shots[0], nowClip = clipOfProject(proj(s.file!), s.name);
            const o = otherVersion(s.file!, normWinSpec(a.vs));
            let wasClip: { imgs: Img[]; ms: number[] };
            try { wasClip = o.dir ? clipFromDir(o.dir, s.name) : clipOfProject(loadProject(o.path, { wholeWorld: a.world }, o.read), s.name); } catch (e) { throw wrap(e).within(`--vs ${a.vs}`); }
            const { T, cuts, at, cutMid } = syncClips([wasClip, nowClip], !!a.hold);
            const sheets = cuts.map((t) => {
              const wasRow = cellRow([wasClip.imgs[at(0, t)]], regions, a.bg), nowRow = cellRow([nowClip.imgs[at(1, t)]], regions, a.bg);
              const rows = [wasRow, nowRow];
              if (a.diff && wasRow.w === nowRow.w && wasRow.h === nowRow.h) rows.push(diffRow(wasRow, nowRow).img);
              return stack(rows);
            });
            const k = a.scale ?? Math.max(1, Math.min(8, Math.floor(1024 / Math.max(sheets[0].w, sheets[0].h))));
            const path = directOut ?? join(outDir, "_shot", `${s.name.replace(/[^\w.-]/g, "_")}_vs.gif`);
            mkdirSync(dirname(path), { recursive: true });
            let gifInfo: { frames: number; unique: number } | undefined;
            const gif = encodeGif(sheets.map((img, i) => ({ img, ms: (cuts[i + 1] ?? T) - cuts[i] })), { scale: k, onInfo: (info) => { gifInfo = info; } });
            writeAtomic(path, gif);
            if (a.quiet) console.log(`-> ${path} (${(gif.length / 1e6).toFixed(1)} MB, ${cuts.length}f, ${k}x)`);
            else console.log(`-> ${path} (${(gif.length / 1e6).toFixed(1)} MB, ${cuts.length} frames, ${T} ms; above: ${a.vs}, below: now${a.diff ? ", bottom: what changed" : ""}; ${k}x)`);
            if (!a.quiet && !a.hold && cutMid) console.log(`hint: shorter clip cuts mid-loop at ${T} ms; pass --hold to hold its last frame instead`);
            if (gifInfo && gifInfo.frames > 1 && gifInfo.unique === 1) console.log(`warning: all ${gifInfo.frames} frames are identical (static GIF)`);
            if (boxes) console.log(boxLine());
            if (sockets) console.log(socketLine());
            flushLogs();
            return 0;
          }
          const clips = shots.map((s) => {
            if ("png" in s) { const m = readMedia(s.png!); return { imgs: m.frames, ms: m.ms }; }
            if ("img" in s) return { imgs: [s.img!], ms: [1000] };
            return clipOfProject(proj(s.file!), s.name);
          });
          const { loops, T, cuts, at, cutMid } = syncClips(clips, !!a.hold);
          const preGif = a.labels ? commonPrefix(shots.map((s) => s.name)) : "";
          const gifLabels = a.labels ? shots.map((s) => s.name.slice(preGif.length) || s.name) : [];
          const sheets = cuts.map((t) => (
            a.labels
              ? labelledCells(clips.map((c, i) => ({ img: cellRow([c.imgs[at(i, t)]], regions, a.bg), label: gifLabels[i] })), a.cols ?? 8, a.bg, true)
              : wrapRow(clips.map((c, i) => cellRow([c.imgs[at(i, t)]], regions, a.bg)), [undefined], a.cols ?? 8, a.bg)
          ));
          const k = a.scale ?? Math.max(1, Math.min(8, Math.floor(1024 / Math.max(sheets[0].w, sheets[0].h))));
          const path = directOut ?? join(outDir, "_shot", shots.map((s) => s.name).join("+").replace(/[^\w.+-]/g, "_").slice(0, 100) + ".gif");
          mkdirSync(dirname(path), { recursive: true });
          let gifInfo: { frames: number; unique: number } | undefined;
          const gif = encodeGif(sheets.map((img, i) => ({ img, ms: (cuts[i + 1] ?? T) - cuts[i] })), { scale: k, onInfo: (info) => { gifInfo = info; } });
          writeAtomic(path, gif);
          if (a.quiet) console.log(`-> ${path} (${(gif.length / 1e6).toFixed(1)} MB, ${cuts.length}f, ${k}x)`);
          else console.log(`-> ${path} (${(gif.length / 1e6).toFixed(1)} MB, ${cuts.length} frames, a loop of ${T} ms${new Set(loops).size > 1 ? `: ${loops.join(", ")} ms each, ${a.hold ? "the shorter held at their last frame" : "the shorter starting over"}` : ""}; across: ${shots.map((s) => s.name).join(", ")}; ${k}x)`);
          if (!a.quiet && !a.hold && cutMid) console.log(`hint: shorter clips cut mid-loop at ${T} ms; pass --hold to hold their last frame instead`);
          if (gifInfo && gifInfo.frames > 1 && gifInfo.unique === 1) console.log(`warning: all ${gifInfo.frames} frames are identical (static GIF)`);
          if (boxes) console.log(boxLine());
          if (sockets) console.log(socketLine());
          flushLogs();
          return 0;
        }
        // --world --every N: the scene's world once, the camera's box every N frames on it, each box what that frame shows there
        if (a.world && a.every !== undefined) {
          const s = shots[0], p = "file" in s && shots.length === 1 ? proj(s.file!) : undefined, o = p?.assets.get(s.name)?.opts;
          if (!p || !o?.camera) throw new PxError("shot --world --every N lays a scene's camera boxes on its world: give it one scene with a camera");
          const k = Math.max(1, Math.floor(a.every)), boxes: number[][] = [];
          let img: Img | undefined;
          for (let f = 0; f < frameCount(p, s.name); f += k) {
            const b = p.build(s.name, 0, frameTime(p, s.name, f)), [cx, cy] = b.camera!.at;
            img ??= b.img.copy();
            for (let y = cy; y < cy + o.h!; y++) for (let x = cx; x < cx + o.w!; x++) img.set(x, y, b.img.data[y * img.w + x]);
            boxes.push([f, cx, cy]);
          }
          for (const [, cx, cy] of boxes) for (let i = 0; i < o.w!; i++) for (let j = 0; j < o.h!; j++) if (!i || !j || i === o.w! - 1 || j === o.h! - 1) img!.set(cx + i, cy + j, pack(255, 0, 255));
          const sc = a.scale ?? Math.max(1, Math.floor(1568 / Math.max(img!.w, img!.h))), path = directOut ?? join(outDir, "_shot", `${s.name.replace(/[^\w.-]/g, "_")}_world.png`);
          writePng(path, img!.scale(sc));
          console.log(`-> ${path} (the world with the camera's box every ${k} frames, each showing its own frame; ${sc}x)\nboxes [frame, x, y]: ${boxes.map((b) => b.join(",")).join(" ")}`);
          return 0;
        }
        // several things, or several regions (without --vs): a row each, one under the other, a column per region
        if (shots.length > 1 || (regions.length > 1 && !a.vs) || png || "img" in shots[0]) {
          if (a.vs) throw new PxError("shot --vs compares one asset with another version of it: give it one asset name (multiple --at regions are supported)");
          const depthNotes: string[] = [];
          const many = shots.map((s) => {
            if ("png" in s) {
              const m = readMedia(s.png!), want = s.own ?? a.frames, left = past(m.frames.length, want ?? []);
              const pick = (a.allFrames && !s.own) || (!want && m.frames.length > 1) ? m.frames.map((_, i) => i) : (want ?? [0]).filter((f) => f < m.frames.length);
              if (!pick.length) throw new PxError(`${s.png}: it has ${m.frames.length} frame${m.frames.length === 1 ? "" : "s"} (0-${m.frames.length - 1})`);
              return { ...s, row: wrapRow(pick.map((f) => m.frames[f]), regions, 12, a.bg), picked: pick, note: m.frames.length > 1 || m.drawnAt || left ? `${basename(s.png!)}: ${m.kind}${m.drawnAt ? `, drawn at ${m.drawnAt.sx}x, shown at 1x` : ""}${m.frames.length > 1 ? `, frames ${pick.length === m.frames.length ? `all ${m.frames.length}` : pick.join(",")}, ms ${runs(pick.map((f) => m.ms[f]))}` : ""}${left ? `; ${left}` : ""}` : "" };
            }
            if ("img" in s) return { ...s, row: wrapRow([s.img!], regions, 12, a.bg), note: `${s.name}: ${s.members ? `${s.names!.length} members, left to right, each labelled with what its name adds` : `the sheet, ${s.img!.w}x${s.img!.h}, ${s.names!.length} entries`}` };
            const p = proj(s.file!), frames = s.own ?? framesFor(p, s.name), left = s.own ? "" : pastOf(p, s.name);
            const depthInfo = a.depth ? shotDepthRow(p, s.name, frames, regions, a.bg) : undefined;
            if (depthInfo && !depthInfo.has3d) depthNotes.push(`note: ${s.name} has no 3D depth buffer (2D asset)`);
            return { ...s, row: wrapRow(frames.map((f) => shotFrame(p, s.name, f, a.ref, boxes, sockets)), regions, 12, a.bg), depthRow: depthInfo?.img, frames, note: left && `${s.name}: ${left}` };
          });
          // --diff between the two rows (a frozen cell and its live render, a saved build and the new one): the
          // pixels that changed in a row under them, and per frame how many and where
          const rows: Img[] = [], rowLabels: string[] = [];
          const preRow = a.labels ? commonPrefix(many.map((s) => s.name)) : "";
          for (const s of many) {
            const lbl = s.name.slice(preRow.length) || s.name;
            rows.push(s.row); rowLabels.push(lbl);
            if ("depthRow" in s && s.depthRow) { rows.push(s.depthRow); rowLabels.push(`${lbl} depth`); }
          }
          const shown = entries.map((e) => (MEDIA.test(bare(e)) ? basename(e) : e));
          let changes = "";
          if (a.diff) {
            const [x, y] = many.map((s) => s.row), f = ("frames" in many[0] ? many[0].frames : "picked" in many[0] ? many[0].picked : undefined) ?? [0];
            if (!y) throw new PxError(`shot --diff: ${shown[0]} is one row: it compares two rows, or two frames of one asset`);
            if (x.w !== y.w || x.h !== y.h) throw new PxError(`shot --diff: ${shown[0]} is ${x.w}x${x.h} and ${shown[1]} ${y.w}x${y.h}: it compares two rows of one size`);
            rows.push(diffRow(x, y).img); rowLabels.push("diff");
            changes = shotChanges(x, y, f, a.at, Math.min(f.length, 12));
          }
          const stackedBase = a.labels
            ? labelledRows(rows.map((img, i) => ({ img, label: rowLabels[i] ?? "diff" })))
            : stack(rows);
          let stacked = stackedBase;
          if (a.focus) {
            const fItems: { name?: string; img: Img }[] = [];
            for (const s of many) {
              if ("png" in s) fItems.push({ name: s.name, img: readMedia(s.png!).frames[0] });
              else if ("img" in s) fItems.push({ name: s.name, img: s.img! });
              else { const p2 = proj(s.file!), fs = (s as { frames?: number[] }).frames ?? [0]; fItems.push({ name: s.name, img: shotFrame(p2, s.name, fs[0], a.ref, boxes, sockets) }); }
            }
            stacked = stack([stackedBase, focusStrip(fItems, a.focus, a.bg)]);
          }
          const sheet = a.grey ? stack([stacked, greyRow(stacked)]) : stacked, k = a.scale ?? Math.max(1, Math.min(16, Math.floor(Math.sqrt(600000 / (sheet.w * sheet.h))), Math.floor(1568 / Math.max(sheet.w, sheet.h))));
          const path = directOut ?? join(outDir, "_shot", many.map((s) => s.name).join("+").replace(/[^\w.+-]/g, "_").slice(0, 100) + ".png");
          if (a.bands !== undefined) {
            const scaled = k > 1 ? sheet.scale(k) : sheet;
            const written = writeBands(scaled, path.replace(/\.png$/i, ""), a.bands, 1);
            if (a.quiet) for (const wp of written) console.log(`-> ${wp}`);
            else console.log(`-> ${written.length} band${written.length === 1 ? "" : "s"} (${scaled.w}x${scaled.h} sliced every ${a.bands} px, ${k}x):\n${written.map((wp) => `   ${wp}`).join("\n")}`);
          } else {
            writePng(path, sheet.scale(k));
            // each row's frames (they differ when a still sprite sits among anims)
            const span = (f: number[]) => (f.length > 2 && f.every((v, i) => v === f[0] + i) ? `${f[0]}-${f.at(-1)}` : f.join(","));
            const rowsFrames = many.filter((s) => "frames" in s).map((s) => [s.name, span((s as { frames: number[] }).frames)]);
            const sameFrames = new Set(rowsFrames.map((r) => r[1])).size <= 1;
            if (a.quiet) console.log(`-> ${path} (${k}x)`);
            else console.log(`-> ${path} (${rowsFrames.length ? `frames ${sameFrames ? rowsFrames[0][1] : rowsFrames.map(([n, f]) => `${n} ${f}`).join(", ")}; ` : ""}rows, top down: ${shown.join(", ")}${a.depth ? " (+depth)" : ""}${a.diff ? "; below: what changed" : ""}${regions.length > 1 ? `; columns: ${a.ats.map((r) => r.join(",")).join(" | ")}` : ""}; ${k}x)`);
          }
          for (const dn of depthNotes) console.log(dn);
          if (boxes) console.log(boxLine());
          if (sockets) console.log(socketLine());
          if (changes) console.log(changes);
          if (!a.quiet) for (const s of many) if ("note" in s && s.note) console.log(s.note);
          for (const s of many) {
            if (!("file" in s)) continue;
            const p = proj(s.file!), r = "img" in s ? checkProject(p, { names: s.names }) : checkProject(p, { names: [s.name], frames: looped(p, s.name, (s as { frames: number[] }).frames) });
            for (const l of (a.quiet ? r.lines : [...r.lines, ...r.notes])) console.log(l);
            if (r.warnings || (!a.quiet && (p.assets.get(s.name)?.kind === "scene" || p.rigs.has(s.name))))
              console.log(`${s.name}: ${r.warnings ? `${r.warnings} warning${r.warnings > 1 ? "s" : ""}` : "no warnings"}; ${r.coverage}`);
          }
          flushLogs();
          return 0;
        }
        const { name, own } = shots[0], p = proj(shots[0].file!), frames = own ?? framesFor(p, name), now = shotRow(p, name, frames, regions, a.ref, boxes, sockets, a.bg);
        const rows = [now], rowLabels = [name];
        let depthNote: string | undefined;
        if (a.vs) {
          const o = otherVersion(file, normWinSpec(a.vs));
          let was: Img;
          try {
            was = o.dir ? shotRowFromDir(o.dir, name, frames, regions, a.bg) : shotRow(loadProject(o.path, {}, o.read), name, frames, regions, a.ref, boxes, sockets, a.bg);
          } catch (e) { throw wrap(e).within(`--vs ${a.vs}`); }
          rows.unshift(was); rowLabels.unshift(a.vs);
          if (a.diff) {
            rows.push(diffRow(was, now).img); rowLabels.push("diff");
            console.log(shotChanges(was, now, frames, regions.length === 1 ? a.at : undefined));
          }
        } else if (a.diff) {
          // two frames of one asset: the second against the first (0 and N: the loop's seam)
          if (frames.length !== 2) throw new PxError(`shot --diff on one asset compares two of its frames (--frames 0,N), got ${frames.join(",")}`);
          const [x, y] = frames.map((f) => shotRow(p, name, [f], regions, a.ref, undefined, undefined, a.bg));
          rows.push(diffRow(x, y).img); rowLabels.push("diff");
          console.log(`frame ${frames[1]} against frame ${frames[0]}: ${shotChanges(x, y, [frames[1]], regions.length === 1 ? a.at : undefined)}`);
        }
        if (a.depth) {
          const d = shotDepthRow(p, name, frames, regions, a.bg);
          rows.push(d.img); rowLabels.push("depth");
          if (!d.has3d) depthNote = `note: ${name} has no 3D depth buffer (2D asset)`;
        }
        // as big as ~600k px allow (an image costs ~w*h/750 tokens: about what a preview costs), never
        // past the 1568 px a model is shown
        const stackedBase = a.labels ? labelledRows(rows.map((img, i) => ({ img, label: rowLabels[i] ?? name }))) : stack(rows);
        const stacked = a.focus
          ? stack([stackedBase, focusStrip([{ name, img: shotFrame(p, name, frames[0], a.ref, boxes, sockets) }], a.focus, a.bg)])
          : stackedBase;
        const sheet = a.grey ? stack([stacked, greyRow(stacked)]) : stacked, k = a.scale ?? Math.max(1, Math.min(16, Math.floor(Math.sqrt(600000 / (sheet.w * sheet.h))), Math.floor(1568 / Math.max(sheet.w, sheet.h))));
        const base = directOut ? directOut.replace(/\.png$/i, "") : join(outDir, "_shot", name.replace(/[^\w.-]/g, "_")), path = directOut ?? base + ".png", last = join(outDir, "_shot", `${fileTag(file)}.${name.replace(/[^\w.-]/g, "_")}`);
        if (a.bands !== undefined) {
          const scaled = k > 1 ? sheet.scale(k) : sheet;
          const written = writeBands(scaled, base, a.bands, 1);
          if (a.quiet) for (const wp of written) console.log(`-> ${wp}`);
          else console.log(`-> ${written.length} band${written.length === 1 ? "" : "s"} (${scaled.w}x${scaled.h} sliced every ${a.bands} px, ${k}x):\n${written.map((wp) => `   ${wp}`).join("\n")}`);
        } else {
          writePng(path, sheet.scale(k));
          if (a.quiet) console.log(`-> ${path} (${k}x)`);
          else console.log(`-> ${path} (frames ${frames.join(",")}${a.vs ? `; above: ${a.vs}` : ""}${a.diff ? "; below: what changed" : ""}${a.depth ? "; below: 3D depth (white nearest, dark farthest, amber 2D overlay)" : ""}${regions.length > 1 ? `; columns: ${a.ats.map((r) => r.join(",")).join(" | ")}` : ""}${a.grey ? "; at the bottom: its values, each pixel's lightness as a grey" : ""}; ${k}x)`);
        }
        if (depthNote) console.log(depthNote);
        if (boxes) console.log(boxLine());
        if (sockets) console.log(socketLine());
        const left = own ? "" : pastOf(p, name);
        if (left) console.log(`${name}: ${left}`);
        // against the last shot of the same frames and region: did the edit change anything, and where (skipped when --out names an exact PNG file)
        if (!directOut) {
          const key = JSON.stringify({ frames, at: a.at ?? null, ...(boxes ? { boxes: true } : {}), ...(sockets ? { sockets: true } : {}) });
          if (!a.quiet && existsSync(last + ".last.json") && readFileSync(last + ".last.json", "utf8") === key)
            console.log(`since the last shot: ${shotChanges(decodePng(readFileSync(last + ".last.png")), now, frames, a.at)}`);
          writePng(last + ".last.png", now);
          writeAtomic(last + ".last.json", key);
        }
        // what pxl check finds on it at these frames, so a look needs no other call
        const r = checkProject(p, { names: [name], frames: looped(p, name, frames), edges: a.quiet ? undefined : "shot" });
        for (const l of (a.quiet ? r.lines : [...r.lines, ...r.notes])) console.log(l);
        // the faults the LOOK lines name, ringed on the asset: its lines' (corners orange, jaggies blue) and its edges';
        // the holes that opened, on the first frame shown that has one (else the first shown)
        if (!a.quiet) {
          const lines = r.notes.some((l) => / LOOK: \d+ (L-corner|jagg)/.test(l)), edges = r.notes.some((l) => / LOOK: edges: /.test(l)), ells = r.notes.some((l) => / LOOK: genre '[^']*': \d+ L-corner/.test(l)), rgaps = r.notes.some((l) => / LOOK: retouch broke /.test(l));
          const open = r.notes.some((l) => / LOOK: holes: /.test(l)) ? newHoles(p.frames(name).map((f) => f.img)) : [], lf = frames.find((f) => open[f]?.px.length) ?? frames[0], holes = !!open[lf]?.px.length;
          if (lines || edges || ells || holes || rgaps) {
            const img = p.assets.get(name)!.kind === "anim" ? (p.frames(name)[lf] ?? p.frames(name)[0]).img : p.image(name), s = Math.max(4, k), out = img.scale(s);
            const ring = (x: number, y: number, c: Color) => { for (let i = 0; i < s; i++) for (let t = 0; t < (s >= 8 ? 2 : 1); t++) for (const [u, v] of [[i, t], [i, s - 1 - t], [t, i], [s - 1 - t, i]]) out.set(x * s + u, y * s + v, c); };
            if (lines) { const f = lineFlaws(img); for (const [x, y] of f.corners) ring(x, y, pack(255, 140, 20)); for (const [x, y] of f.jaggies) ring(x, y, pack(40, 120, 255)); }
            if (edges) { const f = edgeFlaws(img); for (const [kind, c] of EDGE_RINGS) for (const [x, y] of f[kind]) ring(x, y, c); }
            // (the genre's line as its ink reads it: the figure without what its move paints, where the frame shows it)
            if (ells) { const shown = img.figureImg && edgeFlaws(img).doubled.map(String); for (const [x, y] of edgeFlaws(img.figureImg ?? img).doubled) if (!shown || shown.includes(`${x},${y}`)) ring(x, y, pack(255, 140, 20)); }
            if (holes) for (const i of open[lf].px) ring(i % img.w, Math.floor(i / img.w), pack(150, 60, 255));
            if (rgaps && img.retouchGaps) for (const [x, y] of img.retouchGaps) ring(x, y, pack(255, 224, 32));
            const lookPath = base + "_look.png";
            writePng(lookPath, out);
            console.log(`-> ${lookPath} (the LOOK lines' pixels ringed, frame ${lf}: ${[lines && "L-corners orange, jaggies blue", edges && "edges: steps red, doubled orange, tips and bridges magenta, notches cyan, gaps yellow, corners green", ells && "its genre's line: L-corners orange", holes && "holes that opened violet", rgaps && "retouch outline gaps yellow"].filter(Boolean).join("; ")})`);
          }
        }
        if (r.warnings || (!a.quiet && (p.assets.get(name)?.kind === "scene" || p.rigs.has(name))))
          console.log(`${r.warnings ? `${r.warnings} warning${r.warnings > 1 ? "s" : ""}` : "no warnings"}; ${r.coverage}`);
        flushLogs();
        return 0;
      }
      case "compare": {
        if (a.shrink !== undefined && !(Number.isInteger(a.shrink) && a.shrink >= 1)) throw new PxError(`--shrink must be a whole factor >= 1, got ${a.shrink}`);
        if (a.at && a.at.length !== 4) throw new PxError("compare --at needs a region x,y,w,h (e.g. --at 0,10,24,24)");
        const at = a.at as [number, number, number, number] | undefined;
        const alignOffset = (left: Img, right: Img): { ox: number; oy: number; note: string } => {
          if (a.offset) return { ox: a.offset[0], oy: a.offset[1], note: ` at ${a.offset.join(",")}` };
          const autoPivot = !a.anchor && (left.w !== right.w || left.h !== right.h) && !!left.pivot && !!right.pivot;
          if (a.anchor || autoPivot) {
            const lp = left.pivot ?? [left.w / 2, left.h], rp = right.pivot ?? [right.w / 2, right.h];
            const ax = Math.round(lp[0] - rp[0]), ay = Math.round(lp[1] - rp[1]);
            return { ox: ax, oy: ay, note: ` (aligned by pivot: offset ${ax},${ay})` };
          }
          return { ox: 0, oy: 0, note: "" };
        };
        // a picture alone: its rows measured, to draw to (an upscale read at 1x, a clip's --frame N);
        // with a second picture or art.px.js:name, compares the two directly (silhouette or --pixels)
        if (MEDIA.test(file)) {
          const m = readMedia(file), f = a.frame ?? 0;
          if (!m.frames[f]) throw new PxError(`${basename(file)}: it has ${m.frames.length} frame${m.frames.length === 1 ? "" : "s"} (0-${m.frames.length - 1})`);
          const left = a.shrink ? m.frames[f].shrink(a.shrink) : m.frames[f];
          const refRaw = a.rest[0];
          if (!refRaw) {
            console.log(`${basename(file)} (${left.w}x${left.h}${m.drawnAt ? `, drawn at ${m.drawnAt.sx}x, read at 1x` : ""}${a.shrink ? `, shrunk ${a.shrink}x` : ""}${m.frames.length > 1 ? `, frame ${f} of ${m.frames.length}` : ""})`);
            console.log(rowExtents(left));
            return 0;
          }
          const ref = normWinSpec(refRaw);
          const other = /^(.+\.px\.(?:js|ts)):([^:]+)$/.exec(ref);
          let right: Img;
          if (other) { const op = loadProject(resolve(other[1])); right = a.frame !== undefined ? op.image(other[2], 0, frameTime(op, other[2], a.frame)) : op.image(other[2]); }
          else {
            const rm = readMedia(resolve(ref)), rf = a.frame !== undefined && rm.frames[a.frame] ? a.frame : 0;
            right = a.shrink ? rm.frames[rf].shrink(a.shrink) : rm.frames[rf];
          }
          const { ox, oy, note } = alignOffset(left, right);
          console.log(`${basename(file)} (${left.w}x${left.h}) against ${refRaw} (${right.w}x${right.h}${a.shrink ? `, shrunk ${a.shrink}x` : ""}${note})`);
          if (a.metrics) console.log(formatCompareMetrics(computeCompareMetrics(left, right, ox, oy)));
          if (a.pixels) console.log(comparePixels(left, right, { ox, oy, at }));
          else if (!a.metrics) console.log(compareSilhouettes(left, right, ox, oy));
          return 0;
        }
        const [name, refRaw] = a.rest;
        if (!name || !refRaw) throw new PxError("compare needs an asset and what to hold it against: pxl compare <file> <name> <other name | other.px.js:name | ref.png> [--shrink N] [--offset x,y] [--anchor] [--pixels] [--metrics] [--at x,y,w,h] [--frame N]");
        const ref = normWinSpec(refRaw);
        const p = loadProject(file);
        const img = a.frame !== undefined ? p.image(name, 0, frameTime(p, name, a.frame)) : p.image(name);
        // against a picture, another asset of the file, or one of another file's (a new head against an approved one)
        const other = /^(.+\.px\.(?:js|ts)):([^:]+)$/.exec(ref);
        let r: Img;
        if (other) { const op = loadProject(resolve(other[1])); r = a.frame !== undefined ? op.image(other[2], 0, frameTime(op, other[2], a.frame)) : op.image(other[2]); }
        else if (!MEDIA.test(ref)) r = a.frame !== undefined ? p.image(ref, 0, frameTime(p, ref, a.frame)) : p.image(ref);
        else try { r = decodePng(readFileSync(resolve(ref))); } catch (e) { throw new PxError(`${ref}: ${(e as Error).message}`); }
        if (a.shrink !== undefined) r = r.shrink(a.shrink);
        const { ox, oy, note } = alignOffset(img, r);
        console.log(`${name} (${img.w}x${img.h}${a.frame !== undefined ? `, frame ${a.frame}` : ""}) against ${refRaw} (${r.w}x${r.h}${a.shrink ? `, shrunk ${a.shrink}x` : ""}${note})`);
        if (a.metrics) console.log(formatCompareMetrics(computeCompareMetrics(img, r, ox, oy)));
        if (a.pixels) {
          const pal = p.assets.get(name)?.pal ?? p.pal, swap: Record<string, unknown> = {};
          for (let d = p.assets.get(name), i = 0; d && i < 8; d = typeof d.opts.base === "string" ? p.assets.get(d.opts.base) ?? p.assets.get((d.ns ?? "") + d.opts.base) : undefined, i++) Object.assign(swap, d.opts.swap, swap);
          console.log(comparePixels(img, r, { ox, oy, at, pal, swap }));
        } else if (!a.metrics) console.log(compareSilhouettes(img, r, ox, oy));
        return 0;
      }
      case "blind": {
        const dir = join(outDir, "_blind");
        const words: Record<string, string> = { right: "right", left: "left", front: "front", "toward us": "front", us: "front", back: "back", away: "back" };
        if (a.check) {
          if (!existsSync(join(dir, "key.json"))) throw new PxError(`no ${join(dir, "key.json")}: run pxl blind <file> <names...> first`);
          const key = JSON.parse(readFileSync(join(dir, "key.json"), "utf8")) as { n: number; name: string; facing: string }[];
          const ans = JSON.parse(readFileSync(resolve(a.check), "utf8")) as Record<string, string>;
          let agree = 0, asked = 0;
          for (const k of key) {
            const said = ans[String(k.n)];
            if (said === undefined || k.facing === "none") continue;
            asked++;
            const w = words[String(said).toLowerCase().trim()] ?? String(said);
            if (w === k.facing) agree++;
            else console.log(`${k.n} ${k.name}: labelled ${k.facing}, the reader says ${said}: look at it`);
          }
          console.log(`${agree} of ${asked} labels agree with the reader`);
          return agree === asked ? 0 : 1;
        }
        if (!a.rest.length) throw new PxError("blind needs assets (or rigs) to show: pxl blind <file> <name...>");
        const p = loadProject(file), items: { name: string; img: Img }[] = [];
        for (const n of a.rest) {
          const rig = p.rigs.get(n);
          if (!rig) { items.push({ name: n, img: p.image(n) }); continue; }
          for (const [slot, s] of rig.slots) {
            // a two-faced part: each face drawn (a turned rig's own, else the original's flipped)
            const names = s.faces ? Object.values(s.faces) : [s.part ?? `${rig.name}_${slot}`];
            for (const nm of names) {
              const own = s.faces && rig.from && nm.startsWith(rig.from + "_") ? rig.name + nm.slice(rig.from.length) : nm;
              if (p.has(own) && (!s.faces || own !== nm || !rig.from)) items.push({ name: own, img: p.image(own) });
              else if (s.faces && rig.from && p.has(nm)) items.push({ name: `${nm} flipped (${n})`, img: p.image(nm).flip("x") });
              else if (!s.faces && s.mirrorOf && p.has(s.mirrorOf)) items.push({ name: `${s.mirrorOf} flipped (${n})`, img: p.image(s.mirrorOf).flip("x") });
            }
          }
        }
        // shuffled, so the order gives nothing away; each on a plain gray, 8x
        const order = items.map((it, i) => ({ it, r: (Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1 })).sort((u, v) => u.r - v.r).map(({ it }) => it);
        const key = order.map(({ name, img }, i) => {
          const f = img.orient?.f, facing = !f ? "none" : Math.abs(f[2]) > Math.max(Math.abs(f[0]), Math.abs(f[1])) ? (f[2] < 0 ? "front" : "back") : f[0] > 0 ? "right" : "left";
          const k = 8, o = new Img(img.w * k + 16, img.h * k + 16).fill(0x808080ff);
          for (let y = 0; y < img.h * k; y++) for (let x = 0; x < img.w * k; x++) {
            const c = img.data[Math.floor(y / k) * img.w + Math.floor(x / k)];
            if (c !== TRANSPARENT) o.data[(y + 8) * o.w + x + 8] = c;
          }
          writePng(join(dir, `${i + 1}.png`), o);
          return { n: i + 1, name, facing };
        });
        writeAtomic(join(dir, "key.json"), JSON.stringify(key, null, 1) + "\n");
        console.log(`${key.length} images in ${dir} (1.png ... ${key.length}.png), the labels in key.json.`);
        console.log(`Give a reader only the images (not the art file, not key.json) and ask, for each: which way does it face: right, left, front (toward us) or back? Save the answers as {"1": "right", ...} and run: pxl blind ${a.file} --check answers.json${a.out ? ` --out ${a.out}` : ""}`);
        return 0;
      }
      case "serve": {
        const serveOut = a.out === false ? false : typeof a.out === "string" ? outDir : undefined;
        const s = await serve(file, { port: a.port, host: a.host, out: serveOut, preview: a.preview });
        const gpuNote = isGpuActive() ? `; GPU: ${gpuStats.adapter} (${gpuStats.backend}), warm across reloads` : "";
        console.log(`pxl live viewer: ${s.url}  (watching ${file}${gpuNote}; Ctrl+C to stop)`);
        return await new Promise<number>(() => {});
      }
      default: {
        const CMDS = ["build", "serve", "ascii", "list", "steps", "describe", "inspect", "edit", "check", "shot", "compare", "blind", "study", "mcp", "blender", "lib", "help"];
        const hint = a.cmd === "render" ? " (did you mean 'build' or 'shot'?)" : didYouMean(a.cmd, CMDS);
        console.error(`unknown command '${a.cmd}'${hint}\n\n${USAGE}`);
        return 2;
      }
    }
  } catch (e) {
    console.error("error: " + wrap(e).message);
    return 1;
  } finally {
    // (what the store dropped, and made again here: a command meant warm that ran cold says why)
    for (const l of storeLines()) console.error(l);
  }
}
