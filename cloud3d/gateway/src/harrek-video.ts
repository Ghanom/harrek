// Harrek video handler for MCP gateway
export function is3D(brief: string): boolean {
  const lower = brief.toLowerCase();
  const keywords = ['3d', 'blender', 'cube', 'space', 'ثلاثي', 'مكعب', 'فضاء'];
  return keywords.some(k => lower.includes(k.toLowerCase()));
}

export function detectColorsFromBrief(brief: string): Record<string, string> {
  const colors: Record<string, string> = {};
  const lower = brief.toLowerCase();
  if (lower.includes('أزرق') || lower.includes('blue') || lower.includes('bleu')) colors.primary = '#2563EB';
  if (lower.includes('ذهبي') || lower.includes('gold') || lower.includes('doré')) colors.primary = '#E8B45A';
  if (lower.includes('أحمر') || lower.includes('red') || lower.includes('rouge')) colors.primary = '#DC2626';
  if (lower.includes('أخضر') || lower.includes('green') || lower.includes('vert')) colors.primary = '#16A34A';
  if (lower.includes('برتقالي') || lower.includes('orange')) colors.primary = '#FF6B2C';
  return colors;
}

export function detectStyle(brief: string): string {
  const lower = brief.toLowerCase();
  if (lower.includes('3d') || lower.includes('ثلاثي')) return '3d-cinematic';
  if (lower.includes('tech') || lower.includes('رقمي')) return 'tech-neon';
  return 'tech-neon';
}

export function detectLanguage(brief: string): string {
  if (/[\u0600-\u06FF]/.test(brief)) return 'ar';
  if (/\b(le|la|les|un|une|des)\b/i.test(brief)) return 'fr';
  return 'en';
}

export function parseColors(input: any): Record<string, string> {
  if (!input) return {};
  if (typeof input === 'string') {
    try { return JSON.parse(input); } catch { return {}; }
  }
  return input;
}

export function selectEngine(brief: string): string {
  return is3D(brief) ? 'render3d.yml' : 'render.yml';
}
