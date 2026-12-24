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
    description: "Produce a finished video from a client prompt (Arabic/Darija/French/English). Reads the wanted colors, style, shape, language and duration from the prompt itself; a 3D/Blender brief is routed to the Blender workflow (render3d.yml), anything else to HyperFrames + Remotion (render.yml). Returns jobId, engine, colors, status and a follow-up URL.",
    inputSchema: {
      type: "object",
      properties: {
        brief: { type: "string", description: "Video brief / prompt. Colors, shape, style, language and duration are read from it when not given as arguments." },
        duration: { type: "number", description: "Duration in seconds: 10..60 for 2D, 4..10 for 3D. Default 30 (2D) or 6 (3D)." },
        aspect: { type: "string", enum: ["portrait", "square", "landscape"], default: "portrait", description: "Aspect ratio." },
        colors: { type: "object", description: "Optional palette override: {bg, primary, secondary, accent} as hex." },
        style: { type: "string", description: "Optional style: tech-neon, cinema, corporate, playful, 3d-cinematic." },
        shape: { type: "string", description: "Optional hero shape: auto, cube, sphere, torus, wave." },
        language: { type: "string", description: "Optional language: ar, fr, en (also darja text inside ar)." },
        cta: { type: "string", description: "Call to action text (max 26 chars)." },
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
  {
    name: "cloud_gpu_start",
    description:
      "Start one Cloud3D GPU pod on RunPod (Cloud3D image, port 21849, per-pod MCP token, auto stopAt = now + max_minutes, terminateOnExit). " +
      "GPU must be one of A5000/A6000/3090/4090; max_minutes <= 60. Only one pod may be active at a time. RUNPOD_MOCK=1 uses a fake pod (no money).",
    inputSchema: {
      type: "object",
      properties: {
        gpu: { type: "string", description: "Allowed: A5000, A6000, 3090, 4090 (or full NVIDIA name)." },
        max_minutes: { type: "number", description: "Hard lifetime cap in minutes (<= 60). Default 30.", default: 30 },
        budget_cap: { type: "number", description: "Maximum USD you accept to spend for this pod (checked against the estimate and the balance)." },
      },
      required: ["gpu"],
      additionalProperties: false,
    },
    handler: (env, args) => cloudGpuStart(env, args as never),
  },
  {
    name: "cloud_gpu_status",
    description: "Show the active Cloud3D pod (status, GPU, elapsed/remaining minutes, estimated price, stop time), job counts and the RunPod balance when the API returns it.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: (env) => cloudGpuStatus(env),
  },
  {
    name: "cloud_gpu_stop",
    description: 'Stop (mode="stop": pod kept, compute billing ends) or terminate (mode="terminate", default: pod deleted) the active pod. Terminate is POST /v2/pods/{id} DELETE.',
    inputSchema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["stop", "terminate"], default: "terminate", description: "stop or terminate." },
        pod_id: { type: "string", description: "Optional: stop this pod id instead of the active one." },
      },
      additionalProperties: false,
    },
    handler: (env, args) => cloudGpuStop(env, args as never),
  },
  {
    name: "blender_job_run",
    description:
      "Run a Blender render on the active pod through its MCP tool exec_python. Wakes the pod if it is stopped. " +
      "Give a short prompt (a simple Blender scene is generated: primitive + material + light + camera + animation + render) or your own bpy script. " +
      "Saves the job as job:<job_id> in KV; read it with blender_job_status / blender_job_result.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Short video/poster idea (title text is taken from it)." },
        script: { type: "string", description: "Full bpy script to run inside Blender (instead of the prompt-derived scene)." },
        mode: { type: "string", enum: ["animation", "still"], default: "animation", description: "animation -> mp4, still -> png." },
        resolution: { type: "string", description: "WIDTHxHEIGHT, e.g. 640x360 (default) or 1080x1920. Max 1920x1080 pixel count.", default: "640x360" },
        seconds: { type: "number", description: "Animation length in seconds (0.5..60). Default 3.", default: 3 },
        samples: { type: "integer", description: "Cycles CPU samples (1..256). Default 16.", default: 16 },
        fps: { type: "integer", description: "Frames per second (1..60). Default 24.", default: 24 },
      },
      additionalProperties: false,
    },
    handler: (env, args) => blenderJobRun(env, args as never),
  },
  {
    name: "blender_job_status",
    description: "Get the status of a Blender job saved in KV (running / succeeded / failed, params, elapsed seconds, error).",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "Job id returned by blender_job_run (RunPod path)." },
        jobId: { type: "string", description: "Job id or run jobId (GitHub Actions path)." },
        runId: { type: "number", description: "GitHub Actions run id returned by blender_job_run." },
        run_id: { type: "number", description: "GitHub Actions run id (alias)." },
      },
      additionalProperties: false,
    },
    handler: (env, args) => blenderJobStatus(env, args as never),
  },
  {
    name: "blender_job_result",
    description:
      "Get the result files (mp4/png) of a finished Blender job and stop/terminate the pod so billing ends. " +
      "Real pods: use each file's mcp_url with the pod MCP tool download_file (session_id + path). Mock pods: fake links.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "Job id returned by blender_job_run (RunPod path)." },
        jobId: { type: "string", description: "Job id or run jobId (GitHub Actions path)." },
        runId: { type: "number", description: "GitHub Actions run id returned by blender_job_run." },
        run_id: { type: "number", description: "GitHub Actions run id (alias)." },
        mode: { type: "string", enum: ["stop", "terminate"], default: "terminate", description: "How to stop the pod after handing over the result (RunPod path)." },
      },
      additionalProperties: false,
    },
    handler: (env, args) => blenderJobResult(env, args as never),
  },
  {
    name: "blender_upload",
    description: "Fetch a file from an http(s) URL and upload it to the active pod's shared session (up to 20 MB, 1 MiB chunks). Use blender_files to list it.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "File name on the pod (no folders), e.g. logo.png" },
        url: { type: "string", description: "http(s) URL of the file to fetch." },
      },
      required: ["name", "url"],
      additionalProperties: false,
    },
    handler: (env, args) => blenderUpload(env, args as never),
  },
  {
    name: "blender_files",
    description: "List files in the active pod's shared session and return the pod's blender_health (Blender version, RAM, GPU).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: (env) => blenderFiles(env),
  },
  { name: "hf_list_templates", description: "List legacy HyperFrames templates in library/hf.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, handler: (env) => hf.hfListTemplates(env) },
  { name: "hf_create_scene", description: "Create an AI HyperFrames scene HTML file in mcp-scenes/<name>.html.", inputSchema: { type: "object", properties: { name: { type: "string" }, html: { type: "string" } }, required: ["name","html"], additionalProperties: false }, handler: (env, args) => hf.hfCreateScene(env, args) },
  { name: "hf_edit_scene", description: "Edit an existing HyperFrames scene HTML file.", inputSchema: { type: "object", properties: { name: { type: "string" }, html: { type: "string" } }, required: ["name","html"], additionalProperties: false }, handler: (env, args) => hf.hfEditScene(env, args) },
  { name: "hf_render", description: "Render a HyperFrames scene to mp4 via GitHub Actions. Returns jobId and result URL.", inputSchema: { type: "object", properties: { scene: { type: "string" }, aspect: { type: "string", enum: ["9:16","1:1","16:9"], default: "9:16" }, duration: { type: "number", default: 5 }, fps: { type: "number", default: 30 } }, required: ["scene"], additionalProperties: false }, handler: (env, args) => hf.hfRender(env, args) },
  { name: "hf_job_status", description: "Get status of an hf_render GitHub Actions run. Pass runId (returned by hf_render) or jobId.", inputSchema: { type: "object", properties: { runId: { type: "number" }, jobId: { type: "string" } }, additionalProperties: false }, handler: (env, args) => hf.hfJobStatus(env, args) },
  { name: "hf_job_result", description: "Get the final mp4 URL for an hf render job.", inputSchema: { type: "object", properties: { jobId: { type: "string" } }, required: ["jobId"], additionalProperties: false }, handler: (env, args) => hf.hfJobResult(env, args) },
  { name: "rm_list_compositions", description: "List available Remotion compositions.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, handler: (env) => rm.rmListCompositions(env) },
  { name: "rm_create_composition", description: "Create a Remotion composition props file.", inputSchema: { type: "object", properties: { name: { type: "string" }, props: { type: "object" } }, required: ["name"], additionalProperties: false }, handler: (env, args) => rm.rmCreateComposition(env, args) },
  { name: "rm_edit_props", description: "Edit props for a Remotion composition.", inputSchema: { type: "object", properties: { name: { type: "string" }, props: { type: "object" } }, required: ["name"], additionalProperties: false }, handler: (env, args) => rm.rmEditProps(env, args) },
  { name: "rm_render", description: "Render a Remotion composition to mp4 via GitHub Actions.", inputSchema: { type: "object", properties: { compositionId: { type: "string", default: "Scene" }, props: { type: "object" }, aspect: { type: "string", enum: ["9:16","1:1","16:9"], default: "9:16" }, duration: { type: "number", default: 4 }, fps: { type: "number", default: 30 } }, additionalProperties: false }, handler: (env, args) => rm.rmRender(env, args) },
  { name: "rm_job_status", description: "Get status of an rm_render GitHub Actions run. Pass runId (returned by rm_render) or jobId.", inputSchema: { type: "object", properties: { runId: { type: "number" }, jobId: { type: "string" } }, additionalProperties: false }, handler: (env, args) => rm.rmJobStatus(env, args) },
  { name: "rm_job_result", description: "Get the final mp4 URL for a Remotion render job.", inputSchema: { type: "object", properties: { jobId: { type: "string" } }, required: ["jobId"], additionalProperties: false }, handler: (env, args) => rm.rmJobResult(env, args) },
  { name: "project_read_file", description: "Read a file from the repository.", inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false }, handler: (env, args) => project.projectReadFile(env, args) },
  { name: "project_write_file", description: "Write a file in the repository.", inputSchema: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path","content"], additionalProperties: false }, handler: (env, args) => project.projectWriteFile(env, args) },
  { name: "project_list_files", description: "List files in a repository directory.", inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false }, handler: (env, args) => project.projectListFiles(env, args) },
  { name: "project_delete_file", description: "Delete a file from the repository.", inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false }, handler: (env, args) => project.projectDeleteFile(env, args) },
  { name: "project_run_command", description: "Run a shell command in the repository via GitHub Actions and return stdout/stderr/exit code.", inputSchema: { type: "object", properties: { command: { type: "string" } }, required: ["command"], additionalProperties: false }, handler: (env, args) => project.projectRunCommand(env, args) },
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
