import { selectSkills, buildSkillContext } from "../lib/skills.mjs";

const PATHS = [
  { name: "cloud3d/planner", tool: "blender", brief: "قهوة ياسمين فنجان" },
  { name: "server/brain/scene-prompt", tool: "hyperframes", brief: "مشهد عربي" },
  { name: "remotion", tool: "remotion", brief: "motion explainer" },
  { name: "ffmpeg", tool: "ffmpeg", brief: "render video" },
];

let failed = false;
for (const p of PATHS) {
  const skills = selectSkills(p.brief, p.tool);
  const ctx = buildSkillContext(p.brief, 5000, p.tool);
  console.log(`[${p.name}] skills: ${skills.join(", ")} — ${ctx.length} chars`);
  if (!skills.length) { console.error(`  FAIL: no skills loaded for ${p.name}`); failed = true; }
  if (ctx.length > 6000) { console.error(`  FAIL: context too long for ${p.name} (${ctx.length} > 6000)`); failed = true; }
}

if (failed) process.exit(1);
console.log("check-skills: OK");
