// Deterministic fallback storyboard built from the CLIENT BRIEF.
// Used when OpenRouter is unavailable or its answer fails validation, so the studio keeps working
// and the video still talks about the client's subject (never about the studio itself).
import { normalizeStoryboard, repairStoryboard, validateStoryboard, narrationLimit } from "./schema.mjs";

const STOP_WORDS = new Set([
  "ريل", "فيديو", "فيديوهات", "ثانية", "ثواني", "عمودي", "أفقي", "مربع", "إعلان",
  "موشن", "جرافيك", "جرافيكس", "احترافي", "احترافية", "أسلوب", "بأسلوب", "مدة",
  "عنوان", "عربي", "كبير", "ثم", "مع", "في", "على", "من", "إلى", "و", "أو",
  "هذا", "هذه", "الذي", "التي", "خلفية", "لمسة", "لمسات", "نهاية", "الخاتمة", "خاتمة"
]);

function words(text) {
  return String(text || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[«»"'“”()\[\]{}]/g, " ")
    .split(/[\s،,.;:!؟?]+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

function topics(brief) {
  return words(brief).filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function clip(text, max) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s،,.;:\-]+$/, "");
}

function plan(options) {
  const brief = String(options.brief || "").trim();
  const keys = topics(brief);
  const subject = clip(keys.slice(0, 3).join(" "), 26) || "فكرتك";
  const line = clip(brief, 58) || subject;

  const hook = {
    role: "hook",
    template: "hook_cube",
    badge: "جديد",
    headline: subject,
    subtext: "شوف الفكرة تتحرك في ثوانٍ.",
    narration: `${subject}. شوف الفكرة تتحرك في ثواني.`,
    motion: "مكعب ثلاثي الأبعاد يدور ثم يصعد العنوان مع توهج دافي.",
    transition: { type: "fade", duration: 0.45 },
    weight: 4.5
  };
  const problem = {
    role: "statement",
    template: "kinetic_text",
    badge: "الفكرة",
    headline: `*${clip(subject, 18)}* في حركة`,
    subtext: line,
    narration: line,
    motion: "كلمات العنوان تظهر واحدة واحدة من اليمين لليسار مع إبراز الكلمة الملوّنة.",
    transition: { type: "slide", duration: 0.45 },
    weight: 5
  };
  const features = {
    role: "feature",
    template: "cards_3d",
    badge: "المزايا",
    headline: subject,
    subtext: "أربع نقاط تلخّص الفكرة.",
    items: ["جودة عالية", "ألوان متناسقة", "حركة سلسة", "رسالة واضحة"],
    narration: "جودة عالية، ألوان متناسقة، حركة سلسة، ورسالة واضحة.",
    motion: "كاروسيل كروت ثلاثي الأبعاد يدور ببطء وكل كارت يبرز عند مروره.",
    transition: { type: "zoom", duration: 0.45 },
    weight: 5.5
  };
  const steps = {
    role: "feature",
    template: "feature_grid",
    badge: "كيفاش",
    headline: "أربع خطوات واضحة",
    subtext: "من الفكرة حتى الفيديو الجاهز.",
    items: ["تحديد الفكرة", "ترتيب الرسالة", "حركة وصوت", "لمسة أخيرة"],
    narration: "من الفكرة، لترتيب الرسالة، للحركة والصوت، ولمسة أخيرة.",
    motion: "شبكة 2×2 من الكروت تظهر تباعاً مع أرقام ملوّنة.",
    transition: { type: "wipe", duration: 0.45 },
    weight: 5.5
  };
  const stat = {
    role: "proof",
    template: "stat_counter",
    badge: "النتيجة",
    headline: "رسالة تصل بسرعة",
    subtext: "أرقام واضحة وحركة تخلي الفكرة تثبت.",
    number: 3,
    prefix: "",
    suffix: "x",
    narration: "ثلاث مرات أسرع للوصول للجمهور.",
    motion: "رقم كبير يتصاعد داخل حلقة متوهجة.",
    transition: { type: "slide", duration: 0.45 },
    weight: 4.5
  };
  const quote = {
    role: "result",
    template: "quote_card",
    badge: "الخلاصة",
    headline: clip(brief, 36) || subject,
    subtext: "",
    narration: "",
    motion: "كارت زجاجي بحدّ متدرّج يظهر مع اقتباس كبير وخط متحرك تحته.",
    transition: { type: "fade", duration: 0.45 },
    weight: 4.5
  };
  const statement = {
    role: "statement",
    template: "kinetic_text",
    badge: "لمسة",
    headline: `*${clip(subject, 16)}* بأسلوب واضح`,
    subtext: "لغة بسيطة قريبة من جمهورك.",
    narration: "لغة بسيطة قريبة من جمهورك.",
    motion: "كلمات العنوان تتبدّل بإيقاع سريع مع خط متحرك.",
    transition: { type: "zoom", duration: 0.45 },
    weight: 5
  };
  const cta = {
    role: "cta",
    template: "result_cta",
    badge: "ابدأ الآن",
    headline: clip(subject, 24) + "… جاهز",
    subtext: "كل شيء واضح من أول نظرة.",
    narration: "الفكرة واضحة من أول نظرة.",
    motion: "مكعب العلامة يدور فوق العنوان ثم يظهر زر CTA نابض.",
    transition: { type: "fade", duration: 0.45 },
    weight: 5
  };

  const PLANS = {
    15: [hook, problem, features, cta],
    30: [hook, problem, features, steps, quote, cta],
    45: [hook, problem, features, steps, stat, quote, statement, cta]
  };
  return PLANS[options.duration] || PLANS[30];
}

export function mockPlan(options) {
  const items = plan(options).map((s) => ({ ...s, items: s.items ? [...s.items] : undefined }));
  const weightSum = items.reduce((a, s) => a + s.weight, 0);
  const raw = {
    title: clip(options.brief, 70) || "فيديو جديد",
    music: { enabled: options.music, mood: "energetic", bpm: 104 },
    scenes: items.map((s) => ({
      ...s,
      duration: Number(((s.weight / weightSum) * options.duration).toFixed(2)),
      cta: s.template === "result_cta" ? options.cta : undefined
    }))
  };
  const sb = normalizeStoryboard(raw, options);
  const trim = (text, max) => {
    if (!text || text.length <= max) return text;
    const parts = text.split(" ");
    let out = "";
    for (const w of parts) {
      const next = out ? `${out} ${w}` : w;
      if (next.length > max) break;
      out = next;
    }
    return out.replace(/[،,.]+$/, "") || text.slice(0, max);
  };
  for (const s of sb.scenes) {
    const lim = Math.max(8, narrationLimit(s.duration));
    s.narration = trim(s.narration, lim);
  }
  return sb;
}

export function mockRevise(storyboard, failures, options) {
  const repaired = repairStoryboard(storyboard, options);
  return repaired;
}

export function validate(sb, options) {
  return validateStoryboard(sb, options);
}
