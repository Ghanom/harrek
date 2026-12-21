// Cut a poster-style still into motion layers with sharp:
// clean background plate + hero sticker (central subject + headline) + subline.
// Returns { ok:false } when the image is not a flat-background portrait poster, so the caller can fall back.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export async function prepareImageLayers({ imagePath, outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  const IN = imagePath, OUT = outDir;

  const { data, info } = await sharp(IN).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, C = info.channels;
  if (Math.abs(W / H - 736 / 1308) > 0.035) return { ok: false };
  const rgb = (x, y) => [data[(y * W + x) * C], data[(y * W + x) * C + 1], data[(y * W + x) * C + 2]];
  const sx = W / 736, sy = H / 1308;
  const R = (x0, y0, x1, y1) => ({ x0: Math.round(x0 * sx), x1: Math.round(x1 * sx), y0: Math.round(y0 * sy), y1: Math.round(y1 * sy) });
  const boxTitle = R(50, 430, 655, 560);
  const boxSub = R(245, 742, 712, 830);
  const boxBrain = R(160, 492, 580, 805);

  const titleA = new Float32Array(W * H);
  const subA = new Float32Array(W * H);
  const brainA = new Float32Array(W * H);

  const tL = Math.round(45 * sx), tR = Math.round(665 * sx);
  for (let y = boxTitle.y0; y < boxTitle.y1; y++) {
    const L = rgb(tL, y), Rr = rgb(tR, y);
    for (let x = boxTitle.x0; x < boxTitle.x1; x++) {
      const [r, g, b] = rgb(x, y);
      const t = (x - tL) / (tR - tL);
      const bg = [L[0] + (Rr[0] - L[0]) * t, L[1] + (Rr[1] - L[1]) * t, L[2] + (Rr[2] - L[2]) * t];
      const dist = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const a = clamp((dist - 24) / 30) * clamp((sat - 26) / 22);
      if (a > 0.02) titleA[y * W + x] = a;
    }
  }

  const bxL = Math.round(150 * sx), bxR = Math.round(590 * sx);
  for (let y = boxBrain.y0; y < boxBrain.y1; y++) {
    const L = rgb(bxL, y), Rr = rgb(bxR, y);
    for (let x = boxBrain.x0; x < boxBrain.x1; x++) {
      const [r, g, b] = rgb(x, y);
      const t = (x - bxL) / (bxR - bxL);
      const bg = [L[0] + (Rr[0] - L[0]) * t, L[1] + (Rr[1] - L[1]) * t, L[2] + (Rr[2] - L[2]) * t];
      const dist = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
      const inSubTail = y > 738 * sy && !(x >= 382 * sx && x <= 416 * sx && y <= 784 * sy);
      if (dist > 42 && !inSubTail) brainA[y * W + x] = clamp((dist - 42) / 34);
    }
  }

  for (let y = boxSub.y0; y < boxSub.y1; y++) for (let x = boxSub.x0; x < boxSub.x1; x++) {
    if ((x >= 370 * sx && x < 458 * sx && y < 758 * sy) || (x >= 378 * sx && x < 430 * sx && y < 766 * sy)) continue; // brain stem blobs above the words
    const [r, g, b] = rgb(x, y);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    const a = clamp((168 - lum(r, g, b)) / 72) * clamp((40 - sat) / 18);
    if (a > 0.02) subA[y * W + x] = a;
  }

  // despeckle title/sub
  function despeckle(mask, minArea = 14) {
    const seen = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (seen[i] || mask[i] < 0.12) continue;
      const st = [i]; seen[i] = 1; const comp = [];
      while (st.length) {
        const q = st.pop(); comp.push(q); const qx = q % W, qy = (q - qx) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = qx + dx, yy = qy + dy;
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const j = yy * W + xx;
          if (!seen[j] && mask[j] >= 0.12) { seen[j] = 1; st.push(j); }
        }
      }
      if (comp.length < minArea) for (const q of comp) mask[q] = 0;
    }
  }
  despeckle(titleA, 14);
  despeckle(subA, 14);
  // drop brain-stem fragments in the sub box: every real letter reaches the text baseline
  {
    const seen = new Uint8Array(W * H);
    const baseline = 794 * sy;
    for (let y = boxSub.y0; y < boxSub.y1; y++) for (let x = boxSub.x0; x < boxSub.x1; x++) {
      const i = y * W + x;
      if (seen[i] || subA[i] < 0.1) continue;
      const st = [i]; seen[i] = 1; const comp = []; let maxY = 0;
      while (st.length) {
        const q = st.pop(); comp.push(q); const qx = q % W, qy = (q - qx) / W; if (qy > maxY) maxY = qy;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const xx = qx + dx, yy = qy + dy;
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const j = yy * W + xx;
          if (!seen[j] && subA[j] >= 0.1) { seen[j] = 1; st.push(j); }
        }
      }
      if (maxY < baseline) for (const q of comp) subA[q] = 0;
    }
  }


  // hero = brain + headline (move as one piece)
  // The dark stem hanging under the brain reads as a black blob once the piece floats,
  // and anything below the brain bottom would duplicate the subline: cut both from the hero.
  const heroA = new Float32Array(W * H);
  const stemTop = 688 * sy, subTop = 736 * sy;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let a = Math.max(brainA[i], titleA[i]);
      if (a > 0 && y >= subTop) a = 0;
      else if (a > 0 && y >= stemTop) {
        const [r, g, b] = rgb(x, y);
        if (lum(r, g, b) < 74) a = 0;
      }
      heroA[i] = a;
    }
  }

  // clean plate mask (uses the full brain, stem included, so the plate is inpainted where it stood)
  const clean = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    if (y >= 740 * sy) continue; // the subline and everything under it stays original on the plate
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (heroA[i] > 0.03 || brainA[i] > 0.03) clean[i] = 1;
    }
  }
  function dilate(mask, r) {
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < W && yy >= 0 && yy < H) out[yy * W + xx] = 1;
      }
    }
    return out;
  }
  const hard = dilate(clean, Math.max(8, Math.round(20 * Math.min(sx, sy))));

  // progressive normalized inpainting from clean pixels (float64 to stay stable)
  let br = new Float64Array(W * H), bgc = new Float64Array(W * H), bb = new Float64Array(W * H), bw = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (hard[i]) continue;
    br[i] = data[i * 3]; bgc[i] = data[i * 3 + 1]; bb[i] = data[i * 3 + 2]; bw[i] = 1;
  }
  const BGR = Math.max(10, Math.round(24 * Math.min(sx, sy)));
  const boxH = (src, dst, radius) => {
    for (let y = 0; y < H; y++) {
      let sum = 0;
      for (let x = -radius; x <= radius; x++) sum += src[y * W + clamp(x, 0, W - 1)];
      const n = 2 * radius + 1;
      for (let x = 0; x < W; x++) {
        dst[y * W + x] = sum / n;
        sum += src[y * W + clamp(x + radius + 1, 0, W - 1)] - src[y * W + clamp(x - radius, 0, W - 1)];
      }
    }
  };
  const boxV = (src, dst, radius) => {
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let y = -radius; y <= radius; y++) sum += src[clamp(y, 0, H - 1) * W + x];
      const n = 2 * radius + 1;
      for (let y = 0; y < H; y++) {
        dst[y * W + x] = sum / n;
        sum += src[clamp(y + radius + 1, 0, H - 1) * W + x] - src[clamp(y - radius, 0, H - 1) * W + x];
      }
    }
  };
  const t1 = new Float64Array(W * H), t2 = new Float64Array(W * H);
  for (let pass = 0; pass < 26; pass++) {
    boxH(br, t1, BGR); boxV(t1, t2, BGR); br.set(t2);
    boxH(bgc, t1, BGR); boxV(t1, t2, BGR); bgc.set(t2);
    boxH(bb, t1, BGR); boxV(t1, t2, BGR); bb.set(t2);
    boxH(bw, t1, BGR); boxV(t1, t2, BGR); bw.set(t2);
    for (let i = 0; i < W * H; i++) {
      if (hard[i] && bw[i] > 0.05) {
        br[i] /= bw[i]; bgc[i] /= bw[i]; bb[i] /= bw[i]; bw[i] = 1;
      }
    }
  }
  const soft = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) soft[i] = hard[i] ? 1 : 0;
  const blurR = Math.max(3, Math.round(7 * Math.min(sx, sy)));
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0, n = 0;
        for (let d = -blurR; d <= blurR; d += 2) { const xx = x + d; if (xx < 0 || xx >= W) continue; s += soft[y * W + xx]; n++; }
        t1[y * W + x] = s / n;
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let d = -blurR; d <= blurR; d += 2) { const yy = y + d; if (yy < 0 || yy >= H) continue; s += t1[yy * W + x]; n++; }
      t2[y * W + x] = s / n;
    }
    soft.set(t2);
  }
  const base = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const a = clamp(soft[i] * 1.6);
    const own = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    const fill = bw[i] > 0.05 ? [br[i], bgc[i], bb[i]] : own;
    base[i * 3] = Math.round(clamp(own[0] * (1 - a) + fill[0] * a, 0, 255));
    base[i * 3 + 1] = Math.round(clamp(own[1] * (1 - a) + fill[1] * a, 0, 255));
    base[i * 3 + 2] = Math.round(clamp(own[2] * (1 - a) + fill[2] * a, 0, 255));
  }
  await sharp(base, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toFile(path.join(OUT, 'base.jpg'));

  function bboxOf(mask, thr = 0.08) {
    let minx = W, maxx = 0, miny = H, maxy = 0, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x] > thr) { n++; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    return n ? { x: minx, y: miny, w: maxx - minx + 1, h: maxy - miny + 1, n } : null;
  }
  async function saveLayer(name, mask, bbox) {
    const pad = 2;
    const x0 = Math.max(0, bbox.x - pad), y0 = Math.max(0, bbox.y - pad);
    const x1 = Math.min(W, bbox.x + bbox.w + pad), y1 = Math.min(H, bbox.y + bbox.h + pad);
    const w = x1 - x0, h = y1 - y0;
    const buf = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const si = (y0 + y) * W + (x0 + x), di = (y * w + x) * 4;
      buf[di] = data[si * C]; buf[di + 1] = data[si * C + 1]; buf[di + 2] = data[si * C + 2];
      buf[di + 3] = Math.round(clamp(mask[si] * 1.2) * 255);
    }
    await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toFile(path.join(OUT, name));
    return { file: name, x: x0, y: y0, w, h };
  }
  const heroBox = bboxOf(heroA);
  const subBox = bboxOf(subA);
  await saveLayer('hero.png', heroA, heroBox);
  await saveLayer('sub.png', subA, subBox);
  // opaque crop of the subline band: same pixels as the plate, so it can be revealed without seams
  let subRect = null;
  if (subBox) {
    const px = 8, py = 8;
    const x0 = Math.max(0, subBox.x - px), y0 = Math.max(0, subBox.y - py);
    const x1 = Math.min(W, subBox.x + subBox.w + px), y1 = Math.min(H, subBox.y + subBox.h + py);
    await sharp(IN).extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(path.join(OUT, 'sub-band.jpg'));
    subRect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }


  if (!heroBox || heroBox.n < 5000 || !subBox || subBox.n < 200) return { ok: false };
  return { ok: true, width: W, height: H, refW: 736, refH: 1308, layers: { base: "base.jpg", hero: "hero.png", sub: "sub.png", band: "sub-band.jpg" }, heroBox, subBox, subRect };
}
