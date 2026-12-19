// Brain facade: plan → validate (with retries) → revise. Falls back to the mock provider when
// no OpenRouter key exists or the LLM path fails, and says so in the job notes.
import { getConfig } from "../env.mjs";
import { callOpenRouter } from "./openrouter.mjs";
import { mockPlan, mockRevise } from "./mock.mjs";
import { normalizeStoryboard, validateStoryboard, repairStoryboard } from "./schema.mjs";
import { systemPrompt, userPrompt, retryPrompt, revisePrompt, reattachStoryboard } from "./prompt.mjs";

const MAX_SCHEMA_RETRIES = 1; // initial call + 2 retries on invalid JSON / schema errors


const BANNED_WORDS = [/hyperframes/gi, /remotion/gi, /ffmpeg/gi, /edge-tts/gi, /openrouter/gi, /\bgsap\b/gi, /\breact\b/gi, /\bhtml\b/gi, /@harrek\.motion/gi];
function scrubText(t) {
  if (typeof t !== "string") return t;
  let s = t;
  for (const re of BANNED_WORDS) s = s.replace(re, " ");
  s = s.replace(/\s*\+\s*/g, " ").replace(/\(\s*\)/g, "").replace(/[\s\-_/]+([.!،,؟?])/g, "$1").replace(/\s{2,}/g, " ").trim();
  s = s.replace(/^[\s+\-_/]+/, "").replace(/[\s+\-_/]+$/, "");
  return s;
}
function scrubStoryboard(sb) {
  if (!sb || typeof sb !== "object") return sb;
  if (typeof sb.title === "string") sb.title = scrubText(sb.title);
  for (const sc of sb.scenes || []) {
    for (const k of ["headline", "subtext", "badge", "cta", "narration", "motion"]) {
      if (typeof sc[k] === "string") sc[k] = scrubText(sc[k]);
    }
    if (Array.isArray(sc.items)) sc.items = sc.items.map(scrubText);
  }
  return sb;
}

function noticeForMock() {
  return "لم يتم العثور على مفتاح OpenRouter (OPENROUTER_API_KEY). يعمل الاستوديو الآن بالمزوّد الوهمي (mock) بـ storyboard تجريبي. أضف المفتاح في ملف .env لتشغيل العقل الحقيقي.";
}

export async function createPlan({ options, brand, reference, log = () => {} }) {
  const cfg = getConfig();
  if (!cfg.hasOpenRouterKey) {
    log("brain: no OpenRouter key → mock provider");
    const storyboard = mockPlan(options);
    const errors = validateStoryboard(storyboard, options);
    if (errors.length) throw new Error(`mock storyboard failed validation: ${errors.join("; ")}`);
    return { storyboard, provider: "mock", model: "mock-storyboard", notice: noticeForMock(), retries: 0, notes: [] };
  }

  const messages = [
    { role: "system", content: systemPrompt() },
    { role: "user", content: userPrompt({ options, brand, reference }) },
  ];
  const notes = [];
  for (let attempt = 0; attempt <= MAX_SCHEMA_RETRIES; attempt++) {
    try {
      log(`brain: calling OpenRouter (attempt ${attempt + 1}/${MAX_SCHEMA_RETRIES + 1})`);
      const res = await callOpenRouter(messages, { temperature: attempt === 0 ? 0.6 : 0.35 });
      messages.push({ role: "assistant", content: JSON.stringify(res.data) });
      let storyboard;
      let errors;
      try {
        storyboard = scrubStoryboard(normalizeStoryboard(res.data, options));
        errors = validateStoryboard(storyboard, options);
      } catch (err) {
        errors = [`invalid storyboard structure: ${err.message}`];
        storyboard = null;
      }
      if (!errors.length) {
        return { storyboard, provider: "openrouter", model: res.model, notice: "", retries: attempt, notes, usage: res.usage };
      }
      notes.push(`attempt ${attempt + 1}: schema errors (${errors.length}) → ${errors.slice(0, 3).join(" | ")}`);
      log(`brain: schema validation failed (${errors.length} errors), retrying with corrections`);
      messages.push({ role: "user", content: retryPrompt(errors) });
    } catch (err) {
      notes.push(`attempt ${attempt + 1}: ${err.message}`);
      log(`brain: OpenRouter call failed: ${err.message}`);
      if (err.message?.includes("OPENROUTER_API_KEY")) break;
    }
  }

  // LLM path failed completely: keep the studio usable with the mock storyboard, clearly labelled.
  log("brain: LLM failed → falling back to mock storyboard");
  const storyboard = mockPlan(options);
  return {
    storyboard,
    provider: "mock",
    model: "mock-storyboard",
    notice: `تعذّر الحصول على storyboard صالح من OpenRouter (${cfg.model}). تم استخدام الـ mock مؤقتاً. آخر خطأ: ${notes[notes.length - 1] || "غير معروف"}`,
    retries: MAX_SCHEMA_RETRIES,
    notes,
  };
}

export async function revisePlan({ storyboard, failures, options, brand, reference, provider, log = () => {} }) {
  const cfg = getConfig();
  if (provider === "openrouter" && cfg.hasOpenRouterKey) {
    const messages = [
      { role: "system", content: systemPrompt() },
      { role: "user", content: userPrompt({ options, brand, reference }) },
      { role: "assistant", content: reattachStoryboard(storyboard) },
      { role: "user", content: revisePrompt({ errors: failures, options }) },
    ];
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        const res = await callOpenRouter(messages, { temperature: 0.4 });
        messages.push({ role: "assistant", content: JSON.stringify(res.data) });
        const next = scrubStoryboard(normalizeStoryboard(res.data, options));
        const errors = validateStoryboard(next, options);
        if (!errors.length) return { storyboard: next, model: res.model, note: "أعاد الموديل توليد الـ storyboard بعد فشل الفحص." };
        messages.push({ role: "user", content: retryPrompt(errors) });
      } catch (err) {
        log(`brain: revision call failed: ${err.message}`);
        break;
      }
    }
  }
  // Deterministic repair (mock provider or LLM revision failure).
  const repaired = mockRevise(storyboard, failures, options);
  return { storyboard: repaired, model: provider === "mock" ? "mock-storyboard" : "deterministic-repair", note: "تم إصلاح الـ storyboard آلياً بناءً على نتائج الفحص." };
}

export { repairStoryboard };
