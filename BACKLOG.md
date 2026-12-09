# Backlog

Features to add, ordered by value for the cost. References are what Aseprite / Pixelorama call it.
Mark items `[x]` when they ship, with the commit.

## Now: basic, cheap, high value

- [x] **Pivot / anchor**: `pivot: "bottom" | "center" | [x, y]` on an asset. `stamp`, `scatter` and
  wire hangs place the pivot on the given point; flips and rotations carry it; sheet JSON exports
  it. (Aseprite slice pivot.) Fixes "props in iso need hardcoded sizes".
- [x] **Tile mode**: `wrap: true | "x" | "y"` on an asset: drawing past an edge continues on the
  other side and the preview shows the tile 3x3. (Aseprite Tiled Mode, Pixelorama Tile Mode.)
  `offset(dx, dy)` skipped: with wrapped drawing there was nothing left for it to fix; add it if a
  seam ever needs rolling into view.
- [x] **Palette files**: `use("file.hex" | ".gpl" | ".pal")`, relative to the art file (Lospec
  downloads). (Both editors load palettes.)
- [x] **Import PNG**: `sprite("hero", { png: "hero.png", area?, palettize? })`, strips into anims
  with `frames`, `use("art.png")` for an image's palette. The decoder matches Pillow pixel for
  pixel on 200+ real and generated PNGs (indexed 1-8 bit, gray, gray+alpha, 16-bit, RGB, RGBA,
  tRNS); interlaced PNGs fail with a message.
- [x] **Silhouette / flash**: a placement option that paints every opaque pixel one color
  (drop shadows, silhouettes), plus `recolor({ "*": "w" })` for hit-flash frames, which a
  placement can't do once the sprite has a pivot. (Pixelorama Drop Shadow.)
- [x] **Ping-pong**: `anim(..., { dir: "pingpong" | "reverse" })`, exported as the tag direction.
  (Aseprite tag directions.)

## Next

- [x] **`pxl steps <file> <asset>`**: the painting log pxl already records (every op with its args,
  file:line and pixels changed; today only the live viewer replays it) as text: how a complex
  piece is built, step by step. `--at x,y` lists only the steps that touched that pixel (which
  line painted it wrong?); `--sheet` writes thumbnails of the steps for a human.
- [x] **Curves**: `curve(points, c, { width, closed })` through the points (Catmull-Rom), pixel-perfect. (Aseprite
  curve tool + pixel-perfect mode.)
- [x] **Radial gradient**: `grad(..., "r")`, center out to the ellipse that fits the box. (Gradient tool, both editors.)
- [x] **Free rotation**: `angle` (quarter turns exact, shear under 12°, RotSprite otherwise),
  outline after the turn, and `directions()` for 8/16-direction sets via exact quarter turns and
  diagonal mirrors, with hand-drawn poses through `draw`. Study and angle guide in `rotation.md`.
  (Aseprite RotSprite; Paeth three-shear.)
- [x] **cleanEdge or MMPX inside the rotation**: newer edge-aware magnifiers; MMPX could replace
  Scale2x in RotSprite. Only if RotSprite's results fall short on real sprites. Evaluated on the
  examples' sprites (knight parts, palms, girl) at 15°-60°: RotSprite held; the one loss, a 1px
  eye at 60°, happens sampling back at 1×, which no magnifier fixes. Not needed (see `rotation.md`).
- [x] **Inside outline and selout** (`inline`, `selout`) (outline takes the dark shade of the color it touches).
  (Aseprite Outline command.)
- [x] **Hue-shifted ramp generator**: `shades("HGgl", "#5aa040")` defines the keys and their ramp. (Aseprite
  Shading ink, Pixelorama shading with hue shift.)
- [x] **Sheet extrude**: `sheet(..., { extrude: n })` against texture bleeding in engines. (Aseprite export options.)
- [x] **9-slice**: `slice` margins + `panel(name, x, y, w, h)`, exported as Aseprite `meta.slices`. (Aseprite 9-patch slices.)
- [x] **Palette keys in the file** (dogfood): `1a1626 k ink` (a one-character word after the color;
  the name in a `.gpl`), so a shared palette needs no `pal({ k: 0, K: 1, ... })` index mapping.
- [x] **Asset size inside functions**: `c.size("name")` (found building the iso example).
- [x] **A warning when `pal()` gives a key in a ramp another color** (found by the lit-side rule in
  wave 1): `hd2d/clearing.px.js` gave the kit's cobble and wall keys 1-8 its scarecrow's colors, so
  the ramps "1234" and "5678" no longer ran dark to light (`shade()` on it stepped along cobbles; the
  rule read its lit side backwards until `rampSteps` skipped such ramps). Done (round 5, R2): `pal:`
  names the keys, the ramp, where it was made (`ramps()` or `shades()`) and whether it still runs
  dark to light; a kit's ramps count with `include(..., { palette: true })`. An includer's ramps
  don't: a file included without `palette` (the traveler in the clearing, the girl in the forest, the
  5x7 font) gives those keys its own colors for its own art, and its art builds the same there as
  alone (161, 15 and 1 assets checked). No example warns.
- [x] **A field that moves on the clock, made once** (the distance written in blocks): the cost was never a moment's compile
  (0.8 ms for the dead tree's 105 rods) but V8 not optimizing one function of thousands of lines (the
  tree's distance: 73 kB of code, 8 us a point, swaying or still alike once past its limit). A join's
  children now go in runs of 250 lines a function (1.5 us); the tree costs ~80 ms of a graveyard_3d
  frame instead of ~400, the frame 0.8 s instead of 1.2, its check 7.5 s instead of 10.5. The numbers
  are still worked out each moment (rebuilding them alone would save that 0.8 ms).
- [ ] **The figures in 3D (wave 3): what is still open**
  - the heads are modeled and drawn once per view, their faces painted over: cut by a script from
    the approved hand heads where the render has the head, then the profiles widened and the nose's
    tip given back by hand; in round 5 (R3) the traveler's 3/4 cheek and profile jaw (the side lock
    dark down past the ear to a chin 3 px wide, where the render left a jowl of the skull's shade) and
    the warden's profiles (the nose's tip a pixel past the line, the chin in skin where the side locks
    hung as a beard);
  - the same cheek and jaw retouch for the mourner and the crew (their sw and w grids: the render's
    block of skin under the ear reads as a jowl). Done (round 6, R3), approved: a chin 3 px wide; the
    bandana's and the flat cap's by a side lock dark down to the jaw (the traveler's grids), the
    mourner's (`FACE3_MO`, `FACE3` kept for the miko) and the grey head's, their hair drawn back, in
    skin: the jaw's line in `D` up toward the ear, a pixel of the neck in shade, the hair behind; the
    beard and the braid already close it;
  - the traveler's head is a little smaller and its hair has less volume and fewer light strokes than
    the hand heads had; from behind it is smoother and darker; seams between pieces can make shapes
    by chance (a "face" on the back was fixed once);
  - the crew's bandana and long hair had one pass each (a knot and tails, a hem; locks, a parting, a
    braid of plaits); the flat cap's brim and the bald crown's highlight could take one. Done (round
    6), approved: the brim in profile (w and its mirror, the view the harbor shows) was flush with the
    puffed crown over a lit brow; its tip now a pixel past the crown, lit on top under the crown's dark
    edge, a pixel of its shadow on the brow (6 px a head, the w grid three columns wider). The bald
    crown was a blob of the skin's lightest 5 px wide, the same in every view: now a dash of 3 a pixel
    under the dome's top, the rest in skin, the dome's lower sides a step darker, in all five views
    (nw and n retouched too; since F3 jaw and crown by views()' `crown`, no hand pixel);
  - 1 px creases (knee, elbow) hardly read; the cloak's and boots' accents do. Done (round 6),
    approved: only the traveler and the mourner had them (`parts3m`); a tone darker on every frame,
    they blinked with the idle's breath (its 1 px down bends the knees 51 degrees). Now a pair, only
    where the joint bends: past 60 degrees at the knee (a step, the kneel) the hollow behind it in the
    trousers' darkest and the kneecap in their lightest, past 45 at the elbow its inside in the
    sleeve's darkest and the forearm's top in its lightest; straight limbs none. The crew (`dress()`)
    and the warden have none: giving them some is a step of its own. F5 stage 1: `dress({ creases })`
    has the rule, and the crew take it (approved: 405 px over 158 of their 672 frames); the
    warden's stays here;
  - the warden's stance sways by half pixels again (round 5, R3: the figure stamped with `sub`, its
    feet carried back to the place it stays crisp at; the boots' outline ahead takes the tone between
    on those frames); its head is no longer a frame behind the body (on rig3d the figure is one
    image);
  - the bodies are drawn every frame: after perf3d the traveler 5.7 ms a frame warm (6.2 before), the
    mourner 5.1 (6.4), the crew 3.7 (4.9), the warden 18 (22); 5-19 cold. Each pixel's distance ~10
    times and 4 more for its normal; a third of it the cloth's sweeps (the art's `trail` and `radius`).
    A box per part to skip rays or start them later moves pixels (13 rays of the mourner's head hit
    outside every box), so what's left: frames of a move drawn once where its pose repeats (idle's
    held breath, cast's hold, turn as idle's first), and cheaper cloth functions in the art files;
  - `views()` doesn't hold a baked head's crown and chin to one row (one head turned keeps them; the
    line under a jaw that turns may reach a row lower in 3/4). The crew's grey head (once its own item)
    is this: its crown on row -7 from the anchor in s and sw, -6 in w, nw and n, a tuft of 2 px at its
    top. Done (round 6, R3), approved: its s and sw grids two rows taller and their anchor two rows
    down (a set's own `anchor` only places a baked head's retouch), the tuft erased and the crown's
    line closed on row -6.
- [x] **What the 3D stage (wave 2) left to fix by hand, each a small change of pixels for the user to
  see before and after:**
  - three grass tufts along the graveyard's fence stand at its top, 1.5 m over the turf, past the
    hill's rounded corners: `stand` drops them onto the turf beside the wall (33 px);
  - the standing rule skips things placed as "many copies" (tufts, flowers), so small things floating
    go unseen: run it on them too, once the tufts are down;
  - the graveyard's traveler on `stand`: 2 px at frame 150 (the path's stones are 2.5 cm in the
    model, 2 cm in its `feetAt`); the harbor keeps `feetAt` (the deck bobs with the ship);
  - `sdf/splats.px.js`'s mesh-through-the-camera panel and `sdf/grids.px.js`'s `tree_three_ways` stay
    by hand: through `draw3d` the grass before the trunk's foot loses its outline (8 px);
  - four texels kept by hand (the graveyard's 2.5 cm kerb, the harbor's hull, boat and deck past 45°),
    where `texel: "screen"` is more correct but moves a few pixels;
  - `sizes` blocks only ramp materials by default; blocking textures too would keep HD scenes nearer
    pixel art (plaza_hd and graveyard_hd would change: show both).

  Done (round 5, R3), each shown and approved: the fence's tufts on `stand` (28 px; the grass lips
  hanging over the wall's edge say `air`); check's standing rule on many copies too (nothing else of
  them checked); the graveyard's traveler on `stand`, `feetAt` gone (23 px over 239 frames); both
  panels through `draw3d` (8 and 7 px at the trunk's foot); `texel: "screen"` on the graveyard's flags
  (0 px at its size), the harbor's hull (7) and boats (20), the deck across kept by hand at first (a
  dark band on the castles' tops, 428 px: their faces began with three points in a line, so the
  normal came out zero; plan() now starts at a corner and the deck takes "screen" too, F3 wave 1);
  `sizes` lays textures in blocks too, a texel a
  block (`block: 1` keeps one finer: the clearing's grass and path, unchanged).
- [x] **The walk's feet slide** (wave 4a): `gait()`'s stride is a sine swing per view (±4.6 px in
  profile, ±3.4 on a diagonal, ±0.6 facing us), so the planted foot moves back at 1.35 to 3.25 px a
  frame over its stance (2.3 on average in profile) and no one pace keeps it planted; the graveyard
  and the harbor walk at 1.6 px a frame, 30% under the profile's 2.3, so on their east and west legs
  the feet slide back (graveyard's PACE comment, "two steps of 6.4 px", is from before rig3d). The
  fix belongs to the gait work (A.md P4): a stance moving back at a constant speed and a stride in px
  a cycle per view; then `route()` could take its pace from the walk by heading. It retimes the
  stories: the user sees both.
  Done (round 5, R3): a number of `stride` is the foot planted half the cycle, going back at an even
  speed (2.3 px a frame in profile), and swung through the other half (frames 1, 3, 5 and 7 change);
  `gait()` gives its `pace` (4 strides a cycle); `route({ pace: (dir) => ... })` walks each leg at its
  way's, the traveler's `travelerFigure.pace` (1.6 px toward us or away, where the stride hardly
  shows). The graveyard went from 528 frames to 484, the harbor from 384 to 288 (its docker walks
  3 m and rests 1.6 s at each end). Left: 0.35 px a frame on the harbor's pier, nearer the camera
  than its 17 px to the meter (19.6 there); 0.1 or less elsewhere. Done (round 6, R3), approved: the
  docker's step at the pier's px to the meter (`CAM.scale(z)`, 19.9), its body 1.61 px a frame as its
  planted foot (1.88 before); 2.6 m there and back, so his 32 frames walking and 1.6 s at rest stay.
- [x] **The cave and the grotto on their floor** (wave 4b, a visual step): `world: { ground: [...] }`
  with their floor's profile and a `height` on what stands, so the feet rule runs there; they are
  anims (an anim with a `world` is checked as a scene). Standing their props with
  `stamp(name, x, "ground")` moves the stamps' x, y, which seed `rflip` and `rdelay`: the picks change
  (show both).
  Done (round 5, R3): `world.ground` takes several profiles (the floor everywhere, a ledge or an
  island over its own span; the feet read against the nearest, `"ground"` the floor); the props a
  `height` and a pivot at the foot of their stem, stood by `stamp(name, x, "ground")`; the feet rule
  runs on 12 placements in the cave and 108 in the grotto, and found the giant mushroom 2 px into its
  island (up a pixel). The picks changed: the fungi and lanterns pulse out of step as before, at other
  moments. Without the pivots (stamps where they were, no pixel moved) 3 props read 2 px off: the rule
  reads under the drawing's middle, not its stem.
- [ ] **A lit-side rule for art without an outline** (wave 4b): it reads the side from the rim of an
  outlined drawing, so on the five perspective anims' named drawings (park, road, race, extinction,
  train) it ran on every one and read none ("a clear reading on 0"). Read the light from the tones
  instead: which side of the shape holds its ramp's lighter steps.
  Found in round 5 (R2): the outline isn't what stops it; those files have no ramps (road one), so no
  rim pair lies on one. Tried and taken out: (1) luminance pairs at the rim where a drawing's colors
  are on no ramp: 6 readings against the light in park alone, material read as light (the pigeon "lit
  from the right" by its darker grey head and white beak); (2) within each hue, where its lighter
  pixels sit against its darker ones: 26 against across park, race and extinction (a car's mirrors,
  the rival car). What it needs: materials told apart without ramps (a ramp per hue family guessed
  from the palette, checked by eye on those drawings), or ramps given to those files.
- [x] **The crew's grey-haired head turned to profile is a row short at the crown** (`_og_head_w` in
  `hd2d/crew.px.js`): `pxl check`'s views rule reads its crown on row -4 from the anchor, -5 in the
  other views, so the head drops a pixel at its top as it turns. Redraw its top to reach the others'
  crown (a change of pixels for the user to see before and after).
  Closed (round 5, R3): the hand head is gone; the baked one is in the figures' item above (its
  `views()` line).

## From the example refreshes (library F3, waves 2 and 3)

Wave 2 tried today's techniques on four approved examples (plaza, sodium_hour, topdown_hero,
knight) and kept none of them: each fell short in a way that's listed here. `knight`'s smear
stays two `arc`s (a crescent round a fist that stands still; `trail` drew the same pixels in six
lines).

- [x] **Redo the top-down hero from the traveler** (`lib/characters/hero.px.js`, after
  `lib/characters/traveler.px.js`): the hero is the older flat-parts chibi (24 px, all-black line);
  the traveler is built the way we build figures now (rig3d, the parts fields painted as the
  outfit, the head modeled and its face by hand, measured on 16 games). Adapt it to a top-down
  action game: down, up and side (flipped for the fourth), idle, walk, run and the sword attack in
  each, with the chibi's proportions (the head about 40% of 24 px) and a sword that reads on grass.
  The examples that include the hero (`topdown_hero`, `hd2d/plaza`) are shown before and after.
  Done (F5 stage 2, b30e556), after a top-down study: at 45° with a chibi body, a base others are made
  from (`hero.character`), dress() in its own file.
- [x] **`plume()` at a small scale**: its jitter (±2.5 px across, 0-4 up) and its dithered thinning
  are fixed, tuned for 2-8 px puffs, so steam from a 1 px flue rising 14 px comes out in
  checkerboard puffs off its vent (sodium_hour). A jitter that scales with `size` and a thinning
  that fades whole puffs (`thin: "dither" | "fade"`). Before extinction's refresh (C13). Done: puffs
  smaller than the default stray less, in proportion (bigger ones keep its stray: the train's
  unchanged), and `thin: "shrink"` takes a puff away whole instead of dithering it.
- [x] **A light's own color on an emitting sprite**: `effect("emit")` whitens the glass, and the
  light a mesh() sprite gives is the mean of those pixels times the emit's strength, so the plaza's
  lamps by emit lit a pale pool at half strength (strength 3.2 brings the strength back, nothing
  the warmth). `light: { color }` on the sprite, apart from its pixels.
  Done (F3 small): `light: { color }` takes the place of the pixels' mean, still times the emit's strength (a
  pulse keeps pulsing; `strength: 2` makes up the default 0.5); the plaza keeps its hand lamps until the user sees it.
- [x] **`selout` / `floor` per layer**: they're the whole sprite's, so `floor: "k"` takes the black
  off the sword too (the blade's line goes pale steel and stops reading on grass), and on the
  knight's plates the seams go dark steel and the plates part less. Layers already take
  `outline: false`; the same for these.
  Done (F3 small): a layer's `selout` (false, true, n) and `floor` ("k", false), over the asset's, for the line where it
  touches that layer's pixels, through mirror, flip, rot and angle as `outline: false` is. The hero and the knight
  draw their swords and plates in rig hooks and parts, not layers: no art moved onto it.
- [x] **The plaza's cobbles drawn larger** (`lib/architecture/surfaces.px.js`'s `_cobble`): at 16 texels to
  the meter a texel is 1.5 px, so the stones come out 7 and 9 px wide by turns; with `texel:
  "screen"` they shrink to 2/3 and the paving gets busy behind the figures. Stones drawn about
  1.5 times as big, then `texel: "screen"` (a change for the user to see before and after).
  Done (F3 cobbles): `_cobble_big` beside `_cobble` (which stays, its pixels the same), the stones 5 to 8 px wide and
  4 tall over a 1 px gap on a 24x20 tile, no joint nearer than 3 px to the next row's; the plaza's paving (its top and
  the pillars' tops) laid with it at `texel: "screen"`. Where the camera looks each stone comes out as drawn; a texel
  is 1.08 px at the front edge and 0.92 at the back, so there one stone in a few is a pixel wider or narrower, and at
  the back a gap column now and then drops out and two stones join. Only the paving's pixels moved, in every frame.

Wave 3 (sodium_hour, crew, warden, extinction, tropical) kept sodium_hour's steam by `plume`
and extinction's lava steam by `plume` (with the two options below); the crew's hand mends all
still hold, and the rest wait on these:

- [x] **`plume()` rising at a steady rate, thinning with age only**: it rose quickly at first, so
  steam off lava climbed past the height where its underside keeps the lava's red, and its rim
  dithered from birth, eating that red. Done: `steady: true`, and `thin: "age"` (a young puff
  whole, its rim crisp).
- [x] **`rig3d`'s head by the pose, at its depth**: `head` takes one `views()` set, stamped over
  everything, so the warden's calm, grit and shout faces can't change with the pose, and an axe
  held before the face goes behind the head; `stampHead` (10 lines) still does both. `head` as a
  function of the pose, and the head drawn at its depth, the nearer parts over it. Done: `head:
  (pose, j) => name`, and `over: [parts]` (each kept over the head where its mean depth under the head
  is nearer than the head joint's, a line of the ink beside it); the warden's `stampHead` gone, its
  frames the same.
- [x] **Big puffs with a tone inside and a light from below** (extinction's ash column):
  `plume`/`smoke` shade each puff in three flat bands, so at 10-90 px the column comes out a flat
  diagonal sheet without its modeled billows, and nothing lights it from below (the crater's fire).
  A texture of tone inside big puffs and a second light by height.
  Done (F3 chin and puffs, then the hand column's technique): `smoke()`'s `inside: px` shades billows over that radius
  as the hand did: one tone (the light, the rim, a noise 5 px across) cut into all its keys (four in extinction), an
  ordered dither at each border, edges in lobes, the lower in front; `below: { keys, reach, strength }` steps the
  undersides within `reach` of the fire into its keys through the same dither; extinction's column drawn by `smoke()`
  on both instead of by hand (only its pixels moved). `plume()` hasn't them: nothing of its draws puffs that big.
- [x] **`views()` closing the cheek into a chin**: the same jowl under the ear in the 3/4 and
  profile views is mended by hand in five heads (the crew's bandana, flat cap and grey hair, the
  traveler's, the mourner's). A `views()` option that closes the cheek into a chin n px deep in those views.
  Done (F3 chin and puffs): `jowl: 2`, turned 45 to 90 degrees: the chin 3 px wide (2 in profile), the jaw's line up its
  back, the skin behind it the darkest, the chin's row behind it and the line under it cleared; the crew's three heads
  on it, their pixels the same (the side locks and the grey head's tail pixel stay painted over it). The traveler's
  and the mourner's (`traveler.px.js`) on it too (F3 jaw and crown), their pixels the same: his side lock painted over
  it (in 3/4 it covers all the option draws; in profile the line under the chin and a gap before the lock's end stay
  by hand, the render's chin row having hair there), her pixel of hair behind the neck (in profile its line too).
- [x] **The bald crown, a shiny egg**: the render lights the crew's bald crown as a blob of the skin's
  lightest 5 px wide, the same in every view; its retouch keeps a dash of 3 under the dome's top and
  paints the rest in skin by hand, in all five views. A highlight by the view (where the light falls
  on the dome as it turns) would take the hand pixels out.
  Done (F3 jaw and crown): nothing views() or surface() had gives it (the light is as bright on the dome's third row as
  on its second, so no ramp keeps the dash alone; `shine` glints lower, `rim` on the top row; `soft`, `light` and
  `tones` move the beard and the band too). `crown: 3`: of the blob only a dash of 3 on its second row kept, centred on
  it there (where the light falls), the rest a step down the skin's ramp, the skin at the ends of its rows under the
  dash another; the bald head on it, its pixels the same in all five views, its nw and n grids gone (and the
  traveler's anchors for them).
- [x] **`palettize: "rest"`**: `palettize` runs at load, before the items, so trees mapped by
  `rampmap` leave every color no `rampmap` takes (the LPC trees' #101820 line) off the palette.
  `"rest"`, applied after the items, to what's left.
  Done (F3 small): `palettize: "rest"` snaps after the items (before the line), so only what they left off the
  palette moves; the tropical trees keep `palettize: true` until the user sees them mapped.

## From the library's catalog (library F4)

- [x] **A warning for an accidental density mix** (scenes §19): a sprite scaled alone (a `png`'s
  `shrink`, an image blown up) or two entries of different grids in one scene mix pixel sizes;
  `pxl check` could say so where the genre doesn't declare the mix (HD-2D's `sizes`, `pixel`).
  (F5: it does, unless a genre says `mix: true`; a scene's entries by their cards' cells, so the
  drawings no card names, the hero's other anims, aren't seen.)
- [ ] **A card for a kit's function**: `card()` names an asset, a group, a rig3d figure, a
  turnaround, a font or a builder, so `lib/vfx/volumes`' four (`volumes.cloud()`, `.mist()`, …,
  functions) have none and `pxl lib` doesn't list them. A card for a kit function, or the volumes
  as builders.
- [ ] **A recolored figure's own name**: the mourner's drawings (`mo_*`) recolor a rig3d figure
  that no figure or group gathers, so her card sits on `_mo` with `mo_walk_s` as its asset and
  `pxl lib` calls her `traveler._mo`. A name for a recolored figure (a rig3d option) that takes a
  card as a figure.
- [x] **A builder's `tiles` as a box**: `tiles` sets only the height, so the oak drafted at
  `hd2d/128` came out about 830 px wide for 320 tall. `tiles: [tall, wide]`, as `genre()`'s `scale`.
  (F5: and `pxl lib draft` fits the drawing in it, measured; `pxl lib draft --genre` too.)
- [x] **A cell's density in px a meter**: a cell's grid is a tile's px, but the harbor has no
  tiles, only 17 px a meter (its crates went in as `hd2d/17`), and a scene with neither says
  `side/?`. The density in px a meter where there's no tile grid, told apart from a tile's px.
  (F5: `hd2d/24ppm`, `genre({ ppm })`.)

## From the library's profiles (library F5)

- [ ] **Review the topdown16 props** (the user's call after the village demo): the barrel and the
  stump first, then the pot, the crate, the chest, the sign and the lamp post, against the redrawn
  trees and cottage. The barrel went back to its older shape because the user liked it better
  than the new one, and the stump was never redrawn. Each one is drawn by hand after The Minish
  Cap's numbers and shown before and after (`examples/village.px.js` takes them).
- [ ] **Extend the library** (the user's call): more topdown16 entries first, then what the other
  profiles' demos ask for. For a village and its outskirts: another house, a well, stairs cut in
  the bank, a bridge, bushes and grass to cut, stones to lift, a market stall, more villagers.
  Each entry gets a card, a hand drawing and a place in a scene.
- [ ] **`hero.pace`**: the traveler and the miko export their walk's pace, the topdown16 hero
  doesn't, so the village measured `hero.rig`'s feet (2 px a frame to the side, 1.41 up and down).
  Export it, for the people made by `hero.character()` too.
- [ ] **`route()` and `turnToward()` by a game's views**: both name the sprite by the compass
  (`walk_s`), while the topdown16 people are named by the game's views (`walk_down`,
  `walk_up`, `walk_side`, flipped going west), so the village maps them by hand. Add a `views`
  option on both, or read the genre's.
- [ ] **`turnToward({ px: true })`**: in a flat scene a target below reads as north, and a tie
  from w to e turns round by the back. Add `px` as `route()` has, and break a tie toward the front.
- [x] **A scene's 600-frame cap, said**: done: `pxl build` prints an explicit cap notice when a scene's timeline exceeds 600 frames, alongside `scene(..., { loop: "longest" | "hold" })` so scenes don't have to rely on LCM.
- [x] **"Loops don't line up" naming the anim**: done: `timeline()` records `cappedBy` naming offending anims and durations, `c.asset(name)` read-only inspection no longer joins that anim's loop to the scene, and `scene(..., { loop: "longest" | "hold" })` avoids LCM blowup.
- [ ] **A blob shadow for a walker**: a shade layer `of` the walker's layer casts its silhouette,
  while topdown16's shadow is an ellipse under the foot, so the village draws the hero's ellipse
  at `route`'s `at` by hand. Add a `blob` option for `of`.
- [ ] **The elbows pxl check flags in approved art**: the traveler's cast wind-up (and the mourner's,
  on his rig) in e, se, sw and w, frames 1-5, up to 2.5 px; the warden's combo in s, frames 5-6, 15-16
  and 20, up to 5 px. With the hand drawn back at the shoulder's height a real arm opens sideways, so
  the profile alone doesn't settle the cast: look at each before giving it an `elbow` hint, and show
  it before and after.
- [x] **An elbow hint per arm**: done: `Pose.elbow` accepts a shared `V3`, per-arm `[leftV3, rightV3]`, or `{ l?, r? }`.
- [x] **A hand out of the arm's reach, said**: done: `poseFlaws().armReach` and `pxl check` now warn when a hand over-extends past `upper + fore` by more than 1.5 px.
- [ ] **The blocks' face patch at pitch 0**: seen from the side and upright, the red face patch
  sticks 1.5 px out of the head and drowns in its own line; the blocks leant 1 to show it. A bigger
  patch, or one drawn over the line, in profile.
- [ ] **`pxl study` and its findings** (the platformer study): it writes `out/_study` beside the
  file it reads, inside the user's references (`--out` worked round it: default to the working
  folder, or say where it wrote); it read a 1x GIF of Madeline as "drawn at 2x2.23" and `--px 1` is
  refused (let 1 say "this is 1x"); on still crops it leaves out the "Light:" line on some (X,
  Richter, Zero, Vent) and writes "flat" on others, without saying why.
- [x] **`rig3d({ ink })` checked against the palette**: done: `rig3d` validates `ink` against the active palette with contextual error `rig3d '<name>' ink` + key hints.
- [ ] **Calibrate the platformer hero's walk and run by speed** (the user's call): the speeds in px a
  frame are set in the platformer demo, where he moves through a level, and the walk's and run's
  timings follow if they slide.
- [ ] **`dress()`'s belt and buckle as an outfit's fields**: the belt is a fixed share of the
  shirt (about 1 px), and a straight hem's line ate it; the buckle's angle hid it under the profile's
  line. The side hero widened both in his own outfit. Their height, edge and the buckle's angle as
  fields.
- [ ] **A fist in `dress()`**: a hand is a ball, and the side hero's finger line is a `draw` hook.
- [x] **A frame size per move in rig3d**: done: each move in `rig3d(..., { moves })` accepts optional `w`, `h`, and `pivot` overriding the rig's default frame size.
- [ ] **`clean` erasing a planted foot**: in the side walk the boot behind, mostly hidden by the
  near one, was cleaned away and the foot vanished. The genre's ground check caught it, rig3d's feet
  check didn't.
- [ ] **`views()` saying its square's size**: the retouch grid's width and anchor show only after a
  first bake and an ascii (19 px for the side hero's head, 31 for the top-down's). Say it in the
  build line.
- [x] **A jump in `route()`**: done (F5 3i): `route({ px: "side", gravity, rise, air: { jump, apex,
  fall, land } }, [..., { jump: [x, y] }, { drop }, { climb }, { to: x, pace, anim }])`, a pace and anim
  per leg, `air: true` off the ground so the camera follows the route itself; and a layer's `swap: [A,
  B, C]` with `mix`, `c.camera` on every layer, `shot --world --every N`. Left: a route that holds its
  last frame (`R(f)` is null after the end); a plane that comes in from nothing by `density: (c) => k`;
  `route()` reading an anim's own `air`/`loop` data (the jump's anticipation frame).
- [ ] **`route()` without a walk anim**: it asks for `walk` even for a figure the scene stamps
  itself (a box); only fail when the name is read.
- [ ] **A stepped ground as floors**: `world.ground` wants a polyline, so floors at heights become
  `[x0, y, x1 - 1, y]` each; `[[x0, x1, y], ...]` would read better.
- [ ] **A fade to black**: the camera example closes its loop with `dither(0, 0, W, H, ".", "k", k)`
  on a screen layer, which works only if you know `"."` skips in `dither`. A `fade` op or recipe.
- [ ] **Culling for the other fills**: `rect()` now walks only what falls on the canvas; `dither`,
  `grad`, `noise`, `line` and `arc` still walk every pixel, which a long level pays every frame.
- [ ] **A scene's first build without a clock**: `c.frame` 0 and `c.frames` 1 on the first build,
  so a camera path worked out frame by frame had to be kept by clock (following by id stuck at frame
  0 before). Following by id also builds each frame once more; say so, or cache it.
- [ ] **`--world` and `describe` with parallax**: in `--world`, planes under parallax 1 show as if
  the camera stood at 0,0; in `describe`, the MANY lines and the ON TOP/COLOR maps stay in screen
  coordinates while OBJECTS and OFF SCREEN say the world.
- [x] **`corners()` for a side view's tiles**: done: `sides(prefix, { size, variants }, (x, y, info, v) => key)` generates the 16 open-edge tiles (`info = { mask, top, right, bottom, left, edge }`) for `tilemap(..., { sides: "#", map: "prefix_" })`.
- [x] **`own()` giving a kit's prefix**: done: `own()` with no argument and `own.prefix` return the active namespace prefix (`"kit."` or `""`).
- [ ] **A kit's color named under its `as`**: an including file can't say `rect(..., "side.x")`, so
  the platformer test scene copied the hex. Let a kit's key be named under its `as`.
- [ ] **`pxl lib draft` filling its box**: the platformer16 tree box (4 x 3) fits the oak by its
  width, so the draft came out 46 x 33 where the hand oak took 48 x 60. Note when a draft fills
  less than two thirds of the box's height.
- [x] **`grid()` with a flip**: done: `grid(x, y, str, { flip: "x" | "y" | "xy" })` mirrors the grid before drawing.
- [ ] **One crown painter for both kits**: `lib/nature/trees.px.js`'s crown is a const in its block,
  so `lib/nature/side.px.js` rewrote its lesson as `leafy()`. Hand it out (`trees.crown`), or a 2D
  "leafy mass" op both call.
- [ ] **The village's props in 3D** (F5 3e): the well, the hay cart and the barrels are drawn by hand
  (`lib/props/side_village.px.js`); the houses won in 3D finished by hand (`make3d.old_house`, the
  painted details set into what the model cuts), and these might gain the same way (a well's ring and
  roof, a cart's wheels at any heading, barrels in a stack). Not now, by the brief.

From the village and the castle (F5 3d-3f):
- [x] **A kit included twice**: done: `include()` is idempotent under matching `as` (replaying `pal`/`ramps`/`look3d` when `palette: true`), and pure palette/style/profile files with no defined assets replay cleanly across different `as` namespaces without re-executing top-level declarations.
- [ ] **`make3d.define` params taking a word**: `gate: "none"` was refused ("gate is -1 to 1"), so
  the castle grew a second param (`gatehouse: "yes" | "no"`). Let a number param also take named
  values.
- [ ] **Painted courses on whole px under a pitched view**: side on 10 degrees down, heights scale by
  cos 10, so 0.5 m courses fell 7.88 px apart and some joints drew 2 px (the draft passes
  `0.5 / cos 10`). And a `paint` whose period projects under 2 px (tile joints on a gable seen end
  on) turns to noise: warn, or offer a period in screen px.
- [x] **`surface()` and closed planes**: done: `sdf.intersect()` solves exact vertex bounds for closed bounded half-space convex polytopes formed by 4+ `sdf.plane()` nodes without needing a helper box.
- [x] **A socket from a 3D model**: done: `turnaround(..., { sockets: true | { name: [x, y, z] } })` projects builder `sockets` or explicit 3D points onto every heading sprite via `c.setSocket()` (symmetry-aware under `mirror: "auto"`).
- [ ] **Density by parallax**: the keep behind the curtain is drawn at 12 px/m for a plane at 0.75
  the playfield's speed; `pxl check`'s density rule can't be told a layer's density follows its
  parallax.
- [ ] **A card status for "by hand, waiting for the gate"**: ✓ approved, ◐ a render, ✎ by hand over
  a draft; new hand art awaiting the user has no mark of its own.
- [x] **`c.clip(region, fn)` inside a function**: done: `c.clip(region, fn)` now passes `c` to `fn`.
- [x] **`hashes.ts --vs HEAD` covering `lib/`**: with no files it hashes `examples/` only, so a
  brief's guard skipped the lib entries. Hash `lib/` too by default. Done (H2): every example and lib/ file, as
  the examples test lists them (132); a line that differs says where (`N px changed in x,y wxh`, `--png` writes
  both frames); `--cache` proves the store.
- [x] **Before and after from a file**: done: `pxl shot --vs <rev | file | dir>` supports another `.px.js` file or a directory of built strips/PNGs (and `--gif --vs` stacks before/after animated GIFs on a shared clock).
- [ ] **`pxl shot a b` names its file**: it writes `_shot/a+b.png` and says no path, and a stale
  `_shot/b.png` was looked at first. Print the path.
- [x] **A `log()` in a .px.js**: done: `log(...args)` DSL global prints deduplicated diagnostic lines during `pxl build` and `pxl shot`.
- [x] **`_n` scenes and normal maps**: done: `pxl check` warns early when an exported asset's `_n`/`_e` map clashes with another exported asset in the same folder, and `sheet()` accepts `normalSuffix` / `emitSuffix` (e.g. `".normal"`, `".emit"`) propagated into sheet JSON (`normalMap`/`emissionMap`).

From the platformer demo's art (F5 3h-3i):
- [x] **A heading per move in `rig3d()`**: done: each move accepts `headings: [...]` overriding/restricting the rig's compass headings.
- [ ] **A grip state beside `air`**: a ladder has no ground under it and the feet rule spares only
  `air`, so every climb frame says `air`; a `grip` flag would let the camera's snap and the checks
  tell a climb from a jump.
- [x] **A model's front as a pivot**: done: `turnaround(..., { pivot: "front" })` pivots on the front-most ground contact edge `[originX, maxFootprintY]`, and `turnaround(..., { sockets })` projects 3D sockets.
- [ ] **`make3d.castle`'s arch**: `archPrism` leaves a course of stone at the springing where the box
  and the point meet, seen from behind (sealed by hand); and the gate cut the gatehouse only, not the
  curtain, so there was no way through from inside until `passage: "yes"`.
- [ ] **Stairs along a wall in 3D**: at 1x they read as the wall's own courses (the same stone and
  facing, no shadow on the wall); the treads and the silhouette went in by hand. The stair's shadow
  on the wall it climbs, or a line in scenes.md.
- [ ] **A walkable top as a segment**: a socket is a point, a top a stretch, so each prop got three
  (`top`, `top_l`, `top_r`). A `top: [x0, x1, y]` field, as a footprint is.
- [x] **`light()` with a density by place**: done: `light()`, `shade()`, and `recolor()` accept spatial density `(x, y) => 0..1` (Bayer-dithered).
- [ ] **A camera standing still**: shots of a wrapping strip at several camera x shifted each layer
  by hand (parallax x cx), a scene a place; `camera.follow` with a constant goes through `rest`,
  `window` and `ahead`. `camera: { at: [x, y] }`, or `shot --camera x,y`.

From the platformer demo (F5 3j-3k, `examples/nightfall/`):
- [ ] **A landing played whole**: a jump onto a barrel straight into the next jump showed its soles
  on the barrel for one frame (none in a GIF of every other frame), so he seemed to float; the demo
  holds the land's last two drawings by hand (`settle()`). A jump leg playing its `land` part whole
  before the next leg, and a check for feet that touch for a frame only.
- [ ] **A leg's stride**: a leg's `frame(f, t)` knows the frames into it, not the way gone, and its
  pace is constant, so the demo carries the run's phase from leg to leg and writes a speed-up as a
  leg a frame. A leg's `stride` (px a drawing: the drawing by the way gone) and a pace from one
  speed to another along it.
- [ ] **A climb by its anim's stride**: the climb leg rises its pace every frame while the climb
  rises 4 px a drawing with the soles on the rungs, so the demo snaps the route's y afterwards.
- [x] **`genre(name)`**: a profile's data is handed back only where it is declared, so the demo
  writes the jump's 48 and 600 again; a lookup as `card(name)` has. Done (F5 5c): `genre(name)` gives it back.
- [x] **An anim frame's data in a scene**: done: `c.data(name, frame?)` returns frame metadata written via `c.setData()`.
- [ ] **A stretch of a strip**: a backdrop strip laid at a layer's x (a town that scrolls in, not
  one that grows in place) is a helper by hand: a clip round `pattern`, its x0 worked out, and when
  it comes on the picture worked out as (x - 320) / parallax. `pattern`/`scroll` taking a stretch
  (`from`, `to`, `at`), and `describe` saying at which camera x each thing comes in and goes out.
- [ ] **A strip's seams**: where a stretch may begin and end (a house's side, not through one) was
  read off `pxl ascii` by a script. A strip's card carrying its `cuts`, checked against where a
  scene cuts it.
- [ ] **A strip along a profile**: hills falling 38 px under the town took runs of columns, each
  clipped. `pattern(..., { along: (x) => dy })`, or `scroll()`'s y as a function of x.
- [ ] **`check` under a camera**: "stamp drew nothing, wholly off the canvas" on frames where a
  strip's last copy or a spike tile's empty row lands on the picture's edge, and a loop that doesn't
  close in 60 s for a scene whose own `frames` are its loop (closed through black).
- [x] **`shot --gif --vs`**: done: stacks before/after animated GIFs on a shared clock (`--vs <rev | file | dir>`).

From top-down 32's bodies at 48 px (F5 4a-4d, `lib/characters/hero.px.js`'s G32 and SLIM32):
- [x] **A smear that follows the blade in 3D**: done: `j.smear(path, width, paint, { behind? })` in `rig3d` draw hooks renders depth-tested 3D blade trails (`V3[]` ribbons or `[V3, V3][]` quad strips) occluded behind the body, alongside `j.rod(..., { behind? })`.
- [ ] **A foot that rolls**: rig3d's foot is a level ball, with no heel strike and no toe-off; `lift`
  raises the whole foot, and a passing or kicked-back foot can't point its toe down to show its sole
  (F5 4f: the slim's passing leg could only change its knee and its place). A pose's `roll` per foot.
  F5 6a7 did half: `heel` turns a foot on its ball (a toe-off; with `lift`, a swinging foot's toe pointed
  down) and `toes` turns it out; a heel strike (the toes up, the foot turned on its heel) is still to do.
- [ ] **Hair and cloth after the body**: the head is baked and the plain outfit has no drapes, so
  nothing lags a frame or two as in every reference (`dress()` has trail and sway).
- [ ] **A stride seen from above**: a long leg's true stride runs down the screen (the slim's feet
  11-13 rows apart walking facing us, the refs 3-5). Worked round by a cell's `deep`; it belongs in
  rig3d, as `soles` now does.
- [ ] **The lean by the heading**: rig3d leans the spine the way the shoulders face, so a lean in an
  attack that turns them 80 degrees tilted the head 4 rows. Worked round in `posed()`.
- [ ] **A bob apart from the stride**: the stride grows with the leg (`legs`) while the bob stays in
  screen px, so the slim's run reached past its bones by a pixel. A cell's `bob`.
- [x] **rig3d cuts at its frame silently**: done: explicit `w`/`h` frames now emit a `rig3d:` warning naming clipped edges whenever non-ink fill pixels (or uninked bounds) overshoot the frame.
- [ ] **`genre` on a rig's blocks**: it goes to the painted moves only, so the lab wrapped each block
  anim in an anim naming the genre (6 lines).
- [x] **`pxl study` on frames**: done for PNG frame folders: `pxl study <folder> [--fps N]` reads a directory of PNGs in natural filename order as an animation clip (`--px 1` forces native 1× pixel art). Still open: atlas/joint-track imports.

From painting the slim (F5 4e-4f, `lib/characters/hero32.px.js`; the user: a hunch from 45 degrees, the slim re-pitched to 15):
- [ ] **Re-pitch a body keeping its rows**: moving the slim from 45 to 15 degrees scaled every upright
  length by hand (cos 45 / cos 15: bones, `reach`, the shoulders' drop), the foot box by sin 45 / sin 15,
  and the blade's rise by a new cell number (`upright`); growing the chibi two rows (F5 4g) was 1/cos p by hand
  again, and its arms changed silently with the new `h` (rig3d's `h`/`heads` fill only what the body doesn't
  give). figure()'s lengths for a height on the screen at a pitch.
- [ ] **`soles` at a low pitch**: it moves the feet in px of depth (2.9 facing n at 15 as at 45) though the
  rows it evens out shrink by sin p, so the walk's back leg went out of reach; worked round by `deep: 0.8`.
  Move them only as far as a row needs.
- [ ] **views()'s retouch grid on its bake**: the bake's square follows the pitch (27 px at 15, 31 at 45)
  while the grid stays 31, so `pxl ascii` prints columns 2 off and the render shows through rows the grid
  doesn't give (worked round by rows that erase). `rest: "erase"`, ascii in the grid's columns, and a row
  as [column, keys] (placing a 13 px face by counting 31 columns went wrong twice).
- [x] **Arms longer than their bones**: done: `poseFlaws().armReach` + `pxl check` warns past 1.5 px over-extension.
- [ ] **A genre's `colors` and body shares checked**: nothing reads topdown32's 24 against a figure's colors
  (a lab sprite counted 18), nor its `body` shares (head, legs) against the blocks: the chibi's legs 0.29 was
  the hip in 3D over 48, the sprite reads 0.23 (F5 4g). As check reads `height`.
- [ ] **A reference cell read as text**: `pxl describe <png> --at` reads one image's region but doesn't lay
  layers over each other (LPC's body, trousers and head): a third throwaway script (F5 4g). `--over
  layer.png` and `--cell WxH c,r`.
- [ ] **dress() paint by px across**: a V neckline by angle came out a column of skin where the tunic
  narrows (worked round by reading bodyRadius in the paint); and the skirt is 2.4 px whatever the body.
  The paint given the point's px across; the skirt's length a field.
- [x] **A normal map's name clash**: done: `sheet(..., { normalSuffix, emitSuffix })` + early clash warning in `pxl check`.

From painting the chibi and reading 3D models for it (F5 4h-4i, `lib/characters/hero32.px.js`'s `chibi_*`; the user:
puffed sleeves, domes on the shoulders, big hips):
- [ ] **dress()'s defaults on a wide body**: the sleeve starts at the shoulder joint, so its round top rose
  2-3 rows over the tunic's tapering shoulder, outlined (worked round by a lower joint, `cap`); the skirt is
  round while the body is 0.84 as deep, so it stood 2 px out behind and ahead (17 px against 13). A
  `sleeveFrom`, and the skirt flattened as the body is.
- [x] **dress()'s far arm on a tie**: done: `dress({ farBy })` skips far-limb darkening when left/right depth difference is within `farBy` px.
- [ ] **An elbow bowed out**: an arm a px longer than its reach bends out by the default hint (the chibi's
  hanging elbows 1.6-2.5 px out, the sleeve widest there) and nothing says so. A LOOK in check, or a hint
  whose out is 0 for a hanging arm.
- [ ] **Hands from the body's middle**: narrowing the shoulders moved every approved pose's hands (they
  are given from the shoulders); worked round by `hang` on the idle and the walk. Hands optionally from
  the body's middle, as the feet are from under the pelvis.
- [ ] **A views() head and the blocks' sphere round alike**: the run facing n stood a row taller painted
  than in blocks (the head stamped at its rounded middle); worked round by holding the rise facing n.
- [x] **Re-material a finished field**: done: `field.mat(name, { override: true })` replaces all inner `.mat()`/`.paint()` assignments and skips overridden inner paint callbacks.
- [ ] **An include's `as` and its object**: `h32.CHIBI` threw "not defined" (the object is the file's var);
  the error could say so, and a kit's maker resolve its own names.
- [x] **`pxl study` of a 3D model**: done: `pxl study <model.stl | model.glb | model.obj | file.blend> [--up z|y]` outputs geometry/watertight/volume/area/symmetry stats, a 10-band height silhouette profile, suggested pixel-art targets, and a multi-angle turnaround sheet.

From the chibi's lines inside and its trousers (F5 4j; the user: the legs' blocks show where they join the hips, the
trousers in two colors; done here: surface()'s and rig3d's `inner: "dark"`, dress()'s `trousers`):
- [ ] **A joint from a part in front**: at 48 px the depth gap at a seam can't tell them apart (the chibi's
  shoulder joint 0.6-1.2 px, the arm along the torso 1.1-2.0, the hem over the thighs 1.0-6.6), so "no line at
  a joint" needs the rig to name its joints; and a row down an upright surface seen from 45 degrees is a pixel
  deeper, so two parts meeting on one continuous surface (a belt over trousers) get a line. A seam rule that
  knows a continuing surface.
- [x] **Melt pieces into one part**: done: `j.union(pieces, { smooth?, part? })` smooth-unions `rig3d` pieces/fields while keeping each piece's material/paint and optional part tag.
- [x] **dress()'s far limb on a tie** (the forearms in 4h, the legs here): done via `dress({ farBy })`.
- [ ] **Where a figure's lines fall**: `pxl study` counts the inside's dark lines, not where they fall (a
  joint, a hem, a limb in front); and no command lists a frame's parts by row (img.parts knows them).
- [x] **`clean` cuts the silhouette's last pixel**: done: sliver cutting is skipped under `inner: "dark"` where no 2-px black run exists, and `surface({ clean: { slivers?, specks?, keepGlint? } })` gives granular control (plus `SurfaceMat.flat: true` to eliminate checker speckle on thin blades/shafts).
- [x] **`shot --vs` an uncommitted before**: done: `pxl shot --vs <dir>` loads previously built PNGs/strips from a directory (including with `--diff` and `--gif`).

From the top-down 32 kit (F5 4k-4n: 3D drafts reduced and finished by hand; the user: jagged edges, thin shapes, gaps in
the contour, a square patch of grass; done here: `shrink: { by, cover, ink }` with its edges treated, `pxl check --edges`,
`c.closeLine()`):
- [x] **A kit's maker and its checks**: done: `Project` tracks `included: this.depth > 0` on `groups`, `views`, and `figures` so `pxl check` covers figures/views/groups generated by calling an included kit's maker from the main file (and resolves cross-namespace `views({ like })`).
- [x] **`pxl compare` on views() heads**: done: `pxl compare --anchor` aligns by pivot (and automatically aligns when comparing two pivoted assets of differing sizes).
- [ ] **`pxl lib draft` options**: it takes no builder options (a momiji's season), and doesn't say the colors it
  drew in (the hand pass needed each tone's hex). `--params` and a palette line.
- [x] **`look3d({ mats })` leaks**: done: `look3d()` is now saved/restored across non-shared `include()` calls (while `{ palette: true }` style includes continue to share `look3d`).
- [ ] **Frozen drafts**: the PNG is written only when the frozen sprite itself is built (parts and passes on top
  never write it), and `frozen` refuses `shrink`. Build missing frozen PNGs with whatever uses them; `shrink` beside `frozen`.
  The library's frozen cells (F7): the seven that nothing read removed (the cottage's, the spruce's, the oak's and the
  momiji's drafts at topdown/16, the cottage's at topdown/32, village32's pot and barrel), their live renders kept
  where the comments send a reader for size and light; oak_big's trunk, read by side.px.js as a plain PNG, given its
  recipe as a frozen cell of that PNG (lib/nature/oak_big_wood.px.js). The 23 left stay frozen with their proof, pxl
  check's drift check (0 px, run by the examples' test): each is the base of an approved hand pass, and frozen it is
  the alarm that fails a test when an engine change would move it; two are slow too (trees' oak at topdown/32, 37.6 s
  live, and its momiji, 8.2 s), which freezing spares build, shot and serve (check still pays them).
- [x] **A genre read back**: a file that includes topdown32 can't read its `shadow` (`genre(name)` with no spec
  throws); scenes copy the numbers by hand. Done (F5 5c): `genre("topdown32").shadow`.
- [x] **`sdf.lathe(points)`**: done: `sdf.lathe([[r, z], ...], { round? })` revolves a 2D radius-height profile around Z (plus `sdf.prism([[x, y], ...], h, { round? })` for extruded 2D polygons).
- [ ] **Paint thinner than a pixel**: seams painted on a 3D face (0.02 m at 32 px a meter) vanish with no word.
- [ ] **Folds under a flat light**: a robe's rippled radius takes one tone at a figure's light; folds were painted
  by angle. An `ao` for rig3d, or a fold paint helper.
- [x] **`shot --vs` a folder**: done: `pxl shot --vs <dir>` compares against a folder of built PNGs/strips.
- [ ] **Functions-only includes**: their names land in every including file's scope (a `ring` hid pxl's ring()).
- [ ] **`check --edges` on things made of pieces**: blades, leaves and a flat-footed outlined figure read as tips,
  notches, gaps and clipped corners. A card or sprite flag (`pieces: true`, `foot: "flat"`), and a repair helper
  (exact patches) beside the check: a 20 px pot's lip-over-shoulder S took a lab search.
  In part (H2): `shot` says loose pixels (blades, sparks, smoke) in one line instead of the lists; `check --edges`
  lists them as before, and a flat-footed figure's flags are still open.
- [x] **A line key a step darker**: topdown32's line is each ramp's darkest, which shading also lands on, so the
  check reads doubled lines. Done (F5 5d): surface's `ink: true` or `2`, the line its ramp's first key (or two),
  the fill never landing on it, as racing_topdown's kit draws it; topdown32's approved kit keeps its line.
- [ ] **Terrain-aware placement**: "its foot not in the water" took a region per placement (`expect inside` takes
  every pixel), and nothing reads the terrain a tilemap's corners make; a lone corner of one terrain between tiles
  of others is cut square. A foot-on-terrain rule, and a check for lone corners.
- [ ] **Trees by the call**: make3d.oak takes no fork, limbs or crown clusters (a taller, fuller oak needed
  `make3d.define`).
- [ ] **Standing ground cover**: `corners()` makes flat tiles; tall grass needed its 14 edge masks as sprites, and
  a 3D draft of it covers half its square (the ground 32 px a meter both ways, what stands seen from 30 degrees).
- [x] **`pxl study` of a mesh**: done: `pxl study <model.stl | model.glb | model.obj | file.blend>` studies meshes with turnaround, watertight/symmetry stats, and 10-band height profile.
- [ ] **The demo's scene (F5 4o)**: a stamp placed by `beside`/`on`/`apart` can't get the genre's shadow (nothing
  gives a placement's final box at draw time), so `village32` places by numbers and writes the relations as `expect`
  rules; those rules judge a placement's whole drawing (a person south of a road "overlaps" it) and refuse a
  negative gap. A foot option on the rules, and a placement's box readable by its shadow.
- [x] **`delay` runs ahead**: reference.md says "start later", but the stamp adds it to the clock (a copy with delay
  100 shows its frame 1 at t 0), so sway's "delay growing with x" sends a gust from the right. Fix the doc or the sign.
  Done: the doc. `delay` is said as ahead by `ms`, and sway's line and environment.md say which way a gust then runs.
- [x] **`effect("sway")` on lib sprites**: done: `pad` (boolean or integer px) expands canvas horizontally shifting pivot/sockets, `profile: (phase) => number` customizes the sway curve, and `lag` delays upper rows behind base.
- [ ] **An anim's LOOK counts all frames together** (the oak's sway: 46 steps where each frame has 8-12); and the
  built GIF merges still frames, so frames can't be stepped. Per-frame LOOK lines; `shot --frames ... --at` in rows
  at its zoom.
- [ ] **`hero32.pace`**: route() wants a pace by direction and hero32.px.js exports none (the traveler has one).
- [x] **Sort ties**: done: `sort: "y"` now breaks equal-row ties by `z` (and `c.y(y, z, fn)`), and `stamp(..., { sortY })` sets an explicit sort row without moving the drawn `y`.

From racing top-down (F5 5a-5d, `lib/vehicles/car.px.js`, `lib/architecture/track.px.js`, `lib/nature/trackside.px.js`;
the user: one camera at 58 degrees for the cars and what stands, a line all round each prop in its own darker tones;
done here: `genre(name)`, surface's `ink: true | 2`):
- [x] **The genre's ink checked**: `ink: { character, tree, prop }` is a note; nothing checks an edge against it, so
  topdown32's kit passed with a line on its shadow side only. `pxl check` reading it on what names the genre: a
  character's edge near-black all round, a tree's or prop's a line all round in its parts' tones, none near-black.
  Done (F5 5e): an asset's `category` beside its `genre` (sprite, anim, `turnaround()`, `rig3d()`), read by the
  genre's `ink` (`character`; `"own"`: pxl study's measure, its share and side in the warning); a sprite's
  `ink: [ramps]` lines a hand pass all round; topdown32's kit lined with it, its `ink` now `"own"`.
- [x] **The cottage under the ink**: `_cottage_td32` says `category: "house"`, a key topdown32's `ink` doesn't name;
  read as a prop, 83% of its edge is lined (the left post's column `#3e2018` near-black, the chimney's top unlined,
  the plinth's corners 3 px deep). Fix those, then `house: "own"` in the profile.
  Done (F5k): the post's outer column the wood's dark, the chimney's cap lined over the roof in the stone's darkest,
  the plinth's last stone out to its line as the first and each joint's foot in the stones' shade, the porch floor's
  line under itself, the step lined 1 px all round (its face two rows of shade, as the floor's): 160 px; topdown32's
  `ink` has `house: "own"`, 98.5% of the edge lined (left: the posts' 5 rows in the eaves' shade, the wood's dark on
  itself, it having none between that and its near-black).
- [x] **The heroes under the ink**: hero32, hero and hero_side fail "near-black all round" by 2-5% (skin pixels at
  the throat), their attacks by 9-29% (the slash's arc, an effect with no line). Close the throat, the arc on a layer
  the check skips, then `category: "character"` on their rig3d().
  Done in part (F5k): hero32's throat closed (facing us the line at the chin's two ends, in its head's view; in
  profile the jaw's front px made the line where they lie on nothing, since F5o by a draw hook), hero_side's by a draw
  hook (the chin's px made the line where it lies on nothing: the run's and the dash's lean; since F5o the jaw's end
  beside the collar too); `category: "character"` on hero32's walking rig (`figure()`'s `category`) and on
  hero_side's rigs, read and passing. The rest below.
- [x] **The heroes' rest under the ink (F5k)**: the attacks (hero32's, hero's) aren't read: the crescent is painted by
  the move's draw hook into the figure's own frame, in its depth, so no category or layer leaves it out; without it
  their figures still fail on the head turned between the views and the crown (hero32's attack_e about 3%, attack_n
  4%; hero's attack_e 2.0% since F5l's crown, on the line). Line those, then rig3d keeping the figure's pixels before
  its hooks (as it keeps their box for the height check) for the ink check to read, and the category on the attack
  rigs (the chibi's attack too).
  Done (F5l): the 16 px hero's walking moves, which failed in profile (idle_e 3.4%, walk_e and run_e 5%): the crown's
  back px in the line (his profile head's STRANDS.w), the throat by a draw hook on character()'s walking rigs as
  hero_side's (the chin's px made the line where it lies on nothing: a px walking and running in profile; the
  villager's and Reva's walk too); the nose's lit px kept out of the line (1.7% of the edge in profile, under the 2%);
  `category: "character"` on his walking rig (character()'s `category`), read and passing.
  Done (F5m): the chibi's walking moves (`chibi_*`), which failed in profile (idle_e 2.6%, walk_e 1.6%, run_e 2.9%):
  its head's px made the line where they lie on nothing by a draw hook on its walking rig (figure()'s `under`, the
  chin's and the hair's dark: the chin's corner in each move, running 2 px of its front, at rest the nape's last px;
  37 px over the frames, none facing us or away); the nose's lit px kept out of the line (0.9% of the edge in profile);
  `category: "character"` on its walking rig, read and passing.
  Done (F5n): rig3d keeps a figure's pixels without what its move's hook paints and with what the rig's own hook adds
  after it (`img.figureImg`, on a rig with a category whose move has a hook; a copy, a flip and a swap keep it), and
  the genre's ink reads them; the attacks lined: the 16 px hero's by his walking rigs' throat hook (the chin's corner
  in profile, 2 px over 2 frames), hero32's by the same hook on his attack rig (figure()'s `attackUnder`, the skin's
  and the hair's dark: the head turned past the shoulders); the noses' lit px kept out; `category: "character"` on
  the three attack rigs (the chibi's passing as drawn), read and passing (unlined: hero's s, e, n 1.7%, 1.9%, 0%;
  hero32's 0.3%, 1.8%, 1.9% since F5o; the chibi's 0%, 0.9%, 0%).
  Done (F5o): the four gates had closed the line by a px added outside the silhouette (under the exposed px, or a
  retouch row's `k` beside it): 2x2 squares, Ls and bumps on the contour. Now the exposed px itself is the line, by
  one hook (hero.px.js's `throat`, used by hero32's figure() and hero_side): none where the line would turn a corner
  there (left in the 2%); hero_side's also the jaw's end beside the collar, turning but never a T. hero32's w row 21,
  nw rows 7 and 10 undone; his nw jaw's back px and his n head's crown at its two steps (walking too) made the line;
  the nw crown's top and a px at its side left unlined (a flat run or a px outside would close them). Against 5ee0986
  no new 2x2, L or clump of the line on any move of the four but hero_side's idle (an L a frame, the jaw's end on the
  collar's corner) and sprint (3 Ls over 2 frames), which fail the 2% without them; hero32's chin facing us keeps the
  2 px outside at its ends (a clean diagonal). hero32's attack_up at 1.9%, hero_side's sprint at 2.0% unlined.
  Done (F5p): the line's L-corners on the four (check --edges' doubled over every frame: 79 on the 16 px hero, 25 on
  hero32, 45 on the chibi, 10 on hero_side). First F5o's own on hero_side: throat()'s `side` now turns a line px it
  would make a corner of into the fill beside it when that px lies inside (the collar's corner under the chin: the
  idle's 4, the sprint's), and leaves the px unlined when it lies on the edge (the sprint's chin over its pinhole);
  the sprint 10 of 651 unlined. Then the approved art's: the crown's top in profile one px shorter in its rows (the 16
  px hero's STRANDS.w row 7, the chibi's CRETOUCH.w row 5), and on the bodies one hook, hero.px.js's `ells` (every
  figure's rigs after throat(); lineFlaws's rule: an elbow sticking out erased, one turned in the fill beside it; the
  attack's sword and crescent taken in its own hook, the guard's corners kept). Doubled 0 on every move but hero32's
  attack_up (its guard, 1 px), no new 2x2, L or clump of the line against 5ee0986, notches not grown; the 16 px
  villagers and Reva with them (villagers32's own figures unchanged).
- [x] **The genre's ink reads the line's color, not its shape**: "near-black all round" passes a line with L-corners,
  and check --edges' doubled is a LOOK read on one frame of an anim (`--frame N`), so four gates closed the heroes'
  line with Ls and passed. The ink rule reading the doubled over every frame (as a share, or a LOOK line per anim).
  Done (F5q): where the ink reads by category ("character" or "own"), it counts edgeFlaws().doubled on the same frames
  and pixels (the figure without what its move paints, where the frame shows them: not under a sword or a crescent):
  a LOOK line per asset, how many over how many frames and the first four `frame f: x,y`; what ran says "(and its
  line's L-corners)"; `shot` rings them orange on the frame shown.
- [x] **The L-corners the genre's ink now reads (F5q)**, for the user to decide which are meant: the cars 16 of 64
  headings 1 each (car.px.js), the karts 29 of 108, 47 in all (kart.px.js), track_behind's `_lamp_0_s` 1.
  Done (F5s): each one turned inward (the clear across its elbow) the fill beside it, the silhouette as it was, by one
  hook after the shrink, car.px.js's `ells` (hero.ells()'s rule for a line in a given ink: the car's line is the
  genre's ink, not its `k`); the kart's by an include of the car, after its head, hand pass and foot (the jaw's line on
  the wheel among them), the east by the mirror: 10 of the cars' 16, 40 of the karts' 47, a px each. The lamp's by
  hand in STAND (its stepped foot's slope, a px: the iron's fill). Kept, 13 LOOK lines: the elbows sticking out (the
  cars' side at a wheel's cut, ne and sw; a near tyre's lower corner, laguna 101 and 281, and the karts', 240 and
  120), each erased steps the silhouette out of order (check --edges' steps +1: the cut shrink's own refuses), and two
  Ls of a fill's tone beside the line, not the line (kart 255 the frame's trim F, fuego 278 the tyre's T). check
  --edges' steps, tips, notches, bridges and gaps the same on every heading.
- [x] **How light a line may go**: an `"own"` line was taken as light as the check allows, capped by hand at L 0.5 so
  it reads on the grass. The genre's ink a floor against its ground, and `--readings` saying each line's room.
  Done (F5r): a genre says the ground each category stands on, `on: { tree: "mg" }` in its roles' keys (topdown32's
  and racing_topdown's the island's grass, m 0.74 its darkest); where it does, pxl check reads an `"own"` line against
  it, a LOOK past 2% of its edge lighter than the floor, 0.24 under the ground's darkest (the least topdown32's 19
  approved lines keep: its oak's 0.249, its line at the hand cap; median of the library's 29 "own" lines 0.295), and
  `--readings` says each line's lightest, the ground's darkest, the gap and the floor. pxl lib draft unchanged: its
  line is its role's first key, by hand in the profile, and every role's line key of both genres keeps the floor
  (the lightest h, 0.38).
- [ ] **The floor reads lightness alone (F5r)**: racing_topdown's barrier (its white blocks' slate line, L 0.58-0.65,
  0.10 under the grass's m) and gantry (its posts' slate, 0.58, 0.16 under), track.px.js, are under it and read on the
  grass all the same, slate on green (the user looked: they stay as drawn, pxl check's LOOK on them with them). A floor
  that reads the hue too, if such notes pile up.
- [ ] **A decal at some headings**: a builder's decal is drawn at every heading turnaround() draws (the roof's number
  only square on took two turnarounds a livery). A decal's `headings`.
- [ ] **Shrink keeps the boxes**: a shrunk turnaround sprite loses its `footprint` box, so the genre's footprint check
  fails every rotation; and a wrap decal's `size: "px"` is read at the 3x render, not the final scale.
- [ ] **A heading to a rotation**: route()'s frames name 8 directions; a family of 16 or 32 rotations needs its own
  atan2 (`car.facing`). `T.facing(heading)` on turnaround()'s result, or `route({ dirs })`.
- [x] **`anim({ bg })`**: done: `bg` fill option is now accepted on `sprite()`, `anim()`, and `scene()`.
- [x] **Corners by mask and by place**: done: `corners()` passes `mask` as the 5th callback argument, and `tilemap({ map })` accepts a function `(maskOrCh, col, row) => assetName | null`.
- [ ] **trail() drops short stretches without a word**: a path stepped in its own units that moves under 0.8 px a
  step draws nothing. A warning, or `step` in px.
- [ ] **A route as a racing line** (F5 5g, examples/race_topdown.px.js): `at(s).heading` on an arc blends the legs'
  ways linearly (4 degrees off the tangent; park.px.js's runners read it, so a fix is shown first); a route doesn't
  close (its start mid-straight so the last corner rounds); a speed by place (slower into the bends) needs its time
  per px summed and inverted by hand. The tangent, `loop: true`, `route({ speed: (s) => v, frames })`.
  F5 7c's race_behind wrote its own course again (straights and arcs of their own radii, the lap closed by solving
  two straights, the time per px summed and inverted): a radius per corner, `round: [r, ...]`.
- [ ] **expect on what lies under, and against many** (F5 5g): "on the asphalt" recomputed corners()'s blend in a
  region function; "on no prop" took 104 `apart` rules. `inside: [a, { layer, keys }]`, `apart: [a, layer or list]`.
  F5 7c: from behind the floor under a kart turns with the camera, so no screen region says it (the demo checks the
  tyres on the map in its own code); and a rule on a placement drawn only some frames fails where it isn't: spans by
  hand. A region given the frame; rules that hold where their placements are drawn.
- [ ] **skid()'s span** (F5 5g): marks laid over a bend and left there need `t` held at its end and the length cut by
  hand (skid passes trail no `from`; trail has no `until`). `from`, `until` and a wear time.
- [ ] **Small lib papercuts**: the 5x7 font has no `_ < >`; a card's `draw` mats are keys of its entry's palette
  (each file included with `palette: true`, palettes clashing); one heading of turnaround() is always `<name>_s` (a
  `base` alias per prop); a file included twice by the same path runs twice ("Identifier 'trees' has already been
  declared"); a card's cells keyed by camera and density can't hold two genres at `topdown/16`; `sprite({ png })`
  of a turnaround's PNG loses its pivot (a bush floated over its shadow); `trees.grow(spec)` handed to turnaround()
  fails with an error that names no field.
- [ ] **A line outside a genre's box**: the 1 px line round a 32 px barrier makes it 34, so two laid a box apart
  overlap. The genre's boxes (and `pxl lib draft`'s fit) saying whether the line counts.
- [x] **`pxl study` on a lib sprite's edge (`--px 1`)**: done for `--px 1`: `pxl study --px 1` now forces native 1× pixel art without fractional upscaling misreads. Still open: explicit outer-ring vs shadow-side edge share.

## Characters (from dogfooding a 64 px character)

Each of these was first worked around by hand in an art file or by a Python script on the side.
characters.md has the workflow they serve.

- [x] **`runs()`**: `runs({ 30: [[19, "3H3"], [23, "deeR"]] })` places `[x, chars]` runs at
  absolute x, so nothing in a wide figure is counted by hand.
- [x] **Close outline gaps**: `inline: { color, keep }` turns only light edge pixels into the line
  and keeps the dark ones, selective colours included. Still open: thin parts. Putting the line
  outside fixed one calf and fattened the other, so thin parts stay a hand fix.
- [x] **Downscale on import**: `png` + `shrink: n` takes the most common colour of each block. It
  reproduces the side script exactly, pixel for pixel.
- [x] **Reference / guide layer**: `layer(..., { ref: true })` shows in previews and the live viewer,
  over the art, and is left out of the export, sheets and stamps. (Aseprite reference layer.)
- [x] **Silhouette compare**: `pxl compare art.px.js <asset> ref.png [--shrink N] [--offset x,y]`
  prints each row's opaque extents side by side. Comparing rows like this showed a figure 1–3 px
  too wide per side, which no preview made obvious.
- [x] **Pose skeleton import**: `pose("pose.json", { scale, x, y })` draws a detector's bones and
  joints. It reads `{ name: [x, y, score] }` maps and OpenPose COCO-18 or BODY_25. The detector
  stays outside pxl.

## From the tropical forest

Each was first done by hand in the forest's files; `examples/tropical/` now uses the shipped ones.

- [x] **Projected cast shadows** (ae43468): `stamp(name, x, y, { cast: [0.62, 0.22] })` lays the asset
  flat on the ground from its base (a pixel h above it lands h * (kx, ky) away), after `flip`, for a
  `shade` layer. A `silhouette` stamped at an offset is an upright dark copy: for tall objects it
  reads wrong, and a mirrored palm then throws its shadow the other way.
- [x] **Relight a flat sprite** (ae43468): `relight(where?, { light, reach, strength, ramps })` steps
  every pixel along its ramp by the edges it sits on. A reduced palm (3 greens that `palettize` merged
  into one) gets its depth back with it, pixel for pixel what the hand-written pass did.
- [x] **Corner tilemaps** (ae43468): `tilemap(map, { corners: "#", map: "dirt_" })` reads one char
  per tile corner and picks each tile by its corner mask. The corner-to-mask loop had been
  hand-written twice (topdown.px.js, the forest's trail); reference.md maps an LPC terrain block
  to the masks.

## Animation and editors (from the studio pipeline handoff and a second look at Aseprite / Pixelorama)

The studio pipeline drove Smack Studio (bone rigs), Warp Studio (pin meshes) and mocap guides;
what its curator accepted was drawn poses composed from parts, reviewed as whole cycles. In order:

- [x] **Onion review sheet** (f613acc): `_preview/<anim>_onion.png`, a motion map plus each frame over
  its neighbours' ghosts, wrapping to show the loop seam. (Aseprite / Pixelorama onion skin, as an
  image: an agent can't watch a GIF.)
- [x] **Sockets and sorted layers** (f613acc): `sockets` on assets, `stamp(..., { at: "id.socket" })`,
  `layer({ sort: "y" | "z" })`. Parts attached per pose with a draw order per frame; top-down depth
  sort. (Aseprite cel z-index; engines' y-sort.)
- [x] **Motion guides per frame** (c43c0e1): `motion("walk.json", { dir, scale, at })` reads a guide (joints per
  frame, which foot is down, which limb is nearer) and `pose(frame, { sides: true })` draws it, limbs
  colored by side; anim previews show `ref` layers. CC0 walk and run cycles in 8 directions ship in
  `examples/motion/`, converted from the pipeline's projections; the tropical girl walks with them.
  Skipped: dimming inferred joints (the CC0 projections have none).
- [x] **Register by a point**: move each frame so a marked point (the pelvis) lands on the same x, with
  one y offset per cycle; never by the bounding box. `register: "m"` (or `{ key, x }`) on a sprite
  or anim: a marker pixel per frame, best in a `ref: true` layer (in the art it's erased once found);
  each frame moves sideways to put it on x, y left alone (the bob; a constant offset is the pivot's
  or a layer's job).
- [x] **Small warps for secondary motion** (b20305a): `warp((x, y) => [dx, dy], where?)`, whole-pixel
  offsets read back from each pixel's new place (no holes, no new colors): the useful side of Warp's
  pins. The forest's breathing and the jaguar's shear became one line each (identical output). For the
  walking girl's hair it fell short: a stretch on the rise alone read as a twitch, so the hair became
  a part drawn in four poses, picked a frame late. Skipped: `breathe` / `sway` helpers (each is one line of
  `warp`; recipes in characters.md §9). Not for bending limbs.
- [x] **Scatter near a color** (67bc9ee): `scatter(..., { on: "g", near: "aAo", within: 3 })`, and scatter
  picks sort with stamps in `sort` layers. The forest's hand-computed trail-edge grass became one
  scatter. (Selection border / expand in both editors.)
- [x] **Map tones onto a ramp by luminance** (c64d91d): `rampmap(ramp, { where, hue })`, an op rather than
  an import option, so it works on anything drawn too. The palm's hand-written color map became two
  rampmaps (identical output). (Pixelorama Gradient Map.)
- [x] **Export `.aseprite`** (f17ed83): `build --aseprite` writes layers, frames with durations, the tag,
  slices and the palette (keys as color names). Outline, shade layers and glow go to one layer over
  the others, so the file shows exactly the built frames; Aseprite 1.3.18 renders the girl's walk and
  the forest pixel for pixel. One way: nothing reads it back. (Documented format; zlib cels.)

- [x] **Hair physics** (35a57b4): `chain(anchors, { links, length, gravity, drag, rest, stiff, move })`,
  Celeste-style: points that follow an anchor with inertia and weight, simulated over the loop until
  it repeats, plus Celeste's way of following (`follow`, `step`, `max`). Asked for after a GameMaker
  hair-physics clip. For the 32 px girl it read wrong (it turned her hair into a point): her hair is
  drawn, cut straight, and its ends swing like a skirt's hem. Kept for long hair, tails and scarves.

- [x] **`pxl describe`** (2df0431): a whole scene as text an agent reads at once (asked as an experiment:
  how to translate a whole image for the model, compressed but semantic). Levels: painting steps by
  source line, placements with repeats folded, cell maps (on top, color, light), and how each
  placement stands out after lighting; exact pixels of a region on request. The Halloween scene:
  ~11k characters against ~60k for its raw keys, and it measured what reading the image only
  suggested (three monsters as dark as the ground around them). Any PNG: index keys and a map of
  repeated 16x16 tiles. Second pass (study: object lists beat raw grids for LLMs, ARC 2305.18354):
  OBJECTS with visible ranges, feet, cover, nearest neighbours by pixel gap, OKLab contrast and
  motion; shapes at any offset on clear backgrounds. Blind readers: preview 66%, first form 77%,
  this 100% (20 questions, two scenes, one held out). Then `--diff` (what changed since the last
  describe: moved, redrawn, recolored, regions; b285ad1), objects in opaque PNGs (large one-color
  patches as background, the rest as objects; touching things merge and lit renders band: 460780d)
  and `--brief` (a third of the size, 96% on the same test).

- [x] **A leaner skill, again**: SKILL.md had grown back to 30 KB (~7.5k tokens, every session that
  draws) as each round added its lines; now 13.5 KB, a map whose parts point to the guide sections,
  `pxl help` and `pxl --help`. The examples' table moved to `examples/README.md`; the three art rules
  only SKILL.md had went to characters.md §7. A test keeps it under 14,000 characters.
- [x] **A leaner skill** (c007439): SKILL.md from ~5k to ~2k tokens (the core, a one-level "where to
  look" table); scene guidance moved to `scenes.md`, read only for scenes; `pxl help [name]` looks
  the reference up instead of reading it (~350 tokens for the index, 200-850 per name, against ~9k
  for reference.md); contents lines in the long guides (Anthropic's skill authoring guidance:
  progressive disclosure, scripts over docs, contents for files over 100 lines). Fresh agents with
  each version: same results (6/6 lookups, 4/4 first-try builds), 2-5% fewer tokens on small tasks
  (a subagent's fixed overhead dominates there), fewer tool calls.

Left out on purpose: effects that leave the palette (blur, curves, HSV, convolution), keyframed
tweens and interpolating between drawings, free rotation of cut-out limbs, 2.5D thickness, 3D layers
(render a base in Blender and reduce it instead), mouse-only tools.

## From the tournament bout (rigs in motion): review tooling first, then the engine, in waves

What a long art session wrote again and again in throwaway scripts (cropping and enlarging ~45
times, exact frames of a 96-frame scene, a shell loop of 66 describes, a light-check comparison over
four scenes, three scripts to see what a haze layer reached), and what the knight's file had to build
by hand. Shipped in waves; each item names the friction it removes.

Wave 1: looking and checking
- [x] **`pxl shot <file> <name>`**: `--frames a,b,c` (timeline frames, not the GIF's, which merges
  equal ones), `--at x,y,w,h`, `--scale N`, side by side; `--vs <git rev | file>` puts the same shot
  of another version under it, `--diff` marks the pixels that changed. Before/after pictures without
  copying old versions of a file by hand.
- [x] **`pxl check <file> [names...]`**: every check that can warn (facing, front marker, light,
  parallel, feet, lettering) on every scene and rig of the file, warnings only, the project loaded
  once, exit code 1 when there is any. An animated scene at every frame of its loop, each distinct
  placement (name, layer, position, image) checked once: the tournament's 96 frames hold 2112
  placements, 339 distinct, 4 s. The checks were moved out of describe into one function both use.
  A rig with 33 poses took 66 describes in a loop.
- [x] **`describe --frame N`, `ascii --frame N`**: describe reads frame 0 only, so an effects anim
  reads "nothing drawn", a fight can't be read mid-loop, a baton raised at frame 0 makes a figure
  "10% too tall".
- [x] **The examples' warnings as a test**: what `pxl check` says on every example, every frame, kept
  in `test/examples.checks.txt` (`PXL_UPDATE=1 npm test` after a change you meant). Its first run
  caught a false positive mid-loop: a slash's smear read as a thing lit from the left; effects now go
  on `unlit` layers, which describe doesn't read a lit side off.

Wave 2: describe and small engine features
- [x] **Blend layers in describe**: an opacity / blend / shade layer's line: what it covers, px
  changed per object under it, px hidden by what is in front ("does the haze reach the castle?" took
  three scripts; the part it seemed to miss was behind the tents).
- [x] **`outline: false` on a layer**: keep 1 px ropes, pegs, smears out of the asset's outline
  (reported twice: a tent's guy ropes, a pavilion's).
- [x] **`plate(relightOpts?, ...items)`**, allowed anywhere (layers don't nest): the castle's
  masses, the knight's parts, a hill's crags and the marshal all wrapped `layer(...items, relight())`,
  and the marshal had to repeat its offset on every top-level layer. All four use it now, pixel for
  pixel the same (`pxl shot --vs HEAD --diff`: 0 px changed).
- [x] **`pxl check` says which rules ran**: a rule only runs where the art says what it needs
  (`world.light`, `world.ground`, `height`, a front marker), and on most examples none does: "no
  warnings" read as approval. Its last line now counts where each ran and says why the others didn't.
- [x] **The examples declare what they mean**: 16 example files ran no rule at all. The five whose
  comments state the light (cemetery, tropical forest and plants, island, sunset) declare it now.
  What came up: a palm flipped for variety in the forest carried its light to the wrong side (fixed:
  not flipped); grass tufts and an 8 px frog gave a side from a pixel or two (a side now needs 6 rim
  pixels facing each way, and pxl check skips brushes scattered many times, as describe does); the
  crypt stays a known misreading (its outline is mostly trims). No example states real sizes, so
  none declares heights: feet and size still don't run there, and check says so.

Wave 3: rigs in motion
- [x] **`twin: "<n>_l"` on a sprite**: its items drawn mirrored before lighting, pivot, sockets and
  facing mirrored: a 25-line draw helper wrapped every op to get a part lit for both facings. The
  canvas mirrors x where pixels are read and written, relight takes the light where it really is,
  `c.mirrored` for the hand-lit choices (a blade's lit edge). The knight's parts use it: the turned
  ones are now the exact mirror of the drawing, where the helper rasterized mirrored coordinates (a
  pixel here and there on rims; every part still reads lit from the right side).
- [x] **`turn` with a part-name prefix map** (`turn: { name, parts: ["knight_", "knight_l_"] }`), so
  pose rigs whose slots name shared parts can use it (the knight's 33 poses do: one rig each instead
  of two built by hand, 0 px changed); **`ik(a, b, target, bend)`** in the DSL (two bones for arms
  and legs; the knight's own copy is gone).
- [x] **`arc(cx, cy, r, from, to, c, { inner, taper })`** (smears, halos, partial rings: the bout's
  smears use it) and **`has(name)`** (a generated part defined once without a guard of one's own).
- [x] Docs: included files share one scope (only an error message said so): reference.md says it, and
  the bout names its clock (BOUT_LOOP, BOUT_SIGNAL, BOUT_HOME), which the tournament's clouds,
  trumpeters and marshal read instead of numbers matched by hand.

## Token efficiency (measured on a fresh agent's sunset scene)

Measured with `tools/tokens.py` in the dogfood folder on the agent that made `examples/sunset`
from the skill alone: 149 model calls, context 38k at the start, 285k in the middle, 415k at the
end. Cache reads were 75% of the cost, cache writes 20%, the text it wrote 4%. Every call re-reads
the whole context, so one more call costs ~27k tokens, and a token read at call 10 is paid ~15
times. Of the 377k the context grew, tool results were ~96k (docs and examples read with
`sed`/Read 39k, its own art file re-read 18k, images 16k, `pxl help` 5k), the tool inputs it wrote
~47k, and the rest (~230k) its own reasoning, kept for the whole run because a sub-agent's run is
one turn. So the levers are, in order: fewer calls, less read early, smaller outputs. Each wave is
measured again on the same brief.

Wave 1: fewer calls.
- [x] **One look, all fixes** (SKILL.md habit): send every edit decided from one look in the same
  message (parallel tool calls are one model call), then one shot. The run made 52 edits, mostly
  one per call.
- [x] **`pxl shot` is the loop's step**: it already builds the asset; its text adds the warnings
  `check` finds on it (at the frames shown) and what changed since the last shot of it (pixels,
  box), so the loop is edit → shot → look, with no separate build, check, describe or `| tail`.
  The run chained build + describe + tail in long commands 35 times.
- [x] **`pxl build` of a whole file prints a summary** (counts, warnings, out dir), not one line per
  asset (knight.px.js: 297 lines, ~3k tokens); `--list` for the lines. Shipped together; shot's
  default size also became an area budget (~600k px, what a preview costs) instead of 1600 px wide,
  which made a whole 2:1 scene cost ~2x a preview.

Wave 2: less read early.
- [x] **Short `pxl help`**: the row that defines the name, then one line per other place that
  mentions it (section and sentence), examples capped at 3 (`--all` for the rest). `help stamp`
  is 5.5k characters, mostly whole rows of other ops that mention stamp.
- [x] **Guide sections on demand**: `pxl help "<heading>"` prints that section of a guide, and
  SKILL.md's table names the sections to read (a walk: characters.md §9-10) instead of "whole".
  The run read characters.md whole twice (10k) and reference.md in `sed` slices (7.6k).
- [x] **`pxl list` as a file's map**: each definition's line range, the comment above it, and the
  assets a loop makes grouped on one line (knight.px.js: 330 lines today). Then an agent reads the
  40 lines of the example it needs, and the asset it is fixing in its own file, not the whole file.
  Shipped: `help stamp` 5.5k -> 1.6k characters, `help plate` 3.0k -> 1.2k; `pxl help "characters
  1 9"` prints those sections; `list` of knight.px.js 330 lines (16.6k characters) -> 22 (2.1k).

Measured after waves 1 and 2: four fresh agents on one brief (a 160x120 night campsite, animated),
two with the skill from before the waves (d393d84), two with it after (a282cfc). Early reading
fell ~40% (docs, examples and help: 50k and 56k tokens before, 32k and 32k after), but the runs
cost about the same: cache reads 15.8M and 22.6M before, 18.0M and 18.6M after (-5% on the mean,
less than the gap between the two runs before); 82 and 107 calls before, 92 and 104 after. Two
reasons: the agent's own reasoning is most of the context (each ended near 265k, of which tool
results were ~70k and written text ~20k), and a cheaper look got more looks (30 and 35 shots
after, 22 and 24 builds before). The edits were already batched (each run wrote its fixes as one
script). The art came out alike. So what's left to win is in the reasoning: split runs (wave 3).

Wave 3: experiments, measured before anything is built.
- [x] **Sub-agents for the props of a big scene**: each draws one prop from its spec in a small
  context; the main agent composes. The reasoning that piles up over one long run is most of the
  context; split runs start fresh. Tried, not adopted: the same campsite brief as a pipeline, a
  planner (palette, plan, scene file), five part agents at once, a composer; twice. Each pipeline
  cost ~1.75x a single agent (cache reads 27.5M and 25.8M against ~18.3M, writes ~910k against
  ~265k; 260 and 243 calls against ~98) and took longer (~40 min against ~27). Every agent pays
  the skill and docs again, the part agents still grew to 126-171k (a part is not a small job),
  and the composer alone cost ~8M, reworking parts that didn't fit. The scenes came out about as
  good, cleaner in places. Worth trying again only for scenes whose single run goes past ~400k.
  Then with forks, through the headless CLI: the planner as a session (`claude -p --session-id`),
  each part and the composer as `claude -p --resume <id> --fork-session`. Every fork's first
  request read the planner's 118.6k from the cache (1h TTL for -p runs) and wrote ~3.7k: the
  reasoning stays in a resumed session, so the prefix matches. But the parts cost more, not less
  (2.65M input units against 2.42M and 2.35M with fresh agents; 1h writes at 2x): each fork rereads
  the planner's 118k, reasoning included, on every call, and peaked at 147-205k. The composer got
  cheap (0.53M against ~1.0M, 3.7 min): parts that share the planner's whole picture fit together.
  Total 3.56M against 3.80M for fresh agents and 2.16M for one agent; ~26 min against ~40 and ~27;
  art about as good. Forks help a pipeline a little; one agent is still the cheapest.
  And on the scene a pipeline should win: a 320x180 Night City street at dusk, animated, with
  traffic, people, signs (one headless agent against a planner + 8 part forks + a composer fork).
  The single agent didn't balloon: 85 turns, mean context ~130k, 1.60M input units + 0.77M output
  (x5), 31 min. The pipeline: 350 turns, 8.71M + 3.62M, 5.2x the cost, ~55 min end to end; each
  fork starts at the planner's ~130k and the busiest parts (the shop strip, the signs) and the
  composer (88 turns) grew past it. Its scene came out denser (more people and cars, more shops, a
  hologram) but busier and off the brief's dusty-yellow palette; the single one more coherent. So
  a pipeline buys detail at ~5x the tokens and ~2x the time, a choice to offer, not a default.
- [x] **describe brief by default on busy scenes** (forest: 23k characters full), with a line
  saying how to get the full text.
  Closed, not done: SKILL.md already says `--brief` on busy scenes and the A/B agents used it;
  reading less early didn't move a run's cost, which the agent's own reasoning sets.
- [x] **`pxl help` answers what was asked** (a docs audit, 2026-11): a command's name printed a guide
  section holding the word (`help shot`: scenes' "One-shot effects", 20.7k characters); now its block of
  `pxl --help` and the CLI paragraphs that begin with it (6.8k), the guide sections only named. A method
  by its name after the dot (`help box`: `box()` and `sdf.box`, the shorter first, labelled); a builder's
  use counted (`make3d.oak(`: `help make3d` shows examples); lib/README.md among the guides (`pxl help
  "lib taking an entry"`); reference.md's "Library" is "Node API". `pxl lib` alone: a summary (1.7k
  characters, was 30k), the whole list by `--all` or a subject (`pxl lib props`).
- [x] **The scratch tools agents rewrote, in `shot` and `check --edges`** (an inventory of ~1,100 scripts,
  2026-11): `--diff` says per frame what changed and where (unchanged frames in one), and takes two rows of one
  size without `--vs` (a frozen cell and its live render: frozen's warning names that command); `--edges` names
  the holes that open in an anim's figure (`holes.py`, a proof in 21 briefs), ringed violet by `shot`; `shot`
  says loose pixels' edges in one line (tips and bridges over 10% of the edge, 6% at first: figures and props
  measured 0-4%, a mage's staff 6.6%, spells, sparks, dust and grass 8-98%).

Not worth it (measured): images (previews cap at 768 px, ~340 tokens each), a shorter CLI
invocation (~12 tokens a call), new ops for helpers the examples repeat (at most 3 files share
one), and the art code itself (4% of the cost).

## From the campsite A/B runs

- [x] **A point light for the lit-side check**: `world: { light: { at: [x, y] } }` (a fire, a lamp
  in the scene), each object checked against the direction from it to the light. Three of four
  agents lighting a campsite by its fire had to pick one direction for the whole scene and either
  live with warnings on what stands on the fire's other side (a woodpile lit correctly, flagged)
  or leave those objects out of the check.
  Shipped: on two of those campsites, the fire's place as the light cleared every false warning
  (two and one), and a head lit from the wrong side of a fire is still caught (test).
- [x] **A glow that leaves its source as drawn**: `glow(keys, { ramp })` steps up everything in its
  radius, the source asset's own darker pixels too: logs and stones under the flames turned tan and
  lost their shapes. Two agents stamped the fire a second time after the glow. An option to keep
  the glowing asset (or given keys) out of the halo would make that a word instead of a trick.
  Shipped as `keep: "WuRr"` (keys, so it works in a sprite too): on one agent's fire, the stones
  and logs kept their shapes under the halo and the ground around stayed lit.
- [x] **Height of deep things in perspective**: a tent or a log seen at an angle has its far end
  higher on screen, so its box is taller than its front, and describe calls it too tall (a tent
  1.3 m at its front: "drawn 22 px, 32% too tall"). Measure from the front's foot to its top, or
  say what the box includes.
  Shipped as the second: measuring from the silhouette was tried twice and dropped (per-column
  scale flagged the pines, whose bough tips sit near the horizon's fast-changing scale; a foot-line
  rise read a lunging knight's back foot as a far end and still left the tent at 20%). Now a wide
  thing that comes out too tall gets told the box counts its far end, and `height` says so.

## From the Night City runs

- [x] **Builds of a long loop kept in memory**: the project cached every build at every time, so
  `pxl check` of a 320x180 city with a 360-frame loop held 3803 builds and peaked at 2.7 GB; two
  agents checking at once ran the machine out of memory and their runs were stopped. Builds at
  time 0 stay cached; the timed ones keep only the latest 64. Same check: 309 MB, as fast.

## From the pipeline experiments (proposals)

- [x] **`pxl check` of a long loop on all cores**: a 320x180 street with a 240- or 360-frame loop
  takes ~24 s to check, each frame built in turn; the examples test went from ~35 s to ~91 s with
  the two cyberpunk streets. Frames are independent: split them over worker threads.
  Shipped otherwise: workers gave the same text but little speed on this laptop's i5 (4 cores,
  1 GHz base: 2 workers 21.8 s, 4 workers 19.8 s against 25.8 s) and lost the sunset's reuse across
  its scenes (17 s to 62 s). A city frame spent 2/3 of its time in `lighting()` and `glow()`, which
  no check reads: `pxl check` loads the file with `checksOnly` and skips them. The cities' checks
  went from ~25 s to 11 s, the examples test from 174 s to 51 s, the suite from 91 s to 56 s.
- [x] **Preview GIFs of long loops**: `pxl build` writes a 6 MB GIF for each of those streets; the
  README's needed every third frame (the gallery script's `every`). `build --every n`, or a note
  when a preview GIF passes a few MB.
  Shipped both: past 4 MB the build line says so (the city's: 16.4 MB, 360 frames), and `--every 3`
  makes it 5.5 MB; the GIFs in `out/` keep every frame.
- [x] **Small lettering that misreads**: a pipeline's composer reported its 3x5 "PARK" reading as
  "FASK". When `text()` uses a tiny font at scale 1 for a word, describe could say which letters
  are ambiguous at that size (P/F, R/K, B/8) and point to the 5x7 font.
  Shipped as docs, not a check: in the 3x5 font O/0 and S/5 are the same glyph, 21 pairs differ
  by one pixel and 45 more by two, so a rule per word would flag nearly every sign. The `text()`
  row says what 3x5 is for and sends words that must read to the 5x7 or `scale: 2`. (That row was
  also split in two by a real line break where `
` was meant, so `pxl help text` showed half.)
- [x] **`pxl shot` of several assets, other files' too** (`pxl shot a.px.js sodium_hour b.px.js:city`):
  a row each, top down, and each one's warnings; what every A/B here was compared with, by hand.
- [x] **The last image and light tools of the dogfood folder, into pxl**: `pxl shot` takes PNGs from
  anywhere and `--at` more than once, a column per region (what crop, hcat, stack and grid did), and
  `pxl check --readings` lists the lit-side rule's reading on every placement with a tally (what
  light_readings did, to tune the rule). The dogfood folder keeps only the measuring tools.
- [x] **Run the pipeline headless as a script** (dogfood tools): planner, forks in batches by free
  memory, a run cut by the usage limit resumed, a JSON per run and `runcost.py` at the end. What
  this round did by hand, for the next A/B.
  Shipped as `tools/pipeline.py` in the dogfood folder (with `--single` for the one-agent side,
  `--batch`, `--resume` after a usage limit, `--dry`); tried on a stand-in `claude` that cuts a part
  off once: the part resumed, the composer waited for it, the costs added up.

## Later / niche

- [x] Layer blend modes and opacity (`blend`, `opacity`, `palettize`), with the palette caveats in
  SKILL.md: they make new colors, so the palette-safe `shade`/`light`/`density`/`glow` come first.
- [x] Onion skin in the live viewer: an "onion" toggle, `,` and `.` step frames.
- [x] Isometric `tilemap` (`iso: true`, one level).
- [x] Export tilemaps to Tiled: `<asset>.tmj` + a tileset image per layer (isometric alignment unchecked in Tiled itself).
- [x] Bitmap fonts: `font(name, sprite, { chars, w, h })` + `text(..., { font })`, and a ready 5x7 font in `examples/fonts/`.

## Learning from references (`pxl study`)

- [x] **Read a finished piece or a reference for what it is made of**, PNG, GIF, JPEG/WebP and
  video, pixel art or not, and say what to use in pxl for it. Asked for after the race, where every
  reference (Top Gear, Out Run, photos of the Rio-Santos, a game's video) was cropped, scaled and
  read by eye. Two ways in: pixel art is read as drawn (its grid found, exact or blurred and
  fractional, the picture taken back to 1x; then palette, ramps and their hue shifts, outlines,
  dithering, anti-aliasing, lone pixels, light, tiles counted on its own pixels); anything else is
  read for masses, colors as ramps, the light's color, haze, and translated into a small picture in
  few colors. Both: perspective (Hough lines, vanishing points, the horizon, two-point lens) and
  motion (timing, cycle, loop, parallax bands to a fraction of a pixel, the focus of expansion,
  moving parts). A native GIF decoder (LZW, disposal, interlace); ffmpeg on PATH for the rest.
  Measured on art whose numbers are known: the train's four planes at 1.63, 3.38, 6.63 and 10.00
  px/frame (made at 1.67, 3.33, 6.67, 10); the race at 2x, one-point with the horizon on row 72 and
  the camera on column 150 (made at 70 and 160) and the motion opening out from 169,58; a game
  video at 800x392 found drawn at 3.23x, 22 colors once folded; a road photo translated at 160x120.
- [x] **Read back what pxl made, and fix what reads wrong**: every gallery GIF studied against its
  source. First pass: a 360-frame loop cut at 240 (and called open), a pan, a sunset's grass and a
  bout taken for a camera moving forward, a 96-frame loop called a cycle of 95, vanishing points in
  flat scenes (a cave, a shop, a street front) out of texture lines, the park's two points missed and
  its lens 34° (made at 90°), the volcano's tilt missed. Then, from the literature: straight edges
  by LSD-style region growing (Grompone von Gioi et al., IPOL 2012) instead of a Hough transform; a
  point must lie beyond its lines' ends; a second point sought along the first's horizon; a third
  only for uprights fanning out, meeting off the picture on its middle column, with the lens and the
  tilt from the horizon (after the orthogonality the 2-line and Manhattan methods use: Lu et al.,
  WACV 2017; Zhang et al., IJCV 2016); forward motion only with vectors either side of its point.
  Now: the race one-point at 160,70 (made at 160,70), the road at 159,71 (160,72), the park two-point
  with fov 89° and yaw 39° (90°, 40°), the volcano three-point with fov 75° and a tilt of 21° (80°,
  18°), no point in the flat scenes, every loop closed; a test reads the train and the park back.
- [x] **Pieces: what moves how, and what to build it with**: asked after the read-back (is it a
  sprite, an animated rig, which parts move?). The backdrop by each pixel's commonest color; planes
  carried by their own measured step (1.67 px/frame goes by in steps of 1 and 2); the rest followed
  frame to frame (a piece of about the same size, a plausible step on) and, where pieces don't hold
  together, read as a region: the longest stretch in which what changes there goes steadily one way
  (a walker in parts, a cloud), flow mostly sideways (traffic), neighbors brightening together with
  the hue kept (a light) or changing at odds without repeating (an effect), separate parts against a
  still body (a rig), else a cycle in place. On the gallery: the tropical forest's animals in place
  and its water an effect, the party's lights at a 4-frame cycle and its dancers a rig, the cave a
  pulsing light, the road's walker going away with its limbs moving and the windmill a rig, the
  park's people walking nearer, the tournament's clouds drifting. Still one piece where things touch
  (the party's dancers, a street's traffic). A test takes a synthetic clip apart.
  Then each object isolated (asked next): fragments that touch, regrouped only when near, in the same
  rhythm and sharing colors; numbered, each cut out across the clip in `_pieces.png`, and its box in
  every frame in `_pieces.json`. The party now comes apart into the witch at her cauldron, the
  pumpkins, the lanterns, the ghost, the mirror ball, the fire, groups of dancers; the road into the
  walker shrinking as it goes, the windmill, the vultures, the lit window.
  Then each capture cut out of its background (asked next): the background's colors, read round the
  piece's box (that frame's, when it goes somewhere), flood in from the edge and stop at its outline;
  what's left touching what moves is it, holes filled; the rule decided once a piece so its frames
  agree; a thing in place in a box grown round its whole body (closed, at most ten times what moves);
  a thing wandering about its box (a bird circling) cut by its own difference, and reported as going
  round. Groups with the same still body are one thing (two arms either side of it: a rig). A strip a
  piece, `_piece<N>.png`.
  Then the light told apart first (asked next, after Weiss 2001, Matsushita et al. 2004, Koppal and
  Narasimhan 2006): a change smooth from pixel to pixel, stopping softly or at an edge the picture had,
  not the background moved a step, in step with its neighbors over the clip, is the light's; taken
  away before things are looked for; each light a piece (where it shines from, how strong, its color),
  pools pulsing to their own rhythm apart. The dancers the green light round the cauldron glued
  together came apart. Dividing the light out of things' colors was tried and dropped: against the
  source it made them worse (0.052 to 0.091 OKLab off on the party's dancers under the mirror ball).
  Measured with `scripts/calibrate.ts` against the examples' own source (each stamp's box and pixels
  per frame; the frame before `lighting()`): light found 69-76% and right 73-99% where a scene lights
  itself (party, cave, no_magic); things found by box or as the light they shine about half the time
  in place (party 6 of 21 and 4 loosely, forest 3 of 10 and 4 loosely), captures 65-69% the thing and
  holding 74-80% of it. Weak: the perspective scenes (road, park, sodium_hour, tournament), where a
  figure is many stamps or drawn by `solids()` (the harness counts parts) and walkers are lost; sunset
  and cyberpunk, unlit, where what's taken for light is mostly things (backlit people).
- [x] **The weak points, measured and attacked** (asked next). The harness first: its things were
  wrong (a stamp's name and turn: the "first car" was another car each frame, a pigeon pecking another
  asset than the pigeon walking, a stamp of birds one thing); now each piece of a stamp's own pixels,
  followed frame to frame whatever its name, 12 px and 4 frames at least, moving when its stamp is
  drawn otherwise or elsewhere (not when something passes in front of it); one piece a thing (the best pairs first, as Fast Sprite Decomposition matches); the share of
  the things' frames found. Then study: fragments by common fate (pixels that differ in the same
  frames: phi of their two series); touching fragments joined in the same rhythm or in turns (together
  steadier than either), farther ones only by the same body; things that go somewhere followed first,
  in the frames as they are, by a SORT-like tracker (each carried on by its speed, two passing coast
  through the piece they share), and the light not looked for where they go; a hard edge for the light
  is one far bigger than the background's own step there (a silhouette on a dithered sky); two going
  opposite ways over one stretch aren't one found twice; a group moving inside another's closed body
  is part of it. Things' frames found, both measured with the harness as it is now: party 33 to 44%,
  road 0 to 22, forest 42 to 53, cyberpunk 6 to 11 (17 to 32 cars and people), park 0 to 33,
  tournament 36 to 41. Lower: cave 50 to 33 (a mushroom at the line), sunset 31 to 21, where clouds and
  tall grass come apart and its old big pieces held them by luck; headlights going with their cars are
  no longer taken for light (cyberpunk's light found 41 to 32%, as right).
- [x] **A sprite posted with its editor's backdrop** (asked next, from an attack GIF on r/aseprite: a
  warrior's three-blow axe combo, 38 frames, the checker and a reflection exported with it). The checker
  is taken for clear (two colors in squares, where they fall as a checker would nearly always); a
  reflection told (the row and opacity where what's below is what's above mirrored over what was
  behind: here row 112 at 24%, 98% of it) and set aside; then the palette is the sprite's, its outline
  read against the clear (58% near-black). The warrior is an action (many poses, none coming back, its
  blocks found again a step on: not fire), not an effect, not a walk (going somewhere is most of its
  size: a smear moves the middle of what changes as far); its smears told (colors that show a lot on a
  few frames, mostly in long thin pieces: #fffae4 and #9dcfce on frames 3-5, 8-12, 15-18, 24-28), not
  the cloak's back turned. Still: a part swung about a still body (an axe on a body that doesn't move)
  is followed as carried; telling a swing by its pivot would part them.
- [x] **A part swung about a still body** (an axe on an arm, the body not moving) was followed as a thing
  carried: it passes over its pivot every frame, and a thing carried never stays over one point, so
  neither the tracker nor the in-place stretch takes it for carried now, and turning about a joint it
  keeps makes a run of poses an action. Measured: no scene finds fewer of its things' frames; the sunset
  finds two more clouds, its masks a little looser (precision 41% to 37%).
- [x] **Subpixel in the DSL.** Studied from ApplefatGOV's How-to-subpixel (r/PixelArt): a part moves
  half a pixel when its edge takes the tone between its color and its neighbor's, and an idle (its own
  is a fighting stance) keeps the feet still and moves its parts by turns. `pxl study` tells it in a
  clip now, but pxl draws it only by hand: a stamp at a fractional offset whose edges take the
  in-between keys from the ramps (palette-safe; on a transparent sprite only inner edges have a
  neighbor to blend with) would let an idle sway or a slow drift move by half pixels without a drawing
  per frame. Done: `stamp(..., { sub: true })` (the part crisp where it's past, half a pixel of it
  past its edge in the key between, of the keys the file chose), `examples/subpixel.px.js`; study
  lists the tones a clip takes and marks the pieces.
- [ ] **Still weak in study's pieces**, each tried this round against the calibration and dropped:
  - Big animated things touching (the tournament's knights in their bout against the stands): joining
    neighbors only when the colors they show when they differ are alike moved the tournament not at all
    (44%) and cost the road's and the cave's masks.
  - Soft clouds drifting slowly read as light: a light whose middle drifts one way over the clip given
    back to the frames left the sunset as it was and cost the party things (44% to 39%) and the
    cyberpunk street its headlights (light found 32% to 25%): a glow going with a dancer or a car drifts
    too.
  - A ghost's top bobbing over a gravestone is a piece of its own: its body read over four frames in a
    row (a short cycle's every pose) chained the dancers into one piece again.
  - Traffic crossing at speed (`sodium_hour`): improved from `10% → 14%` frames found (`33 → 39` cars, masks
    P `46% → 48%`, R `53% → 55%`) via `splitCands` overlapping-blob splitting during occlusion (and `forest`
    `53% → 63%`, `5 → 6` pieces). Still open: big animated things touching (tournament knights) and soft clouds.
  - Not done: a light as a few basis images times a curve (NMF, Oya et al. 2020): where scenes light
    themselves the light is already 71-99% right, and the misses are clouds and backlit people.
  - Left as it is this round (the curator's sweep): no quick idea left for these that the tries above
    don't cover; each needs captures cut from the frame difference or the cars told apart, not a tweak.
  - Tried next (one idea, time-boxed): a run of light whose pixels change in step with the whole run,
    not only with their neighbors (a lamp lights all of it at once; a soft cloud drifting reaches its
    far side frames after its near one): each pixel's curve against the run's mean, kept at 0.4 and up.
    The sunset's clouds stayed light (its light precision 5%), and the tournament lost light (found
    91% -> 84%). Taken out.
  - The 3D round's sweep: no new quick idea; the calibration as it stands (`calibrate.ts --summary`:
    party 44% of frames found, sunset 25%, sodium_hour 10%, tournament 43%). When: captures cut from
    the frame difference, or cars told apart where they overlap, are taken on as a piece of work.
- [x] **More of what the papers measure**: a sprite's light from its rim (Johnson and Farid, 2005);
  banding by Pixel Logic's rule as the Pixel Fixer paper (TU Delft, 2025) states it; pillow shading;
  the translation of a photo by superpixels after Gerstner et al. (NPAR 2012), which keeps edges.
  Studied and left: a contrario validation (NFA) of segments and points (the length and density
  tests do here), RANSAC for the points (the crossings are few enough to try them all), deep
  vanishing-point nets, Wang and Adelson's affine layers (bands of rows serve for parallax planes).

## Perspective scenes (from dogfooding road, park and extinction)

- [x] **Three-point perspective**: `pitch` on `perspective()`, `vertical()` for the third point (fa5231e).
- [x] **`ray(col, row)` and `toward(dir)`** on the camera: a pixel's direction, a direction's pixel
  (the sun, where parallel lines meet). Extinction computed both by hand.
- [x] **`terrain()`**: land with relief, ray-marched through the camera, column by column, with an
  optional cheap bound and the sky's color for misses. Extinction's volcano had its own march.
- [x] **`hash`, `vnoise`, `fbm`, `bayer` as globals**: all three perspective examples carried the same
  hash and value noise, and extinction fbm and a Bayer dither.
- [x] **Shapes in meters**: `solids(view, shapes, opts)` and `shadows(view, shapes, { sun, shade })`
  over the `solid` global (`stick`, `blob`, `box`, `cone`, `poly`), drawn far to near and swept onto
  the ground from one sun; the park's own, lifted out (src/core/solids.ts), and the park now uses
  them. Cones stay the park's: the hull of level rings, for things standing roughly upright (a tilted
  limb is a `capsule`). road keeps its own: its shapes are 2D in a plane. Lifting it out showed
  the park had sized everything by `P.scale` of its depth, which with the camera turned is
  1/cos(yaw) = 1.3 times too big: it now takes the camera's own scale, its people, dog, pigeons and
  trunks at their true widths, and the crowns and tall grass given real sizes that fill as before.
- [x] **A capsule painted round**: `capsule(x0, y0, r0, x1, y1, r1, ramp, { light, rim })`, in px:
  every pixel shaded by where it sits across it toward the light, a rim on the lit side. extinction's
  limbs use it through `P.ground`/`P.scale`.
- [x] **Flames**: `flame(x, y, size, keys, { wind, period, seed, frame })`: tongues that flicker with
  the frame and lean with the wind, the root's key hottest, the last key for the edges up top.
  extinction's trees, logs, scrub and fronds burn with it.
- [x] **Where a build spends its time**: `pxl build --profile` naming the slowest assets and the
  functions that spent the most time themselves, in the art file and in pxl, read off V8's
  profiler; extinction went from 17 s to 1m43s without anyone seeing why until a CPU profile was
  read by hand. Its first run found pxl's own: the onion sheet asked every pixel of every frame
  whether it ever changes, frames squared; worked out once, the park's build went from 94 s to 17 s.
- [x] **A build found made never changes the picture** (perf K): extinction's `_bg` fills the file's `SKY` mask as
  it draws and the soot clouds draw on it; read back from disk, `_bg` ran no code and every frame lost 1864 to 4172 px
  (a worker's build, sent with its inner builds, did the same to the main thread with the store off). pxl now digests
  what the file's top-level names hold (load.ts) before its first build and again where a build would be read back,
  kept or taken from a worker, and from the first change lets the disk go for the command (`build --profile` says
  where and which names). Cold, warm and off are the same 60 frames; extinction pays its cold 6 to 7 s again on each
  command. Over the library at frame 0 three more files write as they draw, each a memo (park's `STAMPS`, race's
  `wayAt`, harbor's `NEAR2`): right pictures, but no cache from there (park's frame 0 warm: 0.1 s before, 1.0 s
  now); filled as the file loads they would keep it. Open: a variable a function closes over, and what a WeakMap
  holds, aren't seen; `pxl edit`'s rebuild adopts the unchanged builds of the project before the edit, whose code
  doesn't run in the new one (its CHANGES lines only, no pixel written).
- [x] **A road laid out once** (H12d, H13): `road(sections, loop)(s)` gives the sections still ahead as `bend` takes
  them (s taken round the loop, the next lap's after this lap's) and the heading: the two lines every driving loop wrote
  by hand, and the two ways they went wrong. `bend.px.js` uses it, its 160 frames the same.
- [x] **`smoke()` far off through a camera** (H12b): a size under half a px there is drawn at half a px, its least
  billow, where it threw (`size [r0, r1] from 0.5`). bend's cut of the chimney's smoke at 90 m stays: its frames show
  none past it, and without the cut they would.
- [x] **The frame one loop on** (H12d): `pxl shot <file> <anim> --frames 0,N --diff` draws frame N at its own time,
  every loop as it is, and says "frame N against frame 0: no change" when the seam closes; it used to leave N out and
  took a copy of the file with a frame more, which moved what the scene's loop times (bend's smoke).
- [x] **bend kept on disk** (I1): its camera of each frame lived in a file-level `let P`, so the first frame made let
  the disk go and every command built it all (55 to 61 s); made in the frame and passed to what reads it, a second
  build reads it back (61 s cold, then 7 s). Its ladder of fir sizes keeps its own code: the ladder itself is two
  lines (the rungs, the nearest), the rest is what a helper can't decide (the light, the snow, the haze, the sway).
- [x] **Weather through a camera** (H12b, I4): `weather(view, { kind: "snow" | "rain", keys, density, size, fall, wind,
  speed, heading })`: drops in meters in a box of air repeated round the eye, near ones bigger and streaked, far ones a
  px, then fewer in a veil; the fall, a wind in the world and the camera's travel turned into it by the heading; the box
  stretched so each axis comes round whole over the loop, and what it used given back; hidden behind `mesh()`'s depth.
  bend.px.js keeps its hand-written snowfall: the op in its place is a proposal shown beside it, not applied.

## Parallax (from dogfooding the train)

- [x] **A strip going by**: `scroll(name, y, per)`, the train's own `strip()` + `moved()`: a sprite
  that wraps placed at its offset for the frame and again a width on, refusing a `per` that isn't a
  whole number of widths (the loop wouldn't close). Each of the train's planes is one call.
- [x] **A lane of clouds**: `clouds({ y, gap, w, h, n, seed, keys, empty, sizes })`, the slot-morph
  lane the park and the train each carried (the same code twice). The park's sky comes out pixel for
  pixel the same through it; `empty` slots give the train's sparse sky, clouds forming and thinning.
- [x] **Smoke that closes over the loop**: `plume(x, y, keys, { every, life, rise, wind, inertia,
  size, young })`, the train's smoke: puffs born before the loop's start present on its first frame,
  carried by a wind they take on over `inertia` frames (an engine's smoke falling behind). The
  street's steam and the volcano's are the same idea, written by hand.
- [x] **Noise that closes over a strip**: `seamless(fn, w, h?)`, the train's `loopNoise`: any
  function of (x, y) blended with itself a width back, for strips and tiles that wrap.
- Considered, left in the example: `waves()` (a few sines of whole cycles over a strip: one line of
  JS), the far ridge's crossfading drift (one scene's trick, written up in scenes.md), the trucks,
  wheels and people (one train's). The shade under the train was a hand loop; `recolor` with a
  region does it. Reference photos come as JPEG, which pxl doesn't read: they were cropped and
  sheeted with an outside tool, as they should be (study, not input).

## From the street race (a cockpit view)

- [x] **Shapes far off the picture were drawn pixel by pixel anyway**: `poly` and `ellipse` walked
  their whole bounding box, so a forest wall or a crown with a vertex near the camera (screen x in
  the thousands) cost millions of invisible pixels: the race built in 47 minutes. They now walk
  only what can land on the image (all of it along an edge that wraps): 31 seconds, every example
  pixel for pixel the same.
- [x] **Loops along a way**: things picked by `hash()` of where they stand along the road jumped at
  the loop's seam until taken modulo the loop's distance; written up in scenes.md, with flutters as
  whole cycles of the loop.
- [x] **`pxl list` of a file meant to be included**: it ran the file alone and stopped at the first
  name the includer defines (`H is not defined`), and its map named assets only, so the race's 1155
  lines (wheel, hands, sleeves, vegetation: all functions) were found with grep. Now a file that
  doesn't run alone is mapped from its text, and every map also has each function and each const of
  5 lines or more (the race: 29 lines to 72; the knight: 22 to 32).
- [x] **`shot --vs <rev>` read the included files as they are now**: comparing the cockpit before and
  after the mesh op failed (`render3d is not defined`: the old race with the new cockpit). At a
  revision the file and every art file it includes are now read from git (nothing written beside it).
- [x] **`shrink: 1`** was refused ("a whole factor from 2"): importing art already at 1:1 for study
  needed the option removed. 1 now leaves the image as it is (and `compare --shrink 1`).
- [x] **The race built in ~90 s**: `--profile` put it in the art, not in pxl: the sleeves' cloth
  shading worked out its folds for every pixel of the arm's bounding box (48%). Skipping the pixels
  off the sleeve first: 72 s, pixel for pixel the same. The ground's colour function is the rest.
- [x] **A road that bends, in `perspective()`**: the race worked out the offset kappa·d²/2 itself
  (`cx()` for its things, `roadU()` back for its ground, the same again with the sign turned for both
  mirrors). Now `bend` on the camera: `ground()`, `at()`, `scale()` take and give places on the way,
  so `plane`, `solids`, `mesh` and `terrain` follow it; `shadows` sweep along the sun's straight way
  and then project; directions don't bend. `plane`'s function also gets the pixel's column and row
  (the race's sun glitter needed the column). The race's three cameras use it: 67 px of 230k changed
  over four frames (a rival's shadow now follows the bend along its length, a few glints).
- [x] **A road straight near that bends up ahead**: two agents asked for a desert road "bending to the
  right up ahead" found `bend` curving from under the camera and wrote their own offset, passing the
  ground, every prop and every shadow through it by hand. Now `bendFrom: m` on the camera: straight up
  to it, `bend·(z − bendFrom)²/2` past it, followed as `bend` is (one function, `side()`, works it out).
  Left out: a bend that ends, one that changes along the way (a new camera each frame).
- [x] **A bend that ends, an S**: with one `bendFrom` camera a cab went round the same bend for ever, the
  sun standing still. Now `bend` also takes sections, `[[z0, k0], [z1, k1], ...]`, the curvature from
  each z ahead to the next, heading and place running on at the joints (`side()` again, so all that
  follows `bend` follows them). A camera driving a road laid out once takes the sections not yet behind
  it and turns by the heading: two lines of art, so no helper (written both ways, the same pixels).
- [x] **A shadow cut at the camera, not dropped**: with a low sun ahead, `shadows()` left out any shadow
  with a point behind the eye, so long shadows vanished as their things came near, and an example cut
  its casters' heights (blunt shadows). Now `shadows()` clips the swept shape 0.4 m ahead of the eye
  (one line, every kind of shape) and draws the rest; `near: "drop"` keeps the old way. First an option,
  then the default once the owner had looked at the race's approved frames it moves (109 of 622, 1 to
  28 px each: a lamp pole's long shadow across the right verge as it comes near).
- [x] **`shadows()` filled by spans**: it tested every pixel of each shadow's box on the picture, point in
  polygon (and spread its bounds again at every pixel), 44% of the winter road's build; long thin
  shadows fill 5% of their boxes. Now each row's crossings of the polygon, sorted, and the pixels
  between: the same test, the same pixels (every frame of park, race and bend), 18 times as fast for
  60 long cones in a lab.
- [x] **A soft edge on `shadows()`**: it took a second call with every caster wider and the sun lower.
  Now `soft: { shade, px }`: the ground within px of the shadows turned into its middle tone, one call.
- [x] **A thin stick's shadow kept joined**: far off, a pole's shadow under a px wide broke into dashes.
  Now `thin: "line"` draws it there as a line a px wide joined along it. An option, `"dash"` the
  default: as the default it moves the park's approved frames (241 of 309, ~187 px each: the swings'
  bars and the benches' legs), for the owner to look at first. The lit gaps between shadows still
  break so.
- [x] **A mesh op**: the cockpit (`examples/perspective/cockpit.px.js`) is modelled in 3D and carried
  its own renderer, `render3d`: flat faces in meters through the road's camera, the nearest face kept
  per pixel, each face toned along its material's ramp by how it lies to the light, an outline where a
  surface ends in front of another, a crease where two faces of one material meet, the top edge of
  every surface a step lighter. `solids()` could not make it: it sorts whole shapes, and its boxes are
  square to the ground, so a dash wrapped round the driver draws in the wrong order. Reported in
  FEEDBACK.md too. Shipped as `mesh(view, faces, mats, { light })` (src/core/mesh.ts) with the
  `model()` builder (faces, strips, lofts, boxes): `view` a `perspective()` camera or a camera of one's
  own (a function to `[col, row, depth]`), `light` a direction or a function of the face; per material
  `ramp`, `edge`, `top`, `smooth`, `bias`, `dither`, `texture` (the cloth's weave). The cockpit and the
  wheel use it, pixel for pixel the same (0 px changed over four frames of the race).

## From the tutorials (Saint11, Pedro Medeiros, Pixel Joint, the subpixel threads)

Shipped from them: `stamp`'s `sub` and `c.subpixel` (the outline push), study's subpixel reading,
near-twin colors and ramp steps too close, a line's L-corners and jaggies, lone pixels without a
dither's or AA's, `wire()` drawn pixel-perfect, `--scale` whole numbers only, a ramp going the
wrong way warned, and the lessons in characters §1, §4, §7, §9, §10 and scenes.md. Still open:

- [x] **`aa` on an asset**, opt-in: inner edges only, steps of 2 px and more, a strip about half the
  step long in the in-between key `sub` picks. Hand AA beats automatic AA, so never by default.
  Done: `aa: true`, the strip on the lighter side of each step, before the outline.
- [x] **`check` on sprites** for the line faults study finds (L-corners, jaggies in a 1 px line),
  so a hand grid gets them before it's built; a sprite drawn square (`outline8`) is exempt. Only
  sprites drawn by hand (a grid string, `grid()`, `runs()`; not variants, not parts): the knight's
  posed parts and the big pictures made as anims gave 1000s of warnings that said nothing. Parts too,
  after an audit (faces and leaves are parts). Then over the examples nearly every one was a corner
  meant (a tyre, a van's roof, a wingtip, an outline into a notch), and the skill says fix every
  warning: they are LOOK lines now, not warnings, and don't fail the check.
- [x] **study: spacing of each moving piece** (from `_pieces.json`): eased, linear, anticipation
  (back first), overshoot (past its rest and back), holds; and squash and stretch as the box's
  w×h and its area. For an action, the frames per phase. Done for things carried (4 drawings at
  most) and actions over 24 frames at most: elsewhere a box's steps were its drawings changing (a
  rig's limbs, an anim in place), noise over the whole gallery. Frames per phase not done.
- [x] **`font(..., { mono: true })`**: every glyph its cell's width, so a score or a timer doesn't
  jitter as it counts. And one font with lowercase. Done: `mono` centers each glyph in the widest
  one's width; `examples/fonts/font5x7.px.js` has lowercase and a "5x7 mono".
- [x] **`shades(..., { sat })`**: shadows less saturated, lights more (Saint11's ramps), beside
  `hue`. The default stays (darks a little more saturated, lights less toward white).
- [x] **`palettize` in OKLab** rather than RGB distance, so a reference's darks don't fold into the
  wrong hue. The tropical trees' trunks came out with darker, browner shadows.
- [x] **`build --share N`**: one scale for every preview and GIF of a file, so a set shown together
  matches (Saint11: one base resolution, whole multiples). First closed as `build --scale N`, wrongly:
  the previews carry a checker and a grid. Done as `out/share/`: each asset N times bigger, nearest
  neighbour, clear kept, nothing over it, a GIF when it moves.
- [x] **Shading-shift detection** in study: a hue that turns toward the light's color in the lights
  and away from it in the shadows, named as hue shifting, or its absence ("value only: muddy").
  Done as a count of the colored ramps: warmer in the light, cooler in the light, one hue. By pixels
  a sky's gradient outvoted every material, so a ramp is a vote.

## From Saint11's cards read frame by frame (study on them)

Four agents read the 80 cards and ran `pxl study` on their demos; what got fixed is in the commits
(timing per drawing and on twos, the loop check, `--at` in 1x pixels, `--no-out`, paint that comes and
goes no longer called a light in words, spacing on jumps and squash in place). Open (the cards are
Saint11's, read from his page, and not kept in the repository):

- [x] **Tracks break on leaps**: the follower accepts a match only near a prediction that starts at
  rest, so a thing that launches (a jump's takeoff, a dash at 28 px a frame, a shard at 8-15) loses
  its track on the frames that teach the most. Join a track that ends at t to one that starts at t+1
  or t+2 in the same colors, wherever it is. Fast small things (a 2 px marker at 11 px a frame) are
  never found. Tried: joining the only track that ends at t to the only one that starts by t+2, of
  about its size, left the calibration as it was and made a box leaping mid-dash worse (one drawing
  carried at 4 px a frame became a walk of 8). The deeper fault is the light pass: a flat thing on a
  flat ground, where it rests the background is it, and its leaving reads as a lamp going off. For
  now `study --at` on the region follows it (THE REGION). Done after all: a track left without a match
  takes the one piece left over near it (4 times its size), of about its size, going on the way it
  went and not at the picture's edge, when each is the other's only choice; and a thing going one way
  all along is carried with its speed changing. A dash read 4 4 4 30 30 4 4; the cyberpunk street's
  traffic found 31 -> 34, masks P 39 -> 42%, R 43 -> 47%; the tournament's frames found 44 -> 43%.
  And a thing at rest most of the clip, then leaping (the background has it where it rested): a piece
  whose background is what another piece of that frame shows, a size of it away over ground nearly
  always there, with the same ground showing whenever the place isn't the background, is the place it
  left, and that ground the background. A box resting 7 frames of 12 read "holds 6; right 30 30 30 19"
  where it read as two lights; the calibration as it was. Tried first: a light keeping its hue (cost
  the cave's glowing fungi, whose light turns the rock's hue, and the leap's ground has too little
  color for it anyway). Checked on a made-up clip only: on Saint11's squash card the dasher rests 7
  frames of 19 (not the background), and a GIF made by pxl merges a still rest into one frame.
  On the card itself, the dash was followed through its leap but broke in two: crouching moved its
  middle back under a pixel, so it wasn't "one way". Done: a little back before it sets off or once it
  has arrived doesn't count, when it is found in every frame of its way (anywhere, or with frames
  missing, cost the party's light 75% -> 69%); a track barely moving, a tenth of its size a frame, has
  no way to keep. The card reads "holds 4; right 1 1 34 27 20 14 2 1; holds 1; right 2 4 4 1" in 19
  of 19 frames; the calibration as it was.
- [x] **A smear inflates the box**: spacing and squash read off the bounding box, which a smear
  stretches. Track the pixels present every frame apart from those that come and go. Tried: the
  middle of its pixels instead of its box's: a smear joined to the body pulls it as much; and the box
  without the colors `smearsOf` finds: it changed nothing on the attack cards, whose smears are in the
  body's own whites (`smearsOf` asks for colors of their own). Smears are now also told by their
  shape (thin, there three frames at most): the punch card's on frames 1-2 of each cycle, the slash's
  on 4-5. Measuring the body without them on those frames changed none of the cards' spacing lines,
  so it isn't in. Done for a thing carried: a ball smeared on its two fast frames (stamp's smear)
  broke into three pieces, the piece there too big to follow. Now its drawing found in that piece
  (85% of its pixels in the same colors, a step of half its size at least, the rest of the piece
  behind it on the way it came) is it, and the rest its smear, out of its box: "right 3 3 3 20 20 3",
  "Smears on frames 4-5", with `stamp`'s `smear` as the way to draw it. The calibration as it was (the
  cyberpunk street's traffic found 34 -> 33, its masks the same). Checked on pxl's own `smear` too (a
  slime dashing over a dotted floor, built and read back from its GIF): three pieces before, one
  after, "right 3 3 3 22 22 3". No card read has a thing carried with a smear (the punch's and the
  slash's are in place).
- [x] **Effects as effects**: an explosion (dark, white, blast, fade) read as an attack with an
  anticipation; read its value and area per frame instead, and "plays once, then N frames empty".
  Done in `study --at`'s region reading (its area and lightness per frame, "played once"), and in the
  automatic pieces: one that shows, flashes near-white in its first frames and shrinks to nothing
  before the clip ends is an effect, its whole box (Saint11's explosion card read as one; the
  calibration as it was).
  Relabelling lights ten times stronger as effects in the decomposer cost the tournament's masks
  (precision 48% to 42%): it needs captures cut from the frame difference, not the light.
- [x] **A walk's flipped half** (top-down: frames 3-5 are 0-2 mirrored) and the body's bob per frame.
  Done for a piece whose cycle study finds; on the card itself the goblin seen from the front is
  symmetric, so its flipped half repeats the first and the clip reads as a cycle of 3.
- [x] **A see-through body** (a ghost): done: two-layer float + translucency analysis (`bodyFloatAndTranslucency`, opposite-edge band merging, Szeliski-Avidan-Anandan `ΔI = (1 - α) ΔB` estimator, and `movingAdditiveBody` rescue from stationary `light.lamps`) reports `float` trajectories and `translucent: { blend: "alpha" | "add", opacity, tint }` while keeping stationary pulsing lamps as `kind: "light"`.
- [ ] **The harbor read as tilted ~31° where its camera is 22°** (`pxl study` on the HD-2D fixtures; the
  graveyard reads 39° for 38°). Tried once: the point above the picture with the most lines instead of
  the one nearest the middle column: the same point (the only one with four lines or more), no change.
  Tried in the 3D round: the point's lines in the lower half of the picture alone (the pier's, nearer
  the ground) meet higher still (row -416 against -396: 32°), so the lower lines aren't the ground's
  either; taken out. When: the lines are told by what they lie on (planks along the ground, an
  awning's slope), not by where they are on the picture.
  What it needs: the lines along the ground (planks, the pier's edges) weighed over the awnings' and
  the ship's slopes, which meet higher.
  Root-cause check (2026-11): verified in `findVanishing` that sloped foreground awning lines at `y = 233..269`
  converge at `y = -396` (31°), while lifting the top-60 segment cap alone pulls ship rigging stays at `(183, -78)`.
  Needs semantic ground-plane/slope discrimination, not a segment-count tweak.
- [x] **A runner in place read as a camera moving forward**: require the backdrop to move first.
  Done another way: the opening out has to hold frame after frame (a runner spreads its limbs and
  draws them in by turns); the race still reads as a camera going forward.
- [x] **How long each piece's drawings are held**, per piece (the clip's own holds are said now).
  Done when its cycle is a whole number of times its drawings: "each held about 2 frames: on twos".
- [x] **A ball crossing a still backdrop** read as a plane going by ("nothing moves on its own"), and
  a one-way move that jumps back to its start read as "a loop that closes" (the seam measured
  against the steps, which are as big): found by the second audit. Done: a track just begun reaches
  2.5 times its size for its next step (it has no speed to predict by yet); a thing faster than half
  its size a frame is carried when it keeps one speed nearly all the way; a plane has to move all
  across its band each frame; the seam has to span no farther than a usual step. The calibration:
  the cyberpunk street's traffic found 31 to 33, its masks 39/43% to 41/46%, the rest as it was.
  Both came back when a smear makes the change wide: pxl's slime resting (one frame in the GIF), then
  three smeared leaps, read as a plane going by at 16 px a frame and a loop that closes. Done: a plane
  carries its texture, the edges in its rows meeting again where its step puts them more than where
  they were (the floor's dots stay); and a loop doesn't close when what differs from the clip's
  commonest frame goes one way every step and back at the seam over more than any step ("back 66 px
  against the way every step went"). The examples' planes and loops read as they did. Its pieces too:
  the slime was an action and three lights; a smeared piece is now cut to its drawing as soon as it is
  taken (not only when it is left over), a track of one frame finds its drawing in the next, and a
  track all through a short clip (4 or 5 frames) can be carried: "right 24 24 16 2, slowing", smears
  on frames 1-3. Cutting for one-frame tracks in the first pass too cost the cyberpunk street a car
  (33 -> 32). And Saint11's
  parallax card's ball (4 px, bouncing, passing behind a tree) broke into three pieces. Its track was
  whole (the follower kept it through the tree and the hop); what turned it down was a step of -0.03
  px counted as going back, and its way 1.27 times as long as how far it went (it hops) where 1.1 was
  allowed, at an uneven speed. Done: on a track found in every frame, a step back under half a pixel
  doesn't count, and a way up to 1.3 times as long is still one way. The card reads one piece, 35 of
  64 frames (it rolls out and the panel is empty after). 1.5 cost no_magic's light 76% -> 73%, and
  half a pixel on a track with frames missing cost the party's 75% -> 69%; the cyberpunk street found
  33 -> 34, its masks' precision 42% -> 41%.
- [x] **Banding across a 1 px gap**, and 45° runs whose ends step together (Pixel Joint): study's
  banding counts only runs side by side. Done: the gallery's facades read about 1.7 times the pairs.

Left out, with why: a `check` rule for a far plane with more colors than a near one (no reliable way
to tell which layer is nearer), a warning for a ramp whose light end is cooler (the guides now
recommend that for metals), anti-aliasing quality (study's in-between detection already requires a
tone between the two), `relight`'s reflected light (it pushes toward pillow shading), an oblique
camera note for `mesh` (a camera function culls faces from an eye at the origin: a cabinet view
shows only its front; `mesh` would need an eye for a camera of one's own).

## From the second batch of tutorials (SLYNYRD's Pixelblog, final boss blues, Les Forges, So You Want To Be A Pixel Artist, Make Games, Pixelation)

Read by ten agents, each item checked against the guides; what came of it so far: parallax planes a
whole px a frame (the train fixed, `scroll` warns), a game's timings in characters 10 and 12, a
sprite the game flips lit from straight above (and study no longer calls it pillow-shaded), animated
WebP read frame by frame, one cycle of a loop in place read as such.

- [x] **One cycle of a loop in place** (an idle, a run on the spot, the clip its whole cycle): study
  read it as "a run of poses played once" with smears and lights that weren't. Now its last frame
  running into its first, with the clip played there and back, its second half its first with the
  limbs swapped, or nothing going more than a few px a frame, is a cycle of its own ("one cycle in
  place ... dir: "pingpong"" or "draw half, then copy it and swap the limbs"); a light changes in one
  to three parts, not many; a wave's crests followed a few frames at a time, again and again at a
  steady beat, are one piece ("the same going by 33 times, a new one every 6 frames: a texture
  scrolling past"). The calibration as it was on every scene.
- [x] **A waterfall read as a camera going forward**: its splash spreads out from where the water
  lands (44% of the moving blocks agree), as a cockpit's view does (42%); what tells them apart
  isn't found yet (blocks coming toward the point: the cockpit has more; speed growing with the
  distance from the point, as going forward should: the cockpit's correlates -0.17).
  Tried next: the share of the moving blocks above the point that move away from it (up), which a
  waterfall's falling water should lack: on SLYNYRD's card of bobbing enemy units, read as a camera
  going forward too, 345 of 503 do, as in the cockpit (452 of 668). Not it. What that sweep of some 300
  tutorial clips did find: 6 misread as a camera moving with the point off the picture (his shooter
  scrolling down, cards of tiles and sprites); done, the point must be in view (a starfield and the
  cockpit keep theirs).
  Done (one idea, time-boxed): a camera going forward has the ground going by under its point (a sky
  stays put), so at least 15% of the blocks opening out from the point lie under it. The waterfall:
  6% (its splash spreads up and out from where it lands, low in the picture); the cockpit 39%. The
  calibration as it was. A forward camera seeing no ground (a tunnel's ceiling only) would need it
  back.
- [x] **A flat figure running in place read as a light** (SLYNYRD's run demo): a light changes all
  brighter or all darker from one frame to the next (70% one way and more: the party's lanterns 73-100%),
  a flat figure moving lightens at its front and darkens at its back (56-60%). The calibration as it
  was (the party's masks 64% -> 63% precise, 71% -> 74% whole).
- [x] **A 16 px walk read as nothing moving** (Final Fantasy's 4 frames at 300 ms): in a clip of 4
  frames or fewer a part may change in one (each hand swings once), so it counts; the walk is now one
  cycle in place played there and back. Its shading swapping with the legs still reads as subpixel
  motion (18%): not told apart.
- [x] **Planes study misses** (SLYNYRD's parallax cards): planes sharing rows (a city's far blocks behind
  its near ones) now come from the block flow, a whole speed over most of the width in most pairs and a
  good share of all that moves, at a speed no band has: the 96 px card gains its 8 px plane, the 192 px
  one goes from 1 speed to 4 (1, 3, 4, 6); no gallery clip gains a false one. Left: planes of 16-32 px a
  frame (a farther band search found nothing reliable), 0.5 px a frame, a vertical scroll's columns.
- [x] **`caps` on an outline** (So You Want To Be A Pixel Artist, ch. 12): done, `caps: true | n` on
  a sprite or anim: each straight run of the edge's line ends `n` steps darker where the line steps on
  diagonally (after `outline`/`selout`; without an outline, the sprite's own edge). 1:1 diagonals stay.
- [x] **`shot --grey`, a vertical `scroll`, sky seams by whole rows** (three batches asked for a
  values view; SLYNYRD's shooters and skies): done.
- [x] **Notes from drawing `examples/topdown_hero`** (a fresh agent, 98 tool calls). A scene has a
  clock of its own now, `scene(..., { frames, fps })`, as an anim's (the example's empty 1x1 clock
  anim gone); `shot --ref` draws an asset's `ref: true` layers over it; `shot` with several names
  gives each its own frames (a still sprite among anims shows its one frame; the report lists each
  row's) and counts them off the clock, building nothing; `sheet(..., { rows: "tag" })` puts each
  animation on a row of its own. A pivot that moves with a stamp's `flip` is meant (a joint mirrors
  about itself) and documented: no change.

## Shaders, wind and abilities (a plan ported from VFX Essential, VFX.js, Three and Babylon)

- [x] **Effects on assets**: `effect(name, opts)`, an op that runs on what a sprite, an anim's frame
  or a layer holds so far: `dissolve` (noise holes with burning rings), `pixelate`, `dither` (ordered,
  to the palette), `tint`, `distort` (UV distortion off noise, looping), `emit`. Each a pure function
  of the pixels, its options, a seed and the clock; on the CPU, the canonical implementation. Written
  anew from what each does, no code copied.
- [x] **The emission mask travels** (done with mesh() materials, below): `emit` brightened its pixels, and nothing marked them as shining after. For
  `mesh()` (sprites that shine and aren't darkened by the sun), `lighting()` and a bloom fed by it,
  the mask has to move with the pixels as normals do (stamp, flip, rot, crop, outline); since the
  sweep below, through free `angle` turns too (shear's pixels carry it, RotSprite's samples take the
  mark of the nearest source pixel of their color).
- [x] **Vegetation in the wind, for flat sprites**: `effect("sway")`, rows moved by their height over
  the base (warp's whole pixels, the normals along), a lean downwind and a to-and-fro on the loop;
  each copy its own phase and reach by `reseed`, a gust across the scene by `delay`, and the same in
  `mesh()` (its sprites take `delay`, `rdelay`, `seed`, `reseed`), whose shadows, cut from the swayed
  picture, sway with them. Normals move with their pixels, not turned (a lean of 2 px over 68 is
  under 2 degrees). Grass parted by a passer-by is an option now, not a recipe: `push` (the column
  where something passes through), `reach`, `bend`: the stems near it carried away from it, by their
  height, their feet where they were.
- [x] **post() finishing** (Three's and Babylon's, written anew): `bloom: { levels }` for Three's
  bloom beside pxl's (they differ in use: a halo round small lights, a glow over bright surfaces),
  `lut` from a .cube file or a LUT strip PNG (Unreal's and Babylon's 256x16), `grain` seeded by the
  frame in blocks of `pixel`, `sharpen`, and `palette` to take the picture back to the palette. The
  blur sums only near what isn't 0 (rows and columns of nothing skipped, the same result to the bit):
  post() with Three's bloom at 1920x1080 went from 0.5-0.7 s a frame to 0.26-0.4 s (960x540:
  0.13-0.16 to 0.07-0.13; the blur itself from 1.3 s to 0.36 s over eight frames); the rest is the
  trip to linear light and back.
- [x] **mesh() materials and transparency**: `effect("emit")` marks the pixels that give light and the
  mark travels with them (as normals do); `mesh()` draws them as they are and lights what is round
  them (a lamp at their middle per sprite, `light: { r, strength }`; `each: true` a lamp for each
  part glowing apart, two lanterns on a beam), `lighting()` leaves them lit, `post()`'s bloom takes
  them. `dissolve` on a material eats its faces with holes that show what is behind and let the sun
  through. `blend` on a sprite (alpha, add, screen, `opacity`): laid over what is behind by its
  alpha, after everything solid, farthest first, hidden by what is in front, no shadow (scenes 7);
  an "alpha" one a faint one with `veil` (a second map of the sun's: the share its pixels hold back).
- [x] **Auras, smoke shapes, dissolve patterns**: `effect("aura")` grows the silhouette into a glow
  of 2-3 tones, flickering, marked as light, hugging every pose of an anim; `smoke()` draws a column
  on a path, a puff, a bank or a ring of lit billows in three opacities (dithered in the palette over
  what is drawn); the dissolve's `pattern` (sweeps, radial, scatter, scan, a painted mask) on sprites
  and on mesh faces. A variant of an anim timed by its frame()s now keeps their pace (it took 8 fps).
- [x] **Abilities**: `ability()` (phases in time, events, a point along the way), `emitter()` (seeded
  particles in closed form, bursts, loops that close), `particles()` and `trail()` drawn on the clock,
  `effect("energy")`, a placement's `fx` (effects on one copy, on stamps and mesh() sprites),
  `c.socket()` and `c.meshSocket()` for a spell's start at a hand; the traveler's cast pose (blocks
  first, `examples/hd2d/clearing.px.js`).
- [x] **A spell kit**: `spell(element, tier, { from, to })` on the abilities' pieces, drawn by `cast()`;
  nine elements as recipes (ramp, noise, particles, motion, impact, centerpiece, mark), three tiers
  (size, particles, time, light, glow, shake; a shockwave from 2, a centerpiece, flash and mark at
  3); a guide to designing an element (scenes 12); the sheet in `examples/spells.px.js`. Variants
  and forms (solids by the volume method in src/core/volumes.ts: rising, falling, cracking, breaking
  up; quakes, slides, novas, blizzards, waves, chains, blades, rain, grasping shadows, leaves) and
  views (side, top, iso, a perspective() camera), `examples/spell_variants.px.js`. Since: a cast
  after a `mesh()` through the spell's own camera is drawn in its depth (what is nearer the eye stays
  in front: the ball behind a wall), `S.lamps(t)` light the diorama through `mesh()`'s `lamps`, and
  `cast(S, { shake: false })` with `shake(S)` shakes a whole scene from a cast in one cell of it.
- [x] **Dissolve looks**: `look` (neutral by default, burn, acid, magic, frost), the edge's keys over
  the progress, a char band ahead of the edge, glow, seeded debris (ash, drips, frost, sparks) aged by
  the progress; on sprites and on mesh faces (no debris on faces: below).

What the phases left, each waiting for a reason:

- [ ] **A GPU executor for the effects** (WebGL2, the plan's phase 2): deferred. WebGL exists only in
  the browser and a GPU in Node needs native dependencies, while pxl renders in Node with none; a
  simple effect on a sprite costs less on the CPU than a texture's round trip. The contract keeps the
  door open: RGBA of a fixed size in and out, alpha straight, options as uniforms (numbers, colors,
  keys), the clock and seed passed in, nothing kept between frames; noise is a function of (x, y,
  seed), so a shader can compute the same field. Measured on the curator's laptop (a 4-core i5 at
  1 GHz): post() with Three's bloom at 1920x1080 is 0.26-0.4 s a frame since the sparse blur, and the
  HD-2D scenes' frames are spent in mesh()'s rasterizer, not in effects (harbor's check: mesh() a
  third of it and more, effects none). Worth it only for a measured slow pass (a long
  HD run's bloom, many effects on a long scene), with a CPU/GPU comparison test per effect. Still so
  in the 3D round: the slow passes are now fields and volumes ray-marched on the CPU (a 320x180
  diorama with a leafy tree, smoke and mist 0.6 to 1.3 s a frame; `pxl check` on `sdf/volumes.px.js`,
  one frame of each scene, 3.4 s), and those are a GPU engine's case (below), not the effects'.
- [x] **A cast's depth part by part**: done: `cast()` now tests per-primitive world depth (`depth: "part"`, default) across bolts, beams, rings, marks, columns, trails, particles and solids against `mesh()` depth, with `cast(sp, { depth: "single" })` for legacy fallback.
- [x] **A spell's art pieces blended in cast()**: `cast()` plots the file's anims (`ball`, `impact`,
  `big`) as they are, so an energy ball's dark rim shows; the clearing's hand version laid them
  `blend: "add"` in mesh() and they glowed. Done (round 5, R2): `spell(..., { blend: "add" | "screen" })`
  lays the pieces on what is drawn by their alpha in linear light, as mesh()'s blended sprites; over the
  clear as they are. The clearing's fireball takes `blend: "add"` (F3 wave 1).
- [ ] **Pieces that collide with each other** (a spell's shards, a boulder breaking up): waits. The
  pieces fly on closed-form paths, so any frame is drawn alone; colliding needs a stepped simulation
  replayed from the start to each frame (seeded and deterministic, seekable at O(frames) a frame) and
  each piece's shape as a body. Worth it when a cast reads wrong without it.
- [ ] **Debris on dissolving mesh faces**: waits. The burning edge is found pixel by pixel in the
  rasterizer; debris needs its points in meters handed back and an emitter per face, its particles
  then sprites in the depth. Today a dissolving sprite's own debris, or a cast's sparks, stand in.
- [ ] **A trail as a ribbon in mesh()**: waits. Faces in mesh() are opaque and a ribbon is see-through
  (blended faces, or a strip drawn as a cast is now, at one depth). Today a few sprites at past moments.
- [x] **A painted sway mask** (what moves, painted, instead of by height): done (round 5, R2):
  `effect("sway", { mask: "_m" })`, an asset of the same size, each pixel's lightness its share of the
  sway (white all, black and clear none); `push` still goes by height.
- [x] **The emitting pixels' light in plain lighting()**: done (round 5, R2): `lighting({ emitLight: r |
  { r, power } })`, the `emit` keys and what an effect or a spell marked as giving light lighting what is
  round them in their colors, as a lamp at each of their cells; on a normal map it comes straight on.

## A 3D DSL: fields, voxels, volumes, splats (the dsl3d plan, in phases)

- [x] **Distance fields and surface()** (phases 1-2): `sdf.*` primitives, joins plain and smooth,
  moves, deformations, noise, materials by region, parameters on the clock; drawn as pixel art from the
  side, the top, in iso and through a perspective() camera after a mesh(), at its depth with its shadow.
- [x] **Voxels and meshes from a field** (phase 3): `sdf.voxels` (cells of any size, per axis too),
  `voxels()` drawing cubes on the pixel grid (iso, top) or through a camera, `sdf.mesh` by surface nets,
  greedy voxel faces, `export3d` to `.vox`, `.obj`, `.glb` (Y up), each read back.
- [x] **Density volumes** (phase 4): `sdf.density` with flowing seeded noise that closes its loop and a
  fade up, `volume()` ray-marched through its own light on a grid, its ramp in clusters, dithered where
  thin, in mesh()'s depth, its shadow (`cast`) and its glow (`emit.glow`) on what is drawn.
- [x] **Procedural splats** (phase 5, experimental): `sdf.splats` from a field's surface (flat discs
  along the normals) or a density's inside (round blobs), `splats()` a CPU rasterizer to pixel art (EWA
  ellipses, the nearest first, 3DGS's blending, snapped to the ramps in clusters), `.ply` in 3DGS's layout.
- [x] **Details, decals and a scene of parts** (phase 6): `sdf.scatter` (leaves, moss, snow on a form,
  drawn as pixel-art brushes under a few px, carried by its sway), `decal()` (hand-drawn art pinned or
  wrapped on a form, a grid per view, lit or glowing), `.part()` and what painted each pixel (`pxl steps
  --at`), the builders (`make3d`), `world3d` (parts, seeds, relations, a shared wind; `edit` and `changed`,
  the rest byte for byte), `draw3d`, `expect3d` run by `pxl check`.
- [x] **Evaluation and the guides** (phase 7): the protocol for the plan's four comparisons with a first
  run of one ([docs/evaluation-3d.md](docs/evaluation-3d.md), `scripts/eval3d.ts`), the grove in the
  gallery, scenes.md section 17, SKILL.md's lines.
- [x] **Splats' own shadows**: done: `splats(..., { cast: true | "key" | { color?, floor?, opacity? } })` projects opaque splats along `-L` onto `z = floor` (ramp step-down or exact shadow key).
- [x] **Reading a .ply of trained splats**: done: `sdf.splats("file.ply", { scale?, up?, minOpacity?, max? })` imports binary little-endian and ASCII 3DGS `.ply` files with SH degrees 0–3 color evaluation into `splats()` (snapped to the active palette, or `palette: false` for true RGB).
- [x] **The .ply as splats in a viewer**: done: `pxl serve`'s `/3d` (`src/viewer/3d.html`) renders 3DGS `.ply` files with a Gaussian billboard splat WebGL shader, back-to-front depth sorting, and a Splats/Points toggle.
- [x] **mesh() in surface()'s orthographic views**: `mesh("side" | "top" | "iso" | { kind, ... }, faces,
  mats, { ppm, at })`, the faces in the world's meters at their depth (a field drawn after it through
  the same view stands in front or behind); `examples/sdf/splats.px.js` uses it for its mesh panels
  instead of its own camera function (3 px and 1 px moved). Faces only: the sun and sprites keep
  needing a perspective view.
- [x] **Higher SH degrees in the .ply**: done: `parsePlySplats()` and `evalSplatColor()` evaluate view-dependent spherical harmonics degrees 0–3 (`f_dc_0..2` + `f_rest_0..44`) in `splats()`.

- [ ] **Volumes among volumes**: a volume writes no depth (it hides nothing), so volumes are drawn
  farthest first by hand; two crossing (mist through smoke) lie one over the other, not mixed. Why: a
  fog bank a column of smoke rises through. When: a scene shows it wrong (march them in one pass, their
  grids together, each ray gathering from all of them by depth).
- [ ] **A volume's glow on fields and volumes**: `emit.glow` steps up what is drawn round it (the ground,
  walls, a field's pixels) by distance alone; another volume isn't lit, nor does the light turn with a
  surface's facing. When: an orb in a fog reads wrong (the picture's normals are there to read: the
  facing is a few lines; lighting another volume is the one pass above).
- [ ] **A volume's shadow on another volume, and on itself from a field**: the cloud's shadow falls on
  what has a depth; mist under it isn't darkened. When: a scene needs it (with volumes in one pass).
- [x] **How far light gets into a volume, as an option**: `volume(..., { shadow })`, the share of its
  thickness on the light's way that counts (0.4 as before; 1 a dense smoke's deep shade, 0.1 a thin
  cloud lit through).

- [x] **surface() on voxels' pixel grid in iso**: `view: { kind: "iso", grid: true }` draws a field on
  the projection voxels() uses (a meter `ppm` px along each axis), so a field and its voxels line up
  on one canvas (a 0.5 m box and its 0.5 m voxel cover the same pixels).
- [x] **A grid past 256 a side as several MagicaVoxel models**: cut in models of 256 at most, each
  placed by the scene graph (nTRN, nGRP, nSHP; `_t` its middle), read back voxel by voxel to where the
  grid had them.
- [x] **mesh() casting shadows from ramp faces without a sun**: only textured faces and sprites take the
  sun's shadows, and only with `sun` on; a mesh made from a field (sdf.mesh) gets its shadow from its
  field (`surface(..., { hide: true })`). Done (round 5, R2): without a sun, `shadows: true` builds the
  SunMap from `light` (every face, the sprites as cut-outs), a ramp face a step down its ramp where it
  shades; off by default, so no scene moved. Textured faces without a sun still take none.
- [x] **surface(), voxels() and volume() in mesh()'s sun**: they light by their own ramps and lay their
  shadow on what is drawn, but walls' shadows don't fall on them and the sun's and sky's colours don't
  tint them. `light: "mesh"` (wave 2) gave them the sun's and sky's colours and its lamps; done (round
  5, R2): mesh() leaves its SunMap with its light, and with `light: "mesh"` a surface's or voxels' hit
  in a wall's or a figure's shadow takes the sky alone. graveyard_3d's snag stands in the sun: no pixel
  moved. A volume still takes the sun all through (its light read at its box's middle): per cell when
  a mist in a wall's shadow reads wrong.
- [ ] **An SDF sprite's depth pixel by pixel in mesh()**: a sprite stands as a card, each row at its
  height's depth; a field drawn through the camera has the true depth. Why: a wide crown in front of a
  fence behind the trunk. When: a card reads wrong (surface() already leaves a depth on its picture:
  carry it with the sprite's pixels, as its normals are, offset to the card's).
- [x] **A leafier canopy**: `make3d.tree({ leaves })`, leaf clusters scattered on the lobes as brushes
  (examples/sdf/details.px.js).
- [x] **Voxels' creases darker**: `voxels(..., { ao })`, each face darker toward the cubes beside it, by
  its corners as block games shade them (off by default: no example moved).
- [x] **Voxels on the pixel grid from the side**: `view: { kind: "side", grid: true }`, a cube's front
  `px` wide and tall and a quarter of its top.
- [x] **Exports that move**: `export3d(name, (c) => sdf.mesh(field, { size, clock: c }), { frames, fps })`:
  one `.glb` holding a mesh a moment, shown in turn by an animation (scales stepped), which loops in
  three.js and other viewers; `.vox`, `.obj`, `.ply` a file a moment. Morph targets skipped: surface
  nets give each moment its own vertices.
- [x] **The material lookup as generated code too**: the distance is one generated function; the
  material is still closures, read at each hit, voxel and quad (surface nets at 0.05 m: 0.5 s). Not
  needed (round 5, R2, measured): `make3d.tree` meshed at 0.05 m takes 0.9 s, 35% of it the generated
  distance and 30% surface nets' own loop; the material closures don't reach the profile's top 18
  (under 0.3% each). Voxels at 0.1 m: 50 ms.
- [x] **Optional GPU acceleration (Phase 1 + Phase 2: `post`, `volume`, and `surface` SDF + `j.sweep` LUT)** (2026-12):
  opt-in Rust `wgpu` N-API addon (`native/pxl-gpu/`, built via `npm run build:gpu`, enabled via `--gpu` /
  `--gpu-adapter <name>` / `PXL_GPU=1`) with disk `VkPipelineCache` (~72 ms warm startup) and isolated disk cache keys
  (`gpu:wgpu-v1`). Measured on RTX 5070 Ti & RTX 3090 ([perf notes](docs/perf-notes.md#optional-gpu-acceleration-with-rust-wgpu-2026-12)):
  `post()` 1080p **7–24×** (99.999% exact), `volume()` **3–21×** (100% tone parity), analytical + `j.sweep` `surface()`
  **6–33×** (99.8–100% parity; arbitrary non-sweep `sdf.field()` falls back cleanly to CPU). Remaining follow-ups:
  - [x] **Multi-pose GPU batching** in `Project` / `rig3d` (shipped Wave 11, `169d7c0`).
  - [x] **HD-2D `mesh()` GPU rasterizer** (shipped Waves 12 & 15, `169d7c0`, `f667a83`).
- [x] **An interactive 3D view**: `pxl serve` serves `/3d` (and a "3D" link in the viewer): the `.glb`
  and `.ply` export3d wrote, turned with the mouse, a moving `.glb` playing; three.js 0.169 from a
  pinned CDN build, nothing installed, and nothing else of pxl needs the network.
- [x] **A Blender pipeline**: done: headless Blender bridge (`scripts/blender_pxl.py`, `src/node/blender.ts`, `pxl blender <in.blend|in.glb> [--out] [--pitch] [--frame] [--dirs] [--size] [--renders] [--dry]`) plus direct `pxl shot <file.blend>` and `pxl study <file.blend>` support.

Left from phase 6 (details, decals, the scene of parts):

- [x] **What painted a pixel through stamp()**: a picture's parts travel with a stamp, a copy and a
  flip; what a stamp covers no longer says it; `pxl steps --at` names a part only when a 3D op or a
  stamp painted the pixel last (a rect over it said the part before).
- [x] **Decals on voxels() and on a mesh of a field**: they lie on the field the grid or the mesh was
  made of (`on: field`), checked against the depth those leave. A hand-modelled mesh (`model()`) still
  takes none: when a modelled building wants a sign (the anchor from the face's plane).
- [ ] **Brushes by distance**: under 2 cells a detail is a fixed brush (dot, clump, leaf, blade,
  cluster), whatever its size; past that an ellipse. Why: a camera close to a crown could show leaves
  as bigger brushes (a 5x5 leaf) before they turn to ellipses. When: a close-up reads wrong.
- [x] **More builders**: `make3d.pine({ height, tiers, girth, snow })` (cones of needles up a trunk,
  ragged with noise, snow on the tiers) and `make3d.bush({ size, leaves })`, both in the world's wind;
  `make3d.crystal({ moss })` (the evaluation's builders arm couldn't give its rock moss).
- [x] **More relations**: `along` a path (a fence, a row), `apart` kept by placing (not only checked).
  Done (round 5, R2): `along: [points, s]` (s m along the path, straight on past its ends; a row is a
  part a step of s) and `apart: [part, gap]` (moved out of the other's box seen from above the shorter
  way, x or y, when its relations put it inside). Boxes, not the field: a rock is kept clear of a
  tree's crown too; `expect3d`'s `apart` and `--fix` still read the field.
- [x] **expect3d's sampling and its tenses**: `{ before: [rule, rule] }` (the first holds at an earlier
  frame than the second first does) and `{ while: [rule, rule] }`; a part thinner than the samples (a
  twig) is taken by the points within half a step of it instead of reading as nothing.
- [ ] **Edits finer than a builder's part**: an edit re-makes what it names (the canopy, its leaves)
  whole; one limb or one leaf can't be kept while the others change. Why: "this branch is approved, the
  rest can move". When: an agent's edit loop asks for it (seeds per limb, a part per limb).

Left from phase 7 (evaluation):

- [x] **The four comparisons run**: one run an arm of each (Sonnet, low effort, US$1.57 in all), in
  docs/evaluation-3d.md: a rewrite keeps the approved parts as a local edit does at half again the
  cost; builders write less but bend a request to their parameters; `pxl check --fix` fixes seeded
  defects with no model; the trace saved a turn. Next: three runs an arm and a second model before
  reading a difference as one, and the defects a picture hides (a part placed by the wrong relation).
- [x] **A numeric fixer for expect3d**: `pxl check --fix`: a failing rule's parts' numbers (where one
  stands, its gap beside another, then a parameter) searched outward from their values until it
  holds, the least change (rounded where a rounder number holds), the rules that held still holding,
  written into the file where the part's spec is written out once; each fix on the world the ones
  before it left.

## Editing by name (pxl inspect, pxl edit)

- [x] **flip turns a turnaround's sprite** (round 6, R2): in the edit experiment `flip` mirrored the
  shrine's fox, so it was lit from the side away from the sun. A `turnaround()` sprite flipped across
  is turned instead: its stamp takes the family's mirror heading (`fox_tama_e` to `fox_tama_w`), drawn
  under the same light, the heading added to the call's `headings` when the family has none there
  (`["e"]` to `["e", "w"]`; refused, saying where, when the call is a helper's or its headings code).
  Facing n or s (its own mirror) or with `axis: "y"` it mirrors as before.
- [x] **inspect --find reads the comment above an asset's definition** (round 6, R2): after its call's,
  the block above the statement that makes it (a helper's caller, a loop) and that line's own; the
  line shown is the one with the most words. The shrine's foxes have a comment each, so "the fox with
  the jewel" finds `fox_tama_e` first.
- [x] **pxl edit faster** (round 6, R2): the rebuild takes the first build's images of what the edit
  can't reach. An asset is drawn again when its defining call, a statement of its own, holds a changed
  character, or when it reads one that is (built, or a group or a name asked for whose answer
  changed); a change outside such a call (a table, a const) rebuilds everything, as before. The check
  after writing runs on that rebuild. Measured on the laptop, HEAD's CLI and this one alternating, the
  same lines printed: a stamp moved on the shrine 23-28 s to 10-16 s (written and checked), 16-18 s to
  9 s dry; the lantern by its table (all rebuilt) 22 s to 17; the sunset's logs and the grove's rock
  5.3 s to 4.4.
- [x] **The ink line round a 3D figure has no normal** (round 6, R2): `scripts/pulse.ts` found 22% of
  the traveler's pixels that only move with none, lit flat: `rig3d`'s and `views()`' `ink` line, drawn
  outside the model, where it has no surface (and the jaw line and a retouch pixel on it). Giving each
  line pixel the mean normal of the model pixels beside it (the silhouette's, facing out) leaves none
  without, but moves the HD-2D scenes that light the figures by their normals (the clearing, the
  graveyard, the harbor). Decided against (round 6, R3, the user's choice): lit by those normals the
  line on the sun's side turns pale and the figure loses its edge against the ground; flat, the ink
  keeps its contrast.

## Mounts iteration improvements (2026-11)

See [docs/mounts-improvements.md](docs/mounts-improvements.md) and [docs/perf-notes.md](docs/perf-notes.md#mounts-iteration-giflzw-sub-blocks-png-encoding-and-profiler-sdf-attribution-2026-11).

- [x] **3D reference model turnarounds (`pxl shot <model.glb | model.obj>`)**: native `.glb` (glTF 2.0) and
  `.obj`/`.mtl` loader converting Y-up to pxl Z-up `(x, -z, y)`, embedded PNG/JPEG/WebP textures, orthographic
  5/8/4/1-direction turnarounds matching `pxl`'s `orthoBasis` pitch/headings (`--pitch`, `--dirs`, `--size`,
  `--grey`, `--scale`, `--out`), and `W × D × H` proportion ratios.
- [x] **Socket crosshair overlay (`pxl shot --sockets`)**: 5×5 contrast-halo crosshairs, color legend, and
  out-of-frame socket warnings across stills, multi-row shots, groups/globs, `--vs`, and `--gif`.
- [x] **Animation `(c, fi)` callback, `frames`/`ms` validation, and static-GIF warnings**: `runItems` passes
  `(c, c.frame)`, `animTimeline` throws when explicit `frames` and `ms` array lengths disagree, and both
  `pxl build` and `pxl shot --gif` warn when every frame of a multi-frame animation is identical.
- [x] **Duplicate-hex `swap` / `slots` collision warnings**: warns when two keys in the same `swap` or sheet
  `slots` share an RGBA color and map to different targets (caught a real barding/armor collision in
  `lib/characters/mounts.px.js`).
- [x] **Standalone `rig3d.joints(body, pose, heading)`**: queries world-space 3D rig joints without registering
  assets.
- [x] **Profiler compiled-SDF attribution**: `pxl build --profile` attributes anonymous `new Function` SDF
  samples to `(compiled sdf) src/core/sdf.ts (generated)` at zero runtime overhead (no `//# sourceURL=` penalty).
- [x] **Example test snapshot ergonomics & `font5x7` glyphs**: `PXL_UPDATE=1` exits 0 with a summary of changed
  files, normal mismatches list exact filenames + update command, and `lib/ui/font5x7.px.js` adds `;` and `_`.
- [x] **Encoder optimizations (`gif.ts`, `png.ts`) & `SKILL.md` cleanup**: direct `lzwSubBlocks` + zero-copy
  1× frame path (1.07×–1.22× on 5-round alternating medians, byte-identical), two-step PNG CRC32 (1.06× on
  512×512 RGBA, byte-identical), and `SKILL.md` trimmed from 13,991 to 12,354 chars while documenting all new
  tools and APIs.
- [x] **Token-economy CLI flags (`shot` `a+b` / `--cols N` / `--quiet`, `list --own --find`, `ascii --trim`, `build --quiet`)**:
  single-process multi-row labelled contact sheets via `a+b` and `--cols N`, filtered line-range symbol maps
  via `pxl list --own --find` (unwrapping top-level `{ ... }` lib scope blocks), tight transparent-margin
  cropping with exact coordinates via `pxl ascii --trim`, and compact `--quiet` (`-q`) output on `build`
  and `shot` that preserves all warnings and errors.

## Waves A–E: SDF/rig3d, tilesets/canvas, diagnostics/CLI, 3D formats (.stl/3DGS .ply/Blender), and study niche improvements (2026-11)

- [x] **Wave A (Characters, Enemies & Equipment)**: `sdf.orient`/`field.orient`, `field.grow`, `sdf.lathe`, `sdf.prism`;
  `rig3d` auto-size respecting baked `head` (`views()`), `views()` retouch `{ grid, on }` & `retouch: false`,
  `j.union(pieces, { smooth?, part? })`, 4th `normal` arg in piece `paint`, `j.rod`/`j.smear` `{ over?: boolean }`,
  `c.shake` shifting sockets & boxes (including asset-level `opts.sockets`), per-move `headings`, and `rig3d` pose
  deduplication cache (5-round alternating medians: `traveler` −5.3%, `crew` −4.9%; 5,115/5,135 frames byte-identical,
  20 wide-brimmed flatcaps unclipped from `21→22 px`).
- [x] **Wave B (Tilesets, Terrain, 3D Props & Canvas)**: `corners()` 5th `mask` arg, `sides()` 16-tile open-edge generator +
  `tilemap({ sides })`, functional `tilemap({ map: (maskOrCh, col, row) => ... })`, closed half-space convex polytopes in
  `sdf.intersect()`, `turnaround(..., { pivot: "front" })`, `effect("sway", { pad?, profile?, lag? })`, `c.clip(region, fn)`
  passing `c`, `grid(x, y, s, { flip })`, `bg` on sprites/anims, `own()` / `own.prefix`, `c.data(name, frame?)`, and spatial
  density `(x, y) => k` in `light`/`shade`/`recolor`.
- [x] **Wave C (Showcases, Diagnostics, Inspection & Profiler)**: `scene(..., { loop: "longest" | "hold" })`, `cappedBy`
  naming offending anims, read-only `c.asset()` not joining loops, explicit 600-frame cap notice, `log(...)` DSL global,
  multi-name `pxl ascii`, `pxl compare --anchor` (and auto-anchor for differing-size pivoted assets), `pxl shot --vs <dir>` &
  `--gif --vs`, Windows Git Bash `/c/...:name` normalization, and `pxl build --profile` slowest files written.
- [x] **Wave D (3D Formats — `.stl`, 3DGS `.ply`, Blender Pipeline)**: binary+ASCII `.stl` loader (`--up z|y`, Z-up default,
  VisCAM/Materialise 16-bit colors, `analyzeMesh` watertight/volume/area/L-R symmetry) + `pxl shot <model.stl>` +
  `pxl study <model.stl|glb|obj|blend>` 10-band height silhouette profile; 3DGS `.ply` importer (binary LE + ASCII, SH 0–3,
  `sdf.splats("file.ply")`), `splats(..., { cast })`, Gaussian billboard splat WebGL shader + Splats/Points toggle in `/3d`;
  headless Blender bridge (`scripts/blender_pxl.py`, `src/node/blender.ts`, `pxl blender`, `pxl shot/study <file.blend>`).
- [x] **Wave E (`pxl study` Niche Improvements)**: `--px 1` forced native 1× mode, PNG frame-folder sequence input,
  overlapping crossing-object splitting (`sodium_hour` `10% → 14%`, `33 → 39` cars; `forest` `53% → 63%`), and two-layer
  translucent/additive floating-body tracking (ghosts separated from stationary pulsing lights).

## Character Kit Revamp, Review CLI & DSL Ergonomics (2026-12)

- [x] **Bearkin/Panda & 8 Construct/Automaton Archetypes in `lib/characters/kit.px.js`**: added four new body chassis
  (`stout`, `slender`, six-legged `arachnid`, four-legged `centaur`), ursine `bear`/`panda` heads + coats, eight bespoke
  construct heads (`auto_dome`, `auto_boiler`, `auto_veteran`, `auto_botanical`, `auto_beak`, `auto_avian`, `auto_mask`,
  `auto_triface`), `Pose.shift` horizontal chassis translation, `views()` retouch emission propagation, ceramic/brass
  chassis palettes (`brass`, `bronze`, `iron`, `porcelain`, `stone`, `botanical`, `copper`), specialty garments/props/headwear,
  and `noMount` enforcement in `lib/characters/mounts.px.js`.
- [x] **Review CLI ergonomics (`--bg #hex`, `--labels`, `--yaw N`, glob GIF grids, friendly hints)**: `pxl shot` supports
  solid matte `--bg #hex`, `--labels` (left row gutters on `--frames all` PNG sheets and uniform centered-cell labelled
  `--gif` grids with automatic glob/group expansion), and `--yaw N` / `--bg #hex` on 3D model `shot`/`study`; `pxl build
  --share N --bg #hex` composites share PNGs/GIFs onto a solid matte for dark GIF viewers; `ascii --only` and unknown
  commands (`render`) emit targeted hints.
- [x] **SDF & rig3d primitives + kit invariants & zero-warning `character_kit`**: exact flat-ended `sdf.frustum(a, b, r0, r1?)`
  + `j.frustum()` (`lip: 1`, tight bounds, replacing hand-rolled plane-sliced `bellCone` in `kit.px.js`), intuitive
  `sdf.planeAt(point, normal)`, `pxl check --edges` detached opaque island detection (`LOOK: islands:`, using `figureImg` on
  `rig3d` figures), automaton visor optic (`☆✦✧`) eye-visibility guard across `s`/`sw`, named color-table errors + exhaustive
  catalog invariant test, and natural `shoot`/`slash` elbow hints dropping `examples/hd2d/character_kit.px.js` from 72
  warnings to 0.
- [x] **Unarmed & close-quarters combat moves in `lib/characters/kit.px.js`**: added 12 martial-arts strikes across all
  bodies (`jab`, `punch`, `hook`, flexed-elbow `uppercut`, 2-hit `onetwo` combo, `lowkick`, `frontkick` with `kick`
  alias, `highkick`, `roundhouse`, `elbow`, `knee`, `headbutt`) plus the `"unarmed"` `kit.export` preset, multi-hit
  `strikeFrames` metadata, grounded `footDz` lift fix across all foot builders, automatic martial-arts V-slit staging in
  `drape()` so skirts/robes part cleanly during kicks and knees, 3D linear limb smears + solid ink-edged crescent ribbons
  in `fightDraw`, and synced 300/600 ms cadence with 0 `pxl check` warnings across all 8 tested body archetypes.
- [x] **Wave 5 — CLI & motion/depth diagnostics (`2a8a9d9`)**: `pxl shot --gif --hold` (holds shorter clips on their
  last frame in mixed-duration GIF grids, with a hint when omitted on non-divisible durations), `pxl shot --bands H`
  (slices tall outputs or standalone PNGs into H-px horizontal strips `_bandN.png` at native resolution),
  `pxl shot --depth` (depth-buffer visualization rows: white nearest → dark farthest, warm amber for 2D overlays/ink),
  `pxl shot --vs` multi-`--at` column comparisons in one baseline build, and `pxl describe` `FRAMES` summary (`ms`,
  opaque bbox, horizontal center of mass `cx`, and frame-to-frame `Δcx`).
- [x] **Wave 6 — DSL, `rig3d`, & `kit.px.js` ergonomics (`bd8a29c`)**: actionable empty-color error on `c.px(..., "")`
  suggesting `"."` (skip) or `"_"` (erase), `rig3d().field(pose?, heading?)` returning the frame's merged 3D `Sdf`
  without ray-marching, `Img.depth` preserved through `copy()`/`flip()`/`sub()` (so `base`+`swap` and mirrored
  `kit.character` assets keep full 3D depth for `shot --depth`), readable `_kf_<name>` internal rig names in
  `kit.px.js`, `kit.thing(name, key, { aim?, hold?, hand? })` pose/aim showcase overrides across swords/spears/staffs,
  `kit.fit.fight().flaws()` arm-stretch tolerance aligned with `reachOf()`, and native `j.rod(..., { behind, over })`
  in `fightDraw` replacing `toUs` depth-offset hacks.

- [x] **Wave 8 — Kit part overrides, elliptical `of` shade blobs & wrapped decal `views`/`snap` (2026-12)**:
  - `kit.part(key, def)` and inline part objects directly in `kit.character()`/`kit.head()`/`kit.thing()`/`kit.check()`/`kit.swap()`/`kit.export()` specs (with optional `base` inheritance, weapon `kind` propagation, and per-part cache isolation) for A/B lab iteration without mutating internal tables.
  - Elliptical ground drop shadows on `of` shade layers (`shadow: "ellipse"` and/or `blob: { wide, deep, right, down }` as fractions of each sprite's opaque width, plus per-stamp `shadow: "ellipse"` / `{ wide, deep, right, down }` and standalone `cast: "ellipse"`).
  - Wrapped 3D decal per-heading `views` (keyed by compass names `n..nnw` and/or heading degrees `"0"`, `"22"`, `"45"`, ..., un-mirrored and upright on the surface, disabling `turnaround` `mirror: "auto"`) and `snap: true | deg` (e.g. `90`) to snap in-plane screen turn so tiny wrapped grids stay crisp across 16 headings without 22.5° resampling noise.
- [x] **Waves 9–17 — Optional Rust `wgpu` GPU acceleration vertical (`--gpu`, 2026-12)**:
  - **Wave 9 (`3114d5b`)**: opt-in `native/pxl-gpu` Rust `wgpu` N-API addon (`npm run build:gpu`), disk `VkPipelineCache`, isolated `gpu:wgpu-v1` store cache keys, GPU `post()` (fog, DoF, bloom/UnrealBloom, vignette, sharpen, 3D LUT, grain), GPU `volume()` (3D density grid + self-shadow + raymarch), and static SDF bytecode VM (`surface()`, analytical primitives + `rig3d` `j.sweep()` 2D LUTs).
  - **Wave 10 (`169d7c0`)**: GPU `surface()` self-shadow `blocks()` + 3-tap `ao()` + batched perspective ground cast shadows + 64-entry `C.key` LRU / `WeakMap<Compiled>` bytecode cache.
  - **Wave 11 (`169d7c0`)**: Multi-pose / multi-frame / multi-part GPU batching across `Project.preMarchAssets()`, `rig3d`, `world3d`, `writeOutputs()`, `packedSheet()`, `checkProject()`, and `Project.frames()` (`O(1)` disk skip via `disk.has()`).
  - **Wave 12 (`169d7c0`)**: HD-2D GPU `mesh()` (16×16 tile-binned compute rasterizer, face shading, `SunMap` + lamps, contact shadows, 3D billboard sprites), direct VRAM-resident `mesh → post` chaining (`WeakMap<Img>` `vramResident`), GPU `Img.scale()`, and placed-sprite `scale(K)` memoization.
  - **Wave 13 (`169d7c0`)**: GPU `applyLighting()` (full-res bilinear/blocky sampling + normal-map `relief`), coarse-tile-accelerated `applyGlow()` (gather + screen composite / ramp weights), and 16×16 tile-binned front-to-back `drawSplats()` (`M ≤ 16`, multi-mat + SH RGB + depth occlusion).
  - **Wave 14 (`169d7c0`)**: Empirical `SHADER_F64` probe (`probeGpuF64()`: Naga 24 executes `f64` arithmetic/sqrt on Vulkan NVIDIA but rejects `f64` transcendentals per SPIR-V `GLSL.std.450`), `pxl serve --gpu` warm persistence + multi-pose batching across reloads, and `@pxl/gpu-<platform>-<arch>` prebuild packaging (`scripts/pack-gpu.js`, `npm run pack:gpu`, auto-discovery in `resolveAddonPath()`).
  - **Wave 15**: GPU `SunMap` shadow-map rasterizer (`sun_raster` in VRAM with lazy CPU hydration for downstream `surface()`/`volume()`), procedural `M.texture` auto-bake into `tex_ramps` (unlocking 484-frame 1080p `graveyard_hd`: **41.6 s** total / 30.7 ms/f `mesh` + 4.9 ms/f VRAM-chained `post`, 100% ≤ 2 LSB), and `gpuMesh` threshold lowered to 48k px (covering 320×180 scenes).
  - **Wave 16**: Byte-identical GPU+Rust GIF encoder (`gif.rs` + `gif_kmeans_assign` + `gif_index_frame` + native Rust ordered scan, `medianCut`, deltas & LZW: **14.5×** on 960×540×8f, `plaza_hd` 1080p×16f down to **790 ms** profile / `1.41 s` wall!).
  - **Wave 17 (`f667a83`)**: Zero-allocation `ViewCam.rayInto()` in `surface.ts` (`sdf/world` 48f down to **2.3 s** profile, **3.6×** vs CPU), fast opacity scan in `output.ts`, and `pxl --gpu-list` adapter listing flag.
  - **Agent CPU/GPU guidance & extreme benchmarks (`586b161`, `d44f421`)**: software-only `DeviceType::Cpu` auto-selection guard in `gpu.rs`, `--gpu`/`--gpu-adapter` on `shot`/`describe` `USAGE`, `recommended:` verdict in `pxl --gpu-list` (exit 0 without addon), hardware-aware `--profile` hints + SDF fallback reasons, dedicated `### GPU acceleration` (`pxl help gpu`), trimmed `SKILL.md` (`13,714` chars), extreme 4-scene CPU vs dual-GPU benchmark matrix in `docs/perf-notes.md` (up to **16.7×** on 1080p×24f HD-2D), and HD `lighting({ cell: 2..4, smooth: true })` guidance in `lighting.md`/`reference.md`.

## Ecosystem Research Ideas (2026-12)

High-ROI ideas extracted from auditing 20 external 3D, pixel-art, motion, and agent-tooling projects (strictly keeping `pxl`'s zero-ML, deterministic code-as-art core — external neural generators stay upstream via standard `.glb`/`.ply`/`.bvh`/`.png` imports):

### High ROI (Next candidate waves)

- [x] **Wave 18 — Godot 4 `SpriteFrames` `.tres` Export, `serve --host` & Host `LOCAL.md`** *(inspired by `uilianks/pxl` & `Solace-Thirdplace/claude-pxl`)*:
  - `pxl build --godot`: emit Godot 4 `SpriteFrames` `<name>.tres` beside every sheet and anim strip (`src/core/godot.ts`: `AtlasTexture` sub-resources, per-tag FPS/duration/loop, `CanvasTexture` wiring when `<name>_n.png` normal maps exist, and `.gdignore` in `_preview/`).
  - `pxl serve --host <addr>`: bind live viewer to a chosen interface (e.g. `0.0.0.0` for LAN/WSL viewing while GPU runs on a desktop).
  - Host-specific `LOCAL.md` (git-ignored) checked at the top of `SKILL.md` so multi-machine setups (GPU workstation with coordinator vs CPU-only laptop) stay clean without touching the tracked `SKILL.md`.
- [x] **Wave 19 — Live Viewer Annotate Mode & `pxl serve <folder>`** *(inspired by `uilianks/pxl` & `franshjy/claude-pxl`)*:
  - **Viewer Annotate Mode (`src/node/feedback.ts`, `POST /api/feedback`)**: paint markup or palette-color strokes and drop numbered pixel pins `(x, y)` + notes right in `pxl serve`, writing `<out>/_feedback/<asset>.json` (enriched with 3D `part` and source `file:line` via `mapPixel`), `<asset>.annotated.png`, `<asset>.marks.png`, and `<asset>.current.png`.
  - **`pxl serve <folder>`**: serve a directory of `*.px.js` files with per-file error isolation, automatic skipping of files included by another file, prefix-grouped gallery playing all anims at once, and warm `--gpu` persistence.
- [x] **Wave 20 — 2D Craft & Line Ergonomics** *(inspired by `boticlawn/claude-pxl`, `Waysel07/claude-pxl`, `halilogia/claude-pxl`, `uilianks/pxl`)*:
  - **`followInk()` + `outlineHoles: false` + inner material contours (`inner` / `innerSkip`)**: tinted/selective outline colors follow `swap`/`recolor` variants automatically; optional open/hole-skipping outlines for lattices.
  - **`form` volume shading (`form: true | { shape, from, hi, lo, bleed }`)**: cel-style ramp shading from 2D `heightField` running post-`mx`/`flip` with canvas-edge `bleed` support.
  - **`blob(pts, c)`** smooth closed organic shapes, **scoped coordinate `warp(map, fn)`** (nestable pixel-coordinate deformation for 2D squash/lean), and **`isobox(x, y, z, w, d, h, c)` + `iso()`** 2:1 isometric blocks with automatic ramp shading.
  - *(Later/optional)* `detail(k)` + `fine()` + `dot()` logical-to-`k×` rendering with 1 px strokes preserved and relative step keys (`"o-1"`, `"o+1"`).

- [x] **Wave 21 — Pixel-Art Splats v2 on GPU** *(inspired by `cobanov/pixelart-gaussiansplat` & `shapeshift-labs-ink-studio`)*:
  - **2×2 supersampling + palette majority vote (`splats(..., { vote: true })`)**: render hard surfel discs at 2× art resolution and vote per 2×2 block so edges between materials never bleed into dirty intermediate colors (fast in `passes.wgsl`).
  - **Two-sided foliage translucency (`leaf: true` on 3D materials)**: light leaves/petals/thin cloth from both sides with 50% shadow attenuation so 3D canopies stay luminous instead of turning into dark blobs.
  - **OKLab hue-locked ramp snapping + self-colored outlines (`outline: "self"`)**: penalize hue drift in OKLab when snapping shaded colors/imported SH splats, and step silhouette pixels 1–2 shades darker along their own ramp (auto-selout in 3D).
  - **Direct `.glb` → surfel splat sampling (`sdf.splats("model.glb")`)**: scatter surfels across imported mesh triangles (including rigged/animated clips) to render external 3D models through the GPU splats pipeline.
- [x] **Wave 22 — Deterministic Animation, Motion & Flicker Gate in `pxl check` + `shot`** *(inspired by `enoch3712/spine-hero-skill`, `Sunghwan0112/spritecast`, `shapeshift-labs-ink-studio`)*:
  - **Motion gate (`pxl check --motion`)**: zero-LLM checks measuring **foot-sliding** during stance contact, **loop closure** delta (last frame → frame 0 centroid/bbox seam), **A→B→A pixel-boil/flicker** detector, and **8-direction head-size consistency** across compass families (`n..nw`).
  - **Auto 2× close-up inspection (`pxl shot --focus head,feet`)**: append 2× zoomed head/face, feet, torso, or center crops beneath contact sheets without manual `--at` math.
  - **Timing-only `beats.json` extraction (`pxl study --beats`)**: extracts per-frame motion energy, hold runs, centroid velocity, and anticipation/burst/peak/recovery beat labels into `<name>_beats.json` (or stdout JSON with `--no-out`).
- [x] **Wave 22 — Pairwise 3D Assembly Contact Graph & Geometric Queries in `world3d`** *(inspired by `wrong-nebula/sculta`)*:
  - Classify nearby `world3d` part pairs in `pxl check` as `INTERSECTING`, `CONTACT`, `NEAR_GAP` (floating props a few cm off the floor/table), or `DISJOINT`, emitting **0 extra tokens on clean builds**.
  - Expose deterministic DSL queries `clearance(partA, partB)` (minimum 3D distance) and `section(part, z)` (horizontal cross-section area/bounds) for cleaner `expect3d` rules and collision-free placement.
- [x] **Wave 23 — Native `.glb` (Static & Animated) → Pixel Art in DSL + GPU** *(inspired by `GodotPixelRenderer`, `DreamMixGames` / 80.lv, `TRELLIS-Studio`, `Charakuru`, `LATO.2`)*:
  - Extended `src/node/model3d.ts` with glTF 2.0 TRS animations (`LINEAR`/`STEP`/`CUBICSPLINE` + quaternion `slerp`), skeletal linear blend skinning (`JOINTS_0`/`WEIGHTS_0`/`inverseBindMatrices`), material names, and emissive factors/textures, plus pure-TS rasterizer `src/core/model3d-render.ts` (`model3d()`, `model3d.load()`, `model3d.turnaround()`, `model3d.faces()`) writing albedo, depth, OpenGL normal maps (`_n.png`), emission (`_e.png`), 3D part IDs, 2×2 majority palette `vote: true`, `"self"` auto-selout, and GPU-accelerated HD-2D `mesh()` faces.

### Medium ROI (Ergonomics, Scene Life & Engine Integrations)

- [x] **Wave 25 — Combat & Rig Ergonomics in `rig3d` / `lib/characters/kit.px.js`** *(inspired by `spritecast`, `NVlabs/motionbricks`, `NVIDIA Kimodo`, `NVlabs/USDCraft`)*:
  - **Combo chaining + foot grounding (`rig3d.chain()`)**: blends move A end pose into move B start pose across `blend` transition frames while pinning the planted foot (`z = 0`, zero horizontal skating) and separating `.root(fi)` trajectory.
  - **Auto-release projectile metadata (`rig3d.release()` + move `release: "auto" | "l" | "r"`)**: detects peak hand-socket velocity frame and writes `{ releaseFrame, hand, pos, vel, speed }` into `data.release` in sheet JSON.
  - **Pose stress-test (`kit.stressTest(name, spec, opts?)`)**: renders any new headwear/garment/weapon across 6 extreme poses (`idle`, `walk`, `highkick`, `uppercut`, `dodge`, `downed`) into a labelled contact-sheet sprite `<name>` with compatibility checks.
  - **Scalp/shoulder-anchored hair & capes (`j.strand()`, `j.cape()`)** *(principle from `SAFE-Hair`)*: anchors procedural 3D hair strands and shoulder capes with analytical torso capsule collision push-out so they never clip through the chest across 8 headings.
  - **Pure-Node `.bvh` / skeleton JSON → `rig3d` `Pose` importer (`src/core/bvh.ts`, `bvh()`)**: parses standard BVH hierarchies + Euler channels and skeleton JSON trajectories into grounded `rig3d` `Pose[]` moves with separated root trajectories.
- [x] **Wave 24 — Persistent Ground Consequences & Living Atmosphere** *(inspired by `shapeshift-labs-ink-studio`, `invertedworld/coast`)*:
  - **Accumulated ground marks (`groundMarks()`)**: deterministic, seekable persistent footprints, weapon drags, scorch marks (with hot fresh ember `img.emit`), splashes, and craters carried across loop frames in 2D scenes and HD-2D `perspective()` floors (`src/core/atmosphere.ts`).
  - **Looping ambient fauna (`critters()`)**: seamless integer-harmonic looping primitive (`"butterfly"`, `"bird"`, `"firefly"` with auto-`img.emit`, `"fish"`) matching `clouds()` and `plume()`.
  - **Parametric `timeOfDay(t)` lighting preset** (`0..1` or `"dawn" | "morning" | "noon" | "golden" | "dusk" | "twilight" | "night"`): returns coherent `{ light, light2d, sun, sky, fog, ambient, ambientColor, skyTop, skyHorizon, phase, night }` bundles ready for `mesh()`, `lighting()`, `relight()`, and `post()`.
- [x] **Wave 26 — Multi-Axis Compare Metrics, PNG Delighting, Timing Beats, Compact MCP Server & Agent Heuristics** *(inspired by `gokayfem/image-to-sculpt`, `arjun988/blender-skills`, `neokrasav4ik/aibrush`, `OmniFabric`, `sculta`)*:
  - **`pxl compare --metrics`** (`src/core/compare-metrics.ts`): reports independent measurements (silhouette IoU, symmetric Chamfer mean/p95/max outline distance, 5-band vertical width ratios, and OKLab perceptual color/palette ΔE) instead of a single collapsed score.
  - **Ultra-compact optional zero-dep MCP server (`pxl mcp`, `src/node/mcp.ts`)**: JSON-RPC 2.0 stdio server (Content-Length + NDJSON framing) exposing 5 fused tools (`pxl_shot`, `pxl_describe`, `pxl_check`, `pxl_inspect`, `pxl_edit`) under ~800 schema tokens.
  - **Sprite "delighting" heuristic on PNG import (`sprite(..., { png, delight: true | 0..1 })`, `src/core/delight.ts`)**: OKLab chromaticity-grouped flat-albedo normalization flattening baked directional/dome lighting within each material while preserving dark outlines, specular accents, and inter-material contrast before `relight()` / `lighting()`.
  - **Timing-only beat extraction (`pxl study <clip> --beats`, `src/node/beats.ts`)**: extracts motion energy, hold runs, centroid deltas, and beat labels (`hold`/`anticipation`/`burst`/`peak`/`recovery`/`settle`) to `<name>_beats.json`.
  - **Anti-metric-hacking art heuristics in `docs/agents.md`**: fragment-first `a+b+c` prototyping, visual-over-metric discipline, and explicit remaining-flaw listing before finishing.




