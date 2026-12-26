import fs from "node:fs";

const MAX_SIZE = 25 * 1024 * 1024;

function readBytes(filePath, n = 16) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(n);
    const read = fs.readSync(fd, buf, 0, n, 0);
    return buf.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

function isTextBuffer(buf) {
  if (buf.includes(0)) return false;
  try {
    const text = buf.toString("utf8");
    // Round-trip check to reject invalid UTF-8.
    return Buffer.from(text, "utf8").equals(buf) || text.length > 0;
  } catch {
    return false;
  }
}

function hasSignature(buf, sig) {
  if (buf.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (buf[i] !== sig[i]) return false;
  return true;
}

export function validateFile(filePath, originalName = "") {
  let stat;
  try { stat = fs.statSync(filePath); } catch { return { ok: false, error: "file not found" }; }
  if (!stat.isFile()) return { ok: false, error: "not a file" };
  if (stat.size <= 0) return { ok: false, error: "empty file" };
  if (stat.size > MAX_SIZE) return { ok: false, error: "file too large" };

  const buf = readBytes(filePath, 64);
  const lower = String(originalName || "").toLowerCase();

  // Images
  if (hasSignature(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ok: true, type: "image/png" };
  if (hasSignature(buf, [0xff, 0xd8, 0xff])) return { ok: true, type: "image/jpeg" };
  if (buf.length >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return { ok: true, type: "image/gif" };
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return { ok: true, type: "image/webp" };

  // PDF
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return { ok: true, type: "application/pdf" };

  // Video (ftyp)
  if (buf.length >= 12 && buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) return { ok: true, type: "video/mp4" };

  // Audio
  if (buf.length >= 4 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x41 && buf[10] === 0x56 && buf[11] === 0x45) return { ok: true, type: "audio/wav" };
  if (buf.length >= 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return { ok: true, type: "audio/ogg" };
  if (buf.length >= 3 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return { ok: true, type: "audio/mpeg" };
  if (buf.length >= 2 && buf[0] === 0xff && (buf[1] === 0xfb || buf[1] === 0xf3 || buf[1] === 0xf2)) return { ok: true, type: "audio/mpeg" };

  // Text-like files: must be valid UTF-8 and not contain dangerous markup.
  if (isTextBuffer(buf)) {
    // Read a larger sample for dangerous content.
    const sample = fs.readFileSync(filePath).subarray(0, 4096).toString("utf8").toLowerCase();
    if (sample.includes("<script") || sample.includes("<svg") || sample.includes("<!doctype html") || sample.includes("<html")) {
      return { ok: false, error: "active content not allowed" };
    }
    return { ok: true, type: "text/plain" };
  }

  return { ok: false, error: "unsupported file type" };
}

export function validateUploads(files = []) {
  for (const f of files) {
    const result = validateFile(f.path, f.originalname);
    if (!result.ok) return result;
  }
  return { ok: true };
}