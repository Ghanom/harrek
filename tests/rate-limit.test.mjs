import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, rateLimitMiddleware } from "../server/rateLimit.mjs";

function makeReqRes(principal, ip = "127.0.0.1") {
  const req = { principal, ip, socket: { remoteAddress: ip }, headers: {} };
  let status = 200;
  let body = null;
  const res = {
    status(c) { status = c; return this; },
    json(b) { body = b; return this; },
  };
  return { req, res, getStatus: () => status, getBody: () => body };
}

async function runMw(mw, req, res) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try { mw(req, res, finish); } catch (e) { finish(); }
    setTimeout(finish, 50);
  });
}

test("rate limit allows under threshold", async () => {
  const store = createMemoryStore();
  const mw = rateLimitMiddleware({ store, max: 3, windowMs: 10000 });
  const p = { tenantId: "t1", userId: "u1" };
  for (let i = 0; i < 3; i++) {
    const { req, res } = makeReqRes(p);
    await runMw(mw, req, res);
  }
});

test("rate limit blocks over threshold with 429", async () => {
  const store = createMemoryStore();
  const mw = rateLimitMiddleware({ store, max: 2, windowMs: 10000 });
  const p = { tenantId: "t1", userId: "u1" };
  for (let i = 0; i < 2; i++) {
    const { req, res } = makeReqRes(p);
    await runMw(mw, req, res);
  }
  const { req, res, getStatus } = makeReqRes(p);
  await runMw(mw, req, res);
  assert.equal(getStatus(), 429);
});

test("two instances share the same store (distributed)", async () => {
  const sharedStore = createMemoryStore();
  const mw1 = rateLimitMiddleware({ store: sharedStore, max: 2, windowMs: 10000 });
  const mw2 = rateLimitMiddleware({ store: sharedStore, max: 2, windowMs: 10000 });
  const p = { tenantId: "t1", userId: "u1" };
  const a = makeReqRes(p); await runMw(mw1, a.req, a.res);
  const b = makeReqRes(p); await runMw(mw2, b.req, b.res);
  const c = makeReqRes(p); await runMw(mw1, c.req, c.res);
  assert.equal(c.getStatus(), 429);
});

test("concurrent requests do not exceed limit", async () => {
  const sharedStore = createMemoryStore();
  const mw = rateLimitMiddleware({ store: sharedStore, max: 5, windowMs: 10000 });
  const p = { tenantId: "t1", userId: "u1" };
  const statuses = await Promise.all(Array.from({ length: 20 }, async () => {
    const { req, res, getStatus } = makeReqRes(p);
    await runMw(mw, req, res);
    return getStatus();
  }));
  const allowed = statuses.filter((s) => s === 200).length;
  assert.ok(allowed <= 5, `allowed ${allowed} > 5`);
});

test("store outage fails closed by default (503)", async () => {
  const brokenStore = { async increment() { throw new Error("down"); } };
  const mw = rateLimitMiddleware({ store: brokenStore, max: 5, windowMs: 10000 });
  const p = { tenantId: "t1", userId: "u1" };
  const { req, res, getStatus } = makeReqRes(p);
  await runMw(mw, req, res);
  assert.equal(getStatus(), 503);
});

test("store outage can fail open when configured", async () => {
  const brokenStore = { async increment() { throw new Error("down"); } };
  const mw = rateLimitMiddleware({ store: brokenStore, max: 5, windowMs: 10000, onStoreError: "fail-open" });
  const p = { tenantId: "t1", userId: "u1" };
  const { req, res, getStatus } = makeReqRes(p);
  await runMw(mw, req, res);
  assert.equal(getStatus(), 200);
});

test("identity comes from principal, not client headers", async () => {
  const store = createMemoryStore();
  const mw = rateLimitMiddleware({ store, max: 1, windowMs: 10000 });
  const p = { tenantId: "t1", userId: "u1" };
  const r1 = makeReqRes(p); r1.req.headers["x-tenant-id"] = "t2";
  await runMw(mw, r1.req, r1.res);
  const r2 = makeReqRes(p); r2.req.headers["x-tenant-id"] = "t999";
  await runMw(mw, r2.req, r2.res);
  assert.equal(r2.getStatus(), 429);
});
