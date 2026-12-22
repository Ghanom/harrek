import type { Env } from "./types";
import { GatewayError } from "./types";
import { ghWriteFile, releaseAssetUrl } from "./github";

type E = Env & { GITHUB_TOKEN?: string; GITHUB_OWNER?: string; GITHUB_REPO?: string };

const ASPECTS: Record<string, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "16:9": { width: 1920, height: 1080 },
};

export async function rmListCompositions(_env: Env): Promise<Record<string, unknown>> {
  return { compositions: ["Scene"] };
}

export async function rmCreateComposition(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const name = String(args.name || "").trim();
  if (!name) throw new GatewayError("name is required", "invalid_args");
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const props = args.props ?? args.schema ?? {};
  const path = `mcp-compositions/${safe}.json`;
  await ghWriteFile(env as E, path, JSON.stringify(props, null, 2), `mcp: create remotion composition ${safe}`);
  return { name: safe, path };
}

export async function rmEditProps(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const name = String(args.name || "").trim();
  if (!name) throw new GatewayError("name is required", "invalid_args");
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const props = args.props ?? {};
  const path = `mcp-compositions/${safe}.json`;
  await ghWriteFile(env as E, path, JSON.stringify(props, null, 2), `mcp: edit remotion props ${safe}`);
  return { name: safe, path, updated: true };
}

export async function rmRender(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const compositionId = String(args.compositionId || args.composition || "Scene");
  const props = args.props ?? {};
  const aspectKey = String(args.aspect || "9:16");
  const aspect = ASPECTS[aspectKey] || ASPECTS["9:16"];
  const fps = Number(args.fps || 30);
  const duration = Number(args.duration || 4);
  const jobId = `rm-${crypto.randomUUID().slice(0, 8)}`;
  const startedAt = Date.now();
  const { ghWriteFile, ghDispatch, ghLatestRun } = await (async () => {
    const g = await import("./github");
    return { ghWriteFile: g.ghWriteFile, ghDispatch: g.ghDispatch, ghLatestRun: g.ghLatestRun };
  })();
  const propsPath = `mcp-compositions/${jobId}.json`;
  await ghWriteFile(env as E, propsPath, JSON.stringify({ ...props, width: aspect.width, height: aspect.height, fps, duration }, null, 2), `mcp: props for ${jobId}`);
  await ghDispatch(env as E, "mcp-rm-render.yml", {
    jobId,
    compositionId,
    propsPath,
    aspect: aspectKey,
    width: String(aspect.width),
    height: String(aspect.height),
    fps: String(fps),
    duration: String(duration),
  });
  let runId: number | null = null;
  for (let i = 0; i < 10 && !runId; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    runId = await ghLatestRun(env as E, "mcp-rm-render.yml", startedAt);
  }
  const tag = `job-${jobId}`;
  return {
    jobId,
    runId,
    status: "dispatched",
    resultUrl: releaseAssetUrl(env as E, tag, "final.mp4"),
  };
}

export async function rmJobStatus(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const runId = Number(args.runId || args.run_id);
  if (!runId) throw new GatewayError("runId is required", "invalid_args");
  const { ghRun } = await import("./github");
  const r = await ghRun(env as E, runId);
  return { runId, status: r.status, conclusion: r.conclusion };
}

export async function rmJobResult(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const jobId = String(args.jobId || args.job_id || "");
  if (!jobId) throw new GatewayError("jobId is required", "invalid_args");
  const tag = jobId.startsWith("job-") ? jobId : `job-${jobId}`;
  return { jobId, resultUrl: releaseAssetUrl(env as E, tag, "final.mp4") };
}
