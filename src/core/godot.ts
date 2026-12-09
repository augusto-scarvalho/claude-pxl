// Godot 4 SpriteFrames (.tres) generator from a sheet/anim JSON manifest (TexturePacker hash/array
// or uniform grid format + Aseprite frameTags). Platform-independent: string in, string out.
// When a sibling normal map exists (`meta.normalMap` or `opts.normalMap`), wires a `CanvasTexture`
// sub-resource with diffuse + normal textures and Nearest filtering so AnimatedSprite2D reacts to
// Godot 2D lights out of the box.

interface SheetJsonFrame {
  filename?: string;
  frame: { x: number; y: number; w: number; h: number };
  duration?: number;
}
interface SheetJsonTag {
  name: string;
  from: number;
  to: number;
  direction?: "forward" | "reverse" | "pingpong";
  repeat?: string;
}
interface GridAnimation {
  name: string;
  from: number;
  to: number;
  direction?: "forward" | "reverse" | "pingpong";
  durations?: number[];
  repeat?: string;
}
interface SheetJson {
  frames?: Record<string, SheetJsonFrame> | SheetJsonFrame[];
  grid?: { cols: number; rows: number; cell?: { w: number; h: number }; pad?: number; extrude?: number };
  animations?: GridAnimation[];
  meta: {
    image: string;
    normalMap?: string;
    frameTags?: SheetJsonTag[];
  };
}

const str = (s: string) => JSON.stringify(s);

function expandIndices(from: number, to: number, direction?: string): number[] {
  const base = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
  if (direction === "reverse") return base.reverse();
  if (direction === "pingpong" && base.length > 2) {
    return [...base, ...base.slice(1, -1).reverse()];
  }
  return base;
}

/**
 * Convert a pxl sheet or anim JSON manifest into a Godot 4 `SpriteFrames` `.tres` resource.
 * - One animation per `frameTag` / `animations` entry (preserving per-frame durations, `speed` in
 *   FPS, `direction` including `reverse`/`pingpong`, and `loop` false when `repeat === "1"`).
 * - Every untagged frame becomes a one-frame animation under its own name.
 * - Texture paths are relative to the `.tres` (`meta.image`, and optional `meta.normalMap` via
 *   `CanvasTexture` with `texture_filter = 1` Nearest).
 */
export function spriteFramesTres(json: string, opts: { normalMap?: string } = {}): string {
  const j = JSON.parse(json) as SheetJson;
  const entries: { name: string; x: number; y: number; w: number; h: number; duration?: number }[] = [];

  if (Array.isArray(j.frames)) {
    j.frames.forEach((f, i) => {
      entries.push({
        name: f.filename ?? `frame_${i}`,
        x: f.frame.x,
        y: f.frame.y,
        w: f.frame.w,
        h: f.frame.h,
        duration: f.duration,
      });
    });
  } else if (j.frames && typeof j.frames === "object") {
    for (const [name, f] of Object.entries(j.frames)) {
      entries.push({
        name,
        x: f.frame.x,
        y: f.frame.y,
        w: f.frame.w,
        h: f.frame.h,
        duration: f.duration,
      });
    }
  } else if (j.grid?.cell) {
    const { cols, rows, cell, pad = 0, extrude = 0 } = j.grid;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        entries.push({
          name: `frame_${r * cols + c}`,
          x: c * (cell.w + 2 * extrude + pad) + extrude,
          y: r * (cell.h + 2 * extrude + pad) + extrude,
          w: cell.w,
          h: cell.h,
        });
      }
    }
  }

  const tagged = new Set<number>();
  const anims: { name: string; idx: number[]; ms: (number | undefined)[]; loop: boolean }[] = [];
  const tags: (SheetJsonTag & { durations?: number[] })[] = j.meta?.frameTags ?? j.animations ?? [];

  for (const t of tags) {
    const raw = Array.from({ length: Math.max(0, t.to - t.from + 1) }, (_, i) => t.from + i);
    raw.forEach((i) => tagged.add(i));
    const idx = expandIndices(t.from, t.to, t.direction);
    const ms = idx.map((i) => {
      const local = i - t.from;
      const fromTag = t.durations && local >= 0 && local < t.durations.length ? t.durations[local] : undefined;
      return fromTag ?? entries[i]?.duration;
    });
    anims.push({ name: t.name, idx, ms, loop: t.repeat !== "1" });
  }
  entries.forEach((e, i) => {
    if (!tagged.has(i)) anims.push({ name: e.name, idx: [i], ms: [e.duration], loop: false });
  });

  const normalMap = opts.normalMap ?? j.meta?.normalMap;
  const extLines = [`[ext_resource type="Texture2D" path=${str(j.meta.image)} id="1"]`];
  if (normalMap) {
    extLines.push(`[ext_resource type="Texture2D" path=${str(normalMap)} id="2"]`);
  }

  const subs: string[] = [];
  let atlasRef = 'ExtResource("1")';
  if (normalMap) {
    subs.push(
      `[sub_resource type="CanvasTexture" id="canvas_tex"]\ndiffuse_texture = ExtResource("1")\nnormal_texture = ExtResource("2")\ntexture_filter = 1\n`,
    );
    atlasRef = 'SubResource("canvas_tex")';
  }
  entries.forEach((f, i) => {
    subs.push(
      `[sub_resource type="AtlasTexture" id="f${i}"]\natlas = ${atlasRef}\nregion = Rect2(${f.x}, ${f.y}, ${f.w}, ${f.h})\n`,
    );
  });

  const body = anims.map((a) => {
    const known = a.ms.filter((m): m is number => m !== undefined && m > 0);
    const base = known.length ? Math.min(...known) : 1000 / 5;
    const speed = +(1000 / base).toFixed(4);
    const frames = a.idx.map(
      (i, k) => `{\n"duration": ${+((a.ms[k] ?? base) / base).toFixed(4)},\n"texture": SubResource("f${i}")\n}`,
    );
    return `{\n"frames": [${frames.join(", ")}],\n"loop": ${a.loop},\n"name": &${str(a.name)},\n"speed": ${speed}\n}`;
  });

  const loadSteps = extLines.length + subs.length + 1;
  return [
    `[gd_resource type="SpriteFrames" load_steps=${loadSteps} format=3]`,
    "",
    ...extLines,
    "",
    ...subs,
    "[resource]",
    `animations = [${body.join(", ")}]`,
    "",
  ].join("\n");
}
