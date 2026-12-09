// Wave 24: Living Atmosphere & Persistent Ground Consequences.
// - timeOfDay(t, opts?): parametric 24h lighting/atmosphere preset bundle (light, sun, sky, fog, ambient).
// - critters(kind, opts?): seamless looping ambient fauna (butterfly, bird, firefly, fish).
// - marks(events, opts?): deterministic accumulated ground marks (footprint, drag, scorch, splash, crater)
//   carried across loop frames in 2D scenes or projected through an HD-2D perspective() camera.
import { type Color, TRANSPARENT, pack, toHex } from "./color.ts";
import { PxError } from "./errors.ts";
import type { Img } from "./image.ts";
import type { Palette } from "./palette.ts";
import type { Perspective } from "./perspective.ts";
import { bayer, hash } from "./util.ts";

const TAU = Math.PI * 2;

export interface TimeOfDayOpts {
  /** Which side the sun arcs across in 2D ("left" default, or "right"). */
  side?: "left" | "right";
  /** Azimuth offset in degrees around Z (default 0). */
  azimuth?: number;
  /** Peak noon elevation in degrees (default 68). */
  elevation?: number;
  /** Fog density multiplier (default 1). */
  haze?: number;
}

export interface TimeOfDayBundle {
  t: number;
  phase: "night" | "dawn" | "morning" | "noon" | "afternoon" | "dusk";
  /** 0 at midday, 1 at deep night (handy for lantern/firefly strength). */
  night: number;
  /** Unit 3D light direction toward sun (or moon at night) for mesh()/surface()/splats(). */
  light: [number, number, number];
  /** Unit 2D light direction for relight()/form(). */
  light2d: [number, number];
  sun: { color: string; strength: number };
  sky: { color: string; strength: number };
  fog: { color: string; near: number; far: number; density: number };
  ambient: number;
  ambientColor: string;
  skyTop: string;
  skyHorizon: string;
}

const TOD_PRESETS: Record<string, number> = {
  midnight: 0.0,
  night: 0.05,
  dawn: 0.25,
  sunrise: 0.27,
  morning: 0.36,
  noon: 0.5,
  midday: 0.5,
  afternoon: 0.62,
  golden: 0.69,
  sunset: 0.74,
  dusk: 0.77,
  twilight: 0.83,
};

interface TodStop {
  t: number;
  sunRgb: [number, number, number];
  sunStr: number;
  skyRgb: [number, number, number];
  skyStr: number;
  fogRgb: [number, number, number];
  fogDensity: number;
  ambient: number;
  ambRgb: [number, number, number];
  topRgb: [number, number, number];
  horRgb: [number, number, number];
}

const TOD_STOPS: TodStop[] = [
  // 0.00 midnight
  { t: 0.0, sunRgb: [130, 158, 225], sunStr: 0.28, skyRgb: [28, 38, 76], skyStr: 0.24, fogRgb: [18, 24, 48], fogDensity: 0.42, ambient: 0.20, ambRgb: [36, 46, 86], topRgb: [12, 16, 36], horRgb: [26, 34, 66] },
  // 0.20 pre-dawn
  { t: 0.20, sunRgb: [185, 132, 152], sunStr: 0.35, skyRgb: [62, 58, 102], skyStr: 0.30, fogRgb: [58, 52, 84], fogDensity: 0.46, ambient: 0.30, ambRgb: [68, 62, 104], topRgb: [28, 30, 68], horRgb: [108, 74, 96] },
  // 0.26 dawn / sunrise
  { t: 0.26, sunRgb: [255, 168, 104], sunStr: 0.82, skyRgb: [136, 128, 178], skyStr: 0.42, fogRgb: [204, 152, 134], fogDensity: 0.38, ambient: 0.48, ambRgb: [136, 114, 132], topRgb: [58, 82, 146], horRgb: [244, 164, 112] },
  // 0.36 morning
  { t: 0.36, sunRgb: [255, 232, 194], sunStr: 1.02, skyRgb: [132, 182, 238], skyStr: 0.48, fogRgb: [186, 212, 236], fogDensity: 0.20, ambient: 0.68, ambRgb: [152, 176, 206], topRgb: [64, 132, 214], horRgb: [182, 218, 244] },
  // 0.50 noon
  { t: 0.50, sunRgb: [255, 248, 232], sunStr: 1.15, skyRgb: [142, 198, 250], skyStr: 0.52, fogRgb: [194, 220, 244], fogDensity: 0.14, ambient: 0.76, ambRgb: [168, 192, 218], topRgb: [56, 138, 224], horRgb: [188, 224, 248] },
  // 0.68 golden hour
  { t: 0.68, sunRgb: [255, 196, 118], sunStr: 0.96, skyRgb: [134, 148, 206], skyStr: 0.42, fogRgb: [216, 168, 128], fogDensity: 0.28, ambient: 0.56, ambRgb: [148, 128, 136], topRgb: [54, 88, 162], horRgb: [244, 184, 120] },
  // 0.75 dusk / sunset
  { t: 0.75, sunRgb: [248, 124, 82], sunStr: 0.74, skyRgb: [108, 76, 134], skyStr: 0.36, fogRgb: [152, 86, 104], fogDensity: 0.40, ambient: 0.40, ambRgb: [104, 72, 112], topRgb: [36, 40, 96], horRgb: [228, 108, 86] },
  // 0.84 twilight
  { t: 0.84, sunRgb: [138, 142, 208], sunStr: 0.34, skyRgb: [46, 50, 96], skyStr: 0.28, fogRgb: [36, 38, 72], fogDensity: 0.44, ambient: 0.26, ambRgb: [50, 54, 96], topRgb: [18, 22, 54], horRgb: [62, 52, 92] },
  // 1.00 midnight wrap
  { t: 1.0, sunRgb: [130, 158, 225], sunStr: 0.28, skyRgb: [28, 38, 76], skyStr: 0.24, fogRgb: [18, 24, 48], fogDensity: 0.42, ambient: 0.20, ambRgb: [36, 46, 86], topRgb: [12, 16, 36], horRgb: [26, 34, 66] },
];

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const rgbHex = (a: [number, number, number], b: [number, number, number], u: number): string => {
  const r = Math.max(0, Math.min(255, Math.round(lerp(a[0], b[0], u))));
  const g = Math.max(0, Math.min(255, Math.round(lerp(a[1], b[1], u))));
  const bl = Math.max(0, Math.min(255, Math.round(lerp(a[2], b[2], u))));
  return toHex(pack(r, g, bl));
};

/**
 * Parametric time-of-day lighting & atmosphere preset (`t` in `0..1`, or preset string `"dawn" | "noon" | "golden" | "dusk" | "night"`).
 * Returns coherent `{ light, light2d, sun, sky, fog, ambient, ambientColor, skyTop, skyHorizon, phase, night }`.
 */
export function timeOfDay(tInput: number | string, opts: TimeOfDayOpts = {}): TimeOfDayBundle {
  let rawT: number;
  if (typeof tInput === "string") {
    const k = tInput.trim().toLowerCase();
    if (!(k in TOD_PRESETS)) throw new PxError(`timeOfDay: unknown preset '${tInput}' (use 0..1 or ${Object.keys(TOD_PRESETS).join(", ")})`);
    rawT = TOD_PRESETS[k];
  } else if (typeof tInput === "number" && Number.isFinite(tInput)) {
    rawT = tInput;
  } else {
    throw new PxError(`timeOfDay(t, opts?): t must be a number in 0..1 or a preset name, got ${JSON.stringify(tInput)}`);
  }
  const t = ((rawT % 1) + 1) % 1;
  let i = 0;
  while (i + 1 < TOD_STOPS.length - 1 && TOD_STOPS[i + 1].t <= t) i++;
  const a = TOD_STOPS[i], b = TOD_STOPS[i + 1];
  const span = Math.max(1e-6, b.t - a.t);
  const u = Math.max(0, Math.min(1, (t - a.t) / span));

  // Solar arc: rises at t=0.25, peaks at t=0.50, sets at t=0.75; at night use gentle moon arc
  const isDay = t >= 0.22 && t <= 0.78;
  const sideMul = opts.side === "right" ? 1 : -1;
  const maxElev = ((opts.elevation ?? 68) * Math.PI) / 180;
  const azOff = ((opts.azimuth ?? 0) * Math.PI) / 180;
  let elev: number, az: number;
  if (isDay) {
    const dayU = (t - 0.22) / 0.56; // 0..1 sunrise -> sunset
    elev = 0.14 + Math.sin(dayU * Math.PI) * (maxElev - 0.14);
    az = (dayU - 0.5) * Math.PI * 0.85 * sideMul + azOff;
  } else {
    const nightU = t < 0.22 ? (t + 0.22) / 0.44 : (t - 0.78) / 0.44;
    elev = 0.35 + Math.sin(nightU * Math.PI) * 0.45;
    az = (nightU - 0.5) * Math.PI * 0.65 * sideMul + azOff;
  }
  const cosE = Math.cos(elev);
  const lx = Math.sin(az) * cosE;
  const ly = -Math.cos(az) * cosE * 0.65;
  const lz = Math.sin(elev);
  const ll = Math.hypot(lx, ly, lz) || 1;
  const light: [number, number, number] = [+(lx / ll).toFixed(4), +(ly / ll).toFixed(4), +(lz / ll).toFixed(4)];
  const l2 = Math.hypot(light[0], -light[2]) || 1;
  const light2d: [number, number] = [+(light[0] / l2).toFixed(4), +(-light[2] / l2).toFixed(4)];

  // Smooth night factor (0 during day, 1 deep night)
  const dayFactor = Math.max(0, Math.min(1, Math.sin(((t - 0.22) / 0.56) * Math.PI) * (isDay ? 1.35 : 0)));
  const night = +(1 - dayFactor).toFixed(3);
  const phase: TimeOfDayBundle["phase"] =
    t < 0.21 || t >= 0.82 ? "night"
    : t < 0.31 ? "dawn"
    : t < 0.44 ? "morning"
    : t < 0.58 ? "noon"
    : t < 0.71 ? "afternoon"
    : "dusk";

  const haze = opts.haze ?? 1;
  const fogDensity = +(Math.min(1, lerp(a.fogDensity, b.fogDensity, u) * haze)).toFixed(3);
  return {
    t,
    phase,
    night,
    light,
    light2d,
    sun: { color: rgbHex(a.sunRgb, b.sunRgb, u), strength: +lerp(a.sunStr, b.sunStr, u).toFixed(3) },
    sky: { color: rgbHex(a.skyRgb, b.skyRgb, u), strength: +lerp(a.skyStr, b.skyStr, u).toFixed(3) },
    fog: {
      color: rgbHex(a.fogRgb, b.fogRgb, u),
      near: +(lerp(8, 4, fogDensity)).toFixed(2),
      far: +(lerp(36, 18, fogDensity)).toFixed(2),
      density: fogDensity,
    },
    ambient: +lerp(a.ambient, b.ambient, u).toFixed(3),
    ambientColor: rgbHex(a.ambRgb, b.ambRgb, u),
    skyTop: rgbHex(a.topRgb, b.topRgb, u),
    skyHorizon: rgbHex(a.horRgb, b.horRgb, u),
  };
}

export type CritterKind = "butterfly" | "bird" | "firefly" | "fish";
export interface CrittersOpts {
  count?: number;
  n?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  keys?: string | string[];
  size?: number;
  speed?: number;
  seed?: number;
  emit?: boolean | number;
  frame?: number;
}

export const CRITTERS_OPTS = ["count", "n", "x", "y", "w", "h", "keys", "size", "speed", "seed", "emit", "frame"];

interface AtmosphereCanvas {
  img: Img;
  pal: Palette;
  ox: number;
  oy: number;
  frame: number;
  frames: number;
  phase: number;
  plot(x: number, y: number, c: Color): boolean;
  get(x: number, y: number): Color;
}

function resolveKeys(keys: string | string[] | undefined, pal: Palette, fallback: Color[]): Color[] {
  if (!keys) return fallback;
  const list = Array.isArray(keys) ? keys : [...keys];
  const out: Color[] = [];
  for (const k of list) {
    const c = pal.resolve(k);
    if (c !== null && c !== TRANSPARENT) out.push(c);
  }
  return out.length ? out : fallback;
}

function drawBlock(c: AtmosphereCanvas, x: number, y: number, sz: number, col: Color, emitVal = 0): void {
  const xi = Math.round(x), yi = Math.round(y);
  const img = c.img;
  for (let dy = 0; dy < sz; dy++) {
    for (let dx = 0; dx < sz; dx++) {
      const px = xi + dx, py = yi + dy;
      c.plot(px, py, col);
      if (emitVal > 0) {
        const ix = px + c.ox, iy = py + c.oy;
        if (ix >= 0 && ix < img.w && iy >= 0 && iy < img.h) {
          const em = img.emit ?? (img.emit = new Uint8Array(img.w * img.h));
          const idx = iy * img.w + ix;
          if (emitVal > em[idx]) em[idx] = emitVal;
        }
      }
    }
  }
}

/**
 * Draw seamless looping ambient fauna (`"butterfly"`, `"bird"`, `"firefly"`, `"fish"`) across a canvas region.
 * Motion uses exact integer loop harmonics so loops close cleanly on frame 0 without pops.
 */
export function drawCritters(c: AtmosphereCanvas, kind: string, opts: CrittersOpts = {}): void {
  if (kind !== "butterfly" && kind !== "bird" && kind !== "firefly" && kind !== "fish") {
    throw new PxError(`critters: kind must be "butterfly", "bird", "firefly", or "fish", got ${JSON.stringify(kind)}`);
  }
  const count = Math.max(0, Math.round(opts.count ?? opts.n ?? 6));
  if (!count) return;
  const rx = opts.x ?? 0;
  const ry = opts.y ?? 0;
  const rw = Math.max(1, opts.w ?? c.img.w - rx);
  const rh = Math.max(1, opts.h ?? (kind === "bird" ? Math.max(16, Math.round(c.img.h * 0.45)) : c.img.h - ry));
  const sz = Math.max(1, Math.min(4, Math.round(opts.size ?? 1)));
  const speed = Math.max(1, Math.round(opts.speed ?? 1));
  const seed = Math.round(opts.seed ?? 1);
  const frames = Math.max(1, c.frames || 1);
  const phase = opts.frame !== undefined ? (((opts.frame % frames) + frames) % frames) / frames : (c.phase ?? 0);

  const defaultCols: Record<CritterKind, Color[]> = {
    butterfly: [pack(235, 165, 58), pack(250, 224, 128), pack(124, 198, 245)],
    bird: [pack(36, 42, 58), pack(76, 86, 110)],
    firefly: [pack(180, 210, 80), pack(250, 246, 145)],
    fish: [pack(78, 124, 162), pack(136, 192, 222), pack(214, 134, 72)],
  };
  const cols = resolveKeys(opts.keys, c.pal, defaultCols[kind]);
  const rand = (i: number, ch: number) => hash(i * 19 + seed * 37, ch * 53 + seed, seed) / 4294967296;

  for (let i = 0; i < count; i++) {
    const r0 = rand(i, 1), r1 = rand(i, 2), r2 = rand(i, 3), r3 = rand(i, 4), r4 = rand(i, 5);
    const phi = r2 * TAU;
    const primary = cols[Math.floor(r4 * cols.length) % cols.length];
    const secondary = cols[(Math.floor(r4 * cols.length) + 1) % cols.length];

    if (kind === "butterfly") {
      // Closed Lissajous wander + rapid wingbeat (integer harmonics guarantee seamless loop closure)
      const cx = rx + rw * (0.12 + 0.76 * r0);
      const cy = ry + rh * (0.15 + 0.70 * r1);
      const ax = Math.max(4, rw * (0.08 + 0.12 * r3));
      const ay = Math.max(3, rh * (0.07 + 0.10 * r4));
      const ang = TAU * speed * phase + phi;
      const x = cx + Math.sin(ang) * ax + Math.cos(ang * 2 + r0 * 4) * (ax * 0.35);
      const y = cy + Math.sin(ang * 2 + r1 * 3) * ay;
      const flap = Math.sin(TAU * Math.max(2, speed * 4) * phase + phi * 3);
      // Body + wings (spread vs folded)
      drawBlock(c, x, y, sz, secondary);
      if (flap >= 0.15) {
        // Wings wide
        drawBlock(c, x - sz, y - sz, sz, primary);
        drawBlock(c, x + sz, y - sz, sz, primary);
        drawBlock(c, x - sz, y, sz, primary);
        drawBlock(c, x + sz, y, sz, primary);
      } else if (flap >= -0.35) {
        // Mid flutter
        drawBlock(c, x - sz, y - sz, sz, primary);
        drawBlock(c, x + sz, y - sz, sz, primary);
      } else {
        // Folded upright
        drawBlock(c, x, y - sz, sz, primary);
      }
    } else if (kind === "bird") {
      // Seamless horizontal wrap across [rx, rx + rw) with integer loop cycles + flapping silhouette
      const dir = r3 < 0.25 ? -1 : 1;
      const baseX = r0 * rw;
      const xOff = ((baseX + dir * speed * phase * rw) % rw + rw) % rw;
      const x = rx + xOff;
      const baseY = ry + rh * (0.15 + 0.70 * r1);
      const y = baseY + Math.sin(TAU * speed * phase + phi) * Math.max(1.5, rh * 0.08);
      const wing = Math.sin(TAU * Math.max(2, speed * 3) * phase + phi * 2);
      // Body pixel
      drawBlock(c, x, y, sz, primary);
      if (wing > 0.25) {
        // Upstroke V/M
        drawBlock(c, x - sz, y - sz, sz, primary);
        drawBlock(c, x + sz, y - sz, sz, primary);
        drawBlock(c, x - sz * 2, y - sz, sz, secondary);
        drawBlock(c, x + sz * 2, y - sz, sz, secondary);
      } else if (wing < -0.25) {
        // Downstroke W
        drawBlock(c, x - sz, y, sz, primary);
        drawBlock(c, x + sz, y, sz, primary);
        drawBlock(c, x - sz * 2, y + sz, sz, secondary);
        drawBlock(c, x + sz * 2, y + sz, sz, secondary);
      } else {
        // Glide
        drawBlock(c, x - sz, y, sz, primary);
        drawBlock(c, x + sz, y, sz, primary);
        drawBlock(c, x - sz * 2, y, sz, secondary);
        drawBlock(c, x + sz * 2, y, sz, secondary);
      }
    } else if (kind === "firefly") {
      // Slow figure-8 drift with glowing pulse & automatic img.emit
      const cx = rx + rw * (0.08 + 0.84 * r0);
      const cy = ry + rh * (0.10 + 0.80 * r1);
      const ax = Math.max(3, rw * (0.05 + 0.07 * r3));
      const ay = Math.max(2, rh * (0.05 + 0.06 * r4));
      const ang = TAU * speed * phase + phi;
      const x = cx + Math.sin(ang) * ax;
      const y = cy + Math.sin(ang * 2) * ay;
      const pulse = 0.5 + 0.5 * Math.sin(TAU * Math.max(1, speed * 2) * phase + phi * 2.5);
      if (pulse < 0.22) continue;
      const bright = pulse > 0.65;
      const emitSetting = opts.emit ?? true;
      const emitStr = emitSetting === false ? 0 : typeof emitSetting === "number" ? emitSetting : 1;
      const emitVal = Math.min(255, Math.round((bright ? 245 : 140) * emitStr));
      drawBlock(c, x, y, sz, bright ? cols[cols.length - 1] : cols[0], emitVal);
      if (bright && pulse > 0.85 && cols.length > 1) {
        // Subtle 1-pixel warm halo dot beside peak pulse
        drawBlock(c, x + sz, y, sz, cols[0], Math.round(emitVal * 0.45));
      }
    } else {
      // Fish: closed elliptical swim path with tail flick oriented along velocity
      const cx = rx + rw * (0.15 + 0.70 * r0);
      const cy = ry + rh * (0.20 + 0.60 * r1);
      const ax = Math.max(5, rw * (0.10 + 0.14 * r3));
      const ay = Math.max(2, rh * (0.06 + 0.08 * r4));
      const ang = TAU * speed * phase + phi;
      const x = cx + Math.cos(ang) * ax;
      const y = cy + Math.sin(ang) * ay;
      const dir = -Math.sin(ang) >= 0 ? 1 : -1; // d/dt cos(ang) = -sin(ang)
      const flick = Math.sin(TAU * Math.max(3, speed * 5) * phase + phi) > 0 ? 1 : 0;
      drawBlock(c, x + dir * sz, y, sz, secondary); // head
      drawBlock(c, x, y, sz, primary);              // mid body
      drawBlock(c, x - dir * sz, y, sz, primary);   // tail root
      drawBlock(c, x - dir * sz * 2, y + (flick ? -sz : sz), sz, secondary); // flicking tail fin
    }
  }
}

export type MarkKind = "footprint" | "drag" | "scorch" | "splash" | "crater";
export interface MarkEvent {
  at: number[];
  frame: number;
  kind?: MarkKind;
  dir?: number | [number, number];
  size?: number;
  key?: string;
  emit?: boolean;
}

export interface MarksOpts {
  kind?: MarkKind;
  keys?: string | string[];
  shade?: number | boolean;
  life?: number;
  fade?: number;
  loop?: boolean;
  view?: Perspective;
  size?: number;
  step?: number;
}

export const MARKS_OPTS = ["kind", "keys", "shade", "life", "fade", "loop", "view", "size", "step"];

function darkenAt(c: AtmosphereCanvas, x: number, y: number, steps: number, explicitCol?: Color, emitVal = 0): void {
  const xi = Math.round(x), yi = Math.round(y);
  const cur = c.get(xi, yi);
  if (explicitCol !== undefined) {
    c.plot(xi, yi, explicitCol);
  } else {
    if (cur === TRANSPARENT) return;
    const info = c.pal.rampOf(cur);
    let next: Color;
    if (info) {
      next = info.ramp[Math.max(0, info.index - steps)];
    } else {
      const mul = Math.pow(0.76, steps);
      next = pack(
        Math.round((cur >>> 24) * mul),
        Math.round(((cur >>> 16) & 255) * mul),
        Math.round(((cur >>> 8) & 255) * mul),
        cur & 255,
      );
    }
    c.plot(xi, yi, next);
  }
  if (emitVal > 0) {
    const ix = xi + c.ox, iy = yi + c.oy;
    if (ix >= 0 && ix < c.img.w && iy >= 0 && iy < c.img.h) {
      const em = c.img.emit ?? (c.img.emit = new Uint8Array(c.img.w * c.img.h));
      const idx = iy * c.img.w + ix;
      if (emitVal > em[idx]) em[idx] = emitVal;
    }
  }
}

function projectMark(at: number[], view?: Perspective): [number, number, number] {
  if (!view) return [at[0], at[1], 1];
  const z = at[1];
  const up = at.length >= 3 ? at[2] : 0;
  const [sx, sy] = view.ground(at[0], z, up);
  const sc = Math.max(0.4, Math.min(3, view.scale(z) / 20));
  return [sx, sy, sc];
}

/**
 * Draw deterministic accumulated ground marks (footprints, weapon drags, scorch marks, splashes, craters)
 * up to `c.frame`. Works in both 2D scenes and HD-2D scenes (via `view: perspective(...)`), staying 100%
 * seekable/pure so every frame renders identically in any order.
 */
export function drawMarks(
  c: AtmosphereCanvas,
  eventsInput: MarkEvent[] | ((f: number) => MarkEvent | MarkEvent[] | { at?: number[]; air?: boolean; dir?: string } | null | undefined),
  opts: MarksOpts = {},
): void {
  const defaultKind: MarkKind = opts.kind ?? "footprint";
  const life = opts.life ?? Infinity;
  const fade = Math.max(0, opts.fade ?? 4);
  const loop = !!opts.loop;
  const shadeSteps = opts.shade === false ? 0 : typeof opts.shade === "number" ? Math.max(1, Math.round(opts.shade)) : 1;
  const cols = opts.keys ? resolveKeys(opts.keys, c.pal, []) : [];
  const baseSize = Math.max(0.5, opts.size ?? 1);
  const step = Math.max(1, Math.round(opts.step ?? 1));
  const curF = c.frame;
  const totalF = Math.max(1, c.frames || 1);

  // Collect mark events deterministically
  const events: MarkEvent[] = [];
  if (Array.isArray(eventsInput)) {
    for (const e of eventsInput) if (e && Array.isArray(e.at) && e.at.length >= 2) events.push(e);
  } else if (typeof eventsInput === "function") {
    const maxF = loop && Number.isFinite(life) ? totalF - 1 : curF;
    for (let f = 0; f <= maxF; f += step) {
      const res = eventsInput(f);
      if (!res) continue;
      const arr = Array.isArray(res) ? res : [res];
      for (const item of arr) {
        if (!item || !Array.isArray(item.at) || item.at.length < 2) continue;
        if ("air" in item && item.air) continue; // skip airborne frames from route()!
        events.push({
          at: item.at,
          frame: "frame" in item && typeof item.frame === "number" && !("name" in item) ? item.frame : f,
          kind: "kind" in item ? (item.kind as MarkKind | undefined) : undefined,
          dir: "dir" in item && (typeof item.dir === "number" || Array.isArray(item.dir)) ? item.dir : undefined,
          size: "size" in item && typeof item.size === "number" ? item.size : undefined,
          key: "key" in item && typeof item.key === "string" ? item.key : undefined,
          emit: "emit" in item ? Boolean(item.emit) : undefined,
        });
      }
    }
  } else {
    throw new PxError("marks(events, opts?): events must be an array of { at, frame, kind? } or a function/route (f) => event");
  }

  let prevDrag: [number, number] | undefined;
  let prevDragFrame = -999;

  for (let ei = 0; ei < events.length; ei++) {
    const ev = events[ei];
    let age = curF - ev.frame;
    if (age < 0) {
      if (loop && Number.isFinite(life) && totalF > 1) age += totalF;
      else continue;
    }
    if (age > life) continue;

    // Fade opacity in the tail of `life` (using deterministic ordered Bayer dither)
    let alpha = 1;
    if (Number.isFinite(life) && fade > 0 && age > life - fade) {
      alpha = Math.max(0, (life - age) / fade);
    }
    if (alpha <= 0) continue;

    const kind = ev.kind ?? defaultKind;
    const [sx, sy, vScale] = projectMark(ev.at, opts.view);
    const s = Math.max(1, Math.round(baseSize * (ev.size ?? 1) * vScale));
    const explicit = ev.key ? (c.pal.resolve(ev.key) ?? undefined) : (cols.length ? cols[0] : undefined);
    const bright = cols.length > 1 ? cols[cols.length - 1] : undefined;

    const plotMark = (x: number, y: number, extraShade = 0, colOverride?: Color, emitVal = 0) => {
      const xi = Math.round(x), yi = Math.round(y);
      if (alpha < 1 && bayer(xi, yi) >= alpha) return;
      darkenAt(c, xi, yi, shadeSteps + extraShade, colOverride ?? explicit, emitVal);
    };

    if (kind === "footprint") {
      // Alternate left/right boot slightly across perpendicular axis
      const side = (ei & 1) ? 1 : -1;
      let nx = 0, ny = 1;
      if (Array.isArray(ev.dir) && ev.dir.length >= 2) {
        const dl = Math.hypot(ev.dir[0], ev.dir[1]) || 1;
        nx = -ev.dir[1] / dl; ny = ev.dir[0] / dl;
      } else if (typeof ev.dir === "number") {
        const r = (ev.dir * Math.PI) / 180;
        nx = -Math.sin(r); ny = Math.cos(r);
      }
      const fx = sx + nx * side * Math.max(1, s * 0.9);
      const fy = sy + ny * side * Math.max(0.5, s * 0.5);
      for (let dy = 0; dy < s; dy++) {
        for (let dx = 0; dx < Math.max(2, s + 1); dx++) {
          plotMark(fx + dx - 1, fy + dy);
        }
      }
    } else if (kind === "drag") {
      if (prevDrag && Math.abs(ev.frame - prevDragFrame) <= step * 2) {
        const dx = sx - prevDrag[0], dy = sy - prevDrag[1];
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
        for (let k = 0; k <= steps; k++) {
          const px = prevDrag[0] + (dx * k) / steps;
          const py = prevDrag[1] + (dy * k) / steps;
          for (let oy = 0; oy < s; oy++) plotMark(px, py + oy, oy === 0 ? 1 : 0);
        }
      } else {
        plotMark(sx, sy, 1);
      }
      prevDrag = [sx, sy];
      prevDragFrame = ev.frame;
    } else if (kind === "scorch") {
      const rx = Math.max(2, Math.round(s * 3.5));
      const ry = Math.max(2, Math.round(s * 2.0));
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const d = Math.hypot(dx / rx, dy / ry);
          if (d > 1) continue;
          if (d > 0.65 && bayer(Math.round(sx + dx), Math.round(sy + dy)) > (1 - d) / 0.35) continue;
          const hot = age <= 2 && d < 0.42 && (ev.emit ?? true);
          const col = hot && bright ? bright : explicit;
          plotMark(sx + dx, sy + dy, d < 0.5 ? 1 : 0, col, hot ? Math.round(220 * (1 - age / 3)) : 0);
        }
      }
    } else if (kind === "splash") {
      const grow = Math.min(2, age);
      const rx = Math.max(2, s * 2 + grow);
      const ry = Math.max(1, Math.round(rx * 0.55));
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const d = Math.hypot(dx / rx, dy / ry);
          if (d >= 0.65 && d <= 1.05) plotMark(sx + dx, sy + dy, 0, bright ?? explicit);
        }
      }
    } else if (kind === "crater") {
      const rx = Math.max(2, Math.round(s * 3.0));
      const ry = Math.max(2, Math.round(s * 1.8));
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const d = Math.hypot(dx / rx, dy / ry);
          if (d > 1.05) continue;
          if (d < 0.62) plotMark(sx + dx, sy + dy, 1);
          else if (dy > 0 && bright) plotMark(sx + dx, sy + dy, 0, bright);
          else plotMark(sx + dx, sy + dy, 0);
        }
      }
    }
  }
}
