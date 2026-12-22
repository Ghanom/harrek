/**
 * Harrek Cloud3D gateway Worker entry.
 *
 *   POST /mcp     MCP Streamable HTTP (JSON). Requires `Authorization: Bearer $GATEWAY_TOKEN` or $MCP_TOKEN.
 *   GET  /health  no token.
 *   cron (every 5 min)  terminate pods past max_minutes or idle with no job.
 */
import type { Env } from "./types";
import { isMock } from "./runpod";
import { runWatchdog } from "./gateway";
import { handleRpc, SERVER_INFO } from "./mcp";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function unauthorized(detail: string): Response {
  return json({ error: "unauthorized", detail }, 401, { "WWW-Authenticate": "Bearer" });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (path === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        service: SERVER_INFO.name,
        version: SERVER_INFO.version,
        mcp_path: "/mcp",
        runpod_mock: isMock(env),
        gateway_token_configured: Boolean(env.MCP_TOKEN || env.GATEWAY_TOKEN),
        runpod_key_configured: Boolean(env.RUNPOD_API_KEY),
      });
    }

    if (path === "/mcp") {
      const expected = env.MCP_TOKEN || env.GATEWAY_TOKEN || "";
      const provided = request.headers.get("authorization") ?? "";
      if (!expected || !timingSafeEqual(provided, `Bearer ${expected}`)) {
        return unauthorized(expected ? "missing or invalid Bearer token" : "GATEWAY_TOKEN is not configured on the worker");
      }
      if (request.method !== "POST") {
        return json({ error: "method_not_allowed", detail: "POST JSON-RPC to /mcp" }, 405, { Allow: "POST" });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, 400);
      }
      if (Array.isArray(body)) {
        return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "batch requests are not supported" } }, 400);
      }
      if (!body || typeof body !== "object") {
        return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } }, 400);
      }

      const msg = body as { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
      const isNotification = msg.id === undefined;
      const response = await handleRpc(env, msg);
      if (response === null) {
        return new Response(null, { status: isNotification ? 202 : 200 });
      }
      return json(response, 200);
    }

    return json({ error: "not_found", paths: ["/mcp", "/health"] }, 404);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runWatchdog(env)
        .then((result) => {
          console.log(`[watchdog] checked=${result.checked} actions=${JSON.stringify(result.actions)}`);
        })
        .catch((err) => {
          console.error(`[watchdog] failed: ${err instanceof Error ? err.message : String(err)}`);
        }),
    );
  },
};
