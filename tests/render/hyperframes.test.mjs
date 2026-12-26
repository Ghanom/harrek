import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBrand } from "../../server/pipeline/brandkit.mjs";
import { normalizeOptions } from "../../server/brain/schema.mjs";
import { renderHfScene } from "../../server/pipeline/engine-hf.mjs";
import { probe } from "../../server/pipeline/ffmpeg.mjs";

const ROOT = process.cwd();

test("hyperframes renders a tiny scene to a valid MP4", async () => {
  const brand = loadBrand();
  const options = normalizeOptions({ duration: 4, aspect: "portrait", resolution: "720", width: 320, height: 568, voice: false, subtitles: false, music: false }, brand);
  // force small dims
  options.width = 320;
  options.height = 568;
  const storyboard = {
    title: "HF test",
    music: { bpm: 104, mood: "energetic" },
    scenes: [
      { id: "s1", role: "hook", template: "kinetic_text", headline: "test", subtext: "", badge: "T", items: [], narration: "", duration: 2, colors: { ...options.colors }, transition: { type: "fade", duration: 0.4 } },
    ],
  };
  // fix frames
  storyboard.scenes[0].frames = 60;
  const scene = storyboard.scenes[0];
  const jobDir = fs.mkdtempSync(path.join(os.tmpdir(), "hfjob-"));
  fs.mkdirSync(path.join(jobDir, "clips"), { recursive: true });
  const clipPath = path.join(jobDir, "clips", "s1.mp4");
  const res = await renderHfScene({ scene, storyboard, options, brand, jobDir, clipPath, isFirst: true, index: 0, total: 1 });
  assert.equal(res.ok, true, res.error);
  assert.ok(fs.existsSync(clipPath) && fs.statSync(clipPath).size > 0, "clip missing/empty");
  const info = await probe(clipPath);
  assert.equal(info.ok, true, info.error);
  assert.equal(info.vcodec, "h264");
  assert.ok(info.duration > 0, "duration must be > 0");
});
