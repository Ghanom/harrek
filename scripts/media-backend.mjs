// Resolve the media backend for a Harrek runner invocation.
// Accepted values: "github" (default legacy) and "supabase" (private media).
// Missing or invalid values fall back to the documented safe legacy behavior ("github").
export function resolveMediaBackend(raw) {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value === "supabase") return "supabase";
  if (value === "github" || value === "") return "github";
  // Invalid value: never treat as supabase; fall back to legacy github.
  console.warn(`[harrek-runner] invalid MEDIA_BACKEND "${raw}"; falling back to github`);
  return "github";
}