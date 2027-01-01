// Storyboard schema: option normalization, strict normalization, validation, and deterministic repair.
import { TEMPLATES, engineOf, AI_TEMPLATE } from "../pipeline/templates.mjs";

const SITE_PHRASES = ["حرّك", "فكرتك تتحول", "من الفكرة إلى الريل", "جرّب حرّك", "ابدأ مجاناً", "استوديو حرّك", "@harrek", "كاسو", "Kasso", "جرّب كاسو"];

export function stripSitePhrases(text) {
  if (typeof text !== "string") return text;
  let result = text;
  for (const phrase of SITE_PHRASES) {
    result = result.replace(new RegExp(phrase, "g"), "");
  }
  return result.trim();
}

export const ROLES = ["hook", "problem", "feature", "solution", "proof", "result", "statement", "cta"];
export const TRANSITIONS = ["fade", "slide", "zoom", "wipe"];
export const DURATIONS = [10, 15, 30, 45];
export const STYLES = ["tech-neon", "cinema", "playful", "corporate"];
export const ASPECTS = {
  portrait: { width: 1080, height: 1920, label: "عمودي 1080×1920 (ريلز/تيك توك)" },
  square: { width: 1080, height: 1080, label: "مربع 1080×1080" },
  landscape: { width: 1920, height: 1080, label: "أفقي 1920×1080" },
};

const ROLE_DEFAULT_TEMPLATE = {
  hook: "hook_cube",
  problem: "kinetic_text",
  feature: "cards_3d",
  solution: "cards_3d",
  proof: "stat_counter",
  result: "quote_card",
  statement: "kinetic_text",
  cta: "result_cta",
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function hexToHsl(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return null;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hue = 0;
  const sat = max === 0 ? 0 : (max - min) / max;
  if (max !== min) {
    if (max === r) hue = ((g - b) / (max - min)) % 6;
    else if (max === g) hue = (b - r) / (max - min) + 2;
    else hue = (r - g) / (max - min) + 4;
    hue = Math.round(hue * 60);
    if (hue < 0) hue += 360;
  }
  return { hue, sat };
}

function isColdHex(hex) {
  const c = hexToHsl(hex);
  return !!c && c.sat > 0.18 && c.hue >= 180 && c.hue <= 300;
}

const WARM_FALLBACK_COLORS = { bg: "#0B0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#C24A2A" };

export function warmifyColors(colors) {
  const out = { ...colors };
  for (const k of ["bg", "primary", "secondary", "accent"]) {
    if (isColdHex(out[k])) out[k] = WARM_FALLBACK_COLORS[k];
  }
  return out;
}

const TEXT_LIMITS = {
  hook_cube: { headline: 46, subtext: 64 },
  kinetic_text: { headline: 44, subtext: 64 },
  quote_card: { headline: 42, subtext: 68 },
  cards_3d: { headline: 28, subtext: 36 },
  feature_grid: { headline: 28, subtext: 36 },
  stat_counter: { headline: 36, subtext: 60 },
  result_cta: { headline: 36, subtext: 58 },
  ai_scene: { headline: 60, subtext: 80 },
};

export function visibleLength(text) {
  return String(text || "").replace(/\*/g, "").trim().length;
}

export function narrationLimit(duration) {
  return Math.floor(duration * 11.5);
}

function cleanText(value, max = 400) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function normalizeOptions(body, brand) {
  const b = body || {};
  const pickColor = (v, fb) => (HEX.test(String(v || "")) ? String(v).toUpperCase() : fb);
  const brandColors = (brand && brand.colors) || {};
  const fbBg = pickColor(brandColors.bg, "#0B0908");
  const fbPrimary = pickColor(brandColors.primary, "#FF6B2C");
  const fbSecondary = pickColor(brandColors.secondary, "#E8B45A");
  const fbAccent = pickColor(brandColors.accent, "#C24A2A");
  const inColors = (b.colors && typeof b.colors === "object") ? b.colors : {};
  const colors = {
    bg: pickColor(inColors.bg ?? b.bg, fbBg),
    primary: pickColor(inColors.primary ?? b.primary, fbPrimary),
    secondary: pickColor(inColors.secondary ?? b.secondary, fbSecondary),
    accent: pickColor(inColors.accent ?? b.accent, fbAccent),
  };
  const aspectKey = ASPECTS[b.aspect] ? b.aspect : "portrait";
  const aspect = ASPECTS[aspectKey];
  const resolution = String(b.resolution || "1080") === "720" ? "720" : "1080";
  const resScale = resolution === "720" ? 720 / Math.min(aspect.width, aspect.height) : 1;
  const width = Math.round((aspect.width * resScale) / 2) * 2;
  const height = Math.round((aspect.height * resScale) / 2) * 2;
  let duration = Number.isFinite(Number(b.duration)) && Number(b.duration) >= 3 && Number(b.duration) <= 90 ? Math.round(Number(b.duration)) : 30;
  // Respect an explicit length written in the brief ("ريل 30 ثانية", "20s", "15 secondes").
  const briefText = String(b.brief || "");
  const durMatch = briefText.match(/(\d{1,2})\s*(?:ثانية|ثانيه|ثواني|ثوان|sec(?:onde)?s?\b|s\b)/i);
  if (durMatch) {
    const asked = Number(durMatch[1]);
    if (asked >= 5 && asked <= 30) duration = asked;
  }
  const style = STYLES.includes(b.style) ? b.style : "tech-neon";
  const bool = (v, fb) => (v === undefined || v === null || v === "" ? fb : !(v === false || v === "false" || v === "0" || v === 0 || v === "off"));
  return {
    brief: cleanText(b.brief, 1500),
    duration,
    aspect: aspectKey,
    resolution,
    width,
    height,
    fps: 30,
    colors: warmifyColors({
      bg: colors.bg,
      primary: colors.primary,
      secondary: colors.secondary,
      accent: colors.accent,
    }),
    style,
    voice: bool(b.voice, true),
    subtitles: bool(b.subtitles, true),
    music: bool(b.music, true),
    autoEditor: bool(b.autoEditor, false),
    reverse: bool(b.reverse, false),
    cta: cleanText(b.cta, 26),
    language: b.language || "ar",
    voiceName: brand?.voice?.ttsVoice || undefined,
    reference: cleanText(b.reference, 500),
    skills: typeof b.skills === "string" ? b.skills.slice(0, 4000) : "",
    referenceFile: b.referenceFile || null,
    attachments: Array.isArray(b.attachments) ? b.attachments : [],
  };
}

export function normalizeStoryboard(raw, opts) {
  if (!raw || typeof raw !== "object") throw new Error("storyboard is not a JSON object");
  const fps = opts.fps;
  const totalFrames = Math.round(opts.duration * fps);
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes.slice(0, 10) : [];
  if (rawScenes.length < 2) throw new Error("storyboard.scenes must contain at least 2 scenes");

  const scenes0 = rawScenes.map((r, i) => {
    const s = r && typeof r === "object" ? r : {};
    const template = s.template && TEMPLATES[s.template] && !TEMPLATES[s.template].ai ? s.template : AI_TEMPLATE;
    const role = ROLES.includes(s.role) ? s.role : i === 0 ? "hook" : i === rawScenes.length - 1 ? "cta" : "feature";
    const tool = engineOf(template);
    const items = Array.isArray(s.items) ? s.items.map((x) => cleanText(String(x), 80)).filter(Boolean) : [];
    const num = Number(s.number);
    return {
      id: `s${i + 1}`,
      role,
      template,
      tool,
      headline: stripSitePhrases(cleanText(s.headline, 200)),
      subtext: stripSitePhrases(cleanText(s.subtext, 200)),
      badge: stripSitePhrases(cleanText(s.badge ?? "", 60)),
      items,
      narration: cleanText(s.narration, 500),
      motion: cleanText(s.motion, 240),
      html: template === AI_TEMPLATE && typeof s.html === "string" ? s.html : "",
      cta: cleanText(s.cta ?? "", 26),
      number: Number.isFinite(num) ? num : null,
      prefix: cleanText(s.prefix ?? "", 8),
      suffix: cleanText(s.suffix ?? "", 8),
      duration: Number(s.duration),
      colors: { ...opts.colors },
      transition: {
        type: TRANSITIONS.includes(s.transition?.type) ? s.transition.type : TRANSITIONS[i % TRANSITIONS.length],
        duration: Number.isFinite(Number(s.transition?.duration)) ? Number(s.transition.duration) : 0.45,
      },
    };
  });

  // Keep the 2s-per-scene floor only when the total duration can support it;
  // otherwise shrink the floor so short renders (and short clips) never produce
  // negative frame counts for the trailing scenes.
  const n = scenes0.length;
  const minFrames = Math.max(1, Math.min(2 * fps, Math.floor(totalFrames / Math.max(1, n))));
  const weights = scenes0.map((s, i) => (Number.isFinite(s.duration) && s.duration > 0 ? s.duration : opts.duration / n));
  const wSum = weights.reduce((a, b) => a + b, 0) || 1;
  let frames = weights.map((w) => Math.max(minFrames, Math.round((w / wSum) * totalFrames)));
  let diff = totalFrames - frames.reduce((a, b) => a + b, 0);
  // Distribute the remaining frame difference one frame at a time, never pushing
  // any scene below minFrames, so trailing scenes never go negative.
  let guard = 0;
  while (diff !== 0 && guard++ < 100000) {
    if (diff > 0) {
      let idx = 0, best = Infinity;
      for (let i = 0; i < n; i++) if (frames[i] < best) { best = frames[i]; idx = i; }
      frames[idx] += 1;
      diff -= 1;
    } else {
      let idx = -1, best = -Infinity;
      for (let i = 0; i < n; i++) if (frames[i] > minFrames && frames[i] > best) { best = frames[i]; idx = i; }
      if (idx === -1) break;
      frames[idx] -= 1;
      diff += 1;
    }
  }
  // Final safety: clamp any non-positive frame count up to minFrames.
  for (let i = 0; i < n; i++) if (!Number.isFinite(frames[i]) || frames[i] < 1) frames[i] = Math.max(1, minFrames);

  const trimNarration = (text, max) => {
    const t = String(text || "").trim();
    if (t.length <= max) return t;
    const words = t.split(" ");
    let out = "";
    for (const w of words) {
      const next = out ? `${out} ${w}` : w;
      if (next.length > max - 1) break;
      out = next;
    }
    return out ? `${out}…` : t.slice(0, max);
  };

  let cursor = 0;
  const scenes = scenes0.map((s, i) => {
    const startFrame = cursor;
    cursor += frames[i];
    const duration = frames[i] / fps;
    const rawTd = Number(s.transition.duration);
    const safeRaw = Number.isFinite(rawTd) ? rawTd : 0.45;
    const capped = Math.min(0.6, Math.max(0.25, safeRaw));
    const maxTd = Math.max(0, duration / 3);
    const floored = Math.max(0, Math.min(capped, maxTd));
    // Avoid tiny/near-zero transitions that produce invalid xfade durations.
    const td = floored < 0.05 ? 0 : floored;
    return {
      ...s,
      narration: trimNarration(s.narration, Math.max(8, narrationLimit(duration))),
      duration: Number(duration.toFixed(4)),
      start: Number((startFrame / fps).toFixed(4)),
      frames: frames[i],
      startFrame,
      transition: { ...s.transition, duration: Number(td.toFixed(3)) },
    };
  });

  const last = scenes[scenes.length - 1];
  if (last.template === "result_cta" || last.template === AI_TEMPLATE) last.cta = cleanText(last.cta, 26) || cleanText(opts.cta || "", 26) || "اطلب الآن";
  for (let i = 0; i < scenes.length - 1; i++) scenes[i].cta = "";

  return {
    title: cleanText(raw.title, 90) || "فيديو حرّك",
    reference: raw.reference && typeof raw.reference === "object" ? raw.reference : null,
    totalDuration: opts.duration,
    fps,
    width: opts.width,
    height: opts.height,
    language: opts.language || "ar",
    style: opts.style,
    music: { enabled: opts.music, mood: cleanText(raw.music?.mood, 40) || "energetic", bpm: Number(raw.music?.bpm) || 104 },
    scenes,
    meta: {
      engines: [...new Set(scenes.map((s) => s.tool))],
      colors: opts.colors,
    },
  };
}

export function validateStoryboard(sb, opts) {
  const errors = [];
  if (!sb || typeof sb !== "object") return ["storyboard must be a JSON object"];
  if (!sb.title || sb.title.length < 2) errors.push("title is required");
  if (sb.title && sb.title.length > 80) errors.push("title must be <= 80 characters");
  if (!Array.isArray(sb.scenes) || sb.scenes.length < 2) return [...errors, "at least 2 scenes are required"];
  if (sb.scenes.length > 10) errors.push("at most 10 scenes are allowed");

  const hasAi = sb.scenes.some((s) => s.template === AI_TEMPLATE);
  const first = sb.scenes[0];
  const last = sb.scenes[sb.scenes.length - 1];
  if (!hasAi) {
    if (first && !["hook_cube", "kinetic_text"].includes(first.template)) {
      errors.push("the first scene must use template hook_cube or kinetic_text");
    }
    if (last && last.template !== "result_cta") errors.push("the last scene must use template result_cta");
  }

  let sum = 0;
  sb.scenes.forEach((s, i) => {
    const tag = `scene ${i + 1} (${s.id})`;
    const t = TEMPLATES[s.template];
    if (!t) {
      errors.push(`${tag}: unknown template "${s.template}". Allowed: ${Object.keys(TEMPLATES).join(", ")}`);
      return;
    }
    if (s.tool !== t.engine) errors.push(`${tag}: tool must be "${t.engine}" for template ${s.template}`);
    if (!ROLES.includes(s.role)) errors.push(`${tag}: role must be one of ${ROLES.join(", ")}`);
    const lim = TEXT_LIMITS[s.template];
    const hl = visibleLength(s.headline);
    if (hl < 2) errors.push(`${tag}: headline is required`);
    if (hl > lim.headline) errors.push(`${tag}: headline is ${hl} characters after removing * markers; max for ${s.template} is ${lim.headline}. Shorten it.`);
    if (s.subtext.length > lim.subtext) errors.push(`${tag}: subtext is ${s.subtext.length} characters; max is ${lim.subtext}`);
    if (s.badge.length > 24) errors.push(`${tag}: badge must be <= 24 characters`);
    if (!(s.duration >= 1.2 && s.duration <= 20)) errors.push(`${tag}: duration must be between 1.2 and 20 seconds`);

    if (s.template === "cards_3d") {
      if (s.items.length < 3 || s.items.length > 4) errors.push(`${tag}: cards_3d needs 3 or 4 items (got ${s.items.length})`);
      s.items.forEach((it, k) => {
        if (it.length < 2 || it.length > 26) errors.push(`${tag}: item ${k + 1} must be 2..26 characters (got ${it.length})`);
      });
    }
    if (s.template === "feature_grid") {
      if (s.items.length !== 4) errors.push(`${tag}: feature_grid needs exactly 4 items (got ${s.items.length})`);
      s.items.forEach((it, k) => {
        if (it.length < 2 || it.length > 26) errors.push(`${tag}: item ${k + 1} must be 2..26 characters (got ${it.length})`);
      });
    }
    if (s.template === "stat_counter") {
      if (!(Number.isFinite(s.number) && s.number > 0 && s.number <= 99999)) errors.push(`${tag}: stat_counter needs a positive number field`);
      if (s.prefix.length > 4 || s.suffix.length > 4) errors.push(`${tag}: prefix/suffix must be <= 4 characters`);
    }
    if (s.template === "result_cta") {
      if (!s.cta || s.cta.length < 2 || s.cta.length > 26) errors.push(`${tag}: result_cta needs a cta text of 2..26 characters`);
    }
    if (opts.voice) {
      const limit = narrationLimit(s.duration);
      if (s.narration.length < 8) errors.push(`${tag}: narration is required when voice is on (>= 8 characters)`);
      else if (s.narration.length > limit) {
        errors.push(`${tag}: narration is ${s.narration.length} characters but a ${s.duration.toFixed(1)}s scene fits at most ${limit}. Shorten the narration or lengthen the scene.`);
      }
    }
    if (!TRANSITIONS.includes(s.transition.type)) errors.push(`${tag}: transition.type must be one of ${TRANSITIONS.join(", ")}`);
    sum += s.duration;
  });

  if (Math.abs(sum - opts.duration) > 0.1) errors.push(`total scene duration is ${sum.toFixed(2)}s but the requested video is ${opts.duration}s`);

  const engines = new Set(sb.scenes.map((s) => engineOf(s.template)));
  if (hasAi) {
    if (!engines.has("hyperframes")) errors.push("AI storyboards must contain at least one hyperframes scene");
  } else if (!engines.has("hyperframes") || !engines.has("remotion")) {
    errors.push("the storyboard must use both engines: at least one hyperframes scene and at least one remotion scene");
  }
  return errors;
}

export function repairStoryboard(sb, opts) {
  const trim = (text, max) => {
    const t = String(text || "").trim();
    if (visibleLength(t) <= max) return t;
    const words = t.split(" ");
    let out = "";
    for (const w of words) {
      const next = out ? `${out} ${w}` : w;
      if (visibleLength(next) > max - 1) break;
      out = next;
    }
    return out ? `${out}…` : t.slice(0, max);
  };
  const fixScene = (s, isLast) => {
    const t = TEMPLATES[s.template];
    if (!t) return s;
    const lim = TEXT_LIMITS[s.template];
    const out = { ...s };
    out.headline = trim(out.headline, lim.headline);
    out.subtext = trim(out.subtext, lim.subtext);
    out.badge = trim(out.badge, 24);
    out.cta = isLast ? trim(out.cta || opts.cta, 26) : "";
    if (out.template === "cards_3d") {
      out.items = out.items.slice(0, 4).map((x) => trim(x, 26));
      while (out.items.length < 3) out.items.push(["بدون مونتاج", "صوت عربي", "رندر سريع"][out.items.length]);
    }
    if (out.template === "feature_grid") {
      out.items = out.items.slice(0, 4).map((x) => trim(x, 26));
      while (out.items.length < 4) out.items.push(["وصف واحد", "Storyboard", "رندر و دمج", "فحص ذاتي"][out.items.length]);
    }
    if (out.template === "stat_counter" && !(Number.isFinite(out.number) && out.number > 0)) out.number = 10;
    if (out.template === "stat_counter") {
      out.prefix = trim(out.prefix, 4);
      out.suffix = trim(out.suffix || "x", 4);
    }
    return out;
  };
  const scenes = (sb.scenes || []).map((s, i, arr) => {
    const copy = { ...s };
    const isLast = i === arr.length - 1;
    if (isLast && copy.template === "result_cta" && !copy.cta) copy.cta = opts.cta;
    return fixScene(copy, isLast);
  });
  const anyAi = scenes.some((s) => s.template === AI_TEMPLATE);
  if (!anyAi && scenes.length && !["hook_cube", "kinetic_text"].includes(scenes[0].template)) scenes[0].template = "hook_cube";
  if (!anyAi && scenes.length && scenes[scenes.length - 1].template !== "result_cta") scenes[scenes.length - 1].template = "result_cta";
  for (const s of scenes) {
    const dur = Number.isFinite(s.duration) && s.duration > 0 ? s.duration : opts.duration / scenes.length;
    s.narration = trim(s.narration, Math.max(8, narrationLimit(dur)));
  }
  const raw = { ...sb, scenes };
  delete raw.meta;
  const out = normalizeStoryboard(raw, opts);
  const lastIdx = out.scenes.length - 1;
  const lastCta = trim(out.scenes[lastIdx]?.cta || opts.cta || "اطلب الآن", 26);
  const stripCta = (text) => {
    if (!lastCta || typeof text !== "string") return text;
    return text.split(lastCta).join("").replace(/\s{2,}/g, " ").trim();
  };
  for (let i = 0; i < out.scenes.length; i++) {
    const s = out.scenes[i];
    s.narration = trim(s.narration, Math.max(8, narrationLimit(s.duration)));
    s.headline = trim(s.headline, TEXT_LIMITS[s.template].headline);
    s.subtext = trim(s.subtext, TEXT_LIMITS[s.template].subtext);
    if (i === lastIdx) s.cta = lastCta;
    else {
      s.cta = "";
      s.headline = stripCta(s.headline);
      s.subtext = stripCta(s.subtext);
      s.badge = stripCta(s.badge);
    }
  }
  return out;
}

export { TEXT_LIMITS };