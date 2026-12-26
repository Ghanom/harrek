import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const ROOT = process.cwd();
const PORT = Number(process.env.FILE_DELIVERY_PORT || 3101);
const BASE = `http://127.0.0.1:${PORT}`;
const TENANT = "00000000-0000-0000-0000-000000000000";

let serverProc = null;
let serverLog = "";

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), NODE_ENV: "test", OPENROUTER_API_KEY: "", GEMINI_API_KEY: "", NO_REMOTE: "1" };
    serverProc = spawn(process.execPath, ["server/index.mjs"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => reject(new Error("start timeout\n" + serverLog)), 30000);
    const onData = (d) => { serverLog += d.toString(); if (serverLog.includes("listening")) { clearTimeout(timer); resolve(); } };
    serverProc.stdout.on("data", onData);
    serverProc.stderr.on("data", (d) => { serverLog += d.toString(); });
  });
}
function stopServer() { if (serverProc && !serverProc.killed) try { serverProc.kill("SIGTERM"); } catch {} }

test.before(async () => {
  // Prepare a file in the dev tenant dir and one in a "other tenant" dir.
  const ownDir = path.join(ROOT, "data", "references", TENANT);
  fs.mkdirSync(ownDir, { recursive: true });
  fs.writeFileSync(path.join(ownDir, "own.txt"), "hello own");
  const otherDir = path.join(ROOT, "data", "references", "tenant-other");
  fs.mkdirSync(otherDir, { recursive: true });
  fs.writeFileSync(path.join(otherDir, "secret.txt"), "secret other");
  await startServer();
});
test.after(() => {
  stopServer();
  try { fs.rmSync(path.join(ROOT, "data", "references", TENANT, "own.txt"), { force: true }); } catch {}
  try { fs.rmSync(path.join(ROOT, "data", "references", "tenant-other"), { recursive: true, force: true }); } catch {}
});

test("direct access to /references is refused", async () => {
  const res = await fetch(`${BASE}/references/own.txt`);
  assert.notEqual(res.status, 200);
  // ensure not the file content
  const text = await res.text();
  assert.ok(!text.includes("hello own"));
});

test("traversal via /references does not leak files", async () => {
  const res = await fetch(`${BASE}/references/../package.json`);
  const text = await res.text();
  // Normalized away from /references; must not expose package.json contents.
  assert.ok(!text.includes("harrek-video-tools"));
});

test("encoded traversal via /references is refused", async () => {
  const res = await fetch(`${BASE}/references/%2e%2e%2fpackage.json`);
  assert.notEqual(res.status, 200);
});

test("unauthenticated? dev mode: own file downloadable via /api/files", async () => {
  const res = await fetch(`${BASE}/api/files/own.txt`);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.equal(text, "hello own");
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(res.headers.get("content-disposition") || "", /attachment/);
});

test("path traversal via /api/files is refused", async () => {
  for (const name of ["..%2f..%2fpackage.json", "%2e%2e%2fpackage.json", "....//package.json"]) {
    const res = await fetch(`${BASE}/api/files/${name}`);
    assert.notEqual(res.status, 200, name);
  }
});

test("another tenant's file is not accessible", async () => {
  // In dev mode tenant is fixed; tenant-other file should not be reachable by name.
  const res = await fetch(`${BASE}/api/files/secret.txt`);
  assert.notEqual(res.status, 200);
});

test("/media route requires auth (no token -> 401 in prod; dev mode allows)", async () => {
  // In dev mode auth disabled, /media without valid job returns 404.
  const res = await fetch(`${BASE}/media/nonexistent/final.mp4`);
  assert.ok([401, 404].includes(res.status));
});
