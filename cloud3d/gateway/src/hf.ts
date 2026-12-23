import type { Env } from "./types";
import { GatewayError } from "./types";
import { ghOwner, ghRepo, ghWriteFile, releaseAssetUrl } from "./github";

type E = Env & { GITHUB_TOKEN?: string; GITHUB_OWNER?: string; GITHUB_REPO?: string };

const ASPECTS: Record<string, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "16:9": { width: 1920, height: 1080 },
};

export async function hfListTemplates(env: Env): Promise<Record<string, unknown>> {
  return { templates: ["hook_cube", "kinetic_text", "cards_3d", "feature_grid", "stat_counter", "quote_card", "result_cta"] };
}

export async function hfCreateScene(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const name = String(args.name || "").trim();
  const html = String(args.html || "");
  if (!name) throw new GatewayError("name is required", "invalid_args");
  if (!html) throw new GatewayError("html is required", "invalid_args");
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const path = `mcp-scenes/${safe}.html`;
  await ghWriteFile(env as E, path, html, `mcp: create hf scene ${safe}`);
  return { name: safe, path };
}

export async function hfEditScene(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const name = String(args.name || "").trim();
  const html = args.html !== undefined ? String(args.html) : null;
  if (!name) throw new GatewayError("name is required", "invalid_args");
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const path = `mcp-scenes/${safe}.html`;
  if (html === null) throw new GatewayError("html is required", "invalid_args");
  await (await import("./github")).ghWriteFile(env as E, path, html, `mcp: edit hf scene ${safe}`);
  return { name: safe, path, updated: true };
}

export async function hfRender(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const scene = String(args.scene || args.name || "");
  if (!scene) throw new GatewayError("scene is required", "invalid_args");
  const aspectKey = String(args.aspect || "9:16");
  const aspect = ASPECTS[aspectKey] || ASPECTS["9:16"];
  const duration = Number(args.duration || 5);
  const fps = Number(args.fps || 30);
  const jobId = `hf-${crypto.randomUUID().slice(0, 8)}`;
  const startedAt = Date.now();
  const { ghDispatch, ghFindRun } = await import("./github");
  await ghDispatch(env as E, "mcp-hf-render.yml", {
    jobId,
    scene,
    aspect: aspectKey,
    duration: String(duration),
    fps: String(fps),
    width: String(aspect.width),
    height: String(aspect.height),
  });
  let runId: number | null = null;
  for (let i = 0; i < 15 && !runId; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    runId = await ghFindRun(env as E, "mcp-hf-render.yml", jobId, startedAt);
  }
  if (runId) {
    try {
      await env.STATE.put(`runJob:${runId}`, jobId, { expirationTtl: 172800 });
      await env.STATE.put(`jobRun:${jobId}`, String(runId), { expirationTtl: 172800 });
    } catch {
      // KV write is best-effort.
    }
  }
  const tag = `job-${jobId}`;
  return {
    jobId,
    runId,
    status: "dispatched",
    resultUrl: releaseAssetUrl(env as E, tag, "final.mp4"),
  };
}

export async function hfJobStatus(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  let runId = Number(args.runId || args.run_id);
  const jobIdArg = String(args.jobId || args.job_id || "");
  if (!runId && jobIdArg) {
    const mapped = await env.STATE.get(`jobRun:${jobIdArg}`);
    if (mapped) runId = Number(mapped);
  }
  if (!runId) throw new GatewayError("runId or jobId is required", "invalid_args");
  const { ghRun } = await import("./github");
  const r = await ghRun(env as E, runId);
  let jobId = jobIdArg || null;
  if (!jobId) {
    try { jobId = await env.STATE.get(`runJob:${runId}`); } catch { jobId = null; }
  }
  if (!jobId && r.display_title) {
    const m = r.display_title.match(/hf-[0-9a-f]{8}/i);
    if (m) jobId = m[0];
  }
  const tag = jobId ? `job-${jobId}` : null;
  const resultUrl = tag ? releaseAssetUrl(env as E, tag, "final.mp4") : null;
  let resultAvailable: boolean | null = null;
  if (resultUrl && r.status === "completed" && r.conclusion === "success") {
    try {
      const head = await fetch(resultUrl, { method: "HEAD" });
      resultAvailable = head.ok;
    } catch {
      resultAvailable = false;
    }
  }
  return { runId, jobId, status: r.status, conclusion: r.conclusion, resultUrl, resultAvailable };
}

export async function hfJobResult(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const jobId = String(args.jobId || args.job_id || "");
  if (!jobId) throw new GatewayError("jobId is required", "invalid_args");
  const tag = jobId.startsWith("job-") ? jobId : `job-${jobId}`;
  return { jobId, resultUrl: releaseAssetUrl(env as E, tag, "final.mp4") };
}