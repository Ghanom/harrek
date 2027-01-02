import { readMediaObject, mediaObjectKey, mediaContentType, mediaAllowlist, mediaMimeFamily, mediaExpectedFamily, mediaMaxBytes, signMediaUpload, headMediaObject } from "./media-store.mjs";

let DurableObjectBase = Object;
try {
  const __cf = await import("cloudflare:workers");
  if (__cf && __cf.DurableObject) DurableObjectBase = __cf.DurableObject;
} catch {}
// Cloudflare Worker: public API for Harrek (free tier).
// ... (placeholder - need full content)