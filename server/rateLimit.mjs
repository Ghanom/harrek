// Simple in-memory rate limiter. Keys include tenant_id, user_id and IP.
const buckets = new Map();
const WINDOW_MS = 60 * 1000;

export function rateLimitMiddleware(opts = {}) {
  const max = Number(opts.max || process.env.RATE_LIMIT_MAX || 1000);
  return (req, res, next) => {
    const p = req.principal || {};
    const ip = req.ip || req.socket?.remoteAddress || "";
    const key = `${p.tenantId || ""}:${p.userId || ""}:${ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || now - bucket.start > WINDOW_MS) {
      bucket = { start: now, count: 0 };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > max) {
      res.status(429).json({ error: "rate limit exceeded" });
      return;
    }
    next();
  };
}