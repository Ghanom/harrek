/**
 * Calls MCP tools on the Cloud3D pod (stage 2 image) at
 * https://<pod-id>-21849.proxy.runpod.net/mcp with the per-pod MCP_TOKEN.
 *
 * In RUNPOD_MOCK=1 mode no network call is made: canned responses with the same
 * shape as the pod's tools are returned.
 */
import type { Env, PodRecord } from "./types";
import { isMock } from "./runpod";

export interface PodMcpResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: {
    content?: Array<{ type?: string; text?: string }>;
    isError?: boolean;
  };
  error?: { code?: number; message?: string };
}

function parseSseOrJson(contentType: string, text: string): JsonRpcResponse | null {
  if (contentType.includes("text/event-stream")) {
    let last: JsonRpcResponse | null = null;
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        const parsed = JSON.parse(payload) as JsonRpcResponse;
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) last = parsed;
      } catch {
        // ignore non-JSON SSE events
      }
    }
    return last;
  }
  try {
    return JSON.parse(text) as JsonRpcResponse;
  } catch {
    return null;
  }
}

export async function podToolCall(
  env: Env,
  pod: PodRecord,
  tool: string,
  args: Record<string, unknown>,
): Promise<PodMcpResult> {
  if (isMock(env)) return mockPodToolCall(pod, tool, args);

  const url = `https://${pod.id}-21849.proxy.runpod.net/mcp`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${pod.token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool, arguments: args },
      }),
    });
  } catch (err) {
    return { ok: false, error: `pod request failed: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (res.status === 401) return { ok: false, error: "pod rejected the per-pod MCP token (HTTP 401)" };
  const text = await res.text();
  if (!res.ok) return { ok: false, error: `pod HTTP ${res.status}: ${text.slice(0, 300)}` };

  const rpc = parseSseOrJson(res.headers.get("content-type") ?? "", text);
  if (!rpc) return { ok: false, error: `pod returned a non-MCP response: ${text.slice(0, 200)}` };
  if (rpc.error) return { ok: false, error: rpc.error.message ?? "pod MCP error" };

  const content = rpc.result?.content ?? [];
  const first = content.find((c) => c.type === "text" && typeof c.text === "string");
  const raw = first?.text ?? "";
  if (rpc.result?.isError) return { ok: false, error: raw || "pod tool returned an error" };
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch {
    return { ok: true, data: raw };
  }
}

/** Canned pod responses for MOCK mode (same shape, no network). */
async function mockPodToolCall(pod: PodRecord, tool: string, args: Record<string, unknown>): Promise<PodMcpResult> {
  switch (tool) {
    case "exec_python":
      return { ok: true, data: { mock: true, executed: true, pod_id: pod.id } };
    case "list_files":
      return {
        ok: true,
        data: {
          mock: true,
          session_id: args.session_id,
          path: typeof args.path === "string" ? args.path : ".",
          absolute_path: `/work/sessions/${String(args.session_id)}`,
          entries: [],
          next_offset: null,
        },
      };
    case "upload_file":
      return {
        ok: true,
        data: {
          mock: true,
          session_id: args.session_id,
          path: args.path,
          absolute_path: `/work/sessions/${String(args.session_id)}/${String(args.path)}`,
          bytes_written: 0,
          next_offset: args.offset ?? 0,
          size: 0,
        },
      };
    case "blender_health":
      return {
        ok: true,
        data: {
          mock: true,
          status: "ok",
          blender: { available: true, version: "Blender 5.3.0 (mock)" },
          gpu: { available: true, devices: [{ index: "0", name: "MOCK GPU" }] },
        },
      };
    default:
      return { ok: true, data: { mock: true, tool, args } };
  }
}
