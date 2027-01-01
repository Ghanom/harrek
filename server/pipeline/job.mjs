// Job orchestrator for Harrek: plan → voice → build → render → edit → self-check → (revise up to 2x) → deliver.
import fs from "node:fs";
import path from "node:path";
import { getConfig, ROOT } from "../env.mjs";
import { normalizeOptions, normalizeStoryboard, warmifyColors } from "../brain/schema.mjs";
import { createPlan, revisePlan } from "../brain/index.mjs";
import { enhanceBrief } from "../brain/enhance.mjs";
import { buildReversePlan } from "./reverse.mjs";
import { findMotionImage, runImageMotionJob } from "./image-motion.mjs";
import { loadBrand, buildMotionMd } from "./brandkit.mjs";
import { synthesizeNarration } from "./tts.mjs";
import { renderScenes, RenderError } from "./engine.mjs";
import { writeHfComposition } from "./engine-hf.mjs";
import { engineOf, TEMPLATES, isAiScene } from "./templates.mjs";
import { generateAllScenes, fallbackSceneHtml } from "../brain/scenes.mjs";
import * as ff from "./ffmpeg.mjs";
import { runChecks } from "./checks.mjs";
import { ensureJobDir, saveJob, appendLog } from "../store.mjs";

const STEP_DEFS = [
  { id: "plan", label: "تحليل الطلب وكتابة الـ Storyboard", base: 4 },
  { id: "voice", label: "توليد التعليق الصوتي العربي (edge-tts)", base: 18 },
  { id: "build", label: "توليد كود المشاهد بالذكاء الاصطناعي (HTML+CSS+GSAP)", base: 22 },
  { id: "render", label: "الرندر", base: 26 },
  { id: "edit", label: "المونتاج: دمج، انتقالات، صوت، سابتايتل", base: 74 },
  { id: "check", label: "الفحص الذاتي للمخرجات", base: 91 },
  { id: "deliver", label: "تجهيز المخرجات", base: 97 },
];

const MAX_ATTEMPTS = 3; // initial attempt + 2 regenerations after failed checks

function makeSteps() {
  return STEP_DEFS.map((s) => ({ ...s, status: "pending", detail: "" }));
}

function persist(job, jd) {
  job.updatedAt = new Date().toISOString();
  saveJob(job);
}

function logger(job, jd) {
  return (msg) => {
    appendLog(job.id, msg, job.tenantId);
    job.activity = String(msg).slice(0, 240);
  };
}

function setStep(job, jd, id, status, detail = "") {
  const step = job.steps.find((s) => s.id === id);
  if (!step) return;
  step.status = status;
  if (detail) step.detail = String(detail).slice(0, 600);
  job.currentStep = id;
  if (status === "active") job.progress = Math.max(job.progress, step.base);
  if (status === "done") {
    const idx = STEP_DEFS.findIndex((s) => s.id === id);
    const next = STEP_DEFS[idx + 1];
    job.progress = Math.max(job.progress, next ? next.base : 100);
  }
  persist(job, jd);
}

export function createJobRecord(input) {
  const now = new Date().toISOString();
  return {
    id: input.id,
    tenantId: input.tenantId || null,
    projectId: input.projectId || null,
    template: input.template || input.template_id || null,
    createdAt: now,
    updatedAt: now,
    status: "queued",
    progress: 0,
    currentStep: "plan",
    activity: "في الانتظار…",
    steps: makeSteps(),
    request: {
      brief: input.brief,
      duration: input.duration,
      aspect: input.aspect,
      resolution: input.resolution || "1080",
      quality: input.quality || "fast",
      skills: input.skills || "",
      colors: input.colors,
      style: input.style,
      voice: input.voice,
      subtitles: input.subtitles,
      music: input.music,
      autoEditor: input.autoEditor,
      reverse: Boolean(input.reverse),
      cta: input.cta,
      language: input.language || 'ar',
      reference: input.reference,
      referenceFile: input.referenceFile || null,
      attachments: input.attachments || [],
      template: input.template || input.template_id || null,
      projectId: input.projectId || null,
    },
    provider: null,
    model: null,
    notice: "",
    warnings: [],
    attempts: [],
    checks: [],
    metrics: {},
    scenes: [],
    error: null,
    outputs: null,
  };
}

async function deliverArtifacts({ job, jd, options, storyboard, tts, log }) {
  const finalPath = path.join(jd, "final.mp4");
  const sheet = path.join(jd, "contact-sheet.jpg");
  const poster = path.join(jd, "poster.jpg");
  const info = await ff.probe(finalPath);
  const cs = await ff.contactSheet({ video: finalPath, out: sheet, duration: info.duration || options.duration, frames: 24, cols: 6, rows: 4, bg: `0x${options.colors.bg.replace("#", "")}` });
  if (!cs.ok) log(`contact sheet failed: ${cs.error}`);
  const posterRes = await ff.runFF(["-hide_banner", "-y", "-ss", String(Math.min(2, (info.duration || 2) * 0.3)), "-i", finalPath, "-frames:v", "1", "-q:v", "2", poster]);
  if (posterRes.code !== 0) log(`poster failed: ${posterRes.stderr.slice(-200)}`);
  job.outputs = {
    video: "final.mp4",
    poster: "poster.jpg",
    contactSheet: "contact-sheet.jpg",
    srt: tts?.srtPath ? "subtitles.srt" : null,
    motionMd: "motion.md",
    storyboard: "storyboard.json",
    checks: "checks.json",
    videoInfo: { duration: info.duration, width: info.width, height: info.height, fps: info.fps, size: info.size },
  };
}

export async function processJob(job) {
  const cfg = getConfig();
  const brand = loadBrand();
  const jd = ensureJobDir(job.id, job.tenantId);
  const log = logger(job, jd);
  job.status = "running";
  job.steps = makeSteps();
  job.progress = 2;
  job.activity = "بدء المعالجة…";
  persist(job, jd);
  try {
    const options = normalizeOptions(job.request, brand);
    options.voiceName = brand.voice.ttsVoice;
    options.loudnessTarget = cfg.loudnessTarget;
    const attachmentSummary = (options.attachments || [])
      .map((a) => `مرفق: ${a.name || a.fileName || "file"}${a.localPath ? ` (${a.localPath})` : ""}`)
      .join(" · ");
    const reference = {
      description: [options.reference, options.referenceFile ? `مرجع مرفوع: ${options.referenceFile.originalName} (${options.referenceFile.duration ? options.referenceFile.duration.toFixed(1) + "s" : "فيديو"})` : "", attachmentSummary]
        .filter(Boolean)
        .join(" · "),
    };
    job.options = {
      brief: options.brief,
      duration: options.duration,
      aspect: options.aspect,
      resolution: options.resolution,
      width: options.width,
      height: options.height,
      fps: options.fps,
      colors: options.colors,
      style: options.style,
      voice: options.voice,
      subtitles: options.subtitles,
      music: options.music,
      autoEditor: options.autoEditor,
      reverse: options.reverse,
      cta: options.cta,
      language: options.language || 'ar',
      reference: options.reference,
      skills: options.skills,
      attachments: options.attachments || [],
    };
    // Fonts for libass burning, relative to the job dir.
    const fontsDir = path.join(jd, "fonts");
    fs.mkdirSync(fontsDir, { recursive: true });
    for (const f of ["Tajawal-Black.ttf", "Tajawal-Bold.ttf", "Tajawal-Regular.ttf"]) {
      fs.copyFileSync(path.join(ROOT, "assets", "fonts", f), path.join(fontsDir, f));
    }
    if (options.referenceFile?.markerPath && fs.existsSync(options.referenceFile.markerPath)) {
      fs.writeFileSync(path.join(jd, "reference.json"), JSON.stringify(options.referenceFile, null, 2));
    }

    if (Array.isArray(options.attachments) && options.attachments.length) {
      fs.writeFileSync(path.join(jd, "attachments.json"), JSON.stringify(options.attachments, null, 2));
    }

    // ---------- Uploaded still image + "animate it": dedicated photo-motion path (no LLM quota needed) ----------
    const motionImg = findMotionImage(options);
    if (motionImg) {
      log("image-motion: uploaded image detected, animating the photo");
      return await runImageMotionJob({ job, jd, options, brand, img: motionImg, motion: {}, log, setStep, persist, deliverArtifacts });
    }

    // ---------- Brief enhancement (quality layer) ----------
    const enhancedBrief = enhanceBrief(options.brief, options);
    if (enhancedBrief && enhancedBrief !== options.brief) {
      log("brief-enhancer: expanded short client brief into a full production description");
      options.brief = enhancedBrief;
      job.request.brief = enhancedBrief;
    }

    // ---------- Plan ----------
    const reverseMode = Boolean(options.reverse) || process.env.REVERSE === "1";
    setStep(job, jd, "plan", "active", reverseMode ? "تحليل الفيديو الأصلي وبناء Storyboard…" : "استدعاء العقل وتحويل الوصف إلى Storyboard…");
    let plan0;
    const fixedStoryboard = process.env.STORYBOARD_PATH || "";
    if (fixedStoryboard && fs.existsSync(fixedStoryboard)) {
      setStep(job, jd, "plan", "active", "تحميل Storyboard جاهز…");
      const raw = JSON.parse(fs.readFileSync(fixedStoryboard, "utf8"));
      plan0 = {
        storyboard: normalizeStoryboard(raw, options),
        provider: "local",
        model: "storyboard-file",
        notes: [],
      };
    } else if (reverseMode) {
      const firstVideo = (options.attachments || []).find((a) => {
        const name = String(a?.fileName || a?.name || "");
        const type = String(a?.type || "");
        return type.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(name);
      }) || (options.attachments || [])[0];
      plan0 = await buildReversePlan({ jobDir: jd, attachment: firstVideo, options, brand, reference, log });
    } else {
      plan0 = await createPlan({ options, brand, reference, log });
    }
    job.provider = plan0.provider;
    job.model = plan0.model;
    job.notice = plan0.notice || "";
    persist(job, jd);
    let plan = plan0;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const storyboard = plan.storyboard;
      job.attempt = attempt;
      job.currentAttempt = attempt;
      // reset per-attempt step states
      for (const s of job.steps) {
        if (s.id === "plan") continue;
        s.status = "pending";
        s.detail = "";
      }
      job.scenes = storyboard.scenes.map((s, i) => ({
        index: i,
        id: s.id,
        template: s.template,
        templateLabel: TEMPLATES[s.template]?.label || s.template,
        engine: engineOf(s.template),
        role: s.role,
        start: s.start,
        duration: s.duration,
        status: "pending",
      }));
      const attemptRec = {
        n: attempt,
        provider: job.provider,
        model: job.model,
        startedAt: new Date().toISOString(),
        status: "running",
        notes: [...(plan.notes || []), ...(plan.note ? [plan.note] : [])],
        failures: [],
      };
      job.attempts.push(attemptRec);
      setStep(job, jd, "plan", "done", attempt === 1 ? `العقل: ${job.provider === "openrouter" ? `OpenRouter (${job.model})` : "mock"} · ${storyboard.scenes.length} مشاهد` : `محاولة إعادة التوليد ${attempt}: ${plan.note || "Storyboard محدّث"}`);
      log(`attempt ${attempt}: storyboard ready (${storyboard.scenes.length} scenes, provider ${job.provider})`);

      fs.writeFileSync(path.join(jd, "storyboard.json"), JSON.stringify(storyboard, null, 2));
      fs.writeFileSync(
        path.join(jd, "motion.md"),
        buildMotionMd({ storyboard, brand, options, providerInfo: { provider: job.provider, model: job.model } })
      );

      let renderRes = null;
      let tts = null;
      let checks = null;
      let failures = [];

      try {
        // ---------- Voice + subtitles ----------
        setStep(job, jd, "voice", "active", options.voice ? `edge-tts (${options.voiceName}) + توقيت الكلمات` : "الصوت معطّل");
        tts = await synthesizeNarration({ jobDir: jd, storyboard, options, brand, log });
        for (const w of tts.warnings || []) if (!job.warnings.includes(w)) job.warnings.push(w);
        setStep(job, jd, "voice", "done", options.voice ? `${tts.cues.length} مقطع سابتايتل · ${tts.voice}${tts.autoEditorUsed ? " · auto-editor" : ""}${tts.warnings.length ? ` · ${tts.warnings.length} تنبيه` : ""}` : "معطّل");
        if (options.voice && tts.segments.length && tts.segments.every((s) => !s.ok)) {
          failures.push("voice_over: edge-tts did not produce any narration audio for the scenes");
        }

        if (!failures.length) {
          // ---------- Build (AI scene generation: new HTML+CSS+GSAP per scene; legacy storyboards keep templates) ----------
          setStep(job, jd, "build", "active", "توليد مشهد جديد بالذكاء الاصطناعي لكل مشهد (HTML+CSS+GSAP)…");
          const manifest = { engines: {}, scenes: [] };
          const buildDir = path.join(jd, "build");
          fs.mkdirSync(buildDir, { recursive: true });
          try {
            await generateAllScenes({
              storyboard,
              options,
              brand,
              reference: { description: reference.description, style: storyboard.reference?.style || null, analysis: storyboard.reference?.analysis || null },
              log,
            });
          } catch (genErr) {
            log(`ai-scenes: generation failed, using deterministic fallback: ${genErr.message}`);
            for (let i = 0; i < storyboard.scenes.length; i++) {
              const s = storyboard.scenes[i];
              if (s.template === "ai_scene" && !s.html) {
                const dur = Number((s.frames / 30 + (i === 0 ? 0 : Math.max(0, Number(s?.transition?.duration) || 0))).toFixed(3));
                s.html = fallbackSceneHtml({ scene: s, options, duration: dur, index: i });
              }
            }
          }
          fs.writeFileSync(path.join(jd, "storyboard.json"), JSON.stringify(storyboard, null, 2));
          storyboard.scenes.forEach((s, i) => {
            const engine = engineOf(s.template);
            manifest.engines[engine] = (manifest.engines[engine] || 0) + 1;
            if (engine === "hyperframes") {
              const r = writeHfComposition({ scene: s, storyboard, options, brand, jobDir: jd, index: i, total: storyboard.scenes.length });
              manifest.scenes.push({ id: s.id, template: s.template, generator: isAiScene(s) ? "ai" : "template", engine, source: path.relative(jd, path.join(r.dir, "index.html")), renderDuration: r.dur });
            } else {
              manifest.scenes.push({ id: s.id, template: s.template, generator: "template", engine, source: "remotion/templates + remotion/Scene.tsx", renderDuration: Number((s.frames / 30 + (i === 0 ? 0 : Math.max(0, Number(s?.transition?.duration) || 0))).toFixed(3)) });
            }
          });
          manifest.templateMap = Object.fromEntries(Object.entries(TEMPLATES).map(([k, v]) => [k, v.engine]));
          fs.writeFileSync(path.join(buildDir, "manifest.json"), JSON.stringify(manifest, null, 2));
          const aiCount = storyboard.scenes.filter(isAiScene).length;
          setStep(job, jd, "build", "done", `${aiCount ? `${aiCount} مشهد مولّد بالذكاء الاصطناعي` : "المشاهد من ملف Storyboard"} · رندر: ${manifest.engines.hyperframes || 0} · وكلاء الإخراج: ${manifest.engines.remotion || 0}`);

          // ---------- Render ----------
          setStep(job, jd, "render", "active", "رندر المشاهد…");
          const totalScenes = storyboard.scenes.length;
          let doneScenes = 0;
          const onScene = (i, status, detail = "") => {
            const sc = job.scenes[i];
            if (!sc) return;
            sc.status = status;
            if (status === "done") {
              doneScenes++;
              job.progress = Math.max(job.progress, Math.min(72, Math.round(26 + 46 * (doneScenes / totalScenes))));
            }
            job.activity = status === "rendering" ? `رندر المشهد ${i + 1}/${totalScenes}: ${sc.templateLabel} (${sc.engine})` : status === "done" ? `تم رندر المشهد ${i + 1}/${totalScenes}` : `فشل رندر المشهد ${i + 1}: ${detail}`;
            saveJob(job);
          };
          renderRes = await renderScenes({ storyboard, options, brand, jobDir: jd, log, onScene });
          setStep(job, jd, "render", "done", `تم رندر ${renderRes.clips.length} مشاهد`);

          // ---------- Edit (FFmpeg) ----------
          setStep(job, jd, "edit", "active", "دمج المشاهد وانتقالات xfade…");
          const workDir = path.join(buildDir, "work");
          fs.mkdirSync(workDir, { recursive: true });
          let musicFile = null;
          if (options.music) {
            musicFile = path.join(workDir, "music.wav");
            const m = await ff.makeMusicBed({ out: musicFile, duration: options.duration, bpm: storyboard.music.bpm, mood: storyboard.music.mood });
            if (!m.ok) {
              job.warnings.push(`تعذّر توليد موسيقى الخلفية: ${m.error}`);
              musicFile = null;
            }
          }
          const master = path.join(workDir, "video_master.mp4");
          const xf = await ff.xfadeMaster({ clips: renderRes.clips.map((c) => c.clipPath), scenes: storyboard.scenes, out: master, width: options.width, height: options.height, fps: options.fps, bg: options.colors.bg, log });
          if (!xf.ok) throw new Error(`xfade/merge failed: ${xf.error}`);

          let videoForMux = master;
          const wantSubs = options.subtitles && options.voice && tts.cues.length > 0 && tts.assPath && fs.existsSync(tts.assPath);
          if (wantSubs) {
            const subsOut = path.join(workDir, "video_subs.mp4");
            const b = await ff.burnSubtitles({ video: master, out: subsOut, assFile: tts.assPath, fontsDir: "fonts", fps: options.fps, log });
            if (b.ok) videoForMux = subsOut;
            else {
              job.warnings.push(`تعذّر حرق السابتايتل: ${b.error}`);
              tts.burnFailed = true;
            }
          } else {
            tts.burnFailed = Boolean(options.subtitles && options.voice);
          }

          const mixOut = path.join(workDir, "mix.wav");
          const segs = (tts.segments || []).filter((s) => s.ok).map((s) => ({ audio: s.audio, start: s.start, tempo: s.tempo }));
          const mix = await ff.mixAudio({ segments: segs, musicFile, duration: options.duration, workDir, out: mixOut, targetLufs: options.loudnessTarget, log });
          if (!mix.ok) throw new Error(`audio mix failed: ${mix.error}`);

          const finalPath = path.join(jd, "final.mp4");
          const mux = await ff.muxFinal({ video: videoForMux, audio: mixOut, out: finalPath, duration: options.duration, width: options.width, height: options.height, fps: options.fps, log });
          if (!mux.ok) throw new Error(`mux failed: ${mux.error}`);
          await deliverArtifacts({ job, jd, options, storyboard, tts, log });
          setStep(job, jd, "edit", "done", `video_master + ${wantSubs ? "سابتايتل محروق + " : ""}صوت مضبوط على ${options.loudnessTarget} LUFS`);

          // ---------- Self-check ----------
          setStep(job, jd, "check", "active", "فحص المدة، المقاس، الصوت، السابتايتل، الإطارات…");
          storyboard.scenes.forEach((s) => (s.clipOk = true));
          checks = await runChecks({ jobDir: jd, video: finalPath, srtPath: tts.srtPath, storyboard, options, tts, enginesUsed: renderRes.enginesUsed, targetLufs: options.loudnessTarget });
          job.checks = checks.checks;
          job.metrics = checks.metrics;
          fs.writeFileSync(path.join(jd, "checks.json"), JSON.stringify({ attempt, ok: checks.ok, checks: checks.checks, metrics: checks.metrics }, null, 2));
          if (checks.ok) {
            setStep(job, jd, "check", "done", `${checks.checks.filter((c) => c.ok).length}/${checks.checks.length} فحص ناجح`);
            setStep(job, jd, "deliver", "active", "حفظ المخرجات…");
            setStep(job, jd, "deliver", "done", `MP4 ${job.outputs?.videoInfo?.duration?.toFixed(2)}s · ${job.outputs?.videoInfo?.width}×${job.outputs?.videoInfo?.height} · ${job.outputs?.videoInfo?.fps?.toFixed(0)}fps`);
            job.status = "done";
            job.progress = 100;
            job.activity = "الفيديو جاهز ✅";
            attemptRec.status = "passed";
            attemptRec.finishedAt = new Date().toISOString();
            attemptRec.checksSummary = { passed: checks.checks.filter((c) => c.ok).length, total: checks.checks.length };
            persist(job, jd);
            log(`job done in ${attempt} attempt(s)`);
            return job;
          }
          failures = checks.hardFailures;
        }
      } catch (err) {
        const aiFailed = err?.code === "AI_SCENE_GENERATION_FAILED" || (err instanceof RenderError && err.meta?.aiFailure);
        failures = [err instanceof RenderError ? `render: ${err.meta?.errors?.join(" | ") || err.message}` : `pipeline: ${err.message}`];
        log(`attempt ${attempt} error: ${err.message}`);
        if (aiFailed) {
          // No fallback to fixed templates: fail the job with the exact reason.
          attemptRec.status = "failed";
          attemptRec.finishedAt = new Date().toISOString();
          attemptRec.failures = failures;
          job.status = "failed";
          job.error = `فشل توليد المشاهد بالذكاء الاصطناعي: ${err.message}`;
          job.activity = "فشل توليد المشاهد المولّدة";
          job.checks = [{ id: "ai_scenes", label: "توليد المشاهد بالذكاء الاصطناعي", ok: false, detail: String(err.message).slice(0, 800), severity: "error" }];
          setStep(job, jd, "build", "failed", String(err.message).slice(0, 400));
          persist(job, jd);
          return job;
        }
        if (!job.checks?.length || err instanceof RenderError) {
          job.checks = [{ id: "attempt", label: "تنفيذ المحاولة", ok: false, detail: failures.join(" | "), severity: "error" }];
        }
      }

      // ---------- Failed: record + revise ----------
      attemptRec.status = "failed";
      attemptRec.finishedAt = new Date().toISOString();
      attemptRec.failures = failures;
      job.checks = (checks?.checks || job.checks || []).map((c) => ({ ...c }));
      setStep(job, jd, "check", "failed", failures.slice(0, 3).join(" | "));
      log(`attempt ${attempt} failed checks: ${failures.join(" | ")}`);

      if (attempt < MAX_ATTEMPTS) {
        if (failures.some((f) => /باردة|فراغ|CTA|تراكب|تباين/.test(f))) {
          options.colors = warmifyColors({ bg: "#0B0908", primary: "#FF6B2C", secondary: "#E8B45A", accent: "#C24A2A" });
          log("quality-layer: auto-corrected palette to warm fallbacks before revise");
        }
        setStep(job, jd, "plan", "retry", `إعادة توليد (${attempt}/${MAX_ATTEMPTS - 1}) بعد فشل الفحص: ${failures[0] || ""}`);
        job.activity = `إعادة توليد المشاهد بناءً على نتائج الفحص (محاولة ${attempt + 1})`;
        persist(job, jd);
        try {
          const rev = await revisePlan({ storyboard, failures, options, brand, reference, provider: job.provider, log });
          plan = { storyboard: rev.storyboard, note: `${rev.note} (${rev.model})`, notes: [] };
        } catch (err) {
          plan = { storyboard, note: `تعذّرت إعادة التوليد: ${err.message}`, notes: [] };
        }
      } else {
        job.status = "failed";
        job.error = `فشل الفحص بعد ${MAX_ATTEMPTS} محاولات: ${failures.join(" | ")}`;
        job.activity = "فشلت المعالجة";
        setStep(job, jd, "deliver", "failed", job.error);
        persist(job, jd);
        return job;
      }
    }
  } catch (err) {
    job.status = "failed";
    job.error = err.message || String(err);
    job.activity = "فشلت المعالجة";
    log(`fatal: ${err.stack || err.message}`);
    persist(job, jd);
  }
  return job;
}
