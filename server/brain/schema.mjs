import { z } from "zod";

export const planInputSchema = z.object({
  brief: z.string().min(1).max(4000),
  language: z.enum(["ar", "fr", "en"]).default("ar"),
  aspect: z.enum(["portrait", "square", "landscape"]).default("portrait"),
  duration: z.coerce.number().min(5).max(30).default(10),
  style: z.enum(["minimal", "cinematic", "playful", "luxury", "editorial"]).default("cinematic"),
  colors: z.object({ primary: z.string().optional(), secondary: z.string().optional(), accent: z.string().optional(), bg: z.string().optional() }).optional(),
  music: z.coerce.boolean().default(true),
  voice: z.coerce.boolean().default(false),
  subtitles: z.coerce.boolean().default(false),
  cta: z.string().max(80).optional(),
  fps: z.coerce.number().min(24).max(60).default(30),
  attachments: z.array(z.object({ fileName: z.string(), type: z.string(), size: z.number(), localPath: z.string().optional() })).optional(),
  loudnessTarget: z.coerce.number().default(-14),
  referenceUrl: z.string().url().optional(),
  uploadedImage: z.boolean().optional(),
});

export const createJobSchema = z.object({
  brief: z.string().min(1).max(4000),
  language: z.enum(["ar", "fr", "en"]).default("ar"),
  aspect: z.enum(["portrait", "square", "landscape"]).default("portrait"),
  duration: z.coerce.number().min(5).max(30).default(10),
  style: z.enum(["minimal", "cinematic", "playful", "luxury", "editorial"]).default("cinematic"),
  colors: z.object({ primary: z.string().optional(), secondary: z.string().optional(), accent: z.string().optional(), bg: z.string().optional() }).optional(),
  music: z.coerce.boolean().default(true),
  voice: z.coerce.boolean().default(false),
  subtitles: z.coerce.boolean().default(false),
  cta: z.string().max(80).optional(),
  fps: z.coerce.number().min(24).max(60).default(30),
  attachments: z.array(z.object({ fileName: z.string(), type: z.string(), size: z.number(), localPath: z.string().optional() })).optional(),
  loudnessTarget: z.coerce.number().default(-14),
  referenceUrl: z.string().url().optional(),
  uploadedImage: z.boolean().optional(),
});

// Warm brand palette only — cold colours (blue/cyan/purple) are never used.
const BRAND_COLORS = {
  primary: "#FF6B2C",
  secondary: "#E8B45A",
  accent: "#C24A2A",
  bg: "#0B0908",
};

export function normalizeOptions(raw) {
  const data = planInputSchema.parse(raw || {});
  // Ignore any client-supplied colours and always use the warm brand palette.
  const colors = { ...BRAND_COLORS };
  const aspectMap = { portrait: { width: 1080, height: 1920 }, square: { width: 1080, height: 1080 }, landscape: { width: 1920, height: 1080 } };
  const { width, height } = aspectMap[data.aspect];
  return {
    brief: data.brief,
    language: data.language,
    aspect: data.aspect,
    width,
    height,
    duration: data.duration,
    style: data.style,
    colors,
    music: data.music,
    voice: data.voice,
    subtitles: data.subtitles,
    cta: data.cta || "",
    fps: data.fps,
    attachments: data.attachments || [],
    loudnessTarget: data.loudnessTarget,
    referenceUrl: data.referenceUrl,
    uploadedImage: data.uploadedImage,
  };
}
