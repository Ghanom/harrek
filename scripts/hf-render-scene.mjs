import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function get(flag) { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; }
const sceneName = get("--scene");
const jobId = get("--jobId");
const aspect = get("--aspect") || "9:16";
const duration = Number(get("--duration") || 5);
const fps = Number(get("--fps") || 30);
const width = Number(get("--width") || 1080);
const height = Number(get("--height") || 1920);

if (!sceneName || !jobId) { console.error("missing --scene or --jobId"); process.exit(1); }

const src = fs.existsSync(path.join(ROOT, "mcp-scenes", `${sceneName}.html`))
  ? path.join(ROOT, "mcp-scenes", `${sceneName}.html`)
  : path.join(ROOT, "library", "hf", `${sceneName}.html`);

if (!fs.existsSync(src)) { console.error("scene not found:", src); process.exit(1); }

const workDir = path.join(ROOT, "work", "mcp-hf", jobId);
const dir = path.join(workDir, "scene");
fs.rmSync(workDir, { recursive: true, force: true });
fs.mkdirSync(path.join(dir, "fonts"), { recursive: true });
fs.copyFileSync(src, path.join(dir, "index.html"));
const gsap = path.join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js");
if (fs.existsSync(gsap)) fs.copyFileSync(gsap, path.join(dir, "gsap.min.js"));
for (const f of ["Tajawal-Black.ttf","Tajawal-Bold.ttf","Tajawal-Regular.ttf"]) {
  const p = path.join(ROOT, "assets", "fonts", f);
  if (fs.existsSync(p)) fs.copyFileSync(p, path.join(dir, "fonts", f));
}
const cairo = path.join(ROOT, "assets", "fonts", "Cairo[slnt,wght].ttf");
if (fs.existsSync(cairo)) fs.copyFileSync(cairo, path.join(dir, "fonts", "Cairo.ttf"));

const hfBin = path.join(ROOT, "node_modules", ".bin", "hyperframes");
const env = { ...process.env, HYPERFRAMES_NO_ORPHAN_CLEANUP: "1" };
const res = spawnSync(hfBin, ["render", "-o", "clip.mp4", "--fps", String(fps), "--crf", "20", "--workers", "2", "--quiet"], { cwd: dir, env, stdio: "inherit", timeout: 420000 });
if (res.status !== 0 || !fs.existsSync(path.join(dir, "clip.mp4"))) {
  console.error("hyperframes render failed");
  process.exit(1);
}

const outDir = path.join(ROOT, "data", "jobs", jobId);
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(path.join(dir, "clip.mp4"), path.join(outDir, "final.mp4"));
console.log("rendered", path.join(outDir, "final.mp4"));

const up = spawnSync("node", [path.join(ROOT, "scripts", "publish-release-asset.mjs"), `job-${jobId}`, path.join(outDir, "final.mp4"), "final.mp4"], { cwd: ROOT, env: process.env, stdio: "inherit" });
if (up.status !== 0) process.exit(1);
