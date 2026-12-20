// Scene template library and engine map for Harrek.
// HyperFrames renders HTML + GSAP compositions; Remotion renders React compositions.
// Every template id maps to exactly one engine (the renderer that owns it).

export const TEMPLATES = {
  hook_cube: {
    engine: "hyperframes",
    roles: ["hook"],
    label: "هوك بمكعب 3D",
    description:
      "Opening hook. A 3D cube (brand colours, </> mark) spins in the centre, a short badge and a big Arabic headline + subtext animate in.",
    fields: ["headline (<= 44 chars, one or two lines)", "subtext (optional, <= 60 chars)", "badge (optional, <= 22 chars)"],
  },
  kinetic_text: {
    engine: "hyperframes",
    roles: ["problem", "statement", "feature"],
    label: "تايبوغرافي عربي حركي",
    description:
      "Kinetic typography: the headline is split into words that slam in one by one (RTL). Wrap up to two key words in *stars* to highlight them.",
    fields: ["headline (<= 42 chars, may use *word* for highlight)", "subtext (optional, <= 60 chars)", "badge (optional)"],
  },
  quote_card: {
    engine: "hyperframes",
    roles: ["proof", "statement", "result"],
    label: "كارت اقتباس / نتيجة",
    description: "Glass card with gradient border, big statement reveal, underline sweep and optional metric strip.",
    fields: ["headline (<= 40 chars)", "subtext (optional, <= 64 chars)", "badge (optional)"],
  },
  cards_3d: {
    engine: "remotion",
    roles: ["feature", "solution"],
    label: "كاروسيل كروت 3D",
    description: "3D card carousel in perspective. Needs 3 or 4 short items (each <= 24 chars). Camera rotates around the cards.",
    fields: ["headline (<= 26 chars)", "items (3-4 strings, each <= 24 chars)", "subtext (optional)"],
  },
  feature_grid: {
    engine: "remotion",
    roles: ["feature"],
    label: "شبكة ميزات / خطوات",
    description: "2x2 grid of numbered feature cards that pop in with springs. Needs 4 items (each <= 24 chars).",
    fields: ["headline (<= 26 chars)", "items (4 strings, each <= 24 chars)", "subtext (optional)"],
  },
  stat_counter: {
    engine: "remotion",
    roles: ["proof", "result"],
    label: "عداد أرقام",
    description: "A number counts up with an animated ring, plus label and subtext. Use for a bold metric.",
    fields: ["number (number, e.g. 10)", "prefix (optional, e.g. +, x)", "suffix (optional, e.g. x, ٪)", "headline (label, <= 34 chars)", "subtext (optional, <= 56 chars)"],
  },
  result_cta: {
    engine: "remotion",
    roles: ["cta", "result"],
    label: "نتيجة + CTA",
    description: "Closing scene: spinning brand cube, result headline, subtext, pulsing CTA pill button and the brand handle.",
    fields: ["headline (<= 34 chars)", "subtext (optional, <= 54 chars)", "cta (<= 26 chars, taken from the user's CTA field when present)"],
  },
  // AI scenes: HTML+CSS+GSAP written from scratch by the LLM scene generator (no fixed template).
  ai_scene: {
    engine: "hyperframes",
    roles: ["hook", "problem", "feature", "solution", "proof", "result", "statement", "cta"],
    ai: true,
    label: "مشهد مولّد بالذكاء الاصطناعي",
    description: "Self-contained HyperFrames composition generated from the brief (HTML + CSS + GSAP).",
    fields: [],
  },
};

// Legacy fixed templates stay only for old storyboardPath files; new jobs never pick them.
export const AI_TEMPLATE = "ai_scene";
export function isAiScene(scene) {
  return scene?.template === AI_TEMPLATE;
}
export const TEMPLATE_IDS = Object.keys(TEMPLATES);
export const LEGACY_TEMPLATE_IDS = TEMPLATE_IDS.filter((id) => !TEMPLATES[id].ai);
export const ENGINE_MAP = Object.fromEntries(Object.entries(TEMPLATES).map(([id, t]) => [id, t.engine]));

export function engineOf(template) {
  return TEMPLATES[template]?.engine || "remotion";
}

export function templateCatalogForPrompt() {
  return LEGACY_TEMPLATE_IDS.map((id) => {
    const t = TEMPLATES[id];
    return `- "${id}" [engine=${t.engine}] roles=${t.roles.join("/")} — ${t.description} Fields: ${t.fields.join("; ")}`;
  }).join("\n");
}
