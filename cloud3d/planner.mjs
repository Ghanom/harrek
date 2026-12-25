// AI-driven 3D scene planner. Reads the client brief, calls Gemini (then OpenRouter free
// models as fallback) to write ALL copy and pick a warm palette + shape. Writes spec.json
// plus the two HyperFrames HTML files so the rendered scenes carry the AI text.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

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
  const bad = ["os.system", "subprocess", "__import__", "eval(", "exec(", "open(", "requests.", "urllib", "socket.", "shutil", "bpy.ops", "create_torus", "create_cylinder", "create_tube", "temp_override"];
  for (const b of bad) if (s.includes(b)) return false;
  if (!/bmesh\.ops\.create_(cube|cone|uvsphere|icosphere|circle|grid)/.test(s)) return false;
  if (/\bbpy\.(view_layer|collection|scene|objects)\b/.test(s)) return false;
  return true;
}


function pySyntaxOk(src) {
  try {
    const r = spawnSync("python3", ["-c", "import sys;compile(sys.stdin.read(),'bpyScript','exec')"], { input: src, encoding: "utf8" });
    if (r.status !== 0) console.log("planner: python syntax error:", String(r.stderr || "").split("\n").slice(-3).join(" | "));
    return r.status === 0;
  } catch (e) { return true; }
}

function loadSkillRefs() {
  const fs2 = fs;
  const base = path.join(process.cwd(), ".claude", "skills");
  const names = ["hyperframes","arabic-motion-typo","arabic-bidi","rtl-ready","reel-editor","blender-bpy","animated-shorts","remotion","ffmpeg-skill","video-shotcraft","openmontage","anything2explainer","seedance-prompts","stickman-director","video-use"];
  const out = [];
  for (const n of names) {
    const f = path.join(base, n, "SKILL.md");
    try {
      if (fs2.existsSync(f)) {
        const txt = fs2.readFileSync(f, "utf8");
        const limit = n === "blender-bpy" ? 6000 : (n === "hyperframes" ? 3000 : 1800);
        out.push(`### SKILL: ${n}\n` + txt.slice(0, limit));
      }
    } catch (e) {}
  }
  // hyperframes references (motion, look, format, story, captions, review)
  const hfRefs = path.join(base, "hyperframes", "references");
  try {
    if (fs2.existsSync(hfRefs)) {
      for (const f of fs2.readdirSync(hfRefs)) {
        if (!f.endsWith(".md")) continue;
        const txt = fs2.readFileSync(path.join(hfRefs, f), "utf8");
        out.push(`### HYPERFRAMES REF: ${f}\n` + txt.slice(0, 2000));
      }
    }
  } catch (e) {}
  return out.join("\n\n");
}
const SKILL_REFS = loadSkillRefs();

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
- bpyScript: a Python (bpy) script string that builds the 3D hero product for this brief. Requirements:
       * Runs inside an existing Blender scene (floor already exists). Do NOT delete existing objects except an old 'Hero'. Build ONLY the hero product (and optional small props), named exactly "Hero".
   * Use bpy data API + bmesh. Delete an existing Hero at the start via bpy.data.objects.remove(obj, do_unlink=True). Never use bpy.ops (no join, no temp_override). No external files, no network, no os/subprocess/exec/eval/open.
   * Geometry must match the product and be recognisable: coffee brief -> coffee cup (cylinder body + handle + base); perfume brief -> perfume bottle (body + neck + cap). Adapt to the brief. Do NOT use a single primitive as the whole hero; build real parts (walls, base, handle, neck, cap, label panel) via bmesh verts/faces or multiple joined primitives. At least 2 distinct parts.
   * Size ~1-2 units, centered near origin (z around 0). Warm colors only; do not create blue/cyan/violet materials.
   * End with the object linked to the scene collection and selected/active. Script length >= 200 chars.\n   * Build ALL parts inside ONE bmesh and finish with bm.to_mesh(mesh) on a SINGLE object named 'Hero'. Do NOT use bpy.ops, do NOT join objects, do NOT create multiple objects or meshes. One mesh, one object, one Hero.\n   * Use bmesh.ops.create_cube / create_cone / create_uvsphere to add primitives into the SAME bmesh. Translate only the newly added vertices (snapshot len(bm.verts) before each primitive, then move verts from that index onward). No separate mesh data blocks, no object creation per part.\n   * ALLOWED bmesh.ops ONLY: create_cube, create_cone, create_uvsphere, create_icosphere, create_circle, create_grid. NEVER call bmesh.ops.create_torus, create_cylinder, create_tube or any other operator: they DO NOT EXIST and crash with 'operator ... doesn't exist'. For a ring or a handle, place a circle of small create_cube segments in a loop (see coffee example).\n   * Coffee cup example (single bmesh, adapt freely): mesh + object 'Hero'; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, radius1=.38, radius2=.55, depth=.85, segments=32); (body already at origin); import math\n   def ring(bm, cx, cz, r=.11, n=12, s=.06):\n       for i in range(n):\n           a = 2*math.pi*i/n\n           prev = len(bm.verts)\n           bmesh.ops.create_cube(bm, size=s)\n           for v in list(bm.verts)[prev:]:\n               v.co.x += cx + r*math.cos(a)\n               v.co.z += cz + r*math.sin(a)\n   ring(bm, .62, .02, r=.17, n=22, s=.075)  # handle on the +X side; cubes must overlap so the ring looks solid\n   def ring_xy(bm, cz, r, n, s):\n       for i in range(n):\n           a = 2*math.pi*i/n\n           prev = len(bm.verts)\n           bmesh.ops.create_cube(bm, size=s)\n           for v in list(bm.verts)[prev:]:\n               v.co.x += r*math.cos(a); v.co.y += r*math.sin(a); v.co.z += cz\n   ring_xy(bm, .43, r=.55, n=32, s=.07)   # horizontal rim at the top (x/y circle, not x/z)\n   bm.to_mesh(mesh); bm.free().\n   * API rule: object access always goes through bpy.context (bpy.context.view_layer, bpy.context.collection, bpy.context.scene). NEVER write bpy.view_layer / bpy.collection / bpy.scene / bpy.objects: they raise AttributeError and kill the render.\n   * Plane rule: a handle sits in the X-Z plane (varies x and z, y fixed). A rim or a base circle sits in the X-Y plane (varies x and y, z fixed). Putting a rim in x/z turns it into a floating arc above the cup: wrong.\n   * Smooth rule: any circle or ring made of small cubes needs enough segments so the cubes OVERLAP (segment length < cube size). A dotted or broken ring looks cheap.\n   * Cap rule: a bottle cap or atomizer must be short and wide (its height must not exceed twice its width). No long thin spikes.\n   * Silhouette rule: the hero MUST read as the product, not as a plain box. A cup needs a tapered cone body that is WIDER AT THE TOP (radius1=bottom=0.38, radius2=top=0.55), a rim ring at the top, and a handle ring on the +X side. A cube body is WRONG for a cup.\n   * A bottle needs a flat base, straight body, a shoulder taper and a neck or cap on top. Never ship a bare cube as the product body.\n   * Perfume bottle example (single bmesh, adapt freely): bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); for v in bm.verts: v.co.x*=.4; v.co.y*=.4; v.co.z*=1.5; prev=len(bm.verts); bmesh.ops.create_cone(bm, cap_ends=True, radius1=.2, radius2=.12, depth=.25, segments=16); for v in list(bm.verts)[prev:]: v.co.z += .95; prev2=len(bm.verts); bmesh.ops.create_cone(bm, cap_ends=True, radius1=.28, radius2=.28, depth=.15, segments=16); for v in list(bm.verts)[prev2:]: v.co.z += 1.15; bm.to_mesh(mesh); bm.free().\n   * Avoid bpy.ops entirely. Avoid temp_override. Avoid object.join() and bpy.data.objects.remove for parts. Only remove an old 'Hero' at the start via bpy.data.objects.remove(obj, do_unlink=True).\n   * Double-check identifiers: use bpy (not bpuy), bmesh (not bmeh). No typos.\n   * Do NOT add version assertions (bpy.app.version). Write version-agnostic code. Avoid 4.x/5.x-specific engine names.
Rules: warm colors only. RTL Arabic. No technical words in visible text. No blue/cyan/violet.\n\nREFERENCE SKILLS (use their rules for HTML/CSS/GSAP, Arabic typography, bidi/RTL, and Blender bpy):\n${SKILL_REFS}`;

const USER = `Brief: ${BRIEF || "إشهار منتج"}
Seconds: ${SECONDS}
Return JSON only.`;

async function callGemini(model) {
  if (!GEMINI_KEY) throw new Error("no gemini key");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body = {
    contents: [{ role: "user", parts: [{ text: USER }] }],
    systemInstruction: { parts: [{ text: SYSTEM }] },
    generationConfig: { temperature: 0.7, maxOutputTokens: 3000, responseMimeType: "application/json" },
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
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: USER },
    ],
    temperature: 0.7,
    max_tokens: 3000,
  };
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/Ghanom/harrek",
      "X-Title": "Harrek 3D Planner",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`openrouter ${res.status}: ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  const content = json?.choices?.[0]?.message?.content || "";
  const cleaned = content.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const data = JSON.parse(cleaned);
  return { data, provider: "openrouter", model: json?.model || model };
}

async function main() {
  let spec = null;
  let provider = "fallback";
  let model = "deterministic";
  const attempts = [];
  if (GEMINI_KEY) {
    attempts.push(() => callGemini(GEMINI_MODEL));
    attempts.push(() => callGemini(GEMINI_FALLBACK));
  }
  if (OPENROUTER_KEY) {
    attempts.push(() => callOpenRouter(OPENROUTER_MODEL));
    for (const m of OPENROUTER_FALLBACKS) attempts.push(() => callOpenRouter(m));
  }
  for (const fn of attempts) {
    try {
      const { data, provider: p, model: m } = await fn();
      const carousel = Array.isArray(data.carousel) && data.carousel.length >= 3
        ? data.carousel.slice(0, 3).map((c) => ({ text: cleanText(c?.text, 12), sub: cleanText(c?.sub, 20) }))
        : fallbackSpec().carousel;
      let bpyScript = typeof data.bpyScript === "string" ? data.bpyScript : "";
      bpyScript = bpyScript.replace(/\bbpuy\b/g, "bpy").replace(/\bbmeh\b/g, "bmesh");
      if (!validBpyScript(bpyScript) || !pySyntaxOk(bpyScript)) {
        const why = [];
        if (bpyScript.length < 200) why.push("len<200");
        if (!/Hero/.test(bpyScript)) why.push("no Hero");
        if (!/bpy|bmesh/.test(bpyScript)) why.push("no bpy");
        for (const b of ["os.system", "subprocess", "__import__", "eval(", "exec(", "open(", "requests.", "urllib", "socket.", "shutil", "bpy.ops", "create_torus", "create_cylinder", "create_tube", "temp_override"])
          if (bpyScript.includes(b)) why.push("banned:" + b);
        if (!/bmesh\.ops\.create_(cube|cone|uvsphere|icosphere|circle|grid)/.test(bpyScript)) why.push("no allowed bmesh.ops");
        throw new Error("invalid/missing bpyScript (" + (why.join(",") || "unknown") + ") head=" + JSON.stringify(bpyScript.slice(0, 160)));
      }
      spec = {
        brief: BRIEF,
        theme: "ai",
        seconds: SECONDS,
        fps: 24,
        clipFps: 12,
        clipFrames: 12 * SECONDS,
        blender: { width: 540, height: 960, samples: 6, frameBudget: 2700 },
        palette: warmifyPalette(data.palette || {}),
        shape: "ai",
        spinDir: 1,
        variant: 0,
        beads: 5,
        title: cleanText(data.title, 24) || fallbackSpec().title,
        kicker: cleanText(data.kicker, 12) || fallbackSpec().kicker,
        caption: cleanText(data.caption, 80) || fallbackSpec().caption,
        cta: cleanText(data.cta, 24),
        hookText: Array.isArray(data.hookText) ? data.hookText.map((x) => cleanText(x, 24)).filter(Boolean) : [cleanText(data.title, 24)],
        hookSub: cleanText(data.hookSub, 40),
        statementText: Array.isArray(data.statementText) ? data.statementText.map((x) => cleanText(x, 24)).filter(Boolean) : [cleanText(data.caption, 40)],
        carousel,
        narration: cleanText(data.narration, 220) || `${cleanText(data.title, 24)}. ${cleanText(data.caption, 80)}. ${cleanText(data.cta, 24)}`,
        hookHtml: typeof data.hookHtml === "string" ? data.hookHtml : "",
        statementHtml: typeof data.statementHtml === "string" ? data.statementHtml : "",
        bpyScript,
      };
      provider = p;
      model = m;
      console.log("planner: trying " + p + " " + m);
      break;
    } catch (e) {
      console.log("planner: attempt failed:", e.message);
    }
  }
  if (!spec) {
    console.error("PLANNER_ERROR: no AI provider produced a valid spec");
    process.exit(1);
  }
  spec.provider = provider;
  spec.model = model;
  console.log("HARREK3D_PROVIDER", provider, model);
  console.log("HARREK3D_SPEC", JSON.stringify({ title: spec.title, provider, model, shape: spec.shape, palette: spec.palette }));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "spec.json"), JSON.stringify(spec, null, 2) + "\n");

  const hookPath = path.join(process.cwd(), "cloud3d", "demo", "hf-hook", "index.html");
  const stmtPath = path.join(process.cwd(), "cloud3d", "demo", "hf-statement", "index.html");
  fs.mkdirSync(path.dirname(hookPath), { recursive: true });
  fs.mkdirSync(path.dirname(stmtPath), { recursive: true });
  const hookHtml = spec.hookHtml && /data-composition-id/i.test(spec.hookHtml) && /<!doctype/i.test(spec.hookHtml) ? spec.hookHtml : writeHookHtml(spec);
  const stmtHtml = spec.statementHtml && /data-composition-id/i.test(spec.statementHtml) && /<!doctype/i.test(spec.statementHtml) ? spec.statementHtml : writeStatementHtml(spec);
  fs.writeFileSync(hookPath, hookHtml);
  fs.writeFileSync(stmtPath, stmtHtml);

  console.log("HARREK3D_PROVIDER", provider, model);
}

function fallbackSpec() {
  return {
    title: "",
    kicker: "",
    caption: "",
    cta: "",
    palette: PALETTES.coffee,
    shape: "ico_sphere",
    hookText: [],
    hookSub: "",
    statementText: [],
    carousel: [],
    narration: "",
  };
}

function writeHookHtml(spec) {
  const palette = spec.palette || PALETTES.coffee;
  const title = cleanText(spec.title, 24);
  const sub = cleanText(spec.hookSub, 40);
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>hook</title>
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Black.ttf');font-weight:900;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Bold.ttf');font-weight:700;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Regular.ttf');font-weight:400;font-display:block}
:root{--bg:${palette.bg};--primary:${palette.hero};--secondary:${palette.ring};--accent:${palette.accent};--cream:${palette.cream}}
*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:var(--bg);color:var(--cream);font-family:'Tajawal',sans-serif}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:var(--bg)}
.bg{position:absolute;inset:0;background:radial-gradient(circle at 20% 15%,color-mix(in srgb,var(--primary) 18%,transparent),transparent 60%),radial-gradient(circle at 85% 85%,color-mix(in srgb,var(--secondary) 22%,transparent),transparent 60%),var(--bg)}
.center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:24px;padding:9%}
h1{margin:0;font-weight:900;font-size:120px;line-height:1.1;color:var(--cream);text-shadow:0 6px 30px rgba(0,0,0,.9),0 2px 8px rgba(0,0,0,.8)}
p{margin:0;font-size:44px;color:var(--cream);text-shadow:0 4px 18px rgba(0,0,0,.85)}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="2" data-width="1080" data-height="1920" data-fps="24">
  <div class="bg"></div>
  <div class="center"><h1 id="t"></h1><p id="s"></p></div>
</div>
<script>(function(){
  document.getElementById('t').textContent = ${JSON.stringify(title)};
  document.getElementById('s').textContent = ${JSON.stringify(sub)};
  var tl = gsap.timeline({paused:true});
  tl.fromTo('.center h1',{y:90,opacity:0,scale:.9},{y:0,opacity:1,scale:1,duration:.9,ease:'expo.out'},.1);
  tl.fromTo('.center p',{y:40,opacity:0},{y:0,opacity:1,duration:.7,ease:'power3.out'},.45);
  window.__timelines=window.__timelines||{};window.__timelines['main']=tl;
})();</script>
</body></html>`;
}

function writeStatementHtml(spec) {
  const palette = spec.palette || PALETTES.coffee;
  const lines = (spec.statementText && spec.statementText.length ? spec.statementText : [cleanText(spec.caption, 40)]).map((x) => cleanText(x, 24));
  const txt = lines.join(" ");
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>statement</title>
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Black.ttf');font-weight:900;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Bold.ttf');font-weight:700;font-display:block}
@font-face{font-family:'Tajawal';src:url('fonts/Tajawal-Regular.ttf');font-weight:400;font-display:block}
:root{--bg:${palette.bg};--primary:${palette.hero};--secondary:${palette.ring};--accent:${palette.accent};--cream:${palette.cream}}
*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:var(--bg);color:var(--cream);font-family:'Tajawal',sans-serif}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:var(--bg)}
.bg{position:absolute;inset:0;background:radial-gradient(circle at 30% 20%,color-mix(in srgb,var(--primary) 16%,transparent),transparent 60%),radial-gradient(circle at 80% 80%,color-mix(in srgb,var(--secondary) 20%,transparent),transparent 60%),var(--bg)}
.center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:20px;padding:9%}
h1{margin:0;font-weight:900;font-size:96px;line-height:1.15;color:var(--cream);text-shadow:0 6px 30px rgba(0,0,0,.9),0 2px 8px rgba(0,0,0,.8)}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="3" data-width="1080" data-height="1920" data-fps="24">
  <div class="bg"></div>
  <div class="center"><h1 id="t"></h1></div>
</div>
<script>(function(){
  document.getElementById('t').textContent = ${JSON.stringify(txt)};
  var tl = gsap.timeline({paused:true});
  tl.fromTo('.center h1',{y:60,opacity:0},{y:0,opacity:1,duration:1,ease:'power3.out'},.15);
  window.__timelines=window.__timelines||{};window.__timelines['main']=tl;
})();</script>
</body></html>`;
}

main().catch((e) => {
  console.error("PLANNER_ERROR", e.stack || e.message);
  process.exit(1);
});
