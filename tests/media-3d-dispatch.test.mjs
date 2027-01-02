import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import crypto from "node:crypto";

const ROOT = process.cwd();
const WORKER_PATH = path.join(ROOT, "deploy", "cloudflare-worker.js");
const RUN_JOB_PATH = path.join(ROOT, "scripts", "run-job.mjs");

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
    WORKFLOW_FILE_3D: "render3d.yml",
    CALLBACK_SECRET: "topsecret",
    ALLOWED_ORIGINS: "https://kasso.eu.cc,http://localhost:3000",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_MEDIA_SERVICE_KEY: "service-secret-key",
    ...overrides,
  };
}

async function call(worker, request, env) {
  return worker.fetch(request, env, { waitUntil() {} });
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function captureDispatch(env, body) {
  let captured = null;
  let capturedUrl = null;
  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (String(url).includes("/actions/workflows/") && String(url).includes("/dispatches")) {
      capturedUrl = String(url);
      captured = init && init.body ? JSON.parse(init.body) : null;
      return new Response(null, { status: 204 });
    }
    return new Response("not found", { status: 404 });
  };
  const worker = await loadWorker();
  const req = new Request("https://example.com/api/jobs", {
    method: "POST",
    headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await call(worker, req, env);
  global.fetch = origFetch;
  return { res, captured, capturedUrl, worker };
}

test("media-3d-dispatch: 3D GitHub job dispatches github", async () => {
  const env = makeEnv({ MEDIA_BACKEND: "github" });
  const { res, captured, capturedUrl } = await captureDispatch(env, { brief: "3d github dispatch test", mode: "3d", seconds: 5 });
  assert.equal(res.status, 201);
  assert.ok(captured, "dispatch body captured");
  assert.equal(captured.inputs.mediaBackend, "github");
  assert.ok(String(capturedUrl).includes("render3d.yml"), "3D workflow used");
  assert.equal(captured.inputs.jobId.length > 0, true);
});

test("media-3d-dispatch: 3D Supabase job dispatches supabase", async () => {
  const env = makeEnv({ MEDIA_BACKEND: "supabase" });
  const { res, captured, capturedUrl } = await captureDispatch(env, { brief: "3d supabase dispatch test", mode: "3d", seconds: 5 });
  assert.equal(res.status, 201);
  assert.ok(captured, "dispatch body captured");
  assert.equal(captured.inputs.mediaBackend, "supabase");
  assert.ok(String(capturedUrl).includes("render3d.yml"), "3D workflow used");
});

test("media-3d-dispatch: 2D Supabase job still dispatches supabase", async () => {
  const env = makeEnv({ MEDIA_BACKEND: "supabase" });
  const { res, captured, capturedUrl } = await captureDispatch(env, { brief: "2d supabase dispatch test", duration: 4 });
  assert.equal(res.status, 201);
  assert.ok(captured, "dispatch body captured");
  assert.equal(captured.inputs.mediaBackend, "supabase");
  assert.ok(String(capturedUrl).includes("render-staging.yml") || String(capturedUrl).includes("render.yml"), "2D workflow used");
});

test("media-3d-dispatch: 3D dispatch cannot lose mediaBackend", async () => {
  for (const backend of ["github", "supabase"]) {
    const env = makeEnv({ MEDIA_BACKEND: backend });
    const { res, captured } = await captureDispatch(env, { brief: "3d no lose backend test", mode: "3d", seconds: 6 });
    assert.equal(res.status, 201);
    assert.ok(captured && Object.prototype.hasOwnProperty.call(captured.inputs, "mediaBackend"), `backend=${backend}`);
    assert.equal(captured.inputs.mediaBackend, backend);
  }
});

test("media-3d-dispatch: client input cannot override persisted mediaBackend", async () => {
  const env = makeEnv({ MEDIA_BACKEND: "supabase" });
  const worker = await loadWorker();
  const req = new Request("https://example.com/api/jobs", {
    method: "POST",
    headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json" },
    body: JSON.stringify({ brief: "client override attempt test", mode: "3d", seconds: 5, mediaBackend: "github", media_backend: "github" }),
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 400);
});

test("media-3d-dispatch: Supabase upload failure never falls back to GitHub Releases", () => {
  const src = fs.readFileSync(RUN_JOB_PATH, "utf8");
  assert.ok(src.includes('if (MEDIA_BACKEND === "supabase")'), "supabase branch present");
  const idx = src.indexOf('if (MEDIA_BACKEND === "supabase")');
  const elseIdx = src.indexOf("} else {", idx);
  assert.ok(elseIdx > idx, "else branch present");
  const supabaseBlock = src.slice(idx, elseIdx);
  assert.ok(!supabaseBlock.includes("uploadRelease()"), "no uploadRelease in supabase branch");
  assert.ok(supabaseBlock.includes("result.status = \"failed\""), "failure sets failed status");
  assert.ok(src.includes("uploadRelease"), "github uploadRelease exists");
});

test("media-3d-dispatch: existing GitHub legacy behavior remains unchanged", async () => {
  const env = makeEnv({ MEDIA_BACKEND: "github" });
  const { res, captured } = await captureDispatch(env, { brief: "legacy github 3d behavior", mode: "3d", seconds: 4 });
  assert.equal(res.status, 201);
  assert.equal(captured.inputs.mediaBackend, "github");
  // persisted job keeps github backend
  const body = await res.json();
  const raw = await env.JOBS.get(`job:${body.id}`);
  const job = JSON.parse(raw);
  assert.equal(job.mediaBackend, "github");
  assert.equal(job.wf, "render3d.yml");
});
