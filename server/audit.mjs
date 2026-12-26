// Backend audit logging for Harrek.
// Writes to the Supabase audit_logs table using the service role key.
// Audit data is derived from the verified principal and backend decision only.
import { getConfig } from "./env.mjs";

function cfg() { return getConfig(); }

function isProduction() {
  return String(process.env.NODE_ENV || "").toLowerCase() === "production";
}

function supabaseUrl() { return cfg().supabaseUrl; }

function serviceKey() {
  return cfg().supabaseServiceRoleKey || "";
}

function clientIp(req) {
  const xf = req?.headers?.["x-forwarded-for"] || req?.headers?.["X-Forwarded-For"];
  if (xf) return String(xf).split(",")[0].trim();
  return req?.ip || req?.socket?.remoteAddress || "";
}

// Keys that must never be persisted from client-supplied metadata.
const SENSITIVE_META_KEYS = new Set([
  "password", "token", "secret", "api_key", "apiKey", "authorization",
  "access_token", "refresh_token", "service_role", "serviceRoleKey",
  "file_content", "fileContent", "content",
]);

function sanitizeMetadata(meta) {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return {};
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_META_KEYS.has(k)) continue;
    // Never allow nested objects that look like file contents.
    if (typeof v === "string" && v.length > 2000) continue;
    out[k] = v;
  }
  return out;
}

export function isAuditConfigured(opts = {}) {
  const url = opts.supabaseUrl !== undefined ? opts.supabaseUrl : supabaseUrl();
  const key = opts.serviceKey !== undefined ? opts.serviceKey : serviceKey();
  return Boolean(url && key);
}

export async function recordAudit(req, event = {}, opts = {}) {
  const principal = req?.principal || {};
  const url = (opts.supabaseUrl !== undefined ? opts.supabaseUrl : supabaseUrl());
  const key = (opts.serviceKey !== undefined ? opts.serviceKey : serviceKey());
  const fetchImpl = opts.fetchImpl || fetch;

  // Mandatory in production: refuse (fail closed) when Supabase is not configured.
  if (!url || !key) {
    if (isProduction()) {
      throw new Error("audit not configured: Supabase settings required in production");
    }
    return false;
  }

  const tenantId = (req?.tenantId !== undefined ? req.tenantId : principal.tenantId) || null;
  const userId = principal.userId || principal.user_id || null;

  // Only backend-derived fields are allowed; client-supplied audit fields are ignored.
  const body = {
    tenant_id: tenantId,
    actor_user_id: userId,
    actor_api_key_id: null,
    role: principal.role || null,
    action: String(event.action || "unknown"),
    resource_type: event.resourceType ? String(event.resourceType) : null,
    resource_id: event.resourceId != null ? String(event.resourceId) : null,
    ip: clientIp(req),
    user_agent: req?.headers?.["user-agent"] || req?.headers?.["User-Agent"] || null,
    result: event.result ? String(event.result) : "success",
    metadata: sanitizeMetadata(event.metadata),
  };

  const res = await fetchImpl(`${url}/rest/v1/audit_logs`, {
    method: "POST",
    headers: {
      "apikey": key,
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json",
      "Prefer": "return=minimal",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try { detail = await res.text(); } catch { detail = ""; }
    throw new Error(`audit write failed: ${res.status} ${detail}`.trim());
  }
  return true;
}

export { isProduction as isAuditProduction };

// Write-ahead audit helper: inserts a 'pending' audit row BEFORE the data change.
// If the pending insert fails (e.g. Supabase down in production), the operation is
// aborted so no data is written without an audit record. After the operation, a
// final success/failure row is attempted; if that fails the pending row remains,
// so an audit record still exists.
export async function withAudit(req, event = {}, fn, opts = {}) {
  // 1. Pending row first (must succeed or abort).
  await recordAudit(req, { ...event, result: "pending", metadata: { ...(event.metadata || {}), phase: "started" } }, opts);
  try {
    const result = await fn();
    // 2. Completion row (best effort).
    try {
      await recordAudit(req, { ...event, result: "success", metadata: { ...(event.metadata || {}), phase: "completed" } }, opts);
    } catch {
      /* pending row remains as the audit record */
    }
    return result;
  } catch (err) {
    try {
      await recordAudit(req, { ...event, result: "failure", metadata: { ...(event.metadata || {}), phase: "failed", error: String(err?.message || err).slice(0, 200) } }, opts);
    } catch {
      /* pending row remains as the audit record */
    }
    throw err;
  }
}
