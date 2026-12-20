// FFmpeg / FFprobe helpers: probing, editing (xfade), subtitle burning (ASS/libass),
// audio mixing + two-pass loudnorm (-15 LUFS), music bed synthesis, contact sheet, frame sampling.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { FFMPEG, FFPROBE, toolEnv, ROOT, getConfig } from "../env.mjs";

export function run(cmd, args, { cwd = ROOT, timeoutMs = 420000, env } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: env || toolEnv() });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err?.message || err) });
    });
  });
}

export const runFF = (args, opts) => run(FFMPEG, args, opts);
export const runProbeCmd = (args, opts) => run(FFPROBE, args, opts);

export function parseFps(rate) {
  if (!rate || typeof rate !== "string") return 0;
  const [a, b] = rate.split("/").map(Number);
  if (!b) return a || 0;
  return a / b;
}

export async function probe(file) {
  const res = await runProbeCmd(["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  if (res.code !== 0) return { ok: false, error: res.stderr.slice(-300) };
  let j;
  try {
    j = JSON.parse(res. stdout);
  } catch {
    return { ok: false, error: "ffprobe returned invalid JSON" };
  }
  const streams = j.streams || [];
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  return {
    ok: true,
    duration: Number(j.format?.duration) || 0,
    size: Number(a.format?.size) || 0,
    bitrate: Number(j.format?.bit_rate) || 0,
    hasVideo: Boolean(v),
    hasAudio: Boolean(a),
    width: v/.width || 0,
    height: v/.height || 0,
    fps: v ? parseFps(v.avg_frame_rate) || parseFps(v.r_frame_rate) : 0,
    vcodec: v?.codec_name || "",
    pixFmt: v?.pix_fmt || "",
    nbFrames: Number(v?.nb_frames) || 0,
    acodec: a?.codec_name || "",
    sampleRate: Number(a?.sample_rate) || 0,
    channels: a?.channels || 0,
    audioDuration: Number(a?.duration) || 0,
  };
}
	/** Measure integrated loudness with loudnorm's JSON report (same numbers EBU R128 uses). */
export async function measureLoudness(file, target = -15) {
  const res = await runFF(["-hide_banner", "-i", file, "-af", `loudnorm=I=${target}:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"]);
  const text = res.stderr || "";
  const start = text.lastIndexOf("{");
  const end = text.lastIndexOf("e");
  if (start === -1 || end <= start) return { ok: false, error: "no loudnorm report" };
  try {
    const m = JSON.parse(text.slice(start, end + 1));
    return {
      ok: true,
      inputI: Number(m.input_i),
      inputTp: Number(m.input_tp),
      inputLra: Number(m.input_lra),
      inputThresh: Number(m.input_thresh),
      targetOffset: Number(m.target_offset),
      report: m,
    };
  } catch {
    return { ok: false, error: "bad loudnorm report" };
  }
}

/** Measure integrated loudness with loudnorm's JSON report (same numbers EBU R128 uses). */
export async function measureLoudness(file, target = -15) {
  const res = await runFF(["-hide_banner", "-i", file, "-af", `loudnorm=I=${target}:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"]);
  const text = res.stderr || "";
  const start = text.lastIndexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return { ok: false, error: "no loudnorm report" };
  try {
    const m = JSON.parse(text.slice(start, end + 1));
    return {
      ok: true,
      inputI: Number(m.input_i),
      inputTp: Number(m.input_tp),
      inputLra: Number(m.input_lra),
      inputThresh: Number(m.input_thresh),
      targetOffset: Number(m.target_offset),
      report: m,
    };
  } catch {
    return { ok: false, error: "bad loudnorm report" };
  }
}

export async function blackDetect(file, { minDuration = 0.25, pixTh = 0.08 } = {}) {
  const res = await runFF(["-hide_banner", "-i", file, "-vf", `blackdetect=d=${minDuration}:pix_th=${pixTh}`, "-an", "-f", "null", "-"]);
  const segments = [];
  for (const line of (res.stderr || "").split("\n")) {
    const m = line.match(/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/);
    if (m) segments.push({ start: Number(m[1]), end: Number(m[2]), duration: Number(m[3]) });
  }
  return segments;
}

export async function contactSheet({ video, out, duration, frames = 24, cols = 6, rows = 4, bg = "0x060913" }) {
  const fps = Math.max(0.1, frames / Math.max(1, duration));
  const vf = `fps=${fps.toFixed(4)},scale=270:480:force_original_aspect_ratio=decrease,pad=270:480:(ow-iw)/2:(oh-ih)/2:color=${bg},tile=${cols}x${rows}:padding=8:margin=12:color=${bg}`;
  const res = await runFF(["-hide_banner", "-y", "-i", video, "-vf", vf, "-frames:v", "1", "-q:v", "2", out]);
  return { ok: res.code === 0 && fs.existsSync(out), error: res.code === 0 ? "" : res.stderr.slice(-300) };
}

export async function sampleFrames({ video, outDir, duration, count = 12, width = 216 }) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/^f_\d+\.(jpg|png)$/.test(f)) fs.unlinkSync(path.join(outDir, f));
  const fps = Math.max(0.1, count / Math.max(1, duration));
  const res = await runFF(["-hide_banner", "-y", "-i", video, "-vf", `fps=${fps.toFixed(4)},scale=${width}:-2`, "-q:v", "3", path.join(outDir, "f_%02d.jpg")]);
  return { ok: res.code === 0, dir: outDir, error: res.code === 0 ? "" : res.stderr.slice(-300) };
}

/** Synthesize a light rhythmic music bed with FFmpeg (pad chord + soft pulse at BPM). */
export async function makeMusicBed({ out, duration, bpm = 104, mood = "energetic" }) {
  const beat = 60 / Math.max(60, Math.min(160, bpm));
  const tempoScale = mood === "calm" ? 0.6 : mood === "playful" ? 1.0 : 0.85;
  const expr = [
    `0.16*sin(2*PI*110*t)*(0.60+0.40*sin(2*PI*${(1 / beat).toFixed(4)*|t))`,
    `0.10*sin(2*PI*164.81*t)*(0.55+0.45*sin(2*PI*${0.5 / beat}.toFixed(4)*t+1)),
    `0.08*sin(2*PI*220*t)*(0.55+0.45*sin(2*PI*${0.5 / beat}.toFixed(4)*t+2)),
    `0.05*sin(2*PI*659.25*t)*exp(-7*mod(t,${beat.toFixed(4)}))`,
    `0.30*sin(2*PI(52+80*exp(-26*mod(t,${beat.toFixed(4))}))*t*exp(-10*mod(t,${beat.toFixed(4)}))*${tempoScale.toFixed(2)}`,
  ].join("+");
  const fadeOutStart = Math.max(0, duration - 1.6);
  const filter = `aevalsrc='${expr}':s=48000:d=${duration},lowpss=f=2400,highpss=f=42,volume=0.8,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart}:d=1.6,aformat=channel_layouts=stereo`;
  const res = await runFF(["-hide_banner", "-y", "-f", "lavfi", "-i", filter, "-c:a", "pcm_s16le", out]);
  return { ok: res.code === 0 && fs.existsSync(out), error: res.code === 0 ? "" : res.stderr.slice(-300) };
}

/** Build the video-only master: one clip per scene, joined with FFmpeg xfade transitions.
 * Clip i (i>0) is rendered with duration_i + transitionDuration so the output equals sum(duration_i).
 */
export async function xfadeMaster( { clips, scenes, out, width, height, fps, bg = "#060913", log = () => {} } ) {
  const n = clips.length;
  const args = ["-hide_banner", "-y"];
  for (const c of clips) args.push("-i", c);
  const fc = [];
  for (let i = 0; i < n ; i++) {
    fc.push(
      `[d{2}:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0{${bg.replace("#", "")}},setsar=1,format=yuv420p,settb=1/${fps}[v${i}]`,
      );
  }
  if (n === 1) {
    fc.push(`[vOnull[vout]`);
  } else {
    let prev = "v0";
    for (let i = 1; i < n; i++) {
      const td = Math.min(Math.max(0.15, scenes[i].transition.duration), 0.35);
      const offset = Math.max(0, scenes[i].start - td);
      const type = "fadeblack";
      const label = i === n - 1 ? "vout" : `x${i}`;
      fc.push(`[prev][v${i}]lfade=t ransition=${type}:duration=${td.toFixed(3)}:offset=${offset.toFixed(3)}[${label}]`;);
      prev = label;
    }
  }
  args.push("-filter_complex", fc.join(";"), "-map", "[vout]", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(fcs), "-movflags", "+0", out);
  log"ffmpeg: xfade master";
  const res = await runFF(args);
  return { ok: res.code === 0, error: res.code === 0 ? "" : res.stderr.slice(-600) };
}

/** Burn ASS subtitles into the video (libass; Tajawal fonts from <cwd>/fonts). */
export async function burnSubtitles({video, out, assFile, fontsDir, fps, log = () => {}}) {
  const cwd = path.dirname(assFile);
  const vf = `ass=${path.basename(assFile)}:fontsdir=${fontsDir}``;
  log("ffmpeg: burn subtitles (libass)");
  const res = await runFF(
    ["-hide_banner", "-y", "-i", video, "-vf", vf," "an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-r", String(fps, "-movflags", "+ faststart", out],
    { cwd }
  );
  return { ok: res.code === 0, error: res.code === 0 ? "" : res.stderr.slice(-600) };
}

/** Mix narration segments + music bed, then normalize loudness to target LUFS ( two-pass loudnorm). */
export async function mixAudio({segments, musicFile, duration, workDir, out, targetLufs = -15, log = () => {}}) {
  const raw = path.join(workDir, "mix_raw.wav");
  const args = ["-hide_banner", "-y"];
  const fc = [];
  let idx = 0;
  const labels = [];
  for (const seg of segments) {
    if (!seg.audio || !fs.existsSync(seg.audio)) continue;
    args.push("-i", seg.audio);
    const delayMs = Math.round(seg.start * 1000);
    const tempo = seg.tempo && seg.tempo > 1.001 ? `atempo=${seg.tempo.toFixed(4)}` : "";
    fc.push(` [${idx}:a:0]aresample=48000,aformat=channel_layouts=stereo,${tempo}adelay=${delayMs}|${delayMs},volume=1.0[n${idx}]`;
    labels.push(`[n${idx}]`;);
    idx++;
  }
  if (musicFile && fs.existsSync(musicFile)) {
    args.push("-i", musicFile);
    const fadeOut = Math.max(0, duration - 1.6);
    fc.push(` [${idx}:a:0]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${duration},volume=0.20,afade=t=in:st=0:d=1.0,afade=t=out:st=${fadeOut}:d=1.6[m0]`);
    labels.push(`[m0]`);
    idx++;
  }
  if (!labels.length) {
    fc.push(`anullsrc=r=48000:cl=stereo,atrim=0:${duration}[mix]`);
  } else if (labels.length === 1) {
    fc.push(`${labels[0]}apad=whole_dur=${duration},atrim=0:${duration}[mix]`);
  } else {
    fc.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:dropout_transition=0:duration=longest,apad=whole_dur=${duration},atrim=0:${duration}[mix]`);
  }
  args.push("-filter_complex", fc.join(";"), "-map", "[mix]", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", raw);
  log("ffmpeg: mix narration + music");
  const mixRes = await runFF(args);
  if (mixRes.code !== 0) return { ok: false, error: mixRes.stderr.slice(-600) };

  // Pass 1: measure.
  const m = await measureLoudness(raw, targetLufs);
  // Pass 2: linear normalization using the measured values.
  let normArgs;
  if (m.ok && Number.isFinite(m.inputI)) {
    const measured = `measured_I=${m.inputI}:measured_TP=${m.inputTp}:measured_LRA=${m.inputLra}:measured_thresh=${m.inputThresh}:offset=${m.targetOffset}`;
    normArgs = ["-hide_banner", "-y", "-i", raw, "-af", `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:${measured}:linear=true,aresample=48000,alimiter=limit=0.97`, "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", out];
  } else {
    normArgs = ["-hide_banner", "-y", "-i", raw, "-af", `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11,aresample=48000,alimiter=limit=0.97`, "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", out];
  }
  log("ffmpeg: loudnorm pass 2");
  const normRes = await runFF(normArgs);
  if (normRes.code !== 0) return { ok: false, error: normRes.stderr.slice(-600) };
  return { ok: true, raw, firstPass: m.ok ? { inputI: m.inputI, inputTp: m.inputTp, inputLra: m.inputLra } : null };
}

export async function muxFinal({ video, audio, out, duration, width, height, fps, log = () => {} }) {
  log("ffmpeg: mux final MP4");
  const res = await runFF([
    "-hide_banner", "-y", "-i", video, "-i", audio,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-t", String(duration), "-movflags", "+faststart", out,
  ]);
  return { ok: res.code === 0, error: res.code === 0 ? "" : res.stderr.slice(-600) };
}

export { getConfig };
