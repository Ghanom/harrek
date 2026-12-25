// Brain facade: plan → validate (with retries) → revise. Falls back to the mock provider when
// no OpenRouter key exists or the LLM path fails, and says so in the job notes.
import { getConfig } from "../env.mjs";
import { callOpenRouter } from "./openrouter.mjs";
import { mockRevise, deterministicPlan } from "./mock.mjs";
import { normalizeStoryboard, validateStoryboard, repairStoryboard, stripSitePhrases } from "./schema.mjs";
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
  if (typeof sb.title === "string") sb.title = stripSitePhrases(scrubText(sb.title));
  const _lastIdx = (sb.scenes || []).length - 1;
  for (const [i, sc] of (sb.scenes || []).entries()) {
    if (i !== _lastIdx) sc.cta = "";
    for (const k of ["headline", "subtext", "badge", "narration", "motion"]) {
      if (typeof sc[k] === "string") sc[k] = stripSitePhrases(scrubText(sc[k]));
    }
    if (typeof sc.cta === "string") sc.cta = scrubText(sc.cta);
    if (Array.isArray(sc.items)) sc.items = sc.items.map((x) => stripSitePhrases(scrubText(x)));
  }
  return sb;
}

export async function createPlan({ options, brand, reference, log = () => {} }) {
  const cfg = getConfig();
  if (!cfg.hasLLMKey) {
    // No OpenRouter credits: render a deterministic storyboard from the brief (fixed templates, no LLM).
    const sb = deterministicPlan(options, options?.brief);
    return { storyboard: sb, provider: "local", model: "deterministic-templates", notice: "تم التوليد بدون ذكاء اصطناعي (قوالب ثابتة).", retries: 0, notes: ["no OpenRouter key: deterministic templates used"], usage: null };
  }

  const messages = [
    { role: "system", content: systemPrompt() },
    { role: "user", content: userPrompt({ options, brand, reference }) },
  ];
  const notes = [];
  for (let attempt = 0; attempt <= MAX_SCHEMA_RETRIES; attempt++) {
    try {
      log(`brain: calling OpenRouter (attempt ${attempt + 1}/${MAX_SCHEMA_RETRIES + 1})`);
      const res = await callOpenRouter(messages, { temperature: attempt === 0 ? 0.6 : 0.35, maxTokens: 9000, timeoutMs: 90000, reasoningEffort: "off" });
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
        return { storyboard, provider: res.provider || "openrouter", model: res.model, notice: "", retries: attempt, notes, usage: res.usage };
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

  // Fall back to deterministic templates when LLM fails (rate limit, schema failure, etc.).
  log("brain: LLM failed to produce a valid storyboard; falling back to deterministic templates");
  const sb = deterministicPlan(options, options?.brief);
  return { storyboard: sb, provider: "local", model: "deterministic-templates", notice: "تم التوليد بدون ذكاء اصطناعي (قوالب ثابتة).", retries: 0, notes: notes.concat(["LLM failed: deterministic templates used"]), usage: null };
}

export async function revisePlan({ storyboard, failures, options, brand, reference, provider, log = () => {} }) {
  const cfg = getConfig();
  if (cfg.hasLLMKey && provider !== "local" && provider !== "mock" && provider !== "deterministic-templates") {
    const messages = [
      { role: "system", content: systemPrompt() },
      { role: "user", content: userPrompt({ options, brand, reference }) },
      { role: "assistant", content: reattachStoryboard(storyboard) },
      { role: "user", content: revisePrompt({ errors: failures, options }) },
    ];
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        const res = await callOpenRouter(messages, { temperature: 0.4, maxTokens: 9000, timeoutMs: 90000, reasoningEffort: "off" });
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
  // When layout diversity / scene similarity fails, the AI scenes are too similar;
  // switch to the deterministic template plan which guarantees distinct layouts.
  if (failures.some((f) => /تنوع|متمايزة|layout|similarity/i.test(String(f)))) {
    const sb = deterministicPlan(options, options?.brief);
    return { storyboard: sb, model: "deterministic-templates", note: "تم التبديل للقوالب الثابتة لضمان تنوع التخطيط." };
  }
  // Deterministic repair (mock provider or LLM revision failure).
  const repaired = mockRevise(storyboard, failures, options);
  return { storyboard: repaired, model: provider === "mock" ? "mock-storyboard" : "deterministic-repair", note: "تم إصلاح الـ storyboard آلياً بناءً على نتائج الفحص." };
}

export { repairStoryboard };
