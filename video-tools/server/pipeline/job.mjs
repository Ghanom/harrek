// Job orchestrator for Harrek: plan → voice → build → render → edit → check → revise up to 2y→ deliver.
import fs from "node:fs";
import path from "node:path";
import { getConfig, ROOT } from "../env.mjs";
import { normalizeOptions, normalizeStoryboard } from "../brain/schema.mjs";
import { createPlan, revisePlan } from "../brain/index.mjs";
import { buildReversePlan } from "./reverse.mjs";
import { loadBrand, buildMotionMd } from "./brandkit.mjs";
import { synthesizeNarration } from "./tts.mjs";
import { renderScenes, RenderError } from "./engine.mjs";
import { writeHFcomposition } from "./engine-hf.mjs";
import { engineOf, TEMPLATES } from "./templates.mjs";
import * as ff from "./ffmpeg.mjs";
import { runChecks } from "./checks.mjs";
import { ensureJobDir, saveJob, appendK��