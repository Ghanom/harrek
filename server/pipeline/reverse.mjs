// Reverse mode: analyze an uploaded video, then rebuild it as a Harrek motion video
// with the same shot timings, extracted colors, and (when available) OCR text.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, toolEnv } from "../env.mjs";
import { engineOf } from "./templates.mjs";
import { createPlan } from "../brain/index.mjs";
import { normalizeStoryboard, narrationLimit } from "../brain/schema.mjs";

function trimText(text, max) {
  const t = String(text || "").trim();
  if (t.length <= max) return t;
  const words = t.split(/\s+/);
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out || t.slice(0, max);
}

const TEMPLATE_POOL = ["kinetic_text", "quote_card", "cards_3d", "feature_grid", "stat_counter", "kinetic_text"];

// OCR from a busy frame is often junk (timecodes, stray latin). Keep only
// lines that look like real Arabic copy, and drop near-empty results.
function cleanOcr(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/[\u0640]+/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter((l) => !/^[\d\s:.%+/\\-]+$/.test(l))
    .filter((l) => (l.match(/[\u0600-\u06FF]/g) || []).length >= 3)
    .filter((l) => l.length >= 6);
  return lines.join("\n");
}

// Keep the original rhythm, but split very long shots so the copy keeps moving.
// Never make more scenes than the copy plan has: repeated headlines look cheap.
function paceShots(shots, totalDuration, limit = 0) {
  const total = totalDuration || shots.reduce((a, s) => a + (s.duration || 0), 0);
  let target = Math.max(3, Math.min(9, Math.round(total / 3.4)));
  if (limit > 0) target = Math.min(target, limit);
  let out = shots.map((s) => ({ ...s }));
  while (out.length < target) {
    let idx = 0;
    let longest = 0;
    out.forEach((s, i) => {
      const d = (s.end ?? 0) - (s.start ?? 0);
      if (d > longest) { longest = d; idx = i; }
    });
    if (longest < 2.4) break;
    const s = out[idx];
    const mid = Number((((s.start ?? 0) + (s.end ?? 0)) / 2).toFixed(3));
    const a = { ...s, end: mid, duration: Number((mid - (s.start ?? 0)).toFixed(3)) };
    const b = { ...s, start: mid, duration: Number(((s.end ?? 0) - mid).toFixed(3)) };
    out.splice(idx, 1, a, b);
  }
  while (limit > 0 && out.length > limit && out.length > 1) {
    let idx = 0;
    let shortest = Infinity;
    for (let i = 0; i < out.length - 1; i++) {
      const d = (out[i].end ?? 0) - (out[i].start ?? 0) + ((out[i + 1].end ?? 0) - (out[i + 1].start ?? 0));
      if (d < shortest) { shortest = d; idx = i; }
    }
    out[idx] = { ...out[idx], end: out[idx + 1].end, duration: Number(((out[idx + 1].end ?? 0) - (out[idx].start ?? 0)).toFixed(3)) };
    out.splice(idx + 1, 1);
  }
  return out.map((s, i) => ({ ...s, index: i }));
}

function chooseTemplate(i, total) {
  if (i === 0) return "hook_cube";
  if (i === total - 1) return "result_cta";
  return TEMPLATE_POOL[i % TEMPLATE_POOL.length];
}

function roleForTemplate(t) {
  if (t === "hook_cube") return "hook";
  if (t === "result_cta") return "cta";
  if (t === "stat_counter") return "proof";
  if (t === "quote_card") return "result";
  if (t === "cards_3d" || t === "feature_grid") return "feature";
  return "statement";
}

export async function buildReversePlan({ jobDir, attachment, options, brand, reference, log = () => {} }) {
  if (!attachment?.localPath || !fs.existsSync(attachment.localPath)) {
    throw new Error("reverse mode requires an uploaded video attachment");
  }
  const analysisDir = path.join(jobDir, "reverse-analysis");
  fs.mkdirSync(analysisDir, { recursive: true });
  log("reverse: analysing source video…");
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "analyze-video.mjs"), attachment.localPath, analysisDir], {
    stdio: "inherit",
    env: toolEnv(),
  });
  const analysis = JSON.parse(fs.readFileSync(path.join(analysisDir, "analysis.json"), "utf8"));
  fs.writeFileSync(path.join(jobDir, "analysis.json"), JSON.stringify(analysis, null, 2));

  // Colors from the source video (first shot).
  if (analysis?.shots?.[0]?.colors) {
    options.colors = { ...options.colors, ...analysis.shots[0].colors };
  }

  // Optional brain text plan, used only for copy when OCR is empty.
  let textPlan = null;
  if (String(options.brief || "").trim().length >= 4) {
    try {
      log("reverse: generating Arabic copy from description…");
      textPlan = await createPlan({ options, brand, reference, log });
    } catch (err) {
      log(`reverse: brain failed (${err.message}); using fallback copy`);
    }
  }

  const planScenes = Array.isArray(textPlan?.storyboard?.scenes) ? textPlan.storyboard.scenes.length : 0;
  const shots = paceShots(analysis.shots || [], Number(options.duration) || 0, planScenes);
  if (!shots.length) throw new Error("no shots detected in source video");

  const scenesRaw = shots.map((shot, i) => {
    const template = chooseTemplate(i, shots.length);
    const ocr = cleanOcr(shot.text);
    const srcScene = textPlan?.storyboard?.scenes?.[i % (textPlan.storyboard.scenes.length || 1)] || null;

    let headline = "";
    let subtext = "";
    let narration = "";
    let badge = "";
    let motion = "";

    // Copy comes from the description plan first: OCR text is only a fallback.
    if (srcScene && String(srcScene.headline || "").trim()) {
      headline = trimText(srcScene.headline || `مشهد ${i + 1}`, 44);
      subtext = trimText(srcScene.subtext || "", 64);
      narration = trimText(srcScene.narration || headline, narrationLimit(shot.duration || 3));
      badge = trimText(srcScene.badge || (i === 0 ? "فيديو أصلي" : ""), 24);
      motion = srcScene.motion || "حركة حرّك على توقيت المشهد الأصلي.";
    } else if (ocr) {
      const lines = ocr.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      headline = lines[0] ? trimText(lines[0], 44) : `مشهد ${i + 1}`;
      subtext = lines.slice(1).join(" ");
      subtext = trimText(subtext, 64);
      narration = trimText(ocr.replace(/\s+/g, " "), narrationLimit(shot.duration || 3));
      badge = i === 0 ? "فيديو أصلي" : "";
      motion = "حركة حرّك على توقيت المشهد الأصلي.";
    } else {
      headline = i === 0 ? "استعادة الفيديو" : i === shots.length - 1 ? "النتيجة" : `مشهد ${i + 1}`;
      headline = trimText(headline, 44);
      subtext = trimText(`${shot.duration.toFixed(1)} ث`, 64);
      narration = trimText(headline, narrationLimit(shot.duration || 3));
      badge = i === 0 ? "فيديو أصلي" : "";
      motion = "حركة حرّك على توقيت المشهد الأصلي.";
    }

    if (!headline) headline = `مشهد ${i + 1}`;

    const scene = {
      id: `s${i + 1}`,
      role: roleForTemplate(template),
      template,
      tool: engineOf(template),
      headline,
      subtext,
      badge,
      items: [],
      number: null,
      prefix: "",
      suffix: "",
      cta: "",
      narration,
      motion,
      transition: { type: ["fade", "slide", "zoom", "wipe"][i % 4], duration: 0.45 },
      duration: shot.duration,
      colors: { ...options.colors },
    };

    if (template === "cards_3d") {
      scene.items = ["مشهد أصلي", "حركة حرّك", "صوت عربي", "فحص ذاتي"].slice(0, 4);
    } else if (template === "feature_grid") {
      scene.items = ["تحليل المشهد", "كتابة النص", "رندر ودمج", "فحص ذاتي"];
    } else if (template === "stat_counter") {
      scene.number = Math.max(1, Math.round(shot.duration));
      scene.suffix = "s";
      if (!headline) scene.headline = "مدة المشهد";
    } else if (template === "result_cta") {
      scene.cta = options.cta || "جرّب حرّك دكا";
      if (!scene.narration) scene.narration = options.cta || "جرّب حرّك دكا";
    }
    return scene;
  });

  const raw = {
    title: textPlan?.storyboard?.title || "اعكس فيديو",
    music: textPlan?.storyboard?.music || { enabled: options.music, mood: "energetic", bpm: 104 },
    scenes: scenesRaw,
  };

  const sb = normalizeStoryboard(raw, options);
  // Ensure narration fits after frame scaling.
  for (const s of sb.scenes) {
    s.narration = trimText(s.narration || s.headline || "", Math.max(8, narrationLimit(s.duration)));
    if (s.template === "result_cta" && !s.cta) s.cta = options.cta || "جرّب حرّك دكا";
  }

  return {
    storyboard: sb,
    provider: textPlan?.provider || "mock",
    model: textPlan?.model || "reverse-analysis",
    notice: textPlan?.notice || "",
    notes: ["reverse mode: timings and colors taken from the source video"],
  };
}
