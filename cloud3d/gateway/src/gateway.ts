/**
 * Gateway tool implementations: pod lifecycle on RunPod v2 (or MOCK), Blender jobs
 * on the stage-2 pod over MCP, KV bookkeeping, and the cron watchdog.
 */
import type { Balance, Env, JobRecord, OutputFile, PodInfo, PodRecord } from "./types";
import { GatewayError } from "./types";
import { createRunpodClient, isMock, podProxyUrl, type RunpodClient } from "./runpod";
import { podToolCall } from "./pod-client";
import { buildBlenderScript } from "./blender-script";

export const ALLOWED_GPUS: Record<string, { id: string; approxHrUsd: number }> = {
  "4090": { id: "NVIDIA GeForce RTX 4090", approxHrUsd: 0.69 },
  "3090": { id: "NVIDIA GeForce RTX 3090", approxHrUsd: 0.46 },
  a5000: { id: "NVIDIA RTX A5000", approxHrUsd: 0.49 },
  a6000: { id: "NVIDIA RTX A6000", approxHrUsd: 0.79 },
};

function base64EncodeUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export const MAX_MINUTES_CAP = 60;
export const MAX_UPLOAD_MB = 20;
export const POD_TTL_SECONDS = 2 * 24 * 3600;
export const JOB_TTL_SECONDS = 2 * 24 * 3600;
const ACTIVE_POD_KEY = "active_pod";
const SHARED_SESSION = "shared";

const podKey = (id: string) => `pod:${id}`;
const jobKey = (id: string) => `job:${id}`;

function randomToken(bytes = 24): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomJobId(): string {
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return `job_${Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function normalizeGpuName(input: string): string {
  return input
    .toLowerCase()
    .replace(/^nvidia\s+/, "")
    .replace(/^geforce\s+/, "")
    .replace(/^rtx\s+/, "")
    .replace(/^a(\d+)$/, "a$1")
    .replace(/\s+/g, "")
    .trim();
}

export function resolveGpu(input: string): { key: string; id: string; approxHrUsd: number } {
  const key = normalizeGpuName(String(input ?? ""));
  const found = ALLOWED_GPUS[key];
  if (!found) {
    throw new GatewayError(
      `GPU "${input}" is not allowed. Allowed: ${Object.keys(ALLOWED_GPUS).join(", ")} (A5000, A6000, 3090, 4090).`,
      "gpu_not_allowed",
    );
  }
  return { key, ...found };
}

// ------------------------------------------------------------------ KV helpers
async function getActivePodRecord(env: Env): Promise<PodRecord | null> {
  const pointer = await env.STATE.get(ACTIVE_POD_KEY, "json");
  const podId = (pointer as { podId?: string } | null)?.podId;
  if (!podId) return null;
  const rec = (await env.STATE.get(podKey(podId), "json")) as PodRecord | null;
  if (!rec) {
    await env.STATE.delete(ACTIVE_POD_KEY);
    return null;
  }
  return rec;
}

async function putPodRecord(env: Env, rec: PodRecord, ttl = POD_TTL_SECONDS): Promise<void> {
  await env.STATE.put(podKey(rec.id), JSON.stringify(rec), { expirationTtl: ttl });
}

async function putActivePointer(env: Env, podId: string): Promise<void> {
  await env.STATE.put(ACTIVE_POD_KEY, JSON.stringify({ podId }), { expirationTtl: POD_TTL_SECONDS });
}

async function clearActivePointer(env: Env, podId: string): Promise<void> {
  const pointer = (await env.STATE.get(ACTIVE_POD_KEY, "json")) as { podId?: string } | null;
  if (!pointer || pointer.podId === podId) await env.STATE.delete(ACTIVE_POD_KEY);
}

async function putJob(env: Env, job: JobRecord): Promise<void> {
  await env.STATE.put(jobKey(job.jobId), JSON.stringify(job), { expirationTtl: JOB_TTL_SECONDS });
}

async function listJobs(env: Env, filter?: (job: JobRecord) => boolean): Promise<JobRecord[]> {
  const keys = await env.STATE.list({ prefix: "job:" });
  const jobs: JobRecord[] = [];
  for (const k of keys.keys) {
    const job = (await env.STATE.get(k.name, "json")) as JobRecord | null;
    if (job && (!filter || filter(job))) jobs.push(job);
  }
  return jobs.sort((a, b) => a.createdAt - b.createdAt);
}

interface ActivePodState {
  rec: PodRecord;
  pod: PodInfo | null;
  alive: boolean; // pod exists and can accept work (RUNNING / STARTING / PROVISIONING) or be woken (EXITED / ERROR)
  dead: boolean; // terminated or gone
}

async function resolveActivePod(env: Env, client: RunpodClient): Promise<ActivePodState | null> {
  const rec = await getActivePodRecord(env);
  if (!rec) return null;
  if (rec.terminated) {
    await clearActivePointer(env, rec.id);
    return { rec, pod: null, alive: false, dead: true };
  }
  let pod: PodInfo | null = null;
  try {
    pod = await client.getPod(rec.id);
  } catch (err) {
    throw new GatewayError(`cannot read pod ${rec.id}: ${err instanceof Error ? err.message : String(err)}`, "runpod_api_error");
  }
  const status = pod?.status ?? "TERMINATED";
  const dead = !pod || status === "TERMINATED";
  return { rec, pod, alive: !dead, dead };
}

async function failRunningJobs(env: Env, podId: string, reason: string): Promise<number> {
  const running = await listJobs(env, (j) => j.podId === podId && j.status === "running");
  for (const job of running) {
    job.status = "failed";
    job.error = job.error ?? reason;
    job.finishedAt = Date.now();
    await putJob(env, job);
  }
  return running.length;
}

// ------------------------------------------------------------------ cloud_gpu_start
export interface CloudGpuStartArgs {
  gpu: string;
  max_minutes?: number;
  budget_cap?: number;
}

export async function cloudGpuStart(env: Env, args: CloudGpuStartArgs): Promise<Record<string, unknown>> {
  const client = createRunpodClient(env);
  const gpu = resolveGpu(args.gpu);

  const maxMinutes = args.max_minutes === undefined ? 30 : Number(args.max_minutes);
  if (!Number.isFinite(maxMinutes) || maxMinutes <= 0 || maxMinutes > MAX_MINUTES_CAP) {
    throw new GatewayError(`max_minutes must be > 0 and <= ${MAX_MINUTES_CAP} (got ${args.max_minutes})`, "invalid_max_minutes");
  }
  const estimateUsd = Number((gpu.approxHrUsd * (maxMinutes / 60)).toFixed(3));
  let budgetCap: number | undefined;
  if (args.budget_cap !== undefined) {
    budgetCap = Number(args.budget_cap);
    if (!Number.isFinite(budgetCap) || budgetCap < 0) {
      throw new GatewayError("budget_cap must be a nonnegative number (USD)", "invalid_budget_cap");
    }
    if (estimateUsd > budgetCap) {
      throw new GatewayError(
        `estimated cost $${estimateUsd} for ${maxMinutes} min on ${gpu.id} exceeds budget_cap $${budgetCap}`,
        "budget_cap_exceeded",
      );
    }
  }

  // One pod at a time.
  const existing = await resolveActivePod(env, client);
  if (existing && !existing.dead) {
    throw new GatewayError(
      `a pod is already active: ${existing.rec.id} (${existing.pod?.status ?? "unknown"}). Stop it with cloud_gpu_stop before starting another.`,
      "pod_already_active",
    );
  }
  if (existing && existing.dead) {
    await clearActivePointer(env, existing.rec.id);
    const stale = { ...existing.rec, terminated: true, terminatedAt: existing.rec.terminatedAt ?? Date.now(), status: "TERMINATED" as const };
    await putPodRecord(env, stale, 3600);
  }

  const balance = await client.getBalance();
  if (balance && balance.balanceAmount < estimateUsd) {
    throw new GatewayError(
      `RunPod balance $${balance.balanceAmount} is lower than the estimated cost $${estimateUsd}`,
      "insufficient_balance",
    );
  }

  const now = Date.now();
  const expiresAt = now + Math.round(maxMinutes * 60_000);
  const podToken = randomToken();
  const image = env.CLOUD3D_IMAGE ?? "ghcr.io/ghanom/harrek-cloud3d:latest";

  const pod = await client.createPod({
    name: `harrek-cloud3d-${gpu.key}`,
    image,
    gpuId: gpu.id,
    ports: ["21849/http"],
    env: {
      MCP_TOKEN: podToken,
      IDLE_STOP_MINUTES: String(Math.max(1, Math.round(maxMinutes))),
      WORK_DIR: "/work/sessions",
    },
    stopAt: new Date(expiresAt).toISOString(),
    terminateOnExit: true,
    diskGb: 30,
  });

  const rec: PodRecord = {
    id: pod.id,
    token: podToken,
    gpu: gpu.key,
    gpuId: gpu.id,
    image,
    createdAt: now,
    maxMinutes,
    expiresAt,
    budgetCapUsd: budgetCap,
    approxHrUsd: gpu.approxHrUsd,
    status: pod.status,
  };
  await putPodRecord(env, rec);
  await putActivePointer(env, pod.id);

  const costPerHr = pod.costPerHrUsd > 0 ? pod.costPerHrUsd : gpu.approxHrUsd;
  return {
    mock: client.mock,
    pod_id: pod.id,
    status: pod.status,
    gpu: gpu.id,
    image,
    port: 21849,
    proxy_url: pod.proxyUrl,
    mcp_url: `${pod.proxyUrl}/mcp`,
    created_at: new Date(now).toISOString(),
    stop_at: new Date(expiresAt).toISOString(),
    max_minutes: maxMinutes,
    budget_cap_usd: budgetCap ?? null,
    cost_per_hr_usd: costPerHr,
    estimated_max_cost_usd: Number((costPerHr * (maxMinutes / 60)).toFixed(3)),
    pod_token: "(generated per pod, stored in KV only)",
    balance_usd: balance ? balance.balanceAmount : null,
  };
}

async function latestTerminatedPod(env: Env): Promise<PodRecord | null> {
  const keys = await env.STATE.list({ prefix: "pod:" });
  let best: PodRecord | null = null;
  for (const k of keys.keys) {
    const rec = (await env.STATE.get(k.name, "json")) as PodRecord | null;
    if (!rec || !rec.terminated) continue;
    if (!best || (rec.terminatedAt ?? rec.createdAt) > (best.terminatedAt ?? best.createdAt)) best = rec;
  }
  return best;
}

// ------------------------------------------------------------------ cloud_gpu_status
export async function cloudGpuStatus(env: Env): Promise<Record<string, unknown>> {
  const client = createRunpodClient(env);
  const balance: Balance | null = await client.getBalance();
  const state = await resolveActivePod(env, client);

  const base = {
    mock: client.mock,
    balance: balance ? { amount_usd: balance.balanceAmount, billing_mode: balance.billingMode } : null,
  };

  if (!state) {
    const last = await latestTerminatedPod(env);
    return {
      ...base,
      active: false,
      pod: null,
      last_pod: last
        ? { pod_id: last.id, status: "TERMINATED", terminated_at: new Date(last.terminatedAt ?? last.createdAt).toISOString() }
        : null,
      jobs: { running: 0, total: 0 },
    };
  }
  if (state.dead) {
    await clearActivePointer(env, state.rec.id);
    return {
      ...base,
      active: false,
      pod: null,
      last_pod: {
        pod_id: state.rec.id,
        status: "TERMINATED",
        terminated_at: new Date(state.rec.terminatedAt ?? Date.now()).toISOString(),
      },
      jobs: { running: 0, total: 0 },
    };
  }

  const { rec, pod } = state;
  const now = Date.now();
  const elapsedMin = Math.max(0, (now - rec.createdAt) / 60000);
  const remainingMin = Math.max(0, (rec.expiresAt - now) / 60000);
  const costPerHr = pod && pod.costPerHrUsd > 0 ? pod.costPerHrUsd : rec.approxHrUsd;
  // A stopped pod bills no compute; only count time while it is not EXITED.
  const billableMinutes = pod && pod.status === "EXITED" ? 0 : elapsedMin;
  const jobs = await listJobs(env, (j) => j.podId === rec.id);
  const running = jobs.filter((j) => j.status === "running");

  return {
    ...base,
    active: true,
    pod: {
      pod_id: rec.id,
      name: pod?.name ?? "",
      status: pod?.status ?? "UNKNOWN",
      gpu: rec.gpuId,
      image: rec.image,
      mcp_url: `${podProxyUrl(rec.id)}/mcp`,
      created_at: new Date(rec.createdAt).toISOString(),
      stop_at: new Date(rec.expiresAt).toISOString(),
      max_minutes: rec.maxMinutes,
      elapsed_minutes: Number(elapsedMin.toFixed(2)),
      remaining_minutes: Number(remainingMin.toFixed(2)),
      cost_per_hr_usd: costPerHr,
      estimated_cost_usd: Number((costPerHr * (billableMinutes / 60)).toFixed(3)),
      max_cost_usd: Number((costPerHr * (rec.maxMinutes / 60)).toFixed(3)),
      budget_cap_usd: rec.budgetCapUsd ?? null,
      last_job_id: rec.lastJobId ?? null,
      last_job_at: rec.lastJobAt ? new Date(rec.lastJobAt).toISOString() : null,
    },
    jobs: {
      running: running.length,
      total: jobs.length,
      last_job_id: jobs.length ? jobs[jobs.length - 1].jobId : null,
    },
  };
}

// ------------------------------------------------------------------ cloud_gpu_stop
export interface CloudGpuStopArgs {
  mode?: "stop" | "terminate";
  pod_id?: string;
}

export async function cloudGpuStop(env: Env, args: CloudGpuStopArgs): Promise<Record<string, unknown>> {
  const client = createRunpodClient(env);
  const mode = (args.mode ?? "terminate").toLowerCase();
  if (mode !== "stop" && mode !== "terminate") {
    throw new GatewayError('mode must be "stop" or "terminate"', "invalid_mode");
  }

  let rec = await getActivePodRecord(env);
  if (args.pod_id && (!rec || rec.id !== args.pod_id)) {
    rec = (await env.STATE.get(podKey(args.pod_id), "json")) as PodRecord | null;
  }
  if (!rec) throw new GatewayError("no active pod to stop", "no_active_pod");
  if (rec.terminated) {
    await clearActivePointer(env, rec.id);
    return { mock: client.mock, pod_id: rec.id, mode, already_terminated: true, status: "TERMINATED" };
  }

  let status: string;
  if (mode === "terminate") {
    await client.terminatePod(rec.id);
    status = "TERMINATED";
  } else {
    const pod = await client.stopPod(rec.id);
    status = pod.status || "EXITED";
  }
  rec.terminated = mode === "terminate";
  if (rec.terminated) rec.terminatedAt = Date.now();
  rec.status = status;
  await putPodRecord(env, rec, mode === "terminate" ? 3600 : POD_TTL_SECONDS);
  await clearActivePointer(env, rec.id);
  const failedJobs = await failRunningJobs(env, rec.id, `pod ${mode === "terminate" ? "terminated" : "stopped"} by cloud_gpu_stop`);

  return {
    mock: client.mock,
    pod_id: rec.id,
    mode,
    status,
    failed_jobs: failedJobs,
    stopped_at: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ blender_job_run
export interface BlenderJobRunArgs {
  prompt?: string;
  script?: string;
  mode?: string;
  resolution?: string;
  seconds?: number;
  samples?: number;
  fps?: number;
}

function parseResolution(input: string | undefined): { width: number; height: number; text: string } {
  const text = String(input ?? "640x360").toLowerCase().trim();
  const m = /^(\d{2,4})x(\d{2,4})$/.exec(text);
  if (!m) throw new GatewayError(`resolution must look like 640x360 (got "${input}")`, "invalid_resolution");
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (width < 64 || height < 64 || width > 3840 || height > 3840) {
    throw new GatewayError("resolution must be between 64x64 and 3840x3840", "invalid_resolution");
  }
  if (width * height > 1920 * 1080) {
    throw new GatewayError("resolution above 1920x1080 pixel count is not allowed in this stage", "invalid_resolution");
  }
  return { width, height, text: `${width}x${height}` };
}

async function waitForRunning(client: RunpodClient, podId: string, timeoutMs: number): Promise<PodInfo> {
  const started = Date.now();
  let last: PodInfo | null = null;
  while (Date.now() - started < timeoutMs) {
    last = await client.getPod(podId);
    if (!last) throw new GatewayError(`pod ${podId} disappeared while waiting for RUNNING`, "pod_not_found");
    if (last.status === "RUNNING") return last;
    if (last.status === "TERMINATED" || last.status === "ERROR") {
      throw new GatewayError(`pod ${podId} is ${last.status}`, "pod_not_running");
    }
    await new Promise((r) => setTimeout(r, client.mock ? 10 : 3000));
  }
  throw new GatewayError(`pod ${podId} not RUNNING after ${Math.round(timeoutMs / 1000)}s (last status: ${last?.status ?? "unknown"})`, "pod_start_timeout");
}

export async function blenderJobRun(env: Env, args: BlenderJobRunArgs): Promise<Record<string, unknown>> {
  const client = createRunpodClient(env);
  const prompt = (args.prompt ?? "").trim();
  const script = (args.script ?? "").trim();
  if (!prompt && !script) throw new GatewayError("provide either prompt or script", "missing_prompt_or_script");

  const kind: "animation" | "still" = (args.mode ?? "animation").toLowerCase() === "still" ? "still" : "animation";
  if (args.mode && !["animation", "still"].includes(String(args.mode).toLowerCase())) {
    throw new GatewayError('mode must be "animation" or "still"', "invalid_mode");
  }
  const { width, height, text: resolution } = parseResolution(args.resolution);
  const seconds = args.seconds === undefined ? 3 : Number(args.seconds);
  if (!Number.isFinite(seconds) || seconds < 0.5 || seconds > 60) {
    throw new GatewayError("seconds must be between 0.5 and 60", "invalid_seconds");
  }
  const samples = args.samples === undefined ? 16 : Number(args.samples);
  if (!Number.isInteger(samples) || samples < 1 || samples > 256) {
    throw new GatewayError("samples must be an integer between 1 and 256", "invalid_samples");
  }
  const fps = args.fps === undefined ? 24 : Number(args.fps);
  if (!Number.isInteger(fps) || fps < 1 || fps > 60) {
    throw new GatewayError("fps must be an integer between 1 and 60", "invalid_fps");
  }

  // GitHub Actions path (no RunPod, no GPU): used when RUNPOD_API_KEY is missing or RUNPOD_MOCK=1.
  const useGh = isMock(env) || !env.RUNPOD_API_KEY;
  if (useGh) {
    const jobId = randomJobId();
    const outputDir = `/work/sessions/${jobId}`;
    const code = buildBlenderScript({
      prompt: prompt || "Harrek motion title",
      script: script || undefined,
      mode: kind,
      width,
      height,
      seconds,
      samples,
      fps,
      outputDir,
    });
    const scriptB64 = base64EncodeUtf8(code);
    const startedAt = Date.now();
    await (await import("./github")).ghDispatch(env as any, "mcp-blender-job.yml", {
      jobId,
      scriptB64,
      mode: kind,
      width: String(width),
      height: String(height),
      seconds: String(seconds),
      fps: String(fps),
      samples: String(samples),
    });
    let runId: number | null = null;
    const { ghFindRun } = await import("./github");
    for (let i = 0; i < 15 && !runId; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      runId = await ghFindRun(env as any, "mcp-blender-job.yml", jobId, startedAt);
    }
    if (runId) {
      try {
        await env.STATE.put(`runJob:${runId}`, jobId, { expirationTtl: 172800 });
        await env.STATE.put(`jobRun:${jobId}`, String(runId), { expirationTtl: 172800 });
        await env.STATE.put(`jobKind:${jobId}`, kind, { expirationTtl: 172800 });
      } catch {
        // KV write is best-effort.
      }
    }
    const tag = `job-${jobId}`;
    const asset = kind === "still" ? "final.png" : "final.mp4";
    const { releaseAssetUrl } = await import("./github");
    return {
      jobId,
      runId,
      status: "dispatched",
      resultUrl: releaseAssetUrl(env as any, tag, asset),
    };
  }

  const state = await resolveActivePod(env, client);
  if (!state || state.dead) {
    throw new GatewayError("no active pod. Call cloud_gpu_start first.", "no_active_pod");
  }
  let { rec, pod } = state;

  // Wake the pod when it is stopped/errored, or wait while it is still starting.
  if (!pod || pod.status === "EXITED" || pod.status === "ERROR") {
    const stopAt = new Date(Math.max(rec.expiresAt, Date.now() + 60_000)).toISOString();
    await client.startPod(rec.id, stopAt);
    pod = await waitForRunning(client, rec.id, client.mock ? 1000 : 180_000);
  } else if (pod.status !== "RUNNING") {
    pod = await waitForRunning(client, rec.id, client.mock ? 1000 : 180_000);
  }
  rec.status = pod.status;

  const jobId = randomJobId();
  const frames = Math.max(2, Math.round(seconds * fps));
  const outputDir = `/work/sessions/${jobId}`;
  const code = buildBlenderScript({
    prompt: prompt || "Harrek motion title",
    script: script || undefined,
    mode: kind,
    width,
    height,
    seconds,
    samples,
    fps,
    outputDir,
  });

  const job: JobRecord = {
    jobId,
    podId: rec.id,
    kind,
    prompt,
    script: script || undefined,
    params: { resolution, seconds, samples, fps, frames },
    status: "running",
    createdAt: Date.now(),
    outputDir,
  };
  await putJob(env, job);

  const t0 = Date.now();
  const call = await podToolCall(env, rec, "exec_python", { code });
  job.elapsedSeconds = Number(((Date.now() - t0) / 1000).toFixed(2));

  if (!call.ok) {
    job.status = "failed";
    job.error = call.error ?? "pod exec_python failed";
    job.finishedAt = Date.now();
    await putJob(env, job);
    rec.lastJobAt = Date.now();
    rec.lastJobId = jobId;
    await putPodRecord(env, rec);
    return {
      job_id: jobId,
      pod_id: rec.id,
      status: job.status,
      kind,
      elapsed_seconds: job.elapsedSeconds,
      error: job.error,
    };
  }

  const files = await collectOutputFiles(env, client, rec, job, call.data);
  job.status = "succeeded";
  job.files = files;
  job.podResult = call.data;
  job.finishedAt = Date.now();
  await putJob(env, job);
  rec.lastJobAt = Date.now();
  rec.lastJobId = jobId;
  await putPodRecord(env, rec);

  return {
    job_id: jobId,
    pod_id: rec.id,
    status: job.status,
    kind,
    mode: kind,
    resolution,
    seconds,
    fps,
    frames,
    samples,
    elapsed_seconds: job.elapsedSeconds,
    output_dir: outputDir,
    files,
  };
}

async function collectOutputFiles(
  env: Env,
  client: RunpodClient,
  rec: PodRecord,
  job: JobRecord,
  podResult: unknown,
): Promise<OutputFile[]> {
  const base = podProxyUrl(rec.id);
  if (client.mock) {
    const name = job.kind === "still" ? "frame.png" : "preview.mp4";
    return [
      {
        name,
        path: `${job.jobId}/${name}`,
        size_bytes: job.kind === "still" ? 120_000 : 1_500_000,
        url: `${base}/mock/${job.jobId}/${name}`,
        mcp_url: `${base}/mcp`,
        download_tool: "download_file",
        session_id: job.jobId,
      },
    ];
  }

  // Real pod: prefer the file list returned by the script, else ask the pod.
  const fromScript = (podResult as { files?: string[] } | null)?.files;
  let names: string[] = Array.isArray(fromScript) ? fromScript : [];
  if (!names.length) {
    const listed = await podToolCall(env, rec, "list_files", { session_id: job.jobId, path: "." });
    const entries = (listed.data as { entries?: Array<{ path?: string }> } | null)?.entries ?? [];
    names = entries.map((e) => String(e.path ?? "")).filter(Boolean);
  }
  const jobName = (p: string) => p.split("/").pop() || p;
  return names.map((p) => ({
    name: jobName(p),
    path: p.startsWith(`${job.jobId}/`) ? p : `${job.jobId}/${jobName(p)}`,
    url: `${base}/mcp`,
    mcp_url: `${base}/mcp`,
    download_tool: "download_file",
    session_id: job.jobId,
  }));
}

// ------------------------------------------------------------------ blender_job_status / result
async function getJob(env: Env, jobId: string): Promise<JobRecord> {
  if (!jobId || !/^job_[a-f0-9]{4,32}$/.test(jobId)) throw new GatewayError("invalid job_id", "invalid_job_id");
  const job = (await env.STATE.get(jobKey(jobId), "json")) as JobRecord | null;
  if (!job) throw new GatewayError(`job ${jobId} not found (or expired)`, "job_not_found");
  return job;
}

export async function blenderJobStatus(env: Env, args: { job_id?: string; jobId?: string; runId?: number; run_id?: number }): Promise<Record<string, unknown>> {
  let runId = Number(args.runId ?? args.run_id);
  const jobIdArg = String(args.jobId ?? args.job_id ?? "");
  if (!runId && jobIdArg) {
    try {
      const mapped = await env.STATE.get(`jobRun:${jobIdArg}`);
      if (mapped) runId = Number(mapped);
    } catch { /* ignore */ }
  }
  if (runId) {
    const { ghRun, releaseAssetUrl } = await import("./github");
    const r = await ghRun(env as any, runId);
    let jobId = jobIdArg || null;
    if (!jobId) {
      try { jobId = await env.STATE.get(`runJob:${runId}`); } catch { jobId = null; }
    }
    if (!jobId && r.display_title) {
      const dt = r.display_title.trim();
      if (/^job_[a-f0-9]{4,32}$/i.test(dt)) jobId = dt;
    }
    const kind = jobId ? await env.STATE.get(`jobKind:${jobId}`) : null;
    const asset = kind === "still" ? "final.png" : "final.mp4";
    const tag = jobId ? `job-${jobId}` : null;
    const resultUrl = tag ? releaseAssetUrl(env as any, tag, asset) : null;
    let resultAvailable: boolean | null = null;
    if (resultUrl && r.status === "completed" && r.conclusion === "success") {
      try {
        const head = await fetch(resultUrl, { method: "HEAD" });
        resultAvailable = head.ok;
      } catch { resultAvailable = false; }
    }
    return { runId, jobId, status: r.status, conclusion: r.conclusion, resultUrl, resultAvailable };
  }
  if (!jobIdArg) throw new GatewayError("runId or jobId/job_id is required", "invalid_args");
  const job = await getJob(env, jobIdArg);
  const firstUrl = job.files?.[0]?.url ?? null;
  return {
    mock: isMock(env),
    job_id: job.jobId,
    pod_id: job.podId,
    status: job.status,
    kind: job.kind,
    prompt: job.prompt.slice(0, 120),
    params: job.params,
    created_at: new Date(job.createdAt).toISOString(),
    finished_at: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
    elapsed_seconds: job.elapsedSeconds ?? null,
    output_dir: job.outputDir,
    files_ready: job.status === "succeeded" ? (job.files?.length ?? 0) : 0,
    result_consumed: Boolean(job.podStopped),
    resultUrl: firstUrl,
    resultAvailable: job.status === "succeeded" && (job.files?.length ?? 0) > 0,
    error: job.error ?? null,
  };
}

export async function blenderJobResult(env: Env, args: { job_id?: string; jobId?: string; runId?: number; run_id?: number; mode?: string }): Promise<Record<string, unknown>> {
  let runId = Number(args.runId ?? args.run_id);
  const jobIdArg = String(args.jobId ?? args.job_id ?? "");
  if (!runId && jobIdArg) {
    try {
      const mapped = await env.STATE.get(`jobRun:${jobIdArg}`);
      if (mapped) runId = Number(mapped);
    } catch { /* ignore */ }
  }
  if (runId) {
    let jobId = jobIdArg || null;
    if (!jobId) {
      try { jobId = await env.STATE.get(`runJob:${runId}`); } catch { jobId = null; }
    }
    const kind = jobId ? await env.STATE.get(`jobKind:${jobId}`) : null;
    const asset = kind === "still" ? "final.png" : "final.mp4";
    const tag = jobId ? (jobId.startsWith("job-") ? jobId : `job-${jobId}`) : null;
    const { releaseAssetUrl } = await import("./github");
    return { jobId, runId, resultUrl: tag ? releaseAssetUrl(env as any, tag, asset) : null };
  }
  const client = createRunpodClient(env);
  if (!jobIdArg) throw new GatewayError("job_id is required", "invalid_args");
  const job = await getJob(env, jobIdArg);
  if (job.status === "running") {
    return { mock: client.mock, job_id: job.jobId, ready: false, status: "running" };
  }
  if (job.status === "failed") {
    return { mock: client.mock, job_id: job.jobId, ready: false, status: "failed", error: job.error ?? "job failed" };
  }

  const mode = (args.mode ?? "terminate").toLowerCase();
  if (mode !== "stop" && mode !== "terminate") throw new GatewayError('mode must be "stop" or "terminate"', "invalid_mode");

  // Stop/terminate the pod as soon as the result is handed over.
  let podStopped = Boolean(job.podStopped);
  let stopStatus = "ALREADY_STOPPED";
  if (!job.podStopped) {
    const rec = (await env.STATE.get(podKey(job.podId), "json")) as PodRecord | null;
    if (rec && !rec.terminated) {
      try {
        if (mode === "terminate") {
          await client.terminatePod(rec.id);
          stopStatus = "TERMINATED";
          rec.terminated = true;
          rec.terminatedAt = Date.now();
        } else {
          const pod = await client.stopPod(rec.id);
          stopStatus = pod.status || "EXITED";
        }
        rec.status = stopStatus as PodRecord["status"];
        await putPodRecord(env, rec, mode === "terminate" ? 3600 : POD_TTL_SECONDS);
      } catch (err) {
        stopStatus = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
      }
      await clearActivePointer(env, rec.id);
      podStopped = true;
      job.podStopped = true;
      job.stopMode = mode;
      await putJob(env, job);
    } else {
      podStopped = true;
      job.podStopped = true;
      await putJob(env, job);
    }
  }

  const files = job.files ?? [];
  return {
    mock: client.mock,
    job_id: job.jobId,
    pod_id: job.podId,
    ready: true,
    status: "succeeded",
    kind: job.kind,
    elapsed_seconds: job.elapsedSeconds ?? null,
    files,
    links: files.map((f) => f.url).filter(Boolean),
    pod: { pod_id: job.podId, stopped: podStopped, mode: job.stopMode ?? mode, status: stopStatus },
  };
}

// ------------------------------------------------------------------ blender_upload / blender_files
function sanitizeUploadName(input: string): string {
  const name = String(input ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(name) || name.includes("..")) {
    throw new GatewayError("name must be a simple file name (letters, digits, . _ -), no folders", "invalid_name");
  }
  return name;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function blenderUpload(env: Env, args: { name?: string; url?: string }): Promise<Record<string, unknown>> {
  const client = createRunpodClient(env);
  const name = sanitizeUploadName(String(args.name ?? ""));
  const rawUrl = String(args.url ?? "").trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new GatewayError("url must be a valid http(s) URL", "invalid_url");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new GatewayError("url must use http or https", "invalid_url");
  }

  const state = await resolveActivePod(env, client);
  if (!state || state.dead) throw new GatewayError("no active pod. Call cloud_gpu_start first.", "no_active_pod");
  if (!state.pod || state.pod.status !== "RUNNING") {
    throw new GatewayError(`pod ${state.rec.id} is not RUNNING (status: ${state.pod?.status ?? "unknown"})`, "pod_not_running");
  }
  const rec = state.rec;

  if (client.mock) {
    const call = await podToolCall(env, rec, "upload_file", { session_id: SHARED_SESSION, path: name, data_base64: "", offset: 0, overwrite: true });
    return {
      mock: true,
      uploaded: true,
      name,
      url: rawUrl,
      bytes: 0,
      chunks: 0,
      session_id: SHARED_SESSION,
      path: `${SHARED_SESSION}/${name}`,
      pod_id: rec.id,
      pod_result: call.data ?? null,
    };
  }

  const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;
  let res: Response;
  try {
    res = await fetch(parsed.toString(), { redirect: "follow" });
  } catch (err) {
    throw new GatewayError(`could not fetch url: ${err instanceof Error ? err.message : String(err)}`, "upload_fetch_failed");
  }
  if (!res.ok) throw new GatewayError(`could not fetch url: HTTP ${res.status}`, "upload_fetch_failed");
  const lenHeader = Number(res.headers.get("content-length") ?? "0");
  if (lenHeader > maxBytes) throw new GatewayError(`file is larger than ${MAX_UPLOAD_MB} MB`, "file_too_large");
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new GatewayError(`file is larger than ${MAX_UPLOAD_MB} MB`, "file_too_large");

  const chunkSize = 1024 * 1024;
  let chunks = 0;
  for (let offset = 0; offset < buf.length || offset === 0; offset += chunkSize) {
    const slice = buf.subarray(offset, Math.min(offset + chunkSize, buf.length));
    const call = await podToolCall(env, rec, "upload_file", {
      session_id: SHARED_SESSION,
      path: name,
      data_base64: toBase64(slice),
      offset,
      overwrite: offset === 0,
    });
    if (!call.ok) throw new GatewayError(`pod upload failed at chunk ${chunks}: ${call.error ?? "unknown"}`, "pod_upload_failed");
    chunks++;
    if (buf.length === 0) break;
  }
  return {
    mock: false,
    uploaded: true,
    name,
    url: rawUrl,
    bytes: buf.length,
    chunks,
    session_id: SHARED_SESSION,
    path: `${SHARED_SESSION}/${name}`,
    pod_id: rec.id,
  };
}

export async function blenderFiles(env: Env): Promise<Record<string, unknown>> {
  const client = createRunpodClient(env);
  const state = await resolveActivePod(env, client);
  if (!state || state.dead) throw new GatewayError("no active pod. Call cloud_gpu_start first.", "no_active_pod");
  if (!state.pod || state.pod.status !== "RUNNING") {
    throw new GatewayError(`pod ${state.rec.id} is not RUNNING (status: ${state.pod?.status ?? "unknown"})`, "pod_not_running");
  }
  const rec = state.rec;
  const listed = await podToolCall(env, rec, "list_files", { session_id: SHARED_SESSION, path: "." });
  const health = await podToolCall(env, rec, "blender_health", {});
  const entries = (listed.data as { entries?: unknown[] } | null)?.entries ?? [];
  return {
    mock: client.mock,
    pod_id: rec.id,
    session_id: SHARED_SESSION,
    files: entries,
    health: health.ok ? health.data : { error: health.error },
    list_error: listed.ok ? null : listed.error,
  };
}

// ------------------------------------------------------------------ cron watchdog
export interface WatchdogAction {
  pod_id: string;
  action: "terminated_expired" | "terminated_idle" | "cleared_stale";
  status?: string;
  failed_jobs?: number;
}

export async function runWatchdog(env: Env, now = Date.now()): Promise<{ checked: number; actions: WatchdogAction[] }> {
  const client = createRunpodClient(env);
  const idleLimitMs = Math.max(0, Number(env.IDLE_POD_MINUTES ?? "10")) * 60_000;
  const actions: WatchdogAction[] = [];

  // Collect every tracked pod record (pod:<id>) plus the active pointer.
  const podIds = new Set<string>();
  const pointer = (await env.STATE.get(ACTIVE_POD_KEY, "json")) as { podId?: string } | null;
  if (pointer?.podId) podIds.add(pointer.podId);
  const listed = await env.STATE.list({ prefix: "pod:" });
  for (const k of listed.keys) podIds.add(k.name.slice("pod:".length));

  for (const podId of podIds) {
    const rec = (await env.STATE.get(podKey(podId), "json")) as PodRecord | null;
    if (!rec) {
      await clearActivePointer(env, podId);
      continue;
    }
    if (rec.terminated) {
      await clearActivePointer(env, podId);
      continue;
    }

    let pod: PodInfo | null = null;
    try {
      pod = await client.getPod(rec.id);
    } catch (err) {
      // API error: do not guess; next cron run will retry.
      continue;
    }

    if (!pod || pod.status === "TERMINATED") {
      rec.terminated = true;
      rec.terminatedAt = rec.terminatedAt ?? now;
      rec.status = "TERMINATED";
      await putPodRecord(env, rec, 3600);
      await clearActivePointer(env, rec.id);
      const failed = await failRunningJobs(env, rec.id, "pod vanished or was terminated (watchdog)");
      actions.push({ pod_id: rec.id, action: "cleared_stale", status: "TERMINATED", failed_jobs: failed });
      continue;
    }

    const jobs = await listJobs(env, (j) => j.podId === rec.id && j.status === "running");
    const expired = now >= rec.expiresAt;
    const lastActivity = Math.max(rec.createdAt, rec.lastJobAt ?? 0);
    const idleTooLong = jobs.length === 0 && now - lastActivity >= idleLimitMs;

    if (expired || idleTooLong) {
      try {
        await client.terminatePod(rec.id);
      } catch (err) {
        continue; // try again on the next cron run
      }
      rec.terminated = true;
      rec.terminatedAt = now;
      rec.status = "TERMINATED";
      await putPodRecord(env, rec, 3600);
      await clearActivePointer(env, rec.id);
      const reason = expired
        ? `pod passed max_minutes (${rec.maxMinutes} min) and was terminated by the watchdog`
        : `pod had no job for ${env.IDLE_POD_MINUTES ?? "10"} min and was terminated by the watchdog`;
      const failed = await failRunningJobs(env, rec.id, reason);
      actions.push({
        pod_id: rec.id,
        action: expired ? "terminated_expired" : "terminated_idle",
        status: "TERMINATED",
        failed_jobs: failed,
      });
    }
  }

  return { checked: podIds.size, actions };
}
