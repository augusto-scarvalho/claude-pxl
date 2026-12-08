# Characters (people, humanoids and small animals, 16–64 px)

Read this before drawing a person. At these sizes, most failures come from proportion and
construction, not from where single pixels go: a head that's the wrong size, a body that's too wide
for it, a neck under the chin, arms like columns. (`PXL` below is `node <pxl dir>/bin/pxl.js`.)

Contents: 1 Pick a style · 2 Measure a reference · 3 Start from existing art · 4 Build order ·
5 Faces · 6 3/4 and profile views · 7 Placing the pixels · 8 The same character, someone else ·
9 Small animals (warp, hair) · 10 Animating with parts (sockets, motion guides) · 11 Big pieces: rig first ·
12 Timing in numbers · 13 How games build and play their sprites · 14 Fighting-game sprites

## 1. Pick a style and stay in it

These measurements come from finished sprites. Head means crown to chin, hair included. Height means
the top of the head to the soles.

| Source | Frame | View | Head / height | Head width | Shoulders ÷ head width | Width with arms ÷ head width |
|---|---|---|---|---|---|---|
| chibi girl (Pixilart) | 16×16 | front | 56% (9 of 16) | 11 | 0.64 | 1.2 |
| chibi girl (Pixilart) | 32×32 | 3/4 | 48% (14 of 29) | 18 | 0.55 | 0.9 |
| Tiny Tactics cleric (CC0) | 32×32 | SW | 46% (12 of 26) | 13 | – | 1.15 |
| SC iso charset base (CC-BY-SA) | 32×64 | SE | 43% (21 of 49) | 19 | 0.6 | 0.85 |
| Eldiran soldier (CC0) | 32×35 | SW | 41% (14 of 34) | 17 | – | 1.2 (armour) |
| LPC female base (CC-BY-SA) | 64×64 | front | 40% (19 of 47) | 20 | 1.0 | 1.4 |
| Pixilart "How to Draw a Person" | 96 tall | front | 37% | 30 | 0.93 | 1.2–1.33 |
| Final Fantasy IV map sprite | 16×16 | front | 62% (10 of 16: torso 3, legs 3) | – | – | – |
| final boss blues RPG base | 24×40 | front | 40% (16 of 40) | 16 | 1.25 | 1.5 |

- **Chibi:** the head is 36–56% of the height (Final Fantasy IV's 16 px map sprites 62%: 10 rows of
  head, 3 of torso, 3 of legs; eyes 1×2, 2 apart). Realistic figures are 6–8 heads tall, so the head
  is 12–18% (SLYNYRD's 8 heads: the crotch at half the height, the elbows at the navel, the wrists at
  the groin; a faceless action figure of 16 px works too, its head 3 of 16). A fighting game's are
  about 100 px (76×87 to 116×111), with no fixed box (§14).
- **Avoid the middle**, a head at 25–33% of the height. It reads as a big head on an adult body, and
  people call it "strange" before they can say why.
- **At 16–32 px** only chibi leaves room for a face. **At 64 px**, LPC proportions (40%) are the
  common standard.
- **Chibi width:** the body is no wider than the head. The shoulders are 0.55–1.0 head widths, and
  0.85–1.4 with the arms.
- **Chibi height:** below the chin, the body is about 1.3–1.6 head heights. The hands end at the
  hips, and the legs are about 1/4 to 1/3 of the height.
- **Very low resolution, 16 px and under** (Saint11): the outline is the genre's choice. Dropped,
  it gives back 2 px of width and contrasting solid shapes carry the silhouette; game sets on a
  16 px grid mostly keep a near-black line all round the figures, even 13–14 px ones, and only them:
  trees, props and the ground take their own darkest tone or none (`lib/profiles/topdown16.px.js`'s
  `ink`, scenes §19).
  Keep 2–4 features that say who it is (a
  beard, a scarf, a 1 px lean for the posture), one light and few contrasting colors, 90° corners
  and a pixel's corner for a point, nothing loose near the face. A subject that won't fit is
  cropped: the dragon's head breathing fire, not the whole dragon. The 8-bit look is the exception:
  with 3 colors and a shared black (NES), on busy ground, the outline stays and is the black
  (SLYNYRD's 8 px figures, Final Fantasy's 16 px ones at 98% near-black).

## 2. Measure a reference before drawing

`PXL study ref.png` reads a reference for its palette and ramps, its outline (black, selective or
none), its dithering and where its light comes from, at 1x even when it was posted enlarged or
blurred (`--px 1` forces native 1x); a GIF, video, or folder of PNG frames (`PXL study frames/ --px 1`)
also gives timing and cycle; a sheet of many sprites apart (a game's ripped sheet) also gives each
sprite's size, by row: a figure's height in px, the frames of each move, the spacing, the colors a
sprite gets (SHEET). It doesn't measure a 2D figure's proportions inside it: for those, the steps below.

- **3D references (`.stl`, `.glb`, `.obj`, `.blend`).** When starting from a 3D miniature, sculpt, or
  mesh instead of a 2D sheet, run `PXL shot model.stl --dirs 5 --pitch 20` (`.stl` defaults to
  `--up z`; pass `--up y` if tipped; `.blend` converts via headless Blender) for an orthographic
  turnaround sheet, and `PXL study model.stl` for bounding W×D×H ratios, watertight/symmetry stats,
  a 10-band height silhouette profile, and suggested pixel-art sprite sizes. `PXL blender` converts
  `.blend` ↔ `.glb` or renders specific animation poses (`--frame N`, `--renders DIR`).
- **Get a reference.** Use one finished sprite of the same size and view: ask the user, or use a
  free pack. Tiny Tactics, Puny Characters and Eldiran's sprites are CC0; the LPC bases and the SC
  iso charset are CC-BY-SA.
- **Bring it to 1×.** Downloaded previews are often upscaled. Sample block centres to get back to
  native pixels.
- **Use a pose detector for the joints** when you build from a bigger image or a photo-like
  reference, instead of marking joints by eye. rtmlib (DWPose/RTMPose in onnxruntime, CPU is fine)
  on the image upscaled 8× gives eyes, ears, shoulders, elbows, wrists, hips, knees, ankles, toes
  and heels. Save them as `{ name: [x, y, score] }` JSON and show them with
  `layer("pose", { ref: true }, pose("pose.json", { scale, x, y }))`.
- **Read off the landmarks.** Import the reference with `sprite("ref", { png: "ref.png", palettize: true })`
  and run `PXL ascii` on it (`--trim` crops to opaque bounds, `--anchor` numbers axes relative to the
  pivot; without `palettize`, colors off the palette print as `?`), or read the image itself with
  `PXL describe ref.png`, which keys its own colors; `PXL compare ref.png` lists each row's opaque
  extents and width (`--anchor` aligns two assets by pivot automatically; `--pixels` shows a
  pixel-by-pixel color diff). Note the rows of the chin, shoulders, waist, hands, knees and soles,
  and the widths of the head and shoulders. Draw your silhouette on those rows.
- **Take proportions, not costume.** Hair and clothes come from the character, not the reference.
  Hair tied in a bun hugs the skull, whatever volume the reference has.

## 3. Start from art that already exists

### A bigger version of the same character: reduce it, then clean it

If the user has the character at a larger size, start there. It beats drawing from scratch, even
with a pose skeleton or a mannequin, because the reduction keeps the silhouette, the proportions and
the curves of the clothes exactly.

1. **Halve it:** `sprite("_half", { png: "big.png", shrink: 2, palettize: true })`. Each 2×2 block
   becomes its most common colour, or transparent when most of it is.
   - **Watch for merged tones.** `palettize` snaps each colour to the nearest key, and two tones
     of the original can land on the same key. A palm with three greens came out in one green and
     looked flat. Count the keys with `PXL ascii`. If tones merged, drop `palettize` and map the
     colours onto ramps by brightness: `rampmap("Ggl", { hue: [70, 170] })` gives the greens the
     keys of "Ggl" dark to light (the hue range keeps the browns out for their own ramp), so no two
     tones share a key (as long as there are no more tones than keys). `recolor({ "#2c963c": "g" })` maps one colour by hand.
   - **Restore volume with a light pass** if it is still flat. Step each pixel along its ramp by
     its place in the shape: up if it borders empty space above or to the left (lit edges), down if
     below or to the right (undersides), down where parts crowd together (the heart of a crown).
2. **Redraw what halving breaks** with `runs()` (section 7):
   - eyes, mouth and other 1–2 px face features;
   - thin lines, like collars and ties;
   - small clutter, like hands and buckles;
   - stray specks in flat areas, which a region-limited `recolor` clears;
   - 1 px bumps on thin limbs. A sock that widens where it meets the shoe is shape at full size and
     reads as swelling at half size, so run calves and wrists straight.
3. **Close the gaps in the contour, and nothing else.** Halving keeps most of the outline, including
   its selective colours. It only drops the line where a 2×2 block's vote went to the fill colour.
   - `inline: { color: "k", keep: "zZKk123hHg4DdLP" }` turns only the light edge pixels into the
     line. Edge pixels in the `keep` keys (your dark keys) stay as they are.
   - A plain `inline: "k"` would overwrite the surviving outline too. `outline` after erasing the
     edge widens the figure by 1 px on each side.
   - Thin parts (a calf, a wrist) lose a pixel of width to the line. Where that shows, move the line
     outside by hand with a run, and keep the two sides of the figure consistent.
4. **Leave alone what survived.** Redraw only what is actually broken. If the user picked a version,
   don't "improve" its face or details while fixing something else.
5. **Check the silhouette:** `PXL compare art.px.js hero big.png --shrink 2 --offset x,y` lists
   each row's extents against the halved original. Rows that come out wider are usually where a
   redraw added bulk.

### A 3D draft brought to the grid: its edges

A render at one ray a pixel steps unevenly at its edges (1 3 1 2 on a curve, a lone corner, the line
broken where a pixel's middle missed it). Draw it k times over and bring it down with its edges
treated: `turnaround("_pot_live", field, { ppm: 32 * 3, surface: { outline: true } })`, frozen, then
`sprite("_pot_draft", { base: "_pot_draft3", shrink: { by: 3 } })`. Coverage decides the silhouette
(`cover` 0.5; a third keeps the bulk), evened where a partly drawn block flipped takes a defect away;
the edge takes its fine contour's colors (the line, the lit rim) and its line's gaps close. Then
`pxl check <file> <name> --edges` (or any `pxl shot`, which rings them): steps out of order, doubled
line, tips, bridges, notches, gaps in the line, clipped corners. A corner the shape has (a lip over a
neck) reads as a step: say so and keep it. A hand pass that lines its own edge closes its dashes with
`c.closeLine()`. On an anim it also names the holes that open (the clear an arm encloses against the body
on frames where the first frame has none: a handle there at rest is meant), ringed violet by `shot`. Loose
pixels (sparks, smoke, grass blades: tips and bridges over 10% of the edge) `shot` says in one line; the
check lists them.

### A base body in the view you need: dress it

When there is no bigger version but there is a base body in the right view, dress it instead of
inventing the anatomy. The base already has the hard parts: proportions, the 3/4 turn, and which arm
and leg are in front.

- **Check which way the base faces** by its face, not by its file name or a caption. The eyes and
  the nose are on the side it faces, and the ear sits toward the back of the head. If the base faces
  the wrong way, set `flip: "x"` on the import before drawing anything.
- **Dress it in pxl:**

```js
sprite("_base", { png: "base.png", palettize: true, flip: "x" })    // flip only if it faces the wrong way
sprite("hero", { w: 32, h: 64, inline: "k" },
  stamp("_base", 0, 0),
  runs(OUTFIT))                     // hair, face and clothes as [x, chars] runs (section 7)
```

- **Outline:** `inline` puts one line on the dressed figure's edge, wherever the clothes moved it.
  Draw inner lines, like the gap between an arm and the body, in the runs.
- **Licence:** whatever you paint over the base is a derivative of it. With a CC-BY-SA base, the
  result has to credit its author and be shared under CC-BY-SA, so tell the user.

### A body that turns and walks: a figure in 3D, a head per view

When no base exists in the view you need, build the body as a figure in 3D: drawing a turned,
walking body pixel by pixel by eye is where code drawing fails worst (proportions drift, the near and
far limbs swap, every fix breaks something else). In pxl that is one op, `rig3d()` (`PXL help rig3d`;
`lib/characters/traveler.px.js` (its old path, `examples/hd2d/traveler.px.js`, still works), its 8
directions walking, idle, kneeling and casting;
`examples/rig/warden.px.js`, an axe combo that turns the whole body round):

1. **The skeleton:** a body of lengths in px (`figure(h, heads)`'s unless given), a pose per moment
   (the feet, their lift, the lean, the hands; `gait()` for a walk, `tween()` and `unroll()` for the
   timing), each limb placed by two-bone IK (`ik3`); the camera a field sprite's, nearly level (20
   degrees down: a billboard is drawn as seen from the front). The body turned to every heading asked
   (`n`: 4, 8, 16): one skeleton and one set of moves give every direction.
2. **Blocks first** (`blocks: true`, `bk_<move>_<dir>`): the head yellow with a red patch where the
   face is, the body orange, the right limbs light and the left dark. Judge the proportions and the
   motion on a GIF of all the directions before painting anything.
3. **Paint** (`parts`): each part fields along the bones (`j.limb`, `j.ball`, `j.union(pieces, { smooth, part })`
   for smooth-blended groups), a torso, a tunic, a coat or a cloak a surface swept round the upright
   (`j.sweep`: open in front, its lining, trailing as he walks, flaring as he turns), `j.rod` /
   `j.smear` (with `{ behind, over }` depth overrides), drawn by `surface()` toned by how it faces the
   light (from above and toward us: a mirrored view keeps it, §6; piece `paint(p, n, d, normal)` gets
   the surface normal as its 4th arg); `ink` the line all round and on the part behind (`inner: "dark"`:
   there the darkest tone of the part behind, so no near-black where a leg meets the hips or a hem, the
   games' way, §7); `surface()` cleans what is drawn that small (`clean`, on unless `false`: a pixel
   sticking out cut away, no line doubled, the outline whole). Per-move `w`, `h`, `pivot`, and
   `headings` override the rig defaults so wide swings or 4-dir moves don't bloat every animation;
   auto-sizing accounts for baked `views()` heads, and identical pose+heading renders are deduplicated
   automatically. For depth-aware overlays (shields, mounted riders, held props), use `over: "depth"`
   or `{ parts, mode: "pixel" }`; `rig3d.joints()` reads solved joints outside `parts`.
   What no primitive gives is a field of the file's own (`sdf.field`: the warden's axe head) or drawn
   by hand after the figure (`draw`). Give a sweep's radius, `keep` and `shift`, a field's distance
   and its paint functions as `pure({ ... }, fn)` (`PXL help pure`, Haldor's trunk and his paint,
   `fighter.paint`): what their trace finds and what they paint are then kept between builds; a plain
   closure is traced, or painted, again every time (`pxl build --profile` names those). A paint
   function is asked once a pixel: index its arrays there rather than destructure or spread them, and
   loop rather than `.map` or `.some` (several times slower in a pure function: `docs/agents.md`).
   Make each where its data is: at the file's top when nothing in it changes (a fold's shape, a
   table of tones), once a frame when it holds the frame's joints, not once a part; `pure()` asked
   again with the same source and data gives back the one it made (a fighter's `parts(j, p)`, asked
   by both her rigs a frame), and `pxl build --profile` says when making them cost more than
   reading their paint back saved.
4. **The head**, as a pixel artist paints over a 3D render: modeled (the skull, and on it the hair, a
   beard, a hat or a bandana as fields in the head's frame) and drawn once per view by
   `views(name, field, { retouch })` (five views for 8 directions, the east the west's mirror; all of
   them under a light from one side); then its face painted over each view by hand (`retouch`: `"."`
   keeps the render's pixel, `"_"` erases one; `{ grid, on: "face" }` masks retouch strictly to one 3D
   part so hair/helmets stay untouched; `false` skips a view): the eyes, the nose, the mouth, the brow,
   the cheek's edge, cut from approved hand heads (§5); in profile the face a pixel wider than the hair
   leaves it and the nose's tip past the line; turned away (sw, w), the cheek closed on a chin 3 px
   wide where the render leaves the skull's shade under the ear (a jowl): `jowl: 2` closes it (the jaw's
   line in the skin's dark up toward the ear), a side lock dark down to the jaw painted over it if the
   hair comes down there; a bald crown the render lights as a blob of the skin's lightest: `crown: 3`
   keeps its shine a dash 3 px long a pixel under the dome's top, the rest a step down, its sides
   another. The 3D gets right the volumes hand drawing struggles with (the hair, a beard); a face of
   fields and decals reads worse than a painted one, so the face is painted.
   `rig3d`'s `head` stamps it by the heading, as it would hand-drawn views (`views(name, { s: grid,
   sw, w, nw, n })`: front, front 3/4, profile, back 3/4, back, their crown, chin and anchor on the
   same rows); drawn once per view, a head costs nothing per frame. For ready modular HD-2D rigs and
   mounted units to build on, see `lib/characters/kit.px.js` and `lib/characters/mounts.px.js`.
5. **The walk by the view** (§6): facing us or away the feet lift in their own columns, in profile a
   long stride, on the diagonals between (`gait()`'s numbers). Seen from steeply above (a top-down game's
   45 degrees) a foot nearer us stands lower: `soles: true` puts every view's soles on one row.

**A foot that behaves like one.** A pose's `toes: [left, right]` turns each foot out from the hips'
forward (degrees), and its knee turns with it: a knee points over its toes (0, the default, points both
where the hips do). The 3D games turn a fighter's rear foot 30 to 90 degrees out from profile (median
60): `toes` is that less the hips' own opening. `heel: [left, right]`
raises a heel that many px, the foot turned on its ball: the toes stay flat on the floor, the heel and
the ankle rise on an arc round the ball and the shin tilts with them (a punch's drive, a toe-off);
`lift` still raises the whole foot (a step), and with `heel` too a swinging foot points its toe down.
A foot off the floor turns at its ankle by `point: [left, right]`, degrees from square to its shin (+ pointed:
a roundhouse's instep, a jump's toes; − flexed: a front kick's ball; `null` keeps the rig's level foot), its
toes the way its knee points (`toes` turns them out: a side kick's edge leading).
The whole figure turns by `roll`, degrees in the picture's plane about its pelvis (+ its head toward the picture's
left: back, for a figure facing right): it is posed upright as the rest says, its legs on a floor of its own (`lift`
below 0 straightens them under a pelvis lowered by `down`), then turned, so a fall, a body lying on the floor and
a getting-up are posed as a stance is; `parts` are built on it upright and turned with it, `joints()` gives it as
drawn (`lib/characters/reva_fighter.px.js`'s knockdown, down and get_up).
The neck bends by `nod`, degrees it stands from upright as drawn (the chest to the head's middle turned about the
chest in the picture's plane, + toward the picture's right): lying back on an elbow, the head stands over the chest
with its chin on it, where a head drawn that far chin down is stamped (her get_up; none: the neck along the spine).
Each leg's sole is in the joints, `j.legs[i].heel`, `.ball` and `.toe` on the floor (up with the foot),
`.foot` its middle along the foot's own `.heading`: build a shoe on them (`j.limb(L.heel, L.ball, ...)`,
`j.limb(L.ball, L.toe, ...)`), as the blocks' foot runs heel to toe and bends at the ball.

```js
// facing right, the hips in profile: the rear foot (her right) 60 out, its knee over it; on the punch, its heel up on the ball
pose: (i) => ({ feet: [[8, -2], [-8, 2]], down: 2, toes: [10, 60], heel: [0, i === 2 ? 3 : 0] })
```

`pxl check` reads every pose at every heading: both feet off the ground (the lowest point of a sole,
the toe when the heel is up: it floats; `air: true` on a jump's frames; a pose turned by `roll`, its lowest bone past 3 px), a leg pulled longer than its
bones, an elbow bent forward (ahead of the shoulder-hand line), and on a pose that gives `toes`, `heel`
or `point`, a foot bent past its ankle (an ankle with the weight on it and its knee bent bends about 40 degrees up, 20 off the ground with the knee straight, and 45 down from square; a foot given `point` is read against its shin, to 60 pointed and 30 flexed; past that
it reads broken: a shin leaning far over a flat foot wants its heel up, or the knee less bent; the flat
foot of before, under the figures drawn on it, isn't read: their stances, walks and kneels lean a shin
25 to 105 degrees over it). The elbows bend by a hint, mostly down by default: an arm swung back bends forward with it, so a
run or a side walk gives its poses `elbow: [-1, 0.5, 0]` (behind him), `[-1, 0.5, -1]` with a hand at or
over the shoulder; when left and right arms need opposite bends, pass per-arm hints
`elbow: [leftVec, rightVec]` (or `{ l, r }`; see `lib/characters/hero.px.js`'s run).

What the first tries of the traveler (34 px) got wrong, and the fix:
- A big head: 11 rows of 34, a third; 13 read as a big head on a small body.
- Stick limbs: legs as tubes about 1.5 px in radius, arms about 1 px; thinner read as a stick figure.
- A hunch: the chest straight over the hips; leaning it forward read as a hunched back.
- Front view, a body-builder: broad shoulders over a narrow waist and thick arms. The body a little
  barrel (the waist about as wide as the chest), the arms slim and close to it, the hands at the
  crotch, the shoulders set a little forward and out so the arms show beside the tunic.
- Underwear over the trousers: a light band at the hips over darker legs. The tunic's short skirt
  flaring over the trousers' top, the belt narrow and dark above it.
- A cloak fixed in the world while the body moves: hang it from the shoulders, its hem trailing the
  motion and swaying a frame late.
- Front, the face merging with the clothes: a dark row under the chin (the jaw's shadow) parts them.
- Profile, the face jutting forward: the head over the neck, the face no further out than the chest.
- A fix to one view changed another the user had approved: keep approved views, edit the rest.
- Sub-pixel limbs breaking into floating dots: keep SDF struts, talons and slim shins at radius `>= 0.75 px` (thinner parts drop pixels across headings; `pxl check --edges` flags detached islands), and use `j.frustum()` / `sdf.frustum()` for flat-ended greaves, gauntlets and flared cuffs so spherical end-caps never bulge past joints.
- Bulbous diagonal beaks or visors: a forward cone reads as a long nose at 45° (`sw`); keep the skull plan near-circular (`rx ≈ ry`) for even width across `s`/`sw`/`w`, plane-slice sharp visor/beak silhouettes with `sdf.planeAt(point, normal)`, and foreshorten diagonal `runs()` retouches cleanly.
- Metallic constructs reading as organic/feathered: separate ceramic/brass automata from organic creatures with cool dark-iron joint collars, recessed dark optic housings with emitting visor slits (`views()` retouch propagates `emit`), and eye-level mechanical ear/hinge landmarks; inspect dark outlines and animated GIFs on a neutral matte (`pxl shot --bg #363a44 --labels`, `pxl build --share 4 --bg #363a44`).

A new move is another pose of the same skeleton, in every direction at once (`tr_kneel_*`: kneeling
to lay a flower). Judge it as blocks first (`bk_<move>_<dir>`: the same skeleton in flat colors, the
face a red patch, his right limbs light and his left dark), then paint it. Leaning a short-armed
chibi far forward buried its reaching arm in the tunic, a hunched lump: kneel on one knee instead,
the near foot planted ahead with its knee up, the back knee down and its shin lying behind, the
torso upright, the hand reaching out in front of the body, where it shows. Painted, a cloak hanging
straight hid what the blocks showed (in profile its side covers the legs): let it settle back and
lie on the ground behind him.

A pre-render from a 3D package (Blender, a CC0 mannequin made chibi, cel shading by blocks, the head
drawn per frame) was tried on the traveler and dropped for animated rigs: the structure came out right,
but the borrowed walk read stiff on a chibi, the turns were stuck at the angles rendered, and each
proportion fix was a round trip through another program. Averaging a plain render down gives mud; reduce
by blocks, a region per block and hard tone steps, if you go that way. When you *do* start from an
existing `.blend` model as a reference (or export `pxl` 3D assets into Blender), `PXL blender` converts
`.blend` ↔ `.glb` and renders orthographic turnarounds headlessly.

### Your own earlier version: its parts in your new colors

A new version that reuses an earlier one's parts with new values (v4 including v3):
`include("v3.px.js", { palette: "mine" })` draws the included file's assets in your colors wherever
you set the key, before or after the include; a key only it sets keeps its color, and `pxl check`
lists those on a LOOK line. Without it, its parts keep its colors and a frame comes out half old,
half new.

## 4. Build order

1. **Silhouette.** Draw the figure in flat colours, then check it as one shape with a
   `recolor({ "*": "k" })` variant. The limbs should read apart, with gaps where they belong.
   Put the skeleton, mannequin or reference you follow in a `ref: true` layer: previews show it
   over your pixels, the export leaves it out.
2. **Body light.** Light comes from above, so the bottoms of forms are darker. Put a shadow under
   anything that sticks out: the head on the neck, a sash on the robe, sleeves on the sides, a hem
   on the legs. A limb's light follows its angle: hanging, it takes the mid and dark tones; swung
   toward level, its top catches the light and the mid band thins to nothing; pointing up, mid and
   dark again; a part under another (a shin under a raised thigh) is in its shadow. So a limb that
   moves is lit again in every frame (`capsule` with `light` does it). Shade the shadow side first,
   then a lighter soft shadow where the form turns and takes bounce, the highlights last and much
   smaller than the shadows (drawn first, they come out too big).
3. **Clothes.** Add them one piece at a time, each as a new flat shape over the body, standing off
   the skin where cloth hangs (sleeves, a hem curving down in a top-down view), then shaded as its
   own form: clothes made by recoloring the skin look painted on. The face goes last. Change the pose while it is still a
   silhouette, and look at the silhouette again at the end; an animation's motion is blocked first
   as flat dark shapes over the finished parts, colored once the timing works.
4. **Drop the lines the shading draws** (Pedro Medeiros). Once the forms are shaded, delete each
   inner line whose edge a shadow already makes (a muscle, the jaw); keep the silhouette, the eyes
   and the darkest pockets. Lines plus shading is a step on the way, not the finish.
5. **Clean up last:** lone pixels, L-corners and jaggies (§7), then anti-aliasing. `PXL check` (and
   `PXL shot`) points at the corners and jaggies of what you drew by hand (LOOK lines): delete a
   doubled step on a smooth line, keep a corner the shape has.

## 5. Faces

### Face basics: eyes, mouth and hair by size

(A portrait: the eyes at half the head's height; quarter lines for the hairline, the eyes and the tip
of the nose; the corners of the mouth straight below the pupils.)

- **16 px:**
  - Eyes are 2×2, right under the bangs. Leave one row of skin between the bangs and the eyes.
  - No mouth.
- **32 px:**
  - Eyes are 2 wide and 2–3 tall, 2 px apart, in the lower half of the head.
  - The mouth is 1 px in a skin shadow, not black.
  - Cheek marks sit at the same height on both sides.
- **64 px:**
  - Eyes are 3–4 px wide, with whites and a glint.
  - Brows sit 2 rows above the eyes. The mouth is small.
  - Whites and brows look more natural here than chibi eyes that are all dark. Offer both if
    unsure.
- **Hair on a small head** (11-13 rows; Octopath, the Manas, Terranigma, Chrono Trigger, CrossCode,
  FFT, Tactics Ogre, Sword of Mana measured; final boss blues', SLYNYRD's and Saint11's tutorials):
  - Never a circle. Either a flat top (a run of 4-8 px reaching full width in 2-3 rows: Sword of Mana's
    hero, Randi) or a narrow top widest at the eyes, where tufts stand out at the temples (Olberic: 6,
    8, 10, 10, 12, 12, 14, 12, 10, 10, 9 px). Break the dome with a parting (a 1 px notch off the
    middle), a tuft 1-3 rows above the mass, or lock tips 1-2 px out at the sides every 2-3 rows.
    Short hair stands 1-2 rows over the skull and 0-1 px out at the sides.
  - The face narrower than the hair (7-9 px under 13-16), side locks 2-3 px wide hanging to the jaw,
    the jaw closing in about 2 px a row over its last 2-3 rows: what keeps the head from being a ball.
    A fringe of 3-4 pointed locks ending on the brow or the eyes, skin between their tips.
  - 3-4 tones and a highlight, in about equal amounts, a small step between tones (Octopath's 4-5).
    The light only in the upper third, as short strokes along the strands (a broken band, mirrored
    pairs on two lobes), never dots in a checker or a column-by-column alternation; from behind a ring
    round the crown; the nape the darkest everywhere. Outline it in its own darkest tone, the lit top
    edge in a mid or dark hair tone, no black between hair and skin (a black ring round the whole head
    with a lighter ring inside it is pillow shading).
  - In profile the mass reaches 2-3 px behind the skull and the fringe overhangs the brow a pixel;
    from behind it keeps the front's top and narrows to a nape of 4-6 px ending in points, the ears
    peeking out a pixel. One haircut, the same locks seen from every side.
- **Pupils:** keep at least 1 px of skin between a pupil and the outline, or it reads as a crease.
- **How eyes read:**
  - Both irises shifted the same way reads as a glance.
  - White on the outer side of both eyes looks cross-eyed.
  - A full dark lash row over a short iris looks sleepy.

### A face turned three quarters, at a head of 13-16 px

- **A face turned three quarters, at a head of 13-16 px** (Octopath, Triangle Strategy, FFT, Tactics
  Ogre, measured; `lib/characters/traveler.px.js`):
  - The face 5-7 px wide and 5-7 rows from the lids to the chin, low in the head (the eyes about
    two thirds down); the fringe over all but 3-5 px of forehead, one row of skin over the lids.
  - No brows: the lids' dark row is one. The near eye on the head's middle: a dark lid 2 px wide over
    a navy iris with the white on its back side (toward the ear: the gaze goes the way the face
    turns) and a lighter iris under the navy (Octopath; Triangle Strategy 2x2: navy and white over
    blue and white). The far eye 1 px wide, lid over navy, at the face's edge; 2 px of skin between
    the eyes, never more (3 reads as a face seen from the front).
  - No nose line: the skin's lightest tone, 1-2 px under the gap between the eyes, is the nose and
    the cheek. A mouth, if any, 1-2 px of the skin's shadow on the last row above the jaw, never
    black (black reads as open). The turned cheek a step darker toward the ear, the ear 2 px past
    the eye's white.
  - The face's edge and the jaw in a dark warm brown, not the outline's black; the hair meets the face
    by color alone. The eyes are the face's only black and the one place its darkest and lightest
    meet: that is the appeal. Equal black dots for eyes, flat skin, a dark mouth and a bare forehead
    make it plain.
  - Expressions move the lids: closed, a 2 px dark line; alert, more white; angry, the near lid's
    inner end lower; sad, its outer end lower; surprised, the lids up a row and a black mouth. A
    blink: one frame of 100-150 ms with the lids down, every 2-4 s.

### A new head on an approved body

- **A new head on an approved body** (the harbor's crew, `lib/characters/crew.px.js`): start from the
  approved head's grid in each view and change only the hair, hat or beard, keeping the face, eye, ear
  and jaw pixels. Row by row the new skull stays within ±1 px of the approved one's extents (print each
  row's first and last pixel against it: it catches what the eye misses); a bald head is the skull
  alone, 1-2 px narrower than hair, never longer. Drawn freehand, the first napes ran 2-3 px back and
  up and read as aliens, and back views widest at their bottom row, stopping flat over the tail, read
  as a mushroom cap: from behind a head is widest at the ears and its last 3-4 rows narrow 1-2 px a row
  to a nape of 5-7 px. Hair pulled back hugs the skull (1 px over it at most), the forehead 1-2 rows
  higher, the temple and ear bare, lit in 2-3 broad strokes in the upper third running toward the
  knot; a cap or bandana sits on the skull and overhangs the brow by a pixel; a ponytail, braid or queue
  hangs down behind the neck from a small dark knot at ear height (2 px wide, 3-4 long), never out
  sideways, and nothing else hangs below the skull (strands at its edges read as tentacles).

## 6. 3/4 (diagonal) and profile views

### View basics: near side, far side, profile

- **Face:**
  - Eyes and mouth shift toward the side the character faces, and the far eye moves in.
  - The near side of the head is 1–2 px wider.
  - The ear sits at eye level, past the face.
- **Neck:** it joins the back half of the head, not the spot under the chin.
- **Arms:** the far arm is narrower and partly behind the torso; the near arm is wider.
- **Front centre line:** buttons, a collar crossing or a sash knot sit off-centre, toward the faced
  side.
- **Feet:** stagger them, with the near foot a row or two lower.
- **Hems and belts:** they curve, lower in the middle, because the figure is seen from slightly
  above.
- **Limb shape:**
  - Arms hang slightly outward, with a 1 px gap to the body at the hands. Bare arms against a
    bare or skin-colored torso need the gap their whole length (the outline turns it into a line),
    or arms, top and skirt read as one round belly.
  - The waist is no wider than the chest, and a skirt flares 1 px a side at most.
  - Forearms and wrists are narrower than the sleeves above them.
  - Shoulders slope down from the neck. Flat shoulders read as shoulder pads.
- **Profile (side view):** everything says which way the figure faces. The far arm and far leg hide
  behind the near ones or show as a darker sliver on the same side (moving, keep them a ramp step
  darker in every frame, `stamp(limb, x, y, { shade: 1 })`, so crossing legs never swap; when every
  ramp starts at the ink, add `floor: "k"` (each ramp stops at its darkest above the black, as
  `selout`'s line does with it), or the far leg gets a black line and black bands; a far leg
  all shadow, with near-black under it, or it reads as raised; an RPG's side idle may spread both legs for a solid stance); a far arm drawn out on the back
  with a tail beside it made a werewolf's body read as facing away from its head. Fix one part at a
  time against the facing; when fixes start contradicting each other, go back to the last version
  that read right.
- **A chosen silhouette, redrawn in another way** (shapes to a hand grid, or the reverse), grows: a
  chest pushed forward 2 px reads as a pot belly. Compare the redraw with the chosen version side by
  side before replacing it.

### Four directions: facing us, in profile, from behind

- **Four views of one figure** (final boss blues' RPG base): shared guide rows in a `ref: true` layer
  (the top, the soles, the shoulders, the chin, the crotch, the ankles); the back view starts as a
  copy of the front's silhouette; the side view about 0.6 of the front's width (15 of 24), drawn
  without arms first, the arm a part of its own for the walk. Seen from above (top-down) the
  shoulders rise into the head's rows (2 px above the chin) and the waist curves: a flat front view
  on a top-down map looks pasted on. A front view of even width has no middle column: `mx: "c"` for
  one, or break the symmetry on purpose (one brow longer).
- **Facing us, in profile, from behind** (the cardinal views; 16 games' field sprites measured: Octopath,
  Mana, Terranigma, Chrono Trigger, the Zeldas, CrossCode, Moonlighter, Sword of Mana; final boss
  blues' four directions). Every view keeps the same rows for the head's top, the chin, the
  shoulders, the hands, the crotch and the soles, and the same head width; the head about a third of
  the height (11 rows of 34: more reads as a big head), the body under it a little barrel (the waist
  about as wide as the chest, the arms slim and close along it, the hands at the crotch; broad
  shoulders over a narrow waist read as a body-builder).
  - Facing us: the face the head's lower 5-6 rows under a fringe, 2x2 eyes (a dark lid over the white
    outside and the iris inside), 2-3 px between the irises, a dark line where the chin meets the
    clothes (or face and collar run together); the legs 3-6 px each, touching or parted by a dark line,
    7-9 rows of them under the hem; the feet 5-7 px, toes out a pixel.
  - In profile: the head as deep as it is wide from the front; the face its front 4-6 columns, the eye
    1-2 px behind its edge (the iris in front, the white behind), a nose of a pixel past it, the ear
    just behind the head's middle; the face no further forward than the chest's front (ahead of it
    the head reads thrust out); the body 55-85% of its width from the front, the near arm over the
    middle of it, the far one hidden, one foot.
  - From behind: the front's silhouette row for row, the hair lit at the crown and darkest at the nape
    (tapering), an ear's pixel each side, the heels dark.
  - Walking facing us or away, the feet step in their own columns: the planted one still, the other up
    1, 3, 1 px and back, the hand across from it coming forward and up 1-3 px, the body down a pixel at
    each contact (Octopath, Sword of Mana, Minish Cap). In profile the stride is long (14-20 px toe to
    heel at contact), the body a 2 px triangle (lowest at the contacts), the far leg drawn a step darker,
    the hands 2-5 px ahead and behind at the contacts and hanging straight passing.
  - A sprite the game mirrors for the other side (E from W, NE from NW, SE from SW) is lit from above
    and toward us, hair and body alike: lit from the upper left, its mirror takes the light to the
    right while the scene's stays left.

### Turned to a diagonal (tactics, HD-2D)

- **Turned to a diagonal** (tactics games and HD-2D: FFT, FFTA, Tactics Ogre, Triangle Strategy,
  Octopath; down-left, up-left, the other two flipped). Facing down and to the left, the figure has
  turned to its right: its left side comes toward us, so the near arm and the near foot are on the
  screen's right, the far ones on the left (every game measured agrees); facing up and to the left,
  the near side is on the left. Get this wrong and the face says one diagonal and the body another,
  and it reads as a box facing front. Measured standing (Cyrus, Olberic, Serenoa, Ramza, Denam):
  - 34-38 px, the head 11-16 rows (38-44%) and 13-16 px wide; the shoulders about 0.7 of the head's
    width (9-11 px); the figure widest at the hands or the hem, never at the shoulders (Cyrus by row:
    9-10, 12, 14, then 15-16 with the cloak's tail; the legs 9).
  - The face on the leading side, 6-7 px wide, a lock of hair framing it on the left, the back of the
    head the right 5-6 px. The near eye on the head's middle column, about 2 px (a dark lid, the iris,
    the glint); the far eye 1 px wide, 2 px further left by the face's edge; the ear 1-2 px right of
    the near eye; the eyes low, 1-3 rows above the chin; brows a dark row over them.
  - The front's middle line (buttons, an opening, a buckle) a third of the torso's width from its
    leading edge; belt and hem curved, their ends a pixel higher.
  - The far arm a sliver (Octopath) or a narrow arm set off by a dark line (Triangle Strategy), its
    hand 3-5 rows higher than the near one; the near arm 3-5 px over the torso's trailing edge, on the
    shadow side under a light from the upper left. The near foot lower and toward the trailing side
    (4 px lower and 7-8 right from above: Triangle Strategy, FFT; 1 px from Octopath's lower camera),
    the far foot showing its side, toe out.
  - A cloak or coat hangs as a trapezoid, 9-10 px at the shoulders to 15-16 at the hem: the opening
    on the leading third, widening down; the lining 2-3 px of a darker color past the near arm, ending
    in a tail 1-2 px further out; the hem shorter in front, longer at the tail; two or three
    horizontal accents (collar, waist, hem trim), a fold or two, little detail in the darks.
  - Seen from behind (up-left): the same head filled with hair, lit only at the crown, darkest at the
    nape, resting on the collar (no neck); of the face only a sliver of cheek and jaw on the left edge
    (1-2 px, 2-3 rows); the collar the lightest band of the back, the belt curving across it, a dark
    line parting the near arm from the back.
  - Walking on the diagonal: the feet part 8-9 px at the contact (Octopath; FFTA 5 to 9 along the
    2:1 diagonal), the leading heel a pixel up, the body a pixel lower there and tallest passing (a
    triangle wave); the arms the other way round, the far one showing only at its extremes; a cloak's
    tail and the hair a frame late. Feet moved 1 px each way never part and read as shuffling.
  `lib/characters/traveler.px.js` stands on these numbers (its body a figure in 3D, `rig3d()` and
  `gait()`, §3).

## 7. Placing the pixels

Write a figure wider than about 20 px as runs at absolute x, not as long rows full of dots.
Counting dots in 30-character rows is the main source of misplaced pixels.

```js
// one entry per row: [x, chars] runs, so nothing is counted by hand
const BODY = {
  30: [[19, "3H3"], [23, "deeReeeeeed"], [35, "HlH"]],
  31: [[19, "StS"], [23, "QWewewwwvvW"], [35, "tftS"]],
}
sprite("hero", { w: 62, h: 62, outline: "k" }, grid(18, 0, HEAD), runs(BODY))
```

Look at the result at 1× too. Something that reads as cute at 12× can turn to mush at its real size.
Shrinking a reference to sprite size (§3), enlarge and regularize what makes it read (the eyes, the
mouth) and drop the specular and the small detail; then fix the outline, redraw what the resize lost,
and fix dither and shading. Upscaled, round off the big square blocks and redraw broken lines.

**Lines** (Pedro Medeiros, Saint11):

- **No L-corners.** A 1 px line steps diagonally, its pixels touching at the corners. The elbow of
  three pixels in an L doubles it there: delete it, unless the shape has a corner there.

  ```
  ###.....      ##......
  ..####..  ->  ..###...
  .....###      .....###
  ```
- **Runs in order.** Straight lines read clean at 1:1, 2:1 and 3:1 (every run the same); between,
  alternate n and n+1 evenly (2 3 2 3). A curve's runs grow or shrink steadily, 1 1 2 3 4 into the
  flat, never 2 1 3. Fixing corners can leave jaggies: corners first, then runs. Tight curves (a
  radius of 4 px and less) collect both; look there first.
- `line()`, `curve()`, `wire()` and `outline` draw clean lines; grids and `runs` are as clean as you
  write them: `PXL check` and `PXL shot` list both faults with their positions (`PXL study` does the
  same on any picture). A line whose steps are nearly all L's reads as drawn square, a style: no LOOK
  line for it. Those positions (a warning's, `shot --at`'s) are the built sprite's: an `outline` adds a
  px on each side, so your grid's x,y is theirs less 1.
- **Two outlined shapes 3 px apart** (a staff's gem beside a face) leave a 1 px line of the ground
  between their outlines, read as a scratch or a hole: move one a px so the outlines meet, or a px
  farther so the gap reads as space, or fill it with the line. Enclosed, `shot` names such a pixel
  among its edges' notches; approved figures have some (between legs), so it is no rule.
- **Square lines,** every step joined by an L, are a style: chunkier, a 1 px line reads about 1.5 px.
  `outline8` draws an outline so; draw the inner lines the same way.
- **Inner lines take color.** Keep the near-black for the silhouette and where very different forms
  meet (chin on neck, collar on hair). Inside, a line takes the darkest tone of the ramp it borders:
  still the darkest value there, only the hue moves (`selout` does it for the outline). A soft
  crease (a nose, a cheek) is a mid shadow and shorter; lips are a dark shape with no frame. A rim
  light is a 1 px line just inside the outline, never over it. Near-black pulls the eye: keep most of
  it on the face and the silhouette, and a line that competes with the face takes the material's
  darkest tone; outline what sticks out of the silhouette, divide what lies flat on it by color.
  Measured on top-down figures (LPC, Eldiran, Puny, Chrono Trigger, Secret of Mana, the Minish Cap,
  Chained Echoes): a joint (a thigh into the hips, an arm into the shoulder, a wrist) has no line, at
  most a 2-3 px crease in the material's darkest; a hem over the legs is the hem's darkest or the legs'
  (only LPC's armour edges its plates in its own near-black); a limb in front of the body or of the
  other leg a 1 px line, near-black in most, the darkest of the part behind in Chrono Trigger and the
  Minish Cap. A figure drawn in 3D: `rig3d()`'s `ink` with `inner: "dark"`.
  At 16–24 px leave the outline open where the side lines already close the shape (under the soles,
  a helmet's top, a hair parting: that row in a layer with `outline: false`). 1 px of pure white on
  a dark field reads 2 px and glows: thin trim takes a light tone below white. A selective outline
  that holds on any ground (So You Want To Be A Pixel Artist's fighters): where the light fill meets
  the line it takes the mid tone, where the mid meets it the dark, and every run of the lighter line
  ends in a dark pixel where it steps (light runs with dark caps, never dark runs with light caps);
  with no outline at all, darken only those run ends (`caps: true` on the sprite does it). Check it
  at 1x on black, white and a saturated ground.
- **Anti-aliasing:** a tone between the line's and its neighbor's (value matters, hue hardly). Only
  on steps of 2 px and more: a strip about half the step's length, at its end (a 4 px step takes
  2 px). None on 1:1 diagonals or straight lines, and none on the silhouette against clear (it
  shows as a halo on any other ground). Too much reads as blur. On a curving outline, one shadow
  tone in the inside elbow of a step softens it; sparingly. `aa: true` on a sprite lays these strips
  for you in the key between the two colors (a ramp through both): a start to fix by hand.
- **Clusters:** no 1 px islands of a color inside a form; make the detail a small shape (1×2, a
  diagonal pair, 2×2, an L). A lone pixel is for a point of light, a particle, AA or texture. No
  2×2 squares of one color along a line or a band by accident: lay clusters staggered, like bricks.
  Swapping which tones cover the planes and which are 1–2 px buffers between them makes a material
  lighter or darker with no new color. A part crossing the body in the same material (a hand over
  the torso): darken the body behind it a step.
- **Banding** (Helm, Pixelation): two clusters whose edges run side by side and end at the same place
  read as one fat line and show the grid: a band of shade following the outline all along, bands
  repeating one staircase a pixel apart, two rows of AA along one edge, AA lined up with the next
  row's step, clusters lined up across a 1 px gap or along 45°. Vary a band's width along its length,
  end neighbouring runs at different places, let a band thin out before the outline turns. Fix it
  freely on rocks and tiles; on a small face accept a little. `PXL study` marks the pairs in red.
- **A line's end** tapers by lightening its last pixels toward what is round it (hair strands,
  whiskers, a crease that fades).
- **Light and shadow are two families.** The step across the terminator is bigger than any within
  them, and light bounced into a shadow is a duller, darker step, never as bright as the lit side.
  A flat face is one tone; a round form changes only along its curve, never darker all round its rim
  (pillow shading). A sprite the game will flip is lit from straight above (`light: [0, -1]`).
  Ramps can share their ends (one darkest under all, one lightest over all:
  `ramps("kGgY", "kRrY")`): the palette mixes like paint.
- **Something on one side only** (a shine, a shadow side) of a mirrored sprite: mirror a `_part`,
  stamp it, then draw the one-sided detail over it.

## 8. The same character, someone else

To turn a character into another person (another people, age or job), keep the head, face and
proportions that already work and change what makes the person: hair (color, cut, length), skin,
clothes and what they carry or wear. Use real details of the people you mean, not costume
shorthand: for an Indigenous Brazilian girl, long straight black hair with a straight fringe, red
urucum dots and black jenipapo bands painted on the skin, a bead necklace, a woven top and a
fiber skirt, bare feet; no feather headdress. Keep the original as its own file.

A crowd on one skeleton (a figure in 3D, §3): dress each person rather than recolor one. The painter
takes an outfit (`dress(outfit)`, `rig3d()`'s parts, `lib/characters/traveler.px.js`), what is swept
round the body and its ramps: trousers down to a cuff (rolled to the shin over bare feet, or into
boots); drapes hung from a height (a cloak behind, a coat open at the front with buttons down its
edges, a long skirt from the waist; `push: px` the legs push it, the cloth kept that far over the thighs and shins, so a
knee swung ahead carries the hem with it and the feet come out from under it, never through it: `lib/characters/hero32.px.js`'s
ROBE32); the shirt's body by height and angle (stripes 2 px, a vest open
over a shirt, a laced bodice; swept along the spine, so it bows with the figure; `spine: false`
round an upright); drapes over it (an apron from the chest to the knees); sleeves rolled
to skin at the forearm; `creases: true`, a pair only where a joint bends (the traveler's: past 60
degrees at the knee the hollow behind it darkest and the kneecap lightest, past 45 at the elbow; a
straight limb or the idle's breath none), `{ deep, lit }` two keys of your own to see where they land.
Recolors (`base` + `swap`) of those outfits make the rest of the crowd: nine
people from five heads and five outfits read as nine at a glance (`lib/characters/crew.px.js`); nine
recolors of one cloaked traveler read as one man nine times.

Carrying, on a chibi's 6.6 px arms (the crew's dockhand, chosen from blocks): a crate held low in
front, against the belly at the waist, the arms down along the body with the forearms bent forward, a
hand at each side of its lower half, leaning back 3 degrees, the stride 0.7 of the walk's (and the
pace with it, or the feet slide). Held up under the chin with the arms forward at shoulder height it
read as a sleepwalker; on a shoulder, beside an 11 px head, half of it covered the face; over the head
it is out of the hands' reach. Paint what is carried into the figure's own depth (the outfit's
`prop`), so the hands hold its sides and the outline runs round both. A tool in both hands: the
pose's `grip: { from, to, at }` puts the hands on its line (the miko's broom,
`lib/characters/miko.px.js`), and `j.rod(a, b, key)` in a `draw` hook draws a handle in the
figure's own depth, in the blocks and painted.

## 9. Small animals

Animals at scene scale (a jaguar 25 px long, a monkey 12 px tall) read best as grid strings, one
decision per pixel, with `outline` around them. Motion that bends what's drawn without redrawing
it is a `warp((x, y) => [dx, dy], where?)`: whole-pixel offsets, each pixel taking the color the
offset points back to, so nothing tears open and no color is made up.

- **Lying along a slope** (a jaguar on a sloping branch): draw it lying flat, then shear it with
  `warp((x) => [0, Math.max(0, Math.floor((x - x0) / 3))])`, each column down a step every 3 from
  the neck on. Legs and tail
  stay vertical, so they still hang. Use `floor` with a fixed step: `Math.round(x * 0.3)` gives
  runs of 2, 3 and 4 pixels and the back comes out lumpy. Keep the grid's back one straight row
  (no hump at the shoulders or hips) and let the shear do the slope; round the rump off into the
  tail with steps that get shorter. Put each leg inside one step of the shear, or it splits in two.
- **Swinging from a hand** (a monkey on a branch): shift the whole body by `dx` per frame
  (`[0, 1, 0, -1]`) and bend only the arm toward the hand, each arm row moving
  `Math.round(dx * y / armLength)`. Shifting every row by its own amount tears the head.
- **Breathing:** move every row above the knees down 1 px on the out-breath,
  `(c) => { if (c.frame % 2) c.warp((x, y) => y <= knee && [0, 1]) }`, and let the row the shift
  lands on be a plain one, so hems and fringes keep their shape.
- **Long hair on a small character:** it hangs *behind* the body, on the back: a part of its own in
  a layer under the head, body and arms, from the top of the head to the waist, cut straight at the
  bottom. Only what's past the back shows, and the arm on that side is drawn in front of it. It swings
  like a pendulum hung from the top of the head: `warp` that layer so each row moves sideways in
  proportion to how far it is below the crown (the hem a pixel each way, once a stride). The walking
  and standing girl in `examples/tropical/girl.px.js` are built from the same parts. What read
  wrong on the way: stretching the ends only when the body rose (a twitch), ends bouncing up and down
  (stepping, not swinging), a `chain()` of discs (it turned the hair's drawn silhouette into a point),
  and a lock hanging beside the body instead of behind it.
- **Long flowing hair, tails, scarves:** a `chain()` fixed behind the head (or at the root of the
  tail) and given the character's travel (`move`): it trails behind, sways and settles, and the loop
  closes by itself. Follow the way Celeste does (`follow: 1.5`, a small `step`: no bounce), draw it
  as shrinking discs in a layer *under* the body so the body covers its root, and keep the travel
  small for a walk, or it streams back as if into wind. What failed first:
  stretching the hair a pixel only when the body rose read as a twitch (the ends must lag both ways),
  and four drawn hair poses swapped per frame still read as stepping, not swinging.

- **Four legs walking** (Saint11): two biped cycles out of step, each hind foot landing before the
  fore on its side (back right, front right, back left, front left), a foot down every 2 frames of
  8; the head trails the front pair by a frame. Each leg goes contact, drag (back along the ground),
  rise, forward: the front elbow moves fast on contact and release and the paw snaps forward, the
  back thigh moves steadily and the paw lags. Frame counts for wings and other cycles: §12.

## 10. Animating with parts

### Limbs drawn per pose: walks and idles

How a previous studio pipeline (Smack Studio rigs, Warp pin meshes, mocap guides) got to animation
its curator accepted, after rejecting most of what it tried first:

- **Rejected:** a limb cut out and bent or rotated (it reads as a paper doll), cutouts leaving
  trails, a flat part rotated in a 3/4 or iso view, fake thickness, interpolating between two
  drawings. Rotating a 32 px limb by any angle that isn't a quarter turn breaks its pixel clusters.
- **Accepted:** a stable body plus each moving limb **drawn whole, once per pose**, attached at a
  socket and moved by whole pixels only. In-betweens are more drawn poses, not blends.

In pxl:

```js
sprite("body", { pivot: [15, 26], sockets: { shoulder: [12, 14] } }, BODY)
for (let i = 0; i < 8; i++) sprite(`arm_${i}`, { pivot: [1, 1] }, ARM[i])     // one drawing per pose
anim("walk", { w: 32, h: 40, frames: 8, fps: 8, outline: "k" },
  layer("parts", { sort: "z" }, (c) => {
    c.stamp("body", 16, 30 + BOB[c.frame])
    c.stamp(`arm_${c.frame}`, 0, 0, { at: "body.shoulder", z: ARM_Z[c.frame] })   // in front or behind
  }))
```

- **A 2-frame idle** works when its down frame is a squash: the knees bend and the arms open, so the
  body widens as much as it drops (a plain one-pixel bob doesn't; see the next point), or when it is
  slow: 800 ms a drawing carries a plain bob on a small sprite (SLYNYRD). More frames go to overlap
  in the same cycle (the head leads, then the arms, then the hair), not to a longer one. Under about
  24 px wide a pixel is 5% of the body and a breath reads as a spasm: move one axis only, or give it a
  rare idle action instead (a look round, a stretch).
- **Walk and run key poses** (Saint11): a walk goes contact, down (lowest, just after contact, the
  arms widest), passing, up (highest); 6 frames at low resolution, 12 for fluid; the arms swing
  against the legs and the planted foot moves back every frame. A game's walk keeps to 8 frames or
  fewer (final boss blues: 4 keys at 200 ms, or 8 at 100–150; SLYNYRD's 8 at 140 ms, its passing
  frame the highest: the head 0, 0, +2, +1 px from contact), and its bob is a triangle (1 px a step),
  never a sine. A run step is 4 poses: airborne (highest), fall, contact on a straight front leg,
  recover (lowest); a game's run, 3 (§12). Top-down, a front or back walk
  is half the cycle and the same half flipped (`flip: "x"`), redrawing only what isn't symmetric,
  with less bob walking up. In-betweens halve each frame's time, so the cycle keeps its length.
  `gait(t, { heading })` gives a walk's numbers by the view, overridable, and its `pace`: a figure
  moved that fast (`route()`'s pace by direction) keeps the planted foot still (`PXL help gait`).
- **Animate a dummy first** (SLYNYRD, final boss blues): the figure in flat parts, each in its own
  color (the head, the torso, the near limbs light, the far ones dark), through every move; then
  paint the costume over it frame by frame. One leg first (4 keys, then 8 frames), the other the same
  cycle half a cycle later; then re-time the bob (once per step, not per cycle); the arms last, the
  idle arm in both passing frames, the elbow bent only on the forward swing. Gear on a layer of its
  own (it stays in one hand). To move while shooting, split the legs from the torso and place the
  torso's shooting drawings over every leg frame (3 over an 8-frame run: 24 torsos).
- **Register the whole figure by one point**, the pelvis: move the entire frame so it lands on the
  same x every frame, with one constant y offset per cycle for the bob. Never centre frames on
  their bounding box (an arm reaching out moves it), and never pin head and feet separately (the
  torso goes soft). `register: "m"` on the anim does it: a marker pixel on the pelvis in each
  frame, in a `ref: true` layer, and every frame moves sideways to put it on one x.
- **Review the whole cycle**, not the key frames: `_preview/<name>_onion.png` (from `PXL build`),
  the half-cycle pairs (frame i next to i + n/2: `PXL shot file walk --frames 0,4` and `1,5`...), and
  the seam (last → 0 → 1: `--frames 7,0,1`). Fixing a limb only on the contact
  frame leaves the wrong leg moving in the in-betweens. Draw left and right limbs in distinct guide
  colors while working so their identity can't swap. Check that shoulders stay on the torso.

### Attacks, swings and jumps

- **A drawn part turned on its joint** (a big figure's in-betweens: a 110 px fighter's forearm
  between its guard and its reach): `stamp(part, x, y, { angle })` turns it round its pivot, so give
  the part its joint as its pivot (drawn in the frame's coords: `sprite("fore_p", { base: "fore",
  pivot: ELBOW0 })`) and stamp it where the joint is now. RotSprite adds no color and keeps a 1 px
  line thin, but breaks a small limb's clusters (the rejection above): turn parts of 40 px and up.
  Its line turns with it; for one drawn fresh, stamp the part unlined, turned, in a sprite that draws
  it (`inline`, `selout`, `floor`).
- **A swing moves the body, not only the weapon.** Before it the shoulders coil back against the hips;
  through it the hips turn and the shoulders after them (a whirl shows the back), the knees bend, the
  arm reaches its full length at the release and the free arm tucks in; after it the body follows the
  weight down; a coat and hair come a frame late (`follow()` of the turn's speed), and the head leads
  a turn. A blade's edge faces the
  way the cut goes, every frame of it (a backswing keeps it on its target; edge up or the flat
  leading, an axe reads as a club). An axe's edge is the long curve at the end of the bit, from its
  top corner (the toe) down to the heel, running along the haft, never across its top; the poll is on
  the other side. Held, show the blade's side; in a level whirl it turns edge on, as it would. An arm
  that swings an axe round a body that stays in profile reads as a puppet. Posed as a figure in 3D
  and turned about its upright, the views come by themselves (`examples/rig/warden.px.js` on
  `rig3d()`: the hips' yaw, the shoulders' twist against them, a coat swept round that flares with
  the turn, the axe its own field and its smear behind the body where its path ran; the head modeled,
  drawn once per view and its faces painted, picked by the turn).
- **Timing an action** (Saint11): anticipation, strike, overshoot, recovery. The anticipation coils
  the other way, its first frame held longest; the strike is 1–2 frames, the first already at full
  reach with its smear; the overshoot passes the end pose; the recovery is the longest phase and
  takes another arc. A player's light attack (a jab, a platformer's quick slash) drops the
  anticipation (it reads as input lag): about 3 frames out and 4 back, the last passing idle by a
  pixel. A heavy one keeps a single wind-up frame, held longer the heavier the weapon (SLYNYRD's
  sword 100 ms, spear 200, hammer 250), while its smears stay 50 ms each: the weight is in the holds
  before and after, not in the swing. A smear goes only on frames that move toward the strike: never
  on the wind-up (unless it already moves that way, as a kick's load does) or the recovery. Measured
  frame counts: §12.
- **Unarmed & close-quarters strikes on `rig3d`** (learned calibrating KOF/Capcom normals in
  `lib/characters/kit.px.js`'s 12 unarmed moves: `jab`, `punch`, `hook`, `uppercut`, `onetwo`,
  `lowkick`, `frontkick`, `highkick`, `roundhouse`, `elbow`, `knee`, `headbutt`): coil *down and in*
  on anticipation (dropping the center of gravity via `down` and coiling `twist`/`turn` while keeping
  the standing foot planted — never translating `shift` backward on frame 0→1, which reads as a
  recoil flinch; verify with `pxl describe`'s `FRAMES` `cx`/`Δcx` table). For kicks and knees worn
  with robes or skirts, part the hem with a clean V-slit (`drape()`'s `slit`) so the kicking leg reads
  sharply instead of pushing an indistinct lump. Draw sweeping motion ribbons via `j.rod(..., { behind })`
  on the trailing half and `{ over: true }` only when the leading arc is on the camera-facing side of
  the torso (falling back to `{ behind: true }` in `n`/`nw`/`ne` views so the character's back
  occludes front-body swings). When comparing mixed-duration attack GIFs side by side, pass
  `pxl shot --gif --hold` so shorter moves rest on their guard frame instead of restarting mid-loop.
- **Squash and stretch keep the area:** 2 px flatter is about 2 px wider, and stiff parts don't
  deform. Squash in the anticipation (against the coming move) and hardest on contact, stretch on
  the fastest frames (the takeoff). A jump's takeoff frame carries most of the rise and the steps
  about halve to the top, which holds 1–3 frames; the fall speeds up to the ground. Redraw those
  frames (or `warp` them), never scale them.

### Subpixel: less than a pixel of motion

- **Subpixel: less than a pixel of motion** (after ApplefatGOV's How-to-subpixel and 2D Will Never
  Die's: "animate the anti-aliasing"). An idle doesn't need the whole body to drop a pixel (the
  tutorial's is a fighting stance in its beat, a boxer finding his rhythm, about a second a sway; a
  breath is slower, three or four seconds a cycle): that single-pixel bob crushes the legs and jolts
  the face. Keep the feet planted and move each part half a pixel at a time, the parts by turns (the
  head, then the shoulders and sleeves, the hem last), so a six-frame idle carries one pixel of real
  travel.
  - **How a half step looks.** The part stays where it comes from and pushes into its own outline: the
    outline ahead lightens to the part's ramp step between it and the fill, the fill behind the
    outline it leaves darkens the same, and the silhouette doesn't move (Metal Slug's sprites do
    this). The tones come from the part's own ramp toward its outline, never from a background: a
    sprite crosses many backgrounds. One tone per edge is the norm; finer steps need more of the ramp.
  - **Two ways without new colors.** The smear: on the in-between frame the part fills both its old
    and its new place in its own color, a pixel wider for a frame. The stagger: one color boundary
    moves per frame, so a part of N colors takes N+1 frames per pixel of travel.
  - **Move the light, not the shape.** Inside a form, a breath can be the shading's edge moving: a
    `shade`/`light` region whose center moves by a fraction of a pixel flips edge pixels one at a time
    while the outline stays.
  - **When.** Hair, cloth, idles and breaths, a quiet scene, mid-size sprites (40 to 100 px) with
    enough colors. Not on icons or emotes (noise), in a busy scene, or high contrast against black (it
    flickers): look at it at game scale. Keep eyes and faces crisp, moved by whole pixels.
  - **In pxl:** stamp each part with `{ sub: [dx, dy] }` at its place of the frame, `[dx, dy]` the way
    it goes (or draw it in `c.subpixel(dx, dy, () => ..., [dx, dy])`); give each ramp its steps toward
    the ink (`examples/subpixel.px.js`). `pxl study` tells it in a clip ("Subpixel: ..."), with the tones it
    takes.

### Motion references: mocap, a video

- Motion references (mocap, a video, a CC0 walk cycle) are guides for timing and arcs, drawn in
  a `ref: true` layer under the pose; they are not the authority on the body's proportions.
  `examples/motion/` has CC0 walk and run cycles in 8 directions: `motion("walk.json", { dir })`
  gives each frame's joints, which foot is down and which limb is nearer, and
  `examples/tropical/girl.px.js` turns them into a 32 px chibi's walk. At that size, scale the
  stride down (her feet move a pixel or two, not the guide's length), show a step forward as the
  foot lower on screen as much as to the side, keep the legs from crossing, and let the body rise
  a pixel in the passing frames. Review it as pairs, frames 0–3 above 4–7.

### A hand on something that moves

- **A hand on something that moves** (a wheel that turns, a lever): at 30–60 px a hand is a puppet,
  a few joints in the hand's own frame read off a photo of the grip, set every frame by a transform
  (where, which way, how big) that lays the line the grip takes across the hand on the line the
  thing takes on screen, each part painted between its joints (`capsule`, a plate for the back). To
  take it somewhere else (off the wheel to the gear lever and back), ease the transform's place and
  angle, not each point (that shrinks the hand on the way), and draw the forearm from its elbow to
  wherever the wrist is now; turn the hand on the way so its wrist points at the elbow, or the arm
  leaves the picture before the hand does (`examples/perspective/race.px.js`: `handOn`, `reachAt`).

## 11. Big pieces: rig first

(Saint11's modular boss: a joint in another material, a ring or a band, hides the seam where two
parts meet; a chain's far joints come a frame later each, which reads as weight: tails, undead limbs.)


A figure or prop past ~48 px is too much to draw in one go: the proportions drift, a limb lands on
the wrong side, and fixing one thing breaks another. One that turns about its upright (a whirl, a
spin, a walk in 8 directions) is a figure in 3D (`rig3d()`, §3). One seen from a side or two, built
from drawn parts, is a rig, in stages:

1. **Skeleton.** `figure(h, heads)` gives a standing figure's landmark rows (chin, shoulders,
   chest, waist, crotch, knees, ankles, sole) and its shoulder width. Lay the slots out from them:
   a joint (`at`), a box (`size`: the part's size, its outline included), the point of the part on
   the joint (`pivot`, default its top middle), and the body side (`side: "l"` its left, `"r"` its
   right; none for the middle).
2. **Blocking.** `rig(name, { ..., parts: false })` draws a stand-in box per slot, labelled with the
   slot's first letters: its right green, its left magenta, the middle gray, the far side darker.
   Judge the layout and the proportions here. `PXL describe <file> <rig>` lists the slots back to
   front with their boxes and sides.
3. **Parts.** Draw each part on its own as an ordinary sprite (or anim) named `<rig>_<slot>`, at its
   slot's size. Each is small enough to get right, and drops into its slot as soon as it exists;
   the RIG section says which are drawn, which are missing, and which are the wrong size.
4. **Retouch.** Items after the rig's options go in a layer over the assembled parts: what spans
   more than one part or only reads once they're together (a plume over the helmet, a strap).

**Near and far.** `facing` decides which side is near: facing right, a body's right side is toward
us (its front × its top points at us); facing left, its left. The rig draws the far side's parts
behind the middle (-100) and the near side's in front (+100); `z` adds to that and is the body's own
layering, the same for both sides (both legs under the tabard: `z: -50`), so a rig turned around
reorders correctly. Don't flip a finished figure to turn it: a mirror moves its sword to the other
hand (`PXL describe` says "mirrored"). Give the rig `turn: "<name>_l"`: the same rig facing the
other way, the joints mirrored, each slot's part flipped unless you draw `<name>_l_<slot>` (a near
limb seen from its own side), the retouch mirrored, and both side by side in `<name>_turnaround`.
A flipped part carries its light to the other side, so draw each part as a flat shape and light it
after it is turned: `plate({ light, reach, glint }, ...)` or `relight(null, { light, reach, glint })`.
A game sprite is the other case: the engine flips it to face left, whatever you draw. Light it from
straight above, a touch toward the viewer (`light: [0, -1]` in `relight`, `plate`, `capsule`; the
default `[-0.5, -1]` is from the upper left), so the flip keeps the lit side (So You Want To Be A
Pixel Artist, final boss blues; SLYNYRD mirrors his tiles only under a light from above), and keep
one-sided gear and lettering off it, or accept the swap. `pxl study` reads such a sprite as lit from
straight above, not as pillow shading.
A `twin` does it for you (`part()` in the example makes each part and its twin);
thin parts (a 2 px blade) want `reach: 1`, or each pixel sees open space on both sides. `far: 1`
(a slot's own `far` for one part) darkens the far side by depth, not by side: turned, the other leg
darkens. In a side view a limb's drawing belongs to its depth more than to its side (the near arm
drawn whole, the far one mostly hidden), so a turned rig may need its new near limbs drawn.

**What is checked, and what isn't.** `facing` is a label you write; pxl follows it exactly through
flips and turns. What reads the pixels:
- lettering is tracked from `text()` itself: a mirrored sign is always caught;
- a part's `front` socket, put on the pixel that is its front (the visor, the toe, the fist, the
  blade's tip), has to sit on the drawing, on the half its `facing` names: it is called out when it
  is behind both the drawing's center of mass and the middle of what lies within 4 px of it (a
  trumpet held out in front pulls the mass past a face; a leg reaching back has its mass ahead of its
  toe; neither is wrong). A drawing that faces the other way than its label is caught, as long as the
  marker is on the right pixel. A sword swung back has no front of the knight's: give it no marker;
- the lit side, read off each part's rim as steps along its ramps, against the rig's or the scene's
  `light`. It only claims a side when the rim shows it clearly and was seen on both sides (6 rim
  pixels facing each way at least: an 8 px frog drawn a pixel off its middle gives a side from that
  pixel), and stays quiet on readings lit from below. A long thin shape (a blade, a pole) shows only two faces, so it says which one is lit and
  whether that one looks toward the light: a blade lying up and to the right is lit on its upper face,
  up and to the left, under a light from the top right, and that is right. Tried on art it wasn't tuned on (forest, cemetery, island: 30 objects),
  it agreed or stayed quiet, caught a flipped tombstone lit from the wrong side, and was wrong once,
  on a building whose outline is mostly trims: look before trusting a warning;
- in a rig, a part labelled another way than the rig (a head facing left on a body facing right).

**Moving it: a pose is a rig.** A rig has no frames, but it doesn't need them: give each pose a
rig of its own and let an anim pick one per frame. What moves is best drawn from the pose's joints
rather than by hand: an arm from the shoulder to where the pose puts the hand (two bones: the elbow
comes out of the lengths, bent down and back), a sword at any angle from the hand, a leg from the hip
to its foot flat on the ground (the knee bent forward, the body lowered when the feet are apart).
Drawn plate by plate and relit like the hand-drawn parts, they look like them, and the rig still
orders, darkens and checks them. The rest are the drawn parts, moved with the body. A pose's slots
name their parts (`part: "knight_head"`: every pose shares them), so turn it with a prefix map,
`turn: { name: "knight_l_pose3", parts: ["knight_", "knight_l_"] }`: the turned rig looks each part
up as `knight_l_<part>`, else flips the original. Then the timing is a list: `[frames, pose, how far
forward]` (`unroll(RUNS)`: a value a frame), or poses keyed in time and eased between, each key
saying only what changes (`tween(KEYS)`: `examples/rig/warden.px.js`), and anything else on the
same clock (sparks where the blades meet, dust at the feet, a marshal's signal) is computed from it. The two can differ where the fight isn't a mirror: a cut
taken on the shield is one knight's cut and the other's block. A shield raised is the shield arm by
the same two bones and the shield drawn turned with its forearm, so its straps still run along it.
Look at each pose for what it says, not only whether it works: a fist at the hip and a level blade
pointing back is a sword going into its scabbard, whatever it was meant to be (a guard low behind
wants the arm and the blade in one line, the point toward the ground). Likewise a blow that lands with
the arm and the blade in one line reads as a thrust: a slash lands with the wrist broken over, the arm
still up and forward and the blade gone past it, down. On the frame it lands, a smear (the crescent
the blade's outer part swept, thin at its tail, its last 100 degrees at most, the way round it went)
says where it came from (`arc()` round the hand; a blade on a path of its own, `trail()` of its edge). `lib/characters/knight.px.js`
(stages 4 and 5): twenty-two moves; two exchanges blade to blade, a cut from above taken on the shield
each way, a clash that throws both back, a salute and the walk back to the marks.

For the labels themselves, `PXL blind <file> <rig>` writes the parts unnamed and shuffled for a
reader who doesn't know the labels, and `--check answers.json` compares. A reader that is another
Claude may share your blind spots (left/right is exactly where they hide): prefer a different model,
or ask the user, and look at a few yourself. The reader checks which way a part faces in the picture,
not which of the body's arms it is: that is the slot's `side`, and the rig's near/far follows from it.

**Build a part from plates.** Drawn as one shape and lit once, a part reads as a tube. Build it the
way the thing is made (a pauldron and its lames, rerebrace, couter, vambrace, gauntlet; cuisse,
poleyn, greave, sabaton; cloth in panels), each plate flat in a mid tone in a `plate()` of its own,
lit there (`plate({ light, reach }, ...)`): each plate's own edges take the rim light and the shade,
and the plates read as lying over one another. Seams, rivets, slits and trims go on after, unlit.
Light steel harder than cloth (`strength` 1.3: its corners facing the light flash), outline with
`selout` (each line a darker shade of what it touches), and draw a thin diagonal (a blade) in lines,
not as a lit plate, which steps into a chain. For a turned rig, give the part a `twin`
(`twin: "knight_l_arm"`) rather than flipping the finished image: the twin's items are drawn mirrored
before they're lit, so the light stays put. What a mirror doesn't decide by itself (which edge of a
blade is lit, drawn by hand) reads `c.mirrored` in a function (`part()` in the example).

**Parts with two sides.** A flip shows the same face mirrored; a shield, a book, a badge has another
face behind. Give the slot `faces: { outer, inner }` (each drawn): the rig shows the face turned to us.
A shield at rest faces out from the body's side: on the near side we see its face (the cross), on the
far side its inside (the straps); turned to face us, it is seen side on (`edge`). It hangs from the
hand (`on: "arm_l.hand"`), sits outside the arm (`out`: over the arm near, under it far), and its
straps run along the forearm (`parallel`): forearm level (on guard), the shield stands up; forearm
hanging, it lies down; in between, it leans with it.

`lib/characters/knight.px.js`: a 72 px knight in five stages (`knight_blocking`, `knight_parts`,
`knight`, the poses, a bout), the same knight turned left; `examples/rig/knight.px.js` shows both next to a
flipped copy in a scene with a world scale, which `PXL describe` reads out.

## 12. Timing in numbers

Measured frame by frame on Saint11's animated tutorial cards (frames of 60–120 ms; 80 ms is
12.5 fps), and on the moves of game sprites in SLYNYRD's Pixelblog, final boss blues and Capcom's
fighters (as taken apart in "So You Want To Be A Pixel Artist?"). Where they differ, both are here:
Saint11's cards move slower, drawn to be watched; a game's moves answer a button. Block an action as a flat silhouette at its final timing in a `ref: true` layer before
drawing it (keys held 200 ms, in-betweens 100, the idle 300), and check every highlight cluster in
a guide color: it keeps its size every frame, bending, never popping.

| Action | Frames |
|---|---|
| Player attack, light | no anticipation; the strike at full reach with its smear on frame 1; 2 frames at reach while the smear shrinks to a hook at the tip (the blade overshooting); 4 back, the last past idle by a pixel; the idle before it 300 ms |
| Melee with weight (SLYNYRD, top-down, 8 directions) | wind-up 1 → 3 smears of 50 ms (an angular crescent, a narrower one, a thin hook) → follow-through 1 px further into the target, no smear → recover 1. Sword 100, 50, 50, 50, 100, 50 ms; spear 200, …, 150, 50; hammer 250, …, 300, 100, with a rebound frame and the whole picture 1 px down-right on the impact frame. An angular smear reads heavier than a curved one |
| Punch and kick (SLYNYRD, side view) | jab: smear 50, hit 100, then 50, 50, 50 back; cross or round kick: load 50, pull 50, smear 50, hit 100, follow-through 100, recover 50, overshoot 50 (idle frame 1 a pixel back). The smear frame is already the strike pose: the limb stretched plus 2–3 thin streaks in its own darker tone; the hit is that pose without them, leaning 1 px more. Sparks 2 frames on a jab, 3 on a cross |
| Fighting-game normal (Capcom) | stance 200–300 ms; 1–3 startup drawings at 40–60, the last the shortest (30–40) so the path reads straight; contact 40 for a jab, 80–260 for a heavy; one follow-through frame where only cloth, hair and hands move; back through the startup drawings in reverse only when the limb returns along its path (a kick; a straight punch reversed reads as an elbow drawn back). The body and legs shift even on a jab |
| Slash (an enemy's, top-down) | wind-up 2–3 (the first held longest, ~240 ms); slash 3: the biggest smear, a smaller one, none (held 1.5×); recovery on another arc, about 3× the wind-up |
| Casting a spell (the traveler, `cast` in `lib/characters/traveler.px.js`) | 13 frames of 100 ms: wind-up 2 (the near hand back 4 px and up to the shoulder), held 3 while the energy gathers there, the thrust 1 (the hand 6 px ahead at shoulder height, the foot across from it a step of 3 px forward, the body leaning 7° in) held 1, back 4, rest 2; the near hand a socket that moves with the pose (`c.setSocket`), where the spell starts. Seen on a diagonal the thrust comes toward us and reads short: cast in profile |
| Hit taken | the head jumps the whole way in 1 frame, over half comes back the next, the rest eases over 3; the face takes ~10 more; the target stretches on the hit frame and squashes the next |
| Freeze before an impact | 1–2 frames, drawn: a white silhouette over a dark band; then the contact flash, a burst bigger than the thing, sparks 2–3 |
| Death | impact 1 → thrown back, a spark breaking over 3 → 1–2 trying to recover → the knees give → down, head and arms lagging → 1 frame a pixel below rest → an arm bounces → rest |
| Small enemy dies | stretched taller 1 → shrinking 2 → white 1 → burst 3–4 |
| Jump | squash growing over 2–3; takeoff 1 stretched frame carrying most of the rise, then the steps about halving (12, 5, 3, 0.5 px); apex held 1–3; the fall speeding up (1, 3, 7, 10), stretched at most just before contact; the landing squash the biggest of all (55–65% of the height, 1 frame); the recovery is the squash backwards. A player's jump starts on the stretch. A game's simplest (SLYNYRD's run 'n gun): no anticipation, one up pose and one down, rising 6, 5, 3, 2, 1 px, the apex held 2 frames, falling 2, 3, 4, 5, 6 at 60 ms; the landing is the crouch pose with the head 1 px low, 1 frame. A cartoon ball or slime squashes further, to a third of its height (only 1.36× wider), and flattens at the top of the bounce too |
| Dash | squash 3 (area kept) → 3 travel frames longer than the body, dust left at the takeoff → brake low and squashed (15, 3, 1, 0 px), dust kicked forward → 3 to stand, the last held double |
| Wall slide and kick | contact squashed against the wall, the arm up it; the slide 1 px a step, a speck rising; the kick with no anticipation, out at full extension on frame 1, a crescent of dust at the wall breaking into specks over 3–4 |
| Roll | hands down 1 → 4 drawings of a quarter turn each (redrawn, not rotated) → overshoot 1 → recover 1 |
| Whirl | crouch 1; the wind arcs at full size 4 frames on a ring round the body (front bright, back grey), breaking up over ~10 more while the pose holds: an effect outlives its pose |

**Easing** (one marker at 80 ms): linear is the same step every frame (it reads as a robot); slow
in and out goes 1 1 1 5 6, one smear frame across the gap, 8 5 2 2 1; back in and out moves back a
little first, then one smear frame, overshoots 4 then 2 and settles. The fastest in-between is a
smear spanning the gap from the last drawing to the next (on a body, the whole figure blurred, not
only the weapon); cutting frames, a fast move's in-betweens become one smear frame and one squash
frame: it lands sooner and hits harder.

| Cycle | Frames |
|---|---|
| Idle | one cycle of ~600 ms: 2 drawings at 300 ms (down 1 px and 2 px wider); 3 at 200 (the extra one slows the fall); 6 at 100 (the extra ones for overlap: the head leads, the arms, then the hair). A slime's face follows its body 200 ms late. Slower and calmer (SLYNYRD): 2 drawings at 800 ms (a plain 1 px bob, for a small sprite), 4 at 400, 6 at 200 (1.2 s, the arms and weapon moving), 8 at 200 (1.6 s); top-down, 6 at 200, 200, 400, 200, 200, 400 (the head down 0, 1, 2 px, the extremes held double) |
| Fighting stance (80–110 px) | 4 drawings there and back in 6 frames (`dir: "pingpong"`), the upper body 2 px then 1 into each extreme, the feet planted, the extremes held twice the passes (200/100 ms); or 8 frames, 4 at 100 ms and 4 at 50, so it falls fast and turns slowly. The amplitude grows outward (the torso 1 px a step, the elbows 2, the fists 2–4), the head held level at the turns, the fists a frame behind the torso on the drop; the knees cause it (out 1 px a step, the heels lifting at the top). Fast in, slow out reads winded; the reverse, calm |
| Walk | 12 at 100 ms; at 6, keep contact, lowest and passing for each leg at 200 ms each, so it stays 1.2 s; the lowest 2 frames after contact. A game's (8 at most): SLYNYRD's 8 at 140 ms (1.12 s), contact, down, passing, swing per leg, the head 0, 0, +2, +1 px; 6 drops the swings (~190 ms each), 4 keeps contact and passing (280). final boss blues: 4 keys at 200 ms or 8 at 100–150 (0.8–1.2 s), the head 0, 1, 2, 1 px a step, lowest at contact; step, idle, step, idle at 200 is jerky above about 16 px |
| Run | a game's: 6 drawings at 100–120 ms (a 0.6–0.72 s stride, every one measured: Capcom's, SLYNYRD's), 3 per step: passing (lowest, legs gathered), push-off (highest, ~12% of the height up), contact; frames 4–6 are 1–3 with the near and far limbs swapped, not flipped (draw 3, copy, swap, touch up). 8 at 80 adds a recoil per step (0.64 s); 4 at 160 drops the highs; a small fast hero 6 at 50 (0.3 s); a bulky one 8, with more recoil; the widest strides can hold 1.5×. Saint11's cards run slower, a run to watch: 8 at 160 ms or 16 at 80 (1.28 s). Dust at contact 2–3 frames |
| Top-down walk | 6 poses at 200 ms, the second half the first flipped; the head drops 0, 1, 2 px seen from the front (popping back at the flip), 0, 1, 1 from behind, 0, 2, 1 from the side; the arm on the forward leg's side swings back |
| Top-down walk and run from one set (SLYNYRD) | 5 drawings a direction: the run A B C B A D E D at 70 ms (0.56 s), the walk A B A D at 210 ms (0.84 s), the run without its full strides; or a run of 6 at 100 ms, the head down 1, down 1, up 2 a stride |
| Top-down run | 2 drawings and their flips at 100 ms; the legs held 3 frames airborne and 2 at the lowest while hair and clothes keep moving (the legs' drawing picked by a slower count than `c.frame`, the hair by `c.frame`; `frame({ hold })` would hold everything) |
| Four legs | 8 at 100 ms, a foot down every 2 (back right, front right, back left, front left); the hips and the shoulders each bob 1 px twice a stride, the shoulders a frame ahead; front and back legs take equal strides, or the body concertinas |
| Wings, hovering | 7 at 80 ms: falling 1 px a frame for 3 (wings rising), the flap up 3 px then 1 (wings down, almost touching), 1 down; after ~10 flaps a glide that moves below a pixel (`sub`); an insect's 3-frame loop doubles its wings as a blur. Flapping along (SLYNYRD's bird): 8 at 80 ms, wings up, an in-between, a smear on the downstroke, wings down, then 4 for the upstroke folded at a marked wrist; the body bobs ~3 px |
| Ghost float | 0, 1, 2, 2, 1, 0 px over 6 frames (a sine with its ends held); a hologram doesn't bob: it flickers between two brightnesses on alternate frames, a scan band running over it now and then |
| Item idles (16 px, 80 ms a frame) | one idle per kind of item: currency spins, power-ups bob, what floats bobs and what lies on the ground bounces. A coin's spin 6 frames, its width 16, 14, 8, 2, 8, 14 (bigger steps near edge-on); a bob 8 frames over 6 px, steps 1, 2, 2, 1 each way; a bounce 12: squashed 18×12, a stretched takeoff, up 1, 4, 2, 1 to 8 px, down 1, 2, 2, 3, the biggest squash on landing, a 2 px rebound hop. A heart pulses in 2 drawings, a gem turns in 4, at 100 ms |
| Pickup | 6–7 frames: currency sparkles where it was (a dot, a plus, a star with rays, dots); a stat item puts its effect over the one who took it (an arrow rising from the feet, red to orange to pale, breaking up); one shared element (a radial flash) ties them together |
| Metal idle | the body a pixel on alternate frames, the rigid plates and the highlights on the frames between; reflections slide along a blade |
| Less than a pixel | move a part in two steps at most (more reads as bent); slide a line's kink along it to tilt it; a new line grows from its middle or fades in over 3–4 frames; a liquid's surface moves as a 1 px step travelling across it |

## 13. How games build and play their sprites

Read off sheets ripped from the games with `PXL study` (each figure's height in its ink, the colors
a sprite gets, its outline, whether a side is drawn or flipped) and from what the games' own data
say (Final Fantasy Tactics' SHP and SEQ files, Pokémon Mystery Dungeon's sprite sheets). Size a
figure and pick its build by the game whose look you're after.

| Game (platform) | Figure (ink) | Colors a sprite | Outline (of its edge) | The other side |
|---|---|---|---|---|
| A Link to the Past (SNES), The Minish Cap (GBA) | 22 px | 13 | black 16–59%, the rest by tones | flipped |
| Secret of Mana, Trials of Mana, Terranigma, Chrono Trigger (SNES) | 30–33 px | 12–16 | black 40–97% | flipped: down, up and one side drawn |
| Sword of Mana (GBA) | 30 px | 15 | black and selective, near half each | flipped |
| Pokémon Mystery Dungeon (GBA, DS) | 25 px | 7 | | all 8 directions drawn |
| CrossCode (PC) | 29 px | 13 | selective 46% (a dark shade of what it touches), black 9% | flipped |
| Final Fantasy Tactics (PS1) | 34–37 px, from parts | 10 | selective 42%, black 22% | flipped: front and back drawn |
| Final Fantasy Tactics Advance (GBA) | 29 px | 10 | | flipped |
| Tactics Ogre (PSP) | 25 px | 29 | black 53% | flipped |
| Octopath Traveler (Switch) | 33–34 px (a child 28) | 22–30 | black 79–84% | both kept in its atlas |
| Octopath Traveler 0, Champions of the Continent | 32–34 px | 30–44 | black 61–80% | flipped |
| Triangle Strategy | 37 px | 54 | black 85% | flipped; each frame with a normal map and a mask |

A 16-bit sprite keeps to a palette of 16, its sixteenth clear: 15 colors at most to a sprite (the
SNES and GBA rows). HD-2D's figures stand taller (32–38 px) and take more colors (22–54: ramps of
four to six tones, softer shading), the black outline kept: `lib/characters/traveler.px.js` (34 px, its
body a figure in 3D drawn every frame, its head modeled, drawn once per view and its face painted, §3).

How they play, and the same in pxl:

- **Frames from parts (FFT).** Its SHP lists each frame's pieces, four bytes a piece: where to cut it
  from the sheet (on an 8 px grid), its size (one of sixteen, 8x8 to 56x56), where to set it (x and y
  each -128 to 127 from the frame's origin) and whether it's flipped across or upside down; the list
  is drawn last to first, so the first piece ends on top. A weapon's or an effect's frame turns, in
  256ths of a turn. Its SEQ plays a move as pairs, a frame's number and how long it holds in 60ths of
  a second, with commands between (0xFF and a code: move the unit, turn it, loop) that the frames
  don't see; moves share frames. In pxl: each piece a `_part` sprite (`png` and `area` cut it from a
  sheet), each frame a `frame()` stamping the parts at its offsets with `flip` (or a `rig` with them
  in its slots), its hold as `ms` (60ths x 1000 / 60). `study` says "Parts" of such a sheet.
- **Directions.** The 16-bit games and the tactics games draw down, up and one side (the tactics
  games front and back, on a diagonal) and flip the other: `stamp(..., { flip: "x" })`, or `twin` for
  a sprite lit from one side. Pokémon Mystery Dungeon draws all eight, a row each (down, down-right,
  right, up-right, up, up-left, left, down-left); `rows: "tag"` lays a sheet out a move to a row the
  same way, and `directions()` turns one drawing into 8 or 16 where it can be turned. `study` says
  "Mirrors: none" where a side is flipped, "drawn both ways" where it isn't.
- **A game's frames for time.** Pokémon Mystery Dungeon counts durations in 60ths of a second (a walk
  8, 10, 8, 10: 133 and 167 ms): `ms` is that x 1000 / 60, or a scene clock of `fps: 60` counted in
  frames.
- **Points on the figure.** Pokémon Mystery Dungeon marks, on a sheet laid out like the frames, the
  head, both hands and the body's middle of every frame with a pixel each in its own color (black,
  green, red, blue), and on another where the shadow goes and how big (three nested sizes); an attack
  names the frames it rushes, hits and returns on. In pxl: `sockets` on each frame, an ellipse under
  the pivot for the shadow, and a hit effect cued on the hit frame. A fighter's hit and hurt boxes:
  `c.setBox("hurt", x, y, w, h)` per frame (from the pose's joints in a rig3d `draw` hook), the move's
  phase `c.setData({ phase: "active" })`; both reach the sheet's JSON with each frame.
- **Lit sprites (Triangle Strategy).** Every frame has a normal map and a mask (a silhouette) laid out
  like the art, and the game lights each sprite pixel by pixel in its 3D scene. In pxl: `bump("hybrid")`
  or `normals()` on each frame, `mesh()`'s `sun` and `lamps` to light it, and the `_n.png` atlas a
  build writes beside the art. `study` takes such maps out of a sheet and says "Normal maps".
- **Maps of few tiles.** A 16-bit map is 8x8 tiles used over and over: Secret of Mana's Potos, 832x832,
  is 534 distinct tiles (95% of its cells repeat one), a Chrono Trigger forest repeats 78%, The Minish
  Cap's town 69%; isometric tactics maps repeat less (Final Fantasy Tactics Advance's, about half).
  `study` counts a map's tiles; `tilemap` builds one the same way.

The sheets were read and measured, not copied; FFT's files as FFTPatcher's sprite editor
(ShishiSpriteEditor: its Frame, Tile and Sequence readers) and the FFHacktics wiki read them, Pokémon
Mystery Dungeon's as PMDCollab's SpriteCollab lays them out (AnimData.xml and its sheets, the rows
checked on Pikachu's walk).

## 14. Fighting-game sprites

Measured at 1× on sheets ripped from the games (SF2's Ken; SF Alpha 3's Chun-Li and Sagat; SF III 3rd
Strike's Ryu; KOF 2002's Goro; KOF XIII's Iori): the idle and a light punch. H is the head's height,
crown or hair to chin. A sheet has no timing: the counts are drawings, not game frames (the timing:
§12, "Fighting-game normal" and "Fighting stance").

| School | Height | Heads | Colors a frame | Outline | Idle | Light punch |
|---|---|---|---|---|---|---|
| SF2 | 89–93 px | 6.4 | 15 (3–6 a material) | black only on the darkest bits (belt, bands); elsewhere the material's darkest on the shadow side, none on the lit side | 4 drawings, the body rising 4 px | 2: chamber (also the way back), full reach |
| SFA3 | 86–122 px | 6.1–6.4 | 15, materials sharing tones | each material's darkest, never black, nearly closed; on a lit top a rim one step darker instead; a 1 px line in every crease | 3–6, rising 2–5 px | 3–4: chamber, reach, 1–2 back |
| 3S | 103–111 px | 6.3 | 37–40 (9–12 a material) | none continuous: the edge is the shadow tone, gone on the lit side; black only on hair and belt | 10, an 8 px breath | 6: half, reach 2, back 3 |
| KOF 2002 | 127 px | 7.9 (a big man, a small head) | 13 | the material's darkest, black on hair, belt and straps; broken on the skin's lit tops | 7, the body still: the head drifts 2 px, the hands flex | 3: chamber, a straight with the body 15 px lower, back |
| KOF XIII | 217–223 px | 5.4 | 47–49 | a near-black of the material's own, anti-aliased like every edge | 12, rising 6 px, the hair swaying ~10 | 2 found: chamber, straight |

The light: SF2 big flat lights cut by hard edges; SFA3 a lit strip along the contour and each muscle
an ordered lump (a light crescent on top); 3S broad lit planes, each ringed by a 1 px step, on a
painted, noisy surface; KOF 2002 clean 2–3 px bands and the cloth's folds as long 1–2 px white
streaks; XIII glossy hard wedges. No dither in any. None of the light punches has a smear: the active
frame is the drawing at full reach, 2.2–2.7 H past the idle's front (XIII's 1.4). At 100–110 px pick
3S (tone areas, many tones and drawings) or KOF 2002 (bands, a line by material, few tones and
drawings: the cheaper to draw by hand, and the nearer to flat blocks).

**The pose**, measured facing right, against the stance's height:

| | Idle | Light punch |
|---|---|---|
| Height | 5.4–6.3 heads (Goro 7.9) | 5.8–6.9 |
| Feet, rear heel to front toe | 0.57–0.98, mostly 0.6–0.7 | 0.59–1.32 (Ryu 0.75, Goro 0.78, Sagat 0.88) |
| Gap between the feet | 0.26–0.73 | 0.30–1.05 |
| Crotch above the soles | 0.38–0.45 | 0.39–0.43 |
| Weight, 0 over the rear foot, 1 the front | 0.33–0.59 | 0.47–0.67 |
| Line of action, rear heel to head, off the upright | 16–30° (~21) | 17–40° (Ryu 24, Sagat 33) |

The hips go most of the way to profile while the shoulders twist back toward us. The angles below
weren't measured on the sprites; they are the `rig3d` settings whose blocks matched the references'
stances. Facing right: `turn` -70 and `twist` 34, the chest ~54° open to us, `lean` 10; the 3D games
turn the rear foot out 30–90° from profile (median 60: `toes`, its knee over it). On the punch the twist reverses
to about -35 (the shoulders turned away, the chest closing), `lean` 20, the rear heel up (`heel`: the
foot turned on its ball). A first try narrower and more upright (feet 0.43, gap 0.11, line 13°, twist 18) read stiff.

**Pushed parts**, against H: the fist 0.6–0.75 (9×8 to 13×10 px), the foot 0.9–1.2, the waist
1.5–2.1, across the shoulders with the guard 2.9–3.9 (3S's 3.1 is mostly deltoid); each deltoid about
0.6 H across (the width that read right on the study's fighter, not a measure of the references).

**The moves**, read frame by frame with their ticks (60 a second): MUGEN conversions of KOF 2002 (Vanessa, May Lee,
Whip), KOF '98 (King, Athena, Mature), KOF XI (Leona) and the Alpha games (Cammy, Karin), their `.air` and `.cns`;
SF III 3rd Strike's frame-by-frame captures (Ibuki, Chun-Li, Elena, Makoto, Ryu); against each fighter's guard (H) and
standing height (S). Numbers only, never their pixels.

| | What the body does | Ticks |
|---|---|---|
| Walk | KOF's: step and join, the lead foot always ahead (Vanessa, May Lee, Whip, King); the upright dancers pass their legs (Mature, Leona, Cammy). The body as tall as the guard or taller: the pelvis up 0.04-0.12 S as the feet close, the knees 5-25° at contact, 0-20° on the standing leg (the lifted one 50-60°); none walks under its guard | 30-32 a cycle in 5-8 drawings (Vanessa 8 x 4; May Lee 7,5,4,7,7: the extremes held, the in-betweens quick); 2.6-3.3 px a tick |
| Walk back | the walk the other way round, as tall; as fast or 25% slower | 30-40 |
| Crouch | a kneel: the rear knee to the floor, the lead shin upright, the guard at the chin; 0.60-0.73 H | 4-9 down in 1-3 drawings; held breathing 1-3% in 6-12 drawings of 3-7 |
| Jump | stretched, the knees rising, tucked round the apex, opening, one leg reaching: the arms against the knees (up, down, out, up); apex 0.73-0.86 S; the landing the prejump played back; forward, a somersault | prejump 3-5, 36-40 in the air (the tuck 8-16 of them), landing 2-6 |
| Block | the guard closed at the guard's height (chin down, elbows in, curled); the hit is time: frozen and shaken 10-12, slid back 10-18 (3S: an impact drawing held 12, 3-6 back) | up in 2-12 |

Reva follows them (`lib/profiles/fighting.px.js`, its states): the step and join of 8 drawings over 32 ticks at 2.75
px a tick, her pelvis 5.5-9 px over her guard's; a kneel in 4 ticks and a breath of 8; a jump of 37 ticks in the
air, 92 px up; a block whose hit is 12 ticks shaken by its steps and a 30 px slide. Her frames are drawn in place and
each says its motion (`step`) and, off the ground, `air`.

**Values**, OKLab lightness (0 black, 1 white), read on the references:

| | Line | Shadow band | Plane | Light |
|---|---|---|---|---|
| Skin | 0.35–0.38 | 0.45–0.57 | 0.71–0.84 | 0.84–0.95 |
| Dark cloth (Chun-Li's blue) | 0.17 | 0.25 | 0.32–0.47 | 0.60–0.75, streaks |
| Light cloth (Goro's gi) | | 0.43 | | 0.88 |
| Red (Ryu's gloves), gold (Chun-Li's) | | 0.51, ~0.78 | 0.60, ~0.96 | |

Set each key's lightness to these and keep its hue: a first palette read flat beside the games, the
skin's line and band too light, the dark cloth's light too dark. Look with
`PXL shot <file> <name> --grey`.

**How to make one.** Every frame in these games is drawn and cleaned by hand; a plain render isn't
enough at this size (a `rig3d` paint of a 100 px fighter read soft and stiff: the far forearm a club,
the guard arm folded over the chest, a bob read as a helmet). Two ways hold: by hand, the 3D for pose
and timing (below), or the 3D painted by design with the head drawn (after it). By hand:

1. **Blocks first**: the moves posed and timed as `rig3d` blocks (`blocks: true`) against the numbers
   above, approved before any painting.
2. **Parts by hand** over one block frame: the head, torso, upper arm, forearm, fist, thigh, shin and
   foot, each a sprite of its own, a limb drawn along +x from its joint with its `pivot` on it.
3. **A 2D rig turns them.** Each frame stamps every part at its joint (`rig3d`'s `joints(pose,
   heading)` and `screen(p)`), turned to its bone by `stamp(name, x, y, { angle })` (a leg by how far
   its bone turned since frame 0). The in-betweens come free; draw new parts only where a shape
   changes (the arm at full reach, the torso turned on the active frames, the rear leg driving). A
   seam may still want a patch on a frame. Cleaning each frame over the render instead cost runs of
   pixels at every cut, and a fist couldn't lag the body without being cut out: the rig again.
4. **Turned parts in one or two tones** (a plane and its light): RotSprite turns the edges of bands
   inside a fill into a sawtooth. The fist doesn't turn: it stands upright at the hand.
5. **Far limbs** a step darker: `stamp(..., { shade: 1, floor: "k" })`, stopping a key above the ink.
6. **The line by material**: every ramp starts at the ink (`ramps("kSszZ", "kNnm")`) and each part
   has `inline: "k", selout: 2, floor: "k"`, so each material is lined in its own darkest; black kept
   for the hair and the shoes, as KOF keeps it for hair and belt.
7. **The boxes from the same joints** (`c.setBox`, `c.setData({ phase })`, §13): the hurt boxes on
   the head, body and legs and the punching arm while it is out, the hit box round the fist on the
   active frames. They can't drift off the art. `PXL shot <file> <move> --frames all --boxes` outlines them
   on the frames (hit red, hurt blue).

**Or in 3D, painted by design** (Guilty Gear Xrd's way; `lib/characters/reva_fighter.px.js`, which
replaced her 2D rig). The blocks first, as above; then the body a `rig3d` painted by `surface()`
(`ink: true, inner: "dark"`, no shadows or AO of its own), each material a ramp of 24 steps cut where
its terminator should fall and a place's bias moving the cuts: the shadow a part casts and a crease
asked of the bones near it (a step toward the light, a distance), not lit; the trousers' folds placed
from the side of the bone the camera sees; a cleanup by rule over each frame in its `draw` (a line's
L-corner, a lone speckle). The stance opened to the camera as the 3D games stand (the hips 40 degrees
from profile, the chest 60, the head 40, the rear foot 78 out on `toes`, its `heel` up on the drive).
The head drawn by hand at 3/4 (the guard's, a shout's, the hurt's) and stamped between two renders,
the body without the near arm and then that arm alone: the guard holds its fist before the face. The
boxes and the line by material as above.

**How the forms are built**, learned copying Chun-Li (SFA3) and Ryu (3S) at 1× until ~99% of the
pixels matched:
- **Masses first.** One polygon a material in its mid tone already gives 93% of the silhouette and
  reads the pose; then the shading clusters, the line, and the silhouette cleaned against `PXL compare`.
- **One shaped shadow band a material.** A shoulder is one flat pale plane and a 1–2 px band on its
  shadow side: the band's shape, not a gradient, is the muscle. Four blues carry a whole leg. In 3S
  the cloth's mass tone is its shadow and the lit planes are painted on, each ringed by a 1 px warmer
  step; a fold is a band 3–5 px wide between two light lines.
- **Where the line breaks or changes color.** A lit top contour has no line, only a 1–2 px rim one
  step darker than the plane; the dark line goes on the underside and down the crotch. A costume
  stripe can be the edge, the dark line outside it. The hair's dark is the face's line.
- **The fist**, 11×9 to 12×11: knuckle bumps with a dent between each (or a row of light pixels), the
  finger divisions 2 px dark diagonals, the thumb a darker wedge. Under the chin it reads as a ball:
  keep it in front of the chest.
- **Diagonals a pixel early.** A polygon through the corners overshoots every diagonal edge by a
  pixel; the games cut each stair a step earlier, so a drawn silhouette is a little leaner.
