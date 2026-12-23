// Standalone Remotion renderer: bundles remotion/index.tsx once, then renders every Remotion
// scene with its own props. Spawned by server/pipeline/engine.mjs (with Chrome libs on LD_LIBRARY_PATH).
// Usage: node remotion-render.mjs <props.json>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { selectComposition, renderMedia } from "@remotion/renderer";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// In Docker (and anywhere a system Chromium is installed) use that browser instead of a
// downloaded chrome-headless-shell. HARREK_BROWSER_PATH points at a full Chromium binary,
// so Remotion must run in "chrome-for-testing" mode (--headless=new) with it.
const BROWSER_EXECUTABLE = process.env.HARREK_BROWSER_PATH || process.env.REMOTION_BROWSER_EXECUTABLE || null;
const BROWSER_OPTIONS = BROWSER_EXECUTABLE ? { browserExecutable: BROWSER_EXECUTABLE, chromeMode: "chrome-for-testing" } : {};

async function main() {
  const jobsFile = process.argv[2];
  const jobs = JSON.parse(fs.readFileSync(jobsFile, "utf8"));
  const entry = path.join(ROOT, "remotion", "index.tsx");
  const publicDir = path.join(ROOT, "remotion", "public");

  // Optional bundle cache: bundle once, keep the folder between runs (GitHub Actions cache),
  // and reuse it while the Remotion source has not changed.
  const cacheDir = process.env.HARREK_REMOTION_BUNDLE_DIR || "";
  const cacheOn = cacheDir && process.env.HARREK_REMOTION_BUNDLE_CACHE === "1";
  const readyFlag = cacheOn ? path.join(cacheDir, ".bundle-ready") : "";
  let serveUrl;
  if (cacheOn && fs.existsSync(readyFlag)) {
    serveUrl = cacheDir;
    process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "bundle_cached" })}\n`);
  } else {
    const bundleStart = Date.now();
    process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "bundle_start" })}\n`);
    serveUrl = await bundle({
      entryPoint: entry,
      publicDir,
      outDir: cacheOn ? cacheDir : undefined,
      onProgress: (p) => {
        if (p % 25 === 0) process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "bundle", progress: p })}\n`);
      },
    });
    process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "bundle_done", seconds: (Date.now() - bundleStart) / 1000 })}\n`);
    if (cacheOn) fs.writeFileSync(readyFlag, String(Date.now()));
  }

  for (const job of jobs) {
    const inputProps = { ...job.scene, duration: job.renderDuration, width: job.width, height: job.height, fps: job.fps };
    process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "scene_start", id: job.id, template: job.scene.template })}\n`);
    const composition = await selectComposition({ serveUrl, id: "Scene", inputProps, timeoutInMilliseconds: 120000, ...BROWSER_OPTIONS });
    let lastPct = -1;
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      crf: 20,
      pixelFormat: "yuv420p",
      outputLocation: job.clipPath,
      inputProps,
      concurrency: Math.min(Number(process.env.HARREK_REMOTION_CONCURRENCY) || 4, Math.max(1, os.cpus().length || 1)),
      imageFormat: "jpeg",
      jpegQuality: 80,
      timeoutInMilliseconds: 180000,
      ...BROWSER_OPTIONS,
      onProgress: ({ progress }) => {
        const pct = Math.floor(progress * 100);
        if (pct >= lastPct + 10) {
          lastPct = pct;
          process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "scene_progress", id: job.id, progress: pct })}\n`);
        }
      },
    });
    process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "scene_done", id: job.id })}\n`);
  }
  process.stdout.write(`HARREK_EVENT ${JSON.stringify({ type: "all_done" })}\n`);
}

main().catch((err) => {
  process.stderr.write(`HARREK_ERROR ${err?.stack || err}\n`);
  process.exit(1);
});