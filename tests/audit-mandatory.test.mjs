import { test } from "node:test";
import assert from "node:assert/strict";
import { recordAudit, isAuditConfigured } from "../server/audit.mjs";

test("audit configured check reflects settings", () => {
  assert.equal(isAuditConfigured({ supabaseUrl: "http://x", serviceKey: "k" }), true);
  assert.equal(isAuditConfigured({ supabaseUrl: "", serviceKey: "k" }), false);
});

test("missing Supabase in production blocks sensitive operation (throws)", async () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  await assert.rejects(() => recordAudit(req, { action: "job.deleted", resourceType: "job", resourceId: "1" }, { supabaseUrl: "", serviceKey: "" }), /audit not configured/);
  process.env.NODE_ENV = prev || "test";
});

test("non-production without Supabase is allowed (test-only local mode)", async () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  const r = await recordAudit(req, { action: "x" }, { supabaseUrl: "", serviceKey: "" });
  assert.equal(r, false);
  process.env.NODE_ENV = prev || "test";
});

test("audit INSERT failure blocks the operation (throws)", async () => {
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  const failingFetch = async () => ({ ok: false, status: 500, text: async () => "boom" });
  await assert.rejects(() => recordAudit(req, { action: "job.deleted" }, { fetchImpl: failingFetch, supabaseUrl: "http://example.test", serviceKey: "k" }), /audit write failed/);
});

test("actor_id and tenant_id are derived, not forged by client", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 201, text: async () => "" }; };
  const req = { principal: { userId: "real-user", role: "owner", tenantId: "real-tenant" }, tenantId: "real-tenant", headers: {} };
  await recordAudit(req, { action: "x", metadata: { actor_user_id: "forged", tenant_id: "forged-tenant", password: "secret123" } }, { fetchImpl, supabaseUrl: "http://example.test", serviceKey: "k" });
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.actor_user_id, "real-user");
  assert.equal(body.tenant_id, "real-tenant");
  // sensitive key stripped
  assert.equal(body.metadata.password, undefined);
  assert.equal(body.metadata.actor_user_id, "forged"); // metadata echoed but not used as identity (top-level safe)
  // top-level not overridden by metadata
  assert.equal(body.actor_user_id, "real-user");
});

test("secrets are not logged (metadata sanitized)", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 201, text: async () => "" }; };
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  await recordAudit(req, { action: "x", metadata: { token: "supersecret", api_key: "key123", safe: "ok" } }, { fetchImpl, supabaseUrl: "http://example.test", serviceKey: "k" });
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.metadata.token, undefined);
  assert.equal(body.metadata.api_key, undefined);
  assert.equal(body.metadata.safe, "ok");
});
