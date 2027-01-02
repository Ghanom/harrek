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

async function rateLimit(ip) {
  const key = `rl:${ip}`;
  const now = Date.now();
  const raw = await JOBS.get(key);
  const rec = raw ? JSON.parse(raw) : { count: 0, first: now };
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
  const parts = url.pathname.split("/");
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
  const authz = request && typeof request.headers?.get === "function" ? request.headers.get("Authorization") : null;
  if (!authz || !/^Bearer\s+/i.test(String(authz))) return null;
  const token = String(authz).replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const url = String(globalThis.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const anon = String(globalThis.SUPABASE_ANON_KEY || "").trim();
  if (!url || !anon) return null;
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
  const authz = request && typeof request.headers?.get === "function" ? request.headers.get("Authorization") : null;
  if (authz && /^Bearer\s+/i.test(String(authz))) {
    const userId = await verifySupabaseUser(request);
    if (!userId) return "";
    return `sb:${userId}`;
  }
  const h = request && typeof request.headers?.get === "function" ? request.headers.get("X-Harrek-Owner") : null;
  if (h && String(h).trim()) return String(h).trim();
  if (body && body.ownerToken) return String(body.ownerToken).trim();
  return "";
}

function allowedAttachment(name, type) {
  const t = String(type || "").toLowerCase();
  const n = String(name || "").toLowerCase();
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
  // ... (rest of file in worktree)
  return json({ id, job, attachments }, 201);
}

export default { fetch() {} };
