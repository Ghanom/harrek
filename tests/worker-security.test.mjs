import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const WORKER_PATH = path.join(ROOT, "deploy", "cloudflare-worker.js");

function makeKV() {
  const store = new Map();
  return {
    async get(key, type) {
      const v = store.get(key);
      if (v === undefined) return null;
      if (type === "json") {
        try { return JSON.parse(v); } catch { return null; }
      }
      return v;
    },
    async put(key, value) {
      store.set(key, typeof value === "string" ? value : JSON.stringify(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list(opts = {}) {
      const prefix = opts.prefix || "";
      const keys = [];
      for (const k of store.keys()) {
        if (k.startsWith(prefix)) keys.push({ name: k });
      }
      return { keys };
    },
  };
}

async function loadWorker() {
  const url = pathToFileURL(WORKER_PATH).href + `?t=${Date.now()}`;
  const mod = await import(url);
  return mod.default;
}

function makeEnv(overrides = {}) {
  return {
    JOBS: makeKV(),
    GITHUB_TOKEN: "test-token",
    GITHUB_OWNER: "Ghanom",
    GITHUB_REPO: "harrek",
    WORKFLOW_FILE: "render.yml",
    CALLBACK_SECRET: "topsecret",
    ALLOWED_ORIGINS: "https://kasso.eu.cc,http://localhost:3000",
    ...overrides,
  };
}

async function call(worker, request, env) {
  return worker.fetch(request, env, { waitUntil() {} });
}

test("worker: CORS preflight from allowed origin returns 204 with allow-origin", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/health", {
    method: "OPTIONS",
    headers: { Origin: "https://kasso.eu.cc" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "https://kasso.eu.cc");
  assert.ok(res.headers.get("access-control-allow-methods"));
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
});

test("worker: CORS preflight from disallowed origin has no allow-origin header", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/health", {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("worker: simple response includes security headers and echoed origin", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/health", {
    method: "GET",
    headers: { Origin: "http://localhost:3000" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:3000");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.ok(res.headers.get("content-security-policy"));
  assert.ok(res.headers.get("content-security-policy").includes("frame-ancestors 'none'"));
});

test("worker: disallowed origin gets no CORS header but still security headers", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/health", {
    method: "GET",
    headers: { Origin: "https://evil.example" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("worker: upload rejects SVG by type", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const form = new FormData();
  form.append("brief", "test brief for svg rejection");
  form.append("attachments", new Blob(["<svg></svg>"], { type: "image/svg+xml" }), "evil.svg");
  const req = new Request("https://example.com/api/jobs", {
    method: "POST",
    headers: { Origin: "https://kasso.eu.cc" },
    body: form,
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(String(body.error), /نوع الملف غير مدعوم/);
});

test("worker: upload rejects SVG by extension even with image/png type", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const form = new FormData();
  form.append("brief", "test brief for svg ext rejection");
  form.append("attachments", new Blob(["<svg></svg>"], { type: "image/png" }), "evil.svg");
  const req = new Request("https://example.com/api/jobs", {
    method: "POST",
    headers: { Origin: "https://kasso.eu.cc" },
    body: form,
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 400);
});

test("worker: upload accepts a safe png", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const form = new FormData();
  form.append("brief", "test brief for safe png upload");
  form.append("attachments", new Blob(["pngbytes"], { type: "image/png" }), "ok.png");
  const req = new Request("https://example.com/api/jobs", {
    method: "POST",
    headers: { Origin: "https://kasso.eu.cc" },
    body: form,
  });
  const res = await call(worker, req, env);
  const body = await res.json().catch(() => ({}));
  if (res.status === 400) {
    assert.doesNotMatch(String(body.error || ""), /نوع الملف غير مدعوم/);
  }
});

test("worker: media route rejects invalid id (path traversal)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/media/a%2Fb/final.mp4", {
    method: "GET",
    headers: { Origin: "https://kasso.eu.cc" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

test("worker: media route rejects disallowed file", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/media/20250101-000000-abcdef12/evil.exe", {
    method: "GET",
    headers: { Origin: "https://kasso.eu.cc" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function seedJob(env, id, ownerToken) {
  const job = { id, ownerHash: await sha256Hex(ownerToken), status: "done", outputs: { video: "final.mp4" } };
  await env.JOBS.put(`job:${id}`, JSON.stringify(job));
}

test("worker: media route redirects for valid id and file (owner)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = "owner-token-abc";
  await seedJob(env, "20250101-000000-abcdef12", token);
  const req = new Request("https://example.com/media/20250101-000000-abcdef12/final.mp4", {
    method: "GET",
    headers: { Origin: "https://kasso.eu.cc", "X-Harrek-Owner": token },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 302);
  assert.ok(res.headers.get("location").includes("final.mp4"));
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("worker: status callback rejects wrong secret (constant-time path)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/jobs/abc/status", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "wrong" },
    body: JSON.stringify({ status: "done" }),
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 401);
});

test("worker: status callback accepts correct secret", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  await env.JOBS.put("job:abc", JSON.stringify({ id: "abc", status: "running" }));
  const req = new Request("https://example.com/api/jobs/abc/status", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 200);
});

test("worker: status callback rejects unknown job", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/jobs/does-not-exist/status", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

test("worker: wildcard origin is not reflected (old bad behaviour fails)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/health", {
    method: "GET",
    headers: { Origin: "https://attacker.example" },
  });
  const res = await call(worker, req, env);
  assert.notEqual(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});


// ---------- Phase 3.18.4 media authorization tests ----------

test("media-auth: owner can access their own media (header)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = "owner-1";
  await seedJob(env, "20250101-000000-owner1", token);
  const req = new Request("https://example.com/media/20250101-000000-owner1/poster.jpg", {
    method: "GET", headers: { "X-Harrek-Owner": token },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 302);
  assert.ok(res.headers.get("location").includes("poster.jpg"));
});

test("media-auth: query token is no longer accepted", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = "owner-q";
  await seedJob(env, "20250101-000000-ownerq", token);
  const req = new Request("https://example.com/media/20250101-000000-ownerq/final.mp4?owner=" + encodeURIComponent(token), {
    method: "GET",
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

test("media-auth: owner can access their own media (header only)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = "owner-h";
  await seedJob(env, "20250101-000000-ownerh", token);
  const req = new Request("https://example.com/media/20250101-000000-ownerh/final.mp4", {
    method: "GET", headers: { "X-Harrek-Owner": token },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 302);
});

test("media-auth: different owner cannot access media", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  await seedJob(env, "20250101-000000-owner2", "owner-A");
  const req = new Request("https://example.com/media/20250101-000000-owner2/final.mp4", {
    method: "GET", headers: { "X-Harrek-Owner": "owner-B" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
  const text = await res.text();
  assert.ok(!text.includes("ownerHash"), "no ownerHash leak");
  assert.ok(!text.includes("owner-A"), "no owner token leak");
});

test("media-auth: missing token is rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  await seedJob(env, "20250101-000000-owner3", "owner-A");
  const req = new Request("https://example.com/media/20250101-000000-owner3/final.mp4", { method: "GET" });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

test("media-auth: invalid token is rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  await seedJob(env, "20250101-000000-owner4", "owner-A");
  const req = new Request("https://example.com/media/20250101-000000-owner4/final.mp4", {
    method: "GET", headers: { "X-Harrek-Owner": "not-the-token" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

test("media-auth: unknown job is rejected safely", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/media/20250101-000000-nope/final.mp4", {
    method: "GET", headers: { "X-Harrek-Owner": "any" },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});

test("media-auth: invalid file name and path traversal rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = "owner-t";
  await seedJob(env, "20250101-000000-ownert", token);
  const cases = [
    "https://example.com/media/20250101-000000-ownert/evil.exe",
    "https://example.com/media/a%2Fb/final.mp4",
    "https://example.com/media/20250101-000000-ownert/../secret.txt",
  ];
  for (const u of cases) {
    const req = new Request(u, { method: "GET", headers: { "X-Harrek-Owner": token } });
    const res = await call(worker, req, env);
    assert.equal(res.status, 404, u);
  }
});

test("media-auth: no ownership info leaks (unknown vs forbidden identical)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  await seedJob(env, "20250101-000000-leak", "owner-A");
  const r1 = await call(worker, new Request("https://example.com/media/20250101-000000-leak/final.mp4", { method: "GET", headers: { "X-Harrek-Owner": "wrong" } }), env);
  const r2 = await call(worker, new Request("https://example.com/media/20250101-000000-doesnotexist/final.mp4", { method: "GET", headers: { "X-Harrek-Owner": "wrong" } }), env);
  assert.equal(r1.status, 404);
  assert.equal(r2.status, 404);
  const t1 = await r1.text();
  const t2 = await r2.text();
  assert.equal(t1, t2, "responses should be indistinguishable");
});

test("worker: media route returns 404 for non-done job", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = "owner-status";
  await seedJob(env, "20250101-000000-status1", token);
  // mutate seeded job to running
  const raw = await env.JOBS.get("job:20250101-000000-status1");
  const job = JSON.parse(raw);
  job.status = "running";
  await env.JOBS.put("job:20250101-000000-status1", JSON.stringify(job));
  const req = new Request("https://example.com/media/20250101-000000-status1/final.mp4", {
    method: "GET", headers: { "X-Harrek-Owner": token },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 404);
});
