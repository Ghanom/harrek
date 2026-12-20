#!/usr/bin/env node
// scripts/analyze-video.mjs
// Free, local video analysis used by the "reverse" mode.
// Outputs <outDir>/analysis.json and prints its path on stdout.
import fs from "node:fs";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { FFMPEG, FFPROBE } from "../server/env.mjs";

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 64 });
  return { code: r.status ?? -1, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function probe(video) {
  const r = run(FFPROBE, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", video]);
  if (r.code !== 0) throw new Error(`ffprobe failed: ${r.stderr.slice(-300)}`);
  const j = JSON.parse(r.stdout);
  const streams = j.streams || [];
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  const fpsStr = v?.avg_frame_rate || v?.r_frame_rate || "30/1";
  const [an, ad] = fpsStr.split("/").map(Number);
  const fps = ad ? an / ad : an || 30;
  return {
    duration: Number(j.format?.duration) || 0,
    fps,
    width: v?.width || 0,
    height: v?.height || 0,
    hasAudio: Boolean(a),
    vcodec: v?.codec_name || "",
    acodec: a?.codec_name || "",
  };
}

function frameSignature(video, time) {
  const args = ["-hide_banner", "-loglevel", "error", "-ss", String(Math.max(0, time)), "-i", video, "-frames:v", "1", "-vf", "scale=32:32", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"];
  let buf;
  try { buf = execFileSync(FFMPEG, args, { maxBuffer: 1024 * 1024 * 4 }); } catch { return null; }
  if (!buf || buf.length < 100) return null;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; n++; }
  if (!n) return null;
  return [r / n, g / n, b / n];
}

function colorCutTimes(video, duration) {
  const times = [];
  const step = 0.5;
  let prev = frameSignature(video, 0);
  for (let t = step; t < duration - 0.25; t += step) {
    const sig = frameSignature(video, t);
    if (!sig || !prev) { prev = sig || prev; continue; }
    const dist = Math.sqrt((sig[0] - prev[0]) ** 2 + (sig[1] - prev[1]) ** 2 + (sig[2] - prev[2]) ** 2);
    if (dist > 28) {
      if (times.length === 0 || t - times[times.length - 1] >= 0.75) times.push(Number(t.toFixed(3)));
    }
    prev = sig;
  }
  return times;
}

function grayFrame(video, time) {
  try {
    const buf = execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-ss", String(Math.max(0, time)), "-i", video, "-frames:v", "1", "-vf", "scale=32:32,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1024 * 1024 });
    return buf && buf.length >= 1024 ? buf : null;
  } catch {
    return null;
  }
}

function meanAbsDiff(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return s / Math.max(1, n);
}

function motionOfShot(video, shot) {
  const span = Math.max(0.2, shot.end - shot.start);
  const a = grayFrame(video, shot.start + span * 0.2);
  const b = grayFrame(video, shot.start + span * 0.5);
  const c = grayFrame(video, shot.start + span * 0.8);
  if (!a || !b || !c) return { score: 0, level: "unknown" };
  const score = Number(Math.max(meanAbsDiff(a, b), meanAbsDiff(b, c)).toFixed(2));
  const level = score < 2 ? "static" : score < 6 ? "low" : score < 14 ? "medium" : "high";
  return { score, level };
}

function colorDist(a, b) {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

// Heuristic: a gradual blend (fade/dissolve) changes the boundary frame relative to both
// neighbours, a hard cut jumps straight from one look to another.
function transitionType(video, cut, duration) {
  const a = frameSignature(video, Math.max(0, cut - 0.3));
  const b = frameSignature(video, cut);
  const c = frameSignature(video, Math.min(duration, cut + 0.3));
  if (!a || !b || !c) return "cut";
  const d1 = colorDist(a, b), d2 = colorDist(b, c), d3 = colorDist(a, c);
  if (d1 > 10 && d2 > 10 && d3 > Math.max(d1, d2) * 1.35) return "fade";
  return "cut";
}

function textLayout(video, time, imagePath, frameW, frameH) {
  const file = sampleFrame(video, time, imagePath) ? imagePath : null;
  if (!file) return null;
  const r = run("tesseract", [file, "stdout", "-l", "ara+eng", "--psm", "6", "tsv"]);
  if (r.code !== 0 || !r.stdout) return null;
  let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0, n = 0;
  for (const line of r.stdout.split(/\r?\n/)) {
    const p = line.split("\t");
    if (p.length < 12 || p[0] !== "5") continue;
    const conf = Number(p[10]);
    const text = String(p[11] || "").trim();
    if (!text || !(conf >= 40)) continue;
    const l = Number(p[6]), t = Number(p[7]), w = Number(p[8]), h = Number(p[9]);
    if (![l, t, w, h].every(Number.isFinite)) continue;
    x0 = Math.min(x0, l); y0 = Math.min(y0, t); x1 = Math.max(x1, l + w); y1 = Math.max(y1, t + h); n++;
  }
  if (!n || !frameW || !frameH) return null;
  const cx = (x0 + x1) / 2 / frameW, cy = (y0 + y1) / 2 / frameH;
  const v = cy < 0.36 ? "top" : cy > 0.64 ? "bottom" : "middle";
  const h = cx > 0.6 ? "right" : cx < 0.4 ? "left" : "center";
  return { position: `${v}-${h}`, box: [Number((x0 / frameW).toFixed(2)), Number((y0 / frameH).toFixed(2)), Number((x1 / frameW).toFixed(2)), Number((y1 / frameH).toFixed(2))] };
}

function detectSceneTimes(video, duration) {
  const r = run(FFMPEG, ["-hide_banner", "-i", video, "-vf", "select='gt(scene,0.25)',showinfo", "-an", "-f", "null", "-"]);
  const text = `${r.stdout}\n${r.stderr}`;
  const times = [0];
  const re = /pts_time:\s*([0-9.]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const t = Number(m[1]);
    if (Number.isFinite(t) && t > 0.25 && t < duration - 0.25) times.push(t);
  }
  for (const t of colorCutTimes(video, duration)) times.push(t);

  const out = [0];
  for (const t of times.sort((a, b) => a - b)) {
    if (t <= 0 || t >= duration) continue;
    if (t - out[out.length - 1] < 0.6) continue;
    out.push(t);
  }
  out.push(duration);
  return out;
}

function mergeShots(times, maxShots = 12) {
  const shots = [];
  for (let i = 0; i < times.length - 1; i++) {
    shots.push({ start: times[i], end: times[i + 1] });
  }
  while (shots.length > maxShots && shots.length > 1) {
    let idx = 0;
    let best = Infinity;
    for (let i = 0; i < shots.length - 1; i++) {
      const combined = shots[i].end - shots[i].start + (shots[i + 1].end - shots[i + 1].start);
      if (combined < best) { best = combined; idx = i; }
    }
    shots[idx] = { start: shots[idx].start, end: shots[idx + 1].end };
    shots.splice(idx + 1, 1);
  }
  return shots.map((s, i) => ({
    index: i,
    start: Number(s.start.toFixed(3)),
    end: Number(s.end.toFixed(3)),
    duration: Number((s.end - s.start).toFixed(3)),
  }));
}

function sampleFrame(video, time, outPath) {
  run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(Math.max(0, time)), "-i", video, "-frames:v", "1", "-q:v", "3", outPath]);
  return fs.existsSync(outPath) && fs.statSync(outPath).size > 0;
}

function hex(n) {
  const v = Math.max(0, Math.min(255, Math.round(n)));
  return v.toString(16).padStart(2, "0");
}

function rgbToHex(rgb) {
  return `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}`.toUpperCase();
}

function saturation(rgb) {
  const mx = Math.max(rgb[0], rgb[1], rgb[2]);
  const mn = Math.min(rgb[0], rgb[1], rgb[2]);
  return mx === 0 ? 0 : (mx - mn) / mx;
}

function luminance(rgb) {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function dominantColors(video, time) {
  const args = ["-hide_banner", "-loglevel", "error", "-ss", String(Math.max(0, time)), "-i", video, "-frames:v", "1", "-vf", "scale=64:64", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"];
  let buf;
  try {
    buf = execFileSync(FFMPEG, args, { maxBuffer: 1024 * 1024 * 16 });
  } catch {
    return null;
  }
  if (!buf || buf.length < 100) return null;
  const buckets = new Map();
  for (let i = 0; i + 2 < buf.length; i += 3) {
    const r = buf[i], g = buf[i + 1], b = buf[i + 2];
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const prev = buckets.get(key);
    if (prev) {
      prev[0] += r; prev[1] += g; prev[2] += b; prev[3] += 1;
    } else {
      buckets.set(key, [r, g, b, 1]);
    }
  }
  const total = buf.length / 3;
  const list = [...buckets.values()]
    .filter((v) => v[3] > 6)
    .map((v) => ({ rgb: [v[0] / v[3], v[1] / v[3], v[2] / v[3]], count: v[3] }))
    .sort((a, b) => b.count - a.count);
  if (!list.length) return null;
  return list.map((c) => ({ hex: rgbToHex(c.rgb), rgb: c.rgb, share: Number((c.count / total).toFixed(3)) }));
}

function pickPalette(colors, fallback) {
  const base = { bg: "#0B0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#C24A2A", ...(fallback || {}) };
  if (!Array.isArray(colors) || !colors.length) return base;
  const dark = [...colors].sort((a, b) => luminance(a.rgb) - luminance(b.rgb))[0];
  // Accents need real chroma: a dark, flat frame keeps the warm defaults
  // instead of turning the whole film black.
  const vivid = [...colors]
    .filter((c) => luminance(c.rgb) > 55 && luminance(c.rgb) < 225 && saturation(c.rgb) > 0.32)
    .sort((a, b) => saturation(b.rgb) * b.share - saturation(a.rgb) * a.share);
  const pick = vivid.length ? vivid : [];
  const used = new Set();
  const take = () => {
    for (const c of pick) {
      if (used.has(c.hex)) continue;
      used.add(c.hex);
      return c.hex;
    }
    return null;
  };
  const bg = luminance(dark.rgb) < 90 ? dark.hex : base.bg;
  used.add(bg);
  return {
    bg,
    primary: take() || base.primary,
    secondary: take() || base.secondary,
    accent: take() || base.accent,
  };
}

function ocrFrame(imagePath) {
  const langs = ["ara+eng", "eng"];
  for (const lang of langs) {
    const r = run("tesseract", [imagePath, "stdout", "-l", lang, "--psm", "6"]);
    if (r.code === 0 && r.stdout.trim()) {
      return r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n");
    }
  }
  return "";
}

function main() {
  const [video, outDir] = process.argv.slice(2);
  if (!video || !outDir) {
    console.error("usage: analyze-video.mjs <video> <outDir>");
    process.exit(2);
  }
  if (!fs.existsSync(video)) throw new Error(`video not found: ${video}`);
  fs.mkdirSync(outDir, { recursive: true });

  const info = probe(video);
  const times = detectSceneTimes(video, info.duration || 0);
  const shots = mergeShots(times, 12);

  const enriched = shots.map((shot) => {
    const span = Math.max(0.1, shot.end - shot.start);
    const at = (frac) => Number((shot.start + span * frac).toFixed(3));
    const moments = [at(0.15), at(0.5), Math.max(shot.start, at(0.85))];
    const frames = [];
    moments.forEach((t, k) => {
      const file = path.join(outDir, `shot-${shot.index + 1}-${k + 1}.jpg`);
      if (sampleFrame(video, t, file)) frames.push(path.basename(file));
    });
    const colors = dominantColors(video, moments[1]);
    const midFrame = frames[1] ? path.join(outDir, frames[1]) : null;
    const text = midFrame ? ocrFrame(midFrame) : "";
    const motion = motionOfShot(video, shot);
    const layout = textLayout(video, moments[1], path.join(outDir, `layout-${shot.index + 1}.jpg`), info.width, info.height);
    return {
      ...shot,
      frames,
      colors: pickPalette(colors, null),
      palette: colors ? colors.slice(0, 5).map((c) => c.hex) : [],
      text,
      motionScore: motion.score,
      motionLevel: motion.level,
      textPosition: layout?.position || null,
      textBox: layout?.box || null,
    };
  });

  // Style cues used by the AI scene generator to reproduce the reference feel.
  const shotDurations = enriched.map((s) => Number((s.duration || 0).toFixed(2)));
  const avgShot = shotDurations.length ? shotDurations.reduce((a, b) => a + b, 0) / shotDurations.length : 0;
  const pace = avgShot < 2.2 ? "fast" : avgShot < 4 ? "medium" : "slow";
  const motionScores = enriched.map((s) => s.motionScore || 0);
  const avgMotion = motionScores.length ? motionScores.reduce((a, b) => a + b, 0) / motionScores.length : 0;
  const motionLevel = avgMotion < 2 ? "static" : avgMotion < 6 ? "low" : avgMotion < 14 ? "medium" : "high";
  const transitions = enriched.map((s, i) => (i === 0 ? "cut" : transitionType(video, s.start, info.duration || 0)));
  const dominantTransition = (() => {
    const f = transitions.filter((t) => t === "fade").length;
    if (f === 0) return "cut";
    if (f >= transitions.length - 1) return "fade";
    return "mixed";
  })();
  const positions = enriched.map((s) => s.textPosition).filter(Boolean);
  const posCount = {};
  for (const p of positions) posCount[p] = (posCount[p] || 0) + 1;
  const dominantTextPosition = Object.entries(posCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const aspect = info.height > info.width ? "portrait" : info.width > info.height ? "landscape" : "square";
  const style = {
    aspect,
    rhythm: { avgShotSeconds: Number(avgShot.toFixed(2)), pace, shotDurations },
    motion: { average: Number(avgMotion.toFixed(2)), level: motionLevel },
    transitions: { types: transitions, dominant: dominantTransition },
    composition: { dominantTextPosition, textPositions: positions },
  };

  const analysis = {
    source: {
      file: path.basename(video),
      ...info,
      aspect,
    },
    shotCount: enriched.length,
    shots: enriched,
    style,
    text: enriched.map((s) => s.text).filter(Boolean).join("\n"),
    createdAt: new Date().toISOString(),
  };

  const outFile = path.join(outDir, "analysis.json");
  fs.writeFileSync(outFile, JSON.stringify(analysis, null, 2));
  console.log(outFile);
}

try {
  main();
} catch (err) {
  console.error(`analyze-video failed: ${err.message}`);
  process.exit(1);
}
