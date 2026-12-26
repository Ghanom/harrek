// Backend audit logging for Harrek.
// Writes to the Supabase audit_logs table using the service role key.
// Audit data is derived from the verified principal and backend decision only.
import { getConfig } from "./env.mjs";

function cfg() { return getConfig(); }

function supabaseUrl() { return cfg().supabaseUrl; }

function serviceKey() {
  return cfg().supabaseServiceRoleKey || "";
}

function clientIp(req) {
  const xf = req?.headers?.["x-forwarded-for"] || req?.headers?.["X-Forwarded-For"];
  if (xf) return String(xf).split(",")[0].trim();
  return req?.ip || req?.socket?.remoteAddress || "";
}

export async function recordAudit(req, event = {}, opts = {}) {
  const principal = req?.principal || {};
  const url = (opts.supabaseUrl !== undefined ? opts.supabaseUrl : supabaseUrl());
  const key = (opts.serviceKey !== undefined ? opts.serviceKey : serviceKey());
  const fetchImpl = opts.fetchImpl || fetch;
  if (!url || !key) return false;

  const tenantId = (req?.tenantId !== undefined ? req.tenantId : principal.tenantId) || null;
  const userId = principal.userId || principal.user_id || null;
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
    metadata: (event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)) ? event.metadata : {},
  };

  // Never allow client-supplied audit fields to override derived values.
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