import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { selectComposition, renderMedia } from "@remotion/renderer";
import { probe } from "../../server/pipeline/ffmpeg.mjs";

const ROOT = process.cwd();

function findBrowser() {
  if (process.env.HARREK_BROWSER_PATH && fs.existsSync(process.env.HARREK_BROWSER_PATH)) return process.env.HARREK_BROWSER_PATH;
  if (process.env.REMOTION_BROWSER_EXECUTABLE && fs.existsSync(process.env.REMOTION_BROWSER_EXECUTABLE)) return process.env.REMOTION_BROWSER_EXECUTABLE;
  const base = path.join(ROOT, "node_modules", ".remotion", "chrome-headless-shell");
  if (fs.existsSync(base)) {
    const dirs = fs.readdirSync(base);
    for (const d of dirs) {
      const cand = path.join(base, d, "linux64", "chrome-headless-shell-linux64", "chrome-headless-shell");
      if (fs.existsSync(cand)) return cand;
    }
  }
  return null;
}

test("remotion renders a tiny composition to a valid MP4", async () => {
  const browser = findBrowser();
  assert.ok(browser, "chrome-headless-shell not found; run `npx remotion browser ensure`");
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "remotion-"));
  const out = path.join(outDir, "tiny.mp4");
  const serveUrl = await bundle({ entryPoint: path.join(ROOT, "remotion", "index.tsx"), publicDir: path.join(ROOT, "remotion", "public") });
  const inputProps = {
    id: "t", template: "result_cta", duration: 0.5, width: 320, height: 568, fps: 30,
    headline: "test", subtext: "", badge: "", items: [], number: 1, prefix: "", suffix: "", cta: "",
    style: "tech-neon", colors: { bg: "#0B0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#C24A2A" },
    brand: { name: "K", nameEn: "K", handle: "@k", tagline: "t" }, index: 0, total: 1,
  };
  const comp = await selectComposition({ serveUrl, id: "Scene", inputProps, browserExecutable: browser, chromeMode: "chrome-for-testing" });
  assert.equal(comp.width, 320);
  assert.equal(comp.height, 568);
  await renderMedia({ composition: comp, serveUrl, codec: "h264", crf: 20, pixelFormat: "yuv420p", outputLocation: out, inputProps, concurrency: 2, imageFormat: "jpeg", jpegQuality: 80, timeoutInMilliseconds: 180000, browserExecutable: browser, chromeMode: "chrome-for-testing" });
  assert.ok(fs.existsSync(out) && fs.statSync(out).size > 0, "output file missing/empty");
  const info = await probe(out);
  assert.equal(info.ok, true, info.error);
  assert.equal(info.vcodec, "h264");
  assert.equal(info.width, 320);
  assert.equal(info.height, 568);
  assert.ok(info.duration > 0, "duration must be > 0");
});
