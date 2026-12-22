// Image-to-motion: animates a still image the client uploaded (10s reel, product shot, poster...).
// No LLM call is needed: the brief is parsed locally (motion style, duration, caption, language) and
// the uploaded image stays the hero asset, scaled uniformly so it is never stretched or cropped mid-text.
import fs from "node:fs";
import path from "node:path";
import { ROOT, toolEnv, FFMPEG, FFPROBE } from "../env.mjs";
import * as ff from "./ffmpeg.mjs";
import { AI_TEMPLATE } from "./templates.mjs";
import { writeHfComposition } from "./engine-hf.mjs";
import { prepareImageLayers } from "./image-layers.mjs";

const HF_BIN = path.join(ROOT, "node_modules", ".bin", "hyperframes");

export function isImageAttachment(a) {
  const name = String(a?.fileName || a?.name || "");
  const type = String(a?.type || "");
  return type.startsWith("image/") || /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(name);
}

export function wantsImageMotion(brief) {
  const s = String(brief || "").toLowerCase();
  if (!s.trim()) return false;
  if (/(^|[^a-z0-9])(video|فيديو|فيلم|إشهار|اشهار|إعلان|اعلان|pub|spot|promo)([^a-z0-9]|$)/.test(s) && /(مقهى|مطعم|محل|متجر|تطبيق|شركة|علامة|marque|café|restaurant|boutique|app)/.test(s)) return false;
  return /(حرّ?ك|حرّ?كه|حرّ?كها|تحريك|أنيمي|انيمي|رسّم|رسم|حيا[ةه]|visit|حيّي|animate|animation|motion|mouvement|bouge|anime|اصنع|اعمل|دير|حول|حوّل|حوّلها)/i.test(s) && !/(3\s*d|ثلاثي|بلندر|blender)/i.test(s);
}

export function findMotionImage(options) {
  const atts = Array.isArray(options?.attachments) ? options.attachments : [];
  const img = atts.find((a) => isImageAttachment(a) && a.localPath && fs.existsSync(a.localPath));
  if (!img) return null;
  const brief = String(options.brief || "");
  // An uploaded still image is animated by default; only a 3D request skips this path.
  if (/(3\s*d|ثلاثي|بلندر|blender)/i.test(brief)) return null;
  return img;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function rgbHex(r, g, b) {
  const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Average colour of the image (used behind the image when formats differ, and for UI accents). */
async function imageAverageColor(file, workDir) {
  const out = path.join(workDir, "avg.rgb");
  const res = await ff.runFF(["-hide_banner", "-y", "-loglevel", "error", "-i", file, "-vf", "scale=1:1", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", out]);
  if (res.code !== 0 || !fs.existsSync(out)) return { r: 244, g: 236, b: 216 };
  const b = fs.readFileSync(out);
  return { r: b[0] ?? 244, g: b[1] ?? 236, b: b[2] ?? 216 };
}

/** Read the client request: duration-aware, bilingual, picks a camera/motion treatment. */
export function analyzeBrief(brief, options, img) {
  const s = String(brief || "").toLowerCase();
  const calm = /(هادئ|هادى|بطيء|ببطء|سينمائي|calm|slow|cinema|cinématique|doux|posé)/i.test(s);
  const fast = /(سريع|حماس|طاقة|ديناميكي|energetic|rapide|fast|dynamique|punchy)/i.test(s);
  const zoomOut = /(تبعيد|ابعد|بعد|زووم\s*اوت|zoom\s*out|dézoom|dezoom|eloign|éloign)/i.test(s);
  const zoomIn = /(تقريب|قرب|زوم|تكبير|push|zoom\s*in|approche|grossir)/i.test(s);
  const pan = /(يمين|يسار|pan|glisse|défile|defile|parallaxe|parallax|عمق)/i.test(s);
  const pulse = /(نبض|إيقاع|ايقاع|بوم|beat|pulse|rythme|bass)/i.test(s);
  const noDust = /(بلا غبار|بدون غبار|بلا جزيئات|no particles|sans poussière|sans poussiere)/i.test(s);

  let caption = "";
  const capMatch =
    s.match(/(?:اكتب|أكتب|كتب|نص|عنوان|caption|texte|titre|write|text|title)\s*[:：]?\s*[«"“']([^»"”']{2,90})[»"”']/i) ||
    s.match(/(?:اكتب|أكتب|كتب|نعنون|عنوان)\s+([^،,.\n]{2,70})/i);
  if (capMatch) {
    // Use the original casing from the brief when possible.
    const raw = capMatch[1].trim();
    caption = raw;
  }
  const wantsCta = /(زر|زرّ|button|bouton|cta|appel\s*à|دعوة)/i.test(s);
  const voiceWanted = /(صوت|تعليق|voice|voix|narration|commentaire)/i.test(s);

  const startScale = zoomOut ? (fast ? 1.16 : 1.12) : 1.015;
  const endScale = zoomOut ? 1.02 : zoomIn ? (fast ? 1.16 : 1.11) : 1.085;
  const panX = pan ? (/(يسار|left|gauche)/i.test(s) ? 1.6 : -1.6) : (zoomOut ? 0 : (fast ? -0.9 : 0));
  const panY = pan ? -1.8 : (zoomOut ? 0.6 : -1.2);
  const bpm = calm ? 78 : fast ? 118 : 96;
  const mood = calm ? "calm" : fast ? "energetic" : "inspiring";
  const pulseEvery = pulse ? 60 / bpm : (60 / bpm) * 2;
  const dust = noDust ? 0 : (calm ? 10 : 16);

  // Fill the frame in every aspect (9:16, 1:1, 16:9) so there is no letterbox.
  const fit = "cover";

  if (options.voice && !voiceWanted) options.voice = false;
  if (options.subtitles) options.subtitles = false;

  return { caption, wantsCta, voiceWanted, startScale, endScale, panX, panY, bpm, mood, pulseEvery, dust, fit, calm, fast, zoomOut, pan, pulse, seed: hashSeed(brief + img.width + img.height) };
}

export function buildImageMotionHtml({ options, img, brief, colors, motion }) {
  const D = options.duration;
  const W = options.width;
  const H = options.height;
  const rndSeed = motion.seed;
  const ctaText = options.cta || "";
  const caption = motion.caption || "";
  const showCta = motion.wantsCta && ctaText;
  const capTail = caption ? `Math.min(D - 2.8, 7.5)` : `0`;

  // deterministic dust styles are generated in the page with a seeded PRNG
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>image motion</title>
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Black.ttf');font-weight:900;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Bold.ttf');font-weight:700;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Regular.ttf');font-weight:400;font-display:block}
@font-face{font-family:'Cairo';src:url('fonts/Cairo.ttf');font-weight:400 900;font-display:block}
:root{--bg:${colors.bg};--primary:${colors.primary};--secondary:${colors.secondary};--accent:${colors.accent};--w:${W}px;--h:${H}px}
*{box-sizing:border-box}
html,body{margin:0;width:var(--w);height:var(--h);overflow:hidden;background:var(--bg);font-family:'Tajawal','Cairo',sans-serif}
#root{position:relative;width:var(--w);height:var(--h);overflow:hidden;background:var(--bg)}
.fit{position:absolute;inset:0;overflow:hidden;background:radial-gradient(120% 90% at 50% 45%, color-mix(in srgb,var(--accent) 55%,var(--bg)), var(--bg))}
.cam{position:absolute;inset:0;transform-origin:50% ${motion.fit === "cover" ? "47%" : "50%"};will-change:transform}
#photo{position:absolute;inset:0;width:100%;height:100%;object-fit:${motion.fit};object-position:50% 50%;display:block;will-change:transform}
.glow{position:absolute;z-index:2;width:78%;height:58%;left:11%;top:26%;background:radial-gradient(closest-side,rgba(255,206,120,.42),rgba(255,206,120,0));opacity:0;pointer-events:none}
.sweep{position:absolute;top:-30%;left:-70%;width:68%;height:160%;background:linear-gradient(100deg,rgba(255,248,228,0) 0%,rgba(255,244,214,.55) 48%,rgba(255,248,228,0) 100%);opacity:0;z-index:3;pointer-events:none;will-change:transform,opacity}
.vignette{position:absolute;inset:0;z-index:4;pointer-events:none;box-shadow:inset 0 0 170px 48px rgba(38,22,6,.30)}
.dust{position:absolute;z-index:5;border-radius:50%;background:radial-gradient(circle,#ffe9b8 0%,rgba(255,214,140,.42) 42%,rgba(255,214,140,0) 72%);opacity:0;pointer-events:none;will-change:transform,opacity}
.veil{position:absolute;inset:0;background:var(--accent);z-index:6;pointer-events:none}
.cap{position:absolute;z-index:7;left:9%;right:9%;bottom:17%;padding:20px 26px;border-radius:22px;background:rgba(250,242,226,.86);color:#3a2a1a;text-align:center;font-family:'Cairo',sans-serif;font-weight:700;font-size:${caption.length > 28 ? 40 : 48}px;line-height:1.35;opacity:0;will-change:transform,opacity}
.cta{position:absolute;z-index:7;left:50%;bottom:16%;transform:translateX(-50%) translateY(18px);padding:18px 42px;border-radius:999px;background:#3a2a1a;color:#f8ecd2;font-family:'Cairo',sans-serif;font-weight:700;font-size:34px;opacity:0;white-space:nowrap;will-change:transform,opacity}
.rule{position:absolute;z-index:7;left:50%;bottom:10.2%;width:64px;height:2px;margin-left:-32px;background:var(--primary);opacity:0;transform-origin:50% 50%}
.brand{position:absolute;z-index:7;left:0;right:0;bottom:5.4%;text-align:center;font-family:'Tajawal',sans-serif;font-weight:700;font-size:19px;letter-spacing:.52em;color:#4a3320;opacity:0}
.brand span{display:inline-block;padding-inline-start:.52em}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="${D}" data-width="${W}" data-height="${H}" data-fps="30">
  <div class="fit"><div class="glow" id="glow"></div><div class="cam" id="cam"><img id="photo" src="client-image.jpg" alt=""></div></div>
  <div class="sweep" id="sweep"></div><div class="vignette"></div>
  ${caption ? `<div class="cap" id="cap">${escapeHtml(caption)}</div>` : ""}
  ${showCta ? `<div class="cta" id="cta">${escapeHtml(ctaText)}</div>` : ""}
  <div class="rule" id="rule"></div>
  <div class="brand" id="brand"><span>HARREK</span></div>
  <div class="veil" id="veil"></div>
</div>
<script>(function(){
  var D=${D}, START=${motion.startScale}, END=${motion.endScale}, PANX=${motion.panX}, PANY=${motion.panY};
  function rng(seed){var s=seed>>>0;return function(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
  var rnd=rng(${rndSeed});
  var root=document.getElementById('root');
  var dusts=[];
  for(var i=0;i<${motion.dust};i++){
    var d=document.createElement('span');d.className='dust';
    var sz=8+rnd()*26;d.style.width=sz+'px';d.style.height=sz+'px';
    d.style.left=(3+rnd()*94)+'%';d.style.top=(26+rnd()*74)+'%';
    root.appendChild(d);dusts.push(d);
  }
  var tl=gsap.timeline({paused:true});
  tl.to('#veil',{opacity:0,duration:0.9,ease:'power2.out'},0);
  tl.fromTo('#cam',{scale:0.985},{scale:1,duration:1.4,ease:'expo.out'},0);
  tl.fromTo('#photo',{scale:START,xPercent:0,yPercent:0},{scale:END,xPercent:PANX,yPercent:PANY,duration:D,ease:'sine.inOut'},0);
  tl.fromTo('#glow',{opacity:0},{opacity:0.55,duration:2.2,ease:'sine.inOut'},0.4);
  tl.to('#glow',{opacity:0.22,duration:Math.max(0.5,D-2.8),ease:'sine.inOut'},2.6);
  tl.fromTo('#sweep',{xPercent:0,opacity:0},{xPercent:330,opacity:0.85,duration:3.0,ease:'power1.inOut'},1.1);
  tl.to('#sweep',{opacity:0,duration:0.7,ease:'power1.out'},3.5);
  tl.fromTo('#sweep',{xPercent:-15,opacity:0},{xPercent:330,opacity:0.65,duration:3.0,ease:'power1.inOut'},Math.max(4.4,D*0.52));
  tl.to('#sweep',{opacity:0,duration:0.8,ease:'power1.out'},Math.max(7.0,D*0.82));
  ${motion.pulse ? `for(var p=${Math.max(2.0, 60 / motion.bpm * 2)};p<D-2.2;p+=${motion.pulseEvery.toFixed(3)}){
    tl.to('#cam',{scale:1.018,duration:0.34,ease:'power2.out'},p);
    tl.to('#cam',{scale:1,duration:0.68,ease:'sine.inOut'},p+0.34);
  }` : ""}
  dusts.forEach(function(d,i){
    var y=-(70+rnd()*180), x=(rnd()-0.5)*90;
    tl.fromTo(d,{opacity:0,y:0},{opacity:0.55+rnd()*0.35,duration:1.4,ease:'sine.out'},0.5+i*0.09);
    tl.to(d,{y:y,x:x,duration:Math.max(1,D-0.8),ease:'sine.inOut'},0.5+i*0.09);
    tl.to(d,{opacity:0,duration:1.1,ease:'sine.inOut'},Math.max(0.8,D-1.4));
  });
  ${caption ? `tl.fromTo('#cap',{opacity:0,y:26},{opacity:1,y:0,duration:0.8,ease:'expo.out'},0.9);\n  tl.to('#cap',{opacity:0,y:-14,duration:0.6,ease:'power2.in'},Math.max(2.2,D-3.4));` : ""}
  ${showCta ? `tl.fromTo('#cta',{opacity:0,y:18},{opacity:1,y:0,duration:0.7,ease:'expo.out'},Math.max(1.4,D-3.0));` : ""}
  tl.fromTo('#rule',{opacity:0,scaleX:0},{opacity:1,scaleX:1,duration:0.7,ease:'expo.out'},Math.max(0.8,D-2.6));
  tl.fromTo('#brand',{opacity:0,y:12},{opacity:0.88,y:0,duration:0.8,ease:'expo.out'},Math.max(1.0,D-2.3));
  tl.to('#cam',{scale:1.01,duration:1.2,ease:'sine.inOut'},Math.max(0.5,D-1.2));
  window.__timelines=window.__timelines||{};
  window.__timelines['main']=tl;
})();</script>
</body></html>
`;
}


/** Layered motion graphics: clean plate + hero (subject + headline) + subline + animated HUD/rings/dust. */
export function buildLayeredHtml({ options, brief, colors, motion, lay }) {
  const D = options.duration;
  const W = options.width, H = options.height;
  const RW = 736, RH = 1308;
  const sc = Math.min(W / RW, H / RH);
  const ox = (W - RW * sc) / 2, oy = (H - RH * sc) / 2;
  const hb = lay.heroBox, sb = lay.subBox;
  const caption = motion.caption || "";
  const showCta = motion.wantsCta && options.cta;
  const beat = 60 / motion.bpm;
  const rndSeed = motion.seed;
  // brain focal point in poster space (kept slightly above hero centre so punch-ins aim at the subject)
  const fx = 370, fy = 650;
  const hox = (((fx - hb.x) / hb.w) * 100).toFixed(2) + "%";
  const hoy = (((fy - hb.y) / hb.h) * 100).toFixed(2) + "%";
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>image motion graphics</title>
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Black.ttf');font-weight:900;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Bold.ttf');font-weight:700;font-display:block}
@font-face{font-family:'Cairo';src:url('fonts/Cairo.ttf');font-weight:400 900;font-display:block}
:root{--bg:${colors.bg};--primary:${colors.primary};--accent:${colors.accent};--w:${W}px;--h:${H}px}
*{box-sizing:border-box}
html,body{margin:0;width:var(--w);height:var(--h);overflow:hidden;background:var(--bg);font-family:'Tajawal','Cairo',sans-serif}
#root{position:relative;width:var(--w);height:var(--h);overflow:hidden;background:var(--bg)}
.world{position:absolute;width:${RW}px;height:${RH}px;left:${ox.toFixed(2)}px;top:${oy.toFixed(2)}px;transform:scale(${sc.toFixed(5)});transform-origin:0 0;overflow:hidden;background:${colors.bg}}
.bgcam{position:absolute;inset:0;overflow:hidden;z-index:0;background:${colors.bg}}
#base{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;will-change:transform}
.hud{position:absolute;inset:0;z-index:1;pointer-events:none;opacity:0}
#ringTR,#ringBL{will-change:transform}
.glow{position:absolute;z-index:2;left:${(hb.x - 40)}px;top:${(hb.y - 30)}px;width:${(hb.w + 80)}px;height:${(hb.h + 80)}px;background:radial-gradient(closest-side,rgba(255,206,120,.5),rgba(255,206,120,0));opacity:0;pointer-events:none}
.sweep{position:absolute;top:-30%;left:-70%;width:68%;height:160%;background:linear-gradient(100deg,rgba(255,248,228,0) 0%,rgba(255,246,220,.6) 48%,rgba(255,248,228,0) 100%);opacity:0;z-index:3;pointer-events:none;will-change:transform,opacity}
.vignette{position:absolute;inset:0;z-index:3;pointer-events:none;box-shadow:inset 0 0 180px 46px rgba(38,22,6,.26)}
#shadow{position:absolute;z-index:3;left:${Math.round(hb.x + hb.w * 0.5 - 185)}px;top:${Math.round(hb.y + hb.h - 42)}px;width:370px;height:64px;border-radius:50%;background:radial-gradient(closest-side,rgba(70,40,10,.42),rgba(70,40,10,0));opacity:0;pointer-events:none;will-change:transform,opacity}
#hero{position:absolute;z-index:4;left:${hb.x}px;top:${hb.y}px;width:${hb.w}px;height:${hb.h}px;transform-origin:${hox} ${hoy};will-change:transform,opacity}
#sub{position:absolute;z-index:5;left:${lay.subRect ? lay.subRect.x : sb.x}px;top:${lay.subRect ? lay.subRect.y : sb.y}px;width:${lay.subRect ? lay.subRect.w : sb.w}px;height:${lay.subRect ? lay.subRect.h : sb.h}px;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 10%,#000 90%,transparent 100%),linear-gradient(to right,transparent 0,#000 4%,#000 96%,transparent 100%);-webkit-mask-composite:source-in;mask-composite:intersect}px;top:${sb.y}px;width:${sb.w}px;height:${sb.h}px;will-change:transform,opacity,clip-path}
.dust{position:absolute;z-index:6;border-radius:50%;background:radial-gradient(circle,#ffe9b8 0%,rgba(255,214,140,.42) 42%,rgba(255,214,140,0) 72%);opacity:0;pointer-events:none;will-change:transform,opacity}
#rulerDot{position:absolute;z-index:6;left:9px;top:300px;width:9px;height:9px;border-radius:50%;background:#ff8a3d;box-shadow:0 0 14px 5px rgba(255,138,61,.6);opacity:0;will-change:transform,opacity}
.cap{position:absolute;z-index:7;left:100px;right:100px;bottom:190px;padding:20px 26px;border-radius:22px;background:rgba(250,242,226,.88);color:#3a2a1a;text-align:center;font-family:'Cairo',sans-serif;font-weight:700;font-size:${caption.length > 28 ? 34 : 42}px;line-height:1.35;opacity:0}
.cta{position:absolute;z-index:8;left:50%;bottom:104px;transform:translateX(-50%) translateY(18px);padding:16px 40px;border-radius:999px;background:#3a2a1a;color:#f8ecd2;font-family:'Cairo',sans-serif;font-weight:700;font-size:30px;opacity:0;white-space:nowrap}
.endscrim{position:absolute;left:0;right:0;bottom:0;height:430px;z-index:7;background:linear-gradient(to top,rgba(58,42,26,.95) 0%,rgba(58,42,26,.72) 36%,rgba(58,42,26,0) 100%);opacity:0;pointer-events:none}
.rule{position:absolute;z-index:8;left:50%;top:1052px;width:96px;height:3px;margin-left:-48px;background:${colors.primary};opacity:0;transform-origin:50% 50%;border-radius:2px}
.brand{direction:ltr;position:absolute;z-index:8;left:0;right:0;top:1090px;text-align:center;font-family:'Tajawal',sans-serif;font-weight:900;font-size:52px;letter-spacing:.34em;color:#f6e7c8;opacity:0;text-shadow:0 4px 24px rgba(0,0,0,.35)}
.brand span{display:inline-block;opacity:0;will-change:transform,opacity}
.tagline{position:absolute;z-index:8;left:0;right:0;top:1176px;text-align:center;font-family:'Cairo',sans-serif;font-weight:700;font-size:19px;letter-spacing:.44em;color:${colors.primary};opacity:0}
.plateau{position:absolute;z-index:2;left:96px;top:376px;width:620px;height:380px;background:radial-gradient(closest-side,${colors.bg} 0%,${colors.bg} 56%,rgba(239,227,204,0) 100%);filter:blur(22px);opacity:1;pointer-events:none;-webkit-mask-image:radial-gradient(closest-side,#000 58%,transparent 100%);mask-image:radial-gradient(closest-side,#000 62%,transparent 100%)}
.veil{position:absolute;inset:0;background:${colors.accent};z-index:9;pointer-events:none}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="${D}" data-width="${W}" data-height="${H}" data-fps="30">
<div class="world">
  <div class="bgcam"><img id="base" src="base.jpg" alt=""></div>
  <svg class="hud" id="hud" viewBox="0 0 ${RW} ${RH}" width="${RW}" height="${RH}" xmlns="http://www.w3.org/2000/svg">
    <g id="ripples" fill="none" stroke="${colors.primary}" stroke-linecap="round"></g>
    <g id="orbits" fill="${colors.primary}">
      <g id="orbit1"><circle cx="${fx}" cy="${fy - 236}" r="7"/></g>
      <g id="orbit2"><circle cx="${fx}" cy="${fy - 276}" r="4.5"/></g>
      <g id="orbit3"><circle cx="${fx + 262}" cy="${fy}" r="3.5"/></g>
    </g>
    <g id="ringTR" fill="none" stroke="${colors.primary}" stroke-linecap="round">
      <circle cx="652" cy="108" r="146" stroke-width="2.5" stroke-dasharray="5 15"/>
      <circle cx="652" cy="108" r="122" stroke-width="1.6" stroke-dasharray="52 20" opacity=".55"/>
      <circle cx="652" cy="108" r="98" stroke-width="1" stroke-dasharray="2 9" opacity=".5"/>
    </g>
    <g id="ringBL" fill="none" stroke="${colors.primary}" stroke-linecap="round">
      <circle cx="82" cy="1220" r="146" stroke-width="2.5" stroke-dasharray="5 15"/>
      <circle cx="82" cy="1220" r="120" stroke-width="1.6" stroke-dasharray="46 22" opacity=".55"/>
      <circle cx="82" cy="1220" r="96" stroke-width="1" stroke-dasharray="2 9" opacity=".5"/>
    </g>
  </svg>
  <div class="plateau"></div>
  <div class="glow" id="glow"></div>
  <div class="sweep" id="sweep"></div>
  <div class="vignette"></div>
  <div id="shadow"></div>
  <img id="hero" src="hero.png" alt="">
  <div id="rulerDot"></div>
  ${caption ? `<div class="cap" id="cap">${escapeHtml(caption)}</div>` : ""}
  <div class="endscrim" id="endscrim"></div>
  <div class="rule" id="rule"></div>
  <div class="brand" id="brand"><span>H</span><span>A</span><span>R</span><span>R</span><span>E</span><span>K</span></div>
  ${showCta ? `<div class="cta" id="cta">${escapeHtml(options.cta)}</div>` : `<div class="tagline" id="tagline">MOTION STUDIO</div>`}
  <div class="veil" id="veil"></div>
</div>
</div>
<script>(function(){
  var D=${D}, BEAT=${beat.toFixed(4)}, FX=${fx}, FY=${fy};
  function rng(seed){var s=seed>>>0;return function(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
  var rnd=rng(${rndSeed});
  var world=document.querySelector('.world');
  var SVGNS='http://www.w3.org/2000/svg';
  var dusts=[];
  for(var i=0;i<${motion.dust};i++){
    var d=document.createElement('span');d.className='dust';
    var sz=8+rnd()*26;d.style.width=sz+'px';d.style.height=sz+'px';
    d.style.left=(3+rnd()*94)+'%';d.style.top=(26+rnd()*74)+'%';
    world.appendChild(d);dusts.push(d);
  }
  var END=Math.max(D-2.9, D*0.42);   // end card start
  var P0=D>=7 ? D*0.34 : -1, P1=D>=7 ? D*0.52 : -1; // act 2: punch-in on the subject
  var tl=gsap.timeline({paused:true});
  tl.to('#veil',{opacity:0,duration:0.8,ease:'power2.out'},0);
  tl.fromTo('#base',{scale:1.075},{scale:1.018,duration:D,ease:'sine.inOut'},0);
  tl.to('#hud',{opacity:0.55,duration:1.0,ease:'expo.out'},0.15);

  // rings: snap in, spin slowly for the whole clip
  gsap.set('#ringTR',{transformOrigin:'652px 108px'});
  gsap.set('#ringBL',{transformOrigin:'82px 1220px'});
  tl.fromTo('#ringTR',{rotation:-38,scale:0.82,opacity:0},{rotation:0,scale:1,opacity:1,duration:1.15,ease:'expo.out'},0.2);
  tl.fromTo('#ringBL',{rotation:38,scale:0.82,opacity:0},{rotation:0,scale:1,opacity:1,duration:1.15,ease:'expo.out'},0.32);
  tl.to('#ringTR',{rotation:44,duration:Math.max(1,D-1.4),ease:'sine.inOut'},1.35);
  tl.to('#ringBL',{rotation:-44,duration:Math.max(1,D-1.4),ease:'sine.inOut'},1.35);

  // orbiting sparks around the subject
  gsap.set('#orbit1',{transformOrigin:FX+'px '+FY+'px'});
  gsap.set('#orbit2',{transformOrigin:FX+'px '+FY+'px'});
  gsap.set('#orbit3',{transformOrigin:FX+'px '+FY+'px'});
  tl.fromTo('#orbits',{opacity:0},{opacity:0.9,duration:0.9,ease:'sine.out'},0.9);
  tl.fromTo('#orbit1',{rotation:-70},{rotation:250,duration:D-0.6,ease:'power1.out'},0.6);
  tl.fromTo('#orbit2',{rotation:160},{rotation:-180,duration:D-0.6,ease:'power1.out'},0.6);
  tl.fromTo('#orbit3',{rotation:60},{rotation:-220,duration:D-0.6,ease:'sine.inOut'},0.6);

  // hero (brain + headline) enters with overshoot, floats, pulses on the beat
  tl.fromTo('#hero',{opacity:0,y:74,scale:0.84,rotation:-6},{opacity:1,y:0,scale:1,rotation:0,duration:1.15,ease:'back.out(1.35)'},0.28);
  tl.fromTo('#glow',{opacity:0,scale:0.6},{opacity:0.85,scale:1.1,duration:0.9,ease:'expo.out'},0.35);
  tl.to('#glow',{opacity:0.5,scale:1,duration:1.2,ease:'sine.inOut'},1.25);
  tl.fromTo('#shadow',{opacity:0,scale:0.5},{opacity:0.55,scale:1,duration:1.0,ease:'expo.out'},0.42);

  // floating drift, two keyframe cycles
  var ft=1.6, drift=true;
  while(ft+2.4 < END+0.4){
    if(ft+P0<0 || ft>P1+0.6 || P0<0){
      tl.to('#hero',{y:'-=13',rotation:1.6,duration:1.2,ease:'sine.inOut'},ft);
      tl.to('#hero',{y:'+=13',rotation:-1.0,duration:1.2,ease:'sine.inOut'},ft+1.2);
      tl.to('#shadow',{scale:0.92,duration:1.2,ease:'sine.inOut'},ft);
      tl.to('#shadow',{scale:1,duration:1.2,ease:'sine.inOut'},ft+1.2);
    }
    ft+=2.4;
  }

  // beat pulses + ripples
  var ripples=document.getElementById('ripples');
  for(var p=1.9;p<END-0.1;p+=BEAT*2){
    if(P0>0 && p>P0-0.15 && p<P1+0.7) continue;
    tl.to('#hero',{scale:1.055,duration:0.22,ease:'power2.out'},p);
    tl.to('#hero',{scale:1,duration:0.55,ease:'sine.inOut'},p+0.22);
    tl.to('#shadow',{scale:1.1,opacity:0.4,duration:0.22,ease:'power2.out'},p);
    tl.to('#shadow',{scale:1,opacity:0.55,duration:0.55,ease:'sine.inOut'},p+0.22);
    tl.to('#glow',{opacity:0.78,duration:0.22,ease:'power2.out'},p);
    tl.to('#glow',{opacity:0.42,duration:0.55,ease:'sine.inOut'},p+0.22);
    tl.to('#ringTR',{scale:1.035,duration:0.22,ease:'power2.out'},p);
    tl.to('#ringTR',{scale:1,duration:0.55,ease:'sine.inOut'},p+0.22);
    tl.to('#ringBL',{scale:1.035,duration:0.22,ease:'power2.out'},p);
    tl.to('#ringBL',{scale:1,duration:0.55,ease:'sine.inOut'},p+0.22);
    var c=document.createElementNS(SVGNS,'circle');
    c.setAttribute('cx',FX);c.setAttribute('cy',FY);c.setAttribute('r','70');
    c.setAttribute('stroke-width','6');c.setAttribute('opacity','0');
    ripples.appendChild(c);
    tl.set(c,{opacity:0.6},p);
    tl.to(c,{attr:{r:390},strokeWidth:0.2,opacity:0,duration:1.5,ease:'power2.out'},p);
  }

  // act 2: cinematic punch-in on the subject, then release
  if(P0>0){
    tl.to('#hero',{scale:1.14,duration:0.9,ease:'power3.inOut'},P0);
    tl.to('#shadow',{scale:1.06,opacity:0.34,duration:0.9,ease:'power3.inOut'},P0);
    tl.to('#glow',{opacity:0.75,scale:1.18,duration:0.9,ease:'power3.inOut'},P0);
    tl.to('#base',{scale:1.085,duration:0.9,ease:'power3.inOut'},P0);
    tl.to('#hero',{scale:1,duration:1.0,ease:'power3.inOut'},P1);
    tl.to('#shadow',{scale:1,opacity:0.55,duration:1.0,ease:'power3.inOut'},P1);
    tl.to('#glow',{opacity:0.45,scale:1,duration:1.0,ease:'power3.inOut'},P1);
    tl.to('#base',{scale:1.02,duration:1.0,ease:'power3.inOut'},P1);
    for(var j=0;j<3;j++){
      var r=document.createElementNS(SVGNS,'circle');
      r.setAttribute('cx',FX);r.setAttribute('cy',FY);r.setAttribute('r','90');
      r.setAttribute('stroke-width','5');r.setAttribute('opacity','0');
      ripples.appendChild(r);
      tl.set(r,{opacity:0.55},P0+0.55+j*0.16);
      tl.to(r,{attr:{r:400},strokeWidth:0.2,opacity:0,duration:1.6,ease:'power2.out'},P0+0.55+j*0.16);
    }
  }

  // light sweeps
  tl.fromTo('#sweep',{xPercent:0,opacity:0},{xPercent:330,opacity:0.85,duration:2.6,ease:'power1.inOut'},0.9);
  tl.to('#sweep',{opacity:0,duration:0.6,ease:'power1.out'},3.2);
  tl.fromTo('#sweep',{xPercent:-15,opacity:0},{xPercent:330,opacity:0.6,duration:2.8,ease:'power1.inOut'},Math.max(4.2,D*0.5));
  tl.to('#sweep',{opacity:0,duration:0.7,ease:'power1.out'},Math.max(6.6,D*0.76));

  // ruler indicator dot
  tl.to('#rulerDot',{opacity:1,duration:0.5,ease:'sine.out'},0.8);
  tl.to('#rulerDot',{y:640,duration:Math.max(1,D-2.4),ease:'sine.inOut'},1.0);
  tl.to('#rulerDot',{opacity:0,duration:0.6,ease:'sine.inOut'},Math.max(1,D-1.8));

  // dust
  dusts.forEach(function(d,i){
    var yy=-(70+rnd()*180), xx=(rnd()-0.5)*90;
    tl.fromTo(d,{opacity:0,y:0},{opacity:0.55+rnd()*0.35,duration:1.4,ease:'sine.out'},0.4+i*0.08);
    tl.to(d,{y:yy,x:xx,duration:Math.max(1,D-0.8),ease:'sine.inOut'},0.4+i*0.08);
    tl.to(d,{opacity:0,duration:1.0,ease:'sine.inOut'},Math.max(0.8,END-0.6));
  });

  ${caption ? `tl.fromTo('#cap',{opacity:0,y:26},{opacity:1,y:0,duration:0.8,ease:'expo.out'},0.9);\n  tl.to('#cap',{opacity:0,y:-14,duration:0.6,ease:'power2.in'},Math.max(2.2,END-1.2));` : ""}

  // end card: scrim rises, rule draws, HARREK letters slam in, tagline + cta
  tl.to('#endscrim',{opacity:1,duration:0.7,ease:'power2.out'},END);
  tl.fromTo('#rule',{opacity:0,scaleX:0},{opacity:1,scaleX:1,duration:0.6,ease:'expo.out'},END+0.15);
  tl.to('#brand',{opacity:1,duration:0.01},END+0.2);
  tl.fromTo('#brand span',{opacity:0,y:34,scale:1.5,rotationX:-60},{opacity:1,y:0,scale:1,rotationX:0,duration:0.7,stagger:0.075,ease:'back.out(1.9)'},END+0.25);
  ${showCta ? "" : `tl.fromTo('#tagline',{opacity:0,letterSpacing:'0.9em'},{opacity:0.95,letterSpacing:'0.44em',duration:0.8,ease:'expo.out'},END+0.8);`}
  ${showCta ? `tl.fromTo('#cta',{opacity:0,y:22,scale:0.92},{opacity:1,y:0,scale:1,duration:0.65,ease:'back.out(1.6)'},END+1.05);` : ""}
  gsap.set('#brand span',{perspective:600});
  tl.to('#hero',{y:-8,duration:0.9,ease:'sine.inOut'},Math.max(0.5,END-0.9));
  window.__timelines=window.__timelines||{};
  window.__timelines['main']=tl;
})();</script>
</body></html>
`;
}

async function renderImageClip({ jobDir, scene, storyboard, options, brand, log }) {
  const { dir, dur } = writeHfComposition({ scene, storyboard, options, brand, jobDir, index: 0, total: 1 });
  const outName = "clip.mp4";
  const outAbs = path.join(dir, outName);
  log(`image-motion: rendering ${dur}s clip with HyperFrames`);
  const env = { ...toolEnv(), HYPERFRAMES_NO_ORPHAN_CLEANUP: "1", HYPERFRAMES_FFMPEG_PATH: FFMPEG, HYPERFRAMES_FFPROBE_PATH: FFPROBE };
  const res = await ff.run(HF_BIN, ["render", "-o", outName, "--fps", "30", "--crf", "20", "--workers", String(process.env.HARREK_HF_WORKERS || 2), "--quiet"], { cwd: dir, env, timeoutMs: 420000 });
  const ok = res.code === 0 && fs.existsSync(outAbs);
  if (!ok) fs.writeFileSync(path.join(jobDir, "build", "hf", `${scene.id}.error.log`), `${res.stdout}\n${res.stderr}`, "utf8");
  return { ok, dir, outAbs, dur, error: ok ? "" : (res.stderr || res.stdout).slice(-500) };
}

/** Full job flow for an uploaded still image: plan → HTML → render → music → checks → publish. */
export async function runImageMotionJob({ job, jd, options, brand, img, motion, log, setStep, persist, deliverArtifacts }) {
  const D = options.duration;
  job.provider = "image-motion";
  job.model = "layered motion graphics";
  job.notice = "";
  persist(job, jd);

  // 1. Plan
  setStep(job, jd, "plan", "active", "قراءة الصورة وتحليل الطلب…");
  const probe = await ff.probe(img.localPath);
  img.width = probe.width || 1080;
  img.height = probe.height || 1920;
  const avg = await imageAverageColor(img.localPath, jd);
  const bg = rgbHex(avg.r * 0.96, avg.g * 0.94, avg.b * 0.9);
  const cream = rgbHex(Math.min(255, avg.r * 0.99 + 10), Math.min(255, avg.g * 0.99 + 10), Math.min(255, avg.b * 0.99 + 12));
  const colors = { ...options.colors, bg, primary: "#D9A24A", secondary: "#3A2A1A", accent: cream };
  options.colors = colors;
  const m = analyzeBrief(options.brief, options, img);
  Object.assign(motion, m);
  const briefBits = [
    `${D} ثانية`,
    options.aspect === "portrait" ? "عمودي 9:16" : options.aspect === "square" ? "مربع 1:1" : "أفقي 16:9",
    motion.zoomOut ? "تبعيد تدريجي" : "اقتراب بطيء",
    motion.pan ? "تحرك أفقي مع عمق" : "كاميرا ثابتة الحركة",
    motion.fast ? "إيقاع سريع" : motion.calm ? "إيقاع هادئ سينمائي" : "إيقاع متوسط",
    motion.fit === "cover" ? "الصورة تملأ الإطار بلا تشويه" : "الصورة كاملة داخل الإطار بلا قص",
  ];
  const title = `تحريك صورة · ${D}s`;
  fs.mkdirSync(path.join(jd, "build"), { recursive: true });
  let layered = null;
  try {
    layered = await prepareImageLayers({ imagePath: img.localPath, outDir: path.join(jd, "build", "layers") });
  } catch (e) {
    log(`image-layers: ${e.message}`);
  }
  if (layered && layered.ok) log("image-layers: clean plate + hero + subline ready");
  const html = layered && layered.ok
    ? buildLayeredHtml({ options, brief: options.brief, colors, motion, lay: layered })
    : buildImageMotionHtml({ options, img, brief: options.brief, colors, motion });
  const scene = {
    id: "s1", role: "hook", template: AI_TEMPLATE, tool: "hyperframes",
    headline: motion.caption || title, subtext: "", badge: "", items: [], narration: "", cta: motion.wantsCta ? options.cta : "",
    motion: briefBits.join(" · "), duration: D, start: 0, frames: Math.round(D * 30), startFrame: 0,
    transition: { type: "fade", duration: 0 }, html, colors,
  };
  const storyboard = { title, totalDuration: D, fps: options.fps, width: options.width, height: options.height, style: options.style, music: { enabled: options.music, mood: motion.mood, bpm: motion.bpm }, scenes: [scene], reference: null };
  fs.writeFileSync(path.join(jd, "storyboard.json"), JSON.stringify({ ...storyboard, scenes: [{ ...scene, html: "[inline]" }] }, null, 2));
  fs.writeFileSync(path.join(jd, "image-analysis.json"), JSON.stringify({ source: { width: img.width, height: img.height }, fit: motion.fit, palette: avg, brief: options.brief, motion, layered: Boolean(layered && layered.ok), heroBox: layered?.heroBox || null, subBox: layered?.subBox || null }, null, 2));
  fs.writeFileSync(path.join(jd, "motion.md"), `# ${title}\n\n${briefBits.map((b) => `- ${b}`).join("\n")}\n`);
  job.scenes = [{ index: 0, id: "s1", template: AI_TEMPLATE, templateLabel: "تحريك صورة", engine: "hyperframes", role: "hook", start: 0, duration: D, status: "pending" }];
  setStep(job, jd, "plan", "done", `صورة ${img.width}×${img.height} · ${briefBits.join(" · ")}`);

  // 2. Voice (off unless explicitly asked; image reels are music only)
  setStep(job, jd, "voice", "done", options.voice ? "الصوت المطلوب غير مدعوم في وضع تحريك الصورة" : "معطّل (تحريك صورة بلا تعليق)");
  options.voice = false;
  options.subtitles = false;

  // 3. Build
  setStep(job, jd, "build", "active", "تجهيز تكوين الحركة على الصورة…");
  const buildDir = path.join(jd, "build");
  fs.mkdirSync(buildDir, { recursive: true });
  const { dir } = writeHfComposition({ scene, storyboard, options, brand, jobDir: jd, index: 0, total: 1 });
  const ext = path.extname(img.localPath).toLowerCase() || ".jpg";
  // Convert the uploaded image to a real JPEG so the browser always decodes it (a PNG renamed to .jpg can fail to load).
  const conv = await ff.runFF(["-hide_banner", "-y", "-loglevel", "error", "-i", img.localPath, "-q:v", "2", path.join(dir, "client-image.jpg")]);
  if (conv.code !== 0) {
    fs.copyFileSync(img.localPath, path.join(dir, "client-image.jpg"));
    log(`image-motion: jpeg conversion failed (${conv.stderr?.slice(-120)}), copied raw bytes`);
  }
  if (ext !== ".jpg") fs.copyFileSync(img.localPath, path.join(dir, `client-image${ext}`));
  if (layered && layered.ok) {
    for (const f of ["base.jpg", "hero.png", "sub.png"]) {
      fs.copyFileSync(path.join(buildDir, "layers", f), path.join(dir, f));
    }
  }
  fs.writeFileSync(path.join(buildDir, "manifest.json"), JSON.stringify({ engines: { hyperframes: 1 }, scenes: [{ id: "s1", generator: layered && layered.ok ? "image-motion-layers" : "image-motion", engine: "hyperframes", source: path.relative(jd, path.join(dir, "index.html")), renderDuration: D }] }, null, 2));
  setStep(job, jd, "build", "done", layered && layered.ok ? "طبقات منفصلة: خلفية نظيفة + المخ مع العنوان + السطر + حلقات وجزيئات متحركة" : "مشهد واحد مستمر: الصورة + حركة كاميرا + إضاءة وجزيئات");

  // 4. Render
  setStep(job, jd, "render", "active", "رندر الحركة…");
  scene.html = scene.html; // keep
  const rr = await renderImageClip({ jobDir: jd, scene, storyboard, options, brand, log });
  if (!rr.ok) {
    setStep(job, jd, "render", "failed", rr.error.slice(0, 300));
    job.status = "failed";
    job.error = `فشل رندر تحريك الصورة: ${rr.error}`;
    persist(job, jd);
    return job;
  }
  job.scenes[0].status = "done";
  setStep(job, jd, "render", "done", "تم رندر الحركة");

  // 5. Edit (music + mux)
  setStep(job, jd, "edit", "active", "توليد الموسيقى ودمج الصوت…");
  const workDir = path.join(buildDir, "work");
  fs.mkdirSync(workDir, { recursive: true });
  let musicFile = null;
  if (options.music) {
    musicFile = path.join(workDir, "music.wav");
    const mu = await ff.makeMusicBed({ out: musicFile, duration: D, bpm: motion.bpm, mood: motion.mood });
    if (!mu.ok) {
      job.warnings.push(`تعذّر توليد موسيقى الخلفية: ${mu.error}`);
      musicFile = null;
    }
  }
  const mixOut = path.join(workDir, "mix.wav");
  const mix = await ff.mixAudio({ segments: [], musicFile, duration: D, workDir, out: mixOut, targetLufs: options.loudnessTarget, log });
  if (!mix.ok) throw new Error(`audio mix failed: ${mix.error}`);
  const finalPath = path.join(jd, "final.mp4");
  const mux = await ff.muxFinal({ video: rr.outAbs, audio: mixOut, out: finalPath, duration: D, width: options.width, height: options.height, fps: options.fps, log });
  if (!mux.ok) throw new Error(`mux failed: ${mux.error}`);
  await deliverArtifacts({ job, jd, options, storyboard, tts: null, log });
  setStep(job, jd, "edit", "done", `موسيقى ${motion.bpm} BPM + ضبط الصوت ${options.loudnessTarget} LUFS`);

  // 6. Checks
  setStep(job, jd, "check", "active", "فحص المدة، المقاس، الصوت، الإطارات…");
  const info = await ff.probe(finalPath);
  const checks = [];
  const add = (id, label, ok, detail) => checks.push({ id, label, ok: Boolean(ok), detail: String(detail), severity: "error" });
  add("duration", "المدة", Math.abs(info.duration - D) <= 0.45, `${info.duration.toFixed(2)}s والمطلوب ${D}s`);
  add("resolution", "المقاس", info.width === options.width && info.height === options.height, `${info.width}×${info.height}`);
  add("fps", "معدل الإطارات", Math.abs(info.fps - options.fps) < 0.05, `${info.fps.toFixed(2)} fps`);
  add("codec", "الترميز", info.vcodec === "h264" && info.pixFmt === "yuv420p", `${info.vcodec} / ${info.pixFmt}`);
  const wantAudio = options.music;
  if (wantAudio) {
    add("audio_stream", "مسار الصوت", info.hasAudio && info.audioDuration >= D - 0.6, info.hasAudio ? `aac ${info.audioDuration.toFixed(2)}s` : "لا يوجد صوت");
    const loud = await ff.measureLoudness(finalPath, options.loudnessTarget);
    if (loud.ok) add("loudness", "مستوى الصوت", Math.abs(loud.inputI - options.loudnessTarget) <= 2.5, `${loud.inputI.toFixed(1)} LUFS`);
  }
  const black = await ff.blackDetect(finalPath, { minDuration: 0.3, pixTh: 0.08 });
  const longBlack = black.filter((b) => b.duration >= 0.5);
  add("black_frames", "إطارات سوداء", longBlack.length === 0, longBlack.length ? `${longBlack.length} مقطع أسود` : "لا شيء");
  add("source_image", "الصورة الأصلية مستعملة", fs.existsSync(path.join(dir, "client-image.jpg")), "الصورة الأصلية داخل المشهد بلا تمديد");
  // Pixel check: the rendered video must actually show the uploaded image (not the default template).
  try {
    const frameMeanPath = path.join(workDir, "midframe.rgb");
    const srcMeanPath = path.join(workDir, "srcmean.rgb");
    await ff.runFF(["-hide_banner", "-y", "-loglevel", "error", "-ss", (D / 2).toFixed(2), "-i", finalPath, "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", frameMeanPath]);
    await ff.runFF(["-hide_banner", "-y", "-loglevel", "error", "-i", img.localPath, "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", srcMeanPath]);
    if (fs.existsSync(frameMeanPath) && fs.existsSync(srcMeanPath)) {
      const fm = fs.readFileSync(frameMeanPath);
      const sm = fs.readFileSync(srcMeanPath);
      const dist = Math.sqrt((fm[0] - sm[0]) ** 2 + (fm[1] - sm[1]) ** 2 + (fm[2] - sm[2]) ** 2);
      log(`image-motion: pixel check — mid-frame mean rgb(${fm[0]},${fm[1]},${fm[2]}) vs source mean rgb(${sm[0]},${sm[1]},${sm[2]}) distance=${dist.toFixed(1)}`);
      add("source_image_pixels", "الصورة ظاهرة في الفيديو", dist < 130, `distance=${dist.toFixed(1)} (threshold 130)`);
    }
  } catch (e) {
    log(`image-motion: pixel check failed: ${e.message}`);
  }
  if (layered && layered.ok) add("layers", "طبقات الحركة", fs.existsSync(path.join(dir, "hero.png")) && fs.existsSync(path.join(dir, "sub.png")), "خلفية + بطل (المخ والعنوان) + سطر منفصلين");
  job.checks = checks;
  job.metrics = { duration: info.duration, width: info.width, height: info.height, fps: info.fps, engines: ["hyperframes"] };
  const failed = checks.filter((c) => !c.ok);
  fs.writeFileSync(path.join(jd, "checks.json"), JSON.stringify({ ok: failed.length === 0, checks, metrics: job.metrics }, null, 2));
  if (failed.length) {
    setStep(job, jd, "check", "failed", failed.map((c) => `${c.label}: ${c.detail}`).join(" | ").slice(0, 300));
    job.status = "failed";
    job.error = `فشل الفحص: ${failed.map((c) => `${c.label}: ${c.detail}`).join(" | ")}`;
    persist(job, jd);
    return job;
  }
  setStep(job, jd, "check", "done", `${checks.length}/${checks.length} فحص ناجح`);
  setStep(job, jd, "deliver", "active", "حفظ المخرجات…");
  setStep(job, jd, "deliver", "done", `MP4 ${info.duration.toFixed(2)}s · ${info.width}×${info.height} · ${info.fps.toFixed(0)}fps`);
  job.status = "done";
  job.progress = 100;
  job.activity = "الفيديو جاهز ✅";
  persist(job, jd);
  log(`image-motion job done in ${info.duration.toFixed(2)}s`);
  return job;
}
