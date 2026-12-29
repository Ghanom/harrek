import "node:child_process";
import { spawn } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;

let proc = null;
let log = "";

function start() {
  return new Promise((resolve, reject) => {
    proc = spawn(process.execPath, ["server/index.mjs"], {
      cwd: process.cwd(),
      env: { ...process.env, PORT: String(PORT), NODE_ENV: "test", AUTH_DISABLED: "1", OPENROUTER_API_KEY: "", GEMINI_API_KEY: "", NO_REMOTE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const t = setTimeout(() => reject(new Error("start timeout\n" + log)), 30000);
    const onData = (d) => { log += d.toString(); if (log.includes("listening")) { clearTimeout(t); resolve(); } };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", (d) => { log += d.toString(); });
  });
}

test.before(async () => { await start(); });
test.after(() => { if (proc && !proc.killed) proc.kill("SIGTERM"); });

test("SSE job events", async () => {
  const form = new FormData();
  form.append("brief", "sse test brief long enough");
  form.append("duration", "10");
  form.append("aspect", "portrait");
  const create = await fetch(`${BASE}/api/jobs`, { method: "POST", body: form });
  const { id } = await create.json();
  const res = await fetch(`${BASE}/api/jobs/${id}/events`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") || "", /text\/event-stream/);
  const reader = res.body.getReader();
  const { value } = await reader.read();
  const text = new TextDecoder().decode(value);
  assert.match(text, /data:/);
  reader.cancel();
});

test("project CRUD", async () => {
  const create = await fetch(`${BASE}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test project", description: "desc" }),
  });
  assert.equal(create.status, 201);
  const created = await create.json();
  const id = created.project.id;
  assert.ok(id);

  const list = await fetch(`${BASE}/api/projects`);
  const listed = await list.json();
  assert.ok(listed.projects.some((p) => p.id === id));

  const patch = await fetch(`${BASE}/api/projects/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Renamed project" }),
  });
  assert.equal(patch.status, 200);
  const patched = await patch.json();
  assert.equal(patched.project.name, "Renamed project");

  const jobs = await fetch(`${BASE}/api/projects/${id}/jobs`);
  assert.equal(jobs.status, 200);

  const del = await fetch(`${BASE}/api/projects/${id}`, { method: "DELETE" });
  assert.equal(del.status, 200);
});

test("invalid template rejected", async () => {
  const form = new FormData();
  form.append("brief", "test brief for invalid template");
  form.append("duration", "10");
  form.append("aspect", "portrait");
  form.append("template", "not_a_real_template");
  const res = await fetch(`${BASE}/api/jobs`, { method: "POST", body: form });
  assert.equal(res.status, 400);
});

test("project file isolation", async () => {
  const { createProject, getProject } = await import("../server/projects.mjs");
  const a = createProject({ tenantId: "tenant-a-proj", name: "A" });
  const b = createProject({ tenantId: "tenant-b-proj", name: "B" });
  assert.equal(getProject(a.id, "tenant-b-proj"), null);
  assert.equal(getProject(b.id, "tenant-a-proj"), null);
  // cleanup
  try { fs.rmSync(path.join(process.cwd(), "data", "projects", "tenant-a-proj"), { recursive: true, force: true }); } catch {}
  try { fs.rmSync(path.join(process.cwd(), "data", "projects", "tenant-b-proj"), { recursive: true, force: true }); } catch {}
});

test("project deletion clears dangling job references", async () => {
  const createProject = await fetch(`${BASE}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Cleanup project" }),
  });
  const projectId = (await createProject.json()).project.id;

  const form = new FormData();
  form.append("brief", "project cleanup reference test brief");
  form.append("duration", "10");
  form.append("aspect", "portrait");
  form.append("projectId", projectId);
  const createJob = await fetch(`${BASE}/api/jobs`, { method: "POST", body: form });
  const jobId = (await createJob.json()).id;

  const del = await fetch(`${BASE}/api/projects/${projectId}`, { method: "DELETE" });
  assert.equal(del.status, 200);

  const jobRes = await fetch(`${BASE}/api/jobs/${jobId}`);
  assert.equal(jobRes.status, 200);
  const job = (await jobRes.json()).job;
  assert.equal(job.projectId, null);
  assert.equal(job.request?.projectId, null);
});

test("job deletion removes job from project job list", async () => {
  const createProject = await fetch(`${BASE}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Job cleanup project" }),
  });
  const projectId = (await createProject.json()).project.id;

  const form = new FormData();
  form.append("brief", "job cleanup reference test brief");
  form.append("duration", "10");
  form.append("aspect", "portrait");
  form.append("projectId", projectId);
  const createJob = await fetch(`${BASE}/api/jobs`, { method: "POST", body: form });
  const jobId = (await createJob.json()).id;

  const del = await fetch(`${BASE}/api/jobs/${jobId}`, { method: "DELETE" });
  assert.equal(del.status, 200);

  const projectJobs = await fetch(`${BASE}/api/projects/${projectId}/jobs`);
  assert.equal(projectJobs.status, 200);
  const body = await projectJobs.json();
  assert.equal(body.jobs.some((j) => j.id === jobId), false);
});