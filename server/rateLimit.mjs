// Rate limiter for Harrek.
//
// Supports a shared store so that multiple Node instances enforce one limit.
// Default store: Supabase (existing infra) when configured, otherwise an
// in-process memory store (single instance / dev / tests).
import { getConfig } from "./env.mjs";

const WINDOW_MS = 60 * 1000;

function cfg() { return getConfig(); }

function isProduction() {
  return String(process.env.NODE_ENV || "").toLowerCase() === "production";
}

// ---------- Stores ----------

export function createMemoryStore() {
  const buckets = new Map();
  return {
    async increment(key, windowMs) {
      const ms = windowMs || WINDOW_MS;
      const now = Date.now();
      let b = buckets.get(key);
      if (!b || now - b.start > ms) {
        b = { start: now, count: 0 };
        buckets.set(key, b);
      }
      b.count += 1;
      return { count: b.count, resetAt: b.start + ms };
    },
  };
}

export function createSupabaseStore(opts = {}) {
  const url = (opts.supabaseUrl !== undefined ? opts.supabaseUrl : cfg().supabaseUrl);
  const key = (opts.serviceKey !== undefined ? opts.serviceKey : cfg().supabaseServiceRoleKey);
  const fetchImpl = opts.fetchImpl || fetch;
  if (!url || !key) throw new Error("Supabase not configured for rate limit store");
  return {
    async increment(keyName, windowMs) {
      const ms = windowMs || WINDOW_MS;
      const res = await fetchImpl(`${url}/rest/v1/rpc/rate_limit_increment`, {
        method: "POST",
        headers: {
          "apikey": key,
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_key: keyName, p_window_ms: ms }),
      });
      if (!res.ok) {
        let detail = "";
        try { detail = await res.text(); } catch { detail = ""; }
        throw new Error(`rate limit store error: ${res.status} ${detail}`.trim());
      }
      const data = await res.json();
      const row = Array.isArray(data) ? data[0] : data;
      const count = Number(row?.count ?? row?.out_count ?? 0);
      const resetRaw = row?.reset_at ?? row?.out_reset_at;
      const resetAt = resetRaw ? new Date(resetRaw).getTime() : Date.now() + ms;
      return { count, resetAt };
    },
  };
}

// Shared default memory store for single-process use.
let defaultMemoryStore = null;
function getDefaultStore() {
  const url = cfg().supabaseUrl;
  const key = cfg().supabaseServiceRoleKey;
  if (url && key) {
    try { return createSupabaseStore(); } catch { /* fall through */ }
  }
  if (!defaultMemoryStore) defaultMemoryStore = createMemoryStore();
  return defaultMemoryStore;
}

// ---------- Middleware ----------

export function rateLimitMiddleware(opts = {}) {
  const max = Number(opts.max || process.env.RATE_LIMIT_MAX || 1000);
  const windowMs = Number(opts.windowMs || WINDOW_MS);
  const store = opts.store || getDefaultStore();
  const onStoreError = opts.onStoreError || "fail-closed"; // 'fail-closed' | 'fail-open'

  return (req, res, next) => {
    const p = req.principal || {};
    // Never trust client-sent identity: derive from verified principal only.
    const ip = req.ip || req.socket?.remoteAddress || "";
    // x-forwarded-for is only trusted if behind a proxy; keep first hop but do not
    // trust arbitrary client headers for identity. Use req.ip (Express) primarily.
    const xf = req?.headers?.["x-forwarded-for"] || req?.headers?.["X-Forwarded-For"];
    const forwardedIp = xf ? String(xf).split(",")[0].trim() : "";
    const effectiveIp = ip || forwardedIp;
    const key = `${p.tenantId || ""}:${p.userId || ""}:${effectiveIp}`;

    (async () => {
      let result;
      try {
        result = await store.increment(key, windowMs);
      } catch (err) {
        if (onStoreError === "fail-open") {
          return next();
        }
        res.status(503).json({ error: "rate limit store unavailable" });
        return;
      }
      if (result.count > max) {
        res.status(429).json({ error: "rate limit exceeded" });
        return;
      }
      next();
    })().catch(() => {
      if (onStoreError === "fail-open") return next();
      res.status(503).json({ error: "rate limit store unavailable" });
    });
  };
}

export { WINDOW_MS };
