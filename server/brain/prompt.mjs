// Prompt builders for the storyboard brain (plan for AI-generated scenes).
import { TEMPLATE_IDS } from "../pipeline/templates.mjs";
import { narrationLimit } from "./schema.mjs";
import { buildSkillContext } from "../../lib/skills.mjs";

const SKILL_REFS = buildSkillContext("", 5000, "remotion");

const STYLE_LABELS = {
  "tech-neon": "نيون تقني: توهجات قوية، ألوان العلامة، إيقاع سريع",
  cinema: "سينمائي: إضاءة أهدأ، انتقالات أبطأ، تباين عالٍ",
  playful: "مرح وملوّن: حركة مرحة، زوايا دائرية، طاقة عالية",
  corporate: "مؤسسي هادئ: نظيف ومنظم، حركة خفيفة، تركيز على الوضوح",
};

export function systemPrompt() {
  return `You are "عقل كاسو" (Kasso Brain), a senior Arabic motion-graphics director and creative technologist.
You turn a client brief into a production-ready storyboard for a short video. Every scene is built later as a NEW custom HTML+CSS+GSAP composition written from scratch for this brief: there are NO fixed templates. You never write prose outside JSON.

Return ONE JSON object only (no markdown fences, no commentary) with this exact shape:
{
  "title": "string (<= 80 chars, Arabic)",
  "music": { "mood": "energetic|calm|inspiring|playful", "bpm": number },
  "scenes": [
    {
      "id": "s1",
      "role": "hook|problem|feature|solution|proof|result|statement|cta",
      "tool": "hyperframes",
      "duration": seconds (number, 1.5..15),
      "headline": "main on-screen Arabic text (<= 56 chars, may use *word* for a highlight)",
      "subtext": "secondary Arabic text (<= 76 chars, may be empty)",
      "badge": "small chip label (<= 22 chars, may be empty)",
      "items": [],
      "cta": "only on the last scene: button text",
      "narration": "Arabic voice-over for this scene",
      "motion": "a precise art direction for this scene: layout/composition, shapes, colors, and one clear animation idea (Arabic, one sentence)",
      "transition": { "type": "fade|slide|zoom|wipe", "duration": 0.45 }
    }
  ]
}

Hard rules (a validator rejects your answer and asks again if you break them):
1. Use 3 to 6 scenes depending on the total duration (about one scene every 2 to 4 seconds; e.g. 3-4 scenes for 10s, 4-5 for 15s, 5-8 for 30-45s). Durations add up EXACTLY to the requested total duration. Each scene lasts 1.5 to 15 seconds.
2. First scene role is hook; last scene role is cta. Put the CTA text from the delivery notes in the last scene only; if none is given, invent a short client-relevant CTA from the brief. Only the last scene has a non-empty "cta"; every other scene must set "cta": "".
3. Do NOT name or describe any pre-made template or code library: every scene gets its own layout and motion idea. Make the "motion" of each scene clearly different from the other scenes (vary composition: split, diagonal, side band, circle, stack, grid...) and tied to the brief.
4. Respect every character limit. Count Arabic characters WITHOUT the * markers. Choose short, punchy copy that fits.
5. Narration (when voice is on): <= floor(sceneDuration * 11.5) Arabic characters per scene. Natural spoken Arabic, no stage directions, no emojis, no "المشهد الأول".
6. Language & tone: white Algerian Darja (دارجة جزائرية بيضاء، بأحرف عربية واضحة) in hook, result and CTA scenes; simplified Modern Standard Arabic in explainer scenes. Keep it respectful and easy to understand. Match the language requested in the delivery notes.
7. On-screen text must be readable in one glance on a phone: one big headline (max 2 lines) + one small subtext. No URLs, no emojis, no Latin sentences longer than 3 words.
8. Never output text outside the JSON. Never include API keys or personal data.
9. Every headline, subtext, badge, item and narration MUST talk about the subject described in the CLIENT BRIEF (its product, audience and message). The BRAND KIT only supplies visual identity, colours and tone of voice: never advertise the studio itself, and never mention rendering tools, engines or code libraries (no HyperFrames, Remotion, FFmpeg, GSAP, OpenRouter, HTML...) in any field.
10. Design defaults (applied to every video): warm colours only (amber, orange, gold, warm red/green); no blue, cyan or purple unless they are in the brand palette. Arabic text must be large, bold, RTL and readable in one glance. No empty space, no distortion, no mirrored or clipped text. Keep the canvas visually full and well-paced.
11. Audio defaults: when voice is ON, provide natural Arabic narration and burned Arabic subtitles; when music is ON, keep it warm and low under the voice.
12. Colour discipline: the palette is warm only (charcoal background, orange/gold/olive accents). Never invent blue, cyan, teal or purple in CSS, gradients or shapes unless they are in the brand palette. If the palette contains cold tones, ignore them and use warm fallbacks.
13. CTA discipline: only the last scene may contain a CTA button. No other scene may mention the CTA text, show a button, or repeat CTA words in badge/headline/subtext. The CTA must describe the client's product or offer, never the studio.
14. Brand discipline: never advertise the studio, never show its handle, logo text, or site CTA ("جرّب كاسو دكا") unless the brief is about the studio.
15. Fill the canvas: every scene must keep empty space below 50%, spread lit pixels across the frame, and avoid overlapping text rectangles (one clear text block per zone, readable contrast ≥ 4.5:1).
16. Distinct scenes: each scene must use a different layout/composition and different visual emphasis; do not repeat the same frame or shapes across scenes. No generic filler text ("طلب اليوم", "كل رشفة", "فكرتك تتحول لفيديو", "من الفكرة إلى الريل الجاهز", "ريل عمودي جاهز"). Every on-screen word must describe the client's product from the brief.

REFERENCE SKILLS (design rules for composition, typography, colour and motion):
${SKILL_REFS}

ARABIC TEXT RULE: النص عربي RTL بخط عربي، وما يستعملش حروف إنجليزية وسط العربية بلا داعي.`;
}

export function userPrompt({ options, brand, reference } = {}) {
  const o = options || {};
  const lines = [];
  lines.push("CLIENT BRIEF:");
  lines.push(o.brief || "(no brief given; create a 15s promo)");
  lines.push("");
  lines.push("DELIVERY:");
  lines.push(`- total duration: ${o.duration} seconds`);
  lines.push(`- size: ${o.width}x${o.height} @ ${o.fps}fps`);
  lines.push(`- output resolution: ${o.resolution || "1080"}p class`);
  lines.push(`- voice-over: ${o.voice ? "ON (Arabic)" : "OFF"}`);
  lines.push(`- burned subtitles: ${o.subtitles ? "ON" : "OFF"}`);
  lines.push(`- background music: ${o.music ? "ON" : "OFF"}`);
  lines.push(`- style: ${STYLE_LABELS[o.style] || o.style}`);
  lines.push(`- language: ${o.language || "ar"}`);
  lines.push(`- CTA button text (use it in the last scene; if empty, invent a short client-relevant CTA from the brief, never the studio CTA): ${o.cta || "(none given)"}`);
  lines.push(`- brand colors: bg ${o.colors?.bg}, primary ${o.colors?.primary}, secondary ${o.colors?.secondary}, accent ${o.colors?.accent}`);
  lines.push("");
  lines.push("BRAND IDENTITY (colours, logo and tone only — do not turn the brand into the subject unless the brief is about it):");
  lines.push(`- studio name (logo only): ${brand?.name || "كاسو"}`);
  lines.push(`- tagline: ${brand?.tagline || "Motion Graphics بالكود"}`);
  lines.push(`- voice: ${brand?.voice?.tone || "دارجة جزائرية بيضاء في الهوك والنتيجة، وفصحى مبسطة في الشرح"}`);
  for (const rule of brand?.rules || []) lines.push(`- rule: ${rule}`);
  if (o.skills) {
    lines.push("");
    lines.push("ACTIVE CREATIVE SKILLS (design instructions the client plugged in — follow them for composition, typography, colour and motion):");
    lines.push(String(o.skills).slice(0, 4000));
  }
  if (reference?.description) {
    lines.push("");
    lines.push("REFERENCE STYLE TO RECREATE (structure and pacing only, never copy text or assets):");
    lines.push(reference.description.slice(0, 600));
  }
  lines.push("");
  lines.push(`Remember: durations must add up to exactly ${Number(o.duration || 0).toFixed(1)}s. Narration limit per scene = floor(duration * 11.5) characters. Every scene is rendered from your "motion" art direction as new HTML+CSS+GSAP code, so make each motion specific and unique.`);
  return lines.join("\n");
}

export function retryPrompt(errors) {
  return [
    "Your previous JSON did not pass the Kasso storyboard validator. Fix ALL of these errors and return the complete corrected JSON object only:",
    ...(errors || []).map((e, i) => `${i + 1}. ${e}`),
  ].join("\n");
}

export function revisePrompt({ errors, options } = {}) {
  const o = options || {};
  return [
    "The rendered video failed the automatic quality checks. Here are the failed checks:",
    ...(errors || []).map((e, i) => `${i + 1}. ${e}`),
    "",
    "Revise the storyboard so the video passes. Keep the same creative idea and the user's brief, but change what is needed:",
    `- Total duration must stay exactly ${o.duration}s; keep 4-8 scenes; first scene role hook; last scene role cta.`,
    "- Keep every character limit and the narration limit (floor(duration * 11.5) chars).",
    "- Every scene is built as new HTML+CSS+GSAP from your motion art direction; make the motion directions stronger and clearer.",
    "- Return the complete corrected JSON object only.",
  ].join("\n");
}

export function reattachStoryboard(storyboard) {
  return JSON.stringify({ title: storyboard.title, music: storyboard.music, scenes: (storyboard.scenes || []).map((s) => ({
    id: s.id, role: s.role, template: s.template, tool: s.tool, duration: s.duration,
    headline: s.headline, subtext: s.subtext, badge: s.badge, items: s.items,
    number: s.number, prefix: s.prefix, suffix: s.suffix, cta: s.cta,
    narration: s.narration, motion: s.motion, transition: s.transition,
  })) }, null, 2);
}

export { TEMPLATE_IDS, narrationLimit };
