import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as ff from "../../server/pipeline/ffmpeg.mjs";

const ROOT = process.cwd();

test("ffmpeg edit path produces a valid MP4", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ffedit-"));
  const clip = path.join(work, "clip.mp4");
  // generate a tiny 1s clip via lavfi
  const gen = await ff.runFF(["-hide_banner", "-y", "-f", "lavfi", "-i", "color=c=blue:s=320x568:d=1:r=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip]);
  assert.equal(gen.code, 0, gen.stderr.slice(-200));
  assert.ok(fs.existsSync(clip));

  const master = path.join(work, "master.mp4");
  const xf = await ff.xfadeMaster({ clips: [clip], scenes: [{ transition: { duration: 0.4, type: "fade" }, start: 0 }], out: master, width: 320, height: 568, fps: 30, bg: "#0B0908" });
  assert.equal(xf.ok, true, xf.error);
  assert.ok(fs.existsSync(master));

  const mixOut = path.join(work, "mix.wav");
  const mix = await ff.mixAudio({ segments: [], musicFile: null, duration: 1, workDir: work, out: mixOut, targetLufs: -15 });
  assert.equal(mix.ok, true, mix.error);

  const finalPath = path.join(work, "final.mp4");
  const mux = await ff.muxFinal({ video: master, audio: mixOut, out: finalPath, duration: 1, width: 320, height: 568, fps: 30 });
  assert.equal(mux.ok, true, mux.error);
  assert.ok(fs.existsSync(finalPath) && fs.statSync(finalPath).size > 0);

  const info = await ff.probe(finalPath);
  assert.equal(info.ok, true, info.error);
  assert.equal(info.vcodec, "h264");
  assert.ok(info.duration > 0, "duration must be > 0");
  assert.equal(info.width, 320);
  assert.equal(info.height, 568);
});
