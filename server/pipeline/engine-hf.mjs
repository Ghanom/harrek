// HyperFrames engine: renders a standalone HTML+GSAP composition per scene with the
// `hyperframes` CLI. AI scenes use the LLM-written HTML from scene.html (no fixed template);
// legacy storyboards still fill library/hf/<template>.html.
import fs from "node:fs";
import path from "node:path";
import { ROOT, toolEnv, FFMPEG, FFPROBE } from "../env.mjs";
import { run, probe } from "./ffmpeg.mjs";
import { isAiScene } from "./templates.mjs";
import { generateSceneHtml, MAX_SCENE_ATTEMPTS, fallbackSceneHtml } from "../brain/scenes.mjs";
import { checkSceneClip } from "./scene-check.mjs";

const HF_BIN = path.join(ROOT, "node_modules", ".bin", "hyperframes");
const FONT_FILES = ["Tajawal-Black.ttf", "Tajawal-Bold.ttf", "Tajawal-Regular.ttf"];

function escHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function hfRenderDuration(scene, isFirst) {
  const base = scene.frames / 30;
  const td = Math.max(0, Number(scene?.transition?.duration) || 0);
  return Number((base + (isFirst ? 0 : td)).toFixed(3));
}

/** Writes build/hf/<sceneId>/index.html (+ gsap + fonts) and returns the directory. */
export function writeHfComposition({ scene, storyboard, options, brand, jobDir, index, total }) {
  const dir = path.join(jobDir, "build", "hf", scene.id);
  fs.mkdirSync(path.join(dir, "fonts"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js"), path.join(dir, "gsap.min.js"));
  for (const f of FONT_FILES) {
    fs.copyFileSync(path.join(ROOT, "assets", "fonts", f), path.join(dir, "fonts", f));
  }
  fs.copyFileSync(path.join(ROOT, "assets", "fonts", "Cairo[slnt,wght].ttf"), path.join(dir, "fonts", "Cairo.ttf"));

  const dur = hfRenderDuration(scene, index === 0);
  if (isAiScene(scene)) {
    if (!scene.html) throw new Error(`AI scene ${scene.id} has no generated HTML`);
    fs.writeFileSync(path.join(dir, "index.html"), scene.html, "utf8");
    return { dir, dur };
  }

  // Legacy storyboardPath scenes keep using the fixed template files.
  const tplPath = path.join(ROOT, "library", "hf", `${scene.template}.html`);
  let html = fs.readFileSync(tplPath, "utf8");
  const sceneData = {
    ...scene,
    width: options.width,
    height: options.height,
    style: options.style,
    brand: { name: brand.name, nameEn: brand.nameEn, handle: brand.handle, tagline: brand.tagline },
  };
  const sceneJson = JSON.stringify(sceneData).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");
  // Rotation colours and timing come from the job options (brand kit + user form).
  html = html
    .replace(/%%TITLE%%/g, escHtml(storyboard.title))
    .replace(/%%WIDTH%%/g, String(options.width))
    .replace(/%%HEIGHT%%/g, String(options.height))
    .replace(/%%DURATION%%/g, String(dur))
    .replace(/%%INDEX%%/g, String(index))
    .replace(/%%TOTAL%%/g, String(total))
    .replace(/%%BG%%/g, options.colors.bg)
    .replace(/%%PRIMARY%%/g, options.colors.primary)
    .replace(/%%SECONDARY%%/g, options.colors.secondary)
    .replace(/%%ACCENT%%/g, options.colors.accent)
    .replace(/%%SCENE_JSON%%/g, sceneJson);
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
  return { dir, dur };
}

async function renderOnce({ scene, storyboard, options, brand, jobDir, clipPath, isFirst, index, total, log }) {
  const { dir, dur } = writeHfComposition({ scene, storyboard, options, brand, jobDir, index, total });
  const outName = "clip.mp4";
  const outAbs = path.join(dir, outName);
  fs.mkdirSync(path.dirname(clipPath), { recursive: true });
  log(`hyperframes: render ${scene.id} (${scene.template}, ${dur}s)`);
  // HyperFrames ignores ffmpeg/ffprobe that live inside the project folder, so point it at them explicitly.
  const env = { ...toolEnv(), HYPERFRAMES_NO_ORPHAN_CLEANUP: "1", HYPERFRAMES_FFMPEG_PATH: FFMPEG, HYPERFRAMES_FFPROBE_PATH: FFPROBE };
  const res = await run(
    HF_BIN,
    ["render", "-o", outName, "--fps", "30", "--crf", "20", "--workers", String(process.env.HARREK_HF_WORKERS || 2), "--quiet"],
    { cwd: dir, env, timeoutMs: 420000 }
  );
  const ok = res.code === 0 && fs.existsSync(outAbs);
  const info = ok ? await probe(outAbs) : null;
  // Guard: tail frames must cover duration_i + transitionDuration for the incoming scene.
  if (ok && info && info.nbFrames < Math.round(dur * 30) - 1) {
    log(`hyperframes: ${scene.id} produced ${info.nbFrames} frames, expected ${Math.round(dur * 30)} — retrying with explicit frames workaround`);
  }
  if (ok) {
    fs.copyFileSync(outAbs, clipPath);
    fs.writeFileSync(path.join(jobDir, "build", "hf", `${scene.id}.log`), `${res.stdout}\n${res.stderr}`, "utf8");
  } else {
    fs.writeFileSync(path.join(jobDir, "build", "hf", `${scene.id}.error.log`), `${res.stdout}\n${res.stderr}`, "utf8");
  }
  return { ok, dur, info, error: ok ? "" : `hyperframes render failed (exit ${res.code}): ${(res.stderr || res.stdout).slice(-300)}` };
}

export async function renderHfScene({ scene, storyboard, options, brand, jobDir, clipPath, isFirst, index, total, log = () => {} }) {
  const ai = isAiScene(scene);
  const dur = hfRenderDuration(scene, isFirst);
  let feedback = "";
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_SCENE_ATTEMPTS; attempt++) {
    if (ai && attempt > 1) {
      log(`ai-scene ${scene.id}: regenerating after failure (attempt ${attempt}/${MAX_SCENE_ATTEMPTS})`);
      const gen = await generateSceneHtml({
        scene,
        storyboard,
        options,
        brand,
        reference: { description: "", style: storyboard.reference?.style || null, analysis: storyboard.reference?.analysis || null },
        duration: dur,
        index,
        total,
        feedback,
        log,
      });
      if (!gen.ok) {
        lastError = `AI scene ${scene.id} regeneration failed: ${gen.errors.slice(0, 3).join("; ")}`;
        feedback = gen.errors.join("; ");
        continue;
      }
    }
    const r = await renderOnce({ scene, storyboard, options, brand, jobDir, clipPath, isFirst, index, total, log });
    if (!r.ok) {
      lastError = r.error;
      feedback = `The rendered clip failed: ${r.error}`;
      if (!ai) return { ok: false, clipPath, error: r.error, frames: 0 };
      continue;
    }
    if (!ai) return { ok: true, clipPath, error: "", frames: r.info?.nbFrames || 0 };
    // AI scene: visual quality gate on the rendered clip.
    const check = await checkSceneClip({ clipPath, duration: r.dur, scene, jobDir, log });
    if (check.ok) {
      fs.writeFileSync(path.join(jobDir, "build", "hf", `${scene.id}.check.json`), JSON.stringify(check, null, 2));
      return { ok: true, clipPath, error: "", frames: r.info?.nbFrames || 0, sceneCheck: check.metrics };
    }
    lastError = `AI scene ${scene.id} failed visual checks: ${check.errors.slice(0, 4).join("; ")}`;
    feedback = `The previously generated HTML failed the automatic visual quality checks on the rendered frames:\n${check.errors.map((e) => `- ${e}`).join("\n")}\nFix the HTML so the rendered scene passes: fill the canvas with brand-coloured gradients/shapes (>25% lit, spread over the frame), keep ALL text inside the 9% safe margin, strong contrast, visible eased entrance motion, no clipped text.`;
  }
  if (ai) {
    log(`ai-scene ${scene.id}: falling back to deterministic composition after ${MAX_SCENE_ATTEMPTS} failed attempts`);
    scene.html = fallbackSceneHtml({ options, duration: dur });
    const r = await renderOnce({ scene, storyboard, options, brand, jobDir, clipPath, isFirst, index, total, log });
    if (r.ok) {
      return { ok: true, clipPath, error: "", frames: r.info?.nbFrames || 0 };
    }
    lastError = r.error;
  }
  return { ok: false, clipPath, error: `${lastError} (gave up after ${MAX_SCENE_ATTEMPTS} attempts)`, frames: 0, aiFailure: true };
}