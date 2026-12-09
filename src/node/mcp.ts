// Ultra-compact zero-dependency MCP server (`pxl mcp`) over JSON-RPC 2.0 stdio.
// Exposes 5 fused tools (pxl_shot, pxl_describe, pxl_check, pxl_inspect, pxl_edit) keeping the
// entire tool schema under ~800 tokens for MCP-first agents.
import { main as cliMain } from "./cli.ts";

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

export const MCP_TOOLS: McpToolDef[] = [
  {
    name: "pxl_shot",
    description: "Render a pxl asset/animation/3D model to PNG/GIF with optional --focus, --vs/--diff, --frames, --at, or --gpu.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Path to .px.js, image/GIF, or 3D model (.glb/.obj/.stl)" },
        asset: { type: "string", description: "Asset, group, glob, or a+b expression (omit for standalone media/3D)" },
        frames: { type: "string", description: "Frame indices, range (0-7), or 'all'" },
        at: { type: "string", description: "Crop x,y,w,h" },
        focus: { type: "string", description: "Auto 2x crops: head,feet,torso,center" },
        scale: { type: "number", description: "Integer pixel scale" },
        bg: { type: "string", description: "Background matte #hex" },
        labels: { type: "boolean", description: "Row/cell labels" },
        vs: { type: "string", description: "Baseline git rev, file, or dir" },
        diff: { type: "boolean", description: "Include red pixel-diff row" },
        gif: { type: "boolean", description: "Render animated GIF" },
        gpu: { type: "boolean", description: "Enable optional --gpu acceleration" },
        out: { type: "string", description: "Output file (.png/.gif) or directory" },
      },
      required: ["file"],
    },
  },
  {
    name: "pxl_describe",
    description: "Text layout, object bounds, contrast, and frame motion summary of a pxl asset or PNG.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Path to .px.js or .png" },
        asset: { type: "string", description: "Asset name (required for .px.js)" },
        frame: { type: "number", description: "Frame index (default 0)" },
        at: { type: "string", description: "Exact key grid crop x,y,w,h" },
        brief: { type: "boolean", description: "Compact summary (~1/3 tokens)" },
        diff: { type: "boolean", description: "Diff changes since previous describe" },
      },
      required: ["file"],
    },
  },
  {
    name: "pxl_check",
    description: "Run deterministic invariant, lighting, edge, motion/flicker, and 3D contact checks on a .px.js file.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Path to .px.js file" },
        assets: { type: "string", description: "Optional space-separated asset names" },
        motion: { type: "boolean", description: "Run --motion loop/flicker/foot-slide/head-consistency gate" },
        edges: { type: "boolean", description: "Run --edges outline/island inspection" },
        fix: { type: "boolean", description: "Auto-fix failing expect/expect3d rules" },
        gpu: { type: "boolean", description: "Enable optional --gpu acceleration" },
      },
      required: ["file"],
    },
  },
  {
    name: "pxl_inspect",
    description: "Inspect named placements, 3D parts, and editable parameters inside a pxl scene.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Path to .px.js file" },
        scene: { type: "string", description: "Scene name" },
        id: { type: "string", description: "Specific placement/part id" },
        find: { type: "string", description: "Search keywords across names & comments" },
      },
      required: ["file", "scene"],
    },
  },
  {
    name: "pxl_edit",
    description: "Apply EditIR JSON operations (move, set, recolor, flip, add, ...) to a pxl scene by id.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Path to .px.js file" },
        scene: { type: "string", description: "Scene name" },
        ops: { type: "string", description: "EditIR JSON string (object or array of ops)" },
        dry: { type: "boolean", description: "Preview diff without writing file" },
      },
      required: ["file", "scene", "ops"],
    },
  },
];

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

/** Run `cliMain(argv)` while capturing stdout/stderr cleanly in-process. */
async function runCaptured(argv: string[]): Promise<{ code: number; text: string }> {
  const lines: string[] = [];
  const origLog = console.log;
  const origErr = console.error;
  const origWarn = console.warn;
  console.log = (...a: unknown[]) => lines.push(a.map(String).join(" "));
  console.error = (...a: unknown[]) => lines.push(a.map(String).join(" "));
  console.warn = (...a: unknown[]) => lines.push(a.map(String).join(" "));
  try {
    const code = await cliMain(argv);
    return { code, text: lines.join("\n") };
  } finally {
    console.log = origLog;
    console.error = origErr;
    console.warn = origWarn;
  }
}

function buildToolArgv(name: string, args: Record<string, unknown>): string[] {
  const file = String(args.file ?? "");
  if (name === "pxl_shot") {
    const argv = ["shot", file];
    if (args.asset) argv.push(...String(args.asset).trim().split(/\s+/));
    if (args.frames) argv.push("--frames", String(args.frames));
    if (args.at) argv.push("--at", String(args.at));
    if (args.focus) argv.push("--focus", String(args.focus));
    if (args.scale !== undefined) argv.push("--scale", String(args.scale));
    if (args.bg) argv.push("--bg", String(args.bg));
    if (args.labels) argv.push("--labels");
    if (args.vs) argv.push("--vs", String(args.vs));
    if (args.diff) argv.push("--diff");
    if (args.gif) argv.push("--gif");
    if (args.gpu) argv.push("--gpu");
    if (args.out) argv.push("--out", String(args.out));
    return argv;
  }
  if (name === "pxl_describe") {
    const argv = ["describe", file];
    if (args.asset) argv.push(String(args.asset));
    if (args.frame !== undefined) argv.push("--frame", String(args.frame));
    if (args.at) argv.push("--at", String(args.at));
    if (args.brief) argv.push("--brief");
    if (args.diff) argv.push("--diff");
    return argv;
  }
  if (name === "pxl_check") {
    const argv = ["check", file];
    if (args.assets) argv.push(...String(args.assets).trim().split(/\s+/));
    if (args.motion) argv.push("--motion");
    if (args.edges) argv.push("--edges");
    if (args.fix) argv.push("--fix");
    if (args.gpu) argv.push("--gpu");
    return argv;
  }
  if (name === "pxl_inspect") {
    const argv = ["inspect", file, String(args.scene ?? "")];
    if (args.id) argv.push("--id", String(args.id));
    if (args.find) argv.push("--find", String(args.find));
    return argv;
  }
  if (name === "pxl_edit") {
    const argv = ["edit", file, String(args.scene ?? ""), String(args.ops ?? "")];
    if (args.dry) argv.push("--dry");
    return argv;
  }
  throw new Error(`unknown MCP tool '${name}'`);
}

/** Handle a single MCP JSON-RPC 2.0 request (exported for direct in-process unit testing). */
export async function handleMcpMessage(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;
  if (req.method === "notifications/initialized" || req.method === "notifications/cancelled") return null;
  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "pxl-mcp", version: "1.0.0" },
      },
    };
  }
  if (req.method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (req.method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
  if (req.method === "tools/call") {
    const p = req.params ?? {};
    const toolName = String(p.name ?? "");
    const toolArgs = (p.arguments && typeof p.arguments === "object" ? p.arguments : {}) as Record<string, unknown>;
    if (!MCP_TOOLS.some((t) => t.name === toolName)) {
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `unknown tool '${toolName}'` } };
    }
    try {
      const argv = buildToolArgv(toolName, toolArgs);
      const { code, text } = await runCaptured(argv);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: text || `(exit ${code})` }],
          isError: code !== 0,
        },
      };
    } catch (e) {
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: (e as Error).message }], isError: true },
      };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${req.method}` } };
}

/** Start the stdio MCP server loop supporting both Content-Length framing and NDJSON lines. */
export async function startMcpServer(): Promise<number> {
  let buf = Buffer.alloc(0);
  let useContentLength = false;
  const writeMsg = (msg: JsonRpcResponse) => {
    const body = JSON.stringify(msg);
    if (useContentLength) {
      const bytes = Buffer.byteLength(body, "utf8");
      process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${body}`);
    } else {
      process.stdout.write(body + "\n");
    }
  };
  const dispatch = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    let req: JsonRpcRequest;
    try { req = JSON.parse(trimmed) as JsonRpcRequest; }
    catch { writeMsg({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "invalid JSON" } }); return; }
    const res = await handleMcpMessage(req);
    if (res) writeMsg(res);
  };

  return await new Promise<number>((resolve) => {
    let chain = Promise.resolve();
    const processBuf = async () => {
      while (buf.length > 0) {
        const str = buf.toString("utf8");
        if (/^Content-Length:/i.test(str)) {
          useContentLength = true;
          const sep = buf.indexOf("\r\n\r\n");
          if (sep < 0) break;
          const hdr = buf.subarray(0, sep).toString("utf8");
          const m = /Content-Length:\s*(\d+)/i.exec(hdr);
          if (!m) { buf = buf.subarray(sep + 4); continue; }
          const len = parseInt(m[1], 10);
          if (buf.length < sep + 4 + len) break;
          const payload = buf.subarray(sep + 4, sep + 4 + len).toString("utf8");
          buf = buf.subarray(sep + 4 + len);
          await dispatch(payload);
        } else {
          const nl = buf.indexOf(10);
          if (nl < 0) break;
          const line = buf.subarray(0, nl).toString("utf8");
          buf = buf.subarray(nl + 1);
          await dispatch(line);
        }
      }
    };
    process.stdin.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      chain = chain.then(processBuf);
    });
    process.stdin.on("end", () => {
      chain = chain.then(async () => {
        if (buf.length > 0 && !/^Content-Length:/i.test(buf.toString("utf8"))) {
          const tail = buf.toString("utf8");
          buf = Buffer.alloc(0);
          await dispatch(tail);
        }
      });
      chain.then(() => resolve(0), () => resolve(1));
    });
  });
}
