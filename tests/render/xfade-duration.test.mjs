import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as ff from "../../server/pipeline/ffmpeg.mjs";

async function genClip(work, name, seconds) {
  const clip = path.join(work, name);
  const r = await ff.runFF(["-hide_banner", "-y", "-f", "lavfi", "-i", `color=c=blue:s=320x240:d=${seconds}:r=30`, "-c:v", "libx264", "-pix_fmt", "yuv420p", clip]);
  assert.equal(r.code, 0, r.stderr.slice(-200));
  assert.ok(fs.existsSync(clip));
  return clip;
}

test("xfadeMaster: single clip (minimum duration) produces valid MP4", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "xf-"));
  const clip = await genClip(work, "a.mp4", 1);
  const master = path.join(work, "master.mp4");
  const xf = await ff.xfadeMaster({ clips: [clip], scenes: [{ transition: { duration: 0.4, type: "fade" }, start: 0 }], out: master, width: 320, height: 240, fps: 30, bg: "#0B0908" });
  assert.equal(xf.ok, true, xf.error);
  assert.ok(fs.existsSync(master) && fs.statSync(master).size > 0);
  const info = await ff.probe(master);
  assert.equal(info.ok, true, info.error);
  assert.ok(info.duration > 0);
});

test("xfadeMaster: two clips with 4s total (2+2) transitions cleanly", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "xf-"));
  const a = await genClip(work, "a.mp4", 2);
  const b = await genClip(work, "b.mp4", 2);
  const master = path.join(work, "master.mp4");
  const xf = await ff.xfadeMaster({
    clips: [a, b],
    scenes: [
      { transition: { duration: 0.45, type: "fade" }, start: 0 },
      { transition: { duration: 0.45, type: "fade" }, start: 2 },
    ],
    out: master, width: 320, height: 240, fps: 30, bg: "#0B0908",
  });
  assert.equal(xf.ok, true, xf.error);
  const info = await ff.probe(master);
  assert.equal(info.ok, true, info.error);
  assert.ok(info.duration > 0);
});

test("xfadeMaster: 5-second-equivalent multi-scene render does not crash", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "xf-"));
  const clips = [];
  for (let i = 0; i < 3; i++) clips.push(await genClip(work, `c${i}.mp4`, 2));
  const master = path.join(work, "master.mp4");
  const scenes = clips.map((_, i) => ({ transition: { duration: 0.45, type: "fade" }, start: i * 2 }));
  const xf = await ff.xfadeMaster({ clips, scenes, out: master, width: 320, height: 240, fps: 30, bg: "#0B0908" });
  assert.equal(xf.ok, true, xf.error);
  const info = await ff.probe(master);
  assert.equal(info.ok, true, info.error);
  assert.ok(info.duration > 0);
});

test("xfadeMaster: zero transition duration is handled safely", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "xf-"));
  const a = await genClip(work, "a.mp4", 1);
  const b = await genClip(work, "b.mp4", 1);
  const master = path.join(work, "master.mp4");
  const xf = await ff.xfadeMaster({
    clips: [a, b],
    scenes: [
      { transition: { duration: 0, type: "fade" }, start: 0 },
      { transition: { duration: 0, type: "fade" }, start: 1 },
    ],
    out: master, width: 320, height: 240, fps: 30, bg: "#0B0908",
  });
  assert.equal(xf.ok, true, xf.error);
  const info = await ff.probe(master);
  assert.equal(info.ok, true, info.error);
  assert.ok(info.duration > 0);
});

test("xfadeMaster: negative transition duration is clamped (no crash)", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "xf-"));
  const a = await genClip(work, "a.mp4", 1);
  const b = await genClip(work, "b.mp4", 1);
  const master = path.join(work, "master.mp4");
  const xf = await ff.xfadeMaster({
    clips: [a, b],
    scenes: [
      { transition: { duration: -0.333, type: "fade" }, start: 0 },
      { transition: { duration: -0.333, type: "fade" }, start: 1 },
    ],
    out: master, width: 320, height: 240, fps: 30, bg: "#0B0908",
  });
  assert.equal(xf.ok, true, xf.error);
  const info = await ff.probe(master);
  assert.equal(info.ok, true, info.error);
  assert.ok(info.duration > 0);
});
