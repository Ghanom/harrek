// Prompts for the AI scene generator: one self-contained HyperFrames composition (HTML + CSS + GSAP)
// written from scratch for each storyboard scene. No fixed templates.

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
6. Motion: one timeline var tl = gsap.timeline({paused:true}); register window.__timelines['main'] = tl. Clear entrance in the first 1.2s with staggered eased tweens (use ease 'expo.out', 'back.out(1.7)', 'power3.out', 'circ.out', 'sine.inOut'...). Never use linear or 'none' easing for entrance moves; no cold linear motion. Add gentle ambient motion until the end; last tween ends at >= the scene DURATION. Keep all main text visible at the end (no global fade out).
7. Light and safe: NO filter: blur(), NO backdrop-filter, NO drop-shadow, NO heavy shadows. Max ~35 DOM elements. No canvas/video/canvas scripts. HTML under 18KB.
8. GSAP API: use only standard gsap.timeline, gsap.to/from/fromTo/set. NEVER call gsap.utils.* (including colorMix) — it is not available. Use CSS color-mix() or plain brand colours instead.
9. Text: use the scene headline, subtext, badge, cta as given (do not invent new claims). Write them safely in JS with textContent (or HTML-escape &, <, >). Never put the characters </script> inside a script string or in visible text.
10. Output pure JSON {"html":"..."} where newlines in html are escaped as \\n.
11. Colors: define --bg, --primary, --secondary, --accent in :root with the EXACT hex values given in DATA (not the skeleton example), and use ALL four. Do not introduce any colour outside this palette (no default blue/cyan/purple unless it is in the palette).
12. Layout diversity: each scene must use a DIFFERENT composition (split, diagonal, side band, circular, stacked, grid, timeline, chart). Vary the position of the headline and graphics. Never repeat the same layout in two scenes.
13. Fill the canvas with real motion graphics: big animated year numbers, an animated timeline, an ascending chart, a neural network of dots and lines, robot/chip icons, bars and geometric shapes. More than 25% of pixels lit, spread across the whole frame. No large empty areas, no big empty card. High energy, quick transitions, no blue unless in the palette.
14. Text limits: headline max 2 lines, subtext max 2 lines, small font sizes. Keep all text inside the safe area with auto-fit (clamp font-size with vw units). Never clip.
15. CTA: only the last scene may render a CTA button. For non-last scenes, do not render any button and do not put CTA words in badge/headline/subtext.
16. Branding: never show the studio name, handle, logo text, or site CTA ("جرّب حرّك دكا") unless the brief is about the studio. Do not add a footer advertising the studio; keep the frame focused on the client's subject.
17. Space and overlap: keep empty space below 50%, spread shapes across the frame, and never let text rectangles overlap. Use one clear text block per zone with readable contrast (≥ 4.5:1).
18. Content focus: every word on screen must come from the client brief / SCENE JSON and describe the client's product. Never use generic placeholders like "فكرتك تتحول لفيديو", "من الفكرة إلى الريل الجاهز", "طلب اليوم", "كل رشفة", "باش تطلق", "ريل عمودي جاهز". Never show studio name, handle, or studio CTA unless the brief is about the studio. Each scene must have a visually distinct composition (different layout, colors emphasis, shapes) from the other scenes.`;
}

export function sceneUserPrompt({ scene, storyboard, options, brand, duration, index, total, reference, feedback }) {
  const data = {
    sceneId: scene.id,
    sceneIndex: index + 1,
    sceneCount: total,
    duration: duration,
    width: options.width,
    height: options.height,
    fps: options.fps,
    colors: options.colors,
    style: options.style,
    brand: { name: brand?.name || "حرّك", handle: brand?.handle || "@harrek.motion" },
    role: scene.role,
    headline: scene.headline,
    subtext: scene.subtext,
    badge: scene.badge,
    items: scene.items || [],
    number: scene.number,
    prefix: scene.prefix,
    suffix: scene.suffix,
    cta: scene.cta || (index === total - 1 ? options.cta : ""),
    isLast: index === total - 1,
    motionPlan: scene.motion || "",
    videoTitle: storyboard.title,
  };
  const lines = [];
  lines.push("Write the HTML scene for this SCENE JSON. Follow the skeleton and every hard rule.");
  lines.push(`DATA_WIDTH=${options.width}, DATA_HEIGHT=${options.height}, DATA_DURATION=${duration}, colors: bg ${options.colors.bg}, primary ${options.colors.primary}, secondary ${options.colors.secondary}, accent ${options.colors.accent}.`);
  lines.push("");
  lines.push("SCENE JSON:");
  lines.push(JSON.stringify(data, null, 2));
  if (reference?.description) {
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
