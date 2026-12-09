// Character kit features: modular fantasy race parts, digitigrade legs, status/evade moves,
// universal sockets, emission maps, kit.swap(), and generic engine-agnostic kit.export().
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { loadProject } from "../src/node/load.ts";
import { writeOutputs } from "../src/node/output.ts";
import { kept } from "../src/core/surface.ts";
import { jointsOf, poseFlaws } from "../src/core/rig3d.ts";
import type { Project } from "../src/core/project.ts";
import { root, whenChanged } from "./passed.ts";

const test = whenChanged("test/kit.test.ts", [
  "lib/characters/kit.px.js",
  "lib/characters/mounts.px.js",
  "lib/characters/crew.px.js",
  "lib/characters/traveler.px.js",
  "lib/characters/dress.px.js",
  "lib/profiles/hd2d.px.js",
]);

const KIT = join(root, "lib", "characters", "kit.px.js").split(sep).join("/");
const MOUNTS = join(root, "lib", "characters", "mounts.px.js").split(sep).join("/");
const INC = `include("${KIT}", { as: "kit", palette: true })\n`;
const loadArt = (src: string, name: string): Project => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-kit-src-")), file = join(dir, name);
  try { writeFileSync(file, src); return loadProject(file); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const built = (p: Project, only: string[], f: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), "pxl-kit-"));
  try { writeOutputs(p, dir, { only, preview: false }); f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const json = (dir: string, n: string) => JSON.parse(readFileSync(join(dir, n + ".json"), "utf8"));
const hasEmit = (e: Uint8Array | undefined) => !!e && e.some((v) => v > 0);

test("kit race parts, rules, digitigrade legs, interior line mode, and visor/gem emission", () => {
  const p = loadArt(INC + `
    const errCrown = kit.check({ ears: "cat", headwear: "helmet" })
    const okCrown = kit.check({ ears: "cat", headwear: "circlet" })
    const errHorns = kit.check({ horns: "bull", headwear: "greathelm" })
    const okHorns = kit.check({ horns: "bull", headwear: "bandana" })
    const okSkullHood = kit.check({ head: "skull", headwear: "hooddown" })
    const okSkullHelm = kit.check({ head: "skull", headwear: "helmet" })
    const okJackalope = kit.check({ head: "rabbit", horns: "antlers", tail: "rabbit", digi: true })
    const okReptileFurs = kit.check({ head: "reptile", shoulders: "furs" })
    const okMinotaur = kit.check({ body: "large", head: "bull", digi: true, mane: "bull", tail: "bull", torso: "harness", legs: "breeches", feet: "hooves", belt: "belt" })
    const okWerewolf = kit.check({ body: "large", head: "werewolf", digi: true, tail: "wolf", mane: "wolf", hands: "wolf", torso: "harness", legs: "rolled", feet: "paws", belt: "belt" })
    const okBear = kit.check({ body: "large", head: "bear", mane: "bear", tail: "bear", hands: "bear", torso: "tunic", legs: "rolled", feet: "paws", belt: "belt" })
    const okBearStraw = kit.check({ body: "large", head: "bear", headwear: "straw", torso: "habit", feet: "paws" })
    const okBearHood = kit.check({ body: "large", head: "bear", headwear: "hood", torso: "robe", feet: "paws" })
    const okBearFurs = kit.check({ body: "large", head: "bear", shoulders: "furs", torso: "tunic", legs: "breeches", feet: "boots" })
    const errBearFursMane = kit.check({ body: "large", head: "bear", mane: "bear", shoulders: "furs" })
    const errBearGreathelm = kit.check({ body: "large", head: "bear", headwear: "greathelm" })
    const okPanda = kit.check({ body: "large", head: "panda", mane: "bear", tail: "bear", hands: "bear", headwear: "circlet", outfit: "mage", feet: "paws" })
    const errHoofGreaves = kit.check({ feet: "hooves", shins: "greaves" })
    const errPawGreaves = kit.check({ feet: "paws", shins: "greaves" })
    const okAutoCables = kit.check({ head: "automaton", hair: "cables", headwear: "circlet" })
    const okAutoDome = kit.check({ body: "large", head: "auto_dome", outfit: "bare", back: "boiler" })
    const okAutoBeak = kit.check({ body: "tall", head: "auto_beak", hair: "cables", digi: true, back: "halo" })
    const okAutoAvian = kit.check({ body: "tall", head: "auto_avian", hair: "cables", digi: true, headwear: "circlet", torso: "surcoat", back: "halo" })
    const okAutoVisor = kit.check({ head: "automaton", face: "auto_visor", headwear: "helmet", colors: { chassis: "patina", visor: "verdant" } })
    const okAutoHood = kit.check({ head: "automaton", headwear: "hood", torso: "smock", apron: "apron", back: "boiler" })
    const okAutoMask = kit.check({ body: "tall", head: "auto_mask", face: "auto_serene", headwear: "reliquary", back: "halo" })
    const okAutoTriface = kit.check({ body: "arachnid", head: "auto_triface", headwear: "reliquary", torso: "surcoat", held: "scales", off: "quill" })
    const okAutoCook = kit.check({ body: "stout", head: "auto_boiler", headwear: "toque", torso: "oven", cloak: "neckerchief", back: "smokestack", held: "ladle", off: "pot" })
    const okAutoCarto = kit.check({ body: "tall", head: "automaton", hair: "cables", headwear: "hooddown", torso: "scholar", over: "baldric", belt: "belt", hip: "pouch", back: "scrollcase", held: "map" })
    const okAutoVeteran = kit.check({ body: "tall", head: "auto_veteran", hair: "shortcables", torso: "cuirass", shoulders: "spiked", cloak: "mantle", belt: "tasset", apron: "loincloth", off: "broadsword" })
    const okAutoPostmyth = kit.check({ body: "large", head: "auto_dome", shoulders: "overgrown", apron: "loincloth", cloak: "scarf", back: "exhaust" })
    const okAutoGardener = kit.check({ body: "centaur", head: "auto_botanical", headwear: "veil", apron: "caparison", back: "cistern", off: "wateringcan" })
    const okAutoPriestess = kit.check({ body: "slender", digi: true, head: "auto_avian", hair: "vinetresses", headwear: "wreath", torso: "sanctuary", belt: "censerbelt", back: "halo", held: "lily", moves: ["walk", "cast", "conjure"] })
    const okAutoAvianPointed = kit.check({ body: "slender", digi: true, head: "auto_avian", hair: "vinetresses", headwear: "pointed", outfit: "mage", held: "magestaff" })
    const okAutoAvianKettle = kit.check({ body: "slender", digi: true, head: "auto_avian", hair: "vinetresses", headwear: "kettle", outfit: "manatarms", held: "spear", off: "roundshield" })
    const okAutoAntennaeHood = kit.check({ body: "tall", head: "auto_beak", horns: "antennae", headwear: "hood" })
    const errAutoHumanHair = kit.check({ head: "automaton", hair: "loose" })
    const errAutoHaloHooddown = kit.check({ head: "auto_beak", headwear: "hooddown", back: "halo" })
    const errAutoBoilerHooddown = kit.check({ head: "auto_dome", headwear: "hooddown", back: "boiler" })
    const errArachnidTrousers = kit.check({ body: "arachnid", legs: "trousers" })
    const errArachnidBoots = kit.check({ body: "arachnid", feet: "boots" })
    const errCentaurTrousers = kit.check({ body: "centaur", legs: "trousers" })
    const errCentaurBoots = kit.check({ body: "centaur", feet: "boots" })
    const noMountFlag = kit.BODIES.arachnid.noMount === true && kit.BODIES.centaur.noMount === true
    if (!errCrown || okCrown || !errHorns || okHorns || okSkullHood || okSkullHelm || okJackalope || okReptileFurs || okMinotaur || okWerewolf || okBear || okBearStraw || okBearHood || okBearFurs || !errBearFursMane || !errBearGreathelm || okPanda || !errHoofGreaves || !errPawGreaves || okAutoCables || okAutoDome || okAutoBeak || okAutoAvian || okAutoVisor || okAutoHood || okAutoMask || okAutoTriface || okAutoCook || okAutoCarto || okAutoVeteran || okAutoPostmyth || okAutoGardener || okAutoPriestess || okAutoAvianPointed || okAutoAvianKettle || okAutoAntennaeHood || !errAutoHumanHair || !errAutoHaloHooddown || !errAutoBoilerHooddown || !errArachnidTrousers || !errArachnidBoots || !errCentaurTrousers || !errCentaurBoots || !noMountFlag) {
      throw new Error("rule check mismatch: " + JSON.stringify({ errCrown, okCrown, errHorns, okHorns, okSkullHood, okSkullHelm, okJackalope, okReptileFurs, okMinotaur, okWerewolf, okBear, okBearStraw, okBearHood, okBearFurs, errBearFursMane, errBearGreathelm, okPanda, errHoofGreaves, errPawGreaves, okAutoCables, okAutoDome, okAutoBeak, okAutoAvian, okAutoVisor, okAutoHood, okAutoMask, okAutoTriface, okAutoCook, okAutoCarto, okAutoVeteran, okAutoPostmyth, okAutoGardener, okAutoPriestess, okAutoAvianPointed, okAutoAvianKettle, okAutoAntennaeHood, errAutoHumanHair, errAutoHaloHooddown, errAutoBoilerHooddown, errArachnidTrousers, errArachnidBoots, errCentaurTrousers, errCentaurBoots, noMountFlag }))
    }
    kit.character("elf", { ears: "pointed", hair: "loose", outfit: "ranger", dirs: ["sw"] })
    kit.character("catkin", { ears: "cat", tail: "cat", digi: true, outfit: "rogue", colors: { hair: "ginger", skin: "fair" }, dirs: ["sw"] })
    kit.character("harekin", { ears: "rabbit", tail: "rabbit", digi: true, hair: "bob", torso: "tunic", legs: "breeches", feet: "boots", colors: { hair: "white", torso: "teal" }, dirs: ["sw"] })
    kit.character("goblin", { body: "short", ears: "goblin", hair: "spiky", torso: "smock", legs: "rolled", feet: "bare", colors: { skin: "olive", hair: "dark" }, dirs: ["sw"] })
    kit.character("tiefling", { ears: "pointed", horns: "curved", back: "batwings", tail: "devil", outfit: "mage", colors: { skin: "crimson", horns: "gold", wings: "violet" }, dirs: ["sw"] })
    kit.character("jackalope", { head: "rabbit", horns: "antlers", tail: "rabbit", digi: true, outfit: "ranger", colors: { fur: "cream", horns: "bone" }, dirs: ["sw"] })
    kit.character("lizard", { head: "reptile", digi: true, tail: "reptile", outfit: "barbarian", colors: { scales: "emerald" }, dirs: ["sw"] })
    kit.character("frog_cleric", { body: "short", head: "frog", outfit: "cleric", off: "roundshield", colors: { scales: "frog" }, dirs: ["sw"] })
    kit.character("minotaur", { body: "large", head: "bull", digi: true, mane: "bull", tail: "bull", torso: "harness", legs: "breeches", feet: "hooves", belt: "belt", held: "axe", colors: { fur: "brown", horns: "ivory", torso: "black", feet: "black" }, dirs: ["sw"] })
    kit.character("werewolf", { body: "large", head: "werewolf", digi: true, tail: "wolf", mane: "wolf", hands: "wolf", outfit: "bare", torso: "harness", legs: "rolled", feet: "paws", belt: "belt", held: "axe", colors: { fur: "grey", torso: "black", feet: "black" }, dirs: ["sw"] })
    kit.character("bearkin", { body: "large", head: "bear", face: "bearscar", mane: "bear", tail: "bear", hands: "bear", torso: "tunic", legs: "rolled", feet: "paws", belt: "belt", colors: { fur: "grizzly", torso: "olive", feet: "black" }, dirs: ["sw"] })
    kit.character("polar_bear", { body: "large", head: "bear", tail: "bear", shoulders: "furs", torso: "tunic", legs: "breeches", feet: "boots", colors: { fur: "polar", shoulders: "whitefur", torso: "navy" }, dirs: ["sw"] })
    kit.character("apiary_bear", { body: "large", head: "bear", mane: "bear", headwear: "straw", torso: "habit", feet: "paws", colors: { fur: "black", hat: "straw", torso: "olive" }, dirs: ["sw"] })
    kit.character("cultist_bear", { body: "large", head: "bear", headwear: "hood", torso: "robe", feet: "paws", colors: { fur: "grizzly", hat: "canvas" }, dirs: ["sw"] })
    kit.character("panda_bear", { body: "large", head: "panda", mane: "bear", tail: "bear", hands: "bear", outfit: "mage", feet: "paws", dirs: ["sw"] })
    kit.character("wolf_helm", { body: "beast", digi: true, headwear: "helmet", outfit: "manatarms", feet: "paws", dirs: ["sw"] })
    kit.character("satyr", { horns: "ram", digi: true, torso: "harness", legs: "rolled", feet: "hooves", belt: "belt", dirs: ["sw"] })
    kit.character("skel_pure", { head: "skull", outfit: "bare", held: "sword", off: "roundshield", dirs: ["sw"] })
    kit.character("skel_helm", { head: "skull", face: "skullglow", headwear: "helmet", outfit: "bare", torso: "harness", over: "breastplate2", shoulders: "pauldrons2", belt: "belt", feet: "boots", colors: { eyes: "amber" }, dirs: ["sw"] })
    kit.character("bot", { head: "automaton", outfit: "knight", colors: { chassis: "gilt", visor: "ember" }, dirs: ["sw"] })
    kit.character("bot_dome", { body: "large", head: "auto_dome", outfit: "bare", back: "boiler", colors: { chassis: "porcelain", visor: "ember" }, dirs: ["s", "sw"] })
    kit.character("bot_beak", { body: "tall", head: "auto_beak", hair: "cables", digi: true, headwear: "circlet", outfit: "bare", torso: "robe", back: "halo", colors: { chassis: "gilt", visor: "ember", torso: "olive", band: "green" }, dirs: ["sw"] })
    kit.character("bot_visor", { head: "automaton", face: "auto_visor", headwear: "helmet", outfit: "knight", colors: { chassis: "patina", visor: "verdant" }, dirs: ["sw"] })
    kit.character("bot_hood", { head: "automaton", headwear: "hood", outfit: "bare", torso: "smock", apron: "apron", colors: { chassis: "porcelain", visor: "azure", hat: "linen", apron: "olive" }, dirs: ["sw"] })
    kit.character("bot_mask", { body: "tall", head: "auto_mask", face: "auto_serene", headwear: "reliquary", outfit: "bare", torso: "robe", back: "halo", colors: { chassis: "gilt", helm: "gilt", band: "red", torso: "red", fit: "gilt", gem: "ember" }, dirs: ["sw"] })
    kit.character("bot_moth", { body: "tall", head: "auto_beak", horns: "antennae", headwear: "hood", outfit: "bare", torso: "surcoat", back: "mothwings", colors: { chassis: "gilt", visor: "ember", horns: "ivory", hat: "plum", torso: "plum", trim: "linen", metal: "gold", wings: "linen", fit: "iron" }, dirs: ["sw"] })
    kit.character("bot_cook", { body: "stout", head: "auto_boiler", headwear: "toque", outfit: "bare", torso: "oven", cloak: "neckerchief", back: "smokestack", held: "ladle", off: "pot", colors: { chassis: "bronze", visor: "ember", hat: "white", band: "mustard", torso: "porcelain", cloak: "red", fit: "bronze" }, dirs: ["sw"] })
    kit.character("bot_carto", { body: "tall", head: "automaton", hair: "cables", headwear: "hooddown", outfit: "bare", torso: "scholar", over: "baldric", belt: "belt", hip: "pouch", back: "scrollcase", held: "map", colors: { chassis: "bronze", visor: "ember", torso: "sage", trim: "linen", over: "brown", belt: "brown", pack: "canvas", gear: "brown" }, dirs: ["sw"] })
    kit.character("bot_veteran", { body: "tall", head: "auto_veteran", hair: "shortcables", outfit: "bare", torso: "cuirass", shoulders: "spiked", cloak: "mantle", belt: "tasset", apron: "loincloth", off: "broadsword", colors: { chassis: "bronze", visor: "ivory", plate: "bronze", shoulders: "bronze", cloak: "red", apron: "linen", device: "linen" }, dirs: ["sw"] })
    kit.character("bot_gardener", { body: "centaur", head: "auto_botanical", headwear: "veil", outfit: "bare", apron: "caparison", back: "cistern", off: "wateringcan", colors: { chassis: "porcelain", visor: "aqua", hat: "porcelain", band: "olive", apron: "olive", device: "porcelain", pack: "porcelain", fit: "bronze", gear: "lavender", gem: "aqua" }, dirs: ["sw"] })
    kit.character("bot_priestess", { body: "slender", digi: true, head: "auto_avian", hair: "vinetresses", headwear: "wreath", outfit: "bare", torso: "sanctuary", belt: "censerbelt", back: "halo", held: "lily", colors: { chassis: "brass", visor: "ember", hat: "moss", band: "white", horns: "sage", torso: "green", trim: "porcelain", metal: "brass", fit: "brass", pack: "white", face: "moss", gem: "ivory" }, dirs: ["sw"], moves: ["stand", "walk", "cast"] })
    kit.character("mage", { outfit: "mage", held: "magestaff", dirs: ["sw"] })
    kit.character("inked", { outfit: "knight", line: "ink", dirs: ["sw"] })
    kit.character("darked", { outfit: "knight", line: "dark", dirs: ["sw"] })
  `, "kit-races.px.js");

  for (const name of ["elf", "catkin", "harekin", "goblin", "tiefling", "jackalope", "lizard", "frog_cleric", "minotaur", "werewolf", "bearkin", "polar_bear", "apiary_bear", "cultist_bear", "panda_bear", "wolf_helm", "satyr", "skel_pure", "skel_helm", "bot", "bot_dome", "bot_beak", "bot_visor", "bot_hood", "bot_mask", "bot_moth", "bot_cook", "bot_carto", "bot_veteran", "bot_gardener", "bot_priestess", "mage", "inked", "darked"]) {
    const img = p.image(`${name}_stand_sw`);
    assert.ok(img.w > 0 && img.h > 0 && img.bounds() !== null, `${name} should render non-empty pixels`);
  }
  assert.ok(hasEmit(p.image("bot_gardener_stand_sw").emit), "centaur gardener optics and cistern gauge should emit light into _e.png");
  assert.ok(hasEmit(p.image("bot_priestess_stand_sw").emit), "slender priestess optics and glowing lily/vials should emit light into _e.png");
  assert.equal(p.frames("bot_priestess_walk_sw").length, 8, "slender digi priestess walk should have 8 frames");
  assert.equal(p.frames("bot_priestess_cast_sw").length, 6, "slender priestess lily cast should have 6 frames");
  assert.ok(hasEmit(p.image("bot_stand_sw").emit), "automaton visor should emit light into _e.png");
  assert.ok(hasEmit(p.image("bot_dome_stand_s").emit), "auto_dome lenses and bare furnace chest core should emit light into _e.png");
  assert.ok(hasEmit(p.image("bot_beak_stand_sw").emit), "auto_beak lenses and astrolabe halo nodes should emit light into _e.png");
  assert.ok(hasEmit(p.image("bot_visor_stand_sw").emit), "auto_visor should emit light into _e.png");
  // verify bare automaton chest furnace core emits below head rows in front S view
  const domeS = p.image("bot_dome_stand_s");
  let emitTop = domeS.h, emitBot = -1;
  for (let y = 0; y < domeS.h; y++) for (let x = 0; x < domeS.w; x++) if (domeS.emit![y * domeS.w + x] > 0) { if (y < emitTop) emitTop = y; if (y > emitBot) emitBot = y; }
  assert.ok(emitBot - emitTop >= 8, `expected auto_dome bare chest furnace + head lenses to span >=8 rows of emission, got ${emitBot - emitTop}`);
  assert.ok(hasEmit(p.image("mage_stand_sw").emit), "magestaff gem should emit light into _e.png");
  assert.ok(!hasEmit(p.image("elf_stand_sw").emit), "plain ranger should not emit light");
  // line: "dark" vs line: "ink" should produce distinct interior line pixels
  const a = p.image("darked_stand_sw").data, b = p.image("inked_stand_sw").data;
  assert.equal(a.length, b.length);
  let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  assert.ok(diff > 10, `expected dark vs ink line modes to differ visibly, got ${diff} differing pixels`);
});

test("kit universal sockets, dodge/downed/dead moves, block guard spark emission, and combat data flags", () => {
  const p = loadArt(INC + `
    kit.character("hero", {
      outfit: "knight", held: "sword", off: "roundshield",
      dirs: ["sw"], moves: ["stand", "walk", "slash", "block", "dodge", "downed", "dead"],
    })
  `, "kit-moves.px.js");

  // universal sockets on stand and walk
  for (const m of ["stand", "walk"]) {
    const frames = p.frames(`hero_${m}_sw`);
    assert.ok(frames.length >= 1);
    for (const f of frames) {
      for (const sock of ["head_top", "center", "main", "off"]) {
        assert.ok(f.img.sockets?.[sock], `expected socket '${sock}' on ${m}`);
      }
    }
  }
  // dodge (4 frames, evade flag)
  const dodge = p.frames("hero_dodge_sw");
  assert.equal(dodge.length, 4);
  assert.equal(dodge[1].img.info?.evade, true);
  // downed (4 frames, downed flag)
  const downed = p.frames("hero_downed_sw");
  assert.equal(downed.length, 4);
  assert.equal(downed[0].img.info?.downed, true);
  // dead (1 frame, dead flag)
  const dead = p.frames("hero_dead_sw");
  assert.equal(dead.length, 1);
  assert.equal(dead[0].img.info?.dead, true);
  // block (7 frames, blockImpact + guard spark emission on frame 2)
  const block = p.frames("hero_block_sw");
  assert.equal(block.length, 7);
  assert.equal(block[2].img.info?.blockImpact, true);
  assert.ok(hasEmit(block[2].img.emit), "block recoil frame 2 should emit metallic guard spark");
  // slash (strike flag + hit socket)
  const slash = p.frames("hero_slash_sw");
  assert.ok(slash.some((f) => f.img.info?.strike === true && f.img.sockets?.hit), "slash should mark strike frame and hit socket");
});

test("kit.swap() and kit.export() across atlas, per-dir and strips layouts with aliases, scale and slots", () => {
  const p = loadArt(INC + `
    const SPEC = { outfit: "knight", held: "sword", off: "roundshield", colors: { apron: "green", face: "red" } }
    const ALT = kit.swap(SPEC, { apron: "red", face: "navy" })
    kit.export("atlas_hero", SPEC, {
      layout: "atlas", dirs: ["sw"], moves: ["idle", "walk", "run", "slash"],
      format: "grid", pad: 1, extrude: 1, scale: 2,
      aliases: { moves: { slash: "attack" }, dirs: { sw: "down_left" }, sockets: { head_top: "ui_top" } },
      slots: { alt: ALT },
      meta: { role: "vanguard" },
    })
    kit.export("dir_hero", SPEC, {
      layout: "per-dir", dirs: ["sw"], moves: ["stand"], format: "array",
      aliases: { dirs: { sw: "dl" } },
    })
    kit.export("strip_hero", SPEC, {
      layout: "strips", dirs: ["sw"], moves: ["stand"], format: "hash",
    })
  `, "kit-export.px.js");

  built(p, ["atlas_hero", "dir_hero_dl", "strip_hero_stand_sw"], (dir) => {
    // atlas (grid, scale 2, slots, aliases)
    const a = json(dir, "atlas_hero");
    assert.equal(a.format, "grid");
    assert.equal(a.meta.layout, "atlas");
    assert.equal(a.meta.role, "vanguard");
    assert.equal(a.scale, 2);
    assert.equal(a.pad, 2);
    assert.equal(a.extrude, 2);
    assert.deepEqual(a.meta.dirs, ["down_left"]);
    assert.equal(a.meta.moves.idle.loop, true);
    assert.equal(a.meta.moves.walk.loop, true);
    assert.equal(a.meta.moves.walk.frames, 8);
    assert.equal(a.meta.moves.run.loop, true);
    assert.equal(a.meta.moves.run.frames, 8);
    assert.ok(a.meta.moves.run.pace.down_left > a.meta.moves.walk.pace.down_left, "run pace should exceed walk pace");
    assert.equal(a.meta.moves.attack.source, "slash");
    assert.equal(a.meta.moves.attack.loop, false);
    assert.ok(a.meta.sockets.includes("ui_top"));
    const atk0 = a.frames.find((f: { name: string }) => f.name === "attack_down_left_0");
    assert.ok(atk0?.sockets?.ui_top, "renamed socket ui_top present in frame JSON");
    assert.ok(a.meta.slots?.alt, "palette slot present in JSON");
    assert.notDeepEqual(a.meta.slots.alt, a.meta.palette, "kit.swap() should remap rendered apron/shield colors");
    assert.ok(existsSync(join(dir, "atlas_hero.alt.hex")));
    assert.ok(existsSync(join(dir, "atlas_hero_n.png")));
    assert.equal(a.normalMap, "atlas_hero_n.png");

    // per-dir (array format)
    const d = json(dir, "dir_hero_dl");
    assert.ok(Array.isArray(d.frames));
    assert.equal(d.meta.layout, "per-dir");
    assert.equal(d.meta.dir, "dl");
    assert.equal(d.frames[0].filename, "stand_0");

    // strips (hash format)
    const s = json(dir, "strip_hero_stand_sw");
    assert.equal(s.meta.layout, "strips");
    assert.equal(s.meta.move, "stand");
    assert.equal(s.meta.dir, "sw");
    assert.ok(s.frames.stand_0);
  });

  // validation errors
  assert.throws(() => loadArt(INC + `kit.export("x", {}, { nope: 1 })`, "e.px.js"), /unknown option 'nope'/);
  assert.throws(() => loadArt(INC + `kit.export("x", {}, { layout: "sheet" })`, "e.px.js"), /layout must be "atlas", "per-dir" or "strips"/);
  assert.throws(() => loadArt(INC + `kit.export("x", {}, { dirs: "16" })`, "e.px.js"), /unknown dirs preset '16'/);
  assert.throws(() => loadArt(INC + `kit.export("x", {}, { moves: "dance" })`, "e.px.js"), /moves must be "basic", "combat", "unarmed", "all"/);
});

test("tall body coat shoulders, jerkin back arms, and dark inner-line silhouettes stay intact", () => {
  const p = loadArt(INC + `
    kit.character("tall_coat", { body: "tall", torso: "shirt", over: "coat", legs: "trousers", feet: "boots", dirs: ["s", "nw", "n"] })
    kit.character("rogue_cat", { ears: "cat", tail: "cat", outfit: "rogue", dirs: ["s", "n"] })
  `, "kit-tall-coat.px.js");
  // tall coat keeps full sleeves in S and N (not amputated by dark inner-line clean pass)
  for (const dir of ["s", "n"]) {
    const img = p.image(`tall_coat_stand_${dir}`);
    const b = img.bounds()!;
    assert.ok(b.w >= 15, `tall_coat ${dir} should keep full coat shoulders/sleeves (>=15px wide), got ${b.w}`);
  }
  // rogue studded jerkin keeps arms visible on both sides in N view
  const rn = p.image("rogue_cat_stand_n");
  const rb = rn.bounds()!;
  assert.ok(rb.w >= 13, `rogue_cat n should keep sleeves visible (>=13px wide), got ${rb.w}`);
});

test("kit characters with cloaks, robes, wings and straps trace with zero non-pure distance closures", () => {
  const p = loadArt(INC + `
    kit.character("pure_knight", { outfit: "knight", cloak: "travel", held: "sword", off: "tallshield", dirs: ["sw", "w"], moves: ["stand"] })
    kit.character("pure_mage", { outfit: "mage", back: "wings", headwear: "pointed", held: "magestaff", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_bear", { body: "large", head: "bear", mane: "bear", tail: "bear", hands: "bear", headwear: "hood", torso: "tunic", legs: "rolled", feet: "paws", belt: "belt", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_panda", { body: "large", head: "panda", mane: "bear", tail: "bear", hands: "bear", outfit: "mage", feet: "paws", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_auto", { head: "automaton", hair: "cables", headwear: "hood", outfit: "bare", back: "boiler", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_dome", { body: "large", head: "auto_dome", outfit: "bare", legs: "rolled", belt: "belt", cloak: "travel", back: "boiler", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_beak", { body: "tall", head: "auto_beak", horns: "antennae", headwear: "hood", digi: true, outfit: "bare", torso: "surcoat", back: "mothwings", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_avian", { body: "tall", head: "auto_avian", hair: "cables", headwear: "circlet", digi: true, outfit: "bare", torso: "surcoat", back: "halo", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_mask", { body: "tall", head: "auto_mask", face: "auto_serene", headwear: "reliquary", outfit: "bare", torso: "robe", off: "lantern", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_arachnid", { body: "arachnid", head: "auto_triface", headwear: "reliquary", outfit: "bare", torso: "surcoat", held: "scales", off: "quill", dirs: ["s", "sw", "w", "e"], moves: ["stand", "walk"] })
    kit.character("pure_postmyth", { body: "large", head: "auto_dome", outfit: "bare", shoulders: "overgrown", apron: "loincloth", cloak: "scarf", back: "exhaust", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_cook", { body: "stout", head: "auto_boiler", headwear: "toque", outfit: "bare", torso: "oven", cloak: "neckerchief", back: "smokestack", held: "ladle", off: "pot", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_carto", { body: "tall", head: "automaton", hair: "cables", headwear: "hooddown", outfit: "bare", torso: "scholar", over: "baldric", belt: "belt", hip: "pouch", back: "scrollcase", held: "map", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_veteran", { body: "tall", head: "auto_veteran", hair: "shortcables", outfit: "bare", torso: "cuirass", shoulders: "spiked", cloak: "mantle", belt: "tasset", apron: "loincloth", off: "broadsword", dirs: ["sw"], moves: ["stand"] })
    kit.character("pure_gardener", { body: "centaur", head: "auto_botanical", headwear: "veil", outfit: "bare", apron: "caparison", back: "cistern", off: "wateringcan", dirs: ["sw"], moves: ["stand", "walk"] })
    kit.character("pure_priestess", { body: "slender", digi: true, head: "auto_avian", hair: "vinetresses", headwear: "wreath", outfit: "bare", torso: "sanctuary", belt: "censerbelt", back: "halo", held: "lily", dirs: ["sw"], moves: ["stand", "walk"] })
  `, "kit-pure.px.js");
  const prevOn = kept.on, prevLeft = kept.left;
  const impure: string[] = [];
  kept.on = () => true;
  kept.left = (who, _f, _ms, paint) => { if (!paint) impure.push(who); };
  try {
    p.image("pure_knight_stand_sw");
    p.image("pure_knight_stand_w");
    p.image("pure_mage_stand_sw");
    p.image("pure_bear_stand_sw");
    p.image("pure_panda_stand_sw");
    p.image("pure_auto_stand_sw");
    p.image("pure_dome_stand_sw");
    p.image("pure_beak_stand_sw");
    p.image("pure_avian_stand_sw");
    p.image("pure_mask_stand_sw");
    p.image("pure_arachnid_stand_s");
    p.image("pure_arachnid_stand_w");
    p.image("pure_arachnid_stand_e");
    p.image("pure_arachnid_walk_sw");
    p.image("pure_postmyth_stand_sw");
    p.image("pure_cook_stand_sw");
    p.image("pure_carto_stand_sw");
    p.image("pure_veteran_stand_sw");
    p.image("pure_gardener_stand_sw");
    p.image("pure_gardener_walk_sw");
    p.image("pure_priestess_stand_sw");
    p.image("pure_priestess_walk_sw");
  } finally {
    kept.on = prevOn;
    kept.left = prevLeft;
  }
  assert.deepEqual(impure, [], `expected 0 non-pure distance fields in kit, got: ${impure.join(", ")}`);
});

test("arachnid and centaur bodies cannot ride mounts (mounts.mounted and mounts.rider refuse noMount bodies)", () => {
  for (const [b, head] of [["arachnid", "auto_triface"], ["centaur", "auto_botanical"]] as const) {
    assert.throws(
      () => loadArt(`
        include("${MOUNTS}", { as: "mounts", palette: true })
        mounts.mounted("bad_${b}", { body: "${b}", head: "${head}" }, { species: "horse", dirs: ["sw"] })
      `, `${b}-nomount-1.px.js`),
      /cannot ride a mount/i,
    );
    assert.throws(
      () => loadArt(`
        include("${MOUNTS}", { as: "mounts", palette: true })
        mounts.rider("bad_${b}_rider", { body: "${b}", head: "${head}" }, { species: "horse", dirs: ["sw"] })
      `, `${b}-nomount-2.px.js`),
      /cannot ride a mount/i,
    );
  }
});

test("kit invariants: every catalog default color valid, every supported head+hat keeps eyes visible in s/sw, color errors name their table, and shoot/slash have zero elbow warnings", () => {
  // 1. Every catalog default color & every supported (head, hat) eye-visibility guard (including automaton visor optics ☆✦✧)
  const p = loadArt(INC + `
    const { PIECES, swapOf } = kit._internal
    for (const [cat, map] of [["PIECES", PIECES], ["HATS", kit.HATS], ["THINGS", kit.THINGS], ["EARS", kit.EARS], ["HORNS", kit.HORNS]]) {
      for (const [k, obj] of Object.entries(map)) {
        if (!obj || typeof obj !== "object") continue
        swapOf({}, [obj])
      }
    }
    for (const [hk, H] of Object.entries(kit.HEADS)) {
      for (const [pk, P] of Object.entries(kit.HATS)) {
        const fn = P[hk] ?? (hk === "skull" ? P.human : hk === "panda" ? P.bear : H.mech ? P.automaton : undefined)
        if (!fn) continue
        kit.character("hh_" + hk + "_" + pk, { body: "medium", head: hk, headwear: pk, hair: "none", moves: ["stand"], dirs: ["s"] })
      }
    }
    // Verify shoot and slash across all biped bodies have 0 elbow pose flaws
    const BIPED = Object.keys(kit.BODIES).filter((b) => !kit.BODIES[b].arachnid && !kit.BODIES[b].centaur)
    for (const b of BIPED) {
      kit.character("eb_" + b, { body: b, outfit: "bare", hair: "none", off: "bow", moves: ["shoot"], dirs: ["s"] })
      kit.character("ea_" + b, { body: b, outfit: "bare", hair: "none", held: "axe", moves: ["slash"], dirs: ["s"] })
    }
  `, "kit-invariants.px.js");
  // Check color-table error message names the table (e.g. HAT_RAMPS for belt)
  assert.throws(
    () => loadArt(INC + `kit.character("bad_col", { belt: "belt", colors: { belt: "bronze" }, dirs: ["s"] })`, "kit-badcol.px.js"),
    /no belt color 'bronze' in HAT_RAMPS/,
  );
  // Check poseFlaws for shoot and slash across all biped figures
  const elbowBad: string[] = [];
  for (const r of p.figures.values()) {
    for (const [m, mv] of Object.entries(r.moves)) {
      if (m !== "shoot" && m !== "slash") continue;
      for (let f = 0; f < mv.frames; f++) {
        const fl = poseFlaws(r.body, jointsOf(r.body, mv.pose(f, 180), 180));
        if (fl.elbow > 0.5) elbowBad.push(`${m}@f${f}=${fl.elbow.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(elbowBad, [], `unexpected elbow warnings: ${elbowBad.join(", ")}`);
});

test("unarmed & close-quarters combat arsenal (jab, punch, hook, uppercut, onetwo, kicks, elbow, knee, headbutt): loadouts, multi-hit sockets, robe kick-slit purity, export preset, and zero poseFlaws", () => {
  // loadout guards: punches/elbow need empty main hand, jab needs empty off hand, onetwo needs both empty
  assert.throws(() => loadArt(INC + `kit.character("b1", { held: "sword", moves: ["punch"], dirs: ["s"] })`, "bad-punch.px.js"), /a punch needs an empty main hand/);
  assert.throws(() => loadArt(INC + `kit.character("b2", { held: "sword", moves: ["hook"], dirs: ["s"] })`, "bad-hook.px.js"), /a hook needs an empty main hand/);
  assert.throws(() => loadArt(INC + `kit.character("b3", { held: "sword", moves: ["uppercut"], dirs: ["s"] })`, "bad-uppercut.px.js"), /an uppercut needs an empty main hand/);
  assert.throws(() => loadArt(INC + `kit.character("b4", { held: "sword", moves: ["elbow"], dirs: ["s"] })`, "bad-elbow.px.js"), /an elbow strike needs an empty main hand/);
  assert.throws(() => loadArt(INC + `kit.character("b5", { off: "roundshield", moves: ["jab"], dirs: ["s"] })`, "bad-jab.px.js"), /a jab needs an empty off hand/);
  assert.throws(() => loadArt(INC + `kit.character("b6", { off: "roundshield", moves: ["onetwo"], dirs: ["s"] })`, "bad-onetwo.px.js"), /a one-two combo needs both hands empty/);

  const p = loadArt(INC + `
    const ALL = ["jab", "punch", "hook", "uppercut", "onetwo", "lowkick", "frontkick", "kick", "highkick", "roundhouse", "elbow", "knee", "headbutt"]
    const BODS = [
      ["med", { body: "medium", outfit: "monk", moves: ALL, dirs: ["sw"] }],
      ["sh", { body: "short", outfit: "traveler", moves: ALL, dirs: ["w"] }],
      ["tl", { body: "tall", outfit: "rogue", moves: ALL, dirs: ["sw"] }],
      ["shld", { body: "tall", outfit: "rogue", off: "roundshield", moves: ["punch", "hook", "uppercut", "elbow", "frontkick", "roundhouse", "knee", "headbutt"], dirs: ["sw"] }],
      ["lg", { body: "large", head: "bear", mane: "bear", tail: "bear", hands: "bear", outfit: "barbarian", shoulders: "none", moves: ALL, dirs: ["sw"] }],
      ["st", { body: "stout", head: "auto_boiler", headwear: "toque", outfit: "bare", torso: "oven", moves: ALL, dirs: ["w"] }],
      ["sl", { body: "slender", digi: true, head: "auto_avian", outfit: "bare", torso: "sanctuary", moves: ALL, dirs: ["sw"] }],
      ["ct", { body: "centaur", head: "auto_botanical", outfit: "bare", apron: "caparison", moves: ALL, dirs: ["sw"] }],
      ["ar", { body: "arachnid", head: "auto_triface", outfit: "bare", torso: "surcoat", moves: ALL, dirs: ["sw"] }],
      ["armed", { body: "medium", outfit: "knight", held: "sword", moves: ["jab", "lowkick", "frontkick", "highkick", "roundhouse", "knee", "headbutt"], dirs: ["sw"] }],
    ]
    for (const [name, spec] of BODS) kit.character(name, spec)
    kit.export("unarmed_exp", { outfit: "monk" }, { moves: "unarmed", dirs: ["s"], layout: "strips" })
    kit.export("combat_exp", { outfit: "monk" }, { moves: "combat", dirs: ["s"], layout: "strips" })
    kit.export("armed_exp", { outfit: "knight", held: "sword" }, { moves: "combat", dirs: ["s"], layout: "strips" })
  `, "kit-unarmed.px.js");

  // export presets: "unarmed" exports full martial-arts moveset; "combat" keeps lean punch+kick
  const sheetNames = new Set(p.sheets.map((s) => s.name));
  for (const mv of ["jab", "punch", "hook", "uppercut", "onetwo", "lowkick", "frontkick", "highkick", "roundhouse", "elbow", "knee", "headbutt"]) {
    assert.ok(sheetNames.has(`unarmed_exp_${mv}_s`), `unarmed export should include ${mv}`);
  }
  assert.ok(sheetNames.has("combat_exp_punch_s"), "unarmed combat export should include punch");
  assert.ok(sheetNames.has("combat_exp_kick_s"), "unarmed combat export should include kick");
  assert.ok(!sheetNames.has("armed_exp_punch_s"), "armed combat export should omit punch");
  assert.ok(sheetNames.has("armed_exp_kick_s"), "armed combat export should still include kick");

  // verify strike metadata, hit sockets (including multi-hit onetwo f1 + f4), and pure distance fields (including robe kick-slits!)
  const prevOn = kept.on, prevLeft = kept.left;
  const impure: string[] = [];
  kept.on = () => true;
  kept.left = (who, _f, _ms, paint) => { if (!paint) impure.push(who); };
  try {
    const checks: [string, number[]][] = [
      ["tl_jab_sw", [1]],
      ["tl_punch_sw", [3]],
      ["tl_hook_sw", [3]],
      ["tl_uppercut_sw", [3]],
      ["tl_onetwo_sw", [1, 5]],
      ["med_lowkick_sw", [3]],
      ["med_frontkick_sw", [3]],
      ["med_highkick_sw", [3]],
      ["med_roundhouse_sw", [4]],
      ["sl_highkick_sw", [3]],
      ["sl_roundhouse_sw", [4]],
      ["sl_knee_sw", [3]],
      ["tl_elbow_sw", [3]],
      ["tl_knee_sw", [3]],
      ["tl_headbutt_sw", [3]],
      ["ct_roundhouse_sw", [4]],
      ["ar_roundhouse_sw", [4]],
      ["armed_jab_sw", [1]],
      ["armed_headbutt_sw", [3]],
    ];
    for (const [name, strikeFs] of checks) {
      const frs = p.frames(name);
      for (const fi of strikeFs) {
        assert.equal(frs[fi].img.info?.strike, true, `${name} frame ${fi} should have info.strike === true`);
        assert.ok(frs[fi].img.sockets?.hit, `${name} frame ${fi} should set sockets.hit`);
      }
    }
  } finally {
    kept.on = prevOn;
    kept.left = prevLeft;
  }
  assert.deepEqual(impure, [], `expected 0 non-pure distance fields during unarmed combat, got: ${impure.join(", ")}`);

  // verify zero poseFlaws across every body and frame of every unarmed/close-quarters move (same thresholds as pxl check)
  const UNARMED_SET = new Set(["jab", "punch", "hook", "uppercut", "onetwo", "lowkick", "frontkick", "kick", "highkick", "roundhouse", "elbow", "knee", "headbutt"]);
  const bad: string[] = [];
  for (const r of p.figures.values()) {
    for (const [m, mv] of Object.entries(r.moves)) {
      if (!UNARMED_SET.has(m)) continue;
      for (let f = 0; f < mv.frames; f++) {
        const po = mv.pose(f, 180), fl = poseFlaws(r.body, jointsOf(r.body, po, 180));
        if (fl.floats > 0.5) bad.push(`${m}@f${f}:floats=${fl.floats.toFixed(1)}`);
        if (fl.reach > 0.5) bad.push(`${m}@f${f}:reach=${fl.reach.toFixed(1)}`);
        if (fl.armReach > 1.5) bad.push(`${m}@f${f}:armReach=${fl.armReach.toFixed(1)}`);
        if (fl.elbow > 0.5) bad.push(`${m}@f${f}:elbow=${fl.elbow.toFixed(1)}`);
        if ((po.toes !== undefined || po.heel !== undefined || po.point !== undefined) && fl.ankle > 0.5) bad.push(`${m}@f${f}:ankle=${fl.ankle.toFixed(1)}`);
      }
    }
  }
  assert.deepEqual(bad, [], `unexpected unarmed poseFlaws: ${bad.join(", ")}`);
});

test("character kit Wave 6: readable rig names, kit.thing aim/hold/hand overrides, and kit.fit.fight reach alignment", () => {
  const p = loadArt(INC + `
kit.character("brawler", { body: "medium", outfit: "monk", moves: ["stand", "punch", "hook", "elbow"] })
kit.character("brawler_alt", { body: "medium", outfit: "monk", colors: { torso: "navy" }, moves: ["stand", "punch", "hook", "elbow"] })
kit.thing("sw_default", "sword", { dirs: ["s"] })
kit.thing("sw_aimed", "sword", { dirs: ["s"], aim: [0, 1, 0.15] })
kit.thing("sp_aimed", "spear", { dirs: ["s"], aim: [0, 1, 0.2] })
kit.thing("qs_aimed", "quarterstaff", { dirs: ["s"], aim: [0, 1, 0.15], hand: [2, 6, -2] })
const pf = kit.fit.fight("punch", { body: "medium", outfit: "monk" })
const punchFlaws = []
for (let i = 0; i < pf.frames; i++) punchFlaws.push(...pf.flaws(i, 90))
sprite("flaws_ok", { w: 1, h: 1 }, (c) => { if (punchFlaws.length === 0) c.px(0, 0, "k") })
`, "w6.px.js");

  // 1. Readable internal rig name derived from first character name (shared by palette-swap sibling)
  const figNames = [...p.figures.keys()];
  assert.ok(figNames.some((k) => k.includes("_kf_brawler")), `expected readable _kf_brawler figure name, got ${figNames.join(", ")}`);
  assert.ok(!figNames.some((k) => /_kf\d+$/.test(k)), `unexpected cryptic _kfN figure name in ${figNames.join(", ")}`);

  // 2. kit.thing(..., { aim, hold, hand }) changes silhouette cleanly without NaN/empty output across sword, spear, quarterstaff
  const swDef = p.image("sw_default_stand_s"), swAim = p.image("sw_aimed_stand_s");
  const spAim = p.image("sp_aimed_stand_s"), qsAim = p.image("qs_aimed_stand_s");
  const bDef = swDef.bounds(), bAim = swAim.bounds(), bSp = spAim.bounds(), bQs = qsAim.bounds();
  assert.ok(bDef && bAim && bSp && bQs, "all kit.thing variants should render non-empty images");
  assert.ok(bAim.w > bDef.w, `horizontal aim should widen sword silhouette (${bAim.w} vs ${bDef.w})`);
  assert.ok(bSp.w > 10 && bQs.w > 10, `aimed spear (${bSp.w}px) and quarterstaff (${bQs.w}px) should render full width`);

  // 3. kit.fit.fight("punch").flaws() aligns with reachOf() (zero false arm-stretched flaws on strike frames)
  assert.ok((p.image("flaws_ok").get(0, 0) & 255) > 0, "punch strike frames should report 0 arm-stretch flaws");

  // 4. Native { behind } / { over } combat ribbons render cleanly across front (s/w) and back (n) views
  for (const name of ["brawler_hook_w", "brawler_hook_n", "brawler_elbow_w", "brawler_punch_w"]) {
    const frs = p.frames(name);
    assert.ok(frs.length >= 4 && frs.every((fr) => fr.img.bounds()), `${name} rendered all frames cleanly`);
  }
});

test("kit.part() and inline part overrides: A/B iteration without mutating tables, cache isolation, base inheritance, and validation", () => {
  const p = loadArt(INC + `
    const hadHat = "lab_crown" in kit.HATS
    // 1. Inline A/B headwear objects directly in kit.character() without touching kit.HATS / kit.parts
    const hatA = { field: sdf.cylinder(5.2, 2.2).at(0, 0, 4.4).mat(kit.KEYS.hat), colors: { hat: "red" }, reach: 8 }
    const hatB = { field: sdf.cylinder(6.4, 5.2).at(0, 0, 5.4).mat(kit.KEYS.hat), colors: { hat: "navy" }, reach: 11 }
    kit.character("ab_a1", { outfit: "bare", hair: "none", headwear: hatA, dirs: ["s"] })
    kit.character("ab_a2", { outfit: "bare", hair: "none", headwear: hatA, colors: { hat: "green" }, dirs: ["s"] })
    kit.character("ab_b",  { outfit: "bare", hair: "none", headwear: hatB, dirs: ["s"] })
    const stillUnmutated = !("lab_crown" in kit.HATS) && !hadHat

    // 2. Inline torso override with base inheritance + custom draw
    kit.character("inline_torso", {
      outfit: "bare", hair: "none",
      torso: {
        base: "tunic",
        colors: { torso: "navy" },
        draw: (F) => ({ shirt: F.wrap(F.waist - 0.5, F.top + 0.1, 1.8, { paint: () => kit.KEYS.torso }) }),
      },
      dirs: ["s"],
    })

    // 3. kit.part(key, def): register and re-override the same key without stale figure/head cache collisions
    kit.part("lab_crown", { slot: "headwear", field: sdf.cylinder(4.8, 1.4).at(0, 0, 4.3).mat(kit.KEYS.hat), colors: { hat: "mustard" }, reach: 8 })
    kit.character("reg_v1", { outfit: "bare", hair: "none", headwear: "lab_crown", dirs: ["s"] })
    kit.part("lab_crown", { slot: "headwear", field: sdf.cone(5.8, 7.5, 0.4).at(0, 0, 4.3).mat(kit.KEYS.hat), colors: { hat: "plum" }, reach: 13 })
    kit.character("reg_v2", { outfit: "bare", hair: "none", headwear: "lab_crown", dirs: ["s"] })

    // 4. Derived weapon via kit.part({ base: "sword" }) keeps blade fighting kind (supports slash!) + inline kit.thing()
    kit.part("lab_blade", {
      base: "sword",
      colors: { steel: "silver", fit: "gilt", gear: "black" },
      make: (X) => [sdf.capsule(X.G, [X.G[0] + X.j.f[0] * 10, X.G[1] + X.j.f[1] * 10, X.G[2] + 6], 0.9, 0.4).mat(kit.KEYS.steel)],
    })
    kit.character("fencer", { outfit: "bare", hair: "none", held: "lab_blade", moves: ["stand", "slash"], dirs: ["sw"] })
    kit.thing("inline_wand", {
      slots: ["held"],
      colors: { wood: "oak", gem: "azure" },
      make: (X) => [sdf.capsule(X.G, [X.G[0], X.G[1], X.G[2] + 8], 0.5, 0.4).mat(kit.KEYS.wood)],
    }, { dirs: ["s"] })
    kit.head("lab_head", { hair: "none", headwear: "lab_crown" })

    sprite("meta_ok", { w: 1, h: 1 }, (c) => { if (stillUnmutated && "lab_crown" in kit.HATS && "lab_blade" in kit.THINGS) c.px(0, 0, "k") })
  `, "kit-part.px.js");

  assert.ok((p.image("meta_ok").get(0, 0) & 255) > 0, "inline parts should not mutate tables; kit.part should register cleanly");
  // Same inline object reuses rig cache (shared _kf_ab_a1) while distinct inline object hatB renders taller
  const figNames = [...p.figures.keys()];
  assert.ok(figNames.some((k) => k.includes("_kf_ab_a1")) && !figNames.some((k) => k.includes("_kf_ab_a2")),
    `expected shared inline part object to deduplicate rig cache, got ${figNames.join(", ")}`);
  const a1 = p.image("ab_a1_stand_s"), a2 = p.image("ab_a2_stand_s"), b = p.image("ab_b_stand_s");
  assert.notEqual(a1.hash(), a2.hash(), "palette override on shared inline part should swap colors");
  assert.ok(b.bounds()!.h > a1.bounds()!.h, `taller inline hatB (${b.bounds()!.h}px) should exceed hatA (${a1.bounds()!.h}px)`);

  // Re-registering the same kit.part key produces a fresh render, not a stale cache hit
  const v1 = p.image("reg_v1_stand_s"), v2 = p.image("reg_v2_stand_s");
  assert.notEqual(v1.hash(), v2.hash(), "re-registering kit.part with same key must invalidate cache");
  assert.ok(v2.bounds()!.h > v1.bounds()!.h, `taller cone v2 (${v2.bounds()!.h}px) should exceed flat v1 (${v1.bounds()!.h}px)`);

  // Inline torso, derived weapon slash, inline kit.thing, and kit.head all render non-empty
  for (const n of ["inline_torso_stand_s", "fencer_stand_sw", "inline_wand_stand_s", "lab_head_s"]) {
    assert.ok(p.image(n).bounds(), `${n} should render non-empty pixels`);
  }
  assert.equal(p.frames("fencer_slash_sw").length, 6, "derived blade weapon should inherit sword's slash move");

  // Validation errors
  assert.throws(() => loadArt(INC + `kit.character("bad", { headwear: { slot: "torso" }, dirs: ["s"] })`, "e1.px.js"), /declares slot 'torso'/);
  assert.throws(() => loadArt(INC + `kit.part("bad", { draw: () => ({}) })`, "e2.px.js"), /specify slot/);
  assert.throws(() => loadArt(INC + `kit.part("bad", { base: "nope" })`, "e3.px.js"), /no base part 'nope'/);
  assert.throws(() => loadArt(INC + `kit.part("ambig", { base: "bandana" })`, "e4.px.js"), /exists in multiple slots/);
});
