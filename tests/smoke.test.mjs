// Smoke tests for the Harrek (Kasso) web app.
//
// These tests start the real server with NO LLM keys, so the brain runs in
// mock / deterministic mode. No real LLM calls, no GitHub Actions, no
// Cloudflare, no video render.
//
// Run: npm test   (Node's built-in test runner)

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const ROOT = process.cwd();
const PORT = Number(process.env.SMOKE_PORT || 3099);
const BASE = `http://127.0.0.1:${PORT}`;

let serverProc = null;
let serverLog = "";
const createdJobIds = [];
let createdReferenceIds = [];

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: "test",
      // Force the mock provider in the brain.
      OPENROUTER_API_KEY: "",
      GEMINI_API_KEY: "",
      // Keep the job queue local; no remote services.
      NO_REMOTE: "1",
    };
    serverProc = spawn(process.execPath, ["server/index.mjs"], {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => {
      reject(new Error("server did not start within 30s\n" + serverLog));
    }, 30000);
    const onData = (d) => {
      serverLog += d.toString();
      if (serverLog.includes("listening")) {
        clearTimeout(timer);
        resolve();
      }
    };
    serverProc.stdout.on("data", onData);
    serverProc.stderr.on("data", (d) => {
      serverLog += d.toString();
    });
    serverProc.on("exit", (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(timer);
        reject(new Error(`server exited with code ${code}\n${serverLog}`));
      }
    });
  });
}

function stopServer() {
  if (serverProc && !serverProc.killed && serverProc.exitCode === null) {
    try {
      serverProc.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  }
}

async function getJson(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { res, body };
}

function cleanupJobs() {
  for (const id of createdJobIds) {
    try {
      fs.rmSync(path.join(ROOT, "data", "jobs", id), { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
  for (const name of createdReferenceIds) {
    try {
      fs.rmSync(path.join(ROOT, "data", "references", "00000000-0000-0000-0000-000000000000", name), { force: true });
    } catch {
      /* ignore */
    }
  }
}

test.before(async () => {
  await startServer();
});

test.after(() => {
  stopServer();
  cleanupJobs();
});

test("server starts and /api/health returns ok with the mock provider", async () => {
  const { res, body } = await getJson(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.provider.mode, "mock");
  assert.equal(body.provider.hasKey, false);
  assert.ok(Array.isArray(body.options.durations) && body.options.durations.length > 0);
});

test("upload endpoint accepts a file and creates a queued job", async () => {
  const form = new FormData();
  form.append("brief", "smoke test: short warm brand intro for a coffee shop");
  form.append("duration", "15");
  form.append("aspect", "portrait");
  form.append("voice", "false");
  form.append("subtitles", "false");
  form.append("music", "false");
  form.append("attachments", new Blob(["smoke test attachment\n"], { type: "text/plain" }), "note.txt");

  const { res, body } = await getJson(`${BASE}/api/jobs`, { method: "POST", body: form });
  assert.equal(res.status, 201, JSON.stringify(body));
  assert.ok(body.id, "job id returned");
  assert.equal(body.job.status, "queued");
  assert.equal(body.job.request.attachments.length, 1, "uploaded file is stored on the job");
  createdJobIds.push(body.id);

  const single = await getJson(`${BASE}/api/jobs/${body.id}`);
  assert.equal(single.res.status, 200);
  assert.equal(single.body.job.id, body.id);
  assert.equal(single.body.job.steps.length, 7, "pipeline steps are present");

  // Remember the stored upload so the test can remove it afterwards.
  createdReferenceIds = body.job.request.attachments.map((a) => a.storedName).filter(Boolean);
});

test("job processing starts and the plan stage builds a mock storyboard", async () => {
  const id = createdJobIds[0];
  assert.ok(id, "job created by the previous test");

  const deadline = Date.now() + 120000;
  let job = null;
  while (Date.now() < deadline) {
    const { res, body } = await getJson(`${BASE}/api/jobs/${id}`);
    assert.equal(res.status, 200);
    job = body.job;
    if (job.status === "failed") break;
    if (Array.isArray(job.scenes) && job.scenes.length > 0) break;
    await new Promise((r) => setTimeout(r, 1000));
  }

  assert.ok(job, "job loaded");
  if (job.status === "failed") {
    throw new Error(`job failed before the plan stage: ${job.error || JSON.stringify(job.checks)}`);
  }
  assert.ok(["mock", "local"].includes(job.provider), `brain answered offline (provider: ${job.provider})`);
  assert.ok(Array.isArray(job.scenes) && job.scenes.length > 0, "storyboard scenes were created");
  assert.ok(job.scenes.every((s) => s.template && s.engine), "each scene has a template and engine");
  assert.equal(job.steps.find((s) => s.id === "plan").status, "done", "plan step is done");
});
