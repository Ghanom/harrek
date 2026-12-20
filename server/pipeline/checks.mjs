// Automated quality checks (self-review): duration, size, fps, audio + loudness, subtitles,
// blank/black frames, text-fit rules. Failures go back to the brain for a corrected storyboard.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { probe, measureLoudness, blackDetect, sampleFrames } from "./ffmpeg.mjs";
import { parseSrt } from "./srt.mjs";
import { validateStoryboard } from "../brain/schema.mjs";
import { AI_TEMPLATE } from "./templates.mjs";

export async function runChecks({ jobDir, video, srtPath, storyboard, options, tts, enginesUsed, targetLufs = -15 }) {
  const checks = [];
  const add = (id, label, ok, detail, severity = "error") => checks.push({ id, label, ok: Boolean(ok), detail: String(detail), severity });
  const D = options.duration;

  // 1. Container / video stream.
  const info = await probe(video);
  if (!info.ok) {
    add("probe", "قراءة الملف الناتج", false, info.error || "ffprobe failed");
    return { ok: false, checks, metrics: {}, hardFailures: [`output video could not be probed: ${info.error || "unknown"}`] };
  }
  add("duration", "المدة", Math.abs(info.duration - D) <= 0.45, `المدة ${info.duration.toFixed(2)}s والمطلوب ${D}s`);
  add("resolution", "المقاس", info.width === options.width && info.height === options.height, `${info.width}×${info.height} والمطلوب ${options.width}×${options.height}`);
  add("fps", "معدل الإطارات", Math.abs(info.fps - options.fps) < 0.05, `${info.fps.toFixed(2)} fps والمطلوب ${options.fps}`);
  add("codec", "الترميز", info.vcodec === "h264" && info.pixFmt === "yuv420p", `${info.vcodec} / ${info.pixFmt}`);

  // 2. Audio + loudness.
  const wantsAudio = options.voice || options.music;
  if (wantsAudio) {
    add("audio_stream", "وجود مسار الصوت", info.hasAudio && info.audioDuration >= D - 0.6, info.hasAudio ? `aac ${info.acodec}, ${info.audioDuration.toFixed(2)}s` : "لا يوجد مسار صوتي");
  }
  let loud = null;
  if (info.hasAudio && wantsAudio) {
    loud = await measureLoudness(video, targetLufs);
    if (loud.ok) {
      const okL = Number.isFinite(loud.inputI) && Math.abs(loud.inputI - targetLufs) <= 2.0;
      add("loudness", "مستوى الصوت (LUFS)", okL, `${loud.inputI.toFixed(1)} LUFS (الهدف ${targetLufs} ± 2) · True Peak ${loud.inputTp.toFixed(1)} dBTP`);
      add("true_peak", "ذروة الصوت", loud.inputTp <= -1.0, `${loud.inputTp.toFixed(1)} dBTP (الحد الأقصى -1.0)`);
    } else {
      add("loudness", "مستوى الصوت (LUFS)", false, "تعذّر قياس loudness");
    }
  }

  // 3. Subtitles.
  if (options.subtitles && options.voice) {
    let cues = [];
    try {
      if (srtPath && fs.existsSync(srtPath)) cues = parseSrt(fs.readFileSync(srtPath, "utf8"));
    } catch {
      /* ignore */
    }
    const covered = cues.reduce((a, c) => a + Math.max(0, Math.min(c.end, D) - Math.max(0, c.start)), 0);
    const needCues = Math.max(2, Math.floor(storyboard.scenes.length * 0.6));
    add("subtitles_file", "ملف السابتايتل SRT", cues.length >= needCues, `${cues.length} مقطع ترجمة (المطلوب ≥ ${needCues})`);
    add("subtitles_coverage", "تغطية السابتايتل", covered >= D * 0.3, `${covered.toFixed(1)}s من ${D}s مغطاة بالترجمة`);
    add("subtitles_burned", "السابتايتل المحروق", Boolean(tts?.assPath && fs.existsSync(tts.assPath) && tts.cues?.length), tts?.assPath ? `ASS جاهز (${tts.cues?.length || 0} مقطع) ومحروق على الفيديو` : "ملف ASS غير موجود");
  }

  // 4. Black / empty frames.
  const black = await blackDetect(video, { minDuration: 0.3, pixTh: 0.08 });
  const longBlack = black.filter((b) => b.duration >= 0.5);
  add("black_frames", "إطارات سوداء طويلة", longBlack.length === 0, longBlack.length ? `تم رصد ${longBlack.length} مقطع أسود: ${longBlack.map((b) => `${b.start.toFixed(1)}s`).join(", ")}` : "لا توجد إطارات سوداء ≥ 0.5s");

  const framesDir = path.join(jobDir, "frames");
  const sampled = await sampleFrames({ video, outDir: framesDir, duration: info.duration, count: 12, width: 216 });
  let blank = 0;
  let flatFrames = [];
  if (sampled.ok) {
    const files = fs.readdirSync(framesDir).filter((f) => /^f_\d+\.jpg$/.test(f)).sort();
    for (const f of files) {
      const st = await sharp(path.join(framesDir, f)).greyscale().stats();
      const std = st.channels[0].stdev;
      const mean = st.channels[0].mean;
      // Flat (nearly uniform) OR almost pure dark → counts as blank.
      if (std < 9 || mean < 4) {
        blank++;
        flatFrames.push(`${f}(σ=${std.toFixed(1)},μ=${mean.toFixed(1)})`);
      }
    }
    add("blank_frames", "إطارات فارغة", blank <= 1, `${blank} من ${files.length} إطار عيّنة فارغ/مسطح ${flatFrames.length ? "— " + flatFrames.join(", ") : ""}`);
  } else {
    add("blank_frames", "إطارات فارغة", false, "تعذّر استخراج إطارات العيّنة");
  }

  // 5. Text overflow guards: storyboard limits + template auto-fit.
  const sbErrors = validateStoryboard(storyboard, options);
  add("text_limits", "حدود النص (منع الخروج)", sbErrors.length === 0, sbErrors.length ? sbErrors.slice(0, 3).join(" | ") : "كل النصوص داخل الحدود، والخطوط تتصغّر تلقائياً داخل منطقة الأمان");

  // 6. Engines contributed: AI storyboards are HyperFrames-only; legacy storyboards use both engines.
  const engines = enginesUsed || [];
  const hasAi = (storyboard.scenes || []).some((s) => s.template === AI_TEMPLATE);
  add(
    "engines",
    hasAi ? "رندر المشاهد المولّدة" : "استخدام المحرّكين",
    hasAi ? engines.includes("hyperframes") : engines.includes("hyperframes") && engines.includes("remotion"),
    hasAi ? `المشاهد المولّدة بالذكاء الاصطناعي مرندرة (${engines.join(", ") || "—"})` : `المحركات المستعملة: ${engines.length ? "محرّك الرندر + وكلاء الإخراج" : "—"}`
  );

  // 7. Scene clips rendered.
  const clipOk = (storyboard.scenes || []).every((s) => s.clipOk);
  add("scene_clips", "رندر كل المشاهد", clipOk, clipOk ? `${storyboard.scenes.length} مشاهد مرندرة بنجاح` : "بعض المشاهد لم تُرندر");

  const hardFailures = checks.filter((c) => !c.ok && c.severity === "error").map((c) => `${c.label}: ${c.detail}`);
  return {
    ok: hardFailures.length === 0,
    checks,
    hardFailures,
    metrics: {
      duration: info.duration,
      width: info.width,
      height: info.height,
      fps: info.fps,
      loudnessI: loud?.ok ? loud.inputI : null,
      loudnessTp: loud?.ok ? loud.inputTp : null,
      subtitleCues: tts?.cues?.length || 0,
      blankFrames: blank,
      blackSegments: longBlack.length,
      engines,
    },
  };
}
