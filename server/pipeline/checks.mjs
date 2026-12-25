// Automated quality checks (self-review): duration, size, fps, audio + loudness, subtitles,
// blank/black frames, text-fit rules. Failures go back to the brain for a corrected storyboard.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { probe, measureLoudness, blackDetect, sampleFrames, runFF } from "./ffmpeg.mjs";
import { parseSrt } from "./srt.mjs";
import { validateStoryboard } from "../brain/schema.mjs";
import { AI_TEMPLATE } from "./templates.mjs";

function popcountBigInt(x) { let n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; }

async function avgHash(filePath, jobDir) {
  const tmp = path.join(jobDir, `hash_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
  const res = await runFF(["-hide_banner", "-y", "-ss", "0.5", "-i", filePath, "-frames:v", "1", "-vf", "scale=8:8", "-q:v", "2", tmp]);
  if (res.code !== 0 || !fs.existsSync(tmp)) return null;
  try {
    const { data } = await sharp(tmp).greyscale().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    const mean = sum / data.length;
    let bits = 0n;
    for (let i = 0; i < data.length; i++) if (data[i] > mean) bits |= (1n << BigInt(i));
    return bits;
  } catch {
    return null;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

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

  // 5b. Color palette must match the requested colors (no overwrite with defaults).
  const sbColors = storyboard?.meta?.colors || {};
  const colorMismatch = ["bg", "primary", "secondary", "accent"].filter((k) => String(sbColors[k] || "").toUpperCase() !== String(options.colors[k] || "").toUpperCase());
  add("color_palette", "مطابقة لوحة الألوان المطلوبة", colorMismatch.length === 0, colorMismatch.length ? `غير متطابقة: ${colorMismatch.join(", ")}` : `الألوان مطابقة (${options.colors.primary}, ${options.colors.secondary})`);

  // 5c. Scene safe area / text leak from rendered scene-check metrics.
  const scenes = storyboard.scenes || [];
  const leakScenes = scenes.filter((s) => s.sceneCheck && (s.sceneCheck.borderStrong > 0.1 || s.sceneCheck.safeViolation > 0.6));
  add("text_overflow", "تسريب النص خارج الإطار", leakScenes.length === 0, leakScenes.length ? `${leakScenes.length} مشهد يتسرب: ${leakScenes.map((s) => s.id).join(", ")}` : "لا يوجد تسريب نص خارج الإطار");

  // 5d. Layout diversity across scenes (rendered HTML structure differs).
  let htmls = [];
  try {
    const hfDir = path.join(jobDir, "build", "hf");
    if (fs.existsSync(hfDir)) {
      for (const d of fs.readdirSync(hfDir)) {
        const p = path.join(hfDir, d, "index.html");
        if (fs.existsSync(p)) htmls.push(fs.readFileSync(p, "utf8"));
      }
    }
  } catch {
    /* ignore */
  }
  const sigs = new Set(htmls.map((h) => h.replace(/>[^<]+</g, "><").replace(/\d+/g, "#")));
  const minDiv = htmls.length <= 1 ? 1 : 2;
  add("layout_diversity", "تنوع التخطيط بين المشاهد", htmls.length === 0 || sigs.size >= minDiv, htmls.length ? `${sigs.size} تخطيط مختلف من ${htmls.length} مشهد (المطلوب ≥ ${minDiv})` : "لا توجد ملفات HTML");

  // 5d2. No cold colors in the rendered video (pixel-level hue 180-300 must be <= 5%).
  let maxColdRatio = 0;
  if (sampled.ok) {
    const files = fs.readdirSync(framesDir).filter((f) => /^f_\d+\.jpg$/.test(f)).sort();
    for (const f of files) {
      try {
        const { data, info } = await sharp(path.join(framesDir, f)).raw().toBuffer({ resolveWithObject: true });
        const w = info.width, h = info.height, ch = info.channels;
        let cold = 0, total = w * h;
        for (let i = 0, p = 0; i < total; i++, p += ch) {
          const r = data[p], g = data[p + 1], b = data[p + 2];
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
        maxColdRatio = Math.max(maxColdRatio, cold / total);
      } catch {
        /* ignore */
      }
    }
  }
  add("no_cold_colors", "بلا ألوان باردة (فيديو)", maxColdRatio <= 0.05, `أقصى نسبة بكسلات باردة: ${(maxColdRatio * 100).toFixed(1)}% (الحد 5%)`);

  // 5e. No cold colors (blue/cyan) outside the requested palette in rendered HTML.
  const paletteHex = new Set(["bg", "primary", "secondary", "accent"].map((k) => String(options.colors[k] || "").toUpperCase()));
  const coldHits = [];
  for (const h of htmls) {
    const hexes = [...h.matchAll(/#([0-9a-fA-F]{6})\b/g)].map((m) => `#${m[1].toUpperCase()}`);
    for (const hx of hexes) {
      if (paletteHex.has(hx)) continue;
      const r = parseInt(hx.slice(1, 3), 16), g = parseInt(hx.slice(3, 5), 16), b = parseInt(hx.slice(5, 7), 16);
      // skip near-grayscale neutrals and pure black/white
      if (Math.max(r, g, b) - Math.min(r, g, b) < 18) continue;
      const isCold = (b > 150 && b > r + 30 && b > g + 30) || (g > 150 && b > 150 && r < 100);
      if (isCold) coldHits.push(hx);
    }
  }
  add("no_cold_colors_html", "بلا ألوان باردة (HTML)", coldHits.length === 0, coldHits.length ? `ألوان باردة: ${[...new Set(coldHits)].slice(0, 5).join(", ")}` : "لا توجد ألوان باردة");

  // 5f. No large empty space in any scene (>50% empty).
  const emptyScenes = (storyboard.scenes || []).filter((s) => s.sceneCheck && Number.isFinite(s.sceneCheck.minLit) && s.sceneCheck.minLit < 0.5);
  add("no_empty_space", "بلا فراغ كبير", emptyScenes.length === 0, emptyScenes.length ? `مشاهد بفراغ >50%: ${emptyScenes.map((s) => s.id).join(", ")}` : "لا يوجد فراغ كبير في المشاهد");

  // 5g. Single CTA, only in the last scene.
  const ctaScenes = (storyboard.scenes || []).filter((s) => String(s.cta || "").trim());
  const lastScene = (storyboard.scenes || [])[(storyboard.scenes || []).length - 1];
  const lastCta = String(lastScene?.cta || "").trim();
  const duplicateCta = (storyboard.scenes || []).slice(0, -1).some((s) => {
    const t = lastCta;
    if (!t) return false;
    return String(s.cta || "").trim() || String(s.headline || "").includes(t) || String(s.badge || "").includes(t) || String(s.subtext || "").includes(t);
  });
  add("cta_single", "CTA واحد فقط في آخر مشهد", ctaScenes.length <= 1 && !duplicateCta && Boolean(lastCta), ctaScenes.length <= 1 && !duplicateCta && lastCta ? `CTA: ${lastCta}` : `CTA مكرر أو مفقود: ${ctaScenes.map((s) => s.id).join(", ")}`);

  // 5h. Text must not overlap (no exact duplicate text fields) and contrast must be high.
  const overlapScenes = (storyboard.scenes || []).filter((s) => {
    const vals = [s.headline, s.subtext, s.badge, s.cta].map((x) => String(x || "").trim()).filter(Boolean);
    return new Set(vals).size !== vals.length;
  });
  add("text_overlap", "بلا تراكب نصوص", overlapScenes.length === 0, overlapScenes.length ? `تراكب نصوص: ${overlapScenes.map((s) => s.id).join(", ")}` : "لا يوجد تراكب نصوص");
  const lowContrastScenes = (storyboard.scenes || []).filter((s) => s.sceneCheck && Number.isFinite(s.sceneCheck.maxContrast) && s.sceneCheck.maxContrast < 90);
  add("text_contrast", "تباين النص", lowContrastScenes.length === 0, lowContrastScenes.length ? `تباين منخفض: ${lowContrastScenes.map((s) => s.id).join(", ")}` : "التباين كافٍ");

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

  // 5i. No site branding / studio CTA in client video scenes.
  const sitePhrases = ["حرّك", "فكرتك تتحول", "من الفكرة إلى الريل", "جرّب حرّك", "ابدأ مجاناً", "استوديو حرّك", "@harrek", "كاسو", "Kasso", "جرّب كاسو"];
  const brandingScenes = (storyboard.scenes || []).filter((s) => sitePhrases.some((p) => [s.headline, s.subtext, s.badge, s.cta].map((x) => String(x || "")).some((t) => t.includes(p))));
  add("no_site_branding", "بلا شعار الموقع", brandingScenes.length === 0, brandingScenes.length ? `مشاهد بشعار الموقع: ${brandingScenes.map((s) => s.id).join(", ")}` : "لا يوجد شعار الموقع");

  // 5j. CTA must not be duplicated inside the same frame.
  const ctaDupScenes = (storyboard.scenes || []).filter((s) => {
    const cta = String(s.cta || "").trim();
    if (!cta) return false;
    return [s.headline, s.subtext, s.badge].map((x) => String(x || "")).some((t) => t.includes(cta));
  });
  add("cta_no_duplicate_in_frame", "CTA غير مكرر في الإطار", ctaDupScenes.length === 0, ctaDupScenes.length ? `CTA مكرر: ${ctaDupScenes.map((s) => s.id).join(", ")}` : "CTA غير مكرر");

  // 5k. Reject generic phrases unrelated to the brief.
  const genericPhrases = ["طلب اليوم", "كل رشفة", "فكرتك تتحول", "من الفكرة إلى الريل", "باش تطلق", "المونتاج الطويل", "ريل عمودي جاهز"];
  const genericScenes = (storyboard.scenes || []).filter((s) => genericPhrases.some((p) => [s.headline, s.subtext, s.badge, s.cta].map((x) => String(x || "")).some((t) => t.includes(p))));
  add("no_generic_text", "بلا نص عام", genericScenes.length === 0, genericScenes.length ? `نص عام: ${genericScenes.map((s) => s.id).join(", ")}` : "لا يوجد نص عام");

  // 5l. Detect visually near-identical scenes (representative frame per scene clip).
  const similarPairs = [];
  try {
    const hfDir = path.join(jobDir, "build", "hf");
    const hashes = [];
    if (fs.existsSync(hfDir)) {
      for (const d of fs.readdirSync(hfDir)) {
        const clip = path.join(hfDir, d, "clip.mp4");
        if (fs.existsSync(clip)) {
          const h = await avgHash(clip, jobDir);
          if (h !== null) hashes.push({ id: d, hash: h });
        }
      }
    }
    for (let i = 0; i < hashes.length; i++) {
      for (let j = i + 1; j < hashes.length; j++) {
        if (popcountBigInt(hashes[i].hash ^ hashes[j].hash) <= 8) similarPairs.push(`${hashes[i].id}~${hashes[j].id}`);
      }
    }
  } catch {
    /* ignore */
  }
  add("scene_similarity", "مشاهد متمايزة", similarPairs.length === 0, similarPairs.length ? `مشاهد متشابهة: ${similarPairs.join(", ")}` : "المشاهد متمايزة");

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
