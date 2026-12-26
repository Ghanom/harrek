import { test } from "node:test";
import assert from "node:assert/strict";
import { withAudit } from "../server/audit.mjs";

test("withAudit aborts before data change when pending INSERT fails", async () => {
  let fnCalled = false;
  const failingFetch = async () => ({ ok: false, status: 500, text: async () => "boom" });
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  await assert.rejects(() => withAudit(req, { action: "job.created", resourceType: "job", resourceId: "1" }, async () => { fnCalled = true; return "done"; }, { fetchImpl: failingFetch, supabaseUrl: "http://example.test", serviceKey: "k" }), /audit write failed/);
  assert.equal(fnCalled, false, "data function must not run when pending audit fails");
});

test("withAudit runs fn and records success when pending succeeds", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 201, text: async () => "" }; };
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  const r = await withAudit(req, { action: "job.created", resourceType: "job", resourceId: "1" }, async () => "ok", { fetchImpl, supabaseUrl: "http://example.test", serviceKey: "k" });
  assert.equal(r, "ok");
  assert.ok(calls.length >= 2, "pending + completion rows");
  assert.equal(calls[0].result, "pending");
  assert.ok(calls.some((c) => c.result === "success"));
});

test("withAudit propagates fn error and records failure", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 201, text: async () => "" }; };
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  await assert.rejects(() => withAudit(req, { action: "job.created", resourceType: "job", resourceId: "1" }, async () => { throw new Error("boom"); }, { fetchImpl, supabaseUrl: "http://example.test", serviceKey: "k" }), /boom/);
  assert.ok(calls.some((c) => c.result === "failure"));
});

test("withAudit leaves pending row when completion INSERT fails (no silent success)", async () => {
  let n = 0;
  const fetchImpl = async (url, init) => {
    n++;
    if (n === 1) return { ok: true, status: 201, text: async () => "" }; // pending succeeds
    return { ok: false, status: 500, text: async () => "boom" }; // completion fails
  };
  const req = { principal: { userId: "u", role: "owner", tenantId: "t" }, tenantId: "t", headers: {} };
  const r = await withAudit(req, { action: "job.created", resourceType: "job", resourceId: "1" }, async () => "ok", { fetchImpl, supabaseUrl: "http://example.test", serviceKey: "k" });
  assert.equal(r, "ok");
  // pending row exists from first call
  assert.equal(n, 2);
});
