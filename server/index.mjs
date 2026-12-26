// Harrek web server: REST API + static RTL UI + sequential job queue.
import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { ROOT, getConfig, toolEnv } from "./env.mjs";
import { authenticate } from "./auth.mjs";
import { tenantScope } from "./tenant.mjs";
import { loadBrand, saveBrand, resetBrand, loadReferences, saveReference, BRAND_DATA_DIR } from "./pipeline/brandkit.mjs";
import { createJobRecord, processJob } from "./pipeline/job.mjs";
import { newJobId, saveJob, loadJob, listJobs, jobDir, JOBS_DIR, OUTPUT_FILES } from "./store.mjs";
import { probe, contactSheet, run } from "./pipeline/ffmpeg.mjs";
import { ASPECTS, DURATIONS, STYLES } from "./brain/schema.mjs";
import { TEMPLATES } from "./pipeline/templates.mjs";

const cfg = getConfig();
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'self'");
  next();
});
app.use(express.json({ limit: "1mb" }));

const REF_DIR = path.join(ROOT, "data", "references");
fs.mkdirSync(JOBS_DIR, { recursive: true });
fs.mkdirSync(REF_DIR, { recursive: true });
fs.mkdirSync(BRAND_DATA_DIR, { recursive: true });

const ALLOWED_MIME = /^(image\/(?!svg\+xml)|video|audio)\//;
const ALLOWED_EXT = /\.(png|jpe?g|gif|webp|mp4|mov|webm|mkv|m4v|mp3|wav|ogg|m4a|pdf|txt|md|json|csv)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, REF_DIR),
    filename: (req, file, cb) => {
      const safeExt = path.extname(file.originalname || "").toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 8) || ".bin";
      cb(null, `ref-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${safeExt}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 21 },
  fileFilter: (req, file, cb) => cb(null, ALLOWED_MIME.test(file.mimetype) || ALLOWED_EXT.test(file.originalname || "")),
});

function autoEditorAvailable() {
  return [
    path.join(os.homedir(), ".local", "bin", "auto-editor"),
    "/usr/local/bin/auto-editor",
    "/usr/bin/auto-editor",
  ].some((p) => fs.existsSync(p));
}

const bool = (v, fb) => (v === undefined || v === null || v === "" ? fb : !(v === false || v === "false" || v === "0" || v === 0 || v === "off"));

// ---------- static ----------
app.use("/brand", express.static(path.join(ROOT, "brand")));
app.use("/fonts", express.static(path.join(ROOT, "assets", "fonts")));
app.use("/references", express.static(REF_DIR));
app.use(express.static(path.join(ROOT, "public")));

// ---------- API ----------
app.get("/api/health", (req, res) => {
  const c = getConfig();
  res.json({
    ok: true,
    app: "Harrek",
    provider: { mode: c.hasGeminiKey ? "gemini" : c.hasOpenRouterKey ? "openrouter" : "mock", hasKey: c.hasLLMKey, hasGeminiKey: c.hasGeminiKey, hasOpenRouterKey: c.hasOpenRouterKey, model: c.hasGeminiKey ? c.geminiModel : c.model, fallbackModel: c.hasGeminiKey ? c.geminiFallbackModel : c.fallbackModel, baseUrl: c.baseUrl },
    envFilePresent: c.envFilePresent,
    voice: { engine: "edge-tts", voice: c.voice, rate: c.rate },
    loudnessTarget: c.loudnessTarget,
    tools: { hyperframes: true, remotion: true, ffmpeg: true, edgeTts: true, autoEditor: autoEditorAvailable(), whisperx: false },
    options: { durations: DURATIONS, aspects: ASPECTS, styles: STYLES, templates: TEMPLATES },
  });
});

// Auth + tenant scope for all API routes except /api/health (registered above).
app.use("/api", (req, res, next) => {
  // Only the exact health endpoint is public; every other /api route requires auth.
  if (req.path === "/health") return next();
  authenticate()(req, res, (err) => {
    if (err) return next(err);
    tenantScope(req, res, next);
  });
});

app.get("/api/brand", (req, res) => {
  res.json({ brand: loadBrand(), references: loadReferences() });
});

app.put("/api/brand", (req, res) => {
  try {
    const brand = saveBrand(req.body || {});
    res.json({ brand, references: loadReferences() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/brand/reset", (req, res) => {
  res.json({ brand: resetBrand(), references: loadReferences() });
});

app.post("/api/references", (req, res) => {
  const description = String(req.body?.description || "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (description.length < 3) return res.status(400).json({ error: "الوصف قصير جداً" });
  const ref = { id: crypto.randomBytes(4).toString("hex"), createdAt: new Date().toISOString(), description, kind: "text" };
  saveReference(ref);
  res.json({ reference: ref, references: loadReferences() });
});

app.get("/api/jobs", (req, res) => {
  const jobs = listJobs().map((j) => ({
    id: j.id,
    createdAt: j.createdAt,
    status: j.status,
    progress: j.progress,
    brief: j.request?.brief || j.options?.brief || "",
    duration: j.options?.duration ?? j.request?.duration,
    aspect: j.options?.aspect ?? j.request?.aspect,
    provider: j.provider,
    model: j.model,
    notice: j.notice,
    error: j.error,
    attempts: j.attempts?.length || 0,
    metrics: j.metrics || {},
    outputs: j.outputs || null,
    scenes: (j.scenes || []).map((s) => ({ id: s.id, template: s.template, templateLabel: s.templateLabel, engine: s.engine, duration: s.duration })),
    checksPassed: (j.checks || []).filter((c) => c.ok).length,
    checksTotal: (j.checks || []).length,
    options: j.options || j.request,
  }));
  res.json({ jobs });
});

app.post("/api/jobs", upload.any(), async (req, res) => {
    try {
      const body = req.body || {};
      const brief = String(body.brief || "").replace(/\s+/g, " ").trim();
      const files = req.files || [];
      const refFile = files.find((f) => f.fieldname === "referenceVideo");
      const attachments = files.filter((f) => f.fieldname === "attachments");
      if (brief.length < 4) {
        files.forEach((f) => { try { fs.unlinkSync(f.path); } catch {} });
        return res.status(400).json({ error: "اكتب وصفاً قصيراً للفيديو (4 أحرف على الأقل)." });
      }
      let referenceFile = null;
      if (refFile) {
      const info = await probe(refFile.path);
      const id = crypto.randomBytes(4).toString("hex");
      const sheetName = `ref-${id}.jpg`;
      let sheetOk = false;
      if (info.ok && info.hasVideo) {
        const cs = await contactSheet({ video: refFile.path, out: path.join(REF_DIR, sheetName), duration: info.duration, frames: 6, cols: 3, rows: 2 });
        sheetOk = cs.ok;
      }
      referenceFile = {
        originalName: String(refFile.originalname || "reference").slice(0, 120),
        storedName: refFile.filename,
        duration: info.duration || 0,
        width: info.width || 0,
        height: info.height || 0,
        sheet: sheetOk ? sheetName : null,
        createdAt: new Date().toISOString(),
      };
      saveReference({ id, createdAt: new Date().toISOString(), kind: "video", description: String(body.reference || "").trim().slice(0, 600) || `فيديو مرجعي: ${referenceFile.originalName}`, video: referenceFile });
    } else if (String(body.reference || "").trim().length >= 3) {
      saveReference({ id: crypto.randomBytes(4).toString("hex"), createdAt: new Date().toISOString(), kind: "text", description: String(body.reference).trim().slice(0, 600) });
    }

    const attachmentList = attachments.map((f) => ({
      name: String(f.originalname || "file").slice(0, 120),
      originalName: String(f.originalname || "file").slice(0, 120),
      storedName: f.filename,
      mimeType: f.mimetype,
      type: f.mimetype,
      size: f.size,
      localPath: f.path,
      createdAt: new Date().toISOString(),
    }));

    const id = newJobId();
    const record = createJobRecord({
      id,
      brief,
      duration: Number(body.duration) || 30,
      aspect: body.aspect || "portrait",
      colors: { bg: body.bg, primary: body.primary, secondary: body.secondary, accent: body.accent },
      style: body.style || "tech-neon",
      voice: bool(body.voice, true),
      subtitles: bool(body.subtitles, true),
      music: bool(body.music, true),
      autoEditor: bool(body.autoEditor, false),
      cta: String(body.cta || "").trim().slice(0, 26),
      reference: String(body.reference || "").trim().slice(0, 500),
      referenceFile,
      attachments: attachmentList,
    });
    saveJob(record);
    enqueue(record);
    res.status(201).json({ id, job: record });
  } catch (err) {
    files.forEach((f) => { try { fs.unlinkSync(f.path); } catch {} });
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/jobs/:id", (req, res) => {
  const job = loadJob(req.params.id);
  if (!job) return res.status(404).json({ error: "job not found" });
  res.json({ job });
});

app.use("/media", authenticate(), tenantScope);

app.get("/media/:id/:file", (req, res) => {
  const { id, file } = req.params;
  const allowed = new Set([...Object.values(OUTPUT_FILES), "pipeline.log", "reference.json"]);
  if (!allowed.has(file)) return res.status(404).end();
  try {
    const p = path.join(jobDir(id), file);
    if (!fs.existsSync(p)) return res.status(404).end();
    res.setHeader("Content-Disposition", `attachment; filename="${file}"`);
    res.sendFile(p);
  } catch {
    res.status(404).end();
  }
});

// ---------- job queue (one render at a time on a small machine) ----------
let chain = Promise.resolve();
function enqueue(job) {
  chain = chain
    .then(() => processJob(job))
    .catch((err) => {
      try {
        job.status = "failed";
        job.error = err.message || String(err);
        job.activity = "فشلت المعالجة";
        saveJob(job);
      } catch {
        /* ignore */
      }
    });
}

app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "not found" });
  res.sendFile(path.join(ROOT, "public", "index.html"));
});

const port = cfg.port;
app.listen(port, "0.0.0.0", () => {
  console.log(`[harrek] listening on http://0.0.0.0:${port}`);
  console.log(`[harrek] brain provider: ${cfg.hasGeminiKey ? `Gemini (${cfg.geminiModel}, fallback ${cfg.geminiFallbackModel})` + (cfg.hasOpenRouterKey ? ` then OpenRouter (${cfg.model})` : "") : cfg.hasOpenRouterKey ? `OpenRouter (${cfg.model}, fallback ${cfg.fallbackModel})` : "mock (no LLM key found)"}`);
});
