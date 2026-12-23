// Visual quality gate for AI-generated scenes: samples rendered frames and rejects empty,
// low-contrast, clipped or unsafe scenes (no empty frames, text inside the safe margin, motion present).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { runFF } from "./ffmpeg.mjs";

const SAFE_X = 0.06;
const SAFE_Y = 0.055;
const BORDER = 0.015;

function analyzePixels(data, w, h, ch) {
  const lum = new Float32Array(w * h);
  const px = new Uint8Array(w * h * 3);
  for (let i = 0, p = 0; i < w * h; i++, p += ch) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    px[i * 3] = r; px[i * 3 + 1] = g; px[i * 3 + 2] = b;
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  let br = 0, bg = 0, bb = 0, n = 0;
  const k = Math.max(3, Math.round(w * 0.04));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const corner = (x < k || x >= w - k) && (y < k || y >= h - k);
      if (!corner) continue;
      const i = y * w + x;
      br += px[i * 3]; bg += px[i * 3 + 1]; bb += px[i * 3 + 2]; n++;
    }
  }
  br /= n; bg /= n; bb /= n;
  const bgLum = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
  return { lum, px, bg: [br, bg, bb], bgLum };
}

function frameStats(data, w, h, ch) {
  const { lum, px, bg, bgLum } = analyzePixels(data, w, h, ch);
  const total = w * h;
  let lit = 0, strong = 0, strongOut = 0, strongBorder = 0, maxContrast = 0, sum = 0, sum2 = 0, cold = 0;
  const grid = new Array(9).fill(0);
  const gcount = new Array(9).fill(0);
  const mx = Math.floor(w * SAFE_X), my = Math.floor(h * SAFE_Y);
  const bx = Math.max(1, Math.floor(w * BORDER)), by = Math.max(1, Math.floor(h * BORDER));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
      const d = Math.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2) / 441.67;
      const dl = Math.abs(lum[i] - bgLum);
      const isLit = d > 0.12 || dl > 30;
      const isStrong = d > 0.32 || dl > 110;
      sum += lum[i]; sum2 += lum[i] * lum[i];
      if (isLit) {
        lit++;
        const cell = Math.min(2, Math.floor((y / h) * 3)) * 3 + Math.min(2, Math.floor((x / w) * 3));
        grid[cell]++;
      }
      if (isStrong) {
        strong++;
        if (dl > maxContrast) maxContrast = dl;
        if (x < mx || x >= w - mx || y < my || y >= h - my) strongOut++;
        if (x < bx || x >= w - bx || y < by || y >= h - by) strongBorder++;
      }
      {
        const maxc = Math.max(r, g, b), minc = Math.min(r, g, b);
        const sat = maxc === 0 ? 0 : (maxc - minc) / maxc;
        let hue = 0;
        if (maxc !== minc) {
          if (maxc === r) hue = ((g - b) / (maxc - minc)) % 6;
          else if (maxc === g) hue = (b - r) / (maxc - minc) + 2;
          else hue = (r - g) / (maxc - minc) + 4;
          hue = Math.round(hue * 60);
          if (hue < 0) hue += 360;
        }
        if (sat > 0.18 && hue >= 180 && hue <= 300) cold++;
      }
      const cell = Math.min(2, Math.floor((y / h) * 3)) * 3 + Math.min(2, Math.floor((x / w) * 3));
      gcount[cell]++;
    }
  }
  for (let c = 0; c < 9; c++) grid[c] = grid[c] / Math.max(1, gcount[c]);
  const mean = sum / total;
  const std = Math.sqrt(Math.max(0, sum2 / total - mean * mean));
  return {
    litRatio: lit / total,
    strongRatio: strong / total,
    safeViolation: strong ? strongOut / strong : 0,
    borderStrong: strongBorder / total,
    mx, my, bx, by,
    grid,
    litCells: grid.filter((v) => v > 0.12).length,
    mean, std, maxContrast,
    coldRatio: cold / total,
  };
}

function frameDiff(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return s / Math.max(1, n);
}

export async function checkSceneClip({ clipPath, duration, scene, jobDir, log = () => {} }) {
  const errors = [];
  const checksDir = path.join(jobDir, "build", "scene-checks", scene.id);
  fs.mkdirSync(checksDir, { recursive: true });
  const D = Math.max(0.5, duration || 1);
  const samples = [0.08, 0.22, 0.42, 0.62, 0.82, 0.95];
  const frames = [];
  const W = 240;
  for (let i = 0; i < samples.length; i++) {
    const t = Math.min(D - 0.05, Math.max(0, D * samples[i]));
    const file = path.join(checksDir, `f_${i}.jpg`);
    const r = await runFF(["-hide_banner", "-y", "-loglevel", "error", "-ss", t.toFixed(3), "-i", clipPath, "-frames:v", "1", "-vf", `scale=${W}:-2`, "-q:v", "3", file]);
    if (r.code !== 0 || !fs.existsSync(file)) {
      errors.push(`frame extraction failed at ${t.toFixed(2)}s`);
      continue;
    }
    const img = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const st = frameStats(img.data, img.info.width, img.info.height, img.info.channels);
    frames.push({ t, lum: img.data.filter((_, idx) => idx % img.info.channels === 0) , st });
  }
  if (!frames.length) return { ok: false, errors: errors.length ? errors : ["no frames extracted"], metrics: {} };

  const early = frames[0], late = frames.slice(1);
  const metrics = {
    frames: frames.length,
    minLit: Math.min(...late.map((f) => f.st.litRatio)),
    minLitCells: Math.min(...late.map((f) => f.st.litCells)),
    maxSafeViolation: Math.max(...frames.map((f) => f.st.safeViolation)),
    maxBorderStrong: Math.max(...frames.map((f) => f.st.borderStrong)),
    maxContrast: Math.max(...frames.map((f) => f.st.maxContrast)),
    minStd: Math.min(...late.map((f) => f.st.std)),
    maxCold: Math.max(...frames.map((f) => f.st.coldRatio)),
  };

  for (const f of [early, ...late]) {
    if (f.st.std < 4 && f.st.mean < 4) errors.push(`empty/dark frame at ${f.t.toFixed(2)}s`);
    if (f.st.litRatio < 0.02) errors.push(`almost empty frame at ${f.t.toFixed(2)}s (lit ${(f.st.litRatio * 100).toFixed(0)}%)`);
  }
  for (const f of late) {
    if (f.st.litRatio < 0.05) errors.push(`frame at ${f.t.toFixed(2)}s is too empty: only ${(f.st.litRatio * 100).toFixed(0)}% lit pixels (need >5%)`);
    if (f.st.litRatio < 0.5) errors.push(`frame at ${f.t.toFixed(2)}s has too much empty space: ${((1 - f.st.litRatio) * 100).toFixed(0)}% empty (limit 50%)`);
    if (f.st.litCells < 2) errors.push(`frame at ${f.t.toFixed(2)}s has empty regions: lit pixels cover only ${f.st.litCells}/9 zones`);
    if (f.st.coldRatio > 0.05) errors.push(`frame at ${f.t.toFixed(2)}s has ${(f.st.coldRatio * 100).toFixed(1)}% cold (blue/cyan/purple) pixels (limit 5%)`);
  }
  if (metrics.maxContrast < 90) errors.push(`low contrast: strongest foreground/background difference is ${metrics.maxContrast.toFixed(0)} (need >= 90)`);
  for (const f of frames) {
    if (f.st.safeViolation > 0.6) errors.push(`content outside the safe area at ${f.t.toFixed(2)}s (${(f.st.safeViolation * 100).toFixed(1)}% of foreground pixels in the margin)`);
    if (f.st.borderStrong > 0.1) errors.push(`content clipped/touching the frame edge at ${f.t.toFixed(2)}s`);
  }
  const diffs = [];
  for (let i = 1; i < frames.length; i++) diffs.push(frameDiff(frames[0].lum, frames[i].lum));
  metrics.maxMotion = Math.max(...diffs);
  if (metrics.maxMotion < 4) errors.push(`no visible motion: frames barely change (diff ${metrics.maxMotion.toFixed(1)})`);

  fs.writeFileSync(path.join(checksDir, "check.json"), JSON.stringify({ ok: errors.length === 0, errors, metrics, samples }, null, 2));
  if (errors.length) log(`scene-check ${scene.id}: FAILED — ${errors.slice(0, 3).join(" | ")}`);
  else log(`scene-check ${scene.id}: ok (lit ${(metrics.minLit * 100).toFixed(0)}%, motion ${metrics.maxMotion.toFixed(0)})`);
  return { ok: errors.length === 0, errors, metrics };
}