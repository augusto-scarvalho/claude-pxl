// Builds kept on disk between commands. A build is a function of what it reads: pxl's sources and Node's version (and
// the time zone and language), every file the project loaded (its text as run, its PNGs, palettes, poses), the
// asset's name, seed, time and clock, and the options it read on the way (pxl check's checksOnly, shot --world's whole
// world, a trace). Kept under a key of all of that, a build read back is the build, not a copy that can go stale: for
// art whose builds are each that function. A memo in the art file is covered below; what one build's code writes and
// another's reads (a mask a sprite fills as it draws, a scene draws by) no key holds, and a build found made runs no
// code: the project lets the disk go where it sees the art's state change (below). The
// options are in an entry's name (a check's build beside a shot's), with every option read earlier in the command by
// a build whose code ran, or found made while one's was running (art code may carry another build's pixels in a memo
// of its own), and it is served only where
// they are the same (a 3D figure's frame, which reads none, serves check and shot alike). Only a build whose own work
// took DISK_MS or more, and WORTH ms or more a MiB it takes, is kept (a figure's traced frame, not a thousand 2 ms
// sprites, nor a scene's frame composed of what is kept), or one handed out to workers whatever it took (workers.ts:
// one not found starts them), only one whose every field can
// be written and read back as it was (a relation's functions, a mesh's sun map can't: such a build is made again), and
// none made after a warning its own log lacks (that memo again: the round's bout). Where builds stop being a function
// of the files, the project lets the disk go (load.ts): the art's own Math.random, Date.now, Date(), new Date() or a
// date formatted without a date, a file read once the art file has loaded, and its state changed by a build's code (what
// its top-level names hold, digested before the first build made and again where one would be read back or kept, here or
// by a worker: Project.moved; pxl build --profile names the build and the names; a build that took less than that digest
// isn't kept, as reading it back would cost one). The digest can't see a variable a function closes over, nor what a
// WeakMap or a private field holds. Deflated, in node_modules/.cache/pxl/builds/
// in a checkout, else the system's temp folder (pxl-builds), up to budget() bytes, the least recently used dropped first;
// written aside and renamed into place, so a reader never sees half of one, and one that doesn't read back whole is
// ignored and made again. PXL_CACHE=0 (any command's --no-cache) builds without it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statfsSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, sep } from "node:path";
import { threadId } from "node:worker_threads";
import { deflateSync, inflateSync } from "node:zlib";
import type { BuildOut } from "../core/build.ts";
import { Img } from "../core/image.ts";
import { kept } from "../core/surface.ts";
import type { DiskLog, Project } from "../core/project.ts";

const code = join(import.meta.dirname, ".."), top = join(code, "..");
/** Where the builds are kept. */
export const DIR = existsSync(join(top, "node_modules")) ? join(top, "node_modules", ".cache", "pxl", "builds") : join(tmpdir(), "pxl-builds");
/** (DISK_MS: a build or a trace that took less isn't kept) */
export const DISK_MS = 10;
const WORTH = 300, BUDGET = 512 * 2 ** 20, MAX_ENTRIES = 25_000; // (the budget's floor and flat-dir entry cap)
export const sha1 = (b: string | Uint8Array) => createHash("sha1").update(b).digest("hex");

/** A hash of every file under `dir` and of the Node running it; "" if one changed after `since` (ms). */
export function sourcesOf(dir: string, since = Infinity): string {
  const h = createHash("sha1").update(`${process.version} ${process.platform} ${process.arch}\0`);
  for (const f of (readdirSync(dir, { recursive: true }) as string[]).sort()) {
    const p = join(dir, f), st = statSync(p);
    if (st.mtimeMs > since) return "";
    if (st.isFile()) h.update(f).update("\0").update(readFileSync(p)).update("\0");
  }
  return h.digest("hex");
}
/**
 * pxl's own code: the folder this file is in (src/, or dist/ installed). Edited since this process started, it may
 * not be the code running: then nothing is kept or read back.
 */
let src: string | undefined;
/** That hash of pxl's own code, once a process ("": edited since it started). */
export const pxlSources = () => (src ??= sourcesOf(code, performance.timeOrigin));

/** Cache isolation tag set by src/node/gpu.ts when --gpu / PXL_GPU is active (empty on CPU: identical keys). */
export const gpuTag: { value: () => string } = { value: () => "" };

/**
 * The disk for a project loaded from `files` (p.files, in the order read), `seen` the hash of each as it was read
 * (a file not in it is read now; one not there counts as gone). Undefined: turned off, or pxl changed since it started.
 */
export function diskOf(files: string[], seen: Map<string, string>): Project["disk"] {
  if (process.env.PXL_CACHE === "0" || !pxlSources()) return undefined;
  // (and the time zone and language a date or a number is written in where the art doesn't say)
  const tag = gpuTag.value();
  const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions(), h = createHash("sha1").update(`${src} ${timeZone} ${locale}${tag ? ` ${tag}` : ""}\0`);
  for (const f of files) {
    let b = seen.get(f);
    if (b === undefined) try { b = sha1(readFileSync(f)); } catch { b = "gone"; }
    h.update(`${f}\0${b}\0`);
  }
  const base = h.digest("hex"), at = (k: string, needs: Record<string, boolean>) => `${base}\0${k}\0${JSON.stringify(Object.entries(needs).sort())}`;
  // an entry is named by the options it read too (a check's build beside a full one): looked up by each set of this
  // project's options, the names first (no disk). (file: where an entry is, for the tests)
  return Object.assign({
    has: (k: string, opt: Record<string, boolean>) => {
      const files = (there ??= new Set((() => { try { return readdirSync(DIR); } catch { return []; } })()));
      const o = Object.entries(opt);
      for (let m = 0; m < 1 << o.length; m++) {
        if (files.has(basename(fileOf(at(k, Object.fromEntries(o.filter((_, i) => m & (1 << i)))))))) return true;
      }
      return false;
    },
    get: (k: string, opt: Record<string, boolean>) => {
      const o = Object.entries(opt);
      for (let m = 0; m < 1 << o.length; m++) { const r = get(at(k, Object.fromEntries(o.filter((_, i) => m & (1 << i))))); if (r) return r; }
      return undefined;
    },
    put: (k: string, out: BuildOut, log: DiskLog, ms: number, skip?: (ms: number) => boolean) => { if (ms >= DISK_MS && !skip?.(ms)) put(at(k, log.needs), out, log, ms); },
  }, { file: (k: string, needs = {}) => fileOf(at(k, needs)) });
}

const fileOf = (key: string) => join(DIR, sha1(key));

// What a trace's march finds (surface.ts's kept), beside the builds: under pxl's sources and Node's, the field's key
// and the rays asked, whatever file asks it and whatever else that file holds. Each ray's hit (8 bytes), and at each
// hit its normal (24: the numbers as computed) and which child each of the field's joins took there (a byte each while
// they have fewer than 256 children), deflated. Beside it, when the field's paint functions are pure, what the paint
// gave at each hit (a material and a part as one number, two bytes) under its looks too (sdf.ts's Compiled.looks).
/** The entry's key for a field's key and its rays (undefined: turned off, or pxl changed since it started). */
export const traceKey = (field: string, rays: Float64Array) => {
  if (process.env.PXL_CACHE === "0" || !pxlSources()) return undefined;
  const tag = gpuTag.value();
  return `trace\0${src}\0${tag ? `${tag}\0` : ""}${sha1(field)}\0${sha1(new Uint8Array(rays.buffer))}`;
};
kept.on = () => process.env.PXL_CACHE !== "0";
kept.trace = (field, rays) => {
  const key = traceKey(field, rays);
  if (!key) return undefined;
  const o = get(key)?.out as { t?: unknown; n?: unknown; w?: unknown } | undefined, w = o?.w;
  return {
    t: o?.t instanceof Float64Array ? o.t : undefined, n: o?.n instanceof Float64Array ? o.n : undefined, w: slots(w),
    put: (t, ms, n, w) => { if (ms >= DISK_MS) put(key, { t, n, w: w && narrow(w) } as unknown as BuildOut, { needs: {}, fx: [] }, ms); },
    // (what the paint gave at those hits, beside it: under the paint's looks too, so an edit to a paint function paints
    // again over the hits read back)
    paint: (looks) => {
      const pk = `${key}\0paint\0${sha1(looks)}`, e = get(pk), p = e?.out as { v?: unknown; names?: unknown; base?: unknown } | undefined;
      const names = Array.isArray(p?.names) && p.names.every((s) => typeof s === "string") ? (p.names as string[]) : undefined;
      const v = names && typeof p?.base === "number" ? slots(p.v) : undefined;
      if (v) { paintSaid.back++; paintSaid.saved += e?.ms ?? 0; }
      return {
        v, names: names ?? [], base: typeof p?.base === "number" ? p.base : -1,
        put: (v, names, base, ms) => { if (ms >= DISK_MS) put(pk, { v: narrow(v), names, base } as unknown as BuildOut, { needs: {}, fx: [] }, ms); else { paintSaid.under++; paintSaid.underMs += ms; } },
      };
    },
  };
};
const slots = (w: unknown) => (w instanceof Uint8Array || w instanceof Uint16Array || w instanceof Int32Array ? w : undefined);
/** What the traces' paint did in this thread (pxl build --profile tells it): read back (and the ms making it had taken), made under DISK_MS (nothing kept). */
export const paintSaid = { back: 0, saved: 0, under: 0, underMs: 0 };
/** The same numbers in the fewest bytes a number. */
const narrow = (w: Int32Array) => {
  let lo = 0, hi = 0;
  for (let i = 0; i < w.length; i++) { if (w[i] < lo) lo = w[i]; if (w[i] > hi) hi = w[i]; }
  return lo < 0 ? w : hi < 256 ? Uint8Array.from(w) : hi < 65536 ? Uint16Array.from(w) : w;
};

/**
 * The entries there when this process first looked, and those it wrote since: a build not among them isn't looked
 * for (an open that fails, on each of a big scene's thousand small builds).
 */
let there: Set<string> | undefined;
/** What the store did in this thread (pxl says it, cli.ts and build --profile): builds read back, and asked again after a prune dropped them. */
export const storeSaid = { back: 0, dropped: 0 };
/** The entries prunes dropped, not written again since (.pruned's lines but its first; a name's first 16 characters): read at this thread's first miss. */
let gone: Set<string> | undefined;

/** Entries already touched in this process (avoids redundant utimesSync syscalls on repeated hits). */
const touched = new Set<string>();
function get(key: string): { out: BuildOut; log: DiskLog; ms?: number } | undefined {
  const file = fileOf(key), name = basename(file);
  if (!(there ??= new Set((() => { try { return readdirSync(DIR); } catch { return []; } })())).has(name)) {
    if ((gone ??= new Set((() => { try { return readFileSync(join(DIR, ".pruned"), "utf8").split("\n").slice(1); } catch { return []; } })())).delete(name.slice(0, 16))) storeSaid.dropped++;
    return undefined;
  }
  try {
    const raw = inflateSync(readFileSync(file)), n = raw.readUInt32LE(0), head = JSON.parse(raw.toString("utf8", 4, 4 + n));
    if (head.key !== key) return undefined;
    let at = 4 + n;
    const bufs = (head.sizes as number[]).map((s) => raw.buffer.slice(raw.byteOffset + at, raw.byteOffset + (at += s)));
    if (at !== raw.length) return undefined;
    const out = decode(head.v, bufs) as BuildOut;
    if (!touched.has(name)) { touched.add(name); try { const now = new Date(); utimesSync(file, now, now); } catch { /* its age only orders what's dropped */ } }
    storeSaid.back++;
    return { out, log: head.log, ms: head.ms as number };
  } catch {
    return undefined;
  }
}

let written = 0, looked = false;
function put(key: string, out: BuildOut, log: DiskLog, ms: number): void {
  const bufs: ArrayBufferView[] = [];
  let v: unknown;
  try { v = encode(out, bufs); } catch (e) { if (e === UNSTORABLE) return; throw e; }
  const head = Buffer.from(JSON.stringify({ key, v, sizes: bufs.map((b) => b.byteLength), log, ms })), len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  // worth its bytes: WORTH ms of work a MiB kept (the round's scene frames, 40 ms each to compose again, were three
  // quarters of the bytes, and pushed out the traced parts under them: 295 MiB for the file, 9 without them)
  const maxOut = Number.isFinite(ms) ? Math.floor((ms * 2 ** 20) / WORTH) : Infinity;
  let data: Buffer;
  try {
    data = deflateSync(Buffer.concat([len, head, ...bufs.map((b) => new Uint8Array(b.buffer, b.byteOffset, b.byteLength))]), { level: 1, ...(maxOut < Infinity ? { maxOutputLength: maxOut } : {}) });
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ERR_BUFFER_TOO_LARGE") return;
    throw e;
  }
  if (ms * 2 ** 20 < WORTH * data.length) return;
  const file = fileOf(key), aside = `${file}.${process.pid}-${threadId}.tmp`;
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(aside, data);
    renameSync(aside, file);
    there?.add(basename(file));
  } catch {
    try { unlinkSync(aside); } catch { /* not written */ }
    return;
  }
  // pruned when this process has written an eighth of the budget, and by the first process that writes after ten
  // minutes without (a stat of each entry: 0.1 s at 9000 of them, not paid by every command)
  if (!looked) { looked = true; try { if (Date.now() - statSync(join(DIR, ".pruned")).mtimeMs > 600_000) written = Infinity; } catch { written = Infinity; } }
  if ((written += data.length) > (cap ??= budget()) / 8) prune(cap, DIR, MAX_ENTRIES, 0.85);
}

/**
 * The store's budget: a tenth of the disk's free space, 512 MiB to 2 GiB (one pxl's builds of every example and lib/
 * file, as the tests keep them, take 271 MB; each edit to pxl or to an art file leaves its old builds behind).
 */
export const budget = () => { try { const s = statfsSync(DIR); return Math.min(2 ** 31, Math.max(BUDGET, (s.bavail * s.bsize) / 10)); } catch { return BUDGET; } };
let cap: number | undefined;

/**
 * Down to the budget, the least recently used first (a build read back is touched); and what a killed writer left aside.
 * .pruned says when, how many it dropped (its first line: entries, bytes, the budget, and maxEntries when entry count
 * triggered pruning under the byte budget) and which, with those dropped before and not written since (20,000 at most):
 * a build asked again among them is said (storeSaid). `headroom` (< 1) trims slightly below the limit when triggered
 * so bursts don't re-scan the whole cache directory on every write.
 */
export function prune(cap = budget(), dir = DIR, maxEntries = MAX_ENTRIES, headroom = 1): void {
  written = 0;
  const pre = dir.endsWith(sep) ? dir : dir + sep, note = pre + ".pruned";
  let was: string[] = [];
  try { was = readFileSync(note, "utf8").split("\n").slice(1); } catch { /* none yet */ }
  try { writeFileSync(note, ""); } catch { /* no folder yet */ }
  let names: string[];
  try { names = readdirSync(dir); } catch { return; }
  const now = Date.now(), all: { f: string; t: number; n: number }[] = [];
  let totalBytes = 0, totalEntries = 0;
  for (let i = 0; i < names.length; i++) {
    const f = names[i];
    if (f === ".pruned") continue;
    try {
      const s = statSync(pre + f);
      all.push({ f, t: s.mtimeMs, n: s.size });
      if (!f.endsWith(".tmp")) { totalBytes += s.size; totalEntries++; }
    } catch { /* vanished */ }
  }
  const overBytes = totalBytes > cap, overEntries = totalEntries > maxEntries;
  const targetCap = overBytes ? Math.floor(cap * headroom) : cap;
  const targetEntries = overEntries ? Math.max(1, Math.floor(maxEntries * headroom)) : maxEntries;
  all.sort((a, b) => b.t - a.t);
  let sum = 0, bytes = 0, keptCount = 0;
  const dropped: string[] = [], left = new Set<string>();
  for (let i = 0; i < all.length; i++) {
    const e = all[i], tmp = e.f.endsWith(".tmp");
    if ((overBytes && (sum += e.n) > targetCap) || (!tmp && overEntries && keptCount >= targetEntries) || (tmp && now - e.t > 600_000)) {
      try { unlinkSync(pre + e.f); } catch { continue; /* another process took it */ }
      if (!tmp) { dropped.push(e.f.slice(0, 16)); bytes += e.n; }
    } else { if (!tmp) keptCount++; left.add(e.f.slice(0, 16)); }
  }
  const byEntries = !overBytes && overEntries;
  const headLine = byEntries ? `${dropped.length} ${bytes} ${Math.round(cap)} ${maxEntries}` : `${dropped.length} ${bytes} ${Math.round(cap)}`;
  try { writeFileSync(note, [headLine, ...new Set([...dropped, ...was.filter((f) => !left.has(f))])].slice(0, 20_001).join("\n")); } catch { /* the folder went */ }
}

/**
 * The lines a command ends with (cli.ts): a prune since the last command (in any thread, or another pxl at the same
 * time) that dropped entries, and the builds and traces made again here that one had dropped.
 */
export function storeLines(): string[] {
  const out: string[] = [], { dropped } = storeSaid;
  storeSaid.dropped = 0;
  if (process.env.PXL_CACHE === "0") return out;
  try {
    const note = join(DIR, ".pruned"), t = statSync(note).mtimeMs;
    if (t >= saidAt) {
      saidAt = t + 1;
      const [n, bytes, cap, byEntries] = readFileSync(note, "utf8").split("\n", 1)[0].split(" ").map(Number);
      if (n > 0) out.push(byEntries
        ? `store: past its ${byEntries}-entry limit, the ${n} builds and traces least used dropped (${Math.round(bytes / 2 ** 20)} MB)`
        : `store: past its budget of ${Math.round(cap / 2 ** 20)} MB (a tenth of the free disk, 512 MB to 2 GB), the ${n} builds and traces least used dropped (${Math.round(bytes / 2 ** 20)} MB)`);
    }
  } catch { /* nothing kept yet */ }
  if (dropped) out.push(`store: ${dropped} build${dropped > 1 ? "s and traces" : " or trace"} it had kept made again, dropped since to keep within its budget (${Math.round(budget() / 2 ** 20)} MB: a tenth of the free disk, 512 MB to 2 GB)`);
  return out;
}
let saidAt = performance.timeOrigin;

// ---------------------------------------------------------------- a build as data and back
// Every value as it was: numbers (NaN, -0 too), undefined, holes, the order of keys, the objects shared within it
// (one image as the build's and its layer's), images as Img, typed arrays, Sets and Maps. Anything else (a function,
// a class of its own, a getter, a frozen object, two typed arrays on one buffer) throws UNSTORABLE: not kept.
const UNSTORABLE = new Error("unstorable");
const TYPED = ["Uint8Array", "Int8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array"];
type Typed = new (b: ArrayBuffer) => ArrayBufferView;

export function encode(root: unknown, bufs: ArrayBufferView[]): unknown {
  const refs = new Map<object, number>(), buffers = new Set<ArrayBufferLike>();
  const own = (o: object) => {
    if (!Object.isExtensible(o) || Object.getOwnPropertySymbols(o).length) throw UNSTORABLE;
    const d = Object.getOwnPropertyDescriptors(o), out: [string, unknown][] = [];
    for (const k of Object.keys(d)) {
      const p = d[k];
      if (!("value" in p) || !p.enumerable || !p.writable || !p.configurable) throw UNSTORABLE;
      out.push([k, enc(p.value)]);
    }
    return out;
  };
  const enc = (v: unknown): unknown => {
    if (v === null || typeof v === "string" || typeof v === "boolean") return v;
    if (typeof v === "number") return Number.isFinite(v) && !Object.is(v, -0) ? v : ["n", Object.is(v, -0) ? "-0" : String(v)];
    if (v === undefined) return ["u"];
    if (typeof v !== "object") throw UNSTORABLE;
    const r = refs.get(v);
    if (r !== undefined) return ["r", r];
    refs.set(v, refs.size);
    const proto = Object.getPrototypeOf(v);
    if (ArrayBuffer.isView(v)) {
      const name = (v.constructor as { name: string }).name;
      if (!TYPED.includes(name) || v.constructor !== (globalThis as Record<string, unknown>)[name] || !(v.buffer instanceof ArrayBuffer) || v.byteOffset || v.byteLength !== v.buffer.byteLength || buffers.has(v.buffer)) throw UNSTORABLE;
      buffers.add(v.buffer);
      return ["t", name, bufs.push(v) - 1];
    }
    if (proto === Img.prototype) return ["i", own(v)];
    if (Array.isArray(v)) {
      // (an array of any realm: the art file's run in a context of their own)
      if (!Array.isArray(proto) || !Object.isExtensible(v) || Object.getOwnPropertySymbols(v).length) throw UNSTORABLE;
      const out: unknown[] = [];
      let holes = 0;
      for (let i = 0; i < v.length; i++) out.push(i in v ? enc(v[i]) : (holes++, ["h"]));
      if (Object.getOwnPropertyNames(v).length !== v.length - holes + 1) throw UNSTORABLE;
      return ["a", out];
    }
    if ((proto === Set.prototype || proto === Map.prototype) && !Object.getOwnPropertyNames(v).length && Object.isExtensible(v))
      return proto === Set.prototype ? ["s", [...(v as Set<unknown>)].map(enc)] : ["m", [...(v as Map<unknown, unknown>)].map(([k, x]) => [enc(k), enc(x)])];
    if (proto === null) return ["O", own(v)];
    if (Object.getPrototypeOf(proto) === null && proto.constructor?.name === "Object") return ["o", own(v)];
    throw UNSTORABLE;
  };
  return enc(root);
}

export function decode(root: unknown, bufs: ArrayBuffer[]): unknown {
  const refs: unknown[] = [];
  const reg = <T>(o: T) => (refs.push(o), o);
  const fill = (o: object, props: [string, unknown][]) => {
    for (const [k, x] of props) Object.defineProperty(o, k, { value: dec(x), enumerable: true, writable: true, configurable: true });
    return o;
  };
  const dec = (x: unknown): unknown => {
    if (!Array.isArray(x)) return x;
    const [tag, a, b] = x;
    switch (tag) {
      case "u": return undefined;
      case "n": return a === "-0" ? -0 : Number(a);
      case "r": return refs[a];
      case "t": return reg(new ((globalThis as unknown as Record<string, Typed>)[a])(bufs[b]));
      case "i": return fill(reg(Object.create(Img.prototype)), a);
      case "o": return fill(reg({}), a);
      case "O": return fill(reg(Object.create(null)), a);
      case "a": { const o = reg([] as unknown[]); for (const y of a) { if (Array.isArray(y) && y[0] === "h") o.length++; else o.push(dec(y)); } return o; }
      case "s": { const o = reg(new Set()); for (const y of a) o.add(dec(y)); return o; }
      case "m": { const o = reg(new Map()); for (const [k, y] of a) o.set(dec(k), dec(y)); return o; }
    }
    throw new Error(`not a kept build (${tag})`);
  };
  return dec(root);
}
