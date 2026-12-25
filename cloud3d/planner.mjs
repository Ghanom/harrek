// AI-driven 3D scene planner. Reads the client brief, calls Gemini (then OpenRouter free
// models as fallback) to write ALL copy and pick a warm palette + shape. Writes spec.json
// plus the two HyperFrames HTML files so the rendered scenes carry the AI text.
import fs from "node:fs";
import path from "node:path";
import { buildSkillContext } from "../lib/skills.mjs";
import { buildBpy } from "./shapes.mjs";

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
  if (sat <= 0.12) return false; // neutral allowed
  // cold = green/cyan/blue/purple (not warm)
  return hue > 70 && hue < 300;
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
function validBpyScript(s) {
  if (typeof s !== "string" || s.length < 200) return false;
  if (!/Hero/.test(s)) return false;
  if (!/bpy|bmesh/.test(s)) return false;
  const bad = ["os.system", "subprocess", "__import__", "eval(", "exec(", "open(", "requests.", "urllib", "socket.", "shutil"];
  for (const b of bad) if (s.includes(b)) return false;
  return true;
}


const SKILL_REFS = buildSkillContext(BRIEF, 5000, "blender");

const SYSTEM = `You are an Arabic creative director for a 20-second vertical (9:16) product ad.
Return ONLY a JSON object. No markdown, no commentary.
Fields:
- title: short Arabic title (<= 24 chars)
- kicker: 1-2 Arabic words
- caption: Arabic sentence (<= 80 chars), warm tone
- cta: Arabic CTA (<= 24 chars), single CTA overall
- palette: object with bg, hero, ring, accent, cream, floor (hex warm colors only; NO blue/cyan/violet)
- hookText: array of 1-2 short Arabic lines for the intro card (<= 24 chars each)
- hookSub: short Arabic sub line (<= 40 chars)
- statementText: array of 1-2 short Arabic lines for the statement card (<= 24 chars each)
- carousel: array of exactly 3 objects {text, sub} (Arabic, text <= 12 chars, sub <= 20 chars)
- narration: Arabic Darija white voice-over (<= 220 chars) combining title + caption + cta
REFERENCE SKILLS (concise rules extracted from .claude/skills; follow them for HTML/CSS/GSAP, Arabic typography, bidi/RTL, and Blender bpy):\n${SKILL_REFS}\n\nPRODUCT SHAPE RULE (general): do not invent a new product shape when the brief resembles a tested product. For a coffee cup use the proven cup: wide cone on top + handle in X-Z + letter ring in X-Y. For a perfume bottle keep the whole bottle inside the frame. Reuse these proven rules
- product: one of "sup", "bottle", "box" matching the brief. The bpy script is generated from a locked template (you do NOT write Python). Coffee brief -> "cup". Perfume brief -> "bottle". Generic product -> "box".
- body: body color (3D) inside the frame
Rules: warm colors only. RTL Arabic. No technical words in visible text. No blue/cyan/violet.
```