// Live viewer server: watch art files (or a whole folder of *.px.js), rebuild with traces, push
// updates over SSE, and accept visual annotations/pins via POST /api/feedback.
import { existsSync, readdirSync, readFileSync, statSync, unwatchFile, watchFile } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type PxError, wrap } from "../core/errors.ts";
import type { BuildOut } from "../core/build.ts";
import { Img } from "../core/image.ts";
import type { Frame } from "../core/trace.ts";
import type { AssetDef } from "../core/model.ts";
import type { Project } from "../core/project.ts";
import { FeedbackError, type FeedbackInput, writeFeedback } from "./feedback.ts";
import { loadProject } from "./load.ts";
import { enableGpu, gpuStats, isGpuActive } from "./gpu.ts";
import { writeOutputs, written } from "./output.ts";
import { encodePng } from "./png.ts";
import { frameCount, frameTime } from "./shot.ts";

/**
 * An animated asset whose loop holds more pixels than this (frames x w x h; a 1920x1080 scene's 484
 * frames hold 1e9) is long: its frames are built when the page asks for them, one at a time, and a
 * save doesn't build or write them all. The rest come whole with the asset, as PNGs.
 */
const LONG = 1 << 24;
/** Frames the page plays of a loop at most (frames() keeps 600). */
const MAX_FRAMES = 600;
/**
 * A painting step of more bytes than this goes as the picture after it, a PNG, and the page finds
 * what it changed (a 1920x1080 scene's mesh(): 16.6 MB of changes, a PNG of 154 kB).
 */
const BIG_STEP = 1 << 18;
const MAX_FEEDBACK_BYTES = 16 << 20;

export interface ServeOptions {
  port?: number;
  /** Listen interface (default `"127.0.0.1"`; pass `"0.0.0.0"` for LAN access). */
  host?: string;
  /** Also write outputs (PNGs, previews) on every build; default `<file dir>/out` (or `<folder>/out`). false = off. */
  out?: string | false;
  preview?: boolean;
  /** Enable optional GPU acceleration (kept warm across live reloads); string selects an adapter filter. */
  gpu?: boolean | string;
  log?: (line: string) => void;
}

interface AssetInfo {
  /** Unique viewer ID: asset name, or `<stem>:<name>` when two files in a served folder define the same name. */
  name: string;
  /** Source file basename when serving a folder. */
  file?: string;
  /** True when another file in the served folder defines the same asset name. */
  dup?: boolean;
  kind: string;
  part: boolean;
  w?: number;
  h?: number;
  hash?: string;
  steps?: number;
  /** Image differs from the previous build. */
  changed: boolean;
  /** Its own definition text changed (not just something it uses). */
  edited: boolean;
  error?: ErrInfo;
}

interface ErrInfo {
  message: string;
  loc?: string;
}

interface State {
  version: number;
  file: string;
  folder?: boolean;
  time: string;
  ms: number;
  error?: ErrInfo;
  assets: AssetInfo[];
  sheets: string[];
  /** the 3D files export3d wrote that /3d shows (.glb, .ply) */
  models: string[];
  /** Active GPU adapter kept warm across live reloads, when `--gpu` is enabled. */
  gpu?: string;
  /** True when POST /api/feedback can write to `<out>/_feedback/`. */
  canFeedback: boolean;
  errors: ErrInfo[];
}

const here = dirname(fileURLToPath(import.meta.url));
const viewerDir = join(here, "..", "viewer");

function errInfo(e: PxError): ErrInfo {
  return { message: e.message, loc: e.loc };
}

/** Text fingerprint of an asset's own definition (items, options, palette), ignoring locations. */
function fingerprint(def: AssetDef): string {
  return JSON.stringify([def.opts, def.items, def.pal.table(), def.pal.ramps], (k, v) =>
    k === "loc" ? undefined : typeof v === "function" ? String(v) : v);
}

function b64(a: Uint32Array): string {
  return Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
}

/** The painting steps for the page: the pixels each changed, or, a big one, the picture after it (see BIG_STEP). */
function stepsOut(steps: Frame[]) {
  const size = (f: Frame) => (f.full ?? f.changes)?.byteLength ?? 0, big = steps.some((f) => size(f) > BIG_STEP);
  let pic: Uint32Array | undefined;
  return steps.map((f) => {
    if (big) {
      if (f.full) pic = f.full.slice();
      else if (f.changes && pic) for (let j = 0; j < f.changes.length; j += 2) pic[f.changes[j]] = f.changes[j + 1];
    }
    const png = big && pic && size(f) > BIG_STEP ? encodePng(new Img(f.w, f.h, pic)).toString("base64") : undefined;
    return {
      label: f.label, loc: f.loc, w: f.w, h: f.h, png,
      full: f.full && !png ? b64(f.full) : undefined,
      changes: f.changes && !png ? b64(f.changes) : undefined,
    };
  });
}

/** An animated asset's frame count on the page, and whether its loop is long (see LONG); undefined for a still one. */
function loopOf(p: Project, name: string, b: BuildOut): { n: number; long: boolean } | undefined {
  if (!b.anim) return undefined;
  const n = Math.min(MAX_FRAMES, frameCount(p, name));
  return { n, long: n * b.img.w * b.img.h > LONG };
}

const ART_FILE_RE = /\.px\.[jt]s$/;
const stemOf = (f: string) => basename(f).replace(/\.px\.[jt]s$/, "");

interface EntryRef {
  project: Project;
  assetName: string;
  file: string;
}

export function serve(target: string, opts: ServeOptions = {}): Promise<{ url: string; close: () => void }> {
  const abs = resolve(target);
  const isDir = existsSync(abs) && statSync(abs).isDirectory();
  if (opts.gpu) {
    enableGpu({ adapter: typeof opts.gpu === "string" ? opts.gpu : undefined });
  }
  const root = isDir ? abs : dirname(abs);
  const label = isDir ? basename(abs) + "/" : basename(abs);
  const out = opts.out === false ? undefined : opts.out ?? join(root, "out");
  const feedbackOut = out ?? join(root, "out");
  const log = opts.log ?? ((l: string) => console.log(l));
  const clients = new Set<ServerResponse>();
  let entries = new Map<string, EntryRef>();
  let state: State = {
    version: 0, file: label, ...(isDir ? { folder: true } : {}), time: "", ms: 0,
    assets: [], sheets: [], models: [], canFeedback: true, errors: [],
  };
  const hashes = new Map<string, string>();
  const fps = new Map<string, string>();
  let watched = new Set<string>();
  let timer: NodeJS.Timeout | undefined;

  const broadcast = () => {
    const msg = `event: build\ndata: ${JSON.stringify(state)}\n\n`;
    for (const c of clients) c.write(msg);
  };

  const discoverFiles = (): string[] => {
    if (!isDir) return [abs];
    return readdirSync(abs)
      .filter((f) => ART_FILE_RE.test(f) && !f.startsWith("._vs_"))
      .sort()
      .map((f) => join(abs, f));
  };

  const rebuild = () => {
    const t0 = performance.now();
    const gpuLabel = isGpuActive() ? `${gpuStats.adapter} (${gpuStats.backend})` : undefined;
    const next: State = {
      version: state.version + 1,
      file: label,
      ...(isDir ? { folder: true } : {}),
      time: new Date().toLocaleTimeString(),
      ms: 0,
      assets: [],
      sheets: [],
      models: [],
      ...(gpuLabel ? { gpu: gpuLabel } : {}),
      canFeedback: true,
      errors: [],
    };
    const nextEntries = new Map<string, EntryRef>();
    const watchFiles = new Set<string>(isDir ? [abs] : [abs]);
    const artFiles = discoverFiles();
    const loaded: { file: string; base: string; project?: Project; error?: ErrInfo }[] = [];

    for (const f of artFiles) {
      watchFiles.add(f);
      try {
        const p = loadProject(f, { trace: true });
        for (const dep of p.files) watchFiles.add(dep);
        loaded.push({ file: f, base: basename(f), project: p });
      } catch (e) {
        loaded.push({ file: f, base: basename(f), error: errInfo(wrap(e)) });
      }
    }

    // In folder mode, skip files that another loaded file in the folder includes (avoid duplicating kits/libs)
    const includedElsewhere = new Set<string>();
    if (isDir) {
      for (const item of loaded) {
        if (!item.project) continue;
        for (const dep of item.project.files) {
          const rd = resolve(dep);
          if (rd !== resolve(item.file)) includedElsewhere.add(rd);
        }
      }
    }
    const activeLoaded = isDir
      ? loaded.filter((item) => !includedElsewhere.has(resolve(item.file)))
      : loaded;

    // Count asset names across active files in folder mode so collisions get `<stem>:<name>` IDs
    const nameCounts = new Map<string, number>();
    if (isDir) {
      for (const item of activeLoaded) {
        if (!item.project) continue;
        const ownOrder = item.project.order.filter((n) => !item.project!.included.has(n));
        for (const n of ownOrder) nameCounts.set(n, (nameCounts.get(n) ?? 0) + 1);
      }
    }

    const long: string[] = [];
    const models = new Set<string>();

    for (const item of activeLoaded) {
      if (item.error) {
        if (!isDir) next.error = item.error;
        else next.errors.push({ message: `${item.base}: ${item.error.message}`, loc: item.error.loc });
        continue;
      }
      const project = item.project!;
      const order = isDir ? project.order.filter((n) => !project.included.has(n)) : project.order;
      if (isGpuActive()) project.preMarchAssets(order);
      const fileLong: string[] = [];

      for (const name of order) {
        const def = project.assets.get(name)!;
        const dup = isDir && (nameCounts.get(name) ?? 0) > 1;
        const id = dup ? `${stemOf(item.file)}:${name}` : name;
        const fp = fingerprint(def);
        const info: AssetInfo = {
          name: id,
          ...(isDir ? { file: item.base } : {}),
          ...(dup ? { dup: true } : {}),
          kind: def.kind,
          part: /(^|\.)_/.test(name),
          changed: false,
          edited: fps.size > 0 && fps.get(id) !== fp,
        };
        fps.set(id, fp);
        nextEntries.set(id, { project, assetName: name, file: item.base });
        try {
          const b = project.build(name);
          info.w = b.img.w;
          info.h = b.img.h;
          const loop = loopOf(project, name, b);
          if (loop?.long) {
            long.push(id);
            fileLong.push(name);
          }
          info.hash = !loop
            ? b.img.hash()
            : loop.long
              ? `${b.img.hash()}@${next.version}`
              : project.frames(name).map((f) => f.img.hash() + f.ms).join("|");
          info.steps = b.trace?.frames.length ?? 0;
          info.changed = hashes.get(id) !== info.hash;
          hashes.set(id, info.hash);
        } catch (e) {
          info.error = errInfo(wrap(e));
          info.changed = true;
          hashes.delete(id);
        }
        next.assets.push(info);
      }

      for (const s of project.sheets) next.sheets.push(isDir ? `${stemOf(item.file)}:${s.name}` : s.name);
      if (out) {
        const only = fileLong.length ? written(project).filter((n) => !fileLong.includes(n)) : undefined;
        const r = writeOutputs(project, out, { preview: opts.preview, only });
        for (const e of r.errors) {
          if (!next.assets.some((a) => a.error?.message === e.message)) next.errors.push(errInfo(e));
        }
        for (const m of project.models) {
          for (const f of [...(m.as.includes("glb") ? [`${m.name}.glb`] : []), ...(m.as.includes("ply") ? [m.frames ? `${m.name}_0.ply` : `${m.name}.ply`] : [])]) {
            if (existsSync(join(out, f))) models.add(f);
          }
        }
      }
    }

    next.models = [...models];
    watch([...watchFiles]);
    entries = nextEntries;
    next.ms = Math.round(performance.now() - t0);
    state = next;
    const bad = next.error ? 1 : next.assets.filter((a) => a.error).length + next.errors.length;
    const changed = next.assets.filter((a) => a.changed && !a.error).map((a) => a.name);
    log(`[pxl] v${next.version} ${next.ms}ms: ${next.assets.length} assets` +
      (isDir ? ` (${activeLoaded.length} files)` : "") +
      `, ${bad} error(s)` +
      (gpuLabel && next.version === 1 ? ` [gpu: ${gpuLabel}, warm]` : "") +
      (changed.length && state.version > 1 ? `, changed: ${changed.slice(0, 8).join(" ")}${changed.length > 8 ? " …" : ""}` : "") +
      (long.length && next.version === 1 ? `\n  long loops, built a frame at a time as the page shows them${out ? ` and not written on save (pxl build --only ${long.join(",")})` : ""}: ${long.join(" ")}` : "") +
      (next.error ? `\n  ${next.error.message}` : ""));
    broadcast();
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 60);
  };

  // Polling watch: survives editors that replace files on save.
  function watch(files: string[]) {
    const nextSet = new Set(files.filter((f) => !f.startsWith("<")));
    for (const f of watched) if (!nextSet.has(f)) unwatchFile(f);
    for (const f of nextSet) if (!watched.has(f)) watchFile(f, { interval: 150 }, (a, b) => { if (a.mtimeMs !== b.mtimeMs) schedule(); });
    watched = nextSet;
  }

  const assetPayload = (id: string, withFrames: boolean) => {
    const ref = entries.get(id);
    if (!ref) return undefined;
    const { project, assetName } = ref;
    const def = project.assets.get(assetName);
    if (!def) return undefined;
    let b: BuildOut;
    try { b = project.build(assetName); } catch { return undefined; }
    const tl = b.anim, loop = loopOf(project, assetName, b);
    return {
      name: id, kind: def.kind, w: b.img.w, h: b.img.h, loc: def.loc,
      ...(isDir ? { file: ref.file } : {}),
      palette: def.pal.table(),
      layers: b.layers.map((l) => l.name),
      image: encodePng(b.guide ?? b.img).toString("base64"),
      anim: tl && loop ? {
        ms: Array.from({ length: loop.n }, (_, i) => tl.durations?.[i] ?? tl.step),
        images: withFrames && !loop.long ? project.frames(assetName, 0, loop.n).map((f) => encodePng(f.img).toString("base64")) : undefined,
      } : undefined,
      frames: stepsOut(withFrames ? b.trace?.frames ?? [] : []),
    };
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    try {
      if (url.pathname === "/") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(readFileSync(join(viewerDir, "index.html")));
      } else if (url.pathname === "/3d") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(readFileSync(join(viewerDir, "3d.html")));
      } else if (url.pathname.startsWith("/files/") && out && state.models.includes(decodeURIComponent(url.pathname.slice(7)))) {
        res.writeHead(200, { "content-type": url.pathname.endsWith(".glb") ? "model/gltf-binary" : "application/octet-stream", "cache-control": "no-store" });
        res.end(readFileSync(join(out, decodeURIComponent(url.pathname.slice(7)))));
      } else if (url.pathname === "/app.js") {
        const src = readFileSync(join(viewerDir, "app.ts"), "utf8");
        res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
        res.end(stripTypeScriptTypes(src, { mode: "strip" }));
      } else if (url.pathname === "/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
        res.write(`event: build\ndata: ${JSON.stringify(state)}\n\n`);
        clients.add(res);
        req.on("close", () => clients.delete(res));
      } else if (url.pathname === "/api/state") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(state));
      } else if (url.pathname === "/api/asset") {
        const p = assetPayload(url.searchParams.get("name") ?? "", url.searchParams.get("frames") !== "0");
        res.writeHead(p ? 200 : 404, { "content-type": "application/json" });
        res.end(JSON.stringify(p ?? { error: "not found" }));
      } else if (url.pathname === "/api/frame") {
        const id = url.searchParams.get("name") ?? "", i = Number(url.searchParams.get("i"));
        const ref = entries.get(id);
        if (!ref) { res.writeHead(404); res.end("not found"); return; }
        const t = frameTime(ref.project, ref.assetName, i), png = encodePng(ref.project.build(ref.assetName, 0, t).img);
        ref.project.forget(ref.assetName, t);
        res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
        res.end(png);
      } else if (url.pathname === "/api/feedback" && req.method === "POST") {
        const chunks: Buffer[] = [];
        let size = 0;
        let aborted = false;
        req.on("data", (d: Buffer) => {
          size += d.length;
          if (size > MAX_FEEDBACK_BYTES) {
            aborted = true;
            res.writeHead(413, { "content-type": "application/json" });
            res.end(JSON.stringify({ error: "feedback payload too large" }));
            req.destroy();
          } else {
            chunks.push(d);
          }
        });
        req.on("end", () => {
          if (aborted) return;
          const reply = (code: number, j: unknown) => {
            res.writeHead(code, { "content-type": "application/json" });
            res.end(JSON.stringify(j));
          };
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as FeedbackInput;
            if (!body || typeof body.asset !== "string" || !body.asset) {
              reply(400, { error: "feedback requires 'asset'" });
              return;
            }
            const ref = entries.get(body.asset);
            if (!ref) {
              reply(404, { error: `unknown asset '${body.asset}'` });
              return;
            }
            const saved = writeFeedback(feedbackOut, ref.project, ref.assetName, body, body.asset);
            log(`[pxl] feedback saved -> ${saved.jsonPath} (${saved.noteCount} notes, ${saved.paintCount} painted px)`);
            reply(200, { ok: true, ...saved });
          } catch (e) {
            if (e instanceof FeedbackError) reply(e.status, { error: e.message });
            else reply(400, { error: e instanceof Error ? e.message : String(e) });
          }
        });
      } else {
        res.writeHead(404);
        res.end("not found");
      }
    } catch (e) {
      res.writeHead(500);
      res.end(String(e));
    }
  });

  const ping = setInterval(() => { for (const c of clients) c.write(": ping\n\n"); }, 15000);

  return new Promise((ok, fail) => {
    server.on("error", fail);
    const host = opts.host ?? "127.0.0.1";
    server.listen(opts.port ?? 4321, host, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : opts.port;
      const shownHost = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
      const url = `http://${shownHost}:${port}/`;
      rebuild();
      ok({
        url,
        close: () => {
          clearInterval(ping);
          clearTimeout(timer);
          for (const f of watched) unwatchFile(f);
          for (const c of clients) c.end();
          server.close();
        },
      });
    });
  });
}
