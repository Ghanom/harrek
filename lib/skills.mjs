// Shared helper: read the project's Claude skills and turn them into concise,
// actionable rule excerpts for every tool path (3D planner, HyperFrames scenes,
// Remotion storyboards, ffmpeg). Imported by cloud3d/planner.mjs,
// server/brain/scene-prompt.mjs, server/brain/prompt.mjs and scripts/check-skills.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function resolveSkillsDir() {
  const candidates = [
    path.resolve(process.cwd(), ".claude", "skills"),
    path.resolve(MODULE_ROOT, ".claude", "skills"),
  ];
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch {}
  }
  return candidates[0];
}
const SKILLS_DIR = resolveSkillsDir();

// Tool-specific skill sets (requirement 2).
const TOOL_SKILLS = {
  hyperframes: ["hyperframes", "arabic-motion-typo", "arabic-bidi", "rtl-ready", "impeccable"],
  remotion: ["remotion", "motion-explainer", "video-shotcraft"],
  blender: ["blender-bpy", "video-shotcraft"],
  ffmpeg: ["ffmpeg-skill"],
};

// Legacy "all" set (original behaviour): used as default for backward compat.
const CATEGORIES = {
  blender: ["blender-bpy", "video-shotcraft"],
  remotion: ["remotion", "motion-explainer", "hyperframes"],
  arabic: ["arabic-motion-typo", "arabic-bidi", "rtl-ready"],
  quality: ["impeccable"],
};

const ACTION_WORDS = /\b(rule|must|never|avoid|always|use|prefer|keep|reject|warm|rtl|arabic|bpy|geometry|camera|contrast|negative|frame|text)\b/i;

function skillNeeded(name, brief) {
  if (name !== "ffmpeg-skill") return true;
  return /\b(ffmpeg|mux|audio|voice|صوت|فيديو|render|clip)\b/i.test(brief || "");
}

function stripFrontmatter(text) {
  return String(text || "").replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "");
}

function tokenize(s) {
  return (String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
}

function extractSkill(name, brief, budget) {
  const file = path.join(SKILLS_DIR, name, "SKILL.md");
  if (!fs.existsSync(file)) return "";
  const raw = fs.readFileSync(file, "utf8");
  const body = stripFrontmatter(raw);
  const title = (body.match(/^#\s+(.+)$/m) || [null, name])[1].trim();
  const briefTokens = new Set(tokenize(brief));

  const bullets = [];
  let heading = "";
  const lines = body.split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = line.match(/^#{1,3}\s+(.+)$/);
    if (h) { heading = h[1].trim(); continue; }
    const b = line.match(/^\s{0,3}(?:[-*]|\d+\.)\s+(.+)$/);
    if (!b) continue;
    let text = b[1].trim().replace(/\s+/g, " ");
    if (text.length < 12) continue;
    if (text.length > 150) text = text.slice(0, 147) + "...";
    let score = 0;
    if (/rule|hard|must|quality|gotcha|failure|core/i.test(heading)) score += 2;
    if (ACTION_WORDS.test(text)) score += 1;
    for (const t of tokenize(text)) if (briefTokens.has(t)) score += 1;
    bullets.push({ text, score, order: bullets.length });
  }

  const seen = new Set();
  const unique = [];
  for (const item of bullets.sort((a, b) => b.score - a.score || a.order - b.order)) {
    if (seen.has(item.text)) continue;
    seen.add(item.text);
    unique.push(item);
  }

  if (unique.length < 4) {
    for (const line of body.split(/\n/)) {
      const h = line.match(/^#{2,3}\s+(.+)$/);
      if (!h) continue;
      const text = h[1].trim().replace(/\s+/g, " ");
      if (text.length < 8 || text.length > 120) continue;
      if (seen.has(text)) continue;
      seen.add(text);
      unique.push({ text: `Section: ${text}`, score: 1, order: unique.length });
      if (unique.length >= 8) break;
    }
  }

  let out = `### ${title} (${name})`;
  for (const item of unique) {
    const next = `${out}\n- ${item.text}`;
    if (next.length > budget) break;
    out = next;
    if (out.length >= budget - 40) break;
  }
  return out;
}

export function selectSkills(brief = "", tool = "all") {
  if (tool && TOOL_SKILLS[tool]) {
    const list = [...TOOL_SKILLS[tool]];
    if (tool === "ffmpeg") return list;
    return list;
  }
  // default "all": legacy behaviour
  const wanted = new Set();
  for (const group of Object.values(CATEGORIES)) for (const name of group) wanted.add(name);
  if (skillNeeded("ffmpeg-skill", brief)) wanted.add("ffmpeg-skill");
  return [...wanted];
}

export function buildSkillContext(brief = "", budget = 5800, tool = "all") {
  const skills = selectSkills(brief, tool);
  const separator = "\n\n";
  const header = "REFERENCE SKILLS (concise rules extracted from .claude/skills; follow them):";
  let remaining = Math.max(500, budget - header.length - separator.length);
  const perSkill = Math.max(320, Math.floor(remaining / Math.max(1, skills.length)));
  const parts = [header];
  for (const name of skills) {
    const part = extractSkill(name, brief, perSkill);
    if (part) parts.push(part);
  }
  let context = parts.join(separator);
  if (context.length > budget) context = context.slice(0, budget - 20) + "\n... (trimmed)";
  return context;
}

export default buildSkillContext;

// Debug runner: node lib/skills.mjs "brief" [tool]
if (import.meta.url === `file://${process.argv[1]}`) {
  const brief = process.argv.slice(2).join(" ");
  const tool = process.argv[process.argv.length - 1];
  const t = TOOL_SKILLS[tool] ? tool : "all";
  process.stdout.write(buildSkillContext(brief, 5000, t) + "\n");
}
