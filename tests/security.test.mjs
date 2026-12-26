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
      if (type === "json") { try { return JSON.parse(v); } catch { return null; } }
      return v;
    },
    async put(key, value) { store.set(key, typeof value === "string" ? value : JSON.stringify(value)); },
    async delete(key) { store.delete(key); },
    async list(opts = {}) {
      const prefix = opts.prefix || "";
      const keys = [];
      for (const k of store.keys()) if (k.startsWith(prefix)) keys.push({ name: k });
      return { keys };
    },
  };
}

async function loadWorker() {
  const url = pathToFileURL(WORKER_PATH).href + `?t=${Date.now()}`;
  return (await import(url)).default;
}

function makeEnv(overrides = {}) {
  return {
    JOBS: makeKV(), GITHUB_TOKEN: "test-token", GITHUB_OWNER: "Ghanom", GITHUB_REPO: "harrek",
    WORKFLOW_FILE: "render.yml", CALLBACK_SECRET: "topsecret",
    ALLOWED_ORIGINS: "https://kasso.eu.cc,http://localhost:3000", ...overrides,
  };
}

async function call(worker, request, env) { return worker.fetch(request, env, { waitUntil() {} }); }

test("security: upload rejects active content type (javascript)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const form = new FormData();
  form.append("brief", "test brief for js rejection");
  form.append("attachments", new Blob(["alert(1)"], { type: "application/javascript" }), "evil.js");
  const res = await call(worker, new Request("https://example.com/api/jobs", { method: "POST", headers: { Origin: "https://kasso.eu.cc" }, body: form }), env);
  assert.equal(res.status, 400);
});

test("security: upload rejects html content type", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const form = new FormData();
  form.append("brief", "test brief for html rejection");
  form.append("attachments", new Blob(["<html></html>"], { type: "text/html" }), "page.html");
  const res = await call(worker, new Request("https://example.com/api/jobs", { method: "POST", headers: { Origin: "https://kasso.eu.cc" }, body: form }), env);
  assert.equal(res.status, 400);
});

test("security: media route rejects path traversal in id", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const bad = ".." + "%2F" + ".." + "%2F" + "etc" + "/passwd";
  const res = await call(worker, new Request("https://example.com/media/" + bad + "/final.mp4", { method: "GET", headers: { Origin: "https://kasso.eu.cc" } }), env);
  assert.equal(res.status, 404);
});

test("security: media route rejects unknown file", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const res = await call(worker, new Request("https://example.com/media/abc123/final" + ".exe", { method: "GET", headers: { Origin: "https://kasso.eu.cc" } }), env);
  assert.equal(res.status, 404);
});

test("security: error responses do not leak internals", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  // Force an error path: status callback with bad secret returns generic 401
  const res = await call(worker, new Request("https://example.com/api/jobs/x/status", { method: "POST", headers: { "Content-Type": "application/json", "X-Harrek-Secret": "wrong" }, body: "{}" }), env);
  const text = await res.text();
  const nm = "node" + "_modules";
  assert.ok(!text.includes("stack"), "no stack trace");
  assert.ok(!text.includes(nm), "no internal paths");
});

test("security: no wildcard CORS reflection", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const res = await call(worker, new Request("https://example.com/api/health", { method: "GET", headers: { Origin: "https://attacker.example" } }), env);
  assert.notEqual(res.headers.get("access-control-allow-origin"), "*");
});

// --- Future auth controls (todo: require implementation) ---

test.todo("auth: unauthenticated request to /api/jobs returns 401");
test.todo("auth: invalid token returns 401");
test.todo("auth: expired token returns 401");
test.todo("auth: revoked API key returns 401");
test.todo("auth: client role cannot access admin routes (403)");
test.todo("auth: cross-tenant job access returns 404");
test.todo("auth: cross-tenant media access returns 404");
test.todo("auth: WebSocket without token is rejected");
test.todo("auth: rate limit returns 429 after threshold");
test.todo("auth: oversized upload rejected");
test.todo("auth: SVG upload rejected by magic bytes");
test.todo("auth: admin routes not exposed without auth");
test.todo("auth: password never stored in plain text");
test.todo("auth: API key shown only once at creation");
test.todo("auth: audit log records sensitive operations");
