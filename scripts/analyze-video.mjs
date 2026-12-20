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
    const dist = Math.sqrt((sig[0]-prev[0])**2 + (sig[1]-prev[1])**2 + (sig[2]-prev[2])**2);
    if (dist > 28) {
      // refine to nearest 0.25s boundary already on step grid
      if (times.length === 0 || t - times[times.length - 1] >= 0.75) times.push(Number(t.toFixed(3)));
    }
    prev = sig;
  }
  return times;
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
  // Add color-based cuts as a fallback / complement.
  for (const t of colorCutTimes(video, duration)) times.push(t);

  // de-dupe close times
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
  // times: [0, t1, ..., duration]
  let shots = [];
  for (let i = 0; i < times.length - 1; i++) {
    shots.push({ start: times[i], end: times[i + 1] });
  }
  while (shots.length > maxShots && shots.length > 1) {
    // merge shortest adjacent pair
    let idx = 0;
    let best = Infinity;
    for (let i = 0; i < shots.length - 1; i++) {
      const combined = shots[i].end - shots[i].start + (shots[i + 1].end - shots[i + 1].start);
      if (combined < best) {
        best = combined;
        idx = i;
      }
    }
    shots[idx] = { start: shots[idx].start, end: shots[idx + 1].end };
    shots.splice(idx + 1, 1);
  }
  return shots.map((s, i) => ({ index: i, start: Number(s.start.toFixed(3)), end: Number((s.end).toFixed(3)), duration: Number((s.end - s.start).toFixed(3)) }));
}

function sampleFrame(video, time, outPath) {
  run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(Math.max(0, time)), "-i",  video, "-frames:v", "1", "-q:v", "3", outPath]);
  return fs.existsSync(outPath);
}

function dominantColors(video, time) {
  // Extract one 64x64 raw frame and bucket colors.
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
    const r = buf[i], gYbë6ÛÍœ…ªìrëS…ëh¢V¥­æÊ¶§NŠÞiÛazjÞiÛh¢Z.¶›­‰Ù-£^!NÜ~'¥vË]¢ëh}û·®vöwF‚â"ò†'•6E³%ÒÇÂ&W7E³%Ò’æ†W‚¢6†FR‡&–Ö'’Âc“°¢&WGW&â²&rÂ&–Ö'’Â6V6öæF'’Â66VçBÓ°§Ð ¦gVæ7F–öâ'VåFW76W&7B†g&ÖUF‚’°¢òò&WGW&ç2FW‡B÷"" ¢6öç7B&–âÒ'FW76W&7B#°¢G'’°¢W†V4f–ÆU7–æ2†&–âÂ²"Ò×fW'6–öâ%ÒÂ²7FF–ó¢&–væ÷&R"Ò“°¢Ò6F6‚°¢&WGW&â"#°¢Ð¢G'’°¢6öç7B÷WBÒW†V4f–ÆU7–æ2†&–âÂ¶g&ÖUF‚Â'7FF÷WB"Â"ÖÂ"Â&&¶Vær"Â"Ò×6Ò"Â#b%ÒÂ²Væ6öF–æs¢'WFc‚"ÂÖ„'VffW#¢#B¢#BÂF–ÖV÷WC¢3Ò“°¢&WGW&â7G&–ær†÷WBÇÂ""’çG&–Ò‚“°¢Ò6F6‚°¢&WGW&â"#°¢Ð§Ð ¦gVæ7F–öâÖ–â‚’°¢6öç7Bf–FVòÒ&ö6W72æ&we³%Ó°¢6öç7B÷WDF—"Ò&ö6W72æ&we³5ÒÇÂF‚æ¦ö–â‡&ö6W72æ7vB‚’Â&æÇ—6—2Ö÷WB"“°¢–b‚f–FVò’°¢6öç6öÆRæW'&÷"‚'W6vS¢æöFRæÇ—¦R×f–FVòæÖ§2Çf–FVóâÆ÷WDF—#â"“°¢&ö6W72æW†—Bƒ"“°¢Ð¢g2æÖ¶F—%7–æ2†÷WDF—"Â²&V7W'6—fS¢G'VRÒ“°¢6öç7B–æfòÒ&ö&R‡f–FVò“°¢6öç7BF–ÖW2ÒFWFV7E66VæUF–ÖW2‡f–FVòÂ–æfòæGW&F–öâ“°¢6öç7B6†÷G5&rÒÖW&vU6†÷G2‡F–ÖW2Â"“° ¢6öç7B6†÷G2Ò6†÷G5&ræÖ‚‡6‚’Óâ°¢6öç7BÖ–BÒ6‚ç7F'B²‡6‚æVæBÒ6‚ç7F'B’ò#°¢6öç7Bg&ÖW4F—"ÒF‚æ¦ö–â†÷WDF—"Â6†÷BÒG·6‚æ–æFW‚²Ö“°¢g2æÖ¶F—%7–æ2†g&ÖW4F—"Â²&V7W'6—fS¢G'VRÒ“°¢6öç7Bg&ÖUF–ÖW2Ò·6‚ç7F'B²ãRÂÖ–BÂÖF‚æÖ‚‡6‚ç7F'BÂ6‚æVæBÒã•Ó°¢6öç7Bg&ÖUF‡2ÒµÓ°¢6öç7Bö7%'G2ÒµÓ°¢f÷"†ÆWB’Ò²’Âg&ÖUF–ÖW2æÆVæwFƒ²’²²’°¢6öç7BgÒF‚æ¦ö–â†g&ÖW4F—"ÂbG¶’²Òæ§v“°¢–b‡6×ÆTg&ÖR‡f–FVòÂg&ÖUF–ÖW5¶•ÒÂg’’°¢g&ÖUF‡2çW6‚‡F‚ç&VÆF—fR†÷WDF—"Âg’“°¢6öç7BG‡BÒ'VåFW76W&7B†g“°¢–b‡G‡B’ö7%'G2çW6‚‡G‡B“°¢Ð¢Ð¢òòFRÖGWRô5"Æ–æW0¢6öç7B6VVâÒæWr6WB‚“°¢6öç7BÆ–æW2Òö7%'G2æ¦ö–â‚%Æâ"’ç7Æ—B‚õÇ#õÆâò’æÖ‚‡‚’Óâ‚çG&–Ò‚’’æf–ÇFW"„&ööÆVâ’æf–ÇFW"‚‡‚’Óâ°¢6öç7B²Ò‚çFôÆ÷vW$66R‚“°¢–b‡6VVâæ†2†²’’&WGW&âfÇ6S°¢6VVâæFB†²“°¢&WGW&âG'VS°¢Ò“°¢6öç7BFW‡BÒÆ–æW2æ¦ö–â‚%Æâ"“°¢6öç7B6öÆ÷'2ÒFöÖ–æçD6öÆ÷'2‡f–FVòÂÖ–B’ÇÂçVÆÃ°¢&WGW&â°¢–æFWƒ¢6‚æ–æFW‚À¢7F'C¢6‚ç7F'BÀ¢VæC¢6‚æVæBÀ¢GW&F–öã¢6‚æGW&F–öâÀ¢g&ÖW3¢g&ÖUF‡2À¢FW‡BÀ¢6öÆ÷'2À¢Ó°¢Ò“° ¢6öç7BæÇ—6—2Ò°¢f–FVó¢–æfòÀ¢6†÷G2À¢7&VFVDC¢æWrFFR‚’çFô•4õ7G&–ær‚’À¢Ó°¢6öç7B÷WDf–ÆRÒF‚æ¦ö–â†÷WDF—"Â&æÇ—6—2æ§6öâ"“°¢g2çw&—FTf–ÆU7–æ2†÷WDf–ÆRÂ¥4ôâç7G&–æv–g’†æÇ—6—2ÂçVÆÂÂ"’“°¢&ö6W72ç7FF÷WBçw&—FR„¥4ôâç7G&–æv–g’‡²ö³¢G'VRÂ÷WDF—"Â÷WDf–ÆRÂ6†÷G3¢6†÷G2æÆVæwF‚ÂGW&F–öã¢–æfòæGW&F–öâÒ’“°§Ð ¦Ö–â‚“°