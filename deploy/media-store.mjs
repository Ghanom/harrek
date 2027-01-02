// Media storage adapter for Worker B private Supabase Storage objects.
// This module only reads private objects. It never creates buckets, policies,
// or uploads. The service key must come from a Worker-only secret binding.

const MEDIA_BUCKET = "harrek-media-staging";
const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

const ALLOWED_MEDIA = new Map([
  ["final.mp4", "video/mp4"],
  ["poster.jpg", "image/jpeg"],
  ["contact-sheet.jpg", "image/jpeg"],
  ["subtitles.srt", "text/plain; charset=utf-8"],
  ["motion.md", "text/plain; charset=utf-8"],
  ["storyboard.json", "application/json; charset=utf-8"],
  ["checks.json", "application/json; charset=utf-8"],
]);

export function mediaAllowlist() {
  return Array.from(ALLOWED_MEDIA.keys());
}

export function mediaMimeFamily(contentType) {
  const value = String(contentType || "").trim().toLowerCase();
  if (!value) return "";
  return value.split(";")[0].trim();
}

export function mediaExpectedFamily(fileName) {
  const contentType = mediaContentType(fileName);
  return mediaMimeFamily(contentType);
}

export function mediaMaxBytes() {
  return MAX_MEDIA_BYTES;
}

function isSafeId(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.trim());
}

export function mediaContentType(fileName) {
  return ALLOWED_MEDIA.get(String(fileName || "").trim()) || null;
}

export function mediaObjectKey(job, fileName) {
  const file = String(fileName || "").trim();
  if (!ALLOWED_MEDIA.has(file)) throw new Error("disallowed media file");
  const id = String(job?.id || "").trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("invalid job id");

  if (job?.tenantId) {
    const tenantId = String(job.tenantId).trim();
    if (!isSafeId(tenantId)) throw new Error("invalid tenant id");
    return `tenants/${tenantId}/jobs/${id}/outputs/${file}`;
  }

  const ownerHash = String(job?.ownerHash || "").trim();
  if (!/^[a-f0-9]{64}$/i.test(ownerHash)) throw new Error("invalid owner hash");
  return `anon/${ownerHash}/jobs/${id}/outputs/${file}`;
}

function isAuthLike(text) {
  const value = String(text || "").toLowerCase();
  return (
    value.includes("nosuchbucket") ||
    value.includes("invalidkey") ||
    value.includes("invalidsignature") ||
    value.includes("signaturedoesnotmatch") ||
    value.includes("accessdenied") ||
    value.includes("unauthorized") ||
    value.includes("forbidden")
  );
}

function isNotFoundLike(text) {
  const value = String(text || "").toLowerCase();
  return (
    value.includes("nosuchkey") ||
    value.includes("not_found") ||
    value.includes("not found") ||
    value.includes("object not found")
  );
}

function classifyStorageResponse(status, bodyText) {
  if (status === 200 || status === 206) return "ok";
  if (status === 416) return "range";
  if (status === 401 || status === 403) return "auth";
  if (status === 400) {
    if (isAuthLike(bodyText)) return "auth";
    if (isNotFoundLike(bodyText)) return "not_found";
    return "upstream";
  }
  if (status === 404) {
    if (isAuthLike(bodyText)) return "auth";
    if (isNotFoundLike(bodyText) || String(bodyText || "").trim() === "") return "not_found";
    return "upstream";
  }
  return "upstream";
}

export async function signMediaUpload(env, key) {
  const source = env && typeof env === "object" ? env : {};
  const serviceKey = String(
    source.SUPABASE_MEDIA_SERVICE_KEY ||
      (typeof globalThis !== "undefined" ? globalThis.SUPABASE_MEDIA_SERVICE_KEY : "") ||
      ""
  ).trim();
  const baseUrl = String(
    source.SUPABASE_URL ||
      (typeof globalThis !== "undefined" ? globalThis.SUPABASE_URL : "") ||
      ""
  ).trim().replace(/\/$/, "");

  if (!serviceKey || !baseUrl) {
    return { ok: false, kind: "missing_binding", status: 500, uploadUrl: null };
  }

  const encodedKey = String(key || "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const endpoint = `${baseUrl}/storage/v1/object/upload/sign/${MEDIA_BUCKET}/${encodedKey}`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
        "x-upsert": "false",
      },
      body: JSON.stringify({ upsert: false }),
    });
    if (!response.ok) {
      let bodyText = "";
      try { bodyText = await response.text(); } catch { bodyText = ""; }
      const lower = bodyText.toLowerCase();
      if (response.status === 409 || lower.includes("exists") || lower.includes("duplicate")) {
        return { ok: false, kind: "conflict", status: 409, uploadUrl: null };
      }
      return { ok: false, kind: "upstream", status: 502, uploadUrl: null };
    }
    const data = await response.json().catch(() => null);
    const token = data && typeof data.token === "string" ? data.token.trim() : "";
    if (!token) return { ok: false, kind: "upstream", status: 502, uploadUrl: null };
    const signed = data.url && typeof data.url === "string" ? data.url.trim() : "";
    let uploadPath = signed && signed.includes("/upload/sign/") ? signed : `/storage/v1/object/upload/sign/${MEDIA_BUCKET}/${encodedKey}`;
    // Supabase returns a path relative to the Storage base; make sure the
    // /storage/v1 prefix is present when the project URL is used as base.
    if (uploadPath.startsWith("/") && !uploadPath.startsWith("/storage/v1")) {
      uploadPath = "/storage/v1" + uploadPath;
    }
    // Supabase may already embed the token in the signed URL. Avoid appending
    // a duplicate token in that case.
    const hasToken = /[?&]token=/.test(uploadPath);
    if (hasToken) {
      return {
        ok: true,
        kind: "ok",
        status: 200,
        uploadUrl: `${baseUrl}${uploadPath.startsWith("/") ? "" : "/"}${uploadPath}`,
      };
    }
    const sep = uploadPath.includes("?") ? "&" : "?";
    return {
      ok: true,
      kind: "ok",
      status: 200,
      uploadUrl: `${baseUrl}${uploadPath.startsWith("/") ? "" : "/"}${uploadPath}${sep}token=${encodeURIComponent(token)}`,
    };
  } catch {
    return { ok: false, kind: "upstream", status: 502, uploadUrl: null };
  }
}

export async function headMediaObject(env, key) {
  const source = env && typeof env === "object" ? env : {};
  const serviceKey = String(
    source.SUPABASE_MEDIA_SERVICE_KEY ||
      (typeof globalThis !== "undefined" ? globalThis.SUPABASE_MEDIA_SERVICE_KEY : "") ||
      ""
  ).trim();
  const baseUrl = String(
    source.SUPABASE_URL ||
      (typeof globalThis !== "undefined" ? globalThis.SUPABASE_URL : "") ||
      ""
  ).trim().replace(/\/$/, "");

  if (!serviceKey || !baseUrl) {
    return { ok: false, kind: "missing_binding", status: 500, headers: null };
  }

  const encodedKey = String(key || "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const endpoint = `${baseUrl}/storage/v1/object/${MEDIA_BUCKET}/${encodedKey}`;

  try {
    const response = await fetch(endpoint, {
      method: "HEAD",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    });
    if (response.status === 200) {
      return { ok: true, kind: "ok", status: 200, headers: response.headers };
    }
    if (response.status === 400 || response.status === 404) {
      return { ok: false, kind: "not_found", status: response.status, headers: null };
    }
    return { ok: false, kind: "upstream", status: 502, headers: null };
  } catch {
    return { ok: false, kind: "upstream", status: 502, headers: null };
  }
}

export async function readMediaObject(env, key, rangeHeader) {
  const source = env && typeof env === "object" ? env : {};
  const serviceKey = String(
    source.SUPABASE_MEDIA_SERVICE_KEY ||
      (typeof globalThis !== "undefined" ? globalThis.SUPABASE_MEDIA_SERVICE_KEY : "") ||
      ""
  ).trim();
  const baseUrl = String(
    source.SUPABASE_URL ||
      (typeof globalThis !== "undefined" ? globalThis.SUPABASE_URL : "") ||
      ""
  ).trim().replace(/\/$/, "");

  if (!serviceKey || !baseUrl) {
    return { ok: false, kind: "missing_binding", status: 500, response: null };
  }

  const encodedKey = String(key || "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const endpoint = `${baseUrl}/storage/v1/object/${MEDIA_BUCKET}/${encodedKey}`;

  const headers = {
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
  };
  if (rangeHeader) headers.Range = String(rangeHeader);

  try {
    const response = await fetch(endpoint, { headers });
    if (response.status === 200 || response.status === 206) {
      return { ok: true, kind: "ok", status: response.status, response };
    }
    if (response.status === 416) {
      return { ok: false, kind: "range", status: 416, response };
    }
    let bodyText = "";
    try {
      bodyText = await response.text();
    } catch {
      bodyText = "";
    }
    const kind = classifyStorageResponse(response.status, bodyText);
    return { ok: false, kind, status: response.status, response };
  } catch {
    return { ok: false, kind: "upstream", status: 502, response: null };
  }
}
