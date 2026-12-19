// SRT + ASS subtitle helpers (pure functions).

export function fmtSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export function fmtAssTime(sec) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  const p = (n) => String(n).padStart(2, "0");
  return `${h}:${p(m)}:${p(s)}.${p(c)}`;
}

export function buildSrt(cues) {
  return (
    cues
      .map((c, i) => `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}\n`)
      .join("\n") + "\n"
  );
}

export function parseSrt(text) {
  const cues = [];
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (lines.length < 2) continue;
    const tIdx = lines.findIndex((l) => l.includes("-->"));
    if (tIdx === -1) continue;
    const m = lines[tIdx].match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) continue;
    const toSec = (h, mi, s, ms) => Number(h) * 3600 + Number(mi) * 60 + Number(s) + Number(ms.padEnd(3, "0").slice(0, 3)) / 1000;
    cues.push({
      start: toSec(m[1], m[2], m[3], m[4]),
      end: toSec(m[5], m[6], m[7], m[8]),
      text: lines.slice(tIdx + 1).join("\n").trim(),
    });
  }
  return cues;
}

/** Wrap a caption into at most 2 short lines (for RTL Arabic reading comfort). */
export function wrapCaption(text, maxChars = 22) {
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const words = clean.split(" ");
  if (words.length === 1) return clean;
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const score = Math.abs(a.length - b.length) + Math.max(0, Math.max(a.length, b.length) - maxChars) * 3;
    if (!best || score < best.score) best = { score, a, b };
  }
  return `${best.a}\n${best.b}`;
}

/**
 * Build caption cues from word timings on a scene timeline.
 * words: [{text, start, end}] relative to the scene start; sceneStart: global seconds.
 */
export function buildCuesFromWords(words, { sceneStart, sceneDuration, maxChars = 22, maxWords = 4, maxGap = 0.7 }) {
  const cues = [];
  const list = (words || []).filter((w) => w && w.text);
  if (!list.length) return cues;
  let group = [];
  const flush = () => {
    if (!group.length) return;
    const start = Math.max(0, sceneStart + group[0].start - 0.06);
    const end = Math.min(sceneStart + sceneDuration - 0.05, sceneStart + group[group.length - 1].end + 0.28);
    const text = wrapCaption(group.map((w) => w.text).join(" "), maxChars);
    if (end - start > 0.18) cues.push({ start, end, text });
    group = [];
  };
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    const currentLen = group.reduce((a, x) => a + x.text.length + 1, -1);
    const gap = group.length ? w.start - group[group.length - 1].end : 0;
    if (group.length && (currentLen + 1 + w.text.length > maxChars || group.length >= maxWords || gap > maxGap || (group.length >= 2 && currentLen >= maxChars - 6))) {
      flush();
    }
    group.push(w);
    if (/[.؟!?]$/.test(w.text) && group.length >= 2) flush();
  }
  flush();
  // Remove overlaps.
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i].end > cues[i + 1].start - 0.02) cues[i].end = Math.max(cues[i].start + 0.15, cues[i + 1].start - 0.02);
  }
  return cues;
}

/** Fallback cues when word timings are unavailable: spread chunks evenly across the scene. */
export function estimateCuesFromText(text, { sceneStart, sceneDuration, maxChars = 22, maxWords = 4 }) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return [];
  const groups = [];
  let g = [];
  for (const w of words) {
    const len = g.reduce((a, x) => a + x.length + 1, -1);
    if (g.length && (len + 1 + w.length > maxChars || g.length >= maxWords)) {
      groups.push(g);
      g = [];
    }
    g.push(w);
  }
  if (g.length) groups.push(g);
  const totalChars = groups.reduce((a, gr) => a + gr.join(" ").length, 0) || 1;
  let t = sceneStart + 0.15;
  const usable = Math.max(0.5, sceneDuration - 0.35);
  return groups.map((gr) => {
    const txt = gr.join(" ");
    const dur = Math.max(0.5, (txt.length / totalChars) * usable);
    const cue = { start: t, end: Math.min(sceneStart + sceneDuration - 0.05, t + dur), text: wrapCaption(txt, maxChars) };
    t += dur;
    return cue;
  });
}

/**
 * Convert SRT text into an ASS script with Harrek caption styling for a given canvas.
 * Font file (Tajawal) is loaded from the fonts dir passed to the ffmpeg ass filter.
 */
export function srtToAss(srtText, { width, height }) {
  const cues = parseSrt(srtText);
  const portrait = height >= width;
  const scale = Math.min(width / 1080, height / 1920);
  // Portrait: keep captions above the Reels/TikTok bottom UI. Square/landscape: sit close to the bottom edge
  // (scene copy is already near the lower third there, so a big margin would collide with it).
  const fontSize = portrait ? Math.round(64 * Math.max(0.62, scale)) : Math.round(Math.min(width, height) * 0.056);
  const marginV = portrait ? Math.round(height * 0.185) : Math.round(height * 0.06);
  const marginH = Math.round(width * 0.075);
  const outline = (portrait ? Math.max(2.5, 3.6 * scale) : Math.max(3, Math.min(width, height) * 0.0042)).toFixed(1);
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // Outline colour is dark navy (#060913 → BGR 130906), shadow 55% black, bottom-centre alignment.
    `Style: Harrek,Tajawal,${fontSize},&H00FFFFFF,&H000000FF,&H00130906,&H70000000,-1,0,0,0,100,100,0,0,1,${outline},1.5,2,${marginH},${marginH},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ].join("\n");
  const events = cues.map((c) => {
    const text = c.text.replace(/\n/g, "\\N").replace(/\{/g, "(").replace(/\}/g, ")");
    return `Dialogue: 0,${fmtAssTime(c.start)},${fmtAssTime(c.end)},Harrek,,0,0,0,,{\\fad(120,120)}${text}`;
  });
  return `${header}\n${events.join("\n")}\n`;
}
