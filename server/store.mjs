// Job store: one folder per job under data/jobs/<id>/ with job.json plus all artifacts.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "./env.mjs";

export const JOBS_DIR = path.join(ROOT, "data", "jobs");

export function newJobId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return `${stamp}-${crypto.randomBytes(2).toString("hex")}`;
}

export function jobDir(id) {
  if (!/^[a-z0-9-]{6,40}$/i.test(id)) throw new Error("invalid job id");
  return path.join(JOBS_DIR, id);
}

export function ensureJobDir(id) {
  const dir = jobDir(id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function saveJob(job) {
  const dir = ensureJobDir(job.id);
  fs.writeFileSync(path.join(dir, "job.json"), JSON.stringify(job, null, 2));
}

export function loadJob(id) {
  try {
    const p = path.join(jobDir(id), "job.json");
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

export function listJobs() {
  if (!fs.existsSync(JOBS_DIR)) return [];
  const out = [];
  for (const name of fs.readdirSync(JOBS_DIR)) {
    const j = loadJob(name);
    if (j) out.push(j);
  }
  out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return out;
}

export function appendLog(id, line) {
  try {
    fs.appendFileSync(path.join(jobDir(id), "pipeline.log"), `[${new Date().toISOString()}] ${line}\n`);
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
