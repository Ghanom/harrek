import type { Env } from "./types";
import { GatewayError } from "./types";
import { ghDeleteFile, ghFetch, ghListDir, ghOwner, ghReadFile, ghRepo, ghWriteFile } from "./github";

type E = Env & { GITHUB_TOKEN?: string; GITHUB_OWNER?: string; GITHUB_REPO?: string };

export async function projectReadFile(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const path = String(args.path || "");
  if (!path) throw new GatewayError("path is required", "invalid_args");
  const f = await ghReadFile(env as E, path);
  return { path, content: f.content };
}

export async function projectWriteFile(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const path = String(args.path || "");
  const content = String(args.content ?? "");
  if (!path) throw new GatewayError("path is required", "invalid_args");
  await ghWriteFile(env as E, path, content, `mcp: write ${path}`);
  return { path, bytes: content.length, ok: true };
}

export async function projectListFiles(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const path = String(args.path || "");
  const entries = await ghListDir(env as E, path);
  return { path, entries };
}

export async function projectDeleteFile(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const path = String(args.path || "");
  if (!path) throw new GatewayError("path is required", "invalid_args");
  await ghDeleteFile(env as E, path, `mcp: delete ${path}`);
  return { path, deleted: true };
}

export async function projectRunCommand(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const command = String(args.command || "");
  if (!command) throw new GatewayError("command is required", "invalid_args");
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  await ghFetch(env as E, `/repos/${ghOwner(env as E)}/${ghRepo(env as E)}/actions/workflows/mcp-exec.yml/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: { requestId, command } }),
  }).then(async (r) => {
    if (!r.ok) throw new GatewayError(`dispatch failed: ${r.status} ${await r.text()}`, "dispatch_failed");
  });

  let runId: number | null = null;
  for (let i = 0; i < 10 && !runId; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    runId = await (await import("./github")).ghLatestRun(env as E, "mcp-exec.yml", startedAt);
  }
  if (!runId) {
    return { requestId, status: "dispatched", note: "run id not found yet; poll with project_run_status if added" };
  }
  const deadline = Date.now() + 25000;
  let status = "queued";
  let conclusion: string | null = null;
  while (Date.now() < deadline) {
    const r = await (await import("./github")).ghRun(env as E, runId);
    status = r.status;
    conclusion = r.conclusion;
    if (status === "completed") break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (status !== "completed") {
    return { requestId, runId, status, conclusion, note: "still running; check later" };
  }
  if (conclusion !== "success") {
    return { requestId, runId, status, conclusion, error: "command failed or workflow error" };
  }
  const url = `https://github.com/${ghOwner(env as E)}/${ghRepo(env as E)}/releases/download/mcp-results/mcp-result-${requestId}.json`;
  const res = await fetch(url);
  if (!res.ok) {
    return { requestId, runId, status, conclusion, note: "result asset not found yet" };
  }
  const result = await res.json();
  return { requestId, runId, status, conclusion, result };
}
