// Cloudflare Worker: public API for Harrek (free tier).
// Routes (attach to your custom domain via Worker Routes: example.com/api/* and example.com/media/*):
//   GET  /api/health
//   POST /api/jobs            -> trigger a GitHub Actions render
//   GET  /api/jobs            -> list recent jobs
//   GET  /api/jobs/:id        -> job status
//   POST /api/jobs/:id/status -> runner callback (protected by X-Harrek-Secret)
//   GET  /media/:id/:file     -> redirect to GitHub Release asset
//
// Bindings required:
//   JOBS  (KV namespace)      - job status + rate-limit counters
// Secrets/vars (set in Cloudflare dashboard):
//   GITHUB_TOKEN   (secret)   - PAT with repo + workflow scope
//   GITHUB_OWNER   (var)      - e.g. Ghanom
//   GITHUB_REPO    (var)      - e.g. harrek
//   WORKFLOW_FILE  (var)      - render.yml
//   CALLBACK_SECRET(secret)   - shared with Actions
//   OPENROUTER_MODEL (var)    - optional
//
// Free-tier limits: 100k requests/day, 10ms CPU per request. Job runs happen in
// GitHub Actions, not here, so the Worker stays cheap.

const OWNER = () => (globalThis.GITHUB_OWNER || "");
const REPO = () => (globalThis.GITHUB_REPO || "");
const WF = () => (globalThis.WORKFLOW_FILE || "render.yml");
const WF3D = () => (globalThis.WORKFLOW_FILE_3D || "render3d.yml");
const TOKEN = () => (globalThis.GITHUB_TOKEN || "");
const SECRET = () => (globalThis.CALLBACK_SECRET || "");

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

// Origins allowed to call this worker cross-origin. Override with the ALLOWED_ORIGINS env var
// (comma-separated). Defaults to the production site origins plus local dev.
const DEFAULT_ALLOWED_ORIGINS = "https://kasso.eu.cc,https://www.kasso.eu.cc,http://localhost:3000,http://127.0.0.1:3000";

function allowedOrigins() {
  const raw = (globalThis.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS);
  return String(raw).split(",").map((s) => s.trim()).filter(Boolean);
}

function allowedOrigin(request) {
  const origin = request && typeof request.headers?.get === "function" ? request.headers.get("Origin") : null;
  if (!origin) return null;
  return allowedOrigins().includes(origin) ? origin : null;
}

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
}

function corsHeaders(request) {
  const origin = allowedOrigin(request);
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,X-Harrek-Secret,X-Harrek-Owner",
    "Access-Control-Max-Age": "86400",
  };
}

function cors(res) {
  // Apply the origin allowlist, CORS headers and security headers to every response.
  // `globalThis.__currentRequest` is set at the start of fetch().
  const request = globalThis.__currentRequest;
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(securityHeaders())) h.set(k, v);
  for (const [k, v] of Object.entries(corsHeaders(request))) h.set(k, v);
  return new Response(res.body, { status: res.status, headers: h });
}

async function gh(pathname, opts = {}) {
  return fetch(`https://api.github.com${pathname}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${TOKEN()}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "harrek-worker",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opts.headers || {}),
    },
  });
}

// ---------- rate limiting ----------
async function rateLimit(ip) {
  const key = `rl:${ip}`;
  const now = Date.now();
  const raw = await JOBS.get(key);
  const rec = raw ? JSON.parse(raw) : { count: 0, first: now };
  // window: 5 minutes, max 1 new job per window per IP
  if (now - rec.first > 5 * 60 * 1000) {
    rec.count = 0;
    rec.first = now;
  }
  if (rec.count >= 1) {
    const retry = Math.ceil((rec.first + 5 * 60 * 1000 - now) / 1000);
    return { ok: false, retryAfter: retry };
  }
  rec.count = 1;
  await JOBS.put(key, JSON.stringify(rec), { expirationTtl: 300 });
  return { ok: true };
}

// ---------- skills (the "socket": add / remove / toggle design skills) ----------
const BUILTIN_SKILLS = [
  {
    id: "impeccable",
    name: "Impeccable — تصميم وواجهات",
    description: "مهارة تصميم الواجهات من impeccable.style: تايبوغرافي، تباين، حركة هادفة، بلا شكل AI مكرر.",
    builtin: true,
    enabled: true,
    content:
      "Impeccable design principles: one clear focal point per scene; strong typographic hierarchy (one display scale + short body, readable on a phone in one glance); generous spacing; warm restrained palette with high contrast; hairline borders and crisp translucency instead of heavy shadows; nogeneric AI look (no blue/purple gradients, no neon glow clichés, no stock gradient buttons); purposeful motion (ease-out, 0.4-0.8s, staggered reveal, nothing decorative that hides the message); consistent alignment grid; every element garns its place.",
  },
Z];

async function readUserSkills() {
  try {
    const raw = await JOBS.get("skills");
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

async function listSkills() {
  const user = await readUserSkills();
  const builtin = [];
  for (const b of BUILTIN_SKILLS) {
    const flag = await JOBS.get(`builtin-skill:${b.id}`);
    builtin.push({ ...b, enabled: flag !== "0" });
  }
  return [...builtin, ...user];
}

async function activeSkillsText() {
  const skills = await listSkills();
  const parts = [];
  for (const s of skills) {
    if (!s || s.enabled === false) continue;
    const content = String(s.content || "").trim();
    if (!content) continue;
    parts.push(`[${s.name}] ${content.slice(0, 1200)}`);
  }
  return parts.join("\n").slice(0, 4000);
}

async function handleSkills(request, url) {
  const parts = url.pathname.split("/"); // ["", "api", "skills", id?]
  const id = parts[3] ? decodeURIComponent(parts[3]) : "";
  if (request.method === "GET") {
    return json({ skills: await listSkills() });
  }
  if (request.method === "POST" && !id) {
    let body = {};
    const ct = request.headers.get("content-type") || "";
    try {
      if (ct.includes("multipart/form-data")) {
        const fd = await request.formData();
        for (const [k, v] of fd.entries()) {
          if (v instanceof File) {
            if (!body.content) body.content = await v.text();
            if (!body.name) body.name = v.name.replace(/^.*[\\/]/, "").replace(/\.(md|txt|json)$/i, "");
          } else body[k] = v;
        }
      } else {
        body = await request.json();
      }
    } catch { return json({ error: "صيغة غير صالحة" }, 400); }
    const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
    const content = String(body.content || "").trim().slice(0, 20000);
    const description = String(body.description || "").replace(/\s+/g, " ").trim().slice(0, 160);
    if (name.length < 2) return json({ error: "سمّ المهارة (حرفان على الأقل)." }, 400);
    if (content.length < 20) return json({ error: "المحتوى قصير بزاف. ارفع ملف SKILL.md أو الصق التعليمات." }, 400);
    if (/^impeccable$/i.test(name)) return json({ error: "هذا الاسم محجوز للمهارة الأساسية." }, 400);
    const user = await readUserSkills();
    if (user.length >= 20) return json({ error: "وصلت للحد الأقصى (20 مهارة)." }, 400);
    const skill = { id: `${Date.now().toString(36)}${crypto.randomUUID().slice(0, 4)}`, name, description, content, enabled: true, createdAt: new Date().toISOString() };
    user.push(skill);
    await JOBS.put("skills", JSON.stringify(user));
    return json({ skill, skills: await listSkills() }, 201);
  }
  if (!id) return json({ error: "not found" }, 404);
  if (BUILTIN_SKILLS.some((s) => s.id === id)) {
    if (request.method === "PUT") {
      // built-in toggle is kept per-visitor in KV under builtin-skill:<id>
      const body = await request.json().catch(() => ({}));
      const state = body.enabled === false ? "0" : "1";
      await JOBS.put(`builtin-skill:${id}`, state);
      const skills = await listSkills();
      const b = skills.find((s) => s.id === id);
      if (b) b.enabled = state === "1";
      return json({ skills });
    }
    return json({ error: "المهارة الأساسية ما تتغيرش." }, 400);
  }
  const user = await readUserSkills();
  const idx = user.findIndex((s) => s.id === id);
  if (idx === -1) return json({ error: "المهارة غير موجودة" }, 404);
  if (request.method === "PUT") {
    const body = await request.json().catch(() => ({}));
    if (typeof body.enabled === "boolean") user[idx].enabled = body.enabled;
    if (typeof body.name === "string" && body.name.trim().length >= 2) user[idx].name = body.name.trim().slice(0, 60);
    await JOBS.put("skills", JSON.stringify(user));
    return json({ skill: user[idx], skills: await listSkills() });
  }
  if (request.method === "DELETE") {
    user.splice(idx, 1);
    await JOBS.put("skills", JSON.stringify(user));
    return json({ skills: await listSkills() });
  }
  return json({ error: "method not allowed" }, 405);
}

// ---------- handlers ----------
async function handleHealth() {
  return json({
    ok: true,
    app: "Harrek",
    mode: "serverless",
    provider: { mode: "openrouter", hasKey: true, model: globalThis.OPENROUTER_MODEL || "meta/muse-ember-1.1:free", fallbackModel: globalThis.OPENROUTER_FALLBACK_MODEL || "z-ai/glm-5.3:free" },
    tools: { hyperframes: true, remotion: true, blender3d: true, ffmpeg: true, edgeTts: true, autoEditor: false, whisperx: false },
    limits: {
      renderMinutesPerMonth: 50000,
      maxJobMinutes: 30,
      maxJobsPerIpPer5Min: 1,
    },
  });
}

function newJobId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
  const rnd = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  return `${stamp}-${rnd}`;
}

async function hashOwner(token) {
  const t = String(token || "").trim();
  if (!t) return null;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function ownerTokenFromRequest(request, body) {
  const h = request.headers.get("X-Harrek-Owner");
  if (h && String(h).trim()) return String(h).trim();
  if (body && body.ownerToken) return String(body.ownerToken).trim();
  return "";
}


function allowedAttachment(name, type) {
  const t = String(type || "").toLowerCase();
  const n = String(name || "").toLowerCase();
  // Reject SVG and other active content types that can carry scripts.
  if (t === "image/svg+xml" || t === "application/javascript" || t === "text/html" || t === "application/xhtml+xml") return false;
  if (t.startsWith("image/") || t.startsWith("video/") || t.startsWith("audio/") || t === "application/pdf" || t === "application/json") return true;
  if (t.startsWith("text/") && t !== "text/html" && t !== "text/xml") return true;
  return /\.(png|jpe?g|gif|webp|mp4|mov|webm|mkv|avi|mp3|wav|ogg|m4a|aac|pdf|txt|md|csv|json)$/i.test(n);
}

function safeAttachmentName(name, index, used) {
  let base = String(name || `attachment-${index + 1}`).replace(/[^\w.\-]+/g, "_").replace(/^\.+/, "").trim();
  if (!base) base = `attachment-${index + 1}`;
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    const dot = base.lastIndexOf(".");
    if (dot > 0) candidate = `${base.slice(0, dot)}-${n}${base.slice(dot)}`;
    else candidate = `${base}-${n}`;
    n++;
  }
  used.add(candidate);
  return candidate;
}

async function getOrCreateRelease(id) {
  const tag = `uploads-${id}`;
  let res = await gh(`/repos/${OWNER()}/${REPO()}/releases`, {
    method: "POST",
    body: JSON.stringify({ tag_name: tag, name: `Harrek job ${id}`, body: `Harrek render for job ${id}`, draft: false, prerelease: false }),
  });
  if (res.status === 422) {
    const getRes = await ghh`/repos/${OWNER()}/${REPO()}/releases/tags/${tag}`);
    if (getRes.ok) return getRes.json();
  } else if (res.ok) {
    return res.json();
  }
  const text = await res.text().catch(() => "");
  throw new Error(`release failed: ${res.status} ${text}`.trim());
}

async function handleCreateJob(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rl = await rateLimit(ip);
  if (!rl.ok) {
    return json({ error: `تم تجاوز الحد. أعد المحاولة بعد ${rl.retryAfter} ثانية.`, retryAfter: rl.retryAfter }, 429);
  }

  let body = {};
  const files = [];
  try {
    const ct = request.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
      const fd = await request.formData();
      for (const [k, v] of fd.entries()) {
        if (v instanceof File) files.push(v);
        else body[k] = v;
      }
    } else {
      body = await request.json();
      if (Array.isArray(body?.attachments)) {
        for (const a of body.attachments) {
          if (!a || !a.contentBase64) continue;
          const bytes = Uint8Array.from(atob(String(a.contentBase64)), (c) => c.charCodeAt(0));
          const type = String(a.type || "application/octet-stream");
          const name = String(a.name || "attachment");
          const blob = new Blob([bytes], { type });
          files.push(new File([blob], name, { type }));
        }
        delete body.attachments;
      }
    }
  } catch { return json({ error: "invalid body" }, 400); }

  const brief = String(body?.brief || "").replace(/\s+/g, " ").trim();
  const reverseMode = body?.reverse === true || body?.reverse === "true" || body?.mode === "reverse" || body?.mode === "reverse-video";
  // 3D mode: the brief goes to Blender (render3d.yml) instead of the 2D HyperFrames/Remotion pipeline.
  const threeD = body?.mode === "3d" || body?.mode === "3d-scene" || body?.engine === "blender";
  if (!reverseMode && brief.length < 4) return json({ error: "اكتب وصفاً قصيراً للفيديو (4 أحرف على الأقل)." }, 400);

  if (files.length > 20) return json({ error: "الحد الأقصى 20 ملفاً." }, 400);
  for (const f of files) {
    if (f.size > 25 * 1024 * 1024) return json({ error: `الملف ${f.name} أكبر من 25MB.` }, 400);
    if (!allowedAttachment(f.name, f.type)) return json({ error: `نوع الملف غير مدعوم: ${f.name}` }, 400);
  }

  const ownerToken = ownerTokenFromRequest(request, body);
  const ownerHash = await hashOwner(ownerToken);
  const skillsText = threeD ? "" : await activeSkillsText();
  const resolution = String(body.resolution || "1080") === "720" ? "720" : "1080";
  const quality = String(body.quality || "fast") === "high" ? "high" : "fast";

  const id = newJobId();

  let attachments = [];
  if (files.length) {
    if (!TOKEN() || !OWNER() || !REPO()) {
      return json({ error: "إعدادات GitHub غير مكتملة في الـ Worker." }, 500);
    }
    try {
      const release = await getOrCreateRelease(id);
      const uploadUrl = String(release.upload_url || "").replace(/\{.*\}$/, "");
      const usedNames = new Set();
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const fileName = safeAttachmentName(f.name, i, usedNames);
        const res = await fetch(`${uploadUrl}?name=${encodeURIComponent(fileName)}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${TOKEN()}`,
            "User-Agent": "harrek-worker",
            "Content-Type": f.type || "application/octet-stream",
            "Content-Length": String(f.size),
          },
          body: f.stream(),
          duplex: "half",
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          throw new Error(`${res.status} ${t}`.trim());
        }
        const data = await res.json().catch(() => ({}));
        const url = data.browser_download_url || `https://github.com/${OWNER()}/${REPO()}/releases/download/uploads-${id}/${encodeURIComponent(fileName)}`;
        attachments.push({ name: f.name, fileName, type: f.type || "application/octet-stream", size: f.size, url });
      }
    } catch (e) {
      return json({ error: "فشل رفع الملفات." }, 400);
    }
  }

  const job = {
    id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "queued",
    ownerHash,
    progress: 0,
    currentStep: "plan",
    activity: "في الانتظار…",
    steps: [],
    wf: threeD ? WF3D() : WF(),
    engine: threeD ? "blender-3d" : "hyperframes+remotion",
    request: { brief, duration: Number(body.duration) || 30, aspect: body.aspect || "portrait", resolution, quality, style: body.style || "tech-neon", skills: skillsText, attachments, reverse: reverseMode, mode: threeD ? "3d" : reverseMode ? "reverse" : "brief" },
    attachments,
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
    ip,
  };
  await JOBS.put(`job:${id}`, JSON.stringify(job), { expirationTtl: 60 * 60 * 24 * 14 });

  const inputs = {
    jobId: id,
    brief,
    duration: String(body.duration || 30),
    aspect: body.aspect || "portrait",
    resolution,
    quality,
    skills: skillsText,
    style: body.style || "tech-neon",
    colors: JSON.stringify(body.colors || { bg: body.bg || "#060913", primary: body.primary || "#22D3EE", secondary: body.secondary || "#8B5CF6", accent: body.accent || "#FB923C" }),
    voice: (body.voice === false || body.voice === "false") ? "false" : "true",
    subtitles: (body.subtitles === false || body.subtitles === "false") ? "false" : "true",
    music: (body.music === false || body.music === "false") ? "false" : "true",
    autoEditor: (body.autoEditor === true || body.autoEditor === "true") ? "true" : "false",
    cta: String(body.cta || "جرّب حرّك دكا").slice(0, 26),
    reference: String(body.reference || "").slice(0, 500),
    attachments: JSON.stringify(attachments),
    reverse: reverseMode ? "true" : "false",
  };

  const dispatchInputs = threeD
    ? { jobId: id, brief, seconds: String(Math.min(10, Math.max(4, Number(body.seconds) || 6))) }
    : inputs;
  const wfFile = threeD ? WF3D() : WF();
  const trig = await gh(`/repos/${OWNER()}/${REPO()}/actions/workflows/${wfFile}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: dispatchInputs }),
  });
  if (!trig.ok && trig.status !== 204) {
    const t = await trig.text();
    job.status = "failed";
    job.error = `trigger failed: ${trig.status}`;
    await JOBS.put(`job:${id}`, JSON.stringify(job));
    return json({ error: "trigger failed" }, 502);
  }

  job.triggeredAt = new Date().toISOString();
  await JOBS.put(`job:${id}`, JSON.stringify(job));

  return json({ id, job, attachments }, 201);
}

async function handleGetJob(request, id) {
  const raw = await JOBS.get(`job:${id}`);
  if (!raw) return json({ error: "job not found" }, 404);
  const job = JSON.parse(raw);

  const reqOwnerHash = await hashOwner(ownerTokenFromRequest(request, null));
  // Privacy: only the owner may read a job. Old jobs without ownerHash are hidden.
  if (!job.ownerHash || !reqOwnerHash || job.ownerHash !== reqOwnerHash) {
    return json({ error: "job not found" }, 404);
  }

  // If still queued/running, try to enrich from GitHub Actions run status.
  if (job.status === "queued" || job.status === "running") {
    try {
      const runsRes = await gh(`/repos/${OWNER()}/${REPO()}/actions/workflows/${job.wf || WF()}/runs?event=workflow_dispatch&per_page=5`);
      if (runsRes.ok) {
        const data = await runsRes.json();
        // find the run whose created_at is after triggeredAt and inputs match (best-effort: newest run)
        const runs = data.workflow_runs || [];
        const since = job.triggeredAt ? new Date(job.triggeredAt).getTime() - 30000 : 0;
        const candidate = runs.find((r) => new Date(r.created_at).getTime() >= since);
        if (candidate) {
          job.runId = candidate.id;
          job.runUrl = candidate.html_url;
          if (candidate.status === "completed") {
            job.status = candidate.conclusion === "success" ? "done" : "failed";
            if (job.status === "failed" && !job.error) job.error = `GitHub Actions: ${candidate.conclusion}`;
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
            job.activity = candidate.status === "queued" ? "في انتظار runner…" : "قيد التنفيذ في GitHub Actions…";
          }
          await JOBS.put(`job:${id}`, JSON.stringify(job));
        }
      }
    } catch (e) {
      // ignore; return cached
    }
  }
  return json({ job });
}

async function handleListJobs(request) {
  const reqOwnerHash = await hashOwner(ownerTokenFromRequest(request, null));
  // No owner token -> no jobs (hides legacy jobs without ownerHash too).
  if (!reqOwnerHash) return json({ jobs: [] });
  // KV list with prefix
  const list = await JOBS.list({ prefix: "job:", limit: 50 });
  const jobs = [];
  for (const k of list.keys) {
    const raw = await JOBS.get(k.name);
    if (!raw) continue;
    try {
      const j = JSON.parse(raw);
      if (j.ownerHash !== reqOwnerHash) continue;
      jobs.push({
        id: j.id, createdAt: j.createdAt, status: j.status, progress: j.progress,
        brief: j.request?.brief || "", duration: j.request?.duration, aspect: j.request?.aspect,
        provider: j.provider, model: j.model, notice: j.notice, error: j.error,
        attempts: (j.attempts || []).length, metrics: j.metrics || {}, outputs: j.outputs,
        checksPassed: (j.checks || []).filter((c) => c.ok).length,
        checksTotal: (j.checks || []).length, options: j.request,
      });
    } catch {}
  }
  jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return json({ jobs });
}

function timingSafeEqualStr(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

async function handleStatusCallback(request, id) {
  const secret = request.headers.get("X-Harrek-Secret") || "";
  if (!SECRET() || !timingSafeEqualStr(secret, SECRET())) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid json" }, 400); }
  const raw = await JOBS.get(`job:${id}`);
  const existing = raw ? JSON.parse(raw) : null;
  const updated = { ...(existing || {}), ...body.job, id, status: body.status || body.job?.status || existing?.status, updatedAt: new Date().toISOString() };
  if (existing?.ownerHash) updated.ownerHash = existing.ownerHash;
  if (body.resultUrl) updated.resultUrl = body.resultUrl;
  if (body.tag) updated.tag = body.tag;
  await JOBS.put(`job:${id}`, JSON.stringify(updated));
  return json({ ok: true });
}

async function handleMedia(id, file) {
  const allowed = new Set(["final.mp4", "poster.jpg", "contact-sheet.jpg", "subtitles.srt", "motion.md", "storyboard.json", "checks.json"]);
  // Validate the job id to avoid path injection into the release URL.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id || "")) || String(id).includes("..")) {
    return new Response("not found", { status: 404 });
  }
  if (!allowed.has(file)) return new Response("not found", { status: 404 });
  // redirect to GitHub Release asset
  const tag = `job-${id}`;
  const url = `https://github.com/${OWNER()}/${REPO()}/releases/download/${tag}/${encodeURIComponent(file)}`;
  return Response.redirect(url, 302);
}

async function handleBrand(request) {
  if (request.method === "GET") {
    const raw = await JOBS.get("brand");
    const brand = raw ? JSON.parse(raw) : null;
    const refsRaw = await JOBS.get("references");
    const references = refsRaw ? JSON.parse(refsRaw) : [];
    return json({ brand, references });
  }
  if (request.method === "PUT") {
    const body = await request.json().catch(() => ({}));
    await JOBS.put("brand", JSON.stringify(body));
    const refsRaw = await JOBS.get("references");
    const references = refsRaw ? JSON.parse(refsRaw) : [];
    return json({ brand: body, references });
  }
  if (request.method === "POST") {
    // reset -> delete
    await JOBS.delete("brand");
    return json({ brand: null, references: [] });
  }
  return json({ error: "method not allowed" }, 405);
}

// ---------- router ----------
export default {
  async fetch(request, env, ctx) {
    // bind env to globals for convenience
    globalThis.__currentRequest = request;
    globalThis.JOBS = env.JOBS;
    globalThis.GITHUB_TOKEN = env.GITHUB_TOKEN;
    globalThis.GITHUB_OWNER = env.GITHUB_OWNER;
    globalThis.GITHUB_REPO = env.GITHUB_REPO;
    globalThis.WORKFLOW_FILE = env.WORKFLOW_FILE;
    globalThis.WORKFLOW_FILE_3D = env.WORKFLOW_FILE_3D || "render3d.yml";
    globalThis.CALLBACK_SECRET = env.CALLBACK_SECRET;
    globalThis.OPENROUTER_MODEL = env.OPENROUTER_MODEL;
    globalThis.OPENROUTER_FALLBACK_MODEL = env.OPENROUTER_FALLBACK_MODEL;

    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }));

    let res;
    if (path === "/api/health") res = await handleHealth();
    else if (path === "/api/jobs" && request.method === "POST") res = await handleCreateJob(request);
    else if (path === "/api/jobs" && request.method === "GET") res = await handleListJobs(request);
    else if (path.startsWith("/api/jobs/") && path.endsWith("/status") && request.method === "POST") {
      const id = path.split("/")[3];
      res = await handleStatusCallback(request, id);
    } else if (path.startsWith("/api/jobs/")) {
      const id = path.split("/")[3];
      if (request.method === "GET") res = await handleGetJob(request, id);
      else res = json({ error: "not found" }, 404);
    } else if (path.startsWith("/media/")) {
      const parts = path.split("/");
      const id = parts[2];
      const file = decodeURIComponent(parts.slice(3).join("/"));
      res = await handleMedia(id, file);
    } else if (path === "/api/skills" || path.startsWith("/api/skills/")) {
      res = await handleSkills(request, url);
    } else if (path === "/api/brand" || path.startsWith("/api/brand")) {
      res = await handleBrand(request);
    } else if (path === "/api/references" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const desc = String(body?.description || "").replace(/\s+/g, " ").trim().slice(0, 600);
      if (desc.length < 3) return cors(json({ error: "الوصف قصير جداً" }, 400));
      const ref = { id: crypto.randomUUID().slice(0, 8), createdAt: new Date().toISOString(), description: desc, kind: "text" };
      const refsRaw = await JOBS.get("references");
      const refs = refsRaw ? JSON.parse(refsRaw) : [];
      refs.unshift(ref);
      await JOBS.put("references", JSON.stringify(refs.slice(0, 50)));
      res = json({ ref, references: refs });
    } else {
      // Not an API route -> let Pages handle (should not reach worker if routed correctly)
      res = json({ error: "not found" }, 404);
    }
    return cors(res);
  },
};
