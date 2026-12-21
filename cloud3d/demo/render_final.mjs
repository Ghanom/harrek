// Standalone renderer for the combined Harrek 3D spot: bundles the Remotion project
// remotion/cloud3d (intro from HyperFrames + Blender clip + Remotion overlays) and renders
// the final vertical MP4, or a few stills for a quick look check.
// Usage: node cloud3d/demo/render_final.mjs [--still frame,frame,...]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { selectComposition, renderMedia, renderStill } from "@remotion/renderer";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = process.env.OUT_DIR || path.join(ROOT, "out");
const BROWSER_EXECUTABLE = process.env.HARREK_BROWSER_PATH || process.env.REMOTION_BROWSER_EXECUTABLE || null;
const BROWSER_OPTIONS = BROWSER_EXECUTABLE ? { browserExecutable: BROWSER_EXECUTABLE, chromeMode: "chrome-for-testing" } : {};

const args = process.argv.slice(2);
const stillArg = args.find((a) => a.startsWith("--still="));

async function main() {
  const entry = path.join(ROOT, "remotion", "cloud3d", "index.tsx");
  const publicDir = path.join(ROOT, "remotion", "cloud3d", "public");
  for (const f of ["hf-intro.mp4", "blender-clip.mp4", "Cairo.ttf"]) {
    const p = path.join(publicDir, f);
    if (!fs.existsSync(p) || fs.statSync(p).size < 100) throw new Error(`missing public asset: ${p}`);
  }
  const t0 = Date.now();
  const serveUrl = await bundle({ entryPoint: entry, publicDir });
  console.log(`bundle done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const specPath = process.env.SPEC_PATH || path.join(OUT, "spec.json");
  const spec = fs.existsSync(specPath) ? JSON.parse(fs.readFileSync(specPath, "utf8")) : {};
  const inputProps = {
    intro: "hf-intro.mp4",
    clip: "blender-clip.mp4",
    clipSeconds: Number(spec.seconds) || 8,
    title: spec.title || "إشهار 3D",
    kicker: spec.kicker || "يتولّد من البرومبت",
    caption: spec.caption || "ثلاثي الأبعاد والعناوين والحركة في مشهد واحد",
    cta: spec.cta || "جرّب حرّك دكا",
    palette: spec.palette || {bg: "#0B0908", hero: "#FF6B2C", accent: "#C24A2A", cream: "#F4EDE1", gold: "#E8B45A"},
  };
  const composition = await selectComposition({
    serveUrl,
    id: "Harrek3D",
    inputProps,
    timeoutInMilliseconds: 120000,
    ...BROWSER_OPTIONS,
  });
  console.log(`composition ${composition.id} ${composition.width}x${composition.height} ${composition.fps}fps ${composition.durationInFrames} frames`);

  if (stillArg) {
    const frames = stillArg.split("=")[1].split(",").map((n) => parseInt(n, 10)).filter((n) => Number.isFinite(n));
    fs.mkdirSync(path.join(OUT, "stills"), { recursive: true });
    for (const frame of frames) {
      const output = path.join(OUT, "stills", `final_${String(frame).padStart(3, "0")}.png`);
      await renderStill({ composition, serveUrl, output, frame, inputProps, imageFormat: "png", timeoutInMilliseconds: 120000, ...BROWSER_OPTIONS });
      console.log(`still ${frame} -> ${output}`);
    }
    console.log("FINAL_STILLS_OK");
    return;
  }

  const outputLocation = path.join(OUT, process.env.OUT_NAME || "harrek-3d-final.mp4");
  fs.mkdirSync(OUT, { recursive: true });
  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    outputLocation,
    inputProps,
    concurrency: Number(process.env.HARREK_REMOTION_CONCURRENCY) || 2,
    imageFormat: "jpeg",
    jpegQuality: 85,
    timeoutInMilliseconds: 180000,
    ...BROWSER_OPTIONS,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 10) {
        lastPct = pct;
        console.log(`render progress ${pct}%`);
      }
    },
  });
  console.log(`rendered ${outputLocation}`);
  console.log("FINAL_RENDER_OK");
}

main().catch((err) => {
  console.error("FINAL_ERROR", err?.stack || err);
  process.exit(1);
});
