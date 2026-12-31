// Harrek CLI runner: executes one job end-to-end and publishes the result.
// Used by GitHub Actions (and locally). Reads job input from JOB_INPUT_JSON or
// JOB_INPUT_FILE, runs the full pipeline, then uploads artifacts to a GitHub
// Release tagged `job-<id>` and (optionally) reports status to a callback URL.
import fs from "node:fs";
import path from "node:path";
import { getConfig, ROOT, toolEnv, ensureFontConfig } from "../server/env.mjs";
import { createJobRecord } from "../server/pipeline/job.mjs";
import { processJob } from "../server/pipeline/job.mjs";
import { saveJob, jobDir, JOBS_DIR, OUTPUT_FILES } from "../server/store.mjs";

// ---------- toolchain defaults (GitHub Actions / bare Linux) ----------
process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || (fs.existsSync("/usr/bin/ffmpeg") ? "/usr/bin/ffmpeg" : process.env.FFMPEG_PATH);
process.env.FFPROBE_PATH = process.env.FFPROBE_PATH || (fs.existsSync("/usr/bin/ffprobe") ? "/usr/bin/ffprobe" : process.env.FFPROBE_PATH);
if (!process.env.HYPERFRAMES_BROWSER_PATH && fs.existsSync("/usr/bin/chromium")) process.env.HYPERFRAMES_BROWSER_PATH = "/usr/bin/chromium";
if (!process.env.HARREK_BROWSER_PATH && fs.existsSync("/usr/bin/chromium")) process.env.HARREK_BROWSER_PATH = "/usr/bin/chromium";
if (!process.env.HYPERFRAMES_CHROME_SANDBOX) process.env.HYPERFRAMES_CHROME_SANDBOX = "0";
if (!process.env.PATH?.includes("/opt/venv/bin")) process.env.PATH = `/opt/venv/bin:${process.env.PATH || ""}`;

const te = toolEnv();
for (const [k, v] of Object.entries(te)) process.env[k] = v;
ensureFontConfig();

const cfg = getConfig();
console.log(`[harrek-runner] provider: ${cfg.hasGeminiKey ? `gemini model=${cfg.geminiModel}` : cfg.hasOpenRouterKey ? `openrouter model=${cfg.model}` : "mock"}`);

// ---------- read input ----------
function readInput() {
  if (process.env.JOB_INPUT_JSON) return JSON.parse(process.env.JOB_INPUT_JSON);
  const f = process.env.JOB_INPUT_FILE || process.argv[2];
  if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  throw new Error("No job input: set JOB_INPUT_JSON or JOB_INPUT_FILE or pass a file path.");
}
const input = readInput();
if (input.storyboardPath) process.env.STORYBOARD_PATH = input.storyboardPath;

const jobId = input.jobId || input.id;
const attachmentsDir = process.env.ATTACHMENTS_DIR || path.join(ROOT, "work", jobId, "attachments");
const attachments = (Array.isArray(input.attachments) ? input.attachments : []).map((a) => {
  const fileName = a.fileName || a.name;
  const localPath = fileName ? path.join(attachmentsDir, fileName) : null;
  return { ...a, localPath: localPath && fs.existsSync(localPath) ? localPath : null };
});

const RUNNER_TENANT_ID = "00000000-0000-0000-0000-000000000000";

const job = createJobRecord({
  id: jobId,
  tenantId: RUNNER_TENANT_ID,
  brief: input.brief,
  duration: Number(input.duration) || 30,
  aspect: input.aspect || "portrait",
  resolution: input.resolution || "1080",
  quality: input.quality || "fast",
  skills: input.skills || "",
  colors: input.colors || {},
  style: input.style || "tech-neon",
  voice: input.voice !== false,
  subtitles: input.subtitles !== false,
  music: input.music !== false,
  autoEditor: Boolean(input.autoEditor),
  reverse: input.reverse === true || input.reverse === "true" || process.env.REVERSE === "1" || process.env.REVERSE === "true",
  cta: input.cta || "",
  language: input.language || "ar",
  storyboardPath: input.storyboardPath || "",
  reference: input.reference || "",
  referenceFile: null,
  attachments,
});

fs.mkdirSync(JOBS_DIR, { recursive: true });
saveJob(job);
console.log(`[harrek-runner] job ${job.id} created`);

// ---------- callback helper ----------
async function callback(payload) {
  const url = process.env.CALLBACK_URL;
  const secret = process.env.CALLBACK_SECRET;
  if (!url) return;
  try {
    await fetch(`${url}/api/jobs/${job.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": secret || "" },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.warn(`[harrek-runner] callback failed: ${e.message}`);
  }
}

await callback({ id: job.id, status: "queued", job });

// Report the running transition explicitly so the worker observes
// queued -> running before processing begins.
job.status = "running";
await callback({ id: job.id, status: "running", job });

// ---------- run pipeline ----------
let result = job;
try {
  result = await processJob(job);
} catch (err) {
  result.status = "failed";
  result.error = err.message || String(err);
  saveJob(result);
}

console.log(`[harrek-runner] pipeline finished: ${result.status}`);

// ---------- upload to GitHub Release ----------
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const repo = process.env.GITHUB_REPOSITORY; // owner/repo
const tag = `job-${job.id}`;
const releaseName = `Harrek job ${job.id}