// pxl live viewer. Served type-stripped as /app.js; no imports, no build step.

interface ErrInfo { message: string; loc?: string }
interface AssetInfo { name: string; file?: string; dup?: boolean; kind: string; part: boolean; w?: number; h?: number; hash?: string; steps?: number; changed: boolean; edited: boolean; error?: ErrInfo }
interface State { version: number; file: string; folder?: boolean; time: string; ms: number; error?: ErrInfo; assets: AssetInfo[]; sheets: string[]; models: string[]; gpu?: string; canFeedback?: boolean; errors: ErrInfo[] }
/** A painting step: the pixels it changed, all of them (the first), or, a big one, the picture after it as a PNG. */
interface FrameJ { label: string; loc?: string; w: number; h: number; full?: string; changes?: string; png?: string }
/** image and anim.images are PNGs in base64; a long loop's frames come from /api/frame as the page plays them. */
interface AssetJ { name: string; kind: string; w: number; h: number; loc?: string; palette: Record<string, string>; layers: string[]; image: string; frames: FrameJ[]; anim?: { ms: number[]; images?: string[] } }
interface Frame { label: string; loc?: string; w: number; h: number; full?: Uint32Array; changes?: Uint32Array }
interface Pic { w: number; h: number; data: Uint32Array }
/** A frame of the loop: its pixels once fetched (dropped again when far from the one shown), `bad` when the server couldn't build it. */
interface AnimFrame { ms: number; pic?: Pic; bad?: boolean }
interface Loaded { j: AssetJ; hash?: string; version?: number; frames: Frame[]; final: Pic; marks: Map<number, Pic>; memo?: { n: number; pic: Pic }; rev: Map<number, string>; anim: AnimFrame[] }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const view = $<HTMLCanvasElement>("view");
const g = view.getContext("2d")!;
const slider = $<HTMLInputElement>("slider");

let state: State | undefined;
let sel: string | undefined;
let cur: Loaded | undefined;
let step = 0;
let playing = false;
let zoom = 0; // 0 = fit
let pan = { x: 0, y: 0 };
let hover: { x: number; y: number } | undefined;
const thumbs = new Map<string, string>(); // name -> hash rendered
let checker: CanvasPattern | undefined;
/** The anim frame last drawn, kept on screen while the next one is fetched. */
let held: Pic | undefined;
/** The asset whose frame is being fetched (one at a time: the server builds each when asked). */
let loading: Loaded | undefined;

// ---------------------------------------------------------------- annotate & gallery state
interface AnnNote { x: number; y: number; text: string }
interface AnnData { w: number; h: number; marks: Uint32Array; notes: AnnNote[]; history: Uint32Array[]; palHexes: Set<string> }
const MARKUP_COLORS = ["#ff3366", "#33e6ff", "#ffee33", "#55ff66"];
let annotating = false;
let galleryMode = false;
let annTool: "brush" | "note" | "erase" = "brush";
let brushHex = MARKUP_COLORS[0];
let brushIsPal = false;
const annStore = new Map<string, AnnData>();
function annFor(a: Loaded): AnnData {
  let d = annStore.get(a.j.name);
  if (!d || d.w !== a.j.w || d.h !== a.j.h) {
    d = { w: a.j.w, h: a.j.h, marks: new Uint32Array(a.j.w * a.j.h), notes: [], history: [], palHexes: new Set() };
    annStore.set(a.j.name, d);
  }
  return d;
}
function hexToU32(h: string): number {
  return parseInt(h.slice(1).padEnd(8, "f"), 16) >>> 0;
}
function screenToPx(clientX: number, clientY: number, pic: Pic): { x: number; y: number } | undefined {
  const r = stage.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = view.width, H = view.height;
  const fit = Math.max(1, Math.min(48, Math.floor(Math.min((W - 40) / pic.w, (H - 40) / pic.h))));
  const z = zoom || fit;
  const ox = Math.floor((W - pic.w * z) / 2 + pan.x * dpr), oy = Math.floor((H - pic.h * z) / 2 + pan.y * dpr);
  const x = Math.floor(((clientX - r.left) * dpr - ox) / z);
  const y = Math.floor(((clientY - r.top) * dpr - oy) / z);
  if (x < 0 || y < 0 || x >= pic.w || y >= pic.h) return undefined;
  return { x, y };
}
function stampBrush(d: AnnData, x: number, y: number, col: number, sz: number): void {
  const r0 = -Math.floor((sz - 1) / 2), r1 = r0 + sz;
  for (let dy = r0; dy < r1; dy++) {
    for (let dx = r0; dx < r1; dx++) {
      const px = x + dx, py = y + dy;
      if (px >= 0 && py >= 0 && px < d.w && py < d.h) d.marks[py * d.w + px] = col;
    }
  }
}
async function marksToPngB64(d: AnnData): Promise<string> {
  const off = new OffscreenCanvas(d.w, d.h);
  off.getContext("2d")!.putImageData(toImageData({ w: d.w, h: d.h, data: d.marks }), 0, 0);
  const blob = await off.convertToBlob({ type: "image/png" });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

// ---------------------------------------------------------------- decoding

function u32(b64: string): Uint32Array {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Uint32Array(u8.buffer);
}

function toImageData(p: Pic): ImageData {
  const id = new ImageData(p.w, p.h);
  const d = id.data;
  for (let i = 0; i < p.data.length; i++) {
    const c = p.data[i];
    d[i * 4] = c >>> 24; d[i * 4 + 1] = (c >>> 16) & 255; d[i * 4 + 2] = (c >>> 8) & 255; d[i * 4 + 3] = c & 255;
  }
  return id;
}

/** Each picture once on a canvas of its own, to draw (an HD frame is 2 million pixels to convert). */
const canvases = new WeakMap<Pic, OffscreenCanvas>();
function canvasOf(p: Pic): OffscreenCanvas {
  let off = canvases.get(p);
  if (!off) {
    off = new OffscreenCanvas(p.w, p.h);
    off.getContext("2d")!.putImageData(toImageData(p), 0, 0);
    canvases.set(p, off);
  }
  return off;
}

/** A PNG decoded by the browser into pixels (a part-clear pixel's color may come back a level off: the canvas keeps it premultiplied). */
async function fromPng(src: Blob): Promise<Pic> {
  const bmp = await createImageBitmap(src, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const off = new OffscreenCanvas(bmp.width, bmp.height), c = off.getContext("2d")!;
  c.drawImage(bmp, 0, 0);
  bmp.close();
  const d = c.getImageData(0, 0, off.width, off.height).data, data = new Uint32Array(off.width * off.height);
  for (let i = 0; i < data.length; i++) data[i] = ((d[i * 4] << 24) | (d[i * 4 + 1] << 16) | (d[i * 4 + 2] << 8) | d[i * 4 + 3]) >>> 0;
  const pic = { w: off.width, h: off.height, data };
  canvases.set(pic, off);
  return pic;
}
const png64 = (s: string) => fromPng(new Blob([Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))], { type: "image/png" }));

function hex(c: number): string {
  return "#" + (c >>> 8).toString(16).padStart(6, "0") + ((c & 255) === 255 ? "" : (c & 255).toString(16).padStart(2, "0"));
}

/** Image after step n, rebuilt from the nearest checkpoint. */
function picAt(a: Loaded, n: number): Pic {
  if (!a.frames.length) return a.final;
  n = Math.max(0, Math.min(n, a.frames.length - 1));
  if (a.memo?.n === n) return a.memo.pic; // (every redraw asks again: a hover, a zoom)
  let k = n;
  while (k > 0 && !a.marks.has(k)) k--;
  let pic = a.marks.get(k);
  if (!pic) {
    const f = a.frames[0];
    pic = { w: f.w, h: f.h, data: f.full ? f.full.slice() : new Uint32Array(f.w * f.h) };
    a.marks.set(0, { ...pic, data: pic.data.slice() });
  } else pic = { ...pic, data: pic.data.slice() };
  for (let i = k + 1; i <= n; i++) {
    const f = a.frames[i];
    if (f.full) pic = { w: f.w, h: f.h, data: f.full.slice() };
    else if (f.changes) for (let j = 0; j < f.changes.length; j += 2) pic.data[f.changes[j]] = f.changes[j + 1];
    if (i % 32 === 0 && !a.marks.has(i)) a.marks.set(i, { ...pic, data: pic.data.slice() });
  }
  a.memo = { n, pic };
  return pic;
}

// ---------------------------------------------------------------- loading

async function fetchAsset(name: string, frames: boolean): Promise<AssetJ | undefined> {
  const r = await fetch(`/api/asset?name=${encodeURIComponent(name)}&frames=${frames ? 1 : 0}`);
  return r.ok ? (r.json() as Promise<AssetJ>) : undefined;
}

async function select(name: string, opts: { play?: boolean; keepStep?: boolean } = {}): Promise<void> {
  const info = state?.assets.find((a) => a.name === name);
  sel = name;
  localStorage.setItem("pxl.sel", name);
  renderList();
  if (!info || info.error) {
    cur = undefined;
    renderSteps();
    draw();
    return;
  }
  const j = await fetchAsset(name, true);
  if (!j || sel !== name) return;
  const frames: Frame[] = j.frames.map((f) => ({ label: f.label, loc: f.loc, w: f.w, h: f.h, full: f.full ? u32(f.full) : undefined, changes: f.changes !== undefined ? u32(f.changes) : undefined }));
  if (j.frames.some((f) => f.png)) await unpack(j.frames, frames);
  const rev = new Map<number, string>();
  for (const [k, v] of Object.entries(j.palette)) {
    const c = parseInt(v.slice(1).padEnd(8, "f"), 16) >>> 0;
    if (!rev.has(c) || /[A-Za-z]/.test(k)) rev.set(c, k);
  }
  const prevStep = step, prevLen = cur?.frames.length ?? 0;
  const anim: AnimFrame[] = (j.anim?.ms ?? []).map((ms) => ({ ms }));
  const images = Promise.all((j.anim?.images ?? []).map(async (s, i) => { anim[i].pic = await png64(s); }));
  const final = await png64(j.image);
  await images;
  if (sel !== name) return;
  cur = { j, hash: info.hash, version: state?.version, frames, final, marks: new Map(), rev, anim };
  animAt = 0;
  held = undefined;
  slider.max = String(Math.max(0, frames.length - 1));
  step = opts.play ? 0 : opts.keepStep && prevStep < prevLen - 1 ? Math.min(prevStep, frames.length - 1) : frames.length - 1;
  renderSteps();
  renderPalette();
  setStep(step);
  if (opts.play) play(true);
  pump();
}

/**
 * Steps sent as the picture after them (PNG): their pixels, and what they changed from the picture
 * before (for the highlight), as the replay reads the others.
 */
async function unpack(js: FrameJ[], frames: Frame[]): Promise<void> {
  const pics = await Promise.all(js.map((f) => (f.png ? png64(f.png) : undefined)));
  let prev: Uint32Array | undefined; // the picture after the step before, our own copy
  frames.forEach((f, i) => {
    const pic = pics[i];
    if (pic) {
      if (prev?.length === pic.data.length) {
        let n = 0;
        for (let k = 0; k < prev.length; k++) if (prev[k] !== pic.data[k]) n++;
        const ch = new Uint32Array(2 * n);
        for (let k = 0, o = 0; k < prev.length; k++) if (prev[k] !== pic.data[k]) { ch[o++] = k; ch[o++] = pic.data[k]; }
        f.changes = ch;
      }
      f.full = pic.data;
      prev = pic.data.slice();
    } else if (f.full) prev = f.full.slice();
    else if (f.changes && prev) for (let k = 0; k < f.changes.length; k += 2) prev[f.changes[k]] = f.changes[k + 1];
  });
}

// ---------------------------------------------------------------- list

function renderList(): void {
  const box = $("assets");
  const q = ($<HTMLInputElement>("filter")).value.trim().toLowerCase();
  box.innerHTML = "";
  if (!state) return;
  const cur = state;
  const groups: [string, AssetInfo[]][] = cur.folder
    ? [...new Map(cur.assets.map((a) => [a.file ?? "", cur.assets.filter((x) => (x.file ?? "") === (a.file ?? ""))]))]
    : [
        ["scenes", cur.assets.filter((a) => a.kind === "scene")],
        ["anims", cur.assets.filter((a) => a.kind === "anim" && !a.part)],
        ["sprites", cur.assets.filter((a) => a.kind === "sprite" && !a.part)],
        ["parts", cur.assets.filter((a) => a.part)],
      ];
  for (const [title, list] of groups) {
    const shown = list.filter((a) => !q || a.name.toLowerCase().includes(q));
    if (!shown.length) continue;
    const h = document.createElement("div");
    h.className = "sect";
    h.textContent = `${title} · ${shown.length}`;
    box.append(h);
    for (const a of shown) {
      const row = document.createElement("div");
      row.className = "row" + (a.name === sel ? " sel" : "");
      const cv = document.createElement("canvas");
      cv.width = 32; cv.height = 32;
      cv.dataset.name = a.name;
      const meta = document.createElement("div");
      meta.innerHTML = `<div class="nm"></div><div class="sz">${a.error ? "error" : `${a.w}×${a.h} · ${a.steps} steps`}</div>`;
      (meta.firstChild as HTMLElement).textContent = a.name;
      row.append(cv, meta);
      if (a.error || (a.changed && state.version > 1)) {
        const dot = document.createElement("span");
        dot.className = "dot " + (a.error ? "err" : "new");
        row.append(dot);
      }
      row.onclick = () => select(a.name);
      box.append(row);
      paintThumb(cv, a);
    }
  }
}

const thumbCache = new Map<string, Pic>();
async function paintThumb(cv: HTMLCanvasElement, a: AssetInfo): Promise<void> {
  if (a.error || !a.hash) return;
  let pic = thumbs.get(a.name) === a.hash ? thumbCache.get(a.name) : undefined;
  if (!pic) {
    const j = await fetchAsset(a.name, false);
    if (!j) return;
    pic = await png64(j.image);
    thumbs.set(a.name, a.hash);
    thumbCache.set(a.name, pic);
  }
  const c = cv.getContext("2d")!;
  c.imageSmoothingEnabled = false;
  const cw = cv.width, ch = cv.height;
  const s = Math.min(cw / pic.w, ch / pic.h);
  const w = pic.w * s, h = pic.h * s;
  c.clearRect(0, 0, cw, ch);
  c.drawImage(canvasOf(pic), (cw - w) / 2, (ch - h) / 2, w, h);
}

// ---------------------------------------------------------------- steps panel

function renderSteps(): void {
  const ol = $("steps");
  ol.innerHTML = "";
  if (!cur) return;
  const frag = document.createDocumentFragment();
  cur.frames.forEach((f, i) => {
    const li = document.createElement("li");
    const none = f.changes && f.changes.length === 0;
    li.className = none ? "none" : "";
    li.title = (f.loc ? f.loc + "\n" : "") + f.label + (none ? "\n(no visible change)" : "");
    li.innerHTML = `<span class="i">${i}</span><span class="l"></span>`;
    (li.lastChild as HTMLElement).textContent = f.label;
    li.onclick = () => { play(false); setStep(i); };
    frag.append(li);
  });
  ol.append(frag);
}

function renderPalette(): void {
  const box = $("pal");
  box.innerHTML = "";
  if (!cur) return;
  for (const [k, v] of Object.entries(cur.j.palette)) {
    const s = document.createElement("span");
    s.style.background = v;
    s.textContent = k;
    s.title = `${k} ${v} (click in annotate mode to paint with this color)`;
    if (annotating && brushIsPal && brushHex.toLowerCase() === v.slice(0, 7).toLowerCase()) s.classList.add("pick");
    s.onclick = () => {
      if (!annotating) setAnnotate(true);
      brushHex = v.slice(0, 7);
      brushIsPal = true;
      setAnnTool("brush");
      renderMarkupSwatches();
      renderPalette();
    };
    box.append(s);
  }
}

function renderMarkupSwatches(): void {
  const box = $("mswatches");
  box.innerHTML = "";
  for (const hexC of MARKUP_COLORS) {
    const b = document.createElement("button");
    b.className = "swbtn" + (!brushIsPal && brushHex === hexC ? " on" : "");
    b.style.background = hexC;
    b.title = `markup ${hexC}`;
    b.onclick = () => { brushHex = hexC; brushIsPal = false; setAnnTool("brush"); renderMarkupSwatches(); renderPalette(); };
    box.append(b);
  }
}
function setAnnTool(t: "brush" | "note" | "erase"): void {
  annTool = t;
  $("tbrush").classList.toggle("on", t === "brush");
  $("tnote").classList.toggle("on", t === "note");
  $("terase").classList.toggle("on", t === "erase");
}
function setAnnotate(on: boolean): void {
  annotating = on;
  if (on) {
    if (galleryMode) setGallery(false);
    play(false);
    if (cur) setStep(cur.frames.length - 1);
  }
  $("anntog").classList.toggle("on", on);
  $("annbar").classList.toggle("on", on);
  renderMarkupSwatches();
  renderPalette();
  draw();
}
function setGallery(on: boolean): void {
  galleryMode = on;
  if (on && annotating) setAnnotate(false);
  $("galtog").classList.toggle("on", on);
  $("gallery").classList.toggle("on", on);
  if (on) renderGallery();
}
function renderGallery(): void {
  const gal = $("gallery");
  gal.innerHTML = "";
  if (!state) return;
  const shown = state.assets.filter((a) => !a.part && !a.error);
  for (const a of shown) {
    const card = document.createElement("div");
    card.className = "gcard";
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 128;
    const nm = document.createElement("div"); nm.className = "gnm"; nm.textContent = a.name;
    const sub = document.createElement("div"); sub.className = "gsub"; sub.textContent = `${a.file ? a.file + " · " : ""}${a.w}×${a.h}`;
    card.append(cv, nm, sub);
    card.onclick = () => { setGallery(false); select(a.name); };
    gal.append(card);
    paintThumb(cv, a);
  }
}

function setStep(n: number): void {
  if (!cur) return draw();
  step = Math.max(0, Math.min(n, Math.max(0, cur.frames.length - 1)));
  slider.value = String(step);
  const ol = $("steps");
  ol.querySelector(".cur")?.classList.remove("cur");
  const li = ol.children[step] as HTMLElement | undefined;
  if (li) { li.classList.add("cur"); li.scrollIntoView({ block: "nearest" }); }
  const f = cur.frames[step];
  const info = $("stepinfo");
  info.innerHTML = f
    ? `step <b>${step}</b>/${cur.frames.length - 1} · <b></b> <span style="opacity:.7"></span>`
    : `${cur.j.name} (no steps)`;
  if (f) {
    (info.children[1] as HTMLElement).textContent = f.label;
    (info.children[2] as HTMLElement).textContent = f.loc ? `@ ${f.loc}` : "";
  }
  draw();
}

// ---------------------------------------------------------------- drawing

function draw(): void {
  const dpr = window.devicePixelRatio || 1;
  const W = Math.floor(view.clientWidth * dpr), H = Math.floor(view.clientHeight * dpr);
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  showError();
  if (!cur) { $("hud").textContent = ""; return; }

  // Annotate mode always shows the finished frame (so painted marks align 1:1 with pixels)
  const pic = annotating
    ? (cur.anim.length > 1 ? cur.anim[animAt]?.pic ?? cur.final : cur.final)
    : onFrames() ? (held = cur.anim[animAt].pic ?? held ?? cur.final) : picAt(cur, step);
  const fit = Math.max(1, Math.min(48, Math.floor(Math.min((W - 40) / pic.w, (H - 40) / pic.h))));
  const z = zoom || fit;
  const ox = Math.floor((W - pic.w * z) / 2 + pan.x * dpr), oy = Math.floor((H - pic.h * z) / 2 + pan.y * dpr);

  // checkerboard, one check per pixel
  g.imageSmoothingEnabled = false;
  checker ??= (() => {
    const c = new OffscreenCanvas(2, 2), x = c.getContext("2d")!;
    x.fillStyle = "#33303f"; x.fillRect(0, 0, 2, 2);
    x.fillStyle = "#2a2735"; x.fillRect(1, 0, 1, 1); x.fillRect(0, 1, 1, 1);
    return g.createPattern(c, "repeat")!;
  })();
  checker.setTransform(new DOMMatrix([z, 0, 0, z, ox, oy]));
  g.fillStyle = checker;
  g.fillRect(ox, oy, pic.w * z, pic.h * z);
  // Onion skin: the previous frame tinted red and the next tinted blue, faint, under this one.
  if (onion() && cur.anim.length > 1) {
    const n = cur.anim.length;
    for (const [d, tint] of [[-1, "#ff5a5a"], [1, "#5aa8ff"]] as const) {
      const p = cur.anim[(animAt + d + n) % n].pic;
      if (!p) continue;
      const ghost = new OffscreenCanvas(p.w, p.h), gc = ghost.getContext("2d")!;
      gc.drawImage(canvasOf(p), 0, 0);
      gc.globalCompositeOperation = "source-atop"; gc.globalAlpha = 0.6; gc.fillStyle = tint; gc.fillRect(0, 0, p.w, p.h);
      g.globalAlpha = 0.35; g.drawImage(ghost, ox, oy, p.w * z, p.h * z); g.globalAlpha = 1;
    }
  }
  g.drawImage(canvasOf(pic), ox, oy, pic.w * z, pic.h * z);

  if (($<HTMLInputElement>("gridtog")).checked && z >= 6) {
    g.beginPath();
    for (let x = 0; x <= pic.w; x++) if (x % 8) { g.moveTo(ox + x * z + 0.5, oy); g.lineTo(ox + x * z + 0.5, oy + pic.h * z); }
    for (let y = 0; y <= pic.h; y++) if (y % 8) { g.moveTo(ox, oy + y * z + 0.5); g.lineTo(ox + pic.w * z, oy + y * z + 0.5); }
    g.strokeStyle = "rgba(0,0,0,.22)"; g.lineWidth = 1; g.stroke();
    g.beginPath();
    for (let x = 0; x <= pic.w; x += 8) { g.moveTo(ox + x * z + 0.5, oy); g.lineTo(ox + x * z + 0.5, oy + pic.h * z); }
    for (let y = 0; y <= pic.h; y += 8) { g.moveTo(ox, oy + y * z + 0.5); g.lineTo(ox + pic.w * z, oy + y * z + 0.5); }
    g.strokeStyle = "rgba(0,0,0,.5)"; g.stroke();
  }

  // highlight what the current step changed: tint + bounding box
  const f = cur.frames[step];
  if (($<HTMLInputElement>("hl")).checked && f?.changes && f.changes.length && step < cur.frames.length - 1 + (playing ? 1 : 0)) {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    g.fillStyle = "rgba(255,180,84,.42)";
    for (let j = 0; j < f.changes.length; j += 2) {
      const i = f.changes[j], x = i % f.w, y = Math.floor(i / f.w);
      g.fillRect(ox + x * z, oy + y * z, z, z);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    g.strokeStyle = "#ffb454"; g.lineWidth = Math.max(1, dpr);
    g.strokeRect(ox + x0 * z - 1.5, oy + y0 * z - 1.5, (x1 - x0 + 1) * z + 3, (y1 - y0 + 1) * z + 3);
  }

  // Overlay painted marks and numbered pins in Annotate Mode
  if (annotating) {
    const d = annFor(cur);
    const mOff = new OffscreenCanvas(d.w, d.h);
    mOff.getContext("2d")!.putImageData(toImageData({ w: d.w, h: d.h, data: d.marks }), 0, 0);
    g.globalAlpha = 0.78;
    g.drawImage(mOff, ox, oy, pic.w * z, pic.h * z);
    g.globalAlpha = 1;
    d.notes.forEach((n, idx) => {
      const px = ox + (n.x + 0.5) * z, py = oy + (n.y + 0.5) * z;
      g.fillStyle = "#ff4466"; g.strokeStyle = "#120e18"; g.lineWidth = Math.max(1.5, dpr);
      g.beginPath(); g.arc(px, py - Math.max(10, 10 * dpr), Math.max(8, 8 * dpr), 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = "#fff"; g.font = `700 ${Math.max(10, 10 * dpr)}px monospace`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(idx + 1), px, py - Math.max(10, 10 * dpr));
    });
  }

  $("hud").textContent = `${cur.j.kind} ${cur.j.name} · ${pic.w}×${pic.h} · ${z}×${zoom ? "" : " (fit)"}` +
    (annotating ? ` · ANNOTATE (${annTool}, shift-drag pan)` : "") +
    (cur.anim.length ? ` · frame ${onFrames() || annotating ? animAt : 0}/${cur.anim.length - 1}${onion() ? " (onion: , . step)" : ""}${loading === cur ? " · building a frame…" : ""}` : "");
  inspect(pic, ox, oy, z, dpr);
}

function inspect(pic: Pic, ox: number, oy: number, z: number, dpr: number): void {
  const box = $("inspect");
  if (!hover) { box.textContent = "hover the image"; return; }
  const x = Math.floor((hover.x * dpr - ox) / z), y = Math.floor((hover.y * dpr - oy) / z);
  if (x < 0 || y < 0 || x >= pic.w || y >= pic.h) { box.textContent = "hover the image"; return; }
  const c = pic.data[y * pic.w + x];
  const key = c === 0 ? "." : cur?.rev.get(c) ?? "?";
  box.innerHTML = `<span class="sw"></span><span>x <b>${x}</b> y <b>${y}</b><br>${c === 0 ? "transparent" : hex(c)} · key <b></b></span>`;
  (box.firstChild as HTMLElement).style.background = c === 0 ? "transparent" : hex(c);
  (box.querySelector("b:last-child") as HTMLElement).textContent = key;
}

function showError(): void {
  const el = $("err");
  const info = state?.assets.find((a) => a.name === sel);
  const err = state?.error ?? info?.error ?? (state?.errors.length ? state.errors[0] : undefined);
  el.style.display = err ? "block" : "none";
  if (err) el.textContent = err.message;
}

// ---------------------------------------------------------------- playback

let last = 0, acc = 0;
function play(on: boolean): void {
  playing = on;
  $("play").textContent = on ? "⏸" : "▶";
  if (on && cur && step >= cur.frames.length - 1) setStep(0);
  last = performance.now();
  acc = 0;
  if (on) requestAnimationFrame(tick);
}

function tick(t: number): void {
  if (!playing || !cur) return;
  const sp = ($<HTMLSelectElement>("speed")).value;
  const n = cur.frames.length;
  const rate = sp === "auto" ? Math.max(8, n / 3) : Number(sp); // auto: whole build in ~3s
  acc += ((t - last) / 1000) * rate;
  last = t;
  if (acc >= 1) {
    const adv = Math.floor(acc);
    acc -= adv;
    if (step + adv >= n - 1) { setStep(n - 1); play(false); return; }
    setStep(step + adv);
  }
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- animation
// Animated assets loop through their frames once the painting replay has reached the end.

let animAt = 0, animTimer = 0;
/** Showing anim frames (not painting steps): the replay is done and animate or onion is on. */
function onFrames(): boolean {
  return !!cur && cur.anim.length > 1 && !playing && step >= cur.frames.length - 1 && ($<HTMLInputElement>("animtog").checked || onion());
}
function onion(): boolean {
  return $<HTMLInputElement>("oniontog").checked;
}
/** Frames advance by themselves; onion skin holds still for stepping with , and . */
function animating(): boolean {
  return onFrames() && $<HTMLInputElement>("animtog").checked && !onion();
}

function animTick(): void {
  clearTimeout(animTimer);
  if (animating()) {
    // a long loop's next frame not here yet: this one holds until it is
    const next = (animAt + 1) % cur!.anim.length, f = cur!.anim[next];
    if (f.pic || f.bad) { animAt = next; draw(); }
    pump();
  }
  const ms = cur?.anim[animAt]?.ms ?? 100;
  animTimer = window.setTimeout(animTick, Math.max(20, ms));
}
animTick();

/** Decoded frames kept, in bytes: a short loop's all (they come with the asset), a long one's next few (8 MB a 1920x1080 frame). */
const KEEP = 64e6;
/**
 * Fetch the frame the page needs most, then the next: the one shown, the few after it, the one
 * before (the onion skin's). The frames furthest from the one shown go when more than KEEP is kept.
 */
async function pump(): Promise<void> {
  const a = cur;
  if (!a || !onFrames() || loading === a) return;
  const n = a.anim.length, px = a.j.w * a.j.h * 4, ahead = Math.max(1, Math.min(n - 2, Math.floor(KEEP / px) - 2));
  const want = [0, ...Array.from({ length: ahead }, (_, d) => d + 1), -1].map((d) => (animAt + d + n) % n);
  const k = want.find((i) => !a.anim[i].pic && !a.anim[i].bad);
  if (k === undefined) return;
  loading = a;
  try {
    const r = await fetch(`/api/frame?name=${encodeURIComponent(a.j.name)}&i=${k}&v=${a.version}`);
    if (r.ok) a.anim[k].pic = await fromPng(await r.blob());
    else a.anim[k].bad = true;
  } catch {
    a.anim[k].bad = true;
  } finally {
    if (loading === a) loading = undefined; // (not the next asset's: one chain of fetches each)
  }
  let kept = a.anim.filter((f) => f.pic).length * px;
  for (let d = Math.floor(n / 2); d > ahead && kept > KEEP; d--)
    for (const i of [(animAt + d) % n, (animAt - d + n) % n])
      if (a.anim[i].pic && !want.includes(i)) { a.anim[i].pic = undefined; kept -= px; }
  if (a !== cur) return;
  if (k === animAt || onion()) draw();
  pump();
}

// ---------------------------------------------------------------- events

function connect(): void {
  const es = new EventSource("/events");
  es.addEventListener("build", (ev) => onBuild(JSON.parse((ev as MessageEvent).data) as State));
  es.onerror = () => { const s = $("status"); s.textContent = "disconnected"; s.className = "pill bad"; };
}

function onBuild(s: State): void {
  const first = !state;
  state = s;
  $("file").textContent = s.file;
  const bad = s.error ? 1 : s.assets.filter((a) => a.error).length + s.errors.length;
  const st = $("status");
  st.textContent = bad ? `${bad} error${bad > 1 ? "s" : ""}` : "ok";
  st.className = "pill " + (bad ? "bad" : "ok");
  $("buildinfo").textContent = `v${s.version} · ${s.ms}ms · ${s.time}`;
  const gi = $("gpuinfo");
  gi.hidden = !s.gpu;
  if (s.gpu) gi.textContent = `GPU: ${s.gpu}`;
  $("three").hidden = !s.models?.length;
  $("galtog").hidden = !s.folder;
  renderList();
  if (galleryMode) renderGallery();

  const follow = ($<HTMLInputElement>("follow")).checked;
  const changed = s.assets.filter((a) => a.changed);
  if (first) {
    const want = localStorage.getItem("pxl.sel");
    const pick = s.assets.find((a) => a.name === want) ?? s.assets.find((a) => a.kind === "scene") ?? s.assets.find((a) => !a.part) ?? s.assets[0];
    if (pick) select(pick.name);
    else draw();
    return;
  }
  if (follow && changed.length) {
    // follow what was edited (errors first), else the selected asset, else the first changed one
    const edited = s.assets.filter((a) => a.edited);
    const target = edited.find((a) => a.error) ?? edited.find((a) => a.name === sel) ?? edited.find((a) => !a.part) ?? edited[0]
      ?? changed.find((a) => a.name === sel) ?? changed.find((a) => !a.part) ?? changed[0];
    select(target.name, { play: !target.error });
  } else if (sel) {
    const info = s.assets.find((a) => a.name === sel);
    if (!info) draw();
    else if (info.hash !== cur?.hash || info.error) select(sel, { keepStep: true });
    else draw();
  }
}

slider.oninput = () => { play(false); setStep(Number(slider.value)); };
$("play").onclick = () => play(!playing);
$("first").onclick = () => { play(false); setStep(0); };
$("last").onclick = () => { play(false); setStep(Infinity); };
$("prev").onclick = () => { play(false); setStep(step - 1); };
$("next").onclick = () => { play(false); setStep(step + 1); };
$("filter").oninput = renderList;
for (const id of ["gridtog", "hl", "animtog", "oniontog"]) $(id).onchange = () => { draw(); pump(); };

const stage = $("stage");
stage.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (!cur) return;
  const dpr = window.devicePixelRatio || 1;
  const pic = picAt(cur, step);
  const fit = Math.max(1, Math.min(48, Math.floor(Math.min((view.width - 40) / pic.w, (view.height - 40) / pic.h))));
  const z = zoom || fit;
  zoom = Math.max(1, Math.min(64, e.deltaY < 0 ? Math.ceil(z * 1.25) : Math.floor(z / 1.25)));
  void dpr;
  draw();
}, { passive: false });
let drag: { x: number; y: number; px: number; py: number } | undefined;
let painting: { erase: boolean } | undefined;
stage.addEventListener("contextmenu", (e) => { if (annotating) e.preventDefault(); });
stage.addEventListener("mousedown", (e) => {
  if (annotating && cur && !e.shiftKey && e.button !== 1) {
    const pic = cur.anim.length > 1 ? cur.anim[animAt]?.pic ?? cur.final : cur.final;
    const pt = screenToPx(e.clientX, e.clientY, pic);
    if (!pt) return;
    const d = annFor(cur);
    if (annTool === "note" && e.button === 0) {
      const text = window.prompt(`Note at (${pt.x}, ${pt.y}):`, "");
      if (text && text.trim()) {
        d.notes.push({ x: pt.x, y: pt.y, text: text.trim() });
        draw();
      }
      return;
    }
    const erase = annTool === "erase" || e.button === 2;
    d.history.push(d.marks.slice());
    if (d.history.length > 30) d.history.shift();
    painting = { erase };
    if (!erase && brushIsPal) d.palHexes.add(brushHex.toLowerCase());
    stampBrush(d, pt.x, pt.y, erase ? 0 : hexToU32(brushHex), Number(($<HTMLSelectElement>("bsize")).value));
    draw();
    return;
  }
  drag = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
});
window.addEventListener("mouseup", () => { drag = undefined; painting = undefined; });
stage.addEventListener("mousemove", (e) => {
  const r = stage.getBoundingClientRect();
  hover = { x: e.clientX - r.left, y: e.clientY - r.top };
  if (painting && cur) {
    const pic = cur.anim.length > 1 ? cur.anim[animAt]?.pic ?? cur.final : cur.final;
    const pt = screenToPx(e.clientX, e.clientY, pic);
    if (pt) {
      const d = annFor(cur);
      stampBrush(d, pt.x, pt.y, painting.erase ? 0 : hexToU32(brushHex), Number(($<HTMLSelectElement>("bsize")).value));
    }
  } else if (drag) {
    pan = { x: drag.px + e.clientX - drag.x, y: drag.py + e.clientY - drag.y };
  }
  draw();
});
$("anntog").onclick = () => setAnnotate(!annotating);
$("galtog").onclick = () => setGallery(!galleryMode);
$("tbrush").onclick = () => setAnnTool("brush");
$("tnote").onclick = () => setAnnTool("note");
$("terase").onclick = () => setAnnTool("erase");
$("annundo").onclick = () => {
  if (!cur) return;
  const d = annFor(cur);
  const prev = d.history.pop();
  if (prev) { d.marks = prev; draw(); }
  else if (d.notes.length) { d.notes.pop(); draw(); }
};
$("annclear").onclick = () => {
  if (!cur) return;
  const d = annFor(cur);
  d.marks.fill(0); d.notes.length = 0; d.history.length = 0; d.palHexes.clear();
  $("annstatus").textContent = "";
  draw();
};
$("annsend").onclick = async () => {
  if (!cur) return;
  const d = annFor(cur);
  const st = $("annstatus");
  st.style.color = "var(--accent)";
  st.textContent = "saving…";
  try {
    const marksPng = await marksToPngB64(d);
    const body = {
      asset: cur.j.name,
      frame: cur.anim.length > 1 ? animAt : 0,
      comment: ($<HTMLInputElement>("anncomment")).value,
      notes: d.notes,
      marksPng,
      paletteHexes: [...d.palHexes],
    };
    const r = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json()) as { ok?: boolean; error?: string; slug?: string; noteCount?: number; paintCount?: number };
    if (!r.ok || !j.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    st.style.color = "var(--ok)";
    st.textContent = `saved _feedback/${j.slug}.json (${j.noteCount} notes, ${j.paintCount} px)`;
  } catch (err) {
    st.style.color = "var(--bad)";
    st.textContent = err instanceof Error ? err.message : String(err);
  }
};
stage.addEventListener("mouseleave", () => { hover = undefined; draw(); });
window.addEventListener("resize", draw);
window.addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).tagName === "INPUT" && (e.target as HTMLInputElement).type === "text") return;
  if (e.key === " ") { e.preventDefault(); play(!playing); }
  else if (e.key === "ArrowLeft") { play(false); setStep(step - 1); }
  else if (e.key === "ArrowRight") { play(false); setStep(step + 1); }
  else if (e.key === "Home") { play(false); setStep(0); }
  else if (e.key === "End") { play(false); setStep(Infinity); }
  else if (e.key === "f") { zoom = 0; pan = { x: 0, y: 0 }; draw(); }
  else if ((e.key === "," || e.key === ".") && cur && cur.anim.length > 1) {
    // Step anim frames (onion skin holds still for this).
    const n = cur.anim.length;
    animAt = (animAt + (e.key === "," ? -1 : 1) + n) % n;
    draw();
    pump();
  }
  else if (e.key === "a") { setAnnotate(!annotating); }
  else if (e.key === "g") { const t = $<HTMLInputElement>("gridtog"); t.checked = !t.checked; draw(); }
  else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    const names = [...document.querySelectorAll<HTMLCanvasElement>("#assets canvas")].map((c) => c.dataset.name!);
    const i = names.indexOf(sel ?? "");
    const n = names[Math.max(0, Math.min(names.length - 1, i + (e.key === "ArrowUp" ? -1 : 1)))];
    if (n) select(n);
  }
});

connect();
