import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { selectComposition, renderMedia } from "@remotion/renderer";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function get(flag) { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; }
const jobId = get("--jobId");
const compositionId = get("--compositionId") || "Scene";
const propsPath = get("--propsPath");
const aspect = get("--aspect") || "9:16";
const width = Number(get("--width") || 1080);
const height = Number(get("--height") || 1920);
const fps = Number(get("--fps") || 30);
const duration = Number(get("--duration") || 4);

if (!jobId) { console.error("missing --jobId"); process.exit(1); }

let props = {};
if (propsPath && fs.existsSync(path.join(ROOT, propsPath))) {
  props = JSON.parse(fs.readFileSync(path.join(ROOT, propsPath), "utf8"));
} else if (propsPath && fs.existsSync(propsPath)) {
  props = JSON.parse(fs.readFileSync(propsPath, "utf8"));
}
props.width = width; props.height = height; props.fps = fps; props.duration = duration;

const browser = process.env.HARREK_BROWSER_PATH || "/usr/bin/chromium";
const browserOpts = fs.existsSync(browser) ? { browserExecutable: browser, chromeMode: "chrome-for-testing" } : {};

const entry = path.join(ROOT, "remotion", "index.tsx");
const publicDir = path.join(ROOT, "remotion", "public");
const cacheDir = path.join(ROOT, ".cache", "remotion-bundle");
const readyFlag = path.join(cacheDir, ".bundle-ready");
let serveUrl;
if (fs.existsSync(readyFlag)) {
  serveUrl = cacheDir;
} else {
  serveUrl = await bundle({ entryPoint: entry, publicDir, outDir: cacheDir });
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(readyFlag, String(Date.now()));
}

const inputProps = { ...props };
const composition = await selectComposition({ serveUrl, id: compositionId, inputProps, timeoutInMilliseconds: 120000, ...browserOpts });

const outDir = path.join(ROOT, "data", "jobs", jobId);
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "final.mp4");

await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  crf: 20,
  pixelFormat: "yuv420p",
  outputLocation: outPath,
  inputProps,
  concurrency: 2,
  imageFormat: "jpeg",
  jpegQuality: 80,
  timeoutInMilliseconds: 180000,
  ...browserOpts,
});

console.log("rendered", outPath);

const up = spawnSync("node", [path.join(ROOT, "scripts", "publish-release-asset.mjs"), `job-${jobId}`, outPath, "final.mp4"], { cwd: ROOT, env: process.env, stdio: "inherit" });
if (up.status !== 0) process.exit(1);
