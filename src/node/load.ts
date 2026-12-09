// Loads art files (.js or .ts) into a Project by running them in a vm sandbox whose globals
// are the DSL. Each load gets a fresh context, so reloading after an edit is clean.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { Session } from "node:inspector";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import * as vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { PxError, distance, wrap } from "../core/errors.ts";
import { toHex } from "../core/color.ts";
import type { Palette } from "../core/palette.ts";
import { Project, type ProjectOptions } from "../core/project.ts";
import { Sdf } from "../core/sdf.ts";
import { decodePng } from "./png.ts";
import { type ModelSplatOpts, loadModelSource, sampleModelSplats } from "./model3d.ts";
import { diskOf, sha1 } from "./store.ts";
import "./pure.ts"; // (pure(): the bare scope its functions are rebuilt in)
import "./threads.ts"; // (a pure field's march on more threads)

/**
 * A fresh context whose globals are the DSL. Not contextified: its global object is an ordinary one,
 * so an art file's own hot loops reading globals (Math, its helpers) run at full speed (a figure drawn
 * of 14k samples took 150 ms through the contextified one's interceptors).
 */
function sandbox(env: Record<string, unknown>, impure: () => void, name?: string): vm.Context {
  const ctx = vm.createContext(vm.constants.DONT_CONTEXTIFY, { name });
  Object.assign(ctx, env, { console });
  // its own dice and clock say they were used (store.ts: its builds are then no function of the files): Math.random,
  // Date.now, Date() and a new Date() without a date, a date formatted without one
  const { Math: M, Date: D, Intl: I } = vm.runInContext("({ Math, Date, Intl })", ctx);
  const told = (f: (...a: unknown[]) => unknown, when = (_: unknown[]) => true) => function (this: unknown, ...a: unknown[]) { if (when(a)) impure(); return f.apply(this, a); };
  const dated = (a: unknown[]) => a[0] === undefined, F = I.DateTimeFormat.prototype, format = Object.getOwnPropertyDescriptor(F, "format")!.get!;
  M.random = told(M.random);
  D.now = told(D.now);
  F.formatToParts = told(F.formatToParts, dated);
  Object.defineProperty(F, "format", { get() { return told(format.call(this), dated); } });
  const clock: object = new Proxy(D, { apply: (t, s, a) => (impure(), Reflect.apply(t, s, a)), construct: (t, a, n) => (a.length || impure(), Reflect.construct(t, a, n)) });
  D.prototype.constructor = clock;
  ctx.Date = clock;
  return ctx;
}

/**
 * What the art's top-level names hold, a digest each (Project.state): its const, let and class names (V8's inspector
 * reads them once) and its var and function ones (its global's own, not the DSL's), each value walked through arrays,
 * typed arrays and their buffers, Maps, Sets and every object's own fields, a function and a prototype by which one it
 * is. Not seen: a variable a function closes over, what a WeakMap or a private field holds, a getter's value.
 */
function stateOf(ctx: vm.Context, name: string, env: Record<string, unknown>): () => Record<string, string> {
  const s = new Session();
  let id = 0, names: string[] = [], ok = false;
  s.connect();
  s.on("Runtime.executionContextCreated", ({ params: { context: c } }) => { if (c.name === name) id = c.id; });
  s.post("Runtime.enable");
  s.post("Runtime.disable");
  s.post("Runtime.globalLexicalScopeNames", { executionContextId: id }, (e, r) => { if (!e && r) { names = r.names; ok = true; } });
  s.disconnect();
  // (the inspector gave no answer for this context: its state can't be read, a change each time, so nothing is kept)
  if (!id || !ok) return () => ({ "(unreadable)": `${++unread}` });
  const read = vm.runInContext(`() => [${names.join()}]`, ctx) as () => unknown[], lexical = names.length;
  names.push(...Object.keys(ctx).filter((k) => !(k in env) && k !== "console" && k !== "Date"));
  // (one that can't be read, a proxy's trap throwing: a change each time, so nothing is kept)
  return () => { try { const d = digests([...read(), ...names.slice(lexical).map((k) => ctx[k])]); return Object.fromEntries(names.map((n, i) => [n, d[i]])); } catch { return { "(unreadable)": `${++unread}` }; } };
}
let contexts = 0, unread = 0;
const ids = new WeakMap<object, number>(), TAG = Object.prototype.toString, ENTRIES = Map.prototype.entries, VALUES = Set.prototype.values;
let idsMade = 0;
const idOf = (o: object) => ids.get(o) ?? (ids.set(o, ++idsMade), idsMade);
/** A sha1 of each value (an object met again in it is the place it was first met). */
function digests(vs: unknown[]): string[] {
  const seen = new Map<object, number>(), num = new Float64Array(8192);
  let h = createHash("sha1"), s = "", n = 0;
  const flush = () => { if (s) { h.update(s); s = ""; } if (n) { h.update(new Uint8Array(num.buffer, 0, n * 8)); n = 0; } };
  const push = (str: string) => { s += str; if (s.length >= 16384) flush(); };
  // Internal pxl SDF AST nodes are plain data literals with no getters; walk their fields directly to avoid descriptor overhead.
  const walkPlain = (o: Record<string, unknown>): void => {
    push("{0;");
    for (const k of Object.keys(o)) { push(`"${k.length}:${k};`); walk(o[k]); }
    push("}");
  };
  const walk = (v: unknown): void => {
    if (typeof v === "number") { s += "n"; num[n++] = v; if (n === num.length || s.length >= 16384) flush(); return; }
    if (typeof v === "string") { push(`"${v.length}:${v};`); return; }
    if (v === null || (typeof v !== "object" && typeof v !== "function")) { push(`${typeof v}${String(v)};`); return; }
    const hit = seen.get(v);
    if (hit !== undefined) { push(`@${hit};`); return; }
    seen.set(v, seen.size);
    if (typeof v === "function") { push(`f${idOf(v)};`); return; }
    if (v instanceof Sdf) { push("D"); walkPlain(v.node as unknown as Record<string, unknown>); return; }
    if (Array.isArray(v)) { push(`[${v.length};`); for (let i = 0; i < v.length; i++) walk(v[i]); push("]"); return; }
    if (ArrayBuffer.isView(v)) { flush(); h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); push("t;"); return; }
    const t = TAG.call(v);
    if (t === "[object ArrayBuffer]") { flush(); h.update(new Uint8Array(v as ArrayBuffer)); push("t;"); return; }
    if (t === "[object Map]") { push("M"); for (const [k, x] of ENTRIES.call(v as Map<unknown, unknown>)) { walk(k); walk(x); } push("]"); return; }
    if (t === "[object Set]") { push("S"); for (const x of VALUES.call(v as Set<unknown>)) walk(x); push("]"); return; }
    const p = Object.getPrototypeOf(v);
    push(`{${p ? idOf(p) : 0};`);
    for (const k of Object.keys(v)) { const d = Object.getOwnPropertyDescriptor(v, k); if (d && "value" in d) { push(`"${k.length}:${k};`); walk(d.value); } }
    push("}");
  };
  return vs.map((v) => { seen.clear(); walk(v); flush(); const d = h.digest("hex"); h = createHash("sha1"); return d; });
}

function compile(code: string, file: string): string {
  // Type stripping keeps every line and column in place, so error locations stay exact.
  return /\.[cm]?ts$/.test(file) ? stripTypeScriptTypes(code, { mode: "strip" }) : code;
}

/**
 * Load an art file from disk. Throws PxError with a file:line:col location on failure. `read` reads
 * the art files (this one and what it includes): another version of them, e.g. at a git revision.
 */
export function loadProject(file: string, opts: ProjectOptions = {}, read = (abs: string) => readFileSync(abs, "utf8")): Project {
  const p = new Project(opts), env = p.env(), name = `pxl art ${++contexts}`;
  const ctx = sandbox(env, () => p.offDisk(), name);
  // (each file's hash as it was read: the key of the builds kept on disk, store.ts; a file read once the art file has
  // loaded, by code a build runs, is no part of it: then nothing is kept)
  const stack: string[] = [], codes = new Map<string, string>(), seen = new Map<string, string>();
  let loaded = false;
  const late = () => { if (loaded) p.offDisk(); };
  // a file in locations: its path from the main file's folder ("kit.px.js", "../nature/kit.px.js": two kits apart)
  const home = dirname(resolve(file));
  p.short = (abs) => { const r = relative(home, abs); return isAbsolute(r) ? abs.replace(/^.*[\\/]/, "") : r.split(sep).join("/"); };
  // each file's include paths, its names (`as`) with each: one file reached by two paths runs once under the same names
  // (replaying its palette/look3d additions when included with palette: true); else both are said where top-level names clash
  // (a file that sets no palette draws in its includer's: once only where that is the same one)
  type OnceEntry = { had: Palette; usedIncluderPal: boolean; assetCount: number; addedKeys: Record<string, string>; addedRamps: string[]; addedLook?: { light?: number[]; mats?: Record<string, unknown> } };
  const reached = new Map<string, string[]>(), once = new Map<string, OnceEntry>(), onceByFile = new Map<string, OnceEntry>();
  const run = (path: string, ns?: string, sharePal = false) => {
    const abs = resolve(path), k = `${abs}\n${ns}`, had = p.pal;
    // Exact (file + namespace) match, or a pure palette/style/profile file (no defined assets) shared across namespaces
    const was = once.get(k) ?? (sharePal && onceByFile.get(abs)?.assetCount === 0 ? onceByFile.get(abs) : undefined);
    if (stack.includes(abs)) throw new PxError(`include cycle: ${[...stack, abs].join(" -> ")}`);
    if (ns !== undefined && was) {
      if (sharePal) {
        if (Object.keys(was.addedKeys).length) p.pal = p.pal.extend(was.addedKeys);
        const newRamps = was.addedRamps.filter((r) => !p.pal.ramps.includes(r));
        if (newRamps.length) p.pal = p.pal.withRamps(newRamps);
        if (was.addedLook) p.look3d = { ...p.look3d, ...(was.addedLook.light ? { light: was.addedLook.light } : {}), ...(was.addedLook.mats ? { mats: was.addedLook.mats } : {}) };
        return;
      }
      if (!was.usedIncluderPal || was.had === had) return;
    }
    const prevKeys = new Map(had.keys), prevOwn = had.own(), prevRamps = new Set(had.ramps), prevLook = p.look3d;
    const prevAssets = p.order.length + p.sheets.length + p.models.length;
    const way = `${[...stack, abs].map((f) => p.short(f)).join(" -> ")}${ns ? ` (as "${ns.slice(0, -1)}")` : ""}${sharePal || (ns === undefined && stack.length) ? " (its palette into the includer's)" : ""}`;
    reached.set(abs, [...(reached.get(abs) ?? []), way]);
    let code: string;
    try { code = read(abs); } catch {
      throw new PxError(`cannot read art file '${abs}'`, p.callerLoc());
    }
    p.addFile(abs);
    codes.set(abs, code);
    seen.set(abs, sha1(code));
    stack.push(abs);
    try {
      vm.runInContext(compile(code, abs), ctx, { filename: abs });
    } catch (e) {
      // Included files run in one shared scope: say so instead of JavaScript's bare redeclaration, when the
      // file compiles on its own (the clash is with another file's name); a name declared twice within
      // this file is its own error, with its line
      const alone = () => { try { new vm.Script(compile(code, abs)); return true; } catch { return false; } };
      if ((e as Error)?.name === "SyntaxError" && /has already been declared/.test((e as Error).message) && stack.length > 1 && alone()) {
        const ways = reached.get(abs)!;
        if (ways.length > 1) throw new PxError(`${p.short(abs)}: ${(e as Error).message}: the file is reached by two include paths, ${ways.at(-2)} and ${ways.at(-1)}, and runs at each (a file runs once where both include it under the same names, \`as\`, its palette its own); include it under the same names in both, or once`);
        throw new PxError(`${p.short(abs)}: ${(e as Error).message}. Included files share one scope for top-level names, so each const/let/function name can be declared in only one of them; rename it in one file`);
      }
      throw syntaxAware(e, abs, p, env);
    } finally {
      stack.pop();
    }
    if (ns !== undefined) {
      const addedKeys: Record<string, string> = {};
      if (p.pal !== had) {
        const nowOwn = p.pal.own();
        for (const [key, col] of p.pal.keys) if (prevKeys.get(key) !== col || (!prevOwn.has(key) && nowOwn.has(key))) addedKeys[key] = toHex(col);
      }
      const addedRamps = p.pal.ramps.filter((r) => !prevRamps.has(r));
      const addedLook = p.look3d !== prevLook ? p.look3d : undefined;
      const entry: OnceEntry = { had, usedIncluderPal: p.pal === had, assetCount: p.order.length + p.sheets.length + p.models.length - prevAssets, addedKeys, addedRamps, addedLook };
      once.set(k, entry);
      if (!onceByFile.has(abs)) onceByFile.set(abs, entry);
    }
  };
  const near =(path: string) => {
    if (isAbsolute(path)) return path;
    // Files are read while the art file runs; drawing functions run later, at build time.
    if (!stack.length) throw new PxError(`'${path}' is read while the art file loads: call use(), pose(), motion(), bvh(), model3d.load() or png at the top of the file, not inside a drawing function`);
    return resolve(dirname(stack[stack.length - 1]), path);
  };
  p.includeHook = (path, ns, sharePal) => { late(); run(near(path), ns, sharePal); };
  p.scope = (code) => { late(); return vm.runInContext(code, ctx); };
  p.pngHook = (path) => {
    late();
    const abs = near(path);
    let bytes: Buffer;
    try { bytes = readFileSync(abs); } catch { throw new PxError(`cannot read '${abs}'`); }
    p.addFile(abs); // the live viewer rebuilds when it changes
    seen.set(abs, sha1(bytes));
    try { return decodePng(bytes); } catch (e) { throw new PxError(`${abs}: ${(e as Error).message}`); }
  };
  // (counted while it isn't there too: the build writes it, and what watches p.files sees it come)
  p.whereHook = (path) => { late(); const abs = near(path); p.addFile(abs); return { abs, there: existsSync(abs) }; };
  p.readHook = (path) => {
    late();
    const abs = near(path);
    try {
      const text = readFileSync(abs, "utf8");
      p.addFile(abs); // the live viewer rebuilds when it changes
      seen.set(abs, sha1(text));
      return text;
    } catch {
      throw new PxError(`cannot read '${abs}'`);
    }
  };
  p.binHook = (path) => {
    late();
    const abs = near(path);
    try {
      const bytes = readFileSync(abs);
      p.addFile(abs);
      seen.set(abs, sha1(bytes));
      return bytes;
    } catch {
      throw new PxError(`cannot read '${abs}'`);
    }
  };
  const modelCache = new Map<string, ReturnType<typeof loadModelSource>>();
  p.model3dLoadHook = (path, opts) => {
    late();
    const abs = near(path);
    const o = (opts ?? {}) as { up?: "y" | "z"; clip?: string | number; t?: number; phase?: number };
    const cacheKey = `${abs}|${o.up ?? ""}`;
    let src = modelCache.get(cacheKey);
    if (!src) {
      try {
        const bytes = readFileSync(abs);
        p.addFile(abs);
        seen.set(abs, sha1(bytes));
      } catch {
        throw new PxError(`cannot read '${abs}'`);
      }
      src = loadModelSource(abs, o.up ? { up: o.up } : {});
      modelCache.set(cacheKey, src);
    }
    return src;
  };
  p.model3dHook = (path, opts) => {
    const o = (opts ?? {}) as ModelSplatOpts;
    const src = p.model3dLoadHook!(path, o as Record<string, unknown>);
    const model = src.eval({ up: o.up, clip: o.clip, t: o.t, phase: o.phase });
    return sampleModelSplats(model, o);
  };
  try { run(file); p.loaded(); } catch (e) { throw hiding(e, ctx, env); }
  loaded = true;
  warnHiding(p, ctx, env, codes);
  // (not for edit and inspect, whose reads of each build, p.reads, a build read back wouldn't give)
  if (!p.early && !opts.where) { p.disk = diskOf(p.files, seen); p.state = stateOf(ctx, name, env); }
  return p;
}

/** Load art source from a string (tests, embedding). `name` appears in error locations. */
export function loadSource(src: string, name = "art.px.js", opts: ProjectOptions = {}): Project {
  const p = new Project(opts), env = p.env();
  const ctx = sandbox(env, () => p.offDisk());
  p.addFile(name);
  try {
    vm.runInContext(compile(src, name), ctx, { filename: name });
  } catch (e) {
    throw hiding(syntaxAware(e, name, p, env), ctx, env);
  }
  warnHiding(p, ctx, env, new Map([[name, src]]));
  return p;
}

/** The DSL globals the art file's top-level names hide (a name still uninitialized when it failed is declared too). */
function hidden(ctx: vm.Context, env: Record<string, unknown>): string[] {
  return Object.keys(env).filter((n) => { try { return vm.runInContext(n, ctx) !== env[n]; } catch { return true; } });
}
/**
 * A load that failed may have called the file's own helper where it meant pxl's (a top-level `post`
 * hides post(): "item 2 is undefined"): name the globals the art file's top-level names hide.
 */
function hiding(e: unknown, ctx: vm.Context, env: Record<string, unknown>): unknown {
  if (!(e instanceof PxError)) return e;
  const hid = hidden(ctx, env);
  if (hid.length) {
    e.detail += ` (the art file's top level declares ${hid.map((n) => `'${n}'`).join(", ")}, hiding pxl's ${hid.map((n) => `${n}()`).join(", ")} wherever the file calls ${hid.length > 1 ? "them" : "it"}: if it meant pxl's, rename the file's)`;
    e.message = e.format();
  }
  return e;
}

/**
 * Said when the file loads, not only after a failure: a top-level name that hides a DSL global (a
 * helper `pose` in a file that later wants pose()). Its place: the first top-level line declaring it.
 */
function warnHiding(p: Project, ctx: vm.Context, env: Record<string, unknown>, codes: Map<string, string>): void {
  for (const n of hidden(ctx, env)) {
    const decl = new RegExp(`^(?:(?:const|let|var)\\s(?:.*[\\s,])?${n}\\s*=(?![=>])|(?:async\\s+)?(?:function\\*?|class)\\s+${n}\\b)`);
    let loc: string | undefined;
    for (const [f, code] of codes) {
      const i = code.split("\n").findIndex((l) => decl.test(l));
      if (i >= 0) { loc = `${p.short(f)}:${i + 1}`; break; }
    }
    p.warn(`globals: the art file's top level declares '${n}', hiding pxl's ${n}() in this file and the files it includes: rename the file's (e.g. '${n}2' or a longer name)`, loc);
  }
}

function syntaxAware(e: unknown, file: string, p: Project, env: Record<string, unknown>): PxError {
  const err = wrap(e, (s) => p.locFromStack(s));
  // a name the file calls that is no global: the DSL global it begins with ("palette": pal), or one a letter off
  // ("sprit"); not didYouMean's 2 letters, which named one for a part's own constants (W: own, HEAD: road)
  const un = (e as Error)?.name === "ReferenceError" && /^(\w+) is not defined$/.exec(err.detail)?.[1];
  if (un) {
    const g = Object.keys(env), near = g.filter((k) => k.length > 2 && un.startsWith(k)).sort((a, b) => b.length - a.length)[0] ?? g.find((k) => distance(un, k) === 1);
    if (near) { err.detail += ` (did you mean '${near}'?)`; err.message = err.format(); }
  }
  // SyntaxErrors put the location in the first stack line ("file:line"): the file's own, also when an
  // include called it (the call stack's place would be the include's line)
  if ((!err.loc || (e as Error)?.name === "SyntaxError") && typeof e === "object" && e && "stack" in e) {
    const m = new RegExp(escape(file) + ":(\\d+)").exec(String((e as Error).stack));
    if (m) err.loc = `${p.short(file)}:${m[1]}`;
    err.message = err.format();
  }
  return err;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
