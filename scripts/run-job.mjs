// Harrek CLI runner: executes one job end-to-end and publishes the result.
// Used by GitHub Actions (and locally). Reads job input from JOB_INPUT_JSON or
// JOB_INPUT_FILE, runs the full pipeline, then uploads artifacts to a GitHub
// Release tagged `job-<id>` and (optionally) reports status to a callback URL.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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

import { resolveMediaBackend } from "./media-backend.mjs";

const RUNNER_TENANT_ID = "00000000-0000-0000-0000-000000000000";
const MEDIA_BACKEND = resolveMediaBackend(input.mediaBackend || process.env.MEDIA_BACKEND);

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
job.mediaBackend = MEDIA_BACKEND;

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
const releaseName = `Harrek job ${job.id}`;

async function ghApi(pathname, opts = {}) {
  const res = await fetch(`https://api.github.com${pathname}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opts.headers || {}),
    },
  });
  return res;
}

async function uploadRelease() {
  if (!token || !repo) {
    console.warn("[harrek-runner] no GITHUB_TOKEN/GITHUB_REPOSITORY; skipping release upload");
    return null;
  }
  // create or get release
  let release = null;
  let createRes = await ghApi(`/repos/${repo}/releases`, {
    method: "POST",
    body: JSON.stringify({ tag_name: tag, name: releaseName, body: `Harrek render for job ${job.id}`, draft: false, prerelease: false }),
  });
  if (createRes.status === 422) {
    // already exists
    const getRes = await ghApi(`/repos/${repo}/releases/tags/${tag}`);
    if (getRes.ok) release = await getRes.json();
  } else if (createRes.ok) {
    release = await createRes.json();
  } else {
    console.warn(`[harrek-runner] release create failed: ${createRes.status} ${await createRes.text()}`);
    return null;
  }
  if (!release) return null;

  const uploadUrl = release.upload_url.replace(/\{.*\}$/, "");
  const jd = jobDir(job.id, job.tenantId);
  const filesToUpload = Object.values(OUTPUT_FILES).filter((f) => fs.existsSync(path.join(jd, f)));
  for (const f of filesToUpload) {
    const filePath = path.join(jd, f);
    const stat = fs.statSync(filePath);
    const uploadRes = await fetch(`${uploadUrl}?name=${encodeURIComponent(f)}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/octet-stream",
        "Content-Length": String(stat.size),
      },
      body: fs.createReadStream(filePath),
      duplex: "half",
    });
    if (!uploadRes.ok) {
      console.warn(`[harrek-runner] upload ${f} failed: ${uploadRes.status} ${await uploadRes.text()}`);
    } else {
      console.log(`[harrek-runner] uploaded ${f} (${stat.size} bytes)`);
    }
  }
  return release;
}

function mediaMime(fileName) {
  const name = String(fileName || "").toLowerCase();
  if (name.endsWith(".mp4")) return "video/mp4";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".json")) return "application/json";
  return "text/plain";
}

async function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

async function uploadSupabaseMedia() {
  const cbUrl = process.env.CALLBACK_URL;
  const secret = process.env.CALLBACK_SECRET;
  if (!cbUrl) throw new Error("CALLBACK_URL missing");
  const jd = jobDir(job.id, job.tenantId);
  const filesToUpload = Object.values(OUTPUT_FILES).filter((f) => fs.existsSync(path.join(jd, f)));
  const authRes = await fetch(`${cbUrl}/api/jobs/${job.id}/media/authorize`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": secret || "" },
    body: JSON.stringify({ files: filesToUpload }),
  });
  if (!authRes.ok) throw new Error(`authorize failed: ${authRes.status} ${await authRes.text()}`);
  const authData = await authRes.json();
  const authByFile = new Map((authData.files || []).map((item) => [item.name, item]));
  const uploaded = [];
  for (const f of filesToUpload) {
    const auth = authByFile.get(f);
    if (!auth || !auth.uploadUrl) throw new Error(`missing authorization for ${f}`);
    const filePath = path.join(jd, f);
    const stat = fs.statSync(filePath);
    const mime = mediaMime(f);
    const sha256 = await sha256File(filePath);
    const uploadRes = await fetch(auth.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": mime, "Content-Length": String(stat.size) },
      body: fs.createReadStream(filePath),
      duplex: "half",
    });
    if (!uploadRes.ok) throw new Error(`upload ${f} failed: ${uploadRes.status} ${await uploadRes.text()}`);
    uploaded.push({ name: f, size: stat.size, mime, sha256 });
  }
  return uploaded;
}

let release = null;
let uploadManifest = null;
if (result.status === "done") {
  if (MEDIA_BACKEND === "supabase") {
    try {
      const uploaded = await uploadSupabaseMedia();
      uploadManifest = { jobId: job.id, mediaBackend: "supabase", files: uploaded, completedAt: new Date().toISOString() };
    } catch (err) {
      result.status = "failed";
      result.error = err.message || String(err);
      saveJob(result);
    }
  } else {
    release = await uploadRelease();
  }
}

const resultUrl = (release && repo)
  ? `https://github.com/${repo}/releases/download/${tag}/final.mp4`
  : null;

await callback({
  id: job.id,
  status: result.status,
  job: result,
  resultUrl,
  tag,
  manifest: uploadManifest,
});

// write a final summary file
try {
  fs.writeFileSync(path.join(jobDir(job.id, job.tenantId), "runner-result.json"), JSON.stringify({ status: result.status, tag, resultUrl, finishedAt: new Date().toISOString() }, null, 2));
} catch {}

if (result.status !== "done") {
  console.error(`[harrek-runner] FAILED: ${result.error || "unknown"}`);
  process.exit(1);
}
console.log(`[harrek-runner] DONE. resultUrl=${resultUrl}`);
process.exit(0);
