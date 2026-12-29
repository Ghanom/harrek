// Tenant-scoped project abstraction stored under data/projects/<tenant>/<id>.json.
// Reuses the existing filesystem storage model; no new database or migration.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "./env.mjs";
import { listJobs, loadJob, saveJob } from "./store.mjs";

export const PROJECTS_DIR = path.join(ROOT, "data", "projects");

function safeTenant(tenantId) {
  const t = String(tenantId || "").trim();
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(t)) throw new Error("invalid tenant id");
  return t;
}

function safeProjectId(id) {
  if (!/^[a-z0-9-]{6,40}$/i.test(String(id || ""))) throw new Error("invalid project id");
  return String(id);
}

function tenantProjectDir(tenantId) {
  return path.join(PROJECTS_DIR, safeTenant(tenantId));
}

function projectPath(tenantId, id) {
  return path.join(tenantProjectDir(tenantId), `${safeProjectId(id)}.json`);
}

export function newProjectId() {
  return `prj-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

function atomicWriteJson(filePath, value) {
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, filePath);
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* temp already renamed or absent */ }
  }
}

export function createProject(input) {
  const tenantId = safeTenant(input.tenantId);
  const id = newProjectId();
  const now = new Date().toISOString();
  const project = {
    id,
    tenantId,
    name: String(input.name || "").trim().slice(0, 120),
    description: String(input.description || "").trim().slice(0, 1000),
    createdAt: now,
    updatedAt: now,
    jobIds: [],
  };
  const dir = tenantProjectDir(tenantId);
  fs.mkdirSync(dir, { recursive: true });
  atomicWriteJson(projectPath(tenantId, id), project);
  return project;
}

export function getProject(id, tenantId) {
  try {
    const p = projectPath(tenantId, id);
    if (!fs.existsSync(p)) return null;
    const project = JSON.parse(fs.readFileSync(p, "utf8"));
    if (!project || project.tenantId !== safeTenant(tenantId)) return null;
    return project;
  } catch {
    return null;
  }
}

export function listProjects(tenantId) {
  const dir = tenantProjectDir(tenantId);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const project = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
      if (project && project.tenantId === safeTenant(tenantId)) out.push(project);
    } catch {
      // ignore corrupt files
    }
  }
  out.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  return out;
}

export function updateProject(id, tenantId, patch) {
  const project = getProject(id, tenantId);
  if (!project) return null;
  if (patch && typeof patch.name === "string") project.name = patch.name.trim().slice(0, 120);
  if (patch && typeof patch.description === "string") project.description = patch.description.trim().slice(0, 1000);
  project.updatedAt = new Date().toISOString();
  atomicWriteJson(projectPath(tenantId, id), project);
  return project;
}

export function deleteProject(id, tenantId) {
  const t = safeTenant(tenantId);
  removeProjectFromJobs(id, t);
  const p = projectPath(t, id);
  if (fs.existsSync(p)) fs.rmSync(p, { force: true });
}

export function removeJobFromProjects(jobId, tenantId) {
  const t = safeTenant(tenantId);
  for (const project of listProjects(t)) {
    if (!Array.isArray(project.jobIds) || !project.jobIds.includes(jobId)) continue;
    project.jobIds = project.jobIds.filter((existingId) => existingId !== jobId);
    project.updatedAt = new Date().toISOString();
    atomicWriteJson(projectPath(t, project.id), project);
  }
}

export function removeProjectFromJobs(projectId, tenantId) {
  const t = safeTenant(tenantId);
  for (const job of listJobs(t)) {
    let changed = false;
    if (job.projectId === projectId) {
      job.projectId = null;
      changed = true;
    }
    if (job.request && job.request.projectId === projectId) {
      job.request.projectId = null;
      changed = true;
    }
    if (changed) {
      job.updatedAt = new Date().toISOString();
      saveJob(job);
    }
  }
}

export function attachJobToProject(projectId, jobId, tenantId) {
  const project = getProject(projectId, tenantId);
  if (!project) return null;
  if (!Array.isArray(project.jobIds)) project.jobIds = [];
  if (!project.jobIds.includes(jobId)) project.jobIds.push(jobId);
  project.updatedAt = new Date().toISOString();
  atomicWriteJson(projectPath(tenantId, projectId), project);
  return project;
}
