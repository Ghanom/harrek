// Job store: one folder per job under data/jobs/<tenant>/<id>/ with job.json plus all artifacts.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "./env.mjs";

export const JOBS_DIR = path.join(ROOT, "data", "jobs");

function safeTenant(tenantId) {
  const t = String(tenantId || "").trim();
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(t)) throw new Error("invalid tenant id");
  return t;
}

function safeJobId(id) {
  if (!/^[a-z0-9-]{6,40}$/i.test(String(id || ""))) throw new Error("invalid job id");
  return String(id);
}

export function newJobId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return `${stamp}-${crypto.randomBytes(2).toString("hex")}`;
}

export function tenantJobDir(tenantId, id) {
  const t = safeTenant(tenantId);
  const j = safeJobId(id);
  return path.join(JOBS_DIR, t, j);
}

export function jobDir(id, tenantId) {
  if (tenantId) return tenantJobDir(tenantId, id);
  // Backwards-compatible lookup: scan tenant directories only, never create.
  if (!fs.existsSync(JOBS_DIR)) return path.join(JOBS_DIR, safeJobId(id));
  for (const tenant of fs.readdirSync(JOBS_DIR, { withFileTypes: true })) {
    if (!tenant.isDirectory()) continue;
    const candidate = path.join(JOBS_DIR, tenant.name, safeJobId(id));
    if (fs.existsSync(path.join(candidate, "job.json"))) return candidate;
  }
  // Legacy flat path (read-only compatibility).
  return path.join(JOBS_DIR, safeJobId(id));
}

export function ensureJobDir(id, tenantId) {
  if (!tenantId) throw new Error("tenant id required");
  const dir = tenantJobDir(tenantId, id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function findExistingJob(id) {
  if (!fs.existsSync(JOBS_DIR)) return null;
  for (const tenant of fs.readdirSync(JOBS_DIR, { withFileTypes: true })) {
    if (!tenant.isDirectory()) continue;
    const p = path.join(JOBS_DIR, tenant.name, safeJobId(id), "job.json");
    if (fs.existsSync(p)) {
      try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
    }
  }
  // Legacy flat path.
  const legacy = path.join(JOBS_DIR, safeJobId(id), "job.json");
  if (fs.existsSync(legacy)) {
    try { return JSON.parse(fs.readFileSync(legacy, "utf8")); } catch { return null; }
  }
  return null;
}

export function saveJob(job) {
  if (!job || !job.id) throw new Error("job id required");
  if (!job.tenantId) throw new Error("job tenant_id required");
  const t = safeTenant(job.tenantId);
  // Immutability: an existing job cannot change tenant.
  const existing = findExistingJob(job.id);
  if (existing && existing.tenantId && existing.tenantId !== t) {
    throw new Error("tenant_id cannot change");
  }
  const dir = ensureJobDir(job.id, t);
  const target = path.join(dir, "job.json");
  const tmp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(job, null, 2));
    fs.renameSync(tmp, target);
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* temp already renamed or absent */ }
  }
}

export function loadJob(id, tenantId) {
  if (!tenantId) return null;
  try {
    const p = path.join(tenantJobDir(tenantId, id), "job.json");
    if (!fs.existsSync(p)) return null;
    const job = JSON.parse(fs.readFileSync(p, "utf8"));
    if (!job || job.tenantId !== String(tenantId).trim()) return null;
    return job;
  } catch {
    return null;
  }
}

export function listJobs(tenantId) {
  if (!tenantId) return [];
  const t = safeTenant(tenantId);
  const dir = path.join(JOBS_DIR, t);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const j = loadJob(name, t);
    if (j) out.push(j);
  }
  out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return out;
}

export function deleteJob(id, tenantId) {
  if (!tenantId) throw new Error("tenant id required");
  const dir = tenantJobDir(tenantId, id);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function appendLog(id, line, tenantId) {
  try {
    const dir = tenantId ? tenantJobDir(tenantId, id) : jobDir(id);
    fs.appendFileSync(path.join(dir, "pipeline.log"), `[${new Date().toISOString()}] ${line}\n`);
  } catch {
    /* ignore */
  }
}

export const OUTPUT_FILES = {
  video: "final.mp4",
  poster: "poster.jpg",
  contactSheet: "contact-sheet.jpg",
  srt: "subtitles.srt",
  motionMd: "motion.md",
  storyboard: "storyboard.json",
  checks: "checks.json",
};

export function findJobDir(id) {
  return jobDir(id);
}
