// Renders brand/logo.svg and brand/avatar.svg to PNG with headless Chrome (so Tajawal loads via @font-face),
// then makes a 512px avatar with sharp. Usage: node scripts/make-brand-assets.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { ROOT, toolEnv } from "../server/env.mjs";

const chromeCandidates = [
  ...(() => {
    const base = path.join(os.homedir(), ".cache", "hyperframes", "chrome", "chrome-headless-shell");
    if (!fs.existsSync(base)) return [];
    return fs.readdirSync(base).map((v) => path.join(base, v, "chrome-headless-shell-linux64", "chrome-headless-shell"));
  })(),
  ...(() => {
    const base = path.join(ROOT, "node_modules", ".remotion", "chrome-headless-shell");
    if (!fs.existsSync(base)) return [];
    return fs.readdirSync(base).map((v) => path.join(base, v, "linux64", "chrome-headless-shell-linux64", "chrome-headless-shell"));
  })(),
];
const chrome = chromeCandidates.find((p) => fs.existsSync(p));
if (!chrome) {
  console.error("No chrome-headless-shell found. Run: npx hyperframes browser ensure");
  process.exit(1);
}

const fontFaces = `
@font-face { font-family: 'Tajawal'; src: url('file://${path.join(ROOT, "assets/fonts/Tajawal-Black.ttf")}'); font-weight: 900; }
@font-face { font-family: 'Tajawal'; src: url('file://${path.join(ROOT, "assets/fonts/Tajawal-Bold.ttf")}'); font-weight: 700; }
html, body { margin: 0; padding: 0; background: #060913; }
svg { display: block; width: 1080px; height: 1080px; }
`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "harrek-brand-"));

function render(svgName, pngOut, size) {
  const svg = fs.readFileSync(path.join(ROOT, "brand", svgName), "utf8").replace(/<\?xml[^>]*\?>/, "");
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces}</style></head><body>${svg}</body></html>`;
  const htmlPath = path.join(tmp, svgName.replace(".svg", ".html"));
  fs.writeFileSync(htmlPath, html);
  const shot = path.join(tmp, svgName.replace(".svg", ".png"));
  const r = spawnSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", `--window-size=${size},${size}`, "--force-device-scale-factor=1", "--virtual-time-budget=3000", `--screenshot=${shot}`, `file://${htmlPath}`], {
    env: toolEnv(),
    encoding: "utf8",
    timeout: 60000,
  });
  if (r.status !== 0 || !fs.existsSync(shot)) {
    console.error("screenshot failed", r.stderr?.slice(-400));
    process.exit(1);
  }
  fs.copyFileSync(shot, pngOut);
  console.log("wrote", path.relative(ROOT, pngOut));
}

render("logo.svg", path.join(ROOT, "brand", "logo.png"), 1080);
render("avatar.svg", path.join(tmp, "avatar-1080.png"), 1080);

const avatarBuf = await sharp(path.join(tmp, "avatar-1080.png")).resize(512, 512, { fit: "cover" }).png().toBuffer();
fs.writeFileSync(path.join(ROOT, "brand", "avatar.png"), avatarBuf);
fs.mkdirSync(path.join(ROOT, "public", "brand"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "public", "brand", "avatar.png"), avatarBuf);
await sharp(path.join(ROOT, "brand", "logo.png")).resize(512, 512).png().toFile(path.join(ROOT, "public", "brand", "logo-512.png"));
console.log("wrote brand/avatar.png (512) and public/brand/*");
