// AI-driven 3D scene planner.
import fs from "node:fs";
import path from "node:path";

const BRIEF = (process.env.BRIEF || process.argv[2] || "").trim();
const SECONDS = Math.min(18, Math.max(4, Number(process.env.SECONDS) || 6));
const OUT_SPEC = process.env.OUT_SPEC || process.argv[3] || "out/spec.json";
const OUT_DIR = path.dirname(path.resolve(OUT_SPEC));

const GEMINI_KEY = (process.env.GEMINI_API_KEY || "").trim();
const OPENROUTER_KEY = (process.env.OPENROUTER_API_KEY || "").trim();
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const GEMINI_FALLBACK = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.8-flash";
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "meta/muse-ember-1.1:free";
const OPENROUTER_FALLBACKS = (process.env.OPENROUTER_FALLBACK_MODELS || "z-ai/glm-5.3:free").split(",").map((s) => s.trim()).filter(Boolean);

const PALETTES = {
  orange: { bg: "#0B0908", hero: "#FF6B2C", ring: "#E8B45A", accent: "#C24A2A", cream: "#F4EDE1", floor: "#1B1411" },
  gold: { bg: "#0C0A07", hero: "#E8B45A", ring: "#FF8A3D", accent: "#A85B1E", cream: "#FAF1DF", floor: "#1D1710" },
  coffee: { bg: "#0D0906", hero: "#B5652E", ring: "#E8B45A", accent: "#7A3E1D", cream: "#F6E9D6", floor: "#1E140E" },
  clay: { bg: "#0C0807", hero: "#C24A2A", ring: "#FFB066", accent: "#8A3218", cream: "#F8EDE0", floor: "#1D130F" },
  honey: { bg: "#0C0A06", hero: "#F0913A", ring: "#FFD08A", accent: "#B4541F", cream: "#FFF3E2", floor: "#1C1510" },
  sand: { bg: "#0D0B08", hero: "#D9A066", ring: "#FF7A3C", accent: "#9A5A2C", cream: "#FBF0E2", floor: "#1E1812" },
};

function isCold(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hue = 0;
  if (max !== min) {
    if (max === r) hue = ((g - b) / (max - min)) % 6;
    else if (max === g) hue = (b - r) / (max - min) + 2;
    else hue = (r - g) / (max - min) + 4;
    hue = Math.round(hue * 60);
    if (hue < 0) hue += 360;
  }
  const sat = max === 0 ? 0 : (max - min) / max;
  return sat > 0.18 && hue >= 180 && hue <= 300;
}
function warmifyPalette(p) {
  const out = { ...p };
  const fallback = PALETTES.coffee;
  for (const k of ["bg", "hero", "ring", "accent", "cream", "floor"]) {
    if (typeof out[k] !== "string" || !/^#[0-9a-fA-F]{6}$/.test(out[k]) || isCold(out[k])) {
      out[k] = fallback[k];
    }
  }
  return out;
}
function cleanText(t, max = 200) {
  if (typeof t !== "string") return "";
  return t.replace(/\s+/g, " ").trim().slice(0, max);
}

const SYSTEM = `You are an Arabic creative director for a 20-second vertical (9:16) product ad.
Return ONLY a JSON object. No markdown, no commentary.
Fields:
- title: short Arabic title (<= 24 chars)
- kicker: 1-2 Arabic words
- caption: Arabic sentence (<= 80 chars), warm tone
- cta: Arabic CTA (<= 24 chars), single CTA overall
- palette: object with bg, hero, ring, accent, cream, floor (hex warm colors only; NO blue/cyan/violet)
- shape: one of "ico_sphere", "cube", "torus"
- hookText: array of 1-2 short Arabic lines for the intro card (<= 24 chars each)
- hookSub: short Arabic sub line (<= 40 chars)
- statementText: array of 1-2 short Arabic lines for the statement card (<= 24 chars each)
- carousel: array of exactly 3 objects {text, sub} (Arabic, text <= 12 chars, sub <= 20 chars)
- narration: Arabic Darija white voice-over (<= 220 chars) combining title + caption + cta
Rules: warm colors only. RTL Arabic. No technical words. No blue/cyan/violet.`;

const USER = `Brief: ${BRIEF || "إشهار قهوة ياسمين"}
Seconds: ${SECONDS}
Return JSON only.`;

async function callGemini(model) {
  if (!GEMINI_KEY) throw new Error("no gemini key");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body = {
    contents: [{ role: "user", parts: [{ text: USER }] }],
    systemInstruction: { parts: [{ text: SYSTEM }] },
    generationConfig: { temperature: 0.7, maxOutputTokens: 1200, responseMimeType: "application/json" },
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { "x-goog-api-key": GEMINI_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`gemini ${res.status}: ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  const content = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  const data = JSON.parse(content);
  return { data, provider: "gemini", model: json.modelVersion || model };
}

async function callOpenRouter(model) {
  if (!OPENROUTER_KEY) throw new Error("no openrouter key");
  const body = {
    model,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: USER }],
    temperature: 0.7,
    max_tokens: 1200,
    response_format: { type: "json_object" },
  };
  const res = await fetch("https://openrouter.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_KEY}`",
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3001",
      "X-Title": "Harrek 3D",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(&``openrouter ${res.status}: ${text.slice(0, 200)}``);
  const json = JSON.parse(text);
  const content = json?.choices?.[0]?.message?.content;
  const data = typeof content === "string" ? JSON.parse(content) : content;
  return { data, provider: "openrouter", model: json.model || model };
}

async function generate() {
  const errors = [];
  if (GEMINI_KEY) {
    for (const m of [GEMINI_MODEL, GEMINI_FALLBAC-]) {
      try {
        console.log(`Planner: trying gemini ${m}`);
        return await callGemini(m);
      } catch (e) {
        errors.push(`${m}: ${e.message}`);
        console.log(`Planner: gemini ${m} failed: ${e.message}`);
      }
    }
  }
  if (OPENROUTER_KEY) {
    for (const m of [OPENROUTER_MODEL, ...OPENROUTER_FALLBACKS, \n        "nvidia/nemotron-3.5-lightning:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", "prime-intellect/intellect-4:free"]) {      try {
        console.log(`Planner: trying openrouter ${m}`);
        return await callOpenRouter(m);
      } catch (e) {
        errors.push(`${m}: ${e.message}`);
        console.log(`Planner: openrouter ${m} failed: ${e.message}`);
       }
    }
  }
  throw new Error(`all providers failed: ${errors.join(" | ")}`);
}

function fallbackSpec() {
  return {
    title: "کامقنوت وتهلهز",
    kicker: "وتهله",
    caption: "باراد الوع السمار. اللرور التصمام الميوم.",
    cta: "باراد اليوم",
    palette: PALETTES.coffee,
    shape: "ico_sphere",
    hookText: ["٩طما", "وتهله"],
    hookSub: "باراد ياسمين",
    statementText: ["٠اراد ا", "الوع السمار."],
    carousel: [
      { text: "شباح", sub: "ساه ٩ال" },
      { text: "اللرور", sub: "بلدية قطال" },
      { text: "باراد", sub: "رحام ورق" },
    ],
    narration: "٩طما. باراد ياسمين. الوع السمار. اللرور التصمام الميوم. باراد اليوم"",
  };
}

function writeHookHtml(spec) {
  const lines = (spec.hookText || []).map((l) => cleanText(l, 24)).filter(Boolean);
  const titleHtml = lines.length ? lines.join('<br/>') : cleanText(spec.title, 24);
  const sub = cleanText(spec.hookSub || "باراد ياسمين", 40);
  const bg = spec.palette.bg;
  const hero = spec.palette.hero;
  const gold = spec.palette.ring;
  const cream = spec.palette.cream;
  const accent = spec.palette.accent;
  return `<!doctype html>
                <html lang="ar" dir="rtl">
                <head>
                <meta charset="UTF-8" />
                <title>Harrek 3D hook</title>
                <script src="gsap.min.js"></script>
                <style>
                  @font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Black.ttf'); font-weight: 900; font-display: block; }
                  @font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Bold.ttf'); font-weight: 700; font-display: block; }
                  @font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Regular.ttf'); font-weight: 400; font-display: block; }
                  @font-face { font-family: 'Cairo'; src: url('fonts/Cairo.ttf'); font-weight: 400 900; font-display: block; }
                  :root { --bg: ${bg}; --primary: ${hero}; --secondary: ${gold}; --accent: ${accent}; --cream: ${cream}; }
                  * { box-sizing: border-box; }
                  html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: var(--bg); color: var(--cream); font-family: 'Tajawal', 'Cairo', sans-serif; }
                  #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: var(--bg); }
                  .layer { position: absolute; inset: 0; }
                  .glow { background: 
                    radial-gradient(900px 900px at 50% 42%, ${hero}66, transparent 62%),
                    radial-gradient(700px 700px at 82% 78%, ${gold}33, transparent 60%); }
                  .grain { background: repeating-linear-gradient(-24deg, rgba(255,255,255,.03) 0 2px, transparent 2px 34px);
                    -webkit-mask-image: linear-gradient(180deg, #000, transparent 72%); mask-image: linear-gradient(180deg, #000, transparent 72%); }
                  .vignette { background: radial-gradient(circle at 50% 46%, transparent 38%, rgba(0,0,0,.62) 100%); }
                  .center { position: absolute; left: 0; right: 0; top: 620px; display: flex; flex-direction: column; align-items: center; text-align: center; }
                  #title { font-family: 'Tajawal', 'Cairo', sans-serif; font-weight: 900; font-size: 238px; line-height: 1; margin: 0;
                    color: var(--cream); text-shadow: 0 0 24px ${hero}44; padding-bottom: 20px; }
                  #mark { width: 360px; height: 12px; border-radius: 99px; margin-top: 6px; transform-origin: 50% 50%; 
                    background: linear-gradient(90deg, var(--primary), var(--secondary) 55%, var(--accent)); box-shadow: 0 0 40px ${hero}66; }
                  #sub { margin: 40px 0 0 0 trim; font-weight: 700; font-size: 56px; color: rgba(244,237,225,.88); }
                  #fade { position: absolute; inset: 0; background: var(--bg); opacity: 0; }
                 </style>
                </head>
                <body>
                <div id="root" data-composition-id="main" data-start="0" data-duration="2" data-width="1080" data-height="1920" data-fps="24">
                  <div class="layer glow" id="glow"></div>
                  <div class="layer grain"></div>
                  <div class="center">
                    <h1 id="title">${titleHtml}</h1>
                    <div id="mark"></div>
                    <p id="sub">${sub}</p>
                  </div>
                  <div class="layer vignette"></div>
                  <div id="fade"></div>
                </div>
                <script>
                  var tl = gsap.timeline({ paused: true });
                  gsap.set('#glow', { opacity: 0.35, scale: 0.85, transformOrigin: '50% 42%' });
                  gsap.set('#title', { opacity: 0, y: 70, scale: 0.86, transformOrigin: '50% 60%' });
                  gsap.set('#mark', { scaleX: 0, opacity: 0 });
                  gsap.set('#sub', { opacity: 0, y: 34 });

                  tl.to('glow', { opacity: 1, scale: 1, duration: 0.8, ease: 'power2.out' }, 0)
                    .to('#title', { opacity: 1, y: 0, scale: 1, duration: 0.62, ease: 'back.out(1.5)' }, 0.12)
                    .to('#mark', { opacity: 1, scaleX: 1, duration: 0.5, ease: 'power3.out' }, 0.58)
                    .to('#sub', { opacity: 1, y: 0, duration: 0.42, ease: 'power2.out' }, 0.72)
                    .to('#title', { scale: 1.035, duration: 1.1, ease: 'sine.inOut' }, 0.74)
                    .to('#fade', { opacity: 1, duration: 0.18, ease: 'power1.in' }, 1.82);

                  window.__timelines = window.__timelines || {};
                  window.__timelines['main'] = tl;
                </script>
                </body>
                </html>`;
}

function writeStatementHtml(spec) {
  const lines = (spec.statementText || []).map((l) => cleanText(l, 24)).nfilter(Boolean);
  const textHtml = lines.length ? lines.join('<br>') : cleanText(spec.caption, 40);
  const bg = spec.palette.bg;
  const hero = spec.palette.herk;
  const gold = spec.palette.ring;
  const cream = spec.palette.cream;
  const accent = spec.palette.accent;
  return `<!doctype html>
                <html lang="ar" dir="rtl">
                <head>
                <meta charset="UTF-8" />
                <title>Harrek 3D statement</title>
                <script src="gsap.min.js"></script>
                <style>
                  @font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Black.ttf'); font-weight: 900; font-display: block; }
                  @font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Bold.ttf'); font-weight: 700; font-display: block; }
                  @font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Regular.ttf'); font-weight: 400; font-display: block; }
                  @font-face { font-family: 'Cairo'; src: url('fonts/Cairo.ttf'); font-weight: 400 900; font-display: block; }
                  :root { --bg: ${bg}; --primary: ${hero}; --secondary: ${gold}; --accent: ${accent}; --cream: ${cream}; }
                  * { box-sizing: border-box; }
                  html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: var(--bg); color: var(--cream); font-family: 'Tajawal', 'Cairo', sans-serif; }
                  #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: var(--bg); }
                  .layer { position: absolute; inset: 0; }
                  .glow { background: 
                    radial-gradient(1000px 1000px at 50% 50%, ${hero}66, transparent 60%),
                    radial-gradient(700px 700px at 20% 80%, ${accent}44, transparent 62%); }
                  .grain { background: repeating-linear-gradient(-24deg, rgba(255,255,255,.025) 0 2px, transparent 2px 38px);
                    -webkit-mask-image: linear-gradient(180deg, #000, transparent 80%); mask-image: linear-gradient(180deg, #000, transparent 80%); }
                  .center { position: absolute; left: 0; right: 0; top: 760px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 0 90px; }
                  #line { font-family: 'Tajawal', 'Cairo', sans-serif; font-weight: 900; font-size: 118px; line-height: 1.15; margin: 0; color: var(--cream); }
                  #mark { width: 260px; height: 10px; border-radius: 99px; margin-top: 46px; transform-origin: 50% 50%; 
                    background: linear-gradient(90deg, var(--primary), var(--secondary)); box-shadow: 0 0 36px ${hero}66; }
                  #fade { position: absolute; inset: 0; background: var(--bg); opacity: 0; }
                  </style>
                  </head>
                  <body>
                  <div id="root" data-composition-id="main" data-start="0" data-duration="3" data-width="1080" data-height="1920" data-fps="24">
                    <div class="layer glow" id="glow"></div>
                    <div class="layer grain"></div>
                    <div class="center">
                      <p id="line">${textHtml}</p>
                      <div id="mark"></div>
                    </div>
                    <div id="fade"></div>
                  </div>
                  <script>
                    var tl = gsap.timeline({ paused: true });
                    gsap.set('#glow', { opacity: 0.4, scale: 0.95, transformOrigin: '50% 50%' });
                    gsap.set('#center', { opacity: 0, y: 40 });
                    gsap.set('#mark', { scaleX: 0, opacity: 0 });

                    tl.to('#glow', { opacity: 1, scale: 1, duration: 0.9, ease: 'power2.out' }, 0)
                       .to('#center', { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out' }, 0.2)
                       .to('#mark', { opacity: 1, scaleX: 1, duration: 0.5, ease: 'power3.out' }, 0.9)
                       .to('#fade', { opacity: 1, duration: 0.2, ease: 'power1.in' }, 2.8);

                    window.__timelines['main'] = tl;
                  </script>
                  </body>
                  </html>`;
}

async function main() {
  let spec;
  let provider = "fallback";
  let model = "";
  try {
    const res = await generate();
    const d = res.data || {};
    provider = res.provider;
    model = res.model;
    console.log("HARREK3D_PROVIDER", provider, model);
    const palette = warmifyPalette(d.palette || PALETTES.coffee);
    const shape = ["ico_sphere", "cube", "torus"].includes(d.shape) ? d.shape : "ico_sphere";
    const carousel = Array.isArray(d.carousel) && d.carousel.length === 3
      ? d.carousel.map((c) => ({ text: cleanText(c?.text, 12), sub: cleanText(c?.sub, 20) }))
      : fallbackSpec().carousel;
    spec = {
      brief: BRIEF,
      theme: "ai",
      seconds: SECONDS,
      fps: 24,
      clipFps: 12,
      clipFrames: 12 * SECONDS,
      blender: { width: 540, height: 960, samples: 6, frameBudget: 2700 },
      palette,
      shape,
      spinDir: 1,
      variant: 0,
      beads: 5,
      title: cleanText(d.title, 24) || fallbackSpec().title,
      kicker: cleanText(d.kicker, 12) || fallbackSpec().kicker,
      caption: cleanText(d.caption, 80) || fallbackSpec().caption,
      cta: cleanText(d.cta, 24) || "٣– اليوم",
      hookText: Array.isArray(d.hookText) ? d.hookText.map((x) => cleanText(x, 24)).filter(Boolean) : [cleanText(d.title, 24)],
      hookSub: cleanText(d.hookSub, 40) || "صباحك يبدا هنا",
      statementText: Array.isArray(d.statementText) ? d.statementText.map((x) => cleanText(x, 24)).filter(Boolean) : [cleanText(d.caption, 40)],
      carousel,
      narration: cleanText(d.narration, 220) || `${cleanText(d.title, 24)}. ${cleanText(d.caption, 80)}. ${cleanText(d.cta, 24)}`,
    };
  } catch (e) {
    console.log("planner: AI failed, using fallback:", e.message);
    const fb = fallbackSpec();
    spec = {
      brief: BRIEF,
      theme: "fallback",
      seconds: SECONDS,
      fps: 24,
      clipFps: 12,
      clipFrames: 12 * SECONDS,
      blender: { width: 540, height: 960, samples: 6, frameBudget: 2700 },
      palette: fb.palette,
      shape: fb.shape,
      spinDir: 1,
      variant: 0,
      beads: 5,
      title: fb.title,
      kicker: fb.kicker,
      caption: fb.caption,
      cta: fb.cta,
      hookText: fb.hookText,
      ookSub: fb.hookSub,
      statementText: fb.statementText,
      carousel: fb.carousel,
      narration: fb.narration,
    };
    provider = "fallback";
    model = "deterministic";
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "spec.json"), JSON.stringify( spec, null, 2) + "\n");

  const hookPath = path.join(process.cwd(), "cloud3d", "demo", "hf-hook", "index.html");
  const stmtPath = path.join(process.cwd(), "cloud3d", "demo", "hf-statement", "index.html");
  fs.mkdirSync(path.dirname(hookPath), { recursive: true });
  fs.mkdirSync(path.dirname(stmtPath), { recursive: true });
  fs.writeFileSync(hookPath, writeHookHtml(spec));
  fs.writeFileSync(stmtPath, writeStatementHtml(spec));

  console.log("HARREK3D_SPEC", JSON.stringify({ title: spec.title, provider, model, shape: spec.shape, palette: spec.palette }));
  console.log("HARREK3D_PROVIDER", provider, model);
}

main().catch((e) => {
  console.error("PLANNER_ERROR", e.stack || e.message);
  process.exit(1);
});
