import type { Env } from "./types";
import { GatewayError } from "./types";

type E = Env & { GITHUB_TOKEN?: string; GITHUB_OWNER?: string; GITHUB_REPO?: string };

function p2(n: number): string { return String(n).padStart(2, "0"); }

function newJobId(): string {
  const d = new Date();
  const stamp = `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}-${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}`;
  const rnd = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  return `${stamp}-${rnd}`;
}

const DEFAULT_COLORS = { bg: "#0B0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#C24A2A" };

export async function harrekVideo(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const brief = String(args.brief || "").replace(/\s+/g, " ").trim();
  if (brief.length < 4) throw new GatewayError("brief is required (4+ chars)", "invalid_args");

  const duration = Math.max(10, Math.min(60, Number(args.duration || 30)));
  const aspect = String(args.aspect || "portrait");
  const cta = String(args.cta || "").slice(0, 26);

  const jobId = newJobId();
  const createdAt = new Date().toISOString();

  const job: Record<string, unknown> = {
    id: jobId,
    createdAt,
    updatedAt: createdAt,
    status: "queued",
    progress: 0,
    currentStep: "plan",
    activity: "في الانتظار…",
    steps: [],
    wf: "render.yml",
    engine: "hyperframes+remotion",
    request: {
      brief,
      duration,
      aspect,
      resolution: "1080",
      quality: "fast",
      style: "tech-neon",
      skills: "",
      attachments: [],
      reverse: false,
      mode: "brief",
      cta,
    },
    attachments: [],
    provider: null,
    model: null,
    notice: "",
    warnings: [],
    attempts: [],
    checks: [],
    metrics: {},
    scenes: [],
    error: null,
    outputs: null,
    ip: "",
  };

  await env.STATE.put(`job:${jobId}`, JSON.stringify(job), { expirationTtl: 60 * 60 * 24 * 14 });

  const inputs = {
    jobId,
    brief,
    duration: String(duration),
    aspect,
    resolution: "1080",
    quality: "fast",
    skills: "",
    style: "tech-neon",
    colors: JSON.stringify(DEFAULT_COLORS),
    voice: "true",
    subtitles: "true",
    music: "true",
    autoEditor: "false",
    cta,
    reference: "",
    attachments: "[]",
    reverse: "false",
  };

  const { ghDispatch, ghFindRun } = await import("./github");
  const startedAt = Date.now();
  await ghDispatch(env as E, "render.yml", inputs);

  let runId: number | null = null;
  for (let i = 0; i < 15 && !runId; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    runId = await ghFindRun(env as E, "render.yml", jobId, startedAt);
  }

  if (runId) {
    try {
      await env.STATE.put(`runJob:${runId}`, jobId, { expirationTtl: 172800 });
      await env.STATE.put(`jobRun:${jobId}`, String(runId), { expirationTtl: 172800 });
    } catch {
      // KV write is best-effort.
    }
    job.runId = runId;
  }

  job.triggeredAt = new Date().toISOString();
  await env.STATE.put(`job:${jobId}`, JSON.stringify(job), { expirationTtl: 60 * 60 * 24 * 14 });

  return {
    jobId,
    status: "queued",
    runId,
    followUrl: `https://kasso.eu.cc/jobs/${jobId}`,
    mediaUrl: `https://kasso.eu.cc/media/${jobId}/final.mp4`,
  };
}

export async function harrekVideoStatus(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const jobId = String(args.job_id || args.jobId || "").trim();
  if (!jobId) throw new GatewayError("job_id is required", "invalid_args");

  const raw = await env.STATE.get(`job:${jobId}`);
  if (!raw) throw new GatewayError("job not found", "not_found");
  const job = JSON.parse(raw);

  if (job.status === "queued" || job.status === "running") {
    let runId = job.runId;
    if (!runId) {
      const mapped = await env.STATE.get(`jobRun:${jobId}`);
      if (mapped) runId = Number(mapped);
    }
    if (runId) {
      try {
        const { ghRun } = await import("./github");
        const r = await ghRun(env as E, runId);
        job.runId = runId;
        if (r.status === "completed") {
          job.status = r.conclusion === "success" ? "done" : "failed";
          if (job.status === "failed" && !job.error) job.error = `GitHub Actions: ${r.conclusion}`;
          if (job.status === "done") {
            job.progress = 100;
            job.activity = "الفيديو جاهز ✅";
            if (!job.outputs) {
              job.outputs = {
                video: "final.mp4",
                poster: "poster.jpg",
                contactSheet: "contact-sheet.jpg",
                srt: "subtitles.srt",
                motionMd: "motion.md",
                storyboard: "storyboard.json",
                checks: "checks.json",
              };
            }
          }
        } else {
          job.status = "running";
          job.progress = Math.max(job.progress || 0, 10);
          job.activity = r.status === "queued" ? "في انتظار runner…" : "قيد التنفيذ في GitHub Actions…";
        }
        await env.STATE.put(`job:${jobId}`, JSON.stringify(job), { expirationTtl: 60 * 60 * 24 * 14 });
      } catch {
        // ignore; return cached
      }
    }
  }

  return {
    jobId,
    status: job.status,
    currentStep: job.currentStep,
    progress: job.progress,
    activity: job.activity,
    error: job.error,
    runId: job.runId,
    runUrl: job.runUrl,
    mediaUrl: `https://kasso.eu.cc/media/${jobId}/final.mp4`,
  };
}

export async function harrekVideoResult(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const jobId = String(args.job_id || args.jobId || "").trim();
  if (!jobId) throw new GatewayError("job_id is required", "invalid_args");

  const raw = await env.STATE.get(`job:${jobId}`);
  if (!raw) throw new GatewayError("job not found", "not_found");
  const job = JSON.parse(raw);

  const mediaUrl = `https://kasso.eu.cc/media/${jobId}/final.mp4`;

  if (job.status === "done" || job.status === "succeeded") {
    return {
      jobId,
      status: "done",
      mediaUrl,
      checks: job.checks || [],
      outputs: job.outputs,
      metrics: job.metrics || {},
    };
  }

  if (job.status === "failed") {
    return {
      jobId,
      status: "failed",
      error: job.error,
      checks: job.checks || [],
      mediaUrl,
    };
  }

  return {
    jobId,
    status: job.status,
    message: "الفيديو لم ينتهِ بعد. استخدم harrek_video_status للتحقق من التقدم.",
    mediaUrl,
  };
}
