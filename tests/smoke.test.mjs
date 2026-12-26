// Smoke tests for the Harrek (Kasso) web app.
//
// These tests start the real server with NO LLM keys, so the brain runs in mock /
// deterministic mode. No real LLM calls, no GitHub Actions, no Cloudflare.
//
// Run: npm test  (uses Node's built-in test runner)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const PORT = 3099;
let serverProc = null;
let serverLog = "";

function startServer() {
  return new Promise((resolve, reject) => {
    const chromiumPath = existsSync("/usr/bin/chromium")
      ? "/usr/bin/chromium"
      : (process.env.HYPERFRAMES_BROWSER_PATH || "");
    const env = {
      ...process.env,
      PORT: String(PORT),
      OPENROUTER_API_KEY: "",
      GEMINI_API_KEY: "",
      NODE_ENV: "test",
      HYPERFRAMES_BROWSER_PATH: chromiumPath,
      HARREK_BROWSER_PATH: chromiumPath,
      HYPERFRAMES_CHROME_SANDBOX: "0",
    };
    serverProc = spawn(process.execPath, ["server/index.mjs"], {
      cwd: process.cwd(),
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => reject(new Error("server did not start within 30s\n" + serverLog)), 30000);
    const onData = (d) => {
      serverLog += d.toString();
      if (serverLog.includes("listening")) {
        clearTimeout(timer);
        resolve();
      }
    };
    serverProc.stdout.on("data", onData);
    serverProc.stderr.on("data", (d) => { serverLog += d.toString(); });
    serverProc.on("exit", (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(timer);
        reject(new Error(`server exited with code ${code}\n${serverLog}`));
      }
    });
  });
}

function stopServer() {
  if (serverProc && !serverProc.killed) {
    try { serverProc.kill("SIGTERM"); } catch { /* ignore */ }
  }
}

test.before(async () => {
  await startServer();
});

test.after(() => {
  stopServer();
});

test("server starts and /api/health returns ok (mock provider)", async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.provider.mode, "mock");
  assert.equal(body.provider.hasKey, false);
});

test("create an AI job with the mock provider", async () => {
  const fd = new FormData();
  fd.append("brief", "smoke test brief for mock provider");
  fd.append("duration", "15");
  fd.append("aspect", "portrait");
  fd.append("voice", "true");
  fd.append("subtitles", "true");
  fd.append("music", "false");
  const res = await fetch(`http://127.0.0.1:${PORT}/api/jobs`, { method: "POST", body: fd });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.ok(body.id, "job id returned");
  assert.equal(body.job.status, "queued");
  // stash id for the next test via global
  globalThis.__SMOKE_JOB_ID__ = body.id;
});

test("process the mock job to completion", async () => {
  const id = globalThis.__SMOKE_JOB_ID__;
  assert.ok(id, "job id from previous test");
  const deadline = Date.now() + 300000;
  let job = null;
  while (Date.now() < deadline) {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/jobs/${id}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    job = body.job;
    if (job.status === "done" || job.status === "failed") break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  assert.ok(job, "job loaded");
  if (job.status === "failed") {
    throw new Error(`job failed: ${job.error || JSON.stringify(job.checks)}`);
  }
  assert.equal(job.status, "done");
  assert.ok(job.outputs && job.outputs.video === "final.mp4");
});
