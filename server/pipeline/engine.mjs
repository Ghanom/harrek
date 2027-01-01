// Engine dispatcher: renders every storyboard scene with the engine mapped to its template,
// then returns the ordered clip list for the FFmpeg edit.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { ROOT, toolEnv } from "../env.mjs";
import { probe } from "./ffmpeg.mjs";
import { renderHfScene, hfRenderDuration } from "./engine-hf.mjs";
import { engineOf } from "./templates.mjs";

export class RenderError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = "RenderError";
    this.meta = meta;
  }
}

export function renderDuration(scene, isFirst) {
  return engineOf(scene.template) === "hyperframes"
    ? hfRenderDuration(scene, isFirst)
    : Number((scene.frames / 30 + (isFirst ? 0 : Math.max(0, Number(scene?.transition?.duration) || 0))).toFixed(3));
}

function ensureRemotionAssets() {
  const pub = path.join(ROOT, "remotion", "public", "fonts");
  fs.mkdirSync(pub, { recursive: true });
  const src = path.join(ROOT, "assets", "fonts");
  const map = {
    "Tajawal-Black.ttf": "Tajawal-Black.ttf",
    "Tajawal-Bold.ttf": "Tajawal-Bold.ttf",
    "Tajawal-Regular.ttf": "Tajawal-Regular.ttf",
    "Cairo[slnt,wght].ttf": "Cairo.ttf",
  };
  for (const [from, to] of Object.entries(map)) {
    const dst = path.join(pub, to);
    if (!fs.existsSync(dst)) fs.copyFileSync(path.join(src, from), dst);
  }
}

function runRemotionNode(jobsFile, log, onEvent) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, "server", "pipeline", "remotion-render.mjs"), jobsFile], {
      cwd: ROOT,
      env: toolEnv(),
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    }, 480000);
    child.stdout.on("data", (d) => {
      stdout += d;
      for (const line of String(d).split("\n")) {
        const m = line.match(/^HARREK_EVENT (.*)$/);
        if (m) {
          try {
            onEvent(JSON.parse(m[1]));
          } catch {
            /* ignore */
          }
        }
      }
    });
    child.stderr.on("data", (d) => {
      stderr += d;
      log(`remotion stderr: ${String(d).slice(0, 300).trim()}`);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err?.message || err) });
    });
  });
}

/**
 * Render all scenes. Each scene gets its own clip file (exact frames, tail included for transitions).
 * Throws RenderError when a scene clip fails, so the self-check loop can retry with a new storyboard.
 */
export async function renderScenes({ storyboard, options, brand, jobDir, log = () => {}, onScene = () => {} }) {
  const clipsDir = path.join(jobDir, "build", "clips");
  fs.mkdirSync(clipsDir, { recursive: true });
  // Render scenes smaller and scale up in the ffmpeg edit: Chrome frame capture is the slow part,
  // and the master still comes out at the full resolution.
  const renderScale = Math.min(1, Math.max(0.5, Number(process.env.HARREK_RENDER_SCALE) || 1));
  const renderOptions = renderScale === 1
    ? options
    : { ...options, width: Math.round((options.width * renderScale) / 2) * 2, height: Math.round((options.height * renderScale) / 2) * 2 };
  if (renderScale !== 1) log(`render scale ${renderScale}: scenes at ${renderOptions.width}x${renderOptions.height}, master at ${options.width}x${options.height}`);
  const scenes = storyboard.scenes;
  const total = scenes.length;
  const results = new Array(total).fill(null);
  const errors = [];
  let aiFailure = false;

  const renderStart = Date.now();

  // Remotion scenes (React) run in a child process at the same time as the HyperFrames ones,
  // so the 4-core runner is used fully. Each scene still produces its own clip.
  const remotionScenes = scenes.map((s, i) => ({ s, i })).filter(({ s }) => engineOf(s.template) === "remotion");
  let remotionPromise = Promise.resolve();
  if (remotionScenes.length) {
    ensureRemotionAssets();
    const jobs = remotionScenes.map(({ s, i }) => {
      const clipPath = path.join(clipsDir, `${s.id}_${s.template}_h264.mp4`);
      const renderDuration = Number((s.frames / 30 + (i === 0 ? 0 : Math.max(0, Number(s?.transition?.duration) || 0))).toFixed(3));
      return {
        id: s.id,
        template: s.template,
        clipPath,
        renderDuration,
        width: renderOptions.width,
        height: renderOptions.height,
        fps: options.fps,
        scene: {
          id: s.id,
          template: s.template,
          duration: renderDuration,
          headline: s.headline,
          subtext: s.subtext,
          badge: s.badge,
          items: s.items,
          number: s.number,
          prefix: s.prefix,
          suffix: s.suffix,
          cta: s.cta,
          style: options.style,
          colors: options.colors,
          brand: { name: brand.name, nameEn: brand.nameEn, handle: brand.handle, tagline: brand.tagline },
          index: i,
          total,
        },
      };
    });
    const jobsFile = path.join(jobDir, "build", "remotion-jobs.json");
    fs.writeFileSync(jobsFile, JSON.stringify(jobs, null, 2));
    for (const { i } of remotionScenes) onScene(i, "rendering");
    log(`remotion: bundle + render ${jobs.length} scenes`);
    remotionPromise = runRemotionNode(jobsFile, log, (ev) => {
      if (ev.type === "scene_done" || ev.type === "scene_failed") {
        const idx = jobs.findIndex((j) => j.id === ev.id);
        if (idx !== -1) onScene(remotionScenes[idx].i, ev.type === "scene_done" ? "done" : "failed", ev.error || "");
      }
    }).then((res) => {
      fs.writeFileSync(path.join(jobDir, "build", "remotion.log"), `${res.stdout}\n${res.stderr}`, "utf8");
      for (const { s, i } of remotionScenes) {
        const clipPath = jobs.find((j) => j.id === s.id).clipPath;
        const ok = fs.existsSync(clipPath) && fs.statSync(clipPath).size > 1000;
        results[i] = { ok, clipPath, engine: "remotion", error: ok ? "" : `remotion render failed: ${(res.stderr || res.stdout).slice(-400)}` };
        if (!ok) errors.push(`${s.id} (${s.template}, remotion): ${res.stderr.slice(-300) || "no output clip"}`);
        if (!ok) onScene(i, "failed", "remotion render failed");
      }
      log(`[timing] remotion render: ${((Date.now() - renderStart) / 1000).toFixed(1)}s`);
    });
  }

  // HyperFrames scenes (HTML + GSAP), a few at a time so browser startup overlaps.
  const hfStart = Date.now();
  const hfJobs = scenes.map((s, i) => ({ s, i })).filter(({ s }) => engineOf(s.template) === "hyperframes");
  const hfParallel = Math.max(1, Math.min(hfJobs.length, Number(process.env.HARREK_HF_PARALLEL) || 3));
  let hfCursor = 0;
  const runHfWorker = async () => {
    while (true) {
      const slot = hfCursor++;
      if (slot >= hfJobs.length) return;
      const { s, i } = hfJobs[slot];
      onScene(i, "rendering");
      const clipPath = path.join(clipsDir, `${s.id}_${s.template}_h264.mp4`);
      const r = await renderHfScene({ scene: s, storyboard, options: renderOptions, brand, jobDir, clipPath, isFirst: i === 0, index: i, total, log });
      results[i] = { ...r, engine: "hyperframes" };
      if (r.sceneCheck) scenes[i].sceneCheck = r.sceneCheck;
      if (!r.ok && r.aiFailure) aiFailure = true;
      if (!r.ok) errors.push(`${s.id} (${s.template}, hyperframes): ${r.error}`);
      onScene(i, r.ok ? "done" : "failed", r.error || "");
    }
  };
  log(`hyperframes: ${hfJobs.length} scenes, ${hfParallel} in parallel`);
  await Promise.all(Array.from({ length: hfParallel }, runHfWorker));
  log(`[timing] hyperframes render: ${((Date.now() - hfStart) / 1000).toFixed(1)}s`);
  await remotionPromise;
  log(`[timing] all renders: ${((Date.now() - renderStart) / 1000).toFixed(1)}s`);

  if (errors.length) {
    throw new RenderError(errors.join(" | "), { errors, results, aiFailure });
  }

  // Verify every clip and keep the storyboard order.
  const clips = [];
  for (let i = 0; i < total; i++) {
    const r = results[i];
    const info = await probe(r.clipPath);
    if (!info.ok || !info.hasVideo) {
      throw new RenderError(`clip ${clips[0]?.sceneId || "?"} is not a valid video: ${info.error || "probe failed"}`);
    }
    clips.push({
      sceneId: scenes[i].id,
      template: scenes[i].template,
      engine: r.engine,
      clipPath: r.clipPath,
      duration: info.duration,
      frames: info.nbFrames,
      width: info.width,
      height: info.height,
      fps: info.fps,
    });
  }
  const enginesUsed = [...new Set(clips.map((c) => c.engine))];
  return { clips, enginesUsed };
}
