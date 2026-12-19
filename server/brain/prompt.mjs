// Prompt builders for the OpenRouter brain.
import { templateCatalogForPrompt, TEMPLATE_IDS } from "../pipeline/templates.mjs";
import { narrationLimit } from "./schema.mjs";

const STYLE_LABELS = {
  "tech-neon": "نيون تقني: توهجات قوية، ألوان العلامة، إيقاع سريع",
  cinema: "سينمائي: إضاءة أهدأ، انتقالات أبطأ، تباين عالٍ",
  playful: "مرح وملوّن: حركة مرحة، زوايا دائرية، طاقة عالية",
  corporate: "مؤسسي هادئ: نظيف ومنظم، حركة خفيفة، تركيز على الوضوح",
};

export function systemPrompt() {
  return `You are "عقل حرّك" (Harrek Brain), a senior Arabic motion-graphics director and creative technologist.
You turn a client brief into a production-ready storyboard for a vertical short video rendered by two engines:
HyperFrames (HTML + GSAP) and Remotion (React). You never write prose outside JSON.

Return ONE JSON object only (no markdown fences, no commentary) with this exact shape:
{
  "title": "string (<= 80 chars, Arabic)",
  "music": { "mood": "energetic|calm|inspiring|playful", "bpm": number },
  "scenes": [
    {
      "id": "s1",
      "role": "hook|problem|feature|solution|proof|result|statement|cta",
      "template": "one of the template ids below",
      "tool": "hyperframes for hook_cube/kinetic_text/quote_card, remotion for cards_3d/feature_grid/stat_counter/result_cta",
      "duration": seconds (number, 2..12),
      "headline": "main on-screen Arabic text",
      "subtext": "secondary Arabic text (may be empty)",
      "badge": "small chip label (may be empty)",
      "items": ["only for cards_3d (3-4 items) and feature_grid (exactly 4 items)"],
      "number": 10,
      "prefix": "",
      "suffix": "x",
      "cta": "only for result_cta: button text",
      "narration": "Arabic voice-over for this scene",
      "motion": "one sentence describing the motion (Arabic)",
      "transition": { "type": "fade|slide|zoom|wipe", "duration": 0.45 }
    }
  ]
}

Template catalog:
${templateCatalogForPrompt()}

Hard rules (a validator rejects your answer and asks again if you break them):
1. Use 4 to 8 scenes. Durations add up EXACTLY to the requested total duration.
2. First scene template is hook_cube or kinetic_text. Last scene template is result_cta.
3. The storyboard MUST use both engines: at least one hyperframes scene and at least one remotion scene.
4. Respect every character limit in the catalog. Count Arabic characters WITHOUT the * markers. Choose short, punchy copy that fits.
5. Narration (when voice is on): <= floor(sceneDuration * 11.5) Arabic characters per scene. It must be natural spoken Arabic, no stage directions, no emojis, no "المشهد الأول".
6. Language & tone: white Algerian Darja (دارجة جزائرية بيضاء، بأحرف عربية واضحة) in hook, result and CTA scenes; simplified Modern Standard Arabic in explainer scenes. Keep it respectful and easy to understand.
7. On-screen text must be readable in one glance on a phone (max 2 lines). No URLs, no emojis, no Latin sentences longer than 3 words.
8. Never output text outside the JSON. Never include API keys or personal data.\n9. Every headline, subtext, badge, item and narration MUST talk about the subject described in the CLIENT BRIEF (its product, audience and message). The BRAND KIT only supplies visual identity, colours and tone of voice: never advertise the studio itself, and never mention rendering tools, engines or code libraries (no HyperFrames, Remotion, FFmpeg, GSAP, OpenRouter...) in any field.`;
}

export function userPrompt({ options, brand, reference }) {
  const lines = [];
  lines.push("CLIENT BRIEF:");
  lines.push(options.brief || "(no brief given; create a 30s promo for حرّك)");
  lines.push("");
  lines.push("DELIVERY:");
  lines.push(`- total duration: ${options.duration} seconds`);
  lines.push(`- size: ${options.width}x${options.height} @ ${options.fps}fps`);
  lines.push(`- voice-over: ${options.voice ? "ON (Arabic, edge-tts)" : "OFF"}`);
  lines.push(`- burned subtitles: ${options.subtitles ? "ON" : "OFF"}`);
  lines.push(`- background music: ${options.music ? "ON" : "OFF"}`);
  lines.push(`- style: ${STYLE_LABELS[options.style] || options.style}`);
  lines.push(`- CTA button text (use it in the result_cta scene): ${options.cta}`);
  lines.push(`- brand colors: bg ${options.colors.bg}, primary ${options.colors.primary}, secondary ${options.colors.secondary}, accent ${options.colors.accent}`);
  lines.push("");
  lines.push("BRAND IDENTITY (colours, logo and tone only — do not turn the brand into the subject unless the brief is about it):");
  lines.push(`- studio name (logo only): ${brand?.name || "حرّك"}`);
  lines.push(`- tagline: ${brand?.tagline || "Motion Graphics بالكود"}`);
  lines.push(`- voice: ${brand?.voice?.tone || "دارجة جزائرية بيضاء في الهوك والنتيجة، وفصحى مبسطة في الشرح"}`);
  for (const rule of brand?.rules || []) lines.push(`- rule: ${rule}`);
  if (reference?.description) {
    lines.push("");
    lines.push("REFERENCE STYLE TO RECREATE (structure and pacing only, never copy text or assets):");
    lines.push(reference.description.slice(0, 600));
  }
  lines.push("");
  lines.push(`Remember: durations must add up to exactly ${options.duration.toFixed(1)}s. Narration limit per scene = floor(duration * 11.5) characters.`);
  return lines.join("\n");
}

export function retryPrompt(errors) {
  return [
    "Your previous JSON did not pass the Harrek storyboard validator. Fix ALL of these errors and return the complete corrected JSON object only:",
    ...errors.map((e, i) => `${i + 1}. ${e}`),
  ].join("\n");
}

export function revisePrompt({ errors, options }) {
  return [
    "The rendered video failed the automatic quality checks. Here are the failed checks:",
    ...errors.map((e, i) => `${i + 1}. ${e}`),
    "",
    "Revise the storyboard so the video passes. Keep the same creative idea and the user's brief, but change what is needed:",
    `- Total duration must stay exactly ${options.duration}s; keep 4-8 scenes; first scene hook_cube or kinetic_text; last scene result_cta; both engines must be used.`,
    "- Keep every character limit and the narration limit (floor(duration * 11.5) chars).",
    "- Return the complete corrected JSON object only.",
  ].join("\n");
}

export function reattachStoryboard(storyboard) {
  return JSON.stringify({ title: storyboard.title, music: storyboard.music, scenes: storyboard.scenes.map((s) => ({
    id: s.id, role: s.role, template: s.template, tool: s.tool, duration: s.duration,
    headline: s.headline, subtext: s.subtext, badge: s.badge, items: s.items,
    number: s.number, prefix: s.prefix, suffix: s.suffix, cta: s.cta,
    narration: s.narration, motion: s.motion, transition: s.transition,
  })) }, null, 2);
}

export { TEMPLATE_IDS, narrationLimit };
