// Environment loader for Harrek. Reads process.env, then `.env` (without overriding real env vars).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseDotEnv(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

let dotEnvCache = null;
function dotEnv() {
  if (dotEnvCache) return dotEnvCache;
  dotEnvCache = {};
  const file = path.join(ROOT, ".env");
  try {
    if (fs.existsSync(file)) dotEnvCache = parseDotEnv(fs.readFileSync(file, "utf8"));
  } catch {
    dotEnvCache = {};
  }
  return dotEnvCache;
}

export function env(name, fallback = "") {
  const fromProcess = process.env[name];
  if (fromProcess !== undefined && fromProcess !== "") return fromProcess;
  const fromFile = dotEnv()[name];
  if (fromFile !== undefined && fromFile !== "") return fromFile;
  return fallback;
}

export function getConfig() {
  const key = env("OPENROUTER_API_KEY", "").trim();
  return {
    port: Number(env("PORT", "3001")),
    supabaseUrl: env("SUPABASE_URL", "").trim().replace(/\/$/, ""),
    supabaseAnonKey: env("SUPABASE_ANON_KEY", "").trim(),
    supabaseServiceRoleKey: env("SUPABASE_SERVICE_ROLE_KEY", "").trim(),
    supabaseJwtSecret: env("SUPABASE_JWT_SECRET", "").trim(),
    serviceToken: env("HARREK_SERVICE_TOKEN", "").trim(),
    authDisabled: env("AUTH_DISABLED", "").trim(),
    openrouterKey: key,
    hasOpenRouterKey: key.length > 0,
    model: env("OPENROUTER_MODEL", "meta/muse-ember-1.1:free"),
    fallbackModel: env("OPENROUTER_FALLBACK_MODEL", "z-ai/glm-5.3:free"),
    extraModels: env("OPENROUTER_FALLBACK_MODELS", "").split(",").map((s) => s.trim()).filter(Boolean),
    baseUrl: env("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").replace(/\/$/, ""),
    geminiKey: env("GEMINI_API_KEY", "").trim(),
    hasGeminiKey: env("GEMINI_API_KEY", "").trim().length > 0,
    geminiModel: env("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    geminiFallbackModel: env("GEMINI_FALLBACK_MODEL", "gemini-3.8-flash"),
    hasLLMKey: key.length > 0 || env("GEMINI_API_KEY", "").trim().length > 0,
    voice: env("HARREK_VOICE", "ar-DZ-IsmaelNeural"),
    rate: env("HARREK_RATE", "+0%"),
    loudnessTarget: Number(env("HARREK_LOUDNESS_LUFS", "-15")),
    envFilePresent: fs.existsSync(path.join(ROOT, ".env")),
  };
}

// Tool binaries live in <root>/.bin (symlinks to ffmpeg-static / ffprobe-static).
// On CI or any machine without .bin, fall back to the system binary so rendering works.
export const BIN = path.join(ROOT, ".bin");
function toolBin(name, envVar) {
  const configured = env(envVar, "").trim();
  if (configured && fs.existsSync(configured)) return configured;
  const candidates = [
    path.join(BIN, name),
    // Static builds shipped as npm dependencies (used on CI where .bin is not created).
    name === "ffmpeg"
      ? path.join(ROOT, "node_modules", "ffmpeg-static", "ffmpeg")
      : path.join(ROOT, "node_modules", "ffprobe-static", "bin", process.platform, process.arch, name),
    `/usr/bin/${name}`,
    `/usr/local/bin/${name}`,
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return configured || path.join(BIN, name);
}
export const FFMPEG = toolBin("ffmpeg", "FFMPEG_PATH");
export const FFPROBE = toolBin("ffprobe", "FFPROBE_PATH");

/**
 * Headless Chrome on a bare Linux box has no system fonts. We ship OFL fonts in assets/fonts and
 * point fontconfig at them with a project-local config, so Chrome/HyperFrames/libass all render
 * Arabic text. The file is generated with absolute paths for the current machine.
 */
export const FONTCONFIG_PATH = path.join(ROOT, ".fonts.conf");
export const FONTCACHE_DIR = path.join(ROOT, ".fontcache");
let fontConfigReady = false;
export function ensureFontConfig() {
  if (fontConfigReady) return FONTCONFIG_PATH;
  fontConfigReady = true;
  try {
    fs.mkdirSync(FONTCACHE_DIR, { recursive: true });
    const xml = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>${path.join(ROOT, "assets", "fonts")}</dir>
  <cachedir>${FONTCACHE_DIR}</cachedir>
  <alias><family>sans-serif</family><prefer><family>Tajawal</family><family>Cairo</family></prefer></alias>
  <alias><family>serif</family><prefer><family>Tajawal</family><family>Cairo</family></prefer></alias>
  <alias><family>monospace</family><prefer><family>Cairo</family></prefer></alias>
</fontconfig>
`;
    fs.writeFileSync(FONTCONFIG_PATH, xml, "utf8");
  } catch {
    /* keep going with system fontconfig if writing fails */
  }
  return FONTCONFIG_PATH;
}

export function toolEnv() {
  ensureFontConfig();
  const extra = [path.join(ROOT, ".sysroot", "usr", "lib", "x86_64-linux-gnu"), path.join(ROOT, ".sysroot", "lib", "x86_64-linux-gnu")];
  return {
    ...process.env,
    PATH: `${BIN}:${process.env.PATH || ""}`,
    LD_LIBRARY_PATH: [extra[0], extra[1], process.env.LD_LIBRARY_PATH || ""].filter(Boolean).join(":"),
    FONTCONFIG_FILE: FONTCONFIG_PATH,
    XDG_CACHE_HOME: FONTCACHE_DIR,
  };
}
