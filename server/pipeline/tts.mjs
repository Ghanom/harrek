// Edge-TTS narration for Arabic (ar-DZ), word timings → SRT cues, optional auto-editor silence trim.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { ROOT, getConfig } from "../env.mjs";
import { probe } from "./ffmpeg.mjs";
import { buildSrt, buildCuesFromWords, estimateCuesFromText, srtToAss } from "./srt.mjs";

function run(cmd, args, { cwd = ROOT, timeoutMs = 240000, env } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: env || process.env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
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

function autoEditorBin() {
  const candidates = [
    path.join(os.homedir(), ".local", "bin", "auto-editor"),
    "/usr/local/bin/auto-editor",
    "/usr/bin/auto-editor",
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/** Trim leading/trailing silence of one narration file with auto-editor (if installed). */
async function trimWithAutoEditor(input, output) {
  const bin = autoEditorBin();
  if (!bin) return { ok: false, reason: "auto-editor غير مثبّت" };
  const res = await run(bin, [input, "--edit", "audio:threshold=3%", "--margin", "0.08sec", "-o", output], { timeoutMs: 60000 });
  if (res.code !== 0 || !fs.existsSync(output)) return { ok: false, reason: (res.stderr || res.stdout).slice(-200) };
  return { ok: true };
}

export async function synthesizeNarration({ jobDir, storyboard, options, brand, log = () => {} }) {
  const cfg = getConfig();
  const voice = options.voiceName || cfg.voice;
  const rate = brand?.voice?.rate || cfg.rate;
  const ttsDir = path.join(jobDir, "tts");
  fs.mkdirSync(ttsDir, { recursive: true });
  const warnings = [];
  const scenes = storyboard.scenes;
  if (!options.voice) {
    return { enabled: false, segments: [], srtPath: null, assPath: null, warnings: ["التعليق الصوتي معطّل"] };
  }

  // Write scene texts and call the Python edge-tts worker once (sequential requests inside).
  const textFiles = [];
  scenes.forEach((s, i) => {
    const p = path.join(ttsDir, `txt_${i + 1}.txt`);
    fs.writeFileSync(p, s.narration || "", "utf8");
    textFiles.push(p);
  });
  log(`tts: edge-tts ${voice} (${scenes.length} segments)`);
  const res = await run("python3", [path.join(ROOT, "server", "pipeline", "tts_worker.py"), ttsDir, voice, rate, ...textFiles], { timeoutMs: 240000 });
  if (res.code !== 0) warnings.push(`tts worker exit ${res.code}: ${(res.stderr || "").slice(-200)}`);


/** Captions that only repeat the scene headline add visual noise: drop exact full-headline echoes only. */
const normTxt = (v) => String(v || "").replace(/\*/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const dropEcho = (cues, headline) => {
  const head = normTxt(headline);
  if (!head) return cues;
  const filtered = cues.filter((c) => {
    const t = normTxt(c.text);
    return Boolean(t) && t !== head;
  });
  // Never drop every cue: keep at least the original cues for readability/subtitles.
  return filtered.length ? filtered : cues;
};

  const segments = [];
  const allCues = [];
  const usedAutoEditor = Boolean(options.autoEditor) && Boolean(autoEditorBin());
  let trimmedCount = 0;

  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const n = i + 1;
    const mp3 = path.join(ttsDir, `seg_${n}.mp3`);
    const metaPath = path.join(ttsDir, `seg_${n}.json`);
    let meta = { words: [], duration: 0 };
    try {
      if (fs.existsSync(metaPath)) meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    } catch {
      /* ignore */
    }
    if (!fs.existsSync(mp3) || fs.statSync(mp3).size < 500) {
      const err = meta.error || "no audio produced";
      warnings.push(`المشهد ${s.id}: فشل توليد الصوت (${String(err).slice(0, 120)})`);
      const cues = estimateCuesFromText(s.narration, { sceneStart: s.start, sceneDuration: s.duration });
      allCues.push(...dropEcho(cues, s.headline));
      segments.push({ sceneId: s.id, ok: false, error: String(err), words: [], start: s.start, cues });
      continue;
    }

    let audioPath = mp3;
    let words = (meta.words || []).map((w) => ({ text: w.text, start: Number(w.start), end: Number(w.end) }));
    let trimShift = 0;
    let trimNote = "";
    if (usedAutoEditor) {
      const trimmed = path.join(ttsDir, `seg_${n}_trim.wav`);
      const tr = await trimWithAutoEditor(mp3, trimmed);
      if (tr.ok) {
        const info = await probe(trimmed);
        if (info.duration > 0.4) {
          // Estimate the removed leading silence from the first word offset.
          const leadBefore = words.length ? words[0].start : 0;
          const ratio = info.duration / Math.max(0.1, meta.duration || info.duration);
          if (ratio > 0.5 && ratio < 1.05) {
            trimShift = leadBefore * (1 - ratio);
            words = words.map((w) => ({ ...w, start: Math.max(0, w.start - trimShift), end: Math.max(0.05, w.end - trimShift) }));
            audioPath = trimmed;
            trimmedCount++;
            trimNote = "قص الصمت (auto-editor)";
          }
        } else warnings.push(`المشهد ${s.id}: auto-editor أعطى ملفاً قصيراً جداً، تم الاحتفاظ بالصوت الأصلي`);
      } else warnings.push(`المشهد ${s.id}: auto-editor فشل (${tr.reason})`);
    }

    const info = await probe(audioPath);
    let audioDuration = info.duration || meta.duration || 0;
    // Fit narration into the scene: speed up by up to 1.28x, else allow slight overlap into next scene.
    const budget = Math.max(1.2, s.duration - 0.2);
    let tempo = 1;
    if (audioDuration > budget) tempo = Math.min(1.28, Math.max(1.0, audioDuration / budget));
    const played = audioDuration / tempo;
    if (played > s.duration + 0.3) {
      warnings.push(`المشهد ${s.id}: التعليق الصوتي (${played.toFixed(1)}s) أطول من المشهد (${s.duration}s)`);
    } else if (tempo > 1.001) {
      trimNote = [trimNote, `تسريع ${tempo.toFixed(2)}x`].filter(Boolean).join(" · ");
    }

    // Words on the scene timeline after tempo scaling.
    let sceneWords = words.map((w) => ({ text: w.text, start: w.start / tempo, end: w.end / tempo }));
    if (!sceneWords.length) {
      // No word boundaries from the service: spread words of the narration across the audio duration.
      const toks = String(s.narration).split(/\s+/).filter(Boolean);
      const total = toks.reduce((a, t) => a + t.length, 0) || 1;
      let t = 0.12;
      const speakSpan = Math.max(0.5, (meta.duration || audioDuration) / tempo - 0.2);
      sceneWords = toks.map((tok) => {
        const d = Math.max(0.12, (tok.length / total) * speakSpan);
        const w = { text: tok, start: t, end: t + d };
        t += d;
        return w;
      });
    }

    const cues = buildCuesFromWords(sceneWords, { sceneStart: s.start, sceneDuration: s.duration });
    allCues.push(...dropEcho(cues, s.headline));
    segments.push({
      sceneId: s.id,
      ok: true,
      audio: audioPath,
      start: s.start,
      tempo,
      duration: played,
      autoEditor: trimNote.includes("auto-editor"),
      trimNote,
      words: sceneWords,
      cues,
    });
  }

  // Sort cues by start and clamp overlaps across scene boundaries.
  allCues.sort((a, b) => a.start - b.start);
  for (let i = 0; i < allCues.length - 1; i++) {
    if (allCues[i].end > allCues[i + 1].start - 0.02) allCues[i].end = Math.max(allCues[i].start + 0.15, allCues[i + 1].start - 0.02);
  }
  allCues.forEach((c) => {
    c.end = Math.min(c.end, storyboard.totalDuration - 0.02);
    c.start = Math.max(0, c.start);
  });

  const srtText = allCues.length ? buildSrt(allCues) : "";
  const srtPath = path.join(jobDir, "subtitles.srt");
  fs.writeFileSync(srtPath, srtText, "utf8");
  const assPath = path.join(jobDir, "subtitles.ass");
  fs.writeFileSync(assPath, srtToAss(srtText, { width: options.width, height: options.height }), "utf8");

  return {
    enabled: true,
    voice,
    segments,
    cues: allCues,
    srtPath,
    assPath,
    autoEditorUsed: trimmedCount > 0,
    warnings,
  };
}
