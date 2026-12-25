import { buildSkillContext } from "../../lib/skills.mjs";
// Prompt builder for Harrek storyboard generation.
const SKILL_REFS = buildSkillContext("", 5000, "remotion");

export function systemPrompt() {
  return "You are a motion graphics storyboard generator. Return valid JSON only.\n\nREFERENCE SKILLS (Remotion):\n" + SKILL_REFS + "\n\nARABIC TEXT RULE: النص عربي RTL بخط عربي، وما يستعملش حروف إنجليزية وسط العربية بلا داعي.";
}

export function userPrompt(brief, opts) {
  const o = opts || {};
  const lang = o.language || 'ar';
  const langLine = lang === 'ar' ? 'اللغة: العربية' : lang === 'fr' ? 'Langue: Français' : lang === 'en' ? 'Language: English' : `اللغة: ${lang}`;
  return `Brief: ${brief}\n${langLine}\nDuration: ${o.duration || 10}s\nAspect: ${o.aspect || 'portrait'}\nColors: ${JSON.stringify(o.colors || {})}\nStyle: ${o.style || 'tech-neon'}\nCTA: ${o.cta || ''}\n`;
}

export function retryPrompt(errors) {
  return `The previous storyboard had errors: ${(errors || []).join(' | ')}. Please fix and return valid JSON.`;
}

export function revisePrompt({ errors, options }) {
  return `Revise the storyboard to fix: ${(errors || []).join(' | ')}.`;
}

export function reattachStoryboard(storyboard) {
  return JSON.stringify(storyboard || {});
}