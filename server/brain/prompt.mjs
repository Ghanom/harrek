// Prompt builder for Harrek storyboard generation.
export function userPrompt(brief, opts) {
  const o = opts || {};
  const lang = o.language || 'ar';
  const langLine = lang === 'ar' ? 'اللغة: العربية' : lang === 'fr' ? 'Langue: Français' : lang === 'en' ? 'Language: English' : `اللغة: ${lang}`;
  return `Brief: ${brief}\n${langLine}\nDuration: ${o.duration || 10}s\nAspect: ${o.aspect || 'portrait'}\nColors: ${JSON.stringify(o.colors || {})}\nStyle: ${o.style || 'tech-neon'}\nCTA: ${o.cta || ''}\n`;
}
