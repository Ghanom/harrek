import type { Env } from "./types";
import { GatewayError } from "./types";
import {
  blenderFiles,
  blenderJobResult,
  blenderJobRun,
  blenderJobStatus,
  blenderUpload,
  cloudGpuStart,
  cloudGpuStatus,
  cloudGpuStop,
} from "./gateway";
import * as hf from "./hf";
import * as rm from "./remotion";
import * as project from "./project";
import * as hv from "./harrek-video";

export const SERVER_INFO = { name: "harrek-mcp", version: "0.1.0" };
const SUPPORTED_PROTOCOLS = ["2024-11-05", "2025-03-26", "2025-06-18"];
const DEFAULT_PROTOCOL = "2025-03-26";

interface JsonSchema {
  type: string;
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: string[];
  [key: string]: unknown;
}

interface ToolDef {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  handler: (env: Env, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export const TOOLS: ToolDef[] = [
  {
    name: "harrek_video",
    description: "Produce a finished video from a client prompt (Arabic/Darija/French/English). Generates a jobId and triggers the same render.yml workflow the website uses. Returns jobId, status and a follow-up URL.",
    inputSchema: {
      type: "object",
      properties: {
        brief: { type: "string", description: "Video brief / prompt." },
        duration: { type: "number", description: "Duration in seconds (10..60). Default 30.", default: 30 },
        aspect: { type: "string", enum: ["portrait", "square", "landscape"], default: "portrait", description: "Aspect ratio." },
        cta: { type: "string", description: "Call to action text (max 26 chars)." },
        colors: { type: "object", description: "Color palette {bg, primary, secondary, accent} (hex). Default warm palette.", properties: { bg: { type: "string" }, primary: { type: "string" }, secondary: { type: "string" }, accent: { type: "string" } } },
        style: { type: "string", enum: ["tech-neon", "cinema", "playful", "corporate"], description: "Visual style. Auto-detected from brief if not given." },
        shape: { type: "string", description: "3D hero shape hint (cube, torus, sphere). Used for 3D renders." },
        language: { type: "string", enum: ["ar", "darja", "fr", "en"], description: "Language. Auto-detected from brief if not given." },
        engine: { type: "string", enum: ["auto", "blender", "hyperframes"], default: "auto", description: "Render engine. Auto: 3D keywords -> blender, else hyperframes+remotion." },
      },
      required: ["brief"],
      additionalProperties: false,
    },
    handler: (env, args) => hv.harrekVideo(env, args),
  },
  {
    name: "harrek_video_status",
    description: "Get the status of a harrek_video job: status, current step, progress, activity, and GitHub Actions run info.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "Job id returned by harrek_video." },
      },
      required: ["job_id"],
      additionalProperties: false,
    },
    handler: (env, args) => hv.harrekVideoStatus(env, args),
  },
  {
    name: "harrek_video_result",
    description: "Get the final video URL (https://kasso.eu.cc/media/<jobId>/final.mp4) when a harrek_video job succeeds, plus checks and errors on failure.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "Job id returned by harrek_video." },
      },
      required: ["job_id"],
      additionalProperties: false,
    },
    handler: (env, args) => hv.harrekVideoResult(env, args),
  },
];

type JsonRpcId = string | number | null;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcResult(id: JsonRpcId, result: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export async function handleRpc(env: Env, msg: JsonRpcRequest): Promise<Record<string, unknown> | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;

  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : DEFAULT_PROTOCOL;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
      });
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, {
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
      });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(id, -32602, `unknown tool: ${name}`);
      try {
        const out = await tool.handler(env, args ?? {});
        return rpcResult(id, {
          content: [{ type: "text", text: JSON.stringify(out) }],
          isError: false,
        });
      } catch (err) {
        if (err instanceof GatewayError) {
          return rpcResult(id, {
            content: [{ type: "text", text: JSON.stringify({ error: err.message, code: err.code }) }],
            isError: true,
          });
        }
        const message = err instanceof Error ? err.message : String(err);
        return rpcResult(id, {
          content: [{ type: "text", text: JSON.stringify({ error: message, code: "internal_error" }) }],
          isError: true,
        });
      }
    }
    default:
      if (isNotification) return null;
      return rpcError(id, -32601, `method not found: ${String(msg.method ?? "")}`);
  }
}
