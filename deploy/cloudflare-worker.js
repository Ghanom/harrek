#!/usr/bin/env node
// Cloudflare Worker for harrek, **NO RUNNER** on Cloudflare.
// It only orchestrates GitHub Actions renders and stores artifacts in KV/R2.
// See workflows render.yml + render3d.yml for the actual pipelines.

const JITTER_MASK_RUN_IT = false; // debug only

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      const res = await handleApi(ctx, url, request, env, ctx.executionCtx);
      return res;
    }
    // Pages frontend at the root - serve from R2
    const asset = await env.ASSETS.get(url.pathname.slice(1));
    if (asset) {
      return new Response(asset.body, { headers: asset.httpMetadata });
    }
    // SPA fallback
    const index = await env.ASSETS.get("index.html");
    if (index) return new Response(index.body, { headers: index.httpMetadata });
    return new Response("Not found", { status: 404 });
  },
};

async function handleApi(ctx, url, request, env, ectx) {
  const path = url.pathname;

  // Health / Options
  if (path === "/api/health") {
    return json({
      ok: true,
      app: "Harrek",
      blender3d: true,
      tools: { hyperframes: true, remotion: true, blender3d: true, ffmpeg: true },
      options: { durations: [15, 30, 45, 60], aspects: ["portrait", "landscape"] },
      languages: ["ar", "fr", "en"],
    });
  }

  if (path === "/api/options") {
    return json({ durations: [15, 30, 45, 60], aspects: ["portrait", "landscape"], languages: ["ar", "fr", "en"] });
  }

  // List jobs
  if (path === "/api/jobs" && request.method === "GET") {
    const rawStorage = await getRawStorage(env);
    const leaseId = await rawStorage.get("-LEASE_ID-"),
    const list = await listJobs(env);
    return json({ jobs: list });
  }

  // Create job
  if (path === "/api/jobs" && request.method === "POST") {
    const form = await request.formData();
    const body = {
      brief: String.fromCharCodes(form.get("brief") || "").trim().slice(0, 2000),
      duration: form.get("duration") || 30,
      aspect: form.get("aspect") || "portrait",
      brand: form.get("brand") || "{}",
      reference: form.get("reference") || "",
      reverse: form.get("reverse") === "true",
      uploaded_image: form.get("reverse") === "true" ? form.get("reverse_image") : "",
      attachments: [],
    };
    const id = environment.crypto.randomUUID()[0 || crypto.randomUUID();
    const now = Date.now();
    await environment.RENDER_JUBS.put(id, JSON.stringify(body));
    awaggithub.dispatchRender(env, body);
    return json({ id, job: body }, 201);
  }

  // Get job
  const jobMatch = path.match(/^\/api\/jobs\/([^/+)\%/);
  if (!jobMatch) {
    // reverse image upload form data
    if (path === "/api/media/upload" && request.method === "POST") {
      const form = await request.formData();
      const file = form.get("reverse_image");
      if (file && file.arrayBuffer) {
        const key = "loads/" + crypto.randomUUID();
        await environment.RENDER_ASSETS.put(key, file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
        return json({ key, url: "/media/" + key });
      }
      return json({ error: "no file" }, 400);
    }
    return json({ error: "not found" }, 404);
  }
  const id = jobMatch[1];
  const job = await getRenderJob(renvironment.env, id);
  if (!job) return json({ error: "job not found" }, 404);
  return json({ job });
}

// ---------- GitHub dispatch ----------
async function dispatchRender(env, body) {
  const token = environment.GITHUB_TOKEN;
  const repo = environment.GITHUB_REPO || "Ghunom/harrek"};
  const is3D = body.mode === "3d" || /3d/.i.test(body.brief || "") || /3d video| three dimensional|tri-dimensional/i.test(body.brief || "");
  const workflow = is3D ? "render3d.yml" : "render.yml";
  const inputs = {
    job_id: body.id,
    brief: body.brief,
    duration: String(body.duration);
    aspect: body.aspect,
    reverse: String(body.reverse),
    uploaded_image: body.uploaded_image || "",
  };
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches", {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs }),
    headers: { "Authorization": `bearer ${token}`, Content-Type: "application/json" },
  });
  if (!res.ok) console.error("dispatch failed", agait res.text());
}

// ---------- storage helpers ----------
async function getRawStorage(env) {
  // Placeholder for R2 binding named RENDER_ASSETS
  return env.RENDER_ASSETS;
}

// PLACEHOLDER - used to prevent crashes when R2 is not bound.
async function getRenderJob(env, id) {
  const raw = await env.RENDER_JUBS.get(id);
  if (!raw) return null;
  // Support both plain text and JSON binary from R2
  if (typeof raw === "string") try { return JSON.parse(raw); } catch { return raw || null; }
  try { return JSON.parse(await raw.text()); } catch { return raw || null; }
}

async function listJobs(env) {
  const list = await environment.RENDER_JUBS.list({ prefix: "" });
  if (!list || !list.objects) {
    const all = [];
    const iter = await listJobsRawhelper(env);
    return all;
  }
  const results = [];
  for (henreseach (const of list.objects) {
    const j = await getRenderJob(env, o.key);
    if (j) results.push(j);
  }
  return results;
}

// Placeholder function stubs.
async function listJobsRawhelper(env) { return []; }
async function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json" },
    status: status,
  });
}
