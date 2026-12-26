// Authentication for Harrek Node backend.
// Validates Supabase-issued JWTs (ES256 via JWKS), verifies the user via Supabase Auth,
// resolves tenant + role from memberships, and supports an internal service identity.
import crypto from "node:crypto";
import { getConfig } from "./env.mjs";

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
let jwksCache = { url: "", keys: [], fetchedAt: 0 };

function cfg() { return getConfig(); }

function isProduction() {
  return String(process.env.NODE_ENV || "").toLowerCase() === "production";
}

export function isAuthDisabled() {
  if (isProduction()) return false;
  if (String(process.env.AUTH_DISABLED || "").trim() === "1") return true;
  // Dev convenience: when Supabase is not configured in a non-production env,
  // run with a default principal so local dev and CI keep working.
  if (!cfg().supabaseUrl) return true;
  return false;
}

function base64UrlDecode(s) {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function supabaseUrl() {
  return cfg().supabaseUrl;
}

function jwksUrl() {
  const u = supabaseUrl();
  if (!u) return "";
  return `${u}/auth/v1/.well-known/jwks.json`;
}

async function fetchJwks(fetchImpl) {
  const url = jwksUrl();
  if (!url) throw new Error("SUPABASE_URL not configured");
  const now = Date.now();
  if (jwksCache.url === url && jwksCache.keys.length && now - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS) {
    return jwksCache.keys;
  }
  const f = fetchImpl || fetch;
  const res = await f(url);
  if (!res.ok) throw new Error(`jwks fetch failed: ${res.status}`);
  const data = await res.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  jwksCache = { url, keys, fetchedAt: now };
  return keys;
}

function rawSigToDer(raw) {
  // raw: Buffer of length 2*len (r||s). Convert to DER SEQUENCE.
  const len = raw.length / 2;
  const r = raw.subarray(0, len);
  const s = raw.subarray(len);
  function intToDer(buf) {
    let i = 0;
    while (i < buf.length - 1 && buf[i] === 0) i++;
    let b = buf.subarray(i);
    if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0x00]), b]);
    return Buffer.concat([Buffer.from([0x02, b.length]), b]);
  }
  const rDer = intToDer(r);
  const sDer = intToDer(s);
  const seq = Buffer.concat([rDer, sDer]);
  return Buffer.concat([Buffer.from([0x30, seq.length]), seq]);
}

export async function verifyJwt(token, opts = {}) {
  const fetchImpl = opts.fetchImpl;
  if (!token || typeof token !== "string") throw new Error("missing token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed jwt");
  const [hB64, pB64, sB64] = parts;
  let header, payload;
  try {
    header = JSON.parse(base64UrlDecode(hB64).toString("utf8"));
    payload = JSON.parse(base64UrlDecode(pB64).toString("utf8"));
  } catch {
    throw new Error("invalid jwt encoding");
  }
  if (!header || !header.alg) throw new Error("missing alg");
  // The expected issuer must be configured; never accept an empty issuer/issuer config.
  if (!supabaseUrl()) throw new Error("issuer not configured");
  // Reject 'none' and any unexpected algorithm.
  const alg = header.alg;
  const supported = ["ES256"];
  const jwtSecret = (opts.jwtSecret !== undefined ? opts.jwtSecret : cfg().supabaseJwtSecret);
  if (jwtSecret) supported.push("HS256");
  if (!supported.includes(alg)) throw new Error("unsupported alg");
  if (alg === "none") throw new Error("none alg rejected");

  const signingInput = `${hB64}.${pB64}`;
  const sigBuf = base64UrlDecode(sB64);

  if (alg === "ES256") {
    const keys = await fetchJwks(fetchImpl);
    const key = keys.find((k) => k.kid === header.kid) || keys.find((k) => k.alg === "ES256" || !k.alg);
    if (!key) throw new Error("no matching jwk");
    const pub = crypto.createPublicKey({ key, format: "jwk" });
    const derSig = rawSigToDer(sigBuf);
    const ok = crypto.createVerify("SHA256").update(signingInput).verify(pub, derSig);
    if (!ok) throw new Error("bad signature");
  } else if (alg === "HS256") {
    const hmac = crypto.createHmac("sha256", jwtSecret).update(signingInput).digest();
    if (hmac.length !== sigBuf.length) throw new Error("bad signature");
    if (!crypto.timingSafeEqual(hmac, sigBuf)) throw new Error("bad signature");
  }

  // Claims validation.
  const now = Math.floor((opts.now || Date.now()) / 1000);
  const expectedUrl = supabaseUrl();
  if (!expectedUrl) throw new Error("issuer not configured");
  const issExpected = `${expectedUrl}/auth/v1`;
  if (!payload.iss) throw new Error("missing issuer");
  if (payload.iss !== issExpected) throw new Error("bad issuer");
  const aud = payload.aud;
  const audOk = aud === "authenticated" || (Array.isArray(aud) && aud.includes("authenticated"));
  if (!audOk) throw new Error("bad audience");
  if (typeof payload.exp !== "number" || payload.exp <= now) throw new Error("token expired");
  if (payload.nbf && payload.nbf > now) throw new Error("token not yet valid");
  if (!payload.sub) throw new Error("missing sub");

  return payload;
}

export async function getUser(accessToken, opts = {}) {
  const fetchImpl = opts.fetchImpl;
  const url = supabaseUrl();
  const anon = (opts.anonKey !== undefined ? opts.anonKey : cfg().supabaseAnonKey);
  if (!url) throw new Error("SUPABASE_URL not configured");
  const f = fetchImpl || fetch;
  const res = await f(`${url}/auth/v1/user`, {
    headers: {
      "apikey": anon,
      "Authorization": `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) throw new Error(`getUser failed: ${res.status}`);
  const user = await res.json();
  if (!user || !user.id) throw new Error("invalid user");
  return user;
}

// Resolve memberships for a user via PostgREST (user token respects RLS).
async function fetchMemberships(userId, accessToken, opts = {}) {
  const fetchImpl = opts.fetchImpl;
  const url = supabaseUrl();
  const anon = (opts.anonKey !== undefined ? opts.anonKey : cfg().supabaseAnonKey);
  const f = fetchImpl || fetch;
  const res = await f(`${url}/rest/v1/memberships?user_id=eq.${encodeURIComponent(userId)}&select=id,tenant_id,role`, {
    headers: {
      "apikey": anon,
      "Authorization": `Bearer ${accessToken}`,
      "Accept": "application/json",
    },
  });
  if (!res.ok) throw new Error(`memberships fetch failed: ${res.status}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function fetchPermissions(membershipId, accessToken, opts = {}) {
  const fetchImpl = opts.fetchImpl;
  const url = supabaseUrl();
  const anon = (opts.anonKey !== undefined ? opts.anonKey : cfg().supabaseAnonKey);
  const f = fetchImpl || fetch;
  const res = await f(`${url}/rest/v1/membership_permissions?membership_id=eq.${encodeURIComponent(membershipId)}&select=permission`, {
    headers: {
      "apikey": anon,
      "Authorization": `Bearer ${accessToken}`,
      "Accept": "application/json",
    },
  });
  if (!res.ok) return [];
  const rows = await res.json();
  return Array.isArray(rows) ? rows.map((r) => r.permission) : [];
}

function safeSecretEqual(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") return false;
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function resolvePrincipal(req, opts = {}) {
  const fetchImpl = opts.fetchImpl;
  // Internal service identity.
  const serviceHeader = req?.headers?.["x-harrek-service-token"] || req?.headers?.["X-Harrek-Service-Token"];
  const secretHeader = req?.headers?.["x-harrek-secret"] || req?.headers?.["X-Harrek-Secret"];
  const serviceToken = opts.serviceToken !== undefined ? opts.serviceToken : cfg().serviceToken;
  const callbackSecret = opts.callbackSecret !== undefined ? opts.callbackSecret : (process.env.CALLBACK_SECRET || "");
  if (safeSecretEqual(serviceHeader == null ? "" : String(serviceHeader).trim(), serviceToken)) {
    const tenantId = req?.headers?.["x-tenant-id"] || req?.headers?.["X-Tenant-Id"];
    return { type: "service", userId: null, tenantId: tenantId ? String(tenantId).trim() : null, role: "internal", permissions: [] };
  }
  if (safeSecretEqual(secretHeader == null ? "" : String(secretHeader).trim(), callbackSecret)) {
    const tenantId = req?.headers?.["x-tenant-id"] || req?.headers?.["X-Tenant-Id"];
    return { type: "service", userId: null, tenantId: tenantId ? String(tenantId).trim() : null, role: "internal", permissions: [] };
  }

  if (isAuthDisabled()) {
    return { type: "dev", userId: "00000000-0000-0000-0000-000000000000", tenantId: "00000000-0000-0000-0000-000000000000", role: "owner", permissions: [] };
  }

  // Extract bearer token.
  const authz = req?.headers?.authorization || req?.headers?.Authorization || "";
  let token = "";
  if (typeof authz === "string" && authz.toLowerCase().startsWith("bearer ")) token = authz.slice(7).trim();
  if (!token) {
    const cookie = req?.headers?.cookie || "";
    const m = String(cookie).match(/(?:^|;\s*)harrek_session=([^;]+)/);
    if (m) token = decodeURIComponent(m[1]);
  }
  if (!token) throw new Error("unauthenticated");

  const payload = await verifyJwt(token, opts);
  const userId = payload.sub;
  const user = await getUser(token, opts);

  const memberships = await fetchMemberships(userId, token, opts);
  if (!memberships.length) throw new Error("no active membership");

  // Select tenant: if client supplies X-Tenant-Id, it must match one of the user's memberships.
  const requestedTenant = req?.headers?.["x-tenant-id"] || req?.headers?.["X-Tenant-Id"];
  let membership = memberships[0];
  if (requestedTenant) {
    const m = memberships.find((mm) => mm.tenant_id === String(requestedTenant).trim());
    if (!m) throw new Error("tenant not allowed");
    membership = m;
  } else if (memberships.length > 1) {
    // Default to first; callers should pass X-Tenant-Id for multi-tenant users.
    membership = memberships[0];
  }

  const role = membership.role;
  // A user JWT can never become an internal service principal, and only known roles are allowed.
  if (role === "internal" || !["owner", "admin", "member", "client"].includes(role)) {
    throw new Error("invalid role");
  }
  let permissions = [];
  if (role === "admin") {
    permissions = await fetchPermissions(membership.id, token, opts);
  } else if (role === "owner") {
    permissions = ["*"];
  }

  return {
    type: "user",
    userId,
    email: user.email,
    tenantId: membership.tenant_id,
    membershipId: membership.id,
    role,
    permissions,
  };
}

export function authenticate(opts = {}) {
  return async (req, res, next) => {
    try {
      const principal = await resolvePrincipal(req, opts);
      req.principal = principal;
      req.tenantId = principal.tenantId;
      next();
    } catch (err) {
      res.status(401).json({ error: "unauthorized" });
    }
  };
}

export function createServicePrincipal(tenantId) {
  return { type: "service", userId: null, tenantId: tenantId || null, role: "internal", permissions: [] };
}
