// Storyboard schema: option normalization, strict normalization, validation, and deterministic repair.
// The brain (LLM or mock) must return JSON that passes validateStoryboard().
import { TEMPLATES } from './scenes.mjs';

const SITE_PHRASES = ["حرّك", "فكرتك تتحول", "من الفكرة إلى الريل", "جرّب حرّك", "ابدأ مجاناً", "استوديو حرّك", "@harrek"];

function stripSitePhrases(text) {
  if (typeof text !== 'string') return text;
  let result = text;
  for (const phrase of SITE_PHRASES) {
    result = result.replace(new RegExp(phrase, 'g'), '');
  }
  return result.trim();
}

export function normalizeOptions(opts) {
  const o = { ...(opts || {}) };
  if (o.cta === undefined) o.cta = '';
  if (o.language === undefined) o.language = 'ar';
  // strip site phrases from cta
  if (typeof o.cta === 'string') o.cta = stripSitePhrases(o.cta);
  return o;
}

export function normalizeStoryboard(sb, opts) {
  const o = normalizeOptions(opts);
  const lang = o.language || 'ar';
  const scenes = (sb.scenes || []).map((s, i) => {
    const scene = { ...s };
    if (scene.cta === undefined || scene.cta === null) scene.cta = '';
    if (typeof scene.cta === 'string') scene.cta = stripSitePhrases(scene.cta);
    if (scene.title) scene.title = stripSitePhrases(scene.title);
    if (scene.caption) scene.caption = stripSitePhrases(scene.caption);
    if (scene.kicker) scene.kicker = stripSitePhrases(scene.kicker);
    return scene;
  });
  return { ...sb, scenes, language: lang };
}

export function validateStoryboard(sb) {
  if (!sb || !Array.isArray(sb.scenes) || sb.scenes.length === 0) return false;
  for (const s of sb.scenes) {
    if (!s.template) return false;
  }
  return true;
}

export function repairStoryboard(sb, opts) {
  const o = normalizeOptions(opts);
  return normalizeStoryboard(sb, o);
}
