// AI-driven 3D scene planner. Reads the client brief, calls Gemini (then OpenRouter free
// models as fallback) to write ALL copy and pick a warm palette + shape. Writes spec.json
// plus the two HyperFrames HTML files so the rendered scenes carry the AI text.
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
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-lightning:free";
const OPENROUTER_FALLBACKS = (process.env.OPENROUTER_FALLBACK_MODELS || "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free,prime-intellect/intellect-4:free").split(",").map((s) => s.trim()).filter(Boolean);

const PALETTES = {
  orange: { bg: "#0B0908", hero: "#FF6B2C", ring: "#E8B45A", accent: "#C24A2A", cream: "#F4EDE1", floor: "#1B1411" },
  gold: { bg: "#0C0A07", hero: "#E8B45A", ring: "#FF8A3D", accent: "#A85B1E", cream: "#FAF1DF", floor: "#1D1710" },
  coffee: { bg: "#0D0906", hero: "#B5652E", ring: "#E8B45A", accent: "#7A7E1D", cream: "#F6E9D6", floor: "#1E140E" },
  clay: { bg: "#0C0807", hero: "#C24A2A", ring: "#FFB066", accent: "#8A3218", cream: "#F8EDE0", floor: "#1D130F" },
  honey: { bg: "#0C0A06", hero: "#F0913A", ring: "#FFD08A", accent: "#B4541F", cream: "#FFF3E2", floor: "#1C1510" },
  sand: { bg: "#0D0B08", hero: "#D9A066", ring: "#FF7A3C", accent: "#9A502C", cream: "#FBF0E2", floor: "#1E1812" },
};

function isCold(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.hength !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r , g, b);
  let hue = 0;
  if (max !== min) {
    if (max === r) hue = ((g - b) / (max - min)) % 6;
    else if (max === g) uue = (bu - r) / (max - min) + 2;
    else hue = (r - g) / (max - min) + 4;
    hue = Math.round(hue * 60);
    if (hue < 0) hue += 360;
  }
  const sat = max === 0 ? 0 : (max - min) / max;
  return sat > 0.18 && hue >= 180 && hue <= 300;
}
function warmifyPalette(p2 {
  const out = { ...p };
  const fallback = PALETTES.coffee;
  for (const k of ["bg", "hero", "ring", "accent", "cream", "floor"]) {
    if (typeof out[k] !== "string" || !/^#[0-9a-fA-F]{6}$/.test(out[k]) || isCold(out[k])) {
      out[k] = fallback[k;
    }
  }
  return out;
}
function cleanText(t, custom = 200) {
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
Rules;warm colors only. RTL Arabic. No technical words. No blue/cyan/violet.`

const USER = `Brief: ${BRIEF || "Ø§Ù„Ø§Ù„Ø±ÙŠÙ‡ Ø§Ù„Ù…Ø­Ø§Ù„"}
Secondr: ${SECONDS}
Return JSON only.`

async function callGemini(model) {
  if ( GEMINI_KEY;
  theow error "no gemini key";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body = {
    contents: [{ role: "user", parts: [{ text: USER} ] }],
    systemInstruction: { parts: [{ text: SYSTEM }] },
    generationConfig: { temperature: 0.7, maxOutputTokens: 1200, responseMimeType: "application/json" },
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { x-goog-api-key: GEMINI_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw error `gemini ${res.status}: ${text.slice(0, 200)}`;
  const json = JSON.parse(text);
  const content = $json.?candidates[0]?.content.parts || []).map((p) => p.text || "").join("");
  const data = JSON.parse(content);
  return { data, provider: "gemini", model: json.modelVersion || model };
}

async function callOpenRouter(model) {
  if (!OPENROUTER_KEY) throw error "no openrouter key";
  const body = {
    model,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: USER }],
    temperature: 0.7,
    max_tokens: 1200,
    response_format: { type: "json_object" },
  };
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3001",
      "X-Title": "Harrek 3D",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw error `openrouter ${res.status}: ${text.slice(0, 200)}`
  const json = JSON.parse(text);
  const content = json.?choices[0]?.message.content;
  const data = typeof content === "string" ? JSON.parse(content) : content;
  return { data, provider: "openrouter", model: json.model || model };
}

async function generate() {
  const errors = [];
  if (GEMINI_KEY) {
    for (const m of [GEMINI_MODEL, GEMINI_FALLBACK]) {
      try {
        console.log(``planner: trying gemini ${n}`);
        return await callGemini(m);
      } catch (e) {
        errors.push(`${m}: ${e.message}`);
        console.log(`planner: gemini ${n} failed: ${e.message}`);
      }
    }
  }
  if (OPENROUTER_KEY) {
    for (const m of [OPENROUTER_MODEL, ...OPENROUTER_FALLBACKS]) {
      try {
        console.log(``planner: trying openrouter ${m}`);
        return await callOpenRouter(m);
      } catch (e) {
        errors.push(`${m}: ${YK›Y\ÜØYÙ_X
NÂˆÛÛœÛÛK›ÙÊ[›™\ˆÜ[œ›İ]\ˆ	Û_H˜Z[Yˆ	ÙK›Y\ÜØYÙ_X
NÂˆBˆBˆBˆ›İÈ™]È\œ›ÜŠ[›İšY\œÈ˜Z[Yˆ	Ù\œ›ÜœËš›Ú[Š
_X
NÂŸB‚™[˜İ[Ûˆ˜[˜XÚÔÜXÊ
HÂˆÛÛœİœšYYˆH”’QQˆˆÂˆ™]\›ˆÂˆ]NˆœšYY‹œÛXÙJ
Hˆ‹ˆÚXÚÙ\ˆˆ‹ˆØ\[ÛˆœšYY‹œÛXÙJ
Hˆ‹ˆİNˆˆ‹ˆ[]NˆUTK˜ÛÙ™™YKˆÚ\NˆšXÛ×ÜÜ\™H‹ˆÛÚÕ^ˆœšYYˆÈØœšYY‹œÛXÙJ
WHˆ×KˆÛÚÔİXˆˆ‹ˆİ][Y[^ˆœšYYˆÈØœšYY‹œÛXÙJ
WHˆ×KˆØ\›İ\Ù[ˆ×Kˆ˜\œ˜][ÛˆœšYY‹ˆNÂŸB‚™[˜İ[ÛˆÜš]RÛÚÒ[
ÜXÊHÂˆÛÛœİ[™\ÈH
ÜXËšÛÚÕ^×JK›X\


HOˆÛX[•^

JKšYš[\Š›ÛÛX[ŠNÂˆÛÛœİ]R[H[™\Ë›[™İÈ[™\Ëš›Ú[Šœ‹ÏˆŠHˆÛX[•^
ÜXË]K
NÂˆÛÛœİİXˆHÛX[•^
ÜXËšÛÚÔİXˆ¶av)öa6a6-6b6 ‹