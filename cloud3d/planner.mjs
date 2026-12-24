// Harrek 3D scene planner: turns one Arabic client brief into a Blender scene spec
// (warm brand palette, hero shape, motion, timings) plus the Arabic overlay copy
// that Remotion draws in the browser. No paid services and no fixed template:
// the same brief always gives the same spec, a different brief gives a different spot.
//
// Usage: node cloud3d/planner.mjs            (reads BRIEF, SECONDS, OUT_SPEC env or argv)
import fs from "node:fs";
import path from "node:path";

const BRIEF = (process.env.BRIEF || process.argv[2] || "").trim();
const SECONDS = Math.min(18, Math.max(4, Number(process.env.SECONDS) || 6));
const OUT_SPEC = process.env.OUT_SPEC || process.argv[3] || "out/spec.json";

// Warm palettes only (no blue, cyan or violet): every entry stays inside the brand family.
const PALETTES = {
  orange: { bg: "#0B0908", hero: "#FF6B2C", ring: "#E8B45A", accent: "#C24A2A", cream: "#F4EDE1", floor: "#1B1411" },
  gold: { bg: "#0C0A07", hero: "#E8B45A", ring: "#FF8A3D", accent: "#A85B1E", cream: "#FAF1DF", floor: "#1D1710" },
  coffee: { bg: "#0D0906", hero: "#B5652E", ring: "#E8B45A", accent: "#7A3E1D", cream: "#F6E9D6", floor: "#1E140E" },
  clay: { bg: "#0C0807", hero: "#C24A2A", ring: "#FFB066", accent: "#8A3218", cream: "#F8EDE0", floor: "#1D130F" },
  honey: { bg: "#0C0A06", hero: "#F0913A", ring: "#FFD08A", accent: "#B4541F", cream: "#FFF3E2", floor: "#1C1510" },
  sand: { bg: "#0D0B08", hero: "#D9A066", ring: "#FF7A3C", accent: "#9A5A2C", cream: "#FBF0E2", floor: "#1E1812" },
};

// Themes: keywords in the Arabic brief -> title, caption and a palette/shape preference.
const THEMES = [
  { id: "coffee", words: ["قهوة", "كافي", "كافيه", "كوفي", "مقهى", "اسبريسو", "كابتشينو"],
    titles: ["قهوة ياسمين"], captions: ["صباحك يبدا بريحة البن. طعم دافي وراحة في كل رشفة."], palettes: ["coffee", "clay"], shapes: ["ico_sphere", "torus", "cube"], kicker: "ياسمين", cta: "اطلبها اليوم" },
  { id: "food", words: ["مطعم", "أكل", "اكل", "بيتزا", "برغر", "برجر", "ساندويتش", "فطور", "غداء", "عشاء", "حلويات", "كيك", "حلا", "مخبزة", "خبز"],
    titles: ["مطعم 3D", "حلويات 3D", "أكل 3D"], captions: ["طبقك يبان قبل ما يطيب", "شهية تتولّد من البرومبت"], palettes: ["honey", "clay", "gold"], shapes: ["torus", "ico_sphere", "cube"] },
  { id: "car", words: ["سيارة", "سيارات", "كرهبة", "كراهب", "عربية", "دراجة", "شاحنة"],
    titles: ["سيارة 3D", "كراهب 3D"], captions: ["الجمال يتحرك في مشهد واحد", "لمعة الكرهبة تخرج من كلمة"], palettes: ["gold", "orange", "sand"], shapes: ["cube", "torus"] },
  { id: "realestate", words: ["عقار", "شقة", "فيلا", "دار", "عمارة", "أرض", "منزل", "سكن", "إيجار", "بيع"],
    titles: ["عقار 3D", "فيلا 3D", "دار 3D"], captions: ["الدار تتشاف قبل ما تبنى", "عقارك يتحول لمشهد"], palettes: ["sand", "gold", "orange"], shapes: ["cube", "torus"] },
  { id: "fashion", words: ["ملابس", "لباس", "فاشن", "قندورة", "حجاب", "أحذية", "صباط", "حقيبة", "محل ملابس"],
    titles: ["فاشن 3D", "ملابس 3D"], captions: ["الأناقة في حركة واحدة", "كولكشنك يتحرك"], palettes: ["clay", "sand", "gold"], shapes: ["torus", "cube"] },
  { id: "perfume", words: ["عطر", "عطور", "ريحة", "بارفان", "مسك", "عود"],
    titles: ["عطور 3D", "عطر 3D"], captions: ["الريحة تشاف وتتحرك", "عطرك يخرج من البرومبت"], palettes: ["gold", "coffee", "honey"], shapes: ["ico_sphere", "torus"] },
  { id: "fitness", words: ["رياضة", "قاعة", "جيم", "تدريب", "كمال", "لياقة", "بوكس"],
    titles: ["رياضة 3D", "قاعة 3D"], captions: ["الطاقة تبان في الصورة", "طاقة تتحرك قدامك"], palettes: ["orange", "clay"], shapes: ["ico_sphere", "cube"] },
  { id: "tech", words: ["تطبيق", "موقع", "شركة", "เทคโนโลยي", "برمجة", "رقمي", "منصة", "خدمة", "ستوديو", "وكالة"],
    titles: ["خدمة 3D", "تطبيق 3D", "رقمي 3D"], captions: ["خدمتك في مشهد ثلاثي الأبعاد", "الرقمي ولّا يتحرك"], palettes: ["orange", "gold"], shapes: ["cube", "torus"] },
  { id: "clinic", words: ["عيادة", "صيدلية", "طبيب", "دواء", "صحة", "أسنان", "تحليل"],
    titles: ["عيادة 3D", "صيدلية 3D"], captions: ["ثقة تبان من أول ثانية", "خدمة صحية بلمسة 3D"], palettes: ["sand", "honey"], shapes: ["ico_sphere", "cube"] },
  { id: "travel", words: ["سفر", "رحلة", "فندق", "تذاكر", "طيران", "سياحة", "أجازة", "اجازة"],
    titles: ["رحلة 3D", "سفر 3D"], captions: ["جو الرحلة في عشر ثواني", "السفر يبدا من البرومبت"], palettes: ["honey", "gold", "orange"], shapes: ["torus", "ico_sphere"] },
  { id: "education", words: ["مدرسة", "دورة", "تعليم", "تكوين", "جامعة", "كتاب", "درس"],
    titles: ["تكوين 3D", "دورة 3D"], captions: ["التعلم يبان أوضح في 3D", "درسك يتحول لمشهد"], palettes: ["gold", "sand"], shapes: ["cube", "ico_sphere"] },
  { id: "shop", words: ["محل", "متجر", "تخفيض", "سولد", "عرض", "سلعة", "سوق", "جمعة"],
    titles: ["عرض 3D", "محل 3D"], captions: ["العرض يجذب من أول نظرة", "تخفيض يتحرك قدامك"], palettes: ["orange", "honey", "clay"], shapes: ["cube", "torus"] },
];

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const brief = BRIEF || "إشهار 3D لعلامة جديدة";
const words = brief.replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
const normalized = words.toLowerCase();
const theme =
  THEMES.find((t) => t.words.some((w) => normalized.includes(w.replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase()))) ||
  { id: "general", titles: ["إشهار 3D", "علامة 3D"], captions: ["ثلاثي الأبعاد والعناوين والحركة في مشهد واحد", "فكرتك تتحرك من البرومبت"], palettes: ["orange", "gold", "honey", "sand"], shapes: ["cube", "torus", "ico_sphere"] };

const h = hash(brief);
const pick = (arr, n = 0) => arr[(h >>> (n * 3)) % arr.length];

// Honor explicit color/shape hints in the brief (Arabic/Darja/French).
const COLOR_HINTS = {
  ذهبي: "#E8B45A", gold: "#E8B45A", doré: "#E8B45A",
  أزرق: "#2563EB", زرقاء: "#2563EB", azul: "#2563EB", blue: "#2563EB", bleu: "#2563EB",
  أحمر: "#DC2626", red: "#DC2626", rouge: "#DC2626",
  أخضر: "#16A34A", green: "#16A34A", vert: "#16A34A",
  برتقالي: "#FF6B2C", orange: "#FF6B2C",
  أسود: "#0B0908", black: "#0B0908", noir: "#0B0908",
  أبيض: "#F4EDE1", white: "#F4EDE1", blanc: "#F4EDE1",
};
const SHAPE_HINTS = {
  مكعب: "cube", cube: "cube",
  كره: "ico_sphere", sphere: "ico_sphere", sphère: "ico_sphere",
  طوق: "torus", torus: "torus", anneau: "torus",
};
const briefLower = brief.toLowerCase();
// Detect "X على خلفية Y" pattern for background color.
const bgMatch = briefLower.match(/على\s+خلفية\s+(\S+)/);
let bgHint = null;
if (bgMatch) {
  const bgWord = bgMatch[1];
  for (const [kw, hex] of Object.entries(COLOR_HINTS)) {
    if (bgWord.includes(kw.toLowerCase())) { bgHint = hex; break; }
  }
}
// Detect hero color (first color mention that isn't the background).
let heroHint = null;
for (const [kw, hex] of Object.entries(COLOR_HINTS)) {
  if (briefLower.includes(kw.toLowerCase())) {
    // skip if this is the background color word
    if (bgMatch && bgMatch[1].includes(kw.toLowerCase())) continue;
    heroHint = hex; break;
  }
}
let shapeHint = null;
for (const [kw, sh] of Object.entries(SHAPE_HINTS)) {
  if (briefLower.includes(kw.toLowerCase())) { shapeHint = sh; break; }
}

let palette = PALETTES[pick(theme.palettes, 0)];
if (heroHint) {
  palette = { ...palette, hero: heroHint };
}
if (bgHint) {
  palette = { ...palette, bg: bgHint };
}
const shape = shapeHint || pick(theme.shapes, 1);
const title = pick(theme.titles, 2);
const caption = pick(theme.captions, 3);
const spinDir = (h >>> 9) % 2 === 0 ? 1 : -1;
const theme2 = [(h % 5) + 4][0]; // 4..8 beads
const variant = h % 3;

// Blend resolution and frame rate: keep a full CPU render under ~6 minutes on a free runner.
const clipFps = 12;
const clipFrames = clipFps * SECONDS;
const spec = {
  brief,
  theme: theme.id,
  seconds: SECONDS,
  fps: 24,
  clipFps,
  clipFrames,
  blender: {
    width: 540,
    height: 960,
    samples: 6,
    frameBudget: 2700,
  },
  palette,
  shape,
  spinDir,
  variant,
  beads: theme2,
  title,
  kicker: theme.kicker || "",
  caption,
  cta: theme.cta || "",
};

fs.mkdirSync(path.dirname(path.resolve(OUT_SPEC)), { recursive: true });
fs.writeFileSync(OUT_SPEC, JSON.stringify(spec, null, 2) + "\n");
console.log("HARREK3D_SPEC", JSON.stringify(spec));
