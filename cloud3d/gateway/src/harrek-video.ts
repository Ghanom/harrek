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

const DEFAULT_COLORS: Record<string, string> = { bg: "#0B0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#C24A2A" };

// ---------- prompt parsing (colors, style, shape, language, engine) ----------

export function is3D(brief: string): boolean {
  const lower = brief.toLowerCase();
  const kw = ["3d", "3-d", "blender", "cube", "sphere", "space", "ثلاثي", "ثلاثية", "الأبعاد", "ابعاد", "مكعب", "كرة", "فضاء", "مجسم", "beldr", "بلندر"];
  return kw.some((k) => lower.includes(k.toLowerCase()));
}

export function detectColorsFromBrief(brief: string): Record<string, string> {
  const out: Record<string, string> = {};
  const lower = brief.toLowerCase();
  const rules: Array<[string[], string]> = [
    [["أزرق", "زرقاء", "blue", "bleu"], "#2563EB"],
    [["ذهبي", "ذهبية", "gold", "doré", "dore"], "#E8B45A"],
    [["أحمر", "حمراء", "red", "rouge"], "#DC2626"],
    [["أخضر", "خضراء", "green", "vert"], "#16A34A"],
    [["برتقالي", "برتقالية", "orange"], "#FF6B2C"],
    [["بنفسجي", "بنفسجية", "violet", "purple"], "#7C3AED"],
    [["وردي", "وردية", "rose", "pink"], "#E85D75"],
    [["أبيض", "بيضاء", "white", "blanc"], "#F5EFE6"],
    [["أسود", "سوداء", "black", "noir"], "#0B0908"],
  ];
  for (const [words, hex] of rules) {
    if (words.some((w) => lower.includes(w))) { out.primary = hex; break; }
  }
  // "خلفية زرقاء" / "fond bleu" / "blue background" -> background color, not the primary.
  const bgMatch = /(?:خلفية|fond|background|arrière-plan)[^,,.]{0,24}/.exec(lower);
  if (bgMatch) {
    for (const [words, hex] of rules) {
      if (words.some((w) => bgMatch[0].includes(w))) { out.bg = hex; break; }
    }
  }
  return out;
}

export function detectStyle(brief: string): string {
  const lower = brief.toLowerCase();
  if (is3D(brief)) return "3d-cinematic";
  if (["سينمائي", "cinema", "cinématique", "cinematique"].some((k) => lower.includes(k))) return "cinema";
  if (["corporate", "شركات", "مؤسسي", "professionnel"].some((k) => lower.includes(k))) return "corporate";
  if (["مرح", "playful", "fun", "jeune", "شبابي"].some((k) => lower.includes(k))) return "playful";
  return "tech-neon";
}

export function detectLanguage(brief: string): string {
  const lower = brief.toLowerCase();
  if (/[\u0600-\u06FF]/.test(brief)) {
    // Darija markers -> keep "ar" but tag darja in the style note.
    return "ar";
  }
  if (/\b(le|la|les|un|une|des|pour|avec|sur)\b/.test(lower)) return "fr";
  return "en";
}

export function detectShape(brief: string): string {
  const lower = brief.toLowerCase();
  if (["مكعب", "cube"].some((k) => lower.includes(k))) return "cube";
  if (["كرة", "sphere", "sphère", "globe"].some((k) => lower.includes(k))) return "sphere";
  if (["حلقة", "torus", "anneau", "ring"].some((k) => lower.includes(k))) return "torus";
  if (["موجة", "wave", "vague"].some((k) => lower.includes(k))) return "wave";
  return "auto";
}

export function parseColors(input: unknown): Record<string, string> {
  if (!input) return {};
  if (typeof input === "string") {
    try { return JSON.parse(input) as Record<string, string>; } catch { return {}; }
  }
  if (typeof input === "object") return input as Record<string, string>;
  return {};
}

export function selectEngine(brief: string, style?: string): "blender" | "hyperframes+remotion" {
  if (is3D(brief)) return "blender";
  if (style === "3d-cinematic" || style === "blender") return "blender";
  return "hyperframes+remotion";
}

// ---------- tools ----------

export async function harrekVideo(env: Env, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const brief = String(args.brief || "").replace(/\s+/g, " ").trim();
  if (brief.length < 4) throw new GatewayError("brief is required (4+ chars)", "invalid_args");

  const engine = selectEngine(brief, args.style ? String(args.style) : undefined);
  const isBlender = engine === "blender";

  const rawDuration = Number(args.duration || (isBlender ? 6 : 30));
  const duration = isBlender
    ? Math.max(4, Math.min(10, rawDuration))
    : Math.max(10, Math.min(60, rawDuration));
  const aspect = String(args.aspect || "portrait");
  const cta = String(args.cta || "").slice(0, 26);

  const style = String(args.style || detectStyle(brief));
  const language = String(args.language || detectLanguage(brief));
  const shape = String(args.shape || detectShape(brief));
  const colors = { ...DEFAULT_COLORS, ...detectColorsFromBrief(brief), ...parseColors(args.colors) };

  const workflow = isBlender ? "render3d.yml" : "render.yml";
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
    wf: workflow,
    engine,
    request: {
      brief,
      duration,
      aspect,
      resolution: "1080",
      quality: "fast",
      style,
      shape,
      colors,
      language,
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

  const inputs: Record<string, string> = isBlender
    ? { jobId, brief, seconds: String(duration) }
    : {
        jobId,
        brief,
        duration: String(duration),
        aspect,
        resolution: "1080",
        quality: "fast",
        colors: JSON.stringify(colors),
        style,
        shape,
        language,
        cta,
        reverse: "false",
        skills: "",
        storyboardPath: "",
      };

  const { ghDispatch, ghFindRun } = await import("./github");
  const startedAt = Date.now();
  await ghDispatch(env as E, workflow, inputs);

  let runId: number | null = null;
  for (let i = 0; i < 15 && !runId; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    runId = await ghFindRun(env as E, workflow, jobId, startedAt);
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
    engine,
    workflow,
    style,
    shape,
    language,
    colors,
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
    engine: job.engine,
    workflow: job.wf,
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
      engine: job.engine,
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
      engine: job.engine,
      error: job.error,
      checks: job.checks || [],
      mediaUrl,
    };
  }

  return {
    jobId,
    status: job.status,
    engine: job.engine,
    message: "الفيديو لم ينتهِ بعد. استخدم harrek_video_status للتحقق من التقدم.",
    mediaUrl,
  };
}
