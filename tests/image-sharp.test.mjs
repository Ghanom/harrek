// Image-processing regression tests for the sharp upgrade (0.33.5 -> 0.35.6).
//
// Exercises the sharp calls used by this repo (checks.mjs, scene-check.mjs,
// image-layers.mjs) on a real generated image. Runs under `npm test` (Node built-in
// test runner). No network, no browser, no real render.
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";

async function makeSource() {
  const w = 64, h = 64;
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      buf[i] = (x * 4) & 255;
      buf[i + 1] = (y * 4) & 255;
      buf[i + 2] = 128;
      buf[i + 3] = 255;
    }
  }
  return sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

test("sharp loads and reports version 0.35.x", () => {
  assert.match(sharp.versions.sharp, /^0\.35\./);
});

test("metadata on generated png", async () => {
  const src = await makeSource();
  const meta = await sharp(src).metadata();
  assert.equal(meta.width, 64);
  assert.equal(meta.height, 64);
  assert.equal(meta.format, "png");
  assert.equal(meta.channels, 4);
});

test("greyscale + stats (used by checks.mjs blank-frame detection)", async () => {
  const src = await makeSource();
  const st = await sharp(src).greyscale().stats();
  assert.ok(Array.isArray(st.channels) && st.channels.length >= 1);
  const ch = st.channels[0];
  assert.ok(Number.isFinite(ch.mean));
  assert.ok(Number.isFinite(ch.stdev));
  assert.ok(ch.mean >= 0 && ch.mean <= 255);
});

test("greyscale + raw toBuffer (used by checks.mjs avgHash)", async () => {
  const src = await makeSource();
  const { data, info } = await sharp(src).greyscale().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 1);
  assert.equal(data.length, info.width * info.height * info.channels);
  assert.equal(info.width, 64);
  assert.equal(info.height, 64);
});

test("removeAlpha + raw toBuffer (used by scene-check.mjs and image-layers.mjs)", async () => {
  const src = await makeSource();
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 3);
  assert.equal(data.length, 64 * 64 * 3);
});

test("extract region (used by image-layers.mjs)", async () => {
  const src = await makeSource();
  const out = await sharp(src).extract({ left: 8, top: 8, width: 16, height: 16 }).png().toBuffer();
  const meta = await sharp(out).metadata();
  assert.equal(meta.width, 16);
  assert.equal(meta.height, 16);
  assert.equal(meta.format, "png");
});

test("resize (used by make-brand-assets.mjs)", async () => {
  const src = await makeSource();
  const out = await sharp(src).resize(32, 32, { fit: "cover" }).png().toBuffer();
  const meta = await sharp(out).metadata();
  assert.equal(meta.width, 32);
  assert.equal(meta.height, 32);
});

test("toFormat jpeg and png (used by image-layers.mjs)", async () => {
  const src = await makeSource();
  const jpg = await sharp(src).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  const png = await sharp(src).png().toBuffer();
  assert.equal((await sharp(jpg).metadata()).format, "jpeg");
  assert.equal((await sharp(png).metadata()).format, "png");
  assert.ok(jpg.length > 0 && png.length > 0);
});

test("raw constructor input (used by image-layers.mjs base layer)", async () => {
  const w = 16, h = 16;
  const buf = Buffer.alloc(w * h * 3);
  for (let i = 0; i < buf.length; i++) buf[i] = (i * 7) & 255;
  const b = await sharp(buf, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 94, chromaSubsampling: "4:4:4" })
    .toBuffer();
  assert.equal((await sharp(b).metadata()).format, "jpeg");

  const buf4 = Buffer.alloc(w * h * 4);
  for (let i = 0; i < buf4.length; i++) buf4[i] = (i * 13) & 255;
  const p = await sharp(buf4, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  assert.equal((await sharp(p).metadata()).format, "png");
});

test("stats min/max are finite in 0.35.x (regression guard)", async () => {
  const src = await makeSource();
  const st = await sharp(src).stats();
  const ch = st.channels[0];
  assert.ok(Number.isFinite(ch.min));
  assert.ok(Number.isFinite(ch.max));
});
