import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { resolvePrincipal, verifyJwt, isAuthDisabled } from "../server/auth.mjs";
import { hasPermission, canEscalateTo } from "../server/rbac.mjs";
import { assertTenantAccess, rejectClientTenantOverride } from "../server/tenant.mjs";

// --- Test state ---
const state = {
  memberships: [],
  permissions: [],
  validTokens: new Set(),
  currentUser: { id: "user-1", email: "u@example.com" },
};

// --- Key pair ---
const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const publicJwk = publicKey.export({ format: "jwk" });
const KID = "test-kid-1";
publicJwk.kid = KID;
publicJwk.alg = "ES256";
publicJwk.use = "sig";

function derToRaw(der) {
  // Parse DER SEQUENCE of two INTEGERs -> raw r||s (32 bytes each).
  let off = 0;
  if (der[off++] !== 0x30) throw new Error("bad der");
  const seqLen = der[off++];
  let pos = off;
  function readInt() {
    if (der[pos++] !== 0x02) throw new Error("bad int");
    const l = der[pos++];
    let b = der.subarray(pos, pos + l);
    pos += l;
    // strip leading zero
    if (b.length > 32) b = b.subarray(b.length - 32);
    const out = Buffer.alloc(32);
    b.copy(out, 32 - b.length);
    return out;
  }
  const r = readInt();
  const s = readInt();
  return Buffer.concat([r, s]);
}

function signToken(payload, opts = {}) {
  const header = { alg: "ES256", typ: "JWT", kid: KID };
  const hB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const pB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const input = `${hB64}.${pB64}`;
  const derSig = crypto.sign("sha256", Buffer.from(input), privateKey);
  const rawSig = derToRaw(derSig);
  const sB64 = rawSig.toString("base64url");
  return `${input}.${sB64}`;
}

function makeReq(headers = {}, body) {
  return { headers, body, query: {} };
}

// --- Mock server ---
let server;
let baseUrl;
const ready = new Promise((resolve) => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/auth/v1/.well-known/jwks.json") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    if (url.pathname === "/auth/v1/user") {
      const auth = req.headers.authorization || "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!state.validTokens.has(token)) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "invalid" }));
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(state.currentUser));
      return;
    }
    if (url.pathname === "/rest/v1/memberships") {
      const uid = url.searchParams.get("user_id")?.replace("eq.", "");
      const rows = state.memberships.filter((m) => !uid || m.user_id === uid);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(rows));
      return;
    }
    if (url.pathname === "/rest/v1/membership_permissions") {
      const mid = url.searchParams.get("membership_id")?.replace("eq.", "");
      const rows = state.permissions
        .filter((p) => !mid || p.membership_id === mid)
        .map((p) => ({ permission: p.permission }));
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(rows));
      return;
    }
    res.statusCode = 404;
    res.end("not found");
  });
  server.listen(0, "127.0.0.1", () => {
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    process.env.SUPABASE_URL = baseUrl;
    process.env.SUPABASE_ANON_KEY = "anon-test";
    process.env.NODE_ENV = "test";
    delete process.env.AUTH_DISABLED;
    resolve();
  });
});

await ready;

function opts() {
  return { fetchImpl: fetch, anonKey: "anon-test" };
}

function futureExp() { return Math.floor(Date.now() / 1000) + 3600; }

test("valid JWT resolves principal (Owner)", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-1", user_id: "user-1", tenant_id: "tenant-A", role: "owner" }];
  state.permissions = [];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}`, "x-tenant-id": "tenant-A" }), opts());
  assert.equal(p.userId, "user-1");
  assert.equal(p.tenantId, "tenant-A");
  assert.equal(p.role, "owner");
  assert.ok(hasPermission(p, "settings.manage"));
});

test("invalid JWT (bad signature) -> 401", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  // tamper signature
  const tampered = token.slice(0, -4) + "AAAA";
  await assert.rejects(() => verifyJwt(tampered, { fetchImpl: fetch }), /bad signature|malformed/);
});

test("expired JWT -> 401", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: Math.floor(Date.now() / 1000) - 10 });
  state.validTokens.add(token);
  await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch }), /expired/);
});

test("unauthenticated (no token) -> 401", async () => {
  await assert.rejects(() => resolvePrincipal(makeReq({}), opts()), /unauthenticated/);
});

test("wrong alg (HS256 without secret) rejected", async () => {
  // craft a token with alg HS256 manually
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT", kid: KID })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() })).toString("base64url");
  const token = `${header}.${payload}.AAAA`;
  await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch, jwtSecret: "" }), /unsupported alg/);
});

test("none alg rejected", async () => {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() })).toString("base64url");
  const token = `${header}.${payload}.`;
  await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch }), /unsupported alg|none alg/);
});

test("Admin with granted permission allowed; without denied", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-2", user_id: "user-1", tenant_id: "tenant-A", role: "admin" }];
  state.permissions = [{ membership_id: "m-2", permission: "brand.manage" }];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}` }), opts());
  assert.equal(p.role, "admin");
  assert.ok(hasPermission(p, "brand.manage"));
  assert.ok(!hasPermission(p, "settings.manage"));
});

test("Member has no org-level permissions", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-3", user_id: "user-1", tenant_id: "tenant-A", role: "member" }];
  state.permissions = [];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}` }), opts());
  assert.equal(p.role, "member");
  assert.ok(!hasPermission(p, "brand.manage"));
  assert.ok(!hasPermission(p, "jobs.manage"));
});

test("Client has no org-level permissions", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-4", user_id: "user-1", tenant_id: "tenant-A", role: "client" }];
  state.permissions = [];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}` }), opts());
  assert.equal(p.role, "client");
  assert.ok(!hasPermission(p, "audit.read"));
});

test("inactive membership (none) -> 401", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [];
  await assert.rejects(() => resolvePrincipal(makeReq({ authorization: `Bearer ${token}` }), opts()), /no active membership/);
});

test("Tenant A cannot access Tenant B resource", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-5", user_id: "user-1", tenant_id: "tenant-A", role: "owner" }];
  state.permissions = [];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}` }), opts());
  assert.equal(p.tenantId, "tenant-A");
  assert.ok(!assertTenantAccess(p, "tenant-B"));
  assert.ok(assertTenantAccess(p, "tenant-A"));
});

test("client cannot override tenant_id via body", async () => {
  const req = makeReq({}, { tenant_id: "tenant-B", tenantId: "tenant-B" });
  let blocked = false;
  const res = { status: (c) => ({ json: () => { blocked = true; } }) };
  rejectClientTenantOverride(req, res, () => {});
  assert.ok(blocked);
});

test("permission escalation attempt blocked", async () => {
  const p = { role: "member", permissions: [] };
  assert.ok(!canEscalateTo(p, "admin"));
  assert.ok(!canEscalateTo(p, "owner"));
  const admin = { role: "admin", permissions: ["members.manage"] };
  assert.ok(canEscalateTo(admin, "admin"));
  assert.ok(!canEscalateTo(admin, "owner"));
});

test("AUTH_DISABLED works only in non-production", async () => {
  process.env.AUTH_DISABLED = "1";
  process.env.NODE_ENV = "test";
  assert.equal(isAuthDisabled(), true);
  process.env.NODE_ENV = "production";
  assert.equal(isAuthDisabled(), false);
  delete process.env.AUTH_DISABLED;
  process.env.NODE_ENV = "test";
});

test.after(() => {
  server.close();
});

// --- Phase 3.2.1 security hardening tests ---

test("JWT with correct issuer is accepted", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  const payload = await verifyJwt(token, { fetchImpl: fetch });
  assert.equal(payload.iss, `${baseUrl}/auth/v1`);
});

test("JWT with missing issuer is rejected", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", exp: futureExp() });
  await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch }), /missing issuer|issuer/);
});

test("JWT with wrong issuer is rejected", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: "https://evil.example/auth/v1", exp: futureExp() });
  await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch }), /bad issuer|issuer/);
});

test("JWT with empty issuer is rejected", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: "", exp: futureExp() });
  await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch }), /missing issuer|issuer/);
});

test("JWT with empty expected issuer config is rejected", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  const prev = process.env.SUPABASE_URL;
  delete process.env.SUPABASE_URL;
  try {
    await assert.rejects(() => verifyJwt(token, { fetchImpl: fetch }), /issuer not configured|issuer/);
  } finally {
    process.env.SUPABASE_URL = prev;
  }
});

test("resource with no tenant_id is denied", () => {
  const p = { tenantId: "tenant-A", role: "owner" };
  assert.equal(assertTenantAccess(p, undefined), false);
  assert.equal(assertTenantAccess(p, null), false);
});

test("resource with empty tenant_id is denied", () => {
  const p = { tenantId: "tenant-A", role: "owner" };
  assert.equal(assertTenantAccess(p, ""), false);
  assert.equal(assertTenantAccess(p, "   "), false);
});

test("resource with mismatched tenant_id is denied", () => {
  const p = { tenantId: "tenant-A", role: "owner" };
  assert.equal(assertTenantAccess(p, "tenant-B"), false);
});

test("resource with matching tenant_id is allowed", () => {
  const p = { tenantId: "tenant-A", role: "owner" };
  assert.equal(assertTenantAccess(p, "tenant-A"), true);
});

test("normal user cannot mint a service identity with X-Tenant-Id", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-6", user_id: "user-1", tenant_id: "tenant-A", role: "owner" }];
  state.permissions = [];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}`, "x-tenant-id": "tenant-A" }), opts());
  assert.equal(p.type, "user");
  assert.notEqual(p.role, "internal");
  assert.equal(p.tenantId, "tenant-A");
});

test("invalid service token with user JWT does not become internal", async () => {
  const token = signToken({ sub: "user-1", aud: "authenticated", iss: `${baseUrl}/auth/v1`, exp: futureExp() });
  state.validTokens.add(token);
  state.memberships = [{ id: "m-7", user_id: "user-1", tenant_id: "tenant-A", role: "member" }];
  state.permissions = [];
  const p = await resolvePrincipal(makeReq({ authorization: `Bearer ${token}`, "x-harrek-service-token": "wrong-secret", "x-tenant-id": "tenant-A" }), opts());
  assert.equal(p.type, "user");
  assert.equal(p.role, "member");
});

test("X-Tenant-Id alone cannot create a principal", async () => {
  await assert.rejects(() => resolvePrincipal(makeReq({ "x-tenant-id": "tenant-B" }), opts()), /unauthenticated/);
});

test("AUTH_DISABLED stays disabled in production", () => {
  process.env.AUTH_DISABLED = "1";
  process.env.NODE_ENV = "production";
  assert.equal(isAuthDisabled(), false);
  delete process.env.AUTH_DISABLED;
  process.env.NODE_ENV = "test";
});
