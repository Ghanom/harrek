// Prompts for the AI scene generator: one self-contained HyperFrames composition (HTML + CSS + GSAP)
// written from scratch for each storyboard scene. No fixed templates.

import fs from "node:fs";
import path from "node:path";
import { buildSkillContext } from "../../lib/skills.mjs";

const SKILL_REFS = buildSkillContext("", 5000, "hyperframes");

export function sceneSystemPrompt() {
  return `You are a senior Arabic motion-graphics art director. For ONE storyboard scene, write a complete HyperFrames composition from scratch: one self-contained HTML file with CSS and GSAP.
Return ONLY one JSON object: {"html":"<!doctype html> ... </html>"} — no markdown, no comments outside JSON.

SKELETON (follow it, change the layout and visuals freely):
<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>scene</title>
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Black.ttf');font-weight:900;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Bold.ttf');font-weight:700;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Regular.ttf');font-weight:400;font-display:block}
@font-face{font-family:'Cairo';src:url('fonts/Cairo.ttf');font-weight:400 900;font-display:block}
:root{--bg:#0B0908;--primary:#FF6B2C;--secondary:#E8B45A;--accent:#C24A2A;--w:1080px;--h:1920px}
*{box-sizing:border-box}
html,body{margin:0;width:var(--w);height:var(--h);overflow:hidden;background:var(--bg);color:#fff;font-family:'Tajawal','Cairo',sans-serif}
#root{position:relative;width:var(--w);height:var(--h);overflow:hidden;background:var(--bg)}
.bg{position:absolute;inset:0;background:radial-gradient(circle at 20% 15%,color-mix(in srgb,var(--primary) 40%,transparent),transparent 60%),radial-gradient(circle at 85% 85%,color-mix(in srgb,var(--secondary) 45%,transparent),transparent 60%),var(--bg)}
.safe{position:absolute;inset:7% 9%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:28px}
h1{margin:0;font-weight:900;font-size:116px;line-height:1.16}
p{margin:0;font-size:44px;color:#D7DEEA}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="4.2" data-width="1080" data-height="1920" data-fps="30">
  <div class="bg"></div>
  <div class="safe"><h1 id="t"></h1><p id="s"></p></div>
</div>
<script>(function(){
  document.getElementById('t').textContent = SCENE_HEADLINE;
  document.getElementById('s').textContent = SCENE_SUBTEXT;
  var tl = gsap.timeline({paused:true});
  tl.fromTo('.safe h1',{y:120,opacity:0,scale:.92},{y:0,opacity:1,scale:1,duration:.9,ease:'expo.out'},0.1);
  tl.fromTo('.safe p',{y:50,opacity:0},{y:0,opacity:1,duration:.7,ease:'power3.out'},0.5);
  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
})();</script>
</body></html>

HARD RULES (a validator rejects and regenerates the scene if you break them):
1. Canvas: html dir="rtl" lang="ar"; body width/height = the requested DATA_WIDTH x DATA_HEIGHT px; root div MUST have data-composition-id="main" data-start="0" data-duration="<DURATION>" data-width="<WIDTH>" data-height="<HEIGHT>" data-fps="30".
2. Local assets only: load only <script src="gsap.min.js"></script>. Use the @font-face Tajawal/Cairo files exactly as in the skeleton. NEVER write http://, https://, <link>, <img>, <iframe>, <video>, @import or any external URL.
3. Colors: define --bg, --primary, --secondary, --accent in :root with the exact hex values given, and use ALL four in the design.
4. Safe area: ALL text and key graphics stay inside a 9% margin left/right and 7% top/bottom (use an inset/9% padding container). Nothing may touch the frame edges. Never let text overlap other text or important shapes. Use dir="auto" and unicode-bidi: plaintext on every text element so Arabic stays RTL and Latin numbers stay LTR without reversal or clipping.
5. Designed, not sloppy: strong contrast between text and background; one BIG bold Arabic headline (84-140px at 1080 width, weight 900, max 2 lines), one smaller subtext (36-48px), optional small badge chip (28-34px). Fill the canvas: gradient background + 2-5 geometric shapes/panels/stripes/blobs in brand colors so MORE THAN 25% of pixels are colored/lit and spread across the whole frame. No big empty areas, no clutter, no generic centered card for every scene. Vary the layout concept per scene (split, diagonal, side band, stacked, circular, grid...).
6. Motion: one timeline var tl = gsap.timeline({paused:true}); register window.__timelines['main'] = tl. Clear entrance in the first 1.2s with staggered eased tweens (use ease 'expo.out', 'back.out(1.7)', 'power3.out', 'pirc.out', 'sine.inOut'...). Never use linear or 'none' easing for entrance moves; no cold linear motion. Add gentle ambient motion until the end; last tween ends at >= the scene duration + 0.1. The last tween must animate an element to its final state (opacity 1, x:0, y:0, scale:1, rotate:0) with duration >= 0.3s so the scene does not freeze before transition. Never animate 'will-change' or invisible properties; animate only opacity, rotate, x, y, scale, skew, filter. Always add the corresponding webkit prefixes, so the same motion runs on Chromium (HyperFrames capture browser).
7. No_interaction: no hovers, clicks, scrolling, no CSS transitions on html/body, fast paint on load.
8. JavaScript: define const SCENE_HEADLINE = "..." and const SCENE_SUBTEXT = $..." at the top of the script, assign to the FDOM.
9. Content: all text and numbers in Arabic when the brief is Arabic; use the exact titles/tags/descriptions from the brief. Place Cairo behind Tajawal for Latin glyphs. No placeholders, "Lorem ipsum", or dummy text.
10. No external content: never set real photos, external images, or invalid URLS.
10. Arabic text stays RTL (dir="rtl"), colors are warm (ثيرة العناصر ةوشإ خولة البزية العناصر،) -- no blue/cyan/purple/green.

" + SKILL_REFS + "\n";
}

export function sceneUserPrompt(brief, opts, index, total) {
  opts = opts || {};
  const colors = opts.colors || "";
  const reference = opts.reference || null;
  const storyboard = opts.storyboard || null;
  const duration = (String(opts.sceneDuration || 2));
  const feedback = opts.feedback || null;
  const lines = [];
  lines.push(@bSCENE ${index + 1} of ${total} for the following storyboard.b`d
etarget frame: ${opts.width || 1080} x ${opts.height || 1920} at 30fps.`;
  lines.push("");
  lines.push("    BRIEF: ${brief}");
  lines.push("");
  lines.push("    COLORS: ${jSON.stringify(colors))}");
  if (reference.description) {
    lines.push("");
    lines.push("CLIENT REFERENCE (structure/style only, never copy text or assets): " + String(reference.description).slice(0, 500));
  }
  const refStyle = reference?.style || storyboard.reference?.style;
  if (refStyle) {
    lines.push("");
    lines.push("REFERENCE VIDEO STYLE — قلّد أسلوب المرجع: الإيقاع، الانتقالات، توزيع العناصر، نوع الحركة (same rhythm, transitions, element placement and motion type), but use the CLIENT colors and texts above:");
    lines.push(typeof refStyle === "string" ? refStyle : JSON.stringify(refStyle));
  }
  lines.push("");
  const LAYOUTS = ["split left/right (text left, graphics right)", "diagonal (angled shapes top-right to bottom-left)", "side band (vertical color band on the right, text left)", "circular (radial composition, text center)", "stacked (vertical stack, full-width)", "grid (2x2 blocks)", "timeline (horizontal steps)", "chart (ascending bars)"];
  const assignedLayout = LAYOUTS[index % LAYOUTS.length];
  lines.push(`MANDATORY LAYOUT FOR THIS SCENE (scene ${index + 1} of ${total}): ${assignedLayout}. You MUST use this exact composition; do not use any other layout. The other scenes use different layouts, so this scene must look distinct.`);
  lines.push(`Invent a fresh layout and motion for THIS scene (scene ${index + 1} of ${total}); it must not look like a stock template. Make the scene feel intentional and art-directed.`);
  if (feedback) {
    lines.push("");
    lines.push("Your previous HTML for this scene was rejected by automatic checks. Fix ALL of these errors and return the complete corrected JSON {\"html\":\"...\"} only:");
    lines.push(String(feedback).slice(0, 1500));
  }
  return lines.join("\n");
}

export function sceneRetryPrompt(errors) {
  return [
    "Your previous answer was rejected. Fix ALL of these errors and return the complete corrected JSON object only: {\"html\":\"...\"}",
    ...errors.slice(0, 8).map((e, i) => `${i + 1}. ${e}`),
  ].join("\n");
}
