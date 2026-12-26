// Brand kit + Motion.md (shot order, timing, transitions) for Harrek.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../env.mjs";

const DEFAULT_KIT_PATH = path.join(ROOT, "brand", "harrek.brandkit.json");
const DEFAULT_TENANT = "00000000-0000-0000-0000-000000000000";
export const BRAND_DATA_DIR = path.join(ROOT, "data");

function safeTenant(tenantId) {
  const t = String(tenantId || DEFAULT_TENANT).trim();
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(t)) throw new Error("invalid tenant id");
  return t;
}

function tenantDir(tenantId) {
  const dir = path.join(BRAND_DATA_DIR, "tenants", safeTenant(tenantId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function brandKitPath(tenantId) { return path.join(tenantDir(tenantId), "brand.json"); }
export function referencesPath(tenantId) { return path.join(tenantDir(tenantId), "references.json"); }
export const CUSTOM_KIT_PATH = path.join(BRAND_DATA_DIR, "brand.json");
export const REFERENCES_PATH = path.join(BRAND_DATA_DIR, "references.json");

export function defaultBrand() {
  return JSON.parse(fs.readFileSync(DEFAULT_KIT_PATH, "utf8"));
}

export function loadBrand(tenantId) {
  const base = defaultBrand();
  const customPath = brandKitPath(tenantId);
  try {
    if (fs.existsSync(customPath)) {
      const custom = JSON.parse(fs.readFileSync(customPath, "utf8"));
      return {
        ...base,
        ...custom,
        colors: { ...base.colors, ...(custom.colors || {}) },
        fonts: { ...base.fonts, ...(custom.fonts || {}) },
        voice: { ...base.voice, ...(custom.voice || {}) },
        rules: Array.isArray(custom.rules) ? custom.rules : base.rules,
        isCustom: true,
      };
    }
  } catch {
    /* fall back to the default kit */
  }
  return { ...base, isCustom: false };
}

export function saveBrand(patch, tenantId) {
  const base = defaultBrand();
  const current = loadBrand(tenantId);
  const hex = /^#[0-9a-fA-F]{6}$/;
  const colors = { ...current.colors };
  for (const k of ["bg", "primary", "secondary", "accent", "text", "muted"]) {
    if (hex.test(String(patch?.colors?.[k] || ""))) colors[k] = String(patch.colors[k]).toUpperCase();
  }
  const rules = Array.isArray(patch?.rules)
    ? patch.rules.map((r) => String(r).replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 12).map((r) => r.slice(0, 200))
    : current.rules;
  const next = {
    name: String(patch?.name || base.name).slice(0, 40),
    nameEn: String(patch?.nameEn || base.nameEn).slice(0, 40),
    handle: String(patch?.handle || base.handle).slice(0, 40),
    tagline: String(patch?.tagline || base.tagline).slice(0, 80),
    colors,
    voice: {
      ...current.voice,
      tone: String(patch?.voice?.tone || current.voice.tone).slice(0, 300),
      ttsVoice: ["ar-DZ-IsmaelNeural", "ar-DZ-AminaNeural"].includes(patch?.voice?.ttsVoice) ? patch.voice.ttsVoice : current.voice.ttsVoice,
      rate: /^[+-]\d{1,3}%$/.test(String(patch?.voice?.rate || "")) ? patch.voice.rate : current.voice.rate,
    },
    rules,
  };
  const customPath = brandKitPath(tenantId);
  fs.mkdirSync(path.dirname(customPath), { recursive: true });
  fs.writeFileSync(customPath, JSON.stringify(next, null, 2));
  return loadBrand(tenantId);
}

export function resetBrand(tenantId) {
  try {
    const customPath = brandKitPath(tenantId);
    if (fs.existsSync(customPath)) fs.unlinkSync(customPath);
  } catch {
    /* ignore */
  }
  return loadBrand(tenantId);
}

// ---------- references (video or text) ----------
export function loadReferences(tenantId) {
  try {
    const p = referencesPath(tenantId);
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    /* ignore */
  }
  return [];
}

export function saveReference(ref, tenantId) {
  const refs = loadReferences(tenantId);
  refs.unshift(ref);
  const p = referencesPath(tenantId);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(refs.slice(0, 30), null, 2));
  return refs;
}

// ---------- Motion.md (format inspired by nexu-io/openmotion Motion.md, written from scratch) ----------
const ROLE_AR = {
  hook: "هوك",
  problem: "المشكلة",
  feature: "ميزة",
  solution: "الحل",
  proof: "دليل",
  result: "نتيجة",
  statement: "تصريح",
  cta: "دعوة لاتخاذ إجراء",
};
const ENGINE_AR = { hyperframes: "HyperFrames (HTML + GSAP)", remotion: "Remotion (React)" };
const TRANSITION_AR = { fade: "تلاشي", slide: "انزلاق", zoom: "تكبير", wipe: "مسح" };

export function buildMotionMd({ storyboard, brand, options, providerInfo }) {
  const lines = [];
  const fmt = (n) => Number(n).toFixed(2);
  lines.push(`# Motion.md — ${storyboard.title}`);
  lines.push("");
  lines.push("> ملف حركة يصف ترتيب المشاهد، التوقيت، الانتقالات والصوت. يستطيع أي وكيل أو محرّر إعادة إنتاج الفيديو منه.");
  lines.push("");
  lines.push("## 1. الهوية (Brand facts)");
  lines.push(`- الاسم: ${brand.name} (${brand.nameEn}) — ${brand.handle}`);
  lines.push(`- الوعد: ${brand.tagline}`);
  lines.push(`- الألوان: خلفية \`${options.colors.bg}\` · سماوي \`${options.colors.primary}\` · بنفسجي \`${options.colors.secondary}\` · برتقالي \`${options.colors.accent}\``);
  lines.push(`- الخطوط: ${brand.fonts.display} (عناوين) · ${brand.fonts.body} (نصوص)`);
  lines.push(`- نبرة الصوت: ${brand.voice.tone}`);
  lines.push("");
  lines.push("## 2. الفكرة (Story)");
  lines.push(`- الطلب: ${options.brief || "—"}`);
  lines.push(`- النمط: ${options.style} · المدة: ${options.duration}s · المقاس: ${options.width}×${options.height} @ ${options.fps}fps`);
  lines.push(`- العقل: ${providerInfo.provider === "gemini" ? `Gemini (${providerInfo.model})` : providerInfo.provider === "openrouter" ? `OpenRouter (${providerInfo.model})` : "mock (storyboard تجريبي)"}`);
  lines.push(`- عدد المشاهد: ${storyboard.scenes.length} · المحركات: ${storyboard.meta.engines.map((e) => ENGINE_AR[e] || e).join(" + ")}`);
  lines.push("");
  lines.push("## 3. ترتيب المشاهد (Shot order)");
  lines.push("");
  lines.push("| # | البداية | المدة | الإطارات | الدور | القالب | المحرك | النص المرئي | الانتقال إلى التالي |");
  lines.push("| - | - | - | - | - | - | - | - | - |");
  storyboard.scenes.forEach((s, i) => {
    const tr = i === storyboard.scenes.length - 1 ? "—" : `${TRANSITION_AR[s.transition.type] || s.transition.type} ${fmt(s.transition.duration)}s`;
    const visual = [s.headline, s.items?.length ? `[${s.items.join(" · ")}]` : ""].filter(Boolean).join(" ").replace(/\|/g, "/");
    lines.push(`| ${i + 1} | ${fmt(s.start)}s | ${fmt(s.duration)}s | ${s.frames} | ${ROLE_AR[s.role] || s.role} | \`${s.template}\` | ${s.tool} | ${visual} | ${tr} |`);
  });
  lines.push("");
  lines.push("## 4. التوقيت والإيقاع (Timing & pace)");
  lines.push(`- الإيقاع: ${storyboard.music.bpm} BPM · المزاج: ${storyboard.music.mood} · موسيقى خلفية: ${options.music ? "نعم" : "لا"}`);
  lines.push("- الهوك في أول ثانيتين: مكعب 3D يدور + عنوان واضح بلا صوت.");
  lines.push("- مدة كل مشهد محسوبة بإطارات كاملة (30fps) ومجموعها يساوي المدة المطلوبة بالضبط.");
  lines.push("");
  lines.push("## 5. الانتقالات (Transitions)");
  storyboard.scenes.forEach((s, i) => {
    if (i === 0) return;
    lines.push(`- بين المشهد ${i} و ${i + 1}: ${TRANSITION_AR[s.transition.type] || s.transition.type} (${fmt(s.transition.duration)}s) عبر FFmpeg xfade.`);
  });
  lines.push("");
  lines.push("## 6. الصوت (Sound)");
  lines.push(`- التعليق الصوتي: ${options.voice ? `edge-tts · ${options.voiceName || brand.voice.ttsVoice} · ${brand.voice.rate}` : "معطّل"}`);
  lines.push(`- السابتايتل: ${options.subtitles ? "SRT + محروق على الفيديو (ASS/libass)" : "معطّل"}`);
  lines.push(`- المستوى المستهدف: ${options.loudnessTarget ?? -15} LUFS (loudnorm على مرحلتين)`);
  storyboard.scenes.forEach((s, i) => {
    if (s.narration) lines.push(`- المشهد ${i + 1} (${fmt(s.start)}s): «${s.narration}»`);
  });
  lines.push("");
  lines.push("## 7. قواعد الإخراج (Invariants)");
  for (const rule of brand.rules || []) lines.push(`- ${rule}`);
  lines.push("- لا يظهر إطار أسود أو فارغ؛ كل النصوص داخل منطقة الأمان مع تصغير تلقائي للخط.");
  lines.push("- التحرير في FFmpeg: xfade للانتقالات، adelay لكل مقطع صوتي، amix، loudnorm.");
  lines.push("");
  lines.push("## 8. معايير المراجعة (Review)");
  lines.push("- contact sheet: `contact-sheet.jpg` · الفحوصات: `checks.json`");
  lines.push("- فحوصات آلية: المدة، المقاس، الـ fps، وجود الصوت، الـ LUFS، السابتايتل، الإطارات السوداء.");
  lines.push("");
  return lines.join("\n");
}
