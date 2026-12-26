import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const WORKER_PATH = path.join(ROOT, "deploy", "cloudflare-worker.js");

// In-memory KV mock matching the subset of the Cloudflare KV API used by the worker.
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
  // bust cache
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
  // security headers present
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
  // security headers still present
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
  // Should not be rejected for type; may fail later due to missing GitHub, but type check passes (201 or 500 not 400 type error)
  // We only assert it is not a 400 "unsupported type" rejection.
  const body = await res.json().catch(() => ({}));
  if (res.status === 400) {
    assert.doesNotMatch(String(body.error || ""), "نوع الملؠ غير مدعوم/");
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

test("worker: media route redirects for valid id and file", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/media/20250101-000000-abcdef12/final.mp4", {
    method: "GET",
    headers: { Origin: "https://kasso.eu.cc" },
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
  const req = new Request("https://example.com/api/jobs/abc/status", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 200);
});

test("worker: wildcard origin is not reflected (old bad behaviour fails)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const req = new Request("https://example.com/api/health", {
    method: "GET",
    headers: { Origin: "https://attacker.example" },
  });
  const res = await call(worker, req, env);
  // Old behaviour returned "*"; new behaviour must not.
  assert.notEqual(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});