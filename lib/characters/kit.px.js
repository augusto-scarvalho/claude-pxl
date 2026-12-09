// A character kit for the HD-2D figures (the traveler's family: lib/characters/traveler.px.js, dress.px.js, crew.px.js):
// people made on the fly from parts on mannequins. A character is a short spec that picks a part for each slot; the
// body is numbers (the traveler's own, a dwarf, a tall one, a beast-headed one with a tail); what it wears is worn: a
// bare mannequin (the body in plain underclothes) and over it each garment a layer of its own, a little thicker than
// what it lies on, its edges showing (a collar, a cuff, a hem, a waistband); the pieces mix by rule (each its slot, its
// layer, what it needs and what it excludes, its own colors). Its head modeled (a skull, the hair, a beard) and baked
// once per view, a face painted over it by hand (the approved one unless the spec names another) with what each part
// paints there. New art is a draft (✎).
// Taken with include("<path>/lib/characters/kit.px.js", { as: "kit", palette: true });
// examples/hd2d/character_kit.px.js shows people made from specs alone.
//   kit.character("sai", { hair: "bandana", torso: "stripes", legs: "rolled", feet: "bare", colors: { hair: "dark" } })
//   kit.character("bruni", { body: "short", hair: "ring", beard: "full", torso: "shirt", over: "vest", legs: "canvas",
//     feet: "boots", belt: "belt", colors: { over: "rust", legs: "slate", skin: "tan", hair: "ginger" } })
//   kit.character("hulda", { body: "short", hair: "braid", headwear: "kettle", torso: "smock", legs: "skirt", feet: "boots",
//     colors: { helm: "bronze", torso: "teal" } })
//   kit.character("edric", { hair: "short", torso: "shirt", legs: "trousers", feet: "boots", held: "sword", off: "roundshield",
//     hip: "scabbard", back: "quiver", colors: { face: "teal", fit: "iron" } })
//   kit.character("wenna", { face: "freckled_f", hair: "twotails", torso: "chemise", over: "bodice", legs: "skirt", feet: "shoes",
//     colors: { hair: "auburn", eyes: "green" } })
//   kit.character("aldric", { outfit: "knight", face: "stern", hair: "short", headwear: "helmet", held: "sword", off: "tallshield",
//     colors: { apron: "plum", device: "mustard", plate: "steel" } })
//   kit.character("brann", { body: "short", torso: "gambeson", over: "breastplate", belt: "faulds", shins: "greaves", feet: "boots",
//     legs: "trousers", colors: { plate: "bronze", shins: "bronze" } })   // pieces of the knight's on a dwarf, no tabard
//   kit.random("someone", 7)
// Armor and the classes' outfits are pieces in the same slots (and three more: mail, shoulders, shins; gauntlets in the
// hands' slot): kit.OUTFITS names ten generic classes (knight, manatarms, ranger, rogue, mage, cleric, monk, barbarian,
// noble, peasant), each a set of pieces any of which mixes into another spec.
// Each makes <name>_stand_<dir> in the profile's 8 directions (the idle's first frame; `moves: ["idle", "walk"]` the
// traveler's moves instead, fitted to the body, everything worn and carried following by the skeleton: the idle's first
// frame is the stand; kit.pace(spec, dir) the walk's pace, px a frame) and a group <name>, and gives back its spec with the figure's cell
// ({ w, h, pivot }). kit.parts is the catalog, kit.check(spec) the reason a spec doesn't fit (or nothing), kit.body(preset |
// numbers) a mannequin, kit.blocks(name, body) its flat blocks (bk_<name>_<move>_<dir>), kit.head(name, spec) a head alone in
// its colors (<name>_<dir>), kit.HATS the headwear (each its rules: what of the hair it covers, what it does to the face,
// the heads it fits, its layer, its materials), kit.FACES the faces (each its views painted by hand; kit.EYES the eyes'
// colors), kit.THINGS what a hand holds and the hip and the back carry (each its slots, the hands it takes, its grip, its
// size by the body, what it excludes, its materials), kit.thing(name, key) one alone as it is held, and kit.part(key, def)
// to register or override custom/lab parts (or pass inline part objects directly in any spec slot, with optional `base` inheritance,
// for A/B part iteration without mutating internal tables).
// The fighting moves (a draft), asked by name as the others are and chosen by what the hands hold: armed/status moves
// (`ready`, `slash`, `thrust`, `shoot`, `conjure`, `cast`, `block`, `dodge`, `hurt`, `weak`, `downed`, `dead`) plus 12
// unarmed & close-quarters strikes (`jab`, `punch`, `hook`, `uppercut`, `onetwo` 2-hit combo, `lowkick`, `frontkick`
// with alias `kick`, `highkick`, `roundhouse`, `elbow`, `knee`, `headbutt`; `kit.export(..., { moves: "unarmed" })`
// packages the unarmed set, and `drape()` opens a clean martial-arts slit on skirts/robes during kicks and knees).
// `kit.FIGHT` holds their frames and ms (a slash's `heavy` with an axe or a mace; a mage's staff in one hand or both,
// the spec's `staff: "one" | "two"`; one that doesn't fit what is held is refused with the reason, `kit.check` says it
// too), each in the 8 directions, all eight drawn. Each frame sets the anchors a game reads (its sockets, in the frame's
// px, in the sheet's JSON): `head_top`, `center`, `main` and `off` the fists on every move, plus `tip` the held thing's
// point or head (an arrow's nock), `hit` on each strike frame (multiple on `onetwo`), `shield` its middle, `cast` the
// light; `kit.fit.fight(move, spec)` a move as fitted to the spec's body (its poses, and `flaws(i, heading)`: what a
// human couldn't do left in a frame). Every fighting frame is kept clear by a collision model of the worn figure
// (the trunk as worn, the head with its hair and headwear, the legs, the arms, what the hands hold), within a human's
// reach, before anything is drawn (solve(), below).
//   kit.character("bors", { outfit: "knight", held: "sword", off: "roundshield", moves: ["ready", "slash", "block", "dodge", "hurt", "downed", "dead"] })
//   kit.export("bors", { outfit: "knight", held: "sword", off: "roundshield" }, { layout: "atlas", dirs: "4", moves: "combat", format: "grid" })
include("crew.px.js", { as: "crew", palette: true })   // the crew's parts, and through it the traveler's and dress()
const kit = {}
// in a block: its names stay its own when a scene includes the file
{
const T = traveler, C = crew, TB = T.FIG.body

// ---------------------------------------------------------------- the bodies (mannequins)
// The body as rig3d()'s numbers (px over the sole, `PXL help rig3d`): hip, torso, neck (to the head's middle), thigh,
// shin, upper, fore, ankle (hip is thigh + shin + ankle), hips (half the hip joints' width), shoulders [forward, half
// their width, down], r its thickness (legs and arms [root, joint, end], the body [hips, chest], a hand, a foot [across,
// half its length, up]); `deep` how deep the chest is ahead for its width (his 0.84: flatter ahead than at the sides),
// `ease` the arms' reach as a share of their length (under 1: the elbows soft). The head is the same on every human
// body (the traveler's skull, 11 rows), so a hair or a beard fits them all; a body's height is said in his heads.
const R0 = { ...dress.r, head: figure(34, 3).head / 2 }
const BODIES = {
  medium: { is: "the traveler's body, number for number: 34 px, 3 heads, a little barrel", body: TB },
  // 27.5 px under a head as big as his (2.4 heads): the shoulders out past the head (14 px with the arms to its 11), the
  // chest a barrel as deep as it is wide, short thick limbs (the legs 0.63 his, as thick 1.4), big hands and feet
  short: { is: "a dwarf: 27.5 px under a head as big as his, shoulders wider than the head, a deep barrel of a chest, short thick limbs, big hands and feet",
    body: { h: 27.5, heads: 2.4, hip: 7.5, torso: 8.2, neck: 6.1, thigh: 3.6, shin: 2.9, upper: 3.1, fore: 2.7, ankle: 1, hips: 2.5, shoulders: [0.4, 5.5, -1.3],
      r: { leg: [2.25, 2.05, 1.9], arm: [1.65, 1.5, 1.4], body: [4.6, 5.7], hand: 1.45, foot: [1.95, 2.8, 1.3] } }, deep: 0.96, layerScale: 0.78,
    // (fighting, the short body's own way: its hips drop deeper as a share of its leg (half of it at the strike) and its
    // feet stand wider; its arms are short on a deep chest, so the whole trunk leans and turns into the blow (`lean`,
    // `twist`: the swing round the stance's own), the striking arm goes out straight (`reach`), and a wind-up rises lower
    // and wider (`windup`: px down, px out) so nothing crosses the big head)
    fight: { crouch: 1.8, stance: 1.25, lean: 1.5, twist: 1.5, reach: true, windup: [1.2, 1.6] } },
  // 45 px, 4 heads: the legs 1.7 his, the arms 1.6, the torso 1.3, fuller heroic limb taper; the elbows soft
  tall: { is: "tall: 45 px, 4 heads, long limbs, at ease",
    body: { h: 45, heads: 4, hip: 19, torso: 13, neck: 7.4, thigh: 9, shin: 8.6, upper: 5.4, fore: 5, ankle: 1.4, hips: 2.1, shoulders: [0.25, 4.62, -0.92],
      r: { leg: [2.15, 1.75, 1.4], arm: [1.35, 1.22, 1.08], body: [3.9, 4.28], hand: 1.15, foot: [1.5, 2.7, 1.2] } }, ease: 0.996, armOut: 0.50 },
  // 46 px, 4.2 heads: willowy ultra-slender delicate build with narrow waist & shoulders, long graceful legs and fine delicate arms (for ethereal priestesses, elves, dancers and filigree constructs)
  slender: { is: "slender and delicate: 46 px, 4.2 heads, narrow waist and shoulders, long graceful legs and fine delicate arms",
    body: { h: 46, heads: 4.2, hip: 21.5, torso: 11.4, neck: 7.2, thigh: 10.2, shin: 9.8, upper: 5.5, fore: 5.1, ankle: 1.5, hips: 1.65, shoulders: [0.15, 3.65, -0.85],
      r: { leg: [1.35, 1.05, 0.88], arm: [0.95, 0.85, 0.78], body: [2.75, 3.15], hand: 0.92, foot: [1.20, 2.35, 0.95] } }, ease: 0.996, armOut: 0.45 },
  // 33 px, 2.9 heads: rotund barrel-torsoed stout body with wide shoulders clearing the belly, articulated arms and sturdy chunky legs
  stout: { is: "stout and barrel-bodied: 33 px, plump round torso, wide shoulders that clear the belly, sturdy articulated arms and chunky wide-stanced legs",
    body: { h: 33.0, heads: 2.9, hip: 9.8, torso: 11.4, neck: 4.9, thigh: 4.5, shin: 4.0, ankle: 1.3, upper: 4.6, fore: 4.2, hips: 2.85, shoulders: [0.5, 6.5, -1.1],
      r: { leg: [2.25, 2.08, 1.98], arm: [1.80, 1.62, 1.52], body: [5.0, 5.4], hand: 1.50, foot: [2.20, 2.80, 1.45] } }, deep: 0.96, layerScale: 0.80, ease: 0.98, stiff: true },
  // 41.5 px, 3.1 heads: hulking, broad-shouldered, massively muscled powerhouse with wide power stance and thick pillar legs
  large: { is: "large and heavily muscled: 41.5 px, massive barrel chest, thick arms, wide-stanced muscular thighs and low heavy neck",
    body: { h: 41.5, heads: 3.1, hip: 15.8, torso: 12.6, neck: 5.4, thigh: 7.4, shin: 7.0, ankle: 1.4, upper: 5.5, fore: 5.0, hips: 3.35, shoulders: [1.0, 6.9, -1.2],
      r: { leg: [3.35, 2.75, 2.15], arm: [2.45, 2.2, 2.0], body: [4.8, 6.7], hand: 1.85, foot: [2.3, 3.1, 1.55] } }, deep: 0.96, layerScale: 0.82, ease: 0.98, lean: 6 },
  // his body, a wolf's head on it, the neck's mane, a tail from the base of the spine, paws for hands, its bare skin the fur
  beast: { is: "beast-headed: his body under a wolf's head, a mane where the neck meets the shoulders, a tail from the base of the spine, paws for hands",
    // (`lean`: degrees its spine leans forward over what a move asks: a wolf carries its head ahead of its shoulders;
    // upright as he stands, the long muzzle left the skull sitting back over the spine)
    body: TB, head: "wolf", tail: "wolf", mane: "wolf", hands: "wolf", skin: "jhH", lean: 5 },
  // tall slender mechanical upper body carried high on six arching segmented bronze spider legs tapering to needle tips (cannot ride a mount)
  arachnid: { is: "an arachnid construct: a tall slender mechanical upper body carried high on six arching segmented spider legs tapering to needle tips with a suspended central finial (cannot mount)",
    body: { h: 45, heads: 4, hip: 20.5, torso: 12.2, neck: 6.8, thigh: 9.6, shin: 9.5, upper: 5.4, fore: 5.0, ankle: 1.4, hips: 2.1, shoulders: [0.25, 4.45, -0.9],
      r: { leg: [1.85, 1.45, 1.1], arm: [1.22, 1.08, 0.96], body: [3.65, 4.05], hand: 1.1, foot: [1.4, 2.4, 1.1] } },
    ease: 0.996, armOut: 1.38, arachnid: true, noMount: true, whyNoMount: "an arachnid body stands on six splayed spider legs instead of bipedal legs and cannot sit astride a mount", mech: "metal" },
  // graceful four-legged botanical/clockwork centaur construct: upright porcelain-and-brass humanoid upper torso carried over an armored quadruped barrel body and four articulated mechanical legs with porcelain greaves and brass hooves (cannot ride a mount)
  centaur: { is: "a four-legged centaur construct: an upright mechanical upper torso over an armored quadruped barrel body and four articulated legs with flared greaves and brass hooves (cannot mount)",
    body: { h: 41.5, heads: 3.6, hip: 19.5, torso: 11.2, neck: 5.4, thigh: 9.2, shin: 8.8, ankle: 1.5, upper: 5.4, fore: 5.0, hips: 2.55, shoulders: [0.4, 4.45, -1.0],
      r: { leg: [1.95, 1.60, 1.48], arm: [1.28, 1.12, 1.00], body: [3.65, 4.15], hand: 1.15, foot: [1.90, 2.55, 1.35] } },
    ease: 0.996, armOut: 1.25, centaur: true, noMount: true, whyNoMount: "a centaur body stands on four quadruped legs instead of bipedal legs and cannot sit astride a mount", mech: true },
}
// a body by its preset or its numbers
const body = (b) => {
  if (typeof b === "string") { if (!BODIES[b]) throw new Error(`kit.body: no body '${b}' (${Object.keys(BODIES).join(", ")})`); return { name: b, ...BODIES[b] } }
  return { name: JSON.stringify(b), is: "a body by numbers", body: { ...b, r: { ...R0, ...b.r } } }
}
const rOf = (B) => ({ ...R0, ...B.body.r })

// ---------------------------------------------------------------- fitted to the body by rule
// What the family wrote for his body in px, read as shares of the body it goes on:
// - a drape (a cloak, a coat's tails, a skirt, an apron): its top where the body's own is (top(j) reads the joints), its
//   hem at the same share between the same two landmarks (the sole, the ankle, the knee, the hip, the chest) as on his,
//   its radius by the body's width at its base (the chest's, or the hips' for one hung from the pelvis), and never
//   inside what it is worn over (worn below);
// - a pose (the moves): the feet's steps by the legs' length, their stance by the hips' width, the hands' reach by the
//   arms' length, each hand clear of the hips (against its side, not in it) and reaching `ease` of the arm.
const marks = (b) => [0, b.ankle, b.ankle + b.shin, b.hip, b.hip + b.torso]
const rest = (b) => ({ chest: [0, 0, b.hip + b.torso], pelvis: [0, 0, b.hip] })
const asPure = (data, fn) => { try { return pure(data, fn) } catch { return fn } }
const fitDrape = (D, B) => {
  const b = B.body, m0 = marks(TB), m1 = marks(b), top0 = D.top(rest(TB)), hem = top0 - D.len
  let i = 0
  while (i < 3 && hem > m0[i + 1]) i++
  const t = (hem - m0[i]) / (m0[i + 1] - m0[i]), span = (m, top) => top - (m[i] + t * (m[i + 1] - m[i]))
  const k = D.base === "pelvis" ? 0 : 1, kw = rOf(B).body[k] / dress.r.body[k]
  return { ...D, len: D.len * (span(m1, D.top(rest(b))) / span(m0, top0)), radius: asPure({ rad: D.radius, kw }, (h, a) => rad(h, a) * kw) }
}
// (a body's own way to fight (its `fight`): the trunk leaning further into the blow, the shoulders swinging further round
// the stance's twist (an archer's not: his shoulders keep to the aim), the striking hand out straight on the strike and
// the follow-through, a wind-up's hand lower and wider; the medium's poses read in its proportions)
const bodyFight = (p, fc, b) => {
  // (the lean grown, but never past 30 degrees where the move's own was under it: a big head pitched further reads as a fall)
  const ln = p.lean ?? 0, bow = p.hold?.[0]?.way, keepTwist = bow || p.unarmed, q = { ...p, hands: p.hands.slice(), ...(fc.lean ? { lean: Math.sign(ln) * Math.min(Math.abs(ln) * fc.lean, Math.max(Math.abs(ln), 30)) } : {}), ...(fc.twist && !keepTwist ? { twist: 20 + ((p.twist ?? 0) - 20) * fc.twist } : {}) }
  q.head = (p.head ?? 0) - ((q.twist ?? 0) - (p.twist ?? 0))
  const m = q.hands[1]
  // (its arms too short to cut across a deep chest: the strike and the follow-through kept out on the weapon's side)
  if (fc.reach && (p.strike || p.smear) && !p.grip && p.hold?.[1]?.aim) { const out = [m[0], Math.max(m[1], 0) + 1.5, m[2]], l = Math.hypot(...out) || 1; q.hands[1] = out.map((v) => (v * (TB.upper + TB.fore) * 0.98) / l) }
  if (fc.windup && p.windup && !p.grip && !p.unarmed) q.hands[1] = [m[0], m[1] + fc.windup[1], m[2] - fc.windup[0]]
  return q
}
const fitMove = (M, B, model) => {
  const b = B.body, R = rOf(B), L = (b.thigh + b.shin) / (TB.thigh + TB.shin), W = b.hips / TB.hips, A = (b.upper + b.fore) / (TB.upper + TB.fore)
  const reach = (b.upper + b.fore) * (B.ease ?? 2), clear = R.body[0] + 0.6 * R.hand - b.shoulders[1], rw = B.armOut ?? Math.min(A, R.body[1] / dress.r.body[1])
  const hand = (q, k, p) => {
    let [f, r, u] = [q[0] * A, q[1] * (p.free ? A : rw), q[2] * A]
    // (out from the shoulder, toward the side the arm is on: k 0 the left; a fighting pose's (`free`) kept clear by the
    // collision model instead: solve(), below)
    const out = k ? r : -r
    if (!p.free && u < -2 && out < clear) r = k ? clear : -clear
    const d = Math.hypot(f, r, u), lim = p.unarmed && (p.strike || p.limbSmear) ? b.upper + b.fore + 1.15 : reach
    if (d > lim) {
      if (u >= 0) { const sc = lim / d; f *= sc; r *= sc; u *= sc }
      else u = -Math.sqrt(Math.max(0, lim * lim - f * f - r * r))
    }
    return [f, r, u]
  }
  // (both hands on one line, a thing carried in both: its ends [forward, right, up] from under the pelvis, forward and
  // across by the arms, up by the height to the shoulders)
  // (and carried with the body: down by its bob, forward by its lean over the hips)
  const U = (b.hip + b.torso) / (TB.hip + TB.torso), solved = new Map()
  const fit = (i, h) => {
    const p0 = M.pose(i, h), fc = (p0.free && !p0.fallen && !p0.kneel && B.fight) || {}, p = fc.lean || fc.twist ? bodyFight(p0, fc, b) : p0
    const glide = !!((B.arachnid || B.centaur) && !p.free && !p.fallen && !p.kneel)
    const stiff = !!(B.stiff && !p.free && !p.fallen && !p.kneel)
    const isRun = stiff && p.air !== undefined
    const stiffFight = !!(B.stiff && p.free && !p.fallen && !p.kneel)
    const COS20 = Math.cos((20 * Math.PI) / 180), SIN20 = Math.sin((20 * Math.PI) / 180)
    const legStrike = !!(p.kick || p.knee)
    // (fallen: pelvis lowered so the rolled torso rests on the ground, legs extended down via negative lift so after roll they lie stretched flat along the ground)
    const rawDn = p.fallen ? b.hip - Math.max(b.ankle + 1.2, R.body[0] + 0.7) : (p.down ?? 0) * L * (legStrike ? Math.min(0.65, fc.crouch ?? 1) : fc.crouch ?? 1) * (glide ? 0.52 : 1)
    // on stiff barrel-bodied constructs during walk/run/idle: quantize vertical bob (contact squash -> push-off rise -> run hop), lateral weight-shift ("balanço"), arm counter-pump, and compact flat-footed marching stride to clean integer screen steps with zero ankle over-flex and zero 3D upper-body pixel boiling; in combat, keep stout vertical robot legs & flat boots consistent with walk/run
    const dn0 = p.fallen ? rawDn : Math.min(rawDn, Math.max(0, b.hip - b.ankle - 1.2))
    let dn = isRun
      ? ((p.down ?? 0) < 0 ? -1 / COS20 : (p.down ?? 0) > 1.8 ? 1 / COS20 : 0)
      : stiff ? Math.min(1, Math.round(dn0 * 1.15 * COS20)) / COS20
      : stiffFight ? Math.min(dn0 * 0.35, 0.95) : dn0
    const leanVal = stiff ? 0
      : stiffFight ? (p.headbutt ? Math.max(-20, Math.min(30, (p.lean ?? 0) * 0.72)) : Math.max(-12, Math.min(14, (p.lean ?? 0) * 0.48)))
      : (p.lean ?? 0) * (glide ? 0.45 : 1) + (p.fallen ? 0 : B.lean ?? 0)
    const ln = Math.tan((leanVal * Math.PI) / 180)
    const shZ = b.hip + b.torso + b.shoulders[2]
    const end = ([f, r, u]) => {
      const uz = B.stiff && !p.free && !p.fallen ? Math.max(shZ - 5.6, u * U) : u * U
      return [f * A + Math.max(0, uz - dn - b.hip) * ln, r * W, uz - dn]
    }
    let lift = p.fallen ? [-dn + 1.1 * L, -dn + 0.45 * L] : p.lift.map((v) => v * L)
    let feet = p.fallen ? [[0.6 * L, -b.hips * 1.05], [-0.4 * L, b.hips * 1.1]] : p.feet.map(([f, r], k) => [f * L, r * W * (legStrike && k === 1 ? 1 : fc.stance ?? 1)])
    const fk = R.foot[1] / dress.r.foot[1]
    let heel = p.heel && !p.fallen ? p.heel.map((v) => v * fk) : undefined
    let point = p.point
    // on arachnid locomotion: preserve a readable 1-2px rhythmic step bob and subtle head/crown sway synced with the tripod gait while keeping arm swing calm and giving the gown/anchor spire a unified pendulum swing
    let hands = p.hands.map((hq, k) => hand(glide && p.swing ? hq.map((v, e) => v - p.swing[k][e] * 0.55) : hq, k, p))
    let shift = p.shift && !p.fallen && !stiffFight ? [p.shift[0] * L * (glide ? 0.45 : 1), p.shift[1] * W * (glide ? 0.45 : 1)] : undefined
    if (stiff && M.frames > 1) {
      const hRad = (h * Math.PI) / 180, sh0 = Math.sin(hRad), ch0 = Math.cos(hRad)
      const isFront = Math.abs(sh0) < 0.1, isProf = Math.abs(sh0) > 0.9
      const movingWalk = feet.some(([fw]) => Math.abs(fw) > 0.1) || lift.some((lf) => lf > 0.1)
      if (movingWalk) {
        // 1. Exact integer-pixel lateral weight shift over the supporting foot (waddle / "balanço") with zero sub-pixel depth drift
        const wSide = isRun && p.air ? 0 : (lift[0] > lift[1] + 0.25 ? 1 : lift[1] > lift[0] + 0.25 ? -1 : 0)
        if (!isProf && wSide !== 0) {
          const wx = Math.sign(ch0) * wSide
          shift = [wx * sh0, wx * ch0]
        }
        // 2. Exact integer-pixel alternating arm/prop counter-pump (opposite to feet stride, preserving 0px diff on carried ladle & stew pot)
        const strideSign = feet[0][0] - feet[1][0]
        const pump = Math.abs(strideSign) > 0.6 ? Math.sign(strideSign) : 0
        if (pump !== 0) {
          hands = hands.map((hq, k) => {
            const ap = (k ? 1 : -1) * pump
            const hwx = !isFront ? Math.sign(sh0) * ap : 0
            const hdz = (ap > 0 ? 1 : 0) / COS20
            return [hq[0] + hwx * sh0, hq[1] + hwx * ch0, hq[2] + hdz]
          })
        }
        // 3. Natural full-stride walk & run leg motion (matching ref_short, ref_large & Robo: clear forward/back scissor separation, trailing heel push-off, high back-kick lift off the ground) while keeping the upper body 100% pixel-locked; only ensure legs stay within reach during quantized bob/shift
        const shiftF = shift ? shift[0] : 0
        if (isRun && dn < 0) {
          // airborne run flight apex: boost lift slightly if quantized pelvis hop puts a foot past leg reach
          const maxLeg = b.thigh + b.shin - 0.15
          lift = lift.map((lf, k) => {
            const df = feet[k][0] - shiftF, dz = b.hip - dn - (b.ankle + lf)
            const need = Math.hypot(df, dz) > maxLeg ? b.hip - dn - b.ankle - Math.sqrt(Math.max(0, maxLeg * maxLeg - df * df)) : lf
            return Math.max(lf, need)
          })
        } else {
          // grounded frames: clamp extreme quantized dn down to 0 if a wide-planted foot would over-flex, or lift dn slightly if a stretched leg exceeds reach
          const maxLeg = b.thigh + b.shin - 0.15
          if (feet.some(([fw], k) => Math.hypot(fw - shiftF, b.hip - dn - (b.ankle + lift[k])) > maxLeg)) dn = 1 / COS20
        }
      }
    } else if (stiffFight) {
      // keep stout vertical cylinder legs and flat heavy boots consistent across combat animations (during kick/knee, plant leg stays vertical while striking leg lifts cleanly)
      if (heel) heel = [0, 0]
      if (legStrike) {
        if (point) point = [null, point[1] ?? null]
        feet = [[Math.max(-1.4, Math.min(1.7, feet[0][0] * 0.38)), -b.hips], [feet[1][0] * 0.90, Math.max(-b.hips * 0.6, feet[1][1])]]
        lift = [Math.min(0.85, lift[0]), lift[1] * 0.88]
      } else {
        point = undefined
        feet = feet.map(([fw], k) => [Math.max(-1.4, Math.min(1.7, fw * 0.38)), k ? b.hips : -b.hips])
        lift = lift.map((lf) => Math.min(0.85, lf))
      }
    }
    // ensure grounded legs never over-stretch past thigh+shin reach (e.g. during upright kicks, uppercut rise, or forward lunge shift)
    if (p.free && !p.fallen) {
      const sF = shift?.[0] ?? 0, sR = shift?.[1] ?? 0, maxPlant = (b.thigh + b.shin) * 0.985
      for (let k = 0; k < 2; k++) {
        if (legStrike && k === 1 && lift[1] > 0.2) continue
        const df = feet[k][0] - sF, dr = feet[k][1] - ((k ? b.hips : -b.hips) + sR), horiz = Math.hypot(df, dr)
        let dz = b.hip - dn - (b.ankle + lift[k])
        if (Math.hypot(horiz, dz) > maxPlant) {
          const minDz = Math.max(2.0, dz - (stiffFight ? 0.2 : 1.0))
          const needDz = horiz < maxPlant * 0.92 ? Math.max(minDz, Math.sqrt(Math.max(0, maxPlant * maxPlant - horiz * horiz))) : minDz
          if (needDz < dz) { dn += dz - needDz; dz = needDz }
          const maxH = Math.sqrt(Math.max(0, maxPlant * maxPlant - dz * dz)) * 0.98
          if (horiz > maxH && horiz > 1e-4) {
            const sc = maxH / horiz
            feet[k] = [sF + df * sc, (k ? b.hips : -b.hips) + sR + dr * sc]
          }
        }
      }
    }
    if (legStrike && lift[1] > 0.2) {
      // guarantee the kicking/kneeing foot stays cleanly inside hip-to-ankle leg reach on every body proportion (0.996 locks kicking leg dead-straight!)
      const sF = shift?.[0] ?? 0, sR = shift?.[1] ?? 0, maxLeg = (b.thigh + b.shin) * (p.kick ? 0.996 : 0.96)
      const df = feet[1][0] - sF, dr = feet[1][1] - (b.hips + sR), dz = b.ankle + lift[1] - (b.hip - dn), dl = Math.hypot(df, dr, dz)
      if (dl > maxLeg) { const sc = maxLeg / dl; feet = [feet[0], [sF + df * sc, b.hips + sR + dr * sc]]; lift = [lift[0], Math.max(0, b.hip - dn + dz * sc - b.ankle)] }
    }
    const stride = glide ? (feet[0][0] - feet[1][0]) / (4.4 * L) : 0
    const moving = glide && (Math.abs(feet[0][0]) + Math.abs(feet[1][0]) + lift[0] + lift[1] > 0.1)
    const sfTurn = stiffFight ? (Math.abs(p.turn ?? 0) > 20 ? (p.turn ?? 0) * 0.65 : (p.turn ?? 0) * 0.45) : (p.turn ?? 0)
    const sfTwist = stiffFight ? (p.twist ?? 0) * 0.68 : (p.twist ?? 0)
    const sfHead = stiffFight ? (p.head ?? 0) - ((sfTurn + sfTwist) - ((p.turn ?? 0) + (p.twist ?? 0))) : (p.head ?? 0)
    const q = { ...p, feet, lift, heel, point, shift, down: dn, hands,
      ...(glide ? { lean: leanVal, twist: (p.twist ?? 0) * 0.35, head: (p.head ?? 0) * 0.20, tilt: (p.tilt ?? 0) * 0.65, sway: moving ? 1.25 * stride : 0, trail: moving ? 0.85 + 0.80 * stride : 0 }
        : stiff ? { lean: 0, twist: 0, head: 0, tilt: 0 }
        : stiffFight ? { lean: leanVal, turn: sfTurn, twist: sfTwist, head: sfHead }
        : B.lean && !p.fallen ? { lean: leanVal } : {}),
      ...(p.swing ? { swing: p.swing.map((sq) => sq.map((v) => v * A * (glide ? 0.45 : 1))) } : {}), ...(p.grip ? { grip: { ...p.grip, from: end(p.grip.from), to: end(p.grip.to) } } : {}) }
    return q
  }
  // (a fighting pose kept clear of the body as worn, within a human's limits, by the collision model (solve, with the
  // fighting moves); once a frame and heading. `raw` the pose as fitted, before)
  return { ...M, pose: (i, h) => {
    const q = fit(i, h), key = M.fight ? `${i},${q.turn ?? 0},${q.twist ?? 0}` : `${i},${h}`
    if (!q.free || q.fallen || !model) return q
    if (!solved.has(key)) solved.set(key, solve(q, model))
    return solved.get(key)
  }, ...(model ? { raw: fit } : {}) }
}
// the trunk as worn, px from the spine ahead and at the side over the belly and the chest (the bare chest's, its layers'
// out to the outermost; a breastplate's swell ahead and a tabard over it; a cloak at the sides): what a fighting fist
// keeps out of
const wornR = (W, B) => {
  const kb = rOf(B).body[1] / dress.r.body[1], n = (s) => (W[s] ? (typeof W[s].n === "function" ? W[s].n(W) : W[s].n ?? W[s].layer) : 0), ns = Math.max(1, n("torso"), n("mail"), n("over"), W.cloak ? Math.max(4, outerOf(W) + 0.5) : 0)
  const nf = Math.max(1, n("torso"), n("mail"), n("over"), n("apron"), /^breastplate/.test(W.over?.key ?? "") ? 6.3 + (W.apron ? 1.9 : 0) : 0)
  return { f: 4 * kb * (B.deep ?? 0.84) + T0 * (nf - 1), s: 4 * kb + T0 * (ns - 1) }
}
// In motion, what hangs follows a frame behind (characters §10: the head leads, then the arms, then the hair): its loose
// end is where its root was a frame before, by `give` (its share of that): back by the way the body went in a frame (the
// walk's pace, his gait()'s, over the legs' length), up by the bob since then (the body going down leaves it up), across
// by the family's sway (the cloak's: already a frame behind). A move's pose carries it as `lag` [back, across, up] px;
// the stand and the idle's first frame carry none, so they are what they were.
const DIRS8 = ["n", "ne", "e", "se", "s", "sw", "w", "nw"]
const paceOf = (B, dir) => T.pace(dir) * (B.body.thigh + B.body.shin) / (TB.thigh + TB.shin)
// (a fighting move's: back by how far the chest went forward with the lean, across by the shoulders' twist, never quite
// none, so the hair's tails hang from the head in every frame of it)
const lagMove = (M, m, B) => ({ ...M, pose: (i, h) => {
  const p = M.pose(i, h), q = M.pose((i + M.frames - 1) % M.frames, h)
  const lag = M.fight ? [0.15 * (p.lean - q.lean) || 0.01, -0.04 * ((p.twist ?? 0) - (q.twist ?? 0)), (p.down ?? 0) - (q.down ?? 0)]
    : [m === "walk" ? paceOf(B, DIRS8[Math.round(h / 45) % 8]) : m === "run" ? paceOf(B, DIRS8[Math.round(h / 45) % 8]) * 1.55 : 0, m === "walk" || m === "run" ? p.sway ?? 0 : 0, (p.down ?? 0) - (q.down ?? 0)]
  return lag.some((v) => v) ? { ...p, lag } : p
} })
// a point on a hanging thing `give` of the way to following (its root's own share 0, its end's 1): where it hangs now
const hung = (F, q, give) => (F.lag ? q.map((v, e) => v + give * (-F.j.f[e] * F.lag[0] + F.j.r[e] * 0.7 * F.lag[1] + (e === 2 ? F.lag[2] : 0))) : q)

// ---------------------------------------------------------------- worn: the bare mannequin and garments over it
// Every garment lies over what is under it, `layer` times T0 px out from the bare body (the trunk's own radius at that
// height and angle, the limbs' own): the shirt and the trousers 1, a trousers' waistband over a tucked shirt or a
// shirt's hem hanging over the trousers 2, a vest or a bodice 2.5, a coat 2.5 (its sleeves over the shirt's), a belt 3
// (under a coat 2.25), an apron 3.5, a cloak 4. Each is a part of its own, so the figure's line runs round it and on
// what lies behind its edge (rig3d's ink): its collar, cuff, hem and waistband read as edges, the silhouette steps
// where it is thicker. Where two meet, the rule draws the waist once: a shirt that hangs is the outer at the hips (the
// trousers stop under it), a tucked one goes under the trousers' waistband (or a skirt's). The far side a step darker.
const T0 = 0.5, TL = 0.35   // a layer's thickness round the trunk, round a limb (px)
const dim = (k, far) => (far ? k[0] + k.slice(0, -1) : k)
const SKIN = "zsS", UNDER = "vwW"
// each slot's own keys, so each piece takes its own colors (the swap): a red vest over a blue shirt over brown trousers
const KEYS = { torso: "xyZ", trim: "QAB", over: "OUV", legs: "iou", feet: "Ddl", belt: "RPp", apron: "IKM", cloak: "NncC", metal: "g" }
const dot3 = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
// a frame's shared measures: the waist, the crotch, the chest's top, the trunk's radius by height and angle (the hips'
// under the waist, the chest's over it) grown by n layers, its sweeps carried along the spine as he leans
const KEEP_COLLAR = pure({}, (h, a) => Math.abs(a) > 0.42)
const KEEP_JERKIN = pure({}, (h, a) => !(Math.abs(a) < 0.28 && h > 0.88))
const KEEP_MAIL = pure({}, (h, a) => !(Math.abs(a) < 0.35 && h > 0.93))
const KEEP_PLATE = pure({}, (h, a) => !(h > 0.9 && Math.abs(a) < 0.5))
const KEEP_RIM = pure({}, (h, a) => !(Math.abs(a) < 0.5))
const KEEP_ROBE = pure({}, (h, a) => !(Math.abs(a) < 0.3 && h > 0.86))
const frameOf = (j, B, digi = false, skin, bony = false, mech = false) => {
  // (the bare limbs a layer under the family's: trousers and sleeves, one layer, are his size)
  const R0b = rOf(B), R = { ...R0b, leg: R0b.leg.map((v) => v - TL), arm: R0b.arm.map((v) => v - 0.25) }, kb = R.body.map((v, i) => v / dress.r.body[i]), deep = B.deep ?? 0.84
  const t0 = T0 * (B.layerScale ?? 1)
  const waist = j.pelvis[2] + 1.4, top = j.chest[2] + 0.5, crotch = waist - 1.4 - 0.6 * R.leg[0], lean = [j.chest[0] - j.pelvis[0], j.chest[1] - j.pelvis[1], j.chest[2] - j.pelvis[2]]
  // (the bare trunk a layer under the family's tunic: a shirt, one layer, is his size; continuous across the waist and tapered cleanly front/back into the thighs at the crotch)
  const trunk = pure({ waist, crotch, top, kb0: kb[0], kb1: kb[1], deep, t0 }, (z, a, n) => {
    const w0 = 3.9 * kb0, w1 = 4 * kb1, wTop = 3.72 * kb1
    let r
    if (z < waist) {
      const t = Math.max(0, (z - crotch) / (waist - crotch)), fb = Math.cos(a) ** 2
      r = (3.72 + 0.18 * t) * kb0 * (1 - 0.06 * (1 - t) * fb)
    } else {
      const t = Math.min(1, (z - waist) / (top - waist)), s = Math.min(1, t / 0.35)
      r = w0 + (w1 - w0) * s * s * (3 - 2 * s) - (w1 - wTop) * t * t
    }
    return r * (deep + (1 - deep) * Math.abs(Math.sin(a))) + (n - 1) * t0
  })
  const pZ = j.pelvis[2], lx = lean[2] ? lean[0] / lean[2] : 0, ly = lean[2] ? lean[1] / lean[2] : 0, hasLean = !!(lx || ly)
  const shift = (z) => { if (!hasLean || z <= pZ) return [0, 0]; const t = z - pZ; return [lx * t, ly * t] }
  const shiftFn = (z0, z1) => pure({ z0, dz: z1 - z0, pZ, lx, ly }, (h) => { const z = z0 + h * dz; return z <= pZ ? [0, 0] : [lx * (z - pZ), ly * (z - pZ)] })
  const hips = [j.pelvis[0], j.pelvis[1], 0]
  // a sweep round the trunk from z0 to z1, n layers out (number or (z, a) => number)
  const wrap = (z0, z1, n, o = {}) => {
    const dz = z1 - z0
    const rad = typeof n === "function" ? asPure({ z0, dz, n, trunk }, (h, a) => { const z = z0 + h * dz; return trunk(z, a, n(z, a)) }) : pure({ z0, dz, n, trunk }, (h, a) => trunk(z0 + h * dz, a, n))
    if (!hasLean || z1 <= pZ || o.shift !== undefined) return j.sweep(hips, z0, z1, rad, o)
    return j.sweep(hips, z0, z1, rad, { shift: shiftFn(z0, z1), ...o })
  }
  const farOf = (a, b) => { const d = j.depth(a) - j.depth(b); return Math.abs(d) < 0.25 ? -1 : d < 0 ? 0 : 1 }
  const farLeg = farOf(j.legs[0].hip, j.legs[1].hip), farArm = farOf(j.arms[0].sh, j.arms[1].sh)
  // (the radius of the rigid or swelling pieces worn round the trunk so far, at a height and an angle (0: none): what a
  // tabard or the faulds hang over, never inside)
  const shells = [], shell = (z, a) => { let m = 0; for (const f of shells) m = Math.max(m, f(z, a)); return m }
  return { j, R, kb, waist, top, crotch, ankle: B.body.ankle, t0, deep, digi: !!(digi || B.digi), bony: !!bony, mech: mech || false, arachnid: !!B.arachnid, centaur: !!B.centaur, trunk, wrap, hips, farLeg, farArm, skin: skin ?? B.skin ?? SKIN, shells, shell, shiftAt: shift, shiftFn, hasLean, pZ, lx, ly }
}
// digitigrade / unguligrade hind-leg joint helper: massive forward muscular thigh/stifle, solid rear hock, sturdy forward-angled cannon bone
const digiJoints = (F, L) => {
  const sc = Math.hypot(L.hip[0] - L.ankle[0], L.hip[1] - L.ankle[1], L.hip[2] - L.ankle[2]) / (TB.thigh + TB.shin)
  const ff = unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0])
  const sd = dot3([L.hip[0] - F.j.pelvis[0], L.hip[1] - F.j.pelvis[1], 0], F.j.r) >= 0 ? 1 : -1
  const k0 = lerp(L.hip, L.knee, 0.56), h0 = lerp(L.knee, L.ankle, 0.18)
  const stifle = [k0[0] + ff[0] * 2.35 * sc + F.j.r[0] * sd * 0.42 * sc, k0[1] + ff[1] * 2.35 * sc + F.j.r[1] * sd * 0.42 * sc, k0[2] + 0.35 * sc]
  const hock = [h0[0] - ff[0] * 2.2 * sc + F.j.r[0] * sd * 0.16 * sc, h0[1] - ff[1] * 2.2 * sc + F.j.r[1] * sd * 0.16 * sc, Math.max(L.ankle[2] + 2.2 * sc, h0[2] + 0.3 * sc)]
  const fetlock = lerp(hock, L.ankle, 0.78)
  return { stifle, hock, fetlock, ff, sc }
}
// a painted piece as a field (for the halves melted into the thighs)
const fieldOf = (q) => typeof q.paint === "string" ? q.field.mat(q.paint) : typeof q.paint !== "function" ? q.field
  : q.field.paint((p, n) => { const [h, a, out] = q.at(p); return q.paint(h, a, dot3(n, out) >= 0) })
// a sweep round the hips halved through the pelvis, each half melted into its leg's pieces (no line where a thigh meets
// the hips: one shape from the waist down), each leg a part of its own (the near leg's line over the far)
const halved = (F, seat, legs, name) => {
  const { j } = F, d = dot3(j.pelvis, j.r)
  return Object.fromEntries(legs.map((ps, i) => [`${name}${i}`, sdf.union(sdf.union(fieldOf(seat(i)).intersect(i ? sdf.plane(j.r.map((v) => -v), -d) : sdf.plane(j.r, d)), fieldOf(ps[0]), { smooth: 0.9 }), ...ps.slice(1).map(fieldOf))]))
}
// vertical lift of a foot over the ground: follows mounted stirrup height, or any lifted/pointed step (walk, run, kick) while keeping heel-raised push-off toes grounded
const footDz = (F, L) => (F.mounted ? L.ankle[2] - F.ankle : L.point !== undefined || L.ball[2] > 0.05 ? Math.max(0, L.ankle[2] - F.ankle) : 0)
// a foot (bare, or a shoe's grown by g px): from its heel just behind the shin to its toe ahead, as wide as the ankle
const foot = (F, L, g, paint) => {
  const r = F.R.leg[2], [, half0, up] = F.R.foot, half = F.digi ? half0 * 0.72 : half0, d = unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0]), ahead = half - (F.digi ? 0.55 : 0.8) * r
  const dz = footDz(F, L)
  return F.j.ball([L.ankle[0] + d[0] * ahead, L.ankle[1] + d[1] * ahead, up + g * 0.5 + dz], [r * (F.digi ? 1.0 : 1.05) + g, half + g, up + g * 0.5], paint)
}
// a hand: a mitten at the end of the forearm, on from the wrist along it, a little wider than the wrist, not a ball on it
const hand = (F, A, paint) => {
  const d = unit(A.hand.map((v, e) => v - A.elbow[e])), at = (l) => A.hand.map((v, e) => v + d[e] * l)
  return F.j.limb(at(-0.3), at(1.7 * F.R.hand), F.R.hand * 0.95, F.R.hand, paint)
}
// skeletal bare anatomy: sculpted 3D ribcage over a dark hollow core, exposed vertebral spine, bony pelvis, and thin knobby-jointed limbs
const bareSkeleton = (F, W) => {
  const { j, R } = F, hoofed = W?.feet?.key === "hooves", B = "zsSL", Bdim = "zsS"
  const ribZ0 = F.waist + 1.55, ribZ1 = F.top - 0.15, pelZ1 = F.waist - 0.7
  const rScale = Math.sqrt(F.kb[1])
  // segmented vertebral spine from pelvis through the narrow hollow waist up into the neck
  const spBot = [j.pelvis[0] - j.f[0] * 0.55, j.pelvis[1] - j.f[1] * 0.55, F.crotch + 0.6]
  const spTop = [j.head[0], j.head[1], j.head[2] - 3.0]
  const spine = j.limb(spBot, spTop, 1.15 * rScale, 0.92 * rScale, (h) => (Math.floor(h * 13) % 2 ? B : "zs"))
  // dark hollow chest core + sculpted 3D horizontal ribcage bars with central sternum and collarbones
  const ribShift = F.shiftFn(ribZ0, ribZ1)
  const ribCore = j.sweep(F.hips, ribZ0 + 0.25, ribZ1 - 0.2, pure({ ribZ0, dz: ribZ1 - ribZ0, trunk: F.trunk }, (h, a) => trunk(ribZ0 + h * dz, a, 0) * 0.72),
    { shift: ribShift, paint: () => "k" })
  const ribs = j.sweep(F.hips, ribZ0, ribZ1, pure({ ribZ0, dz: ribZ1 - ribZ0, trunk: F.trunk }, (h, a) => {
    const z = ribZ0 + h * dz, arch = h < 0.34 && Math.abs(a) < 0.55 ? 0 : 1
    const band = Math.sin(h * Math.PI * 6.5) > -0.25 || Math.abs(a) < 0.22 || Math.abs(a) > 2.7 ? 1 : 0.86
    return trunk(z, a, 0.2) * (0.88 + 0.08 * Math.sin(h * Math.PI)) * band * arch
  }), {
    shift: ribShift,
    keep: pure({}, (h, a) => !(h < 0.36 && Math.abs(a) < 0.58)),
    paint: (h, a, out) => {
      if (!out) return "k"
      if (Math.abs(a) < 0.2 && h > 0.34) return B
      if (Math.abs(a) > 2.75) return Math.floor(h * 7) % 2 ? B : "zs"
      return Math.sin(h * Math.PI * 6.5) > -0.1 ? B : "k"
    },
  })
  const clavicles = j.arms.map((A) => j.limb([j.chest[0] + j.f[0] * 1.4, j.chest[1] + j.f[1] * 1.4, ribZ1 - 0.2], [A.sh[0], A.sh[1], A.sh[2] + 0.2], 0.78 * rScale, 0.72 * rScale, B))
  // sculpted bony pelvis bowl
  const pelvis = j.sweep(F.hips, F.crotch, pelZ1, pure({ z0: F.crotch, dz: pelZ1 - F.crotch, trunk: F.trunk }, (h, a) => trunk(z0 + h * dz, a, 0) * (0.72 + 0.16 * h)),
    { shift: F.shiftFn(F.crotch, pelZ1), paint: (h, a, out) => (!out ? "k" : h > 0.65 || Math.abs(a) < 0.35 ? B : h < 0.28 && Math.abs(a) < 0.9 ? "k" : "zsS") })
  // slender knobby-jointed bony legs (also supports digi: true undead beasts!)
  const legs = j.legs.map((L, i) => {
    const far = i === F.farLeg, s = far ? Bdim : B
    const r0 = Math.max(0.82, R.leg[0] * 0.54), r1 = Math.max(0.74, R.leg[1] * 0.52), r2 = Math.max(0.68, R.leg[2] * 0.54)
    const dz = footDz(F, L)
    const bFoot = hoofed ? [] : [j.ball([L.ankle[0] + unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0])[0] * 1.0, L.ankle[1] + unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0])[1] * 1.0, R.foot[2] * 0.68 + dz], [r2 * 1.15, R.foot[1] * (F.digi ? 0.65 : 0.82), R.foot[2] * 0.65], s)]
    if (F.digi) {
      const { stifle, hock } = digiJoints(F, L)
      return [j.limb(L.hip, stifle, r0 * 1.1, r1, s), j.ball(stifle, [r1 * 1.35, r1 * 1.35, r1 * 1.3], s),
        j.limb(stifle, hock, r1, r2, s), j.ball(hock, [r2 * 1.35, r2 * 1.45, r2 * 1.35], s),
        j.limb(hock, L.ankle, r2, r2, s), ...bFoot]
    }
    return [j.limb(L.hip, L.knee, r0, r1, s), j.ball(L.knee, [r1 * 1.38, r1 * 1.38, r1 * 1.3], s),
      j.limb(L.knee, L.ankle, r1, r2, s), j.ball(L.ankle, [r2 * 1.25, r2 * 1.25, r2 * 1.15], s), ...bFoot]
  })
  // slender knobby-jointed bony arms & skeletal claw hands
  const arms = Object.fromEntries(j.arms.map((A, i) => {
    const far = i === F.farArm, s = far ? Bdim : B
    const r0 = Math.max(0.72, R.arm[0] * 0.64), r1 = Math.max(0.66, R.arm[1] * 0.62), r2 = Math.max(0.62, R.arm[2] * 0.62)
    const d = unit(A.hand.map((v, e) => v - A.elbow[e])), at = (l) => A.hand.map((v, e) => v + d[e] * l)
    const claw = j.limb(at(-0.2), at(1.65 * R.hand), r2 * 1.12, r2 * 1.22, (h) => (h > 0.62 ? (far ? "zs" : "zsS") : s))
    return [`arm${i}`, [j.ball(A.sh, [r0 * 1.35, r0 * 1.35, r0 * 1.3], s), j.limb(A.sh, A.elbow, r0, r1, s),
      j.ball(A.elbow, [r1 * 1.35, r1 * 1.35, r1 * 1.28], s), j.limb(A.elbow, A.hand, r1, r2, s), claw]]
  }))
  return {
    ...Object.fromEntries(legs.map((ps, i) => [`leg${i}`, ps])),
    body: [spine, ribCore, ribs, ...clavicles, pelvis],
    ...arms,
    neck: j.limb(j.chest, spTop, 0.95 * rScale, 0.85 * rScale, (h) => (Math.floor(h * 5) % 2 ? B : "zs")),
  }
}
// articulated clockwork/porcelain construct anatomy: high brass gorget collar & segmented piston neck, armored ceramic/bronze
// cuirass with recessed glowing furnace core over a pinched dark mechanical waist piston, slender metallic limb struts with
// proud circular knee/elbow hinge-drums, armored forearm cuffs and chunky bolted sabaton boots
const bareAutomaton = (F, W) => {
  const { j, R } = F, customFoot = W?.feet?.key === "hooves" || W?.feet?.key === "paws"
  const M = "JjhHY", Mdim = "JjhH", Mdark = "JjhH", P = "zsSL", Pdim = "zsS", V = KEYS.visor
  const heavy = !F.arachnid && !F.digi && R.body[1] >= 6.0
  const rScale = Math.sqrt(F.kb[1])
  const yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
  // mechanical neck piston nestled inside a proud brass gorget collar ring (seated wider and deeper on heavy barrel-chested golems with a crisp dark shadow socket under the dome collar)
  const spTop = [j.head[0], j.head[1], j.head[2] - 2.9]
  const neck = [
    j.limb(j.chest, spTop, (heavy ? 1.48 : 0.98) * rScale, (heavy ? 1.28 : 0.85) * rScale, pure({ M, heavy }, (h) => (heavy ? (h > 0.65 ? "Jj" : "Jjh") : Math.floor(h * 7) % 2 ? "Jjh" : M))),
    F.wrap(F.top - (heavy ? 0.85 : 0.65), F.top + (heavy ? 1.05 : 0.85), heavy ? 1.32 : 0.85, { paint: pure({ M, heavy }, (h, a, out) => (!out ? "J" : heavy ? (h > 0.66 ? "hHY" : h < 0.28 ? "Jj" : "Jjh") : h > 0.62 ? M.slice(2) : h < 0.25 ? "Jjh" : M.slice(1, 4))) }),
  ]
  // armored ceramic/brass cuirass chest over a clearly pinched dark iron waist piston (breaks human silhouette into true relic plates)
  const chestZ0 = F.waist + (heavy ? Math.min(3.05, (F.top - F.waist) * 0.36) : 1.35)
  const showFurnace = !W?.torso || W.torso.key === "harness"
  const chestN = heavy ? pure({ chestZ0, top: F.top }, (z, a) => {
    const t = Math.max(0, Math.min(1, (z - chestZ0) / Math.max(1, top - chestZ0)))
    const swell = Math.sin(Math.PI * t)
    return 0.68 + 0.56 * swell + (Math.cos(a) > 0 ? 0.24 * Math.cos(a) * swell : 0)
  }) : 0.42
  const bigChest = (F.top - chestZ0) >= 6.5
  const chest = F.wrap(chestZ0, F.top, chestN, { paint: pure({ M, P, V, heavy, showFurnace, bigChest, centaur: !!F.centaur }, (h, a, out) => {
    if (!out) return "J"
    const aa = Math.abs(a)
    if (centaur) {
      // smooth sculpted cream-porcelain automaton bodice framed by riveted antique-brass collar, waist girdle and twin front chest-straps (no chest furnace)
      if (h < 0.16 || h > 0.86) return M.slice(1, 4)
      if (aa < 0.92 && Math.abs(aa - 0.56) < 0.14) return M.slice(1, 4)
      if (aa > 1.38 && aa < 1.66) return M.slice(0, 3)
      return P
    }
    if (!heavy) {
      const rCore = Math.hypot(a * 2.55, (h - 0.50) * 3.05)
      if (rCore < 0.94 && a > -1.2 && a < 1.2) {
        if (rCore > 0.62) return h > 0.48 ? M.slice(2) : M.slice(1, 4)
        return Math.abs(Math.sin(a * 26)) < 0.18 ? "J" : V
      }
      if (h < 0.14 || h > 0.88) return M.slice(1, 4)
      if (aa > 1.35 && aa < 1.65) return M.slice(0, 3)
      return P
    }
    // backup luminous magic reactor core behind the 3D containment ring so no porcelain leaks through at grazing angles
    if (showFurnace && aa < 0.72 && Math.hypot(a * 2.15, (h - 0.45) * 2.65) < 0.64) {
      const rB = Math.hypot(a * 2.15, (h - 0.45) * 2.65)
      return rB < 0.36 ? V[2] : rB < 0.54 ? V[1] : V[0]
    }
    // heavy porcelain barrel breastplate: smooth bright ceramic with crisp gleaming brass upper/lower borders and dark armpit seam lines
    if (h < 0.13 || h > 0.88) return "hHY"
    if (aa > 1.40 && aa < 1.62) return "Jjh"
    return P
  }) })
  // real 3D sculpted circular antique-brass magic reactor housing (containment ring with 4 cardinal lock-clamps + unobstructed concentric glowing energy core)
  const furnaceParts = heavy && showFurnace ? (() => {
    const zCore = chestZ0 + (F.top - chestZ0) * 0.45
    const [sx, sy] = F.shiftAt(zCore)
    const rFront = F.trunk(zCore, 0, 1.48)
    const fcx = j.pelvis[0] + sx + j.f[0] * rFront, fcy = j.pelvis[1] + sy + j.f[1] * rFront
    const rRing = bigChest ? 2.45 : 1.80
    const ring = sdf.torus(rRing, 0.52).rotate(90, "x").rotate(yaw, "z").at(fcx + j.f[0] * 0.42, fcy + j.f[1] * 0.42, zCore)
      .paint(pure({ fcx, fcy, zCore, rx: j.r[0], ry: j.r[1], rRing }, (q) => {
        const lat = Math.abs((q[0] - fcx) * rx + (q[1] - fcy) * ry), dz = Math.abs(q[2] - zCore)
        // subtle 4-way cardinal bronze containment clamps at N/S/E/W of the circular reactor bezel
        if ((lat < 0.45 && dz > rRing * 0.72) || (dz < 0.45 && lat > rRing * 0.72)) return "Jjh"
        return "jhHY"
      }))
    // note: sdf.cylinder spans z in [0, h], so shift by -h/2 before rotating +90x so the luminous magic reactor orb faces forward cleanly inside the brass containment ring
    const core = sdf.cylinder(rRing * 0.88, 0.92).at(0, 0, -0.46).rotate(90, "x").rotate(yaw, "z").at(fcx + j.f[0] * 0.34, fcy + j.f[1] * 0.34, zCore)
      .paint(pure({ fcx, fcy, zCore, rx: j.r[0], ry: j.r[1], rIn: rRing * 0.86, V }, (q) => {
        const lat = (q[0] - fcx) * rx + (q[1] - fcy) * ry, dz = q[2] - zCore
        const rd = Math.hypot(lat, dz) / rIn
        if (rd < 0.54) return V[2]
        if (rd < 0.84) return V[1]
        return V[0]
      }))
    return [ring, core]
  })() : []
  // flat-ended flared ceramic bell-cone helper (frustum ends cleanly perpendicular at p0 & p1 so armor bells never bulge over mechanical wrists, knees, or ankles)
  const bellCone = (p0, p1, rA, rB, paintFn) => j.frustum(p0, p1, rA, rB, paintFn)
  // visibly pinched dark mechanical waist core connecting cuirass to hip chassis
  const waistPiston = F.wrap(F.waist - 0.2, chestZ0 + 0.25, heavy ? -0.82 : -0.55, { paint: pure({ heavy }, (h, a, out) => (!out ? "J" : heavy ? (Math.floor(h * 5) % 2 ? "Jj" : "Jjh") : Math.floor(h * 5) % 2 ? "Jjh" : "jhH")) })
  const pelvis = F.wrap(F.crotch - 0.3, F.waist + 0.15, heavy ? 0.28 : 0.18, { paint: pure({ M, P, heavy }, (h, a, out) => (!out ? "J" : heavy ? (h > 0.72 ? "hHY" : Math.abs(a) < 0.42 ? P : "Jjh") : h > 0.72 ? M.slice(1, 4) : Math.abs(a) < 0.42 ? P : M.slice(0, 3))) })
  // articulated mechanical legs: six arching spider legs (F.arachnid), four quadruped legs + barrel croup (F.centaur), or bipedal struts + sabatons/talons
  const metalLimbs = F.mech === "metal"
  let centaurCroup = null
  const legs = F.arachnid ? (() => {
    const pv = j.pelvis, f = j.f, r = j.r, zScale = Math.max(0.25, Math.min(1.15, pv[2] / 20.5))
    const pt = (fw, sd, z) => [pv[0] + f[0] * fw + r[0] * sd, pv[1] + f[1] * fw + r[1] * sd, z]
    // alternating tripod gait driven by j.legs stride/lift so arachnids walk, run, and collapse cleanly
    const step = [0, 1].map((g) => {
      const L = j.legs[g], dx = L.ankle[0] - pv[0], dy = L.ankle[1] - pv[1]
      return [Math.max(-5, Math.min(5, dx * f[0] + dy * f[1])) * 0.56, Math.max(0, L.ankle[2] - F.ankle) * 0.72]
    })
    // 3 sleek, symmetrically fanned spider-leg pairs per side [hipF, hipS, hipDz, kneeF, kneeS, kneeDz, midF, midS, midZ, tipF, tipS]
    // calibrated to the GLB's balanced hexapod fan (D/W ~ 0.7) so all 6 slender arched legs separate cleanly in S, SW, W, NW, N, NE, E, SE with zero 45-degree eclipsing
    const SPEC = [
      [1.4, 2.8, -0.5, 5.4, 6.8, 2.4, 7.4, 9.0, 11.4, 6.4, 7.6],
      [-0.2, 3.0, -0.8, -0.2, 8.8, 2.0, -0.2, 11.8, 10.8, -0.2, 10.2],
      [-1.8, 2.6, -1.2, -6.8, 5.2, 1.0, -9.6, 6.6, 10.2, -8.2, 5.4],
    ]
    // build each of the 6 spider legs as its own independent part (leg0..leg5) so rig3d draws crisp separating depth lines between adjacent legs in every view, with true per-leg depth shading and uniform slender silhouette
    const legParts = []
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const sd = sideIdx ? 1 : -1
      SPEC.forEach(([hf, hs, hdz, kf, ks, kdz, mf, ms, mz, tf, ts], idx) => {
        const legStrike = !!(F.pose?.kick || F.pose?.knee)
        const kickLeg = !!(legStrike && sideIdx === 1 && idx === 0)
        const kMode = F.pose?.kickMode
        const stF = legStrike ? (kickLeg ? Math.min(11.5, Math.max(0, step[1][0] * (kMode === "low" ? 2.1 : 2.8))) : 0) : step[(sideIdx + idx) % 2][0]
        const stU = legStrike ? (kickLeg ? Math.min(kMode === "low" ? 3.5 : kMode === "high" ? 9.5 : 7.5, step[1][1] * (kMode === "low" ? 0.55 : kMode === "high" ? 0.85 : 0.72)) : 0) : step[(sideIdx + idx) % 2][1]
        const hip = pt(hf, sd * hs, pv[2] + hdz * zScale)
        const sideK = kickLeg ? (kMode === "round" || kMode === "low" ? -0.45 : 0.35) : 1
        const knee = pt(kf + stF * (kickLeg ? (F.pose?.knee ? 1.05 : 0.58) : 0.40), sd * (kickLeg ? ks * 0.52 : ks), pv[2] + kdz * zScale + stU * (kickLeg ? (F.pose?.knee ? 0.85 : 0.35) : 0.45))
        const mid = pt(mf + stF * (kickLeg ? (F.pose?.knee ? 0.35 : 1.08) : 0.76), sd * (kickLeg ? ms * sideK : ms), mz * zScale + stU * (kickLeg ? (F.pose?.knee ? 0.55 : 0.85) : 0.75))
        const tip = pt(tf + stF * (kickLeg ? (F.pose?.knee ? 0.10 : 1.42) : 1), sd * (kickLeg ? ts * sideK : ts), Math.max(0.22, stU * (kickLeg ? (F.pose?.knee ? 0.65 : 1.05) : 1)))
        const far = j.depth(mid) < j.depth(pv) - 0.8
        const mMat = far ? Mdim : M, jMat = far ? "Jjh" : Mdark
        legParts.push([
          j.limb(hip, knee, 0.56, 0.50, pure({ mMat, jMat }, (h) => (h < 0.22 || h > 0.78 ? jMat : mMat))),
          j.ball(knee, [0.78, 0.78, 0.74], mMat),
          j.limb(knee, mid, 0.50, 0.42, pure({ mMat, jMat }, (h) => (h < 0.18 || h > 0.82 ? jMat : mMat))),
          j.ball(mid, [0.62, 0.62, 0.58], mMat),
          j.limb(mid, tip, 0.40, 0.25, pure({ mMat, jMat }, (h) => (h < 0.20 || h > 0.76 ? jMat : mMat))),
        ])
      })
    }
    // continuous segmented mechanical arachnid abdomen & suspended central bronze anchor spire as its own part (leg6): connects solidly from the pelvis all the way down to the sharp anchor needle (tucked strictly inside skirts/surcoats when robed, and reading as an articulated clockwork ballast spire when unrobed/armored) while sharing the exact pendulum swing & trail of the gown during walk
    const moving = !!(F.pose?.trail || F.pose?.sway), dt = moving ? 0.92 : 0
    const tf = moving ? -(0.3 + 1.1 * (F.pose.trail ?? 0)) * dt : 0, ts = moving ? 0.9 * (F.pose.sway ?? 0) * dt : 0
    const pendAt = (down) => {
      const d15 = down * Math.sqrt(down)
      return [pv[0] + f[0] * tf * down + r[0] * ts * d15, pv[1] + f[1] * tf * down + r[1] * ts * d15]
    }
    const scFall = Math.min(1, Math.max(0.25, pv[2] / 18))
    const zHem = pv[2] + 1.4 - 16.2 * scFall
    const zPel = pv[2] - 0.6 * scFall, zMid = pv[2] - 5.6 * scFall, zLow = pv[2] - 10.6 * scFall
    const zCollar = zHem - 0.1 * scFall, zBot = Math.max(0.25, zHem - 4.3 * scFall)
    const [px0, py0] = pendAt(0.12), [px1, py1] = pendAt(0.42), [px2, py2] = pendAt(0.74)
    const [mx, my] = pendAt(1.0), [lx, ly] = pendAt(1.16), [bx, by] = pendAt(1.24)
    legParts.push([
      sdf.capsule([px0, py0, zPel], [px1, py1, zMid], 2.05 * scFall, 1.52 * scFall).paint(pure({ M, Mdark }, (q) => (Math.floor(q[2] * 0.65) % 2 ? M : Mdark))),
      sdf.sphere(1.68 * scFall).at(px1, py1, zMid).mat(Mdark),
      sdf.capsule([px1, py1, zMid], [px2, py2, zLow], 1.46 * scFall, 0.90 * scFall).mat(M),
      sdf.capsule([px2, py2, zLow], [mx, my, zCollar], 0.86 * scFall, 0.54).mat(M),
      sdf.capsule([mx, my, zCollar], [bx, by, zBot], 0.52, 0.18).mat(M),
      sdf.sphere(0.74).at(mx, my, zCollar).mat(M),
      sdf.sphere(0.48).at(lx, ly, zHem - 2.35 * scFall).mat(M),
    ])
    return legParts
  })() : F.centaur ? (() => {
    const pv = j.pelvis, f = j.f, r = j.r, zScale = Math.max(0.28, Math.min(1.15, pv[2] / 19.5))
    const pt = (fw, sd, z) => [pv[0] + f[0] * fw + r[0] * sd, pv[1] + f[1] * fw + r[1] * sd, z]
    // diagonal quadruped trot gait driven by j.legs stride/lift (front-L + hind-R paired, front-R + hind-L paired)
    const step = [0, 1].map((g) => {
      const L = j.legs[g], dx = L.ankle[0] - pv[0], dy = L.ankle[1] - pv[1]
      return [Math.max(-4.5, Math.min(4.5, dx * f[0] + dy * f[1])) * 0.62, Math.max(0, L.ankle[2] - F.ankle) * 0.78]
    })
    const zBar = pv[2] - 2.15 * zScale
    // horizontal quadruped barrel body + smooth arched porcelain saddle-deck + curved porcelain rear croup/haunch dome
    const barF = pt(0.55, 0, zBar), barR = pt(-13.2, 0, zBar)
    const barrel = sdf.capsule(barF, barR, 3.65, 3.78).paint(pure({ px: pv[0], py: pv[1], fx: f[0], fy: f[1], zBar, M, Mdark, P }, (q, n) => {
      const along = (q[0] - px) * fx + (q[1] - py) * fy, dz = q[2] - zBar
      if (dz > 1.35) return dz < 1.85 ? M.slice(1, 4) : P
      if (n[2] < -0.45) return "Jjh"
      return Math.floor((along + 16) * 0.62) % 2 ? M : Mdark
    }))
    // curved ivory porcelain rear rump/croup carapace draping cleanly over the hind haunches with brass lower trim
    const croupCx = pt(-14.0, 0, zBar - 0.15)
    const rearDome = sdf.ellipsoid([4.35, 4.35, 3.85]).at(croupCx)
      .intersect(sdf.plane([0, 0, -1], -(zBar - 2.95)))
      .paint(pure({ zBar, M, P }, (q, n) => (q[2] < zBar - 2.25 ? M.slice(1, 4) : n[2] < -0.35 ? "Jjh" : P)))
    // smooth front breastplate transition linking the upright humanoid pelvis into the quadruped chest
    const chestHub = sdf.ellipsoid([3.45, 3.45, 3.15]).at(pt(0.65, 0, zBar + 0.55)).paint(pure({ zBar, M, Mdark }, (q) => (q[2] > zBar + 1.4 ? M.slice(1, 4) : Mdark)))
    centaurCroup = [barrel, rearDome, chestHub]
    // 4 articulated mechanical quadruped legs: sleek front pair (fw=+0.35, sd=±2.65) and wider hind pair (fw=-13.0, sd=±4.35) so all 4 legs separate cleanly in S, SW, W, NW, N, NE, E, SE
    const LEGS4 = [
      { fw: 0.35, sd: -2.65, g: 0 }, // front-left
      { fw: 0.35, sd: 2.65, g: 1 },  // front-right
      { fw: -13.0, sd: -4.35, g: 1 }, // hind-left (diagonal pair with front-right)
      { fw: -13.0, sd: 4.35, g: 0 },  // hind-right (diagonal pair with front-left)
    ]
    const legParts = LEGS4.map(({ fw, sd, g }, legIdx) => {
      const legStrike = !!(F.pose?.kick || F.pose?.knee)
      const kickLeg = !!(legStrike && legIdx === 1)
      const kMode = F.pose?.kickMode
      const [stF, stU] = legStrike ? (kickLeg
        ? [Math.min(11.5, Math.max(0, step[1][0] * (F.pose?.knee ? 2.4 : kMode === "low" ? 3.2 : 4.0))),
           Math.min(kMode === "low" ? 4.0 : 10.5, step[1][1] * (kMode === "low" ? 0.55 : kMode === "high" || kMode === "round" ? 1.15 : 1.0))]
        : [0, 0]) : step[g]
      const hip = pt(fw, sd, zBar - 0.15)
      const knee = pt(fw + stF * (kickLeg ? (F.pose?.knee ? 1.05 : 0.62) : 0.56) + (stU > 0.25 ? 0.75 : 0), sd * (kickLeg && (kMode === "round" || kMode === "low") ? 0.45 : 1), 9.65 * zScale + stU * (kickLeg ? (F.pose?.knee ? 0.92 : 0.68) : 0.52))
      const ank = pt(fw + stF * (kickLeg ? (F.pose?.knee ? 0.22 : 1.12) : 0.96), sd * (kickLeg ? (kMode === "round" || kMode === "low" ? -0.25 : 0.70) : 1), Math.max(2.15, 2.15 * zScale + stU * (kickLeg && F.pose?.knee ? 0.72 : 1)))
      const far = j.depth(knee) < j.depth(pt(fw, 0, knee[2])) - 0.55
      const mMat = far ? Mdim : M, pMat = far ? Pdim : P, jDark = far ? "Jj" : "Jjh", bTrim = far ? "jhH" : "hHY"
      // sculpted cream-porcelain rounded upper thigh fairing hugging the upper thigh shaft
      const thTop = lerp(hip, knee, 0.08), thBot = lerp(hip, knee, 0.58)
      const thighShell = sdf.capsule(thTop, thBot, 1.88, 1.62).paint(pure({ pMat, mMat, bTrim, zT: thTop[2], zB: thBot[2] }, (q) => (q[2] > zT - 0.45 ? bTrim : q[2] < zB + 0.45 ? mMat : pMat)))
      // flared conical porcelain greave / lower shin casing with brass top & bottom rims
      const grTop = lerp(knee, ank, 0.18), grBot = lerp(knee, ank, 0.86)
      const greave = bellCone(grTop, grBot, 1.18, 1.66, pure({ pMat, bTrim }, (h) => (h < 0.14 || h > 0.84 ? bTrim : pMat)))
      // solid tiered antique-brass trapezoidal hoof-block planted flat on the ground with pale porcelain front toe bevel
      const zSole = Math.max(0.0, stU), hHoof = Math.max(2.25, ank[2] - zSole + 0.35)
      const fr = frame([ank[0], ank[1], zSole], f, UP)
      const sdBox3 = pure({}, (dx, dy, dz3, rad) => Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz3, 0)) + Math.min(Math.max(dx, dy, dz3), 0) - rad)
      const hoof = inFrame(fr, [-2.15, 2.45], [-0.08, hHoof + 0.25], [-2.10, 2.10],
        pure({ hHoof, sdBox3 }, (t, s, w) => {
          const u = Math.max(0, Math.min(1, s / hHoof))
          const hw = 1.92 - 0.50 * u, lf = 2.15 - 0.65 * u, lb = 1.82 - 0.42 * u
          const cx = (lf - lb) * 0.5, rx = (lf + lb) * 0.5
          return sdBox3(Math.abs(t - cx) - (rx - 0.24), Math.abs(s - hHoof * 0.5) - (hHoof * 0.5 - 0.22), Math.abs(w) - (hw - 0.24), 0.24)
        }),
        pure({ hHoof, mMat, pMat, jDark, bTrim }, (t, s, w) => {
          if (s < 0.58) return jDark
          if (t > 0.85 && s > 0.72 && s < hHoof * 0.86 && Math.abs(w) < 1.15) return pMat
          if (s > hHoof * 0.78) return bTrim
          return mMat
        }))
      return [
        j.ball(hip, [1.85, 1.85, 1.72], jDark),
        thighShell,
        j.limb(hip, knee, 1.18, 1.06, mMat),
        j.ball(knee, [1.38, 1.38, 1.30], bTrim),
        j.limb(knee, ank, 0.96, 1.04, jDark),
        greave,
        hoof,
      ]
    })
    return legParts
  })() : j.legs.map((L, i) => {
    const far = i === F.farLeg, mMat = far ? Mdim : M, pMat = metalLimbs ? mMat : (far ? Pdim : P), jMat = far ? "Jjh" : Mdark
    const jDark = far ? "Jj" : "Jjh", bTrim = far ? "jhH" : "hHY"
    const r0 = R.leg[0] * (heavy ? 0.92 : 0.78), r1 = R.leg[1] * (heavy ? 0.86 : 0.70), r2 = R.leg[2] * (heavy ? 0.84 : 0.64)
    const ff = unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0]), side = [-ff[1], ff[0], 0]
    const dz = footDz(F, L)
    const buildFoot = () => {
      if (customFoot) return []
      const hBoot = Math.max(heavy ? 2.40 : 2.15, L.ankle[2] - dz + (heavy ? 0.88 : 0.35)), wFoot = R.foot[0] * (heavy ? 1.08 : 0.86), lToe = R.foot[1] * (heavy ? 1.20 : 1.22)
      if (F.digi) {
        // delicate sculpted mechanical avian raptor talons attached directly to L.ankle (lifting smoothly with footZ during walk/run strides — zero floor-pinned gap!)
        const footZ = Math.max(0, L.ankle[2] - F.ankle)
        const o = [L.ankle[0], L.ankle[1], footZ + 0.88]
        const slim = R.leg[2] < 1.1
        const toe = (ang, len, archZ, rA, rB) => {
          const c = Math.cos(ang), s = Math.sin(ang), d = [ff[0] * c + side[0] * s, ff[1] * c + side[1] * s, 0]
          const kn = [o[0] + d[0] * (len * 0.56), o[1] + d[1] * (len * 0.56), footZ + archZ]
          const tip = [o[0] + d[0] * len, o[1] + d[1] * len, footZ + 0.22]
          return sdf.union(
            sdf.capsule(o, kn, rA, rB * 1.08),
            sdf.capsule(kn, tip, rB * 1.04, rB * 0.58),
            sdf.sphere(rB * 1.15).at(kn),
            { smooth: 0.10 }
          )
        }
        const tA = slim ? 0.44 : 0.54, tB = slim ? 0.28 : 0.34
        return [sdf.union(
          sdf.capsule(L.ankle, o, slim ? 0.74 : 0.88, slim ? 0.76 : 0.90),
          sdf.sphere(slim ? 0.94 : 0.96).at(o),
          toe(0, lToe * 1.42, 0.92, tA, tB),
          toe(-0.60, lToe * 1.18, 0.80, tA * 0.90, tB * 0.92),
          toe(0.60, lToe * 1.18, 0.80, tA * 0.90, tB * 0.92),
          toe(Math.PI, lToe * 0.78, 0.68, tA * 0.84, tB * 0.88),
          { smooth: 0.10 }
        ).paint(pure({ zClaw: footZ + 0.56, zHub: footZ + 1.02, mMat, bTrim, jDark, slim }, (q) => (
          slim ? (q[2] > zHub ? bTrim : q[2] < zClaw ? jDark : mMat) : (q[2] < zClaw ? mMat.slice(0, 3) : bTrim)
        )))]
      }
      // sculpted mechanical sabaton boot: flat grounded sole, stepped square rear heel block, arched instep gap, sloped wedge forefoot with beveled chisel toe (clean domed porcelain shell + dark armored toe-bumper + brass trim on heavy golems)
      const fr = frame([L.ankle[0], L.ankle[1], dz], ff, UP)
      const sdBox3 = pure({}, (dx, dy, dz3, r) => Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz3, 0)) + Math.min(Math.max(dx, dy, dz3), 0) - r)
      const sab = inFrame(fr, [-1.9, lToe + 0.2], [-0.1, hBoot + 0.2], [-wFoot - 0.2, wFoot + 0.2],
        pure({ hBoot, wFoot, lToe, sdBox3, heavy }, (t, s, w) => {
          // stepped square rear mechanical heel block (t in [-1.72, -0.32], flat sole at s = 0)
          const dHeel = sdBox3(Math.abs(t + 1.02) - 0.62, Math.abs(s - hBoot * 0.34) - (hBoot * 0.34 - 0.12), Math.abs(w) - (wFoot * 0.78 - 0.12), 0.12)
          // tapered armored forefoot wedge sloping from ankle down to beveled chisel toe with clean arched instep cutout
          const u = Math.max(0, Math.min(1, (t + 0.35) / (lToe + 0.35)))
          const hTop = hBoot * ((heavy ? 1.04 : 0.94) - (heavy ? 0.34 : 0.52) * u), wCur = wFoot * ((heavy ? 1.00 : 0.92) - 0.14 * u), sLo = (!heavy && t > -0.26 && t < 0.62) ? 0.56 : 0.0
          const dFore = sdBox3(Math.abs(t - (lToe - 0.35) * 0.5) - ((lToe + 0.35) * 0.5 - 0.14), Math.abs(s - (hTop + sLo) * 0.5) - (Math.max(0.24, (hTop - sLo) * 0.5) - 0.12), Math.abs(w) - (wCur - 0.14), 0.12)
          return Math.min(dHeel, dFore)
        }),
        (t, s) => {
          if (s < 0.45) return "J"
          if (heavy) {
            if (t > lToe * 0.60) return far ? "Jjh" : "JjhH"
            if (t < -0.25 && s < hBoot * 0.62) return jDark
            if (s < hBoot * 0.34) return bTrim
            return pMat
          }
          if (t < -0.22 && s < hBoot * 0.66) return far ? "Jjh" : "JjhH"
          return mMat
        })
      // transverse circular mechanical ankle hinge-drum with dark recessed side axle hub
      const aL = [L.ankle[0] - side[0] * (wFoot * 0.84), L.ankle[1] - side[1] * (wFoot * 0.84), L.ankle[2]]
      const aR = [L.ankle[0] + side[0] * (wFoot * 0.84), L.ankle[1] + side[1] * (wFoot * 0.84), L.ankle[2]]
      const chunkyFoot = !heavy && metalLimbs && R.leg[0] >= 2.0
      const drum = sdf.capsule(aL, aR, r2 * (heavy || chunkyFoot ? 0.86 : 1.18), r2 * (heavy || chunkyFoot ? 0.86 : 1.18)).paint(pure({ ax: L.ankle[0], ay: L.ankle[1], az: L.ankle[2], sx: side[0], sy: side[1], wFoot, mMat, jDark, heavy }, (q) => {
        const dx = q[0] - ax, dy = q[1] - ay, dz2 = q[2] - az, along = Math.abs(dx * sx + dy * sy)
        const rad = Math.hypot(dx - sx * (dx * sx + dy * sy), dy - sy * (dx * sx + dy * sy), dz2)
        return along > wFoot * 0.68 && rad < 0.45 ? "J" : heavy ? jDark : mMat
      }))
      return [sab, drum]
    }
    const mechFoot = buildFoot()
    if (F.digi) {
      const { stifle, hock } = digiJoints(F, L)
      // slender clockwork mechanical avian legs: articulated dark-iron joint collars + cool metallic brass piston tubes + proud circular brass hinge-hubs (never plain yellow bird sticks, always >= 0.78px continuous radius so shins never drop pixels)
      const slim = R.leg[2] < 1.1
      const rTh = slim ? 0.88 : Math.max(1.04, r0 * 0.92), rSt = slim ? 0.82 : Math.max(0.98, r1 * 0.94), rHk = slim ? 0.80 : Math.max(0.92, r2 * 1.10), rAnk = slim ? 0.78 : Math.max(0.88, r2 * 1.04)
      const gShin = slim ? (far ? "JjhH" : "jhHY") : (far ? "jhH" : "hHY")
      const collar = slim ? jDark : mMat.slice(0, 3)
      const hub = slim ? (far ? "jhH" : "hHY") : bTrim
      return [
        j.limb(L.hip, stifle, rTh, rSt, pure({ gShin, collar }, (h) => (h < 0.20 || h > 0.80 ? collar : gShin))),
        j.ball(stifle, [rSt * (slim ? 1.24 : 1.08), rSt * (slim ? 1.24 : 1.08), rSt * (slim ? 1.18 : 1.04)], hub),
        j.limb(stifle, hock, rSt * 0.96, rHk, pure({ gShin, collar }, (h) => (h < 0.18 || h > 0.82 ? collar : gShin))),
        j.ball(hock, [rHk * (slim ? 1.28 : 1.14), rHk * (slim ? 1.30 : 1.18), rHk * (slim ? 1.22 : 1.10)], hub),
        j.limb(hock, L.ankle, rHk * 0.98, rAnk, pure({ gShin, collar }, (h) => (h < 0.18 || h > 0.82 ? collar : gShin))),
        ...mechFoot,
      ]
    }
    if (heavy) {
      // heavy ceramic golem legs: exposed dark iron mechanical thigh piston + compact flat-ended porcelain hip-cuff, crisp dark knee hinge + bold protruding ivory kneecap dome, flat-ended flared porcelain bell-greave with brass cuff lip, crisp dark mechanical ankle recess, and heavy domed sabaton boot
      const tPlate0 = lerp(L.hip, L.knee, 0.04), tPlate1 = lerp(L.hip, L.knee, 0.52)
      const gTop = lerp(L.knee, L.ankle, 0.22), gBot = lerp(L.knee, L.ankle, 0.84)
      return [
        j.limb(L.hip, L.knee, r0 * 0.74, r1 * 0.66, jDark),
        bellCone(tPlate0, tPlate1, r0 * 0.94, r1 * 0.88, pure({ pMat, bTrim }, (h) => (h > 0.74 ? bTrim : pMat))),
        j.ball(L.knee, [r1 * 0.94, r1 * 0.94, r1 * 0.90], jDark),
        j.ball([L.knee[0] + ff[0] * 0.95, L.knee[1] + ff[1] * 0.95, L.knee[2] + 0.15], [r1 * 1.06, r1 * 1.06, r1 * 1.02], pure({ pMat, bTrim }, (h) => (h < 0.24 ? bTrim : pMat))),
        j.limb(L.knee, L.ankle, r1 * 0.68, r2 * 0.70, jDark),
        bellCone(gTop, gBot, r1 * 0.90, r2 * 1.48, pure({ pMat, bTrim }, (h) => (h > 0.76 ? bTrim : pMat))),
        ...(customFoot ? [j.ball(L.ankle, [r2 * 1.24, r2 * 1.24, r2 * 1.16], bTrim)] : []),
        ...mechFoot,
      ]
    }
    const chunkyMech = !heavy && metalLimbs && R.leg[0] >= 2.0
    if (chunkyMech) {
      // sleek articulated bronze legs with a flush brass knee-hinge collar (zero oversized bulging knee lumps during walk/run/combat)
      return [
        j.limb(L.hip, L.knee, r0 * 0.90, r1 * 0.86, jDark),
        j.ball(L.knee, [r1 * 0.95, r1 * 0.95, r1 * 0.92], bTrim),
        j.limb(L.knee, L.ankle, r1 * 0.86, r2 * 0.84, jDark),
        ...(customFoot ? [j.ball(L.ankle, [r2 * 1.10, r2 * 1.10, r2 * 1.06], bTrim)] : []),
        ...mechFoot,
      ]
    }
    return [
      j.limb(L.hip, L.knee, r0, r1, pure({ pMat, jMat, jDark, metalLimbs }, (h) => (h < 0.22 || h > 0.78 ? jDark : metalLimbs ? jMat : pMat))),
      j.ball(L.knee, [r1 * 1.28, r1 * 1.28, r1 * 1.22], bTrim),
      j.limb(L.knee, L.ankle, r1 * 0.94, r2, pure({ pMat, jDark, mMat, metalLimbs }, (h) => (h < 0.20 || h > 0.80 ? jDark : metalLimbs ? mMat : pMat))),
      ...(customFoot ? [j.ball(L.ankle, [r2 * 1.24, r2 * 1.24, r2 * 1.16], bTrim)] : []),
      ...mechFoot,
    ]
  })
  // articulated mechanical arms: proud shoulder domes, dark upper-arm struts, elbow hinge-balls, flat-ended flared porcelain bell-gauntlets + crisp dark wrist + sculpted ceramic-and-iron golem hands with distinct thumb on heavy golems
  const arms = Object.fromEntries(j.arms.map((A, i) => {
    const far = i === F.farArm, mMat = far ? Mdim : M, pMat = metalLimbs ? mMat : (far ? Pdim : P), jMat = far ? "Jjh" : Mdark
    const jDark = far ? "Jj" : "Jjh", bTrim = far ? "jhH" : "hHY"
    const r0 = R.arm[0] * 0.96, r1 = R.arm[1] * 0.88, r2 = R.arm[2] * 0.96
    const d = unit(A.hand.map((v, e) => v - A.elbow[e])), at = (l) => A.hand.map((v, e) => v + d[e] * l)
    if (heavy) {
      const out = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0])
      const fwd = unit([j.f[0], j.f[1], 0])
      const rh = R.hand
      const gTop = lerp(A.elbow, A.hand, 0.14), gBot = lerp(A.elbow, A.hand, 0.86)
      // sculpted porcelain dorsal knuckle-plate over dark articulated mechanical palm, curled fingers with brass joints, and separate forward-inward thumb
      const d0 = at(0.56 * rh), d1 = at(1.52 * rh)
      const dorsal = j.limb([d0[0] + out[0] * 0.34 * rh, d0[1] + out[1] * 0.34 * rh, d0[2]], [d1[0] + out[0] * 0.38 * rh, d1[1] + out[1] * 0.38 * rh, d1[2]], rh * 0.94, rh * 0.88, pure({ pMat, bTrim }, (h) => (h > 0.72 ? bTrim : pMat)))
      const p0 = at(0.46 * rh), p1 = at(1.44 * rh)
      const palm = j.limb([p0[0] - out[0] * 0.18 * rh, p0[1] - out[1] * 0.18 * rh, p0[2]], [p1[0] - out[0] * 0.18 * rh, p1[1] - out[1] * 0.18 * rh, p1[2]], rh * 0.84, rh * 0.80, jDark)
      const pKnuck = [p1[0] + fwd[0] * 0.08 * rh, p1[1] + fwd[1] * 0.08 * rh, p1[2]]
      const pFing = [pKnuck[0] + d[0] * 0.82 * rh - out[0] * 0.56 * rh + fwd[0] * 0.30 * rh, pKnuck[1] + d[1] * 0.82 * rh - out[1] * 0.56 * rh + fwd[1] * 0.30 * rh, pKnuck[2] + d[2] * 0.82 * rh]
      const tBase = at(0.68 * rh), tTip = at(1.66 * rh)
      const thumb0 = [tBase[0] + fwd[0] * 0.52 * rh - out[0] * 0.42 * rh, tBase[1] + fwd[1] * 0.52 * rh - out[1] * 0.42 * rh, tBase[2]]
      const thumb1 = [tTip[0] + fwd[0] * 0.98 * rh - out[0] * 0.92 * rh, tTip[1] + fwd[1] * 0.98 * rh - out[1] * 0.92 * rh, tTip[2]]
      return [`arm${i}`, [
        j.ball(A.sh, [r0 * 1.24, r0 * 1.24, r0 * 1.18], pMat),
        j.limb(A.sh, A.elbow, r0 * 0.58, r1 * 0.54, jDark),
        j.ball(A.elbow, [r1 * 0.92, r1 * 0.92, r1 * 0.88], bTrim),
        bellCone(gTop, gBot, r1 * 0.94, r2 * 1.52, pure({ pMat, bTrim }, (h) => (h > 0.76 ? bTrim : pMat))),
        j.limb(lerp(A.elbow, A.hand, 0.72), at(0.52 * rh), r2 * 0.58, r2 * 0.56, jDark),
        dorsal,
        palm,
        j.limb(pKnuck, pFing, rh * 0.84, rh * 0.56, pure({ bTrim, jDark }, (h) => (h > 0.24 && h < 0.54 ? bTrim : jDark))),
        j.limb(thumb0, thumb1, rh * 0.48, rh * 0.34, pure({ bTrim, jDark }, (h) => (h < 0.48 ? bTrim : jDark))),
      ]]
    }
    const chunkyMech = !heavy && metalLimbs && R.leg[0] >= 2.2
    if (chunkyMech) {
      const fist = j.limb(at(-0.15), at(1.65 * R.hand), R.hand * 1.02, R.hand * 0.98, pure({ bTrim, jDark }, (h) => (h < 0.30 ? bTrim : jDark)))
      return [`arm${i}`, [
        j.ball(A.sh, [r0 * 1.18, r0 * 1.18, r0 * 1.12], jDark),
        j.limb(A.sh, A.elbow, r0 * 0.78, r1 * 0.74, jDark),
        j.ball(A.elbow, [r1 * 1.16, r1 * 1.16, r1 * 1.10], bTrim),
        j.limb(A.elbow, A.hand, r1 * 0.88, r2 * 1.06, pure({ bTrim, jDark }, (h) => (h > 0.74 ? bTrim : jDark))),
        fist,
      ]]
    }
    const slimArm = !heavy && !metalLimbs && R.arm[1] < 0.95
    const gauntlet = j.limb(at(-0.2), at(1.75 * R.hand), R.hand * 1.06, R.hand * 1.04, pure({ mMat, jDark, bTrim, slimArm, far }, (h) => (
      slimArm ? (h < 0.30 ? bTrim : jDark) : (h > 0.65 ? (far ? "Jjh" : "jhH") : mMat)
    )))
    return [`arm${i}`, [
      j.ball(A.sh, [r0 * 1.16, r0 * 1.16, r0 * 1.12], mMat),
      j.limb(A.sh, A.elbow, r0 * 0.84, r1 * 0.80, metalLimbs ? mMat : jDark),
      j.ball(A.elbow, [r1 * (slimArm ? 1.24 : 0.98), r1 * (slimArm ? 1.24 : 0.98), r1 * (slimArm ? 1.20 : 0.94)], metalLimbs ? jMat : bTrim),
      j.limb(A.elbow, A.hand, r1 * 0.90, r2 * 1.06, pure({ pMat, mMat, jMat, jDark, metalLimbs }, (h) => (h < 0.16 || h > 0.84 ? (metalLimbs ? jMat : jDark) : pMat))),
      gauntlet,
    ]]
  }))
  return {
    ...Object.fromEntries(legs.map((ps, i) => [`leg${i}`, ps])),
    ...(centaurCroup ? { croup: centaurCroup } : {}),
    body: [chest, ...furnaceParts, waistPiston, pelvis],
    ...arms,
    neck,
  }
}
// the bare mannequin: skin, short drawers and a sleeveless undershirt in undyed linen, the neck (or sculpted 3D bones when F.bony, or articulated chassis when F.mech)
const bare = (F, W) => {
  if (F.bony) return bareSkeleton(F, W)
  if (F.mech) return bareAutomaton(F, W)
  const { j, R } = F, hoofed = W?.feet?.key === "hooves" || W?.feet?.key === "paws"
  const legs = j.legs.map((L, i) => { const far = i === F.farLeg, s = dim(F.skin, far), u = dim(UNDER, far)
    if (F.digi) {
      const { stifle, hock } = digiJoints(F, L), rH = R.leg[2] * 0.92
      return [j.limb(L.hip, stifle, R.leg[0] * 1.24, R.leg[1] * 1.08, (h) => (h < 0.28 ? u : s)),
        j.limb(stifle, hock, R.leg[1] * 1.06, rH, s),
        j.ball(hock, [rH * 0.98, rH * 1.15, rH * 1.04], s),
        j.limb(hock, L.ankle, rH * 0.98, R.leg[2] * 0.9, s),
        ...(hoofed ? [] : [foot(F, L, 0, s)])]
    }
    return [j.limb(L.hip, L.knee, R.leg[0], R.leg[1], (h) => (h < 0.3 ? u : s)), j.limb(L.knee, L.ankle, R.leg[1], R.leg[2], s), ...(hoofed ? [] : [foot(F, L, 0, s)])] })
  return {
    ...halved(F, (i) => F.wrap(F.crotch - 0.5, F.waist, 0, { paint: dim(UNDER, i === F.farLeg) }), legs, "leg"),
    body: F.wrap(F.waist, F.top, 0, { paint: (h, a) => (h < 0.62 || (h < 0.86 && Math.abs(Math.abs(a) - 1.57) > 0.6) ? UNDER : F.skin) }),
    ...Object.fromEntries(j.arms.map((A, i) => { const s = dim(F.skin, i === F.farArm); return [`arm${i}`, [j.limb(A.sh, A.elbow, R.arm[0], R.arm[1], s), j.limb(A.elbow, A.hand, R.arm[1], R.arm[2], s), hand(F, A, s)]] })),
    neck: j.limb(j.chest, [j.head[0], j.head[1], j.head[2] - 3], 1.6 * Math.sqrt(F.kb[1]), 1.5 * Math.sqrt(F.kb[1]), "zs"),
  }
}
// a sleeve over an arm, n layers out, from the shoulder to `to` along the arm (1 the elbow, 2 the wrist), its cuff a band
// a little thicker at its end (`roll`: rolled up, a thick roll lit on top)
const sleeve = (F, A, n, to, K, far, roll) => {
  const { j, R } = F, k = dim(K, far), t = n * TL, end = to <= 1 ? lerp(A.sh, A.elbow, to) : lerp(A.elbow, A.hand, to - 1)
  const rEnd = to <= 1 ? R.arm[0] + (R.arm[1] - R.arm[0]) * to : R.arm[1] + (R.arm[2] - R.arm[1]) * (to - 1)
  const cuff = (h) => (h > 0.86 ? (roll ? k.slice(1) : k[0] + k[1]) : k)
  // (the inside of the elbow a crease in the darkest)
  const up = j.limb(A.sh, to <= 1 ? end : A.elbow, R.arm[0] + t, (to <= 1 ? rEnd : R.arm[1]) + t, to <= 1 ? cuff : (h, a) => (h > 0.82 && Math.abs(a) < 1 ? k[0] : k))
  const parts = [up, ...(to > 1 ? [j.limb(A.elbow, end, R.arm[1] + t, rEnd + t + 0.1, k)] : [])]
  // (the cuff a band at its end, a step out and lit; rolled up, a thick roll)
  parts.push(j.limb(to > 1 ? lerp(A.elbow, end, 0.76) : lerp(A.sh, end, 0.78), end, rEnd + t + (roll ? 0.35 : 0.2), rEnd + t + (roll ? 0.4 : 0.26), k.slice(1)))
  return parts
}
// the torso's sleeves by the arms slot: to the wrist, rolled up to the elbow, or the piece's own (short, puffed)
const sleeves = (F, P, W, name = "sleeve", n = 1, K = KEYS.torso) => {
  if (P.sleeves === "none") return {}
  const how = P.sleeves === "puffed" ? "puffed" : W.arms?.key === "rolledup" ? "rolled" : "long"
  return Object.fromEntries(F.j.arms.map((A, i) => {
    const far = i === F.farArm
    if (how === "puffed") return [`${name}${i}`, [F.j.limb(A.sh, lerp(A.sh, A.elbow, 0.62), F.R.arm[0] + 0.8, F.R.arm[0] + 0.55, (h) => (h > 0.8 ? dim(K, far)[0] + dim(K, far)[1] : dim(K, far)))]]
    return [`${name}${i}`, sleeve(F, A, n, how === "rolled" ? 0.95 : 1.88, K, far, how === "rolled")]
  }))
}
// the collar: a band round the shirt's top a step out from it, open at the throat (the shirt's own V under it)
const collar = (F, K, n = 1) => F.wrap(F.top - 1.2, F.top + 0.35, n + 0.7, { keep: KEEP_COLLAR, paint: (h, a, out) => (out ? K.slice(1) : K[0]) })
// a shirt's body (tucked: from under the waistband up; hanging: down over the trousers' top to the hips, flared), its
// folds where it is gathered at the waist, its paint by height (z px over the waist) and angle
const shirtBody = (F, P, W, paint) => {
  const hangs = !!(P.hangs && W.legs?.key !== "skirt"), z0 = hangs ? F.waist - 2.8 : F.waist - 0.7, H = F.top + 0.2 - z0
  // (hanging: flared over the trousers' top; tucked: softly bloused over the waistband without creating a hip ledge)
  const n = hangs ? pure({ waist: F.waist, z0 }, (z) => (z < waist ? 2 + (1.1 * (waist - z)) / (waist - z0) : 1))
    : pure({ waist: F.waist }, (z) => 1 + 0.32 * Math.max(0, Math.min(1, 1 - (z - waist) / 1.8)))
  return F.wrap(z0, F.top + 0.2, n, { keep: pure({ z0, H, top: F.top }, (h, a) => !(Math.abs(a) < 0.3 && z0 + h * H > top - 1.6)), paint: (h, a, out) => {
    const z = z0 + h * H - F.waist
    if (!out) return KEYS.torso[0]
    // (gathered: two folds a side from the waist, a step darker; a hem's last row in shade under its flare)
    if (hangs && h < 0.08) return KEYS.torso.slice(0, 2)
    if (z > -0.6 && z < 1.4 && Math.abs(Math.abs(a) - 0.8) < 0.12) return KEYS.torso.slice(0, 2)
    return paint(z, a)
  } })
}
const DRAPE = { legs: () => ({ tr: "k", shin: "k", foot: "k" }), cuff: 0, skirt: "k", body: () => "k", sleeve: () => "k", fore: () => "k", hand: () => "k", over: [], drapes: [] }
// a drape of the family's (dress()'s: hung from its top, trailing as he walks), fitted to the body, never inside the trunk
// grown by n layers, painted in its own keys; a skirt's and a coat's pushed by the legs (`push`), so a step tents the
// cloth over the bare leg rather than through it
// (walking, a pushed drape stretched across the stride: `hull`)
// An outer drape is built over what it covers (`cover`: the parts made before it): along its own rays (its axis, its
// trail, each height and angle where there is cloth) the outermost of them, marched in from outside, and its radius kept
// `gap` px past it, so no layer under it shows through it (a belt, faulds, pauldrons, a fur mantle under a cloak; the
// cloak under a hood's cowl; the arms under a mantle). A table a pose (COVER_H heights, COVER_A angles, kept per pose and
// heading), each bump a step wider round it; where nothing reaches its radius it is as it was. `arms`: the arms counted
// too ("back": only past where a cloak opens in front, where it hangs over an arm; true: all round).
const COVER_H = 12, COVER_A = 20, ARMS = /^(arm|sleeve|coatarm|mailarm|bracer)/, NOT = /^(leg|tleg|boot|greave|croup|neck|hair|beard|braid|strap|held|off|hip|back|tail)/
const drapeOver = (F, P, name, ray, radius, keep, arms, gap = 0.6) => {
  const key = `${name}|${F.j.heading}|${JSON.stringify(F.pose)}`
  if (F.cache?.has(key)) return F.cache.get(key)
  const fields = (re, yes) => Object.entries(P).filter(([k]) => !NOT.test(k) && re.test(k) === yes).flatMap(([, v]) => (Array.isArray(v) ? v : [v]).map((q) => q.field ?? q)).filter((q) => typeof q?.dist === "function")
  const core = fields(ARMS, false), arm = arms ? fields(ARMS, true) : [], U = core.length ? sdf.union(...core) : undefined, UA = arm.length ? sdf.union(...arm) : undefined
  // (a fine table, marched in from far out (a fight's lean, twist and step, a walk's swing carry what is under the cloth
  // out past it): NH heights, NA angles, from `far` px past the radius)
  const NH = 1.5 * COVER_H, NA = 1.5 * COVER_A, far = 5
  const tab = Array.from({ length: NH + 1 }, (_, i) => Array.from({ length: NA }, (_, k) => {
    const h = i / NH, a = -Math.PI + (2 * Math.PI * k) / NA
    if (keep && !keep(h, a)) return 0
    const [o, dv, z] = ray(h, a), r0 = radius(h, a), A = UA && (arms === true || Math.abs(a) > 1.45) ? UA : undefined
    const dist = (t) => { const q = [o[0] + dv[0] * t, o[1] + dv[1] * t, z]; return Math.min(U ? U.dist(q) : 9, A ? A.dist(q) : 9) }
    // (nothing within half the segment's length of its middle: nothing on it, one look)
    if (dist(r0 + far / 2 - gap / 2) > far / 2 + 1 + gap / 2) return 0
    for (let t = r0 + far, n = 0; n < 30 + 10 * (far - 3) && t > r0 - gap; n++) { const d = dist(t); if (d < 0.05) return Math.max(0, t + gap - r0); t -= Math.max(d, 0.1) }
    return 0
  }))
  // (each bump a step wider: a sample's own or 0.7 of its neighbours' round it and up and down it, so a thin band (a belt)
  // between two heights is still under the cloth)
  const wide = tab.map((row, i) => row.map((v, k) => Math.max(v, 0.7 * row[(k + 1) % NA], 0.7 * row[(k + NA - 1) % NA], 0.7 * (tab[i - 1]?.[k] ?? 0), 0.7 * (tab[i + 1]?.[k] ?? 0))))
  const flat = wide.flat()
  const out = flat.some((v) => v) ? pure({ flat, NH, NA }, (h, a) => {
    const y = Math.max(0, Math.min(NH, h * NH)), i = Math.min(NH - 1, Math.floor(y)), fy = y - i
    const x = ((((a + Math.PI) / (2 * Math.PI)) * NA) % NA + NA) % NA, k = Math.floor(x) % NA, fx = x - Math.floor(x), k1 = (k + 1) % NA
    const r0 = i * NA, r1 = (i + 1) * NA
    return (flat[r0 + k] * (1 - fx) + flat[r0 + k1] * fx) * (1 - fy) + (flat[r1 + k] * (1 - fx) + flat[r1 + k1] * fx) * fy
  }) : undefined
  F.cache?.set(key, out)
  return out
}
// a wrap's rays (round the hips' upright carried along the spine, z0 to z1): [origin, way, z]
const wrapRay = (F, z0, z1) => (h, a) => { const z = z0 + h * (z1 - z0), s = F.shiftAt(z), c = Math.cos(a), n = Math.sin(a); return [[F.hips[0] + s[0], F.hips[1] + s[1]], [F.j.f[0] * c + F.j.r[0] * n, F.j.f[1] * c + F.j.r[1] * n], z] }
// (how far past the legs a skirt's cloth is pushed: in a fighting stance and its steps, wider and longer than a walk's, a
// little more, so a shin close under the cloth never shows through it)
const PUSH = (F) => (F.pose?.free ? 1.4 : 0.3)
const drape = (F, p, D, n, name, cover) => {
  // on arachnid/centaur bodies, never push drapes outward around invisible bipedal leg bones (and on arachnid match the unified pendulum trail/sway of the central anchor spire)
  let D2 = F.arachnid ? { ...D, push: undefined, hull: undefined, trail: p.trail || p.sway ? 0.92 : 0 }
    : F.centaur ? { ...D, push: undefined, hull: undefined } : D
  const top = D2.top(F.j), fl = 1.5 * (p.flare ?? 0)
  // martial-arts kick/knee staging: open a clean slit below the waist around the striking leg and drop bulbous leg-tenting (`push`)
  // so robes, habits, skirts, coats, and sanctuary gowns part naturally around a kick or knee instead of ballooning into a lump
  if (!(F.arachnid || F.centaur) && (p.kick || p.knee) && name !== "cloak") {
    const j0 = F.j, lift0 = j0.legs[0].ankle[2] - F.ankle, lift1 = j0.legs[1].ankle[2] - F.ankle
    const kickIdx = lift1 > 1.2 || (p.knee && j0.legs[1].knee[2] > j0.legs[0].knee[2] + 0.8) ? 1 : lift0 > 1.2 ? 0 : -1
    if (kickIdx >= 0) {
      const L = j0.legs[kickIdx], pv = j0.pelvis
      const kf = dot3(sb3(L.knee, pv), j0.f), kr = dot3(sb3(L.knee, pv), j0.r)
      const af = dot3(sb3(L.ankle, pv), j0.f), ar = dot3(sb3(L.ankle, pv), j0.r)
      const kickA = Math.atan2(kr * 0.45 + ar * 0.55, kf * 0.45 + af * 0.55)
      const slitTop = Math.max(0.22, Math.min(0.88, (F.waist - 0.35 - (top - D2.len)) / D2.len))
      const slitW = p.knee ? 0.92 : 1.08
      const prevKeep = D2.keep
      const kickSlit = prevKeep
        ? asPure({ prevKeep, kickA, slitW, slitTop }, (h, a) => {
            if (!prevKeep(h, a)) return false
            if (h >= slitTop) return true
            let d = a - kickA
            while (d > Math.PI) d -= 2 * Math.PI
            while (d < -Math.PI) d += 2 * Math.PI
            return Math.abs(d) > slitW * Math.pow(1 - h / slitTop, 0.55)
          })
        : pure({ kickA, slitW, slitTop }, (h, a) => {
            if (h >= slitTop) return true
            let d = a - kickA
            while (d > Math.PI) d -= 2 * Math.PI
            while (d < -Math.PI) d += 2 * Math.PI
            return Math.abs(d) > slitW * Math.pow(1 - h / slitTop, 0.55)
          })
      D2 = { ...D2, push: undefined, hull: undefined, keep: kickSlit, trail: Math.max(D2.trail ?? 0.3, 0.72) }
    }
  }
  // on arachnid bodies below the crotch, allow the pointed ceremonial gown to taper freely to a single sharp cone around the central anchor spire (instead of clamping to bipedal hip width)
  const r0 = asPure({ rad: D2.radius, trunk: F.trunk, top, len: D2.len, n, fl, arach: !!F.arachnid, crotch: F.crotch }, (h, a) => {
    const z = top - len + h * len
    return (arach && z < crotch ? rad(h, a) : Math.max(rad(h, a), trunk(z, a, n))) + fl * (1 - h)
  })
  // (built over what it covers: its rays dress()'s, round its base carried by its trail)
  const base = D2.base === "pelvis" ? F.hips : [F.j.chest[0], F.j.chest[1]], { j } = F
  const more = cover && drapeOver(F, cover.P, name, (h, a) => { const down = 1 - h, c = Math.cos(a), sn = Math.sin(a), t = [0, 1].map((e) => j.f[e] * -(0.3 + 1.1 * p.trail) * down * D2.trail + j.r[e] * 0.9 * p.sway * down ** 1.5 * D2.trail)
    return [[base[0] + t[0], base[1] + t[1]], [j.f[0] * c + j.r[0] * sn, j.f[1] * c + j.r[1] * sn], top - D2.len + h * D2.len] }, r0, D2.keep, cover.arms)
  const d = { ...D2, radius: more ? asPure({ r0, more }, (h, a) => r0(h, a) + more(h, a)) : r0, ...(F.lag?.[0] && D2.push !== undefined ? { hull: true } : {}) }
  const made = dress({ ...DRAPE, ...(D2.over ? { over: [d] } : { drapes: [d] }) })(F.j, p)
  return { [name]: D2.over ? made.over0 : made.cloak }
}
// a piece over the torso lifted a layer over a mail shirt worn under it (the vest, the bodice, the coat)
const lift = (W) => (W.mail ? 1 : 0)
// a jerkin: leather from the hips to the shoulders, sleeveless, laced down the front (a dark line, the laces' crossings lit),
// its panels joined by seams (a dark line, its stitches a step lit) or set with studs in rows (`studs`), its hem a step out
// (its cut: fitted to what lies under it — 2.5 over shirt/bare, 2.7 over gambeson, 3.5 over mail — with trimmed sleeveless
// armholes so arms and sleeves read clearly from both front and back)
const jerkinN = (W) => Math.max(2.5, (W.torso?.n ?? 0) + 0.5, W.mail ? 3.5 : 0)
const jerkinShape = (F, W, o) => {
  const z0 = F.waist - 2.3, n = jerkinN(W)
  return F.wrap(z0, F.top + 0.2, pure({ n, waist: F.waist, z0, top: F.top }, (z, a) => {
    const base = z < waist ? n + (0.35 * (waist - z)) / (waist - z0) : n
    return base - 0.25 * Math.abs(Math.sin(a)) * Math.max(0, Math.min(1, (z - waist + 1.2) / (top - waist + 1.2)))
  }), { keep: KEEP_JERKIN, ...o })
}
const jerkin = (F, W, studs) => {
  const K = KEYS.over, z0 = F.waist - 2.3, H = F.top + 0.2 - z0
  return { jerkin: jerkinShape(F, W, { paint: (h, a, out) => {
    const z = z0 + h * H, b = Math.abs(a)
    if (!out) return K[0]
    if (h < 0.08) return K.slice(0, 2)
    if (b < 0.09) return (z * 1.3) % 1 < 0.45 ? K.slice(1) : K[0]
    // (studs: rows 1.9 px apart, every other row staggered half a stud)
    if (studs) { const row = Math.floor((z + 9) / 1.9), c = (((b + (row % 2) * 0.28) % 0.56) + 0.56) % 0.56; return Math.abs(((z + 9) % 1.9) - 0.95) < 0.42 && Math.abs(c - 0.28) < 0.12 && b > 0.3 ? KEYS.metal : K }
    return Math.abs(b - 1.25) < 0.08 || Math.abs(b - 2.35) < 0.08 ? ((z * 1.4) % 1 < 0.5 ? K.slice(0, 2) : K[0]) : h > 0.86 ? K.slice(1) : K
  } }) }
}
// a wrap painted with its normal and its side: paint(h, a, n, out)
const withNO = (q, paint) => q.field.paint((p, n) => { const [h, a, o] = q.at(p); return paint(h, a, n, dot3(n, o) >= 0) })
// the studded jerkin's alternative (studded2): the jerkin's cut in leather first. Six panels (two ahead of the lacing, two at the flanks, two behind
// the back seam) each a little convex, so each takes its own sheen: a band of the leather's lightest where the panel
// faces the light, its edges a step down into the seam, and across the chest where it swells; the seams a dark line
// with their stitches a step lit beside it; the armholes and the neck a rolled edge (lit, the shade under it); the hem a
// step out, a stitched row over it. The studs few and placed: two down each seam ahead, three down each seam behind,
// two on each shoulder, each one px of the metal with the leather's darkest under it (raised, not printed)
const STUDDED = { seams: [0.95, 1.7, 2.35, Math.PI], studs: [[0.95, [0.32, 0.56]], [2.35, [0.3, 0.52, 0.74]], [1.3, [0.8]], [1.9, [0.8]]] }
const studded2 = (F, W) => {
  const K = KEYS.over, z0 = F.waist - 2.3, H = F.top + 0.2 - z0, edges = [0, ...STUDDED.seams], n0 = jerkinN(W)
  const q = jerkinShape(F, W, {})
  return { jerkin: withNO(q, (h, a, n, out) => {
    const z = z0 + h * H, b = Math.abs(a), r = F.trunk(z, a, n0)
    if (!out) return K[0]
    // (a stud: its own px lit, the one under it the leather's darkest)
    for (const [sa, hs] of STUDDED.studs) for (const hz of hs) {
      const dx = Math.abs(b - sa) * r, dz = z - (z0 + hz * H)
      if (dx < 0.5 && Math.abs(dz) < 0.5) return KEYS.metal
      if (dx < 0.6 && dz < -0.5 && dz > -1.5) return K[0]
    }
    if (h < 0.07) return K[0]
    if (h < 0.15) return (z * 1.4) % 1 < 0.5 ? K[2] : K[1]
    if (b < 0.09) return (z * 1.3) % 1 < 0.45 ? K.slice(1) : K[0]
    // (the armholes and the neck: a rolled edge, its lit row over a row of shade)
    if (h > 0.93) return dot3(n, HALF) > 0.5 ? K[2] : K[1]
    if (h > 0.87) return K[0]
    const i = edges.findIndex((e, k) => b >= e && b < (edges[k + 1] ?? 9)), e0 = edges[i], e1 = edges[i + 1] ?? Math.PI
    const d0 = (b - e0) * r, d1 = (e1 - b) * r
    if ((i > 0 && d0 < 0.45) || d1 < 0.45) return K[0]
    if (i > 0 && d0 < 0.95) return (z * 1.4) % 1 < 0.5 ? K[2] : K[1]
    // (each panel convex: its middle turned a little more to the light than its edges)
    // (and the sheen a band across the chest, where it swells and tips up to the light)
    const mid = (b - (e0 + e1) / 2) / ((e1 - e0) / 2), s = dot3(n, HALF) - 0.3 * mid * mid + (h > 0.6 && h < 0.8 ? 0.25 : 0)
    return s > 0.7 ? K[2] : s > 0.25 ? K[1] : K[0]
  }) }
}
// bracers or vambraces on the forearms: a band over the sleeve's lower half, its rims a step lit (leather: two straps
// across it; steel: by how it faces, a cop over the elbow)
const forearms = (F, steel) => {
  const K = KEYS.arms, { j } = F
  return Object.fromEntries(j.arms.map((A, i) => {
    const far = i === F.farArm, k = dim(K.slice(steel ? 0 : 1, steel ? 4 : 5), far), a0 = lerp(A.elbow, A.hand, steel ? 0.12 : 0.28), a1 = lerp(A.elbow, A.hand, 0.88)
    const band = withN(j.limb(a0, a1, F.R.arm[1] + 3.2 * TL, F.R.arm[2] + 3.2 * TL), (h, a, n) => (h < 0.12 || h > 0.88 ? k.slice(2, 4) : steel ? SHINE(k, n) : Math.abs(h - 0.38) < 0.08 || Math.abs(h - 0.68) < 0.08 ? k.slice(0, 2) : k))
    return [`bracer${i}`, steel ? [band, withN(j.ball(A.elbow, F.R.arm[1] + 3.4 * TL), (h, a, n) => SHINE(k, n))] : [band]]
  }))
}
// gauntlets or gloves in the hands' place: the fingers a block on from the wrist (a lit band at the knuckles, the tips a
// step dark), a cuff flared back over the wrist, its rim lit; over a paw, the paw's size (the hand slot's own)
const gloves = (F, P, steel) => {
  const K = KEYS.hands, { j, R } = F
  j.arms.forEach((A, i) => {
    const far = i === F.farArm, k = dim(K.slice(steel ? 0 : 1, steel ? 4 : 5), far), d = unit(A.hand.map((v, e) => v - A.elbow[e])), at = (l) => A.hand.map((v, e) => v + d[e] * l)
    const g = steel ? 0.25 : 0.1, fingers = withN(j.limb(at(-0.2), at(1.85 * R.hand), R.hand * 1.08 + g, R.hand * 1.1 + g), (h, a, n) => (h > 0.8 ? k.slice(0, 2) : steel && Math.abs(h - 0.5) < 0.12 ? k.slice(2, 4) : steel ? SHINE(k, n) : k))
    const cuff = withN(j.limb(at(-1.7), at(0.1), R.arm[2] + (steel ? 1.2 : 0.75), R.hand * 1.05 + g), (h, a, n) => (h < 0.22 ? k.slice(2, 4) : steel ? SHINE(k, n) : k.slice(0, 3)))
    P[`arm${i}`] = [P[`arm${i}`][0], P[`arm${i}`][1], fingers, cuff]
  })
  return {}
}
// a tabard's or vestments' panels: hung from the shoulders front and back, open at the sides, fitted to the body, over the
// breastplate's swell and the faulds (F.shell), their device in its own color: a cross, a band across the chest, a stole
const PANELS = { cross: { len: 15, w: 1.02, flare: 1.15 }, band: { len: 15, w: 1.02, flare: 1.15 }, stole: { len: 16.0, w: 0.84, flare: 1.0 } }
const panels = (F, p, W, B, P) => {
  const o = PANELS[P.device], K = KEYS.apron, V = KEYS.device
  const big = F.R.body[1] >= 6.0 && !F.arachnid
  const pw = big ? o.w * (P.device === "stole" ? 0.86 : 0.66) : o.w
  const pFlare = big ? o.flare * 0.28 : o.flare
  const D0 = fitDrape({ top: (j) => j.chest[2] + 0.4, len: big && P.device !== "stole" ? o.len * 0.88 : o.len, trail: F.mounted ? 0.65 : 0.15,
    keep: F.mounted ? pure({ w: pw }, (h, a) => (Math.abs(a) < w && h > 0.36) || Math.abs(a) > Math.PI - w)
      : F.arachnid ? pure({ w: pw }, (h, a) => { const tw = w * (0.28 + 0.72 * Math.min(1, h * 1.45)); return Math.abs(a) < tw || Math.abs(a) > Math.PI - tw })
      : pure({ w: pw }, (h, a) => Math.abs(a) < w || Math.abs(a) > Math.PI - w),
    radius: F.arachnid
      ? pure({ flare: pFlare }, (h, a) => (h > 0.50 ? 3.65 + flare * (1 - h) : 1.05 + 3.15 * (h / 0.50)) * (0.86 + 0.14 * Math.abs(Math.sin(a))) + 0.35)
      : big
        ? pure({ flare: pFlare }, (h, a) => (3.55 - 0.38 * Math.exp(-(((h - 0.52) / 0.22) ** 2))) * (0.86 + 0.14 * Math.abs(Math.sin(a))) + 0.25 + flare * (1 - h))
        : pure({ flare: pFlare }, (h, a) => 3.7 * (0.84 + 0.16 * Math.abs(Math.sin(a))) + 0.5 + flare * (1 - h)) }, B)
  // keep the hem cleanly above the feet/boots on compact bodies (e.g. short cleric vestments never drag on the ground)
  const D = { ...D0, len: Math.min(D0.len, D0.top(rest(B.body)) - (B.body.ankle + 2.15)) }
  const top = D.top(F.j), dev = (h, a) => {
    const b = Math.abs(a) < Math.PI / 2 ? Math.abs(a) : Math.PI - Math.abs(a)
    if (P.device === "cross") return (b < (big ? 0.14 : 0.16) && h > 0.3 && h < 0.92) || (Math.abs(h - 0.7) < 0.05 && b < (big ? 0.46 : 0.62))
    if (P.device === "band") return Math.abs(h - 0.74) < 0.08
    return Math.abs(b - (big ? 0.36 : 0.42)) < 0.12 && h > 0.12 && Math.abs(a) < Math.PI / 2
  }
  // (over the shells worn under it, as they are before it adds its own)
  const under = F.shells.slice()
  const panelRad = asPure({ rad: D.radius, under, top, len: D.len, pad: big ? 0.32 : 0.45 }, (h, a) => {
    const z = top - len + h * len
    let m = 0
    for (let i = 0; i < under.length; i++) { const v = under[i](z, a); if (v > m) m = v }
    return Math.max(rad(h, a), m + pad)
  })
  const d = { ...D, over: true, radius: panelRad,
    out: (h, a, out) => (!out ? K[0] : h < 0.05 ? K.slice(0, 2) : P.device === "stole" && h < 0.1 ? V.slice(0, 2) : dev(h, a) ? (h < 0.07 ? V.slice(0, 2) : V) : Math.abs(Math.abs(a) - 0.5) < 0.07 && h < 0.7 ? K.slice(0, 2) : K) }
  const n = big ? 2.35 : Math.max(P.n, outerOf(W) + 0.4), z0 = top - D.len
  // (its shell the cloth's outer face: the radius and the cloth's thickness. In a fight the panel hangs from the chest
  // carried by the lean, its trail and its flare, off the spine's line the belt wraps round: its shell where it hangs,
  // so the belt cinches it in every frame)
  const { j } = F, fl = 1.5 * (p.flare ?? 0)
  F.shells.push(asPure({ z0, top, len: D.len, keep: D.keep, panelRad, trunk: F.trunk, n, padOut: big ? 0.85 : 0.5, free: !!F.pose?.free, fl,
    cx: j.chest[0], cy: j.chest[1], fx: j.f[0], fy: j.f[1], rx: j.r[0], ry: j.r[1], hx: F.hips[0], hy: F.hips[1],
    pTrail: p.trail ?? 0, pSway: p.sway ?? 0, dTrail: D.trail, hasLean: F.hasLean, pZ: F.pZ, lx: F.lx, ly: F.ly }, (z, a) => {
    if (z < z0 || z > top || !keep(0, a)) return 0
    const r = Math.max(panelRad((z - z0) / len, a), trunk(z, a, n)) + padOut
    if (!free) return r
    const down = 1 - (z - z0) / len, sx = hasLean && z > pZ ? lx * (z - pZ) : 0, sy = hasLean && z > pZ ? ly * (z - pZ) : 0
    const ox = cx + fx * -(0.3 + 1.1 * pTrail) * down * dTrail + rx * 0.9 * pSway * down ** 1.5 * dTrail - hx - sx
    const oy = cy + fy * -(0.3 + 1.1 * pTrail) * down * dTrail + ry * 0.9 * pSway * down ** 1.5 * dTrail - hy - sy
    const c = Math.cos(a), s = Math.sin(a)
    return r + fl * (z0 + len - z) / len + Math.max(0, ox * (fx * c + rx * s) + oy * (fy * c + ry * s))
  }))
  return drape(F, p, d, n, P.key)
}
const PIECES = {
  // ---- the torso (layer 1): shirts, each its own colors (`torso`, a second `trim`), its sleeves by the arms slot
  tunic: { slot: "torso", hangs: true, sleeves: "long", colors: { torso: "linen" }, is: "the traveler's linen tunic: it hangs over the trousers to the hips, flared, its hem in shade",
    draw: (F, p, W) => ({ shirt: [shirtBody(F, PIECES.tunic, W, () => KEYS.torso), collar(F, KEYS.torso)], ...sleeves(F, PIECES.tunic, W) }) },
  stripes: { slot: "torso", sleeves: "long", colors: { torso: "white", trim: "navy" }, is: "a sailor's shirt in stripes 2 px wide, tucked in",
    draw: (F, p, W) => ({ shirt: [shirtBody(F, PIECES.stripes, W, (z) => (Math.floor(z / 2) % 2 ? KEYS.trim : KEYS.torso)), collar(F, KEYS.trim)], ...sleeves(F, PIECES.stripes, W, "sleeve", 1, KEYS.trim) }) },
  shirt: { slot: "torso", sleeves: "long", colors: { torso: "white" }, is: "a linen shirt, tucked in, a collar open at the throat",
    draw: (F, p, W) => ({ shirt: [shirtBody(F, PIECES.shirt, W, () => KEYS.torso), collar(F, KEYS.torso)], ...sleeves(F, PIECES.shirt, W) }) },
  smock: { slot: "torso", hangs: true, sleeves: "long", colors: { torso: "tweed" }, is: "a worker's smock: it hangs to the hips, plain",
    draw: (F, p, W) => ({ shirt: [shirtBody(F, PIECES.smock, W, () => KEYS.torso), collar(F, KEYS.torso)], ...sleeves(F, PIECES.smock, W) }) },
  chemise: { slot: "torso", sleeves: "puffed", colors: { torso: "white" }, is: "a chemise, tucked in, short puffed sleeves",
    draw: (F, p, W) => ({ shirt: [shirtBody(F, PIECES.chemise, W, () => KEYS.torso), collar(F, KEYS.torso)], ...sleeves(F, PIECES.chemise, W) }) },
  harness: { slot: "torso", n: 1.2, colors: { torso: "brown", metal: "brass" }, is: "crossed leather battle-straps over a bare or furred muscular chest with a central buckle",
    draw: (F) => {
      const K = KEYS.torso, s = F.skin, z0 = F.waist - 0.4, z1 = F.top + 0.1
      const heavy = !!F.mech && !F.arachnid && !F.digi && F.R.body[1] >= 5.2
      const bareChest = F.wrap(z0, z1, 0.25, { paint: () => s })
      const straps = F.wrap(z0, z1, heavy ? 1.62 : 1.35, {
        keep: pure({ mech: !!F.mech, heavy }, (h, a) => {
          // on automata, leave the central circular chest furnace core unobstructed by the harness buckle
          if (mech && Math.abs(a) < 1.15 && (heavy ? Math.hypot(a * 1.68, (h - 0.55) * 2.25) < 1.02 : Math.hypot(a * 2.55, (h - 0.50) * 3.05) < 0.78)) return false
          const b = Math.abs(a) < Math.PI / 2 ? a : a > 0 ? Math.PI - a : -Math.PI - a
          const d1 = Math.abs(b - (h - 0.5) * 1.55), d2 = Math.abs(b + (h - 0.5) * 1.55)
          return d1 < 0.22 || d2 < 0.22 || h < 0.12
        }),
        paint: (h, a, out) => {
          if (!out) return K[0]
          const b = Math.abs(a) < Math.PI / 2 ? a : a > 0 ? Math.PI - a : -Math.PI - a
          if (Math.abs(b) < 0.22 && Math.abs(h - 0.5) < 0.14 && Math.abs(a) < Math.PI / 2) return KEYS.metal
          return h < 0.12 ? K.slice(0, 2) : K
        },
      })
      return F.bony || F.mech ? { shirt: straps } : { body: bareChest, shirt: straps }
    } },
  // ---- over the torso (`over`): a vest, a bodice, a coat
  vest: { slot: "over", needs: { torso: "any" }, colors: { over: "olive" }, is: "a vest open over a shirt to the waist, its edges lit",
    draw: (F, p, W) => ({ vest: F.wrap(F.waist - 1, F.top + 0.1, 2.5 + lift(W), { keep: KEEP_COLLAR, paint: (h, a, out) => (!out ? KEYS.over[0] : h < 0.07 ? KEYS.over.slice(0, 2) : Math.abs(a) < 0.62 ? KEYS.over.slice(1) : KEYS.over) }) }) },
  bodice: { slot: "over", needs: { torso: ["chemise", "shirt"] }, colors: { over: "red" }, is: "a bodice laced over a chemise or a shirt, from the hips to under the arms",
    draw: (F, p, W) => ({ bodice: F.wrap(F.waist - 1.2, F.waist + 0.72 * (F.top - F.waist), 2.5 + lift(W), { paint: (h, a, out) => (!out ? KEYS.over[0] : Math.abs(a) < 0.1 ? KEYS.over[0] : h > 0.9 || h < 0.08 ? KEYS.over.slice(0, 2) : KEYS.over) }) }) },
  coat: { slot: "over", sleeves: "long", colors: { over: "navy", metal: "gold" }, is: "a long coat open in front over a shirt or bare, buttons down its edges, cuffs turned back",
    // (the crew's coat's tails, tailored flare & shell-compensated thickness so sleeves, shoulders and lapel read cleanly on both tall and medium bodies)
    draw: (F, p, W, B) => {
      const D0 = fitDrape({ ...C.OUTFITS.coat.drapes[0], trail: F.mounted ? 0.65 : 0.22,
        keep: F.mounted ? pure({}, (h, a) => Math.abs(a) > (h < 0.48 ? 0.68 : 0.28))
          : F.arachnid ? pure({}, (h, a) => { const b = Math.abs(a); return b > 0.32 + (h < 0.55 ? 0.92 * (0.55 - h) : 0) && (h > 0.22 || b > 1.85 - 2.1 * h) })
          : pure({}, (h, a) => Math.abs(a) > 0.28),
        radius: F.arachnid
          ? pure({}, (h, a) => (h > 0.52 ? 3.6 + 0.75 * (1 - h) : 1.45 + 2.52 * (h / 0.52)) * (0.86 + 0.14 * Math.abs(Math.sin(a))) + 0.35)
          : pure({}, (h, a) => (h > 0.37 ? 3.6 : 3.6 + (0.82 * (0.37 - h)) / 0.37) * (0.84 + 0.16 * Math.abs(Math.sin(a))) + 0.45) }, B)
      const D = F.arachnid ? { ...D0, len: (B.body.hip + 1.4) * 0.62 } : D0
      const nArm = (W.torso ? 2 : 1) + 1.2 * lift(W), t = nArm * TL
      const farSide = (a) => (F.farArm === 1 ? a > 0 : F.farArm === 0 ? a < 0 : false)
      return { ...drape(F, p, { ...D, push: F.mounted ? 0.9 : PUSH(F), out: (h, a, out) => (!out ? KEYS.over[0] : h < 0.05 ? KEYS.over.slice(0, 2) : h > 0.38 && Math.abs(Math.abs(a) - 0.38) < (farSide(a) ? 0.06 : 0.1) && Math.floor(h * 14) % 2 ? KEYS.metal : Math.abs(a) < 0.46 ? (farSide(a) ? dim(KEYS.over, true) : KEYS.over.slice(1)) : KEYS.over) }, 2.12 + lift(W), "coat"),
        ...Object.fromEntries(F.j.arms.map((A, i) => {
          const far = i === F.farArm, k = dim(KEYS.over, far), sh = [A.sh[0], A.sh[1], A.sh[2] - 0.25], end = lerp(A.elbow, A.hand, 0.85)
          const r0 = F.R.arm[0] + t + 0.16, r1 = F.R.arm[1] + t + 0.06, r2 = F.R.arm[1] + (F.R.arm[2] - F.R.arm[1]) * 0.85 + t
          const seam = (a, lim = -0.505) => { const s = (i ? -1 : 1) * Math.sin(a); return s > lim || (s > -0.52 && Math.cos(a) < -0.85) }
          return [`coatarm${i}`, [
            F.j.limb(sh, A.elbow, r0, r1, (h, a) => (seam(a) || (h > 0.82 && Math.abs(a) < 1) ? k[0] : k)),
            F.j.limb(A.elbow, end, r1, r2 + 0.1, (h, a) => (seam(a) ? k[0] : k)),
            F.j.limb(lerp(A.elbow, end, 0.76), end, r2 + 0.2, r2 + 0.26, (h, a) => (seam(a, -0.38) ? k[0] : k.slice(1))),
          ]]
        })) }
    } },
  // ---- the legs (layer 1): trousers to a cuff, a skirt; their own colors (`legs`)
  trousers: { slot: "legs", cuff: 0.95, colors: { legs: "slate" }, is: "trousers to the ankle (into boots where they reach)" },
  canvas: { slot: "legs", cuff: 0.95, colors: { legs: "canvas" }, is: "canvas trousers to the ankle" },
  rolled: { slot: "legs", cuff: 0.45, roll: true, colors: { legs: "canvas" }, is: "canvas trousers rolled to the shin" },
  breeches: { slot: "legs", cuff: 0.22, colors: { legs: "white" }, is: "breeches to under the knee" },
  skirt: { slot: "legs", colors: { legs: "plum" }, is: "a long skirt from the waist, a shirt tucked into it",
    draw: (F, p, W, B) => {
      const D0 = fitDrape(C.OUTFITS.dress.drapes[0], B)
      const D = F.mounted ? { ...D0, len: D0.len * 0.72, trail: 0.55, keep: pure({}, (h, a) => h > 0.62 || (Math.abs(a) > 0.58 && Math.abs(a) < 2.65)) }
        : F.arachnid ? { base: "pelvis", top: (j) => j.pelvis[2] + 1.4, len: (B.body.hip + 1.4) * 0.58, trail: 0.35,
            keep: pure({}, (h, a) => h > 0.08 + 0.16 * Math.abs(Math.sin(Math.abs(a)))),
            radius: pure({ kb0: F.kb[0] }, (h) => (h > 0.48 ? 3.55 + 1.35 * (1 - h) : 1.15 + 3.10 * (h / 0.48)) * kb0) }
        : D0
      return drape(F, p, { ...D, push: F.mounted ? 0.95 : PUSH(F), out: (h, a, out) => (!out ? KEYS.legs[0] : h > 0.93 ? KEYS.legs.slice(0, 2) : h < 0.04 || (F.arachnid && h < 0.12 + 0.16 * Math.abs(Math.sin(Math.abs(a)))) ? KEYS.legs[0] + KEYS.legs[1] : Math.abs(Math.abs(a) - 0.9) < 0.1 && h < 0.8 ? KEYS.legs.slice(0, 2) : KEYS.legs) }, 2, "skirt")
    } },
  // ---- the feet: what is worn over the bare foot (layer 2 over the trousers' cuff)
  boots: { slot: "feet", shaft: 0.5, colors: { feet: "brown" }, is: "boots to mid-shin, the shaft wider at its top, its cuff turned down, a dark sole" },
  highboots: { slot: "feet", shaft: 0.92, colors: { feet: "black" }, is: "high boots to under the knee" },
  shoes: { slot: "feet", shaft: 0.12, colors: { feet: "brown" }, is: "low shoes" },
  hooves: { slot: "feet", colors: { feet: "black" }, is: "cloven unguligrade hooves with a shaggy fetlock cuff above the ankle (for minotaurs, satyrs and hoofed builds)",
    draw: (F) => {
      const { j, R } = F, K = KEYS.feet
      return Object.fromEntries(j.legs.map((L, i) => {
        const far = i === F.farLeg, k = dim(K, far), sk = dim(F.skin, far)
        const d = unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0]), side = [-d[1], d[0], 0]
        const dj = F.digi ? digiJoints(F, L) : undefined
        const lo = dj ? dj.hock : L.knee, fetTop = dj ? lerp(lo, L.ankle, 0.58) : lerp(lo, L.ankle, 0.70)
        const dz = footDz(F, L)
        const rC = R.leg[2] * (F.digi ? 0.92 : 0.98), rBase = R.leg[2] * (F.digi ? 1.24 : 1.22), hHoof = Math.max(2.1, L.ankle[2] - dz + R.foot[2] * 0.95)
        // shaggy fetlock fur flaring over the top of the heavy hoof
        const fetlock = j.limb(fetTop, [L.ankle[0], L.ankle[1], Math.max(1.0, hHoof * 0.55) + dz], rC * 1.06, rBase * 1.08, (h) => (h > 0.72 ? sk[0] + sk.slice(0, -1) : sk))
        // heavy forward-sloped cloven hoof aligned to leg facing in all 8 directions, flat grounded sole at z = dz
        const hx = L.ankle[0] + d[0] * (rBase * 0.52), hy = L.ankle[1] + d[1] * (rBase * 0.52)
        const hoof = sdf.capsule([L.ankle[0], L.ankle[1], hHoof * 0.85 + dz], [hx, hy, 0.25 + dz], rBase * 0.84, rBase * 1.08)
          .intersect(sdf.plane([0, 0, -1], -dz))
          .paint((q, n) => {
            const rx = q[0] - L.ankle[0], ry = q[1] - L.ankle[1], fwd = rx * d[0] + ry * d[1], lat = rx * side[0] + ry * side[1]
            if (q[2] < 0.4 + dz) return K[0]
            if (fwd > rBase * 0.5 && Math.abs(lat) < 0.26) return K[0]
            return fwd > 0 && n[2] > 0.1 ? k.slice(1) : k
          })
        return [`boot${i}`, sdf.union(fieldOf(fetlock), hoof)]
      }))
    } },
  paws: { slot: "feet", colors: { feet: "black" }, is: "clawed beast paws with shaggy ankle fur and dark claws (for wolves, werewolves, catfolk and beast builds)",
    draw: (F) => {
      const { j, R } = F, K = KEYS.feet
      return Object.fromEntries(j.legs.map((L, i) => {
        const far = i === F.farLeg, sk = dim(F.skin, far), cl = dim(K, far)
        const d = unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0]), side = [-d[1], d[0], 0]
        const dj = F.digi ? digiJoints(F, L) : undefined
        const lo = dj ? dj.hock : L.knee, cuffTop = dj ? lerp(lo, L.ankle, 0.56) : lerp(lo, L.ankle, 0.7)
        const dz = footDz(F, L)
        const rC = R.leg[2] * (F.digi ? 0.92 : 0.98), rPaw = R.leg[2] * 1.18, len = F.R.foot[1] * (F.digi ? 0.88 : 0.96), up = F.R.foot[2] * 0.95
        const cuff = j.limb(cuffTop, [L.ankle[0], L.ankle[1], up * 0.75 + dz], rC * 1.04, rPaw * 0.98, (h) => (h > 0.72 ? sk[0] + sk.slice(0, -1) : sk))
        const px = L.ankle[0] + d[0] * (len * 0.52), py = L.ankle[1] + d[1] * (len * 0.52)
        const pad = sdf.capsule([L.ankle[0], L.ankle[1], up * 0.72 + dz], [px, py, up * 0.52 + dz], rPaw * 0.88, rPaw * 1.02)
          .intersect(sdf.plane([0, 0, -1], -dz)).paint((q) => (q[2] < 0.38 + dz ? K[0] : sk))
        // three distinct forward claws at the toe tips
        const claws = [-0.72, 0, 0.72].map((o) => {
          const sx = px + d[0] * (rPaw * 0.58) + side[0] * (o * rPaw * 0.95), sy = py + d[1] * (rPaw * 0.58) + side[1] * (o * rPaw * 0.95)
          return sdf.capsule([sx, sy, up * 0.52 + dz], [sx + d[0] * (0.95 + (o === 0 ? 0.25 : 0)), sy + d[1] * (0.95 + (o === 0 ? 0.25 : 0)), 0.12 + dz], 0.34, 0.14).mat(cl)
        })
        return [`boot${i}`, sdf.union(fieldOf(cuff), pad, ...claws)]
      }))
    } },
  bare: { slot: "feet", is: "bare feet" },
  // ---- the arms: how the torso's sleeves are worn
  sleeves: { slot: "arms", is: "the sleeves down to the wrist" },
  rolledup: { slot: "arms", is: "the sleeves rolled up over the elbow, the forearms bare" },
  // ---- over the waist, the drapes
  belt: { slot: "belt", needs: { either: ["torso", "legs"] }, colors: { belt: "brown", metal: "gold" }, is: "a leather belt with a buckle, over the shirt and the trousers, under a coat",
    draw: (F, p, W) => {
      const big = F.R.body[1] >= 6.0 && !F.arachnid
      const nFloor = big && F.shells.length ? Math.max(2.2, outerOf(W) * 0.58) : Math.max(W.over?.key === "coat" ? 2.25 + lift(W) : 3, outerOf(W) + 0.5)
      return { belt: F.wrap(F.waist - 0.75, F.waist + 0.65, F.shells.length ? overShell(F, nFloor) : nFloor, { paint: (h, a, out) => (!out ? KEYS.belt[0] : Math.abs(a) < 0.3 ? KEYS.metal : h > 0.7 ? KEYS.belt.slice(1) : KEYS.belt) }) }
    } },
  apron: { slot: "apron", needs: { torso: "any" }, excludes: ["coat"], why: "an apron ties over a shirt's front, where a coat's open front would hang over its bib", colors: { apron: "brown" },
    is: "a leather apron from the chest to the knees over a torso piece, with a waist tie and vertical pleats",
    draw: (F, p, W, B) => drape(F, p, { ...fitDrape(C.OUTFITS.apron.over[0], B), over: true, out: (h, a, out) => (!out ? KEYS.apron[0] : h < 0.05 || Math.abs(h - 0.62) < 0.05 ? KEYS.apron.slice(0, 2) : h > 0.92 ? KEYS.apron.slice(1) : h < 0.58 && Math.abs(Math.abs(a) - 0.36) < 0.08 ? KEYS.apron.slice(0, 2) : KEYS.apron) }, 3.5, "apron") },
  travel: { slot: "cloak", colors: { cloak: "green", metal: "gold" }, is: "the traveler's travel cloak from the shoulders to mid-thigh, open in front, folded at the back with a throat clasp",
    draw: (F, p, W, B, P) => {
      const D = fitDrape(T.TRAVELER.drapes[0], B), K = KEYS.cloak
      const paint = (h, a, out) => (!out ? K[0] : h > 0.92 && Math.abs(Math.abs(a) - 1.38) < 0.22 ? KEYS.metal : h < 0.06 ? K.slice(0, 2) : Math.abs(a) > 1.75 && (Math.abs(Math.abs(a) - 2.15) < 0.11 || Math.abs(Math.abs(a) - 2.78) < 0.1) && h < 0.88 ? K.slice(0, 3) : T.PAINT.cloak(h, a, out))
      return drape(F, p, { ...D, out: paint, keep: parting(F, D, 1.35) }, Math.max(4, outerOf(W) + 0.5), "cloak", P && { P, arms: true })
    } },
  // (a short cape: from the shoulders to above the elbows, open in front, fuller over the shoulders; it trails and sways as
  // the cloak does, over the arms where they rise under it)
  capelet: { slot: "cloak", colors: { cloak: "red" }, is: "a short cape on the shoulders, to above the elbows, open in front: it ends above where the arms swing",
    draw: (F, p, W, B, P) => { const D = fitDrape(CAPELET, B); return drape(F, p, { ...D, out: T.PAINT.cloak, keep: parting(F, D, 1) }, Math.max(4, outerOf(W) + 0.5), "cloak", P && { P, arms: true }) } },
  scarf: { slot: "cloak", colors: { cloak: "red" }, is: "a thick rolled traveler's cloth scarf wrapped snugly around the neck collar and upper chest, clear of backpacks and pauldrons",
    draw: (F, p, W) => {
      const K = KEYS.cloak, n0 = Math.max(3.1, outerOf(W) + 0.9)
      const z0 = F.top - 1.80, z1 = F.top + 1.65
      const wrap = F.wrap(z0, z1, pure({ n0, z0, z1, share }, (z, a) => {
        const t = share(z, z0, z1), roll = 1.50 * Math.sin(Math.PI * t)
        const frontDip = Math.cos(a) > 0 ? 0.55 * Math.cos(a) * (1 - t) : 0
        return n0 + roll + frontDip
      }), { keep: pure({}, (h, a) => h > 0.12 || Math.abs(a) < 1.35), paint: pure({ K }, (h, a, out) => {
        if (!out) return K[0]
        if (h < 0.18 || Math.abs(h - 0.54) < 0.08) return K.slice(0, 2)
        return h > 0.72 ? K.slice(1) : K
      }) })
      return { cloak: wrap }
    } },
  neckerchief: { slot: "cloak", colors: { cloak: "red" }, is: "a knotted chef's or scout's cloth neckerchief wrapped snugly around the throat with a centered front knot, twin short pointed hanging tails over the upper chest, and a folded back triangle",
    draw: (F, p, W) => {
      const K = KEYS.cloak, { j } = F, n0 = Math.max(2.9, outerOf(W) + 0.85)
      const z0 = F.top - 1.15, z1 = F.top + 2.10
      const collarWrap = F.wrap(z0, z1, pure({ n0, z0, z1, share }, (z, a) => {
        const t = share(z, z0, z1), roll = 1.42 * Math.sin(Math.PI * t)
        const backDip = Math.cos(a) < 0 ? 0.55 * (-Math.cos(a)) * (1 - t) : 0
        return n0 + roll + backDip
      }), { keep: pure({}, (h, a) => h > 0.10 || Math.abs(a) > 2.2), paint: pure({ K }, (h, a, out) => {
        if (!out) return K[0]
        if (h < 0.18 || Math.abs(h - 0.52) < 0.09) return K.slice(0, 2)
        return h > 0.70 ? K.slice(1) : K
      }) })
      // centered front throat knot + twin short pointed hanging kerchief tails clear above any chest/belly oven
      const zK = F.top + 0.55, [sx, sy] = F.shiftAt(zK), rF = F.trunk(zK, 0, n0 + 1.55)
      const kx = j.pelvis[0] + sx + j.f[0] * rF, ky = j.pelvis[1] + sy + j.f[1] * rF
      const knot = sdf.ellipsoid([1.30, 1.10, 1.02]).at(kx, ky, zK).mat(K.slice(1))
      const tails = [-1, 1].map((sd) => {
        const p0 = [kx + j.r[0] * sd * 0.45, ky + j.r[1] * sd * 0.45, zK - 0.25]
        const p1 = [kx + j.r[0] * sd * 1.95 + j.f[0] * 0.60, ky + j.r[1] * sd * 1.95 + j.f[1] * 0.60, zK - 1.95]
        return sdf.capsule(p0, p1, 0.74, 0.26).paint(pure({ zK, K }, (q) => (q[2] < zK - 1.40 ? K.slice(0, 2) : K)))
      })
      return { cloak: [collarWrap, knot, ...tails] }
    } },
  mantle: { slot: "cloak", colors: { cloak: "red", metal: "brass" },
    is: "an asymmetric battle-tattered war-mantle draped diagonally from a right-chest brooch over the left shoulder and cascading down the left side front and back in ragged pointed tails",
    draw: (F, p, W, B, P) => {
      const K = KEYS.cloak, M = K[0] + KEYS.metal, { j } = F, n0 = Math.max(3.6, outerOf(W) + 0.85)
      // 1. Diagonal chest-to-left-shoulder shawl & folded shoulder roll (a < 0 is character's left: viewer's right in S, viewer's left in N)
      const z0 = F.waist + 1.8, z1 = F.top + 1.35
      const shawl = F.wrap(z0, z1, pure({ n0, z0, z1, share }, (z, a) => {
        const t = share(z, z0, z1), leftRoll = a < -0.35 && a > -2.55 ? 1.55 * Math.sin(Math.PI * Math.min(1, t * 1.15)) : 0
        return n0 + 0.45 + leftRoll
      }), {
        keep: pure({}, (h, a) => {
          // front diagonal edge rising from left-of-center waist across sternum to right-chest clasp at (a=+0.42, h=0.68), exposing the right cuirass & center belt buckle
          if (a >= -0.06) return a < 0.50 && h > 0.44 + a * 0.46 && h < 0.94
          // over left shoulder & upper left back
          if (a > -2.35) return h > 0.22
          // back diagonal edge descending from upper-mid-back toward left side
          return h > 0.24 + (Math.PI + a) * 0.32
        }),
        paint: pure({ K, M }, (h, a, out) => {
          if (!out) return K[0]
          // brass brooch clasp pinning the mantle on the right upper chest
          if (Math.hypot((a - 0.34) * 3.1, (h - 0.68) * 3.4) < 0.52) return M
          // diagonal folded shawl crease lines sweeping toward the left shoulder
          const fold = Math.sin((h * 8.5 - a * 2.2))
          if (fold < -0.68) return K.slice(0, 2)
          if (h > 0.72 && a < -0.4 && a > -2.4) return K.slice(1)
          return K
        }),
      })
      // 2. Draped cloth cape-cap overhanging the left shoulder & upper arm (j.arms[0]), leaving mechanical forearm & hand exposed
      const A = j.arms[0], far = 0 === F.farArm, kA = dim(K, far)
      const capEnd = lerp(A.sh, A.elbow, 0.68)
      const outL = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0])
      const capTip = hung(F, [capEnd[0] + outL[0] * 1.15 - j.f[0] * 0.95, capEnd[1] + outL[1] * 1.15 - j.f[1] * 0.95, capEnd[2] - 2.3], 0.5)
      const cap = sdf.union(
        sdf.capsule([A.sh[0], A.sh[1], A.sh[2] + 0.65], capEnd, F.R.arm[0] + 1.50, F.R.arm[1] + 1.38),
        sdf.capsule(lerp(A.sh, capEnd, 0.6), capTip, F.R.arm[1] + 1.25, 0.55),
        { smooth: 0.45 }
      ).paint(pure({ kA, zE: capEnd[2] }, (q) => (q[2] < zE - 0.8 ? kA.slice(0, 2) : kA)))
      // 3. Asymmetric tattered half-cloak cascading down the left front & left back past the knee in ragged pointed tails
      const D = {
        top: (j2) => j2.chest[2] + 0.4,
        len: (B.body.torso + B.body.hip * 0.72) * (F.mounted ? 0.72 : 1),
        trail: F.mounted ? 0.85 : 0.65,
        keep: pure({}, (h, a) => {
          // cover ONLY character's left half (a < -0.08 in front -> exposes center belt buckle, pale linen strip & right hip tasset cleanly!)
          const inLeft = a < -0.08 && a > -Math.PI - 0.01
          if (!inLeft) return false
          // open cleanly around the left forearm/hand sweep (a in [-1.88..-1.12] below upper shoulder) so the mechanical forearm & broadsword emerge unobstructed in W & SW
          if (h < 0.70 && a > -1.88 && a < -1.12) return false
          // jagged battle-tattered pointed tails along the bottom hem (longest crimson points past the left knee front & back)
          const rag = 0.04 + 0.16 * Math.abs(Math.sin(a * 4.8 + 0.6))
          return h > rag
        }),
        radius: pure({ kb0: F.kb[0] }, (h, a) => (4.25 + 1.95 * (1 - h) + 0.28 * Math.sin(a * 7) * (1 - h)) * kb0),
      }
      const skirt = drape(F, p, { ...D, push: F.mounted ? 0.95 : F.pose?.free ? 1.2 : F.pose?.air !== undefined ? 0.95 : 0.35,
        out: pure({ K }, (h, a, out) => {
          if (!out) return K[0]
          if (h < 0.14) return K.slice(0, 2)
          if (Math.sin(a * 8 + h * 3) < -0.65 && h < 0.82) return K.slice(0, 2)
          return h > 0.78 ? K.slice(1) : K
        }) }, n0, "cloak", P && { P, arms: false })
      return { cloak: [shawl, cap, ...(Array.isArray(skirt.cloak) ? skirt.cloak : [skirt.cloak])] }
    } },
  oven: { slot: "torso", n: 2.6, hangs: true, excludes: ["coat", "vest", "bodice", "breastplate", "breastplate2", "mail", "mail2", "apron", "tabard", "vestments", "loincloth"],
    why: "the bulbous porcelain pot-belly oven cuirass wraps the whole trunk where outer torso layers and aprons sit",
    colors: { torso: "porcelain", trim: "brown", metal: "brass" },
    is: "a smooth egg-shaped porcelain pot-belly cooking oven cuirass banded in a bold bronze belly belt with brass clasps, featuring a flush-integrated sculpted arched dark-iron front oven door with a blazing wood fire hearth",
    draw: (F, p, W) => {
      const K = KEYS.torso, T = KEYS.trim, M = KEYS.metal, { j } = F
      const z0 = F.crotch - 0.15, z1 = F.top + 0.35, H = Math.max(4, z1 - z0)
      const yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      const eggN = pure({ z0, H }, (z) => {
        const t = Math.max(0, Math.min(1, (z - z0) / H))
        return 0.75 + 2.85 * Math.sin(Math.PI * Math.pow(t, 0.78))
      })
      const belly = F.wrap(z0, z1, eggN, { paint: pure({ K, T, M }, (h, a, out) => {
        if (!out) return T[0]
        const aa = Math.abs(a)
        // single bold equatorial bronze belly belt (>= 1.8px tall so it stays rock-steady with zero pixel boiling in walk) with crisp brass clasps
        if (Math.abs(h - 0.22) < 0.085) return (Math.abs(aa - 0.78) < 0.18 || Math.abs(aa - 2.36) < 0.18) ? M : T
        // clean upper collar brass rim tucked under the neckerchief
        if (h > 0.87) return M
        return h < 0.09 ? K.slice(0, 2) : K
      }) })
      F.shells.push(pure({ z0, z1, trunk: F.trunk, eggN }, (z, a) => (z < z0 || z > z1 ? 0 : trunk(z, a, eggN(z)))))
      // sculpted two-tier cast-iron wood-burning belly oven ("forninho"): shaded arched cast-iron hood framing a wide blazing wood-fire opening, real 3D protruding horizontal hearth ledge/sill, twin brass hinges, and rectangular lower ash-damper panel resting cleanly atop the belly belt
      const zDoor = z0 + H * 0.50, [sx, sy] = F.shiftAt(zDoor)
      const rFront = F.trunk(zDoor, 0, eggN(zDoor))
      const scD = Math.max(0.88, Math.min(1.12, H / 11.4))
      const dcx = j.pelvis[0] + sx + j.f[0] * (rFront + 0.08 * scD), dcy = j.pelvis[1] + sy + j.f[1] * (rFront + 0.08 * scD)
      const wDoor = 3.55 * scD, hArch = 3.15 * scD, hBase = 2.45 * scD, depthD = 1.65 * scD
      const ovenBody = sdf.union(
        // lower rectangular cast-iron ash-box housing resting cleanly onto the horizontal belly belt
        sdf.box([wDoor * 2, depthD, hBase], { round: 0.14 * scD }).at(0, -0.45 * scD, -0.5 * hBase - 0.10 * scD),
        // upper semicircular arched cast-iron oven hood
        sdf.cylinder(wDoor, depthD).at(0, 0, -depthD * 0.5).rotate(90, "x").at(0, -0.45 * scD, -0.10 * scD),
        // proud 3D protruding horizontal hearth sill / oven mouth shelf right below the blazing firebox
        sdf.box([wDoor * 2.12, depthD + 0.85 * scD, 0.82 * scD], { round: 0.12 * scD }).at(0, -0.10 * scD, -0.42 * scD),
        { smooth: 0.08 * scD }
      )
      const doorBox = ovenBody.rotate(yaw, "z").at(dcx, dcy, zDoor).paint(pure({ dcx, dcy, zDoor, rx: j.r[0], ry: j.r[1], wDoor, hArch, scD, M, FLAME, GLOW }, (q, n) => {
        const lat = (q[0] - dcx) * rx + (q[1] - dcy) * ry, dz = q[2] - zDoor
        // crisp dark cast-iron protruding horizontal hearth shelf right under the fire (small brass hinge studs ONLY at far outer corners so yellow fire never merges into gold)
        if (dz <= -0.02 * scD && dz >= -0.84 * scD) {
          if (Math.abs(lat) > wDoor * 0.82) return M
          return n[2] > 0.35 ? "jh" : "Jjh"
        }
        // dark cast-iron lower ash-box door below the hearth shelf with recessed black ash-damper slot
        if (dz < -0.84 * scD) {
          if (dz > -1.78 * scD && dz < -1.12 * scD && Math.abs(lat) < wDoor * 0.56) return "J"
          return "Jjh"
        }
        // wide generous arched wood-burning firebox opening (5-6px wide x 3px tall!) directly atop the flat iron hearth shelf
        const rArch = Math.hypot(lat / (wDoor * 0.78), (dz + 0.06 * scD) / (hArch * 0.86))
        if (dz > -0.02 * scD && rArch < 0.96) {
          // triangular wood-fire pyramid rising from a blazing flat yellow hearth bed through vivid orange flames to a glowing red-orange vaulted arch ceiling (rock-steady in walk)
          const flamePeak = (1.75 - Math.abs(lat) * 0.62) * scD
          if (dz < Math.max(0.68 * scD, flamePeak) && Math.abs(lat) < wDoor * 0.68) return FLAME
          return rArch < 0.80 ? GLOW[1] : GLOW[0]
        }
        // dark shaded cast-iron arched oven hood (strongly contrasts against BOTH cream porcelain belly and blazing orange/yellow flames)
        return n[2] > 0.40 ? "jh" : "Jjh"
      }))
      // integrated smooth ivory porcelain shoulder dome caps with crisp brass lower border when no separate shoulder piece overrides them
      const caps = W?.shoulders ? {} : Object.fromEntries(j.arms.map((A, i) => {
        const far = i === F.farArm, k = dim(K, far), mRim = far ? M.slice(0, 3) : M
        const o = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0]), r0 = F.R.arm[0] + 1.4 * TL
        const c = [A.sh[0] + o[0] * 0.35, A.sh[1] + o[1] * 0.35, A.sh[2] + 0.45]
        return [`ovencap${i}`, [withN(j.ball(c, [r0 + 0.65, r0 + 0.75, 1.55]), (h, a, n) => (h < 0.30 ? mRim : n[2] > 0.55 ? k.slice(1) : k))]]
      }))
      return { shirt: [belly, doorBox], ...caps }
    } },
  loincloth: { slot: "apron", colors: { apron: "red", device: "linen" }, is: "a tattered ceremonial relic waist-banner hanging front and back between the thighs from the waist belt with a pale central sigil emblem",
    draw: (F, p, W, B) => {
      const K = KEYS.apron, V = KEYS.device, n = Math.max(2.6, outerOf(W) + 0.45)
      const len = (B.body.thigh + 2.2) * (F.mounted ? 0.65 : 0.95)
      const D = {
        base: "pelvis", top: (j) => j.pelvis[2] + 1.5, len, trail: F.mounted ? 0.55 : 0.25,
        keep: pure({}, (h, a) => {
          const b = Math.abs(a) < Math.PI / 2 ? Math.abs(a) : Math.PI - Math.abs(a)
          const w = 0.56 * (0.78 + 0.22 * h)
          const rag = 0.08 * Math.abs(Math.sin(b * 9))
          return b < w && h > rag
        }),
        radius: pure({ kb0: F.kb[0] }, (h, a) => (3.85 + 0.55 * (1 - h)) * kb0),
      }
      return drape(F, p, { ...D, push: F.mounted ? 0.9 : 0.25,
        out: (h, a, out) => {
          if (!out) return K[0]
          const b = Math.abs(a) < Math.PI / 2 ? Math.abs(a) : Math.PI - Math.abs(a)
          if (h > 0.88) return K.slice(0, 2)
          if (h < 0.14) return K.slice(0, 2)
          // crisp pale vertical relic sigil emblem on front & back panels
          const sigil = (b < 0.12 && h > 0.28 && h < 0.78) || (Math.abs(h - 0.54) < 0.09 && b < 0.30)
          return sigil ? V : K
        } }, n, "loincloth")
    } },
  caparison: { slot: "apron", colors: { apron: "olive", device: "porcelain" }, is: "a pointed botanical cloth tabard and quadruped saddlecloth caparison bordered in pale cream with a centered three-leaf sprout emblem",
    draw: (F, p, W, B) => {
      const K = KEYS.apron, V = KEYS.device
      if (F.centaur) {
        const { j } = F, pv = j.pelvis, f = j.f, r = j.r, zScale = Math.max(0.28, Math.min(1.15, pv[2] / 19.5))
        const zBar = pv[2] - 2.15 * zScale
        const sw = hung(F, [0, 0, 0], 0.35)
        // pointed botanical banner polygon in (t = down, s = across): straight waist top -> gentle taper -> crisp V-point tip
        const bannerAt = (origin, outN, alongS, len, hw, bow = 0.25) => {
          const downU = unit([sw[0] * 0.35, sw[1] * 0.35, -1])
          const fr = frame(origin, downU, alongS)
          const poly = [[0, -hw], [len * 0.72, -hw * 0.94], [len, 0], [len * 0.72, hw * 0.94], [0, hw]]
          return slab(fr, poly, 0.36, pure({ len, hw, K, V }, (t, s) => {
            const u = t / len, b = Math.abs(s) / hw
            // pale cream inner border following the straight edges & pointed V-hem
            const edgeS = u < 0.72 ? 0.94 : Math.max(0.05, 0.94 * (1 - (u - 0.72) / 0.28))
            const nearBorder = Math.abs(b - (edgeS - 0.14)) < 0.14 && u > 0.08
            if (nearBorder) return V
            // centered 3-leaf botanical sprout motif in pale cream
            const stem = b < 0.09 && u > 0.30 && u < 0.68
            const leafL = Math.hypot((b - 0.28) * 2.4, (u - 0.50) * 5.2) < 0.44
            const leafTop = b < 0.16 && u > 0.24 && u < 0.42
            if (stem || leafL || leafTop) return V
            if (u < 0.10) return K.slice(0, 2)
            return K
          }), bow)
        }
        const pt = (fw, sd, z) => [pv[0] + f[0] * fw + r[0] * sd, pv[1] + f[1] * fw + r[1] * sd, z]
        // 1. Front pointed apron hanging cleanly between the front legs
        const frontP = bannerAt(pt(3.55, 0, zBar + 2.35 * zScale), f, r, 11.4 * zScale, 2.05, 0.32)
        // 2. Left & Right pointed flank saddlecloth banners draping off both sides of the quadruped barrel (centered between front & hind legs) + top saddlecloth deck
        const flankL = bannerAt(pt(-6.85, -4.12, zBar + 2.55 * zScale), r.map((v) => -v), f, 11.4 * zScale, 2.55, -0.22)
        const flankR = bannerAt(pt(-6.85, 4.12, zBar + 2.55 * zScale), r, f, 11.4 * zScale, 2.55, 0.22)
        const saddleTop = sdf.capsule(pt(-6.85, -3.95, zBar + 2.45 * zScale), pt(-6.85, 3.95, zBar + 2.45 * zScale), 2.55, 2.55)
          .intersect(sdf.plane([0, 0, -1], -(zBar + 1.35 * zScale)))
          .paint(pure({ px: pv[0] - f[0] * 6.85, py: pv[1] - f[1] * 6.85, fx: f[0], fy: f[1], K, V }, (q) => {
            const along = Math.abs((q[0] - px) * fx + (q[1] - py) * fy)
            return along > 1.95 ? V : K
          }))
        // 3. Rear pointed rump banner hanging cleanly between the hind legs
        const rearP = bannerAt(pt(-16.95, 0, zBar + 0.85 * zScale), f.map((v) => -v), r, 10.6 * zScale, 2.35, -0.28)
        return { caparison: [frontP, flankL, flankR, saddleTop, rearP] }
      }
      // bipedal fallback: crisp pointed botanical front & back tabard banner with pale border & centered 3-leaf sprout
      const n = Math.max(2.6, outerOf(W) + 0.45)
      const len = (B.body.thigh + 2.4) * (F.mounted ? 0.65 : 0.96)
      const D = {
        base: "pelvis", top: (j) => j.pelvis[2] + 1.5, len, trail: F.mounted ? 0.55 : 0.25,
        keep: pure({}, (h, a) => {
          const b = Math.abs(a) < Math.PI / 2 ? Math.abs(a) : Math.PI - Math.abs(a)
          const w = h > 0.26 ? 0.54 : 0.54 * (h / 0.26)
          return b < w
        }),
        radius: pure({ kb0: F.kb[0] }, (h) => (3.85 + 0.50 * (1 - h)) * kb0),
      }
      return drape(F, p, { ...D, push: F.mounted ? 0.9 : 0.25,
        out: pure({ K, V }, (h, a, out) => {
          if (!out) return K[0]
          const b = Math.abs(a) < Math.PI / 2 ? Math.abs(a) : Math.PI - Math.abs(a)
          const w = h > 0.26 ? 0.54 : Math.max(0.06, 0.54 * (h / 0.26))
          if (Math.abs(b - (w - 0.09)) < 0.08 && h < 0.92) return V
          const sprout = (b < 0.07 && h > 0.30 && h < 0.72) || (Math.abs(b - 0.16) < 0.07 && Math.abs(h - 0.52) < 0.09)
          if (sprout) return V
          return h > 0.90 ? K.slice(0, 2) : K
        }) }, n, "caparison")
    } },
}
const CAPELET = { top: (j) => j.chest[2] + 0.6, len: 5.2, trail: 0.5, keep: pure({}, (h, a) => Math.abs(a) > 1), radius: pure({}, (h, a) => 4.6 + 1.2 * (1 - h) + 0.15 * Math.sin(a * 7) * (1 - h)) }
// (a cloak parts where an arm comes out through its opening: on each side its edge moved past the arm's
// elbow, wrist and fist that lie at its heights within 60 degrees behind that edge, the cloth open round them; an arm
// farther back stays under it, the cloth pushed out over it (its march counts the arms))
const parting = (F, D, edge) => {
  const { j } = F, top = D.top(j), z0 = top - D.len, lim = [edge, edge]
  for (const A of j.arms) for (const q of [A.elbow, A.hand, fistOf(F, A)]) {
    if (q[2] < z0 - 1 || q[2] > top + 1.5) continue
    const dx = q[0] - j.chest[0], dy = q[1] - j.chest[1], a = Math.atan2(dx * j.r[0] + dy * j.r[1], dx * j.f[0] + dy * j.f[1])
    if (Math.abs(a) > edge - 0.3 && Math.abs(a) < edge + 1.05) lim[a > 0 ? 1 : 0] = Math.max(lim[a > 0 ? 1 : 0], Math.abs(a) + 0.4)
  }
  return asPure({ keep: D.keep, l0: lim[0], l1: lim[1] }, (h, a) => keep(h, a) && Math.abs(a) > (a > 0 ? l1 : l0))
}
// trousers by rule: each leg to its cuff (a hem in shade; rolled, a roll lit on top), the seat up to the waist, the
// waistband over a tucked shirt (under one that hangs); the knee's crease when it bends past 60 degrees (a step)
const trousersOf = (F, P, W) => {
  const { j, R } = F, K = KEYS.legs, hangs = W.torso?.hangs, z1 = F.waist + (hangs ? 0 : 0.6)
  const legs = j.legs.map((L, i) => {
    const far = i === F.farLeg, k = dim(K, far), t = TL, bent = dress.bend(L.hip, L.knee, L.ankle) > 60
    const hem = (h) => (h > 0.9 ? (P.roll ? k.slice(1) : k.slice(0, 2)) : k)
    if (F.digi) {
      const { stifle, hock } = digiJoints(F, L), end = lerp(stifle, hock, Math.min(0.95, P.cuff * 1.05)), rEnd = R.leg[1] * 1.06 + (R.leg[2] * 0.92 - R.leg[1] * 1.06) * Math.min(0.95, P.cuff * 1.05)
      return [j.limb(L.hip, stifle, R.leg[0] * 1.24 + t, R.leg[1] * 1.08 + t, k), j.limb(stifle, end, R.leg[1] * 1.06 + t, rEnd + t, hem),
        ...(P.roll ? [j.limb(lerp(stifle, end, 0.78), end, rEnd + t + 0.35, rEnd + t + 0.4, k.slice(1))] : [])]
    }
    const end = lerp(L.knee, L.ankle, P.cuff), rEnd = R.leg[1] + (R.leg[2] - R.leg[1]) * P.cuff
    return [j.limb(L.hip, L.knee, R.leg[0] + t, R.leg[1] + t, bent ? (h, a) => (h > 0.75 && Math.abs(a) > 2.2 ? k[0] : k) : k), j.limb(L.knee, end, R.leg[1] + t, rEnd + t + (P.cuff > 0.5 ? 0.15 : 0), hem),
      ...(P.roll ? [j.limb(lerp(L.knee, end, 0.82), end, rEnd + t + 0.4, rEnd + t + 0.45, k.slice(1))] : [])]
  })
  // (the seat: under the waist the trousers', tapering smoothly into the waistband over a tucked shirt so the hip never dents)
  const seatRad = pure({ hangs: !!hangs, waist: F.waist }, (z) => (hangs ? 1 : 1 + 0.72 * Math.max(0, Math.min(1, (z - (waist - 1.9)) / 1.2))))
  const seat = (i) => F.wrap(F.crotch, z1, seatRad, {
    paint: (h) => { const z = F.crotch + h * (z1 - F.crotch); return z > F.waist - 0.7 && !hangs ? (z > F.waist + 0.2 ? K.slice(1) : K.slice(0, 2)) : dim(K, i === F.farLeg) } })
  return halved(F, seat, legs, "tleg")
}
// what the feet wear: a shaft up the shin (as wide as the leg and a layer more, wider at its top, its cuff turned down a
// step lighter) and the foot a layer over the bare one, from the heel behind the shin to the toe ahead, its sole dark
const shoesOf = (F, P, W) => {
  const { j, R } = F, K = KEYS.feet, under = !!W?.shins
  return Object.fromEntries(j.legs.map((L, i) => {
    const k = dim(K, i === F.farLeg), t = (under ? 0.5 : 2) * TL, g = under ? TL * 0.5 : TL * 1.2
    if (F.digi) {
      const { hock } = digiJoints(F, L), top = lerp(L.ankle, hock, Math.min(0.88, P.shaft * 0.9 + 0.12)), rTop = R.leg[2] * 0.92
      return sdf.union(fieldOf(j.limb(L.ankle, top, R.leg[2] * 0.92 + t * 0.85, rTop + t * 0.85 + (under ? 0 : 0.14 * P.shaft), (h) => (h > 0.82 && P.shaft > 0.3 ? k.slice(1) : k))),
        fieldOf(foot(F, L, under ? TL * 0.5 : TL * 1.0, (h) => (h < 0.3 ? K[0] : k))))
    }
    const top = lerp(L.ankle, L.knee, P.shaft), rTop = R.leg[2] + (R.leg[1] - R.leg[2]) * P.shaft
    return sdf.union(fieldOf(j.limb(L.ankle, top, R.leg[2] + t, rTop + t + (under ? 0 : 0.3 * P.shaft), (h) => (h > 0.85 && P.shaft > 0.3 ? k.slice(1) : k))),
      fieldOf(foot(F, L, g, (h) => (h < 0.3 ? K[0] : k))))
  }).map((f, i) => [`boot${i}`, f]))
}
// ---------------------------------------------------------------- armor, and the classes' garments
// Armor is worn as the clothes are: each piece a layer over what it lies on, `n` layers out from the bare body (T0 px a
// layer round the trunk, TL round a limb), with its own edge (a hem, a cuff, a rim a step out and lit) and the shade under
// it. The stack, inside out: a padded gambeson in the shirt's place (2.2), a mail shirt over it (3), a leather jerkin
// (3.4) or a breastplate (3.9) over the mail, the faulds at the waist over the breastplate's hem (4.3), a tabard or a
// cleric's vestments over all of it (4.2 to 4.6); a belt or a sash over whatever is outermost at the waist; a cloak over
// all. Three slots are new, each because no slot sat where its piece lies: `mail` (between the shirt or the padded coat
// and what goes over: a breastplate, a jerkin, a coat), `shoulders` (pauldrons and a fur mantle stand on the shoulder,
// over the torso's pieces and the sleeves, under a cloak), `shins` (greaves and their sabatons go over the boots, which
// keep the feet's slot). The forearms' (bracers, vambraces) take the `arms` slot (it said how the sleeves are worn: over
// a sleeve, the sleeve is worn down), the hands' (gauntlets, gloves) the `hands` slot the wolf's paws are in. Metal is
// painted by the headwear's note: a ramp from a blue-black to a cool light, bands by how it faces (its top lit, a dark
// band where it turns from the sky, lighter again facing down), the one light on a breastplate's ridge, the dark under a
// rim; mail a texture of rows (its rings) in the metal's tones; leather two tones and a dark seam; each its own colors.
pal({ б: "#1b1f2d", в: "#3b4355", г: "#6a7380", д: "#aaaeaf",
  ж: "#191d2b", з: "#394153", и: "#68717e", й: "#a8acad", к: "#f3f1e9", л: "#181c2a", м: "#384052", н: "#67707d", п: "#a7abac", р: "#f2f0e8",
  с: "#171b29", т: "#373f51", у: "#666f7c", ф: "#a6aaab", х: "#f1efe7", ц: "#161a28", ч: "#363e50", ш: "#656e7b", щ: "#a5a9aa", ъ: "#f0eee6",
  ы: "#151927", ь: "#353d4f", э: "#646d7a", ю: "#a4a8a9", я: "#efede5", Б: "#b8962f", Г: "#dcbc4f", Д: "#f6e49b" })
Object.assign(KEYS, { mail: "бвгд", plate: "жзийк", shoulders: "лмнпр", arms: "стуфх", hands: "цчшщъ", shins: "ыьэюя", device: "БГД" })
// metal by how it faces (n the normal in the sprite: x across, y away, z up), its keys K (four tones and a glint): where it
// mirrors the light to the eye (HALF, the headwear's) its two lightest, turning from it a step down each band, the flank
// turned away its two darkest: a polished thing's hard bands, not cloth's soft roll
const SHINE = (K, n) => { const s = dot3(n, HALF); return s > 0.88 ? K.slice(2, 4) : s > 0.62 ? K.slice(1, 4) : s > 0.3 ? K.slice(1, 3) : K.slice(0, 2) }
// a piece painted with its normal: paint(h, a, n)
const withN = (q, paint) => q.field.paint((p, n) => { const [h, a] = q.at(p); return paint(h, a, n) })
// the outermost layer the new pieces put round the trunk (a belt, a cloak, a strap, the mane lie over it; 0: none)
const outerOf = (W) => Math.max(0, ...["torso", "mail", "over", "apron"].map((s) => (typeof W[s]?.n === "function" ? W[s].n(W) : W[s]?.n ?? 0)))
// the layers a band round the trunk at (z, a) needs to lie over what is worn there (F.shell), n0 at least
const overShell = (F, n0) => asPure({ n0, shells: F.shells.slice(), trunk: F.trunk, T0 }, (z, a) => {
  let m = 0
  for (let i = 0; i < shells.length; i++) { const v = shells[i](z, a); if (v > m) m = v }
  return Math.max(n0, 1 + (m + 0.4 - trunk(z, a, 1)) / T0)
})
// a point round the trunk at the height z, the angle a (0 ahead), r px out from the hips' upright
const roundAt = (F, z, a, r) => { const { j } = F, c = Math.cos(a), s = Math.sin(a); return [F.hips[0] + (j.f[0] * c + j.r[0] * s) * r, F.hips[1] + (j.f[1] * c + j.r[1] * s) * r, z] }
// a robe: its body from the waist up (a collar of trim), its skirt from the waist to over the feet (pushed by the legs:
// it tents over a knee), wide sleeves to the wrist, their cuffs and the hem in the trim; `len` its hem's share of the way
// from the waist to the ground, `trim` false: one cloth
const robe = (F, p, W, B, P) => {
  const K = KEYS.torso, R = P.trim ? KEYS.trim : K, body = F.wrap(F.waist - 0.7, F.top + 0.2, P.n, { keep: KEEP_ROBE,
    paint: (h, a, out) => (!out ? K[0] : P.trim && Math.abs(a) < 0.14 ? R : h < 0.12 ? K.slice(0, 2) : K) })
  // (its hem `len` of the way from the waist down to the sole on bipedal bodies; on arachnid bodies, a sculpted conical suspended mantle-drape; on centaur bodies, a clean front chest-apron peplum clearing the horizontal quadruped barrel)
  const D = { base: "pelvis", top: (j) => j.pelvis[2] + 1.4, len: (B.body.hip + 1.4) * (F.arachnid ? 0.74 : F.centaur ? 0.56 : P.len) * (F.mounted ? 0.72 : 1), trail: F.mounted ? 0.55 : 0.3,
    ...(F.centaur ? { keep: pure({}, (h, a) => Math.abs(a) < 1.38 || h > 0.76) } : F.mounted ? { keep: pure({}, (h, a) => h > 0.62 || (Math.abs(a) > 0.58 && Math.abs(a) < 2.65)) } : {}),
    radius: pure({ flare: P.flare, kb0: F.kb[0], digi: !!F.digi, arach: !!F.arachnid }, (h, a) => (arach
      ? (h > 0.56 ? 3.55 + 1.60 * (1 - h) : 0.50 + 3.76 * Math.pow(h / 0.56, 0.85))
      : (3.75 + flare * (1 - h) + (digi && h > 0.30 && h < 0.88 ? 1.25 * Math.max(0, Math.cos(a)) * Math.sin(Math.PI * (h - 0.30) / 0.58) : 0))) * kb0) }
  const skirt = drape(F, p, { ...D, push: F.mounted ? 0.95 : F.pose?.free ? 1.2 : 0.15, out: (h, a, out) => (!out ? K[0] : h < (F.arachnid ? 0.10 : 0.06) ? R.slice(0, 2) : P.trim && h < (F.arachnid ? 0.22 : 0.13) ? R : P.trim && Math.abs(a) < 0.14 ? R : (Math.abs(Math.abs(a) - 1) < 0.08 || Math.abs(Math.abs(a) - 2.15) < 0.08) && h < 0.85 ? K.slice(0, 2) : K) }, P.n + 0.3, "robeskirt")
  const arms = Object.fromEntries(F.j.arms.map((A, i) => {
    const far = i === F.farArm, k = dim(K, far), r = dim(R, far), end = lerp(A.elbow, A.hand, P.cuff), t = 2 * TL
    return [`sleeve${i}`, [F.j.limb(A.sh, A.elbow, F.R.arm[0] + t, F.R.arm[1] + t + 0.2, k), F.j.limb(A.elbow, end, F.R.arm[1] + t + 0.2, F.R.arm[2] + t + P.bell, (h, a, out) => (!out ? k[0] : h > 0.82 ? r : k))]]
  }))
  return { shirt: [body, collar(F, R, P.n)], ...skirt, ...arms }
}
Object.assign(PIECES, {
  // ---- padded: in the shirt's place, over the undershirt
  gambeson: { slot: "torso", n: 2.2, hangs: true, excludes: ["rolledup"], why: "a padded coat's quilted sleeves are too thick to roll up", colors: { torso: "linen" },
    is: "a quilted gambeson to the hips: its quilting in rows a seam apart, a standing collar, closed down the front, its hem flared and in shade, quilted sleeves to the wrist",
    draw: (F) => {
      const K = KEYS.torso, z0 = F.waist - 3.4, H = F.top + 0.3 - z0, big = F.R.body[1] >= 6.0
      // (the quilting: a seam every 1.7 px up the body in the darkest, the channel between it lit by the light's roll)
      const body = F.wrap(z0, F.top + 0.3, pure({ waist: F.waist, z0, big }, (z) => (big ? (z < waist ? 1.15 + (0.35 * (waist - z)) / (waist - z0) : 1.15) : z < waist ? 2.2 + (0.9 * (waist - z)) / (waist - z0) : 2.2)), { paint: (h, a, out) => {
        const z = z0 + h * H - F.waist
        return !out ? K[0] : h < 0.07 ? K.slice(0, 2) : Math.abs(a) < 0.1 ? K[0] : ((z + 9) % 1.7) < 0.5 ? K[0] : K } })
      const arms = Object.fromEntries(F.j.arms.map((A, i) => {
        const k = dim(K, i === F.farArm), t = (big ? 1.35 : 2) * TL, q = (h) => ((h * 4.2) % 1 < 0.22 ? k.slice(0, 2) : k)
        return [`sleeve${i}`, [F.j.limb(A.sh, A.elbow, F.R.arm[0] + t, F.R.arm[1] + t, q), F.j.limb(A.elbow, lerp(A.elbow, A.hand, 0.86), F.R.arm[1] + t, F.R.arm[2] + t, q),
          F.j.limb(lerp(A.elbow, A.hand, 0.68), lerp(A.elbow, A.hand, 0.86), F.R.arm[2] + t + 0.25, F.R.arm[2] + t + 0.3, k.slice(1))]]
      }))
      return { shirt: [body, F.wrap(F.top - 0.7, F.top + 1.1, big ? 1.95 : 3.1, { paint: (h, a, out) => (!out ? K[0] : h > 0.7 ? K.slice(1) : K) })], ...arms }
    } },
  // ---- mail: over the padded coat or a shirt, under what goes over
  mail: { slot: "mail", n: 3, excludes: ["robe", "habit"], why: "a robe's skirt falls wide from the waist where the mail's hem lies: the mail goes under a cleric's vestments instead",
    colors: { mail: "iron" }, is: "a mail shirt to mid-thigh with short sleeves: its rings a texture of rows in the metal's tones, its hem and the sleeves' edges a lit band",
    draw: (F) => {
      const K = KEYS.mail, L = F.j.legs[0], z0 = L.hip[2] + 0.42 * (L.knee[2] - L.hip[2]), H = F.top - z0, big = F.R.body[1] >= 6.0
      // (rows of rings a px apart: a lit row, then a row broken every other px (the rings' links, a step dark), staggered;
      // the hem's last row lit, a step out)
      const ring = (z, a) => (Math.floor(z * 1.05) % 2 ? K.slice(1, 4) : Math.floor(a * 4.4 + 9) % 2 ? K.slice(1, 3) : K.slice(0, 2))
      const body = F.wrap(z0, F.top, pure({ waist: F.waist, z0, big }, (z) => (big ? (z < waist ? 1.65 + (0.35 * (waist - z)) / (waist - z0) : 1.65) : z < waist ? 3 + (0.7 * (waist - z)) / (waist - z0) : 3)), { keep: KEEP_MAIL,
        paint: (h, a, out) => (!out ? K[0] : h < 0.06 ? K.slice(2, 4) : ring(z0 + h * H, a)) })
      const arms = Object.fromEntries(F.j.arms.map((A, i) => {
        const far = i === F.farArm, end = lerp(A.sh, A.elbow, 0.78), t = (big ? 1.85 : 2.8) * TL
        return [`mailarm${i}`, [F.j.limb(A.sh, end, F.R.arm[0] + t, F.R.arm[0] + t + 0.15, (h, a) => (h > 0.8 ? (far ? K.slice(1, 3) : K.slice(2, 4)) : far ? K.slice(0, 2) : ring(h * 5, a)))]]
      }))
      return { mail: body, ...arms }
    } },
  // ---- plate: a breastplate over the mail (or a padded coat, a shirt), its ridge down the middle and the one light on it
  breastplate: { slot: "over", n: 3.9, needs: { either: ["torso", "mail"] }, colors: { plate: "steel" },
    is: "a steel breastplate and its backplate: a ridge down the middle catching the one light, swelling over the chest, a rolled rim at the neck and the arms, its hem a step out at the waist",
    draw: (F) => {
      const K = KEYS.plate, z0 = F.waist - 0.6, z1 = F.top - 0.1, H = z1 - z0, big = F.R.body[1] >= 6.0
      // (the swell ahead, most at two thirds up, in layers, and its two halves meeting in a ridge down the middle; on broad heavy bodies, cinch the waist cleanly into a heroic V-taper cuirass so plate armor never bloats into a barrel)
      const nOf = big
        ? pure({ z0, H }, (z, a) => {
            const t = Math.max(0, Math.min(1, (z - z0) / H))
            return 1.45 + 1.35 * t + (0.85 * Math.max(0, Math.cos(a)) ** 2 + 0.75 * Math.max(0, 1 - Math.abs(a) / 0.95)) * Math.sin(Math.PI * Math.min(1, t * 1.15))
          })
        : pure({ z0, H }, (z, a) => 3.9 + (1.1 * Math.max(0, Math.cos(a)) ** 2 + 1.3 * Math.max(0, 1 - Math.abs(a) / 0.95)) * Math.sin(Math.PI * Math.min(1, ((z - z0) / H) * 1.2)))
      const q = F.wrap(z0, z1, nOf, { keep: KEEP_PLATE })
      F.shells.push(pure({ z0, z1, trunk: F.trunk, nOf }, (z, a) => (z < z0 || z > z1 ? 0 : trunk(z, a, nOf(z, a)))))
      // (its hem a rolled edge, lit; the armholes' edges lit; the backplate turned from the light: a lit band over the
      // shoulder blades, the horizon's dark band under it, lighter again at the small of the back)
      const plate = withN(q, (h, a, n) => (Math.abs(a) < 0.12 && h > 0.18 ? (Math.abs(h - 0.66) < 0.07 ? K[4] : K.slice(2, 4)) : h < 0.09 ? K.slice(2, 4) : h > 0.74 && Math.abs(Math.abs(a) - 1.57) < 0.3 ? K.slice(2, 4)
        : Math.abs(a) > 2.1 ? (h > 0.72 ? K.slice(2, 4) : h > 0.45 ? K.slice(0, 2) : K.slice(1, 3)) : SHINE(K, n)))
      // (the rims: at the neck a roll a step out and lit, at the waist the hem's)
      const rim = F.wrap(z1 - 0.7, z1 + 0.15, big ? 3.1 : 4.6, { keep: KEEP_RIM, paint: (h, a, out) => (!out ? K[0] : K.slice(2, 4)) })
      return { plate: [plate, rim] }
    } },
  pauldrons: { slot: "shoulders", needs: { either: ["torso", "mail", "over"] }, on: "hang from", colors: { shoulders: "steel" },
    is: "pauldrons: a steel dome on each shoulder over two lames down the upper arm, each lame's top edge lit and the shade under it",
    draw: (F) => {
      const K = KEYS.shoulders, { j } = F, big = F.R.body[1] >= 6.0
      return Object.fromEntries(j.arms.map((A, i) => {
        const far = i === F.farArm, k = dim(K.slice(0, 4), far), o = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0]), r0 = F.R.arm[0] + 2.8 * TL
        const c = [A.sh[0] + o[0] * (big ? 0.96 : 0.7), A.sh[1] + o[1] * (big ? 0.96 : 0.7), A.sh[2] + (big ? 0.85 : 0.6)]
        // (the dome standing off the shoulder past the arm: its top facing the sky lit, its rim a lit band round its lower
        // edge, the rest by how it faces; the lames' tops lit, the shade under each)
        const dome = withN(j.ball(c, big ? [r0 + 1.40, r0 + 1.52, 2.38] : [r0 + 1.2, r0 + 1.35, 1.9]), (h, a, n) => (h < 0.2 ? k.slice(2, 4) : n[2] > 0.6 ? k.slice(2, 4) : SHINE(k, n)))
        const lames = [0, 1].map((m) => withN(j.limb(lerp(A.sh, A.elbow, 0.12 + 0.2 * m), lerp(A.sh, A.elbow, 0.3 + 0.2 * m), r0 + 0.95 - 0.25 * m, r0 + 0.75 - 0.25 * m), (h, a, n) => (h < 0.3 ? k.slice(2, 4) : h > 0.8 ? k.slice(0, 2) : SHINE(k, n))))
        return [`pauldron${i}`, [dome, ...lames]]
      }))
    } },
  // ---- the alternatives to the mail, the breastplate and the pauldrons (each in its original's slot, by its rules)
  mail2: { slot: "mail", n: 3, excludes: ["robe", "habit"], why: "a robe's skirt falls wide from the waist where the mail's hem lies: the mail goes under a cleric's vestments instead",
    colors: { mail: "iron" }, is: "a mail shirt, the alternative (the mail's rings a texture of dots, these in rows): to mid-thigh with short sleeves, rows of rings round the body in the metal's tones, lit where the body turns to the light, dark in its folds at the waist and the armpits; it hangs straight from the waist, its hem and the sleeves' ends ragged",
    draw: (F) => {
      const K = KEYS.mail, L = F.j.legs[0], z0 = L.hip[2] + 0.42 * (L.knee[2] - L.hip[2]), H = F.top - z0, big = F.R.body[1] >= 6.0
      // (it hangs cleanly over the hips with a gentle skirt flare so it never juts out like spikes past an open-sided tabard)
      const nOf = pure({ waist: F.waist, z0, big }, (z, a) => (big ? (z < waist ? 1.65 + 0.28 * (waist - z) / (waist - z0) : 1.65) : z < waist ? 3 + 0.45 * (waist - z) / (waist - z0) : 3))
      F.shells.push(pure({ z0, hi: F.waist - 0.8, trunk: F.trunk, nOf }, (z, a) => (z < z0 || z > hi ? 0 : trunk(z, a, nOf(z, a)))))
      // (a row of rings every 2.1 px up the body, round it as the body turns: its upper half the rings' tops, broken where
      // two rings meet (every 2.2 px round, each row staggered half a ring), its lower half the shade under them; the tone by
      // how it faces the light (HALF), less `fold` in a fold)
      const ring = (z, s, u) => {
        const row = Math.floor((z + 99) / 2.1), top = (z + 99) % 2.1 > 1.05, c = (((u / 2.2 + (row % 2) * 0.5) % 1) + 1) % 1
        if (!top || Math.abs(c - 0.5) > 0.36) return s > 0.5 ? K[1] : K[0]
        return s > 0.88 ? K[3] : s > 0.45 ? K[2] : K[1]
      }
      // (the folds: across the flanks at the waist where it gathers, under the arms, and three creases down each side where it
      // hangs from the waist)
      const fold = (z, b) => (Math.abs(z - F.waist) < 0.9 && b > 0.8 && b < 2.3 ? 0.4 : z > F.top - 2.6 && Math.abs(b - 1.57) < 0.5 ? 0.45
        : z < F.waist - 1 && [0.5, 1.3, 2.2].some((c) => Math.abs(b - c) < 0.1) ? 0.35 : 0)
      // (clean hem silhouette with alternating lit/shaded bottom ring row, no jagged teeth poking past a tabard)
      const body = withNO(F.wrap(z0, F.top, nOf, { keep: KEEP_MAIL }), (h, a, n, out) => {
        const z = z0 + h * H, b = Math.abs(a), s = dot3(n, HALF) - fold(z, b)
        if (!out) return K[0]
        if (h < 0.06) return Math.floor((a + 9) * 2.3) % 2 ? (s > 0.4 ? K[2] : K[1]) : K[0]
        return ring(z, s, a * F.trunk(z, a, 3))
      })
      // (the sleeves to above the elbow: rows of rings round the arm, the far one a step darker, the armpit side in shade;
      // their ends ragged: the last row's rings alternately lit and in shade)
      const arms = Object.fromEntries(F.j.arms.map((A, i) => {
        const far = i === F.farArm, end = lerp(A.sh, A.elbow, 0.78), t = 2.8 * TL, len = Math.hypot(...end.map((v, e) => v - A.sh[e]))
        return [`mailarm${i}`, [withN(F.j.limb(A.sh, end, F.R.arm[0] + t, F.R.arm[0] + t + 0.25), (h, a, n) => {
          const s = dot3(n, HALF) - (far ? 0.35 : 0) - (n[2] < -0.3 ? 0.3 : 0)
          if (h > 0.86) return Math.floor((a + 9) * 2.2) % 2 ? (s > 0.4 ? K[2] : K[1]) : K[0]
          return ring((1 - h) * len, s, a * (F.R.arm[0] + t))
        })]]
      }))
      return { mail: body, ...arms }
    } },
  breastplate2: { slot: "over", n: 3.9, needs: { either: ["torso", "mail"] }, colors: { plate: "steel" },
    is: "a steel breastplate, the alternative (the breastplate a smooth swell, this one planes and rims): its backplate with it, a shell standing off the chest: a ridge down the middle with the light on one side of it, a rolled edge at the neck and the armholes, its lower edge flared off the belly with the dark under it, strapped at the flanks",
    draw: (F, p, W) => {
      const K = KEYS.plate, { j } = F, z0 = F.waist - 0.6, z1 = F.top - 0.1, H = z1 - z0, under = ["pauldrons", "pauldrons2"].includes(W.shoulders?.key), big = F.R.body[1] >= 6.0
      // (the swell ahead, most at two thirds up, in layers, and its two halves meeting in a ridge down the middle; on broad heavy bodies, cinch the waist into a heroic V-taper cuirass)
      const nOf = big
        ? pure({ z0, H }, (z, a) => {
            const t = Math.max(0, Math.min(1, (z - z0) / H))
            return 1.45 + 1.35 * t + (0.85 * Math.max(0, Math.cos(a)) ** 2 + 0.75 * Math.max(0, 1 - Math.abs(a) / 0.95)) * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.45 * Math.max(0, 1 - (z - z0) / 1.1)
          })
        : pure({ z0, H }, (z, a) => 3.9 + (1.1 * Math.max(0, Math.cos(a)) ** 2 + 1.3 * Math.max(0, 1 - Math.abs(a) / 0.95)) * Math.sin(Math.PI * Math.min(1, ((z - z0) / H) * 1.2)) + 1.1 * Math.max(0, 1 - (z - z0) / 1.1))
      const q = F.wrap(z0, z1, nOf, { keep: KEEP_PLATE })
      F.shells.push(pure({ z0, z1, trunk: F.trunk, nOf }, (z, a) => (z < z0 || z > z1 ? 0 : trunk(z, a, nOf(z, a)))))
      // (the front's two halves are planes turned off the ridge, each tipped up over the swell and down under it: the half
      // turned to the light its two lightest, the other a band darker; painted by those planes, not the round body's normal)
      const plane = (h, a) => { const sd = Math.sign(a) || 1, tilt = h > 0.6 ? 0.5 : h < 0.32 ? -0.55 : 0; return unit([0, 1, 2].map((e) => j.f[e] * 0.82 + j.r[e] * sd * 0.6 + (e === 2 ? tilt : 0))) }
      const tone = (s) => (s > 0.93 ? K[3] : s > 0.7 ? K[2] : s > 0.35 ? K[1] : K[0])
      const plate = withNO(q, (h, a, n, out) => {
        const z = z0 + h * H, b = Math.abs(a)
        if (!out) return K[0]
        // (the lower edge: a roll lit on top, the plate tucked in over it in shade)
        if (z - z0 < 0.6) return b < 1.9 ? K[3] : K[2]
        if (z - z0 < 1.3) return K[0]
        // (the neck's rolled edge round the opening ahead, the armholes' over the shoulders, each a lit row over a dark one)
        if (h > 0.83 && b < 0.62) return K[3]
        if (h > 0.84 && Math.abs(b - 1.57) < 0.42) return K[3]
        if (h > 0.76 && Math.abs(b - 1.57) < 0.42) return K[0]
        // (the shade the pauldrons cast where they lie over it)
        if (under && h > 0.74 && b > 1.2 && b < 1.9) return K[1]
        // (the straps at the flanks joining the two plates: a dark band, its buckle lit)
        if (Math.abs(b - 1.57) < 0.13 && h > 0.3 && h < 0.6) return Math.abs(h - 0.45) < 0.06 ? K[2] : K[0]
        // (the ridge: a lit line, the one light where the swell turns to it)
        if (b < 0.14 && h > 0.18) return Math.abs(h - 0.66) < 0.07 ? K[4] : K[3]
        if (b < 1.25) return tone(dot3(plane(h, a), HALF))
        // (the backplate turned from the light: a lit band over the shoulder blades, the horizon's dark band under it,
        // lighter again at the small of the back)
        if (b > 2.1) return h > 0.72 ? K[2] : h > 0.55 ? K[1] : K[2]
        return tone(dot3(n, HALF) - 0.15)
      })
      // (the rims: at the neck a roll a step out and lit, behind and at the sides)
      const rim = F.wrap(z1 - 0.7, z1 + 0.15, 4.6, { keep: KEEP_RIM, paint: (h, a, out) => (!out ? K[0] : K.slice(2, 4)) })
      return { plate: [plate, rim] }
    } },
  pauldrons2: { slot: "shoulders", needs: { either: ["torso", "mail", "over"] }, on: "hang from", colors: { shoulders: "steel" },
    is: "pauldrons, the alternative (the pauldrons a dome at the shoulder, these set up on the plate's corner): plates of their own, a shell over each shoulder standing a step off the body, its rolled rim lit with the shade under it, two lames under it down the upper arm each flared out over the next, the dark where they lie over a breastplate",
    draw: (F) => {
      const K = KEYS.shoulders, { j } = F
      return Object.fromEntries(j.arms.map((A, i) => {
        const far = i === F.farArm, k = dim(K, far), o = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0]), r0 = F.R.arm[0] + 2.8 * TL
        const c = [A.sh[0] + o[0] * 1, A.sh[1] + o[1] * 1, A.sh[2] + 1.1]
        // (by how it faces: the one light where it mirrors the light to the eye, its top the sky's two lightest, the band
        // turning from the sky dark, facing down the darkest)
        const tone = (n) => { const s = dot3(n, HALF); return s > 0.93 ? k[4] : s > 0.7 || n[2] > 0.5 ? k[3] : n[2] < -0.3 ? k[1] : s > 0.3 ? k[2] : k[1] }
        // (the shell: wider than it is tall, over the shoulder's cap, its lower edge a rolled rim: lit, its last row dark)
        const dome = withN(j.ball(c, [r0 + 1.1, r0 + 1.25, 1.55]), (h, a, n) => (h < 0.12 ? k[0] : h < 0.27 ? k[3] : tone(n)))
        // (the lames: each a band flared toward its foot, its top lit, its foot in shade, the next under it)
        const lames = [0, 1].map((m) => withN(j.limb(lerp(A.sh, A.elbow, 0.3 + 0.22 * m), lerp(A.sh, A.elbow, 0.5 + 0.22 * m), r0 + 0.45 - 0.15 * m, r0 + 0.9 - 0.15 * m),
          (h, a, n) => (h < 0.35 ? k[3] : h > 0.78 ? k[0] : tone(n))))
        return [`pauldron${i}`, [dome, ...lames]]
      }))
    } },
  // ---- the classes' garments
  robe: { slot: "torso", n: 1.4, hangs: true, trim: true, len: 0.97, flare: 2.4, cuff: 0.82, bell: 1.5, excludes: ["skirt", "rolledup"], why: "a robe is its own skirt and its wide sleeves fall to the wrist",
    colors: { torso: "navy", trim: "mustard" }, is: "a mage's robe: closed to the neck, its skirt from the waist to over the feet, wide sleeves belled at the wrist, a border at the collar, the hem, the cuffs and down the front",
    draw: (F, p, W, B) => robe(F, p, W, B, PIECES.robe) },
  sash: { slot: "belt", needs: { either: ["torso", "legs"] }, colors: { belt: "red" }, is: "a cloth sash wound twice round the waist, knotted at the side, its two ends hanging",
    draw: (F, p, W) => {
      const K = KEYS.belt, n = Math.max(3, outerOf(W) + 0.5), r = Math.max(F.trunk(F.waist, -1.15, n), F.shell(F.waist, -1.15) + 0.4) + 0.3, k = roundAt(F, F.waist - 0.2, -1.15, r)
      const tail = (dz, s) => F.j.limb(k, hung(F, [k[0] + F.j.r[0] * s, k[1] + F.j.r[1] * s, k[2] - dz], 0.8), 0.75, 0.55, (h) => (h > 0.85 ? K.slice(0, 2) : K))
      return { sash: [F.wrap(F.waist - 1, F.waist + 0.9, F.shells.length ? overShell(F, n) : n, { paint: (h, a, out) => (!out ? K[0] : Math.abs(h - 0.48) < 0.08 ? K.slice(0, 2) : h > 0.75 ? K.slice(1) : K) }), F.j.ball(k, [1, 0.9, 0.9], K.slice(1)), tail(3.6, -0.5), tail(2.8, 0.4)] }
    } },
  // ---- leather: a jerkin over a shirt, the mail or bare (sleeveless), its panels stitched or studded; bracers
  jerkin: { slot: "over", n: jerkinN, colors: { over: "brown" }, is: "a leather jerkin to the hips, sleeveless: laced down the front, its panels joined by stitched seams, its hem a step out and in shade",
    draw: (F, p, W) => jerkin(F, W, false) },
  studded: { slot: "over", n: jerkinN, colors: { over: "black", metal: "iron" }, is: "a studded leather jerkin: dark leather to the hips, sleeveless, rows of iron studs, laced down the front",
    draw: (F, p, W) => jerkin(F, W, true) },
  studded2: { slot: "over", n: jerkinN, colors: { over: "black", metal: "iron" }, is: "a studded leather jerkin, the alternative: leather first, six stitched panels each with its sheen and a band of it across the chest, rolled edges, a few iron studs placed down the seams and on the shoulders, not rows over the whole",
    draw: (F, p, W) => studded2(F, W) },
  baldric: { slot: "over", n: 2.3, sleeves: "none", colors: { over: "brown", metal: "gold" },
    is: "crossed brown leather field baldric over chest and back with a gleaming golden compass-rose sternum medallion, upper strap buckle and rear leather harness hub",
    draw: (F) => {
      const K = KEYS.over, G = K[0] + KEYS.metal, z0 = F.waist - 0.5, z1 = F.top + 0.15
      const straps = F.wrap(z0, z1, 2.35, {
        keep: pure({}, (h, a) => {
          const aa = Math.abs(a)
          if (aa < 1.35) {
            // front crossed X-straps + centered circular compass-rose medallion seated cleanly on the upper chest above held items
            const dMed = Math.hypot(a * 2.45, (h - 0.65) * 3.25)
            if (dMed < 0.62) return true
            const d1 = Math.abs(a - (h - 0.62) * 1.48), d2 = Math.abs(a + (h - 0.62) * 1.48)
            return Math.min(d1, d2) < 0.28 && h > 0.06 && h < 0.96
          }
          if (aa > 1.75) {
            // rear crossed X-straps + centered leather diamond harness hub
            const ab = a > 0 ? Math.PI - a : -Math.PI - a
            const dHub = Math.abs(ab) * 2.2 + Math.abs(h - 0.54) * 3.1
            if (dHub < 0.65) return true
            const d1 = Math.abs(ab - (h - 0.52) * 1.45), d2 = Math.abs(ab + (h - 0.52) * 1.45)
            return Math.min(d1, d2) < 0.26 && h > 0.08 && h < 0.94
          }
          return false
        }),
        paint: pure({ K, G }, (h, a, out) => {
          if (!out) return K[0]
          const aa = Math.abs(a)
          if (aa < 1.35) {
            const dMed = Math.hypot(a * 2.45, (h - 0.65) * 3.25)
            if (dMed < 0.62) {
              // golden circular compass-rose medallion: bright rim + dark recessed ring + gleaming star center
              if (dMed > 0.42) return G.slice(1)
              if (Math.abs(a) < 0.06 || Math.abs(h - 0.65) < 0.05) return G.slice(1)
              return K[0]
            }
            // brass buckle on upper-right diagonal strap
            if (a > 0.22 && a < 0.58 && h > 0.72 && h < 0.88) return G.slice(1)
            return h > 0.52 ? K.slice(1) : K
          }
          const ab = a > 0 ? Math.PI - a : -Math.PI - a
          const dHub = Math.abs(ab) * 2.2 + Math.abs(h - 0.54) * 3.1
          if (dHub < 0.65) return dHub > 0.48 ? G : K.slice(0, 2)
          return K.slice(0, 2)
        }),
      })
      // subtle raised 3D golden compass medallion boss on the upper sternum so it reads crisply above held items in S, SW, and W
      const mZ = F.waist + (F.top - F.waist) * 0.65
      const rM = F.trunk(mZ, 0, 2.55)
      const cM = roundAt(F, mZ, 0, rM + 0.25)
      const med = F.j.ball(cM, [1.28, 0.72, 1.28], pure({ G, K, cx: cM[0], cy: cM[1], cz: cM[2] }, (q) => {
        const d = Math.hypot(q[0] - cx, q[2] - cz)
        return d < 0.45 || d > 0.88 ? G.slice(1) : K[0]
      }))
      return { over: [straps, med] }
    } },
  bracers: { slot: "arms", colors: { arms: "brown" }, is: "leather bracers on the forearms over the sleeves' cuffs, two straps each, their edges a step lit",
    draw: (F) => forearms(F, false) },
  vambraces: { slot: "arms", colors: { arms: "steel" }, is: "vambraces: steel tubes on the forearms, a cop over each elbow, their rims lit",
    draw: (F) => forearms(F, true) },
  // ---- the hands (the slot the wolf's paws are in: a gauntlet goes on a paw as on a hand, the paw's size); drawn with the
  // beast's parts, over the arms (draw(F, B, P))
  gauntlets: { slot: "hands", colors: { hands: "steel" }, is: "gauntlets: a block of plated fingers, its knuckles a lit band, a flared cuff over the wrist, its rim lit",
    draw: (F, B, P) => gloves(F, P, true) },
  gloves: { slot: "hands", colors: { hands: "black" }, is: "leather gloves: the fingers a block, a cuff over the wrist a step out",
    draw: (F, B, P) => gloves(F, P, false) },
  // ---- the shins: greaves and their sabatons over the boots
  greaves: { slot: "shins", needs: { feet: ["boots", "highboots", "shoes"] }, excludes: ["robe", "habit", "skirt"], why: "a long hem falls over the shins and the feet where the greaves and the sabatons stand",
    colors: { shins: "steel" }, is: "greaves over the boots from under the knee to the ankle, a cop over the knee, sabatons over the feet in lames from the toe back to the heel (a foot, not a T)",
    draw: (F) => {
      const K = KEYS.shins, { j, R } = F
      return Object.fromEntries(j.legs.map((L, i) => {
        const k = dim(K.slice(0, 4), i === F.farLeg), d = unit([L.toe[0] - L.heel[0], L.toe[1] - L.heel[1], 0])
        const dj = F.digi ? digiJoints(F, L) : undefined, lo = dj ? dj.hock : L.knee, r0 = dj ? R.leg[2] * 0.9 : R.leg[1], top = lerp(lo, L.ankle, 0.08)
        // (the shin: sleek plate fitted cleanly over the boot so shins stay proportional to thighs; the cop: knee/hock dome)
        const shin = withN(j.limb(top, lerp(lo, L.ankle, 0.98), r0 + 0.78, R.leg[2] + 0.72), (h, a, n) => (h < 0.12 || h > 0.9 ? k.slice(2, 4) : SHINE(k, n)))
        const copAt = dj ? dj.stifle : L.knee
        const cop = withN(j.ball([copAt[0] + j.f[0] * 0.35, copAt[1] + j.f[1] * 0.35, copAt[2]], [R.leg[1] + 0.8, R.leg[1] + 0.78, 1.18]), (h, a, n) => (h < 0.22 ? k.slice(0, 2) : SHINE(k, n)))
        // (the sabaton: the boot's foot grown a layer, in lames across it from the toe back: each lame's front edge lit)
        const sab = foot(F, L, TL * 1.9, k), sq = sab.field.paint((q, n) => { const t = (q[0] - L.ankle[0]) * d[0] + (q[1] - L.ankle[1]) * d[1]
          return q[2] < L.ankle[2] - R.foot[2] * 0.2 + 0.25 ? k[0] : ((t + 9) % 1.1) < 0.35 ? k.slice(2, 4) : SHINE(k, n) })
        return [`greave${i}`, [shin, cop, sq]]
      }))
    } },
  faulds: { slot: "belt", needs: { over: ["breastplate", "breastplate2"] }, colors: { plate: "steel" }, is: "faulds: two lames of plate hung from the breastplate's waist over the hips (its own steel), each lame's top edge lit, the shade under it",
    draw: (F, p, W) => {
      const K = KEYS.plate, z0 = F.waist - 3.1, z1 = F.waist + 0.3, n = pure({ z0, z1, share }, (z) => 4.4 + 1.3 * share(z1 - z, 0, z1 - z0))
      const q = F.wrap(z0, z1, n), f = withN(q, (h, a, nn) => { const t = (((1 - h) * (z1 - z0)) % 1.7) / 1.7; return t < 0.28 ? K.slice(2, 4) : t > 0.82 ? K.slice(0, 2) : SHINE(K, nn) })
      F.shells.push(pure({ z0, z1, trunk: F.trunk, n }, (z, a) => (z < z0 || z > z1 ? 0 : trunk(z, a, n(z)))))
      return { faulds: f }
    } },
  cuirass: { slot: "torso", n: 1.7, sleeves: "none", colors: { plate: "bronze", metal: "brass" },
    is: "a weathered segmented relic plate cuirass with high riveted gorget neck collar, diagonal right-shoulder strap and dark recessed articulated waist ribs",
    draw: (F) => {
      const K = KEYS.plate, M = K[0] + KEYS.metal, z0 = F.waist - 0.5, z1 = F.top + 0.25
      const chest = withN(F.wrap(z0, z1, pure({ z0, z1, share }, (z, a) => {
        const t = share(z, z0, z1)
        return t < 0.24 ? 1.15 : 1.75 + 0.55 * Math.sin(Math.PI * Math.min(1, (t - 0.2) * 1.25)) * Math.max(0, Math.cos(a))
      })), (h, a, nn) => {
        // dark recessed mechanical rib segments above the waist belt
        if (h < 0.24) return Math.floor(h * 22) % 2 ? K[0] : K.slice(0, 2)
        // diagonal strap from right shoulder across chest
        if (Math.abs(a) < 1.25 && Math.abs(a - (h - 0.42) * 1.45) < 0.16) return K.slice(0, 2)
        // subtle central breastplate seam & riveted lower plate lip
        if (Math.abs(h - 0.27) < 0.05 || (Math.abs(a) < 0.06 && h > 0.30)) return K.slice(0, 2)
        if (Math.abs(h - 0.34) < 0.04 && Math.abs(Math.sin(a * 6)) > 0.82) return M
        return SHINE(K, nn)
      })
      // proud riveted gorget neck collar
      const g0 = F.top - 0.35, g1 = F.top + 1.30
      const gorget = withN(F.wrap(g0, g1, pure({ g0, g1, share }, (z) => 2.15 - 0.45 * share(z, g0, g1))), (h, a, nn) => {
        if (h > 0.82 || h < 0.16) return K.slice(0, 2)
        if (Math.abs(h - 0.52) < 0.14 && Math.abs(Math.sin(a * 6)) > 0.84) return M
        return SHINE(K, nn)
      })
      return { shirt: [chest, gorget] }
    } },
  tasset: { slot: "belt", colors: { belt: "brown", plate: "bronze", metal: "brass" },
    is: "a heavy buckled warrior's waist belt with asymmetric three-tier segmented riveted armored tasset plates over the right hip and thigh",
    draw: (F, p, W) => {
      const B = KEYS.belt, K = KEYS.plate, M = K[0] + KEYS.metal
      const nBelt = Math.max(3.1, outerOf(W) + 0.55)
      const waistBand = F.wrap(F.waist - 0.95, F.waist + 0.95, F.shells.length ? overShell(F, nBelt) : nBelt, {
        paint: pure({ B, M }, (h, a, out) => {
          if (!out) return B[0]
          // bold rectangular front center brass belt buckle
          if (Math.abs(a) < 0.28) return Math.abs(a) > 0.16 || h < 0.22 || h > 0.78 ? M : B[0]
          return h < 0.18 || h > 0.84 ? B.slice(0, 2) : B
        }),
      })
      // 3-tier curved segmented armored tasset plates hanging cleanly down the character's RIGHT hip & upper thigh (a in [+0.20 .. +2.65])
      const z0 = F.waist - 6.6, z1 = F.waist - 0.35
      const nT = pure({ z0, z1, share }, (z) => 3.55 + 1.75 * share(z1 - z, 0, z1 - z0))
      const plates = withN(F.wrap(z0, z1, nT, {
        keep: pure({}, (h, a) => a > 0.18 && a < 2.62),
      }), (h, a, nn) => {
        // 3 distinct overlapping horizontal lames with dark step shadow + brass edge rivets
        const tier = (1 - h) * 3
        const f = tier - Math.floor(tier)
        if (f < 0.14) return K[0]
        if (f > 0.84) return K.slice(2, 4)
        if (a < 0.36 || a > 2.44) return f > 0.36 && f < 0.64 ? M : K.slice(0, 2)
        return SHINE(K, nn)
      })
      return { belt: [waistBand, plates] }
    } },
  censerbelt: { slot: "belt", colors: { belt: "brown", metal: "gold" },
    is: "a gilded botanical priestess waist cord suspending twin luminous amber glass botanical reliquary vials and an embossed right-hip herbalist satchel",
    draw: (F, p, W) => {
      const K = KEYS.belt, M = KEYS.metal, { j } = F
      const n = Math.max(2.6, outerOf(W) + 0.55)
      const cord = F.wrap(F.waist - 0.55, F.waist + 0.65, n, {
        paint: pure({ K, M }, (h, a, out) => (!out ? K[0] : Math.abs(a) < 0.26 || Math.abs(Math.abs(a) - 0.95) < 0.12 ? M : h > 0.72 ? K.slice(1) : K)),
      })
      const pv = j.pelvis, f = j.f, r = j.r, kb = Math.max(0.76, Math.min(1.15, F.kb[0]))
      const sw = hung(F, [0, 0, 0], 0.42)
      const atHip = (fw, sd, dz) => [pv[0] + f[0] * fw * kb + r[0] * sd * kb + sw[0], pv[1] + f[1] * fw * kb + r[1] * sd * kb + sw[1], F.waist + dz]
      // twin delicate suspended glowing amber glass terrarium vials hanging cleanly OUTSIDE flared skirts at front-right & front-left hips
      const vial = (fw, sd, drop) => {
        const top = atHip(fw, sd, -drop), bot = atHip(fw, sd, -drop - 2.65)
        const chain = sdf.capsule([pv[0] + f[0] * (fw * 0.72 * kb) + r[0] * (sd * 0.72 * kb), pv[1] + f[1] * (fw * 0.72 * kb) + r[1] * (sd * 0.72 * kb), F.waist - 0.15], top, 0.24, 0.22).mat(M)
        const caps = sdf.union(
          sdf.cylinder(0.76, 0.48).at(top[0], top[1], top[2] - 0.38),
          sdf.cylinder(0.76, 0.48).at(bot[0], bot[1], bot[2] - 0.12),
          sdf.sphere(0.38).at(bot[0], bot[1], bot[2] - 0.36),
          { smooth: 0.08 }
        ).mat(M)
        const glass = sdf.cylinder(0.66, 1.95).at(bot[0], bot[1], bot[2] + 0.28).paint(pure({ bz: bot[2] + 1.25, GLOW, FLAME }, (q) => (Math.abs(q[2] - bz) < 0.72 ? FLAME : GLOW[1])))
        return [chain, caps, glass]
      }
      // neat embossed bronze/leather herbalist relic satchel hanging outside the right hip (+j.r)
      const satC = atHip(1.35, 4.65, -2.25)
      const satFr = frame(satC, f, r)
      const satchel = inFrame(satFr, [-1.25, 1.25], [-0.82, 0.82], [-1.35, 1.35],
        pure({}, (t, s, w) => Math.max(Math.abs(t) - 1.05, Math.abs(s) - 0.62, Math.abs(w) - 1.15) - 0.12),
        pure({ K, M }, (t, s, w) => (Math.abs(w - 0.28) < 0.18 || (Math.abs(t) < 0.28 && Math.abs(w - 0.22) < 0.30) ? M : w > 0.38 ? K.slice(1) : K)))
      return { belt: [cord, satchel, ...vial(3.65, 3.35, 4.15), ...vial(3.95, -2.75, 2.75)] }
    } },
  // ---- cloth over armor: a tabard (a cross, or a band across the chest), a cleric's vestments
  tabard: { slot: "apron", needs: { either: ["mail", "over:breastplate", "over:breastplate2"] }, on: "go over", n: 4.3, device: "cross", colors: { apron: "green", device: "mustard" },
    is: "a tabard over mail or plate: two panels hung from the shoulders to the knee, front and back, open at the sides, its hem in shade, a cross on it in a second color",
    draw: (F, p, W, B) => panels(F, p, W, B, PIECES.tabard) },
  tabardband: { slot: "apron", needs: { either: ["mail", "over:breastplate", "over:breastplate2"] }, on: "go over", n: 4.3, device: "band", colors: { apron: "teal", device: "white" },
    is: "a tabard over mail or plate, two panels to the knee, a band across the chest in a second color",
    draw: (F, p, W, B) => panels(F, p, W, B, PIECES.tabardband) },
  vestments: { slot: "apron", needs: { either: ["torso", "mail"] }, on: "go over", n: 4.2, device: "stole", colors: { apron: "white", device: "mustard" },
    is: "a cleric's vestments: a long open-sided cloth to the shin over the torso or the mail, a stole down its front in two bands, its hem bordered",
    draw: (F, p, W, B) => panels(F, p, W, B, PIECES.vestments) },
  // ---- the classes' cloth: a monk's habit, a fur mantle
  habit: { slot: "torso", n: 1.3, hangs: true, trim: false, len: 0.88, flare: 1.5, cuff: 0.6, bell: 1.1, excludes: ["skirt", "rolledup"], why: "a habit is its own skirt and its sleeves are wide",
    colors: { torso: "canvas" }, is: "a monk's habit: a plain robe closed to the neck, to the ankles, its sleeves wide to mid-forearm",
    draw: (F, p, W, B) => robe(F, p, W, B, PIECES.habit) },
  surcoat: { slot: "torso", n: 1.4, hangs: true, sleeves: "none", excludes: ["skirt", "rolledup"], why: "a ceremonial surcoat is sleeveless with its own layered pointed skirt",
    colors: { torso: "plum", trim: "linen", metal: "gold" },
    is: "sleeveless layered ceremonial vestments: fitted bodice with central stole, gold-trimmed outer panels over pale layered side-tails and pointed hem stopping above the shins to expose the arms and lower legs",
    draw: (F, p, W, B) => {
      const K = KEYS.torso, R = KEYS.trim, G = K[0] + KEYS.metal, Rl = K[0] + R.slice(1)
      const body = F.wrap(F.waist - 0.7, F.top + 0.2, 1.4, { keep: KEEP_JERKIN,
        paint: (h, a, out) => {
          const b = Math.abs(a)
          if (!out) return K[0]
          if (b < 0.24 || b > 2.88) return Rl
          if (b < 0.34 || b > 2.78) return G
          if (h < 0.14) return G
          return K
        } })
      const D = {
        base: "pelvis", top: (j) => j.pelvis[2] + 1.4,
        len: (B.body.hip + 1.4) * (F.arachnid ? 0.74 : F.centaur ? 0.54 : 0.61) * (F.mounted ? 0.78 : 1),
        trail: F.mounted ? 0.55 : 0.35,
        keep: pure({ mnt: !!F.mounted, arach: !!F.arachnid, cent: !!F.centaur }, (h, a) => {
          const b = Math.abs(a)
          if (cent && b > 1.38 && h < 0.76) return false
          if (mnt && h <= 0.62 && (b <= 0.58 || b >= 2.65)) return false
          // on arachnid bodies: continuous diamond-pointed conical gown tapering into one single centered point right around the bronze anchor spire collar
          if (arach) {
            return true
          }
          // pointed ceremonial hem: long front/back stole tips & angled side-tails, notched cleanly between panels
          const tip = b < 0.34 || b > 2.80 ? 0.0 : b > 0.75 && b < 2.38 ? 0.08 + 0.14 * Math.abs(Math.cos(b * 2)) : 0.22
          return h > tip
        }),
        radius: pure({ kb0: F.kb[0], digi: !!F.digi, arach: !!F.arachnid }, (h, a) => (arach ? (h > 0.58 ? 3.55 + 1.65 * (1 - h) : 0.42 + 3.82 * Math.pow(h / 0.58, 0.85)) : (3.75 + 2.35 * (1 - h) + (digi && h > 0.18 && h < 0.86 ? 1.15 * Math.max(0, Math.cos(a)) * Math.sin(Math.PI * (h - 0.18) / 0.68) : 0))) * kb0),
      }
      const skirt = drape(F, p, { ...D, push: F.mounted ? 0.95 : F.pose?.free ? 1.2 : 0.2,
        out: (h, a, out) => {
          const b = Math.abs(a)
          if (!out) return K[0]
          if (F.arachnid) {
            // arachnid reliquary gown: deep crimson diamond-pointed center panels flanked by flowing ivory lace side flounces & thin gilt embroidery
            if (b > 0.60 && b < 2.54) {
              const lace = 0.62 + 0.14 * Math.sin(b * 2)
              if (h < lace) return h > lace - 0.06 ? G : Rl
              return K
            }
            if (h < 0.08 || (b > 0.52 && b < 0.60) || (b > 2.54 && b < 2.62)) return G
            if (b < 0.12 && h > 0.14 && h < 0.78) return G
            return (Math.abs(b - 0.34) < 0.07 || Math.abs(b - 2.80) < 0.07) && h < 0.84 ? K.slice(0, 2) : K
          }
          // front & back central cream stole panels with thin gold border & dark lunar emblem on lower front
          if (b < 0.26 || b > 2.86) {
            if (b < 0.16 && h > 0.24 && h < 0.42 && Math.hypot(b * 6, (h - 0.33) * 14) < 0.85) return K[0]
            return h < 0.08 ? G : Rl
          }
          if (b < 0.35 || b > 2.77) return G
          // pale layered under-skirt tails peeking out along the lower side diagonal cut
          const diag = 0.28 + 0.20 * Math.abs(Math.sin(b))
          if (h < diag) return h < diag - 0.07 ? Rl : G
          if (h < diag + 0.06) return G
          return (Math.abs(b - 1.1) < 0.08 || Math.abs(b - 2.1) < 0.08) && h < 0.86 ? K.slice(0, 2) : K
        } }, 1.7, "robeskirt")
      return { shirt: [body, collar(F, G, 1.4)], ...skirt }
    } },
  scholar: { slot: "torso", n: 1.4, hangs: true, sleeves: "none", excludes: ["skirt", "rolledup"], why: "a layered scholar's robe has its own draped capelet sleeves and layered skirt",
    colors: { torso: "slate", trim: "linen", metal: "gold" },
    is: "layered wanderer-scholar vestments: gold-trimmed dark capelet tunic over dramatic flowing pale draped under-sleeves exposing the forearms, gold-trimmed split outer skirt over pleated pale under-skirt tails and a central pointed pale front stole",
    draw: (F, p, W, B) => {
      const K = KEYS.torso, R = KEYS.trim, G = K[0] + KEYS.metal, Rl = K[0] + R.slice(1), { j } = F
      const body = F.wrap(F.waist - 0.7, F.top + 0.25, 1.4, { keep: KEEP_JERKIN,
        paint: pure({ K, G }, (h, a, out) => {
          const b = Math.abs(a)
          if (!out) return K[0]
          if (h > 0.88 && b < 0.55) return G
          if (b > 0.75 && b < 0.88 && h > 0.52) return G
          if (h < 0.12) return G
          return K
        }) })
      // signature layered scholar sleeves: short gold-trimmed dark outer capelet over wide billowing pale handkerchief-drape under-sleeves leaving mechanical/armored forearms clearly exposed
      const sleeveParts = Object.fromEntries(j.arms.map((A, i) => {
        const far = i === F.farArm, kOut = dim(K, far), kG = far ? K[0] + KEYS.metal.slice(0, 1) : G, kIn = dim(Rl, far)
        const r0 = F.R.arm[0], r1 = F.R.arm[1]
        const capEnd = lerp(A.sh, A.elbow, 0.58)
        const cape = j.limb(A.sh, capEnd, r0 + 0.85, r1 + 1.55, pure({ kOut, kG }, (h) => (h > 0.76 ? kG : kOut)))
        // flowing pale linen under-sleeve billowing outward and downward below the dark capelet into a dramatic pointed handkerchief drape
        const drpTop = lerp(A.sh, A.elbow, 0.44), drpMid = lerp(A.sh, A.elbow, 0.94)
        const outDir = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0])
        const backDir = [-j.f[0], -j.f[1], 0]
        const drpTip = hung(F, [drpMid[0] + outDir[0] * 2.15 + backDir[0] * 1.25, drpMid[1] + outDir[1] * 2.15 + backDir[1] * 1.25, drpMid[2] - 7.1], 0.55)
        const drpFore = lerp(A.elbow, A.hand, 0.18)
        const under = sdf.union(
          sdf.capsule(drpTop, drpFore, r1 + 1.15, r1 + 1.05),
          sdf.capsule(drpMid, drpTip, r1 + 1.65, 0.58),
          { smooth: 0.48 }
        ).paint(pure({ kIn, zMid: drpMid[2], zTip: drpTip[2] }, (q) => (q[2] < zMid - (zMid - zTip) * 0.72 ? kIn.slice(0, 2) : kIn)))
        return [`sleeve${i}`, [cape, under]]
      }))
      const D = {
        base: "pelvis", top: (j2) => j2.pelvis[2] + 1.4,
        len: (B.body.hip + 1.4) * (F.arachnid ? 0.74 : F.centaur ? 0.56 : 0.63) * (F.mounted ? 0.78 : 1),
        trail: F.mounted ? 0.55 : 0.35,
        keep: pure({ mnt: !!F.mounted, arach: !!F.arachnid, cent: !!F.centaur }, (h, a) => {
          const b = Math.abs(a)
          if (cent && b > 1.38 && h < 0.76) return false
          if (mnt && h <= 0.62 && (b <= 0.58 || b >= 2.65)) return false
          if (arach) return true
          // central front pointed stole tip + graceful diagonal side tails exposing the lower mechanical shins & boots
          const tip = b < 0.30 ? 0.04 + b * 0.45 : b > 0.85 && b < 2.35 ? 0.05 + 0.08 * Math.abs(Math.cos(b * 2)) : 0.14
          return h > tip
        }),
        radius: pure({ kb0: F.kb[0], digi: !!F.digi, arach: !!F.arachnid }, (h, a) => (arach ? (h > 0.58 ? 3.55 + 1.65 * (1 - h) : 0.42 + 3.82 * Math.pow(h / 0.58, 0.85)) : (3.95 + 2.65 * (1 - h) + (digi && h > 0.18 && h < 0.86 ? 1.15 * Math.max(0, Math.cos(a)) * Math.sin(Math.PI * (h - 0.18) / 0.68) : 0))) * kb0),
      }
      const skirt = drape(F, p, { ...D, push: F.mounted ? 0.95 : F.pose?.free ? 1.2 : F.pose?.air !== undefined ? 0.95 : 0.35,
        out: pure({ K, G, Rl, arach: !!F.arachnid }, (h, a, out) => {
          const b = Math.abs(a)
          if (!out) return K[0]
          if (arach) {
            if (b > 0.62 && b < 2.52) return h < 0.58 ? Rl : K
            if (h < 0.08 || Math.abs(b - 0.58) < 0.06 || Math.abs(b - 2.56) < 0.06) return G
            return K
          }
          // front central pale pointed stole with crisp thin gold border & subtle golden botanical sprig
          if (b < 0.25) {
            if (h < 0.12 + b * 0.35) return G
            if (b < 0.05 && h > 0.24 && h < 0.64) return G
            if (b < 0.13 && (Math.abs(h - 0.38) < 0.035 || Math.abs(h - 0.50) < 0.035)) return G
            return Rl
          }
          if (b < 0.31) return G
          // flowing pale pleated under-skirt clearly peeking out below the diagonal thin-gold-trimmed dark outer coat hem
          const outerHem = b < 1.25 ? 0.30 + 0.18 * ((b - 0.31) / 0.94) : b < 2.35 ? 0.46 - 0.10 * ((b - 1.25) / 1.10) : 0.34
          if (h < outerHem - 0.05) return Rl
          if (h < outerHem + 0.01) return G
          // sleek thin gold vertical coat edging along the rear seams
          if (Math.abs(b - 2.46) < 0.055 && h < 0.88) return G
          return (Math.abs(b - 1.05) < 0.08 || Math.abs(b - 2.15) < 0.08) && h < 0.86 ? K.slice(0, 2) : K
        }) }, 1.7, "robeskirt")
      return { shirt: [body, collar(F, G, 1.4)], ...sleeveParts, ...skirt }
    } },
  sanctuary: { slot: "torso", n: 1.4, hangs: true, sleeves: "none", excludes: ["skirt", "rolledup"], why: "layered sanctuary priestess vestments have their own draped shawl sleeves and billowing tiered skirt",
    colors: { torso: "green", trim: "porcelain", metal: "gold" },
    is: "ornate multi-tiered botanical priestess vestments: ivory-porcelain leaf-embroidered capelet shawl sleeves exposing mechanical forearms, gold-laced botanical-green bodice, and dramatic billowing tiered ivory-and-green sanctuary skirt with golden vine embroidery stopping above the shins to reveal avian legs and talons",
    draw: (F, p, W, B) => {
      const K = KEYS.torso, R = KEYS.trim, G = K[0] + KEYS.metal, Rl = K[0] + R.slice(1), { j } = F
      // fitted lush botanical-green bodice with ivory front corseted chemise panel & golden neckline trim
      const body = F.wrap(F.waist - 0.7, F.top + 0.25, 1.45, { keep: KEEP_JERKIN,
        paint: pure({ K, G, Rl }, (h, a, out) => {
          const b = Math.abs(a)
          if (!out) return K[0]
          if (h > 0.86) return G
          if (b < 0.30 && h > 0.24) return Math.abs(b) < 0.09 ? G : Rl
          if (b < 0.42 && h > 0.22) return G
          if (h < 0.12) return G
          return K
        }) })
      // delicate scalloped ivory-porcelain capelet shawl sleeves with botanical green leaf embroidery framing the shoulders while leaving slender mechanical forearms exposed
      const slimB = F.R.body[1] < 3.5
      const sleeveParts = Object.fromEntries(j.arms.map((A, i) => {
        const far = i === F.farArm, kIn = dim(Rl, far), kG = far ? K[0] + KEYS.metal.slice(0, 1) : G, kLeaf = dim(K, far)
        const r0 = F.R.arm[0], r1 = F.R.arm[1]
        const capEnd = lerp(A.sh, A.elbow, slimB ? 0.58 : 0.72)
        const shawl = j.limb(A.sh, capEnd, r0 + (slimB ? 0.65 : 1.05), r1 + (slimB ? 1.25 : 1.95), pure({ kIn, kG, kLeaf }, (h) => (h > 0.84 ? kG : h > 0.48 && h < 0.72 ? kLeaf : kIn)))
        // graceful sweeping pale ivory shawl-wing tails with green botanical sprig edging cascading diagonally out-and-back from the upper arms
        const drpMid = lerp(A.sh, A.elbow, 0.84)
        const outDir = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0])
        const backDir = [-j.f[0], -j.f[1], 0]
        const drpTip = hung(F, [drpMid[0] + outDir[0] * (slimB ? 2.45 : 3.15) + backDir[0] * (slimB ? 2.15 : 2.45), drpMid[1] + outDir[1] * (slimB ? 2.45 : 3.15) + backDir[1] * (slimB ? 2.15 : 2.45), drpMid[2] - (slimB ? 8.8 : 9.8)], 0.58)
        const tail = sdf.capsule(drpMid, drpTip, r1 + (slimB ? 1.05 : 1.55), 0.52).paint(pure({ kIn, kG, kLeaf, zMid: drpMid[2], zTip: drpTip[2] }, (q) => {
          const u = (q[2] - zTip) / Math.max(1, zMid - zTip)
          return u < 0.14 ? kG : u > 0.24 && u < 0.36 ? kLeaf : u < 0.24 ? kIn.slice(0, 2) : kIn
        }))
        return [`sleeve${i}`, [shawl, tail]]
      }))
      // graceful flowing multi-tiered sanctuary skirt hugging a narrow delicate waist and stopping high enough to reveal long slender gilded avian legs & splayed talons!
      const D = {
        base: "pelvis", top: (j2) => j2.pelvis[2] + 1.4,
        len: (B.body.hip + 1.4) * (F.arachnid ? 0.74 : F.centaur ? 0.56 : (slimB || F.digi ? 0.53 : 0.60)) * (F.mounted ? 0.78 : 1),
        trail: F.mounted ? 0.55 : 0.42,
        keep: pure({ mnt: !!F.mounted, arach: !!F.arachnid, cent: !!F.centaur }, (h, a) => {
          const b = Math.abs(a)
          if (cent && b > 1.38 && h < 0.76) return false
          if (mnt && h <= 0.62 && (b <= 0.58 || b >= 2.65)) return false
          if (arach) return true
          // multi-pointed botanical handkerchief hem: graceful high front arch exposing the long slender shins + sweeping pointed side & back tails!
          const tip = b < 0.42 ? 0.24 - 0.10 * Math.cos(b * 3.6) : b > 2.55 ? 0.04 + 0.08 * (Math.PI - b) : 0.06 + 0.14 * Math.abs(Math.sin(b * 3.0))
          return h > tip
        }),
        radius: pure({ kb0: F.kb[0], digi: !!F.digi, arach: !!F.arachnid, slimB }, (h, a) => (arach
          ? (h > 0.58 ? 3.55 + 1.65 * (1 - h) : 0.42 + 3.82 * Math.pow(h / 0.58, 0.85))
          : ((slimB ? 3.25 : 4.10) + (slimB ? 3.85 : 4.45) * Math.pow(1 - h, 0.92) + 0.35 * Math.cos(a * 6) * (1 - h) + (digi && h > 0.20 && h < 0.85 ? 0.65 * Math.max(0, Math.cos(a)) * Math.sin(Math.PI * (h - 0.20) / 0.65) : 0))) * kb0),
      }
      const skirt = drape(F, p, { ...D, push: F.mounted ? 0.95 : F.pose?.free ? 1.2 : F.pose?.air !== undefined ? 0.95 : 0.35,
        out: pure({ K, G, Rl, arach: !!F.arachnid }, (h, a, out) => {
          const b = Math.abs(a)
          if (!out) return K[0]
          if (arach) return b > 0.62 && b < 2.52 ? (h < 0.58 ? Rl : K) : h < 0.08 ? G : K
          // front central embroidered cream-ivory stole panel with lush green botanical leaf sprig down the middle & delicate gold edge
          if (b < 0.25) {
            if (b < 0.09 && h > 0.24 && h < 0.82) return K.slice(1)
            if (b < 0.17 && (Math.abs(h - 0.54) < 0.08 || Math.abs(h - 0.34) < 0.07)) return K.slice(1)
            if (b > 0.20) return G
            return Rl
          }
          // rear pointed botanical-green royal train with centered golden vine-leaf embroidery & ivory under-hem (matching back.png!)
          if (b > 2.42) {
            const rearHem = 0.22 + 0.22 * (Math.PI - b)
            if (h < rearHem - 0.06) return Rl
            if (h < rearHem) return G
            if ((Math.PI - b < 0.10 && h > rearHem + 0.06 && h < 0.84) || (Math.PI - b < 0.26 && Math.abs(h - 0.56) < 0.07)) return G
            return K
          }
          // sweeping tiered ivory outer handkerchief drapes alternating with lush botanical-green gold-embroidered mid-panels along the flanks
          const midTier = 0.30 + 0.16 * Math.sin(b * 2.2)
          if (h < midTier - 0.05) return Rl
          if (h < midTier + 0.02) return G
          if (b > 1.48 && b < 1.98 && h > 0.52) return Rl
          if (Math.abs(b - 0.86) < 0.07 && h > 0.44 && h < 0.78) return G
          return (Math.abs(b - 1.10) < 0.07 || Math.abs(b - 2.22) < 0.07) && h < 0.86 ? K.slice(0, 2) : K
        }) }, 1.7, "robeskirt")
      return { shirt: [body, collar(F, G, 1.4)], ...sleeveParts, ...skirt }
    } },
  overgrown: { slot: "shoulders", colors: { shoulders: "porcelain", trim: "moss", metal: "brass" },
    is: "heavy rounded ceramic-and-brass shoulder domes with antique-brass lower rims and lush asymmetric green moss draped over the left shoulder",
    draw: (F) => {
      const K = KEYS.shoulders, T = KEYS.trim, M = KEYS.metal, { j } = F
      return Object.fromEntries(j.arms.map((A, i) => {
        const far = i === F.farArm, k = dim(K.slice(0, 4), far), mRim = far ? M.slice(0, 3) : M.slice(1), o = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0])
        const r0 = F.R.arm[0] + 2.6 * TL, c = [A.sh[0] + o[0] * 0.90, A.sh[1] + o[1] * 0.90, A.sh[2] + 0.72]
        const dome = withN(j.ball(c, [r0 + 1.25, r0 + 1.38, 2.55]), (h, a, n) => {
          // lush asymmetric moss blanket draped across the left shoulder dome (i === 0) with tiny pale wildflower flecks, plus a small sprout on the right peak
          if (i === 0 && (h > 0.54 || (h > 0.34 && Math.sin(a * 5 + 0.6) > -0.10))) {
            if (h > 0.72 && Math.abs(Math.sin(a * 7 + 1.2)) > 0.92) return K[4]
            return n[2] > 0.52 ? T : T.slice(0, 2)
          }
          if (i === 1 && h > 0.84 && Math.sin(a * 4) > 0.35) return T
          if (h < 0.24) return mRim
          return n[2] > 0.50 ? k.slice(2, 4) : SHINE(k, n)
        })
        const lame = withN(j.limb(lerp(A.sh, A.elbow, 0.16), lerp(A.sh, A.elbow, 0.34), r0 + 0.90, r0 + 0.74), (h, a, n) => (h < 0.32 ? mRim : SHINE(k, n)))
        return [`pauldron${i}`, [dome, lame]]
      }))
    } },
  spiked: { slot: "shoulders", colors: { shoulders: "bronze" },
    is: "an asymmetric single heavy spiked gladiator/veteran pauldron on the right shoulder with a clean stepped upper-arm lame and three bold forged metal spikes",
    draw: (F) => {
      const K = KEYS.shoulders, { j } = F, i = 1, A = j.arms[i]
      const far = i === F.farArm, k = dim(K, far), o = unit([A.sh[0] - j.chest[0], A.sh[1] - j.chest[1], 0]), r0 = F.R.arm[0] + 2.5 * TL
      const c = [A.sh[0] + o[0] * 0.68, A.sh[1] + o[1] * 0.68, A.sh[2] + 0.88]
      const tone = (n) => { const s = dot3(n, HALF); return s > 0.92 ? k[4] : s > 0.68 || n[2] > 0.5 ? k[3] : n[2] < -0.35 ? k[1] : s > 0.25 ? k[2] : k[1] }
      // clean metallic pauldron dome + single sleek stepped upper-arm lame (warm shaded bronze rims, zero pitch-black upper-arm blob)
      const dome = withN(j.ball(c, [r0 + 1.38, r0 + 1.48, 2.20]), (h, a, n) => (h < 0.18 ? k[1] : h < 0.34 ? k[3] : tone(n)))
      const lame = withN(j.limb(lerp(A.sh, A.elbow, 0.28), lerp(A.sh, A.elbow, 0.56), r0 + 0.72, r0 + 1.02),
        (h, a, n) => (h < 0.28 ? k[3] : h > 0.82 ? k[1] : tone(n)))
      // 3 unmistakable bold forged tapered spikes jutting up-and-outward past the right pauldron silhouette in ALL views (S, SW, SE, E, NE, N)
      const spk = (du, dr, df, len, rad) => {
        const dir = unit([o[0] * dr + j.f[0] * df, o[1] * dr + j.f[1] * df, du])
        const p0 = [c[0] + dir[0] * (r0 + 0.85), c[1] + dir[1] * (r0 + 0.85), c[2] + dir[2] * 1.35]
        const p1 = [p0[0] + dir[0] * len, p0[1] + dir[1] * len, p0[2] + dir[2] * len]
        return sdf.capsule(p0, p1, rad, 0.34).mat(k.slice(2, 5))
      }
      const spikes = [
        spk(0.86, 0.62, 0.04, 3.85, 0.72),
        spk(0.46, 0.92, 0.10, 3.45, 0.64),
        spk(0.05, 0.98, -0.06, 2.85, 0.56),
      ]
      return { pauldron1: [dome, lame, ...spikes] }
    } },
  furs: { slot: "shoulders", beast: false, whyBeast: "its own mane spreads over the shoulders where a mantle lies", colors: { shoulders: "fur" },
    is: "a fur mantle over the shoulders and the upper arms, its hem ragged in tufts, the fur's strokes down its fall",
    // (built over what it covers: the torso's pieces and the upper arms)
    draw: (F, p, W, B, P) => {
      const K = KEYS.shoulders, z0 = F.top - 3.4, z1 = F.top + 1.4, m = Math.max(0, outerOf(W) - 2.5)
      return { furs: F.wrap(z0, z1, coverWrap(F, P, "furs", z0, z1, pure({ m, z0, z1, share }, (z) => 6.2 + m - (4.6 + m) * share(z, z0, z1) ** 1.4), true), { keep: pure({}, (h, a) => h > 0.13 || Math.sin(a * 11 + 1) > -0.1),
        paint: (h, a, out) => (!out ? K[1] : h < 0.2 ? K.slice(1, 3) : Math.abs(Math.sin(a * 7)) < 0.28 ? K.slice(1, 4) : h > 0.75 ? K.slice(3, 5) : K.slice(2, 5)) }) }
    } },
})
// each piece its name and its layer (the table above: what it lies over)
for (const [k, P] of Object.entries(PIECES)) Object.assign(P, { key: k, layer: { torso: 1, mail: 2, over: 2.5, legs: 1, feet: 2, shins: 2.5, belt: 3, apron: 3.5, shoulders: 3.6, cloak: 4, arms: 1, hands: 2 }[P.slot] })
// the parts a body and its pieces make (rig3d's), by rule
const worn = (B, W, digi = false, skin, bony = false, mech = false) => { const cache = new Map(); return (j, p) => {
  const F = Object.assign(frameOf(j, B, digi, skin, bony, mech), { pose: p, mounted: p?.mounted, cache }), P = bare(F, W)
  if (p.lag) F.lag = p.lag
  // (a tabard or vestments before the belt, which goes over them: their shell is made when they are)
  for (const s of W.apron?.n ? ["torso", "mail", "over", "legs", "feet", "shins", "arms", "apron", "belt", "shoulders", "cloak"] : ["torso", "mail", "over", "legs", "feet", "shins", "arms", "belt", "apron", "shoulders", "cloak"]) {
    const Q = W[s]
    if (!Q) continue
    Object.assign(P, Q.draw ? Q.draw(F, p, W, B, P) : s === "legs" ? trousersOf(F, Q, W) : s === "feet" && Q.shaft ? shoesOf(F, Q, W) : {})
  }
  // a beast's own: the mane and the tail parts of their own, paws in the bare hands' place
  for (const s of BEASTLY) if (W[s]) Object.assign(P, W[s].draw(F, B, P, W))
  // what of the headwear lies on the body: a hood's cowl, the hood down, a coif's skirt (over the collar and the mane), or a custom function
  if (W.headwear?.body) Object.assign(P, typeof W.headwear.body === "function" ? W.headwear.body(F, P) : HWBODY[W.headwear.body](F, P))
  // what of the hair and the beard falls past the head: down the back, down the chest
  for (const s of ["hair", "beard"]) if (W[s]?.body) Object.assign(P, W[s].body(F, B))
  // (walking, what hangs from a tie: the head baked without it)
  if (F.lag?.[0] && W.hair?.hang) Object.assign(P, W.hair.hang(F))
  // what it holds and carries, on what it wears
  if (THING_SLOTS.some((s) => W[s])) Object.assign(P, carried(F, W, B, P, p))
  // fighting-game 3D painted linear limb smear wedge (KOF / Reva style: sleek tapering forward capsule wedge in the striking limb's own material ramp; sweeping moves use 2D Vanessa ribbons instead so chunky bodies never sprout dark side paddles)
  if (p?.limbSmear && !(F.arachnid || F.centaur)) {
    const ls = p.limbSmear, isArm = ls.limb === "arm0" || ls.limb === "arm1", armIdx = ls.limb === "arm0" ? 0 : 1
    const tip = isArm ? fistOf(F, j.arms[armIdx]) : ls.limb === "knee1" ? j.legs[1].knee : j.legs[1].toe
    const root = isArm ? j.arms[armIdx].elbow : ls.limb === "knee1" ? j.legs[1].hip : j.legs[1].knee
    const toW = ([fw, rt, up]) => [tip[0] + j.hd.f[0] * fw + j.hd.r[0] * rt, tip[1] + j.hd.f[1] * fw + j.hd.r[1] * rt, Math.max(1.0, tip[2] + up)]
    const pFront = ls.ahead ? toW(ls.ahead) : tip, pMid = lerp(root, tip, 0.55)
    const r0 = isArm ? Math.max(0.72, Math.min(1.55, F.R.hand * 0.78)) : Math.max(0.85, Math.min(1.65, F.R.leg[1] * 0.74))
    const mat = F.mech ? "JjhH"
      : isArm ? (W.hands ? KEYS.hands : W.torso && W.arms?.key !== "rolledup" ? KEYS.torso : F.skin)
        : (ls.limb === "knee1" ? (W.legs ? KEYS.legs : F.skin) : W.feet?.shaft ? KEYS.feet : W.legs ? KEYS.legs : F.skin)
    P.limbsmear = sdf.union(
      sdf.capsule(pMid, tip, r0 * 0.62, r0 * 0.88),
      sdf.capsule(tip, pFront, r0 * 0.86, r0 * 0.24),
      { smooth: 0.35 }
    ).mat(mat)
  }
  return P
} }
// a wrap's layers (z => n, or (z, a) => n) built over what it covers (drapeOver, in px: T0 a layer), or as they were where
// nothing reaches it
const coverWrap = (F, P, name, z0, z1, n, arms) => {
  if (!P) return n
  const r0 = (h, a) => { const z = z0 + h * (z1 - z0); return F.trunk(z, a, n(z, a)) }, more = drapeOver(F, P, name, wrapRay(F, z0, z1), r0, undefined, arms)
  return more ? asPure({ n, more, z0, dz: z1 - z0, T0 }, (z, a) => n(z, a) + more((z - z0) / dz, a) / T0) : n
}
// (z's share of the way from a to b, 0 to 1)
const share = pure({}, (z, a, b) => Math.max(0, Math.min(1, (z - a) / (b - a))))
const HWBODY = {
  // the hood's cowl: from round the neck, where the hood closes under the chin, out over the shoulders and the cloak,
  // its hem in shade, two folds a side
  // (built over what it covers: the cloak, the mane, the collar)
  cowl: (F, P) => { const z0 = F.top - 1.8, z1 = F.top + 1.2; return { cowl: F.wrap(z0, z1, coverWrap(F, P, "cowl", z0, z1, pure({ z0, z1, share }, (z) => 5.6 - 4.6 * share(z, z0, z1)), true),
    { paint: (h, a, out) => (!out ? HK[0] : h < 0.14 ? HK.slice(0, 2) : Math.abs(Math.abs(a) - 1.1) < 0.1 || Math.abs(Math.abs(a) - 2.2) < 0.1 ? HK.slice(0, 3) : HK) }) } },
  // the hood down: a collar of its cloth round the neck, its rolled edge lit, and behind it the hood's bag on the upper
  // back, its mouth dark where it opens upward
  down: (F) => { const z0 = F.top - 3.6, z1 = F.top + 1.1; return { hooddown: F.wrap(z0, z1, pure({ z0, z1, share }, (z, a) => 3.6 + (Math.abs(a) > 1.9 ? 2.6 * Math.sin(Math.PI * share(z, z0, z1)) : 0)),
    { keep: pure({}, (h, a) => h > 0.55 || Math.abs(a) > 2.05), paint: (h, a, out) => (!out ? HK[0] : h > 0.9 ? (Math.abs(a) > 2.2 ? HK.slice(0, 2) : HK.slice(1)) : h < 0.08 ? HK.slice(0, 2) : HK) }) } },
  // a coif's skirt: from under its round the neck out over the collar to the shoulders, a seam at its hem
  skirt: (F) => { const z0 = F.top - 2.4, z1 = F.top + 1.3; return { coifskirt: F.wrap(z0, z1, pure({ z0, z1, share }, (z) => 5.2 - 4 * share(z, z0, z1)), { paint: (h, a, out) => (!out ? HK[0] : h < 0.14 ? HK.slice(0, 2) : HK) }) } },
  // a botanical/monastic veil's wimple: smooth cream shoulder-shawl + twin crisp symmetrical front lappets with contrasting trim stripe near the hem
  wimple: (F, P) => {
    const z0 = F.top - 3.0, z1 = F.top + 1.4
    const base = F.wrap(z0, z1, coverWrap(F, P, "wimple", z0, z1, pure({ z0, z1, share }, (z, a) => {
      const h = share(z, z0, z1), b = Math.abs(a)
      return (b < 1.35 ? 4.8 : 4.2) - 3.6 * h
    }), false), {
      keep: pure({}, (h, a) => {
        const b = Math.abs(a)
        // twin neat pointed shawl lappets framing the throat front-left & front-right, shorter rounded nape cape behind (clears back cistern!)
        if (b < 0.34) return h > 0.72
        if (b < 1.38) return h > 0.06 + 0.24 * Math.abs(b - 0.84)
        return h > 0.44
      }),
      paint: pure({ HK, HB }, (h, a, out) => {
        if (!out) return HK[0]
        const b = Math.abs(a)
        const hem = b < 1.38 ? 0.06 + 0.24 * Math.abs(b - 0.84) : 0.44
        if (h < hem + 0.14) return HB
        return HK
      }),
    })
    return { cowl: base }
  },
}

// ---------------------------------------------------------------- what fits with what
// Each piece's slot (one piece a slot), its layer (above), what it needs (`needs`: a slot worn, or one of some pieces in
// it; `either`: one of those slots worn) and what it excludes (pieces it can't be worn with): the reason a spec doesn't
// fit, and what would. A hair or a beard fits the heads it names.
// (a word with its article)
const an = (w) => (/^[aeiou]/.test(w) ? "an " : "a ") + w
const check = (W, H, B) => {
  if (B?.arachnid || B?.centaur) {
    const kind = B.centaur ? "centaur" : "arachnid"
    const footDesc = B.centaur ? "centaur body's four mechanical hooves" : "arachnid body's spider-leg tips"
    const legDesc = B.centaur ? "centaur body's quadruped legs" : "arachnid body's spider legs"
    if (W.legs && W.legs.key !== "skirt") return `the legs '${W.legs.key}' fit bipedal legs, not the ${kind} body (wear outfit: "bare" with robe, surcoat, or skirt)`
    if (W.feet && W.feet.key !== "bare") return `the feet '${W.feet.key}' fit bipedal feet, not the ${footDesc}`
    if (W.shins) return `the shins '${W.shins.key}' fit bipedal shins, not the ${legDesc}`
  }
  const worn = Object.values(W).filter(Boolean)
  for (const P of worn) {
    for (const [s, list] of Object.entries(P.needs ?? {})) {
      // (either: one of those slots worn, or "slot:piece" that piece in it)
      if (s === "either") { if (!list.some((q) => (q.includes(":") ? W[q.split(":")[0]]?.key === q.split(":")[1] : W[q]))) return `the ${P.slot} '${P.key}' needs ${list.map((q) => an(q.split(":").pop())).join(" or ")} piece to ${P.on ?? "hold to"}`; continue }
      if (!W[s]) return `the ${P.slot} '${P.key}' goes over ${an(s)} piece and none is worn (${s}: ${list === "any" ? Object.values(PIECES).filter((q) => q.slot === s).map((q) => q.key).join(", ") : list.join(", ")})`
      if (list !== "any" && !list.includes(W[s].key)) return `the ${P.slot} '${P.key}' goes over ${list.map(an).join(" or ")}, not over the ${s} '${W[s].key}' (${s}: ${list.join(", ")})`
    }
    for (const q of P.excludes ?? []) if (worn.some((o) => o.key === q)) return `the ${P.slot} '${P.key}' can't be worn with the ${PIECES[q]?.slot ?? "part"} '${q}': ${P.why}; leave one out`
  }
  // what the hands hold and the back carries: a two-handed thing leaves the other hand empty; a thing's own exclusions
  for (const s of THING_SLOTS) {
    const P = W[s], o = s === "held" ? "off" : "held"
    if (!P) continue
    if (P.hands === 2 && W[o]) return `the ${s} '${P.key}' takes both hands (${P.why2}): the ${o} hand can't hold the '${W[o].key}' too; leave it empty (${o}: "none")`
    for (const q of P.excl ?? []) if (worn.some((w) => w.key === q)) return `the ${s} '${P.key}' can't be carried with the ${(HATS[q] ?? PARTS[q] ?? THINGS[q])?.slot ?? "part"} '${q}': ${P.why}; leave one out`
  }
  for (const P of worn) if (P.beast === false && (W.mane || H.key === "wolf" || H.key === "werewolf")) return `the ${P.slot} '${P.key}' doesn't go on the ${H.key}-headed body: ${P.whyBeast}`
  for (const P of [W.face, W.hair, W.beard, W.ears, W.horns, W.headwear].filter(Boolean)) if (P.fits && !P.fits.head.includes(H.key)) return `the ${P.slot} '${P.key}' fits the head ${P.fits.head.join(", ")}, not '${H.key}'${P.slot === "headwear" ? `: ${P.wolfWhy ?? "shaped for another skull"}; on the ${H.key}'s: ${Object.values(HATS).filter((q) => q.fits.head.includes(H.key)).map((q) => q.key).join(", ") || "none"}` : `: ${WHY_HEAD[P.slot] ?? "shaped for another skull"}`}`
  // the headwear and the hair / ears / horns: a hair with its hat welded on takes no other; a bun, a tail, a braid, crown ears or tall horns the piece can't take
  const P = W.headwear, hair = W.hair
  if (P && hair?.covers?.includes("headwear")) return `the hair '${hair.key}' has its hat on it (the crew's, welded): wear the hair 'short' (or another) under the headwear '${P.key}'`
  if (P && W.beard?.wide && P.jaw) return `the headwear '${P.key}' closes round the face over the jaw: the beard '${W.beard.key}' would lie under its edge; beards that go with it: ${Object.values(HAIRPARTS).filter((q) => q.slot === "beard" && !q.wide).map((q) => q.key).join(", ")}`
  if (P && hair?.tie && P.lets && !P.lets.includes(hair.tie)) return `the headwear '${P.key}' covers ${P.covers}: a ${{ hightail: "high tail", tails: "pair of tails" }[hair.tie] ?? hair.tie} can't go under it (${WHY_TIE[hair.tie] ?? P.whyNot}); hairs that go under it: ${Object.values(HAIRPARTS).filter((q) => q.slot === "hair" && q.fits.head.includes(H.key) && !q.covers && (!q.tie || P.lets.includes(q.tie))).map((q) => q.key).join(", ")}`
  if (P && W.ears?.crown && !P.bare && !P.closed && P.key !== "hooddown") return `the headwear '${P.key}' sits on the crown where '${W.ears.key}' ears stand; wear circlet, hooddown, or no headwear`
  if (P && W.horns && !P.bare && P.key !== "bandana" && P.key !== "hooddown" && !(P.key === "hood" && W.horns.withHood)) return `the headwear '${P.key}' covers the brow/crown where '${W.horns.key}' horns grow; wear circlet, bandana, hooddown, or no headwear`
}

// ---------------------------------------------------------------- the head
// A head is a skull with its face (the approved hand faces, traveler.FACE, cut over the render: views()), and on it
// the hair, a beard, what covers them, each a field in the head's frame with what it paints over the face where it
// lies (a side lock down the cheek, a bald brow, the chin under a beard): its own grid's pixels where they differ from
// the face's, "," where it leaves the render. Each part says what it covers (a hat welded to its hair covers the
// headwear's slot), whether it closes the cheek (a beard, long hair: no jowl, views()') and a bald crown (its shine);
// `reach` how far it comes out from the head's middle (px: the figure's cell holds it).
const rowsOf = (g) => g.replace(/\r/g, "").split("\n").map((r) => r.trim()).filter(Boolean)
const cells = (g, [ax, ay]) => new Map(rowsOf(g).flatMap((r, y) => [...r].map((k, x) => [`${x - ax},${y - ay}`, k])).filter(([, k]) => k !== "."))
const FACE_A = T.HEAD.anchor
const delta = (grids, anchor = FACE_A, keep = () => true) => Object.fromEntries(Object.keys(T.FACE).map((v) => {
  const A = cells(grids[v], anchor[v]), F = cells(T.FACE[v], FACE_A[v]), m = new Map()
  for (const [p, k] of A) if (F.get(p) !== k) m.set(p, k)
  for (const [p] of F) if (!A.has(p)) m.set(p, ",")
  return [v, new Map([...m].filter(([p]) => keep(+p.split(",")[1])))]
}))
const bd = (keep) => delta(C.FACES.bd, FACE_A, keep)
const HEADS = {
  human: { slot: "head", is: "the traveler's skull, the approved hand face painted over it", skull: T.SKULL, face: T.FACE, anchor: FACE_A, reach: 6.5, materials: { skin: "zsSL" } },
}
const HAIR = { hair: "JjhHY" }
const HAIRPARTS = {
  tousled: { slot: "hair", is: "the traveler's: a parting, locks of fringe, side locks to the jaw", field: T.HAIR, paint: delta(T.FACE_TR), reach: 7 },
  bun: { slot: "hair", is: "the mourner's: drawn back smooth over the ears into a bun", field: sdf.union(T.MO.HAIR, T.MO.BUN), paint: delta(T.MO.FACE), reach: 9 },
  bandana: { slot: "hair", is: "a bandana knotted at the back over a short ponytail", covers: ["headwear"], field: C.HAIRS.sa, paint: delta(C.FACES.sa), hat: "mrt", reach: 9 },
  flatcap: { slot: "hair", is: "short hair under a flat cap", covers: ["headwear"], field: C.HAIRS.fc, paint: delta(C.FACES.fc, C.ANCHORS.fc), hat: "abf", reach: 7.5 },
  braid: { slot: "hair", is: "long hair parted in the middle, a braid over the right shoulder", closes: true, field: C.HAIRS.br, paint: delta(C.FACES.br), reach: 10.5 },
  tied: { slot: "hair", is: "grey hair pulled back from a high forehead, tied in a short tail", field: C.HAIRS.og, paint: delta(C.FACES.og, C.ANCHORS.og), reach: 8.5 },
  // the bald head's ring and its beard apart (its paint parted at the row under the nose)
  ring: { slot: "hair", is: "bald, a band of short hair round the back below the crown", bald: true, field: C.RING, paint: bd((y) => y < 3), reach: 6.5 },
  full: { slot: "beard", is: "a full beard from the cheekbones down, hanging past the chin", closes: true, field: C.BEARD, paint: bd((y) => y >= 3), reach: 7.5 },
}
for (const [k, P] of Object.entries(HAIRPARTS)) Object.assign(P, { key: k, fits: { head: ["human"] }, materials: P.hat ? { ...HAIR, hat: P.hat } : HAIR })
// what a hair has that stands out from the head (a hat lets it out behind, or under it, or not): a bun, a tail, a braid;
// and how far it stands off the skull at the brow's height (px), where a ring sits on it
Object.assign(HAIRPARTS.bun, { tie: "bun", bulk: 0.5 }); Object.assign(HAIRPARTS.braid, { tie: "braid", bulk: 0.6 }); Object.assign(HAIRPARTS.tied, { tie: "tail", bulk: 0.4 })
Object.assign(HAIRPARTS.tousled, { bulk: 0.8 }); Object.assign(HAIRPARTS.ring, { bulk: 0 })
// the crew's short hair alone (worn under its flat cap: the cap's brow and brim its own, the side locks the hair's)
HAIRPARTS.short = { slot: "hair", key: "short", is: "the crew's short hair, close on the skull (the one under its flat cap)", field: C.SHORT, paint: delta(C.FACES.fc, C.ANCHORS.fc, (y) => y >= 1), reach: 6.5, bulk: 0.5, fits: { head: ["human"] }, materials: HAIR }

// ---------------------------------------------------------------- the face
// A face is a part of its own (the `face` slot), so any face goes with any hair, beard and headwear that fits: its eyes
// (the lids `k` over the white `G` and the iris `E`, its lighter under `e`; an eye color is the iris's own two tones,
// `colors.eyes`), its brows, nose (the skin's lightest), mouth and marks, painted by hand per view over the bake in the
// family's technique (cut from the approved hand faces), a grid a view about the head's middle: s, sw and w (the east
// views their mirrors, as the head's; turned away, nw and n, no face shows). Its rows: the brows' 0, the lids 1, the eyes
// 2, the nose 3, the mouth 4, the chin 5; a grid's first row is -1, the forehead's (a heavy brow, a scar, a line). The
// approved face is the first; a spec that names none wears it as it always was, the hairs' and beards' paint over it as
// it was. Another face's pixels show where the approved one's do, and past them only on the skin the bake shows (a ray
// through the pixel meets the skull before the hair or the beard); its eyes always (no hair or beard paints over an eye:
// nothing over the eyes), its brows and marks over what a hair paints there in skin. Brows are in the hair's keys: they
// go grey with it. What differs in a woman's face in the family (lashes at the lids' outer ends, a fuller lower lip, a
// narrower chin) is a cut of each face (`<face>_f`), the face's choice, not the body's.
const FA = { s: [7, 1], sw: [8, 1], w: [6, 1] }, EYE = "EeG", SKINK = "zsSL"
const faceOf = (views, anchor = FA) => ({ views, anchor })
// the eye's cells of a face: its iris, its white, and its lids (the `k` of the lids' and the eyes' rows)
const eyeCells = (F) => new Set([...F].filter(([p, k]) => EYE.includes(k) || (k === "k" && +p.split(",")[1] >= 1 && +p.split(",")[1] <= 2)).map(([p]) => p))
const FACES = {
  plain: { is: "the approved hand face (the traveler's, the mourner's): the lids dark over the white and the iris, the nose the skin's lightest, a mouth", approved: true, ...faceOf(T.FACE, FACE_A) },
  // young and soft: the iris two rows tall (big eyes), no line under them, a small mouth, round cheeks a step lit
  young: { is: "young and soft: big eyes (the iris two rows), the cheeks round and lit, a small mouth", ...faceOf({
    s: `
      ...............
      ....SS...SS....
      ...SkkSSSkkS...
      ...SGESSSEGS...
      ...SGeSLSeGS...
      ....SSSzSSS....`,
    sw: `
      ................
      ...SSSSSS.......
      ...SkSSkk.......
      ....ESSEG.s.....
      ....eLLeG.z.....
      .....SzSS.......`,
    w: `
      .................
      ...SSS...........
      ..SkkSSs.........
      ..SEGSSzs........
      kSLeGSss.........
      ...SSSs..........
      ....zss..........` }) },
  // stern: heavy brows low over the lids, their inner ends down (the hair's dark), a crease between them, the lids
  // heavy over a narrow white, a set mouth three px wide, the nose's shade under it
  stern: { is: "stern: heavy brows low over the eyes, a crease between them, a set mouth", ...faceOf({
    s: `
      ...j.......j...
      ....jj.z.jj....
      ...SkkSSSkkS...
      ...SzESSSEzS...
      ...sSSSLSSSs...
      ....sSzzzSs....`,
    sw: `
      ...j.....j......
      ....jj.jj.......
      ...SkSSkk.......
      ....ESSEz.s.....
      ....SLLzS.z.....
      .....zzSs.......`,
    w: `
      ....j............
      ..jjSS...........
      ..SkkSSs.........
      ..SEzSSzs........
      kSLSSSss.........
      ..zzSss..........
      ....zss..........` }) },
  // old: brows gone pale (the hair's light, grey with it), the lids heavy, a line at each eye's outer corner, the cheeks
  // fallen under the eyes, a line from the nose to each corner of a thin mouth
  old: { is: "old: pale brows, lines at the eyes' corners and from the nose to the mouth, a thin mouth", ...faceOf({
    s: `
      ...............
      ....HH...HH....
      ...SkkSSSkkS...
      ...zGESSSEGz...
      ...ssSSLSSss...
      ....zSSzSSz....`,
    sw: `
      ................
      ...HHSSHH.......
      ...SkSSkk.......
      ....ESSEGz.s....
      ....sLLss.z.....
      .....zzSz.......`,
    w: `
      .................
      ..HHS............
      ..SkkSSs.........
      ..SEGzSzs........
      kSLszSss.........
      ..zSSss..........
      ...zzss..........` }) },
  // scarred: a scar down through the brow and on under the eye (the eye whole between): its tissue the skin's lightest, a
  // line of its dark along it
  scarred: { is: "scarred: a pale scar through the brow and on down the cheek under the eye", ...faceOf({
    s: `
      .....zL........
      ...zL....SS....
      ...SkkSSSkkS...
      ...SGESSSEGS...
      ...szLSLSSSs...
      ...zLSSzSSs....`,
    sw: `
      ........zL......
      ...SSSSzL.......
      ...SkSSkk.......
      ....ESSEG.s.....
      ....SLLezL......
      .....SzSz.......`,
    w: `
      ....zL...........
      ...zL............
      ..SkkSSs.........
      ..SEGSSzs........
      kSLSzLss.........
      ...SzSs..........
      ....zss..........` }) },
  // freckled: a scatter of the skin's dark over the nose's bridge and the cheeks under the eyes
  freckled: { is: "freckled: freckles over the nose and the cheeks", ...faceOf({
    s: `
      ...............
      ....SS...SS....
      ...SkkSSSkkS...
      ...SGESSSEGS...
      ...szsSLSszs...
      ....sSszsSs....`,
    sw: `
      ................
      ...SSSSSS.......
      ...SkSSkk.......
      ....ESSEG.s.....
      ....zLseszz.....
      .....SzSs.......`,
    w: `
      .................
      ...SSS...........
      ..SkkSSs.........
      ..SEGSSzs........
      kSLszsss.........
      ...SsSs..........
      ....zss..........` }) },
}
// a woman's cut of a face, by view: a lash at each lid's outer end, the lower lip a step lit under the mouth, the chin a
// px narrower (its corners in the jaw's dark)
const FEM = {
  s: `
    ...............
    ...k.......k...
    ...............
    ...............
    ...............
    ....D.....D....
    .......L.......`,
  sw: `
    ................
    .........k......
    ................
    ................
    ................
    ................
    ......L.........`,
  w: `
    .................
    ..k..............
    .................
    .................
    .................
    .................
    ...L.............`,
}
// (a face's grid with another's cells over it, at the same anchor)
const over = (a, b) => { const A = rowsOf(a), B = rowsOf(b); return Array.from({ length: Math.max(A.length, B.length) }, (_, y) => Array.from({ length: Math.max(A[0].length, B[0].length) }, (_, x) => (B[y]?.[x] && B[y][x] !== "." ? B[y][x] : A[y]?.[x] ?? ".")).join("")).join("\n") }
for (const k of Object.keys(FACES)) if (!FACES[k].approved) FACES[`${k}_f`] = { is: `${FACES[k].is}; a woman's cut: lashes, the lower lip, a narrower chin`, ...faceOf(Object.fromEntries(Object.entries(FACES[k].views).map(([v, g]) => [v, over(g, FEM[v])]))) }
for (const [k, P] of Object.entries(FACES)) Object.assign(P, { key: k, slot: "face", fits: { head: ["human"] }, materials: { skin: "zsSL", eyes: "Ee", brows: "JjhHY" } })
// why a human face, hair, beard, ears or horns has no place on another skull
const WHY_HEAD = { face: "a face is painted over its own head's eyes, nose and mouth", hair: "hair is modeled on the human skull",
  beard: "a beard grows on a human jaw", ears: "these ears are modeled on the human skull's temples and crown", horns: "these horns are modeled on horned skulls" }
// dynamic combat facial expression overlays on human faces (at FA anchor: brow row 0, lids 1, eyes 2, nose 3, mouth 4)
const EXPR = {
  grit: {
    s: `
      ...............
      ....j..z..j....
      ...SkkSSSkkS...
      ...SzESSSEzS...
      ...............
      .....zLzLz.....`,
    sw: `
      ................
      ...j..j.j.......
      ...SkSSkk.......
      ....ESSEz.......
      ................
      .....zLz........`,
    w: `
      .................
      ..jj.............
      ..Skk............
      ..SEz............
      .................
      ..zLz............`,
  },
  wince: {
    s: `
      ...............
      ....z.....z....
      ...SzkSSSkzS...
      ...SkkSSSkkS...
      ...SSS.L.SSS...
      .....zkzkz.....`,
    sw: `
      ................
      ...z....z.......
      ...SzSSkz.......
      ....kkSkk.......
      ....SLLSS.......
      .....zkz........`,
    w: `
      .................
      ..zz.............
      ..Szk............
      ..Skk............
      ..SLSS...........
      ..zkz............`,
  },
  dead: {
    s: `
      ...............
      ...............
      ...SssSSSssS...
      ...SkkSSSkkS...
      ...SSS.L.SSS...
      .....zzzzz.....`,
    sw: `
      ................
      ................
      ...SsSSss.......
      ....kkSkk.......
      ....SLLSS.......
      .....zzz........`,
    w: `
      .................
      .................
      ..Sss............
      ..Skk............
      ..SLSS...........
      ..zzz............`,
  },
}
// the eyes' colors: the iris's dark and its lighter under, and the wolf's (one bright tone); unsaid, the approved blue
const EYES = {
  blue: ["#1f2f55", "#3a6aa2", "#8ab8e8"], brown: ["#2e1a12", "#6a3e22", "#c07a34"], green: ["#173a26", "#3a7a4a", "#8ccf6a"],
  grey: ["#2c3238", "#66727c", "#b4c0c8"], amber: ["#4a2a0c", "#a8681c", "#e0a038"],
}

// the new hairs' and beards' paint over the approved face: its cells (but the eyes) where a ray meets the part before the
// skull left to the bake, and the hand's marks over that (a mouth in a beard, a lock); a part with its own grids keeps them.
// A beard's from the nose's row down (`from` its first row), never the nose
const coverOf = (P) => P.painted ?? (P.painted = Object.fromEntries(Object.keys(T.FACE).map((v) => {
  const A = cells(T.FACE[v], FACE_A[v]), eye = eyeCells(A), m = new Map(), from = P.slot === "beard" ? P.from ?? 3 : -9
  for (const [p, k] of A) { const [x, y] = p.split(",").map(Number); if (eye.has(p) || y < from || (P.slot === "beard" && k === "L")) continue; if (rayOf(v, x, y, T.SKULL, P.field).on === "hat") m.set(p, ",") }
  for (const [p, k] of P.marks?.[v] ? cells(P.marks[v], FA[v]) : []) m.set(p, k)
  return [v, m]
})))
const paintIn = (P, v) => (P.cover ? coverOf(P)[v] : P.paint?.[v]) ?? []
// a strand's paint for long hair: a parting from the brow back over the crown, the locks down the back a darker strand
// between (the crew's braid's)
const STRANDS = pure({}, (q) => (Math.abs(q[0]) < 0.45 && q[1] > -3.5 && q[2] > 2.5 ? "Jjh" : q[1] < -1 && ((((Math.atan2(q[0], -q[1]) * 5) / Math.PI) % 1) + 1) % 1 < 0.2 ? "Jjh" : "JjhH"))
const FACECUT = sdf.ellipsoid([4, 4.8, 4.6]).at(0, 4.2, -1.4)
// (the solid above a hairline: z over k px a px ahead less c, so the hair's edge runs from the brow down past the ears
// to the nape)
const hairline = (k, c) => sdf.plane(unit([0, k, -1]), c / Math.hypot(k, 1))
// (a point in the head's frame on the figure: px ahead, to its right and up from the head's middle)
const atHead = (j, f, s, u) => [0, 1, 2].map((e) => j.head[e] + j.hd.f[e] * f + j.hd.r[e] * s + (e === 2 ? u : 0))
// (a strand's dark down a drape of hair, by its angle round the body)
const FALL = (h, a, out) => (!out ? "J" : h < 0.06 ? "Jj" : (((a * 6) / Math.PI) % 1 + 1) % 1 < 0.22 ? "Jjh" : "JjhH")
// the new hairs, each modeled on the skull's way (fields in the head's frame), its cut and fall its own; `tie` what
// stands out of it (a hat lets it out or refuses it), `bulk` how far it stands off the skull at the brow; what falls past
// the head (down the back) a part of the figure (`body`), behind the trunk where the trunk is nearer
const DRAWN = sdf.ellipsoid([5, 5.45, 5.4]).at(0, -0.4, 0.6).subtract(sdf.ellipsoid([4.4, 4.6, 4.7]).at(0, 4.4, -1.4), sdf.plane([0, -0.55, 0.83], -1.6), { smooth: 0.4 })
// (drawn back: lines from the brow to where it is tied)
const COMBED = (to) => (q) => (Math.abs(((Math.atan2(q[0], q[1] - to[1]) * 4) / Math.PI) % 1) < 0.16 ? "Jjh" : "JjhH")
// spiky hair's points, each a cone (a capsule to a 0.2 px tip) rooted deep in the mass, by its tip, its radius at the
// root and where it grows from: the crown's and the sides' stand off the head (their root on the line from the tip to a
// point ahead of the head's middle: up and back on the crown, out and back past the ears), the tops' longest (3 px past
// the mass); the back's lie along it from the whorl behind the crown, fanning down and out to the nape like shingles; the
// fringe's three from the hairline down and forward over the brow, their tips on the row over the lids
const SPIKE = (from, k, r) => ([t, s = r]) => sdf.capsule(t.map((v, e) => from[e] + (v - from[e]) * k), t, s, 0.22)
const SPIKES = [
  ...[[[-2.6, 0.9, 8.4]], [[2.7, 0.2, 8.2]], [[-0.3, -2.6, 8.5], 1.95], [[-5.3, -2.4, 6.9], 1.6], [[5.3, -2.4, 6.9], 1.6], [[-6.3, -3.4, 1.6], 1.4], [[6.3, -3.4, 1.6], 1.4]].map(SPIKE([0, 0.6, 0.4], 0.32, 1.75)),
  ...[[[0.3, -7.2, 4.6]], [[-5.3, -6.7, 2]], [[5.3, -6.7, 2]], [[-3, -7.9, -1.3]], [[3, -7.9, -1.3]], [[-6.2, -4.8, -2.4], 1.35], [[6.2, -4.8, -2.4], 1.35], [[-1.6, -5.4, -4.4], 1.3], [[1.6, -5.4, -4.4], 1.3]].map(SPIKE([0, -1.6, 3.8], 0.3, 1.6)),
  ...[[[-2.3, 2.9, 4.6], [-2.9, 5.1, 2.1]], [[0.5, 3.2, 4.8], [0.7, 5.5, 2.2]], [[2.9, 2.6, 4.4], [3.5, 4.8, 2.2]]].map(([a, b]) => sdf.capsule(a, b, 1.15, 0.12))]
// (a spike's paint: the mass between them the ramp's dark three, a spike the light four (its highlight only on the top
// third), a valley where two meet the darkest two)
const SPIKE_PAINT = pure({ SPIKES }, (q) => {
  let a = 9, b = 9
  for (const S of SPIKES) { const d = S.dist(q); if (d < a) { b = a; a = d } else if (d < b) b = d }
  return a > 0.35 ? "Jjh" : b - a < 0.4 ? "Jj" : q[2] > 2 ? "jhHY" : "JjhH"
})
// (a high tail's and two tails' pieces: what hangs from the tie a piece of its own, so in a walk the head is baked without
// it and it hangs from the head as a part of the figure, a frame behind (`still`, `hang`); standing, baked with the head)
const PONY = [DRAWN.noise({ amp: 0.25, scale: 1.3, seed: 32 }).paint(COMBED([0, -5.4, 3.4])), sdf.ellipsoid([1.15, 0.9, 1.15]).at(0, -5.5, 3.5).mat("Jj").part("tie")]
const PONYTAIL = sdf.capsule([0, -6.1, 3.6], [0, -8.1, 1.2], 1.2, 1.65).union(sdf.capsule([0, -8.1, 1.2], [0, -7.4, -4.2], 1.65, 0.5), { smooth: 0.8 }).noise({ amp: 0.2, scale: 1.2, seed: 33 }).mat("JjhHY").part("tail")
const TWO = [DRAWN.noise({ amp: 0.25, scale: 1.3, seed: 40 }).paint((q) => (Math.abs(q[0]) < 0.45 && q[2] > 2.5 ? "Jjh" : "JjhH")), (s) => sdf.ellipsoid([1, 1.05, 1.05]).at(s * 4.6, -2.6, -1.2).mat("Jj").part(`tie${s}`),
  (s) => sdf.capsule([s * 5, -2.9, -1.8], [s * 5.6, -3.2, -6.6], 1.35, 0.55).noise({ amp: 0.2, scale: 1.2, seed: 41 }).mat("JjhH").part(`tail${s}`)]
Object.assign(HAIRPARTS, {
  cropped: { slot: "hair", is: "cropped close: a shadow of hair on the skull, its line clean at the brow, the temples and the nape", bulk: 0.15, reach: 6.5, cover: true,
    field: sdf.ellipsoid([4.85, 5.25, 5.5]).at(0, -0.15, 0.1).intersect(hairline(0.6, 2.2)).noise({ amp: 0.12, scale: 1.4, seed: 35 })
      .paint((q) => ((Math.floor(q[0] * 1.6) + Math.floor(q[1] * 1.6) + Math.floor(q[2] * 1.6)) % 2 ? "Jjh" : "jhH")) },
  spiky: { slot: "hair", is: "short and spiky: points standing up and back off the crown, out and back past the ears, down at the nape, three over the brow", bulk: 0.9, reach: 9.5, cover: true,
    field: sdf.union(sdf.ellipsoid([4.95, 5.35, 5.4]).at(0, -0.3, 0.3).intersect(hairline(0.55, 2)).subtract(sdf.ellipsoid([4.25, 4.6, 4.4]).at(0, 4.5, -1.2), { smooth: 0.3 }),
      ...SPIKES, { smooth: 0.3 }).paint(SPIKE_PAINT) },
  sidepart: { slot: "hair", is: "short with a side part: parted over the right eye, the fringe swept across the brow to the left", bulk: 0.6, reach: 7, cover: true,
    field: sdf.union(sdf.ellipsoid([5.15, 5.5, 5.4]).at(0, -0.3, 0.4).intersect(hairline(0.5, 2.4)), sdf.capsule([-1.4, 3.8, 4.2], [3.3, 4.1, 2.2], 1.25, 0.85), { smooth: 0.8 })
      .subtract(sdf.capsule([-1.9, 4.8, 4.6], [-2.1, -2.4, 5.6], 0.42)).noise({ amp: 0.3, scale: 1.1, seed: 37 })
      .paint((q) => (q[0] < -1.3 && q[0] > -2.6 && q[2] > 3.6 ? "Jjh" : q[2] > 2 && q[1] > 2 && Math.floor((q[0] + 2) * 0.9) % 2 ? "jhH" : "JjhH")) },
  bob: { slot: "hair", is: "a bob: to the jaw all round, cut straight, a straight fringe to the brow", closes: true, bulk: 1, reach: 7.5, cover: true,
    field: sdf.ellipsoid([5.5, 5.85, 5.4]).at(0, -0.4, 0.3).intersect(sdf.plane([0, 0, -1], 4.6)).subtract(sdf.ellipsoid([4.25, 4.8, 3.7]).at(0, 4.6, -2.6), { smooth: 0.3 })
      .noise({ amp: 0.2, scale: 1.2, seed: 38 }).paint((q) => (Math.abs(((Math.atan2(q[0], q[1]) * 5) / Math.PI) % 1) < 0.14 && q[2] < 2 ? "Jjh" : "JjhH")) },
  loose: { slot: "hair", is: "long and loose to the shoulders: parted in the middle, falling past the jaw at the sides and down the back in locks", closes: true, bulk: 0.7, reach: 10.5, cover: true,
    field: sdf.ellipsoid([5.2, 5.6, 5.2]).at(0, -0.5, 0.9).union(sdf.ellipsoid([4.9, 3.3, 4.6]).at(0, -2.5, -2.6), ...[-1, 1].map((s) => sdf.capsule([s * 4.4, 1.2, 1.4], [s * 4.8, -0.2, -6.6], 1.25, 1.35)), { smooth: 1 })
      .subtract(FACECUT, { smooth: 0.4 }).noise({ amp: 0.45, scale: 1.1, seed: 31 }).paint(STRANDS) },
  longback: { slot: "hair", is: "long and straight down the back: parted in the middle, behind the ears, falling straight to the shoulder blades", bulk: 0.7, reach: 9, cover: true,
    field: sdf.ellipsoid([5.2, 5.6, 5.2]).at(0, -0.5, 0.9).union(sdf.ellipsoid([4.7, 3, 4.4]).at(0, -2.8, -2.6), ...[-1, 1].map((s) => sdf.capsule([s * 4.3, -1, 1], [s * 4.1, -2.2, -5.6], 1.1, 1.2)), { smooth: 1 })
      .subtract(FACECUT, { smooth: 0.4 }).noise({ amp: 0.35, scale: 1.1, seed: 39 }).paint(STRANDS),
    body: (F) => ({ hairback: F.wrap(F.top - 6.5, F.top + 1.4, 4.7, { keep: pure({}, (h, a) => Math.abs(a) > 2.2), paint: FALL,
      // (in motion its hem a frame behind, its top on the head)
      ...(F.lag ? { shift: pure({ z0: F.top - 6.5, hasLean: F.hasLean, pZ: F.pZ, lx: F.lx, ly: F.ly,
        qx: -F.j.f[0] * F.lag[0] + F.j.r[0] * 0.7 * F.lag[1], qy: -F.j.f[1] * F.lag[0] + F.j.r[1] * 0.7 * F.lag[1] }, (h) => {
        const z = z0 + h * 7.9, sx = hasLean && z > pZ ? lx * (z - pZ) : 0, sy = hasLean && z > pZ ? ly * (z - pZ) : 0
        return [sx + (1 - h) * qx, sy + (1 - h) * qy]
      }) } : {}) }) }) },
  ponytail: { slot: "hair", is: "a high ponytail: drawn back smooth from the brow, tied high at the back of the crown, the tail falling to the nape", tie: "hightail", bulk: 0.4, reach: 10, cover: true,
    field: sdf.union(...PONY, PONYTAIL), still: sdf.union(...PONY),
    hang: (F) => { const { j } = F, m = hung(F, atHead(j, -8.1, 0, 1.2), 0.45)
      return { hangtail: [j.limb(atHead(j, -6.1, 0, 3.6), m, 1.2, 1.65, "JjhHY"), j.limb(m, hung(F, atHead(j, -7.4, 0, -4.2), 1), 1.65, 0.5, "JjhHY")] } } },
  twotails: { slot: "hair", is: "two tails: parted in the middle, drawn to each side, tied behind the ears, the tails hanging past the jaw", tie: "tails", bulk: 0.4, reach: 10, cover: true,
    field: sdf.union(TWO[0], ...[-1, 1].flatMap((s) => [TWO[1](s), TWO[2](s)])), still: sdf.union(TWO[0], ...[-1, 1].map(TWO[1])),
    hang: (F) => Object.fromEntries([-1, 1].map((s) => [`hangtail${s}`, F.j.limb(atHead(F.j, -2.9, s * 5, -1.8), hung(F, atHead(F.j, -3.2, s * 5.6, -6.6), 1), 1.35, 0.55, "JjhH")])) },
  curls: { slot: "hair", is: "big curls: a mass of round curls standing off the head to the jaw, the brow clear", closes: true, bulk: 1.4, reach: 9, cover: true,
    field: sdf.union(sdf.ellipsoid([5.3, 5.6, 5.3]).at(0, -0.6, 0.8), ...[...Array(34).keys()].map((i) => {
      // (the curls on a shell round the head, a golden-angle spiral, none over the face)
      const t = (i + 0.5) / 34, el = Math.asin(1 - 1.62 * t), az = i * 2.39996, q = [Math.cos(el) * Math.sin(az) * 5.6, -0.6 + Math.cos(el) * Math.cos(az) * 5.9, 0.6 + Math.sin(el) * 5.4]
      return q[1] > 1.6 && q[2] < 3.4 ? sdf.sphere(0.1).at(0, -20, 0) : sdf.sphere(1.75).at(...q)
    })).subtract(sdf.ellipsoid([4.2, 4.8, 4.6]).at(0, 4.4, -1.6), { smooth: 0.3 }).mat("JjhHY") },
  crest: { slot: "hair", is: "a crest: the sides shaved, a ridge of hair standing from the brow over the crown to the nape", tie: "crest", bald: true, bulk: 0, reach: 9.5, cover: true,
    field: sdf.union(sdf.ellipsoid([1.35, 5.8, 3.4]).at(0, -0.6, 5), sdf.capsule([0, -4.4, 2.6], [0, -5.4, -2.4], 1.3, 0.9), ...[2.6, 0.4, -1.8, -3.8].map((y, i) => sdf.capsule([0, y, 5.4 - Math.abs(y + 0.6) * 0.3], [0, y - 0.8, 7.3 - Math.abs(y + 0.6) * 0.45], 0.9, 0.3)), { smooth: 0.6 })
      .noise({ amp: 0.15, scale: 1.2, seed: 42 }).mat("JjhHY") },
  topknot: { slot: "hair", is: "a topknot: drawn back smooth from the brow and tied in a knot on the crown", tie: "topknot", bulk: 0.4, reach: 9.5, cover: true,
    field: sdf.union(DRAWN.noise({ amp: 0.25, scale: 1.3, seed: 43 }).paint(COMBED([0, -1.2, 6])),
      sdf.ellipsoid([1.4, 1.3, 0.6]).at(0, -1.1, 5.5).mat("Jj").part("band"), sdf.ellipsoid([1.8, 1.7, 1.5]).at(0, -1.2, 6.8).noise({ amp: 0.15, scale: 1, seed: 44 }).mat("JjhHY").part("knot")) },
  lowtie: { slot: "hair", is: "long, tied low at the nape: drawn back over the ears, the tail falling down the back", tie: "tail", bulk: 0.4, reach: 8.5, cover: true,
    field: sdf.union(DRAWN.noise({ amp: 0.25, scale: 1.3, seed: 45 }).paint(COMBED([0, -5.4, -2.4])), sdf.ellipsoid([1.2, 1, 1.1]).at(0, -5.4, -2.2).mat("Jj").part("tie"),
      sdf.capsule([0, -5.9, -2.8], [0, -6.3, -6.2], 1.2, 1.15).mat("JjhH").part("tail")),
    body: (F) => ({ hairtail: F.j.limb(atHead(F.j, -6.2, 0, -5.6), hung(F, [F.j.chest[0] - F.j.f[0] * 5.2, F.j.chest[1] - F.j.f[1] * 5.2, F.top - 7], 1), 1.15, 0.6, (h) => (h > 0.92 ? "Jjh" : "JjhH")) }) },
  receding: { slot: "hair", is: "receding: short, the hairline gone back from the temples, thin over the brow", bulk: 0.4, reach: 6.5, cover: true,
    field: sdf.ellipsoid([5, 5.35, 5.35]).at(0, -0.3, 0.3).intersect(hairline(0.6, 1)).subtract(...[-1, 1].map((s) => sdf.ellipsoid([1.9, 2.4, 2.4]).at(s * 2.3, 3.6, 3.4)), { smooth: 0.5 })
      .noise({ amp: 0.3, scale: 1.1, seed: 46 }).mat("JjhH") },
  // ---- beards: each in the head's frame, its size the head's (on the dwarf's head as on any: a beard is a head's, not a
  // body's, so on him it is as big as on a man and reads bigger); what hangs past the chin down the chest a part of the
  // figure (`body`), its length the body's (to the chest, to the belt); the face's cells it covers left to the bake (from
  // the nose's row down; the eyes and the nose never) and the mouth painted in it by hand; `wide` a beard over the jaw's
  // sides (a coif or a headscarf closing round the face takes none of those)
  stubble: { slot: "beard", is: "stubble: a few days' growth, the jaw and the chin and the upper lip a shadow of the hair's dark over the skin", bulk: 0, reach: 6.5, cover: true,
    field: sdf.ellipsoid([4.75, 5.15, 5.45]).intersect(sdf.plane([0, 0, 1], -1.9), sdf.plane([0, -1, 0], 0.6)).paint((q) => (q[2] < -4.4 || (Math.floor(q[0] * 1.7) + Math.floor(q[2] * 1.7)) % 2 ? "jh" : "zs")),
    marks: { s: `
      ...............
      ...............
      ...............
      ...............
      ...............
      ......jzj......`, sw: `
      ................
      ................
      ................
      ................
      ................
      .....jz.........`, w: `
      .................
      .................
      .................
      .................
      .................
      ..jz.............` } },
  mustache: { slot: "beard", is: "a mustache: over the upper lip, its ends drooping past the mouth's corners", bulk: 0, reach: 6.5, cover: true,
    field: sdf.union(sdf.capsule([-0.2, 4.95, -2.3], [-1.7, 4.6, -2.9], 0.6, 0.42), sdf.capsule([0.2, 4.95, -2.3], [1.7, 4.6, -2.9], 0.6, 0.42)).mat("JjhH"),
    marks: { s: `
      ...............
      ...............
      ...............
      ...............
      ...............
      .....jhhhj.....
      ....j..z..j....`, sw: `
      ................
      ................
      ................
      ................
      ................
      ....jhhhj.......
      .....j.z.j......`, w: `
      .................
      .................
      .................
      .................
      .................
      .jhh.............
      .j..z............` } },
  goatee: { slot: "beard", is: "a mustache and a goatee: the mustache over the lip, a pointed tuft on the chin under the mouth", bulk: 0, reach: 7.5, cover: true,
    field: sdf.union(sdf.capsule([-0.2, 4.95, -2.3], [-1.7, 4.6, -2.9], 0.6, 0.42), sdf.capsule([0.2, 4.95, -2.3], [1.7, 4.6, -2.9], 0.6, 0.42), sdf.capsule([0, 4.3, -4.2], [0, 3.7, -6.4], 1, 0.4)).mat("JjhH"),
    marks: { s: `
      ...............
      ...............
      ...............
      ...............
      ...............
      .....jhhhj.....
      ....j.jzj.j....
      ......jhj......`, sw: `
      ................
      ................
      ................
      ................
      ................
      ....jhhhj.......
      .....jjzj.......
      ......jhj.......`, w: `
      .................
      .................
      .................
      .................
      .................
      .jhh.............
      .j..z............
      .jh..............` } },
  boxed: { slot: "beard", is: "a short boxed beard: from the cheekbones down, trimmed square at the jaw, the mouth showing in it", closes: true, wide: true, bulk: 0, reach: 7, cover: true,
    field: sdf.ellipsoid([4.7, 4.5, 3.4]).at(0, 1.3, -3.3).intersect(sdf.plane([0, 0, 1], -1.6), sdf.plane([0, -1, 0], 0.4), sdf.plane([0, 0, -1], 6.3))
      .union(sdf.capsule([-1.6, 4.7, -2.5], [1.6, 4.7, -2.5], 0.6), { smooth: 0.5 }).noise({ amp: 0.2, scale: 0.9, seed: 34 }).mat("JjhH"),
    marks: { s: `
      ...............
      ...............
      ...............
      ...............
      ...............
      ......hzh......`, sw: `
      ................
      ................
      ................
      ................
      ................
      .....hz.........`, w: `
      .................
      .................
      .................
      .................
      .................
      ...zh............` } },
  long: { slot: "beard", is: "a long beard: the full beard grown down over the chest in a wedge", closes: true, wide: true, bulk: 0, reach: 9, cover: true,
    field: sdf.union(C.BEARD, sdf.capsule([0, 2.5, -5.6], [0, 1.9, -7.6], 1.9, 0.8).noise({ amp: 0.2, scale: 0.9, seed: 48 }).mat("JjhH")), marks: { s: `
      ...............
      ...............
      ...............
      ...............
      ...............
      ......jzj......`, sw: `
      ................
      ................
      ................
      ................
      ................
      .....jz.........`, w: `
      .................
      .................
      .................
      .................
      .................
      ...zj............` },
    body: (F) => ({ beardfront: F.j.limb(atHead(F.j, 2.4, 0, -5.4), hung(F, [0, 1].map((e) => F.j.chest[e] + F.j.f[e] * (F.trunk(F.top - 5.2, 0, 3) + 1)).concat(F.top - 5.2), 0.5), 2.5, 0.9, (h, a) => (h > 0.9 ? "Jjh" : Math.abs(((a * 5) / Math.PI) % 1) < 0.2 ? "Jjh" : "JjhH")) }) },
  dwarf: { slot: "beard", is: "a dwarf's beard: full from the cheekbones, parted under the chin into two braids to the belt, a metal ring at each end", closes: true, wide: true, bulk: 0, reach: 9, cover: true,
    field: sdf.union(C.BEARD, ...[-1, 1].map((s) => sdf.capsule([s * 1.3, 2.6, -5.4], [s * 1.5, 2.1, -7.6], 1, 0.75).mat("JjhH").part(`plait${s}`))), marks: { s: `
      ...............
      ...............
      ...............
      ...............
      ...............
      .....jjzjj.....`, sw: `
      ................
      ................
      ................
      ................
      ................
      ....jjz.........`, w: `
      .................
      .................
      .................
      .................
      .................
      ..jzj............` },
    // (the braids from under the chin to the belt, each a plait a band of its dark a px, its ring in the belt's metal)
    body: (F) => Object.fromEntries([-1, 1].map((s) => [`braid${s}`, F.j.limb(atHead(F.j, 2.6, s * 1.5, -5.6), hung(F, [0, 1].map((e) => F.j.pelvis[e] + F.j.f[e] * (F.trunk(F.waist + 1.2, 0, 4) + 0.9) + F.j.r[e] * s * 1.3).concat(F.waist + 1.2), 0.7), 1.1, 0.8,
      (h) => (h > 0.88 ? KEYS.metal : Math.floor(h * 9) % 2 ? "Jjh" : "JjhH"))])) },
  sideburns: { slot: "beard", is: "sideburns: down the cheeks in front of the ears to the jaw's corners, the chin bare", wide: true, bulk: 0, reach: 6.5, cover: true, from: 1,
    field: sdf.union(...[-1, 1].map((s) => sdf.capsule([s * 4.35, 0.4, 0.4], [s * 4.15, 1.9, -3.4], 1, 0.85))).noise({ amp: 0.15, scale: 1, seed: 47 }).mat("JjhH") },
})
for (const k of ["cropped", "spiky", "sidepart", "bob", "loose", "longback", "ponytail", "twotails", "curls", "crest", "topknot", "lowtie", "receding", "stubble", "mustache", "goatee", "boxed", "long", "dwarf", "sideburns"]) Object.assign(HAIRPARTS[k], { key: k, fits: { head: ["human"] }, materials: HAIR })
Object.assign(HAIRPARTS.full, { wide: true })
// clockwork mechanical conduit-dreads for automata (swept back from the brow crown, visibly framing both temples behind the ear-hubs and cascading in brass-ringed strands down the nape)
HAIRPARTS.cables = {
  key: "cables", slot: "hair",
  is: "braided metallic conduit-dreads arching back from an automaton's brow crown behind the circular ear-hubs and cascading in distinct brass-ringed strands to the shoulders",
  bulk: 0.45, reach: 9.6, fits: { head: ["automaton", "auto_veteran", "auto_botanical", "auto_beak", "auto_avian", "auto_dome", "auto_boiler", "auto_mask", "auto_triface"] }, materials: { chassis: "JjhHY" },
  field: sdf.union(
    // swept-back ribbed crown conduit cap tucked cleanly behind the sculpted brow medallion so zero bangs cover the forehead
    sdf.ellipsoid([4.15, 4.45, 4.10]).at(0, -1.25, 1.35).intersect(sdf.plane([0, -0.52, -0.85], -1.20)),
    // 9 distinct braided metallic conduit-dreads: curving ABOVE and BEHIND the circular ear-hubs (leaving ear-hubs 100% clear in profile!) while flanking both cheeks & shoulders cleanly in S view
    ...[
      // center & inner back dreads
      [[0, -0.35, 4.75], [0, -5.05, 1.55], [0, -5.45, -5.8]],
      [[-1.35, -0.20, 4.55], [-2.45, -4.65, 1.15], [-2.75, -5.05, -5.6]],
      [[1.35, -0.20, 4.55], [2.45, -4.65, 1.15], [2.75, -5.05, -5.6]],
      // mid-side sweeping dreads
      [[-2.55, -0.15, 3.90], [-4.05, -3.55, 0.55], [-4.45, -3.85, -5.4]],
      [[2.55, -0.15, 3.90], [4.05, -3.55, 0.55], [4.45, -3.85, -5.4]],
      // face-framing side dreads arcing cleanly behind the ear-hubs so they visibly frame the jaw/neck in S view without blocking the circular ear disc in W/SW
      [[-3.15, -0.45, 2.95], [-4.85, -2.15, -0.25], [-5.25, -2.45, -5.5]],
      [[3.15, -0.45, 2.95], [4.85, -2.15, -0.25], [5.25, -2.45, -5.5]],
      // lower nape dreads tucked behind the ear-hubs
      [[-3.45, -1.35, 1.25], [-4.70, -2.15, -1.95], [-4.95, -2.35, -5.2]],
      [[3.45, -1.35, 1.25], [4.70, -2.15, -1.95], [4.95, -2.35, -5.2]],
    ].flatMap(([a, b, c]) => [sdf.capsule(a, b, 0.62, 0.58), sdf.capsule(b, c, 0.58, 0.46)]),
    { smooth: 0.16 }
  ).paint(pure({}, (q, n) => {
    // distinct alternating antique-bronze conduit sleeves and bright brass collar rings along each braided dread
    const band = Math.floor((q[2] - q[1] * 0.35) * 1.05) % 2
    if (n[2] > 0.45) return band ? "hHY" : "jhH"
    return band ? "JjhH" : "Jjh"
  })),
}
// short rigid arched warrior conduit pipes fanning cleanly from both sides of a central skull crest and stopping sharply at the neck gorget (distinct from long shoulder-length cables)
HAIRPARTS.shortcables = {
  key: "shortcables", slot: "hair",
  is: "short arched metallic warrior conduit pipes curving back from both sides of the central skull crest behind the ear-hubs and stopping cleanly at the neck gorget",
  bulk: 0.28, reach: 7.4, fits: { head: ["auto_veteran", "auto_botanical", "automaton", "auto_beak", "auto_avian", "auto_dome", "auto_boiler", "auto_mask", "auto_triface"] }, materials: { chassis: "JjhHY" },
  field: sdf.union(
    // 6 compact stiff warrior conduit pipes: side pair peeks neatly beside the lower cheeks in S (framing the mask), rear pairs arch tightly behind the ear-hubs and down the nape (matching 11px width across S, SW, W, N!)
    ...[
      // rear-inner pair flanking the exposed central spine ridge on the nape
      [[-1.35, -1.35, 3.45], [-2.00, -3.70, 1.45], [-2.05, -3.85, -2.35]],
      [[1.35, -1.35, 3.45], [2.00, -3.70, 1.45], [2.05, -3.85, -2.35]],
      // mid-rear pair arching snugly behind the circular ear-hubs (tucked tight so SW stays 11px wide matching S and W)
      [[-2.05, -1.05, 2.50], [-2.80, -2.55, 0.55], [-2.85, -2.65, -2.40]],
      [[2.05, -1.05, 2.50], [2.80, -2.55, 0.55], [2.85, -2.65, -2.40]],
      // side temple-to-jaw pair peeking cleanly beside the cheeks in S without protruding past the ear-hub in W/SW
      [[-3.00, -0.60, 1.45], [-4.22, -0.90, -0.55], [-4.25, -0.95, -2.55]],
      [[3.00, -0.60, 1.45], [4.22, -0.90, -0.55], [4.25, -0.95, -2.55]],
    ].flatMap(([a, b, c]) => [sdf.capsule(a, b, 0.50, 0.48), sdf.capsule(b, c, 0.48, 0.40)]),
    { smooth: 0.14 }
  ).paint(pure({}, (q, n) => (n[2] > 0.52 ? "jhHY" : Math.floor((q[2] - q[1] * 0.35) * 1.15) % 2 ? "JjhH" : "Jjh"))),
}
// long graceful dark botanical vine-tresses / braided organic wire hair flowing cleanly behind the ear-hubs and tapering down the upper back (for botanical priestesses, fey and delicate constructs)
HAIRPARTS.vinetresses = {
  key: "vinetresses", slot: "hair",
  is: "long slender dark botanical vine-tresses swept smoothly behind the circular ear-hubs and cascading down the nape and upper back in fine tapered wisps with a delicate gilded spine chain",
  bulk: 0.22, reach: 8.6,
  fits: { head: ["auto_avian", "auto_beak", "auto_botanical", "auto_mask", "automaton", "auto_veteran", "auto_dome", "auto_boiler", "auto_triface", "human"] },
  colors: { horns: "sage" },
  materials: { horns: "ακνρ" },
  field: sdf.union(
    // smooth organic rear crown cap tucked neatly behind the temples/ear-hubs (leaving porcelain beak, ear-hubs & dangling ivory charms 100% unobstructed!)
    sdf.ellipsoid([3.65, 3.65, 3.85]).at(0, -1.25, 0.55)
      .intersect(sdf.plane([0, 1, 0], -0.45)),
    // slender tapered wavy dark vine-tresses flowing smoothly down behind the nape (never a blocky square curtain!)
    ...[
      [[0.0, -2.55, 2.55], [0.0, -4.35, -0.55], [0.0, -4.55, -5.65], 0.92, 0.72],
      [[-1.35, -2.25, 2.25], [-1.75, -3.95, -0.85], [-1.45, -4.25, -5.45], 0.76, 0.54],
      [[1.35, -2.25, 2.25], [1.75, -3.95, -0.85], [1.45, -4.25, -5.45], 0.76, 0.54],
      [[-2.55, -1.65, 1.55], [-2.95, -3.05, -1.25], [-2.55, -3.35, -4.85], 0.62, 0.38],
      [[2.55, -1.65, 1.55], [2.95, -3.05, -1.25], [2.55, -3.35, -4.85], 0.62, 0.38],
    ].flatMap(([a, b, c, r0, r1]) => [sdf.capsule(a, b, r0, (r0 + r1) * 0.5), sdf.capsule(b, c, (r0 + r1) * 0.5, r1)]),
    { smooth: 0.32 }
  ).noise({ amp: 0.16, scale: 1.4, seed: 71 }).paint(pure({}, (q, n) => {
    // subtle fine gilded ornamental spine braid chain down the center back in N view
    if (Math.abs(q[0]) < 0.32 && q[1] < -3.65 && q[2] < 1.25 && Math.floor(q[2] * 1.4) % 2 === 0) return "hHY"
    // silky vertical organic braided vine-strand highlights (never horizontal robot tube stripes!)
    const strand = Math.sin(q[0] * 3.8 + q[1] * 1.2)
    return n[2] > 0.45 ? "κνρ" : strand > 0.18 ? "ακνρ" : "ακν"
  })),
  // graceful tapered cascade continuing seamlessly down the upper back between the shoulders & behind the neck
  body: (F) => {
    const { j } = F, topC = atHead(j, -4.15, 0, -4.25), topL = atHead(j, -3.65, -1.45, -4.15), topR = atHead(j, -3.65, 1.45, -4.15)
    const mid = hung(F, [j.chest[0] - j.f[0] * 3.85, j.chest[1] - j.f[1] * 3.85, F.top - 4.8], 0.65)
    const tipC = hung(F, [j.chest[0] - j.f[0] * 4.25, j.chest[1] - j.f[1] * 4.25, F.top - 9.2], 0.95)
    const tipL = hung(F, [j.chest[0] - j.f[0] * 3.95 - j.r[0] * 1.55, j.chest[1] - j.f[1] * 3.95 - j.r[1] * 1.55, F.top - 7.8], 0.85)
    const tipR = hung(F, [j.chest[0] - j.f[0] * 3.95 + j.r[0] * 1.55, j.chest[1] - j.f[1] * 3.95 + j.r[1] * 1.55, F.top - 7.8], 0.85)
    const cascade = sdf.union(
      sdf.capsule(topC, mid, 1.05, 0.88),
      sdf.capsule(mid, tipC, 0.88, 0.34),
      sdf.capsule(topL, tipL, 0.68, 0.28),
      sdf.capsule(topR, tipR, 0.68, 0.28),
      { smooth: 0.36 }
    ).paint(pure({ zTop: topC[2], zBot: tipC[2] }, (q, n) => {
      const u = (q[2] - zBot) / Math.max(1, zTop - zBot)
      return u < 0.22 ? "ακ" : n[2] > 0.35 ? "κνρ" : "ακν"
    }))
    return { hairtail: cascade }
  },
}

// ---------------------------------------------------------------- headwear
// A hat, a hood or a helmet is a field in the head's frame (as the hair is), baked with the head per view, and says by
// rule what it does to what is under it:
// - the hair: it `cuts` the hair above its rim (what would poke through its crown), so any hair goes under it and shows
//   where it lets it (under a cap's rim and at the nape; a hood's fringe through its opening; a helm's: none, `hides`);
//   a bun, a tail or a braid it can't take (`lets` names those it can: out behind, or under it) is refused with the reason;
// - the face: the approved face, the hair's and the beard's paint are painted only where the head shows in front of the
//   piece (a ray through each pixel: the piece nearer, its pixel is left to the bake), so a hood or a cheek-piece covers
//   what it is in front of; a nasal is painted down the nose's own column (the hand face's nose sits a column off the
//   skull's front in a diagonal, where a modeled bar fell on the eye); where the face meets the piece a step darker (`shade` rows under a brim, the
//   sides too for one that frames the face: a hood's shadow round it); a closed helm's openings dark; a metal piece's
//   one glint where the light mirrors to the eye; no piece but a closed helm may hide both eyes (checked as it is baked);
// - the heads: made on the human head; on the wolf's where `wolf` gives its shape there (cloth gives way to the ears, a
//   ring sits under them, a dome made on its cranium with the ears through; nothing closes over the muzzle);
// - the body: a hood's cowl or a coif's skirt is a part of the figure too (`body`), over the collar and the cloak;
// - its colors: `hat` (cloth, straw, leather), `band` (a band, a lining, a gem), `helm` (metal: four tones and a glint).
// Metal at this size (the kit's first): a ramp from a blue-black to a cool light (the shadows cool, the lights a little
// warm), wider than cloth's, so it reads hard against grey cloth's narrow warm one; the glint a single pixel where the
// light (above and toward us) mirrors to the eye, on a dome a quarter of its radius over its middle, the same pixel in
// every view as it turns; under a rim its darkest, and the brow under it a step darker.
// (a swap recolors by color: these keys' own colors are none another key has, so a hat's swap moves nothing else)
pal({ 1: "#6a2e6e", 2: "#8e3e94", 3: "#b252b8", 4: "#d670dc", 5: "#1e5a52", 6: "#2e8476", 7: "#4eb09c", 8: "#fbfbf2" })
Object.assign(KEYS, { hat: "1234", band: "567", helm: "12348" })
const HK = KEYS.hat, HB = KEYS.band
const METALS = {
  steel: ["#1a1e2c", "#3a4254", "#69727f", "#a9adae", "#f4f2ea"], iron: ["#17161c", "#2e2d34", "#4f4e54", "#7f7c7a", "#d8d2c4"],
  bronze: ["#2a160e", "#5a3618", "#93622a", "#cc9a4a", "#f8e8b8"], brass: ["#1c1b18", "#443a2a", "#7c6746", "#b89f6a", "#f0e4c0"],
  gilt: ["#3a2408", "#7a5414", "#bc8e26", "#ecc85a", "#fff6d0"],
  copper: ["#220b08", "#541c12", "#98391e", "#da723c", "#ffd2a4"],
  silver: ["#2a2c3a", "#5a5f72", "#9a9fb0", "#d6dae2", "#ffffff"],
}
// the solid above a rim through z0 at the head's middle, rising `rise` px a px ahead (front up, nape down)
const above = (z0, rise = 0) => { const n = unit([0, rise, -1]); return sdf.plane(n, -z0 * -n[2]) }
// metal by its tones: the body of it its four, its edge band the lighter three
const METAL = KEYS.helm.slice(0, 4), METAL_LIT = METAL.slice(1)
// a hood, a headscarf or a coif's shell: grown round the head, its opening for the face, its lining where it is cut
// (`edge`: a band round the opening, a binding)
const shellOf = (r, at, open, oat, bottom, paint, edge) => {
  const O = sdf.ellipsoid(open).at(...oat), e = (q) => ((q[0] / open[0]) ** 2 + ((q[1] - oat[1]) / open[1]) ** 2 + ((q[2] - oat[2]) / open[2]) ** 2)
  return sdf.ellipsoid(r).at(...at).subtract(O).intersect(above(bottom)).paint((q, n) => (e(q) < (edge ? 1.08 : 1.25) ? HK.slice(0, 2) : edge && e(q) < 1.55 ? edge : paint ? paint(q, n) : HK))
}
// the hair a shell keeps: what is inside it, and under its lower edge what comes out (a braid's plaits)
const keepIn = (r, at, bottom) => sdf.union(sdf.ellipsoid(r).at(...at), sdf.plane([0, 0, 1], bottom + 1.5))
const HOOD = { r: [5.9, 6.4, 6.4], at: [0, -1.4, 0.6], open: [5.6, 5, 5], oat: [0, 5.2, -1.5] }
// a hood's cloth: its folds down the sides from the crown, a step darker
const FOLDS = pure({ HK }, (q) => (Math.abs(Math.abs(Math.atan2(q[0], q[1])) - 1.95) < 0.13 && q[2] < 4 ? HK.slice(0, 3) : HK))
// metal by how it faces: the top lit, a dark band where it turns from the sky (the horizon it mirrors), the lower turn
// lighter again (the ground's light): a hard surface's bands, not cloth's soft roll
const METAL_BY = pure({ METAL }, (q, n) => (n[2] > 0.74 ? METAL.slice(2) : n[2] > 0.34 ? METAL.slice(1, 3) : n[2] > -0.05 ? METAL.slice(0, 2) : METAL.slice(1, 3)))
const DOME = (r, at, z0, rise = 0) => sdf.ellipsoid(r).at(...at).intersect(above(z0, rise))
const HATS = {
  flatcap: { material: "cloth", colors: { hat: "tweed" }, covers: "the crown: the hair under its rim and at the nape", lets: ["bun", "tail", "braid"], face: "its brim's shade on the brow (the crew's)", reach: 7.5,
    is: "the crew's flat cap: a puffed crown wider than the head, a short brim over the brow",
    human: () => ({ field: sdf.union(C.HATS.fc[0].mat(HK.slice(1)), C.HATS.fc[1].mat(HK.slice(1))), cut: above(4.6) }),
    paint: delta(C.FACES.fc, C.ANCHORS.fc, (y) => y < 1), shade: 0 },
  bandana: { material: "cloth", colors: { hat: "red" }, covers: "the crown to a rolled hem above the ears, knotted at the back", lets: ["bun", "tail", "braid"], face: "none", reach: 9,
    is: "the crew's bandana: a cloth cap flat on the crown, its hem rolled, knotted at the back, two tails",
    human: () => ({ field: sdf.union(C.HATS.sa.cloth.paint((q) => (q[2] - 0.04 * q[1] < 2.5 ? HK[1] : HK.slice(1))).part("cloth"), C.HATS.sa.knot.mat(HK.slice(1)).part("knot")), cut: above(1.7, -0.04) }),
    wolf: () => ({ field: sdf.union(C.HATS.sa.cloth.scale(0.82).at(0, -1.2, 0.6).paint((q) => (q[2] < 2.1 ? HK[1] : HK.slice(1))).part("cloth"), C.HATS.sa.knot.scale(0.82).at(0, -1.2, 0.6).mat(HK.slice(1)).part("knot")) }),
    bear: () => ({ field: sdf.union(C.HATS.sa.cloth.scale(0.98).at(0, -0.75, 1.25).paint(pure({ HK }, (q) => (q[2] < 2.75 ? HK[1] : HK.slice(1)))).part("cloth"), C.HATS.sa.knot.scale(0.98).at(0, -0.75, 1.25).mat(HK.slice(1)).part("knot")) }),
    automaton: (_hair, H) => {
      const bo = H?.key === "auto_boiler", dm = H?.key === "auto_dome", av = H?.key === "auto_avian"
      const sc = bo || dm ? 1.02 : av ? 0.92 : 0.96, dz = bo ? 2.45 : dm ? 2.55 : av ? 2.15 : 1.35
      return { field: sdf.union(C.HATS.sa.cloth.scale(sc).at(0, av ? -0.45 : -0.25, dz).paint(pure({ HK, dz }, (q) => (q[2] < dz + 1.75 ? HK[1] : HK.slice(1)))).part("cloth"), C.HATS.sa.knot.scale(sc).at(0, av ? -0.45 : -0.25, dz).mat(HK.slice(1)).part("knot")) }
    }, shade: 0 },
  headscarf: { material: "cloth", colors: { hat: "plum", band: "mustard" }, covers: "all of the hair but a fringe at the brow, the ears too, tied at the nape", lets: ["tail", "braid"], face: "its edge's shade round the face", reach: 9, closes: true,
    is: "a headscarf over the hair and the ears to the jaw, a border along its edge across the brow, tied at the nape, its point and ends hanging",
    human: () => ({ field: sdf.union(shellOf([5.35, 5.85, 5.55], [0, -1, 0.3], [5, 4.9, 4.8], [0, 4.9, -2.2], -4, undefined, HB),
      sdf.union(sdf.ellipsoid([1.3, 1.1, 1.1]).at(0, -6.1, -2.6), sdf.capsule([-0.3, -6.2, -3], [-1.1, -6.5, -6], 0.9, 0.5), sdf.capsule([0.4, -6.2, -3], [1.2, -6.3, -5.6], 0.8, 0.45)).mat(HK.slice(1)).part("knot"),
      sdf.cone(2.8, 4.4, 0).rotate(180, "x").scale([1, 0.3, 1]).rotate(-14, "x").at(0, -6.4, -1.2).mat(HK).part("flap")),
      keep: keepIn([4.9, 5.4, 5.1], [0, -1, 0.3], -4) }),
    shade: 1, frames: true },
  straw: { material: "straw", colors: { hat: "straw", band: "red" }, covers: "the crown: the hair under its brim all round", lets: ["bun", "tail", "braid"], face: "the wide brim's shade on the brow and the eyes' row", reach: 9.5,
    is: "a wide-brimmed straw hat, a round crown, a cloth band",
    human: () => ({ field: STRAW(0, 0, 1), cut: above(3) }), wolf: () => ({ field: STRAW(-1, 1.9, 0.75, 0.6) }),
    bear: () => ({ field: STRAW(-0.5, 4.15, 1.04, 0.74) }),
    automaton: (_hair, H) => (H?.key === "auto_triface" ? { field: STRAW(-0.25, 2.35, 1.12, 0.88), cut: above(4.6) } : H?.key === "auto_dome" ? { field: STRAW(-0.2, 2.85, 1.10, 0.88), cut: above(4.8) } : H?.key === "auto_boiler" ? { field: STRAW(-0.15, 3.55, 1.04, 0.88), cut: above(5.4) } : H?.key === "auto_avian" ? { field: STRAW(-0.55, 3.15, 0.95, 0.82), cut: above(5.0) } : { field: STRAW(-0.2, 2.15, 0.98, 0.85), cut: above(4.2) }), shade: 2 },
  pointed: { material: "cloth", colors: { hat: "navy", band: "mustard" }, covers: "the crown: the hair under its brim all round", lets: ["bun", "tail", "braid"], face: "its brim's shade on the brow", reach: 15,
    is: "a tall pointed hat, its tip bent back, a brim, a band",
    human: () => ({ field: sdf.union(sdf.cone(4.9, 10.5, 0).bend(0.035).rotate(-90, "z").at(0, -0.3, 3.2).mat(HK), sdf.cylinder(7.2, 0.45).scale([1, 1.05, 1]).at(0, -0.2, 3).paint((q) => (Math.hypot(q[0], q[1] + 0.2) > 6.6 ? HK.slice(1) : HK)).part("brim"),
      sdf.cylinder(5.05, 0.8).at(0, -0.3, 3.3).mat(HB)), cut: above(3.2) }),
    automaton: (_hair, H) => {
      const av = H?.key === "auto_avian", big = H?.key === "auto_dome" || H?.key === "auto_boiler" || H?.key === "auto_triface"
      const k = big ? 1.04 : av ? 0.92 : 0.96, dy = av ? -0.65 : -0.35
      const zB = H?.key === "auto_boiler" ? 5.15 : big ? 4.65 : av ? 4.35 : 3.95
      return { field: sdf.union(
        sdf.cone(4.8 * k, 10.2 * k, 0).bend(0.035).rotate(-90, "z").at(0, dy, zB + 0.15).mat(HK),
        sdf.cylinder(7.1 * k, 0.45).scale([1, 1.04, 1]).at(0, dy + 0.1, zB).paint(pure({ dy, k, HK }, (q) => (Math.hypot(q[0], q[1] - (dy + 0.1)) > 6.4 * k ? HK.slice(1) : HK))).part("brim"),
        sdf.cylinder(4.95 * k, 0.8).at(0, dy, zB + 0.25).mat(HB)
      ), cut: above(zB + 0.15) }
    }, shade: 1 },
  hood: { material: "cloth", colors: { hat: "green" }, covers: "all of the hair but a fringe at the brow, through its opening", lets: ["tail", "braid"], face: "its shadow round the face", reach: 9.5, closes: true,
    is: "a hood up: the cloth over the head to a point behind, an opening for the face, its cowl on the shoulders",
    human: () => ({ field: sdf.union(shellOf(HOOD.r, HOOD.at, HOOD.open, HOOD.oat, -6, FOLDS), sdf.capsule([0, -5, 5.2], [0, -10.6, 5.4], 2, 0.5).paint(FOLDS), { smooth: 1 }),
      keep: keepIn(HOOD.r.map((v) => v - 0.45), HOOD.at, -6) }),
    // (on the wolf: its own head's shape grown by the cloth, the cranium, the ruff and the ears under it shaping it into
    // two points, the opening long for the muzzle and wide for the eyes)
    wolf: () => {
      const O = [4.6, 6.6, 4.2], oat = [0, 4.4, -0.3], e = (q) => (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
      const ear = (s) => sdf.cone(2.9, 5, 0.5).rotate(-12, "x").rotate(s * 18, "y").at(s * 2.6, -1.8, 2.9)
      return { field: sdf.union(sdf.ellipsoid([4.5, 4.8, 4.6]).at(0, -1.4, 1), sdf.ellipsoid([5.7, 3.6, 3.7]).at(0, -2.4, -1.6), ear(-1), ear(1), { smooth: 1.2 })
        .subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.2)).paint((q) => (e(q) < 1.25 ? HK.slice(0, 2) : FOLDS(q))) }
    },
    // (on the bear/panda: pointed medieval cowl hood with a crisp projecting rim, deep shadowed inner face-opening and separate "hood" part so cloth always reads cleanly apart from fur and ears)
    bear: (_hair, H) => {
      const O = [4.55, 6.6, 4.35], oat = [0, 4.75, -0.45], b = H?.key === "panda" ? "s" : "h"
      return { field: sdf.union(
        sdf.ellipsoid([4.65, 5.45, 5.3]).at(0, -0.65, 1.45),
        sdf.cone(4.4, 4.2, 0.7).scale([0.9, 1.12, 1]).at(0, -0.8, 3.95),
        sdf.ellipsoid([5.85, 4.45, 3.9]).at(0, -1.55, -1.65),
        sdf.capsule([0, -0.3, 6.45], [0, -7.0, 4.3], 2.0, 0.7),
        // subtle forward cowl brim framing the face opening cleanly
        sdf.torus(4.15, 0.7).rotate(90, "x").scale([1.05, 0.85, 1.04]).at(0, 2.4, 0.35),
        { smooth: 0.95 }
      ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.3)).paint(pure({ O, oat, HK, FOLDS }, (q, n) => {
        const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
        // inner lining facing into the opening stays deeply shadowed; outer forward brim rim catches light
        if (ee < 1.28) return HK[0]
        if (q[1] > 1.85 && ee < 1.62 && n[1] > 0.2) return HK.slice(2)
        return FOLDS(q)
      })).part("hood"),
      // keep shaded forehead fur clean between the eyes in S view so the hood-to-skull seam never bridges the eyes in black ink
      paint: { s: new Map([["-1,-1", b], ["0,-1", b], ["1,-1", b]]) } }
    },
    // (on automata: tall pointed ritual cowl framing single-face masks; on auto_triface, a broad sculpted cloister veil-hood arching cleanly over ALL THREE masks S/E/W without side masks poking through tight cloth)
    automaton: (_hair, H) => {
      if (H?.key === "auto_triface") {
        // wide cloister canopy arching cleanly above the S, E, and W masks with 3 carved mask openings and draped rear veil tail
        const OF = [4.05, 5.6, 5.15], oatF = [0, 4.45, -0.55]
        const OS = [5.15, 4.25, 4.95], oatL = [-5.25, -0.55, -0.55], oatR = [5.25, -0.55, -0.55]
        const shell = sdf.union(
          sdf.ellipsoid([6.55, 5.95, 4.95]).at(0, -0.85, 2.35),
          sdf.cone(4.65, 3.85, 0.65).scale([0.96, 1.10, 1]).at(0, -1.05, 4.95),
          sdf.capsule([0, -1.35, 6.75], [0, -7.65, 4.85], 1.90, 0.65),
          sdf.ellipsoid([4.55, 2.85, 4.65]).at(0, -4.15, -0.35).intersect(sdf.plane([0, 1, 0], -3.65)),
          { smooth: 0.75 }
        ).subtract(
          sdf.ellipsoid(OF).at(...oatF),
          sdf.ellipsoid(OS).at(...oatL),
          sdf.ellipsoid(OS).at(...oatR),
        ).intersect(above(-5.2)).paint(pure({ OF, oatF, OS, oatL, oatR, HK, FOLDS }, (q, n) => {
          const ef = (q[0] / OF[0]) ** 2 + ((q[1] - oatF[1]) / OF[1]) ** 2 + ((q[2] - oatF[2]) / OF[2]) ** 2
          const el = ((q[0] - oatL[0]) / OS[0]) ** 2 + ((q[1] - oatL[1]) / OS[1]) ** 2 + ((q[2] - oatL[2]) / OS[2]) ** 2
          const er = ((q[0] - oatR[0]) / OS[0]) ** 2 + ((q[1] - oatR[1]) / OS[1]) ** 2 + ((q[2] - oatR[2]) / OS[2]) ** 2
          const e = Math.min(ef, el, er)
          if (e < 1.24) return HK[0]
          if (e < 1.56 && (n[1] > 0.15 || Math.abs(n[0]) > 0.45)) return HK.slice(2)
          return FOLDS(q)
        })).part("hood")
        return { field: shell }
      }
      if (H?.key === "auto_dome") {
        // broad cowl hood scaled cleanly over the spherical porcelain bell-dome & dorsal fin with a wide arched opening leaving both 2x2 glowing porthole eyes unobstructed
        const O = [4.55, 6.45, 5.15], oat = [0, 4.95, -0.25]
        return { field: sdf.union(
          sdf.ellipsoid([5.65, 5.85, 5.45]).at(0, -0.45, 1.85),
          sdf.cone(4.75, 4.45, 0.60).scale([0.92, 1.12, 1]).at(0, -0.75, 4.85),
          sdf.capsule([0, -0.85, 6.85], [0, -7.6, 4.75], 1.90, 0.65),
          sdf.torus(4.25, 0.62).rotate(90, "x").scale([1.02, 0.84, 1.06]).at(0, 2.45, 0.45),
          { smooth: 0.85 }
        ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.3)).paint(pure({ O, oat, HK, FOLDS }, (q, n) => {
          const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
          if (ee < 1.24) return HK[0]
          if (q[1] > 1.75 && ee < 1.62 && n[1] > 0.2) return HK.slice(2)
          return FOLDS(q)
        })).part("hood"), keep: keepIn([5.35, 5.45, 5.15], [0, -0.45, 1.85], -5.3) }
      }
      if (H?.key === "auto_avian") {
        // wide high-arched cowl seated back behind the avian visor brow & eye-level brass ear-gears so BOTH glowing optic slits & sculpted porcelain beak shine 100% unobstructed in S, SW and W
        const O = [4.95, 7.10, 5.55], oat = [0, 5.35, 0.05]
        return { field: sdf.union(
          sdf.ellipsoid([4.65, 5.35, 5.65]).at(0, -1.15, 1.15),
          sdf.cone(4.25, 4.55, 0.55).scale([0.88, 1.10, 1]).at(0, -1.35, 4.25),
          sdf.capsule([0, -1.35, 6.25], [0, -7.85, 4.30], 1.80, 0.58),
          sdf.torus(3.95, 0.54).rotate(90, "x").scale([1.02, 0.78, 1.12]).at(0, 1.45, 0.35),
          { smooth: 0.82 }
        ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.5)).paint(pure({ O, oat, HK, FOLDS }, (q, n) => {
          const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
          if (ee < 1.24) return HK[0]
          if (q[1] > 1.15 && ee < 1.60 && n[1] > 0.2) return HK.slice(2)
          return FOLDS(q)
        })).part("hood"), keep: keepIn([4.35, 4.85, 4.95], [0, -1.15, 1.05], -5.5) }
      }
      const O = [4.05, 6.4, 5.35], oat = [0, 4.85, -1.05]
      return { field: sdf.union(
        sdf.ellipsoid([4.65, 5.55, 5.65]).at(0, -0.75, 0.95),
        sdf.cone(4.3, 4.6, 0.55).scale([0.88, 1.12, 1]).at(0, -0.95, 4.05),
        sdf.capsule([0, -1.0, 6.05], [0, -7.6, 4.1], 1.85, 0.6),
        sdf.torus(3.85, 0.58).rotate(90, "x").scale([1.0, 0.82, 1.12]).at(0, 2.25, 0.05),
        { smooth: 0.85 }
      ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.5)).paint(pure({ O, oat, HK, FOLDS }, (q, n) => {
        const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
        if (ee < 1.24) return HK[0]
        if (q[1] > 1.65 && ee < 1.62 && n[1] > 0.2) return HK.slice(2)
        return FOLDS(q)
      })).part("hood"), keep: keepIn([4.4, 4.95, 4.9], [0, -0.8, 0.85], -5.5) }
    },
    shade: 1, frames: true, body: "cowl", withCloak: true },
  veil: { material: "cloth", colors: { hat: "porcelain", band: "olive" }, covers: "all of the hair in a soft rounded draping linen veil bordered with a contrasting trim band and twin front shawl lappets", lets: ["tail", "braid"], face: "its gentle shadow round the face", reach: 8.6, closes: true,
    is: "a soft rounded draping monastic/botanical cloth veil-hood with a contrasting trim border framing the face opening, smooth rounded nape that clears back packs/cisterns and twin draped front lappets",
    human: () => {
      const O = [4.25, 6.2, 5.10], oat = [0, 4.75, -0.95]
      return { field: sdf.union(
        sdf.ellipsoid([5.15, 5.55, 5.65]).at(0, -0.55, 0.85),
        sdf.ellipsoid([4.65, 4.95, 3.65]).at(0, -0.85, 3.05),
        sdf.torus(4.05, 0.56).rotate(90, "x").scale([1.02, 0.80, 1.14]).at(0, 2.20, 0.10),
        { smooth: 0.78 }
      ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.6)).paint(pure({ O, oat, HK, HB, FOLDS }, (q, n) => {
        const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
        if (ee < 1.24) return HK[0]
        if (q[1] > 1.25 && ee < 1.54) return HB
        return FOLDS(q)
      })).part("hood"), keep: keepIn([4.65, 5.05, 5.10], [0, -0.55, 0.85], -5.6) }
    },
    automaton: (_hair, H) => {
      if (H?.key === "auto_avian") {
        // wide high-arched botanical veil seated back behind the sculpted porcelain visor & glowing optic slits so both eyes read cleanly across S, SW and W
        const O = [4.95, 7.05, 5.50], oat = [0, 5.30, 0.05]
        return { field: sdf.union(
          sdf.ellipsoid([4.80, 5.30, 5.55]).at(0, -1.05, 1.10),
          sdf.ellipsoid([4.20, 4.65, 3.55]).at(0, -1.45, 3.30),
          sdf.torus(3.98, 0.54).rotate(90, "x").scale([1.02, 0.78, 1.14]).at(0, 1.50, 0.40),
          { smooth: 0.76 }
        ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.5)).paint(pure({ O, oat, HK, HB, FOLDS }, (q, n) => {
          const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
          if (ee < 1.24) return HK[0]
          if (q[1] > 0.45 && ee < 1.56) return HB
          if (Math.abs(q[2] + 3.65 - q[1] * 0.22) < 0.72 && q[1] < 0.95) return HB
          return FOLDS(q)
        })).part("hood"), keep: keepIn([4.40, 4.80, 4.95], [0, -1.05, 1.10], -5.5) }
      }
      const wide = H?.key === "auto_dome" || H?.key === "auto_boiler"
      const sx = wide ? 1.12 : 1.0, O = [4.05 * sx, 6.35, 5.20], oat = [0, 4.75, -0.85]
      return { field: sdf.union(
        sdf.ellipsoid([4.85 * sx, 5.45 * sx, 5.55]).at(0, -0.65, 0.90),
        sdf.ellipsoid([4.25 * sx, 4.75 * sx, 3.55]).at(0, -1.05, 3.15),
        sdf.torus(3.92 * sx, 0.56).rotate(90, "x").scale([1.02, 0.80, 1.14]).at(0, 2.25, 0.15),
        { smooth: 0.78 }
      ).subtract(sdf.ellipsoid(O).at(...oat)).intersect(above(-5.5)).paint(pure({ O, oat, HK, HB, FOLDS }, (q, n) => {
        const ee = (q[0] / O[0]) ** 2 + ((q[1] - oat[1]) / O[1]) ** 2 + ((q[2] - oat[2]) / O[2]) ** 2
        if (ee < 1.24) return HK[0]
        // crisp contrasting olive trim border framing the arched face opening AND sweeping cleanly along the lower side/back veil hem
        if (q[1] > 0.65 && ee < 1.56) return HB
        if (Math.abs(q[2] + 3.65 - q[1] * 0.22) < 0.72 && q[1] < 1.25) return HB
        return FOLDS(q)
      })).part("hood"), keep: keepIn([4.45 * sx, 4.90 * sx, 4.95], [0, -0.65, 0.90], -5.5) }
    },
    shade: 1, frames: true, body: "wimple" },
  hooddown: { material: "cloth", colors: { hat: "green" }, covers: "nothing: it lies on the shoulders", lets: ["bun", "tail", "braid"], face: "none", reach: 0,
    is: "the same hood down: a cowl round the neck, the hood's bag lying on the upper back",
    human: () => ({}), wolf: () => ({}), bear: () => ({}), automaton: () => ({}), body: "down", withCloak: true },
  coif: { material: "leather", colors: { hat: "brown", band: "linen" }, covers: "all of the hair, the ears and the neck: its opening the face's", lets: ["tail"], face: "its edge's shade round the face", reach: 8, closes: true,
    is: "a leather coif close over the head, the ears and the neck, its opening bound, a seam over the crown, its skirt on the shoulders",
    human: () => ({ field: shellOf([5.2, 5.6, 5.8], [0, -0.6, 0.1], [4.8, 5, 4.6], [0, 5, -1.9], -6.4, (q) => (Math.abs(q[0]) < 0.45 && q[2] > 0 ? HK.slice(0, 2) : HK), HB), hides: true }),
    shade: 1, frames: true, body: "skirt" },
  helmet: { material: "metal", colors: { helm: "steel" }, covers: "the crown: the hair under its rim at the nape and the sides", lets: ["tail", "braid"], face: "the dark under its rim on the brow", reach: 7.5,
    is: "an open round helmet: a dome to a rim over the brow, lower at the nape",
    human: () => ({ field: HELMET(), cut: above(1, 0.27) }),
    // (on the skull: rim sits high above the deep eye orbits so brow, sockets, cheekbones and jaw stay unmistakable)
    skull: () => ({ field: HELMET([5.5, 5.8, 4.6], [0, -0.35, 2.35], 2.25, 0.25) }),
    // (on the wolf: a dome made on its cranium, its ears through it, its rim over the brow and the ruff)
    wolf: () => ({ field: HELMET([4.6, 5, 4.4], [0, -1.4, 1.2], 2.1, 0.25) }),
    // (on the bear/panda: sturdy open dome over the rounded ursine cranium, round ears standing clear at the sides)
    bear: () => ({ field: HELMET([5.1, 5.2, 4.7], [0, -0.35, 1.85], 2.85, 0.22) }),
    automaton: (_hair, H) => {
      if (H?.key === "auto_triface") {
        // bespoke wide gothic tri-arched war-helm forged to crown all 3 masks (S, E, W): broad domed steel crown, flared brow arches over all 3 faces, crossed gothic crest ridges, and forged rear nape plate
        const dome = sdf.ellipsoid([6.25, 5.95, 4.35]).at(0, -0.55, 3.35).intersect(above(2.85, 0.06)).paint(METAL_BY)
        const rim = sdf.ellipsoid([6.65, 6.35, 4.65]).at(0, -0.55, 3.35).intersect(above(2.75, 0.06)).subtract(above(3.75, 0.06)).mat(METAL_LIT).part("rim")
        const crestNS = sdf.ellipsoid([0.58, 6.35, 4.75]).at(0, -0.55, 3.55).intersect(above(3.85, 0.06)).mat(METAL_LIT).part("ridge")
        const crestEW = sdf.ellipsoid([6.60, 0.58, 4.65]).at(0, -0.55, 3.55).intersect(above(3.85, 0.06)).mat(METAL_LIT).part("ridgeEW")
        const apex = sdf.capsule([0, -0.55, 7.65], [0, -0.55, 8.85], 0.48, 0.18).mat(METAL_LIT).part("finial")
        const nape = sdf.ellipsoid([4.35, 2.55, 4.45]).at(0, -4.15, -0.35).intersect(sdf.plane([0, 0, 1], 3.25)).intersect(sdf.plane([0, 1, 0], -3.75)).paint(METAL_BY).part("nape")
        return { field: sdf.union(dome, rim, crestNS, crestEW, apex, nape) }
      }
      if (H?.key === "auto_dome") {
        // broad open war-helm fitted cleanly over the spherical porcelain bell-dome & dorsal crest fin with a high brow rim leaving the full 2x2 glowing porthole optics unobstructed
        return { field: HELMET([5.75, 5.85, 4.95], [0, -0.25, 3.05], 2.80, 0.18), cut: above(2.9, 0.18) }
      }
      if (H?.key === "auto_boiler") {
        // sturdy open round kettle/war-helm seated cleanly above the full 2x2 glowing boiler goggles with full rear cranium coverage
        return { field: HELMET([5.25, 5.35, 4.15], [0, -0.20, 3.35], 3.35, 0.16), cut: above(3.4, 0.16) }
      }
      if (H?.key === "auto_avian") {
        // snug high-brow war-helm perched cleanly above the porcelain visor crest & glowing amber optic slits across S, SW and W with full rear cranium protection in N
        return { field: HELMET([4.85, 5.05, 4.55], [0, -0.40, 2.55], 2.95, 0.24), cut: above(3.0, 0.24) }
      }
      if (H?.key === "auto_veteran" || H?.key === "auto_botanical") {
        // snug open war-helm aligned with the compact 11x11 automaton skull: high brow clearing the glowing optics across S/SW/W and clean rear coverage in N
        return { field: HELMET([4.95, 5.15, 4.75], [0, -0.05, 1.95], 2.25, 0.22), cut: above(2.3, 0.22) }
      }
      return { field: HELMET([5.3, 5.6, 4.8], [0, -0.25, 1.55], 1.75, 0.25), cut: above(1.8, 0.25) }
    }, shade: 1 },
  nasal: { material: "metal", colors: { helm: "iron" }, covers: "the crown: the hair under its rim at the nape and the sides", lets: ["tail", "braid"], face: "the nasal over the nose, the dark under the rim", reach: 8.5,
    is: "a pointed helmet with a nasal: a tall dome, a rim, a bar down over the nose",
    // (the nasal painted over the face by rule: down the nose's column, from the brow to its tip)
    human: () => ({ field: HELMET([5.6, 6, 6.4], [0, -0.3, 0.7]), cut: above(1, 0.27) }), shade: 1, nasal: true },
  kettle: { material: "metal", colors: { helm: "steel" }, covers: "the crown: the hair under its brim all round", lets: ["bun", "tail", "braid"], face: "the brim's shade on the brow and the eyes' row", reach: 9,
    is: "a kettle hat: a round dome, a wide brim sloping down all round",
    human: () => ({ field: sdf.union(DOME([5.5, 5.9, 4.6], [0, -0.3, 1.8], 2.3).paint(METAL_BY), sdf.cone(8, 1.5, 5.5).subtract(sdf.cone(8, 1.5, 5.5).at(0, 0, -0.55)).scale([1, 1.06, 1]).at(0, -0.3, 1.1).paint((q) => (Math.hypot(q[0], q[1] + 0.3) > 7.2 ? METAL_LIT : METAL)).part("brim")), cut: above(2.3) }),
    automaton: (_hair, H) => {
      const av = H?.key === "auto_avian", big = H?.key === "auto_dome" || H?.key === "auto_triface", bo = H?.key === "auto_boiler"
      const k = big ? 1.04 : bo ? 1.0 : av ? 0.90 : 0.94, dy = av ? -0.55 : -0.30
      const z0 = bo ? 5.55 : big ? 5.05 : av ? 4.75 : 4.35
      return { field: sdf.union(
        DOME([5.3 * k, 5.6 * k, 4.3 * k], [0, dy, z0 - 0.35], z0).paint(METAL_BY),
        sdf.cone(7.6 * k, 1.40 * k, 5.3 * k).subtract(sdf.cone(7.6 * k, 1.40 * k, 5.3 * k).at(0, 0, -0.55)).scale([1, 1.04, 1]).at(0, dy, z0 - 0.55).paint(pure({ dy, k, METAL, METAL_LIT }, (q) => (Math.hypot(q[0], q[1] - dy) > 6.7 * k ? METAL_LIT : METAL))).part("brim")
      ), cut: above(z0) }
    }, shade: 2 },
  greathelm: { material: "metal", colors: { helm: "steel" }, covers: "all of it: a closed helm", lets: ["tail"], face: "all of it closed: the eye-slit and the breaths dark", reach: 7.5, closes: true, closed: true,
    is: "a great helm: a tapered flat-topped medieval pot-helm closing over the head and face, a raised reinforcing front cross, dark eye-slit and cheek breaths",
    // (its openings, the eye-slit and symmetrical breaths on both cheeks, `dark`: what a ray meets in them is painted dark)
    human: () => {
      const dark = sdf.union(
        sdf.box([7.2, 4, 1.05]).at(0, 5, 0.75),
        ...[-1, 1].flatMap((sd) => [0, 1, 2].map((i) => sdf.capsule([sd * (1.35 + 0.95 * i), 3.6, -2.5], [sd * (1.35 + 0.95 * i), 7, -2.5], 0.44))),
      )
      // tapered drum (wider at jaw, gently narrower at crown) with beveled dome top + raised central cross & brow reinforcement
      const shell = sdf.cone(5.45, 10.6, 4.75).union(sdf.ellipsoid([4.75, 4.75, 1.15]).at(0, 0, 10.55), { smooth: 0.45 }).scale([1, 1.08, 1]).at(0, -0.2, -5.6)
      const crossBand = sdf.union(sdf.capsule([0, 5.15, -4.8], [0, 5.05, 4.4], 0.48), sdf.capsule([-4.2, 4.2, 1.85], [4.2, 4.2, 1.85], 0.45))
      return { field: sdf.union(shell, crossBand, { smooth: 0.25 }).subtract(dark)
        .paint(pure({ METAL, HELM4: KEYS.helm[4] }, (q, n) => {
          if (n[2] > 0.65) return METAL.slice(2)
          if (q[1] > 2.2 && (Math.abs(q[0]) < 0.55 || (q[2] > 1.35 && q[2] < 2.3))) return Math.abs(q[0]) < 0.28 && q[2] > 1.2 && q[2] < 2.8 ? HELM4 : METAL.slice(2)
          return Math.abs(q[0] - 2.1) < 0.65 && q[1] > 1 ? METAL.slice(2) : n[2] > 0.2 ? METAL.slice(1, 3) : METAL
        })), dark, hides: "all" }
    }, shade: 0 },
  circlet: { material: "metal", colors: { helm: "gilt", band: "red" }, covers: "nothing: a ring on the hair at the brow", bare: true, lets: ["bun", "tail", "braid"], face: "none", reach: 6.5,
    is: "a circlet: a thin metal ring round the brow, a stone at its front",
    human: (hair) => ({ field: CIRCLET(4.6 * Math.sqrt(1 - (2.4 / 5.3) ** 2) + (hair?.bulk ?? 0) + 0.3, 0, 2.4) }),
    // (on the wolf/rabbit: round its cranium under the ears, over the brow)
    wolf: () => ({ field: CIRCLET(3.9, -1.2, 2.2) }),
    rabbit: () => ({ field: CIRCLET(4.1, -0.5, 2.1) }),
    bear: () => ({ field: CIRCLET(4.75, -0.55, 3.15) }),
    automaton: (hair, H) => {
      if (H?.key === "auto_triface") {
        // bespoke wide tri-face diadem crowning all 3 masks with 3 gems (S front + E/W side brow stones)
        const R = 5.15, cy = -0.35, z = 3.65
        return { field: sdf.union(
          sdf.torus(R, 0.36).scale([1.08, 1.0, 1]).at(0, cy, z).mat(METAL_LIT),
          sdf.sphere(0.62).at(0, cy + R + 0.15, z + 0.15).mat(HB).part("stoneF"),
          sdf.sphere(0.58).at(-R * 1.08 - 0.12, cy - 0.15, z + 0.15).mat(HB).part("stoneW"),
          sdf.sphere(0.58).at(R * 1.08 + 0.12, cy - 0.15, z + 0.15).mat(HB).part("stoneE"),
        ) }
      }
      if (H?.key === "auto_boiler") return { field: CIRCLET(3.55 + (hair?.bulk ?? 0) * 0.75, 0.20, 4.05) }
      if (H?.key === "auto_avian") return { field: CIRCLET(3.85 + (hair?.bulk ?? 0) * 0.65, -0.30, 3.30) }
      if (H?.key === "auto_veteran" || H?.key === "auto_botanical") return { field: CIRCLET(3.75 + (hair?.bulk ?? 0) * 0.70, 0.15, 2.95) }
      return { field: CIRCLET((H?.key === "auto_beak" || H?.key === "auto_mask" ? 4.15 : 4.35) + (hair?.bulk ?? 0) * 0.85, -0.05, 3.35) }
    }, shade: 0 },
  reliquary: { material: "metal", colors: { helm: "gilt", band: "red" }, covers: "nothing: a crimson-veiled tiered brass reliquary cage crown perched cleanly above the brow", bare: true, lets: ["bun", "tail", "braid"], face: "none", reach: 15.6,
    is: "an ornate tiered brass reliquary cage crown over a tailored crimson velvet veil: wide jewelled brow tiara with distinct twin flanking side spires framing a tall airy open-work four-pillar birdcage cupola and delicate needle spire",
    human: (hair) => ({ field: RELIQUARY(4.45 + (hair?.bulk ?? 0) * 0.6, -0.2, 3.85, false) }),
    automaton: (hair, H) => ({ field: RELIQUARY((H?.key === "auto_beak" || H?.key === "auto_avian" || H?.key === "auto_mask" ? 4.15 : 4.95) + (hair?.bulk ?? 0) * 0.6, H?.key === "auto_avian" ? -0.45 : -0.2, H?.key === "auto_avian" ? 4.40 : 4.05, H?.key === "auto_triface") }), shade: 0 },
  toque: { material: "cloth", colors: { hat: "white", band: "mustard" }, covers: "the crown: a tall cylindrical headband crowned by a wide billowing pleated chef's cloud", lets: ["bun", "tail", "braid"], face: "its lower band's shade over the brow", reach: 13.6,
    is: "a classic tall pleated chef's toque: snug cylindrical white headband with a centered front leaf crest and trim rim supporting a wide billowing fluted 8-lobe mushroom-cloud puffy crown",
    human: () => ({ field: TOQUE(0, 0.95, 1.0), cut: above(3.8) }),
    wolf: () => ({ field: TOQUE(-0.8, 1.85, 0.84) }),
    bear: () => ({ field: TOQUE(-0.4, 3.15, 1.02) }),
    automaton: (_hair, H) => ({ field: TOQUE(-0.1, H?.key === "auto_boiler" ? 2.55 : H?.key === "auto_dome" ? 2.65 : 1.95, H?.key === "auto_triface" ? 1.08 : 0.98), cut: above(H?.key === "auto_boiler" ? 4.25 : 4.4) }), shade: 1 },
  wreath: { material: "cloth", colors: { hat: "moss", band: "white" }, covers: "nothing: a lush botanical wreath of green foliage leaves and white lily blossoms perched round the crown and temples", bare: true, lets: ["bun", "tail", "braid"], face: "none", reach: 9.2,
    is: "a botanical floral crown wreath: organic green foliage clusters hugging the upper crown, temples and nape behind the brow, studded with delicate bright white lily blossoms",
    human: (hair) => ({ field: WREATH(4.15 + (hair?.bulk ?? 0) * 0.55, -0.85, 3.45) }),
    automaton: (hair, H) => ({ field: WREATH((H?.key === "auto_beak" || H?.key === "auto_avian" || H?.key === "auto_mask" ? 3.45 : 4.15) + (hair?.bulk ?? 0) * 0.40, -1.65, H?.key === "auto_avian" ? 3.25 : 3.45) }), shade: 0 },
}
// organic botanical flower crown wreath: radiating pointed emerald leaf sprigs hugging the crown, temples & nape behind the brow, studded with discrete white lily blossoms & warm golden stamen centers (never a solid beanie, never covering masks/eyes!)
function WREATH(R, cy, z) {
  const k = R / 3.85
  // pointed leafy sprigs flaring cleanly outward and upward around the crown, temples and nape so the silhouette reads unmistakably as organic foliage leaves!
  const sprigs = [
    [[-2.55, 0.75, 0.95], [-4.55, 1.35, 2.25]],
    [[2.55, 0.75, 0.95], [4.55, 1.35, 2.25]],
    [[-3.25, -0.35, 0.15], [-5.25, -0.55, 0.95]],
    [[3.25, -0.35, 0.15], [5.25, -0.55, 0.95]],
    [[-3.35, -1.65, -0.35], [-5.15, -2.15, -1.25]],
    [[3.35, -1.65, -0.35], [5.15, -2.15, -1.25]],
    [[-2.45, -2.85, 0.65], [-3.95, -4.15, 1.85]],
    [[2.45, -2.85, 0.65], [3.95, -4.15, 1.85]],
    [[-1.65, 0.10, 1.55], [-2.55, 0.55, 2.85]],
    [[1.65, 0.10, 1.55], [2.55, 0.55, 2.85]],
    [[-0.95, -1.85, 1.65], [-1.75, -2.95, 2.95]],
    [[0.95, -1.85, 1.65], [1.75, -2.95, 2.95]],
    [[0.0, -3.15, 1.15], [0.0, -4.55, 2.45]],
    [[-2.85, -2.25, -1.05], [-4.15, -2.95, -2.35]],
    [[2.85, -2.25, -1.05], [4.15, -2.95, -2.35]],
  ]
  const foliageBase = [
    [-3.15, 0.15, 0.65], [3.15, 0.15, 0.65],
    [-3.65, -1.35, 0.15], [3.65, -1.35, 0.15],
    [-2.05, -2.85, 1.05], [2.05, -2.85, 1.05],
    [0.0, -3.35, 1.15], [0.0, -0.65, 1.55],
  ]
  const leaves = sdf.union(
    ...sprigs.map(([p0, p1]) => sdf.capsule([p0[0] * k, cy + p0[1] * k, z + p0[2]], [p1[0] * k, cy + p1[1] * k, z + p1[2]], 0.72, 0.24)),
    ...foliageBase.map(([lx, ly, lz]) => sdf.ellipsoid([1.02, 1.02, 0.72]).at(lx * k, cy + ly * k, z + lz)),
    { smooth: 0.18 }
  ).paint(pure({ z, HK }, (q, n) => (n[2] > 0.30 || q[2] > z + 1.35 ? HK.slice(2) : n[2] < -0.30 ? HK.slice(0, 2) : HK.slice(1))))
  // 5 discrete separated white lily flowers nestled among the green leaves (upper temples, lower side sprays, rear crown) — each crowned by a warm glowing golden stamen center ("£") so they read unmistakably as flowers, never a solid white stripe!
  const bloomSpots = [
    [-2.75, 0.45, 1.65, [-0.55, 0.45, 0.70]],
    [2.75, 0.45, 1.65, [0.55, 0.45, 0.70]],
    [-4.05, -1.45, 0.15, [-0.88, -0.15, 0.45]],
    [4.05, -1.45, 0.15, [0.88, -0.15, 0.45]],
    [0.0, -3.55, 1.45, [0.0, -0.80, 0.60]],
  ]
  const blooms = sdf.union(
    ...bloomSpots.map(([bx, by, bz]) => sdf.ellipsoid([1.05, 1.05, 0.92]).at(bx * k, cy + by * k, z + bz)),
    { smooth: 0.05 }
  ).paint(pure({ HB }, (q, n) => (n[2] > 0.30 ? "8" : HB.slice(1))))
  const stamens = sdf.union(
    ...bloomSpots.map(([bx, by, bz, dir]) => sdf.sphere(0.56).at(bx * k + dir[0] * 0.72, cy + by * k + dir[1] * 0.72, z + bz + dir[2] * 0.72)),
    { smooth: 0.04 }
  ).paint(pure({}, (_q, n) => (n[2] > 0.0 ? "£" : "¶")))
  return sdf.union(leaves, blooms, stamens)
}
// pleated chef's toque: clean ivory cylindrical headband + bold golden lower rim + wide billowing pillowy 8-lobe mushroom-cloud crown (zero sub-pixel flickering stripes)
function TOQUE(dy, dz, k) {
  const at = (f) => f.scale([k, k, k]).at(0, dy - 0.1 * k, dz)
  const band = sdf.cylinder(4.15, 2.95).at(0, 0, 2.25)
  const trim = sdf.torus(4.24, 0.42).at(0, 0, 2.42)
  const lobes = Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) * Math.PI) / 4
    return sdf.ellipsoid([2.90, 2.90, 2.75]).at(Math.cos(a) * 3.85, Math.sin(a) * 3.85, 7.05)
  })
  const crown = sdf.union(...lobes, sdf.ellipsoid([5.45, 5.45, 3.05]).at(0, 0, 7.45), { smooth: 1.15 })
  return at(sdf.union(band, trim, crown, { smooth: 0.35 })).paint(pure({ dy, dz, k, HK, HB }, (q, n) => {
    const lz = (q[2] - dz) / k
    if (lz < 2.92) return HB
    if (lz < 5.05) return n[2] > 0.15 ? HK.slice(1) : HK
    return n[2] > 0.38 ? HK.slice(2) : HK.slice(1)
  }))
}
// the dome of a helmet to its rim (z0 at the middle, rising `rise` a px ahead), with a subtle central crest ridge and beveled rim
function HELMET(r = [5.6, 6, 5], at = [0, -0.3, 1.3], z0 = 1, rise = 0.27) {
  const rim = sdf.ellipsoid([r[0] + 0.35, r[1] + 0.35, r[2] + 0.35]).at(...at).intersect(above(z0, rise)).subtract(above(z0 + 0.9, rise))
  const ridge = sdf.ellipsoid([0.55, r[1] + 0.28, r[2] + 0.32]).at(...at).intersect(above(z0 + 1.1, rise)).mat(METAL_LIT).part("ridge")
  return sdf.union(sdf.ellipsoid(r).at(...at).intersect(above(z0, rise)).paint(METAL_BY), ridge, rim.mat(METAL_LIT).part("rim"))
}
function STRAW(dy, dz, k, kz = k) {
  const at = (f) => f.scale([k, k, kz]).at(0, dy - 0.3 * k, dz)
  return sdf.union(at(sdf.cylinder(4.7, 3.3).at(0, 0, 3).union(sdf.ellipsoid([4.7, 4.7, 1.1]).at(0, 0, 6.3), { smooth: 0.8 }).scale([1, 1.05, 1])).paint((q) => (Math.floor(q[2] * 1.1) % 2 ? HK.slice(1) : HK)),
    at(sdf.cylinder(4.85, 0.9).scale([1, 1.05, 1]).at(0, 0, 3.05)).mat(HB),
    at(sdf.cylinder(8.6, 0.45).scale([1, 1.05, 1]).at(0, 0, 2.8)).paint((q) => (Math.hypot(q[0], q[1]) > 7.9 * k ? HK.slice(1) : Math.floor(Math.hypot(q[0], q[1]) / 1.4) % 2 ? HK : HK.slice(0, 3))).part("brim"))
}
function CIRCLET(R, dy, z) {
  return sdf.union(sdf.torus(R, 0.38).scale([1, 1.07, 1]).at(0, dy - 0.3, z).mat(METAL_LIT), sdf.sphere(0.6).at(0, dy - 0.3 + R * 1.07 + 0.15, z).mat(HB).part("stone"))
}
function RELIQUARY(R, dy, z, veil = false) {
  const cy = dy - 0.15, z1 = z + 0.55, z2 = z + 5.05, zApex = z + 6.95, rCage = 3.25
  // 4 slender diagonal open-work birdcage pillars (45/135/225/315 deg) enclosing a wide transparent sky window with zero interior clutter
  const pillars = [45, 135, 225, 315].map((deg) => {
    const a = (deg * Math.PI) / 180, px = Math.cos(a) * rCage, py = cy + Math.sin(a) * rCage
    return sdf.capsule([px, py, z1], [px * 0.92, cy + (py - cy) * 0.92, z2], 0.22, 0.21)
  })
  // tailored crimson velvet veil tucked strictly below the golden brow hoop (never filling the open sky inside the birdcage) + rear veil clipped cleanly behind the side masks with gold filigree spine strip
  const cap = veil
    ? [
        sdf.ellipsoid([4.35, 4.25, 3.05]).at(0, cy - 0.55, z - 1.55).intersect(sdf.plane([0, 0, 1], z - 0.10)).intersect(above(z - 1.85, 0.04)).mat(HB).part("veil"),
        sdf.ellipsoid([4.25, 2.55, 4.35]).at(0, cy - 4.05, -0.45).intersect(sdf.plane([0, 0, 1], z - 0.15)).intersect(sdf.plane([0, 1, 0], -3.95)).paint(pure({ HB, METAL_LIT }, (q) => (Math.abs(q[0]) < 0.55 && q[1] < -2.6 ? METAL_LIT : HB))).part("veilback"),
      ]
    : [sdf.ellipsoid([R * 0.86, R * 0.86, 1.75]).at(0, cy, z - 0.45).intersect(sdf.plane([0, 0, 1], z - 0.05)).intersect(above(z - 0.8)).mat(HB).part("veil")]
  return sdf.union(
    ...cap,
    // slim jewelled tiara brow hoop + distinct wide-set twin flanking gothic mini-spires (unmistakable 3-spire cathedral crown silhouette)
    sdf.torus(R, 0.30).scale([1, 1.02, 1]).at(0, cy, z).mat(METAL_LIT),
    sdf.sphere(0.56).at(0, cy + R * 1.02 + 0.14, z + 0.20).mat(HB).part("stone"),
    ...[-1, 1].flatMap((s) => [
      sdf.capsule([s * (R + 0.28), cy + 0.05, z + 0.05], [s * (R + 0.34), cy + 0.05, z + 3.95], 0.28, 0.15).mat(METAL_LIT),
      sdf.sphere(0.46).at(s * (R + 0.30), cy + 0.05, z + 1.55).mat(METAL_LIT),
    ]),
    // tall airy open-work birdcage lantern cupola: slender pillars + crisp thin crown eaves ring + sleek tapered gothic spire finial (zero solid helmet block or dot holes)
    ...pillars.map((p) => p.mat(METAL)),
    sdf.torus(rCage * 0.94, 0.26).at(0, cy, z2).mat(METAL_LIT),
    sdf.cone(rCage * 0.92, zApex - z2, 0.38).at(0, cy, z2 + 0.10).mat(METAL_LIT),
    sdf.sphere(0.54).at(0, cy, zApex + 0.15).mat(METAL_LIT),
    sdf.capsule([0, cy, zApex + 0.35], [0, cy, zApex + 2.85], 0.30, 0.15).mat(METAL_LIT),
  )
}
// why a bun, a tail or a braid can't go under one (its `lets`), and why one has no shape on the wolf's head
const WHY = {
  headscarf: ["it ties at the nape, where a bun sits", "it ties close round a human jaw: the wolf's muzzle and ruff stand out of it"],
  hood: ["its cloth closes over the back of the head, where a bun sits"],
  coif: ["it closes close round the head and the neck: a bun or a braid has no way out", "it fits close round a human face and neck: the muzzle and the ruff don't go in it"],
  helmet: ["its rigid dome comes down over the back of the head, where a bun sits"],
  nasal: ["its rigid dome comes down over the back of the head, where a bun sits", "its nasal lies down a human nose: on the wolf it would stand off the muzzle's bridge"],
  greathelm: ["it closes over the whole head to the collar: a bun or a braid has no way out", "it closes over a human face: the wolf's muzzle doesn't go in it"],
  flatcap: [, "its puffed crown lies flat where the wolf's ears stand"], pointed: [, "its narrow cone stands where the wolf's ears do"],
  kettle: [, "a rigid dome made on the human skull: the ears don't go through it (the open helmet is made for the wolf)"],
}
// the new hairs' ties under each piece (a high tail out under a brim's or a cap's back, two tails under a rim at the
// sides; a topknot or a crest only where nothing sits on the crown), and the pieces closing round the jaw (`jaw`: a beard
// over the jaw's sides refused, a mustache, a goatee or stubble in its opening); a great helm hides any beard, a nasal
// helm's rim leaves it below
for (const [k, more] of Object.entries({ flatcap: ["tails", "hightail"], bandana: ["tails", "hightail"], straw: ["tails", "hightail"], pointed: ["tails", "hightail"], toque: ["tails", "hightail"],
  hooddown: ["tails", "hightail", "topknot", "crest"], helmet: ["tails"], nasal: ["tails"], kettle: ["tails"], circlet: ["tails", "hightail", "topknot", "crest"], reliquary: ["tails", "hightail", "topknot", "crest"] })) HATS[k].lets.push(...more)
Object.assign(HATS.coif, { jaw: true }); Object.assign(HATS.headscarf, { jaw: true })
const WHY_TIE = { hightail: "a high tail ties on the back of the crown, under it", tails: "two tails tie at the sides behind the ears, where it closes", topknot: "a topknot stands on the crown, where it sits", crest: "a crest stands along the crown, where it sits" }
for (const [k, P] of Object.entries(HATS)) Object.assign(P, { key: k, slot: "headwear", fits: { head: ["human", "skull", ...(P.wolf ? ["wolf"] : []), ...(P.rabbit ? ["rabbit"] : []), ...(P.bear ? ["bear", "panda"] : []), ...(P.automaton ? ["automaton", "auto_veteran", "auto_botanical", "auto_dome", "auto_boiler", "auto_beak", "auto_avian", "auto_mask", "auto_triface"] : []), ...(k === "hooddown" ? ["reptile", "frog", "rabbit", "bull", "werewolf"] : [])] }, whyNot: WHY[k]?.[0], wolfWhy: WHY[k]?.[1],
  layer: P.body === "cowl" ? "its cowl over the collar, the mane and a cloak (it belongs to the cloak: in its colors when one is worn)" : P.body === "down" ? "on the shoulders over the collar, the mane and a cloak (in the cloak's colors when one is worn)" : P.body === "skirt" ? "its skirt over the collar and a coat's, under a cloak" : "on the head" })
// what a head shows of the piece and of itself: is a ray through a view's pixel (x, y from the head's middle) on the
// piece, and how the piece there faces (its normal, in the view)
const COMPASS_I = { s: 8, sw: 10, w: 12, nw: 14, n: 0 }, PITCH = (20 * Math.PI) / 180
const rayOf = (v, x, y, head, hat) => {
  const t = (COMPASS_I[v] * 22.5 * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), U = [0, Math.sin(PITCH), Math.cos(PITCH)], F = [0, Math.cos(PITCH), -Math.sin(PITCH)]
  const toHead = (p) => [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]
  const o = [0, 1, 2].map((e) => (e === 0 ? x : 0) - y * U[e] - 30 * F[e]), d = toHead(F)
  let at = toHead(o), go = 0
  for (let i = 0; i < 160 && go < 60; i++) {
    const a = head.dist(at), b = hat.dist(at), m = Math.min(a, b)
    if (m < 0.02) {
      if (b > a) return { on: "head", q: at }
      const g = (e) => { const q = at.slice(); q[e] += 0.01; return (hat.dist(q) - b) / 0.01 }, n = unit([g(0), g(1), g(2)])
      // (back into the view: the normal's way toward the eye and up)
      return { on: "hat", q: at, n: [n[0] * c + n[1] * s, -n[0] * s + n[1] * c, n[2]] }
    }
    const step = Math.max(m, 0.02) * 0.9
    at = at.map((v, e) => v + d[e] * step); go += step
  }
  return { on: "none" }
}
// the skin's ramp a step darker (the eyes, the lids and the line as they are)
const DARKER = { L: "S", S: "s", s: "z", z: "z", Y: "H", H: "h", h: "j", j: "J" }
// the light's mirror to the eye (above and toward us: views()' light, the camera 20 degrees down)
const HALF = unit([0, -0.6 / Math.hypot(0.6, 0.75) - Math.cos(PITCH), 0.75 / Math.hypot(0.6, 0.75) + Math.sin(PITCH)])
// the head's paint: the face's grid, each part's over it, as one grid a view about its anchor; with headwear only
// where the head shows in front of it, its own paint and its rules over that
const paintOf = (H, parts, hw, face, hair, expr) => {
  const retouch = {}, anchor = {}
  const exprMap = expr && (H.expr?.[expr] ?? (H.key === "human" ? EXPR[expr] : undefined))
  const viewsOf = [...new Set([...Object.keys(H.face), ...parts.flatMap((P) => Object.keys(P.paint ?? {}))])]
  for (const v of viewsOf) {
    const F = H.face[v] ? (face ? cells(face.views[v] ?? "", face.anchor[v] ?? [0, 0]) : cells(H.face[v], H.anchor[v])) : new Map(), m = new Map(F)
    if (face) {
      // (a face not the approved one: past where the approved one paints, only on the skin the bake shows; its eyes, and
      // its marks under a hair's skin, its own)
      const A = H.face[v] ? cells(H.face[v], H.anchor[v]) : new Map(), eye = eyeCells(F)
      if (hair) for (const p of F.keys()) if (!A.has(p) && !eye.has(p)) { const [x, y] = p.split(",").map(Number); if (rayOf(v, x, y, H.skull, hair).on === "hat") m.delete(p) }
      for (const P of parts) for (const [p, k] of paintIn(P, v)) { const f = F.get(p); if (eye.has(p) || (f && !SKINK.includes(f) && SKINK.includes(k))) continue; k === "," ? m.delete(p) : m.set(p, k) }
    } else { const eye = eyeCells(F); for (const P of parts) for (const [p, k] of paintIn(P, v)) if (!eye.has(p)) k === "," ? m.delete(p) : m.set(p, k) }
    // dynamic combat expression overlay (grit, wince, dead): painted over face pixels, never over closed helms
    if (exprMap && exprMap[v] && !hw?.P?.closed) {
      const eg = typeof exprMap[v] === "string" ? cells(exprMap[v], FA[v]) : cells(exprMap[v].grid, exprMap[v].anchor)
      for (const [p, k] of eg) k === "," ? m.delete(p) : m.set(p, k)
    }
    if (hw?.field) {
      const look = new Map(), on = (x, y) => { const p = `${x},${y}`; if (!look.has(p)) look.set(p, rayOf(v, x, y, hw.head, hw.field)); return look.get(p) }
      const eyes = (q) => [...q.values()].filter((k) => "EeGq☆✦✧".includes(k)).length, before = eyes(m)
      for (const p of [...m.keys()]) { const [x, y] = p.split(",").map(Number); if (on(x, y).on === "hat") m.delete(p) }
      for (const [p, k] of hw.P.paint?.[v] ?? []) k === "," ? m.delete(p) : m.set(p, k)
      for (const [p, k] of hw.paint?.[v] ?? []) k === "," ? m.delete(p) : m.set(p, k)
      // (where the face meets the piece: under a brim `shade` rows, beside one that frames the face, a step darker)
      for (const [p, k] of [...m]) {
        const [x, y] = p.split(",").map(Number)
        if (DARKER[k] && hw.P.paint?.[v]?.has(p) !== true && hw.paint?.[v]?.has(p) !== true && ([...Array(hw.P.shade).keys()].some((i) => on(x, y - 1 - i).on === "hat") || (hw.P.frames && (on(x - 1, y).on === "hat" || on(x + 1, y).on === "hat")))) m.set(p, DARKER[k])
      }
      // (a nasal: down the nose's column (the skin's lightest, the nose's alone in the approved faces; its front one in a
      // diagonal or in profile) from the brow to the nose's tip, lit above and a step down below)
      if (hw.P.nasal) {
        const L = [...m].filter(([, k]) => k === "L").map(([p]) => p.split(",").map(Number))
        if (L.length) { const x = Math.min(...L.map((q) => q[0])), y1 = Math.max(...L.map((q) => q[1])); for (let y = 0; y <= y1; y++) m.set(`${x},${y}`, y < 2 ? KEYS.helm[3] : KEYS.helm[2]) }
      }
      // (a closed helm: where a ray meets it in its openings, or goes through them to the head, dark)
      if (hw.dark) for (let y = -7; y <= 7; y++) for (let x = -8; x <= 8; x++) { const r = on(x, y); if (r.q && hw.dark.dist(r.q) < 0.15) m.set(`${x},${y}`, "k") }
      // (a metal piece: its one glint, the pixel facing most where the light mirrors to the eye)
      if (hw.P.material === "metal") {
        let best, bd = 0.9
        for (let y = -10; y <= 4; y++) for (let x = -7; x <= 7; x++) { const r = on(x, y); if (r.on === "hat") { const d = dot3(r.n, HALF); if (d > bd) { bd = d; best = `${x},${y}` } } }
        if (best && !m.has(best)) m.set(best, KEYS.helm[4])
      }
      if ((v === "s" || v === "sw") && before && !eyes(m) && !hw.P.closed && !expr) throw new Error(`kit: the headwear '${hw.P.key}' hides the eyes in view '${v}' on the head '${H.key}', and it isn't a closed helm`)
    }
    if (!m.size) continue
    const at = [...m.keys()].map((p) => p.split(",").map(Number)), x0 = Math.min(...at.map((q) => q[0])), x1 = Math.max(...at.map((q) => q[0])), y0 = Math.min(...at.map((q) => q[1])), y1 = Math.max(...at.map((q) => q[1]))
    retouch[v] = Array.from({ length: y1 - y0 + 1 }, (_, y) => Array.from({ length: x1 - x0 + 1 }, (_, x) => m.get(`${x + x0},${y + y0}`) ?? ".").join("")).join("\n")
    anchor[v] = [-x0, -y0]
  }
  return { retouch, anchor }
}
// a head once per set of parts (its colors are the character's swap): views() as the traveler's, the parts' fields on the skull
const headsMade = new Map()
const cacheId = (P) => P?._cid ?? P?.key
// (the head's fields as worn: the headwear on this head, its shape there (one with none, the hood down, leaves the head
// as it is); the hair cut above its rim or hidden, closed helms also hiding ears)
const headWorn = (H, parts, P) => {
  const fn = P && (P[H.key] ?? (H.key === "skull" ? P.human : H.key === "panda" ? P.bear : H.mech ? P.automaton : undefined)
    ?? P.all ?? (P.field ? () => ({ field: P.field, ...(P.cut ? { cut: P.cut } : {}), ...(P.keep ? { keep: P.keep } : {}), ...(P.dark ? { dark: P.dark } : {}), ...(P.paint ? { paint: P.paint } : {}), ...(P.hides ? { hides: P.hides } : {}) }) : undefined))
  const S = fn?.(parts.find((q) => q.slot === "hair"), H)
  const shown = S?.field ? parts.filter((q) => !(S.hides && (q.slot === "hair" || (S.hides === "all" && (q.slot === "beard" || q.slot === "ears"))))) : parts
  const cuts = [...(S?.field && S.cut ? [S.cut] : []), ...shown.flatMap((q) => (q.hairCut ? [q.hairCut] : []))]
  const cut = cuts.length > 1 ? sdf.union(...cuts) : cuts[0]
  const on = shown.map((q) => {
    let f = q.byHead?.[H.key] ?? q.field
    if (q.slot === "hair") { if (S?.field && S.keep) f = f.intersect(S.keep); if (cut) f = f.subtract(cut) }
    return f === q.field ? q : { ...q, field: f }
  })
  const onSkull = on.length > 1 ? sdf.union(...on.map((q) => q.field)) : on[0]?.field, under = on.length ? sdf.union(H.skull, onSkull) : H.skull
  return { S, on, onSkull, under, field: S?.field ? sdf.union(under, S.field) : under, key: JSON.stringify([cacheId(H), parts.map(cacheId), ...(S?.field ? [cacheId(P)] : [])]) }
}
const headOf = (H, parts, P, face, expr) => {
  // (the approved face the head's own, as it always was)
  const fc = face?.approved || face?.own ? undefined : face, { S, on, onSkull, under, field } = headWorn(H, parts, P)
  const ex = S?.field && P?.closed ? undefined : expr
  const key = JSON.stringify([cacheId(H), parts.map(cacheId), ...(S?.field ? [cacheId(P)] : []), ...(fc ? [cacheId(fc)] : []), ...(ex ? [`expr:${ex}`] : [])])
  if (!headsMade.has(key)) {
    const name = `_kh${headsMade.size}`
    const { retouch, anchor } = paintOf(H, on, S?.field ? { P, field: S.field, head: under, dark: S.dark, paint: S.paint } : undefined, fc, onSkull, ex)
    // (what is on the skull one field, the skull's other child: as the crew's bald head and its beard were made)
    const vmats = H.emitMats ? { ...T.HEAD.mats, ...H.emitMats } : undefined
    views(name, field, { ...T.HEAD, ...H.views, ...(vmats ? { mats: vmats } : {}), retouch, anchor,
      ...(on.some((q) => q.closes) || H.closes || (S?.field && P.closes) ? {} : { jowl: 2 }), ...(on.some((q) => q.bald) && !(S?.field && !P.bare) ? { crown: 3 } : {}) })
    headsMade.set(key, own(name))
  }
  return headsMade.get(key)
}

// ---------------------------------------------------------------- the colors
// A spec's colors name a ramp for each slot a piece paints (torso, trim, over, legs, feet, belt, apron, cloak, hat, metal),
// or give it, dark to light, as "#hex" strings: the slot's keys take its lightest tones (three keys the ramp's last
// three). Unsaid, a piece's own (its `colors`). The hair's five keys and the skin's four take a ramp of their own length.
const RAMPS = {
  green: ["#1c2e27", "#30503d", "#4c7652", "#77a068"], navy: ["#121a30", "#1a2440", "#2b3d66", "#46619a"], red: ["#4a1216", "#6e1c22", "#a8323a", "#d0604c"],
  olive: ["#283020", "#384530", "#55663e", "#76875a"], plum: ["#1e1826", "#2e2638", "#4c3e5e", "#6e5c84"], tweed: ["#24201c", "#3a332e", "#5c544b", "#857a6c"],
  canvas: ["#3a2c1e", "#5a4630", "#7e6646", "#a08660"], linen: ["#4a3c30", "#6f5c4a", "#a68f6c", "#d8c69e"], white: ["#7a766e", "#a9a49a", "#d6d2c6", "#f2efe6"],
  slate: ["#1e1c28", "#2e2b3c", "#423f53", "#66637a"], sage: ["#1c2320", "#303a35", "#4a564e", "#6e7c72"], rust: ["#3e1c10", "#6e3218", "#a0522a", "#cc7e46"], teal: ["#10282a", "#1c4442", "#2c6a62", "#53998a"],
  mustard: ["#3e3010", "#6e5a1c", "#a48a2c", "#d4ba56"], brown: ["#2e1a10", "#4b2e1e", "#83542f", "#a87444"], black: ["#141012", "#2a2224", "#423a3c", "#6a5e5e"],
  moss: ["#243212", "#44621c", "#6f8f2a", "#9ab644"],
  lavender: ["#322052", "#583c88", "#8462be", "#b89ae8"],
  porcelain: ["#7e7466", "#b4aa98", "#e0d8c6", "#f5f0e4"],
  gold: ["#f0cc62"], silver: ["#d4d8e0"], brass: ["#c09048"], iron: ["#8a8e98"],
}
// a hat's: the cloths and straw (its weave the light ones, a warm yellow, its shadows brown)
const HAT_RAMPS = { ...RAMPS, straw: ["#4a3418", "#8a6a2c", "#c4a052", "#ead48a"] }
const SKINS = {
  fair: ["#9c5b45", "#d2966f", "#f0c79e", "#fde6c6"], tan: ["#7e4a30", "#b47650", "#d8a274", "#f0caa0"], brown: ["#5a3220", "#86553a", "#ad7a54", "#cc9e74"],
  deep: ["#3a2016", "#5c3626", "#7e523a", "#9e7050"],
  // fantasy skin tones (tieflings, fey, goblins, orcs, drow, elementals)
  crimson: ["#54161e", "#882430", "#be3e48", "#e67474"], rose: ["#6e2c3e", "#a84a62", "#d87a90", "#f4b0be"],
  violet: ["#36224a", "#5c3e78", "#8a66aa", "#bc9cd8"], azure: ["#1e365e", "#365e94", "#5c90cc", "#9cc6f0"],
  dusk: ["#262436", "#423e58", "#686284", "#9690b2"], ashen: ["#5a5c66", "#888a96", "#babcc6", "#e4e6ee"],
  olive: ["#2d4224", "#4d703c", "#74a058", "#a4cc82"], emerald: ["#1a4234", "#2e6e54", "#4ea078", "#84cea4"],
}
// the hair's: the traveler's chestnut, the crew's (dark, black, ginger, auburn, grey), blond
// and white (its lights a warm cream, its shadows a cool lilac: not the crew's warm grey, not the white cloth's flat warm
// greys) and ash (a sage grey-blond, its shadows green-grey: no cloth's beige or tweed); each hair's five tones none a
// cloth's, the coif's or a hat's (a hat is told from hair by its edge, its band and its smooth roll; hair by its strands,
// its parting and its five tones)
const HAIRS = { chestnut: {}, ...C.HAIR_COLORS, blond: { Y: "#f2dc94", H: "#d8b862", h: "#ae8a3e", j: "#785a26", J: "#463214" },
  white: { Y: "#f4efe2", H: "#d2ccd2", h: "#a29cae", j: "#6c6680", J: "#3a364a" }, ash: { Y: "#c2c0a6", H: "#9c9a82", h: "#73725e", j: "#4a4a3e", J: "#26271f" } }
// A beast's fur (`colors.fur`): the fur's five keys (the hair's) and the mask's four (the skin's), each fur its own ramps,
// hue-shifted (the shadows cool, the lights warm); a black fur's lights a cool sheen well over the line, so they, not its
// darks, carry its form; its mask a dim grey
// new race/accessory palette ramps (unique RGB values so swaps stay isolated): horns, wings, glowing visor optics
pal({ α: "#2e261f", κ: "#5a4d3e", ν: "#8f7e67", ρ: "#c9b89b", τ: "#585c6c", χ: "#8b90a2", ϑ: "#c3c7d7", ϖ: "#eef0f9", "☆": "#1b5c79", "✦": "#3ec2e9", "✧": "#b8f4fe" })
Object.assign(KEYS, { horns: "ακνρ", wings: "τχϑϖ", visor: "☆✦✧" })
const HORN_RAMPS = { ...RAMPS, bone: ["#2e261f", "#5a4d3e", "#8f7e67", "#c9b89b"], ivory: ["#52493f", "#8a7e6e", "#c4b8a4", "#ede6d6"],
  obsidian: ["#12101a", "#262336", "#44405c", "#747094"], amber: ["#46240c", "#864616", "#c67828", "#f2b858"], crimson: ["#3a0e14", "#6e1c26", "#a83440", "#dc6a64"],
  gold: ["#3e280c", "#7a5418", "#bc8e28", "#ecc85c"], silver: ["#4a4e5a", "#787e8e", "#aeb4c2", "#e2e6f0"], violet: ["#2a183c", "#503070", "#7e54a4", "#b488d8"],
  emerald: ["#143226", "#245c44", "#3e8c66", "#72c094"], rose: ["#582032", "#8e3a54", "#c4627e", "#ea9ab0"] }
const WING_RAMPS = { ...RAMPS, white: ["#585c6c", "#8b90a2", "#c3c7d7", "#eef0f9"], obsidian: ["#12101a", "#262234", "#403a54", "#686082"],
  plum: ["#361c46", "#5e3474", "#8c56a4", "#be84d4"],
  gold: ["#462e0e", "#865c1c", "#c89634", "#f4d476"], crimson: ["#3c1016", "#6e1e26", "#a83640", "#dc6c66"], azure: ["#162c54", "#28508c", "#4c84c8", "#90c4f4"],
  silver: ["#4a4e5a", "#787e8e", "#aeb4c2", "#e2e6f0"], violet: ["#2a183c", "#503070", "#7e54a4", "#b488d8"],
  emerald: ["#143226", "#245c44", "#3e8c66", "#72c094"], rose: ["#582032", "#8e3a54", "#c4627e", "#ea9ab0"] }
const SCALES = {
  frog: { J: "#122c10", j: "#22541a", h: "#3b8624", H: "#68bc38", Y: "#a4e25c", z: "#7a6842", s: "#b09c66", S: "#e2d49a", L: "#faf4d2" },
  emerald: { J: "#12261c", j: "#204630", h: "#346e48", H: "#529a5e", Y: "#82c47c", z: "#546e44", s: "#809e62", S: "#b2cc88", L: "#dcf0b4" },
  crimson: { J: "#280e14", j: "#4e1820", h: "#822830", H: "#b84444", Y: "#e27868", z: "#744432", s: "#a86c4c", S: "#d49c74", L: "#f2cca4" },
  cobalt: { J: "#101a32", j: "#1c325e", h: "#2c5492", H: "#4a80c4", Y: "#82b4ea", z: "#4c5c78", s: "#768aa8", S: "#a8bcd6", L: "#d6e4f4" },
  gold: { J: "#2c1e0c", j: "#543a14", h: "#8a6220", H: "#c49434", Y: "#ecc868", z: "#786030", s: "#aa8e50", S: "#d8be7c", L: "#f6e4b2" },
  obsidian: { J: "#100e18", j: "#201e30", h: "#36344e", H: "#565476", Y: "#8282a8", z: "#3a384a", s: "#5a586e", S: "#84829a", L: "#b4b2c8" },
  jade: { J: "#102626", j: "#1c4846", h: "#2c746c", H: "#4ca494", Y: "#84d2be", z: "#4a6c64", s: "#769c92", S: "#a8ccc0", L: "#d6eee4" },
}
const BONES = {
  ivory: { z: "#5e5448", s: "#948876", S: "#ccc0aa", L: "#f2ead8", J: "#2e2824", j: "#4a423a", h: "#746a5e", H: "#a69c8c", Y: "#dcd2be" },
  aged: { z: "#4e3e2c", s: "#7e684c", S: "#b29a76", L: "#dcd0b2", J: "#261e16", j: "#403224", h: "#66523a", H: "#967e5e", Y: "#c8b28e" },
  ashen: { z: "#3c3c44", s: "#646470", S: "#9496a2", L: "#c6c8d2", J: "#1c1c22", j: "#30303a", h: "#50505e", H: "#7c7e8c", Y: "#aeb0bc" },
  obsidian: { z: "#221e2c", s: "#3c364c", S: "#625a78", L: "#948cb0", J: "#100e16", j: "#1e1a28", h: "#342e44", H: "#544c6a", Y: "#82789c" },
}
// Post-mythic automaton chassis finishes: JjhHY = antique metal frame, joints & trim; zsSL = ceramic/porcelain armor plates or contrasting burnished faceplate
const CHASSIS = {
  ...Object.fromEntries(Object.entries(METALS).map(([k, v]) => [k, { J: v[0], j: v[1], h: v[2], H: v[3], Y: v[4], z: v[1], s: v[2], S: v[3], L: v[4] }])),
  bronze: { J: "#24160b", j: "#442a16", h: "#724a26", H: "#a4743e", Y: "#d4aa66", z: "#684828", s: "#9c7444", S: "#d0a464", L: "#f2d492" },
  brass: { J: "#19191c", j: "#3e362c", h: "#746244", H: "#b69c6a", Y: "#f2e6c4", z: "#7c7870", s: "#b0aba0", S: "#dcd8cc", L: "#f7f5ee" },
  gilt: { J: "#1c1206", j: "#583a12", h: "#966822", H: "#cfa042", Y: "#f2d478", z: "#847a6c", s: "#b6ac9c", S: "#ded6c6", L: "#f6f0e4" },
  porcelain: { J: "#1e1612", j: "#3a2b20", h: "#664c34", H: "#9c7a4c", Y: "#cca86c", z: "#7e7466", s: "#b4aa98", S: "#e0d8c6", L: "#f5f0e4" },
  patina: { J: "#142624", j: "#264844", h: "#407268", H: "#6ba092", Y: "#9fd0c0", z: "#584220", s: "#8a6834", S: "#bc9652", L: "#e4c67c" },
}
// ---- modular fantasy ears & horns (modeled in the head's frame, baked with views())
const HORN_PAINT = pure({ H: KEYS.horns }, (q) => (Math.floor((Math.hypot(q[0], q[1], q[2]) * 1.4)) % 2 ? H.slice(0, 3) : H))
const POINTED_EAR = sdf.union(...[-1, 1].map((s) => sdf.union(
  sdf.capsule([s * 3.8, -0.25, -0.25], [s * 6.0, -1.8, 1.15], 1.24, 0.86),
  sdf.capsule([s * 6.0, -1.8, 1.15], [s * 8.0, -3.5, 3.05], 0.84, 0.35), { smooth: 0.45 })
  .paint(pure({}, (q, n) => (n[1] > 0.46 && Math.abs(q[0]) < 6.8 ? "zs" : "zsSL"))).part(`ear${s}`)))
const EARS = {
  pointed: { slot: "ears", is: "sculpted pointed elf/fey ears sweeping out, back and upward past the hair from the temples", reach: 10.5, fits: { head: ["human"] }, materials: { skin: "zsSL" },
    field: POINTED_EAR },
  cat: { slot: "ears", is: "sculpted 3D cupped triangular feline ears perched on the crown corners with outward yaw, pinched base and warm inner pinna", crown: true, reach: 10.6, fits: { head: ["human"] }, materials: HAIR,
    // symmetric 3D pinch groove at the outer ear-to-head junction trims asymmetric hair locks so every hairstyle pinches cleanly in S/N
    hairCut: sdf.union(...[-1, 1].map((s) => sdf.capsule([s * 5.4, 1.2, 3.85], [s * 5.4, -2.0, 3.85], 1.0))),
    // pure 3D feline ear shell: slim cupped triangular shell centered on the crown with high-centered ellipsoid base pinch,
    // shallow inward-centered pinna hollow (L tip + warm S hollow) framed by a 1px outer fur border, and soft root shading
    field: sdf.union(...[-1, 1].map((s) => {
      const outer = sdf.cone(2.84, 4.72, 0.14).at(0, 0, 0.55).intersect(sdf.ellipsoid([2.94, 1.3, 5.3]).at(0, -0.08, 3.95))
      const cx0 = s * -0.34, cx1 = s * -0.5
      const cup = sdf.capsule([cx0, 2.12, 1.14], [cx1, 1.08, 3.65], 2.02, 0.5)
      return outer.subtract(cup).paint(pure({ s, cx0, cx1 }, (q) => {
        const dx = cx1 - cx0, dy = -1.04, dz = 2.51, l2 = dx * dx + dy * dy + dz * dz
        const t = Math.max(0, Math.min(1, ((q[0] - cx0) * dx + (q[1] - 2.12) * dy + (q[2] - 1.14) * dz) / l2))
        const qx = q[0] - (cx0 + dx * t), effX = s * qx < 0 ? qx * (0.8 + 0.2 * t) : qx
        const dc = Math.hypot(effX, q[1] - (2.12 + dy * t), q[2] - (1.14 + dz * t)) - (2.02 - 1.52 * t)
        if (dc < 0.24 && q[1] > 0.02 && q[2] > 1.12 && q[2] < 4.02) return q[2] > 3.45 ? "L" : "S"
        if (q[2] < 1.85 && s * q[0] > 1.35) return "Jjh"
        if (q[2] < 1.32 && q[1] > -0.25) return "JjhH"
        return "JjhHY"
      })).rotate(2, "x").rotate(s * -30, "z").rotate(s * 11, "y").at(s * 2.76, -0.02, 4.82)
    })) },
  rabbit: { slot: "ears", is: "tall sculpted leaf-shaped rabbit ears rising high from the crown in a V-splay with warm inner hollows", crown: true, reach: 13.0, fits: { head: ["human"] }, materials: HAIR,
    field: sdf.union(...[-1, 1].map((s) => {
      const blade = sdf.union(
        sdf.capsule([0, 0, 0], [0, -0.1, 2.0], 0.95, 1.32),
        sdf.ellipsoid([1.64, 0.95, 3.68]).at(0, -0.22, 4.35), { smooth: 0.65 }
      ).subtract(sdf.ellipsoid([1.04, 0.9, 2.72]).at(0, 0.74, 4.15))
      return blade.paint(pure({}, (q, n) => (n[1] > 0.28 && q[1] > -0.28 && q[2] > 0.95 && q[2] < 6.45 && Math.abs(q[0]) < 1.18 ? (q[2] < 2.1 ? "zsS" : "sSL") : "JjhHY")))
        .rotate(-13, "x").rotate(s * 16, "y").at(s * 1.95, -0.45, 4.65).part("ears")
    })) },
  goblin: { slot: "ears", is: "sculpted pointed goblin ears sweeping out, back and upward past the hair from the temples", reach: 10.5, fits: { head: ["human"] }, materials: { skin: "zsSL" },
    field: POINTED_EAR },
}
const HORNS = {
  curved: { slot: "horns", is: "swept-back curved demon/tiefling horns rising from the brow temples", reach: 10.5, colors: { horns: "obsidian" }, fits: { head: ["human", "wolf", "rabbit", "reptile", "skull", "bull"] }, materials: { horns: KEYS.horns },
    field: sdf.union(...[-1, 1].map((s) => sdf.union(
      sdf.capsule([s * 2.4, 2.3, 3.5], [s * 4.0, 0.4, 6.2], 1.15, 0.82),
      sdf.capsule([s * 4.0, 0.4, 6.2], [s * 3.5, -3.1, 8.5], 0.82, 0.25), { smooth: 0.5 }).paint(HORN_PAINT).part(`horn${s}`))),
    // on reptile/bull heads: anchored cleanly to the beast brow/rear crown
    byHead: {
      reptile: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 2.3, -1.4, 3.3], [s * 3.8, -3.6, 5.7], 1.1, 0.78),
        sdf.capsule([s * 3.8, -3.6, 5.7], [s * 3.4, -6.5, 7.6], 0.78, 0.25), { smooth: 0.5 }).paint(HORN_PAINT).part(`horn${s}`))),
      bull: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 3.7, 0.8, 4.1], [s * 6.5, -1.4, 7.6], 1.75, 1.15),
        sdf.capsule([s * 6.5, -1.4, 7.6], [s * 5.6, -5.2, 10.6], 1.12, 0.34), { smooth: 0.55 }).paint(HORN_PAINT).part(`horn${s}`))),
    } },
  ram: { slot: "horns", is: "coiled spiral ram horns curling around the temples", reach: 8.5, colors: { horns: "bone" }, fits: { head: ["human", "wolf", "rabbit", "reptile", "skull", "bull"] }, materials: { horns: KEYS.horns },
    field: sdf.union(...[-1, 1].map((s) => sdf.union(
      sdf.capsule([s * 2.6, 1.4, 3.2], [s * 5.4, -0.5, 3.5], 1.2, 1.0),
      sdf.capsule([s * 5.4, -0.5, 3.5], [s * 5.9, -2.0, 0.2], 1.0, 0.8),
      sdf.capsule([s * 5.9, -2.0, 0.2], [s * 4.8, 0.9, -1.4], 0.78, 0.32), { smooth: 0.5 }).paint(HORN_PAINT).part(`horn${s}`))),
    byHead: {
      reptile: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 2.5, -1.2, 3.0], [s * 5.2, -3.1, 3.2], 1.15, 0.95),
        sdf.capsule([s * 5.2, -3.1, 3.2], [s * 5.6, -4.4, 0.0], 0.95, 0.75),
        sdf.capsule([s * 5.6, -4.4, 0.0], [s * 4.5, -1.8, -1.4], 0.72, 0.32), { smooth: 0.5 }).paint(HORN_PAINT).part(`horn${s}`))),
      bull: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 3.7, 0.7, 3.9], [s * 7.4, -1.5, 4.3], 1.65, 1.3),
        sdf.capsule([s * 7.4, -1.5, 4.3], [s * 7.9, -3.1, 0.0], 1.3, 1.0),
        sdf.capsule([s * 7.9, -3.1, 0.0], [s * 6.4, 0.5, -2.0], 0.98, 0.38), { smooth: 0.55 }).paint(HORN_PAINT).part(`horn${s}`))),
    } },
  bull: { slot: "horns", is: "sturdy wide-swept upward-curving bull/minotaur horns", reach: 15.5, colors: { horns: "ivory" }, fits: { head: ["human", "wolf", "rabbit", "reptile", "skull", "bull"] }, materials: { horns: KEYS.horns },
    field: sdf.union(...[-1, 1].map((s) => sdf.union(
      sdf.capsule([s * 3.0, 1.0, 3.2], [s * 6.5, 1.3, 3.8], 1.35, 0.92),
      sdf.capsule([s * 6.5, 1.3, 3.8], [s * 7.5, 2.4, 7.5], 0.9, 0.25), { smooth: 0.5 }).paint(HORN_PAINT).part(`horn${s}`))),
    byHead: {
      reptile: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 2.8, -1.4, 3.0], [s * 6.2, -1.8, 3.8], 1.25, 0.88),
        sdf.capsule([s * 6.2, -1.8, 3.8], [s * 7.0, -1.2, 7.3], 0.86, 0.25), { smooth: 0.5 }).paint(HORN_PAINT).part(`horn${s}`))),
      bull: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 3.8, 0.8, 4.0], [s * 8.4, 2.0, 4.9], 1.9, 1.25),
        sdf.capsule([s * 8.4, 2.0, 4.9], [s * 9.3, 4.3, 9.6], 1.22, 0.35), { smooth: 0.6 }).paint(HORN_PAINT).part(`horn${s}`))),
    } },
  antlers: { slot: "horns", is: "branching stag/jackalope antlers rising from the crown", reach: 12.5, colors: { horns: "bone" }, fits: { head: ["human", "wolf", "rabbit", "reptile", "skull", "bull"] }, materials: { horns: KEYS.horns },
    field: sdf.union(...[-1, 1].map((s) => sdf.union(
      sdf.capsule([s * 1.7, 0.6, 4.3], [s * 4.1, 0.0, 8.3], 0.75, 0.52),
      sdf.capsule([s * 4.1, 0.0, 8.3], [s * 5.3, -0.3, 11.2], 0.5, 0.2),
      sdf.capsule([s * 3.0, 0.3, 6.4], [s * 2.4, 2.6, 8.7], 0.45, 0.18),
      sdf.capsule([s * 4.4, -0.1, 8.9], [s * 6.4, 1.2, 10.6], 0.42, 0.18), { smooth: 0.35 }).paint(HORN_PAINT).part(`horn${s}`))),
    // on rabbit heads: smaller, forward-swept jackalope antlers rooted high on the brow; on reptile heads: swept back from rear crown
    byHead: {
      rabbit: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 1.5, 1.5, 4.35], [s * 2.9, 2.5, 6.7], 0.54, 0.38),
        sdf.capsule([s * 2.9, 2.5, 6.7], [s * 3.9, 2.9, 8.4], 0.36, 0.16),
        sdf.capsule([s * 2.3, 2.1, 5.7], [s * 2.0, 3.9, 7.1], 0.3, 0.14),
        sdf.capsule([s * 3.2, 2.6, 7.3], [s * 4.6, 2.3, 8.1], 0.28, 0.14), { smooth: 0.25 }).paint(HORN_PAINT).part(`horn${s}`))),
      reptile: sdf.union(...[-1, 1].map((s) => sdf.union(
        sdf.capsule([s * 1.8, -1.6, 3.8], [s * 4.0, -3.2, 7.6], 0.72, 0.48),
        sdf.capsule([s * 4.0, -3.2, 7.6], [s * 5.0, -4.0, 10.4], 0.46, 0.2),
        sdf.capsule([s * 2.9, -2.4, 5.8], [s * 2.5, -0.4, 8.0], 0.42, 0.18),
        sdf.capsule([s * 4.3, -3.4, 8.3], [s * 6.2, -2.2, 9.9], 0.38, 0.18), { smooth: 0.35 }).paint(HORN_PAINT).part(`horn${s}`))),
    } },
  antennae: { slot: "horns", is: "twin curved feathered moth antennae arching gracefully upward and outward from the brow or hood crown", withHood: true, reach: 12.8, colors: { horns: "ivory" }, fits: { head: ["automaton", "auto_veteran", "auto_botanical", "auto_beak", "auto_avian", "auto_dome", "auto_boiler", "auto_mask", "auto_triface", "human"] }, materials: { horns: KEYS.horns },
    field: sdf.union(...[-1, 1].map((s) => sdf.union(
      sdf.capsule([s * 0.65, 0.25, 4.95], [s * 2.9, -0.45, 8.4], 0.52, 0.86),
      sdf.capsule([s * 2.9, -0.45, 8.4], [s * 6.2, -1.9, 10.6], 0.82, 0.24),
      { smooth: 0.45 }
    ).paint(pure({ H: KEYS.horns }, (q) => (Math.floor(q[2] * 1.55) % 2 ? H.slice(1) : H.slice(0, 3)))).part(`horn${s}`))) },
}
for (const [k, P] of Object.entries(EARS)) P.key = k
for (const [k, P] of Object.entries(HORNS)) P.key = k
const FURS = {
  grey: { J: "#1a1820", j: "#2e2c36", h: "#4a4750", H: "#6e6a6c", Y: "#97918a", z: "#6e665e", s: "#9a9082", S: "#c8bea9", L: "#e8e0cc" },
  // lifted black fur sheen & muzzle mask so facial features read crisply at 34px while staying obsidian-black
  black: { J: "#100e16", j: "#201e2a", h: "#343242", H: "#54566e", Y: "#7e829c", z: "#46424e", s: "#6a6472", S: "#928c98", L: "#b8b2bc" },
  red: { J: "#22120f", j: "#3e2018", h: "#64341f", H: "#8c5430", Y: "#b07c4c", z: "#7e6450", s: "#ac927a", S: "#d4c0a2", L: "#efe2c8" },
  cream: { J: "#3a2e26", j: "#645244", h: "#967e68", H: "#c4ae94", Y: "#e4d4be", z: "#8e7e72", s: "#bcaca0", S: "#e0d4ca", L: "#f6efe8" },
  white: { J: "#424452", j: "#6e7284", h: "#a2a6b6", H: "#d4d8e4", Y: "#f4f6fc", z: "#8c7278", s: "#be9ea4", S: "#e6cad0", L: "#fae8ec" },
  brown: { J: "#24160e", j: "#462c1c", h: "#744c30", H: "#a4744e", Y: "#cca27a", z: "#7a6250", s: "#aa907a", S: "#d4bea8", L: "#f0e2d2" },
  // ursine coats: deep chocolate grizzly with warm honey-cream muzzle, snow-cream polar bear (no pink cast), and giant panda (charcoal limbs/ears/patches + snow-white face)
  grizzly: { J: "#1a110c", j: "#342217", h: "#543927", H: "#7a583d", Y: "#a27d5c", z: "#786048", s: "#a68b6b", S: "#d2ba96", L: "#eee0c4" },
  polar: { J: "#464246", j: "#726e6e", h: "#a29d96", H: "#d0cac0", Y: "#f4efe6", z: "#7e766e", s: "#aea69a", S: "#dad2c6", L: "#f7f3ea" },
  panda: { J: "#121016", j: "#22202a", h: "#363442", H: "#565466", Y: "#7c7a8e", z: "#7c7872", s: "#b0aca4", S: "#dad6cc", L: "#f6f4ec" },
}
const tableNameOf = (table) => (table === RAMPS ? "RAMPS" : table === HAT_RAMPS ? "HAT_RAMPS" : table === METALS ? "METALS" : table === FITS ? "FITS" : table === WOODS ? "WOODS" : table === GEMS ? "GEMS" : table === ARMORS ? "ARMORS" : table === SKINS ? "SKINS" : table === EYES ? "EYES" : table === HORN_RAMPS ? "HORN_RAMPS" : table === WING_RAMPS ? "WING_RAMPS" : "")
const tones = (c, table, what) => (Array.isArray(c) ? c : table[c] ?? (() => { const tn = tableNameOf(table); throw new Error(`kit: no ${what} color '${c}'${tn ? ` in ${tn}` : ""} (${Object.keys(table).join(", ")})`) })())
const swapOf = (colors = {}, worn, hat) => {
  const swap = {}, put = (keys, c) => [...keys].forEach((k, i) => (swap[k] = c[Math.max(0, c.length - keys.length + i)]))
  for (const P of worn) for (const [s, c] of Object.entries(P.colors ?? {})) put(KEYS[s], tones(colors[s] ?? c, TABLES[s] ?? RAMPS, s))
  if (hat && colors.hat !== undefined) put(hat, tones(colors.hat, RAMPS, "hat"))
  if (colors.fur !== undefined) Object.assign(swap, FURS[colors.fur] ?? (() => { throw new Error(`kit: no fur '${colors.fur}' (${Object.keys(FURS).join(", ")})`) })())
  if (colors.scales !== undefined) Object.assign(swap, SCALES[colors.scales] ?? (() => { throw new Error(`kit: no scales '${colors.scales}' (${Object.keys(SCALES).join(", ")})`) })())
  if (colors.bones !== undefined) Object.assign(swap, BONES[colors.bones] ?? (() => { throw new Error(`kit: no bones '${colors.bones}' (${Object.keys(BONES).join(", ")})`) })())
  if (colors.chassis !== undefined) Object.assign(swap, CHASSIS[colors.chassis] ?? (() => { throw new Error(`kit: no chassis '${colors.chassis}' (${Object.keys(CHASSIS).join(", ")})`) })())
  if (colors.visor !== undefined) put(KEYS.visor, tones(colors.visor, GEMS, "visor"))
  if (colors.skin !== undefined) {
    put("zsSL", tones(colors.skin, SKINS, "skin"))
    // soften eye sclera on darker & saturated skin tones so eyes look natural instead of stark white
    if (["brown", "crimson", "violet", "azure"].includes(colors.skin)) swap.G = "#ded5c0"
    else if (["deep", "dusk"].includes(colors.skin)) swap.G = "#ccc2ae"
  }
  if (colors.hair !== undefined) {
    const h = Array.isArray(colors.hair) ? Object.fromEntries([..."JjhHY"].map((k, i) => [k, colors.hair[i]])) : HAIRS[colors.hair]
    if (!h) throw new Error(`kit: no hair color '${colors.hair}' (${Object.keys(HAIRS).join(", ")})`)
    Object.assign(swap, h)
  }
  // (the eyes: the iris's two tones, the beast's bright one, and optional skull glow)
  if (colors.eyes !== undefined) { const e = tones(colors.eyes, EYES, "eye"); Object.assign(swap, { E: e[0], e: e[1], q: e[2] }) }
  return swap
}

// ---------------------------------------------------------------- the beast: a wolf's head and a tail
// The wolf's head modeled on the skull's way (the head's frame: x its right, y ahead, z up, px), from what carries "wolf"
// at 11 px: a wedge, not the human ball with ears. The cranium low and long; the ruff behind the cheeks wider than the
// crown and lower, so the head widens under the eyes into the neck's mane; the muzzle as long as the skull behind the
// stop, its bridge sloping on from the brow to a square nose, so it stands out to one side in a diagonal and its tip
// still shows past the cheek turned away; two short ears, as wide at the base as they are tall, set wide on the crown's
// corners and tilted out (long ones upright on a round head read as a rabbit from behind). The fur in the hair's ramp,
// the mask (the muzzle's sides and underside, the cheeks, the throat) in the skin's (the wolf's skin a pale fur), the nose
// dark. Three candidates were baked as silhouettes first; this one (the muzzle as long as the skull, the ruff wide, the
// ears as wide as tall) read as a wolf from every diagonal. Baked per view and its face painted over by hand (WOLF_FACE).
// an ear: sharp pointed lupine triangle (shared "ears" part so near/far ears never pinch into a bobble in W profile)
const wolfEar = (s) => sdf.cone(2.25, 4.75, 0.4).intersect(sdf.box([5.4, 1.85, 11.4])).rotate(-11, "x").rotate(s * 14, "y").at(s * 2.35, -1.7, 3.3)
  .paint((q, n) => (n[1] > 0.38 ? "zs" : "jhH")).part("ears")
const WOLF = sdf.union(
  // sculpted lupine cranium + heavy flared shaggy cheek ruff tufts sweeping out and back
  sdf.union(sdf.ellipsoid([3.85, 4.15, 4.0]).at(0, -1.2, 1.0), sdf.ellipsoid([5.25, 3.0, 3.1]).at(0, -2.1, -1.45),
    ...[-1, 1].map((s) => sdf.capsule([s * 3.7, -1.4, -1.3], [s * 5.4, -3.5, -3.0], 1.45, 0.55)),
    ...[-1, 1].map((s) => sdf.capsule([s * 3.3, -1.8, 0.2], [s * 4.9, -3.6, -0.7], 1.25, 0.45)), { smooth: 1.15 })
    .noise({ amp: 0.25, scale: 1.1, seed: 21 }).paint((q) => (q[2] < -0.95 && q[1] > 0.2 ? "zsSL" : "jhHY")),
  // deeper, stronger, square-ended wolf muzzle & solid lower jaw (true lupine snout, not pointy fox)
  sdf.capsule([0, 0.9, 0.65], [0, 5.95, -0.45], 2.65, 1.6).union(sdf.ellipsoid([1.85, 2.55, 1.2]).at(0, 3.0, -1.65), { smooth: 0.6 })
    .paint((q) => (q[1] > 5.8 && q[2] > -1.35 ? "kJj" : q[2] < -0.15 ? "zsSL" : "jhHY")).part("muzzle"),
  ...[-1, 1].map(wolfEar))
// Wolf face retouch: fierce dark-browed slanted amber eyes (crisp in S, SW/SE, W, NW), clean black nose, lupine mask & sharp pointed ears
const WOLF_RUNS = {
  s: { "-6": [[-3, "s"], [3, "s"]], "-5": [[-3, "S"], [3, "S"]], "-2": [[-4, "JJ"], [-1, "hjh"], [3, "JJ"]], "-1": [[-3, "qk"], [2, "kq"]], 0: [[-4, "Sh"], [3, "hS"]], 1: [[-5, "SSs"], [-1, "H"], [1, "H"], [3, "sSS"]], 2: [[-5, "sSsSkkksSS"]], 3: [[-4, "sSszkzsSs"]], 4: [[0, "z"], [3, "kk"]] },
  sw: { "-5": [[2, "JS"]], "-4": [[2, "JS"]], "-3": [[-2, "hH"], [2, "HJ"]], "-2": [[-3, "JJ"], [-1, "HL"], [0, "JJ"], [3, "J"]], "-1": [[-3, "q"], [-2, "hH"], [-1, "k"], [0, "qS"], [4, "H"]], 0: [[-4, "hHHSSS"], [3, "Y"]], 1: [[-5, "kHSLLS"], [3, "h"]], 2: [[-6, "kSLL"], [0, "S"], [2, "HhY"]], 3: [[-5, "zzzs"], [0, "z"], [2, "Sh"], [5, "hh"]], 4: [[1, "ssss"]] },
  w: { "-2": [[-3, "hJJH"], [3, "j"]], "-1": [[-3, "kq"]], 0: [[-7, "k"], [-3, "SS"]], 1: [[-7, "kL"], [-2, "SS"]], 2: [[-6, "zzzssz"], [2, "h"]], 3: [[0, "SS"], [3, "h"]], 4: [[0, "sS"], [4, "h"]] },
  nw: { "-2": [[-5, "Y"], [-3, "J"]], "-1": [[-5, "Jkq"]], 0: [[-4, "zShh"]], 1: [[-4, "Ss"], [1, "h"]], 2: [[2, "h"], [5, "h"]], 3: [[-3, "S"], [0, "hh"]], 4: [[-1, "hh"]] },
  n: { 1: [[0, "h"]], 2: [[-5, "Y"], [-1, "hhh"], [5, "Y"]], 3: [[-4, "Y"], [-2, "hhhhh"], [4, "Y"]], 4: [[-2, "h"], [0, "hhh"]] },
}
// (as views() takes them: a grid a view and its anchor)
const gridOf = (runs) => {
  const at = Object.entries(runs).flatMap(([y, rs]) => rs.flatMap(([x, ks]) => [...ks].map((k, i) => [x + i, +y, k]))), x0 = Math.min(...at.map((q) => q[0])), y0 = Math.min(...at.map((q) => q[1]))
  const w = Math.max(...at.map((q) => q[0])) - x0 + 1, h = Math.max(...at.map((q) => q[1])) - y0 + 1, g = Array.from({ length: h }, () => Array(w).fill("."))
  for (const [x, y, k] of at) g[y - y0][x - x0] = k
  return { grid: g.map((r) => r.join("")).join("\n"), anchor: [-x0, -y0] }
}
const WOLF_FACE = Object.fromEntries(Object.entries(WOLF_RUNS).map(([v, r]) => [v, gridOf(r)]))
pal({ q: "#e0a038" })   // the wolf's eye, amber
// wolf combat expressions (over WOLF_RUNS)
const WOLF_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-4, "J"], [-3, "J"], [3, "J"], [4, "J"]], 3: [[-2, "L"], [2, "L"]] }, sw: { "-2": [[-1, "J"], [0, "J"]], 3: [[-4, "L"], [-2, "L"]] }, w: { "-2": [[-3, "J"], [-2, "J"]], 2: [[-6, "L"], [-4, "L"]] } },
  wince: { s: { "-1": [[-3, "JJ"], [2, "JJ"]], 3: [[-2, "z"], [2, "z"]] }, sw: { "-1": [[-1, "JJ"]], 3: [[-4, "z"]] }, w: { "-1": [[-3, "JJ"]] } },
  dead: { s: { "-1": [[-3, "kk"], [2, "kk"]] }, sw: { "-1": [[-1, "kk"]] }, w: { "-1": [[-3, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.wolf = { slot: "head", is: "a wolf's head: a wedge, the muzzle as long as the skull, short wide-set ears, the ruff wider than the crown (a draft, its face painted by hand)", skull: WOLF,
  face: Object.fromEntries(Object.entries(WOLF_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(WOLF_FACE).map(([v, f]) => [v, f.anchor])),
  // (its throat's pale fur as wide as the body under it: the line under it the ink's, a brown one there left the outline open)
  views: { jaw: ["k", "zsSL"] }, expr: WOLF_EXPR, closes: true, reach: 10.5, fur: "grey", skin: "jhH", materials: { fur: "JjhHY zsSL" } }
// ---- additional modular fantasy heads: reptile (lizardfolk/dragonborn), frog, skull (undead), rabbit (hare/jackalope), automaton (construct)
const REPTILE = sdf.union(
  sdf.ellipsoid([3.9, 4.3, 3.8]).at(0, -1.0, 0.7).union(
    sdf.capsule([0, 0.8, 0.2], [0, 6.2, -0.8], 2.55, 1.55),
    sdf.ellipsoid([2.1, 2.5, 1.1]).at(0, 2.8, -1.9), { smooth: 0.7 }
  ).paint(pure({}, (q) => (q[2] < -1.1 ? "zsSL" : q[2] < -0.2 && q[1] > 0.5 ? "JjhH" : "jhHY"))),
  // three bold dorsal crest spines (tip radius >= 0.46 so every view renders them cleanly) + high swept temple spines
  sdf.capsule([0, -0.3, 3.6], [0, -1.5, 6.9], 1.15, 0.48).mat("zsSL").part("crest0"),
  sdf.capsule([0, -2.5, 2.9], [0, -4.6, 5.5], 1.08, 0.48).mat("zsSL").part("crest1"),
  sdf.capsule([0, -4.1, 0.8], [0, -6.7, 2.4], 1.0, 0.46).mat("zsSL").part("crest2"),
  ...[-1, 1].map((s) => sdf.capsule([s * 2.7, -2.5, 2.4], [s * 4.4, -5.0, 3.9], 0.9, 0.44).mat("zsSL").part(`spine${s}`))
)
const REPTILE_RUNS = {
  s: { "-2": [[-4, "J"], [-3, "q"], [3, "q"], [4, "J"]], "-1": [[-4, "q"], [-3, "k"], [3, "k"], [4, "q"]], 1: [[-1, "J"], [1, "J"]], 2: [[-3, "zzzzzzz"]], 3: [[-2, "sSSs"]] },
  sw: { "-2": [[-4, "J"], [-3, "HH"], [0, "Jq"]], "-1": [[-4, "q"], [-3, "hH"], [-1, "J"], [0, "kq"], [2, "H"]], 0: [[-5, "J"], [-3, "H"]], 2: [[-5, "zzzzz"]], 3: [[-4, "sSSs"]] },
  w: { "-2": [[-2, "Jq"]], "-1": [[-2, "kq"]], 0: [[-6, "J"]], 2: [[-6, "zzzzzz"]], 3: [[-5, "sSSs"]] },
  nw: { "-2": [[-4, "J"]], "-1": [[-4, "q"]] },
  n: { "-3": [[0, "L"]], "-1": [[0, "S"]], 1: [[0, "S"]] },
}
const REPTILE_FACE = Object.fromEntries(Object.entries(REPTILE_RUNS).map(([v, r]) => [v, gridOf(r)]))
const REPTILE_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-4, "JJ"], [3, "JJ"]], 2: [[-2, "LzLzL"]] }, sw: { "-2": [[-4, "J"], [0, "JJ"]], 2: [[-5, "zLzLz"]] }, w: { "-2": [[-2, "JJ"]], 2: [[-6, "zLzLz"]] } },
  wince: { s: { "-2": [[-4, "JJ"], [3, "JJ"]], "-1": [[-4, "kk"], [3, "kk"]] }, sw: { "-2": [[-4, "J"], [0, "JJ"]], "-1": [[-4, "k"], [0, "kk"]] }, w: { "-2": [[-2, "JJ"]], "-1": [[-2, "kk"]] } },
  dead: { s: { "-2": [[-4, "JJ"], [3, "JJ"]], "-1": [[-4, "kk"], [3, "kk"]] }, sw: { "-2": [[-4, "J"], [0, "JJ"]], "-1": [[-4, "k"], [0, "kk"]] }, w: { "-2": [[-2, "JJ"]], "-1": [[-2, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.reptile = { slot: "head", is: "a reptilian head: elongated snout, bold dorsal crest and temple spines, high-contrast reptilian eyes and pale throat", skull: REPTILE,
  face: Object.fromEntries(Object.entries(REPTILE_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(REPTILE_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: REPTILE_EXPR, closes: true, reach: 10.5, scales: "emerald", skin: "jhH", materials: { scales: "JjhHY zsSL", eyes: "q" } }

const FROG = sdf.union(
  sdf.union(
    sdf.ellipsoid([4.5, 4.0, 3.2]).at(0, -1.0, 0.1),
    sdf.ellipsoid([4.6, 4.3, 2.0]).at(0, 2.45, -0.25),
    sdf.ellipsoid([3.85, 3.45, 1.8]).at(0, 1.65, -2.05),
    // tall twin amphibian eye domes perched high on the crown with a clear V-valley between them
    ...[-1, 1].map((s) => sdf.ellipsoid([1.95, 2.05, 2.4]).at(s * 2.75, 0.85, 2.95)),
    { smooth: 0.35 }
  ).paint(pure({}, (q) => (q[2] < -1.15 && q[1] > -1.0 ? "zsSL" : "jhHY"))),
  // protruding 3D eyeballs nestled into the forward-outer faces of the twin domes
  ...[-1, 1].map((s) => sdf.sphere(1.38).at(s * 2.8, 1.9, 2.9).paint(pure({}, (q) => (q[2] > 3.75 ? "jhHY" : "q"))).part(`eye${s}`))
)
const FROG_RUNS = {
  s: { "-4": [[-4, "Hq"], [3, "qH"]], "-3": [[-4, "qk"], [-2, "H"], [2, "H"], [3, "kq"]], "-2": [[-3, "HHHYHHH"]], "-1": [[-3, "HHHHHHH"]], 0: [[-4, "HHHHHHHHH"]], 1: [[-4, "zzzzzzzzz"]], 2: [[-3, "sSSSSSs"]], 3: [[-2, "sLLLs"]] },
  // SW/SE: BOTH pupils sit on the front-left side (kq) so both eyes look forward together; keep top-dome ink outline intact above both eyes
  sw: { "-5": [[-3, "H"]], "-4": [[-4, "kq"], [-2, "H"], [0, "kqH"]], "-3": [[-4, "q"], [-2, "HY"], [0, "kqH"]], "-2": [[-4, "HHYH"], [0, "HHH"]], "-1": [[-5, "HHHYHHH"]], 0: [[-5, "HHHHHHH"]], 1: [[-5, "zzzzzz"]], 2: [[-4, "sSSSSs"]], 3: [[-3, "sLLs"]] },
  w: { "-5": [[-1, "HH"]], "-4": [[-2, "kqH"]], "-3": [[-2, "kqH"]], "-2": [[-3, "HHHH"]], "-1": [[-5, "HHYHH"]], 0: [[-6, "HHHHH"]], 1: [[-6, "zzzzzz"]], 2: [[-5, "sSSSS"]], 3: [[-4, "sLLs"]] },
  nw: { "-4": [[-4, "kq"]], "-3": [[-4, "q"]], "-1": [[0, "HY"]], 0: [[0, "HH"]] },
  n: { "-5": [[-3, "HY"], [2, "YH"]], "-2": [[-1, "HYH"]], "-1": [[-1, "YYY"]], 0: [[-1, "HYH"]], 1: [[-1, "HHH"]] },
}
const FROG_FACE = Object.fromEntries(Object.entries(FROG_RUNS).map(([v, r]) => [v, gridOf(r)]))
const FROG_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-4": [[-4, "JJJ"], [2, "JJJ"]], 1: [[-4, "kkkkkkkkk"]] }, sw: { "-4": [[-4, "JJ"], [0, "JJJ"]] }, w: { "-4": [[-3, "JJJ"]] } },
  wince: { s: { "-3": [[-4, "kkk"], [2, "kkk"]] }, sw: { "-4": [[-4, "kk"]], "-3": [[0, "kkk"]] }, w: { "-3": [[-3, "kkk"]] } },
  dead: { s: { "-3": [[-4, "kkk"], [2, "kkk"]] }, sw: { "-4": [[-4, "kk"]], "-3": [[0, "kkk"]] }, w: { "-3": [[-3, "kkk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.frog = { slot: "head", is: "an amphibian frog head: tall twin perched eye domes with a deep center valley, projecting rounded snout, wide mouth and warm cream throat", skull: FROG,
  face: Object.fromEntries(Object.entries(FROG_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(FROG_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: FROG_EXPR, closes: true, reach: 9.5, scales: "frog", skin: "jhH", materials: { scales: "JjhHY zsSL", eyes: "q" } }

const SKULL_HEAD = sdf.union(
  // bulbous smooth cranium dome + flared zygomatic cheekbones + narrow pinched bony jaw (iconic skull silhouette)
  sdf.ellipsoid([4.65, 5.0, 4.7]).at(0, -0.35, 1.35),
  sdf.ellipsoid([4.45, 2.75, 1.55]).at(0, 1.45, -1.2),
  sdf.box([3.7, 3.6, 3.2], { round: 1.05 }).at(0, 1.85, -3.15), { smooth: 0.65 }
).subtract(
  // gentle side cheek hollows narrowing the lower jaw silhouette cleanly without carving vertical front grooves
  ...[-1, 1].map((s) => sdf.sphere(1.25).at(s * 3.85, 0.7, -2.9)),
  ...[-1, 1].map((s) => sdf.ellipsoid([1.45, 1.55, 1.35]).at(s * 2.05, 4.15, 0.15)),
  sdf.capsule([0, 4.55, -0.95], [0, 4.55, -2.05], 0.55)
).paint(pure({}, (q) => (q[1] > 2.6 && Math.abs(q[2] - 0.15) < 1.05 && Math.abs(Math.abs(q[0]) - 2.05) < 1.05 ? "k" : q[2] < -2.3 && Math.abs(q[0]) > 1.65 ? "zs" : "zsSL")))
// default skull: pure pitch-black hollow eye orbits, bright sculpted cheekbones & nasal bridge, dark nasal hollow, crisp grinning ivory teeth
const SKULL_RUNS = {
  s: { "-1": [[-3, "kk"], [0, "L"], [2, "kk"]], 0: [[-3, "kk"], [0, "S"], [2, "kk"]], 1: [[-3, "sLS"], [0, "k"], [1, "SLs"]], 2: [[-3, "sSLSLSs"]], 3: [[-2, "LkLkL"]], 4: [[-1, "sSs"]] },
  sw: { "-1": [[-4, "k"], [-3, "S"], [-2, "LS"], [0, "kk"]], 0: [[-4, "k"], [-3, "S"], [-2, "SL"], [0, "kk"]], 1: [[-4, "s"], [-3, "k"], [-2, "SL"], [0, "LSs"]], 2: [[-4, "SLSLS"]], 3: [[-4, "LkLk"]], 4: [[-3, "zSs"]] },
  w: { "-1": [[-3, "kk"]], 0: [[-3, "kk"]], 1: [[-4, "k"], [-3, "SLs"]], 2: [[-4, "SLSL"]], 3: [[-4, "LkLk"]], 4: [[-3, "zSs"]] },
  nw: { "-1": [[-4, "k"]], 0: [[-4, "k"]] },
  n: { 3: [[-1, "z"], [1, "z"]] },
}
const SKULL_GLOW_RUNS = {
  s: { ...SKULL_RUNS.s, 0: [[-3, "kq"], [0, "S"], [2, "qk"]] },
  sw: { ...SKULL_RUNS.sw, 0: [[-4, "q"], [-3, "S"], [-2, "SL"], [0, "qk"]] },
  w: { ...SKULL_RUNS.w, 0: [[-3, "qk"]] },
  nw: { "-1": [[-4, "k"]], 0: [[-4, "q"]] },
  n: SKULL_RUNS.n,
}
const SKULL_FACE = Object.fromEntries(Object.entries(SKULL_RUNS).map(([v, r]) => [v, gridOf(r)]))
const SKULL_GLOW_FACE = Object.fromEntries(Object.entries(SKULL_GLOW_RUNS).map(([v, r]) => [v, gridOf(r)]))
const SKULL_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { 0: [[-3, "kq"], [2, "qk"]], 3: [[-2, "LkLkL"]] }, sw: { 0: [[-4, "q"], [0, "qk"]] }, w: { 0: [[-3, "qk"]] } },
  wince: { s: { 0: [[-3, "kk"], [2, "kk"]] }, sw: { 0: [[-4, "k"], [0, "kk"]] }, w: { 0: [[-3, "kk"]] } },
  dead: { s: { 0: [[-3, "kk"], [2, "kk"]] }, sw: { 0: [[-4, "k"], [0, "kk"]] }, w: { 0: [[-3, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.skull = { slot: "head", is: "an undead skull: bulbous bone cranium, flared cheekbones, narrow pinched jaw, deep pitch-black hollow eye orbits, nasal cavity and grinning teeth", skull: SKULL_HEAD,
  face: Object.fromEntries(Object.entries(SKULL_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(SKULL_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: SKULL_EXPR, closes: true, reach: 7.5, bones: "ivory", skin: "zsS", materials: { bones: "zsSL JjhHY" } }

// anthropomorphic rabbit/hare head (tall V-splayed ears swept back, leaving front brow clear for compact jackalope antlers!)
const RABBIT_EAR = (s) => sdf.union(
  sdf.capsule([s * 1.9, -1.7, 3.8], [s * 3.1, -2.7, 8.0], 1.25, 1.18),
  sdf.capsule([s * 3.1, -2.7, 8.0], [s * 3.6, -3.5, 11.4], 1.1, 0.78),
  { smooth: 0.5 }
).paint(pure({}, (q, n) => (n[1] > 0.3 && q[2] > 4.6 ? "zsS" : "jhHY"))).part("ears")
const RABBIT = sdf.union(
  sdf.union(
    sdf.ellipsoid([3.95, 4.15, 4.0]).at(0, -0.55, 0.7),
    sdf.ellipsoid([4.65, 3.25, 2.65]).at(0, 0.45, -1.35),
    sdf.ellipsoid([2.25, 2.6, 1.75]).at(0, 3.55, -0.95),
    sdf.ellipsoid([1.55, 1.8, 1.05]).at(0, 2.9, -2.2),
    { smooth: 0.85 }
  ).paint(pure({}, (q) => (q[1] > 5.75 && Math.abs(q[0]) < 0.9 && q[2] > -1.3 && q[2] < -0.2 ? "kJj" : (q[2] < -0.7 && q[1] > 0.8) || (q[1] > 3.2 && q[2] < 0.3) ? "zsSL" : "jhHY"))),
  ...[-1, 1].map(RABBIT_EAR)
)
const RABBIT_RUNS = {
  s: { "-1": [[-3, "k"], [3, "k"]], 0: [[-3, "e"], [3, "e"]], 1: [[-1, "LJL"]], 2: [[-1, "zSz"]] },
  sw: { "-1": [[-2, "k"]], 0: [[-5, "L"], [-2, "e"]], 1: [[-5, "JSL"]], 2: [[-4, "zS"]] },
  w: { "-1": [[-3, "k"]], 0: [[-6, "S"], [-3, "e"]], 1: [[-6, "JSL"]], 2: [[-5, "zS"]] },
  nw: { "-1": [[-4, "k"]] },
  n: { 2: [[-2, "h"], [2, "h"]] },
}
const RABBIT_FACE = Object.fromEntries(Object.entries(RABBIT_RUNS).map(([v, r]) => [v, gridOf(r)]))
const RABBIT_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "J"], [3, "J"]], "-1": [[-3, "k"], [3, "k"]] }, sw: { "-2": [[-2, "J"]], "-1": [[-2, "k"]] }, w: { "-2": [[-3, "J"]], "-1": [[-3, "k"]] } },
  wince: { s: { "-1": [[-3, "H"], [3, "H"]], 0: [[-3, "k"], [3, "k"]] }, sw: { "-1": [[-2, "H"]], 0: [[-2, "k"]] }, w: { "-1": [[-3, "H"]], 0: [[-3, "k"]] } },
  dead: { s: { "-1": [[-3, "H"], [3, "H"]], 0: [[-3, "k"], [3, "k"]] }, sw: { "-1": [[-2, "H"]], 0: [[-2, "k"]] }, w: { "-1": [[-3, "H"]], 0: [[-3, "k"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.rabbit = { slot: "head", is: "a lagomorph rabbit/hare head: fluffy round cheeks, short soft muzzle with pale mask, high-contrast eyes, tall V-splayed ears compatible with horns (jackalope)", skull: RABBIT,
  face: Object.fromEntries(Object.entries(RABBIT_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(RABBIT_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: RABBIT_EXPR, closes: true, reach: 13.5, fur: "cream", skin: "jhH", materials: { fur: "JjhHY zsSL", eyes: "Ee" } }

// bovine bull/minotaur head: large heavy sloped brow, broad long square dark muzzle, shaggy jaw ruff, wide outward bovine ears (defaults to bull horns)
const bullEar = (s) => sdf.capsule([s * 4.5, -1.2, 1.9], [s * 8.4, -2.0, 0.9], 1.45, 0.65)
  .paint(pure({}, (q, n) => (n[1] > 0.35 ? "Jj" : "jhH"))).part(`ear${s}`)
const BULL = sdf.union(
  sdf.union(
    sdf.ellipsoid([5.4, 5.6, 5.1]).at(0, -1.3, 1.1),
    sdf.ellipsoid([5.6, 3.4, 2.5]).at(0, 1.8, 2.8),
    sdf.ellipsoid([6.2, 4.1, 4.0]).at(0, -2.2, -1.6),
    sdf.box([5.9, 6.6, 4.6], { round: 1.7 }).rotate(16, "x").at(0, 4.4, -1.45),
    { smooth: 0.9 }
  ).paint(pure({}, (q) => (q[1] > 6.5 && q[2] > -3.1 ? "kJj" : q[2] < -2.9 && q[1] > 0.6 ? "Jjh" : q[2] > 2.2 && Math.abs(q[0]) < 2.6 ? "hHY" : "jhHY"))),
  ...[-1, 1].map(bullEar)
)
const BULL_RUNS = {
  s: { "-2": [[-5, "JJJ"], [3, "JJJ"]], "-1": [[-5, "Jkq"], [3, "qkJ"]], 2: [[-3, "JJJJJJJ"]], 3: [[-3, "JkJJJkJ"]], 4: [[-2, "JzzzJ"]] },
  sw: { "-2": [[-5, "J"], [-3, "HHH"], [0, "JJJ"]], "-1": [[-5, "q"], [-3, "hHH"], [0, "kqJ"]], 2: [[-6, "JJJJ"]], 3: [[-6, "kJkJJ"]], 4: [[-5, "zzzz"]] },
  w: { "-2": [[-3, "JJJ"]], "-1": [[-3, "kqJ"]], 2: [[-7, "JJJ"]], 3: [[-7, "kJJJ"]], 4: [[-6, "zzzz"]] },
  nw: { "-2": [[-5, "J"]], "-1": [[-5, "q"]] },
  n: { "-1": [[0, "Y"]] },
}
const BULL_FACE = Object.fromEntries(Object.entries(BULL_RUNS).map(([v, r]) => [v, gridOf(r)]))
const BULL_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-5, "kkk"], [3, "kkk"]] }, sw: { "-2": [[-5, "k"], [0, "kkk"]] }, w: { "-2": [[-3, "kkk"]] } },
  wince: { s: { "-1": [[-5, "kkk"], [3, "kkk"]] }, sw: { "-1": [[-5, "k"], [0, "kkk"]] }, w: { "-1": [[-3, "kkk"]] } },
  dead: { s: { "-1": [[-5, "kkk"], [3, "kkk"]] }, sw: { "-1": [[-5, "k"], [0, "kkk"]] }, w: { "-1": [[-3, "kkk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.bull = { slot: "head", is: "a large bovine bull/minotaur head: heavy sloped brow, broad long dark muzzle, wide outward ears, fierce deep-set eyes and default bull horns", skull: BULL,
  face: Object.fromEntries(Object.entries(BULL_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(BULL_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "JjhHY"] }, expr: BULL_EXPR, closes: true, reach: 15.5, horns: "bull", fur: "brown", skin: "jhH", materials: { fur: "JjhHY zsSL", eyes: "q" } }

// fierce hulking werewolf head (~1.22x wolf scale, sized for large/muscular builds): wild shaggy cheek & crown ruff, heavy brow, broad snarling snout with fang glint, tall pointed ears
const wwEar = (s) => sdf.cone(2.55, 5.4, 0.44).intersect(sdf.box([6.2, 2.2, 13.0])).rotate(-12, "x").rotate(s * 14, "y").at(s * 2.85, -2.0, 3.95)
  .paint(pure({}, (q, n) => (n[1] > 0.38 ? "zs" : "jhH"))).part("ears")
const WEREWOLF = sdf.union(
  sdf.union(
    sdf.ellipsoid([4.6, 4.9, 4.6]).at(0, -1.35, 1.15),
    sdf.ellipsoid([4.7, 2.6, 1.9]).at(0, 1.5, 2.35),
    sdf.ellipsoid([6.2, 3.7, 3.8]).at(0, -2.5, -1.6),
    ...[-1, 1].map((s) => sdf.capsule([s * 4.4, -1.6, -1.5], [s * 6.7, -4.2, -3.5], 1.75, 0.55)),
    ...[-1, 1].map((s) => sdf.capsule([s * 3.9, -2.1, 0.6], [s * 6.1, -4.4, -0.6], 1.5, 0.48)),
    sdf.capsule([0, -1.8, 3.4], [0, -5.2, 5.2], 1.65, 0.55),
    { smooth: 1.2 }
  ).noise({ amp: 0.3, scale: 1.15, seed: 37 }).paint(pure({}, (q) => (q[2] < -1.15 && q[1] > 0.2 ? "zsSL" : "jhHY"))),
  sdf.capsule([0, 1.0, 0.65], [0, 7.2, -0.65], 3.15, 1.95).union(sdf.ellipsoid([2.25, 3.1, 1.45]).at(0, 3.6, -2.05), { smooth: 0.7 })
    .paint(pure({}, (q) => (q[1] > 7.0 && q[2] > -1.75 ? "kJj" : q[2] < -0.25 ? "zsSL" : "jhHY"))).part("muzzle"),
  ...[-1, 1].map(wwEar)
)
const WEREWOLF_RUNS = {
  s: { "-2": [[-5, "JJJ"], [-1, "hjh"], [3, "JJJ"]], "-1": [[-4, "qk"], [3, "kq"]], 1: [[-5, "SS"], [-1, "H"], [1, "H"], [4, "SS"]], 2: [[-3, "sSkkkSs"]], 3: [[-4, "sSLzkzLSs"]], 4: [[-2, "szzzs"]] },
  sw: { "-2": [[-4, "JJ"], [-2, "HL"], [0, "JJJ"]], "-1": [[-4, "q"], [-2, "hH"], [0, "kqS"]], 1: [[-6, "kHSLL"]], 2: [[-7, "kkSLL"]], 3: [[-6, "zzLzs"], [0, "z"]], 4: [[-4, "zsss"]] },
  w: { "-2": [[-3, "JJJ"]], "-1": [[-3, "kq"]], 1: [[-8, "kL"]], 2: [[-8, "kkSL"]], 3: [[-6, "zLzs"]] },
  nw: { "-2": [[-5, "J"]], "-1": [[-5, "kq"]] },
  n: { "-1": [[0, "H"]], 2: [[-1, "hhh"]], 3: [[-2, "hhhhh"]] },
}
const WEREWOLF_FACE = Object.fromEntries(Object.entries(WEREWOLF_RUNS).map(([v, r]) => [v, gridOf(r)]))
const WEREWOLF_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-5, "kkk"], [3, "kkk"]], 3: [[-3, "L"], [3, "L"]] }, sw: { "-2": [[-4, "k"], [0, "kkk"]], 3: [[-5, "L"], [-3, "L"]] }, w: { "-2": [[-3, "kkk"]], 3: [[-6, "L"], [-4, "L"]] } },
  wince: { s: { "-1": [[-4, "kk"], [3, "kk"]] }, sw: { "-1": [[-4, "k"], [0, "kk"]] }, w: { "-1": [[-3, "kk"]] } },
  dead: { s: { "-1": [[-4, "kk"], [3, "kk"]] }, sw: { "-1": [[-4, "k"], [0, "kk"]] }, w: { "-1": [[-3, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.werewolf = { slot: "head", is: "a large fierce werewolf head: sweeping shaggy cheek and crown ruff, heavy brow, broad snarling snout with fangs and tall pointed ears", skull: WEREWOLF,
  face: Object.fromEntries(Object.entries(WEREWOLF_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(WEREWOLF_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: WEREWOLF_EXPR, closes: true, reach: 13.5, fur: "grey", skin: "jhH", materials: { fur: "JjhHY zsSL", eyes: "q" } }

// ursine bearfolk / bearkin head (sized for large/powerful builds): full rounded spherical cranium with a clear upright
// forehead and crisp bridge "stop", horizontal boxy bear snout projecting forward below the eyes with a flat dark leather
// nose tip, compact rounded cheek ruffs, and clearly separated high round cup-shaped bear ears on the rear crown corners.
// Shared geometry drives both `bear` (grizzly/brown/black/polar/spectacled) and `panda` (snow-white dome + black ears/eye-patches/collar).
const bearEarGeom = (s) => sdf.ellipsoid([1.85, 1.35, 1.85])
  .subtract(sdf.ellipsoid([1.0, 1.15, 1.0]).at(0, 0.85, -0.05))
  .rotate(-6, "x").rotate(s * -14, "z").rotate(s * 16, "y").at(s * 3.9, -1.35, 5.1)
const bearSkull = (panda = false) => sdf.union(
  // rounded cranium + upright forehead + compact rounded cheeks/nape + horizontal boxy snout with crisp stop below brow
  sdf.union(
    sdf.union(
      sdf.ellipsoid([4.6, 4.75, 4.3]).at(0, -0.15, 1.05),
      sdf.ellipsoid([5.15, 3.65, 3.05]).at(0, -0.75, -1.35),
      sdf.ellipsoid([4.85, 3.7, 3.3]).at(0, -1.8, -1.1),
      { smooth: 0.85 }
    ).noise({ amp: 0.14, scale: 1.3, seed: 53 }),
    sdf.union(
      sdf.box([3.75, 4.35, 2.55], { round: 0.85 }).at(0, 4.35, -1.1),
      sdf.ellipsoid([2.0, 2.3, 1.2]).at(0, 3.65, -2.25),
      { smooth: 0.4 }
    ),
    { smooth: 0.42 }
  ),
  bearEarGeom(-1),
  bearEarGeom(1),
  { smooth: 0.12 }
).paint(pure({ panda }, (q, n) => {
  // high rounded bear ears region (clearly separated on upper-outer rear crown corners)
  const inEar = q[2] > 3.55 && Math.abs(q[0]) > 2.2 && q[1] < 0.2
  if (inEar) {
    const cup = Math.hypot(Math.abs(q[0]) - 3.85, q[2] - 5.05) < 1.15 && n[1] > 0.25
    return cup ? (panda ? "kJ" : "Jj") : panda ? "JjhH" : "jhHY"
  }
  // broad blunt dark leather bear nose pad on the upper-front snout tip
  if (q[1] > 5.8 && Math.abs(q[0]) < 1.45 && q[2] > -1.25 && q[2] < 0.35) return "kJj"
  if (panda) {
    // crisp slanted oval charcoal eye patches with clean white bridge to the nose + dark lower collar transition
    const ex = (Math.abs(q[0]) - 2.35) / 1.2, ez = (q[2] - (0.85 - 0.18 * (Math.abs(q[0]) - 2.35))) / 1.0
    if (q[1] > 2.0 && ex * ex + ez * ez < 1.0) return "kJj"
    if (q[2] < -3.2) return "Jjh"
    return "zsSL"
  }
  // warm pale muzzle mask wrapping smoothly over the horizontal bear snout and chin
  if ((q[1] > 2.7 && q[2] < 0.55 && Math.abs(q[0]) < 2.55) || (q[1] > 1.6 && q[2] < -1.6 && Math.abs(q[0]) < 2.75)) return "zsSL"
  return "jhHY"
}))
const BEAR = bearSkull(false)
const PANDA = bearSkull(true)
// Hand-retouched ursine faces over baked 3D views (S, SW, W, NW, N):
// Solid dark brow (JJ) above forward-gazing eyes (pupil k toward nose, amber iris q behind); nose sits on the upper snout tip in W profile.
const BEAR_RUNS = {
  s: { "-2": [[-3, "JJ"], [2, "JJ"]], "-1": [[-3, "qk"], [2, "kq"]], 0: [[-2, "sSSSs"]], 1: [[-2, "SkkkS"]], 2: [[-2, "ssksS"]], 3: [[-2, "szzzs"]] },
  sw: { "-2": [[-4, "JJ"], [0, "JJ"]], "-1": [[-4, "kq"], [0, "kq"]], 0: [[-5, "kzs"]], 1: [[-6, "kkSL"]], 2: [[-5, "kkksS"]], 3: [[-4, "kzzs"]] },
  w: { "-2": [[-3, "JJ"]], "-1": [[-3, "kq"]], 0: [[-7, "kkS"]], 1: [[-7, "kSLS"]], 2: [[-7, "ksss"]], 3: [[-6, "kzzs"]] },
  nw: { "-2": [[-5, "J"]] },
  n: { 2: [[-2, "hhh"]] },
}
// Clean pale diagonal battle scar slashing across brow and cheek without dark black borders (eye stays intact)
const BEAR_SCAR_RUNS = {
  s: { "-4": [[2, "L"]], "-3": [[3, "L"]], 0: [[3, "S"]], 1: [[4, "S"]], 2: [[4, "s"]] },
  sw: { "-4": [[1, "L"]], "-3": [[1, "L"]], 0: [[1, "S"]], 1: [[2, "S"]], 2: [[2, "s"]] },
  w: { "-4": [[-2, "L"]], "-3": [[-2, "L"]], 0: [[-1, "S"]], 1: [[0, "s"]] },
}
const PANDA_RUNS = {
  s: { "-2": [[-4, "JJJ"], [2, "JJJ"]], "-1": [[-4, "Jsk"], [2, "ksJ"]], 0: [[-4, "JJ"], [-2, "sLLSs"], [3, "JJ"]], 1: [[-2, "SkkkS"]], 2: [[-2, "ssksS"]], 3: [[-2, "szzzs"]] },
  sw: { "-2": [[-4, "JJ"], [0, "JJJ"]], "-1": [[-4, "zJ"], [0, "ksJ"]], 0: [[-5, "kksSS"], [0, "JJ"]], 1: [[-6, "kkSLSS"]], 2: [[-5, "kkksS"]], 3: [[-4, "kzzs"]] },
  w: { "-2": [[-4, "SJJJ"]], "-1": [[-3, "ksJ"]], 0: [[-7, "kkSLJ"], [-2, "J"]], 1: [[-7, "kSLSJ"]], 2: [[-7, "ksss"]], 3: [[-6, "kzzs"]] },
  nw: { "-2": [[-5, "JJ"]] },
  n: { 2: [[-2, "sss"]] },
}
const BEAR_FACE = Object.fromEntries(Object.entries(BEAR_RUNS).map(([v, r]) => [v, gridOf(r)]))
const PANDA_FACE = Object.fromEntries(Object.entries(PANDA_RUNS).map(([v, r]) => [v, gridOf(r)]))
const BEAR_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "kk"], [2, "kk"]], 2: [[-2, "kLkLk"]] }, sw: { "-2": [[-4, "kk"], [0, "kk"]], 2: [[-5, "kLkL"]] }, w: { "-2": [[-3, "kk"]], 2: [[-6, "kLk"]] } },
  // wince/dead replace the dark brow (row -2) with furred upper eyelids (Hh/HH) above a crisp 1px closed eye slit (kk), avoiding a 2x2 solid black eye socket
  wince: { s: { "-2": [[-3, "Hh"], [2, "hH"]], "-1": [[-3, "kk"], [2, "kk"]], 2: [[-2, "skzks"]] }, sw: { "-2": [[-4, "Hh"], [0, "hH"]], "-1": [[-4, "kk"], [0, "kk"]], 2: [[-5, "kkzkS"]] }, w: { "-2": [[-3, "hH"]], "-1": [[-3, "kk"]], 2: [[-7, "kkzs"]] } },
  dead: { s: { "-2": [[-3, "HH"], [2, "HH"]], "-1": [[-3, "kk"], [2, "kk"]] }, sw: { "-2": [[-4, "HH"], [0, "HH"]], "-1": [[-4, "kk"], [0, "kk"]] }, w: { "-2": [[-3, "HH"]], "-1": [[-3, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
const PANDA_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { 2: [[-2, "kLkLk"]] }, sw: { 2: [[-5, "kLkL"]] }, w: { 2: [[-6, "kLk"]] } },
  wince: { s: { "-1": [[-3, "Hk"], [2, "kH"]], 2: [[-2, "skzks"]] }, sw: { "-1": [[-4, "hJ"], [0, "kHJ"]], 2: [[-5, "kkzkS"]] }, w: { "-1": [[-3, "kHJ"]], 2: [[-7, "kkzs"]] } },
  dead: { s: { "-1": [[-3, "hk"], [2, "kh"]] }, sw: { "-1": [[-4, "hJ"], [0, "khJ"]] }, w: { "-1": [[-3, "khJ"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.bear = { slot: "head", is: "a broad ursine bearkin/bearfolk head: rounded dome cranium, plush cheek ruff, high rounded cup ears, blunt boxy snout with pale muzzle mask and wide dark nose", skull: BEAR,
  face: Object.fromEntries(Object.entries(BEAR_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(BEAR_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: BEAR_EXPR, closes: true, reach: 13.0, fur: "grizzly", skin: "jhH", materials: { fur: "JjhHY zsSL", eyes: "q" } }
HEADS.panda = { slot: "head", is: "a panda bearfolk head: snow-white rounded dome and muzzle, charcoal-black rounded cup ears, slanted dark eye patches and dark collar fur", skull: PANDA,
  face: Object.fromEntries(Object.entries(PANDA_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(PANDA_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: PANDA_EXPR, closes: true, reach: 13.0, fur: "panda", skin: "jhH", materials: { fur: "JjhHY zsSL", eyes: "q" } }

// ---- post-mythic clockwork / ceramic-and-bronze automaton heads (sculpted angular faceplate, domed relic bell-helm, porcelain ritual moth-mask, curved avian beak-mask, serene porcelain reliquary mask)
const AUTO_HEAD = sdf.union(
  // sleek chiseled bronze cranium + sculpted narrow cheek planes + tapered mechanical chin + sharp vertical nose-bridge ridge
  sdf.union(
    sdf.ellipsoid([4.1, 4.6, 4.4]).at(0, -0.35, 0.55),
    sdf.ellipsoid([3.55, 3.55, 3.0]).at(0, 0.9, -1.55),
    sdf.box([2.75, 3.25, 2.9], { round: 1.0 }).at(0, 1.35, -2.75),
    sdf.capsule([0, 3.65, 2.55], [0, 4.2, -1.25], 0.68, 0.48),
    { smooth: 0.6 }
  ).paint(pure({}, (q, n) => {
    // sculpted burnished faceplate in zsSL; antique metal cranium in JjhHY
    if (q[1] > 1.35 && q[2] > -4.25 && q[2] < 3.15 && Math.abs(q[0]) < 3.25) return "zsSL"
    if (Math.abs(q[0]) < 0.50 && q[2] > 1.95) return "hHY"
    return n[2] > 0.6 ? "jhHY" : "JjhH"
  })),
  // symmetric circular recessed brass ear-hubs with dark central axle bolt on both temples (centered before rotate so both sides match)
  ...[-1, 1].map((s) => sdf.cylinder(1.5, 1.1).at(0, 0, -0.55).rotate(90, "y").at(s * 4.2, -0.35, 0.25).paint(pure({}, (q) => (Math.hypot(q[1] + 0.35, q[2] - 0.25) < 0.5 ? "J" : Math.abs(q[0]) > 4.45 ? "hHY" : "Jjh"))).part(`ear${s}`))
)
const AUTO_RUNS = {
  // sculpted angular bronze faceplate: circular forehead sensor disc over dark riveted eye sockets framing twin symmetrical glowing lenses (zero mirrored pupil skew), crisp vertical brass nose-bridge and clean angular mechanical jaw
  s: { "-3": [[-1, "jYj"]], "-2": [[-3, "jJJ"], [0, "L"], [1, "JJj"]], "-1": [[-3, "J✧✧"], [0, "L"], [1, "✧✧J"]], 0: [[-3, "jJ"], [-1, "zLz"], [2, "Jj"]], 1: [[-2, "zSSSz"]], 2: [[-1, "sSs"]] },
  sw: { "-3": [[-2, "jY"]], "-2": [[-4, "JJ"], [-1, "L"], [0, "JJj"]], "-1": [[-4, "✧✧"], [-2, "JL"], [0, "✧✧J"]], 0: [[-3, "j"], [-1, "zL"], [1, "Jj"]], 1: [[-3, "zSSz"]], 2: [[-2, "sS"]] },
  w: { "-3": [[-3, "Y"]], "-2": [[-4, "JJj"]], "-1": [[-4, "✧✧J"]], 0: [[-4, "zLJ"]], 1: [[-4, "zSz"]], 2: [[-3, "sS"]] },
  nw: { "-1": [[-5, "✦"]] },
  n: { "-2": [[0, "H"]], "-1": [[0, "h"]], 2: [[-1, "JhJ"]] },
}
const AUTO_VISOR_RUNS = {
  s: { "-2": [[-3, "JJJJJJ"]], "-1": [[-3, "☆✦✧✧✦☆"]], 0: [[-3, "☆✦✦✦✦☆"]] },
  sw: { "-2": [[-4, "JJJJJ"]], "-1": [[-4, "☆✦✧✦☆"]], 0: [[-4, "☆✦✦✦☆"]] },
  w: { "-2": [[-4, "JJJ"]], "-1": [[-4, "☆✦✧"]], 0: [[-4, "☆✦✦"]] },
  nw: { "-1": [[-4, "☆✦"]] },
  n: AUTO_RUNS.n,
}
const AUTO_FACE = Object.fromEntries(Object.entries(AUTO_RUNS).map(([v, r]) => [v, gridOf(r)]))
const AUTO_VISOR_FACE = Object.fromEntries(Object.entries(AUTO_VISOR_RUNS).map(([v, r]) => [v, gridOf(r)]))
const AUTO_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "kk"], [2, "kk"]], "-1": [[-3, "✧✧"], [2, "✧✧"]] }, sw: { "-2": [[-4, "kk"], [0, "kk"]], "-1": [[-4, "✧✧"], [0, "✧✧"]] }, w: { "-2": [[-4, "kk"]], "-1": [[-4, "✧✧J"]] } },
  wince: { s: { "-1": [[-3, "k✦"], [2, "✦k"]] }, sw: { "-1": [[-4, "k✦"], [0, "✦k"]] }, w: { "-1": [[-4, "✦kJ"]] } },
  dead: { s: { "-1": [[-3, "kk"], [2, "kk"]] }, sw: { "-1": [[-4, "kk"], [0, "kk"]] }, w: { "-1": [[-4, "kkJ"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))

// domed ceramic/bronze relic automaton head: clean smooth spherical porcelain bell-dome nestled inside a continuous riveted antique-brass collar ring, proud swept brass dorsal crest fin rising cleanly above the crown, arched dark eye viewport with twin round glowing amber porthole lenses and clean smooth porcelain chin
const AUTO_DOME_HEAD = sdf.union(
  sdf.union(
    sdf.ellipsoid([5.15, 5.05, 4.48]).at(0, -0.15, 0.88),
    sdf.cylinder(4.45, 2.25).at(0, -0.15, -2.80),
    sdf.torus(4.84, 0.84).at(0, -0.15, -2.86),
    { smooth: 0.28 }
  ).paint(pure({}, (q) => {
    // arched dark gunmetal eye viewport centered cleanly inside the porcelain dome
    const arch = 0.45 * (1 - Math.min(1, (q[0] / 3.55) ** 2))
    if (q[1] > 3.15 && Math.abs(q[0]) < 3.45 && q[2] > -0.20 && q[2] < 1.50 + arch) return "Jj"
    // unbroken continuous dark seam groove right above the chunky antique-brass neck collar ring
    if (q[2] < -2.02 && q[2] > -2.38) return "j"
    if (q[2] <= -2.38) return "jhHY"
    return "zsSL"
  })),
  // proud swept-back antique-brass dorsal crest fin rising cleanly above the porcelain crown in S, SW, W, NW, and N
  sdf.union(
    sdf.capsule([0, -2.55, 4.65], [0, -0.75, 7.15], 0.56, 0.44),
    sdf.capsule([0, 1.35, 5.10], [0, -0.75, 7.15], 0.48, 0.42),
    { smooth: 0.25 }
  ).mat("hHY").part("crest")
)
const DOME_RUNS = {
  // arched dark gunmetal diving-bell viewport with unmistakable 2x2 round glowing amber porthole eyes over a clean smooth porcelain chin with centered breather vent
  s: { "-3": [[-3, "jJJJJJj"]], "-2": [[-4, "j✦✧JJJ✧✦j"]], "-1": [[-4, "j✦✦JJJ✦✦j"]], 0: [[-3, "jJJJJJj"]], 1: [[-3, "SLLLLLS"]], 2: [[-2, "sSsSs"]] },
  sw: { "-3": [[-4, "jJJJJj"]], "-2": [[-5, "✦✧JJ✧✦j"]], "-1": [[-5, "✦✦JJ✦✦j"]], 0: [[-4, "jJJJJj"]], 1: [[-4, "SLLLLS"]], 2: [[-3, "sSsS"]] },
  w: { "-3": [[-4, "jJJj"]], "-2": [[-5, "✦✧JJ"]], "-1": [[-5, "✦✦JJ"]], 0: [[-4, "jJJj"]], 1: [[-4, "SLL"]], 2: [[-4, "sS"]] },
  nw: { "-2": [[-5, "✦"]], "-1": [[-5, "✦"]] },
  n: { "-4": [[0, "Y"]], "-3": [[0, "H"]], 2: [[-1, "JhJ"]] },
}
const DOME_FACE = Object.fromEntries(Object.entries(DOME_RUNS).map(([v, r]) => [v, gridOf(r)]))
const DOME_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "✧✧"], [2, "✧✧"]], "-1": [[-3, "✧✧"], [2, "✧✧"]] }, sw: { "-2": [[-5, "✧✧"], [-1, "✧✧"]], "-1": [[-5, "✧✧"], [-1, "✧✧"]] }, w: { "-2": [[-5, "✧✧"]], "-1": [[-5, "✧✧"]] } },
  wince: { s: { "-2": [[-3, "JJ"], [2, "JJ"]], "-1": [[-3, "✦J"], [2, "J✦"]] }, sw: { "-2": [[-5, "JJ"], [-1, "JJ"]], "-1": [[-5, "✦J"], [-1, "J✦"]] }, w: { "-2": [[-5, "JJ"]], "-1": [[-5, "✦J"]] } },
  dead: { s: { "-2": [[-3, "kk"], [2, "kk"]], "-1": [[-3, "kk"], [2, "kk"]] }, sw: { "-2": [[-5, "kk"], [-1, "kk"]], "-1": [[-5, "kk"], [-1, "kk"]] }, w: { "-2": [[-5, "kk"]], "-1": [[-5, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))

// porcelain ritual moth/avian automaton mask: slim gilt cranium + elongated vertical V-tapered ivory porcelain mask + protruding gilded circular temple rings with hanging cream tassels + slanted glowing almond optics
const AUTO_BEAK_HEAD = sdf.union(
  sdf.union(
    sdf.ellipsoid([3.8, 4.45, 4.65]).at(0, -0.55, 0.9),
    sdf.ellipsoid([3.3, 2.55, 2.25]).at(0, 1.9, 0.45),
    sdf.capsule([0, 2.0, 1.85], [0, 4.45, -4.45], 2.55, 0.56),
    { smooth: 0.65 }
  ).paint(pure({}, (q) => {
    if (q[1] > 0.65 && q[2] < 3.55) return Math.abs(q[0]) < 0.34 && q[2] > 1.35 ? "hHY" : "zsSL"
    return "JjhHY"
  })),
  // ornate circular gilded temple rings + pale hanging ceremonial tassels emerging cleanly outside a hood in all views
  ...[-1, 1].flatMap((s) => [
    sdf.capsule([s * 3.8, -0.5, 1.55], [s * 5.25, -0.5, 1.55], 0.32, 0.32).mat("jhHY").part(`ear${s}`),
    sdf.torus(1.32, 0.38).rotate(90, "y").at(s * 5.45, -0.5, 1.55).mat("jhHY").part(`ear${s}`),
    sdf.capsule([s * 5.45, -0.5, 0.1], [s * 5.5, -0.55, -1.85], 0.44, 0.62).mat("zsSL").part(`ear${s}`),
  ])
)
const BEAK_RUNS = {
  s: { "-3": [[0, "H"]], "-2": [[-3, "J"], [0, "H"], [3, "J"]], "-1": [[-3, "J✦"], [-1, "SL"], [1, "S"], [2, "✦J"]], 0: [[-2, "sLLLs"]], 1: [[-2, "zSLSz"]], 2: [[-1, "zLz"]], 3: [[0, "z"]] },
  sw: { "-3": [[-2, "H"]], "-2": [[-4, "J"], [0, "J"]], "-1": [[-4, "✦J"], [-2, "L"], [0, "✦J"]], 0: [[-4, "sLLS"]], 1: [[-4, "zSLs"]], 2: [[-3, "zSz"]], 3: [[-2, "z"]] },
  w: { "-2": [[-3, "J"]], "-1": [[-4, "✦JJ"]], 0: [[-5, "zSLSS"]], 1: [[-5, "zSLs"]], 2: [[-4, "zSs"]], 3: [[-3, "zs"]] },
  nw: { "-1": [[-4, "✦"]] },
  n: { "-2": [[0, "H"]], "-1": [[0, "h"]] },
}
const BEAK_FACE = Object.fromEntries(Object.entries(BEAK_RUNS).map(([v, r]) => [v, gridOf(r)]))
const BEAK_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "kk"], [2, "kk"]], "-1": [[-3, "✧✧"], [2, "✧✧"]] }, sw: { "-2": [[-4, "kk"], [0, "kk"]], "-1": [[-4, "✧✧"], [0, "✧✧"]] }, w: { "-2": [[-3, "kk"]], "-1": [[-4, "✧✧J"]] } },
  wince: { s: { "-1": [[-3, "k✦"], [2, "✦k"]] }, sw: { "-1": [[-4, "k✦"], [0, "✦k"]] }, w: { "-1": [[-4, "✦kJ"]] } },
  dead: { s: { "-1": [[-3, "kk"], [2, "kk"]] }, sw: { "-1": [[-4, "kk"], [0, "kk"]] }, w: { "-1": [[-4, "kkJ"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))

// sculpted ivory-porcelain & antique-brass avian automaton visor-mask (for botanical/celestial priestess constructs): machined gunmetal-and-brass segmented cranium with dorsal spine seam, broad sweeping ivory-porcelain forehead & sharp razor-tapered beak faceplate framed by metallic cheek-hinges, prominent eye-level circular brass clockwork ear-gears with dangling ivory charms, and fierce recessed glowing mechanical optic slits
const AUTO_AVIAN_HEAD = sdf.union(
  sdf.ellipsoid([3.65, 4.10, 4.25]).at(0, -0.50, 0.65),
  sdf.ellipsoid([2.85, 2.45, 2.35]).at(0, 1.55, 0.45),
  // sharp triangular raptor visor-beak: tapered smoothly forward-and-down to a razor-sharp 1px point with a crisp straight underside slice (zero bulbous drooping underside in SW or W!)
  sdf.union(
    sdf.capsule([0, 1.85, 1.35], [0, 5.15, 0.12], 1.92, 0.84),
    sdf.capsule([0, 5.15, 0.12], [0, 7.25, -1.95], 0.82, 0.14),
    { smooth: 0.20 }
  ).intersect(sdf.plane([0, -0.22, -0.975], 0.36)),
  // prominent eye-level circular brass clockwork ear-gear hubs + slim dangling ivory charm tags
  ...[-1, 1].flatMap((s) => [
    sdf.cylinder(1.48, 0.96).at(0, 0, -0.48).rotate(90, "y").at(s * 3.65, -0.35, 0.72),
    sdf.box([0.48, 0.85, 1.55], { round: 0.16 }).at(s * 3.82, -0.35, -1.55),
  ]),
  { smooth: 0.24 }
).paint(pure({}, (q, n) => {
  // dangling ivory porcelain temple charm tag below the brass ear-gear
  if (Math.abs(q[0]) > 3.45 && q[2] < -0.68 && Math.abs(q[1] + 0.35) < 0.72) return "zsSL"
  // proud eye-level circular antique-brass clockwork ear-gear disc with recessed dark iron axle bolt & gleaming specular rim
  if (Math.abs(q[0]) > 3.25) {
    const rEar = Math.hypot(q[1] + 0.35, q[2] - 0.72)
    if (rEar < 0.50) return "J"
    if (rEar < 1.52) return q[2] > 0.72 ? "hHY" : "jhH"
  }
  // broad sculpted ivory-porcelain automaton faceplate sweeping high over the brow crest and tapering cleanly down the beak-shield with gilded filigree center crest & cheek bevel seam
  const beakW = q[2] > 1.35 ? 2.75 : q[2] > -0.1 ? 2.55 : Math.max(1.15, 2.55 + (q[2] + 0.1) * 0.55)
  if (q[1] > (q[2] > 1.45 ? 0.55 : 1.10) && q[2] < 3.95 && Math.abs(q[0]) < beakW) {
    if (Math.abs(q[0]) < 0.36 && q[2] > 1.45 && q[1] < 4.55) return "hHY"
    if (q[1] < 2.25 && Math.abs(q[0]) > beakW - 0.48 && q[2] > -0.35 && q[2] < 2.85) return "hHY"
    return "zsSL"
  }
  // machined metallic cranium with gleaming dorsal spine seam, horizontal crown panel groove & polished brass upper dome sheen (never matte brown feathers!)
  if (Math.abs(q[0]) < 0.62 && (q[2] > 2.25 || q[1] < -2.35)) return "hHY"
  if (Math.abs(q[2] - 2.35) < 0.30) return "J"
  if (q[2] > 2.65 && n[2] > 0.55) return "jhH"
  return "JjhH"
}))
const AVIAN_RUNS = {
  // unmistakable porcelain-and-brass automaton visor mask across S, SW, W, NW, N: sculpted porcelain forehead & tapered beak shield, deep dark-iron mechanical optic slots with glowing horizontal amber sensor slits, and proud eye-level gleaming brass circular ear-gears
  s: {
    "-3": [[-2, "sSHSs"]],
    "-2": [[-3, "JJ"], [-1, "SLs"], [2, "JJ"]],
    "-1": [[-4, "Y"], [-3, "J✧✦"], [0, "L"], [1, "✦✧J"], [4, "Y"]],
    0: [[-4, "H"], [-3, "jJ"], [-1, "SLS"], [2, "Jj"], [4, "H"]],
    1: [[-3, "Jj"], [-1, "SLs"], [2, "jJ"]],
    2: [[-1, "sLs"]],
  },
  sw: {
    "-3": [[-2, "sSL"], [1, "hH"]],
    "-2": [[-3, "S"], [-2, "L"], [-1, "JJ"], [1, "jh"]],
    "-1": [[-3, "LJ✦✧J"], [2, "hHY"]],
    0: [[-4, "SLLJj"], [1, "HYJ"]],
    1: [[-4, "SLj"], [1, "hH"]],
  },
  w: {
    "-3": [[-3, "sSH"], [0, "jh"]],
    "-2": [[-3, "SJJ"], [0, "jhH"]],
    "-1": [[-4, "LJ✦✧J"], [1, "HYJ"]],
    0: [[-6, "sSLLSJ"], [0, "hHY"]],
    1: [[-6, "sSJ"], [1, "hH"]],
  },
  nw: {},
  n: { "-3": [[-1, "hYh"]], "-2": [[0, "H"]], "-1": [[-1, "JHJ"]], 0: [[0, "h"]] },
}
const AVIAN_FACE = Object.fromEntries(Object.entries(AVIAN_RUNS).map(([v, r]) => [v, gridOf(r)]))

// serene smooth ivory porcelain doll/reliquary construct mask: delicate oval porcelain face, gilded cranial halo-seam, tucked filigree temple studs and luminous eyes (or closed-eye serene expression)
const AUTO_MASK_HEAD = sdf.union(
  sdf.union(
    sdf.ellipsoid([4.1, 4.6, 4.75]).at(0, -0.35, 0.75),
    sdf.ellipsoid([3.45, 3.55, 3.3]).at(0, 0.85, -1.75),
    { smooth: 0.7 }
  ).paint(pure({}, (q) => {
    // smooth ivory porcelain mask across the face, bounded by a fine gilded seam around the crown and temples
    if (q[1] > 0.65 && q[2] > -4.45 && q[2] < 3.55 && Math.abs(q[0]) < 3.45) return "zsSL"
    return "JjhHY"
  })),
  // tucked filigree temple rings sitting flush at the temples so they never poke through a hood
  ...[-1, 1].map((s) => sdf.torus(0.95, 0.30).rotate(90, "y").at(s * 3.88, -0.25, 0.3).mat("jhHY").part(`ear${s}`))
)
const MASK_RUNS = {
  // clean porcelain mask: delicate forehead mark, luminous round lenses framed by fine bronze rims, smooth unblemished ivory faceplate
  s: { "-3": [[0, "H"]], "-2": [[-3, "hj"], [0, "L"], [2, "jh"]], "-1": [[-3, "✧✦"], [-1, "SL"], [1, "S"], [2, "✦✧"]], 0: [[-2, "sLLLs"]] },
  sw: { "-3": [[-2, "H"]], "-2": [[-4, "hj"], [0, "jh"]], "-1": [[-4, "✦✧"], [-2, "SL"], [0, "✧✦"]], 0: [[-4, "sLLS"]] },
  w: { "-2": [[-4, "hj"]], "-1": [[-4, "✧✦z"]], 0: [[-4, "sLS"]] },
  nw: { "-1": [[-5, "✦"]] },
  n: { "-2": [[0, "Y"]], "-1": [[0, "H"]], 1: [[0, "h"]] },
}
const MASK_SERENE_RUNS = {
  // serene closed-eye ivory porcelain reliquary mask with crisp dark arched eyelids, vertical gilded tear-lines and subtle porcelain lip dot
  s: { "-3": [[0, "H"]], "-2": [[-3, "ss"], [0, "L"], [2, "ss"]], "-1": [[-3, "jj"], [-1, "sLs"], [2, "jj"]], 0: [[-3, "H"], [-1, "LLL"], [3, "H"]], 1: [[-3, "h"], [3, "h"]], 2: [[0, "s"]] },
  sw: { "-3": [[-2, "H"]], "-2": [[-4, "ss"], [0, "ss"]], "-1": [[-4, "jj"], [-2, "SL"], [0, "jj"]], 0: [[-4, "H"], [-2, "LL"], [1, "H"]], 1: [[-4, "h"], [1, "h"]], 2: [[-2, "s"]] },
  w: { "-2": [[-4, "ss"]], "-1": [[-4, "jjz"]], 0: [[-4, "HSL"]], 1: [[-4, "h"]], 2: [[-4, "s"]] },
  nw: { "-1": [[-4, "z"]] },
  n: MASK_RUNS.n,
}
const MASK_FACE = Object.fromEntries(Object.entries(MASK_RUNS).map(([v, r]) => [v, gridOf(r)]))
const MASK_SERENE_FACE = Object.fromEntries(Object.entries(MASK_SERENE_RUNS).map(([v, r]) => [v, gridOf(r)]))
const MASK_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "jj"], [2, "jj"]], "-1": [[-3, "✧✧"], [2, "✧✧"]] }, sw: { "-2": [[-4, "jj"], [0, "jj"]], "-1": [[-4, "✧✧"], [0, "✧✧"]] }, w: { "-2": [[-4, "jj"]], "-1": [[-4, "✧✧z"]] } },
  wince: { s: { "-1": [[-3, "j✦"], [2, "✦j"]] }, sw: { "-1": [[-4, "j✦"], [0, "✦j"]] }, w: { "-1": [[-4, "✦jz"]] } },
  dead: { s: { "-1": [[-3, "jj"], [2, "jj"]] }, sw: { "-1": [[-4, "jj"], [0, "jj"]] }, w: { "-1": [[-4, "jjz"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))

// friendly round antique-bronze chef/boiler automaton head: plump smooth bronze dome with compact tucked lower chin collar (nestled cleanly inside a neckerchief with no protruding mouth bar), centered circular brass ear-dials, crisp round symmetrical warm golden-yellow 2x2 goggle lenses and vertical brass nose-bridge
const AUTO_BOILER_HEAD = sdf.union(
  sdf.ellipsoid([4.85, 4.75, 4.05]).at(0, -0.10, 0.55),
  sdf.cylinder(4.05, 1.10).at(0, -0.10, -1.65),
  sdf.torus(4.15, 0.48).at(0, -0.10, -1.72),
  // clean circular brass ear-dials positioned at eye height (z = +1.45) so they read as crisp circular discs in profile without colliding with the jawline
  ...[-1, 1].map((s) => sdf.cylinder(1.48, 0.92).at(0, 0, -0.46).rotate(90, "y").at(s * 4.66, -0.25, 1.45)),
  { smooth: 0.28 }
).paint(pure({}, (q) => {
  // clean circular brass ear-dial disc with subtle warm bronze center hub
  if (Math.abs(q[0]) > 4.22) {
    const rEar = Math.hypot(q[1] + 0.25, q[2] - 1.45)
    if (rEar < 0.54) return "jhH"
    if (rEar < 1.50) return "hHY"
  }
  // subtle recessed bronze socket band behind the glowing golden goggles
  if (q[1] > 3.15 && Math.abs(q[0]) < 3.45 && q[2] > -0.15 && q[2] < 1.55) return "Jjh"
  // subtle tucked lower chin vent right at the base (mostly nestled inside the neckerchief, never reading as an exposed horizontal mouth)
  if (q[2] <= -1.48) return "Jjh"
  return "JjhH"
}))
const BOILER_RUNS = {
  // friendly symmetrical glowing golden-yellow lamp goggle lenses (top-lit ✧✧ over warm amber ✦✦ — never cross-eyed), crisp vertical brass nose-bridge and smooth tucked bronze lower cheek (no wide mouth bar)
  s: {
    "-3": [[-3, "jj"], [0, "H"], [2, "jj"]],
    "-2": [[-4, "j✧✧jHj✧✧j"]],
    "-1": [[-4, "j✦✦jhj✦✦j"]],
    0: [[-3, "jj"], [0, "h"], [2, "jj"]],
  },
  sw: {
    "-3": [[-4, "jj"], [-1, "H"], [1, "jj"]],
    "-2": [[-4, "✧✧jHj✧✧j"]],
    "-1": [[-4, "✦✦jhj✦✦j"]],
    0: [[-4, "jj"], [-1, "h"], [1, "jj"]],
  },
  w: {
    "-3": [[-4, "jj"]],
    "-2": [[-4, "✧✧j"]],
    "-1": [[-4, "✦✦j"]],
    0: [[-4, "jj"]],
  },
  nw: { "-2": [[-4, "✧"]], "-1": [[-4, "✦"]] },
  n: { "-1": [[0, "H"]], 0: [[0, "H"]] },
}
const BOILER_FACE = Object.fromEntries(Object.entries(BOILER_RUNS).map(([v, r]) => [v, gridOf(r)]))
const BOILER_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "✧✧"], [2, "✧✧"]], "-1": [[-3, "✧✧"], [2, "✧✧"]] }, sw: { "-2": [[-4, "✧✧"], [1, "✧✧"]], "-1": [[-4, "✧✧"], [1, "✧✧"]] }, w: { "-2": [[-4, "✧✧"]], "-1": [[-4, "✧✧"]] } },
  wince: { s: { "-2": [[-3, "JJ"], [2, "JJ"]], "-1": [[-3, "✦J"], [2, "J✦"]] }, sw: { "-2": [[-4, "JJ"], [1, "JJ"]], "-1": [[-4, "✦J"], [1, "J✦"]] }, w: { "-2": [[-4, "JJ"]], "-1": [[-4, "✦J"]] } },
  dead: { s: { "-2": [[-3, "kk"], [2, "kk"]], "-1": [[-3, "kk"], [2, "kk"]] }, sw: { "-2": [[-4, "kk"], [1, "kk"]], "-1": [[-4, "kk"], [1, "kk"]] }, w: { "-2": [[-4, "kk"]], "-1": [[-4, "kk"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))

HEADS.automaton = { slot: "head", is: "a post-mythic clockwork automaton head: sculpted angular humanoid ceramic/bronze faceplate, forehead diamond crest, twin glowing round optical lenses, circular brass ear-hubs and articulated jaw", skull: AUTO_HEAD,
  face: Object.fromEntries(Object.entries(AUTO_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(AUTO_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "JjhHY"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: AUTO_EXPR, closes: true, mech: true, reach: 8.5, chassis: "bronze", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
// stern war-scarred veteran automaton head: compact symmetrical oval bronze war-mask skull (identical 11x11 silhouette across S, SW, W, NW, N), sculpted projecting bronze lower mouth-mask separated from the cheeks by crisp recessed seams, subtle riveted central spine crest from brow to nape, seamlessly merged circular brass ear-hubs and deep-set glowing ivory pinpoint optics
const AUTO_VETERAN_HEAD = sdf.union(
  // compact circular-plan cranium shifted cleanly forward so the front face/mask clears the left outline in SW and W while keeping identical ~11px width across S, SW, W, and N
  sdf.ellipsoid([3.84, 3.88, 4.28]).at(0, 0.15, 0.45),
  sdf.ellipsoid([3.18, 3.22, 2.85]).at(0, 0.85, -1.55),
  // distinct sculpted armored lower mouth-mask / respirator guard projecting cleanly forward on the lower face (visible in S, SW, and W profile!)
  sdf.box([2.25, 2.20, 2.55], { round: 0.60 }).at(0, 2.55, -2.00),
  sdf.box([1.85, 1.85, 1.55], { round: 0.52 }).at(0, 2.25, -3.00),
  // subtle flush riveted central spine ridge sweeping from upper forehead over the crown down the occiput
  sdf.capsule([0, 2.80, 2.80], [0, 0.15, 4.58], 0.54, 0.58),
  sdf.capsule([0, 0.15, 4.58], [0, -3.40, 1.55], 0.58, 0.56),
  sdf.capsule([0, -3.40, 1.55], [0, -3.30, -2.35], 0.56, 0.50),
  // circular recessed brass ear-hubs merged seamlessly into the temples (clean sculpted discs without interior black outline seams)
  ...[-1, 1].map((s) => sdf.cylinder(1.38, 0.88).at(0, 0, -0.44).rotate(90, "y").at(s * 3.74, -0.05, 0.20)),
  { smooth: 0.24 }
).paint(pure({}, (q, n) => {
  // circular brass ear-hub disc (warm bronze rim + dark central axle bolt)
  if (Math.abs(q[0]) > 3.50) {
    const rEar = Math.hypot(q[1] + 0.05, q[2] - 0.20)
    if (rEar < 0.46) return "j"
    if (rEar < 1.32) return "jhH"
  }
  // crisp recessed dark cheek-to-mask seam flanking the sculpted lower mouth-mask (reads consistently in S, SW, and W!)
  if (q[2] < 0.15 && q[2] > -3.75 && q[1] > 1.15 && q[1] < 2.95 && Math.abs(q[0]) > 1.75 && Math.abs(q[0]) < 2.95) return "Jjh"
  // sculpted beveled bronze faceplate & lower mouth-mask front plane (tightened to mask width so no stray light cheek pixel leaks behind the dark seam in SW!)
  if (q[1] > 1.65 && q[2] > -4.15 && q[2] < 2.75 && Math.abs(q[0]) < 2.25) return "zsSL"
  // riveted central bronze spine crest along crown & occiput
  if (Math.abs(q[0]) < 0.66 && (q[2] > 2.95 || q[1] < -2.15)) return "hHY"
  return n[2] > 0.72 ? "jhHY" : "JjhH"
}))
const VETERAN_RUNS = {
  // 100% consistent stern war-mask across S, SW, W, NW, N: geometrically foreshortened eye span (4px in S -> 3px in SW -> profile in W) and unmistakable beveled bronze mouth-mask bounded by crisp dark `j` seams in EVERY front-facing view
  s: {
    "-3": [[0, "H"]],
    "-2": [[-3, "jj"], [-1, "sLs"], [2, "jj"]],
    "-1": [[-3, "J✧j"], [0, "L"], [1, "j✧J"]],
    0: [[-3, "jJ"], [-1, "zLz"], [2, "Jj"]],
    1: [[-2, "jSLSj"]],
    2: [[-2, "jszsj"]],
    3: [[-2, "jSsSj"]],
  },
  sw: {
    "-3": [[-2, "H"]],
    "-2": [[-3, "sL"], [-1, "jj"]],
    "-1": [[-4, "✧L"], [-2, "j✧J"]],
    0: [[-4, "zLz"], [-1, "Jj"]],
    1: [[-4, "SLSj"]],
    2: [[-4, "szsj"]],
    3: [[-3, "sSsj"]],
  },
  w: {
    "-3": [[-3, "H"]],
    "-2": [[-4, "jjj"]],
    "-1": [[-4, "✧J"]],
    0: [[-4, "zJj"]],
    1: [[-4, "LSj"]],
    2: [[-4, "szj"]],
    3: [[-3, "sSj"]],
  },
  nw: {},
  n: { "-3": [[0, "H"]], "-2": [[0, "Y"]], "-1": [[0, "H"]], 0: [[0, "Y"]], 1: [[0, "H"]] },
}
const VETERAN_FACE = Object.fromEntries(Object.entries(VETERAN_RUNS).map(([v, r]) => [v, gridOf(r)]))
const VETERAN_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-2": [[-3, "kk"], [2, "kk"]], "-1": [[-2, "✧"], [2, "✧"]] }, sw: { "-2": [[-3, "k"], [-1, "kk"]], "-1": [[-4, "✧"], [-1, "✧"]] }, w: { "-2": [[-3, "kk"]], "-1": [[-4, "✧J"]] } },
  wince: { s: { "-1": [[-2, "✦"], [2, "✦"]] }, sw: { "-1": [[-4, "✦"], [-1, "✦"]] }, w: { "-1": [[-4, "✦J"]] } },
  dead: { s: { "-1": [[-2, "k"], [2, "k"]] }, sw: { "-1": [[-4, "k"], [-1, "k"]] }, w: { "-1": [[-4, "kJ"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.auto_veteran = { slot: "head", is: "a stern war-scarred veteran automaton head: slim angular bronze war-mask with a proud raised riveted central spine crest from brow to nape, deeply shadowed brows over fierce glowing pinpoint optics and circular brass ear-hubs", skull: AUTO_VETERAN_HEAD,
  face: Object.fromEntries(Object.entries(VETERAN_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(VETERAN_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "JjhHY"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.90 } }, expr: VETERAN_EXPR, closes: true, mech: "metal", reach: 8.6, chassis: "bronze", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
// serene botanical porcelain automaton head: smooth oval cream-porcelain face-mask backed by an antique-brass cranium & circular brass ear-hubs, twin round brass-rimmed luminous turquoise-aqua optical lenses, delicate botanical sprout mark on the forehead and clean gently tapered chin
const AUTO_BOTANICAL_HEAD = sdf.union(
  sdf.ellipsoid([3.84, 3.88, 4.30]).at(0, 0.15, 0.45),
  sdf.ellipsoid([3.16, 3.20, 2.95]).at(0, 0.85, -1.55),
  sdf.box([2.05, 1.95, 2.25], { round: 0.72 }).at(0, 2.25, -2.15),
  ...[-1, 1].map((s) => sdf.cylinder(1.32, 0.86).at(0, 0, -0.43).rotate(90, "y").at(s * 3.74, -0.05, 0.20)),
  { smooth: 0.30 }
).paint(pure({}, (q, n) => {
  if (Math.abs(q[0]) > 3.52) {
    const rEar = Math.hypot(q[1] + 0.05, q[2] - 0.20)
    if (rEar < 0.44) return "j"
    if (rEar < 1.28) return "hHY"
  }
  // smooth unbroken cream-porcelain face-mask across front & 3/4 cheeks
  if (q[1] > 1.15 && q[2] > -4.25 && q[2] < 3.15 && Math.abs(q[0]) < 3.35) return "zsSL"
  return n[2] > 0.65 ? "jhHY" : "JjhH"
}))
const BOTANICAL_RUNS = {
  // consistent serene porcelain gardener mask across S, SW, W, NW, N: delicate forehead sprout, round brass-rimmed glowing turquoise lenses (4px span in S -> 3px in SW -> profile in W) and smooth unblemished ivory porcelain chin
  s: {
    "-3": [[0, "h"]],
    "-2": [[-2, "h"], [-1, "s"], [0, "j"], [1, "s"], [2, "h"]],
    "-1": [[-3, "h✧j"], [0, "L"], [1, "j✧h"]],
    0: [[-3, "j✦h"], [0, "L"], [1, "h✦j"]],
    1: [[-2, "h"], [-1, "SLS"], [2, "h"]],
    2: [[-1, "sLs"]],
  },
  sw: {
    "-3": [[-2, "h"]],
    "-2": [[-3, "j"], [-2, "s"], [-1, "h"]],
    "-1": [[-4, "✧L"], [-2, "j✧h"]],
    0: [[-4, "✦L"], [-2, "h✦j"]],
    1: [[-4, "SLs"], [-1, "h"]],
    2: [[-3, "sS"]],
  },
  w: {
    "-3": [[-3, "h"]],
    "-2": [[-4, "jh"]],
    "-1": [[-4, "✧h"]],
    0: [[-4, "✦h"]],
    1: [[-4, "SLs"]],
    2: [[-3, "sS"]],
  },
  nw: {},
  n: { "-2": [[0, "H"]], "-1": [[0, "h"]] },
}
const BOTANICAL_FACE = Object.fromEntries(Object.entries(BOTANICAL_RUNS).map(([v, r]) => [v, gridOf(r)]))
const BOTANICAL_EXPR = Object.fromEntries(Object.entries({
  grit: { s: { "-1": [[-2, "✧"], [2, "✧"]], 0: [[-2, "✧"], [2, "✧"]] }, sw: { "-1": [[-4, "✧"], [-1, "✧"]], 0: [[-4, "✧"], [-1, "✧"]] }, w: { "-1": [[-4, "✧"]], 0: [[-4, "✧"]] } },
  wince: { s: { "-1": [[-2, "h"], [2, "h"]], 0: [[-2, "✦"], [2, "✦"]] }, sw: { "-1": [[-4, "h"], [-1, "h"]], 0: [[-4, "✦"], [-1, "✦"]] }, w: { "-1": [[-4, "h"]], 0: [[-4, "✦"]] } },
  dead: { s: { "-1": [[-2, "j"], [2, "j"]], 0: [[-2, "j"], [2, "j"]] }, sw: { "-1": [[-4, "j"], [-1, "j"]], 0: [[-4, "j"], [-1, "j"]] }, w: { "-1": [[-4, "j"]], 0: [[-4, "j"]] } },
}).map(([k, rs]) => [k, Object.fromEntries(Object.entries(rs).map(([v, r]) => [v, gridOf(r)]))]))
HEADS.auto_botanical = { slot: "head", is: "a serene botanical porcelain automaton head: smooth oval cream-porcelain face-mask with a delicate forehead sprout mark, round brass-rimmed luminous turquoise optical lenses, circular brass ear-hubs and clean gently tapered chin", skull: AUTO_BOTANICAL_HEAD,
  face: Object.fromEntries(Object.entries(BOTANICAL_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(BOTANICAL_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: BOTANICAL_EXPR, closes: true, mech: true, reach: 8.5, chassis: "porcelain", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
HEADS.auto_dome = { slot: "head", is: "a domed ceramic/bronze relic automaton head: spherical porcelain dome nestled inside a riveted brass collar gorget, dorsal brass crest fin, dark recessed eye band with twin glowing round porthole lenses and chin breather vents", skull: AUTO_DOME_HEAD,
  face: Object.fromEntries(Object.entries(DOME_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(DOME_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "JjhHY"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: DOME_EXPR, closes: true, mech: true, reach: 9.2, chassis: "porcelain", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
HEADS.auto_boiler = { slot: "head", is: "a round riveted antique-bronze boiler/chef automaton head: compact riveted bronze dome with circular brass ear-dials, twin brass-rimmed glowing round amber goggle lenses, central brass nose-bridge and chin vent grille", skull: AUTO_BOILER_HEAD,
  face: Object.fromEntries(Object.entries(BOILER_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(BOILER_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "JjhHY"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: BOILER_EXPR, closes: true, mech: "metal", reach: 8.2, chassis: "bronze", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
HEADS.auto_beak = { slot: "head", is: "a porcelain ritual automaton mask head: slim gilded brass cranium, elongated V-tapered ivory porcelain mask, circular gilded temple rings with cream tassels and recessed glowing optical pinpoints", skull: AUTO_BEAK_HEAD,
  face: Object.fromEntries(Object.entries(BEAK_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(BEAK_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: BEAK_EXPR, closes: true, mech: "metal", reach: 9.5, chassis: "gilt", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
HEADS.auto_avian = { slot: "head", is: "a sculpted ivory-porcelain & antique-brass avian automaton visor-mask head: machined gunmetal-and-brass segmented cranium, sweeping porcelain brow & razor-tapered beak faceplate, eye-level circular brass ear-gears with dangling ivory charms and recessed glowing horizontal amber sensor slits", skull: AUTO_AVIAN_HEAD,
  face: Object.fromEntries(Object.entries(AVIAN_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(AVIAN_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: BEAK_EXPR, closes: true, mech: true, reach: 9.8, chassis: "brass", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
// tri-faced porcelain reliquary construct head: three distinct, clearly separated serene oval ivory porcelain masks facing S (front), E (+X right), and W (-X left) at uniform eye height, each with its own sculpted 3D nose ridge oriented outward along its face normal so profile views (W/E side masks in S/N, front mask in W/E) show matching crisp nose tips while 3/4 views (SW/SE) show both visible masks angled diagonally
const AUTO_TRIFACE_HEAD = sdf.union(
  // dark shadowed bronze core recessed behind the 3 ivory porcelain masks + unified lower neck collar bridge so masks never split into two tooth-like fangs in 3/4 view
  sdf.union(
    sdf.ellipsoid([3.65, 3.85, 4.15]).at(0, -0.65, 0.45),
    sdf.ellipsoid([3.65, 3.05, 3.95]).at(0, -1.65, -0.75),
    sdf.cylinder(2.75, 2.25).at(0, -0.25, -4.45),
    { smooth: 0.55 }
  ).paint(pure({}, (q, n) => (n[1] < -0.55 && Math.abs(q[0]) < 0.85 ? "hHY" : "Jjh"))),
  // Mask 1: Front porcelain mask (facing S / +Y) with sculpted oval cheeks and delicate outward-facing 3D nose ridge (+Y)
  sdf.union(
    sdf.ellipsoid([3.15, 2.55, 3.85]).at(0, 2.45, -0.15),
    sdf.ellipsoid([2.25, 2.25, 2.55]).at(0, 2.70, -2.05),
    sdf.capsule([0, 4.75, 0.25], [0, 5.95, -0.45], 0.44, 0.36),
    { smooth: 0.40 }
  ).mat("zsSL").part("maskF"),
  // Masks 2 & 3: Twin full-width side porcelain masks facing pure E (+X) and W (-X) at the exact same eye height as Mask 1, each with its own outward-facing 3D nose ridge (±X)
  ...[-1, 1].map((s) => sdf.union(
    sdf.ellipsoid([2.40, 3.60, 3.85]).at(s * 3.70, -0.65, -0.15),
    sdf.ellipsoid([1.95, 2.55, 2.50]).at(s * 4.00, -0.65, -2.00),
    sdf.capsule([s * 5.85, -0.25, 0.25], [s * 7.35, -0.25, -0.95], 0.44, 0.40),
    { smooth: 0.40 }
  ).mat("zsSL").part(`mask${s}`)),
  // crisp dark bronze vertical filigree dividers separating the front mask cleanly from both side masks top-to-bottom
  ...[-1, 1].map((s) => sdf.capsule([s * 2.95, 2.15, 2.85], [s * 3.15, 1.95, -3.15], 0.48, 0.40).mat("Jjh").part(`rib${s}`))
)
const TRIFACE_RUNS = {
  // S view: front mask straight-on (x=-3..+3) with wide 2px horizontal closed eyelids (SJjLjJS), flanked by W and E side masks in pure profile (their 3D noses protrude cleanly left/right with automatic outlines)
  s: {
    "-2": [[-6, "SL"], [-4, "J"], [-3, "sLL"], [0, "s"], [1, "LLs"], [4, "J"], [5, "LS"]],
    "-1": [[-6, "SL"], [-4, "J"], [-3, "SssLssS"], [4, "J"], [5, "LS"]],
    0: [[-6, "Sj"], [-4, "J"], [-3, "SJjLjJS"], [4, "J"], [5, "jS"]],
    1: [[-6, "Ss"], [-4, "J"], [-3, "SSsLsSS"], [4, "J"], [5, "sS"]],
    2: [[-5, "S"], [-4, "J"], [-2, "SSsSS"], [4, "J"], [5, "S"]],
    3: [[-2, "sSSSs"]],
  },
  // SW view (mirrored to SE): far side mask hidden; BOTH visible masks (front on left, near side on right) angled diagonally in 3/4 view strictly inside their 3D outlines
  sw: {
    "-2": [[-4, "sLLLs"], [1, "J"], [2, "sLLs"]],
    "-1": [[-4, "sSLss"], [1, "J"], [2, "ssLS"]],
    0: [[-4, "JLjJS"], [1, "J"], [2, "SJjL"]],
    1: [[-4, "sSLsS"], [1, "J"], [2, "SsLS"]],
    2: [[-4, "SSsSS"], [1, "J"], [2, "SSsS"]],
    3: [[-3, "sSs"], [1, "J"], [3, "sS"]],
  },
  // W view (mirrored to E): far side mask hidden; middle (front) mask in pure profile on the left (its 3D nose protrudes cleanly at -6 with automatic outline); near side mask straight-on (x=-2..+4), matching S's front mask (SJjLjJS)
  w: {
    "-2": [[-4, "S"], [-3, "J"], [-2, "sLL"], [1, "s"], [2, "LLs"]],
    "-1": [[-5, "LS"], [-3, "J"], [-2, "SssLssS"]],
    0: [[-5, "Sj"], [-3, "J"], [-2, "SJjLjJS"]],
    1: [[-5, "LS"], [-3, "J"], [-2, "SSsLsSS"]],
    2: [[-5, "Ss"], [-3, "J"], [-1, "SSsSS"]],
    3: [[-1, "sSSSs"]],
  },
  // NW view (mirrored to NE): only the near side mask peeks diagonally on the front cheek of the crimson veil, strictly inside its 3D outline
  nw: {
    "-2": [[-4, "sLLs"]],
    "-1": [[-4, "sLss"]],
    0: [[-4, "JLjJ"]],
    1: [[-4, "sSLs"]],
    2: [[-4, "SsS"]],
  },
  // N view: front mask hidden behind crimson veil & gilded spine; W and E side masks peek symmetrically in pure profile (their 3D noses protrude cleanly left and right)
  n: { "-1": [[-6, "LS"], [5, "SL"]], 0: [[-6, "LS"], [5, "SL"]], 1: [[-6, "Ss"], [5, "sS"]], 2: [[-5, "s"], [5, "s"]] },
}
const TRIFACE_FACE = Object.fromEntries(Object.entries(TRIFACE_RUNS).map(([v, r]) => [v, gridOf(r)]))

HEADS.auto_mask = { slot: "head", is: "a serene porcelain doll/reliquary automaton head: smooth oval ivory porcelain face, gilded brass cranium seam, tucked filigree temple rings and luminous eyes", skull: AUTO_MASK_HEAD,
  face: Object.fromEntries(Object.entries(MASK_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(MASK_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, emitMats: { [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 } }, expr: MASK_EXPR, closes: true, mech: true, reach: 8.5, chassis: "porcelain", skin: "jhH", materials: { chassis: "JjhHY zsSL", visor: KEYS.visor } }
HEADS.auto_triface = { slot: "head", is: "a tri-faced porcelain reliquary automaton head: three serene closed-eye ivory porcelain masks facing S (front), E (right), and W (left) with gilded tear-lines and filigree dividers", skull: AUTO_TRIFACE_HEAD,
  face: Object.fromEntries(Object.entries(TRIFACE_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(TRIFACE_FACE).map(([v, f]) => [v, f.anchor])),
  views: { jaw: ["k", "zsSL"] }, expr: MASK_EXPR, closes: true, mech: "metal", reach: 9.2, chassis: "gilt", skin: "jhH", materials: { chassis: "JjhHY zsSL" } }
// The wolf's faces in the face slot: its own (above), one with a scar (a pale weal through the fur over the near eye's brow
// and on down the cheek under it, the eye whole between), and an old one (its mask, the muzzle and the brows gone grey: the
// fur's mask keys mixed toward a cool grey and lightened, by color, so it greys on any fur); its eyes take `colors.eyes`
// (one bright tone). The human faces, hairs and beards are refused on it with the reason (WHY_HEAD).
const SCAR_RUNS = { s: { "-3": [[4, "L"]], "-2": [[3, "L"]], 0: [[4, "z"]], 1: [[4, "z"]] }, sw: { "-5": [[3, "L"]], "-4": [[2, "L"]], "-3": [[1, "L"]], 0: [[1, "z"]], 1: [[2, "z"]] },
  w: { "-4": [[-1, "L"]], "-3": [[-2, "L"]], 0: [[-1, "L"]], 1: [[0, "z"]] } }
const runsOver = (a, b = {}) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((y) => [y, [...(a[y] ?? []), ...(b[y] ?? [])]]))
Object.assign(FACES, {
  wolf: { is: "the wolf's own face (its approved draft)", own: true, views: HEADS.wolf.face, anchor: HEADS.wolf.anchor },
  wolfscar: { is: "the wolf's face with a scar through the near brow and down the cheek, the eye whole", ...(() => { const g = Object.fromEntries(Object.entries(WOLF_RUNS).map(([v, r]) => [v, gridOf(runsOver(r, SCAR_RUNS[v]))]))
    return { views: Object.fromEntries(Object.entries(g).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(g).map(([v, f]) => [v, f.anchor])) } })() },
  wolfold: { is: "the wolf's face grown old: the muzzle, the mask and the brows gone grey", own: true, grey: true, views: HEADS.wolf.face, anchor: HEADS.wolf.anchor },
})
for (const k of ["wolf", "wolfscar", "wolfold"]) Object.assign(FACES[k], { key: k, slot: "face", fits: { head: ["wolf"] }, materials: { fur: "JjhHY zsSL", eyes: "q" } })
for (const k of ["reptile", "frog", "skull", "rabbit", "bull", "werewolf", "bear", "panda", "automaton", "auto_veteran", "auto_botanical", "auto_dome", "auto_boiler", "auto_beak", "auto_avian", "auto_mask", "auto_triface"]) {
  FACES[k] = { key: k, slot: "face", own: true, is: `the ${k}'s own face`, views: HEADS[k].face, anchor: HEADS[k].anchor, fits: { head: [k] }, materials: HEADS[k].materials }
}
FACES.auto_visor = { key: "auto_visor", slot: "face", is: "a continuous glowing horizontal optical visor slit across the automaton faceplate",
  views: Object.fromEntries(Object.entries(AUTO_VISOR_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(AUTO_VISOR_FACE).map(([v, f]) => [v, f.anchor])),
  fits: { head: ["automaton"] }, materials: HEADS.automaton.materials }
FACES.auto_serene = { key: "auto_serene", slot: "face", is: "a serene closed-eye ivory porcelain reliquary mask with gilded vertical tear-lines",
  views: Object.fromEntries(Object.entries(MASK_SERENE_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(MASK_SERENE_FACE).map(([v, f]) => [v, f.anchor])),
  fits: { head: ["auto_mask"] }, materials: HEADS.auto_mask.materials }
FACES.bearscar = { key: "bearscar", slot: "face", is: "the bear's face with a diagonal battle scar across the brow and cheek, the eye whole",
  ...(() => { const g = Object.fromEntries(Object.entries(BEAR_RUNS).map(([v, r]) => [v, gridOf(runsOver(r, BEAR_SCAR_RUNS[v]))]))
    return { views: Object.fromEntries(Object.entries(g).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(g).map(([v, f]) => [v, f.anchor])) } })(),
  fits: { head: ["bear"] }, materials: HEADS.bear.materials }
FACES.skullglow = { key: "skullglow", slot: "face", is: "the skull's face with glowing undead pinpoints inside the dark eye sockets (colored by colors.eyes)",
  views: Object.fromEntries(Object.entries(SKULL_GLOW_FACE).map(([v, f]) => [v, f.grid])), anchor: Object.fromEntries(Object.entries(SKULL_GLOW_FACE).map(([v, f]) => [v, f.anchor])),
  fits: { head: ["skull"] }, materials: { ...HEADS.skull.materials, eyes: "q" } }
// (a color mixed toward a cool grey of its own lightness and lifted: the old wolf's mask)
const greyed = (c) => { const n = parseInt(c.slice(1), 16), v = [n >> 16, (n >> 8) & 255, n & 255], l = (v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11) * 1.12 + 14, g = [l * 0.96, l * 0.98, l * 1.04]
  return "#" + v.map((x, i) => Math.round(Math.min(255, x * 0.3 + g[i] * 0.7)).toString(16).padStart(2, "0")).join("") }
// What makes the body under it a wolf-person with no new skeleton, each a part with its slot and what it covers (a body
// names its own; a spec can leave one out with "none"); all in the fur's keys. The legs stay the family's: a wolf's hind
// legs (the hock high, the foot long, walking on its toes) are a skeleton of their own, rig3d's legs given a third bone.
const BEAST = {
  // the tail: out behind the hips from the base of the spine and down, bushy in its middle, its tip lit. Under a drape (a
  // coat's tails, a skirt, a cloak) its root is covered and it comes out through the back below the hem's top, as through
  // a slit: it hangs low enough (its tip at the knee) to show under a cloak to mid-thigh
  tail: {
    wolf: { slot: "tail", is: "a lush bushy wolf tail swelling through its mid-plume and tapering symmetrically to a fine calligraphy-brush pale tip",
      draw: (F, B) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0], back = (o, d, u) => [o[0] - j.f[0] * d, o[1] - j.f[1] * d, o[2] + u]
        // smooth arched centerline with symmetric top & bottom calligraphy-brush (fude) taper in every view including W/E profile
        const a = back(j.pelvis, 2.2 * k, 0.2), b0 = back(a, 2.6 * k, -1.7 * k), b = hung(F, b0, 0.35)
        const c0 = back(b0, 2.4 * k, -0.7 * k), c = hung(F, c0, 0.65)
        const d0 = back(c0, 2.1 * k, 0.2 * k), d = hung(F, d0, 0.88)
        const tip = hung(F, back(d0, 1.85 * k, 0.45 * k), 1)
        const plume = sdf.union(
          sdf.capsule(a, b, 1.05 * k, 1.95 * k),
          sdf.capsule(b, c, 1.95 * k, 1.85 * k),
          sdf.capsule(c, d, 1.85 * k, 1.05 * k), { smooth: 0.45 }
        ).noise({ amp: 0.12, scale: 1.5, seed: 29 })
        const brushTip = sdf.capsule(d, tip, 1.05 * k, 0.20)
        const body = sdf.union(plume, brushTip, { smooth: 0.22 }).paint((q, n) => {
          const distTip = Math.hypot(q[0] - tip[0], q[1] - tip[1], q[2] - tip[2])
          return distTip < 3.6 * k ? "zsSL" : n[2] > 0.35 ? "hHY" : "jhH"
        })
        return { tail: [body] }
      } },
    cat: { slot: "tail", is: "a sleek slender feline tail sweeping back in a graceful S-curve with a full rounded upward-hooked tip",
      draw: (F, B) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0]
        // in straight back view (N, j.f[1] ~ 1), curl clearly out past the hip so the feline S-hook silhouettes cleanly instead of a 1px vertical strip
        const bv = Math.max(0, (j.f[1] - 0.85) / 0.15)
        const back = (o, d, u, s = 0) => [o[0] - j.f[0] * d + j.r[0] * (s * bv), o[1] - j.f[1] * d + j.r[1] * (s * bv), o[2] + u]
        const a = back(j.pelvis, 2.0 * k, 0.2), b0 = back(a, 3.0 * k, -1.75 * k, 2.1 * k), b = hung(F, b0, 0.35)
        const c0 = back(b0, 3.2 * k, -0.2 * k, 3.1 * k), c = hung(F, c0, 0.65)
        const d0 = back(c0, 2.0 * k, 2.85 * k, 1.45 * k), d = hung(F, d0, 0.88)
        const tip = hung(F, back(d0, -0.85 * k, 2.55 * k, -1.1 * k), 1)
        const body = sdf.union(
          sdf.capsule(a, b, 0.84 * k, 0.8 * k),
          sdf.capsule(b, c, 0.8 * k, 0.8 * k),
          sdf.capsule(c, d, 0.8 * k, 0.78 * k),
          sdf.capsule(d, tip, 0.78 * k, 0.7 * k), { smooth: 0.42 }
        ).paint((q, n) => (n[2] > 0.28 ? "hHY" : "jhH"))
        return { tail: [body] }
      } },
    rabbit: { slot: "tail", is: "a plump multi-tufted fluffy rabbit cottontail bobbing proudly at the base of the spine",
      draw: (F, B, P, W) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0], at = hung(F, [j.pelvis[0] - j.f[0] * (4.1 * k), j.pelvis[1] - j.f[1] * (4.1 * k), j.pelvis[2] + 0.55], 0.6)
        const off = (d, s, u) => [at[0] - j.f[0] * d + j.r[0] * s, at[1] - j.f[1] * d + j.r[1] * s, at[2] + u]
        // on human-headed bunny folk, match hair/ear fur tones so skin tone doesn't tint the cottontail; on beast heads, use pale mask fur
        const hi = W?.hair ? "hHY" : "sSL", lo = W?.hair ? "jhH" : "zsS"
        const puff = sdf.union(
          sdf.ellipsoid([1.95 * k, 2.1 * k, 2.0 * k]).at(at),
          sdf.sphere(1.25 * k).at(off(0.65 * k, 0, 0.85 * k)),
          sdf.sphere(1.15 * k).at(off(0.45 * k, -0.85 * k, -0.25 * k)),
          sdf.sphere(1.15 * k).at(off(0.45 * k, 0.85 * k, -0.25 * k)), { smooth: 0.55 }
        ).noise({ amp: 0.14, scale: 1.8, seed: 13 }).paint((q, n) => (n[2] < -0.25 ? lo : hi))
        return { tail: [puff] }
      } },
    reptile: { slot: "tail", is: "a heavy muscular scaled lizard/dragon tail with pale belly scales and dorsal ridge scutes tapering to a whip point",
      draw: (F, B) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0], back = (o, d, u) => [o[0] - j.f[0] * d, o[1] - j.f[1] * d, o[2] + u]
        const a = back(j.pelvis, 1.6 * k, 0.2), b0 = back(a, 3.2 * k, -2.5 * k), b = hung(F, b0, 0.3)
        const c0 = back(b0, 3.3 * k, -2.1 * k), c = hung(F, c0, 0.6)
        const d0 = back(c0, 2.9 * k, 0.0), d = hung(F, d0, 0.85)
        const tip = hung(F, back(d0, 2.1 * k, 1.45 * k), 1)
        const main = sdf.union(
          sdf.capsule(a, b, 2.12 * k, 1.55 * k),
          sdf.capsule(b, c, 1.55 * k, 1.02 * k),
          sdf.capsule(c, d, 1.02 * k, 0.58 * k),
          sdf.capsule(d, tip, 0.58 * k, 0.32), { smooth: 0.5 }
        ).paint((q, n) => (n[2] < -0.25 ? "zsSL" : n[2] > 0.45 ? "hHY" : "jhH"))
        // graduated dorsal ridge scutes hugging the upper tail spine (echoing the reptile head crest)
        const sp = (p0, p1, t, r0, len) => {
          const base = lerp(p0, p1, t)
          return sdf.capsule(base, [base[0] - j.f[0] * (len * 0.75), base[1] - j.f[1] * (len * 0.75), base[2] + len], r0, 0.38).mat("zsSL")
        }
        const spines = [sp(a, b, 0.58, 0.72 * k, 1.45 * k), sp(b, c, 0.5, 0.58 * k, 1.18 * k), sp(c, d, 0.4, 0.46 * k, 0.92 * k)]
        return { tail: [main, ...spines] }
      } },
    bull: { slot: "tail", is: "a slender bovine tail sweeping out in a soft S-flick behind the upper thighs to a pointed dark fur brush tuft",
      draw: (F, B) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0]
        // in straight back view (N), flick sideways past the right hip at mid-thigh height (never hanging straight down like a third leg)
        const bv = Math.max(0, (j.f[1] - 0.85) / 0.15)
        const back = (o, d, u, s = 0) => [o[0] - j.f[0] * d + j.r[0] * (s * bv), o[1] - j.f[1] * d + j.r[1] * (s * bv), o[2] + u]
        const a = back(j.pelvis, 2.1 * k, 0.35), b0 = back(a, 2.6 * k, -1.6 * k, 1.8 * k), b = hung(F, b0, 0.35)
        const c0 = back(b0, 2.4 * k, -1.2 * k, 2.5 * k), c = hung(F, c0, 0.68)
        const d0 = back(c0, 1.7 * k, 0.55 * k, 1.5 * k), d = hung(F, d0, 0.9)
        const tip = hung(F, back(d0, 1.65 * k, 0.95 * k, 1.15 * k), 1)
        const cord = sdf.union(
          sdf.capsule(a, b, 0.52 * k, 0.40 * k),
          sdf.capsule(b, c, 0.40 * k, 0.35 * k),
          sdf.capsule(c, d, 0.35 * k, 0.34 * k), { smooth: 0.3 }
        ).mat("jhHY")
        // compact pointed teardrop brush tuft (like a small dark calligraphy tip, never a bulky hoof-like club)
        const tuft = sdf.union(
          sdf.capsule(c, d, 0.36 * k, 0.96 * k),
          sdf.capsule(d, tip, 0.96 * k, 0.22), { smooth: 0.24 }
        ).paint((q, n) => (n[2] > 0.45 ? "jhH" : "Jjh"))
        return { tail: [cord, tuft] }
      } },
    devil: { slot: "tail", is: "a fine delicate demon/tiefling whip tail sweeping past robes and below batwings to a crisp barbed spade tip",
      draw: (F, B) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0]
        const bv = Math.max(0, (j.f[1] - 0.85) / 0.15)
        const back = (o, d, u, s = 0) => [o[0] - j.f[0] * d + j.r[0] * (s * bv), o[1] - j.f[1] * d + j.r[1] * (s * bv), o[2] + u]
        const a = back(j.pelvis, 2.0 * k, 0.0), b0 = back(a, 3.5 * k, -2.6 * k, 1.5 * k), b = hung(F, b0, 0.35)
        const c0 = back(b0, 3.5 * k, -0.5 * k, 2.3 * k), c = hung(F, c0, 0.68)
        const d0 = back(c0, 2.3 * k, 1.7 * k, 1.3 * k), d = hung(F, d0, 0.9)
        const tip = hung(F, back(d0, 1.35 * k, 1.4 * k, 0.7 * k), 1)
        const whip = sdf.union(
          sdf.capsule(a, b, 0.46 * k, 0.38 * k),
          sdf.capsule(b, c, 0.38 * k, 0.35 * k),
          sdf.capsule(c, d, 0.35 * k, 0.33 * k),
          sdf.capsule(d, tip, 0.33 * k, 0.3 * k), { smooth: 0.24 }
        ).mat("zsSL")
        // sleek delicate 3D crossed barbed spade arrowhead matched to the fine whip cord
        const U = unit([tip[0] - d[0], tip[1] - d[1], tip[2] - d[2]])
        const fr1 = frame(tip, U, unit([j.r[0] * 0.7 + UP[0] * 0.7, j.r[1] * 0.7 + UP[1] * 0.7, 0.7]))
        const fr2 = frame(tip, U, fr1.N)
        const sc = 0.7 + 0.18 * k
        const SPADE = [[-1.0 * sc, -1.55 * sc], [0.15 * sc, -1.15 * sc], [2.6 * sc, 0], [0.15 * sc, 1.15 * sc], [-1.0 * sc, 1.55 * sc], [-0.1 * sc, 0]]
        const spadePaint = (t, s) => (Math.abs(s) < 0.45 * sc && t > -0.1 * sc ? "zsSL" : "zsS")
        const spade = sdf.union(slab(fr1, SPADE, 0.32 * sc, spadePaint), slab(fr2, SPADE, 0.32 * sc, spadePaint), { smooth: 0.18 })
        return { tail: [whip, spade] }
      } },
    bear: { slot: "tail", is: "a short, round, stubby tufted bear bobtail perched low at the base of the spine in the bear's fur",
      draw: (F, B) => {
        const { j } = F, k = rOf(B).body[0] / dress.r.body[0]
        const at = hung(F, [j.pelvis[0] - j.f[0] * (4.2 * k), j.pelvis[1] - j.f[1] * (4.2 * k), j.pelvis[2] - 0.1], 0.45)
        const off = (d, s, u) => [at[0] - j.f[0] * d + j.r[0] * s, at[1] - j.f[1] * d + j.r[1] * s, at[2] + u]
        const stub = sdf.union(
          sdf.ellipsoid([1.45 * k, 1.55 * k, 1.45 * k]).at(at),
          sdf.sphere(0.95 * k).at(off(0.45 * k, 0, -0.35 * k)),
          sdf.sphere(0.85 * k).at(off(0.35 * k, 0, 0.4 * k)),
          { smooth: 0.45 }
        ).noise({ amp: 0.12, scale: 1.8, seed: 47 }).paint(pure({}, (q, n) => (n[2] > 0.35 ? "hHY" : "jhH")))
        return { tail: [stub] }
      } },
  },
  // the mane: the neck's fur in a collar where it meets the shoulders, over a shirt's collar and a coat's, under the head's
  // ruff; a dark row under its edge where it lies on the cloth, strokes down its fall
  mane: {
    wolf: { slot: "mane", is: "a wolf's shaggy neck and shoulder mane draping over the collar and upper back", covers: ["the collar"],
      // (over armor: a layer over the outermost the new pieces put round the trunk)
      draw: (F, B, P, W) => {
        const m = Math.max(3.2, outerOf(W) + 0.5), z0 = F.top - 1.35, z1 = F.top + 1.85
        return { mane: F.wrap(z0, z1, pure({ m, z0, z1, share }, (z, a) => {
          const t = share(z, z0, z1), backTuft = Math.abs(a) > 1.65 ? 1.15 * Math.sin(Math.PI * t) : 0
          return (t < 0.45 ? m : m - (m - 0.9) * ((t - 0.45) / 0.55)) + backTuft
        }), { keep: pure({}, (h, a) => h > 0.14 || Math.sin(a * 10 + 0.4) > -0.18), paint: (h, a, out) => (!out ? "j" : h < 0.2 ? "Jj" : Math.abs(Math.sin(a * 5)) < 0.28 ? "jhH" : "hHY") }) }
      } },
    bull: { slot: "mane", is: "a thick shaggy bovine shoulder/neck mane and humped upper back traps", covers: ["the collar"],
      draw: (F, B, P, W) => {
        const m = Math.max(3.6, outerOf(W) + 0.65), z0 = F.top - 2.0, z1 = F.top + 3.0
        return { mane: F.wrap(z0, z1, pure({ m, z0, z1, share }, (z, a) => {
          const t = share(z, z0, z1), hump = Math.abs(a) > 1.45 ? 2.5 * Math.sin(Math.PI * t) : 0
          return (t < 0.45 ? m : m - (m - 1.4) * ((t - 0.45) / 0.55)) + hump
        }), { keep: pure({}, (h, a) => h > 0.14 || Math.sin(a * 9 + 0.5) > -0.15), paint: (h, a, out) => (!out ? "J" : h < 0.2 ? "Jj" : Math.abs(Math.sin(a * 5)) < 0.28 ? "Jjh" : "jhH") }) }
      } },
    bear: { slot: "mane", is: "a compact, tidy ursine neck fur collar blending the bear head cleanly into the garment neckline without overwhelming the chest", covers: ["the collar"],
      draw: (F, B, P, W) => {
        const m = Math.max(1.85, outerOf(W) + 0.18), z0 = F.top - 0.9, z1 = F.top + 1.8
        return { mane: F.wrap(z0, z1, pure({ m, z0, z1, share }, (z, a) => {
          const t = share(z, z0, z1), neckFull = (Math.abs(a) > 1.4 ? 0.35 : 0.18) * Math.sin(Math.PI * t)
          return (t < 0.45 ? m : m - (m - 1.1) * ((t - 0.45) / 0.55)) + neckFull
        }), { keep: pure({}, (h, a) => h > 0.14 || Math.sin(a * 11 + 0.3) > -0.1), paint: pure({}, (h, a, out) => (!out ? "j" : h < 0.2 ? "Jj" : Math.abs(Math.sin(a * 6)) < 0.24 ? "Jjh" : "jhHY")) }) }
      } },
  },
  // clawed paws in the hands' place: shaggy furry wrist cuff, broad clawed paw, darker claw tips
  hands: {
    wolf: { slot: "hands", is: "a wolf's clawed paws in the hands' place, furred with shaggy cuffs and dark claws", covers: ["the bare hands"],
      draw: (F, B, P) => {
        const { j, R } = F
        j.arms.forEach((A, i) => {
          const far = i === F.farArm, d = unit(A.hand.map((v, e) => v - A.elbow[e])), at = (l) => A.hand.map((v, e) => v + d[e] * l)
          const cuff = j.limb(at(-1.3), at(0.1), R.arm[2] * 1.18, R.hand * 1.05, dim("jhH", far))
          const paw = j.limb(at(-0.2), at(1.95 * R.hand), R.hand * 1.12, R.hand * 1.24, (h) => (h > 0.72 ? (far ? "kJ" : "Jj") : dim("hHY", far)))
          P[`arm${i}`][2] = sdf.union(fieldOf(cuff), fieldOf(paw))
        })
        return {}
      } },
    bear: { slot: "hands", is: "broad, chunky clawed ursine paws with plush furry forearm cuffs and sturdy dark claws", covers: ["the bare hands"],
      draw: (F, B, P) => {
        const { j, R } = F
        j.arms.forEach((A, i) => {
          const far = i === F.farArm, d = unit(A.hand.map((v, e) => v - A.elbow[e])), at = (l) => A.hand.map((v, e) => v + d[e] * l)
          const cuff = j.limb(at(-1.6), at(0.15), R.arm[2] * 1.26, R.hand * 1.2, dim("jhH", far))
          const paw = j.limb(at(-0.15), at(2.05 * R.hand), R.hand * 1.28, R.hand * 1.38, (h) => (h > 0.74 ? (far ? "kJ" : "Jj") : dim("jhHY", far)))
          P[`arm${i}`][2] = sdf.union(fieldOf(cuff), fieldOf(paw))
        })
        return {}
      } },
  },
}
const BEASTLY = Object.keys(BEAST)

// ---------------------------------------------------------------- what a hand holds, what the hip and the back carry
// A thing is a part of the figure as a garment is: modeled in 3D on the joints of the pose (the fist, the forearm, the
// belt, the back), so surface() draws each pixel of it in front of the body or behind it by its depth, in every view, as
// it does a sleeve; no table says what is drawn over what. (The head is stamped over the body by hand: rig3d's `over`
// keeps a thing over it where the thing is nearer, a spear's head past the cheek, a pack's top over the nape.) Each says:
// - its slots: `held` the main hand (the right), `off` the other, `hip` hung from the belt, `back` on the back; a thing a
//   slot, so a quiver and a pack, both on the back, are one or the other;
// - the `hands` it takes: a two-handed thing (a quarterstaff, the woodcutter's axe, a bow: one hand holds it, the other
//   draws or works it) leaves the other hand empty; what else it excludes (`excl`) and why;
// - its grip standing (GRIPS): the arm's pose by rule for its kind of grip, given to the skeleton (fitMove scales it to
//   the body as it does the idle's), and the thing made on the fist (the fist's middle on its grip: the shaft through
//   it), on the forearm (a shield) or hung from it (a lantern); a staff's and a spear's foot on the ground, an axe's head;
// - its size by its bearer's body (`size`): a tool made for his hand and reach, by his arm (the shoulder to the fist), his
//   hand's height over the ground, his height or his trunk (measure());
// - its materials, each its own colors: `wood`, `steel` (a blade's, a head's: the helms' metals), `fit` (its fittings: a
//   guard, a pommel, a rim, ferrules), `gear` (leather), `face` (a shield's), `pack` (canvas), `gem`, `fletch`;
// - the bodies it fits: every one (a wolf's paws close on a shaft as hands do), by these rules and no code for a body.
// The hip's things hang from the belt (a spec with none: the thing brings its own), just outside what is worn there, found
// by going out from the hips until the clothes end (onTop()); the back's lie on what is outermost there (over a cloak,
// a hood's cowl, the mane), their straps over the shoulders. The sword's scabbard holds the sword unless a hand holds it
// (one rule: the sword in the hand, the scabbard empty, its mouth dark). Metal as the helmets' (its four tones and a
// glint; a blade's one light along its edge), wood its grain a tone along it, leather two tones and a dark band.
pal({ β: "#301e14", γ: "#5c3c24", δ: "#8c6038", ε: "#ba8c54", ζ: "#1c202e", η: "#3c4456", θ: "#6b7481", λ: "#abafb0", μ: "#f6f4ec",
  ξ: "#5c381a", π: "#95642c", σ: "#ce9c4c", φ: "#301c12", ψ: "#4d3020", ω: "#865631", ς: "#aa7646", Γ: "#4c1418", Δ: "#701e24", Θ: "#aa343c", Λ: "#d2624e",
  Ξ: "#3c2e20", Π: "#5c4832", Σ: "#806848", Φ: "#a28862", Ψ: "#203c8c", Ω: "#4282e2", 9: "#aae2ff", 0: "#aaa69e", "§": "#eeeae0",
  "¤": "#a8360e", "¶": "#f5821f", "£": "#ffeb99", "¥": "#eae4ce" })
Object.assign(KEYS, { wood: "βγδε", steel: "ζηθλμ", fit: "ξπσ", gear: "φψως", face: "ΓΔΘΛ", pack: "ΞΠΣΦ", gem: "ΨΩ9", fletch: "0§" })
const WOOD = KEYS.wood, STEEL = KEYS.steel.slice(0, 4), FIT = KEYS.fit, GEAR = KEYS.gear, FACE = KEYS.face, PACK = KEYS.pack, GLOW = "¤¶", FLAME = "£", STRING = "¥"
// a thing's colors by material: the woods (dark to light), the gems, the fittings (a metal's four tones but the glint)
const WOODS = { ash: ["#301e14", "#5c3c24", "#8c6038", "#ba8c54"], oak: ["#24160e", "#46301c", "#6e4c2c", "#97703f"], pale: ["#3e2c1c", "#6e5234", "#a07e52", "#ccb07c"], ebony: ["#141012", "#2a2026", "#43363a", "#66565a"] }
const GEMS = { azure: ["#203c8c", "#4282e2", "#aae2ff"], aqua: ["#1b667c", "#42b8d4", "#aef0f8"], ember: ["#7a2010", "#e25c20", "#ffd47c"], verdant: ["#165030", "#40ae5c", "#baf0a2"], amethyst: ["#4a1e72", "#9a4ee0", "#e6c4ff"], ivory: ["#a6926c", "#e8dcbe", "#fffcf2"] }
const FITS = Object.fromEntries(Object.entries(METALS).map(([k, v]) => [k, v.slice(0, 4)]))
// each color slot's table of ramps (the others' RAMPS); the leathers' the hats' (RAMPS and the straw: a boot, a belt or an
// apron takes any color a hat does)
const TABLES = { helm: METALS, hat: HAT_RAMPS, steel: METALS, fit: FITS, wood: WOODS, gem: GEMS, gear: HAT_RAMPS, feet: HAT_RAMPS, belt: HAT_RAMPS, apron: HAT_RAMPS, horns: HORN_RAMPS, wings: WING_RAMPS, visor: GEMS }
// the armor's: a metal, a leather or a cloth (a 4-tone ramp on five keys takes its darkest twice), a fur
const ARMORS = { ...HAT_RAMPS, ...METALS, porcelain: ["#4a3c2c", "#847866", "#bcb2a0", "#e2dac8", "#f6f2e6"], fur: ["#2a1e16", "#4e3a28", "#7a6044", "#a88a64"], greyfur: ["#26242a", "#48454c", "#757070", "#a49c94"], whitefur: ["#4a4650", "#7c7884", "#b4b0b4", "#e2ddd6"] }
for (const s of ["mail", "plate", "shoulders", "arms", "hands", "shins"]) TABLES[s] = ARMORS
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
const UP = [0, 0, 1]
// metal by how it faces (the helmets' bands): the top lit, a dark band turning from the sky, the lower turn lighter again
const STEEL_BY = pure({ STEEL }, (q, n) => (n[2] > 0.74 ? STEEL.slice(2) : n[2] > 0.34 ? STEEL.slice(1, 3) : n[2] > -0.05 ? STEEL.slice(0, 2) : STEEL.slice(1, 3)))
// a thing's own frame: o its origin, U along it, E across it (its edges' way), N its face's (U x E); at(t, s, w) a point
// in it, tsw(q) a point's place in it
const frame = (o, U, E) => {
  U = unit(U); E = unit(E.map((v, e) => v - U[e] * dot3(E, U)))
  const N = cross(U, E)
  return { o, U, E, N, at: (t, s = 0, w = 0) => o.map((v, e) => v + U[e] * t + E[e] * s + N[e] * w), tsw: (q) => { const r = q.map((v, e) => v - o[e]); return [dot3(r, U), dot3(r, E), dot3(r, N)] } }
}
// a field in a thing's frame, d(t, s, w) inside its box [t0, t1], [s0, s1], [w0, w1], painted by (t, s, w, n)
const inFrame = (fr, [t0, t1], [s0, s1], [w0, w1], d, paint) => {
  const pts = [t0, t1].flatMap((t) => [s0, s1].flatMap((s) => [w0, w1].map((w) => fr.at(t, s, w))))
  const dist = asPure({ ox: fr.o[0], oy: fr.o[1], oz: fr.o[2], Ux: fr.U[0], Uy: fr.U[1], Uz: fr.U[2], Ex: fr.E[0], Ey: fr.E[1], Ez: fr.E[2], Nx: fr.N[0], Ny: fr.N[1], Nz: fr.N[2], d }, (x, y, z) => {
    const rx = x - ox, ry = y - oy, rz = z - oz
    return d(rx * Ux + ry * Uy + rz * Uz, rx * Ex + ry * Ey + rz * Ez, rx * Nx + ry * Ny + rz * Nz)
  })
  return sdf.field(dist, [0, 1, 2].map((e) => Math.min(...pts.map((q) => q[e])) - 0.5), [0, 1, 2].map((e) => Math.max(...pts.map((q) => q[e])) + 0.5))
    .paint((q, n) => paint(...fr.tsw(q), n))
}
// the signed distance to a polygon of [t, s] (inside below 0)
const inPoly = pure({}, (P, u, v) => {
  let d = Infinity, inside = false
  for (let i = 0, k = P.length - 1; i < P.length; k = i++) {
    const a0 = P[k][0], a1 = P[k][1], b0 = P[i][0], b1 = P[i][1], e0 = b0 - a0, e1 = b1 - a1, w0 = u - a0, w1 = v - a1, h = Math.max(0, Math.min(1, (w0 * e0 + w1 * e1) / (e0 * e0 + e1 * e1)))
    d = Math.min(d, Math.hypot(w0 - e0 * h, w1 - e1 * h))
    if ((a1 > v) !== (b1 > v) && u < (e0 * (v - a1)) / e1 + a0) inside = !inside
  }
  return inside ? -d : d
})
// a flat thing cut to an outline in its frame, th px either side of its plane (`bow`: its face bowed out that far at
// its middle across)
const slab = (fr, poly, th, paint, bow = 0) => {
  const ts = poly.map((q) => q[0]), ss = poly.map((q) => q[1]), w = Math.max(...ss.map(Math.abs)) || 1
  return inFrame(fr, [Math.min(...ts), Math.max(...ts)], [Math.min(...ss), Math.max(...ss)], [Math.min(-th, bow - th), Math.max(th, bow + th)], pure({ poly, th, bow, w, inPoly }, (t, s, q) => Math.max(inPoly(poly, t, s), Math.abs(q - bow * (1 - (s / w) ** 2)) - th)), paint)
}
const rod = (fr, t0, t1, r0, r1, paint) => sdf.capsule(fr.at(t0), fr.at(t1), r0, r1).paint((q, n) => paint(...fr.tsw(q), n))
// The body's measures a thing's size follows: the arm (the shoulder to the fist), the hand's height over the ground at
// rest, the height, the trunk and the thigh, the hand's and the chest's thickness
const measure = (B) => {
  const b = B.body, R = rOf(B), arm = b.upper + b.fore
  return { arm, hz: b.hip + b.torso + b.shoulders[2] - 0.97 * arm, h: b.h ?? b.hip + b.torso + b.neck + R.head, torso: b.torso, thigh: b.thigh, hand: R.hand, chest: R.body[1] }
}
// The arm's pose by the kind of grip, standing (the hand from the shoulder [forward, out, up], the medium body's px, as
// the idle's [0, 1, -7]): a blade or a mace low at the side, the point down and a little forward; an axe resting its head
// on the ground by the foot, the hand on its haft's end; a staff or a spear upright, the forearm forward, its foot on the
// ground beside the foot; a bow by its grip a little before the body, upright; a shield on the forearm, out at the side
// it guards; a lantern hung from the fist held out before the body
const GRIPS = { low: [0.9, 1.4, -6.4], rest: [1.8, 2.2, -5.8], upright: [2.4, 1.6, -4.4], bow: [2.2, 1.5, -5.6], shield: [1.4, 2.3, -5.4], hang: [3.6, 1.6, -3.8], can: [2.0, 3.6, -5.4], bloom: [5.2, 2.8, -2.4], balance: [4.2, 5.1, 1.4], poise: [3.6, 5.0, 2.2], tray: [1.5, 4.4, -1.6], utensil: [1.6, 4.4, -1.6], read: [4.1, -1.35, -4.45] }
// In motion (a walk), each grip keeps a share of the arm's swing (the hand's way from its rest, the idle's [0, ±1, -7]),
// given to the thing as `swing`: a blade or a mace low at the side swings with the arm, its point with the forearm; a
// staff or a spear goes as a walking staff, the hand forward with it, its foot stepping with the foot across from the
// hand (on the ground as it is planted, lifted and swung through as it steps); a bow by its grip a little; a shield on
// the forearm hardly (it guards); a lantern swings from the fist, its body a frame behind it. A thing held in both hands
// (`carry`: the woodcutter's axe off its rest) is carried on one line in both (rig3d's grip), its ends by the body.
// The fighting moves (below: fightMove) put each hand where their frame says, the thing on it by the frame's `hold`, and
// set the anchors a game reads in their `draw`, as the traveler's cast sets its "hand".
const SWING = { low: 0.4, upright: 0.55, bow: 0.4, shield: 0.25, hang: 0.6, can: 0.35, bloom: 0.18, balance: 0.08, poise: 0.12, tray: 0, utensil: 0, rest: 0, read: 0.06 }
const REST = [[0, -1, -7], [0, 1, -7]]
const gripMove = (M, W) => {
  const g = [W.off?.grip ?? (W.held?.bothGrip ? W.held.grip : undefined), W.held?.grip]
  if (!g[0] && !g[1]) return M
  const carry = [W.off?.carry, W.held?.carry].find(Boolean)
  return { ...M, pose: (i, h) => {
    const p = M.pose(i, h), at = (k) => [GRIPS[g[k]][0], (k ? 1 : -1) * GRIPS[g[k]][1], GRIPS[g[k]][2]], d = p.hands.map((q, k) => q.map((v, e) => v - REST[k][e]))
    // (still: the grips as they stand)
    if (!d.some((q) => q.some((v) => v))) return { ...p, hands: p.hands.map((q, k) => (g[k] ? at(k) : q)) }
    // (a walking staff's hand follows its foot half the way: the shaft leans half as much, its foot still planted)
    const swing = d.map((q, k) => q.map((v, e) => v * (g[k] ? SWING[g[k]] : 1) + (g[k] === "upright" && e === 0 ? 0.5 * p.feet[1 - k][0] : 0)))
    return { ...p, swing, hands: p.hands.map((q, k) => (g[k] ? at(k).map((v, e) => v + swing[k][e]) : q)), ...(carry ? { grip: carry } : {}) }
  } }
}
// the fist's middle (the hand's mitten, on from the wrist along the forearm), where a grip passes through it
const fistOf = (F, A) => { const d = unit(A.hand.map((v, e) => v - A.elbow[e])); return A.hand.map((v, e) => v + d[e] * 0.7 * F.R.hand) }
// a way in the body's frame: forward, out (to the side the arm is on), up
const toward = (j, fw, out, u, sd) => unit([0, 1, 2].map((e) => j.f[e] * fw + j.r[e] * out * sd + UP[e] * u))
// the point on the spine at a height; the point just outside what the figure wears from `from` out along `way` (its
// trunk, its clothes, a cloak), the parts `skip` names left out (the arms, a tail): where a thing hung on it lies
const spineAt = (j, z) => { const t = (z - j.pelvis[2]) / (j.chest[2] - j.pelvis[2]); return [j.pelvis[0] + (j.chest[0] - j.pelvis[0]) * t, j.pelvis[1] + (j.chest[1] - j.pelvis[1]) * t, z] }
const onTop = (P, from, way, skip) => {
  const all = sdf.union(...Object.entries(P).filter(([k]) => !skip.test(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v]).map((q) => q.field ?? q)).filter((q) => typeof q?.dist === "function"))
  let t = 0
  for (let d = all.dist(from); d < 0.2 && t < 14; d = all.dist(from.map((v, e) => v + way[e] * t))) t += Math.max(0.15, -d * 0.6)
  return from.map((v, e) => v + way[e] * t)
}
const SKIP = { hip: /^(arm|sleeve|coatarm|mailarm|pauldron|cloak|tail)/, back: /^(arm|sleeve|coatarm|mailarm|tail)/ }
// a strap over the outermost garment round the trunk (a cloak's at its sides and back, where it covers), where keep(a,
// z) says (a band across the chest from a shoulder, two over the shoulders)
const strap = (F, W, keep) => {
  const n0 = 0.7 + Math.max(1, W.over ? (typeof W.over.n === "function" ? W.over.n(W) : W.over.n ?? 2.5 + lift(W)) : 0, W.apron ? W.apron.n ?? 3.5 : 0, W.mane ? 3 : 0, outerOf(W)), z0 = F.waist - 1.2, z1 = F.top + 0.3
  return F.wrap(z0, z1, pure({ hasCloak: !!W.cloak, n0 }, (z, a) => (hasCloak && Math.abs(a) > 1.3 ? Math.max(n0, 4.7) : n0)), { keep: asPure({ keep, z0, dz: z1 - z0 }, (h, a) => keep(a, z0 + h * dz)), paint: (h, a, out) => (out ? GEAR.slice(1) : GEAR[0]) })
}
// a blade: the grip through the fist along U, the pommel over it, the guard across, the blade to its point (its edge
// toward E lit: a blade's one light)
const blade = (fr, h, L, bw, guard, tip, X) => {
  const t0 = 1.1 * h + 0.25, tp = -(1.1 * h + 0.45)
  // (its anchors for a fighting move's draw: the point, the hit point two thirds out, the steel's span from the fist)
  if (X) Object.assign(X, { tip: fr.at(t0 + L), hit: fr.at(t0 + 0.7 * L), U: fr.U, span: [t0 + 0.4 * L, t0 + L] })
  return [rod(fr, tp, t0, 0.42, 0.42, () => GEAR.slice(0, 3)), sdf.sphere(0.6).at(fr.at(tp - 0.35)).mat(FIT), sdf.capsule(fr.at(t0, -guard), fr.at(t0, guard), 0.45).mat(FIT),
    slab(fr, [[t0, -bw], [t0 + L - tip * bw, -bw], [t0 + L, 0], [t0 + L - tip * bw, bw], [t0, bw]], 0.3, (t, s) => (s > bw - 0.55 ? STEEL[3] : STEEL.slice(0, 3)))]
}
// the body's measures to each thing's (px): the sword's blade 1.45 arms (about 0.3 of its bearer's height on every body:
// a dwarf's a real sword for him, not shortened to clear the ground: its low hold tilts it forward instead)
const swordLen = (M) => 1.45 * M.arm
// The sword, drawn to read as one at 8-15 px of blade in a 34 px figure's hand. What carries it there: the cross of the
// guard and the blade (the guard a bar a px thick standing out two px and more past the blade on both sides, in the
// fittings' warm metal against the steel's cool); the pommel a knob past the fist, the grip between them dark, wrapped a
// band a px; the blade straight, two px wide at the guard, narrowing toward its point, its edge's light along one side and
// its flat's tone beside it (flat to the eye a lit plate; edge on a thin bright line). No fuller: it needs a px of flat
// between two edges, three px, and three px is a cleaver at this length. Its frame (frame()): t from the fist's middle
// toward the point, s across to its edges, w through its flat.
// (the hilt: the guard at t0, the grip from tp to it, the pommel past tp; its parts each its own tones: the fittings' metal
// lit on top, the leather's wrap its dark and its mid tone by turns)
const hilt = (fr, h, t0, tp) => {
  const gl = 1.25 * h + 1, wrap = (t) => (Math.floor((t - tp) * 1.3) % 2 ? GEAR.slice(0, 2) : GEAR.slice(1, 3))
  return [sdf.capsule(fr.at(t0, -gl), fr.at(t0, gl), 0.6).mat(FIT), ...[-1, 1].map((s) => sdf.sphere(0.66).at(fr.at(t0 - 0.12, s * gl)).mat(FIT)),
    rod(fr, tp, t0, 0.5, 0.45, wrap), sdf.sphere(0.82).at(fr.at(tp - 0.6)).mat(FIT)]
}
// (the blade: bw its half-width at the guard, narrowing to 0.75 of it where the point begins, the point three times that
// long; a lens across, thin at its edges. Its tones in bands along it, each its own (a tone stepped by the light across a
// lens two px wide breaks into speckle, and so do three bands in two px): its half toward E the edge's light (the edge
// that leads a swing; forward, held low), the other half the flat's mid tone (not its dark: a dark flat is a dark bar);
// an edge seen end on its light; its glint two px of the edge's light a third of the way out, placed by rule, not by the
// light's mirror: on a flat edge that would be all of it or none)
const swordBlade = (fr, t0, L, bw) => {
  const b1 = 0.75 * bw, tp = t0 + L - 3 * b1, half = (t) => (t < tp ? bw + ((b1 - bw) * (t - t0)) / (tp - t0) : (b1 * (t0 + L - t)) / (t0 + L - tp))
  const P = [[t0, -bw], [tp, -b1], [t0 + L, 0], [tp, b1], [t0, bw]]
  return inFrame(fr, [t0, t0 + L], [-bw, bw], [-0.4, 0.4], pure({ P, bw, inPoly }, (t, s, w) => Math.max(inPoly(P, t, s), Math.abs(w) - 0.36 * (1 - 0.5 * (s / bw) ** 2))), (t, s, w, n) => {
    const e = half(t)
    const lit = Math.abs(dot3(n, fr.E)) > 0.6 || s > Math.max(-0.1, e - 1)
    return lit && Math.abs(t - t0 - 0.3 * L) < 0.8 ? KEYS.steel[4] : lit ? STEEL[3] : STEEL[2]
  })
}
// (low: point down and a little forward; swung, its point turned with the forearm, the hand's way forward over the arm;
// a thing whose point would reach the ground from the hand (`reach`, its point's way from the fist) tilted further
// forward until it clears it by a px and a half)
const LOW = (X, reach) => {
  const fw = X.sw ? Math.tan(Math.atan(0.42) + (0.5 * X.sw[0]) / X.M.arm) : 0.42, least = reach ? Math.acos(Math.min(1, Math.max(0, (X.G[2] - 1.4) / reach))) : 0
  return frame(X.G, toward(X.j, least > Math.atan(fw) ? Math.tan(least) : fw, 0.1, -1, X.sd), X.j.f)
}
// (upright: through the fist, leaning out at the top as a hand at rest holds it, its foot on the ground a little in from
// the fist: a spear held in the near hand crosses the cheek in a front diagonal, not the middle of the face; walking, its
// foot where the foot across from the hand is, forward and up, and the shaft from there through the fist)
const UPRIGHT = (X, E) => {
  const U = toward(X.j, -0.05, 0.12, 1, X.sd), k = X.G[2] / U[2], foot = X.G.map((v, e) => v - U[e] * k)
  if (!X.step) return frame(foot, U, E)
  const at = foot.map((v, e) => v + X.j.f[e] * X.step[0] + (e === 2 ? X.step[1] : 0))
  return frame(at, unit(X.G.map((v, e) => v - at[e])), E)
}
// In a fighting move (FIGHT, below) the pose says how each hand holds its thing (`hold`): a blade's, a mace's, a staff's or
// a spear's way from the fist (`aim` [forward, out, up] in the shoulders' frame, out to the hand's side; a spear held at
// `at` of its length from its butt), a shield's face, a bow's draw and its arrow; a two-handed thing on rig3d's grip,
// its haft through both fists. Without one, each is held as it stands and walks.
// (an axe's bit: toward where the blow goes, the mark the figure faces (`f`, the head's way): at it while held, raised and
// recovered; down on it, a little ahead, while it strikes and is held in the cut. Square to the haft it turns with the
// haft and never flips: the chop keeps its haft from pointing at the mark or the ground)
const blowWay = (f, blow) => (blow === "down" ? [f[0] * 0.15, f[1] * 0.15, -1] : f)
const wayOf = (j, [fw, out, u], sd) => unit([0, 1, 2].map((e) => j.sh.f[e] * fw + j.sh.r[e] * out * sd + UP[e] * u))
// (its edge: in a swing, along the way it travels (across its `plane`, the ways it swings between); else forward, or up
// when it points forward)
const AIMED = (X) => {
  const U = wayOf(X.j, X.hold.aim, X.sd), P = X.hold.plane?.map((a) => wayOf(X.j, a, X.sd))
  return frame(X.G, U, P ? cross(cross(P[0], P[1]), U) : Math.abs(dot3(U, X.j.sh.f)) > 0.8 ? UP : X.j.sh.f)
}
// (a shield clearance offset along its face normal N from forearm center c: clears elbow, wrist, sleeve/bell/bracer,
// gauntlet cuff and full extended hand tip in stand, walk and combat poses on every body — preventing hand/sleeve clipping)
const onArm = (X, N, c) => {
  const { F, A, W } = X, d = unit(A.hand.map((v, e) => v - A.elbow[e]))
  const handTip = A.hand.map((v, e) => v + d[e] * (W.hands ? 1.85 : 1.7) * F.R.hand)
  const armR = F.R.arm[1] + Math.max(W.arms ? 3.4 * TL : 2 * TL, W.torso?.bell ?? 0)
  const handR = F.R.hand * (W.hands ? 1.15 : 1.0) + (W.hands ? 0.3 : 0)
  const proj = (q, r) => dot3(q.map((v, e) => v - c[e]), N) + r
  return Math.max(F.R.arm[1] + 0.85, proj(A.elbow, armR), proj(A.hand, Math.max(armR, handR)), proj(handTip, handR)) + 0.55
}
// (a thing on the grip's line: from the off fist to the main one, its origin `back` px behind the off fist)
const ALONG = (X, back, E) => { const f0 = fistOf(X.F, X.j.arms[0]), U = unit(fistOf(X.F, X.j.arms[1]).map((v, e) => v - f0[e])); return frame(f0.map((v, e) => v - U[e] * back), U, E) }
// a shaft upright from the ground through the fist: its paint by t (the height), ferrules at its ends when `ends`
const shaft = (fr, L, r, ends) => rod(fr, 0, L, r, r, (t) => (ends && (t < 1 || t > L - 1) ? FIT : Math.floor(t / 2.6) % 3 === 1 ? WOOD.slice(0, 3) : WOOD))
const THINGS = {
  // ---- blades
  sword: { slots: ["held", "off"], hands: 1, grip: "low", colors: { steel: "steel", fit: "bronze", gear: "brown" }, materials: "steel, its fittings, a leather grip",
    size: "the blade 1.45 times the arm (the shoulder to the fist), about 0.3 of its bearer's height on every body; held low it tilts forward as far as it must to clear the ground",
    is: "an arming sword: a straight double-edged blade tapering to a point, a cross guard, a wrapped leather grip, a round pommel",
    // (its anchors as the blade's were: the point, the hit point, the steel's span from the fist)
    make: (X) => {
      const h = X.M.hand, t0 = 1.1 * h + 0.25, L = swordLen(X.M), fr = X.hold ? AIMED(X) : LOW(X, t0 + L)
      Object.assign(X, { tip: fr.at(t0 + L), hit: fr.at(t0 + 0.7 * L), U: fr.U, span: [t0 + 0.4 * L, t0 + L] })
      return [...hilt(fr, h, t0 + 0.45, -(1.1 * h + 0.45)), swordBlade(fr, t0, L, 0.85 + 0.2 * h)]
    } },
  shortblade: { slots: ["held", "off"], hands: 1, grip: "low", colors: { steel: "steel", fit: "iron", gear: "black" }, materials: "steel, its fittings, a leather grip",
    size: "the blade 0.8 times the arm", is: "a short sword or a long knife: a broad blade to a point, a short guard",
    make: (X) => blade(X.hold ? AIMED(X) : LOW(X), X.M.hand, 0.8 * X.M.arm, 0.75 + 0.12 * X.M.hand, 0.9 * X.M.hand + 0.2, 1.9, X) },
  broadsword: { slots: ["held", "off"], hands: 1, grip: "low", colors: { steel: "bronze", fit: "bronze", gear: "brown" }, materials: "a wide heavy double-edged battle-worn blade, squared riveted crossguard and wrapped grip",
    size: "a heavy broadsword 1.12 times an arming sword's length with a wide flat fuller-grooved blade and stout straight crossguard",
    is: "a heavy veteran's broadsword: wide straight double-edged blade with central fuller groove tapering sharply to a spear point, heavy squared riveted crossguard and stout wrapped grip",
    make: (X) => {
      const h = X.M.hand, t0 = 1.15 * h + 0.3, L = swordLen(X.M) * 1.12, fr = X.hold ? AIMED(X) : LOW(X, t0 + L)
      Object.assign(X, { tip: fr.at(t0 + L), hit: fr.at(t0 + 0.72 * L), U: fr.U, span: [t0 + 0.35 * L, t0 + L] })
      const w = 1.25 + 0.22 * h
      const guard = sdf.capsule(fr.at(t0, -w * 1.60), fr.at(t0, w * 1.60), 0.56).mat(FIT)
      const grip = sdf.capsule(fr.at(-(1.15 * h + 0.55)), fr.at(t0 - 0.1), 0.44).mat(GEAR.slice(0, 3))
      const pom = sdf.sphere(0.68).at(fr.at(-(1.15 * h + 0.65))).mat(FIT)
      // crisp clean double-beveled broadsword blade (bright lit leading edge, shaded flat bevel, subtle fuller near hilt — zero zebra stripes)
      const wideBlade = slab(fr, [[t0, -w], [t0 + L * 0.82, -w * 0.86], [t0 + L, 0], [t0 + L * 0.82, w * 0.86], [t0, w]], 0.34,
        pure({ t0, L, w, STEEL, S4: KEYS.steel[4] }, (t, s) => {
          if (Math.abs(s) < 0.24 && t > t0 + 0.8 && t < t0 + L * 0.52) return STEEL[1]
          if (s > w * 0.45 && t < t0 + L * 0.88) return S4
          return s > 0 ? STEEL[3] : STEEL[2]
        }))
      return [grip, pom, guard, wideBlade]
    } },
  // ---- hafted
  axe: { slots: ["held"], hands: 2, grip: "rest", colors: { steel: "iron", wood: "ash" }, materials: "an iron head, a wooden haft",
    size: "the haft as long as the hand is high over the ground (its head rests there); the head by the hand", why2: "a woodcutter's axe swings in both hands",
    is: "a woodcutter's axe: a long haft, a wedge of a head, its bit flaring to a curved edge, a flat poll behind; resting its head on the ground by the foot",
    // (walking, off its rest: carried in both hands up across the body, the haft from low at the left hip to the right
    // shoulder's front, the head past the main hand, its bit forward)
    carry: { from: [5.6, -2.8, 13.2], to: [5.2, 3, 20.8], at: [0.1, 0.72] },
    make: (X) => {
      const { M, G } = X, g = X.j.grip, k = 0.85 + 0.3 * M.hand
      let fr, c
      // (fighting: on the grip's line through both fists, its butt just past the off fist, its head where it rests; its bit
      // toward where the blow goes (blowWay): at the mark, down on it as it strikes)
      // (swung in the main hand alone (a body that can't grip it before its trunk): along that hand's aim)
      if (X.hold?.aim) { c = M.hz - 0.5 - 0.6 * M.hand; const U = wayOf(X.j, X.hold.aim, X.sd); fr = frame(X.G.map((v, e) => v - U[e] * 0.6 * M.hand), U, blowWay(X.j.hd.f, X.hold.blow)) }
      else if (X.hold) { c = M.hz - 0.5 - 0.6 * M.hand; fr = ALONG(X, 0.6 * M.hand, blowWay(X.j.hd.f, X.hold.blow)) }
      // (carried: the haft through both fists, its butt and head where the carry's line puts them past them)
      else if (g) {
        const [a0, a1] = THINGS.axe.carry.at, f0 = fistOf(X.F, X.j.arms[0]), f1 = fistOf(X.F, X.j.arms[1]), d = f1.map((v, e) => v - f0[e]), n = Math.hypot(...d) / (a1 - a0)
        fr = frame(f0.map((v, e) => v - (d[e] * a0) / (a1 - a0)), d, X.j.f); c = n + 1.2 * k
      }
      else { fr = frame(G, toward(X.j, 0.2, 0.25, -1, X.sd), toward(X.j, 1, 0.6, 0, X.sd)); const te = (G[2] - 0.2) / -fr.U[2]; c = te - 1.1 * k }
      const tg = fr.tsw(G)[0]
      Object.assign(X, { tip: fr.at(c - 0.6 * k, 3.45 * k), hit: fr.at(c - 0.6 * k, 3.45 * k), U: fr.U, span: [c - 2.5 * k - tg, c + 1.3 * k - tg] })
      const BIT = [[c - 0.7 * k, 0.4], [c - 2.5 * k, 3.4 * k], [c + 1.3 * k, 3.5 * k], [c + 0.5 * k, 0.4]], POLL = [[c - 1.1 * k, -0.4], [c - 1 * k, -1.5 * k], [c + 0.5 * k, -1.5 * k], [c + 0.5 * k, -0.4]]
      return [rod(fr, -(X.hold ? 0.6 : 1.2) * M.hand, c + 0.6, 0.45 + 0.1 * M.hand, 0.5 + 0.1 * M.hand, (t) => (Math.floor(t / 2.6) % 3 === 1 ? WOOD.slice(0, 3) : WOOD)),
        slab(fr, BIT, 0.45, (t, s) => (s > 2.7 * k ? STEEL[3] : STEEL.slice(0, 3))), slab(fr, POLL, 0.55, () => STEEL.slice(0, 2))]
    } },
  mace: { slots: ["held", "off"], hands: 1, grip: "low", colors: { steel: "iron", wood: "oak", fit: "iron" }, materials: "an iron head, a wooden haft, an iron cap",
    size: "the haft 1.15 times the arm; the head by the hand", is: "a flanged mace: a short haft, a round iron head with four flanges",
    make: (X) => {
      const { M } = X, fr = X.hold ? AIMED(X) : LOW(X), L = 1.15 * M.arm, hr = 0.85 + 0.3 * M.hand, fr2 = frame(fr.o, fr.U, fr.N)
      Object.assign(X, { tip: fr.at(L), hit: fr.at(L), U: fr.U, span: [L - 1.5 * hr, L + hr] })
      const flange = (f) => slab(f, [[L - 1.5 * hr, 0], [L - 0.2 * hr, 1.55 * hr], [L + 0.9 * hr, 0], [L - 0.2 * hr, -1.55 * hr]], 0.3, (t, s, w, n) => STEEL_BY(0, n))
      return [rod(fr, -1.2 * M.hand, L, 0.45, 0.5, (t) => (t < -0.7 * M.hand ? FIT : WOOD)), sdf.sphere(hr).at(fr.at(L)).paint(STEEL_BY), flange(fr), flange(fr2)]
    } },
  spear: { slots: ["held"], hands: 1, grip: "upright", colors: { steel: "steel", wood: "ash", fit: "iron", fletch: "red" }, materials: "a beveled steel leaf blade, an iron socket collar, a cloth tassel, a wooden shaft",
    size: "1.25 times its bearer's height (the dwarf's 34 px, the tall one's 56), the shaft as thick as the hand closes on", is: "a spear: a broad beveled leaf blade with a central spine, an iron collar and cloth tassel, a long shaft",
    make: (X) => {
      const { M, j } = X, L = 1.25 * M.h, hl = 4.1 + 0.75 * M.hand, hw = 1.2 + 0.18 * M.hand, rs = 0.42 + 0.15 * M.hand
      // (fighting: levelled through the fist, held `at` of its length from the butt)
      const fr = X.hold ? (() => { const U = wayOf(j, X.hold.aim, X.sd); return frame(X.G.map((v, e) => v - U[e] * (X.hold.at ?? 0.45) * L), U, j.sh.r) })() : UPRIGHT(X, j.r.map((v, e) => v + j.f[e] * 0.6))
      Object.assign(X, { tip: fr.at(L), hit: fr.at(L - 0.45 * hl) })
      const collar = rod(fr, L - hl - 1.15, L - hl + 0.25, rs + 0.22, rs + 0.14, () => FIT)
      const t0 = fr.at(L - hl - 0.9, 0.35), t1 = hung(X.F, [t0[0] - j.f[0] * 0.8 + fr.E[0] * 0.6, t0[1] - j.f[1] * 0.8 + fr.E[1] * 0.6, t0[2] - 2.3], 0.9)
      const tassel = sdf.capsule(t0, t1, 0.45, 0.22).mat(KEYS.fletch)
      return [rod(fr, 0, L - hl - 0.9, rs, rs, (t) => (t < 0.95 ? FIT : Math.floor(t / 2.6) % 3 === 1 ? WOOD.slice(0, 3) : WOOD)), collar, tassel,
        slab(fr, [[L - hl, -0.45], [L - hl * 0.62, -hw], [L, 0], [L - hl * 0.62, hw], [L - hl, 0.45]], 0.34,
          (t, s) => (Math.abs(s) < 0.24 && t > L - hl * 0.78 && t < L - 0.4 ? KEYS.steel[4] : s > 0.1 ? STEEL[3] : STEEL[2]))]
    } },
  quarterstaff: { slots: ["held"], hands: 2, grip: "upright", colors: { wood: "oak", fit: "iron" }, materials: "a wooden staff, iron ferrules", why2: "a quarterstaff is fought with in both hands",
    size: "1.06 times its bearer's height: a little over his head", is: "a quarterstaff: a plain pole shod with iron at both ends, its foot on the ground",
    make: (X) => {
      const L = 1.06 * X.M.h, fr = X.hold?.aim ? (() => { const U = wayOf(X.j, X.hold.aim, X.sd); return frame(X.G.map((v, e) => v - U[e] * (X.hold.at ?? 0.45) * L), U, X.j.sh.r) })() : X.hold ? ALONG(X, (L - Math.hypot(...fistOf(X.F, X.j.arms[1]).map((v, e) => v - fistOf(X.F, X.j.arms[0])[e]))) / 2, X.j.sh.r) : UPRIGHT(X, X.j.r)
      X.tip = fr.at(L)
      return [shaft(fr, L, 0.5 + 0.15 * X.M.hand, true)]
    } },
  magestaff: { slots: ["held"], hands: 1, grip: "upright", colors: { wood: "ebony", fit: "gilt", gem: "azure" }, materials: "a gnarled wooden staff, gilt collar, sculpted crescent finial cradling a glowing gem",
    size: "1.08 times its bearer's height, the gem by the hand", is: "a mage's staff: a gnarled shaft, gilt ferrule and crescent prongs cradling a luminous gem",
    make: (X) => {
      const { M } = X, L = 1.08 * M.h, g = 1.08 + 0.26 * M.hand, r = 0.52 + 0.15 * M.hand
      // (fighting: through the fist along its aim, the fist where it is standing, 0.38 of the way up; in both hands,
      // through both fists, the upper one 0.45 of the way up)
      const both = X.hold?.grip && unit(fistOf(X.F, X.j.arms[1]).map((v, e) => v - fistOf(X.F, X.j.arms[0])[e]))
      const fr = both ? frame(X.G.map((v, e) => v - both[e] * 0.45 * L), both, X.j.sh.r) : X.hold ? (() => { const U = wayOf(X.j, X.hold.aim, X.sd); return frame(X.G.map((v, e) => v - U[e] * 0.38 * L), U, X.j.sh.r) })() : UPRIGHT(X, X.j.r)
      X.tip = X.light = fr.at(L + 1.05 * g)
      const knots = [0, 0.3, 0.55, 0.8, 0.98].map((t, i) => fr.at(t * L, i % 2 ? 0.3 : -0.22))
      const prong = (s) => [fr.at(L - 0.5, s * 0.35), fr.at(L + 0.55 * g, s * 1.55 * g), fr.at(L + 1.95 * g, s * 0.72 * g)]
      const W3 = (t) => (Math.floor(t / 2.1) % 3 === 1 ? WOOD.slice(0, 2) : WOOD)
      return [...knots.slice(1).map((q, i) => sdf.capsule(knots[i], q, r, r * 0.96).paint((p) => W3(fr.tsw(p)[0]))),
        rod(fr, L - 1.5, L - 0.2, r + 0.22, r + 0.28, () => FIT),
        ...[-1, 1].flatMap((s) => { const p = prong(s); return [sdf.capsule(p[0], p[1], r * 0.85, r * 0.68), sdf.capsule(p[1], p[2], r * 0.68, 0.3)].map((f) => f.mat(FIT)) }),
        sdf.sphere(g).at(fr.at(L + 1.05 * g)).paint((q, n) => (n[2] > 0.35 && n[1] < 0.2 ? KEYS.gem[2] : KEYS.gem))]
    } },
  // ---- shooting
  bow: { slots: ["off"], hands: 2, grip: "bow", colors: { wood: "ash", gear: "brown" }, materials: "a wooden bow, a leather grip, a string", why2: "the main hand draws the string",
    whySlot: "a bow is held in the off hand, the main hand draws", size: "1.75 times the hand's height over the ground: held at the side by its grip, its tips clear the ground (the dwarf's a short bow, the tall one's a long bow)",
    is: "a bow: two recurved limbs from a leather-wrapped grip, the string straight between them",
    make: (X) => {
      const { M, j } = X, half = 0.875 * M.hz, H = X.hold
      // (fighting: its face across the arrow's way (from the drawing fist through the bow's grip, or `way`), its limbs
      // bent further as it is drawn, the string to the drawing fist while an arrow is nocked, bowed forward the frame it
      // is loosed; the arrow on the string or in the drawing hand)
      const N = H && fistOf(X.F, j.arms[1]), E = H && (H.arrow === "nock" ? unit(X.G.map((v, e) => v - N[e])) : wayOf(j, H.way, 1)), U0 = H && wayOf(j, H.aim, 1)
      const br = 0.22 * half * (1 + 0.5 * (H?.draw ?? 0)), fr = H ? frame(X.G, unit(U0.map((v, e) => v - E[e] * dot3(U0, E))), E) : frame(X.G, unit([j.f[0] * 0.08, j.f[1] * 0.08, 1]), toward(j, 1, -0.9, 0, X.sd))
      const at = (u) => { const a = Math.abs(u); return fr.at(u * half, br * (1 - u * u) - br + (a > 0.78 ? 0.9 * (a - 0.78) / 0.22 : 0)) }
      const us = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1], r = (u) => 0.72 - 0.29 * Math.abs(u) + 0.09 * M.hand
      const limb = (t) => (Math.abs(t) < 1.15 * M.hand ? GEAR.slice(0, 3) : Math.abs(t) > 0.88 * half ? WOOD.slice(0, 2) : WOOD)
      const limbs = us.slice(1).map((u, i) => sdf.capsule(at(us[i]), at(u), r(us[i]), r(u)).paint((q) => limb(fr.tsw(q)[0])))
      if (!H) return [...limbs, sdf.capsule(at(-1), at(1), 0.28).mat(STRING)]
      const La = 1.2 * M.arm + 0.6, mid = H.snap ? fr.at(0, -br + 2) : H.arrow === "nock" ? N : undefined
      const string = mid ? [sdf.capsule(at(-1), mid, 0.28), sdf.capsule(mid, at(1), 0.28)].map((f) => f.mat(STRING)) : [sdf.capsule(at(-1), at(1), 0.28).mat(STRING)]
      // (an arrow from its nock along its way: the shaft, the fletching by the nock, a bright steel head)
      const arrow = (n, w) => [sdf.capsule(n.map((v, e) => v - w[e] * 0.4), n.map((v, e) => v + w[e] * (La - 1)), 0.28).mat(WOOD.slice(1)),
        sdf.capsule(n.map((v, e) => v + w[e] * 0.2), n.map((v, e) => v + w[e] * 1.9), 0.55, 0.44).mat(KEYS.fletch), sdf.capsule(n.map((v, e) => v + w[e] * (La - 1.4)), n.map((v, e) => v + w[e] * La), 0.68, 0.16).mat(STEEL.slice(2))]
      const Wa = H.arrow === "hand" && wayOf(j, [-0.25, 0.2, 1], 1), nock = H.arrow === "hand" ? N.map((v, e) => v - Wa[e] * 1.4) : N
      Object.assign(X, { way: E }, H.arrow ? { tip: nock, hit: H.arrow === "nock" ? N.map((v, e) => v + E[e] * La) : undefined } : { hit: X.G.map((v, e) => v + E[e] * 1.5) })
      return [...limbs, ...string, ...(H.arrow === "nock" ? arrow(N, E) : H.arrow === "hand" ? arrow(nock, Wa) : [])]
    } },
  quiver: { slots: ["back"], colors: { gear: "brown", wood: "pale", fletch: "white" }, materials: "a leather quiver, arrows' shafts and fletching", strap: true,
    size: "0.95 of the trunk long, its mouth over the main hand's shoulder", is: "a quiver slung across the back, its mouth over the right shoulder, arrows' fletching standing out of it, its strap across the chest",
    make: (X) => {
      const { M, j, F } = X, rq = 0.95 + 0.3 * M.hand, Lq = 0.95 * M.torso, back = j.f.map((v) => -v), z = F.top - 0.55 * M.torso
      const on = onTop(X.P, spineAt(j, z), back, SKIP.back), fr = frame(on.map((v, e) => v + back[e] * (rq + 0.2)), [j.r[0] * 0.45, j.r[1] * 0.45, 1], back), m = Lq / 2
      const arrows = [[-0.45, -0.35], [0.4, -0.45], [0, 0.4], [0.6, 0.35]].flatMap(([s, w], i) => { const t = m + 1.1 + 0.3 * (i % 2)
        return [sdf.capsule(fr.at(m - 1, s, w), fr.at(t + 1.4, s, w), 0.28).mat(WOOD.slice(1)), sdf.capsule(fr.at(t + 0.3, s, w), fr.at(t + 1.7, s * 1.25, w * 1.25), 0.5, 0.42).mat(KEYS.fletch)] })
      return [rod(fr, -m, m, rq, rq * 1.08, (t) => (t > m - 0.9 || t < -m + 0.8 ? GEAR.slice(0, 2) : GEAR.slice(0, 3))), ...arrows]
    },
    // (its strap from the right shoulder across the chest to the left hip, and round the back)
    strap: (F) => pure({ mid: (F.top + F.waist) / 2, half: (F.top - F.waist) / 2 }, (a, z) => Math.abs(z - mid - half * Math.sin(a)) < 0.55) },
  // ---- shields
  roundshield: { slots: ["off"], hands: 1, grip: "shield", colors: { face: "red", fit: "iron", wood: "ash" }, materials: "a painted wooden face with bold quartered heraldry, an iron rim and gleaming boss",
    size: "across 1.1 times the trunk: it covers the side from the shoulder to the hip", is: "a round shield on the forearm: a domed painted face with bold contrast ring, an iron rim and gleaming boss",
    make: (X) => {
      const { M, j, A, F } = X, Nf = X.hold?.face ? wayOf(j, X.hold.face, X.sd) : toward(j, 0.55, 0.85, 0, X.sd), R = 0.55 * M.torso + 0.5, Uf = unit(UP.map((v, e) => v - Nf[e] * Nf[2]))
      const c = lerp(A.elbow, A.hand, 0.45), fr = frame(c.map((v, e) => v + Nf[e] * onArm(X, Nf, c)), Uf, cross(Nf, Uf)), dome = pure({ R }, (t, s) => 0.78 * (1 - Math.min(1, (t * t + s * s) / (R * R))))
      const face = inFrame(fr, [-R, R], [-R, R], [-0.5, 1.35], pure({ R, dome }, (t, s, w) => Math.max(Math.hypot(t, s) - R, Math.abs(w - dome(t, s)) - 0.45)),
        (t, s, w) => { const r = Math.hypot(t, s); return w < dome(t, s) - 0.3 ? WOOD.slice(0, 3) : r > R - 1.05 ? FIT : r > R - 1.55 ? FACE[0] : (t * s > 0 ? FACE.slice(1) : FACE.slice(0, 3)) })
      Object.assign(X, { mid: fr.at(0, 0, 1.2), rim: [fr.at(R, 0), fr.at(-R, 0), fr.at(0, R), fr.at(0, -R)] })
      return [face, sdf.sphere(1.22 + 0.15 * M.hand).at(fr.at(0, 0, 1.15)).paint((q, n) => (n[2] > 0.65 && n[1] < 0 ? KEYS.steel[4] : STEEL_BY(q, n)))]
    } },
  tallshield: { slots: ["off"], hands: 1, grip: "shield", colors: { face: "navy", fit: "steel", wood: "ash" }, materials: "a painted wooden face with bright heraldic cross, a beveled steel rim",
    size: "0.8 times the trunk and thigh tall (the shoulder to the knee), 0.62 of that wide", is: "a tall heater shield on the forearm: bowed across, bright heraldic cross on the face, a steel rim",
    make: (X) => {
      const { M, j, A, F } = X, Nf = X.hold?.face ? wayOf(j, X.hold.face, X.sd) : toward(j, 0.5, 0.87, 0, X.sd), H = 0.8 * (M.torso + M.thigh), w = 0.31 * H, Uf = unit(UP.map((v, e) => v - Nf[e] * Nf[2]))
      const c = lerp(A.elbow, A.hand, 0.5), fr = frame(c.map((v, e) => v + Nf[e] * onArm(X, Nf, c)), Uf, cross(Nf, Uf))
      Object.assign(X, { mid: fr.at(0, 0, 0.95), rim: [fr.at(0.42 * H, 0), fr.at(-0.58 * H, 0), fr.at(0, w), fr.at(0, -w)] })
      const P = [[0.42 * H, -w], [0.42 * H, w], [0.05 * H, w], [-0.2 * H, 0.82 * w], [-0.4 * H, 0.45 * w], [-0.58 * H, 0], [-0.4 * H, -0.45 * w], [-0.2 * H, -0.82 * w], [0.05 * H, -w]]
      return [slab(fr, P, 0.46, (t, s, q) => {
        if (q < 0.9 * (1 - (s / w) ** 2) - 0.3) return WOOD.slice(0, 3)
        if (inPoly(P, t, s) > -0.95) return FIT
        const cross = Math.abs(s) < 0.17 * w || Math.abs(t - 0.12 * H) < 0.08 * H
        const edge = Math.abs(s) < 0.24 * w || Math.abs(t - 0.12 * H) < 0.13 * H
        return cross ? FACE[3] : edge ? FACE[0] : FACE.slice(0, 3)
      }, 0.9)]
    } },
  // ---- modular fantasy wings (back slot: follow spine lean and subtle breath/lag flutter)
  // Both wing types use ~14 deg backward sweep (out 0.97, back 0.24) + gentle backward camber so both near
  // and far wings stay broad, clean, and well-separated from the head across all 8 views (especially SW/SE/NW/NE).
  wings: { slots: ["back"], split: true, colors: { wings: "white" }, materials: "layered avian feathers", excl: ["hooddown"],
    why: "the hood down lies on the upper back where the wings attach", size: "spanning 2.1 times the trunk width, a single sleek arched pair sweeping cleanly from above the shoulders down past the hips",
    is: "sleek single-pair avian/angel wings: slender high-arched crescent silhouette flowing seamlessly into 4 tapered downward-sweeping flight feathers",
    make: (X) => {
      const { M, j, F } = X, sc = 0.48 + 0.52 * (M.torso / TB.torso), back = j.f.map((v) => -v), K = KEYS.wings
      const rootZ = F.top - 0.20 * M.torso, on = onTop(X.P, spineAt(j, rootZ), back, SKIP.back)
      const lag = hung(F, [0, 0, 0], 0.45)
      // Sleek single-pair seraph/eagle crescent [out, up]: slender arched shoulder sweeping smoothly down to a long
      // pointed outermost primary tip, with 3 clearly opened stepped feather notches along the trailing inner edge.
      const MAX_U = 12.8
      const POLY = [
        [0.0, 0.2], [2.2, 5.2], [4.8, 9.2], [7.8, 8.8], [10.6, 5.6], [12.4, 0.4], [12.6, -5.0],
        // Primary 1 (longest sleek crescent outer feather tip)
        [11.4, -10.2], [9.7, -4.8],
        // Primary 2 (stepped tapered flight feather with open V-notch)
        [8.3, -8.8], [6.7, -4.0],
        // Secondary 3 (stepped inner flight feather)
        [5.3, -6.8], [3.8, -2.8],
        // Inner tertial tucking smoothly into the upper-mid back
        [2.4, -4.2], [0.5, -1.6],
      ].map(([u, v]) => [u * sc, v * sc])
      const ts = POLY.map((q) => q[0]), ss = POLY.map((q) => q[1]), tMax = MAX_U * sc
      const out = {}
      for (const sd of [-1, 1]) {
        const o = [on[0] + j.r[0] * sd * 1.15 * sc + back[0] * 0.55 * sc + lag[0] * 0.16, on[1] + j.r[1] * sd * 1.15 * sc + back[1] * 0.55 * sc + lag[1] * 0.16, on[2] + lag[2] * 0.12]
        const U = unit([j.r[0] * sd * 0.97 + back[0] * 0.24 + lag[0] * 0.03, j.r[1] * sd * 0.97 + back[1] * 0.24 + lag[1] * 0.03, lag[2] * 0.02])
        const fr = frame(o, U, UP), bowDir = dot3(fr.N, back) >= 0 ? 1 : -1, bend = 1.15 * sc * bowDir
        const dz = pure({ bend, tMax }, (t) => bend * Math.pow(Math.max(0, Math.min(1, t / tMax)), 1.5))
        const atW = (u, v) => fr.at(u * sc, v * sc, dz(u * sc))
        const th = 0.34 * sc
        // Single sleek feathered crescent: smooth sunlit upper arch flowing into longitudinal feather-vane shading (no horizontal split)
        const blade = inFrame(fr, [Math.min(...ts), Math.max(...ts)], [Math.min(...ss), Math.max(...ss)],
          [Math.min(-th, bend - th), Math.max(th, bend + th)],
          pure({ POLY, dz, th, inPoly }, (t, s, q) => Math.max(inPoly(POLY, t, s), Math.abs(q - dz(t)) - th)),
          (t, s) => {
            const u = t / sc, v = s / sc
            // longitudinal feather vane lines aligned with the 3 trailing-edge notches (u ≈ 3.8, 6.7, 9.7)
            const seam = v < 2.5 && (Math.abs(u - (9.6 + (v + 4.8) * 0.16)) < 0.36
              || Math.abs(u - (6.7 + (v + 4.0) * 0.18)) < 0.36
              || Math.abs(u - (3.8 + (v + 2.8) * 0.18)) < 0.34)
            if (v > 5.4 && u < 9.8) return K.slice(2)
            if (seam) return K.slice(0, 2)
            if (v > 1.8) return K.slice(1)
            if (v < -5.2) return K.slice(0, 3)
            return K
          })
        // Slender leading-edge wing bone blended seamlessly along the upper crescent rim
        const p0 = atW(0.4, 0.6), p1 = atW(4.8, 8.8), p2 = atW(9.8, 6.2), p3 = atW(12.2, 0.2)
        const ridge = sdf.union(
          sdf.capsule(p0, p1, 0.54 * sc, 0.52 * sc),
          sdf.capsule(p1, p2, 0.50 * sc, 0.38 * sc),
          sdf.capsule(p2, p3, 0.36 * sc, 0.20 * sc),
          { smooth: 0.30 * sc },
        ).mat(K.slice(1))
        out[sd < 0 ? "wingL" : "wingR"] = sdf.union(blade, ridge, { smooth: 0.22 * sc })
      }
      return out
    } },
  batwings: { slots: ["back"], split: true, colors: { wings: "plum", horns: "obsidian" }, materials: "taut leathery wing membrane stretched between clawed bony finger struts", excl: ["hooddown"],
    why: "the hood down lies on the upper back where the wings attach", size: "spanning 2.6 times the trunk width with towering clawed carpal peaks and deep concave scalloped membrane bays",
    is: "sculpted demon/bat wings: high arched bony leading arm with hooked thumb claw, curved radial finger ribs sitting proud on thin concave-scalloped leathery webbing",
    make: (X) => {
      const { M, j, F } = X, sc = 0.48 + 0.52 * (M.torso / TB.torso), back = j.f.map((v) => -v), K = KEYS.wings, B = KEYS.horns
      const rootZ = F.top - 0.20 * M.torso, on = onTop(X.P, spineAt(j, rootZ), back, SKIP.back)
      const lag = hung(F, [0, 0, 0], 0.45)
      // Deep concave-scalloped demon/bat membrane polygon [out, up] with 3 vaulted lower bays
      const MAX_U = 15.2
      const MEM = [
        [0.4, 0.2], [2.7, 4.9], [5.4, 9.4], [9.0, 8.2], [12.4, 6.4], [14.2, 1.7], [15.0, -3.5],
        // Deep concave bay 1 (T1 -> T2)
        [13.8, -1.1], [12.4, -0.4], [11.2, -2.3], [10.2, -6.5],
        // Deep concave bay 2 (T2 -> T3)
        [9.0, -2.9], [7.8, -1.5], [6.7, -2.4], [5.8, -5.2],
        // Deep concave bay 3 (T3 -> hip anchor)
        [4.5, -2.1], [3.3, -1.3], [2.0, -1.8], [0.8, -3.0],
      ].map(([u, v]) => [u * sc, v * sc])
      const ts = MEM.map((q) => q[0]), ss = MEM.map((q) => q[1]), tMax = MAX_U * sc
      const out = {}
      for (const sd of [-1, 1]) {
        const o = [on[0] + j.r[0] * sd * 1.2 * sc + back[0] * 0.55 * sc + lag[0] * 0.16, on[1] + j.r[1] * sd * 1.2 * sc + back[1] * 0.55 * sc + lag[1] * 0.16, on[2] + lag[2] * 0.12]
        const U = unit([j.r[0] * sd * 0.97 + back[0] * 0.24 + lag[0] * 0.03, j.r[1] * sd * 0.97 + back[1] * 0.24 + lag[1] * 0.03, lag[2] * 0.02])
        const fr = frame(o, U, UP), bowDir = dot3(fr.N, back) >= 0 ? 1 : -1, bend = 1.25 * sc * bowDir
        const dz = pure({ bend, tMax }, (t) => bend * Math.pow(Math.max(0, Math.min(1, t / tMax)), 1.5))
        const atW = (u, v, dn = 0) => fr.at(u * sc, v * sc, dz(u * sc) + dn * sc * bowDir)
        const th = 0.30 * sc
        const web = inFrame(fr, [Math.min(...ts), Math.max(...ts)], [Math.min(...ss), Math.max(...ss)],
          [Math.min(-th, bend - th), Math.max(th, bend + th)],
          pure({ MEM, dz, th, inPoly }, (t, s, q) => Math.max(inPoly(MEM, t, s), Math.abs(q - dz(t)) - th)),
          (t, s) => {
            const u = t / sc, v = s / sc, edge = inPoly(MEM, t, s)
            if (edge > -0.95 * sc && v < 1.2) return K.slice(0, 2)
            if (v > 2.2 && v < 7.2 && u > 3.2 && u < 12.6) return K.slice(2)
            return v > -1.0 ? K.slice(1) : K.slice(0, 3)
          })
        // Sculpted bony leading arm, hooked thumb claw, and curved 2-segment radial finger struts riding proud on BOTH faces
        const a = atW(0.4, 0.2), b = atW(5.4, 9.4), c = atW(12.4, 6.4)
        const claw = atW(4.6, 12.0, -0.35)
        const m1 = atW(14.0, 1.6), t1 = atW(15.3, -4.0)
        const m2 = atW(8.1, 1.6), t2 = atW(10.3, -6.9)
        const m3 = atW(5.6, 2.0), t3 = atW(5.8, -5.5)
        const bones = sdf.union(
          sdf.capsule(a, b, 0.84 * sc, 0.68 * sc),
          sdf.capsule(b, claw, 0.54 * sc, 0.14 * sc),
          sdf.capsule(b, c, 0.66 * sc, 0.46 * sc),
          sdf.capsule(c, m1, 0.46 * sc, 0.34 * sc),
          sdf.capsule(m1, t1, 0.34 * sc, 0.16 * sc),
          sdf.capsule(b, m2, 0.52 * sc, 0.42 * sc),
          sdf.capsule(m2, t2, 0.42 * sc, 0.18 * sc),
          sdf.capsule(b, m3, 0.50 * sc, 0.40 * sc),
          sdf.capsule(m3, t3, 0.40 * sc, 0.18 * sc),
          { smooth: 0.22 * sc },
        ).paint((q) => (fr.tsw(q)[1] > 7.4 * sc ? B : B.slice(0, 3)))
        out[sd < 0 ? "wingL" : "wingR"] = sdf.union(web, bones)
      }
      return out
    } },
  mothwings: { slots: ["back"], split: true, colors: { wings: "linen", metal: "gold" }, materials: "drooping veined insect/moth wing mantle with pale upper wing-plates, dark lower tips bearing pale lunar crescent eyespots and thin gilt trim", excl: ["hooddown"],
    why: "the hood down lies on the upper back where the wings attach", size: "drooping smoothly from the shoulders past the hips in a folded moth-mantle silhouette",
    is: "drooping insect/moth wings: elongated teardrop forewings and tucked inner hindwing lobes sweeping gently out and downward from the shoulders (never rising like bird wings), with veined pale upper plates, dark lower eyespot bands, pale crescent markings and gilt edges",
    make: (X) => {
      const { M, j, F } = X, sc = 0.48 + 0.52 * (M.torso / TB.torso), back = j.f.map((v) => -v), K = KEYS.wings, rimMat = K[0] + KEYS.metal
      const rootZ = F.top - 0.12 * M.torso, on = onTop(X.P, spineAt(j, rootZ), back, SKIP.back)
      const lag = hung(F, [0, 0, 0], 0.40)
      // Folded downward-sweeping moth/insect wing mantle [out, up]: starts at shoulder height and flows smoothly down to rounded teardrop tips with an inner hindwing lobe
      const MAX_U = 10.8
      const MOTH = [
        [0.3, 0.2], [2.5, 0.3], [5.3, -1.6], [8.0, -5.2], [10.0, -9.6], [10.6, -13.2], [9.8, -15.4], [8.3, -15.5],
        [6.6, -13.6], [5.3, -10.8], [4.5, -12.4], [3.1, -11.0], [1.9, -7.6], [0.7, -3.0],
      ].map(([u, v]) => [u * sc, v * sc])
      const ts = MOTH.map((q) => q[0]), ss = MOTH.map((q) => q[1]), tMax = MAX_U * sc
      const out = {}
      for (const sd of [-1, 1]) {
        const o = [on[0] + j.r[0] * sd * 1.15 * sc + back[0] * 0.45 * sc + lag[0] * 0.14, on[1] + j.r[1] * sd * 1.15 * sc + back[1] * 0.45 * sc + lag[1] * 0.14, on[2] + lag[2] * 0.10]
        const U = unit([j.r[0] * sd * 0.91 + back[0] * 0.41 + lag[0] * 0.03, j.r[1] * sd * 0.91 + back[1] * 0.41 + lag[1] * 0.03, lag[2] * 0.02])
        const fr = frame(o, U, UP), bowDir = dot3(fr.N, back) >= 0 ? 1 : -1, bend = 1.05 * sc * bowDir
        const dz = pure({ bend, tMax }, (t) => bend * Math.pow(Math.max(0, Math.min(1, t / tMax)), 1.4))
        const atW = (u, v) => fr.at(u * sc, v * sc, dz(u * sc))
        const th = 0.28 * sc
        const blade = inFrame(fr, [Math.min(...ts), Math.max(...ts)], [Math.min(...ss), Math.max(...ss)],
          [Math.min(-th, bend - th), Math.max(th, bend + th)],
          pure({ MOTH, dz, th, inPoly }, (t, s, q) => Math.max(inPoly(MOTH, t, s), Math.abs(q - dz(t)) - th)),
          (t, s) => {
            const u = t / sc, v = s / sc, edge = inPoly(MOTH, t, s)
            // thin gilded insect wing margin around outer sweep & tip (keep K[0] as ramp[0] so inner lines behind arms stay dark!)
            if (edge > -0.50 * sc && u > 2.4) return rimMat
            // dark lower forewing eyespot panel with pale lunar crescent mark
            if (v < -6.4 && u > 4.0) {
              const r1 = Math.hypot(u - 7.9, v + 11.7), r2 = Math.hypot(u - 7.45, v + 10.95)
              if (r1 < 1.75 && r2 > 1.0) return K[0] + K[3]
              return K.slice(0, 2)
            }
            // subtle radiating insect wing veins across the pale upper coverts & inner hindwing lobe
            const vein = Math.abs((u - 1.1) - (-v) * 0.55) < 0.30 || Math.abs((u - 0.5) - (-v) * 0.28) < 0.28
            if (vein) return K.slice(0, 2)
            return v > -7.0 ? K[0] + K.slice(2) : K.slice(0, 3)
          })
        // delicate curved chitin/gilt leading-edge rib along the drooping outer curve
        const p0 = atW(0.4, 0.2), p1 = atW(5.2, -1.6), p2 = atW(9.8, -9.5), p3 = atW(9.6, -15.1)
        const rib = sdf.union(
          sdf.capsule(p0, p1, 0.30 * sc, 0.28 * sc),
          sdf.capsule(p1, p2, 0.28 * sc, 0.24 * sc),
          sdf.capsule(p2, p3, 0.24 * sc, 0.18 * sc),
          { smooth: 0.18 * sc },
        ).mat(rimMat)
        out[sd < 0 ? "wingL" : "wingR"] = sdf.union(blade, rib, { smooth: 0.12 * sc })
      }
      return out
    } },
  // ---- carried
  pack: { slots: ["back"], colors: { pack: "canvas", gear: "brown", fit: "iron" }, materials: "a canvas pack, a rolled blanket, leather straps", strap: true, excl: ["hooddown"],
    why: "the hood down lies on the upper back where the pack sits", size: "1.55 times the chest's half-width across, 0.62 of the trunk tall",
    is: "a backpack on the upper back: a canvas bag with a flap and a buckle, a blanket rolled across its top, its straps over the shoulders",
    make: (X) => {
      const { M, j, F } = X, S = [1.55 * M.chest, 0.75 * M.chest, 0.62 * M.torso], back = j.f.map((v) => -v), z = F.top - 0.42 * M.torso
      const on = onTop(X.P, spineAt(j, z), back, SKIP.back), c = on.map((v, e) => v + back[e] * (S[1] / 2 + 0.05)), yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      // (local: x across, y ahead (toward the back's surface), z up: the flap over its top half, its edge lit over a dark row)
      const bag = sdf.box(S, { round: 0.7 }).paint((q) => (q[2] > S[2] * 0.08 ? (q[2] < S[2] * 0.08 + 0.55 ? PACK[0] : Math.abs(q[0]) < 0.45 && q[2] < S[2] * 0.2 ? FIT.slice(1) : PACK.slice(1)) : PACK.slice(0, 3)))
      const roll = sdf.capsule([-S[0] / 2 + 0.3, 0, 0], [S[0] / 2 - 0.3, 0, 0], 1.05 + 0.15 * M.hand).paint((q) => (Math.abs(Math.abs(q[0]) - S[0] * 0.28) < 0.35 ? GEAR.slice(0, 3) : PACK.slice(0, 3))).at(0, -0.15, S[2] / 2 + 0.75)
      return [sdf.union(bag, roll).rotate(yaw, "z").at(c)]
    },
    // (the straps from the pack's top over the shoulders down the front to the armpits)
    strap: (F, M) => pure({ zMin: F.top - 0.48 * M.torso }, (a, z) => Math.abs(Math.abs(a) - 0.62) < 0.17 && z > zMin) },
  // ---- post-mythic construct back fixtures: airy open-work clockwork astrolabe halo & vintage brass steam-boiler pack
  halo: { slots: ["back"], colors: { fit: "gilt", gem: "ivory" }, materials: "bold unbroken open-work antique-brass celestial astrolabe halo ring studded with glowing pearl orbs over a dorsal rosette hub and twin swept filigree wing-arches with teardrop finials", excl: ["hooddown"],
    why: "the hood down lies on the upper back where the halo mounts", size: "a grand open-work celestial brass astrolabe halo arching cleanly above the head over twin swept filigree wing-crescents descending to waist-level teardrop finials",
    is: "an ornate open-work brass astrolabe halo and filigree wing-frame: bold unbroken circular celestial brass halo studded with five glowing pearl orb bezels arching proudly behind the crown above a central dorsal rosette hub, twin sweeping skeletal wing-arches with radial filigree ribs and dangling brass teardrop plumb-bob finials",
    make: (X) => {
      const { M, j, F } = X, sc = 0.52 + 0.48 * (M.torso / TB.torso), back = j.f.map((v) => -v), yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      const zMid = F.top + 6.4 * sc, on = onTop(X.P, spineAt(j, F.top - 0.16 * M.torso), back, SKIP.back)
      const c = [on[0] + back[0] * (3.05 * sc), on[1] + back[1] * (3.05 * sc), zMid]
      const R = 8.95 * sc
      // bold solid unbroken golden celestial halo arch tilted gently back so it curves gracefully in W/E profile as well as S/N!
      const ring = sdf.torus(R, 0.58 * sc).rotate(74, "x").intersect(sdf.plane([0, 0, -1], 2.6 * sc))
      // central dorsal rosette hub & suspended spine pendulum
      const hub = sdf.union(
        sdf.torus(1.55 * sc, 0.48 * sc).rotate(90, "x").at(0, -0.35 * sc, -6.6 * sc),
        sdf.sphere(1.05 * sc).at(0, -0.35 * sc, -6.6 * sc),
        sdf.capsule([0, -0.35 * sc, -6.6 * sc], [0, -0.45 * sc, -12.6 * sc], 0.44 * sc, 0.28 * sc),
        sdf.sphere(0.66 * sc).at(0, -0.45 * sc, -13.0 * sc),
        { smooth: 0.14 * sc }
      )
      // twin grand sweeping open-work skeletal wing-arches curving wide outward AND gracefully backward into a proud gothic bow in W/E profile, ending in crisp teardrop plumb-bob finials!
      const wings = [-1, 1].flatMap((sd) => {
        const p0 = [sd * Math.sin(1.18) * R, -0.95 * sc, Math.cos(1.18) * R]
        const p1 = [sd * 10.6 * sc, -4.45 * sc, -2.45 * sc]
        const p2 = [sd * 11.4 * sc, -6.85 * sc, -8.35 * sc]
        const p3 = [sd * 9.8 * sc, -5.65 * sc, -14.2 * sc]
        const pFin = [sd * 9.8 * sc, -5.65 * sc, -16.8 * sc]
        return [
          sdf.capsule(p0, p1, 0.56 * sc, 0.54 * sc),
          sdf.capsule(p1, p2, 0.54 * sc, 0.50 * sc),
          sdf.capsule(p2, p3, 0.50 * sc, 0.42 * sc),
          sdf.capsule(p3, pFin, 0.28 * sc, 0.24 * sc),
          sdf.ellipsoid([0.62 * sc, 0.62 * sc, 1.05 * sc]).at(pFin[0], pFin[1], pFin[2] - 0.65 * sc),
          // sweeping inner filigree radial spokes fanning from the dorsal rosette hub out to the backward-swept gothic bow
          sdf.capsule([0, -0.35 * sc, -6.2 * sc], p1, 0.44 * sc, 0.38 * sc),
          sdf.capsule([0, -0.35 * sc, -6.6 * sc], p2, 0.44 * sc, 0.38 * sc),
          sdf.capsule([0, -0.35 * sc, -7.2 * sc], [sd * 8.6 * sc, -4.45 * sc, -11.4 * sc], 0.40 * sc, 0.34 * sc),
          sdf.capsule([sd * 8.6 * sc, -4.45 * sc, -11.4 * sc], p3, 0.38 * sc, 0.34 * sc),
        ]
      })
      // 5 glowing ivory pearl orb bezels studded along the gently tilted upper celestial halo arch + 2 wing-apex pearl medallions!
      const tilt = (-16 * Math.PI) / 180, ct = Math.cos(tilt), st = Math.sin(tilt)
      const haloSpecs = [-58, -28, 0, 28, 58].map((deg) => {
        const rad = (deg * Math.PI) / 180, x0 = Math.sin(rad) * R, z0 = Math.cos(rad) * R
        return [x0, -z0 * st + 0.16 * sc, z0 * ct, 0.88 * sc]
      })
      const wingSpecs = [-1, 1].map((sd) => [sd * 11.4 * sc, -6.75 * sc, -8.35 * sc, 0.82 * sc])
      const bezels = [...haloSpecs, ...wingSpecs].map(([nx, ny, nz, nr]) => sdf.sphere(nr * 1.24).at(nx, ny - 0.12 * sc, nz))
      const nodes = [...haloSpecs, ...wingSpecs].map(([nx, ny, nz, nr]) => sdf.sphere(nr).at(nx, ny + 0.16 * sc, nz).mat(KEYS.gem))
      return [sdf.union(ring, hub, ...wings, ...bezels, { smooth: 0.12 * sc }).mat(FIT), ...nodes].map((f) => f.rotate(yaw, "z").at(c))
    } },
  lily: { slots: ["held", "off"], hands: 1, grip: "bloom", colors: { pack: "white", face: "moss" },
    materials: "a radiant sacred white five-petal lily blossom with luminous golden-amber stamen core atop a slender fresh-green stem and twin arching leaves",
    size: "by the hand: a glowing sacred white-and-gold lily blossom held delicately aloft",
    is: "a sacred glowing white lily blossom held gracefully aloft in the hand: slender fresh-green botanical stem, twin arching emerald leaves, five luminous ivory-white cupped petals and a warm radiant golden stamen core",
    make: (X) => {
      const { M, j, G: G0 } = X
      const s = Math.max(0.88, Math.min(1.18, (M.h / 36) * 0.45 + (M.hand / 1.25) * 0.55))
      const fx = j.f[0], fy = j.f[1], rx = j.r[0], ry = j.r[1]
      const p0 = [G0[0], G0[1], G0[2] - 1.35 * s]
      const pTop = [G0[0] + fx * 0.65 * s, G0[1] + fy * 0.65 * s, G0[2] + 4.35 * s]
      X.tip = X.light = [pTop[0], pTop[1], pTop[2] + 1.55 * s]
      // clear slender green botanical stem rising out of the hand + graceful arching emerald leaves flaring below the blossom with clean air gap
      const stem = sdf.union(
        sdf.capsule(p0, pTop, 0.34 * s, 0.26 * s),
        ...[-1, 1].map((sd) => {
          const base = lerp(p0, pTop, 0.56)
          const mid = [base[0] + (fx * 0.25 + rx * sd * 0.96) * 1.75 * s, base[1] + (fy * 0.25 + ry * sd * 0.96) * 1.75 * s, base[2] + 0.55 * s]
          const tip = [base[0] + (fx * 0.30 + rx * sd * 0.95) * 3.15 * s, base[1] + (fy * 0.30 + ry * sd * 0.95) * 3.15 * s, base[2] - 0.55 * s]
          return sdf.union(sdf.capsule(base, mid, 0.42 * s, 0.38 * s), sdf.capsule(mid, tip, 0.36 * s, 0.16 * s), { smooth: 0.10 * s })
        }),
        { smooth: 0.12 * s }
      ).paint(pure({ FACE }, (q, n) => (n[2] > 0.28 ? FACE.slice(2) : FACE.slice(1))))
      // radiant wide-open star-flared 5-petal white lily blossom (spreading gracefully outward instead of a stubby cup) with exposed luminous golden-yellow stamen heart rising visibly from every angle!
      const petals = sdf.union(
        ...Array.from({ length: 5 }, (_, i) => {
          const a = (i * Math.PI * 2) / 5 + 0.32
          const dx = Math.cos(a) * rx + Math.sin(a) * fx, dy = Math.cos(a) * ry + Math.sin(a) * fy
          const pMid = [pTop[0] + dx * 1.55 * s, pTop[1] + dy * 1.55 * s, pTop[2] + 0.62 * s]
          const pOut = [pTop[0] + dx * 3.25 * s, pTop[1] + dy * 3.25 * s, pTop[2] + 0.92 * s]
          return sdf.union(sdf.capsule(pTop, pMid, 0.48 * s, 0.46 * s), sdf.capsule(pMid, pOut, 0.44 * s, 0.18 * s), { smooth: 0.10 * s })
        }),
        { smooth: 0.12 * s }
      ).paint(pure({ PACK }, (q, n) => (n[2] > 0.20 ? PACK.slice(2) : PACK.slice(1))))
      const core = sdf.union(
        sdf.sphere(0.95 * s).at(pTop[0], pTop[1], pTop[2] + 1.15 * s),
        sdf.capsule([pTop[0], pTop[1], pTop[2] + 0.85 * s], [pTop[0], pTop[1], pTop[2] + 2.25 * s], 0.56 * s, 0.26 * s),
        { smooth: 0.12 * s }
      ).paint(pure({ GLOW, FLAME }, (q, n) => (n[2] > -0.15 ? FLAME : GLOW[1])))
      return [stem, petals, core]
    } },
  boiler: { slots: ["back"], colors: { pack: "linen", gear: "brown", fit: "bronze" }, materials: "rounded ivory-ceramic steam boiler vessel banded in bronze, domed cap with top valve ring, glowing sight-glass and slender flanged exhaust smokestack", strap: true, excl: ["hooddown"],
    why: "the hood down lies on the upper back where the boiler sits", size: "a compact rounded ceramic-and-brass steam boiler vessel on the upper back with a slender offset smokestack",
    is: "a post-mythic rounded ceramic-and-brass steam-boiler backpack banded by two horizontal bronze hoops, crowned by a domed brass lid and top valve ring, with a glowing sight-glass and slender flanged exhaust pipe",
    make: (X) => {
      const { M, j, F } = X, sc = 0.5 + 0.5 * (M.torso / TB.torso), back = j.f.map((v) => -v), yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      const z = F.top - 0.34 * M.torso, rTank = 3.05 * sc, hHalf = 3.45 * sc
      const onHi = onTop(X.P, spineAt(j, z), back, SKIP.back), onLo = onTop(X.P, spineAt(j, Math.max(F.waist, z - hHalf * 0.55)), back, SKIP.back)
      const dHi = (onHi[0] - j.pelvis[0]) * back[0] + (onHi[1] - j.pelvis[1]) * back[1]
      const dLo = (onLo[0] - j.pelvis[0]) * back[0] + (onLo[1] - j.pelvis[1]) * back[1]
      const base = dLo > dHi ? [onLo[0], onLo[1], z] : onHi
      const c = base.map((v, e) => v + back[e] * (rTank * 0.96))
      // rounded ivory-ceramic pressure-boiler belly with crisp equatorial bronze band, domed bronze cap & glowing rear sight-glass
      const tank = sdf.ellipsoid([rTank, rTank * 0.86, hHalf]).paint(pure({ hHalf, PACK, FIT, GLOW }, (q) => {
        if (q[2] > hHalf * 0.68 || q[2] < -hHalf * 0.72 || Math.abs(q[2]) < 0.36) return FIT
        if (q[1] < -0.7 && Math.abs(q[0]) < 0.82 && Math.abs(q[2] - hHalf * 0.16) < 1.05) return GLOW
        return q[2] > 0 ? PACK.slice(1) : PACK.slice(0, 3)
      }))
      // centered brass valve ring perched neatly atop the bronze boiler dome
      const valve = sdf.torus(0.78 * sc, 0.25 * sc).rotate(90, "x").at(0, 0, hHalf + 0.52 * sc).mat(FIT)
      // slender flanged brass exhaust smokestack rising cleanly above the boiler dome behind the shoulder
      const chZ0 = hHalf * 0.38, chH = 4.9 * sc, chTop = chZ0 + chH
      const chimney = sdf.union(
        sdf.cylinder(0.50 * sc, chH).at(-2.3 * sc, 0.1 * sc, chZ0),
        sdf.cylinder(0.84 * sc, 0.52 * sc).at(-2.3 * sc, 0.1 * sc, chTop - 0.12 * sc),
        { smooth: 0.08 * sc }
      ).paint(pure({ chTop, FIT }, (q, n) => (n[2] > 0.75 && q[2] > chTop + 0.10 ? FIT[0] : FIT)))
      return [sdf.union(tank, valve, chimney).rotate(yaw, "z").at(c)]
    },
    strap: (F, M) => pure({ zMin: F.top - 0.48 * M.torso }, (a, z) => Math.abs(Math.abs(a) - 0.62) < 0.17 && z > zMin) },
  exhaust: { slots: ["back"], colors: { pack: "porcelain", fit: "bronze" }, materials: "low-profile armored porcelain-and-bronze dorsal exhaust manifold with louvered vents and a centered curved vertical bronze exhaust stack with dark-mouthed flue", excl: ["hooddown"],
    why: "the hood down lies on the upper back where the dorsal exhaust manifold mounts", size: "a low-profile dorsal exhaust manifold with a centered curved bronze chimney stack behind the upper back",
    is: "a post-mythic armored dorsal exhaust manifold with horizontal louvered vents and a centered curved vertical antique-bronze exhaust smokestack with open dark-mouthed flue",
    make: (X) => {
      const { M, j, F } = X, sc = 0.54 + 0.46 * (M.torso / TB.torso), back = j.f.map((v) => -v), yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      const z = F.top - 0.34 * M.torso
      const on = onTop(X.P, spineAt(j, z), back, SKIP.back)
      const c = on.map((v, e) => v + back[e] * (0.95 * sc))
      // slim armored dorsal exhaust manifold hugging the upper back cleanly, with recessed dark horizontal exhaust louver vents
      const manifold = sdf.box([5.2 * sc, 2.0 * sc, 5.0 * sc], { round: 0.72 * sc }).paint(pure({ sc, PACK, FIT }, (q) => {
        if (Math.abs(q[2]) > 1.75 * sc) return FIT
        if (q[1] < -0.52 * sc && Math.abs(q[0]) < 1.85 * sc && Math.abs(q[2]) < 1.45 * sc) {
          return Math.floor((q[2] + 4) * 1.15) % 2 === 0 ? FIT[0] : FIT.slice(0, 2)
        }
        return q[2] > 0 ? PACK.slice(1) : PACK.slice(0, 3)
      }))
      // centered curved antique-bronze exhaust elbow & straight vertical smokestack (exX = 0 guarantees identical mirrored W/E, SW/SE and NW/NE profiles; fixed r = 0.98 world px keeps diameter 1.96 px so shaft stays rock-steady 2 px wide across all diagonal walk frames)
      const exY = -2.05 * sc, exTop = 7.95 * sc, rPipe = 0.98
      const stack = sdf.union(
        sdf.capsule([0, -0.35 * sc, 0.55 * sc], [0, exY, 2.05 * sc], rPipe * 1.02, rPipe),
        sdf.cylinder(rPipe, exTop - 1.95 * sc).at(0, exY, 1.95 * sc),
        { smooth: 0.14 * sc }
      ).paint(pure({ exTop, sc, FIT }, (q) => {
        if (q[2] > exTop - 0.85 * sc) return FIT[0]
        return FIT
      }))
      return [sdf.union(manifold, stack).rotate(yaw, "z").at(c)]
    } },
  smokestack: { slots: ["back"], colors: { pack: "brown", fit: "bronze", device: "mustard" }, materials: "compact vertical dark-bronze dorsal steam cylinder banded in brass, connected by an elbow pipe to a stout stepped vertical bronze chimney stack", excl: ["hooddown"],
    why: "the hood down lies on the upper back where the dorsal steam tank and chimney mount", size: "a compact dorsal bronze steam cylinder with a stout stepped smokestack rising cleanly behind the left shoulder",
    is: "a cook's or engineer's dorsal bronze boiler pack: compact vertical dark-bronze tank banded in brass with a curved lower elbow feeding a stout stepped bronze chimney stack",
    make: (X) => {
      const { M, j, F } = X, sc = 0.58 + 0.42 * (M.torso / TB.torso), back = j.f.map((v) => -v), yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      const z = F.top - 0.34 * M.torso
      const on = onTop(X.P, spineAt(j, z), back, SKIP.back)
      const c = on.map((v, e) => v + back[e] * (1.85 * sc))
      // compact centered dark-bronze pressure drum with solid brass bands (consistent dark-bronze shading, zero noisy specular flicker)
      const rTank = 2.20 * sc, hTank = 4.45 * sc
      const tank = sdf.union(
        sdf.cylinder(rTank, hTank).at(0, 0, -hTank * 0.5),
        sdf.ellipsoid([rTank * 0.96, rTank * 0.96, 0.95 * sc]).at(0, 0, hTank * 0.5),
        sdf.ellipsoid([rTank * 0.96, rTank * 0.96, 0.95 * sc]).at(0, 0, -hTank * 0.5),
        sdf.sphere(0.62 * sc).at(0, 0, hTank * 0.5 + 0.85 * sc),
        { smooth: 0.14 * sc }
      ).paint(pure({ hTank, sc, PACK, FIT }, (q) => {
        if (Math.abs(q[2] - hTank * 0.36) < 0.52 * sc || Math.abs(q[2] + hTank * 0.36) < 0.52 * sc || q[2] > hTank * 0.62) return FIT.slice(0, 3)
        return PACK.slice(0, 3)
      }))
      // short elbow pipe looping cleanly behind the left shoulder into a stout stepped vertical bronze chimney (positioned so it stays steadily visible beside the left ear in S across all walk frames)
      const chX = -5.20 * sc, chY = -0.20 * sc, zMid = 6.50 * sc, zTop = 11.40 * sc
      const pipe = sdf.union(
        sdf.capsule([-rTank * 0.72, 0, -1.05 * sc], [chX, chY, 0.95 * sc], 0.85 * sc, 0.90 * sc),
        sdf.cylinder(1.46, zMid - 0.85 * sc).at(chX, chY, 0.85 * sc),
        sdf.cylinder(1.18, zTop - zMid + 0.35 * sc).at(chX, chY, zMid - 0.35 * sc),
        sdf.cylinder(1.26, 0.85 * sc).at(chX, chY, zTop - 0.85 * sc),
        { smooth: 0.14 * sc }
      ).paint(pure({ zMid, zTop, sc, PACK, FIT }, (q) => {
        if (q[2] > zTop - 0.88 * sc) return FIT.slice(0, 3)
        if (Math.abs(q[2] - zMid) < 0.55 * sc || Math.abs(q[2] - 1.50 * sc) < 0.55 * sc) return FIT.slice(0, 3)
        return PACK.slice(0, 3)
      }))
      return [sdf.union(tank, pipe).rotate(yaw, "z").at(c)]
    } },
  cistern: { slots: ["back"], colors: { pack: "porcelain", fit: "bronze", face: "moss", fletch: "lavender", gear: "slate" },
    materials: "a bulbous cream-porcelain botanical water cistern banded in antique brass on a four-pillar cradle with domed brass lid, curved siphon carry-ring, luminous aqua water sight-glass, cascading green ivy vines, hanging brass lavender planter box and dark ribbed feed hose",
    excl: ["hooddown"], why: "the hood down lies on the upper back where the botanical cistern mounts",
    size: "a generous spherical porcelain botanical water cistern riding atop a centaur's barrel (or compactly on a biped's back) with brass bands, sight-glass, vines and lavender planter box",
    is: "a gardener automaton's porcelain-and-brass botanical water cistern: bulbous banded porcelain reservoir on a four-pillar brass cradle, domed brass lid with curved siphon handle, luminous turquoise water-level sight-glass on the right flank, hanging brass planter box bursting with purple lavender spikes, cascading green trailing ivy vines and ribbed feed hose",
    make: (X) => {
      const { M, j, F } = X, f = j.f, r = j.r, V = KEYS.visor, FL = KEYS.fletch
      const isCent = !!F.centaur, fallen = !!F.pose?.fallen
      const zScale = isCent ? Math.max(0.28, Math.min(1.15, j.pelvis[2] / 19.5)) : 1
      const sc = isCent ? 1.0 : 0.62 * (0.58 + 0.42 * (M.torso / TB.torso))
      // anchor squarely onto the quadruped barrel deck on centaurs so the grand porcelain sphere towers above her veiled head with a crisp gap behind the veil in W/E, or compactly on upper back for bipeds
      let c
      if (isCent) {
        c = [j.pelvis[0] - f[0] * 8.25, j.pelvis[1] - f[1] * 8.25, j.pelvis[2] + (fallen ? 5.8 : 12.85 * zScale)]
      } else {
        const back = f.map((v) => -v), z = F.top - 0.30 * M.torso
        const on = onTop(X.P, spineAt(j, z), back, SKIP.back)
        c = [on[0] + back[0] * (5.2 * sc), on[1] + back[1] * (5.2 * sc), on[2] + 4.4 * sc]
      }
      const pt = (fw, sd, dz) => [c[0] + f[0] * fw * sc + r[0] * sd * sc, c[1] + f[1] * fw * sc + r[1] * sd * sc, c[2] + dz * sc]
      // 1. Grand bulbous cream-porcelain spherical reservoir banded in antique brass equatorial & meridian hoops + subtle green botanical leaf motifs
      const rEq = 7.55 * sc, rZ = 6.55 * sc
      const tank = sdf.ellipsoid([rEq, rEq, rZ]).at(c).paint(pure({
        cx: c[0], cy: c[1], cz: c[2], fx: f[0], fy: f[1], rx: r[0], ry: r[1], sc, PACK, FIT, FACE,
      }, (q) => {
        const dx = q[0] - cx, dy = q[1] - cy, dz = (q[2] - cz) / sc
        const fw = (dx * fx + dy * fy) / sc, sd = (dx * rx + dy * ry) / sc
        // upper & lower equatorial antique-brass hoops
        if (Math.abs(dz - 2.95) < 0.56 || Math.abs(dz + 3.05) < 0.56) return FIT
        // vertical meridian brass ribs framing the front, back, left & right panels cleanly
        const ang = Math.atan2(sd, fw)
        if (Math.abs(Math.sin(ang * 2)) < 0.13 && dz > -4.3 && dz < 4.9) return FIT
        // delicate sage-green 3-leaf botanical sprout motif painted on left, right, back & front porcelain panels
        const panelA = Math.abs(((ang + Math.PI * 1.25) % (Math.PI * 0.5) + Math.PI * 0.5) % (Math.PI * 0.5) - Math.PI * 0.25)
        if (Math.abs(dz) < 2.25 && panelA < 0.34) {
          const stem = panelA < 0.060 && dz > -1.55 && dz < 1.45
          const wing = Math.abs(panelA - 0.18) < 0.082 && dz > -0.40 && dz < 0.75
          const tip = panelA < 0.105 && dz > 0.85 && dz < 1.85
          if (stem || wing || tip) return FACE.slice(0, 3)
        }
        return PACK
      }))
      // 2. Domed antique-brass lid + proud arched overhead carry-ring & curved siphon pipe towering above the hood
      const lid = sdf.union(
        sdf.cylinder(5.55 * sc, 1.05 * sc).at(pt(0, 0, 5.55)),
        sdf.ellipsoid([5.15 * sc, 5.15 * sc, 2.25 * sc]).at(pt(0, 0, 6.25)),
        sdf.cylinder(0.95 * sc, 1.05 * sc).at(pt(0, 0, 8.05)),
        sdf.torus(1.32 * sc, 0.46 * sc).rotate(90, "x").rotate((-Math.atan2(f[0], f[1]) * 180) / Math.PI, "z").at(pt(0, 0, 9.95)),
        // curved L-shaped brass siphon pipe looping from the top ring over to the rear-right lid
        sdf.capsule(pt(0, 1.15, 9.95), pt(-1.65, 3.55, 9.95), 0.52 * sc, 0.52 * sc),
        sdf.capsule(pt(-1.65, 3.55, 9.95), pt(-1.95, 3.75, 6.45), 0.52 * sc, 0.56 * sc),
        { smooth: 0.18 * sc }
      ).mat(FIT)
      // 3. Open architectural 4-pillar antique-brass cradle rack + recessed shadowed central pedestal drum resting cleanly on the quadruped barrel deck
      const zDeck = fallen ? -6.4 : -12.0
      const cradleDrum = sdf.cylinder(2.55 * sc, 5.45 * sc).at(pt(0, 0, zDeck + 0.75)).mat(FIT.slice(0, 2))
      const cradleFrame = sdf.union(
        ...[[-3.65, -3.65], [-3.65, 3.65], [3.65, -3.65], [3.65, 3.65]].map(([pf, ps]) => sdf.capsule(pt(pf, ps, zDeck + 0.35), pt(pf * 0.94, ps * 0.94, -5.05), 0.72 * sc, 0.68 * sc)),
        sdf.capsule(pt(-3.75, -3.75, zDeck + 0.45), pt(3.75, -3.75, zDeck + 0.45), 0.58 * sc, 0.58 * sc),
        sdf.capsule(pt(-3.75, 3.75, zDeck + 0.45), pt(3.75, 3.75, zDeck + 0.45), 0.58 * sc, 0.58 * sc),
        sdf.capsule(pt(-3.75, -3.75, zDeck + 0.45), pt(-3.75, 3.75, zDeck + 0.45), 0.58 * sc, 0.58 * sc),
        sdf.capsule(pt(3.75, -3.75, zDeck + 0.45), pt(3.75, 3.75, zDeck + 0.45), 0.58 * sc, 0.58 * sc),
        { smooth: 0.16 * sc }
      ).mat(FIT)
      const cradle = sdf.union(cradleDrum, cradleFrame)
      // 4. Luminous turquoise-aqua water-level sight-glass framed in brass on the right-front flank (prominently visible in S, SE, E, NE, N!) + vertical drain tube into the planter
      const sgFw = 2.05, sgSd = 6.95
      const sightBezel = sdf.union(
        sdf.capsule(pt(sgFw, sgSd, -1.85), pt(sgFw, sgSd, 2.75), 1.45 * sc, 1.45 * sc),
        sdf.capsule(pt(sgFw, sgSd - 0.20, -2.95), pt(sgFw * 0.60, sgSd - 0.55, -7.85), 0.52 * sc, 0.52 * sc),
        { smooth: 0.16 * sc }
      ).mat(FIT)
      const sightTube = sdf.capsule(pt(sgFw + 0.35, sgSd + 0.42, -1.35), pt(sgFw + 0.35, sgSd + 0.42, 2.25), 1.02 * sc, 1.02 * sc)
        .paint(pure({ cz: c[2], sc, V, PACK }, (q) => {
          const dz = (q[2] - cz) / sc
          // bottom 68% filled with luminous glowing aqua water; upper 32% cool pale glass meniscus
          if (dz < 0.85) return dz > 0.45 ? V[2] : V
          return PACK.slice(2)
        }))
      // 5. Hanging antique-brass planter box on her right flank bursting with lush green leaves & bold vivid purple lavender flower spikes (visible in S, SE, E, NE, N!)
      const plFw = 0.65, plSd = 6.25, plZ = fallen ? -5.4 : -9.85
      const pFr = frame(pt(plFw, plSd, plZ), f, r)
      const planterBox = inFrame(pFr, [-2.75 * sc, 2.75 * sc], [-1.95 * sc, 1.95 * sc], [-1.95 * sc, 1.55 * sc],
        pure({ sc }, (t, s, w) => {
          const u = Math.max(0, Math.min(1, (w + 1.95 * sc) / (3.50 * sc)))
          const ht = (2.15 + 0.48 * u) * sc, hs = (1.42 + 0.40 * u) * sc
          return Math.max(Math.abs(t) - ht, Math.abs(s) - hs, Math.abs(w + 0.20 * sc) - 1.75 * sc) - 0.14 * sc
        }),
        pure({ sc, FIT }, (t, s, w) => (w > 1.05 * sc ? FIT.slice(1) : w < -1.25 * sc ? FIT[0] : FIT)))
      const planterFoliage = sdf.union(
        ...[[-1.6, 0.15], [-0.5, 0.65], [0.65, 0.55], [1.65, 0.10], [0.0, -0.50]].map(([df, ds]) =>
          sdf.ellipsoid([1.22 * sc, 1.22 * sc, 0.96 * sc]).at(pt(plFw + df, plSd + ds, plZ + 2.05))
        ),
        { smooth: 0.26 * sc }
      ).paint(pure({ cz: c[2] + (plZ + 2.05) * sc, FACE }, (q, n) => (n[2] > 0.35 || q[2] > cz ? FACE.slice(1) : FACE.slice(0, 3))))
      // 5 bold vivid upright purple lavender flower spikes rising proudly above the planter box
      const lavender = sdf.union(
        ...[[-1.55, 0.20, 3.15], [-0.65, 0.55, 4.15], [0.25, 0.40, 4.55], [1.15, 0.45, 3.95], [1.75, 0.0, 2.95]].map(([df, ds, h]) =>
          sdf.capsule(pt(plFw + df, plSd + ds, plZ + 2.25), pt(plFw + df * 1.08, plSd + ds + 0.25, plZ + 2.25 + h), 0.56 * sc, 0.34 * sc)
        ),
        { smooth: 0.12 * sc }
      ).mat(FL)
      // 6. Lush cascading bright-green trailing ivy vines tumbling from under the brass lid down the rear-right rim + cheerful sprig on the upper-left rim
      const vinePts = [
        // primary lush cascade spilling over rear-right shoulder (prominent in S, SE, E, NE, N!)
        [[-0.6, 5.2, 6.2], [-1.4, 7.5, 5.4], [-1.8, 8.3, 3.0], [-1.6, 8.2, 0.2], [-1.0, 7.9, -2.6]],
        // secondary rear trailing vine cascading down the back-left/back (prominent in W, NW, N!)
        [[-4.2, 3.2, 6.0], [-6.4, 4.2, 4.6], [-7.6, 3.8, 2.0], [-8.0, 3.1, -0.8], [-7.7, 2.2, -3.4]],
        // cheerful bright leaf sprig peeking over the upper-left crown rim (frames the upper-right in S & W!)
        [[0.5, -5.0, 6.2], [-0.5, -6.8, 6.5], [-1.2, -7.6, 5.2]],
      ]
      const vines = sdf.union(
        ...vinePts.flatMap((chain) => {
          const segs = []
          for (let i = 0; i < chain.length - 1; i++) {
            const a = pt(...chain[i]), b = pt(...chain[i + 1])
            segs.push(sdf.capsule(a, b, 0.64 * sc, 0.56 * sc))
            segs.push(sdf.ellipsoid([1.08 * sc, 1.08 * sc, 0.72 * sc]).at(lerp(a, b, 0.55)))
          }
          segs.push(sdf.ellipsoid([0.96 * sc, 0.96 * sc, 0.66 * sc]).at(pt(...chain[chain.length - 1])))
          return segs
        }),
        { smooth: 0.20 * sc }
      ).paint(pure({ FACE }, (q, n) => (n[2] > 0.35 ? FACE.slice(2) : n[2] < -0.35 ? FACE.slice(0, 2) : FACE.slice(1))))
      // 7. Flexible dark ribbed feed hose curving from front lower cradle into the upper back/neck collar
      const hoseStart = pt(3.8, 0, fallen ? -5.0 : -10.2)
      const hoseEnd = [j.chest[0] - f[0] * 1.9, j.chest[1] - f[1] * 1.9, j.chest[2] - 0.8]
      const hoseMid = [lerp(hoseStart, hoseEnd, 0.52)[0], lerp(hoseStart, hoseEnd, 0.52)[1], hoseStart[2] + 1.8 * sc]
      const hose = sdf.union(
        sdf.capsule(hoseStart, hoseMid, 0.76 * sc, 0.68 * sc),
        sdf.capsule(hoseMid, hoseEnd, 0.68 * sc, 0.62 * sc),
        { smooth: 0.26 * sc }
      ).paint(pure({ GEAR }, (q) => (Math.floor((q[0] + q[1] + q[2]) * 1.35) % 2 ? GEAR.slice(0, 2) : GEAR.slice(1, 3))))
      return [tank, lid, cradle, sightBezel, sightTube, planterBox, planterFoliage, lavender, vines, hose]
    } },
  wateringcan: { slots: ["off", "held"], hands: 1, grip: "can", colors: { fit: "bronze", face: "moss" },
    materials: "a gleaming antique-brass botanical watering can with arched overhead carry handle, subtle leaf emblem, angled conical spout and flared perforated rose sprinkler head",
    size: "by the body and hand: a graceful gleaming antique-brass watering can hanging from the fist",
    is: "a gardener's antique-brass watering can hung from the fist by its arched overhead bail handle: cylindrical brass body with rolled top & bottom rims, painted green leaf sprout mark, long angled conical pouring spout and flared round rose sprinkler head",
    make: (X) => {
      const { M, j, G: G0 } = X
      const s = Math.max(0.88, Math.min(1.18, (M.h / 36) * 0.45 + (M.hand / 1.25) * 0.55))
      const fx = j.f[0], fy = j.f[1], rx = j.r[0], ry = j.r[1]
      const sw = hung(X.F, [0, 0, 0], 0.45), G = [G0[0] + sw[0], G0[1] + sw[1], G0[2]]
      const rCan = 2.05 * s, hCan = 3.65 * s
      const zTop = G0[2] - Math.max(2.15 * s, M.hand + 0.95 * s), zBot = zTop - hCan, zMid = (zTop + zBot) * 0.5
      // spout points cleanly forward & slightly outward on the arm's side so it reads unmistakably in S, SW, W, NW, N, NE, E, SE
      const spDir = unit([fx * 0.82 + X.sd * rx * 0.57, fy * 0.82 + X.sd * ry * 0.57, 0])
      const spSide = [-spDir[1], spDir[0], 0]
      const pCan = (fw, sd, dz) => [G[0] + spDir[0] * fw + spSide[0] * sd, G[1] + spDir[1] * fw + spSide[1] * sd, zMid + dz]
      // cylindrical antique-brass can body with rolled upper/lower rims and subtle botanical leaf badge
      const body = sdf.union(
        sdf.cylinder(rCan, hCan).at(G[0], G[1], zBot),
        sdf.torus(rCan * 0.98, 0.24 * s).at(G[0], G[1], zTop - 0.15 * s),
        sdf.torus(rCan * 1.02, 0.26 * s).at(G[0], G[1], zBot + 0.20 * s),
        { smooth: 0.08 * s }
      ).paint(pure({ gx: G[0], gy: G[1], zTop, zBot, zMid, rCan, s, FIT, FACE }, (q, n) => {
        if (n[2] > 0.72 && Math.hypot(q[0] - gx, q[1] - gy) < rCan * 0.72) return FIT[0]
        if (Math.abs(q[2] - zMid) < 0.85 * s && Math.abs((q[0] - gx) * n[0] + (q[1] - gy) * n[1]) > rCan * 0.82) {
          // subtle sage botanical sprout mark around the belly
          if (Math.abs(n[0]) < 0.22 || Math.abs(n[1]) < 0.22) return FACE.slice(0, 3)
        }
        if (q[2] > zTop - 0.38 * s) return FIT.slice(1)
        if (q[2] < zBot + 0.42 * s) return FIT[0]
        return FIT
      }))
      // arched overhead brass carry handle passing cleanly through the fist G0
      const hL = pCan(-rCan * 0.85, 0, hCan * 0.44), hR = pCan(rCan * 0.85, 0, hCan * 0.44)
      const hMidL = [lerp(hL, G0, 0.55)[0], lerp(hL, G0, 0.55)[1], G0[2] - 0.25 * s]
      const hMidR = [lerp(hR, G0, 0.55)[0], lerp(hR, G0, 0.55)[1], G0[2] - 0.25 * s]
      const handle = sdf.union(
        sdf.capsule(hL, hMidL, 0.28 * s, 0.28 * s),
        sdf.capsule(hMidL, G0, 0.28 * s, 0.28 * s),
        sdf.capsule(G0, hMidR, 0.28 * s, 0.28 * s),
        sdf.capsule(hMidR, hR, 0.28 * s, 0.28 * s),
        { smooth: 0.18 * s }
      ).mat(FIT)
      // angled conical pouring spout + flared round brass rose sprinkler nozzle
      const sp0 = pCan(rCan * 0.78, 0, -hCan * 0.24)
      const sp1 = pCan(rCan + 2.85 * s, 0, hCan * 0.58)
      const spU = unit([sp1[0] - sp0[0], sp1[1] - sp0[1], sp1[2] - sp0[2]])
      const roseEnd = [sp1[0] + spU[0] * 0.95 * s, sp1[1] + spU[1] * 0.95 * s, sp1[2] + spU[2] * 0.95 * s]
      const spout = sdf.union(
        sdf.capsule(sp0, sp1, 0.56 * s, 0.34 * s),
        sdf.capsule(sp1, roseEnd, 0.42 * s, 1.15 * s).intersect(sdf.plane(spU, dot3(spU, roseEnd))),
        { smooth: 0.10 * s }
      ).paint(pure({ rx0: roseEnd[0], ry0: roseEnd[1], rz0: roseEnd[2], ux: spU[0], uy: spU[1], uz: spU[2], s, FIT }, (q) => {
        const dFace = (q[0] - rx0) * ux + (q[1] - ry0) * uy + (q[2] - rz0) * uz
        return dFace > -0.22 * s ? FIT[0] : FIT
      }))
      return [body, handle, spout]
    } },
  ladle: { slots: ["held", "off"], hands: 1, grip: "utensil", colors: { fit: "gilt" }, materials: "a sturdy gleaming brass chef's soup ladle with bold curved top hanging hook and deep hemispherical bowl", size: "by the body and hand: a sturdy gleaming brass chef's ladle held upright",
    is: "a sturdy antique-brass chef's soup ladle held upright in the fist: solid vertical stem rising to a bold curved J-hook top handle and descending into a deep hemispherical soup bowl with dark hollow interior",
    make: (X) => {
      const { M, j } = X, s = Math.max(0.88, Math.min(1.16, (M.h / 32) * 0.48 + (M.hand / 1.45) * 0.52))
      const rx = j.r[0], ry = j.r[1], fx = j.f[0], fy = j.f[1]
      // anchor directly to the hand joint + fixed body-frame fist offset (immune to forearm IK angle drift so pixels stay locked during walk pump)
      const H0 = X.A?.hand ?? X.G
      const G0 = [H0[0] + rx * (X.sd * 0.65 * M.hand) + fx * (0.28 * M.hand), H0[1] + ry * (X.sd * 0.65 * M.hand) + fy * (0.28 * M.hand), H0[2] - 0.12 * M.hand]
      const zBot = G0[2] - 4.35 * s, zTop = G0[2] + 5.35 * s
      // sturdy brass shaft + bold curved top J-hook (r >= 0.54 px so hook stays 100% solid across every walk frame)
      const hx = X.sd * rx * 0.84 + fx * 0.54, hy = X.sd * ry * 0.84 + fy * 0.54
      const stem = sdf.union(
        sdf.capsule([G0[0], G0[1], zBot], [G0[0], G0[1], zTop], 0.56 * s, 0.54 * s),
        sdf.capsule([G0[0], G0[1], zTop], [G0[0] + hx * 1.55 * s, G0[1] + hy * 1.55 * s, zTop + 0.55 * s], 0.54 * s, 0.52 * s),
        sdf.capsule([G0[0] + hx * 1.55 * s, G0[1] + hy * 1.55 * s, zTop + 0.55 * s], [G0[0] + hx * 2.05 * s, G0[1] + hy * 2.05 * s, zTop - 1.35 * s], 0.52 * s, 0.48 * s),
        { smooth: 0.22 * s }
      ).mat(FIT)
      // generous deep hemispherical brass soup bowl at the lower end with dark recessed interior on top
      const rBowl = 2.05 * s, bCx = G0[0] + fx * 0.35 * s, bCy = G0[1] + fy * 0.35 * s, bCz = zBot - 0.15 * s
      const bowl = sdf.sphere(rBowl).at(bCx, bCy, bCz)
        .intersect(sdf.plane([0, 0, 1], bCz + 0.30 * s))
        .paint(pure({ bCx, bCy, bCz, rBowl, s, FIT }, (q, n) => {
          if (n[2] > 0.65 && q[2] > bCz + 0.05 * s) {
            return Math.hypot(q[0] - bCx, q[1] - bCy) > rBowl * 0.68 ? FIT.slice(1) : FIT[0]
          }
          return n[2] < -0.35 ? FIT.slice(0, 2) : FIT
        }))
      return [stem, bowl]
    } },
  pot: { slots: ["off", "held"], hands: 1, grip: "tray", colors: { pack: "brown", fit: "bronze" }, materials: "a squat lidded dark-bronze stew pot with crisp lid seam, twin side handles and compact bronze lid knob", size: "by the body and hand: a chunky lidded bronze cooking pot cradled on the palm",
    is: "a chunky squat lidded dark-bronze chef's stew pot cradled cleanly on the upturned palm: rounded dark-bronze Dutch-oven body, crisp dark lid seam, twin side handles, domed dark-bronze lid and compact brass knob",
    make: (X) => {
      const { M, j } = X, s = Math.max(0.88, Math.min(1.16, (M.h / 32) * 0.48 + (M.hand / 1.45) * 0.52))
      const yaw = (-Math.atan2(j.f[0], j.f[1]) * 180) / Math.PI
      const rPot = 2.85 * s, hPot = 2.85 * s
      // anchor directly to the hand joint + fixed body-frame palm offset so the pot never sub-pixel shifts when the elbow bends
      const H0 = X.A?.hand ?? X.G
      const pBase = [H0[0] + j.f[0] * 0.62 * s + j.r[0] * (X.sd * 1.38 * s), H0[1] + j.f[1] * 0.62 * s + j.r[1] * (X.sd * 1.38 * s), H0[2] + 0.42 * s]
      const body = sdf.union(
        sdf.cylinder(rPot, hPot).at(0, 0, 0),
        sdf.ellipsoid([rPot * 0.98, rPot * 0.98, 0.82 * s]).at(0, 0, 0.16 * s),
        sdf.torus(rPot * 1.06, 0.36 * s).at(0, 0, hPot),
        sdf.ellipsoid([rPot * 0.95, rPot * 0.95, 1.02 * s]).at(0, 0, hPot + 0.14 * s),
        sdf.sphere(0.68 * s).at(0, 0, hPot + 1.38 * s),
        ...[-1, 1].map((sd) => sdf.torus(0.65 * s, 0.26 * s).rotate(90, "x").at(sd * (rPot + 0.36 * s), 0, hPot - 0.68 * s)),
        { smooth: 0.10 * s }
      ).paint(pure({ rPot, hPot, s, PACK, FIT }, (q) => {
        // crisp gleaming brass rim band & centered lid knob over rich dark-iron/charcoal-bronze pot body & domed lid so it pops cleanly in every view
        if (q[2] > hPot + 1.04 * s) return FIT
        if (Math.abs(q[2] - hPot) < 0.36 * s) return FIT
        return PACK.slice(0, 2)
      })).rotate(yaw, "z").at(pBase)
      return [body]
    } },
  scrollcase: { slots: ["back"], colors: { pack: "canvas", gear: "brown", fit: "bronze" },
    materials: "an antique-parchment cylindrical map scroll case with flanged bronze end-caps and twin buckled leather mounting straps",
    size: "1.05 times the trunk long, slung diagonally across the right upper back with its capped top rising cleanly over the right shoulder",
    is: "a cartographer's or courier's cylindrical map scroll case slung diagonally across the upper-right back: flanged bronze caps, parchment-tan tube body and twin dark-brown buckled leather straps",
    make: (X) => {
      const { M, j, F } = X, sc = 0.54 + 0.46 * (M.torso / TB.torso), rC = 1.65 * sc, Lc = 1.08 * M.torso
      const back = j.f.map((v) => -v), z = F.top - 0.30 * M.torso
      const on = onTop(X.P, spineAt(j, z), back, SKIP.back)
      // angled diagonally along the upper-right back (+j.r = character's right shoulder: viewer's left in S, viewer's right in N)
      const c = [on[0] + back[0] * (rC + 0.45) + j.r[0] * (2.65 * sc), on[1] + back[1] * (rC + 0.45) + j.r[1] * (2.65 * sc), on[2] + 1.55 * sc]
      const axis = unit([back[0] * 0.18 + j.r[0] * 0.48, back[1] * 0.18 + j.r[1] * 0.48, 0.88])
      const fr = frame(c, axis, back), m = Lc / 2
      const tube = rod(fr, -m, m, rC, rC, pure({ m, PACK, GEAR, FIT }, (t) => {
        if (t > m - 1.15 || t < -m + 1.05) return FIT
        if (Math.abs(t - m * 0.34) < 0.85 || Math.abs(t + m * 0.28) < 0.85) return GEAR
        return PACK
      }))
      const topRim = rod(fr, m - 1.25, m - 0.15, rC * 1.18, rC * 1.18, pure({ FIT }, () => FIT.slice(1)))
      const botRim = rod(fr, -m + 0.05, -m + 1.05, rC * 1.14, rC * 1.14, pure({ FIT }, () => FIT))
      const strap1 = rod(fr, m * 0.34 - 0.72, m * 0.34 + 0.72, rC * 1.12, rC * 1.12, pure({ GEAR }, () => GEAR.slice(0, 3)))
      const strap2 = rod(fr, -m * 0.28 - 0.72, -m * 0.28 + 0.72, rC * 1.12, rC * 1.12, pure({ GEAR }, () => GEAR.slice(0, 3)))
      return [sdf.union(tube, topRim, botRim, strap1, strap2)]
    } },
  map: { slots: ["held"], hands: 2, grip: "read", bothGrip: true, colors: { face: "linen", gear: "brown" },
    materials: "an unfolded creased parchment field map with sepia border trim and cartographic route markings",
    size: "spanning smoothly between both hands held before the waist/chest, tilted gently toward the viewer's gaze",
    is: "an open V-folded parchment cartographer's map held in both hands before the chest: warm cream parchment sheet with central vertical fold shadow and delicate brown map lines",
    make: (X) => {
      const { j, F } = X
      const L = fistOf(F, j.arms[0]), R = fistOf(F, j.arms[1])
      const mid = [(L[0] + R[0]) / 2 + j.f[0] * 1.05, (L[1] + R[1]) / 2 + j.f[1] * 1.05, (L[2] + R[2]) / 2 + 0.75]
      const span = Math.max(4.4, Math.hypot(R[0] - L[0], R[1] - L[1], R[2] - L[2]))
      const wHalf = span * 0.56 + 1.15, hHalf = 2.40
      // sheet tilted ~48 deg back toward the reader so its upper face reads like an open chart held before the waist in S, SW, W, and NW
      const upVec = unit([UP[0] * 0.66 - j.f[0] * 0.75, UP[1] * 0.66 - j.f[1] * 0.75, UP[2] * 0.66])
      const sideVec = unit([R[0] - L[0], R[1] - L[1], 0])
      const fr = frame(mid, upVec, sideVec)
      // subtle open-book V-crease (center dips gently toward the reader, outer wings angle forward)
      const sheet = inFrame(fr, [-hHalf, hHalf], [-wHalf, wHalf], [-0.95, 0.95],
        pure({ hHalf, wHalf }, (t, s, w) => {
          const fold = 0.24 * Math.abs(s) - 0.35
          return Math.max(Math.abs(t) - hHalf, Math.abs(s) - wHalf, Math.abs(w - fold) - 0.36)
        }),
        pure({ hHalf, wHalf, FACE, GEAR }, (t, s) => {
          if (Math.abs(s) < 0.38) return GEAR.slice(1, 3)
          if (Math.abs(t) > hHalf - 0.45 || Math.abs(s) > wHalf - 0.45) return FACE.slice(1, 3)
          // crisp delicate cartographic coast/route strokes
          if (Math.abs(t - Math.sin(s * 1.15) * 0.95) < 0.32 || (Math.abs(s - 1.25) < 0.28 && Math.abs(t) < 1.1)) return GEAR.slice(1, 3)
          return FACE.slice(2)
        })
      )
      return [sheet]
    } },
  pouch: { slots: ["hip"], colors: { gear: "brown", fit: "bronze" }, materials: "leather, a toggle", size: "by the hand: 2.6 hands wide",
    is: "a belt pouch on the right hip, to the front: a leather bag, its flap over its top with a dark row under its edge, a toggle",
    make: (X) => {
      const { M, j, F } = X, a = 0.6, way = unit([0, 1].map((e) => j.f[e] * Math.cos(a) + j.r[e] * Math.sin(a)).concat(0)), S = [2.6 * M.hand + 0.6, 1.4 * M.hand + 0.4, 2.4 * M.hand + 0.8]
      const on = onTop(X.P, [j.pelvis[0], j.pelvis[1], F.waist - 0.9], way, SKIP.hip), yaw = (-Math.atan2(way[0], way[1]) * 180) / Math.PI
      return [sdf.box(S, { round: 0.5 }).paint((q) => (q[2] > S[2] * 0.05 ? (q[2] < S[2] * 0.05 + 0.5 ? GEAR[0] : Math.abs(q[0]) < 0.4 && q[2] < S[2] * 0.2 ? FIT.slice(1) : GEAR.slice(1)) : GEAR.slice(0, 3)))
        .rotate(yaw, "z").at(on.map((v, e) => v + way[e] * (S[1] / 2 - 0.1) - UP[e] * (S[2] / 2 - 0.9)))]
    } },
  scabbard: { slots: ["hip"], colors: { gear: "brown", fit: "bronze", steel: "steel" }, materials: "a leather scabbard, a locket and a chape, the sword's hilt",
    size: "the sword's blade (by its bearer's arm) and a little more", is: "the sword's scabbard on the left hip, hung back from the belt: the sword's hilt standing out of it forward, or its mouth dark when a hand holds the sword",
    make: (X) => {
      const { M, j, F, W } = X, a = -1.3, way = unit([0, 1].map((e) => j.f[e] * Math.cos(a) + j.r[e] * Math.sin(a)).concat(0)), L = swordLen(M) + 0.6, bw = 1.2 + 0.2 * M.hand
      const on = onTop(X.P, [j.pelvis[0], j.pelvis[1], F.waist - 0.3], way, SKIP.hip), fr = frame(on.map((v, e) => v + way[e] * 0.55), [-j.f[0] * 0.55 + way[0] * 0.15, -j.f[1] * 0.55 + way[1] * 0.15, -1], j.f)
      const drawn = [W.held, W.off].some((q) => q?.key === "sword")
      // (the sheath the sword's: leather narrowing as its blade does, its throat a locket of the fittings' metal
      // with a dark row under it, its tip a chape; the sword's hilt standing out of its mouth, the guard on the locket)
      const sheath = slab(fr, [[0, -bw], [L - 2, -bw * 0.72], [L - 0.5, -0.45], [L, 0], [L - 0.5, 0.45], [L - 2, bw * 0.72], [0, bw]], 0.5,
        (t, s, w, n) => (drawn && t < 0.3 && dot3(n, fr.U) < -0.5 ? STEEL[0] : t < 1.1 || t > L - 1.8 ? FIT : t < 1.6 ? GEAR[0] : GEAR.slice(0, 3)))
      if (drawn) return [sheath]
      const h = M.hand, t0 = -0.6
      return [sheath, ...hilt(fr, h, t0, t0 - 2.2 * h - 1.15)]
    } },
  lantern: { slots: ["held", "off"], hands: 1, grip: "hang", colors: { fit: "iron" }, materials: "a dark wrought-iron hexagonal gothic lantern with open suspension ring, overhanging peaked roof, luminous faceted glass chamber and pointed drop-finial base", size: "by the body and hand: a hanging hexagonal gothic lantern",
    is: "a hexagonal gothic lantern hung from the fist by an open suspension ring: steep overhanging six-sided roof, straight-walled luminous faceted glass lit by a warm inner flame core, stepped base tray and pointed drop-finial",
    make: (X) => {
      // (hexagonal gothic silhouette: open bail ring clearing the fist -> wide overhanging 6-sided peaked roof ->
      // tall nearly-straight faceted glowing glass with gothic top arch spandrels -> overhanging base tray + pointed finial)
      const { M, j, G: G0 } = X
      const s = Math.max(0.90, Math.min(1.20, (M.h / 34) * 0.48 + (M.hand / 1.35) * 0.52))
      const fx = j.f[0], fy = j.f[1], rx = j.r[0], ry = j.r[1], yaw = (-Math.atan2(fx, fy) * 180) / Math.PI
      const sw = hung(X.F, [0, 0, 0], 0.8), G = [G0[0] + sw[0], G0[1] + sw[1], G0[2]]
      const ringDrop = Math.max(2.35 * s, M.hand + 1.05 * s)
      const zCapTop = G0[2] - ringDrop, capH = 1.85 * s, zEaves = zCapTop - capH
      const glassH = 4.20 * s, zGlassBot = zEaves - glassH, zMid = zGlassBot + glassH * 0.49
      const baseH = 0.42 * s, finH = 1.35 * s, zFinTip = zGlassBot - baseH - finH
      const rCap = 2.28 * s, rTop = 1.48 * s, rBot = 1.34 * s
      const hexFrustum = (z0, h, r0, r1) => {
        const mr = Math.max(r0, r1) * 1.16 + 0.5, scale = 1 / Math.hypot(1, (r1 - r0) / h)
        return sdf.field(pure({ gx: G[0], gy: G[1], fx, fy, rx, ry, z0, h, r0, r1, scale }, (x, y, z) => {
          const dx = x - gx, dy = y - gy
          const u = Math.abs(dx * rx + dy * ry), v = Math.abs(dx * fx + dy * fy)
          const t = Math.max(0, Math.min(1, (z - z0) / h)), r = r0 + (r1 - r0) * t
          const side = (Math.max(v, v * 0.5 + u * 0.8660254) - r) * scale
          const dz = Math.max(z0 - z, z - (z0 + h))
          const ox = Math.max(side, 0), oz = Math.max(dz, 0)
          return Math.hypot(ox, oz) + Math.min(Math.max(side, dz), 0)
        }), [G[0] - mr, G[1] - mr, z0 - 0.5], [G[0] + mr, G[1] + mr, z0 + h + 0.5])
      }
      const ring = sdf.union(
        sdf.torus(0.76 * s, 0.28 * s).rotate(90, "x").rotate(yaw + 25, "z").at(G[0], G[1], zCapTop + 0.96 * s),
        sdf.capsule(G0, [G[0], G[1], zCapTop + 1.65 * s], 0.26 * s, 0.26 * s),
        sdf.sphere(0.46 * s).at(G[0], G[1], zCapTop + 0.06 * s),
      ).mat(FIT)
      const roof = sdf.union(
        hexFrustum(zEaves, capH, rCap, 0.42 * s),
        hexFrustum(zEaves - 0.12 * s, 0.40 * s, rCap + 0.14 * s, rCap + 0.10 * s),
        { smooth: 0.06 * s },
      ).paint(pure({ zEaves, FIT }, (q, n) => (n[2] < -0.35 || q[2] < zEaves - 0.02 ? FIT[0] : FIT)))
      const base = sdf.union(
        hexFrustum(zGlassBot - baseH + 0.02 * s, baseH, rBot + 0.36 * s, rBot + 0.46 * s),
        hexFrustum(zFinTip, finH + 0.08 * s, 0.44 * s, rBot - 0.04 * s),
        sdf.sphere(0.44 * s).at(G[0], G[1], zFinTip),
        { smooth: 0.06 * s },
      ).paint(pure({ zGlassBot, FIT }, (q, n) => (n[2] < -0.45 ? FIT.slice(0, 2) : FIT)))
      const glass = hexFrustum(zGlassBot, glassH, rBot, rTop).paint(pure({ gx: G[0], gy: G[1], fx, fy, rx, ry, zGlassBot, zEaves, zMid, s, FIT, FLAME, GLOW }, (q) => {
        if (q[2] < zGlassBot + 0.26 * s || q[2] > zEaves - 0.30 * s) return FIT[0]
        const dx = q[0] - gx, dy = q[1] - gy
        const u = Math.abs(dx * rx + dy * ry), v = Math.abs(dx * fx + dy * fy)
        const nearCorner = v < 0.28 * s || Math.abs(v * 0.5 - u * 0.8660254) < 0.24 * s
        if (q[2] > zEaves - 0.78 * s && nearCorner) return FIT[0]
        return Math.abs(q[2] - zMid) < 1.28 * s && !nearCorner ? FLAME : GLOW
      }))
      return [ring, roof, base, glass]
    } },
  scales: { slots: ["held", "off"], hands: 1, grip: "balance", colors: { steel: "silver" }, materials: "an ornate high-contrast silver/steel balance scale with open top suspension ring, tall ornate '+' vertical fulcrum spindle, gracefully scrolled horizontal cross-beam, airy triangular chain suspensions and wide gleaming crescent weighing saucers", size: "by the body and hand: iconic balanced scales of justice held high and clear out to the side",
    is: "ornate metallic scales of justice hanging from a free-swiveling top ring: tall central '+' vertical fulcrum needle clearing the poised fingers, level wide scrolled cross-beam presenting cleanly broadside in all 8 compass views, airy slender V-chains and two gleaming shallow silver weighing saucers",
    make: (X) => {
      const { M, j, G: G0 } = X
      const s = Math.max(0.88, Math.min(1.14, (M.h / 34) * 0.48 + (M.hand / 1.35) * 0.52))
      const sw = hung(X.F, [0, 0, 0], 0.22), G = [G0[0] + sw[0], G0[1] + sw[1], G0[2]]
      // free-swiveling hanging scale aligns its cross-beam cleanly with the horizontal screen axis so BOTH saucers stay dead-level, broadside and iconic in every compass view (S, SW, W, NW, N, NE, E, SE)
      let bx = j.r[0], by = j.r[1]
      if (j.screen) {
        const o0 = j.screen([0, 0, 0])
        const sx = j.screen([1, 0, 0])[0] - o0[0], sy = j.screen([0, 1, 0])[0] - o0[0]
        const sl = Math.hypot(sx, sy)
        if (sl > 1e-4) { bx = sx / sl; by = sy / sl }
      }
      const beamYaw = (Math.atan2(by, bx) * 180) / Math.PI
      // generous vertical drop below the fist so the top suspension ring + tall ornate '+' central fulcrum pillar read clearly above the cross-beam
      const zBeam = G0[2] - Math.max(4.35 * s, M.hand + 3.05 * s), beamW = 5.05 * s, panDrop = 5.25 * s, zPan = zBeam - panDrop, rPan = 2.30 * s
      const GLINT = KEYS.steel[4]
      // open circular top suspension ring + tall central '+' balance pillar & fulcrum medallion + wide gracefully scrolled cross-beam
      const top = sdf.union(
        sdf.capsule(G0, [G[0], G[1], zBeam + 3.35 * s], 0.22 * s, 0.22 * s),
        sdf.torus(0.72 * s, 0.23 * s).rotate(90, "x").rotate(beamYaw, "z").at(G[0], G[1], zBeam + 2.85 * s),
        sdf.capsule([G[0], G[1], zBeam + 2.15 * s], [G[0], G[1], zBeam - 2.15 * s], 0.26 * s, 0.18 * s),
        sdf.sphere(0.66 * s).at(G[0], G[1], zBeam),
        sdf.sphere(0.36 * s).at(G[0], G[1], zBeam - 2.10 * s),
        ...[-1, 1].flatMap((d) => [
          sdf.capsule([G[0], G[1], zBeam], [G[0] + d * bx * beamW * 0.56, G[1] + d * by * beamW * 0.56, zBeam + 0.34 * s], 0.28 * s, 0.24 * s),
          sdf.capsule([G[0] + d * bx * beamW * 0.56, G[1] + d * by * beamW * 0.56, zBeam + 0.34 * s], [G[0] + d * bx * beamW, G[1] + d * by * beamW, zBeam + 0.08 * s], 0.24 * s, 0.22 * s),
          sdf.sphere(0.42 * s).at(G[0] + d * bx * beamW, G[1] + d * by * beamW, zBeam + 0.36 * s),
        ]),
      ).paint(pure({ zBeam, s, STEEL, GLINT }, (q, n) => (n[2] > 0.35 && q[2] > zBeam - 0.25 * s ? GLINT : STEEL.slice(2, 4))))
      // airy, ultra-slender triangular V-chains fanning wide to opposite rims of each wide saucer so open sky reads clearly inside each triangle
      const chains = sdf.union(...[-1, 1].flatMap((d) => {
        const tx = G[0] + d * bx * beamW, ty = G[1] + d * by * beamW, tz = zBeam + 0.04 * s
        return [-1, 1].map((k) => sdf.capsule([tx, ty, tz], [tx + k * bx * rPan * 0.94, ty + k * by * rPan * 0.94, zPan + 0.74 * s], 0.19 * s, 0.19 * s))
      })).mat(STEEL.slice(1, 3))
      // two wide gleaming shallow silver weighing saucers with bright specular lip, softly shaded dish interior, and crisp underside finial
      const pans = sdf.union(...[-1, 1].flatMap((d) => {
        const px = G[0] + d * bx * beamW, py = G[1] + d * by * beamW
        const bowl = sdf.cone(rPan * 0.38, 0.90 * s, rPan).at(px, py, zPan - 0.12 * s)
        const rim = sdf.torus(rPan * 0.96, 0.24 * s).at(px, py, zPan + 0.76 * s)
        const tip = sdf.sphere(0.38 * s).at(px, py, zPan - 0.28 * s)
        return [bowl, rim, tip]
      })).paint(pure({ gx: G[0], gy: G[1], bx, by, beamW, zPan, rPan, s, STEEL, GLINT }, (q, n) => {
        const side = (q[0] - gx) * bx + (q[1] - gy) * by >= 0 ? 1 : -1
        const r = Math.hypot(q[0] - (gx + side * bx * beamW), q[1] - (gy + side * by * beamW))
        if (q[2] > zPan + 0.56 * s) return r > rPan * 0.62 ? GLINT : STEEL[1]
        return n[2] < -0.42 ? STEEL.slice(0, 2) : STEEL.slice(2, 4)
      }))
      return [top, chains, pans]
    } },
  quill: { slots: ["held", "off"], hands: 1, grip: "poise", colors: { face: "red", fit: "iron" }, materials: "a sweeping dyed ceremonial writing quill feather with dark wrought-iron calligraphy nib and ferrule, crisp ivory quill shaft and deep crimson plume", size: "by the body and hand: a tall curved ceremonial writing quill",
    is: "a tall ceremonial writing quill held poised in the hand: dark wrought-iron calligraphy nib and socket ferrule separating crisply from gilt/bronze fingers, bright ivory central rachis and sweeping curved crimson feather plume",
    make: (X) => {
      const { M, j, G: G0 } = X
      const s = Math.max(0.88, Math.min(1.18, (M.h / 34) * 0.48 + (M.hand / 1.35) * 0.52))
      const U = toward(j, 0.40, 0.38, 0.83, X.sd)
      const E = j.r.map((v) => v * X.sd)
      const fr = frame(G0, U, E)
      // dark high-contrast metallic nib pointing below the fist + ringed socket ferrule collar above the fist
      const nib = sdf.union(
        sdf.capsule(fr.at(-2.85 * s), fr.at(1.75 * s), 0.24 * s, 0.45 * s),
        sdf.sphere(0.62 * s).at(...fr.at(1.50 * s)),
      ).paint(pure({ FIT }, (q, n) => (n[2] > 0.55 ? FIT : FIT.slice(0, 2))))
      // sweeping curved feathered plume rising gracefully up and outward from the ferrule
      const t0 = 1.35 * s, t1 = 10.6 * s, len = t1 - t0
      const plume = inFrame(fr, [t0, t1], [-2.4 * s, 4.2 * s], [-0.85 * s, 0.85 * s],
        pure({ t0, len, s }, (t, sc, w) => {
          const u = Math.max(0, Math.min(1, (t - t0) / len))
          const bend = 1.75 * s * u * u
          const halfW = 2.05 * s * Math.sin(Math.PI * Math.pow(u, 0.74))
          // subtle outer feather-barb notch near two-thirds length
          const notch = Math.abs(u - 0.64) < 0.045 && sc > bend ? 0.55 * s : 0
          const ds = Math.abs(sc - bend) - Math.max(0.24 * s, halfW - notch)
          const dt = Math.max(t0 - t, t - (t0 + len))
          const th = 0.46 * s * (1 - 0.35 * u)
          const dw = Math.abs(w) - th
          return Math.max(ds, dt, dw)
        }),
        pure({ t0, len, s, FIT, FACE, STRING }, (t, sc) => {
          const u = Math.max(0, Math.min(1, (t - t0) / len))
          const bend = 1.75 * s * u * u
          // dark iron quill socket transitioning cleanly into a crisp pale ivory central feather shaft
          if (Math.abs(sc - bend) < 0.32 * s && u < 0.88) return u < 0.14 ? FIT.slice(0, 2) : STRING
          // angled feather-barb texture along the dyed plume
          const barb = Math.floor((u * 9 - Math.abs(sc - bend) * 0.55)) % 2
          if (u > 0.78) return FACE.slice(0, 3)
          return barb ? FACE.slice(1) : FACE.slice(0, 3)
        }))
      return [nib, plume]
    } },
}
for (const [k, P] of Object.entries(THINGS)) Object.assign(P, { key: k, slot: P.slots[0], hands: P.hands ?? 0, fits: { body: Object.keys(BODIES) } })
const THING_SLOTS = ["held", "off", "hip", "back"]
// what kit.random gives a hand and a back: a few kinds of people's (a swordsman, an archer, a spearman, a woodcutter, one
// with a staff, a traveler), not the slots each drawn alone (a lantern, a mace and a quiver)
const LOADOUTS = [{ held: "sword", off: "roundshield", hip: "scabbard" }, { held: "sword", hip: "scabbard" }, { held: "sword", off: "tallshield", hip: "scabbard" }, { off: "bow", back: "quiver", hip: "pouch" },
  { held: "spear", off: "tallshield" }, { held: "spear", back: "pack" }, { held: "axe", hip: "pouch" }, { held: "mace", off: "roundshield" }, { held: "quarterstaff", back: "pack" },
  { held: "magestaff", hip: "pouch" }, { held: "magestaff", off: "lantern" }, { back: "pack", off: "lantern", hip: "pouch" }, { held: "shortblade", hip: "pouch" }, { held: "shortblade", off: "lantern" }]
// (a fighting weapon on our side of the trunk, its fist or its point under what the trunk wears in the picture (the
// clearance can't keep a fist out of a deep breastplate and a tabard every frame): it, its forearm and its fist drawn
// over the trunk's pieces anyway, as the paper dolls stack an arm's group over every worn piece where it is in front:
// moved toward us along the view, so the picture keeps them where they are. Beyond the trunk it stays under the body,
// and nothing goes over the head)
const toUs = (j, n) => { const o = j.depth([0, 0, 0]), V = [0, 1, 2].map((e) => j.depth([0, 1, 2].map((k) => (k === e ? 1 : 0))) - o); return V.map((v) => (v * n) / dot3(V, V)) }
const overBody = (F, W, B, G, tip = G, k = 1, pts) => {
  const { j } = F, w = wornR(W, B), hs = j.screen(j.head)
  // (over where it is on our side of the trunk (nearer us than the spine at its height), whichever arm holds it; under
  // where it is beyond it: a cut across the front seen from behind passes behind the body)
  const c = pts?.[0] ?? G
  if (j.depth(c) <= j.depth(spineAt(j, c[2]))) return undefined
  // (a shield: by its rim, wherever it lies; a weapon: by its fist and its point, its fist inside the body's width)
  const at = pts ?? [G, tip], n = j.depth(j.chest) + Math.max(w.f, w.s) + 1.5 - Math.min(...at.map((q) => j.depth(q))), inside = pts || Math.abs(j.screen(G)[0] - j.screen(j.chest)[0]) < w.s + F.R.hand
  if (n <= 0 || !inside || G[2] > j.arms[k].sh[2] || (pts ?? [0.5, 0.75, 1].map((t) => lerp(G, tip, t))).some((q) => Math.hypot(...j.screen(q).map((v, e) => v - hs[e])) < F.R.head + 1)) return undefined
  return toUs(j, n)
}
// what it holds and carries, made on the joints after what it wears, which the hip's and the back's lie on
const carried = (F, W, B, P, p = {}) => {
  const { j } = F, M = measure(B), out = {}
  for (const s of THING_SLOTS) {
    const T = W[s]
    if (!T) continue
    // (in motion: the hand's swing, and the foot across from it [forward, up], which a walking staff's foot keeps to)
    const i = s === "off" ? 0 : 1, X = { j, F, W, B, M, P, s, sd: i ? 1 : -1, A: j.arms[i], G: fistOf(F, j.arms[i]),
      ...(p.swing ? { sw: p.swing[i], step: [p.feet[1 - i][0], p.lift[1 - i]] } : {}), ...(p.hold?.[i] ? { hold: p.hold[i] } : {}) }
    const made = T.make(X)
    if (T.split) Object.assign(out, made)
    else out[s] = made
    // (fighting: a near weapon under the trunk's pieces drawn over them, its forearm and its fist with it)
    // (and a near shield over them, its forearm and its fist with it, the forearm still behind its face)
    const sh = p.free && (s === "held" ? overBody(F, W, B, X.G, X.tip) : s === "off" && X.rim && overBody(F, W, B, X.G, X.G, 0, [X.mid, ...X.rim]))
    if (sh) {
      out[s] = out[s].map((f) => f.at(sh))
      const re = new RegExp(`^(arm|sleeve|coatarm|mailarm|bracer)${i}$`)
      for (const k of Object.keys(P)) if (re.test(k)) P[k] = [P[k]].flat().map((q, n) => (n || k.startsWith("bracer") ? (q.field ? fieldOf(q) : q).at(sh) : q))
    }
    if (T.strap) out[`strap_${s}`] = strap(F, W, T.strap(F, M))
  }
  return out
}

// ---------------------------------------------------------------- fighting: a ready stance, strikes, a shot, a cast, a block, hurt
// Nine moves a spec asks for by name (`moves: ["ready", "slash"]`), in the eight directions, fitted to the body as the
// walk is (fitMove), chosen by what the hands hold: each hand's part of a frame by its thing's kind (a blade, a mace, an
// axe or a quarterstaff in both hands, a spear, a mage's staff, a shield, a bow, a lantern, the empty hand), the body's
// (the bob, the lean, the shoulders' twist, a step, a shake) by the move. A move that doesn't fit what is held is refused
// with the reason (FIGHT_NEEDS). In every frame each thing is made on its fist by the frame's `hold` (a blade's way, a
// shield's face, a bow's draw and its arrow), so it rides the hand; what hangs follows a frame behind (`lag`).
// Posed to read at 34 px:
// - the weapon and its arm seen: posed out of the body first (the wind-up's fist raised over the weapon shoulder, the
//   strike's ahead through the middle line at the mark, the follow-through's low and across on the other side: a cut
//   crosses the body, never circles out on one side); the arms and what the hands hold kept clear of the body as worn,
//   within a human's reach, by the collision model (solve(), below: every frame, every move, every body and outfit);
//   where a near weapon still lies under what the trunk wears, it and its forearm drawn over it (overBody), the far arm
//   under the body, the head over all; nothing through cloth: a cloak parts where an arm comes out through its opening and
//   is pushed out over an arm farther back (as the hood's cowl and the fur mantle are), its hem flaring on the fast frames;
// - the facing kept: the stance bladed (the off foot forward, the hips TURN toward the off side, the weapon shoulder back
//   by the twist) and every twist within 30 degrees of it, the head on the mark (its own turn undoing the hips' and the
//   shoulders'); the reach from the arm, the pitch, the hips' drop and the front foot's step, the off hand thrown against
//   the swing;
// - the weight in holds, the speed in flashes (characters §12): a wind-up held (longer for an axe or a mace), the strike
//   one frame and its smear (behind the figure), the follow-through, held or recovering: 0.5 to 0.8 s a strike;
// - an archer's hips BOW_TURN off the mark and his shoulders along it as he shoots, the bow arm straight and level at the
//   mark, the bow outside the body, the arrow at the chin, the full draw held; loosed in two flashes, a streak ahead and the
//   string hand flung back; facing us or away, the mark a diagonal off (an arrow end on is a dot);
// - a shield on the near side over what the trunk wears, out along its face past the forearm and what it wears (the arm
//   never through its face); an axe's bit leading its swing (down on a chop);
// - a mage's staff in one hand (the other open toward the mark) or both (`staff: "two"`), `conjure` the spell being cast
//   (a loop a game holds: braced, the staff or the hands raised, the light pulsing) before `cast` lets it go;
// - states one drawing each, held as long as a game wants: a block and a hurt one held pose shaken whole (`shake`, px
//   along the facing, back first; a hurt's extreme on its second frame, the rear foot back), weak crouched low; the
//   cast's gathering two drawings of its light in turn, then flung to full reach and held there;
// - the short body by rule (fitMove): its hips dropping deeper and its feet wider in a fight (its `fight`).
// The numbers are the medium body's px, a hand [forward, out, up] from its shoulder (out to the hand's side), a way
// [forward, out, up]. A frame says `strike` (its hit point a socket), `smear` (the swing's path drawn behind the steel, 1
// or a thinner 0.5), `flash` (hurt: every color a step lighter in its ramp), `glow` (the cast's light, its size), `streak`
// (the shot's arrow ahead of the bow), `shake`.
const kindOf = (T) => (!T ? "none" : T.kind ?? (T.grip === "shield" ? "shield" : T.key === "sword" || T.key === "shortblade" || T.key === "broadsword" ? "blade" : T.key))
const STANCE = [[1.8, -2.4], [-1.4, 2.4]], ARCHER = [[0.8, -2.6], [-0.8, 2.6]], TURN = -10, BOW_TURN = 40, SH = TB.shoulders
// each move's frames: ms; the body's down, lean, twist (the shoulders against the hips; an archer's `bow`, his own),
// trail and sway (the cloak's), front and frontLift (the front foot's step); the frames that strike, smear, flash, glow,
// streak or shake; a hurt's flinch (the hands thrown back and up, its share)
const FT = {
  ready: { ms: [200, 200, 200, 200], down: [1.5, 2, 2.5, 2], lean: 4, twist: 20, trail: [0.2, 0.25, 0.3, 0.25] },
  slash: { ms: [80, 180, 70, 70, 160, 120], heavy: [60, 280, 70, 70, 130, 100], down: [2, 1.4, 2.6, 3, 3.6, 2.4], lean: [4, -2, 16, 18, 20, 8], twist: [20, 25, 0, -10, -10, 14],
    front: [0, 0, 4, 4, 4, 2], frontLift: [0, 0, 0, 0, 0, 0.6], trail: [0.25, 0.15, 0.6, 1, 0.8, 0.45], sway: [0, 0.25, -0.2, -0.6, -0.5, -0.2], flare: [0, 0, 0.7, 1, 0.5, 0.2], strike: 2, smear: { 2: 1, 3: 0.5 },
    expr: [undefined, "grit", "grit", "grit", "grit", undefined],
    // (an axe's overhead chop: the shoulders coiled and the back arched as it is raised (its head beside and behind the
    // head), square to the mark and the body pitched over it as it comes down)
    chop: { down: [2, 1.2, 2.6, 3, 3.6, 2.4], lean: [4, -8, 12, 16, 18, 8], twist: [12, 30, 6, 2, 2, 12], front: [0, 0, 3.5, 3.5, 3.5, 2] } },
  thrust: { ms: [80, 180, 60, 200, 120], down: [2, 1.4, 2.6, 3.8, 2.4], lean: [4, -3, 15, 28, 8], twist: [20, 28, 10, -5, 12],
    front: [0, 0, 3, 5, 2], frontLift: [0, 0, 0.8, 0, 0.5], trail: [0.25, 0.15, 0.5, 1, 0.5], flare: [0, 0, 0.6, 0.8, 0.3], strike: 3, expr: [undefined, "grit", "grit", "grit", undefined] },
  shoot: { ms: [150, 120, 400, 50, 50, 230, 120], down: [1.6, 1.4, 1.2, 1.2, 1.2, 1.3, 1.5], lean: [2, 1, 0, -1, -1, 0, 2], bow: [20, 40, 50, 50, 50, 50, 25],
    trail: [0.2, 0.2, 0.2, 0.1, 0.1, 0.15, 0.25], sway: [0, 0, 0, 0.2, 0.15, 0.1, 0], strike: 3, streak: { 3: [1.5, 11], 4: [7, 14] },
    expr: [undefined, "grit", "grit", "grit", "grit", undefined, undefined] },
  // ---- unarmed punches, kicks, and close-quarters strikes (choreographed from KOF/SF3/SFA3 master sprites:
  // wide athletic base, anticipation down-and-in (never a backward flinch), planted standing foot on kicks, full-body diagonal lunge + waist turnover, tight chin guard, dedicated 35ms painted limb smear frames, locked-straight kicks, and clean Vanessa-style tapering arc ribbons; 300ms jab / 600ms heavy cadence so every move aligns cleanly on one beat)
  // (jab: fast snappy lead-hand straight punch: tight chin coil -> explosive forward hip/shoulder pop + painted smear -> hold -> quick recoil)
  jab: { ms: [45, 50, 70, 65, 70], down: [2.8, 3.2, 3.0, 2.6, 2.4], lean: [10, 22, 20, 12, 6], tilt: [-2, 4, 3, 1, 0],
    turn: [-18, 12, 10, -4, -10], twist: [14, 28, 24, 18, 18], shift: [[0, 0], [3.0, 0], [2.4, 0], [1.0, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[6.2, -2.4], [-4.2, 2.4]], [[5.8, -2.4], [-4.0, 2.4]], [[4.2, -2.4], [-3.4, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.2, 0.8, 0.6, 0.35, 0.25], sway: [-0.2, 0.5, 0.35, 0.15, 0], flare: [0, 0.75, 0.5, 0.2, 0],
    strike: 1, limbSmear: { 1: { limb: "arm0", ahead: [2.4, 0, 0.1] } },
    smear: { 1: { style: "jab", p: 1 } },
    unarmed: true, worldHands: true, punch: true, leadHit: true,
    expr: [undefined, "grit", "grit", undefined, undefined] },
  // (punch: full-lunge rear straight cross (Reva strike_v2 / Vanessa / Heavy D!): drop down & in -> 35ms painted limb smear cut -> full diagonal rear-foot-to-fist lunge + 62-deg waist whip -> hold -> recovery)
  punch: { ms: [60, 115, 35, 65, 80, 115, 130], down: [2.4, 4.2, 4.2, 4.2, 4.0, 3.2, 2.4], lean: [6, 12, 22, 30, 28, 16, 6], tilt: [0, 4, -4, -7, -6, -2, 0],
    turn: [-10, 14, -20, -34, -36, -18, -10], twist: [18, 28, -18, -28, -28, -4, 18],
    shift: [[0, 0], [0.2, 0.2], [2.6, 0], [4.2, -0.2], [3.8, -0.2], [1.8, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[3.2, -2.4], [-3.4, 2.6]], [[5.8, -2.4], [-4.4, 2.4]], [[7.2, -2.4], [-4.8, 2.4]], [[7.0, -2.4], [-4.8, 2.4]], [[4.8, -2.4], [-3.8, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.25, 0.15, 0.85, 1.0, 0.9, 0.5, 0.25], sway: [0, 0.45, -0.5, -0.75, -0.6, -0.25, 0], flare: [0, 0.15, 0.85, 1.0, 0.8, 0.35, 0.1],
    strike: 3, limbSmear: { 2: { limb: "arm1", ahead: [3.8, -0.2, 0.2] } },
    smear: { 3: { style: "cross", p: 1 } },
    unarmed: true, worldHands: true, punch: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (hook: wide power hook (Vanessa / Heavy D! / Balrog): drop down & coil wide -> 35ms wide crescent sweep -> ripping waist turnover with 90-deg bent hook OUT IN FRONT at jaw height & tight chin guard -> follow-through)
  hook: { ms: [60, 120, 35, 65, 80, 110, 130], down: [2.4, 4.4, 3.8, 3.8, 3.6, 3.0, 2.4], lean: [6, 10, 18, 24, 22, 12, 6], tilt: [0, 8, -4, -12, -14, -4, 0],
    turn: [-10, 18, -12, -30, -36, -18, -10], twist: [18, 28, -12, -26, -30, -4, 18],
    shift: [[0, 0], [0.2, 0.4], [2.2, 0.2], [3.6, -0.4], [3.2, -0.6], [1.4, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[3.2, -2.4], [-3.6, 2.8]], [[5.4, -2.4], [-4.2, 2.6]], [[6.8, -2.4], [-4.6, 2.4]], [[6.6, -2.4], [-4.4, 2.4]], [[4.4, -2.4], [-3.6, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.25, 0.2, 0.9, 1.0, 0.95, 0.55, 0.25], sway: [0, 0.6, -0.65, -0.95, -0.9, -0.35, 0], flare: [0, 0.2, 0.9, 1.0, 0.9, 0.4, 0.1],
    strike: 3, smear: { 2: { style: "hook", p: 0.72 }, 3: { style: "hook", p: 1 }, 4: { style: "hook", p: 0.45 } },
    elbow: [undefined, { l: [-0.4, 0.7, -1], r: [-0.6, 1.0, 0.0] }, { l: [-0.5, 0.7, -1], r: [0.1, 1.0, 0.25] }, { l: [-0.5, 0.7, -1], r: [0.15, 1.0, 0.3] }, { l: [-0.5, 0.7, -1], r: [0.15, 1.0, 0.2] }, undefined, undefined],
    unarmed: true, worldHands: true, punch: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (uppercut: deep crouching dip forward -> 35ms rising scoop -> flexed-elbow boxing uppercut (forearm near-vertical driving past brow height, elbow bent ~100 deg underneath!) with tight solid Vanessa crescent ribbon & tucked guard -> settle)
  uppercut: { ms: [60, 125, 35, 70, 80, 105, 125], down: [2.4, 5.4, 1.8, 0.2, 0.4, 2.6, 2.4], lean: [6, 22, 4, -10, -12, 6, 6], tilt: [0, 12, 0, -8, -8, -2, 0],
    turn: [-10, 16, -14, -28, -32, -16, -10], twist: [18, 24, -12, -24, -26, -4, 18],
    shift: [[0, 0], [0.8, 0.3], [2.0, 0.2], [2.8, -0.2], [2.6, -0.2], [1.2, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[3.4, -2.4], [-3.2, 2.6]], [[4.6, -2.4], [-3.2, 2.4]], [[5.0, -2.4], [-3.0, 2.4]], [[4.8, -2.4], [-3.0, 2.4]], [[3.8, -2.4], [-3.2, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.25, 0.2, 0.85, 1.0, 0.9, 0.5, 0.25], sway: [0, 0.45, -0.35, -0.6, -0.55, -0.2, 0], flare: [0, 0.2, 0.85, 1.0, 0.9, 0.4, 0.1],
    strike: 3, smear: { 2: { style: "uppercut", p: 0.72 }, 3: { style: "uppercut", p: 1 }, 4: { style: "uppercut", p: 0.45 } },
    elbow: [undefined, { l: [-0.4, 0.7, -1], r: [-0.7, 0.7, -0.9] }, { l: [-0.5, 0.7, -1], r: [0.45, 0.45, -1.0] }, { l: [-0.5, 0.7, -1], r: [0.65, 0.35, -0.85] }, { l: [-0.5, 0.7, -1], r: [0.65, 0.35, -0.85] }, undefined, undefined],
    unarmed: true, worldHands: true, punch: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (onetwo: classic boxing one-two combo (Heavy D! / Vanessa): snappy left jab -> drop down & coil -> 35ms smear -> full-lunge power right cross; two strike frames [1, 5]!)
  onetwo: { ms: [40, 50, 50, 75, 35, 65, 75, 70, 70, 70],
    down: [2.8, 3.2, 3.4, 4.4, 4.2, 4.3, 4.1, 3.4, 2.8, 2.4],
    lean: [10, 20, 16, 12, 22, 32, 29, 18, 10, 6], tilt: [-2, 4, 2, 5, -4, -8, -7, -3, 0, 0],
    turn: [-18, 12, 8, 16, -20, -36, -38, -22, -14, -10], twist: [14, 28, 20, 28, -18, -28, -28, -8, 8, 18],
    shift: [[0, 0], [2.8, 0], [1.6, 0.2], [0.4, 0.2], [2.6, 0], [4.4, -0.2], [4.0, -0.2], [2.2, 0], [0.8, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[5.8, -2.4], [-4.0, 2.4]], [[5.2, -2.4], [-3.8, 2.4]], [[4.4, -2.4], [-3.6, 2.6]], [[6.2, -2.4], [-4.4, 2.4]], [[7.6, -2.4], [-4.8, 2.4]], [[7.4, -2.4], [-4.8, 2.4]], [[5.4, -2.4], [-4.0, 2.4]], [[4.0, -2.4], [-3.4, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.2, 0.75, 0.5, 0.2, 0.9, 1.0, 0.9, 0.6, 0.35, 0.25], sway: [-0.15, 0.45, 0.2, 0.5, -0.55, -0.8, -0.7, -0.35, -0.1, 0],
    flare: [0, 0.7, 0.4, 0.15, 0.85, 1.0, 0.85, 0.5, 0.25, 0.1],
    strike: [1, 5], limbSmear: { 1: { limb: "arm0", ahead: [2.2, 0, 0.1] }, 4: { limb: "arm1", ahead: [3.8, -0.2, 0.2] } },
    smear: { 1: { style: "jab", p: 1 }, 5: { style: "cross", p: 1 } },
    unarmed: true, worldHands: true, punch: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", "grit", "grit", undefined, undefined] },
  // (lowkick: Muay Thai chopping low kick (Sagat SHORT / Ryu): plant front foot solidly -> 35ms whip -> locked dead-straight downward diagonal shin chop across calf height)
  lowkick: { ms: [60, 105, 35, 65, 80, 115, 140], down: [2.4, 2.4, 1.2, 0.6, 0.8, 2.0, 2.4], lean: [6, 4, -6, -10, -10, 0, 6], tilt: [0, 4, -8, -12, -14, -4, 0],
    turn: [-10, 8, -34, -56, -62, -24, -10], twist: [18, 20, 18, 26, 28, 16, 18],
    shift: [[0, 0], [1.6, -0.2], [2.2, -0.3], [2.6, -0.3], [2.4, -0.3], [1.2, -0.2], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[2.8, -2.2], [2.6, 5.2]], [[2.8, -2.2], [10.6, 3.6]], [[2.8, -2.2], [15.6, -2.4]], [[2.8, -2.2], [12.4, -6.0]], [[2.8, -2.2], [3.2, 3.8]], [[2.8, -2.4], [-3.0, 2.4]]],
    backLift: [0, 3.6, 2.8, 2.5, 2.2, 2.6, 0], toes: [undefined, [-15, 35], [0, 40], [0, 48], [0, 42], [-10, 28], undefined],
    point: [undefined, [null, 42], [null, 48], [null, 50], [null, 48], [null, 32], undefined],
    trail: [0.25, 0.2, 0.8, 1.0, 0.9, 0.5, 0.25], sway: [0, 0.35, -0.55, -0.85, -0.8, -0.3, 0], flare: [0, 0.2, 0.8, 0.95, 0.85, 0.4, 0.1],
    strike: 3, smear: { 2: { style: "lowkick", p: 0.72 }, 3: { style: "lowkick", p: 1 }, 4: { style: "lowkick", p: 0.45 } },
    unarmed: true, worldHands: true, kick: true, kickMode: "low",
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (frontkick / kick: Muay Thai teep / front push kick ("coice" — Haldor kick_h novo / Sagat FORWARD): glide over planted front foot + high tight chamber -> 35ms piston smear -> dead-straight horizontal leg with flexed upright sole & dramatic torso lean-back)
  frontkick: { ms: [60, 115, 35, 70, 80, 110, 130], down: [2.4, 1.0, 0.6, 0.3, 0.4, 1.4, 2.4], lean: [6, -4, -18, -26, -28, -8, 6],
    turn: [-10, -14, -12, -12, -12, -12, -10], twist: [18, 14, 6, 2, 0, 10, 18],
    shift: [[0, 0], [1.8, 0], [2.6, 0], [3.0, 0], [3.0, 0], [1.6, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[2.8, -2.2], [3.2, 1.8]], [[2.8, -2.2], [11.0, 0.8]], [[2.8, -2.2], [17.0, 0.4]], [[2.8, -2.2], [17.0, 0.4]], [[2.8, -2.2], [3.6, 1.8]], [[2.8, -2.4], [-3.0, 2.4]]],
    backLift: [0, 8.6, 10.6, 12.6, 12.6, 7.4, 0], toes: [undefined, [-12, 14], [-15, 12], [-16, 12], [-16, 12], [-10, 12], undefined],
    point: [undefined, [null, 48], [null, 10], [null, -28], [null, -26], [null, 42], undefined],
    trail: [0.25, 0.2, 0.8, 1.0, 0.9, 0.5, 0.25], sway: [0, 0.2, -0.35, -0.5, -0.45, -0.2, 0], flare: [0, 0.3, 0.85, 1.0, 0.9, 0.45, 0.1],
    strike: 3, limbSmear: { 2: { limb: "leg1", ahead: [3.8, -0.2, 0.9] } },
    smear: { 3: { style: "frontkick", p: 1 } },
    unarmed: true, worldHands: true, kick: true, kickMode: "front",
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (highkick: sky-high above-head kick (Reva kick_h / Sagat ROUNDHOUSE / Chun-Li): glide over planted front foot + high chamber -> 35ms whip -> dead-straight 45-deg skyward leg past crown height!)
  highkick: { ms: [60, 120, 35, 70, 80, 110, 125], down: [2.4, 1.0, 0.4, 0.1, 0.2, 1.4, 2.4], lean: [6, -8, -22, -32, -32, -10, 6], tilt: [0, -6, -14, -18, -18, -6, 0],
    turn: [-10, -28, -44, -54, -56, -26, -10], twist: [18, 20, 28, 34, 34, 20, 18],
    shift: [[0, 0], [1.8, -0.2], [2.4, -0.4], [2.8, -0.4], [2.6, -0.4], [1.4, -0.2], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[2.8, -2.2], [4.0, 2.4]], [[2.8, -2.2], [12.8, 1.4]], [[2.8, -2.2], [14.2, -0.2]], [[2.8, -2.2], [13.6, -1.0]], [[2.8, -2.2], [4.0, 2.2]], [[2.8, -2.4], [-3.0, 2.4]]],
    backLift: [0, 9.0, 15.0, 23.0, 22.8, 7.6, 0], toes: [undefined, [-10, 28], [0, 44], [0, 54], [0, 54], [-6, 26], undefined],
    point: [undefined, [null, 50], [null, 52], [null, 55], [null, 55], [null, 44], undefined],
    trail: [0.25, 0.2, 0.9, 1.0, 0.95, 0.55, 0.25], sway: [0, 0.25, -0.55, -0.75, -0.7, -0.3, 0], flare: [0, 0.3, 0.9, 1.0, 0.95, 0.45, 0.1],
    strike: 3, smear: { 2: { style: "highkick", p: 0.72 }, 3: { style: "highkick", p: 1 }, 4: { style: "highkick", p: 0.45 } },
    unarmed: true, worldHands: true, kick: true, kickMode: "high",
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (roundhouse: KOF/SF3 spinning cross-roundhouse kick (Reva kick_h / Ryu SF3): pivot on planted front foot -> high wide sideways chamber -> 35ms whip -> 102-deg sideways hip turnover & locked-straight horizontal-high whip -> follow-through past centerline!)
  roundhouse: { ms: [55, 85, 85, 35, 65, 75, 95, 105], down: [2.4, 3.0, 0.6, 0.3, 0.2, 0.4, 1.6, 2.4], lean: [6, 8, -6, -14, -20, -18, -2, 6], tilt: [0, 0, -18, -22, -26, -24, -8, 0],
    turn: [-10, -26, -74, -92, -102, -110, -54, -10], twist: [18, 22, 44, 52, 58, 62, 34, 18],
    shift: [[0, 0], [1.4, -0.2], [2.2, -0.3], [2.6, -0.4], [2.8, -0.4], [2.6, -0.4], [1.4, -0.2], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[2.8, -2.2], [-0.8, 3.2]], [[2.8, -2.2], [4.0, 7.2]], [[2.8, -2.2], [12.0, 5.2]], [[2.8, -2.2], [16.8, -2.2]], [[2.8, -2.2], [13.6, -6.2]], [[2.8, -2.2], [3.8, 4.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    backLift: [0, 1.4, 9.2, 13.8, 17.5, 16.5, 6.2, 0], toes: [undefined, [-10, 26], [0, 74], [0, 82], [0, 88], [0, 86], [0, 52], undefined],
    point: [undefined, [null, 38], [null, 52], [null, 54], [null, 55], [null, 55], [null, 42], undefined],
    trail: [0.25, 0.2, 0.75, 1.0, 1.0, 0.95, 0.55, 0.25], sway: [0, 0.2, -0.65, -0.95, -1.0, -0.9, -0.35, 0], flare: [0, 0.2, 0.75, 1.0, 1.0, 0.95, 0.45, 0.1],
    strike: 4, smear: { 3: { style: "roundhouse", p: 0.72 }, 4: { style: "roundhouse", p: 1 }, 5: { style: "roundhouse", p: 0.45 } },
    unarmed: true, worldHands: true, kick: true, kickMode: "round",
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", "grit", undefined] },
  // (elbow: Muay Thai slashing horizontal elbow (Sagat CLOSE STRONG): drop down & coil -> 35ms whip -> full forward lunge + 56-deg torso whip with fist tucked across to opposite cheek so the sharp bent elbow spears straight forward at chin height!)
  elbow: { ms: [60, 115, 35, 65, 80, 115, 130], down: [2.4, 3.8, 3.6, 3.8, 3.8, 2.8, 2.4], lean: [6, 10, 18, 26, 26, 12, 6], tilt: [0, 6, -4, -10, -10, -3, 0],
    turn: [-10, 16, -16, -30, -34, -16, -10], twist: [18, 24, -16, -26, -28, -4, 18],
    shift: [[0, 0], [0.2, 0.2], [2.4, -0.2], [3.8, -0.3], [3.6, -0.3], [1.4, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[3.2, -2.4], [-3.4, 2.6]], [[5.6, -2.4], [-4.2, 2.4]], [[7.0, -2.4], [-4.6, 2.4]], [[6.8, -2.4], [-4.4, 2.4]], [[4.6, -2.4], [-3.6, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.25, 0.2, 0.85, 1.0, 0.9, 0.5, 0.25], sway: [0, 0.45, -0.6, -0.9, -0.85, -0.3, 0], flare: [0, 0.15, 0.85, 1.0, 0.9, 0.4, 0.1],
    strike: 3, smear: { 2: { style: "elbow", p: 0.72 }, 3: { style: "elbow", p: 1 }, 4: { style: "elbow", p: 0.45 } },
    elbow: [undefined, { l: [-0.4, 0.7, -1], r: [-0.8, 0.9, 0.1] }, { l: [-0.5, 0.7, -1], r: [0.55, 0.85, -0.2] }, { l: [-0.5, 0.7, -1], r: [0.65, 0.85, -0.25] }, { l: [-0.5, 0.7, -1], r: [0.65, 0.85, -0.25] }, undefined, undefined],
    unarmed: true, worldHands: true, elbowStrike: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (knee: Muay Thai spearing clinch knee (Sagat THROW KNEE / TIGER KNEE): step IN to Thai clinch grab -> 35ms thrust -> violent clinch pull-down driving the bent knee FAR FORWARD at solar-plexus/chest height with pointed shin tucked sharply beneath!)
  knee: { ms: [60, 120, 35, 70, 80, 110, 125], down: [2.4, 4.2, 1.2, 0.2, 0.4, 1.8, 2.4], lean: [6, 22, 0, -18, -18, 2, 6],
    turn: [-10, 4, -14, -20, -22, -14, -10], twist: [18, 4, -6, -10, -10, 8, 18],
    shift: [[0, 0], [1.2, 0], [2.4, 0], [3.2, 0], [3.2, 0], [1.4, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[2.8, -2.2], [-3.2, 2.6]], [[2.8, -2.2], [4.2, 1.8]], [[2.8, -2.2], [7.4, 1.4]], [[2.8, -2.2], [7.2, 1.4]], [[2.8, -2.2], [2.4, 2.2]], [[2.8, -2.4], [-3.0, 2.4]]],
    backLift: [0, 0.6, 4.2, 6.8, 6.8, 3.6, 0], toes: [undefined, [-10, 0], [-12, 14], [-14, 18], [-14, 18], [-10, 10], undefined],
    point: [undefined, [null, 35], [null, 50], [null, 55], [null, 55], [null, 38], undefined],
    trail: [0.25, 0.2, 0.85, 1.0, 0.9, 0.5, 0.25], sway: [0, 0.15, -0.35, -0.5, -0.45, -0.2, 0], flare: [0, 0.2, 0.85, 1.0, 0.9, 0.45, 0.1],
    strike: 3, smear: { 2: { style: "knee", p: 0.7 }, 3: { style: "knee", p: 1 }, 4: { style: "knee", p: 0.45 } },
    unarmed: true, worldHands: true, knee: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (headbutt: Balrog Buffalo Headbutt / Goro charge: anchored tight back-coil without stepping back -> 35ms whip -> massive forward lunge + 46-deg battering-ram slam with compact arms tucked behind hips!)
  headbutt: { ms: [60, 125, 35, 70, 80, 105, 125], down: [2.4, 3.4, 3.8, 4.4, 4.5, 3.0, 2.4], lean: [6, -16, 18, 46, 48, 16, 6],
    turn: [-10, -4, -4, -4, -4, -8, -10], twist: [16, 4, 4, 4, 4, 10, 16],
    shift: [[0, 0], [-0.4, 0], [2.0, 0], [4.2, 0], [4.2, 0], [1.6, 0], [0, 0]],
    worldFeet: [[[2.8, -2.4], [-3.0, 2.4]], [[2.8, -2.4], [-3.4, 2.4]], [[5.6, -2.4], [-4.4, 2.4]], [[7.2, -2.4], [-5.0, 2.4]], [[7.2, -2.4], [-5.0, 2.4]], [[4.8, -2.4], [-3.8, 2.4]], [[2.8, -2.4], [-3.0, 2.4]]],
    trail: [0.25, -0.25, 0.9, 1.0, 0.95, 0.55, 0.25], sway: [0, 0, 0, 0, 0, 0, 0], flare: [0, 0.25, 0.9, 1.0, 0.95, 0.45, 0.1],
    strike: 3, smear: { 2: { style: "headbutt", p: 0.6 }, 3: { style: "headbutt", p: 1 } },
    unarmed: true, worldHands: true, headbutt: true,
    expr: [undefined, "grit", "grit", "grit", "grit", "grit", undefined] },
  // (conjure: the spell being cast, a loop a game holds: braced, the staff or the hands raised, the light pulsing)
  conjure: { ms: [120, 120, 120, 120, 120, 120], down: 2.2, lean: 2, twist: 14, wide: 1.2, trail: [0.25, 0.3, 0.35, 0.3, 0.25, 0.2], glow: [1.2, 1.7, 2.3, 2.5, 2, 1.5],
    rise: [0, 0.5, 0.9, 0.6, 0.1, -0.3], tilt: [0, 2, 3, 1.5, -1.5, -2.5], expr: "grit" },
  cast: { ms: [60, 80, 80, 70, 160, 150], down: [1.8, 1.6, 1.6, 2.4, 2.4, 1.8], lean: [4, -4, -4, 14, 14, 6], twist: [20, 28, 28, -6, -6, 12],
    front: [0, 0, 0, 3, 3, 1], trail: [0.25, 0.15, 0.15, 0.7, 0.5, 0.3], glow: [0.6, 1, 1.5, 1.9, 1, 0], strike: 3, expr: [undefined, "grit", "grit", "grit", "grit", undefined] },
  // (animated block: raise -> high braced guard -> heavy impact recoil + shield spark -> bounce -> settle -> counter-brace -> return)
  block: { ms: [90, 240, 60, 60, 60, 190, 120], down: [2, 2.6, 3.4, 2.9, 2.7, 2.5, 2.1], lean: [4, 12, 5, 8, 10, 13, 6], twist: [20, 34, 42, 37, 35, 32, 22],
    back: [0, 0, -1.2, -0.8, -0.4, 0, 0], trail: [0.25, 0.4, -0.1, 0.25, 0.35, 0.45, 0.3], shake: [0, 0, -2.5, 1.5, -0.8, 0, 0],
    spark: { 2: 1, 3: 0.55 }, expr: [undefined, "grit", "wince", "grit", "grit", "grit", undefined] },
  // (dodge: quick low evade sidestep/lean back, recovering into guard; works with any loadout)
  dodge: { ms: [70, 110, 120, 100], down: [3.0, 3.9, 2.9, 2.0], lean: [10, -12, -4, 4], twist: [26, 36, 28, 20],
    front: [-0.8, -1.8, -0.8, 0], back: [-1.0, -2.4, -1.1, 0], trail: [0.45, 0.95, 0.55, 0.25], sway: [0.25, 0.75, 0.35, 0], flare: [0.3, 0.85, 0.4, 0],
    evade: [0, 1, 1, 0], expr: ["grit", "grit", "grit", undefined] },
  hurt: { ms: [80, 120, 50, 50, 150, 120, 120], down: [2.2, 1.4, 1.4, 1.4, 1.4, 1.6, 1.9], lean: [10, -10, -10, -10, -10, -2, 2], twist: [16, 8, 8, 8, 8, 14, 18],
    back: [0, -1.5, -1.5, -1.5, -1.5, -0.8, 0], trail: [0.4, -0.5, -0.3, 0, 0.2, 0.4, 0.3], shake: [0, -2.5, 1.5, -1, 0, 0, 0], flash: 0, flinch: [0.4, 1, 1, 1, 1, 0.4, 0],
    // (the impact squashed: the flash frame a px and a half shorter and its feet wider, sprung back the next)
    squash: [1.5, 0, 0, 0, 0, 0, 0], expr: "wince" },
  // (weak: a loop held as long as a game wants: crouched low, the weapon's point down, the chest heaving with laboured breath)
  weak: { ms: [260, 220, 260, 220, 240], down: 3, lean: 14, twist: 10, trail: 0.3, droop: 1, rise: [0, 0.8, 1.6, 0.8, 0], tremble: [0, 0.4, 0, -0.35, 0.1], sag: [0, 0.3, 0.6, 0.5, 0.2], expr: "wince" },
  // (downed: kneeling/collapsed stunned breathing loop close to the ground, distinct from standing weak)
  downed: { ms: [280, 260, 280, 260], down: 5.8, lean: [30, 32, 34, 32], twist: 8, wide: 1.25, trail: 0.2, droop: 1, kneel: true,
    rise: [0, 0.7, 1.1, 0.5], sag: [0.4, 0.6, 0.8, 0.6], expr: "wince" },
  // (dead: 1-frame fallen flat pose rolled onto the ground with legs stretched out, grounded cleanly on every body)
  dead: { ms: [400], down: 4.5, lean: 4, twist: 6, trail: 0.1, droop: 1, fallen: true, roll: 86, nod: 22, point: [25, 35], expr: "dead" },
}
FT.kick = FT.frontkick
// each hand's frames by its kind: [hand, aim (a shield's face)]; the empty hand's its hand alone. Ready: the blade low at
// the side and out, its point forward and a little up; a spear levelled at the hip; a staff upright beside; the shield
// before the body; the empty hand low and forward
const READY = { blade: [[-1.6, 3.4, -5.2], [0.25, 0.55, 0.8]], spear: [[0.4, 3.2, -5.2], [1, -0.12, 0.08]], magestaff: [[1.6, 2.4, -4.6], [0.3, 0.12, 0.95]],
  shield: [[3.4, -2.6, -3.4], [0.9, 0.3, 0.1]], none: [[1.2, 1.8, -5.6]] }
const rep = (n, q) => Array.from({ length: n }, () => q)
// (in both hands, rig3d's grip: the off hand and the main one [forward, right, up] from under the pelvis, the thing on the
// line through them)
const BOTH = { axe: true, quarterstaff: true }
// (a chop's wind-up raised before the face: the haft upright through both fists before the chin, its head over the brow)
const AXE_RAISED = [[4.8, 1, 21.5], [5.04, 1.45, 24.44]]
// (a chop in the main hand alone, where both fists can't meet before the trunk: [hand, aim] a frame, the rests at the side
// (frames 0 and 5) as it stands: raised beside the weapon shoulder, the haft up and back; down ahead on the weapon side,
// the haft forward and down; held in the cut, near level)
const AXE_ONE = [undefined, [[-0.4, 2.6, 3.2], [-0.3, 0.2, 0.93]], [[4.6, 1.2, -1.2], [0.9, 0.05, -0.4]], [[4.4, 1.6, -2.6], [0.95, 0.05, -0.2]], [[4.2, 1.8, -3], [0.95, 0.05, -0.25]]]
const READY2 = { staff: [[3.6, -1.8, 15], [4.2, 2.6, 17]], axe: [[4, -1.6, 14.6], [4.6, 2.2, 16.6]], quarterstaff: [[3.4, -2.4, 13.8], [4.1, 3.4, 16.7]] }
const HANDS = {
  slash: {
    // (a cut that crosses the body's middle line at the mark: raised over the weapon shoulder, the blade up and back; down
    // in front through the middle, the blade at the mark; low and across on the other side; back up on its own side)
    main: { blade: [READY.blade, [[-0.6, 2.2, 3.6], [-0.35, 0.25, 0.9]], [[4.6, -1.4, -1.6], [0.75, -0.3, -0.6]], [[4, -3.8, -3.4], [0.45, -0.6, -0.65]], [[2.6, -4.8, -3.6], [0.25, -0.75, -0.6]], [[0.6, 3.6, -3.4], [0.6, 0.35, 0.7]]],
      // (an axe's overhead chop: both fists raised before the chin, the haft up and back past the head on the weapon side,
      // its head high and a little behind (the collision model keeps the haft and the head of it clear of the head as
      // worn); down in front through the middle at the mark, the bit leading; then held in the cut, lower, the haft near
      // level and the bit still down on the mark)
      axe: [READY2.axe, [[4.6, 1.6, 21.6], [3.25, 3.1, 23.82]], [[4.6, 0.8, 19.4], [7.51, 1.1, 18.8]], [[4.8, 0.8, 17.6], [7.71, 1.25, 17]], [[4.6, 0.8, 16.8], [7.51, 1.25, 16.2]], [[4.1, -1.4, 15], [4.5, 2.4, 17.4]]] },
    off: { shield: [READY.shield, [[4.2, -2, -2.4], [0.95, 0.15, 0.15]], [[1.6, 1.4, -4], [0.7, 0.7, 0.05]], [[0.8, 2.2, -4.2], [0.55, 0.83, 0]], [[-0.8, 2.8, -3.8], [0.4, 0.9, 0.05]], [[2, -0.6, -3.8], [0.85, 0.5, 0.05]]],
      none: [READY.none, [[4, -0.8, -2.2]], [[1.6, 1.6, -4.4]], [[0, 2.4, -4]], [[-3.2, 2.2, -1.6]], [[0.8, 2, -5]]] },
  },
  thrust: {
    main: { spear: [READY.spear, [[-2.2, 4.2, -4.4], [1, -0.12, 0.1]], [[2.2, 2.6, -3.6], [1, -0.12, 0.05]], [[5.6, 1.4, -2.2], [1, -0.15, 0]], [[1.8, 3, -4.8], [1, -0.12, 0.06]]],
      blade: [READY.blade, [[-2.4, 3.2, -3.6], [1, 0, 0.15]], [[2.2, 2.8, -2.6], [1, -0.05, 0.05]], [[5.6, 1.6, -1.8], [1, -0.12, 0]], [[1.4, 3.4, -4.2], [0.8, 0.25, 0.5]]] },
    off: { shield: [READY.shield, [[4.2, -2, -2.6], [0.95, 0.15, 0.15]], [[2.8, -0.6, -3.4], [0.9, 0.4, 0.1]], [[0.4, 2.2, -4], [0.55, 0.83, 0]], [[2.6, -1.6, -3.6], [0.9, 0.35, 0.1]]],
      none: [READY.none, [[4, -0.8, -2.2]], [[2.4, 0.8, -3.6]], [[-2.6, 2.6, -2.4]], [[0.8, 2, -5]]] },
  },
  // (the cast: the staff raised, drawn up and back while its light gathers (two drawings of the light, held as long as a
  // game wants), flung to full reach at the mark as it goes and held there, back; the open hand the same, the other
  // hand forward as it gathers and flung back as it goes)
  cast: { main: { magestaff: [[[2.6, 2.2, -2.4], [0.35, 0.15, 0.92]], ...rep(2, [[1.2, 2.6, -0.4], [0.1, 0.15, 0.98]]), ...rep(2, [[4, 1.8, -0.6], [0.5, 0.1, 0.86]]), [[2.2, 2.2, -3.6], [0.25, 0.12, 0.96]]],
    none: [[[2.8, 2, -2.6]], ...rep(2, [[-0.6, 3, 0.8]]), ...rep(2, [[5.6, 1.2, -0.4]]), [[2.4, 2, -4]]] },
    off: { none: [READY.none, ...rep(2, [[3.4, -0.6, -2.6]]), ...rep(2, [[4.2, -0.4, -1.4]]), [[0.8, 2, -5]]] },
    // (in both hands: raised, drawn up, thrust at the mark, back: the off fist's place and the main's from under the pelvis)
    two: [[[3.8, -1, 15.4], [4.4, 1, 19]], ...rep(2, [[3.2, -0.4, 17.6], [3.2, 1.8, 21.6]]), ...rep(2, [[4.4, -0.8, 17.6], [5.6, 0.8, 19.4]]), [[3.6, -1.8, 15], [4.2, 2.6, 17]]] },
  // (conjure: the staff raised upright beside the head, the other hand open toward the mark; the open hands both
  // forward, the light between them; in both hands, the staff upright beside the head)
  conjure: { main: { magestaff: [0, 0.5, 1, 0.8, 0.3, 0].map((b) => [[1.8, 3.1, 1.2 + b], [0.2, 0.22, 0.96]]), none: [0, 0.4, 0.8, 0.5, 0.1, -0.2].map((b) => [[4.2, 0.6, -1.2 + b]]) },
    off: { none: [[[4, -0.4, -1.4]], [[4.4, -1, -0.6]], [[4.2, -1.8, 0.2]], [[3.6, -1.7, -0.2]], [[3.3, -0.9, -1]], [[3.7, -0.2, -1.6]]] },
    two: [0, 0.5, 1, 0.8, 0.3, 0].map((b) => [[3.6, -0.4, 17.4 + b], [3.6, 1.8, 21.4 + b]]) },
  // (animated block: raise -> brace -> recoil impact -> bounce -> settle -> counter-guard -> return)
  block: { main: {
      blade: [READY.blade, [[0.6, 3.6, -4.4], [0.4, 0.3, 0.86]], [[-0.4, 4.1, -4.0], [0.25, 0.35, 0.9]], [[0.3, 3.8, -4.3], [0.35, 0.32, 0.88]], [[0.5, 3.7, -4.4], [0.38, 0.3, 0.87]], [[0.8, 3.4, -4.2], [0.45, 0.28, 0.85]], [[-0.8, 3.6, -5], [0.75, 0.25, 0.6]]],
      spear: [READY.spear, [[-0.6, 3, -4.2], [1, -0.1, 0.12]], [[-1.5, 3.4, -3.8], [0.95, -0.15, 0.2]], [[-0.9, 3.2, -4.0], [0.98, -0.12, 0.16]], [[-0.7, 3.1, -4.1], [1, -0.1, 0.14]], [[-0.3, 2.9, -4.2], [1, -0.1, 0.1]], [[0, 3.1, -4.8], [1, -0.12, 0.1]]],
    },
    off: { shield: [READY.shield, [[4.1, -3.4, -2.1], [0.95, -0.15, 0.15]], [[3.0, -3.6, -1.6], [0.92, -0.22, 0.25]], [[3.7, -3.5, -1.9], [0.94, -0.18, 0.18]], [[3.9, -3.4, -2.0], [0.95, -0.15, 0.15]], [[4.3, -3.2, -2.3], [0.96, -0.1, 0.12]], [[3.4, -2.2, -3.2], [0.9, 0.25, 0.1]]] } },
  // ---- unarmed & close-quarters hands: target-space [fwd, right, up] from shoulder (rotated by S = turn + twist into shoulders frame in fightMove)
  // Boxing rule (Vanessa / Heavy D! / Reva / Haldor): the non-punching guard fist stays tucked tight to the chin/ribs, NEVER sticking straight behind the back!
  jab: {
    main: { none: [[[2.2, 1.8, -0.4]], [[2.2, 1.8, -0.2]], [[2.2, 1.8, -0.4]], [[2.0, 1.8, -0.8]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[2.2, -0.6, -1.0]], [[11.6, 0.3, 0.8]], [[10.2, 0.3, 0.6]], [[5.4, -0.3, -0.4]], [[3.4, -0.6, -1.0]]] },
  },
  punch: {
    main: { none: [[[2.0, 1.8, -1.2]], [[-2.5, 3.6, -2.4]], [[6.8, 0.8, 0.0]], [[11.8, -0.4, 0.4]], [[10.8, -0.4, 0.3]], [[5.0, 1.4, -0.8]], [[2.0, 1.8, -1.2]]] },
    off: {
      none: [[[3.4, -0.6, -1.0]], [[4.4, -1.2, 0.2]], [[2.8, -1.4, -0.2]], [[1.6, -1.6, -0.6]], [[1.6, -1.6, -0.8]], [[2.6, -1.0, -1.0]], [[3.4, -0.6, -1.0]]],
      shield: [READY.shield, [[4.2, -1.8, -2.2], [0.95, 0.15, 0.15]], [[2.4, 0.8, -3.2], [0.75, 0.55, 0.1]], [[1.4, 1.6, -3.6], [0.65, 0.72, 0.08]], [[1.0, 2.0, -3.8], [0.6, 0.78, 0.06]], [[2.2, -0.6, -3.6], [0.85, 0.45, 0.1]], [[3.0, -1.8, -3.4], [0.9, 0.3, 0.1]]],
    },
  },
  hook: {
    main: { none: [[[2.0, 1.8, -1.2]], [[-1.5, 8.8, -0.8]], [[8.8, 4.6, 0.6]], [[9.6, -2.4, 1.0]], [[7.2, -5.2, 0.6]], [[3.4, 0.8, -0.8]], [[2.0, 1.8, -1.2]]] },
    off: {
      none: [[[3.4, -0.6, -1.0]], [[3.8, -1.4, 0.2]], [[2.6, -1.6, -0.4]], [[1.4, -1.8, -0.6]], [[1.2, -2.0, -0.8]], [[2.6, -1.2, -1.0]], [[3.4, -0.6, -1.0]]],
      shield: [READY.shield, [[4.2, -1.8, -2.2], [0.95, 0.15, 0.15]], [[2.4, 0.8, -3.2], [0.75, 0.55, 0.1]], [[1.4, 1.6, -3.6], [0.65, 0.72, 0.08]], [[1.0, 2.0, -3.8], [0.6, 0.78, 0.06]], [[2.2, -0.6, -3.6], [0.85, 0.45, 0.1]], [[3.0, -1.8, -3.4], [0.9, 0.3, 0.1]]],
    },
  },
  uppercut: {
    main: { none: [[[2.0, 1.8, -1.2]], [[3.4, 4.0, -5.8]], [[6.4, 1.4, 1.4]], [[5.8, -0.6, 6.4]], [[5.0, -1.0, 7.2]], [[3.4, 1.2, 1.4]], [[2.0, 1.8, -1.2]]] },
    off: {
      none: [[[3.4, -0.6, -1.0]], [[3.2, -1.6, -0.6]], [[2.0, -1.8, -1.0]], [[1.4, -1.8, -1.4]], [[1.2, -2.0, -1.6]], [[2.4, -1.2, -1.2]], [[3.4, -0.6, -1.0]]],
      shield: [READY.shield, [[4.2, -1.8, -2.2], [0.95, 0.15, 0.15]], [[2.4, 0.8, -3.2], [0.75, 0.55, 0.1]], [[1.4, 1.6, -3.6], [0.65, 0.72, 0.08]], [[1.0, 2.0, -3.8], [0.6, 0.78, 0.06]], [[2.2, -0.6, -3.6], [0.85, 0.45, 0.1]], [[3.0, -1.8, -3.4], [0.9, 0.3, 0.1]]],
    },
  },
  onetwo: {
    main: { none: [[[2.2, 1.8, -0.4]], [[2.2, 1.8, -0.2]], [[0.6, 2.6, -1.2]], [[-2.8, 4.0, -2.4]], [[6.8, 0.8, 0.0]], [[11.8, -0.4, 0.5]], [[10.8, -0.4, 0.3]], [[6.2, 1.2, -0.6]], [[3.2, 1.6, -1.0]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[2.2, -0.6, -1.0]], [[11.4, 0.3, 0.8]], [[6.4, -0.4, 0.0]], [[4.2, -1.2, 0.2]], [[2.8, -1.4, -0.2]], [[1.6, -1.6, -0.6]], [[1.4, -1.8, -0.8]], [[2.2, -1.2, -0.9]], [[2.8, -0.8, -1.0]], [[3.4, -0.6, -1.0]]] },
  },
  lowkick: {
    main: { none: [[[2.0, 1.8, -1.2]], [[2.4, 3.0, -1.4]], [[-1.2, 4.2, -3.4]], [[-3.2, 4.8, -4.4]], [[-3.4, 5.0, -4.6]], [[0.6, 3.0, -2.4]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[3.4, -0.6, -1.0]], [[3.6, -1.0, -0.2]], [[3.6, -1.2, 0.6]], [[3.6, -1.2, 1.0]], [[3.4, -1.2, 0.8]], [[3.4, -0.8, -0.4]], [[3.4, -0.6, -1.0]]] },
  },
  frontkick: {
    main: { none: [[[2.0, 1.8, -1.2]], [[2.2, 2.6, -1.0]], [[-1.0, 3.6, -3.0]], [[-3.4, 4.4, -4.0]], [[-3.6, 4.6, -4.2]], [[1.2, 2.6, -1.8]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[3.4, -0.6, -1.0]], [[3.6, -0.8, 0.0]], [[3.6, -0.8, 0.8]], [[3.6, -0.8, 1.2]], [[3.6, -0.8, 1.0]], [[3.4, -0.6, -0.2]], [[3.4, -0.6, -1.0]]] },
  },
  highkick: {
    main: { none: [[[2.0, 1.8, -1.2]], [[2.0, 2.8, -1.0]], [[-1.4, 4.2, -3.4]], [[-3.6, 5.2, -4.6]], [[-3.8, 5.4, -4.8]], [[1.0, 2.8, -1.8]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[3.4, -0.6, -1.0]], [[3.4, -1.0, 0.0]], [[3.0, -1.4, 0.8]], [[2.8, -1.6, 1.2]], [[2.8, -1.6, 1.0]], [[3.2, -0.8, -0.2]], [[3.4, -0.6, -1.0]]] },
  },
  roundhouse: {
    main: { none: [[[2.0, 1.8, -1.2]], [[2.2, 2.6, -1.2]], [[0.2, 4.2, -2.6]], [[-2.0, 5.0, -4.0]], [[-3.8, 5.4, -4.6]], [[-3.4, 5.2, -4.4]], [[0.6, 3.0, -2.2]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[3.4, -0.6, -1.0]], [[3.6, -0.8, -0.4]], [[3.2, -1.4, 0.6]], [[2.8, -1.6, 1.0]], [[2.6, -1.6, 1.2]], [[2.6, -1.6, 1.0]], [[3.2, -1.0, -0.4]], [[3.4, -0.6, -1.0]]] },
  },
  elbow: {
    main: { none: [[[2.0, 1.8, -1.2]], [[-1.8, 6.6, 1.2]], [[1.8, -3.4, 1.6]], [[-1.6, -5.4, 1.6]], [[-2.0, -5.6, 1.5]], [[2.2, 0.8, -0.6]], [[2.0, 1.8, -1.2]]] },
    off: {
      none: [[[3.4, -0.6, -1.0]], [[4.0, -1.2, 0.2]], [[2.4, -1.6, -0.6]], [[1.2, -2.2, -1.6]], [[1.0, -2.4, -1.8]], [[2.4, -1.2, -1.0]], [[3.4, -0.6, -1.0]]],
      shield: [READY.shield, [[4.2, -1.8, -2.2], [0.95, 0.15, 0.15]], [[2.4, 0.8, -3.2], [0.75, 0.55, 0.1]], [[1.4, 1.6, -3.6], [0.65, 0.72, 0.08]], [[1.0, 2.0, -3.8], [0.6, 0.78, 0.06]], [[2.2, -0.6, -3.6], [0.85, 0.45, 0.1]], [[3.0, -1.8, -3.4], [0.9, 0.3, 0.1]]],
    },
  },
  knee: {
    main: { none: [[[2.0, 1.8, -1.2]], [[9.2, 2.0, 2.8]], [[3.4, 3.0, -2.4]], [[-1.2, 3.6, -5.8]], [[-1.4, 3.8, -6.0]], [[2.0, 2.2, -2.6]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[3.4, -0.6, -1.0]], [[9.2, -2.0, 2.8]], [[3.4, -3.0, -2.4]], [[-1.2, -3.6, -5.8]], [[-1.4, -3.8, -6.0]], [[2.4, -1.4, -2.4]], [[3.4, -0.6, -1.0]]] },
  },
  headbutt: {
    main: { none: [[[2.0, 1.8, -1.2]], [[2.4, 2.8, -1.6]], [[0.0, 3.6, -3.0]], [[-2.2, 3.8, -4.4]], [[-2.4, 4.0, -4.6]], [[0.4, 2.6, -2.2]], [[2.0, 1.8, -1.2]]] },
    off: { none: [[[3.4, -0.6, -1.0]], [[2.4, -2.8, -1.6]], [[0.0, -3.6, -3.0]], [[-2.2, -3.8, -4.4]], [[-2.4, -4.0, -4.6]], [[1.0, -2.2, -2.2]], [[3.4, -0.6, -1.0]]] },
  },
}
HANDS.kick = HANDS.frontkick
// an archer's: the bow's grip and the drawing fist as points from the chest, [toward the mark, right, up], turned into
// the shoulders' frame (S degrees off the mark: his hips' turn and his shoulders' twist); the bow's aim (along its limbs)
// and the arrow's way (the frames without one) the same
const bowAt = (S, [bp, np, o = {}]) => {
  const t = (S * Math.PI) / 180, to = ([a, b, u]) => [a * Math.cos(t) + b * Math.sin(t), -a * Math.sin(t) + b * Math.cos(t), u], b = to(bp), n = to(np)
  return [{ hand: [b[0] - SH[0], -(b[1] + SH[1]), b[2] - SH[2]], aim: to(o.aim ?? [0.08, -0.12, 1]), way: to(o.way ?? [1, 0, 0]), draw: o.draw ?? 0, arrow: o.arrow, snap: o.snap },
    { hand: [n[0] - SH[0], n[1] - SH[1], n[2] - SH[2]] }]
}
const BOW_READY = [[4.4, -0.8, -4.0], [2.2, 0.9, -2.6], { aim: [0.45, -0.3, 0.85], arrow: "nock" }]
// (raised, drawn, drawn full and held (the bow arm straight at the mark, the drawing fist at the jaw's side, ahead of its
// own shoulder, where it shows past the head from behind), loosed in two
// flashes (the string snapped, then straight, the hand flung back past the ear), after (the bow still up), lowered with
// the next arrow on the string)
const SHOT = [[[6, -0.6, -2], [2, 0.8, -0.8], { aim: [0.3, -0.25, 0.92], arrow: "nock" }], [[8, 0, 0.6], [1, 1.2, 1.2], { aim: [0.12, -0.15, 1], draw: 0.5, arrow: "nock" }],
  [[10, 0.4, 1.4], [-0.6, 1.6, 1.6], { aim: [0.05, -0.1, 1], draw: 1, arrow: "nock" }], [[10, 0.4, 1.4], [-2.4, 2.2, 2.2], { aim: [0.05, -0.1, 1], snap: true }],
  [[10, 0.4, 1.4], [-3, 2.2, 1.8], { aim: [0.05, -0.1, 1] }], [[9.6, 0.4, 1.2], [-2.8, 2.4, 1.4], { aim: [0.05, -0.1, 1] }], [[6.4, -0.2, -1.2], [2, 0.8, -0.4], { aim: [0.3, -0.25, 0.92], arrow: "nock" }]]
// which moves fit what is held, and the reason one doesn't
const FIGHT_NEEDS = {
  ready: () => undefined, dodge: () => undefined, hurt: () => undefined, weak: () => undefined, downed: () => undefined, dead: () => undefined,
  slash: (K) => (["blade", "mace", "axe"].includes(K[1]) ? undefined : "a slash swings a blade, an axe or a mace in the main hand (held: sword, shortblade, axe, mace)"),
  thrust: (K, W) => (K[1] === "spear" || W.held?.key === "shortblade" ? undefined : "a thrust drives a spear or a short blade (held: spear, shortblade)"),
  shoot: (K) => (K[0] === "bow" ? undefined : "shooting takes a bow in the off hand (off: bow)"),
  jab: (K) => (K[0] === "none" ? undefined : "a jab needs an empty off hand (off: none)"),
  punch: (K) => (K[1] === "none" ? undefined : "a punch needs an empty main hand (held: none)"),
  hook: (K) => (K[1] === "none" ? undefined : "a hook needs an empty main hand (held: none)"),
  uppercut: (K) => (K[1] === "none" ? undefined : "an uppercut needs an empty main hand (held: none)"),
  onetwo: (K) => (K[0] === "none" && K[1] === "none" ? undefined : "a one-two combo needs both hands empty (held: none, off: none)"),
  lowkick: () => undefined,
  frontkick: () => undefined,
  kick: () => undefined,
  highkick: () => undefined,
  roundhouse: () => undefined,
  elbow: (K) => (K[1] === "none" ? undefined : "an elbow strike needs an empty main hand (held: none)"),
  knee: () => undefined,
  headbutt: () => undefined,
  cast: (K) => (K[1] === "magestaff" || K[1] === "lily" || K[1] === "none" ? undefined : "a cast is made with a mage's staff, a sacred lily or the open main hand (held: magestaff, lily, or none)"),
  conjure: (K) => (K[1] === "magestaff" || K[1] === "lily" || K[1] === "none" ? undefined : "a spell is conjured with a mage's staff, a sacred lily or the open hands (held: magestaff, lily, or none)"),
  block: (K) => (K[0] === "shield" ? undefined : "a block takes a shield on the off arm (off: roundshield, tallshield)"),
}
const FRAMES = Object.fromEntries(Object.entries(FT).map(([m, T]) => [m, T.ms.length])), MS = Object.fromEntries(Object.entries(FT).map(([m, T]) => [m, T.ms]))
// each hand's hold in frame i of move m (k 0 the off hand, 1 the main), K the kinds, S the shoulders' turn off the mark:
// { hand, aim | face, ... } or a grip
const holdOf = (m, i, k, K, S, two, raised) => {
  if (m === "weak" || m === "downed" || m === "dead") return droop(holdOf("ready", 0, k, K, S, two))
  if (K[0] === "bow") return bowAt(S, m === "shoot" ? SHOT[i] : BOW_READY)[k]
  const kind = K[k]
  // (a mage's staff in both hands: on rig3d's grip, the off fist low on it, the main above)
  if (two && k) { const [a, b] = HANDS[m]?.two?.[i] ?? READY2.staff; return { grip: { from: a, to: b, at: [0, 1] } } }
  // (an axe's chop: its bit down on the mark from the strike through the cut held)
  if (BOTH[kind]) { const q = HANDS[m]?.main?.[kind], [a, b] = raised ? AXE_RAISED : q?.[i] ?? READY2[kind]
    return { grip: { from: a, to: b, at: [0, 1] }, ...(m === "slash" && kind === "axe" && i >= 2 && i <= 4 ? { blow: "down" } : {}) } }
  if (kind === "lantern") return { hand: GRIPS.hang }
  if (kind === "scales") return { hand: GRIPS.balance }
  if (kind === "quill") return { hand: GRIPS.poise }
  if (kind === "pot") return { hand: GRIPS.tray }
  if (kind === "ladle") return { hand: GRIPS.utensil }
  if (kind === "wateringcan") return { hand: GRIPS.can }
  if (kind === "lily") return m === "cast" || m === "conjure" ? { hand: HANDS[m]?.[k ? "main" : "off"]?.none?.[i]?.[0] ?? GRIPS.bloom } : { hand: GRIPS.bloom }
  const kk = kind === "mace" ? "blade" : kind, [hand, aim] = HANDS[m]?.[k ? "main" : "off"]?.[kk]?.[i] ?? READY[kk] ?? READY.none
  if (kind === "shield") return { hand, face: aim }
  // (a blade's edge along its swing: across the plane of the wind-up's way and the strike's)
  return aim ? { hand, aim, ...(kind === "spear" ? { at: 0.4 } : {}), ...(m === "slash" && i > 0 && k ? { plane: [HANDS.slash.main.blade[1][1], HANDS.slash.main.blade[2][1]] } : {}) } : { hand }
}
// (weak: a hold drooped, the hand lower and nearer, a point or a face tipped down; a thing in both hands lower)
const droop = (h) => h.grip ? { ...h, grip: { ...h.grip, from: h.grip.from.map((v, e) => v - (e === 2 ? 2 : 0)), to: h.grip.to.map((v, e) => v - (e === 2 ? 3 : 0)) } }
  : { ...h, ...(h.hand ? { hand: [h.hand[0] * 0.6, h.hand[1], h.hand[2] - 1.2] } : {}), ...(h.aim ? { aim: [h.aim[0] * 0.5, h.aim[1] * 0.6, -0.85] } : {}), ...(h.face ? { face: [h.face[0], h.face[1], -0.35] } : {}) }
const fightWhy = (m, W) => { const why = FIGHT_NEEDS[m]([kindOf(W.off), kindOf(W.held)], W); return why && `the move '${m}' doesn't fit what is held: ${why}` }
// (a spec's `staff`: "one" (the default) or "two", a mage's staff fought with in both hands, the off hand empty)
const staffWhy = (s, W) => (s.staff === undefined || s.staff === "one" ? undefined : s.staff !== "two" ? `staff is "one" or "two" (the hands on a mage's staff), got ${JSON.stringify(s.staff)}`
  : W.held?.key !== "magestaff" ? `staff: "two" holds a mage's staff in both hands (held: magestaff)` : W.off ? `staff: "two" takes both hands: the off hand can't hold the '${W.off.key}' too (off: "none")` : undefined)
// (a body whose two fists can't meet before its trunk as worn (a dwarf's short arms on its deep chest, any body in plate
// and a tabard): a two-handed thing rests in the main hand by its side, as it stands, the off hand free, whenever it isn't
// swung or cast; both hands only on the raise and the blow)
const frontGrip = (B, W) => { const b = B.body, R = rOf(B), reach = b.upper + b.fore + 0.7 * R.hand; return b.shoulders[0] + Math.sqrt(Math.max(0, reach ** 2 - b.shoulders[1] ** 2)) >= wornR(W, B).f + R.hand + 0.3 }
// rotate a target-space vector [ahead, right, up?] into a frame turned `deg` clockwise from the target mark
const toFrame = (deg, [a, b, u = 0]) => { const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t); return [a * c + b * s, -a * s + b * c, u] }
const fightMove = (m, W, two, side) => {
  const K = [kindOf(W.off), kindOf(W.held)], T = K[1] === "axe" && FT[m].chop ? { ...FT[m], ...FT[m].chop } : FT[m], bow = K[0] === "bow", at = (v, i) => (Array.isArray(v) ? v[i] : v ?? 0)
  return { frames: T.ms.length, ms: T.heavy && K[1] !== "blade" ? T.heavy : T.ms, fight: true, pose: (i, h = 90) => {
    // (an archer stands side on, his hips BOW_TURN off the mark, his shoulders along it as he shoots; facing us or away,
    // the mark a diagonal off (an arrow seen end on is a dot))
    const off = bow && m === "shoot" && Math.abs(((h % 180) + 180) % 180 - 90) > 67.5 ? -45 : 0
    // (a chop's wind-up seen from the side or with the weapon's side away: raised straight up before the face, the shoulders
    // nearly square, where the side's would cross the face or hide behind the head)
    const raised = m === "slash" && K[1] === "axe" && i === 1 && !(Math.abs(Math.cos((h * Math.PI) / 180)) > 0.5 && Math.sin((h * Math.PI) / 180) > -0.01)
    const turn = (bow ? BOW_TURN : T.turn !== undefined ? at(T.turn, i) : TURN) + off, twist = bow ? (T.bow ? T.bow[i] : at(T.twist, i) - 20) : raised ? 12 : at(T.twist, i), S = turn - off + twist
    const swung = (m === "slash" || m === "cast") && i >= 1 && i <= 4, rest = side && !swung && (BOTH[K[1]] || two)
    // (where both fists can't meet before the trunk: the chop swung in the main hand alone, the off hand thrown with it; a
    // staff cast in one hand)
    const one = side && m === "slash" && K[1] === "axe" && swung
    const H = [0, 1].map((k) => (one ? (k ? { hand: AXE_ONE[i][0], aim: AXE_ONE[i][1], ...(i >= 2 ? { blow: "down" } : {}) } : holdOf(m, i, 0, K, S, false)) : rest && (BOTH[K[1]] || m !== "conjure") ? (k ? { hand: GRIPS.rest } : { hand: READY.none[0] }) : holdOf(m, i, k, K, S, two && !side, raised && !side))), grip = H.find((h) => h.grip)?.grip, fl = at(T.flinch, i)
    // (hurt: the hands up before the body, a guard, the holds kept)
    const tr = at(T.tremble, i), sg = at(T.sag, i), fling = (q, k = 1) => [q[0] + 0.5 * fl + (k ? 0.5 * tr : 0), q[1], q[2] + 1.2 * fl + (k ? tr : -sg)]
    const sq = at(T.squash, i), ex = Array.isArray(T.expr) ? T.expr[i] : T.expr
    const bh = at(T.backHeel, i), pt = T.point ? (typeof T.point[0] === "number" || T.point[0] === null ? T.point : T.point[i]) : undefined, ts = T.toes?.[i]
    const feet = T.worldFeet
      ? T.worldFeet[i].map(([fw, rt]) => { const q = toFrame(turn - off, [fw, rt]); return [q[0], q[1]] })
      : (bow ? ARCHER : STANCE).map(([f, r], k) => [f + at(k ? T.back : T.front, i), (r + (k ? at(T.backSide, i) : 0)) * (T.wide ?? 1) * (1 + 0.15 * sq)])
    const shRaw = T.shift?.[i], shVec = shRaw ? (T.unarmed ? toFrame(turn - off, shRaw).slice(0, 2) : shRaw) : undefined
    const isStrike = Array.isArray(T.strike) ? T.strike.includes(i) : T.strike === i
    const elSpec = Array.isArray(T.elbow) && (typeof T.elbow[0] !== "number") ? T.elbow[i] : T.elbow
    const elOpt = elSpec ?? (m === "shoot" && i >= 1 && i <= 5 ? [0.5, 0.8, -0.8] : m === "slash" && i === 1 ? (K[1] === "axe" ? [0.2, 0.6, -1] : [-0.3, 1, -0.4]) : T.unarmed ? [-0.6, 0.7, -0.8] : undefined)
    const hands = H.map((h, k) => {
      if (T.worldHands && K[k] === "none" && HANDS[m]?.[k ? "main" : "off"]?.none?.[i]) return toFrame(S, h.hand)
      const q = fling(h.hand ?? REST[k], k)
      return [q[0], (k ? 1 : -1) * q[1], q[2]]
    })
    return { feet, lift: [at(T.frontLift, i), at(T.backLift, i)], down: at(T.down, i) + sq, lean: at(T.lean, i),
      turn, twist, head: off - turn - twist, trail: at(T.trail, i), sway: at(T.sway, i), ...(at(T.flare, i) ? { flare: at(T.flare, i) } : {}), free: true,
      ...(shVec ? { shift: shVec } : {}),
      ...(bh ? { heel: [0, bh] } : {}), ...(pt ? { point: pt } : {}), ...(ts ? { toes: ts } : {}),
      ...(at(T.rise, i) ? { rise: at(T.rise, i) } : {}), ...(at(T.tilt, i) ? { tilt: at(T.tilt, i) } : {}),
      ...(T.kneel ? { kneel: true } : {}), ...(T.fallen ? { fallen: true, roll: T.roll, nod: T.nod } : {}),
      ...(T.unarmed ? { unarmed: true } : {}), ...(T.punch ? { punch: true } : {}), ...(T.leadHit ? { leadHit: true } : {}),
      ...(T.kick ? { kick: true, ...(T.kickMode ? { kickMode: T.kickMode } : {}) } : {}),
      ...(T.elbowStrike ? { elbowStrike: true } : {}), ...(T.knee ? { knee: true } : {}), ...(T.headbutt ? { headbutt: true } : {}),
      ...(at(T.evade, i) ? { evade: true } : {}), ...(ex ? { expr: ex } : {}),
      ...((m === "slash" || m === "thrust" || T.unarmed) && i === 1 || m === "cast" && (i === 1 || i === 2) ? { windup: true } : {}),
      ...(elOpt ? { elbow: elOpt } : {}),
      hands,
      hold: H.map((h) => (h.aim || h.face || h.grip ? h : undefined)), ...(grip ? { grip: { ...grip, from: fling(grip.from), to: fling(grip.to) } } : {}),
      ...(isStrike ? { strike: true } : {}), ...(T.limbSmear?.[i] ? { limbSmear: T.limbSmear[i] } : {}), ...(T.smear?.[i] ? { smear: T.smear[i] } : {}), ...(T.spark?.[i] ? { spark: T.spark[i] } : {}),
      ...(T.flash === i ? { flash: true } : {}), ...(at(T.glow, i) ? { glow: at(T.glow, i) } : {}),
      ...(T.streak?.[i] ? { streak: T.streak[i] } : {}), ...(at(T.shake, i) ? { shake: at(T.shake, i) } : {}) }
  } }
}
// ---------------------------------------------------------------- fighting: what collides, within a human's limits
// A cheap 3D model of the worn figure and of what it holds, in the shoulders' frame ([forward, right, up] px from under
// the pelvis, as a grip's ends: the same in every heading): the trunk as worn (an ellipse round the spine, wornR's radii
// ahead and at the side, from under the hips to the shoulders' top), the head with its hair and headwear (its own fields,
// measured once as a radius by way from its middle), the legs (a capsule a bone), each arm (two capsules and the fist, a
// ball) and each held thing as its parts (a haft, a blade, a shaft: segments; an axe's head across its haft; a shield's
// disc). solve() keeps them apart before anything is drawn: per frame, after the move's pose, what goes in is put out
// (the fist moved out along the way out, the arm never past its reach, the elbow bent out where it would sink in, the
// thing turned about its grip; a two-handed haft through both fists a fixed spacing apart, the pair moved and turned as
// one), and flaws() says what a human could not do that is left (kit.fit.fight's `flaws`). Depth stays the 3D's.
const ad3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sb3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], sc3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
// the joints a fighting pose puts where, as rig3d puts them (its spine, shoulders, ik3 elbows, knees), and each fist
const elbowHint = (el, i) => (Array.isArray(el) ? (Array.isArray(el[0]) ? el[i] : el) : el ? (i ? el.r : el.l) : undefined) ?? [-0.4, 0.5, -1]
const bonesOf = (p, b, R) => {
  const rd = Math.PI / 180, ln = (p.lean ?? 0) * rd, tl = (p.tilt ?? 0) * rd, tw = (p.twist ?? 0) * rd, g = p.grip
  const spine = unit([Math.sin(ln), Math.sin(tl), Math.cos(ln)]), pelvis = [0, 0, b.hip - (p.down ?? 0)], chest = ad3(pelvis, sc3(spine, b.torso + (p.rise ?? 0)))
  const hf = [Math.cos(tw), -Math.sin(tw), 0], hr = [Math.sin(tw), Math.cos(tw), 0]
  const arms = [0, 1].map((i) => {
    const sd = i ? 1 : -1, eh = elbowHint(p.elbow, i), sh = ad3(chest, [b.shoulders[0], sd * b.shoulders[1], b.shoulders[2]]), hand = g ? lerp(g.from, g.to, g.at[i]) : ad3(sh, p.hands[i])
    const elbow = ik3(sh, hand, b.upper, b.fore, [eh[0], sd * eh[1], eh[2]])
    return { sh, elbow, hand, fist: ad3(hand, sc3(unit(sb3(hand, elbow)), 0.7 * R.hand)) }
  })
  const legs = [0, 1].map((i) => { const hip = ad3(pelvis, sc3(hr, (i ? 1 : -1) * b.hips)), ankle = ad3([0, 0, b.ankle + (p.lift?.[i] ?? 0)], ad3(sc3(hf, p.feet[i][0]), sc3(hr, p.feet[i][1])))
    return { hip, knee: ik3(hip, ankle, b.thigh, b.shin, ad3(hf, [0, 0, 0.3])), ankle } })
  return { spine, pelvis, chest, head: ad3(chest, sc3(spine, b.neck)), arms, legs }
}
// (the head as worn: its fields' outer surface by way from its middle, x its right, y ahead, z up; marched in from 16 px)
const EL = [-75, -45, -15, 15, 45, 75], AZ = 12, radials = new Map()
const radialOf = (key, field) => {
  if (radials.has(key)) return radials.get(key)
  const rd = Math.PI / 180, tab = EL.map((el) => Array.from({ length: AZ }, (_, k) => {
    const e = el * rd, a = (2 * Math.PI * k) / AZ, d = [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)]
    let t = 16
    for (let n = 0; n < 80 && t > 0; n++) { const s = field.dist(sc3(d, t)); if (s < 0.05) break; t -= Math.max(s, 0.1) }
    return Math.max(0, t)
  }))
  const r = (q) => {
    const l = Math.hypot(...q) || 1e-6, y = Math.max(0, Math.min(EL.length - 1.001, (Math.asin(q[2] / l) / rd - EL[0]) / 30)), x = (((Math.atan2(q[0], q[1]) / (2 * Math.PI)) * AZ) % AZ + AZ) % AZ
    const i = Math.floor(y), k = Math.floor(x) % AZ, fy = y - i, fx = x - Math.floor(x), row = (n) => tab[n][k] * (1 - fx) + tab[n][(k + 1) % AZ] * fx
    return row(i) * (1 - fy) + row(i + 1) * fy
  }
  radials.set(key, r)
  return r
}
// the model of a spec: the body, the trunk as worn, the head's radius by way, each hand's thing
const modelOf = (W, B, head) => ({ b: B.body, R: rOf(B), m: measure(B), trunk: wornR(W, B), head, T: [W.off, W.held], legR: rOf(B).leg.map((v) => v + 0.2) })
// (how far a ball at q of radius r is inside each volume, and the way out: { d, n } or nothing)
const inTrunk = (S, M, q, r) => {
  const top = S.chest[2] + 0.6, bot = S.pelvis[2] - 1.6
  if (q[2] > top + r || q[2] < bot - r) return undefined
  // (the hips' narrower under the waist)
  const c = ad3(S.pelvis, sc3(S.spine, (q[2] - S.pelvis[2]) / S.spine[2])), df = q[0] - c[0], dr = q[1] - c[1], w = q[2] < S.pelvis[2] + 1.4 ? M.R.body[0] / M.R.body[1] : 1
  const e = Math.hypot(df / (w * M.trunk.f + r), dr / (w * M.trunk.s + r))
  if (e >= 1) return undefined
  const k = 1 / Math.max(e, 0.05) - 1, side = { d: Math.hypot(df, dr) * k, n: unit([df || 0.01, dr, 0]) }, up = top + r - q[2]
  return up < side.d ? { d: up, n: [0, 0, 1] } : side
}
const inHead = (S, M, q, r, p) => {
  const o = sb3(q, S.head), l = Math.hypot(...o), h = ((p.head ?? 0) * Math.PI) / 180, c = Math.cos(h), s = Math.sin(h)
  const R = M.head([-o[0] * s + o[1] * c, o[0] * c + o[1] * s, o[2]]) + r
  return l < R ? { d: R - l, n: unit(l ? o : [1, 0, 0]) } : undefined
}
const inLegs = (S, M, q, r) => {
  let w
  const qx = q[0], qy = q[1], qz = q[2]
  for (const L of S.legs) for (let k = 0; k < 2; k++) {
    const a = k ? L.knee : L.hip, b = k ? L.ankle : L.knee
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const t = Math.max(0, Math.min(1, ((qx - a[0]) * dx + (qy - a[1]) * dy + (qz - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1)))
    const ox = qx - (a[0] + dx * t), oy = qy - (a[1] + dy * t), oz = qz - (a[2] + dz * t)
    const l = Math.hypot(ox, oy, oz), R = M.legR[k] + r
    if (l < R && (!w || R - l > w.d)) w = { d: R - l, n: l ? [ox / l, oy / l, oz / l] : [1, 0, 0] }
  }
  return w
}
const deepest = (...hits) => hits.filter(Boolean).reduce((a, h) => (!a || h.d > a.d ? h : a), undefined)
// (a way [forward, out, up], out to the hand's side, in the shoulders' frame, and back)
const wayIn = ([f, o, u], sd) => unit([f, o * sd, u]), wayOut = ([f, r, u], sd) => [f, r * sd, u]
// (a blade's edge: across its swing's plane, toward the way it goes; else ahead; an axe's, blowWay's)
const edgeOf = (h, U, sd = 1) => {
  const P = h.plane?.map((d) => wayIn(d, sd)), E = P ? cross(cross(P[0], P[1]), U) : Math.abs(U[0]) > 0.8 ? UP : [1, 0, 0]
  return unit(sb3(E, sc3(U, dot3(E, U))))
}
// (an axe from its butt's fist along U: its haft, its head's bit toward the blow, its poll)
const axeSegs = (at, U, m, q, h) => {
  const kk = 0.85 + 0.3 * m.hand, c = m.hz - 0.5 - 1.2 * m.hand, hd = ((q.head ?? 0) * Math.PI) / 180, E0 = blowWay([Math.cos(hd), Math.sin(hd), 0], h.blow), E = unit(sb3(E0, sc3(U, dot3(E0, U))))
  return [["haft", at(-1.2 * m.hand), at(c + 0.6), 0.55], ["axe head", at(c - 0.6 * kk), ad3(at(c - 0.6 * kk), sc3(E, 3 * kk)), 1.4], ["poll", at(c - 0.3 * kk), ad3(at(c - 0.3 * kk), sc3(E, -1.4 * kk)), 0.8]]
}
// each hand's thing as segments [a, b, radius] and named parts, as its make() lays it on the fists (the medium's numbers
// by the body's measures)
const segsOf = (S, M, q, k) => {
  const T = M.T[k], h = q.hold?.[k], { m } = M
  if (!T || !h) return []
  const F = S.arms[k].fist
  if (h.grip) {
    if (!k) return []
    const O = S.arms[0].fist, U = unit(sb3(S.arms[1].fist, O)), at = (t) => ad3(O, sc3(U, t))
    if (T.key === "axe") return axeSegs(at, U, m, q, h)
    if (T.key === "quarterstaff") { const L = 1.06 * m.h, o = (L - Math.hypot(...sb3(S.arms[1].fist, O))) / 2; return [["staff", at(-o), at(L - o), 0.6]] }
    const L = 1.08 * m.h, G = S.arms[1].fist
    return [["staff", ad3(G, sc3(U, -0.45 * L)), ad3(G, sc3(U, 0.55 * L + 2)), 0.6]]
  }
  if (h.face) {
    // (a shield's disc: its middle out along its face from the forearm, its rim)
    const Nf = wayIn(h.face, k ? 1 : -1), A = S.arms[k], c = ad3(lerp(A.elbow, A.hand, 0.45), sc3(Nf, M.R.arm[1] + 1.6)), Rr = T.key === "tallshield" ? 0.31 * 0.8 * (m.torso + m.thigh) : 0.55 * m.torso + 0.5
    const Uf = unit(sb3(UP, sc3(Nf, Nf[2]))), Ef = cross(Nf, Uf)
    return [["shield", ad3(c, sc3(Uf, Rr)), sb3(c, sc3(Uf, Rr)), 0.5], ["shield", ad3(c, sc3(Ef, Rr)), sb3(c, sc3(Ef, Rr)), 0.5]]
  }
  if (!h.aim) return []
  const U = wayIn(h.aim, k ? 1 : -1), at = (t) => ad3(F, sc3(U, t))
  if (T.key === "axe") return axeSegs(at, U, m, q, h)
  if (T.key === "spear") { const L = 1.25 * m.h; return [["spear", at(-(h.at ?? 0.4) * L), at((1 - (h.at ?? 0.4)) * L), 0.6]] }
  if (T.key === "magestaff") { const L = 1.08 * m.h; return [["staff", at(-0.38 * L), at(0.62 * L + 2), 0.6]] }
  if (T.key === "mace") return [["mace", at(1.2 * m.hand), at(1.15 * m.arm), 0.9 + 0.3 * m.hand]]
  // (a bow: its limbs along its aim through the grip)
  if (T.key === "bow") { const half = 0.875 * m.hz; return [["bow", at(-half), at(half), 0.5]] }
  const t0 = 1.1 * m.hand + 0.25
  return [["blade", at(t0), at(t0 + (T.key === "sword" ? swordLen(m) : 0.8 * m.arm)), 0.5]]
}
// (the deepest a segment goes into the trunk, the head or the legs, sampled every half px: { d, n, x (the point), name })
const segHit = (S, M, q, [name, a, b, r], legs = true) => {
  let w
  const n = Math.max(2, Math.ceil(2 * Math.hypot(...sb3(b, a))))
  for (let i = 0; i <= n; i++) {
    const x = lerp(a, b, i / n), h = deepest(inTrunk(S, M, x, r), inHead(S, M, x, r, q), legs && inLegs(S, M, x, r))
    if (h && (!w || h.d > w.d)) w = { ...h, x, name }
  }
  return w
}
// (an arm: its fist, a ball, and its forearm's line ahead of the elbow, which hangs against the trunk's side)
const armHit = (S, M, q, A) => deepest(inTrunk(S, M, A.fist, M.R.hand), inHead(S, M, A.fist, M.R.hand, q), ...[0.5, 0.8].map((t) => inTrunk(S, M, lerp(A.elbow, A.hand, t), 0)))
const reachOf = (M, p) => M.b.upper + M.b.fore + (p?.unarmed && (p.strike || p.limbSmear) ? 1.15 : -0.05)
// solve: a fighting pose kept clear, within a human's limits (fitMove's last step)
const solve = (p0, M) => {
  const p = { ...p0, hands: p0.hands.map((h) => h.slice()), hold: p0.hold?.map((h) => h && { ...h }) }, { b, R } = M, reach = reachOf(M, p)
  if (p.grip && p.hold?.[1]?.grip) {
    // (both hands on one haft: the off fist O and the haft's way U, the main fist a fixed spacing up it; the pair moved
    // out of what it is in, turned about its middle where the thing goes in past them, kept within both arms' reach)
    const sp = M.T[1]?.key === "axe" ? 2.4 * R.hand + 0.6 : Math.hypot(...sb3(p.grip.to, p.grip.from))
    let O = p.grip.from, U = unit(sb3(p.grip.to, O))
    const fists = () => [O, ad3(O, sc3(U, sp))]
    // (the grip's ends, the wrists, put so the fists are where they are: a fist sits on along its forearm from its wrist)
    const gripOf = () => {
      const S0 = bonesOf({ ...p, grip: { from: O, to: fists()[1], at: [0, 1] } }, b, R)
      const w = fists().map((F, i) => { const eh = elbowHint(p.elbow, i); let h = sb3(F, sc3(unit(sb3(F, S0.arms[i].sh)), 0.7 * R.hand)); for (let n = 0; n < 3; n++) h = sb3(F, sc3(unit(sb3(h, ik3(S0.arms[i].sh, h, b.upper, b.fore, [eh[0], (i ? 1 : -1) * eh[1], eh[2]]))), 0.7 * R.hand)); return h })
      return { from: w[0], to: w[1], at: [0, 1] }
    }
    for (let n = 0; n < 10; n++) {
      const S = bonesOf({ ...p, grip: gripOf() }, b, R)
      // (the thing: turned about the fists' middle away from where it goes deepest; near the fists, the pair moved)
      const hit = deepest(...segsOf(S, M, p, 1).map((s) => segHit(S, M, p, s)))
      if (hit && hit.d > 0.15) {
        const G = ad3(O, sc3(U, sp / 2)), lever = dot3(sb3(hit.x, G), U)
        // (past the main fist, or well behind the off one (a staff's foot): turned; at the fists or just past them (a haft's
        // butt), moved)
        if (lever > sp / 2 + 1 || lever < -sp / 2 - 3) { U = unit(ad3(U, sc3(hit.n, (1.15 * hit.d) / lever))); O = sb3(G, sc3(U, sp / 2)) }
        else O = ad3(O, sc3(hit.n, hit.d))
      }
      // (the fists out of the trunk and the head, never behind the back)
      for (const f of fists()) { const h = deepest(inTrunk(S, M, f, R.hand), inHead(S, M, f, R.hand, p)); if (h) O = ad3(O, sc3(h.n, h.d)) }
      for (const f of fists()) { const c = ad3(S.pelvis, sc3(S.spine, (f[2] - S.pelvis[2]) / S.spine[2])), back = c[0] - 0.5 - f[0]; if (back > 0 && Math.abs(f[1] - c[1]) < M.trunk.s + R.hand) O = ad3(O, [back, 0, 0]) }
      // (within reach: the pair drawn in toward a shoulder it is past)
      fists().forEach((f, i) => { const d = sb3(f, S.arms[i].sh), e = Math.hypot(...d) - (reach + 0.7 * R.hand); if (e > 0) O = sb3(O, sc3(unit(d), e)) })
    }
    p.grip = gripOf()
    return p
  }
  for (const k of [0, 1]) {
    const h = p.hold?.[k], sd = k ? 1 : -1
    if (h?.grip) continue
    for (let n = 0; n < 8; n++) {
      const S = bonesOf(p, b, R), A = S.arms[k]
      // (the fist and the forearm out of the trunk and the head: the hand moved out)
      const hit = armHit(S, M, p, A)
      if (hit) p.hands[k] = ad3(p.hands[k], sc3(hit.n, hit.d + 0.05))
      // (the thing turned about the fist away from where it goes deepest; a shield's disc or a bow, the hand moved out)
      const seg = deepest(...segsOf(S, M, p, k).map((s) => segHit(S, M, p, s, !h?.face)))
      if (seg && seg.d > 0.15) {
        if (h.face || M.T[k]?.key === "bow") p.hands[k] = ad3(p.hands[k], sc3(seg.n, seg.d))
        // (a part past the fist turned one way, a part behind it (a spear's butt, a staff's foot) the other; at the fist, moved)
        else { const t = dot3(sb3(seg.x, A.fist), wayIn(h.aim, sd)); if (Math.abs(t) > 1.5) h.aim = wayOut(unit(ad3(wayIn(h.aim, sd), sc3(seg.n, (1.15 * seg.d) / t))), sd); else p.hands[k] = ad3(p.hands[k], sc3(seg.n, seg.d)) }
      }
      // (never past the arm's reach)
      const l = Math.hypot(...p.hands[k])
      if (l > reach) p.hands[k] = sc3(p.hands[k], reach / l)
    }
  }
  // (the elbows bent out, not into the trunk and never hyper-extended forward of the shoulder-hand line; tuned independently per arm so asymmetric punches/hooks/elbows solve cleanly)
  const armElbowFwd = (A) => { const u = unit(sb3(A.hand, A.sh)), b = [u[2], 0, -u[0]], n = Math.hypot(b[0], b[2]); return n < 0.3 ? 0 : -dot3(sb3(A.elbow, A.sh), b) / n }
  const S = bonesOf(p, b, R)
  if (S.arms.some((A) => inTrunk(S, M, A.elbow, M.R.arm[1]) || armElbowFwd(A) > 0.45)) {
    const CANDS = [[-0.8, 1, -0.8], [-1, 0.8, -0.5], [-1, 0.8, 0.2], [-1, 1, 0.5], [-0.7, 1, 0.8], [-1, 0.5, -1], [-1, 0.5, 0.5], [-0.4, 1, -1], [0.4, 0.9, -0.8], [-0.3, 1, -0.7], [0, 1, -0.2], [-0.6, 1, 0.6], [0.2, 1, 0.3]]
    const picked = [0, 1].map((k) => {
      if (!inTrunk(S, M, S.arms[k].elbow, M.R.arm[1]) && armElbowFwd(S.arms[k]) <= 0.45) return elbowHint(p.elbow, k)
      let best = elbowHint(p.elbow, k), bestPen = Infinity
      for (const e of CANDS) {
        const q = { ...p, elbow: k ? { l: elbowHint(p.elbow, 0), r: e } : { l: e, r: elbowHint(p.elbow, 1) } }, T = bonesOf(q, b, R)
        const fwd = armElbowFwd(T.arms[k]), tr = inTrunk(T, M, T.arms[k].elbow, M.R.arm[1])
        if (!tr && fwd <= 0.45) return e
        if (fwd <= 0.45 && (tr?.d ?? 0) < bestPen) { best = e; bestPen = tr?.d ?? 0 }
      }
      return best
    })
    return { ...p, elbow: { l: picked[0], r: picked[1] } }
  }
  return p
}
// what a human could not do, left in a solved frame: a list of words (each with its depth in px); `swing` the head of the
// thing's way the frame before and after (its edge must lead), `strike` the hit's way at the mark
const flaws = (p, M, o = {}) => {
  const { b, R } = M, S = bonesOf(p, b, R), out = [], f1 = (v) => Math.round(v * 10) / 10
  S.arms.forEach((A, k) => {
    const h = armHit(S, M, p, A), w = k ? "main" : "off"
    if (h && h.d > 0.3) out.push(`${w} arm in the ${h.n[2] === 1 ? "trunk's top" : inHead(S, M, A.fist, R.hand, p) ? "head" : "trunk"} ${f1(h.d)}`)
    const maxReach = reachOf(M, p)
    if (Math.hypot(...sb3(A.hand, A.sh)) > maxReach + 0.05) out.push(`${w} arm stretched ${f1(Math.hypot(...sb3(A.hand, A.sh)) - maxReach)}`)
    for (const s of segsOf(S, M, p, k)) { const x = segHit(S, M, p, s, s[0] !== "shield"); if (x && x.d > 0.3) out.push(`${x.name} in the ${inHead(S, M, x.x, s[3], p) ? "head" : inLegs(S, M, x.x, s[3]) ? "legs" : "trunk"} ${f1(x.d)}`) }
  })
  if (p.grip) {
    for (const A of S.arms) { const c = ad3(S.pelvis, sc3(S.spine, (A.fist[2] - S.pelvis[2]) / S.spine[2])); if (A.fist[0] < c[0] - 0.5 && Math.abs(A.fist[1] - c[1]) < M.trunk.s + R.hand) out.push("a fist behind the back") }
    if (o.chop) for (const A of S.arms) if (A.elbow[2] > A.sh[2] + 1) out.push(`an elbow above its shoulder ${f1(A.elbow[2] - A.sh[2])}`)
  }
  if (o.edge && o.swing && dot3(o.edge, o.swing) < 0) out.push("the edge trailing its swing")
  if (o.strike && o.strike < 0) out.push("the strike away from the mark")
  if (o.away) out.push("the bit away from the mark")
  if (o.flip) out.push("the bit flipped from the frame before")
  return out
}
// (the head of a frame's thing (an axe's bit's middle, a blade's point) and its edge, turned from its shoulders' frame into
// the heading's (the hips' turn and the shoulders' twist), for the swing's way across frames)
const headOfThing = (p, M) => {
  const S = bonesOf(p, M.b, M.R), s = segsOf(S, M, p, 1), h = p.hold?.[1], t = (((p.turn ?? 0) + (p.twist ?? 0)) * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t), rot = (v) => [v[0] * c - v[1] * sn, v[0] * sn + v[1] * c, v[2]]
  if (!s.length || !h || h.face) return undefined
  const [, a, e] = s[1] ?? s[0], U = unit(sb3(s[0][2], s[0][1]))
  return { at: rot(s[1] ? lerp(a, e, 0.6) : e), edge: rot(s[1] ? unit(sb3(e, a)) : edgeOf(h, U)), haft: rot(U) }
}
// (how far a thing turned about its haft from one frame to the next, beyond what the haft's own swing carries: the edge
// before, swung by the turn that takes the haft before to the haft now, against the edge now; degrees)
const twistOf = (b, c) => {
  const k0 = cross(b.haft, c.haft), sn = Math.hypot(...k0), cs = dot3(b.haft, c.haft), k = sn > 1e-6 ? sc3(k0, 1 / sn) : [0, 0, 0]
  const v = ad3(ad3(sc3(b.edge, cs), sc3(cross(k, b.edge), sn)), sc3(k, dot3(k, b.edge) * (1 - cs))), w = unit(sb3(v, sc3(c.haft, dot3(v, c.haft))))
  return (Math.acos(Math.max(-1, Math.min(1, dot3(w, c.edge)))) * 180) / Math.PI
}
const headVol = (H, parts, P) => { const { key, field } = headWorn(H, parts, P); return radialOf(key, field) }
// (a frame's flaws in its move: a chop's elbows, a swing's edge against its way (the frames from the wind-up past the
// strike), the strike at the mark (the figure's facing, its head's: an archer's a diagonal off))
const frameFlaws = (F, model, m, i, h, pose = F.pose) => {
  const p = pose(i, h), edged = model.T[1]?.key === "axe" || kindOf(model.T[1]) === "blade", o = { chop: m === "slash" && model.T[1]?.key === "axe" }
  if (m === "slash" && edged && i >= 1 && i <= 3) {
    // (the way it goes: the wind-up's to the strike, the strike's through it, the follow-through's from it)
    const [a, c, e] = [i === 1 ? 1 : i - 1, i, i === 3 ? 3 : i + 1].map((n) => headOfThing(pose(n, h), model))
    if (a && c && e) Object.assign(o, { edge: c.edge, swing: sb3(e.at, a.at) })
  }
  const off = (((p.turn ?? 0) + (p.twist ?? 0) + (p.head ?? 0)) * Math.PI) / 180, mk = [Math.cos(off), Math.sin(off), 0]
  if (p.strike) { const c = headOfThing(p, model); if (c) o.strike = dot3(c.at, mk) - model.trunk.f }
  // (an axe's bit: at the mark or down on it, never away from it, and never flipped from the frame before (the loop round))
  if (model.T[1]?.key === "axe") {
    const c = headOfThing(p, model), b = headOfThing(pose((i + F.frames - 1) % F.frames, h), model)
    if (c && dot3(c.edge, mk) < -0.35) o.away = true
    if (c && b && twistOf(b, c) > 90) o.flip = true
  }
  return flaws(p, model, o)
}
// kit.fit.fight(move, spec): the move as fitted to the spec's body and kept clear (its poses), `raw` its poses before the
// collision model, `flaws(i, heading)` what a human couldn't do left in a frame (raw: in the pose before)
const fitFight = (m, spec) => {
  const s = fillOf(spec), W = wearing(s), B = body(s.body), why = fightWhy(m, W) ?? staffWhy(s, W)
  if (why) throw new Error(`kit.fit.fight: ${why}`)
  const model = modelOf(W, B, headVol(partOf("head", s.head), [W.hair, W.beard].filter(Boolean), W.headwear)), F = lagMove(fitMove(fightMove(m, W, s.staff === "two", !frontGrip(B, W)), B, model), m, B)
  return { frames: F.frames, ms: F.ms, pose: F.pose, raw: F.raw, model, flaws: (i, h, raw) => frameFlaws(F, model, m, i, h, raw ? F.raw : F.pose), thing: (i, h) => headOfThing(F.pose(i, h), model) }
}
// every key a step lighter in its ramp (the ink kept): hurt's flash
// (a metal's four tones, its glint left to the glint: the flash a step, not white)
const LIGHTER = Object.fromEntries([...Object.values(KEYS).map((r) => (r.length === 5 ? r.slice(0, 4) : r)), SKIN + "L", UNDER, "JjhHY"].flatMap((r) => [...r].slice(0, -1).map((k, i) => [k, r[i + 1]])))
// What a fighting frame draws after the figure: the swing's smear behind the steel (from the frame before's blade to
// this one's, in the figure's depth, the steel's own light at its lead and its mid tone at its tail), the shot's streak,
// the cast's light, the flash, the shake; and the anchors a game reads (c.setSocket, in the frame's px, shaken with it):
// `main` and `off` the fists, `tip` the held thing's point or head (a blade's point, a spear's head, a staff's head, an
// arrow's nock), `hit` on the strike's frame (the blade's, the axe's bit, the mace's head, the spear's head, the loosed
// arrow's head, the cast's light), `shield` its middle, `cast` the light while there is one.
const fightDraw = (B, W, FM) => (c, j, p) => {
  const F = frameOf(j, B), M = measure(B)
  // (shaken: the whole figure thrown that far along its facing, its anchors with it)
  const o = j.screen(j.pelvis), sk = p.shake ? j.screen(j.pelvis.map((v, e) => v + j.hd.f[e] * p.shake)).map((v, e) => Math.round(v - o[e])) : [0, 0]
  const put = (n, q) => q && c.setSocket(n, ...j.screen(q).map((v, e) => Math.round(v) + sk[e]))
  const X = [0, 1].map((i) => { const s = i ? "held" : "off", T = W[s]; if (!T) return undefined
    const x = { j, F, W, B, M, s, sd: i ? 1 : -1, A: j.arms[i], G: fistOf(F, j.arms[i]), ...(p.hold?.[i] ? { hold: p.hold[i] } : {}) }
    T.make(x)
    return x })
  // (the swing: the blade's way and its fist the frame before, read off that frame's pose in this frame's shoulders)
  const x = X[1]
  if (p.smear && x?.span) {
    const q = FM.pose((c.frame + FM.frames - 1) % FM.frames, j.heading), A = j.arms[1], tw = ((j.heading + (q.turn ?? 0) + (q.twist ?? 0)) * Math.PI) / 180
    const sf = [Math.sin(tw), Math.cos(tw), 0], sr = [Math.cos(tw), -Math.sin(tw), 0], loc = (v) => [0, 1, 2].map((e) => sf[e] * v[0] + sr[e] * v[1] + UP[e] * v[2])
    let G0, U0
    if (q.grip) { const a = loc(q.grip.from), b = loc(q.grip.to); U0 = unit(b.map((v, e) => v - a[e])); G0 = a.map((v, e) => v + (b[e] - v) * q.grip.at[1]) }
    else { const h = loc(q.hands[1]); G0 = A.sh.map((v, e) => v + h[e]); U0 = unit(loc(q.hold[1].aim)) }
    // (a crescent round the shoulder, from where the steel was to where it is: thin at its tail, the steel's whole span at
    // the blade; a second frame's only its last part, thinner)
    let k0 = 1
    const n = 28, [d0, d1] = x.span, S = A.sh, arc = (d, t) => {
      const v0 = G0.map((v, e) => v + U0[e] * d - S[e]), v1 = x.G.map((v, e) => v + x.U[e] * d - S[e]), w = unit(lerp(unit(v0), unit(v1), t)), l = Math.hypot(...v0) + (Math.hypot(...v1) - Math.hypot(...v0)) * t
      return S.map((v, e) => v + w[e] * l * k0)
    }
    // (its bulge kept a px inside the cell: the crescent drawn smaller round the shoulder where it would pass the edge)
    const s0 = j.screen(S), lim = [c.img.w, c.img.h]
    let fit = 1
    for (let k = 2; k < n; k++) for (const d of [d0, d1]) j.screen(arc(d, k / n)).forEach((q, e) => { const o = q - s0[e], room = o < 0 ? s0[e] - 1 : lim[e] - 2 - s0[e]; if (Math.abs(o) > room) fit = Math.min(fit, room / Math.abs(o)) })
    k0 = fit
    // (behind the figure where they overlap: drawn only on clear pixels; bright 3-tone leading edge)
    for (let k = p.smear < 1 ? 17 : 2; k < n; k++) {
      const t = k / n
      j.rod(arc(d1 - (d1 - d0) * t * (p.smear < 1 ? 0.5 : 1), t), arc(d1, t), (s) => (t > 0.68 && s > 0.6 ? KEYS.steel[4] : t > 0.42 && s > 0.42 ? STEEL[3] : STEEL[2]), { behind: true })
    }
  }
  const smObj = p.smear && typeof p.smear === "object" ? p.smear : undefined, smP = smObj ? smObj.p : p.smear
  const kickTip = (p.kick || p.knee) && (B.centaur
    ? (p.knee
      ? [j.pelvis[0] + j.hd.f[0] * 6.8 + j.hd.r[0] * 1.9, j.pelvis[1] + j.hd.f[1] * 6.8 + j.hd.r[1] * 1.9, Math.max(4.0, j.pelvis[2] - 6.8)]
      : [j.pelvis[0] + j.hd.f[0] * 8.0 + j.hd.r[0] * (p.kickMode === "round" || p.kickMode === "low" ? -0.4 : 1.9), j.pelvis[1] + j.hd.f[1] * 8.0 + j.hd.r[1] * (p.kickMode === "round" || p.kickMode === "low" ? -0.4 : 1.9), Math.max(2.5, j.pelvis[2] - (p.kickMode === "low" ? 13.5 : p.kickMode === "high" || p.kickMode === "round" ? 8.2 : 10.2))])
    : B.arachnid
      ? (p.knee
        ? [j.pelvis[0] + j.hd.f[0] * 9.0 + j.hd.r[0] * 2.0, j.pelvis[1] + j.hd.f[1] * 9.0 + j.hd.r[1] * 2.0, Math.max(4.5, j.pelvis[2] - 5.5)]
        : [j.pelvis[0] + j.hd.f[0] * 10.6 + j.hd.r[0] * (p.kickMode === "round" || p.kickMode === "low" ? -0.6 : 2.0), j.pelvis[1] + j.hd.f[1] * 10.6 + j.hd.r[1] * (p.kickMode === "round" || p.kickMode === "low" ? -0.6 : 2.0), Math.max(3.0, j.pelvis[2] - (p.kickMode === "low" ? 13.0 : p.kickMode === "high" || p.kickMode === "round" ? 6.5 : 8.5))])
      : p.knee ? j.legs[1].knee : j.legs[1].toe)
  const browTip = p.headbutt && ad3(j.head, sc3(j.hd.f, F.R.head * 0.92))
  const strikeArmIdx = p.leadHit || smObj?.style === "jab" ? 0 : 1
  // (unarmed & close-quarters motion trails: clean Vanessa-style tapering ink-edged arc ribbons anchored directly to the striking limb on sweeping attacks, and razor-clean trailing speed lines on linear thrusts — zero white crosshairs cluttering the fist/foot!)
  if (smObj) {
    const style = smObj.style, full = smP >= 0.95
    const clampIn = (pt, ref) => {
      const s0 = j.screen(ref), s1 = j.screen(pt), lim = [c.img.w - 2, c.img.h - 2]
      let f = 1
      for (let e = 0; e < 2; e++) { const o = s1[e] - s0[e], room = o < 0 ? s0[e] - 1 : lim[e] - s0[e]; if (Math.abs(o) > room && Math.abs(o) > 1e-4) f = Math.min(f, Math.max(0, room / Math.abs(o))) }
      return lerp(ref, pt, f)
    }
    const liftFloor = (pt) => [pt[0], pt[1], Math.max(1.1, pt[2])]
    // Vanessa/KOF-style solid tapering crescent ribbon: continuous concentric tangential curves (ZERO gaps or speckled dots!) with crisp ink outer rim on the leading half, mid-steel body, and bright leading highlight ending right at the striking limb
    const drawRibbon = (piv, u0, u1, rl, spanOut, spanIn, steps = 28, midHint, frontLead = false) => {
      const tStart = smP < 0.6 ? 0.48 : 0.04, pts = []
      for (let k = 0; k <= steps; k++) {
        const t = tStart + (1 - tStart) * (k / steps)
        const raw = midHint
          ? [0, 1, 2].map((e) => (1 - t) * (1 - t) * u0[e] + 2 * (1 - t) * t * midHint[e] + t * t * u1[e])
          : lerp(u0, u1, t)
        const wl = Math.hypot(...raw)
        if (wl < 1e-4) continue
        const w = sc3(raw, 1 / wl), taper = Math.sin(t * Math.PI * 0.5) * Math.pow(t, 0.72)
        pts.push({ t, w, rIn: Math.max(1.2, rl - spanIn * taper), rOut: rl + spanOut * taper })
      }
      if (pts.length < 2) return
      const pivD = j.depth(piv), bands = [0, 0.17, 0.34, 0.51, 0.68, 0.85, 1.0]
      for (const s of bands) {
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1], tm = (a.t + b.t) * 0.5
          if (s === 1.0 && tm < 0.38) continue
          const p0 = clampIn(liftFloor(ad3(piv, sc3(a.w, a.rIn + (a.rOut - a.rIn) * s))), piv)
          const p1 = clampIn(liftFloor(ad3(piv, sc3(b.w, b.rIn + (b.rOut - b.rIn) * s))), piv)
          const over = frontLead && tm > 0.42 && j.depth(p0) + j.depth(p1) >= 2 * pivD - 3.0
          const col = s === 1.0 ? "k" : tm > 0.62 && s >= 0.48 ? KEYS.steel[4] : tm > 0.28 && s >= 0.28 ? STEEL[3] : STEEL[2]
          j.rod(p0, p1, col, over ? { over: true } : { behind: true })
        }
      }
    }
    if (style === "jab" || style === "cross") {
      const armI = style === "jab" ? 0 : 1, G1 = fistOf(F, j.arms[armI]), S = j.arms[armI].sh
      const dir = unit(sb3(G1, S)), len = style === "jab" ? 6.4 : 8.8
      for (const [dz, side] of style === "jab" ? [[-1.6, -0.5], [1.6, 0.5]] : [[-2.0, -0.6], [0, 0.7], [2.0, -0.4]]) {
        const off = [j.hd.r[0] * side, j.hd.r[1] * side, dz]
        const p0 = clampIn(ad3(G1, [dir[0] * -len + off[0], dir[1] * -len + off[1], dir[2] * -len + off[2]]), G1)
        const p1 = clampIn(ad3(G1, [dir[0] * 0.8 + off[0] * 0.45, dir[1] * 0.8 + off[1] * 0.45, dir[2] * 0.8 + off[2] * 0.45]), G1)
        j.rod(p0, p1, (t) => (t > 0.62 ? KEYS.steel[4] : t > 0.3 ? STEEL[3] : STEEL[2]), { behind: true })
      }
    } else if (style === "hook") {
      const G1 = fistOf(F, j.arms[1]), piv = [j.chest[0], j.chest[1], G1[2]]
      const rad = sb3(G1, piv), rl = Math.max(5.2, Math.hypot(...rad) + 0.6), u1 = unit(rad)
      const u0 = unit(ad3(sc3(j.hd.r, 0.96), sc3(j.hd.f, -0.10)))
      drawRibbon(piv, u0, u1, rl, full ? 0.95 : 0.55, full ? 2.6 : 1.5, 28, j.hd.f, true)
    } else if (style === "uppercut") {
      const G1 = fistOf(F, j.arms[1]), piv = lerp(j.pelvis, j.chest, 0.62)
      const rad = sb3(G1, piv), rl = Math.max(4.2, Math.hypot(...rad)), u1 = unit(rad)
      const u0 = unit(ad3(ad3(sc3(j.hd.f, 0.46), sc3(j.hd.r, 0.36)), [0, 0, -0.80]))
      drawRibbon(piv, u0, u1, rl, full ? 0.85 : 0.5, full ? 2.5 : 1.4, 28, j.hd.f, false)
    } else if (style === "elbow") {
      const E1 = j.arms[1].elbow, piv = [j.chest[0] + j.hd.f[0] * 1.2, j.chest[1] + j.hd.f[1] * 1.2, E1[2] - 0.5]
      const rad = sb3(E1, piv), rl = Math.max(7.2, Math.hypot(...rad) + 2.2)
      const u1 = unit(ad3(sc3(j.hd.f, 0.74), sc3(j.hd.r, -0.67)))
      const u0 = unit(ad3(sc3(j.hd.r, 0.96), sc3(j.hd.f, -0.15)))
      drawRibbon(piv, u0, u1, rl, full ? 0.95 : 0.55, full ? 2.4 : 1.4, 24, j.hd.f, true)
    } else if (style === "frontkick" && kickTip) {
      const piv = j.legs[1].hip, dir = unit(sb3(kickTip, piv)), len = 8.2
      for (const [dz, side] of [[-2.0, -0.6], [0, 0.7], [2.0, -0.4]]) {
        const off = [j.hd.r[0] * side, j.hd.r[1] * side, dz]
        const p0 = clampIn(liftFloor(ad3(kickTip, [dir[0] * -len + off[0], dir[1] * -len + off[1], dir[2] * -len + off[2]])), kickTip)
        const p1 = clampIn(liftFloor(ad3(kickTip, [dir[0] * 0.7 + off[0] * 0.45, dir[1] * 0.7 + off[1] * 0.45, dir[2] * 0.7 + off[2] * 0.45])), kickTip)
        j.rod(p0, p1, (t) => (t > 0.62 ? KEYS.steel[4] : t > 0.3 ? STEEL[3] : STEEL[2]), { behind: true })
      }
    } else if ((style === "lowkick" || style === "roundhouse") && kickTip) {
      const piv = [j.pelvis[0], j.pelvis[1], style === "lowkick" ? Math.max(2.0, kickTip[2] + 0.4) : j.pelvis[2] * 0.45 + kickTip[2] * 0.55]
      const rad = sb3(kickTip, piv), rl = Math.max(4.5, Math.hypot(...rad) + (style === "roundhouse" ? 0.8 : 0.3)), u1 = unit(rad)
      const u0 = unit(ad3(ad3(sc3(j.hd.r, 0.94), sc3(j.hd.f, style === "roundhouse" ? -0.35 : 0.12)), [0, 0, style === "roundhouse" ? -0.32 : -0.10]))
      drawRibbon(piv, u0, u1, rl, full ? 0.95 : 0.55, full ? 2.7 : 1.5, 28, j.hd.f, true)
    } else if (style === "highkick" && kickTip) {
      const piv = j.legs[1].hip, rad = sb3(kickTip, piv), rl = Math.max(4.0, Math.hypot(...rad)), u1 = unit(rad)
      const u0 = unit(ad3(ad3(sc3(j.hd.f, 0.48), sc3(j.hd.r, 0.22)), [0, 0, -0.84]))
      drawRibbon(piv, u0, u1, rl, full ? 0.85 : 0.5, full ? 2.6 : 1.5, 28, j.hd.f, false)
    } else if (style === "knee" && kickTip) {
      const piv = [j.pelvis[0], j.pelvis[1], j.pelvis[2] - 2.6], rad = sb3(kickTip, piv), rl = Math.max(3.2, Math.hypot(...rad)), u1 = unit(rad)
      const u0 = unit(ad3(sc3(j.hd.f, 0.35), [0, 0, -0.94]))
      drawRibbon(piv, u0, u1, rl + 0.4, full ? 0.85 : 0.5, full ? 2.1 : 1.2, 22, j.hd.f, true)
    } else if (style === "headbutt" && browTip) {
      const dir = j.hd.f, len = full ? 7.4 : 4.6
      for (const [dz, side] of full ? [[-2.0, -0.7], [0, 0.7], [2.0, -0.5]] : [[-1.3, -0.5], [1.3, 0.5]]) {
        const off = [j.hd.r[0] * side, j.hd.r[1] * side, dz]
        const p0 = clampIn(ad3(j.head, [dir[0] * -len + off[0], dir[1] * -len + off[1], off[2]]), j.head)
        const p1 = clampIn(ad3(browTip, [dir[0] * 0.9 + off[0] * 0.45, dir[1] * 0.9 + off[1] * 0.45, off[2] * 0.45]), browTip)
        j.rod(p0, p1, (t) => (t > 0.65 ? KEYS.steel[4] : t > 0.32 ? STEEL[3] : STEEL[2]), { behind: true })
      }
    }
  }
  // (mark newly painted pixels as self-emitting in c.img.emit, for cast/conjure/block sparks)
  const markEmit = (before, level = 220) => {
    const d = c.img.data, em = (c.img.emit ??= new Uint8Array(c.img.w * c.img.h))
    for (let i = 0; i < d.length; i++) if (d[i] !== before[i] && d[i] !== 0) em[i] = Math.max(em[i], level)
  }
  // (the loosed arrow: a crisp bright streak ahead of the bow along its way, its head the glint)
  const streak = p.streak && X[0]?.way && p.streak.map((d) => X[0].G.map((v, e) => v + X[0].way[e] * d))
  if (streak) j.rod(...streak, (t) => (t > 0.85 ? KEYS.steel[4] : t > 0.5 ? STEEL[3] : STEEL[2]))
  // (shield block impact spark: crisp star burst over the shield face on impact frames)
  if (p.spark && X[0]?.mid) {
    const before = c.img.data.slice(), r = 3.2 * p.spark, o = X[0].mid.map((q, e) => q + [0, -Math.cos(PITCH), Math.sin(PITCH)][e] * 5)
    for (const [v, s] of [[[1, 0, 0], 1], [[0, 0, 1], 1], [[0.7, 0, 0.7], 0.72], [[0.7, 0, -0.7], 0.72]])
      j.rod(o.map((q, e) => q - v[e] * r * s), o.map((q, e) => q + v[e] * r * s), (t) => (Math.abs(t - 0.5) < 0.32 ? KEYS.steel[4] : GLOW[1]))
    j.rod(o, o, KEYS.steel[4])
    markEmit(before, 240)
  }
  // (the cast's light: a glowing star + core of the gem's tones at the staff's head or before the palm, clamped inside canvas, emitting)
  const light = p.glow && (W.held?.key === "magestaff" ? X[1]?.light : fistOf(F, j.arms[1]).map((v, e) => v + j.sh.f[e] * 1.2))
  if (light) {
    // (drawn 4 px nearer us than its point, where the picture puts it: over the staff's head and the hand that holds it)
    const before = c.img.data.slice(), G3 = KEYS.gem, o = light.map((q, e) => q + [0, -Math.cos(PITCH), Math.sin(PITCH)][e] * 4)
    const sp = j.screen(o), lim = Math.max(0.5, Math.min(sp[0] - 1, c.img.w - 2 - sp[0], sp[1] - 1, c.img.h - 2 - sp[1]))
    const r = Math.min(1.15 + p.glow, lim)
    for (const [v, s] of [[[1, 0, 0], 1], [[0, 0, 1], 1], [[0.7, 0, 0.7], 0.62], [[0.7, 0, -0.7], 0.62]]) j.rod(o.map((q, e) => q - v[e] * r * s), o.map((q, e) => q + v[e] * r * s), (t) => (Math.abs(t - 0.5) < 0.25 ? G3[2] : G3[1]))
    j.rod(o, o, G3[2])
    markEmit(before, 225)
  }
  put("main", fistOf(F, j.arms[1])); put("off", fistOf(F, j.arms[0]))
  put("tip", X[1]?.tip ?? X[0]?.tip)
  if (p.strike) put("hit", light || streak?.[1] || X[1]?.hit || X[0]?.hit || (p.headbutt ? browTip : p.elbowStrike ? j.arms[1].elbow : (p.kick || p.knee) ? kickTip : p.punch ? fistOf(F, j.arms[strikeArmIdx]) : undefined))
  if (X[0]?.mid) put("shield", X[0].mid)
  if (light) put("cast", light)
  const info = { ...(p.strike ? { strike: true } : {}), ...(p.flash ? { flash: true } : {}), ...(p.spark ? { blockImpact: true } : {}), ...(p.evade ? { evade: true } : {}), ...(p.kneel ? { downed: true } : {}), ...(p.fallen ? { dead: true } : {}) }
  if (Object.keys(info).length) c.setData(info)
  if (p.flash) c.recolor(LIGHTER)
  if (sk[0] || sk[1]) c.shake(...sk)
}
// universal per-frame socket hook run on EVERY move (including stand, idle, walk, and all combat moves):
// guarantees `head_top`, `center`, `main`, and `off` sockets on every exported frame
const baseDraw = (B, headTopZ) => (c, j, p) => {
  const F = frameOf(j, B), o = j.screen(j.pelvis), sk = p.shake ? j.screen(j.pelvis.map((v, e) => v + j.hd.f[e] * p.shake)).map((v, e) => Math.round(v - o[e])) : [0, 0]
  const put = (n, q) => { if (q && !c.img.sockets?.[n]) c.setSocket(n, ...j.screen(q).map((v, e) => Math.round(v) + sk[e])) }
  const top = j.head.map((v, e) => v + (e === 2 ? headTopZ : 0))
  put("head_top", top)
  put("center", lerp(j.pelvis, j.chest, 0.55))
  put("main", fistOf(F, j.arms[1]))
  put("off", fistOf(F, j.arms[0]))
}

// ---------------------------------------------------------------- the catalog and the slots
// Every slot a spec names, in the order a figure is put together; the empty ones are named for the parts to come
// (ears, horns and a muzzle on a human skull: the wolf's head carries its own; gloves are a piece still to make in the
// arms' slot). The skin is a color.
const SLOTS = ["body", "skin", "head", "face", "ears", "horns", "muzzle", "hair", "beard", "headwear", "torso", "mail", "over", "legs", "feet", "shins", "arms", "hands", "belt", "apron", "shoulders", "cloak", "held", "off", "hip", "back", "tail", "mane"]
const WEAR = ["torso", "over", "legs", "feet", "arms", "belt", "apron", "cloak", "mail", "shoulders", "shins"]
for (const [k, P] of Object.entries(HEADS)) P.key = k
for (const T of Object.values(BEAST)) for (const [k, P] of Object.entries(T)) P.key = k
const PARTS = { ...PIECES, ...HAIRPARTS }
// whole outfits, each a set of pieces (a spec's `outfit`; a slot it also names wins)
const OUTFITS = {
  traveler: { torso: "tunic", legs: "trousers", feet: "boots", arms: "sleeves", belt: "belt", cloak: "travel" },
  stripes: { torso: "stripes", legs: "rolled", feet: "bare", arms: "rolledup" },
  vest: { torso: "shirt", over: "vest", legs: "canvas", feet: "boots", arms: "rolledup" },
  apron: { torso: "smock", legs: "canvas", feet: "boots", arms: "rolledup", apron: "apron" },
  coat: { torso: "shirt", over: "coat", legs: "breeches", feet: "highboots", arms: "sleeves" },
  dress: { torso: "chemise", over: "bodice", legs: "skirt", feet: "shoes" },
  bare: {},
  // the classes': generic fantasy outfits, each a set of the pieces above (any of its pieces mixes into another)
  knight: { torso: "gambeson", mail: "mail", over: "breastplate", shoulders: "pauldrons", arms: "vambraces", hands: "gauntlets", belt: "belt", apron: "tabard", legs: "trousers", feet: "boots", shins: "greaves" },
  manatarms: { torso: "gambeson", mail: "mail", legs: "trousers", feet: "boots", belt: "belt", hands: "gloves" },
  ranger: { torso: "shirt", over: "jerkin", arms: "bracers", legs: "breeches", feet: "highboots", belt: "belt", cloak: "travel" },
  rogue: { torso: "shirt", over: "studded", hands: "gloves", legs: "trousers", feet: "highboots", belt: "sash" },
  mage: { torso: "robe", legs: "trousers", feet: "shoes", belt: "sash" },
  cleric: { torso: "gambeson", mail: "mail", apron: "vestments", legs: "trousers", feet: "boots", belt: "belt" },
  monk: { torso: "habit", legs: "trousers", feet: "bare", belt: "sash" },
  barbarian: { over: "jerkin", shoulders: "furs", arms: "bracers", legs: "canvas", feet: "boots", belt: "belt" },
  noble: { torso: "shirt", over: "coat", legs: "breeches", feet: "highboots", belt: "sash" },
  peasant: { torso: "tunic", legs: "rolled", feet: "bare", arms: "rolledup", belt: "sash" },
}
const parts = {
  ...Object.fromEntries(Object.entries(BODIES).map(([k, b]) => [k, { slot: "body", is: b.is }])),
  ...HEADS, ...FACES, ...EARS, ...HORNS, ...PARTS, ...Object.fromEntries(Object.entries(BEAST).flatMap(([s, T]) => Object.entries(T).map(([k, t]) => [`${k}_${s}`, t]))),
  // (the flat cap and the bandana as headwear beside the crew's hairs that have them welded on)
  ...Object.fromEntries(Object.entries(HATS).map(([k, P]) => [PARTS[k] ? `${k}_headwear` : k, P])),
  ...THINGS,
  ...Object.fromEntries(Object.entries(OUTFITS).map(([k, o]) => [`${k}_outfit`, { slot: "outfit", is: `a whole outfit: ${Object.values(o).join(", ") || "the bare mannequin"}`, set: o }])),
}

// ---------------------------------------------------------------- a character from a spec
// spec: { body, digi, line, head, face, ears, horns, hair, beard, headwear, outfit, torso, over, legs, feet, arms, belt, apron, cloak, held, off, hip,
// back, tail, colors: { torso, trim, over, legs, feet, belt, apron, cloak, hat, band, helm, metal, wood, steel, fit, gear,
// face, pack, gem, fletch, horns, wings, visor, skin, hair, fur, scales, bones, chassis, eyes }, seed, moves, dirs }: each slot a part's name ("none"
// leaves it empty), a whole outfit the pieces it doesn't name; with `seed` what it doesn't say is drawn (kit.random's),
// else the defaults (his body, his head and hair, his outfit's pieces; his cloak and belt only by name). `digi: true`
// sculpts 3-segment digitigrade hind legs on any body; `line: "dark" | "ink"` picks internal part-seam lines (default
// "dark" for cleaner armor/garment readability, outer silhouette always ink).
const figures = new Map()
// Full 3D 8-frame walk cycle across all 8 headings: real forward/back leg stride even in front/back (S/N) views,
// alternating knee lift, natural trailing heel push-off, smooth opposite arm swing, shoulder counter-twist (head counter-locked forward),
// and subtle lateral weight shift over each planted stance leg.
const KIT_WALK = {
  frames: 8, ms: 110,
  pose: (i, h) => {
    const t = i / 8, ph = 2 * Math.PI * t, sn = Math.sin(ph), cs = Math.cos(ph)
    const a = Math.abs(Math.sin((h * Math.PI) / 180)), front = a < 0.1, prof = a > 0.9
    const S = front ? 3.8 : prof ? 4.4 : 3.9, U = front ? 3.4 : prof ? 2.6 : 2.3
    const down = (front ? [0, 0.85, 1.65, 0.85, 0, 0.85, 1.65, 0.85] : prof ? [0, 0.9, 1.8, 0.9, 0, 0.9, 1.8, 0.9] : [0, 0.7, 1.4, 0.7, 0, 0.7, 1.4, 0.7])[i]
    const fwd = (k) => { const u = (((t + (k ? 0.5 : 0) - 0.25) % 1) + 1) % 1; return u < 0.5 ? S * (1 - 4 * u) : -S * Math.cos(2 * Math.PI * (u - 0.5)) }
    const f = [fwd(0), fwd(1)], lift = [U * Math.max(0, cs), U * Math.max(0, -cs)]
    const feet = [[f[0], -TB.hips], [f[1], TB.hips]]
    const heel = [0, 1].map((k) => (lift[k] < 0.05 && f[k] < -0.5 ? (front ? 2.1 : prof ? 2.5 : 2.05) * Math.min(1, -f[k] / S) : 0))
    const point = [0, 1].map((k) => (lift[k] > 0.3 ? (f[k] < 0 ? 20 : -8) : null))
    const hands = [0, 1].map((k) => {
      const s = k ? sn : -sn, sd = k ? 1 : -1
      const fw = s > 0 ? (front ? 3.8 : 4.0) * s : 3.2 * s
      // pendulum shoulder arc: hands rise gently at both forward and back swing peaks (stays within upper+fore reach on every body)
      const up = s > 0 ? (front ? 2.2 : 1.7) * s : (front ? 1.1 : 0.9) * -s
      const side = front ? sd * (1 - 0.45 * s) : sd * (0.8 - 0.6 * a)
      return [fw, side, -6.3 + up]
    })
    const twist = -(front ? 11 : prof ? 7 : 9) * sn, tilt = (front ? 2.8 : 1.4) * cs
    return { feet, lift, heel, point, down, lean: front ? 3.5 : 4, twist, head: -twist, tilt,
      elbow: [-1, 0.5, -0.5],
      trail: front ? 0.55 : 1 + 0.3 * Math.abs(Math.sin(ph - 0.8)),
      sway: front ? Math.sin(ph) : Math.sin(ph - 0.8) * (1 - a), hands }
  },
}
// Energetic 8-frame sprint/run cycle across all 8 headings (inspired by 3D mocap run.json + classic RPG run sheets):
// strong forward lean, crouched impact absorption + toe push-off + airborne flight phase (air: true), high trailing heel kick,
// bent pumping runner's arms, pronounced shoulder counter-twist (head counter-locked forward), and strong cloak/hair trail.
const RUN_F = [2.2, -3.2, -5.2, -4.4, -3.0, 1.8, 5.0, 4.2]
const RUN_U = [0, 0, 2.6, 4.4, 4.6, 4.0, 2.8, 1.0]
const RUN_HEEL = [0, 2.2, 0, 0, 0, 0, 0, 0]
const RUN_PT = [null, null, 45, 48, 42, 18, -6, -12]
const RUN_DN = [2.5, 1.3, -0.8, 0.3, 2.5, 1.3, -0.8, 0.3]
const RUN_AIR = [false, false, true, true, false, false, true, true]
const KIT_RUN = {
  frames: 8, ms: 75,
  pose: (i, h) => {
    const j = (i + 4) % 8, a = Math.abs(Math.sin((h * Math.PI) / 180)), front = a < 0.1, prof = a > 0.9
    const sc = front ? 0.88 : prof ? 1.0 : 0.94
    const feet = [[RUN_F[i] * sc, -TB.hips], [RUN_F[j] * sc, TB.hips]]
    const lift = [RUN_U[i], RUN_U[j]], heel = [RUN_HEEL[i], RUN_HEEL[j]], point = [RUN_PT[i], RUN_PT[j]]
    const ph = (2 * Math.PI * (i + 1)) / 8, sn = Math.sin(ph), cs = Math.cos(ph)
    const hands = [0, 1].map((k) => {
      const s = k ? cs : -cs, sd = k ? 1 : -1
      const fw = s > 0 ? 4.0 * s : 3.6 * s
      const side = front ? sd * (1.2 - 0.55 * s) : sd * (0.9 - 0.5 * a)
      const up = -3.6 + (s > 0 ? 1.2 * s : 0.7 * -s)
      return [fw, side, up]
    })
    const twist = -(front ? 15 : prof ? 11 : 13) * cs, tilt = -(front ? 3.5 : 1.8) * sn
    return { feet, lift, heel, point, down: RUN_DN[i], air: RUN_AIR[i], lean: front ? 14 : 18, twist, head: -twist, tilt,
      elbow: [-1, 0.55, -0.35],
      trail: front ? 1.2 : 1.65 + 0.35 * Math.abs(sn),
      sway: front ? 1.15 * cs : 1.15 * cs * (1 - a), hands }
  },
}
const STAND = { stand: { frames: 1, ms: 250, pose: T.MOVES.idle.pose } }, MOVES = { stand: STAND.stand, ...T.MOVES, walk: KIT_WALK, run: KIT_RUN }
const EMIT_MATS = { [KEYS.gem]: { ramp: KEYS.gem, emit: 0.78 }, [GLOW]: { ramp: GLOW, emit: 0.72 }, [GLOW[0]]: { ramp: GLOW[0], emit: 0.58 }, [GLOW[1]]: { ramp: GLOW[1], emit: 0.82 }, [FLAME]: { ramp: FLAME, emit: 1 }, [KEYS.visor]: { ramp: KEYS.visor, emit: 0.85 }, [KEYS.visor[1]]: { ramp: KEYS.visor[1], emit: 0.82 }, [KEYS.visor[2]]: { ramp: KEYS.visor[2], emit: 0.96 } }
const PIECE_LAYER = { torso: 1, mail: 2, over: 2.5, legs: 1, feet: 2, shins: 2.5, belt: 3, apron: 3.5, shoulders: 3.6, cloak: 4, arms: 1, hands: 2 }
const PART_SLOTS = new Set(["head", "face", "ears", "horns", "hair", "beard", "headwear", ...WEAR, ...BEASTLY, ...THING_SLOTS])
let customPartSeq = 0
const inlineCache = new WeakMap()
const lookupPart = (slot, name) => (slot === "head" ? HEADS[name] : slot === "face" ? FACES[name] : slot === "ears" ? EARS[name] : slot === "horns" ? HORNS[name] : slot === "headwear" ? HATS[name] : BEAST[slot] ? BEAST[slot][name] ?? PARTS[name] : THING_SLOTS.includes(slot) ? THINGS[name] : PARTS[name])
const findUniquePart = (name) => {
  const hits = []
  if (HEADS[name]) hits.push(["head", HEADS[name]])
  if (FACES[name]) hits.push(["face", FACES[name]])
  if (EARS[name]) hits.push(["ears", EARS[name]])
  if (HORNS[name]) hits.push(["horns", HORNS[name]])
  if (HATS[name]) hits.push(["headwear", HATS[name]])
  if (PARTS[name]) hits.push([PARTS[name].slot, PARTS[name]])
  if (THINGS[name]) hits.push([THINGS[name].slot, THINGS[name]])
  for (const s of BEASTLY) if (BEAST[s][name] && !(s === "hands" && PARTS[name])) hits.push([s, BEAST[s][name]])
  return hits
}
const normalizePart = (slot, raw, forcedKey) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`kit: expected a part definition object for slot '${slot}'`)
  if (!PART_SLOTS.has(slot)) throw new Error(`kit: unknown part slot '${slot}' (${[...PART_SLOTS].join(", ")})`)
  const thing = THING_SLOTS.includes(slot)
  let basePart
  if (raw.base !== undefined) {
    if (typeof raw.base !== "string" || !raw.base) throw new Error(`kit: part 'base' must be an existing part key for slot '${slot}', got ${JSON.stringify(raw.base)}`)
    basePart = lookupPart(slot, raw.base)
    if (!basePart || (!thing && basePart.slot !== slot)) throw new Error(`kit: no base ${slot} '${raw.base}'`)
  }
  const { base: _b, _cid: _oldCid, ...rest } = raw
  const P = basePart ? { ...basePart, ...rest } : { ...rest }
  delete P._cid
  if (thing) {
    const slots = Array.isArray(P.slots) ? P.slots : [P.slot ?? slot]
    if (!slots.includes(slot)) throw new Error(`kit: the ${slot} slot doesn't take this part: it goes in the ${slots.join(" or the ")}`)
    P.slots = slots
    P.slot = slots[0]
    P.hands = P.hands ?? (slots.includes("held") || slots.includes("off") ? 1 : 0)
    P.fits = P.fits ?? { body: Object.keys(BODIES) }
    if (basePart && P.kind === undefined) P.kind = kindOf(basePart)
  } else {
    if (rest.slot !== undefined && rest.slot !== slot) throw new Error(`kit: part for slot '${slot}' declares slot '${rest.slot}'`)
    P.slot = slot
    if (WEAR.includes(slot) || slot === "hands") P.layer = P.layer ?? PIECE_LAYER[slot]
    else if (slot === "hair" || slot === "beard") {
      P.reach = P.reach ?? 7
      P.materials = P.materials ?? (P.hat ? { ...HAIR, hat: P.hat } : HAIR)
    } else if (slot === "headwear") {
      P.reach = P.reach ?? 8
      P.shade = P.shade ?? 0
      P.lets = P.lets ?? ["bun", "tail", "braid"]
      P.covers = P.covers ?? "the crown"
      if (P.fits === undefined && !P.all && !P.field) {
        const autoHeads = new Set()
        if (P.human) { autoHeads.add("human"); autoHeads.add("skull") }
        if (P.wolf) autoHeads.add("wolf")
        if (P.rabbit) autoHeads.add("rabbit")
        if (P.bear) { autoHeads.add("bear"); autoHeads.add("panda") }
        if (P.automaton) for (const [hk, hv] of Object.entries(HEADS)) if (hv.mech) autoHeads.add(hk)
        for (const hk of Object.keys(HEADS)) if (typeof P[hk] === "function") autoHeads.add(hk)
        if (autoHeads.size) P.fits = { head: [...autoHeads] }
      }
    } else if (slot === "face") {
      P.anchor = P.anchor ?? FA
      P.materials = P.materials ?? { skin: "zsSL", eyes: "Ee", brows: "JjhHY" }
    } else if (slot === "head") {
      P.reach = P.reach ?? 6.5
      P.face = P.face ?? T.FACE
      P.anchor = P.anchor ?? FACE_A
      P.materials = P.materials ?? { skin: "zsSL" }
    } else if (slot === "ears" || slot === "horns") {
      P.reach = P.reach ?? 8
    }
  }
  const seq = ++customPartSeq
  P.key = forcedKey ?? rest.key ?? basePart?.key ?? `_inline_${slot}_${seq}`
  P._cid = `${P.key}#${seq}`
  return P
}
const partOf = (slot, name) => {
  if (name === undefined || name === "none") return undefined
  if (typeof name === "object" && name !== null && !Array.isArray(name)) {
    let bySlot = inlineCache.get(name)
    if (bySlot?.has(slot)) return bySlot.get(slot)
    const P = normalizePart(slot, name)
    if (!bySlot) inlineCache.set(name, (bySlot = new Map()))
    bySlot.set(slot, P)
    return P
  }
  if (typeof name !== "string") throw new Error(`kit: ${slot} must be a part name, "none", or an inline part object, got ${JSON.stringify(name)}`)
  const thing = THING_SLOTS.includes(slot), P = lookupPart(slot, name)
  if (thing && P && !P.slots.includes(slot)) throw new Error(`kit: the ${slot} slot doesn't take the '${name}': it goes in the ${P.slots.join(" or the ")}${P.whySlot ? ` (${P.whySlot})` : ""}`)
  if (!P || (!thing && P.slot !== slot)) throw new Error(`kit: no ${slot} '${name}' (${(thing ? Object.values(THINGS).filter((q) => q.slots.includes(slot)) : Object.values(parts).filter((q) => q.slot === slot && q.key)).map((q) => q.key).join(", ") || "none yet"})`)
  return P
}
// kit.part(key, def): register or override a named custom/lab part cleanly without mutating internal tables
const registerPart = (key, def) => {
  if (typeof key !== "string" || !key) throw new Error(`kit.part(key, def): key must be a non-empty string, got ${JSON.stringify(key)}`)
  if (!def || typeof def !== "object" || Array.isArray(def)) throw new Error(`kit.part('${key}', def): def must be an object with slot (or slots / base)`)
  let slot = def.slot ?? def.slots?.[0]
  if (!slot && typeof def.base === "string") {
    const hits = findUniquePart(def.base)
    if (hits.length === 1) slot = hits[0][0]
    else if (hits.length > 1) throw new Error(`kit.part('${key}'): base '${def.base}' exists in multiple slots (${hits.map((h) => h[0]).join(", ")}); specify slot`)
    else throw new Error(`kit.part('${key}'): no base part '${def.base}'`)
  }
  if (!slot) {
    const hits = findUniquePart(key)
    if (hits.length === 1) slot = hits[0][0]
    else if (hits.length > 1) throw new Error(`kit.part('${key}'): '${key}' exists in multiple slots (${hits.map((h) => h[0]).join(", ")}); specify slot`)
    else throw new Error(`kit.part('${key}', def): specify slot (${[...PART_SLOTS].join(", ")}) or slots`)
  }
  const P = normalizePart(slot, def, key)
  if (slot === "head") { HEADS[key] = P; parts[key] = P }
  else if (slot === "face") { FACES[key] = P; parts[key] = P }
  else if (slot === "ears") { EARS[key] = P; parts[key] = P }
  else if (slot === "horns") { HORNS[key] = P; parts[key] = P }
  else if (slot === "headwear") { HATS[key] = P; parts[PARTS[key] ? `${key}_headwear` : key] = P }
  else if (slot === "hair" || slot === "beard") { HAIRPARTS[key] = P; PARTS[key] = P; parts[key] = P }
  else if (THING_SLOTS.includes(slot)) { THINGS[key] = P; parts[key] = P }
  else if (slot === "tail" || slot === "mane") { BEAST[slot][key] = P; parts[`${key}_${slot}`] = P }
  else if (slot === "hands") { PIECES[key] = P; PARTS[key] = P; parts[key] = P; if (key in BEAST.hands) BEAST.hands[key] = P }
  else { PIECES[key] = P; PARTS[key] = P; parts[key] = P }
  // also memoize P itself so passing the returned object inline reuses the exact same cache ID
  const bySlot = new Map()
  for (const s of THING_SLOTS.includes(slot) ? P.slots : [slot]) bySlot.set(s, P)
  inlineCache.set(P, bySlot)
  return P
}
const fillOf = (spec) => {
  const B = body(spec.body ?? "medium"), s = { ...(spec.seed !== undefined ? randomSpec(spec.seed) : {}), ...spec }
  // (no outfit named: bare on non-bipedal arachnid/centaur bodies, otherwise the traveler's pieces without cloak and belt)
  const head = s.head ?? B.head ?? "human", H = typeof head === "string" ? HEADS[head] : head, set = s.outfit === undefined ? (B.arachnid || B.centaur ? {} : { ...OUTFITS.traveler, cloak: undefined, belt: undefined }) : OUTFITS[s.outfit]
  if (!set) throw new Error(`kit: no outfit '${s.outfit}' (${Object.keys(OUTFITS).join(", ")})`)
  return { ...s, body: s.body ?? "medium", head, hair: s.hair ?? ((typeof head === "string" ? head : H?.key) === "human" ? "tousled" : "none"), ...(s.horns === undefined && H?.horns ? { horns: H.horns } : {}), ...Object.fromEntries(BEASTLY.map((k) => [k, s[k] ?? set[k] ?? B[k]])), ...Object.fromEntries(WEAR.map((k) => [k, s[k] ?? set[k]])) }
}
// what a spec wears, by slot (or the reason it can't)
const wearing = (s) => {
  if (s.muzzle !== undefined && s.muzzle !== "none") throw new Error("kit: the muzzle slot has no parts yet")
  const W = Object.fromEntries([...WEAR, ...BEASTLY, "face", "ears", "horns", "hair", "beard", "headwear", ...THING_SLOTS].map((k) => [k, partOf(k, s[k])]))
  return W
}
// default head color overrides (fur/scales/bones/chassis) merged under spec colors
const headDefaults = (H) => ({ ...(H.fur ? { fur: H.fur } : {}), ...(H.scales ? { scales: H.scales } : {}), ...(H.bones ? { bones: H.bones } : {}), ...(H.chassis ? { chassis: H.chassis } : {}) })
// compute a full color-swap map for a spec (keys -> hex, used internally by character())
const swapFor = (spec = {}, extraColors = {}) => {
  const s = fillOf(spec), H = partOf("head", s.head), W = wearing(s)
  if (W.hip && !W.belt) W.belt = PIECES.belt
  for (const k of BEASTLY) W[k] = partOf(k, s[k])
  const pieces = WEAR.map((k) => W[k]).filter(Boolean), hw = W.headwear, things = THING_SLOTS.filter((k) => W[k])
  const merged = { ...s.colors, ...extraColors }
  const colors = hw?.withCloak && W.cloak && merged.hat === undefined ? { ...merged, hat: merged.cloak ?? W.cloak.colors.cloak } : merged
  const swap = swapOf({ ...headDefaults(H), ...colors }, [...pieces, ...[W.hands, W.ears, W.horns, W.hair, W.beard, W.tail, W.mane].filter((q) => q?.colors), ...(hw ? [hw] : []), ...things.map((k) => W[k]).reverse()], W.hair?.hat)
  if (W.face?.grey) for (const k of "zsSL") swap[k] = greyed(swap[k])
  return swap
}
// public kit.swap(spec, overrides): maps the rendered character's colors (#hex -> #hex) for sheet() / kit.export() palette slots
const slotSwap = (spec = {}, extraColors = {}) => {
  const from = swapFor(spec), to = swapFor(spec, extraColors), out = {}
  for (const k of Object.keys(to)) if (from[k] && from[k] !== to[k]) out[from[k]] = to[k]
  return out
}
const character = (name, spec = {}) => {
  const s = fillOf(spec), B = body(s.body), H = partOf("head", s.head), W = wearing(s), why = check(W, H, B) ?? staffWhy(s, W)
  if (why) throw new Error(`kit.character '${name}': ${why}`)
  if (s.line !== undefined && s.line !== "dark" && s.line !== "ink") throw new Error(`kit.character '${name}': line must be "dark" or "ink", got ${JSON.stringify(s.line)}`)
  // (the family's moves, or the fighting ones by what the hands hold)
  for (const m of s.moves ?? []) { const no = !FRAMES[m] && !MOVES[m] ? `no move '${m}' (${[...Object.keys(MOVES).filter((k) => !FRAMES[k]), ...Object.keys(FRAMES)].join(", ")})` : FRAMES[m] && fightWhy(m, W); if (no) throw new Error(`kit.character '${name}': ${no}`) }
  const onHead = [W.ears, W.horns, W.hair, W.beard].filter(Boolean), moves = s.moves ? Object.fromEntries(s.moves.map((m) => [m, FRAMES[m] ? fightMove(m, W, s.staff === "two", !frontGrip(B, W)) : MOVES[m]])) : STAND, fights = s.moves?.some((m) => FRAMES[m])
  // (a thing on the hip brings its own belt where none is worn)
  if (W.hip && !W.belt) W.belt = PIECES.belt
  const pieces = WEAR.map((k) => W[k]).filter(Boolean), hw = W.headwear, things = THING_SLOTS.filter((k) => W[k])
  for (const k of BEASTLY) W[k] = partOf(k, s[k])
  const fc = W.face?.approved || W.face?.own ? undefined : W.face
  const digi = !!(s.digi || B.digi), bony = s.bony ?? (H.key === "skull"), mech = s.mech ?? H.mech ?? B.mech ?? false, line = s.line ?? "dark"
  const key = JSON.stringify([B.name, digi ? "digi" : "", bony ? "bony" : "", mech ? `mech:${mech}` : "", line, cacheId(H), onHead.map(cacheId), pieces.map(cacheId), BEASTLY.map((k) => cacheId(W[k])), Object.keys(moves), s.dirs, ...(hw ? [cacheId(hw)] : []), ...(things.length ? [things.map((k) => `${k}:${cacheId(W[k])}`)] : []), ...(fc ? [cacheId(fc)] : []), ...(s.staff ? [`staff:${s.staff}`] : [])])
  if (!figures.has(key)) {
    // (the cell: rig3d's, every part's box at every frame and heading; the head's reach the stand-in for the head stamped
    // by hand, so a bun, a braid, a muzzle, ears, horns or a hat's brim is inside it.)
    const safeNm = name.replace(/[^\w-]/g, "_"), baseFn = `_kf_${safeNm}`
    const fn = [...figures.values()].some((v) => v.rawFn === baseFn) ? `${baseFn}_${figures.size}` : baseFn
    const reach = Math.max(H.reach, ...onHead.map((P) => P.reach ?? 0), hw?.reach ?? 0), hd = headOf(H, onHead, hw, fc)
    const walks = (s.moves?.includes("walk") || s.moves?.includes("run") || fights) && W.hair?.hang
    const stillParts = walks ? onHead.map((P) => (P.hang ? { ...P, key: `${P.key}~still`, ...(P._cid ? { _cid: `${P._cid}~still` } : {}), field: P.still } : P)) : onHead
    const still = walks && headOf(H, stillParts, hw, fc)
    // dynamic combat expressions: only bake expression variants actually used by requested moves (and skipped on closed helms)
    const exprNeeded = new Set()
    if (!hw?.closed) for (const m of Object.keys(moves)) {
      const ex = FT[m]?.expr
      if (typeof ex === "string") exprNeeded.add(ex)
      else if (Array.isArray(ex)) for (const e of ex) if (e) exprNeeded.add(e)
    }
    const exprHeads = {}, exprStill = {}
    for (const ex of exprNeeded) {
      exprHeads[ex] = headOf(H, onHead, hw, fc, ex)
      if (walks) exprStill[ex] = headOf(H, stillParts, hw, fc, ex)
    }
    const pickHead = (walks || exprNeeded.size)
      ? (pose) => {
          const ex = pose.expr, mov = walks && pose.lag?.[0]
          if (ex && exprHeads[ex]) return mov ? exprStill[ex] : exprHeads[ex]
          return mov ? still : hd
        }
      : hd
    const over = [...(things.length ? [...THING_SLOTS, ...(W.back?.split ? ["wingL", "wingR"] : [])] : []), ...(walks ? ["hangtail", "hangtail-1", "hangtail1"] : [])]
    const headTopZ = Math.min(reach, Math.max(5.8, H.reach * 0.72, hw?.reach ? hw.reach * 0.75 : 0))
    figures.set(key, { rawFn: fn, fn: own(fn), R: rig3d(fn, { ...T.FIG, inner: line === "ink" ? "k" : "dark", mats: { ...T.FIG.mats, ...EMIT_MATS },
      w: undefined, h: undefined, pivot: undefined, body: { ...B.body, r: { ...rOf(B), head: reach } }, head: pickHead,
      parts: worn(B, W, digi, H.skin, bony, mech), draw: baseDraw(B, headTopZ), ...(over.length ? { over } : {}), ...(things.length || fights ? { mirror: false } : {}),
      moves: Object.fromEntries(Object.entries(moves).map(([m, M]) => {
        // (a fighting move: its own hands and holds, fitted to the body, its draw the smear, the light and the anchors)
        if (M.fight) { const F = lagMove(fitMove(M, B, modelOf(W, B, headVol(H, onHead, hw))), m, B); return [m, { frames: F.frames, ms: F.ms, pose: F.pose, draw: fightDraw(B, W, F), ...(s.dirs ? { dirs: s.dirs } : {}) }] }
        return [m, { ...(s.moves && m !== "stand" ? lagMove(fitMove(gripMove(M, W), B), m, B) : fitMove(gripMove(M, W), B)), ...(s.dirs ? { dirs: s.dirs } : {}) }]
      })) }) })
  }
  const { R, fn } = figures.get(key), pre = fn.length, swap = swapFor(s)
  const names = R.names.map((n) => { anim(name + n.slice(pre), { base: n, swap }); return name + n.slice(pre) })
  group(name, names)
  return { ...s, names, cell: { get w() { return R.w }, get h() { return R.h }, get pivot() { return R.pivot } } }
}

// ---------------------------------------------------------------- on the fly
// a spec drawn from a seed (hash()'s, the same every time): a body, its head, a hair that fits it (and a beard, one in
// three), a whole outfit (the classes' among them) or its pieces mixed (half of them; mail a time in five, a shoulders',
// a shins' or a hands' piece about one in seven), a cloak one in four, a color for each slot; drawn again
// (the next numbers of the same seed) until it fits, so it never makes what character() refuses
const randomSpec = (seed) => {
  let n = 0
  const r = () => hash(n++, 29, seed), pick = (list) => list[Math.floor(r() * list.length)]
  const cloth = Object.keys(RAMPS).filter((k) => RAMPS[k].length === 4), leather = ["brown", "black", "rust", "tweed"], metal = ["gold", "silver", "brass", "iron"]
  for (;;) {
    const b = pick(Object.keys(BODIES).filter((k) => !BODIES[k].arachnid && !BODIES[k].centaur)), head = BODIES[b].head ?? "human", of = (slot) => Object.values(PARTS).filter((P) => P.slot === slot && P !== HAIRPARTS.short && (!P.fits || P.fits.head.includes(head))).map((P) => P.key)
    const whole = r() < 0.4, set = OUTFITS[pick(Object.keys(OUTFITS).filter((k) => k !== "bare"))], maybe = (slot, k) => (r() < k ? pick(of(slot)) : "none")
    // (a face of the head's, the approved one a time in four; a beard a time in three, on a man's cut)
    const faces = Object.values(FACES).filter((P) => P.fits.head.includes(head)).map((P) => P.key), face = r() < 0.25 ? faces[0] : pick(faces)
    const s = { body: b, head, face, hair: of("hair").length ? pick(of("hair")) : "none", beard: head === "human" && !face.endsWith("_f") && r() < 0.33 ? pick(of("beard")) : "none",
      ...(whole ? set : { torso: pick(of("torso")), over: maybe("over", 0.5), legs: pick(of("legs")), feet: pick(of("feet")), arms: pick(of("arms")), belt: maybe("belt", 0.4), apron: maybe("apron", 0.2),
        mail: maybe("mail", 0.2), shoulders: maybe("shoulders", 0.15), shins: maybe("shins", 0.15), ...(r() < 0.15 ? { hands: pick(of("hands")) } : {}) }),
      cloak: r() < 0.25 ? "travel" : "none",
      colors: { torso: pick(["white", "linen", "tweed", ...cloth]), trim: pick(cloth), over: pick(cloth), legs: pick(cloth), feet: pick(leather), belt: pick(leather), apron: pick(leather), cloak: pick(cloth), hat: pick(cloth), metal: pick(metal),
        ...(head === "wolf" ? { fur: pick(Object.keys(FURS)) } : { skin: pick(["fair", "tan", "brown", "deep"]), hair: pick(Object.keys(HAIRS)) }), eyes: pick(Object.keys(EYES)) } }
    // (the armor's colors: one metal for the plate, a leather for bracers and gloves, a fur for a mantle)
    const m = pick(Object.keys(METALS)), lea = pick(leather)
    Object.assign(s.colors, { mail: pick(["iron", "steel"]), plate: m, shoulders: s.shoulders === "furs" ? pick(["fur", "greyfur", "whitefur"]) : m, arms: s.arms === "bracers" ? lea : m,
      hands: s.hands === "gloves" ? lea : m, shins: m, device: pick(["white", "mustard", ...cloth]) })
    const W = wearing(fillOf(s))
    if (check(W, HEADS[head])) continue
    // (headwear on two heads in five, of the pieces that fit the head and the hair: drawn last, so a seed's other parts
    // are what they were before there was headwear; short hair under it a time in three where the hair is the crew's
    // welded cap or bandana)
    if (r() < 0.4) {
      const hair = W.hair?.covers ? (r() < 0.34 ? HAIRPARTS.short : HAIRPARTS.tousled) : W.hair, fit = Object.values(HATS).filter((P) => !check({ ...W, hair, headwear: P }, HEADS[head]))
      if (fit.length) { const P = pick(fit); Object.assign(s, { hair: hair?.key ?? "none", headwear: P.key }); Object.assign(s.colors, { hat: P.material === "straw" ? "straw" : P.material === "leather" ? pick(leather) : s.colors.hat, helm: pick(Object.keys(METALS)), band: pick(cloth) }) }
    }
    // (what the hands hold and the back carries, a time in two, drawn after the rest for the same reason: a loadout, its
    // things dropped, the back's first, until it fits what is worn)
    if (r() < 0.5) {
      const L = { ...pick(LOADOUTS) }, W2 = wearing(fillOf(s))
      for (const k of ["back", "hip", "off", "held"]) { if (!check({ ...W2, ...Object.fromEntries(THING_SLOTS.map((q) => [q, L[q] && THINGS[L[q]]])) }, HEADS[head])) break; delete L[k] }
      Object.assign(s, L)
      Object.assign(s.colors, { wood: pick(Object.keys(WOODS)), steel: pick(["steel", "iron", "steel", "silver"]), fit: pick(Object.keys(FITS)), gear: pick(leather), face: pick(cloth), pack: pick(["canvas", "linen", "tweed", "olive", "brown"]), gem: pick(Object.keys(GEMS)) })
    }
    return s
  }
}
const random = (name, seed, o = {}) => character(name, { ...randomSpec(seed), ...o })

// ---------------------------------------------------------------- the blocks
// A body as flat blocks (rig3d's: the head yellow with its face red, the body orange, the right limbs light and the left
// dark), its stance the idle's first frame fitted to it: bk_<name>_stand_<dir>; a beast's muzzle, ears and tail drawn
// over them as rods in the figure's depth (the head's yellow, the face's red, the body's orange)
const blocks = (name, b) => {
  const B = body(b), BK = { head: "#f2cd3a", face: "#d8402e", body: "#e7763a" }
  const draw = (c, j) => {
    const rod = (a, z, k, w = 0.5) => { for (const o of [-w, 0, w]) for (const u of [-w, 0, w]) j.rod(a.map((v, e) => v + j.r[e] * o + (e === 2 ? u : 0)), z.map((v, e) => v + j.r[e] * o + (e === 2 ? u : 0)), k) }
    const at = (o, f, s, u) => [o[0] + j.hd.f[0] * f + j.hd.r[0] * s, o[1] + j.hd.f[1] * f + j.hd.r[1] * s, o[2] + u]
    if (B.head === "wolf") { rod(at(j.head, 1.5, 0, 0.2), at(j.head, 6.6, 0, -0.7), BK.face, 1.2); for (const s of [-2.6, 2.6]) rod(at(j.head, -1.8, s, 3.4), at(j.head, -2.6, s * 1.5, 7.4), BK.head, 0.8) }
    if (B.tail) { const back = (o, d, u) => [o[0] - j.f[0] * d, o[1] - j.f[1] * d, o[2] + u], a = back(j.pelvis, 2.6, 0.4), m = back(a, 2.4, -2); rod(a, m, BK.body, 1); rod(m, back(m, 1.6, -4.4), BK.body, 1) }
  }
  // (the cell rig3d's, but for the wolf's rods past the head's ball)
  rig3d(`_kb_${name}`, { body: B.body, ...(B.head === "wolf" ? { w: 30, h: 42, pivot: [15, 40] } : {}), blocks: `bk_${name}`, moves: { stand: { ...fitMove(STAND.stand, B), draw } } })
}

// a head alone in its colors, its views as a character's: <name>_<dir> in the 8 directions (its head, hair, beard,
// headwear and colors from a spec)
const head = (name, spec = {}) => {
  const s = fillOf(spec), H = partOf("head", s.head), W = wearing(s), why = check(W, H)
  if (why) throw new Error(`kit.head '${name}': ${why}`)
  const h = headOf(H, [W.ears, W.horns, W.hair, W.beard].filter(Boolean), W.headwear, W.face), swap = swapOf({ ...headDefaults(H), ...s.colors }, [...[W.ears, W.horns, W.hair, W.beard].filter((q) => q?.colors), ...(W.headwear ? [W.headwear] : [])], W.hair?.hat)
  if (W.face?.grey) for (const k of "zsSL") swap[k] = greyed(swap[k])
  for (const d of ["n", "ne", "e", "se", "s", "sw", "w", "nw"]) sprite(`${name}_${d}`, { base: `${h}_${d}`, swap })
  return name
}
// a thing alone, held or carried where a body (the medium one unless `body`) holds or carries it, the body not drawn:
// <name>_stand_<dir> (in `slot`, its first unless said; its colors `colors`; optional `aim`, `hold`, `hand` overrides)
let thingsMade = 0
const thing = (name, key, o = {}) => {
  const B = body(o.body ?? "medium"), raw = typeof key === "string" ? THINGS[key] : key, s = o.slot ?? raw?.slot ?? raw?.slots?.[0] ?? "held", P = partOf(s, key), W = { [s]: P }
  const idx = s === "off" ? 0 : 1
  const holdOv = o.hold || o.aim ? { ...(o.hold ?? {}), ...(o.aim ? { aim: o.aim } : {}) } : undefined
  const baseMove = fitMove(gripMove(STAND.stand, W), B)
  const standMove = holdOv || o.hand ? {
    ...baseMove,
    pose: (i, h) => {
      const p = baseMove.pose(i, h)
      const hands = o.hand ? p.hands.map((q, k) => (k === idx ? o.hand : q)) : p.hands
      const hold = holdOv ? [idx === 0 ? holdOv : p.hold?.[0], idx === 1 ? holdOv : p.hold?.[1]] : p.hold
      return { ...p, hands, ...(hold ? { hold } : {}) }
    },
  } : baseMove
  // (a material named, so the ramps its paints name are taken as they come: with none, surface() gives a name found as
  // the field is traced the palette's first ramp)
  const fn = `_kt${thingsMade++}`, R = rig3d(fn, { ...T.FIG, w: undefined, h: undefined, pivot: undefined, body: { ...B.body, r: rOf(B) }, mirror: false, mats: { [WOOD]: WOOD, ...EMIT_MATS },
    parts: (j, p) => { const F = frameOf(j, B), out = carried(F, W, B, bare(F), p); return Object.fromEntries(Object.entries(out).filter(([k]) => !k.startsWith("strap"))) },
    moves: { stand: { ...standMove, ...(o.dirs ? { dirs: o.dirs } : {}) } } })
  const pre = own(fn).length, swap = swapOf(o.colors, [P])
  for (const n of R.names) anim(name + n.slice(pre), { base: n, swap })
  return name
}
// ---------------------------------------------------------------- generic character sheet exporter
// kit.export(name, spec, opts?): engine-agnostic character packager supporting atlas, per-dir, or strips layouts,
// direction & move presets, alias renaming, uniform cell + bottom pivot alignment, hash/array/grid manifests,
// upscale, palette slots, and structured metadata (moves, timings, loops, walk pace, sockets).
const DIR_PRESETS = { "4": ["sw", "se", "nw", "ne"], "4card": ["s", "e", "n", "w"], "8": ["s", "sw", "w", "nw", "n", "ne", "e", "se"] }
const LOOP_MOVES = new Set(["stand", "idle", "walk", "run", "ready", "conjure", "weak", "downed"])
const exportChar = (name, spec = {}, opts = {}) => {
  const allowed = ["layout", "dirs", "moves", "aliases", "cell", "pivot", "pad", "extrude", "format", "scale", "slots", "keepAnims", "meta"]
  for (const k of Object.keys(opts)) if (!allowed.includes(k)) throw new Error(`kit.export '${name}': unknown option '${k}' (allowed: ${allowed.join(", ")})`)
  const layout = opts.layout ?? "atlas"
  if (!["atlas", "per-dir", "strips"].includes(layout)) throw new Error(`kit.export '${name}': layout must be "atlas", "per-dir" or "strips", got ${JSON.stringify(layout)}`)
  const dirsSpec = opts.dirs ?? spec.dirs ?? "4"
  const dirs = typeof dirsSpec === "string" ? (DIR_PRESETS[dirsSpec] ?? (() => { throw new Error(`kit.export '${name}': unknown dirs preset '${dirsSpec}' (use "4", "4card", "8" or an array of directions)`) })()) : dirsSpec
  const sFilled = fillOf(spec), W = wearing(sFilled)
  const compatFight = (list) => list.filter((m) => !fightWhy(m, W))
  const movesSpec = opts.moves ?? spec.moves ?? "basic"
  const moves = Array.isArray(movesSpec) ? movesSpec
    : movesSpec === "basic" ? ["idle", "walk"]
    : movesSpec === "combat" ? ["idle", "walk", ...compatFight(["ready", "slash", "thrust", "shoot", "punch", "kick", "conjure", "cast", "block", "dodge", "hurt", "weak", "downed", "dead"])]
    : movesSpec === "unarmed" ? ["idle", "walk", ...compatFight(["ready", "jab", "punch", "hook", "uppercut", "onetwo", "lowkick", "frontkick", "highkick", "roundhouse", "elbow", "knee", "headbutt", "dodge", "hurt", "downed", "dead"])]
    : movesSpec === "all" ? ["stand", "idle", "walk", "run", ...compatFight(Object.keys(FRAMES))]
    : (() => { throw new Error(`kit.export '${name}': moves must be "basic", "combat", "unarmed", "all" or a move list, got ${JSON.stringify(movesSpec)}`) })()
  const animPrefix = opts.keepAnims ? name : `_${name}`
  const built = character(animPrefix, { ...spec, dirs, moves })
  const mAlias = opts.aliases?.moves ?? {}, dAlias = opts.aliases?.dirs ?? {}, sAlias = opts.aliases?.sockets ?? {}
  const moveLabel = (m) => mAlias[m] ?? m, dirLabel = (d) => dAlias[d] ?? d
  const moveInfo = Object.fromEntries(moves.map((m) => {
    const label = moveLabel(m), F = FT[m]
    const ms = F ? (F.heavy && kindOf(W.held) !== "blade" ? F.heavy : F.ms) : m === "stand" ? [250] : Array(MOVES[m].frames).fill(MOVES[m].ms)
    return [label, {
      ...(label !== m ? { source: m } : {}),
      frames: ms.length,
      ms,
      loop: LOOP_MOVES.has(m),
      ...(F?.strike !== undefined ? (Array.isArray(F.strike) ? { strikeFrame: F.strike[0], strikeFrames: F.strike } : { strikeFrame: F.strike }) : {}),
      ...(m === "walk" || m === "run" ? { pace: Object.fromEntries(dirs.map((d) => [dirLabel(d), +(pace(sFilled, d) * (m === "run" ? 1.55 : 1)).toFixed(3)])) } : {}),
    }]
  }))
  const baseSockets = ["head_top", "center", "main", "off", ...(moves.some((m) => FRAMES[m]) ? ["tip", "hit", "shield", "cast"] : [])].map((k) => sAlias[k] ?? k)
  const commonOpts = {
    cell: opts.cell ?? "auto",
    pivot: opts.pivot ?? "bottom",
    ...(opts.pad !== undefined ? { pad: opts.pad } : {}),
    ...(opts.extrude !== undefined ? { extrude: opts.extrude } : {}),
    ...(opts.format !== undefined ? { format: opts.format } : {}),
    ...(opts.scale !== undefined ? { scale: opts.scale } : {}),
    ...(opts.slots !== undefined ? { slots: opts.slots } : {}),
    ...(Object.keys(sAlias).length ? { sockets: sAlias } : {}),
  }
  const sheets = []
  if (layout === "atlas") {
    const entries = [], names = {}
    for (const d of dirs) for (const m of moves) {
      const src = `${animPrefix}_${m}_${d}`
      entries.push(src)
      names[src] = `${moveLabel(m)}_${dirLabel(d)}`
    }
    sheet(name, entries, { ...commonOpts, rows: "tag", names, meta: { character: name, layout, dirs: dirs.map(dirLabel), moves: moveInfo, sockets: baseSockets, ...(opts.meta ?? {}) } })
    sheets.push(name)
  } else if (layout === "per-dir") {
    for (const d of dirs) {
      const dl = dirLabel(d), sName = `${name}_${dl}`, entries = [], names = {}
      for (const m of moves) {
        const src = `${animPrefix}_${m}_${d}`
        entries.push(src)
        names[src] = moveLabel(m)
      }
      sheet(sName, entries, { ...commonOpts, rows: "tag", names, meta: { character: name, layout, dir: dl, moves: moveInfo, sockets: baseSockets, ...(opts.meta ?? {}) } })
      sheets.push(sName)
    }
  } else {
    for (const d of dirs) for (const m of moves) {
      const dl = dirLabel(d), ml = moveLabel(m), sName = `${name}_${ml}_${dl}`, src = `${animPrefix}_${m}_${d}`
      const nFrames = moveInfo[ml].frames
      sheet(sName, [src], { ...commonOpts, cols: nFrames, names: { [src]: ml }, meta: { character: name, layout, dir: dl, move: ml, ...moveInfo[ml], sockets: baseSockets, ...(opts.meta ?? {}) } })
      sheets.push(sName)
    }
  }
  return { name, sheets, dirs: dirs.map(dirLabel), moves: moves.map(moveLabel), cell: built.cell, spec: built }
}
// ---------------------------------------------------------------- pose stress-test (Wave 25)
// kit.stressTest(name, spec, opts?): builds any character/part spec across 6 extreme poses
// (idle, walk, highkick, uppercut, dodge, downed — or custom poses) into a single labelled contact-sheet
// sprite `<name>` and returns a structured compatibility/fit report.
const stressTest = (name, spec = {}, opts = {}) => {
  const allowed = ["poses", "heading", "dirs", "body", "pad"]
  for (const k of Object.keys(opts)) if (!allowed.includes(k)) throw new Error(`kit.stressTest '${name}': unknown option '${k}' (allowed: ${allowed.join(", ")})`)
  const heading = opts.heading ?? (Array.isArray(opts.dirs) ? opts.dirs[0] : "sw")
  const pad = opts.pad ?? 4
  const fullSpec = { ...(opts.body ? { body: opts.body } : {}), ...spec }
  const sFilled = fillOf(fullSpec), W = wearing(sFilled), B = body(sFilled.body)
  const compat = (list) => list.filter((m) => !FRAMES[m] || !fightWhy(m, W))
  const defaultPoses = ["idle", "walk", ...compat(["highkick", "uppercut", "dodge", "downed"])]
  const poses = (opts.poses ?? defaultPoses).slice(0, 8)
  const pre = `_${name}_st`
  const built = character(pre, { ...fullSpec, dirs: [heading], moves: poses })
  const cw = built.cell.w, ch = built.cell.h, pv = built.cell.pivot
  const totalW = poses.length * (cw + pad) - pad
  const totalH = ch + 9
  const pickFrame = (m) => {
    const F = FT[m]
    if (F?.strike !== undefined) return Array.isArray(F.strike) ? F.strike[0] : F.strike
    if (m === "walk") return 2
    if (m === "dodge") return Math.min(1, Math.max(0, (FRAMES[m] ?? 2) - 1))
    if (m === "downed") return Math.max(0, (FRAMES[m] ?? 2) - 1)
    return 0
  }
  sprite(name, { w: totalW, h: totalH }, (c) => {
    for (let i = 0; i < poses.length; i++) {
      const m = poses[i], aName = `${pre}_${m}_${heading}`, fi = pickFrame(m)
      const x0 = i * (cw + pad)
      c.stamp(aName, x0 + pv[0], pv[1], { frame: fi })
      c.rect(x0, ch, cw, 9, "#1b1b22")
      c.text(x0 + 2, ch + 2, m.slice(0, 9), "#e8eaf0")
    }
  })
  const issue = check(W, partOf("head", sFilled.head), B) ?? staffWhy(sFilled, W) ?? poses.map((m) => FRAMES[m] && fightWhy(m, W)).find(Boolean) ?? null
  return { name, poses, heading, cell: [cw, ch], issue, ok: issue === null }
}
// (a character's walk's pace by the compass, px a frame: moved that fast, its planted foot stays put; by its body)
const pace = (spec, dir) => paceOf(body(typeof spec === "string" ? spec : spec?.body ?? "medium"), dir)
Object.assign(kit, { character, random, randomSpec, head, thing, part: registerPart, pace, swap: slotSwap, export: exportChar, stressTest,
  check: (spec) => { const s = fillOf(spec), B = body(s.body), W = wearing(s); return check(W, partOf("head", s.head), B) ?? staffWhy(s, W) ?? (s.moves ?? []).map((m) => FRAMES[m] && fightWhy(m, W)).find(Boolean) },
  body, blocks, parts, SLOTS, OUTFITS, KEYS, RAMPS, SKINS, HAIRS, FURS, SCALES, BONES, CHASSIS, HORN_RAMPS, WING_RAMPS, HEADS, FACES, EARS, HORNS, EYES, HATS, METALS, BEAST, THINGS, GRIPS, WOODS, GEMS,
  fit: { drape: fitDrape, move: fitMove, fight: fitFight },
  FIGHT: Object.fromEntries(Object.keys(FRAMES).map((m) => [m, { frames: FRAMES[m], ms: MS[m], ...(FT[m].heavy ? { heavy: FT[m].heavy } : {}) }])), BODIES,
  _internal: { fillOf, wearing, check, staffWhy, partOf, body, rOf, worn, headOf, swapFor, swapOf, frameOf, fitMove, lagMove, gripMove, fightMove, fightWhy, modelOf, headVol, fightDraw, baseDraw, EMIT_MATS, T, TB, THING_SLOTS, BEASTLY, WEAR, FT, FRAMES, MS, MOVES, STAND, kindOf, LIGHTER, PIECES, HEADS, DIR_PRESETS, LOOP_MOVES } })

// ---------------------------------------------------------------- the library's entries
// each body as flat blocks (bk_<body>_stand_<dir>), and as the bare mannequin (mannequin_<body>_stand_<dir>): drafts
for (const b of Object.keys(BODIES)) {
  blocks(b, b)
  character(`mannequin_${b}`, { body: b, outfit: "bare", hair: "none" })
  card(`mannequin_${b}`, { is: `the kit's mannequin, ${BODIES[b].is}, bare (a draft)`, cells: { "hd2d/24ppm": "✎" },
    vary: { part: "kit.character(name, spec): a body, digi, line, head, face, ears, horns, hair, beard, headwear, torso, over, legs, feet, arms, belt, apron, cloak, held, off, hip, back, colors by slot (kit.parts); kit.random(name, seed); kit.export(name, spec, opts); kit.swap(spec, colors); its blocks bk_" + b + "_stand_<dir>" } })
}
}
