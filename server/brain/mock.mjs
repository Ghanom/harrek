// Mock brain: a deterministic demo storyboard for «حرّك» so the full studio works without an API key.
// Tone: white Algerian Darja in the hook/result scenes, simplified MSA in explainer scenes.
// Also implements deterministic revision used by the self-check loop.
import { normalizeStoryboard, repairStoryboard, validateStoryboard, narrationLimit } from "./schema.mjs";

const LIBRARY = {
  hook_cube: {
    role: "hook",
    template: "hook_cube",
    badge: "العرض",
    headline: "واش راك تستنى باش تطلق فيديو؟",
    subtext: "الفكرة تتحول لفيديو احترافي.",
    narration: "واش راك تستنى باش تطلق فيديو بروفيسيونال؟",
    motion: "مكعب ثلاثي الأبعاد يدور في وسط الشاشة، ثم يصعد العنوان مع توهج الألوان.",
    transition: { type: "fade", duration: 0.45 },
    weight: 4.5,
  },
  kinetic_problem: {
    role: "problem",
    template: "kinetic_text",
    badge: "المشكلة",
    headline: "المونتاج الطويل *قتل* الأفكار",
    subtext: "ساعات في القص والتوقيت، والنتيجة ماشي ديما في المستوى.",
    narration: "ساعات كاملة في القص و التوقيت، و النتيجة ماشي ديما مليحة.",
    motion: "كلمات العنوان تتقافز واحدة واحدة من اليمين لليسار مع إبراز كلمة ملوّنة.",
    transition: { type: "slide", duration: 0.45 },
    weight: 5,
  },
  cards_features: {
    role: "feature",
    template: "cards_3d",
    badge: "المزايا",
    headline: "علاش هذا؟",
    subtext: "أربع أسباب تخلي النتيجة تبدو احترافية.",
    items: [
      "وصف واحد إلى Storyboard",
      "رندر احترافي",
      "صوت عربي وسابتايتل محروق",
      "فحص ذاتي قبل التسليم",
    ],
    narration: "اكتب واش حاب، و النظام يخطّط، يرندر، و يزيد الصوت و السابتايتل.",
    motion: "كاروسيل كروت ثلاثي الأبعاد يدور ببطء وكل كارت يبرز عند مروره.",
    transition: { type: "zoom", duration: 0.45 },
    weight: 5.5,
  },
  grid_steps: {
    role: "feature",
    template: "feature_grid",
    badge: "كيفاش يخدم",
    headline: "كيفاش يخدم؟",
    subtext: "أربع خطوات من الفكرة حتى الـ MP4.",
    items: ["الوصف إلى Storyboard", "توليد المشاهد بالكود", "رندر ودمج ومزج الصوت", "فحص وتصحيح تلقائي"],
    narration: "من الوصف للرندر للمونتاج، و آخر خطوة فحص ذاتي يصلّح الأخطاء.",
    motion: "شبكة 2×2 من الكروت تظهر تباعاً بحركة spring مع أرقام ملوّنة.",
    transition: { type: "wipe", duration: 0.45 },
    weight: 5.5,
  },
  stat_speed: {
    role: "proof",
    template: "stat_counter",
    badge: "السرعة",
    headline: "أسرع من المونتاج التقليدي",
    subtext: "من الفكرة الأولى إلى الريل الجاهز للنشر.",
    number: 10,
    prefix: "",
    suffix: "x",
    narration: "عشرة أضعاف أسرع من المونتاج التقليدي، بلا برامج مونتاج.",
    motion: "رقم كبير يتصاعد من الصفر إلى 10x داخل حلقة متوهجة تدور حوله.",
    transition: { type: "slide", duration: 0.45 },
    weight: 4.5,
  },
  quote_result: {
    role: "result",
    template: "quote_card",
    badge: "النتيجة",
    headline: "ريل جاهز للنشر",
    subtext: "1080×1920 · 30fps · صوت عربي · سابتايتل محروق",
    narration: "و في الأخير، ريل جاهز للنشر، بجودة احترافية.",
    motion: "كارت زجاجي بحدّ متدرّج يظهر مع اقتباس كبير وخط متحرك تحته.",
    transition: { type: "fade", duration: 0.45 },
    weight: 4.5,
  },
  kinetic_language: {
    role: "statement",
    template: "kinetic_text",
    badge: "اللغة",
    headline: "دارجة بيضاء… و*فصحى* مبسطة",
    subtext: "هوك ونتيجة قريبين من جمهورك، وشرح واضح للجميع.",
    narration: "دارجة بيضاء في الهوك و النتيجة، و فصحى مبسطة في الشرح.",
    motion: "كلمات العنوان تتبدّل بإيقاع سريع مع خط متحرك يمرّ تحت الكلمة المميزة.",
    transition: { type: "zoom", duration: 0.45 },
    weight: 5,
  },
  cta_final: {
    role: "cta",
    template: "result_cta",
    badge: "ابدأ الآن",
    headline: "الفكرة تاعك… تولي فيديو.",
    subtext: "اكتب الوصف وخلّي الباقي علينا.",
    narration: "الفكرة تاعك تولي فيديو. ابدأ الآن.",
    motion: "مكعب العلامة يدور فوق العنوان، ثم يظهر زر CTA نابض.",
    transition: { type: "fade", duration: 0.45 },
    weight: 5,
  },
};

const PLANS = {
  15: ["hook_cube", "kinetic_problem", "cards_features", "cta_final"],
  30: ["hook_cube", "kinetic_problem", "cards_features", "grid_steps", "quote_result", "cta_final"],
  45: ["hook_cube", "kinetic_problem", "cards_features", "grid_steps", "stat_speed", "quote_result", "kinetic_language", "cta_final"],
};

// Deterministic, no-LLM planner: builds a storyboard from the brief using fixed templates.
export function deterministicPlan(options, brief) {
  const b = String(brief || "").trim();
  const is3D = /(3\s*d|ثلاثي|بلندر|blender|space|فضاء|مكعب ذهبي|golden cube)/i.test(b);
  const chunks = b.split(/[\s،,\.؛;]+/).filter(Boolean);
  const headline = (b.slice(0, 44) || "فكرتك تتحول لفيديو").trim();
  const subtext = (chunks.slice(1, 6).join(" ").slice(0, 60) || "من الفكرة إلى الريل الجاهز").trim();
  const items = [];
  for (let i = 0; i < 4; i++) {
    const c = chunks.slice(i * 2, i * 2 + 2).join(" ");
    items.push((c || ["بدون مونتاج", "صوت عربي", "رندر سريع", "فحص ذاتي"][i]).slice(0, 26));
  }
  const rawItems = items.filter((x) => x.trim().length >= 2);
  while (rawItems.length < 3) rawItems.push(["بدون مونتاج", "صوت عربي", "رندر سريع", "فحص ذاتي"][rawItems.length]);

  const lib = {
    hook_cube: { role: "hook", template: "hook_cube", badge: "", headline, subtext, narration: headline, motion: "مكعب ثلاثي الأبعاد يدور وسط الشاشة، ثم يصعد العنوان مع توهج الألوان.", transition: { type: "fade", duration: 0.45 }, weight: 4.5 },
    kinetic_problem: { role: "problem", template: "kinetic_text", badge: "المشكلة", headline: `*${(chunks[0] || "فكرة").slice(0, 18)}* ${subtext.slice(0, 24)}`.slice(0, 44), subtext, narration: subtext, motion: "كلمات العنوان تتقافز واحدة واحدة من اليمين لليسار.", transition: { type: "slide", duration: 0.45 }, weight: 5 },
    cards_features: { role: "feature", template: "cards_3d", badge: "", headline: "المزايا".slice(0, 26), subtext: "أربع أسباب تخلي النتيجة تبدو احترافية.", items: rawItems.slice(0, 4), narration: "اكتب واش حاب، و النظام يخطّط، يرندر، و يزيد الصوت وedb7a8c7c8e0f3d2b1a09876543210fedcba9876543210fedcba9876543210f", motion: "كاروسيل كروت ثلاثي الأبعاد يدور ببطء.", transition: { type: "zoom", duration: 0.45 }, weight: 5.5 },
    grid_steps: { role: "feature", template: "feature_grid", badge: "كيفاش يخدم", headline: "كيفاش يخدم؟".slice(0, 26), subtext: "أربع خطوات من الفكرة حتى الـ MP4.", items: rawItems.slice(0, 4), narration: "من الوصف للرندر للمونتاج، و آخر خطوة فحص ذاتي.", motion: "شبكة 2×2 من الكروت تظهر تباعاً.", transition: { type: "wipe", duration: 0.45 }, weight: 5.5 },
    stat_speed: { role: "proof", template: "stat_counter", badge: "السرعة", headline: "أسرع من المونتاج التقليدي", subtext, number: 10, prefix: "", suffix: "x", narration: "عشرة أضعاف أسرع من المونتاج التقليدي.", motion: "رقم كبير يتصاعد.", transition: { type: "slide", duration: 0.45 }, weight: 4.5 },
    quote_result: { role: "result", template: "quote_card", badge: "النتيجة", headline: headline.slice(0, 42), subtext, narration: "و في الأخير، ريل عمودي جاهز للنشر.", motion: "كارت زجاجي بحدّ متدرّج.", transition: { type: "fade", duration: 0.45 }, weight: 4.5 },
    cta_final: { role: "cta", template: "result_cta", badge: "ابدأ الآن", headline: "النتيجة".slice(0, 26), subtext: "اكتب الوصف وخلّي الباقي علينا.", cta: options.cta, narration: "النتيجة جاهزة للنشر.", motion: "مكعب العلامة يدور فوق العنوان.", transition: { type: "fade", duration: 0.45 }, weight: 5 },
  };
  const planKeys = is3D
    ? (options.duration <= 15 ? ["kinetic_problem", "cards_features", "quote_result", "cta_final"] : options.duration <= 30 ? ["kinetic_problem", "cards_features", "grid_steps", "quote_result", "cta_final"] : ["kinetic_problem", "cards_features", "grid_steps", "stat_speed", "quote_result", "cta_final"])
    : (options.duration <= 15 ? ["hook_cube", "kinetic_problem", "cards_features", "cta_final"] : options.duration <= 30 ? ["hook_cube", "kinetic_problem", "cards_features", "grid_steps", "quote_result", "cta_final"] : ["hook_cube", "kinetic_problem", "cards_features", "grid_steps", "stat_speed", "quote_result", "cta_final"]);
  const items2 = planKeys.map((k) => ({ ...lib[k] }));
  const weightSum = items2.reduce((a, s) => a + s.weight, 0);
  const raw = {
    title: `${options.cta || "فيديو"}`.slice(0, 40),
    music: { enabled: options.music, mood: "energetic", bpm: 104 },
    scenes: items2.map((s) => ({ ...s, duration: Number(((s.weight / weightSum) * options.duration).toFixed(2)), cta: s.template === "result_cta" ? options.cta : s.cta })),
  };
  const sb = normalizeStoryboard(raw, options);
  const trim = (text, max) => { if (text.length <= max) return text; const words = text.split(" "); let out = ""; for (const w of words) { const next = out ? `${out} ${w}` : w; if (next.length > max) break; out = next; } return out.replace(/[،,.]+$/, "") || text.slice(0, max); };
  for (const s of sb.scenes) { const lim = Math.max(8, narrationLimit(s.duration)); s.narration = trim(s.narration, lim); }
  return sb;
}

export function mockPlan(options) {
  const keys = PLANS[options.duration] || PLANS[30];
  const items = keys.map((k) => ({ ...LIBRARY[k] }));
  const weightSum = items.reduce((a, s) => a + s.weight, 0);
  const raw = {
    title: options.cta ? `${options.cta}` : "فيديو",
    music: { enabled: options.music, mood: "energetic", bpm: 104 },
    scenes: items.map((s) => ({
      ...s,
      duration: Number(((s.weight / weightSum) * options.duration).toFixed(2)),
      cta: s.template === "result_cta" ? (options.cta || "اطلب الآن") : undefined,
    })),
  };
  const sb = normalizeStoryboard(raw, options);
  // Short durations (15s) shrink scenes, so trim narrations to the speech budget of each scene.
  const trim = (text, max) => {
    if (text.length <= max) return text;
    const words = text.split(" ");
    let out = "";
    for (const w of words) {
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
