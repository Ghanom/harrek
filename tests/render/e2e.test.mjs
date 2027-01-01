import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createJobRecord, processJob } from "../../server/pipeline/job.mjs";
import { probe } from "../../server/pipeline/ffmpeg.mjs";

const ROOT = process.cwd();
const TENANT = "e2e-test-tenant";

test("end-to-end job produces a real final MP4", async () => {
  process.env.NO_REMOTE = "1";
  process.env.OPENROUTER_API_KEY = "";
  process.env.GEMINI_API_KEY = "";
  process.env.STORYBOARD_PATH = path.join(ROOT, "tests", "fixtures", "storyboard-tiny.json");

  const id = `e2e-${Date.now()}`;
  const job = createJobRecord({
    id,
    tenantId: TENANT,
    brief: "render test",
    duration: 4,
    aspect: "portrait",
    resolution: "720",
    quality: "fast",
    colors: {},
    style: "tech-neon",
    voice: false,
    subtitles: false,
    music: false,
    autoEditor: false,
    reverse: false,
    cta: "",
    language: "ar",
  });
  // disable voice/music/subtitles explicitly
  job.request.voice = "false";
  job.request.subtitles = "false";
  job.request.music = "false";

  const result = await processJob(job);
  assert.equal(result.status, "done", result.error || "job not done");

  const jd = path.join(ROOT, "data", "jobs", TENANT, id);
  const finalPath = path.join(jd, "final.mp4");
  assert.ok(fs.existsSync(finalPath) && fs.statSync(finalPath).size > 0, "final.mp4 missing/empty");

  const info = await probe(finalPath);
  assert.equal(info.ok, true, info.error);
  assert.equal(info.vcodec, "h264");
  assert.ok(info.duration > 0, "duration must be > 0");
  assert.ok(info.width > 0 && info.height > 0, "dimensions must be > 0");

  // cleanup
  try { fs.rmSync(jd, { recursive: true, force: true }); } catch {}
});
