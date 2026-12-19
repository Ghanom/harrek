// Diagnostics: checks tools, browsers, fonts, provider mode. Usage: npm run doctor
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { ROOT, getConfig, toolEnv, FFMPEG } from "../server/env.mjs";

const cfg = getConfig();
const ok = (b) => (b ? "✓" : "✗");
console.log("Harrek doctor");
console.log(`- Node: ${process.version}`);
console.log(`- OpenRouter key: ${cfg.hasOpenRouterKey ? "present" : "missing → mock provider"} (model ${cfg.model}, fallback ${cfg.fallbackModel})`);
console.log(`- .env file: ${cfg.envFilePresent ? "present" : "absent (copy .env.example to .env)"}`);
const ff = spawnSync(FFMPEG, ["-version"], { env: toolEnv(), encoding: "utf8" });
console.log(`- ${ok(ff.status === 0)} FFmpeg: ${(ff.stdout || "").split("\n")[0] || "missing"}`);
const hf = spawnSync(path.join(ROOT, "node_modules/.bin/hyperframes"), ["--version"], { env: toolEnv(), encoding: "utf8" });
console.log(`- ${ok(hf.status === 0)} HyperFrames: ${(hf.stdout || hf.stderr || "").trim().split("\n").pop() || "missing"}`);
let remVersion = "";
try {
  remVersion = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules/remotion/package.json"), "utf8")).version;
} catch {
  /* missing */
}
console.log(`- ${ok(Boolean(remVersion))} Remotion: ${remVersion || "missing"}`);
const py = spawnSync("python3", ["-c", "import edge_tts; print(edge_tts.version.__version__ if hasattr(edge_tts,'version') else 'ok')"], { encoding: "utf8" });
console.log(`- ${ok(py.status === 0)} edge-tts: ${(py.stdout || py.stderr || "").trim().split("\n").pop()}`);
const ae = [path.join(os.homedir(), ".local", "bin", "auto-editor"), "/usr/local/bin/auto-editor"].find((p) => fs.existsSync(p));
console.log(`- ${ok(Boolean(ae))} auto-editor: ${ae || "not installed (optional: pip install --user auto-editor)"}`);
console.log("- WhisperX: not installed (next stage — word timings come from edge-tts WordBoundary)");
const fonts = ["Tajawal-Black.ttf", "Tajawal-Bold.ttf", "Tajawal-Regular.ttf", "Cairo[slnt,wght].ttf"];
for (const f of fonts) console.log(`- ${ok(fs.existsSync(path.join(ROOT, "assets/fonts", f)))} font ${f}`);
const sysroot = path.join(ROOT, ".sysroot/usr/lib/x86_64-linux-gnu");
console.log(`- ${ok(fs.existsSync(path.join(sysroot, "libnss3.so")))} Chrome system libs (.sysroot)${fs.existsSync(path.join(sysroot, "libnss3.so")) ? "" : " → run scripts/setup-chrome-libs.sh"}`);
const hfChrome = path.join(os.homedir(), ".cache/hyperframes/chrome");
const remChrome = path.join(ROOT, "node_modules/.remotion/chrome-headless-shell");
console.log(`- ${ok(fs.existsSync(hfChrome))} HyperFrames browser${fs.existsSync(hfChrome) ? "" : " → npx hyperframes browser ensure"}`);
console.log(`- ${ok(fs.existsSync(remChrome))} Remotion browser${fs.existsSync(remChrome) ? "" : " → npx remotion browser ensure"}`);
