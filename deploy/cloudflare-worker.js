import { readMediaObject, mediaObjectKey, mediaContentType, mediaAllowlist, mediaMimeFamily, mediaExpectedFamily, mediaMaxBytes, signMediaUpload, headMediaObject } from "./media-store.mjs";

let DurableObjectBase = Object;
try {
  const __cf = await import("cloudflare:workers");
  if (__cf && __cf.DurableObject) DurableObjectBase = __cf.DurableObject;
} catch {}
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
const WFREF = () => (globalThis.WORKFLOW_REF || "main");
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
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Harrek-Secret,X-Harrek-Owner",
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
      "Impeccable design principles: one clear focal point per scene; strong typographic hierarchy (one display scale + short body, readable on a phone in one glance); generous spacing; warm restrained palette with high contrast; hairline borders and crisp translucency instead of heavy shadows; no generic AI look (no blue/purple gradients, no neon glow clichés, no stock gradient buttons); purposeful motion (ease-out, 0.4-0.8s, staggered reveal, nothing decorative that hides the message); consistent alignment grid; every element earns its place.",
  },
];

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
  const supabaseUrl = String(globalThis.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const supabaseAnonKey = String(globalThis.SUPABASE_ANON_KEY || "").trim();
  return json({
    ok: true,
    app: "Harrek",
    mode: "serverless",
    supabase: { url: supabaseUrl, anonKey: supabaseAnonKey, configured: Boolean(supabaseUrl && supabaseAnonKey) },
    authDisabled: !(supabaseUrl && supabaseAnonKey),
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

async function verifySupabaseUser(request) {
  // Server-verifiable path: connect an authenticated SaaS identity to job
  // ownership by asking Supabase to validate the Bearer token. Returns the
  // verified user id, or null when the token is missing/invalid/unverifiable.
  const authz = request && typeof request.headers?.get === "function" ? request.headers.get("Authorization") : null;
  if (!authz || !/^Bearer\s+/i.test(String(authz))) return null;
  const token = String(authz).replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const url = String(globalThis.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const anon = String(globalThis.SUPABASE_ANON_KEY || "").trim();
  if (!url || !anon) return null; // cannot verify without config -> reject
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const user = await res.json().catch(() => null);
    if (!user || !user.id) return null;
    return String(user.id);
  } catch {
    return null;
  }
}

function isSafeIdentifier(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.trim());
}

function getBearerToken(request) {
  const authz = request && typeof request.headers?.get === "function" ? request.headers.get("Authorization") : null;
  if (!authz || !/^Bearer\s+/i.test(String(authz))) return null;
  const token = String(authz).replace(/^Bearer\s+/i, "").trim();
  return token || null;
}

function supabaseConfig() {
  const url = String(globalThis.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const anon = String(globalThis.SUPABASE_ANON_KEY || "").trim();
  return { url, anon };
}

async function fetchWithTimeout(url, init) {
  return fetch(url, { ...(init || {}), signal: AbortSignal.timeout(5000) });
}

async function fetchMemberships(token, userId) {
  const { url, anon } = supabaseConfig();
  if (!url || !anon || !token) return [];
  try {
    let path = "/rest/v1/memberships?select=id,tenant_id,role";
    if (userId && isSafeIdentifier(userId)) path += `&user_id=eq.${encodeURIComponent(userId)}`;
    const res = await fetchWithTimeout(`${url}${path}`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!res.ok) return [];
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => r && isSafeIdentifier(r.id) && isSafeIdentifier(r.tenant_id) && ["owner", "admin", "member", "client"].includes(r.role))
      .map((r) => ({ id: String(r.id).trim(), tenant_id: String(r.tenant_id).trim(), role: r.role }));
  } catch {
    return [];
  }
}

async function fetchMembershipPermissions(membershipId, token) {
  const { url, anon } = supabaseConfig();
  if (!url || !anon || !token || !isSafeIdentifier(membershipId)) return [];
  try {
    const res = await fetchWithTimeout(`${url}/rest/v1/membership_permissions?membership_id=eq.${encodeURIComponent(membershipId)}&select=permission`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!res.ok) return [];
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) return [];
    return rows.map((r) => String(r?.permission || "").trim()).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchProjectAccess(projectId, token) {
  const { url, anon } = supabaseConfig();
  if (!url || !anon || !token || !isSafeIdentifier(projectId)) return false;
  try {
    const res = await fetchWithTimeout(`${url}/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}&select=id`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!res.ok) return false;
    const rows = await res.json().catch(() => null);
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

async function fetchJobMemberAccess(jobId, userId, token) {
  const { url, anon } = supabaseConfig();
  if (!url || !anon || !token || !isSafeIdentifier(jobId) || !isSafeIdentifier(userId)) return false;
  try {
    const res = await fetchWithTimeout(`${url}/rest/v1/job_members?job_id=eq.${encodeURIComponent(jobId)}&user_id=eq.${encodeURIComponent(userId)}&select=user_id`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!res.ok) return false;
    const rows = await res.json().catch(() => null);
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

async function resolveSaaSContext(request) {
  const token = getBearerToken(request);
  if (!token) return null;
  const userId = await verifySupabaseUser(request);
  if (!userId) return { ok: false, status: 401 };
  const memberships = await fetchMemberships(token, userId);
  if (!memberships.length) return { ok: false, status: 401 };
  const requestedTenant = String((request && typeof request.headers?.get === "function" ? request.headers.get("X-Tenant-Id") : "") || "").trim();
  let membership = null;
  if (requestedTenant) {
    if (!isSafeIdentifier(requestedTenant)) return { ok: false, status: 400 };
    membership = memberships.find((m) => m.tenant_id === requestedTenant);
    if (!membership) return { ok: false, status: 403 };
  } else {
    membership = memberships[0];
  }
  const role = membership.role;
  if (!["owner", "admin", "member", "client"].includes(role)) return { ok: false, status: 401 };
  let permissions = [];
  if (role === "owner") permissions = ["*"];
  else if (role === "admin") permissions = await fetchMembershipPermissions(membership.id, token);
  return {
    ok: true,
    userId: String(userId),
    token,
    membership,
    memberships,
    role,
    permissions,
    tenantId: membership.tenant_id,
  };
}

async function isAuthorizedJob(job, ctx) {
  if (!job || typeof job !== "object" || !ctx || !ctx.ok) return false;
  if (!job.tenantId) return false;
  const tenantId = String(job.tenantId).trim();
  if (!isSafeIdentifier(tenantId)) return false;
  const membership = (ctx.memberships || []).find((m) => m.tenant_id === tenantId);
  if (!membership) return false;
  if (membership.role === "owner") return true;
  if (membership.role === "admin") {
    const permissions = await fetchMembershipPermissions(membership.id, ctx.token);
    if (permissions.includes("jobs.read_all") || permissions.includes("jobs.manage") || permissions.includes("*")) return true;
  }
  if (job.createdBy && String(job.createdBy).trim() === ctx.userId) return true;
  if (job.projectId) {
    const ok = await fetchProjectAccess(String(job.projectId).trim(), ctx.token);
    if (ok) return true;
  }
  const ok = await fetchJobMemberAccess(String(job.id || "").trim(), ctx.userId, ctx.token);
  return ok;
}


async function ownerTokenFromRequest(request, body) {
  // Prefer a server-verified Supabase identity when a Bearer token is present.
  // A present-but-invalid Bearer token is rejected outright (no fallback to
  // the owner-token model) so unverified tokens are never silently accepted.
  const authz = request && typeof request.headers?.get === "function" ? request.headers.get("Authorization") : null;
  if (authz && /^Bearer\s+/i.test(String(authz))) {
    const userId = await verifySupabaseUser(request);
    if (!userId) return "";
    return `sb:${userId}`;
  }
  const h = request && typeof request.headers?.get === "function" ? request.headers.get("X-Harrek-Owner") : null;
  if (h && String(h).trim()) return String(h).trim();
  if (body && body.ownerToken) return String(body.ownerToken).trim();
  // Owner token is carried only via the X-Harrek-Owner header (or request body
  // for JSON job creation). Query parameters are intentionally not supported so
  // tokens never leak into URLs, logs, or referrer headers. Supabase Bearer
  // tokens are verified server-side; client-supplied tenant ids are never trusted.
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
    const getRes = await gh(`/repos/${OWNER()}/${REPO()}/releases/tags/${tag}`);
    if (getRes.ok) return getRes.json();
  } else if (res.ok) {
    return res.json();
  }
  const text = await res.text().catch(() => "");
  throw new Error(`release failed: ${res.status} ${text}`.trim());
}

function canonicalize(value, seen = new WeakSet()) {
  if (value === null) return "null";
  if (typeof value === "undefined") return "undefined";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v, seen)).join(",")}]`;
  if (typeof value === "object") {
    if (seen.has(value)) return "\"[circular]\"";
    seen.add(value);
    const keys = Object.keys(value).sort();
    const out = keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k], seen)}`).join(",");
    seen.delete(value);
    return `{${out}}`;
  }
  return JSON.stringify(String(value));
}

async function hashText(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text || "")));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function withoutIdempotencyKeys(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (["idempotencyKey", "idempotency_key", "Idempotency-Key"].includes(k)) continue;
    out[k] = v;
  }
  return out;
}

function getIdempotencyKey(request, body) {
  const h = request && typeof request.headers?.get === "function"
    ? (request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key"))
    : null;
  if (h && String(h).trim()) return String(h).trim();
  if (body && typeof body === "object" && !Array.isArray(body)) {
    if (body.idempotencyKey && String(body.idempotencyKey).trim()) return String(body.idempotencyKey).trim();
    if (body.idempotency_key && String(body.idempotency_key).trim()) return String(body.idempotency_key).trim();
  }
  return null;
}

function mediaBackendFromEnv() {
  const value = String(globalThis.MEDIA_BACKEND || "").trim().toLowerCase();
  return value === "supabase" ? "supabase" : "github";
}

async function handleCreateJob(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";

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

  if (body && typeof body === "object" && (body.mediaBackend !== undefined || body.media_backend !== undefined)) {
    return json({ error: "invalid request" }, 400);
  }

  if (files.length > 20) return json({ error: "الحد الأقصى 20 ملفاً." }, 400);
  for (const f of files) {
    if (f.size > 25 * 1024 * 1024) return json({ error: `الملف ${f.name} أكبر من 25MB.` }, 400);
    if (!allowedAttachment(f.name, f.type)) return json({ error: `نوع الملف غير مدعوم: ${f.name}` }, 400);
  }

  const bearerPresent = Boolean(getBearerToken(request));
  let saasCtx = null;
  let projectId = null;
  if (bearerPresent) {
    saasCtx = await resolveSaaSContext(request);
    if (!saasCtx || !saasCtx.ok) {
      return json({ error: "unauthorized" }, saasCtx?.status || 401);
    }
    if (body && (body.tenantId !== undefined || body.tenant_id !== undefined || body.createdBy !== undefined || body.ownerHash !== undefined || body.mediaBackend !== undefined || body.media_backend !== undefined)) {
      return json({ error: "invalid request" }, 400);
    }
    if (body && body.projectId !== undefined && body.projectId !== null && String(body.projectId).trim() !== "") {
      const requestedProject = String(body.projectId).trim();
      if (!isSafeIdentifier(requestedProject)) return json({ error: "invalid project" }, 400);
      const allowed = await fetchProjectAccess(requestedProject, saasCtx.token);
      if (!allowed) return json({ error: "forbidden" }, 403);
      projectId = requestedProject;
    }
  }
  const ownerToken = saasCtx ? `sb:${saasCtx.userId}` : await ownerTokenFromRequest(request, body);
  const ownerHash = await hashOwner(ownerToken);
  const skillsText = threeD ? "" : await activeSkillsText();
  const resolution = String(body.resolution || "1080") === "720" ? "720" : "1080";
  const quality = String(body.quality || "fast") === "high" ? "high" : "fast";

  // Idempotency: reuse an existing job for the same scoped identity and payload.
  const scope = saasCtx ? `saas:${saasCtx.tenantId}:${saasCtx.userId}` : `anon:${ownerHash || "anonymous"}`;
  const idempotencyRawKey = getIdempotencyKey(request, body) || `auto:${scope}`;
  const bodyForFingerprint = withoutIdempotencyKeys(body && typeof body === "object" && !Array.isArray(body) ? { ...body } : {});
  if (Array.isArray(bodyForFingerprint.attachments)) {
    bodyForFingerprint.attachments = bodyForFingerprint.attachments.map((a) => ({
      name: a?.name,
      type: a?.type,
      size: a?.size,
    }));
  }
  const fileFingerprint = files.map((f) => ({ name: f.name, type: f.type, size: f.size }));
  const payloadHash = await hashText(canonicalize({ body: bodyForFingerprint, files: fileFingerprint }));
  const idemStoreKey = `idem:${await hashText(`${scope}:${idempotencyRawKey}`)}`;
  const idemCoordName = await hashText(`${scope}:${idempotencyRawKey}`);

  let id = null;
  let idemStub = null;
  let pendingIdemRecord = null;
  if (doCoordinationEnabled()) {
    idemStub = idempotencyStub(idemCoordName);
    const reservation = await idemStub.reserve({ scope, key: idempotencyRawKey, payloadHash });
    if (reservation.outcome === "conflict") {
      return json({ error: "idempotency key reused with a different payload" }, 409);
    }
    if (reservation.outcome === "existing") {
      const job = await getJobFromCoordinatorOrKv(reservation.jobId);
      if (job) return json({ id: reservation.jobId, job, idempotent: true }, reservation.httpStatus || 200);
    }
    if (reservation.outcome === "pending") {
      return json({ id: reservation.jobId, status: "pending" }, 202);
    }
    if (reservation.outcome === "reserved") {
      id = reservation.jobId;
      const rl = await rateLimit(ip);
      if (!rl.ok) {
        await idemStub.cancel({ jobId: id }).catch(() => {});
        return json({ error: `تم تجاوز الحد. أعد المحاولة بعد ${rl.retryAfter} ثانية.`, retryAfter: rl.retryAfter }, 429);
      }
    }
  } else {
    const existingIdemRaw = await JOBS.get(idemStoreKey);
    if (existingIdemRaw) {
      let existingIdem = null;
      try { existingIdem = JSON.parse(existingIdemRaw); } catch { existingIdem = null; }
      if (existingIdem && existingIdem.payloadHash && existingIdem.payloadHash !== payloadHash) {
        return json({ error: "idempotency key reused with a different payload" }, 409);
      }
      if (existingIdem && existingIdem.jobId) {
        for (let attempt = 0; attempt < 10; attempt++) {
          const jobRaw = await JOBS.get(`job:${existingIdem.jobId}`);
          if (jobRaw) {
            let job = null;
            try { job = JSON.parse(jobRaw); } catch { job = null; }
            if (job) {
              return json({ id: existingIdem.jobId, job, idempotent: true }, existingIdem.httpStatus || 200);
            }
          }
          if (existingIdem.status !== "pending") break;
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }
    }

    const rl = await rateLimit(ip);
    if (!rl.ok) {
      return json({ error: `تم تجاوز الحد. أعد المحاولة بعد ${rl.retryAfter} ثانية.`, retryAfter: rl.retryAfter }, 429);
    }

    id = newJobId();

    pendingIdemRecord = {
      scope,
      key: idempotencyRawKey,
      payloadHash,
      jobId: id,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    await JOBS.put(idemStoreKey, JSON.stringify(pendingIdemRecord), { expirationTtl: 60 * 60 * 24 });
  }

  if (!id) {
    return json({ error: "idempotency reservation failed" }, 500);
  }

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
      if (doCoordinationEnabled() && idemStub) await idemStub.cancel({ jobId: id }).catch(() => {});
      else await JOBS.delete(idemStoreKey).catch(() => {});
      return json({ error: "فشل رفع الملفات." }, 400);
    }
  }

  const job = {
    id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "queued",
    ownerHash,
    ...(saasCtx ? { tenantId: saasCtx.tenantId, createdBy: saasCtx.userId, projectId } : {}),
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
    mediaBackend: mediaBackendFromEnv(),
  };
  if (doCoordinationEnabled()) {
    const jStub = jobStub(id);
    if (jStub) await jStub.create(job).catch(() => {});
  }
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
    mediaBackend: String(job.mediaBackend || "github"),
  };

  const dispatchInputs = threeD
    ? { jobId: id, brief, seconds: String(Math.min(10, Math.max(4, Number(body.seconds) || 6))), mediaBackend: String(job.mediaBackend || "github") }
    : inputs;
  const wfFile = threeD ? WF3D() : WF();
  const trig = await gh(`/repos/${OWNER()}/${REPO()}/actions/workflows/${wfFile}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: WFREF(), inputs: dispatchInputs }),
  });
  if (!trig.ok && trig.status !== 204) {
    const t = await trig.text();
    job.status = "failed";
    job.error = `trigger failed: ${trig.status}`;
    if (doCoordinationEnabled()) {
      const jStub = jobStub(id);
      if (jStub) await jStub.save(job).catch(() => {});
      if (idemStub) await idemStub.complete({ jobId: id, httpStatus: 502 }).catch(() => {});
    } else {
      pendingIdemRecord.status = "complete";
      pendingIdemRecord.httpStatus = 502;
      pendingIdemRecord.updatedAt = new Date().toISOString();
      await JOBS.put(idemStoreKey, JSON.stringify(pendingIdemRecord), { expirationTtl: 60 * 60 * 24 });
    }
    await JOBS.put(`job:${id}`, JSON.stringify(job));
    return json({ error: "trigger failed", id, job }, 502);
  }

  job.triggeredAt = new Date().toISOString();
  if (doCoordinationEnabled()) {
    const jStub = jobStub(id);
    if (jStub) await jStub.save(job).catch(() => {});
    if (idemStub) await idemStub.complete({ jobId: id, httpStatus: 201 }).catch(() => {});
  } else {
    pendingIdemRecord.status = "complete";
    pendingIdemRecord.httpStatus = 201;
    pendingIdemRecord.updatedAt = new Date().toISOString();
    await JOBS.put(idemStoreKey, JSON.stringify(pendingIdemRecord), { expirationTtl: 60 * 60 * 24 });
  }
  await JOBS.put(`job:${id}`, JSON.stringify(job));

  return json({ id, job, attachments }, 201);
}

async function handleGetJob(request, id) {
  let job = null;
  let jStub = null;
  if (doCoordinationEnabled()) {
    try {
      jStub = jobStub(id);
      if (jStub) {
        const snap = await jStub.get();
        if (snap && snap.job) job = snap.job;
      }
    } catch {}
  }
  if (!job) {
    const raw = await JOBS.get(`job:${id}`);
    if (!raw) return json({ error: "job not found" }, 404);
    try { job = JSON.parse(raw); } catch { return json({ error: "job not found" }, 404); }
  }

  const bearerToken = getBearerToken(request);
  if (bearerToken) {
    const ctx = await resolveSaaSContext(request);
    if (!ctx || !ctx.ok) return json({ error: "job not found" }, 404);
    const allowed = await isAuthorizedJob(job, ctx);
    if (!allowed) return json({ error: "job not found" }, 404);
  } else {
    if (job.tenantId) return json({ error: "job not found" }, 404);
    const reqOwnerHash = await hashOwner(await ownerTokenFromRequest(request, null));
    if (!job.ownerHash || !reqOwnerHash || job.ownerHash !== reqOwnerHash) {
      return json({ error: "job not found" }, 404);
    }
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
            const isSupabase = job.mediaBackend === "supabase";
            if (candidate.conclusion !== "success") {
              job.status = "failed";
              if (!job.error) job.error = `GitHub Actions: ${candidate.conclusion}`;
            } else if (isSupabase) {
              // Supabase jobs must not become done on GitHub Actions success alone.
              // Keep the job running until a valid verified completion callback arrives.
              job.status = "running";
              job.progress = Math.max(job.progress || 0, 90);
              job.activity = "قيد انتظار رفع media والتحقق…";
            } else {
              // GitHub legacy completion behavior (unchanged).
              job.status = "done";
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
          if (doCoordinationEnabled() && jStub) await jStub.save(job).catch(() => {});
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
  const bearerToken = getBearerToken(request);
  if (bearerToken) {
    const ctx = await resolveSaaSContext(request);
    if (!ctx || !ctx.ok) return json({ error: "unauthorized" }, 401);
    const list = await JOBS.list({ prefix: "job:", limit: 50 });
    const jobs = [];
    for (const k of list.keys) {
      const raw = await JOBS.get(k.name);
      if (!raw) continue;
      try {
        const j = JSON.parse(raw);
        if (!j.tenantId) continue;
        const allowed = await isAuthorizedJob(j, ctx);
        if (!allowed) continue;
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

  const reqOwnerHash = await hashOwner(await ownerTokenFromRequest(request, null));
  if (!reqOwnerHash) return json({ jobs: [] });
  const list = await JOBS.list({ prefix: "job:", limit: 50 });
  const jobs = [];
  for (const k of list.keys) {
    const raw = await JOBS.get(k.name);
    if (!raw) continue;
    try {
      const j = JSON.parse(raw);
      if (j.tenantId) continue;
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

const JOB_STATES = new Set(["queued", "running", "done", "failed"]);

function isAllowedTransition(from, to) {
  if (from === to) return true;
  if (from === "queued" && (to === "running" || to === "failed")) return true;
  if (from === "running" && (to === "done" || to === "failed")) return true;
  return false;
}

function doCoordinationEnabled() {
  return Boolean(globalThis.HARREK_DO_COORDINATION_ENABLED) && Boolean(globalThis.IDEMPOTENCY_COORDINATOR) && Boolean(globalThis.JOB_COORDINATOR);
}

function idempotencyStub(name) {
  if (!globalThis.IDEMPOTENCY_COORDINATOR) return null;
  const id = globalThis.IDEMPOTENCY_COORDINATOR.idFromName(name);
  return globalThis.IDEMPOTENCY_COORDINATOR.get(id);
}

function jobStub(name) {
  if (!globalThis.JOB_COORDINATOR) return null;
  const id = globalThis.JOB_COORDINATOR.idFromName(name);
  return globalThis.JOB_COORDINATOR.get(id);
}

async function getJobFromCoordinatorOrKv(jobId) {
  if (doCoordinationEnabled()) {
    try {
      const stub = jobStub(jobId);
      if (stub) {
        const snap = await stub.get();
        if (snap && snap.job) {
          await JOBS.put(`job:${jobId}`, JSON.stringify(snap.job), { expirationTtl: 60 * 60 * 24 * 14 }).catch(() => {});
          return snap.job;
        }
      }
    } catch {}
  }
  const raw = await JOBS.get(`job:${jobId}`);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function handleStatusCallback(request, id) {
  const secret = request.headers.get("X-Harrek-Secret") || "";
  if (!SECRET() || !timingSafeEqualStr(secret, SECRET())) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid json" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid json" }, 400);

  let existing = null;
  let jStub = null;
  if (doCoordinationEnabled()) {
    try {
      jStub = jobStub(id);
      if (jStub) {
        const snap = await jStub.get();
        if (snap && snap.job) existing = snap.job;
      }
    } catch {}
  }
  if (!existing) {
    const raw = await JOBS.get(`job:${id}`);
    if (!raw) return json({ error: "job not found" }, 404);
    try { existing = JSON.parse(raw); } catch { return json({ error: "job not found" }, 404); }
  }
  if (!existing || typeof existing !== "object") return json({ error: "job not found" }, 404);

  const incomingJob = body.job && typeof body.job === "object" && !Array.isArray(body.job) ? { ...body.job } : {};
  for (const protectedField of ["id", "ownerHash", "tenantId", "createdBy", "projectId", "mediaBackend"]) delete incomingJob[protectedField];
  const requestedStatus = String(body.status || incomingJob.status || "").trim();
  if (!JOB_STATES.has(requestedStatus)) return json({ error: "invalid status" }, 400);

  const manifest = body.manifest && typeof body.manifest === "object" && !Array.isArray(body.manifest) ? body.manifest : null;
  if (requestedStatus === "done" && existing.status === "done") {
    return json({ ok: true });
  }
  if (requestedStatus === "done" && existing.mediaBackend === "supabase") {
    const validation = await verifyUploadedMedia(existing, manifest);
    if (!validation.ok) {
      return json({ error: "upload validation failed", files: validation.failedFiles || [] }, 422);
    }
    const updated = { ...existing, id: String(existing.id || id), status: "done", updatedAt: new Date().toISOString(), mediaManifest: validation.manifest };
    if (body.resultUrl) updated.resultUrl = body.resultUrl;
    if (body.tag) updated.tag = body.tag;
    await persistJobRecord(updated);
    return json({ ok: true });
  }

  if (doCoordinationEnabled() && jStub) {
    const result = await jStub.transition({ requestedStatus, incomingJob, resultUrl: body.resultUrl, tag: body.tag });
    if (!result || !result.ok) return json({ error: result?.error || "invalid transition" }, result?.status || 409);
    await JOBS.put(`job:${id}`, JSON.stringify(result.job), { expirationTtl: 60 * 60 * 24 * 14 }).catch(() => {});
    return json({ ok: true });
  }

  const currentStatus = String(existing.status || "").trim();
  if (!JOB_STATES.has(currentStatus)) return json({ error: "invalid job state" }, 409);
  const githubLegacyCompletion = existing.mediaBackend !== "supabase" && currentStatus === "queued" && requestedStatus === "done";
  if (requestedStatus === "done" && existing.mediaBackend === "supabase") return json({ error: "upload validation failed" }, 422);
  if (!githubLegacyCompletion && !isAllowedTransition(currentStatus, requestedStatus)) return json({ error: "invalid transition" }, 409);

  const updated = { ...existing, ...incomingJob, id: String(existing.id || id), status: requestedStatus, updatedAt: new Date().toISOString() };
  for (const protectedField of ["ownerHash", "tenantId", "createdBy", "projectId", "mediaBackend"]) {
    if (existing[protectedField] !== undefined) updated[protectedField] = existing[protectedField];
  }
  if (body.resultUrl) updated.resultUrl = body.resultUrl;
  if (body.tag) updated.tag = body.tag;
  await JOBS.put(`job:${id}`, JSON.stringify(updated));
  return json({ ok: true });
}

async function handleMedia(request, id, file) {
  const safeFile = String(file || "");
  // Reject path traversal / separators / null bytes up front.
  if (safeFile.includes("/") || safeFile.includes("\\") || safeFile.includes("..") || safeFile.includes("\u0000")) {
    return new Response("not found", { status: 404 });
  }
  const allowedFiles = new Set(["final.mp4", "poster.jpg", "contact-sheet.jpg", "subtitles.srt", "motion.md", "storyboard.json", "checks.json"]);
  // Validate the job id to avoid path injection into the release URL.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id || "")) || String(id).includes("..")) {
    return new Response("not found", { status: 404 });
  }
  if (!allowedFiles.has(safeFile)) return new Response("not found", { status: 404 });

  // Ownership check: reuse the existing owner-token model. Missing/invalid/
  // mismatched ownership is reported identically to "job not found" so that
  // no tenant existence information leaks.
  const raw = await JOBS.get(`job:${id}`);
  if (!raw) return new Response("not found", { status: 404 });
  let job;
  try { job = JSON.parse(raw); } catch { return new Response("not found", { status: 404 }); }
  if (!job || typeof job !== "object") return new Response("not found", { status: 404 });
  if (String(job.status || "") !== "done") return new Response("not found", { status: 404 });

  const bearerToken = getBearerToken(request);
  if (bearerToken) {
    const ctx = await resolveSaaSContext(request);
    if (!ctx || !ctx.ok) return new Response("not found", { status: 404 });
    const ok = await isAuthorizedJob(job, ctx);
    if (!ok) return new Response("not found", { status: 404 });
  } else {
    if (job.tenantId) return new Response("not found", { status: 404 });
    const reqOwnerHash = await hashOwner(await ownerTokenFromRequest(request, null));
    if (!job.ownerHash || !reqOwnerHash || job.ownerHash !== reqOwnerHash) {
      return new Response("not found", { status: 404 });
    }
  }

  const backend = job.mediaBackend === "supabase" ? "supabase" : "github";
  if (backend === "github") {
    // redirect to GitHub Release asset
    const tag = `job-${id}`;
    const url = `https://github.com/${OWNER()}/${REPO()}/releases/download/${tag}/${encodeURIComponent(safeFile)}`;
    return Response.redirect(url, 302);
  }

  // Supabase private media: stream bytes through the Worker. Never expose the
  // service key, storage URL, or a redirect to storage/GitHub.
  const rangeHeader = request.headers.get("Range");
  // Validate the Range header before forwarding. Only one bytes range is allowed;
  // malformed or multi-range requests get 416 without calling storage.
  const isValidSingleRange = (value) => {
    const text = String(value || "").trim();
    let match = text.match(/^bytes=(\d+)-(\d+)$/);
    if (match) return true;
    match = text.match(/^bytes=(\d+)-$/);
    if (match) return true;
    match = text.match(/^bytes=-(\d+)$/);
    if (match) return Number(match[1]) > 0;
    return false;
  };
  if (rangeHeader && !isValidSingleRange(rangeHeader)) {
    return new Response("not found", {
      status: 416,
      headers: {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "Vary": "Origin",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  let key;
  try {
    key = mediaObjectKey(job, safeFile);
  } catch {
    return new Response("not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  const contentType = mediaContentType(safeFile);
  if (!contentType) return new Response("not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const result = await readMediaObject(globalThis, key, rangeHeader || null);
  if (!result || !result.response) {
    return new Response("not found", {
      status: result?.status === 500 ? 500 : 502,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const storageResponse = result.response;
  if (result.kind === "range" || storageResponse.status === 416) {
    const headers = new Headers();
    const contentRange = storageResponse.headers.get("Content-Range");
    if (contentRange) headers.set("Content-Range", contentRange);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "private, no-store");
    headers.set("Vary", "Origin");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Type", contentType);
    return new Response(null, { status: 416, headers });
  }
  if (result.kind === "not_found") {
    return new Response("not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  if (result.kind === "auth" || result.kind === "upstream" || result.kind === "missing_binding") {
    return new Response("not found", {
      status: result.kind === "missing_binding" ? 500 : 502,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (storageResponse.status !== 200 && storageResponse.status !== 206) {
    return new Response("not found", { status: 502, headers: { "Cache-Control": "private, no-store" } });
  }

  const headers = new Headers();
  headers.set("Content-Type", contentType);
  const contentLength = storageResponse.headers.get("Content-Length");
  if (contentLength) headers.set("Content-Length", contentLength);
  const contentRange = storageResponse.headers.get("Content-Range");
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "private, no-store");
  headers.set("Vary", "Origin");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Disposition", `inline; filename="${safeFile}"`);
  return new Response(storageResponse.body, { status: storageResponse.status, headers });
}

const REQUIRED_MEDIA_FILES = ["final.mp4", "poster.jpg", "contact-sheet.jpg", "subtitles.srt", "motion.md", "storyboard.json", "checks.json"];

function normalizeUploadMime(value) {
  return String(value || "").trim().toLowerCase().split(";")[0].trim();
}

async function loadJobForWorker(id) {
  if (doCoordinationEnabled()) {
    try {
      const stub = jobStub(id);
      if (stub) {
        const snap = await stub.get();
        if (snap && snap.job) return snap.job;
      }
    } catch {}
  }
  const raw = await JOBS.get(`job:${id}`);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function persistJobRecord(job) {
  if (doCoordinationEnabled()) {
    try {
      const stub = jobStub(job.id);
      if (stub) await stub.save(job);
    } catch {}
  }
  await JOBS.put(`job:${job.id}`, JSON.stringify(job), { expirationTtl: 60 * 60 * 24 * 14 });
}

async function getUploadAuthorizations(jobId) {
  const raw = await JOBS.get(`uploadauth:${jobId}`);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function setUploadAuthorizations(jobId, records) {
  await JOBS.put(`uploadauth:${jobId}`, JSON.stringify(records || {}), { expirationTtl: 60 * 60 * 24 });
}

async function handleMediaAuthorize(request, id) {
  const secret = request.headers.get("X-Harrek-Secret") || "";
  if (!SECRET() || !timingSafeEqualStr(secret, SECRET())) return json({ error: "unauthorized" }, 401);

  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id || ""))) return new Response("not found", { status: 404 });
  const job = await loadJobForWorker(id);
  if (!job || typeof job !== "object") return new Response("not found", { status: 404 });
  if (job.mediaBackend !== "supabase") return json({ error: "backend mismatch" }, 409);
  if (String(job.status || "") !== "running") return json({ error: "job not running" }, 409);

  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid json" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid json" }, 400);
  if (!Array.isArray(body.files) || body.files.length === 0) return json({ error: "invalid files" }, 400);

  const allowed = new Set(mediaAllowlist());
  const requested = [];
  const seen = new Set();
  for (const entry of body.files) {
    const name = String(entry || "").trim();
    if (!allowed.has(name)) return json({ error: "invalid file" }, 400);
    if (seen.has(name)) return json({ error: "duplicate file" }, 400);
    seen.add(name);
    requested.push(name);
  }

  const existing = await getUploadAuthorizations(id);
  const now = Date.now();
  const ttlMs = 15 * 60 * 1000;
  const signed = [];
  const nextRecords = { ...existing };

  for (const fileName of requested) {
    const current = existing[fileName];
    if (current && current.state === "consumed") return json({ error: "authorization consumed" }, 409);
    if (current && current.state === "issued" && new Date(current.expiresAt).getTime() > now) {
      signed.push({ name: fileName, authId: current.authId, uploadUrl: current.uploadUrl, expiresAt: current.expiresAt });
      continue;
    }

    const objectPath = mediaObjectKey(job, fileName);
    const result = await signMediaUpload(globalThis, objectPath);
    if (!result || !result.ok || !result.uploadUrl) {
      return json({ error: "upload authorization failed" }, result && result.status === 409 ? 409 : 502);
    }
    const nonce = crypto.randomUUID();
    const authId = `${id}:${fileName}:${nonce}`;
    const expiresAt = new Date(now + ttlMs).toISOString();
    const record = {
      authId,
      jobId: id,
      fileName,
      objectPath,
      tenantId: job.tenantId || null,
      ownerHash: job.ownerHash || null,
      issuedAt: new Date(now).toISOString(),
      expiresAt,
      state: "issued",
      uploadUrl: result.uploadUrl,
    };
    nextRecords[fileName] = record;
    signed.push({ name: fileName, authId, uploadUrl: result.uploadUrl, expiresAt });
  }

  await setUploadAuthorizations(id, nextRecords);
  return json({ jobId: id, files: signed }, 200);
}

// Upload manifest schema (P3):
// { jobId: string, mediaBackend: "supabase", files: [{ name, size, mime, sha256? }], completedAt: ISO-8601 }
// Worker derives tenant/owner from the job and ignores any Runner-supplied identity.
async function verifyUploadedMedia(job, manifest) {
  const failed = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { ok: false, failedFiles: ["manifest"], error: "invalid manifest" };
  }
  if (String(manifest.jobId || "") !== String(job.id || "")) {
    return { ok: false, failedFiles: ["jobId"], error: "job mismatch" };
  }
  if (String(manifest.mediaBackend || "") !== String(job.mediaBackend || "")) {
    return { ok: false, failedFiles: ["mediaBackend"], error: "backend mismatch" };
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    return { ok: false, failedFiles: ["files"], error: "invalid files" };
  }

  const allowed = new Set(mediaAllowlist());
  const names = [];
  const seen = new Set();
  for (const entry of manifest.files) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, failedFiles: ["files"], error: "invalid file entry" };
    }
    const name = String(entry.name || "").trim();
    if (!allowed.has(name)) {
      failed.push(name || "unknown");
      continue;
    }
    if (seen.has(name)) {
      failed.push(name);
      continue;
    }
    seen.add(name);
    const size = Number(entry.size);
    if (!Number.isFinite(size) || size <= 0 || size > mediaMaxBytes()) {
      failed.push(name);
      continue;
    }
    const mime = normalizeUploadMime(entry.mime);
    if (mime !== mediaExpectedFamily(name)) {
      failed.push(name);
      continue;
    }
    names.push({ name, size, mime, entry });
  }

  for (const required of REQUIRED_MEDIA_FILES) {
    if (!seen.has(required)) failed.push(required);
  }
  if (failed.length) {
    return { ok: false, failedFiles: Array.from(new Set(failed)), error: "invalid manifest" };
  }

  const authorizations = await getUploadAuthorizations(job.id);
  const verifiedFiles = [];
  for (const item of names) {
    const auth = authorizations[item.name];
    if (!auth || auth.state !== "issued" || new Date(auth.expiresAt).getTime() <= Date.now()) {
      failed.push(item.name);
      continue;
    }
    if (auth.jobId && String(auth.jobId) !== String(job.id)) {
      failed.push(item.name);
      continue;
    }
    if (auth.objectPath && auth.objectPath !== mediaObjectKey(job, item.name)) {
      failed.push(item.name);
      continue;
    }
    if (auth.tenantId !== undefined && String(auth.tenantId || "") !== String(job.tenantId || "")) {
      failed.push(item.name);
      continue;
    }
    if (auth.ownerHash !== undefined && String(auth.ownerHash || "") !== String(job.ownerHash || "")) {
      failed.push(item.name);
      continue;
    }
    const objectPath = mediaObjectKey(job, item.name);
    const head = await headMediaObject(globalThis, objectPath);
    if (!head || !head.ok || !head.headers) {
      failed.push(item.name);
      continue;
    }
    const length = Number(head.headers.get("Content-Length"));
    const type = mediaMimeFamily(head.headers.get("Content-Type"));
    if (!Number.isFinite(length) || length !== item.size) {
      failed.push(item.name);
      continue;
    }
    if (type !== item.mime) {
      failed.push(item.name);
      continue;
    }
    verifiedFiles.push({
      name: item.name,
      size: item.size,
      mime: item.mime,
      verifiedAt: new Date().toISOString(),
    });
  }

  if (failed.length || verifiedFiles.length !== REQUIRED_MEDIA_FILES.length) {
    return { ok: false, failedFiles: Array.from(new Set(failed)), error: "storage validation failed" };
  }

  for (const item of verifiedFiles) {
    if (authorizations[item.name]) {
      authorizations[item.name].state = "consumed";
      authorizations[item.name].consumedAt = new Date().toISOString();
    }
  }
  await setUploadAuthorizations(job.id, authorizations);
  return {
    ok: true,
    failedFiles: [],
    manifest: {
      jobId: job.id,
      mediaBackend: job.mediaBackend,
      files: verifiedFiles,
      verifiedAt: new Date().toISOString(),
    },
  };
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
    globalThis.WORKFLOW_REF = env.WORKFLOW_REF || "main";
    globalThis.CALLBACK_SECRET = env.CALLBACK_SECRET;
    globalThis.ALLOWED_ORIGINS = env.ALLOWED_ORIGINS;
    globalThis.SUPABASE_URL = env.SUPABASE_URL;
    globalThis.SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY;
    globalThis.SUPABASE_MEDIA_SERVICE_KEY = env.SUPABASE_MEDIA_SERVICE_KEY;
    globalThis.MEDIA_BACKEND = env.MEDIA_BACKEND;
    globalThis.OPENROUTER_MODEL = env.OPENROUTER_MODEL;
    globalThis.OPENROUTER_FALLBACK_MODEL = env.OPENROUTER_FALLBACK_MODEL;
    globalThis.HARREK_DO_COORDINATION_ENABLED = env.HARREK_DO_COORDINATION_ENABLED === true || String(env.HARREK_DO_COORDINATION_ENABLED || "").toLowerCase() === "true" || String(env.HARREK_DO_COORDINATION_ENABLED || "") === "1";
    globalThis.IDEMPOTENCY_COORDINATOR = env.IDEMPOTENCY_COORDINATOR;
    globalThis.JOB_COORDINATOR = env.JOB_COORDINATOR;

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
    } else if (path.startsWith("/api/jobs/") && path.endsWith("/media/authorize") && request.method === "POST") {
      const id = path.split("/")[3];
      res = await handleMediaAuthorize(request, id);
    } else if (path.startsWith("/api/jobs/")) {
      const id = path.split("/")[3];
      if (request.method === "GET") res = await handleGetJob(request, id);
      else res = json({ error: "not found" }, 404);
    } else if (path.startsWith("/media/")) {
      const parts = path.split("/");
      const id = parts[2];
      const file = decodeURIComponent(parts.slice(3).join("/"));
      res = await handleMedia(request, id, file);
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

export class IdempotencyCoordinator extends DurableObjectBase {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS reservation (
        scope TEXT NOT NULL,
        key TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        job_id TEXT NOT NULL,
        status TEXT NOT NULL,
        http_status INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )
    `);
  }

  async reserve({ scope, key, payloadHash }) {
    const now = new Date().toISOString();
    const rows = this.ctx.storage.sql.exec("SELECT * FROM reservation").toArray();
    const nowMs = Date.now();
    if (rows.length > 0) {
      const row = rows[0];
      if (new Date(row.expires_at).getTime() <= nowMs) {
        this.ctx.storage.sql.exec("DELETE FROM reservation");
      } else {
        if (row.payload_hash !== payloadHash) {
          return { outcome: "conflict" };
        }
        if (row.status === "complete") {
          return { outcome: "existing", jobId: row.job_id, httpStatus: row.http_status || 200 };
        }
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          const freshRows = this.ctx.storage.sql.exec("SELECT * FROM reservation").toArray();
          if (freshRows.length > 0 && freshRows[0].status === "complete") {
            return { outcome: "existing", jobId: freshRows[0].job_id, httpStatus: freshRows[0].http_status || 200 };
          }
        }
        return { outcome: "pending", jobId: row.job_id };
      }
    }

    const jobId = `${Date.now()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    this.ctx.storage.sql.exec(
      "INSERT INTO reservation (scope, key, payload_hash, job_id, status, http_status, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      String(scope || ""),
      String(key || ""),
      String(payloadHash || ""),
      jobId,
      "pending",
      null,
      now,
      now,
      expiresAt
    );
    return { outcome: "reserved", jobId };
  }

  async complete({ jobId, httpStatus }) {
    const rows = this.ctx.storage.sql.exec("SELECT * FROM reservation").toArray();
    if (rows.length === 0 || rows[0].job_id !== jobId) {
      return { ok: false };
    }
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      "UPDATE reservation SET status = ?, http_status = ?, updated_at = ? WHERE job_id = ?",
      "complete",
      Number.isFinite(httpStatus) ? httpStatus : 200,
      now,
      jobId
    );
    return { ok: true };
  }

  async cancel({ jobId }) {
    const rows = this.ctx.storage.sql.exec("SELECT * FROM reservation").toArray();
    if (rows.length > 0 && rows[0].job_id === jobId && rows[0].status === "pending") {
      this.ctx.storage.sql.exec("DELETE FROM reservation");
    }
    return { ok: true };
  }
}

export class JobCoordinator extends DurableObjectBase {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS job_state (
        job_id TEXT PRIMARY KEY,
        job_json TEXT NOT NULL,
        version INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
  }

  async create(job) {
    const rows = this.ctx.storage.sql.exec("SELECT job_json, version FROM job_state WHERE job_id = ?", String(job.id)).toArray();
    if (rows.length > 0) {
      try { return { ok: true, job: JSON.parse(rows[0].job_json), existing: true }; } catch {}
    }
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      "INSERT INTO job_state (job_id, job_json, version, updated_at) VALUES (?, ?, ?, ?)",
      String(job.id),
      JSON.stringify(job),
      1,
      now
    );
    return { ok: true, job, existing: false };
  }

  async get() {
    const rows = this.ctx.storage.sql.exec("SELECT job_json, version, updated_at FROM job_state LIMIT 1").toArray();
    if (rows.length === 0) return { ok: true, job: null };
    try {
      const job = JSON.parse(rows[0].job_json);
      return { ok: true, job, version: rows[0].version, updatedAt: rows[0].updated_at };
    } catch {
      return { ok: true, job: null };
    }
  }

  async save(job) {
    const rows = this.ctx.storage.sql.exec("SELECT job_json FROM job_state LIMIT 1").toArray();
    if (rows.length > 0) {
      let existing = null;
      try { existing = JSON.parse(rows[0].job_json); } catch { existing = null; }
      if (existing) {
        for (const field of ["id", "ownerHash", "tenantId", "createdBy", "projectId", "mediaBackend"]) {
          if (existing[field] !== undefined) job[field] = existing[field];
        }
      }
    }
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      "INSERT INTO job_state (job_id, job_json, version, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(job_id) DO UPDATE SET job_json = excluded.job_json, version = version + 1, updated_at = excluded.updated_at",
      String(job.id),
      JSON.stringify(job),
      1,
      now
    );
    return { ok: true, job };
  }

  async transition({ requestedStatus, incomingJob, resultUrl, tag }) {
    const rows = this.ctx.storage.sql.exec("SELECT job_json FROM job_state LIMIT 1").toArray();
    if (rows.length === 0) {
      return { ok: false, status: 404, error: "job not found" };
    }
    let existing;
    try { existing = JSON.parse(rows[0].job_json); } catch {
      return { ok: false, status: 404, error: "job not found" };
    }
    if (!existing || typeof existing !== "object") {
      return { ok: false, status: 404, error: "job not found" };
    }

    const JOB_STATES = new Set(["queued", "running", "done", "failed"]);
    const isAllowedTransition = (from, to) => {
      if (from === to) return true;
      if (from === "queued" && (to === "running" || to === "failed")) return true;
      if (from === "running" && (to === "done" || to === "failed")) return true;
      return false;
    };

    const currentStatus = String(existing.status || "").trim();
    if (!JOB_STATES.has(currentStatus)) {
      return { ok: false, status: 409, error: "invalid job state" };
    }
    if (!JOB_STATES.has(requestedStatus)) {
      return { ok: false, status: 400, error: "invalid status" };
    }
    const githubLegacyCompletion = existing.mediaBackend !== "supabase" && currentStatus === "queued" && requestedStatus === "done";
    if (requestedStatus === "done" && existing.mediaBackend === "supabase") {
      return { ok: false, status: 422, error: "upload validation required" };
    }
    if (!githubLegacyCompletion && !isAllowedTransition(currentStatus, requestedStatus)) {
      return { ok: false, status: 409, error: "invalid transition" };
    }

    const safeIncoming = incomingJob && typeof incomingJob === "object" && !Array.isArray(incomingJob) ? { ...incomingJob } : {};
    for (const protectedField of ["id", "ownerHash", "tenantId", "createdBy", "projectId", "mediaBackend"]) delete safeIncoming[protectedField];

    const updated = { ...existing, ...safeIncoming, id: String(existing.id || ""), status: requestedStatus, updatedAt: new Date().toISOString() };
    for (const protectedField of ["ownerHash", "tenantId", "createdBy", "projectId", "mediaBackend"]) {
      if (existing[protectedField] !== undefined) updated[protectedField] = existing[protectedField];
    }
    if (resultUrl) updated.resultUrl = resultUrl;
    if (tag) updated.tag = tag;

    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      "INSERT INTO job_state (job_id, job_json, version, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(job_id) DO UPDATE SET job_json = excluded.job_json, version = version + 1, updated_at = excluded.updated_at",
      String(updated.id),
      JSON.stringify(updated),
      1,
      now
    );
    return { ok: true, job: updated };
  }
}
