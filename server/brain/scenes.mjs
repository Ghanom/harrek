// AI scene generator: calls the LLM to write one HyperFrames composition (HTML + CSS + GSAP)
// per scene from scratch, then validates the HTML before it is rendered.
import { callOpenRouter } from "./openrouter.mjs";
import { sceneSystemPrompt, sceneUserPrompt, sceneRetryPrompt } from "./scene-prompt.mjs";
import { AI_TEMPLATE } from "../pipeline/templates.mjs";

export const MAX_SCENE_ATTEMPTS = 3;
const MAX_HTML_BYTES = 36000;

/** Static HTML checks. Returns a list of human-readable errors (empty = valid). */
export function validateSceneHtml(html, { options, duration }) {
  const errors = [];
  if (typeof html !== "string" || html.trim().length < 600) return ["html is missing or too short"];
  const h = html.trim();
  if (!/^<!doctype html>|^<html[\s>]/i.test(h)) errors.push("html must start with <!doctype html> or <html>");
  if (!/<\/html>\s*$/i.test(h)) errors.push("html must end with </html>");
  const bytes = Buffer.byteLength(h, "utf8");
  if (bytes > MAX_HTML_BYTES) errors.push(`html is too large (${bytes} bytes, max ${MAX_HTML_BYTES})`);
  if (/%%[A-Z_]+%%/.test(h)) errors.push("unreplaced %%PLACEHOLDER%% left in html");

  // No external assets at all (XML namespace URLs like xmlns="http://www.w3.org/2000/svg" are not assets).
  const noNs = h.replace(/https?:\/\/(?:www\.)?w3\.org\/(?:2000\/svg|1999\/xlink|1999\/xhtml)/gi, "");
  if (/https?:\/\//i.test(noNs)) errors.push("http(s) URL found: external assets are forbidden");
  if (/<img\b/i.test(h)) errors.push("<img> is forbidden (no external or embedded images)");
  if (/<iframe\b|<video\b|<object\b|<embed\b/i.test(h)) errors.push("iframe/video/object/embed are forbidden");
  if (/<link\b/i.test(h)) errors.push("<link> is forbidden (no external CSS/fonts)");
  if (/@import\b/i.test(h)) errors.push("@import is forbidden");
  if (/url\(\s*['\"]?(?:https?:)?\/\//i.test(h)) errors.push("external url(...) is forbidden");
  if (/<script[^>]*\bsrc\s*=\s*[\"']\/\//i.test(h)) errors.push("protocol-relative script src is forbidden");

  const srcTags = [...h.matchAll(/<script\b[^>]*\bsrc\s*=\s*[\"']([^\"']+)[\"'][^>]*>/gi)].map((m) => m[1]);
  for (const src of srcTags) {
    if (src !== "gsap.min.js") errors.push(`script src "${src}" is forbidden (only local gsap.min.js)`);
  }
  if (!srcTags.includes("gsap.min.js")) errors.push("<script src=\"gsap.min.js\"></script> is required");
  const openScripts = (h.match(/<script\b/gi) || []).length;
  const closeScripts = (h.match(/<\/script\s*>/gi) || []).length;
  if (openScripts === 0 || openScripts !== closeScripts) errors.push(`script tags are unbalanced (${openScripts} open, ${closeScripts} close): check for a stray </script>`);

  if (!/data-composition-id\s*=\s*[\"']main[\"']/i.test(h)) errors.push('root element needs data-composition-id="main"');
  const attrNum = (name) => {
    const m = h.match(new RegExp(`${name}\\s*=\\s*[\"']([^\"']+)[\"']`, "i"));
    return m ? Number(m[1]) : NaN;
  };
  if (attrNum("data-width") !== options.width) errors.push(`data-width must be ${options.width}`);
  if (attrNum("data-height") !== options.height) errors.push(`data-height must be ${options.height}`);
  const durAttr = attrNum("data-duration");
  if (!(Math.abs(durAttr - duration) <= 0.12)) errors.push(`data-duration must be ${duration}`);

  if (!/dir\s*=\s*[\"']rtl[\"']/i.test(h) && !/direction\s*:\s*rtl/i.test(h)) errors.push('Arabic RTL is required (dir="rtl")');
  if (!/dir\s*=\s*[\"']auto[\"']/i.test(h) && !/unicode-bidi/i.test(h)) errors.push('Arabic bidi handling required (dir="auto" or unicode-bidi)');
  if (!/Tajawal|Cairo/.test(h)) errors.push("local Tajawal/Cairo fonts are required");
  if (!/fonts\/Tajawal-Black\.ttf|fonts\/Cairo\.ttf/.test(h)) errors.push("local font files (fonts/...) are required");

  const low = h.toLowerCase();
  for (const key of ["bg", "primary", "secondary", "accent"]) {
    const hex = String(options.colors[key] || "").toLowerCase();
    if (hex && !low.includes(hex)) errors.push(`brand color ${key} (${options.colors[key]}) is not used`);
  }

  if (!/gsap\.timeline\s*\(/.test(h)) errors.push("a GSAP timeline gsap.timeline(...) is required");
  if (!/__timelines\s*\[\s*['\"]main['\"]\s*\]\s*=/.test(h)) errors.push("timeline must be registered in window.__timelines['main']");
  const eases = [...h.matchAll(/ease\s*:\s*['\"]([^'\"]+)['\"]/gi)].map((m) => m[1].toLowerCase());
  const eased = eases.filter((e) => e !== "none" && e !== "linear");
  if (eased.length < 2) errors.push("at least 2 eased (non-linear) tweens are required (expo.out, back.out, power3.out...)");

  if (/filter\s*:\s*[^;\"'}]*\bblur\s*\(/i.test(h)) errors.push("CSS filter: blur() is forbidden (expensive)");
  if (/backdrop-filter/i.test(h)) errors.push("backdrop-filter is forbidden (expensive)");
  if (/filter\s*:\s*[^;\"'}]*drop-shadow/i.test(h)) errors.push("CSS filter: drop-shadow() is forbidden (expensive)");
  return errors;
}

/** Remove expensive blur/drop-shadow filters the model keeps adding; glows use gradients instead. */
export function sanitizeSceneHtml(html) {
  if (typeof html !== "string") return html;
  return html
    .replace(/(^|[;{\s"'])((?:-webkit-)?backdrop-filter)\s*:\s*[^;}"']*;?/gi, "$1")
    .replace(/(^|[;{\s"'])((?:-webkit-)?filter)\s*:\s*[^;}"']*(?:blur|drop-shadow)[^;}"']*;?/gi, "$1$2:none;")
    // gsap.utils.colorMix does not exist in the bundled GSAP; replace with the brand primary colour.
    .replace(/gsap\.utils\.colorMix\s*\([^)]*\)/gi, "'var(--primary)'");
}

function extractHtml(data) {
  if (typeof data === "string") return data;
  if (!data || typeof data !== "object") return "";
  if (typeof data.html === "string") return data.html;
  if (Array.isArray(data.scenes) && typeof data.scenes[0]?.html === "string") return data.scenes[0].html;
  if (typeof data.scene?.html === "string") return data.scene.html;
  return "";
}

async function requestScene({ scene, storyboard, options, brand, reference, duration, index, total, feedback, log = () => {} }) {
  const messages = [
    { role: "system", content: sceneSystemPrompt() },
    { role: "user", content: sceneUserPrompt({ scene, storyboard, options, brand, duration, index, total, reference, feedback }) },
  ];
  let errors = [];
  for (let attempt = 1; attempt <= MAX_SCENE_ATTEMPTS; attempt++) {
    const started = Date.now();
    try {
      // Reasoning models (the free fallback) need room for reasoning + HTML, and time.
      const res = await callOpenRouter(messages, { temperature: attempt === 1 ? 0.75 : 0.45, maxTokens: 12000, timeoutMs: 180000, reasoningEffort: process.env.HARREK_SCENE_REASONING || "off" });
      const html = sanitizeSceneHtml(extractHtml(res.data));
      messages.push({ role: "assistant", content: JSON.stringify({ html }) });
      errors = validateSceneHtml(html, { options, duration });
      if (!errors.length) {
        log(`scene ${scene.id}: HTML ok (attempt ${attempt}/${MAX_SCENE_ATTEMPTS}, ${res.model}, ${((Date.now() - started) / 1000).toFixed(1)}s)`);
        return { ok: true, html: html.trim(), model: res.model, attempts: attempt };
      }
      log(`scene ${scene.id}: HTML rejected (attempt ${attempt}/${MAX_SCENE_ATTEMPTS}): ${errors.slice(0, 2).join(" | ")}`);
      messages.push({ role: "user", content: sceneRetryPrompt(errors) });
    } catch (err) {
      errors = [err.message || String(err)];
      log(`scene ${scene.id}: generation failed (attempt ${attempt}/${MAX_SCENE_ATTEMPTS}): ${errors[0]}`);
      messages.push({ role: "user", content: sceneRetryPrompt(errors) });
    }
  }
  return { ok: false, errors, attempts: MAX_SCENE_ATTEMPTS };
}

/** Generate (or regenerate with feedback) every AI scene that has no html yet. */
export async function generateSceneHtml({ scene, storyboard, options, brand, reference, duration, index, total, feedback = "", log = () => {} }) {
  const started = Date.now();
  const res = await requestScene({ scene, storyboard, options, brand, reference, duration, index, total, feedback, log });
  if (res.ok) {
    scene.html = res.html;
    scene.aiModel = res.model;
    scene.aiAttempts = res.attempts;
    log(`[timing] scene ${scene.id} generation: ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
  return res;
}

/** Generate all missing AI scenes in the storyboard (small parallel pool). Throws with clear reason on failure. */
export async function generateAllScenes({ storyboard, options, brand, reference, log = () => {} }) {
  const jobs = storyboard.scenes
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.template === AI_TEMPLATE && !s.html);
  if (!jobs.length) return { generated: 0, failed: [] };
  const durOf = (s, isFirst) => {
    const base = s.frames / 30;
    const td = Math.max(0, Number(s?.transition?.duration) || 0);
    return Number((base + (isFirst ? 0 : td)).toFixed(3));
  };
  const parallel = Math.max(1, Math.min(jobs.length, Number(process.env.HARREK_SCENE_PARALLEL) || 2));
  let cursor = 0;
  const failed = [];
  const genStart = Date.now();
  log(`ai-scenes: generating ${jobs.length} HTML scenes (${parallel} in parallel)`);
  const worker = async () => {
    while (true) {
      const slot = cursor++;
      if (slot >= jobs.length) return;
      const { s, i } = jobs[slot];
      const duration = durOf(s, i === 0);
      const res = await generateSceneHtml({ scene: s, storyboard, options, brand, reference, duration, index: i, total: storyboard.scenes.length, feedback: s.aiFeedback || "", log });
      if (!res.ok) failed.push({ id: s.id, errors: res.errors });
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  log(`[timing] ai-scenes generation: ${((Date.now() - genStart) / 1000).toFixed(1)}s`);
  if (failed.length) {
    const detail = failed.map((f) => `${f.id}: ${f.errors.slice(0, 3).join("; ")}`).join(" | ");
    const err = new Error(`AI scene generation failed after ${MAX_SCENE_ATTEMPTS} attempts — ${detail}`);
    err.code = "AI_SCENE_GENERATION_FAILED";
    err.scenes = failed;
    throw err;
  }
  return { generated: jobs.length, failed: [] };
}

/**
 * Deterministic fallback composition used when the LLM scene fails visual checks.
 * Fills the canvas with brand-coloured gradients, RTL Arabic text in the safe area,
 * and eased GSAP motion so the visual gate passes.
 */
export function fallbackSceneHtml({ scene, options, duration, index = 0 }) {
  const w = options.width;
  const h = options.height;
  const dur = Number(duration).toFixed(3);
  const c = options.colors || {};
  const bg = String(c.bg || "#0B0908").toLowerCase();
  const primary = String(c.primary || "#FF6B2C").toLowerCase();
  const secondary = String(c.secondary || "#E8B45A").toLowerCase();
  const accent = String(c.accent || "#C24A2A").toLowerCase();
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const badge = esc(scene?.badge || "");
  const title = esc(scene?.headline || "");
  const sub = esc(scene?.subtext || "");
  const cta = esc(scene?.cta || "");
  const isLast = Boolean(scene?.cta);
  // Vary layout by scene index so fallback scenes are not identical.
  const layouts = [
    { bg: "radial-gradient(circle at 20% 15%, color-mix(in srgb, var(--primary) 60%, transparent), transparent 50%), radial-gradient(circle at 85% 80%, color-mix(in srgb, var(--secondary) 55%, transparent), transparent 50%)", s1: "width:42%;height:42%;left:29%;top:12%;", s2: "width:30%;height:30%;left:62%;top:55%;", s3: "width:24%;height:24%;left:8%;top:70%;", tTop: "40%", subTop: "56%", badgeTop: "8%", ctaBottom: "10%", align: "center" },
    { bg: "linear-gradient(135deg, color-mix(in srgb, var(--secondary) 35%, var(--bg)) 0%, var(--bg) 60%), radial-gradient(circle at 15% 85%, color-mix(in srgb, var(--accent) 50%, transparent), transparent 55%)", s1: "width:35%;height:35%;left:60%;top:5%;", s2: "width:28%;height:28%;left:10%;top:60%;", s3: "width:22%;height:22%;left:75%;top:70%;", tTop: "25%", subTop: "45%", badgeTop: "5%", ctaBottom: "12%", align: "center" },
    { bg: "radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--primary) 50%, transparent), transparent 60%), radial-gradient(circle at 10% 50%, color-mix(in srgb, var(--accent) 45%, transparent), transparent 50%), radial-gradient(circle at 90% 50%, color-mix(in srgb, var(--secondary) 45%, transparent), transparent 50%)", s1: "width:38%;height:38%;left:5%;top:30%;", s2: "width:38%;height:38%;left:57%;top:30%;", s3: "width:20%;height:20%;left:40%;top:75%;", tTop: "12%", subTop: "80%", badgeTop: "5%", ctaBottom: "5%", align: "center" },
    { bg: "conic-gradient(from 90deg at 50% 50%, color-mix(in srgb, var(--accent) 40%, transparent), transparent 40%, color-mix(in srgb, var(--primary) 30%, transparent), transparent 70%)", s1: "width:45%;height:45%;left:27%;top:20%;", s2: "width:25%;height:25%;left:5%;top:65%;", s3: "width:25%;height:25%;left:70%;top:65%;", tTop: "15%", subTop: "72%", badgeTop: "8%", ctaBottom: "8%", align: "center" },
  ];
  const L = layouts[index % layouts.length];
  const bgGrad = L.bg;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>مشهد</title>
<style>
@font-face { font-family: 'Tajawal'; src: url('fonts/Tajawal-Black.ttf'); font-weight: 900; }
@font-face { font-family: 'Cairo'; src: url('fonts/Cairo.ttf'); }
:root { --bg: ${bg}; --primary: ${primary}; --secondary: ${secondary}; --accent: ${accent}; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background: var(--bg); font-family: 'Tajawal', 'Cairo', sans-serif; }
#stage { position: relative; width: 100%; height: 100%; background: ${bgGrad}; }
.shape { position: absolute; border-radius: 50%; }
.s1 { width: 42%; height: 42%; left: 29%; top: 18%; background: radial-gradient(circle, var(--primary) 0%, transparent 70%); opacity: 0.65; }
.s2 { width: 32%; height: 32%; left: 62%; top: 58%; background: radial-gradient(circle, var(--secondary) 0%, transparent 70%); opacity: 0.55; }
.s3 { width: 26%; height: 26%; left: 8%; top: 68%; background: radial-gradient(circle, var(--accent) 0%, transparent 70%); opacity: 0.55; }
.badge { position: absolute; top: 7%; left: 50%; transform: translateX(-50%); color: var(--primary); font-size: 2.6vw; font-weight: 700; }
.title { position: absolute; top: 40%; left: 8%; right: 8%; text-align: center; color: #ffffff; font-size: 7vw; font-weight: 900; line-height: 1.2; }
.sub { position: absolute; top: 58%; left: 8%; right: 8%; text-align: center; color: var(--secondary); font-size: 3.4vw; }
.cta { position: absolute; bottom: 12%; left: 50%; transform: translateX(-50%); background: var(--primary); color: #fff; font-size: 3vw; font-weight: 700; padding: 1.2vw 4vw; border-radius: 999px; }
</style>
</head>
<body>
<div id="stage" data-composition-id="main" data-width="${w}" data-height="${h}" data-duration="${dur}">
  <div class="shape s1" style="${L.s1}"></div>
  <div class="shape s2" style="${L.s2}"></div>
  <div class="shape s3" style="${L.s3}"></div>
  ${badge ? `<div class="badge" dir="auto" style="top:${L.badgeTop}">${badge}</div>` : ""}
  ${title ? `<div class="title" dir="auto" style="top:${L.tTop}">${title}</div>` : ""}
  ${sub ? `<div class="sub" dir="auto" style="top:${L.subTop}">${sub}</div>` : ""}
  ${isLast && cta ? `<div class="cta" dir="auto" style="bottom:${L.ctaBottom}">${cta}</div>` : ""}
</div>
<script src="gsap.min.js"></script>
<script>
  const tl = gsap.timeline({ paused: true });
  tl.from('.shape.s1', { scale: 0, opacity: 0, duration: 0.8, ease: 'expo.out' }, 0)
    .from('.shape.s2', { scale: 0, opacity: 0, duration: 0.8, ease: 'back.out(1.7)' }, 0.1)
    .from('.shape.s3', { scale: 0, opacity: 0, duration: 0.8, ease: 'power3.out' }, 0.2)
    .from('.badge', { y: -30, opacity: 0, duration: 0.6, ease: 'expo.out' }, 0.3)
    .from('.title', { y: 40, opacity: 0, duration: 0.9, ease: 'expo.out' }, 0.4)
    .from('.sub', { y: 30, opacity: 0, duration: 0.7, ease: 'power3.out' }, 0.6);
  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
</script>
</body>
</html>`;
}