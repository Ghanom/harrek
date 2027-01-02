import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import crypto from "node:crypto";

const ROOT = process.cwd();
const WORKER_PATH = path.join(ROOT, "deploy", "cloudflare-worker.js");

function makeKV() {
  const store = new Map();
  return {
    async get(key, type) {
      const v = store.get(key);
      if (v === undefined) return null;
      if (type === "json") {
        try { return JSON.parse(v); } catch { return null; }
      }
      return v;
    },
    async put(key, value) {
      store.set(key, typeof value === "string" ? value : JSON.stringify(value));
    },
    async delete(key) { store.delete(key); },
    async list(opts = {}) {
      const prefix = opts.prefix || "";
      const keys = [];
      for (const k of store.keys()) if (k.startsWith(prefix)) keys.push({ name: k });
      return { keys };
    },
  };
}

async function loadWorker() {
  const url = pathToFileURL(WORKER_PATH).href + `?t=${Date.now()}`;
  const mod = await import(url);
  return mod.default;
}

function makeEnv(overrides = {}) {
  return {
    JOBS: makeKV(),
    GITHUB_TOKEN: "test-token",
    GITHUB_OWNER: "Ghanom",
    GITHUB_REPO: "harrek",
    WORKFLOW_FILE: "render.yml",
    CALLBACK_SECRET: "topsecret",
    ALLOWED_ORIGINS: "https://kasso.eu.cc,http://localhost:3000",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_MEDIA_SERVICE_KEY: "service-secret-key",
    ...overrides,
  };
}

async function call(worker, request, env) {
  return worker.fetch(request, env, { waitUntil() {} });
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function seedJob(env, id, job) {
  return env.JOBS.put(`job:${id}`, JSON.stringify(job));
}

function saasFetchMock({ userId = "user-1", tenantId = "tenant-a" } = {}) {
  return async (url) => {
    const u = String(url);
    if (u.includes("/auth/v1/user")) return new Response(JSON.stringify({ id: userId }), { status: 200 });
    if (u.includes("/rest/v1/memberships")) {
      return new Response(JSON.stringify([{ id: "m1", tenant_id: tenantId, role: "owner" }]), { status: 200 });
    }
    if (u.includes("/storage/v1/object/")) {
      return new Response("media-bytes", {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": "11",
          "Accept-Ranges": "bytes",
        },
      });
    }
    return new Response("not found", { status: 404 });
  };
}

test("media-private: legacy github job redirects when done", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-gh1";
  const token = "owner-gh";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "github" });
  const req = new Request(`https://example.com/media/${id}/final.mp4`, {
    method: "GET", headers: { "X-Harrek-Owner": token },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 302);
  assert.ok(String(res.headers.get("location") || "").includes("final.mp4"));
});

test("media-private: failed queued and running jobs return 404 on both backends", async () => {
  const worker = await loadWorker();
  for (const backend of ["github", "supabase"]) {
    for (const status of ["queued", "running", "failed"]) {
      const env = makeEnv();
      const id = `20250101-000000-${backend}-${status}`;
      const token = "owner-state";
      await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status, mediaBackend: backend });
      const req = new Request(`https://example.com/media/${id}/final.mp4`, {
        method: "GET", headers: { "X-Harrek-Owner": token },
      });
      const res = await call(worker, req, env);
      assert.equal(res.status, 404, `${backend}/${status}`);
    }
  }
});

test("media-private: backend selection defaults and validates MEDIA_BACKEND", async () => {
  for (const [envValue, expected] of [["supabase", "supabase"], [undefined, "github"], ["weird", "github"]]) {
    const worker = await loadWorker();
    const env = makeEnv(envValue === undefined ? {} : { MEDIA_BACKEND: envValue });
    const origFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes("/actions/workflows/")) return new Response(null, { status: 204 });
      return new Response("not found", { status: 404 });
    };
    try {
      const req = new Request("https://example.com/api/jobs", {
        method: "POST",
        headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json" },
        body: JSON.stringify({ brief: "media backend selection test", duration: 4 }),
      });
      const res = await call(worker, req, env);
      assert.equal(res.status, 201);
      const body = await res.json();
      const id = body.id;
      const raw = await env.JOBS.get(`job:${id}`);
      const job = JSON.parse(raw);
      assert.equal(job.mediaBackend, expected, `env=${envValue}`);
    } finally {
      global.fetch = origFetch;
    }
  }
});

test("media-private: tenant A can read supabase media, tenant B cannot", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-saas1";
  await seedJob(env, id, {
    id,
    tenantId: "tenant-a",
    createdBy: "user-1",
    ownerHash: await sha256Hex("sb:user-1"),
    status: "done",
    mediaBackend: "supabase",
  });

  const origFetch = global.fetch;
  global.fetch = saasFetchMock({ userId: "user-1", tenantId: "tenant-a" });
  try {
    const okReq = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { Authorization: "Bearer valid-token" },
    });
    const okRes = await call(worker, okReq, env);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get("location"), null);
    assert.equal(await okRes.text(), "media-bytes");

    const wrongTenantReq = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET",
      headers: { Authorization: "Bearer valid-token", "X-Tenant-Id": "tenant-b" },
    });
    const wrongTenantRes = await call(worker, wrongTenantReq, env);
    assert.equal(wrongTenantRes.status, 404);

    const noAuthReq = new Request(`https://example.com/media/${id}/final.mp4`, { method: "GET" });
    const noAuthRes = await call(worker, noAuthReq, env);
    assert.equal(noAuthRes.status, 404);

    const tenantBJobId = "20250101-000000-saas2";
    await seedJob(env, tenantBJobId, {
      id: tenantBJobId,
      tenantId: "tenant-b",
      createdBy: "other",
      ownerHash: await sha256Hex("sb:other"),
      status: "done",
      mediaBackend: "supabase",
    });
    const tenantBReq = new Request(`https://example.com/media/${tenantBJobId}/final.mp4`, {
      method: "GET", headers: { Authorization: "Bearer valid-token" },
    });
    const tenantBRes = await call(worker, tenantBReq, env);
    assert.equal(tenantBRes.status, 404);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: disallowed files and traversal return 404", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-files";
  const token = "owner-files";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = saasFetchMock();
  try {
    const cases = [
      `https://example.com/media/${id}/evil.exe`,
      `https://example.com/media/a%2Fb/final.mp4`,
      `https://example.com/media/${id}/../secret.txt`,
    ];
    for (const u of cases) {
      const req = new Request(u, { method: "GET", headers: { "X-Harrek-Owner": token } });
      const res = await call(worker, req, env);
      assert.equal(res.status, 404, u);
    }
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: callback cannot change mediaBackend", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-callback";
  await seedJob(env, id, { id, ownerHash: await sha256Hex("owner-cb"), status: "running", mediaBackend: "supabase" });
  const req = new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "failed", job: { mediaBackend: "github", status: "failed" } }),
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 200);
  const raw = await env.JOBS.get(`job:${id}`);
  const job = JSON.parse(raw);
  assert.equal(job.mediaBackend, "supabase");
});

test("media-private: missing service binding fails closed", async () => {
  const worker = await loadWorker();
  const env = makeEnv({ SUPABASE_MEDIA_SERVICE_KEY: undefined });
  const id = "20250101-000000-missing";
  const token = "owner-missing";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const req = new Request(`https://example.com/media/${id}/final.mp4`, {
    method: "GET", headers: { "X-Harrek-Owner": token },
  });
  const res = await call(worker, req, env);
  assert.equal(res.status, 500);
  assert.equal(res.headers.get("location"), null);
  const text = await res.text();
  assert.ok(!text.includes("service-secret-key"));
});

test("media-private: storage error does not fall back to github", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-storageerr";
  const token = "owner-storageerr";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/")) return new Response("boom", { status: 500 });
    return new Response("not found", { status: 404 });
  };
  try {
    const req = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    });
    const res = await call(worker, req, env);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get("location"), null);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: no service key leakage in response", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-leak";
  const token = "owner-leak";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/")) {
      return new Response("media-bytes", {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": "11" },
      });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const req = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    });
    const res = await call(worker, req, env);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes("service-secret-key"));
    for (const [k, v] of res.headers.entries()) {
      assert.ok(!String(v).includes("service-secret-key"), `header leak: ${k}`);
    }
    assert.equal(res.headers.get("location"), null);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: range passthrough returns 206 and 416", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-range";
  const token = "owner-range";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });

  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    const range = init?.headers?.Range || init?.headers?.range;
    if (String(url).includes("/storage/v1/object/")) {
      if (range === "bytes=0-9") {
        return new Response("0123456789", {
          status: 206,
          headers: {
            "Content-Type": "video/mp4",
            "Content-Length": "10",
            "Content-Range": "bytes 0-9/100",
            "Accept-Ranges": "bytes",
          },
        });
      }
      if (range === "bytes=1000-2000") {
        return new Response("", {
          status: 416,
          headers: { "Content-Range": "bytes */100" },
        });
      }
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const okReq = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token, Range: "bytes=0-9" },
    });
    const okRes = await call(worker, okReq, env);
    assert.equal(okRes.status, 206);
    assert.equal(okRes.headers.get("content-range"), "bytes 0-9/100");
    assert.equal(okRes.headers.get("content-length"), "10");
    assert.equal(okRes.headers.get("accept-ranges"), "bytes");
    assert.equal(okRes.headers.get("cache-control"), "private, no-store");
    assert.equal(okRes.headers.get("x-content-type-options"), "nosniff");
    assert.ok(String(okRes.headers.get("content-disposition") || "").includes("inline"));

    const badReq = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token, Range: "bytes=1000-2000" },
    });
    const badRes = await call(worker, badReq, env);
    assert.equal(badRes.status, 416);

    const multiReq = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token, Range: "bytes=0-1,2-3" },
    });
    const multiRes = await call(worker, multiReq, env);
    assert.equal(multiRes.status, 416);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: headers include required privacy headers", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-headers";
  const token = "owner-headers";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/")) {
      return new Response("media-bytes", {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": "11" },
      });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const req = new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    });
    const res = await call(worker, req, env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("vary"), "Origin");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("content-type"), "video/mp4");
  } finally {
    global.fetch = origFetch;
  }
});

// ---------- Phase 3.20.33 error normalization and range contract ----------

function supabaseError(status, body) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("media-private: Supabase 400 NoSuchKey maps to 404", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-nosuchkey";
  const token = "owner-nosuchkey";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/")) {
      return supabaseError(400, JSON.stringify({ statusCode: "404", error: "not_found", message: "Object not found", code: "NoSuchKey" }));
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    }), env);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("location"), null);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: generic 400 maps to 502, not 404", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-badrequest";
  const token = "owner-badrequest";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/")) {
      return supabaseError(400, JSON.stringify({ error: "InvalidRequest", message: "bad request" }));
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    }), env);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: 400 NoSuchBucket maps to 502, not 404", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-nosuchbucket";
  const token = "owner-nosuchbucket";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/")) {
      return supabaseError(400, JSON.stringify({ error: "Bucket not found", code: "NoSuchBucket" }));
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    }), env);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: 401 and 403 map to 502, not 404", async () => {
  for (const status of [401, 403]) {
    const worker = await loadWorker();
    const env = makeEnv();
    const id = `20250101-000000-auth${status}`;
    const token = "owner-auth";
    await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
    const origFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes("/storage/v1/object/")) {
        return supabaseError(status, JSON.stringify({ error: "unauthorized" }));
      }
      return new Response("not found", { status: 404 });
    };
    try {
      const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
        method: "GET", headers: { "X-Harrek-Owner": token },
      }), env);
      assert.equal(res.status, 502, `status ${status}`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    } finally {
      global.fetch = origFetch;
    }
  }
});

test("media-private: 404 with not_found maps to 404, auth-like maps to 502", async () => {
  const cases = [
    [{ statusCode: "404", error: "not_found", code: "NoSuchKey" }, 404],
    [{ error: "InvalidSignature" }, 502],
  ];
  for (const [body, expected] of cases) {
    const worker = await loadWorker();
    const env = makeEnv();
    const id = "20250101-000000-404case";
    const token = "owner-404";
    await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
    const origFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes("/storage/v1/object/")) return supabaseError(404, JSON.stringify(body));
      return new Response("not found", { status: 404 });
    };
    try {
      const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
        method: "GET", headers: { "X-Harrek-Owner": token },
      }), env);
      assert.equal(res.status, expected, JSON.stringify(body));
    } finally {
      global.fetch = origFetch;
    }
  }
});

test("media-private: 5xx and malformed bodies map to 502", async () => {
  const cases = [
    [500, JSON.stringify({ error: "internal" })],
    [502, JSON.stringify({ error: "bad gateway" })],
    [503, JSON.stringify({ error: "unavailable" })],
    [400, "<html>bad</html>"],
    [500, "<html>boom</html>"],
  ];
  for (const [status, body] of cases) {
    const worker = await loadWorker();
    const env = makeEnv();
    const id = "20250101-000000-5xx";
    const token = "owner-5xx";
    await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
    const origFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes("/storage/v1/object/")) return supabaseError(status, body);
      return new Response("not found", { status: 404 });
    };
    try {
      const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
        method: "GET", headers: { "X-Harrek-Owner": token },
      }), env);
      assert.equal(res.status, 502, `${status} ${body}`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
      const text = await res.text();
      assert.ok(!text.includes("internal"));
      assert.ok(!text.includes("boom"));
    } finally {
      global.fetch = origFetch;
    }
  }
});

test("media-private: malformed and multi ranges return 416 without calling storage", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-badrange";
  const token = "owner-badrange";
  await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
  const badRanges = ["bytes=abc", "bytes=-", "items=0-5", "bytes=0-9,20-29"];
  const origFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response("should not be called", { status: 500 });
  };
  try {
    for (const range of badRanges) {
      calls = 0;
      const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
        method: "GET", headers: { "X-Harrek-Owner": token, Range: range },
      }), env);
      assert.equal(res.status, 416, range);
      assert.equal(calls, 0, `fetch called for ${range}`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
      assert.equal(res.headers.get("accept-ranges"), "bytes");
    }
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: reversed and unsatisfiable valid ranges are forwarded and 416 passed through", async () => {
  for (const range of ["bytes=99999999-", "bytes=5000-4000"]) {
    const worker = await loadWorker();
    const env = makeEnv();
    const id = "20250101-000000-416";
    const token = "owner-416";
    await seedJob(env, id, { id, ownerHash: await sha256Hex(token), status: "done", mediaBackend: "supabase" });
    const origFetch = global.fetch;
    let seen = null;
    global.fetch = async (url, init) => {
      if (String(url).includes("/storage/v1/object/")) {
        seen = init?.headers?.Range;
        return new Response("", { status: 416, headers: { "Content-Range": "bytes */11076" } });
      }
      return new Response("not found", { status: 404 });
    };
    try {
      const res = await call(worker, new Request(`https://example.com/media/${id}/final.mp4`, {
        method: "GET", headers: { "X-Harrek-Owner": token, Range: range },
      }), env);
      assert.equal(res.status, 416, range);
      assert.equal(res.headers.get("content-range"), "bytes */11076");
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    } finally {
      global.fetch = origFetch;
    }
  }
});

// ---------- Phase 3.20.34 secure runner upload foundation ----------

const REQUIRED_UPLOAD_FILES = ["final.mp4", "poster.jpg", "contact-sheet.jpg", "subtitles.srt", "motion.md", "storyboard.json", "checks.json"];

function makeUploadManifest(jobId, files) {
  return {
    jobId,
    mediaBackend: "supabase",
    files: files.map((f) => ({ name: f.name, size: f.size, mime: f.mime })),
    completedAt: new Date().toISOString(),
  };
}

test("media-private: authorize rejects missing or wrong runner secret", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-authz-secret";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  for (const secret of ["", "wrong"]) {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": secret },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(res.status, 401);
  }
});

test("media-private: authorize rejects unknown, github, and non-running jobs", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const cases = [
    ["20250101-000000-authz-unknown", null, 404],
    ["20250101-000000-authz-github", { status: "running", mediaBackend: "github" }, 409],
    ["20250101-000000-authz-queued", { status: "queued", mediaBackend: "supabase" }, 409],
    ["20250101-000000-authz-done", { status: "done", mediaBackend: "supabase" }, 409],
  ];
  for (const [id, job, expected] of cases) {
    if (job) await seedJob(env, id, { id, ownerHash: await sha256Hex("owner-authz"), status: job.status, mediaBackend: job.mediaBackend });
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(res.status, expected, id);
  }
});

test("media-private: authorize validates filenames and returns signed URLs without secrets", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-authz-files";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });

  const badBodies = [
    { files: ["evil.exe"] },
    { files: ["final.mp4", "final.mp4"] },
    { files: ["../secret.txt"] },
    { files: ["/tmp/final.mp4"] },
  ];
  for (const body of badBodies) {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify(body),
    }), env);
    assert.equal(res.status, 400, JSON.stringify(body));
  }

  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/tenants/tenant-a/jobs/" + id + "/outputs/final.mp4", token: "signed-token" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.files.length, 1);
    assert.ok(String(body.files[0].uploadUrl).includes("token=signed-token"));
    assert.ok(!JSON.stringify(body).includes("service-secret-key"));
    assert.ok(!JSON.stringify(body).includes("serviceKey"));
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: authorize fails closed when signing fails", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-authz-fail";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async () => new Response("boom", { status: 500 });
  try {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(res.status, 502);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: consumed authorization cannot be reused", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-authz-consumed";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });

  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "t1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).includes("/storage/v1/object/")) {
      return new Response("", { status: 200, headers: { "Content-Length": "4", "Content-Type": "video/mp4" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const authRes = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(authRes.status, 200);

    const files = REQUIRED_UPLOAD_FILES.map((name) => ({ name, size: name === "final.mp4" ? 4 : 1, mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain" }));
    // Only final.mp4 is authorized in this test; full validation will fail, but auth becomes consumed only on full success.
    // Mark consumed manually to test reuse rejection.
    const raw = await env.JOBS.get(`uploadauth:${id}`);
    const records = JSON.parse(raw);
    records["final.mp4"].state = "consumed";
    await env.JOBS.put(`uploadauth:${id}`, JSON.stringify(records));

    const second = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(second.status, 409);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: supabase callback done without manifest keeps job running", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-cb-nomanifest";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(res.status, 422);
  const raw = await env.JOBS.get(`job:${id}`);
  const job = JSON.parse(raw);
  assert.equal(job.status, "running");
});

test("media-private: supabase callback done with full verified manifest marks done", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-cb-full";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });

  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "t" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).includes("/storage/v1/object/")) {
      return new Response("", { status: 200, headers: { "Content-Length": "1", "Content-Type": "video/mp4" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    // issue authorization for all required files
    const authRes = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: REQUIRED_UPLOAD_FILES }),
    }), env);
    assert.equal(authRes.status, 200);

    const files = REQUIRED_UPLOAD_FILES.map((name) => ({
      name,
      size: 1,
      mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain",
    }));
    // storage HEAD returns size 1 for all files
    global.fetch = async (url) => {
      if (String(url).includes("/storage/v1/object/")) {
        return new Response("", { status: 200, headers: { "Content-Length": "1", "Content-Type": "application/json" } });
      }
      return new Response("not found", { status: 404 });
    };
    // Need per-file Content-Type; mock based on URL path is complex, so instead return matching type by filename in path.
    global.fetch = async (url) => {
      const u = String(url);
      if (u.includes("/storage/v1/object/")) {
        const name = REQUIRED_UPLOAD_FILES.find((f) => u.includes(encodeURIComponent(f))) || "";
        const mime = name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain";
        return new Response("", { status: 200, headers: { "Content-Length": "1", "Content-Type": mime } });
      }
      return new Response("not found", { status: 404 });
    };

    const manifest = makeUploadManifest(id, files);
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest }),
    }), env);
    assert.equal(res.status, 200);
    const raw = await env.JOBS.get(`job:${id}`);
    const job = JSON.parse(raw);
    assert.equal(job.status, "done");
    assert.ok(job.mediaManifest);
    assert.equal(job.mediaManifest.files.length, REQUIRED_UPLOAD_FILES.length);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: supabase callback done with partial or bad manifest keeps job running", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-cb-partial";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });

  const cases = [
    { status: "done", manifest: { jobId: id, mediaBackend: "supabase", files: [] } },
    { status: "done", manifest: { jobId: id, mediaBackend: "github", files: [] } },
  ];
  for (const body of cases) {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify(body),
    }), env);
    assert.equal(res.status, 422);
  }
  const raw = await env.JOBS.get(`job:${id}`);
  const job = JSON.parse(raw);
  assert.equal(job.status, "running");
});

test("media-private: github callback done path remains unchanged", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-cb-github";
  await seedJob(env, id, { id, ownerHash: await sha256Hex("owner-gh"), status: "running", mediaBackend: "github" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(res.status, 200);
  const raw = await env.JOBS.get(`job:${id}`);
  const job = JSON.parse(raw);
  assert.equal(job.status, "done");
});

test("media-private: expired authorization fails validation", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-authz-expired";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const expired = { "final.mp4": { state: "issued", expiresAt: new Date(Date.now() - 1000).toISOString() } };
  await env.JOBS.put(`uploadauth:${id}`, JSON.stringify(expired));
  const files = [{ name: "final.mp4", size: 1, mime: "video/mp4" }];
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files } }),
  }), env);
  assert.equal(res.status, 422);
});

test("media-private: authorize returns 409 when storage reports object already exists", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-authz-conflict";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async () => new Response("already exists", { status: 409 });
  try {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    assert.equal(res.status, 409);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: manifest wrong mime, size, and storage mismatch are rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-manifest-bad";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });

  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "t" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: REQUIRED_UPLOAD_FILES }),
    }), env);

    // wrong mime in manifest
    const files = REQUIRED_UPLOAD_FILES.map((name) => ({ name, size: 1, mime: "application/octet-stream" }));
    const res1 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files } }),
    }), env);
    assert.equal(res1.status, 422);

    // missing required file
    const files2 = REQUIRED_UPLOAD_FILES.filter((f) => f !== "final.mp4").map((name) => ({ name, size: 1, mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain" }));
    const res2 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files: files2 } }),
    }), env);
    assert.equal(res2.status, 422);

    // storage Content-Length mismatch
    const goodFiles = REQUIRED_UPLOAD_FILES.map((name) => ({ name, size: 1, mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain" }));
    global.fetch = async (url) => {
      const u = String(url);
      if (u.includes("/storage/v1/object/")) {
        const name = REQUIRED_UPLOAD_FILES.find((f) => u.includes(encodeURIComponent(f))) || "";
        const mime = name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain";
        return new Response("", { status: 200, headers: { "Content-Length": "999", "Content-Type": mime } });
      }
      return new Response("not found", { status: 404 });
    };
    const res3 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files: goodFiles } }),
    }), env);
    assert.equal(res3.status, 422);
  } finally {
    global.fetch = origFetch;
  }
});

// ---------- Phase 3.20.35 legacy callback compatibility and hardening ----------

test("media-private: github queued -> done is accepted (legacy compatibility)", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-gh-queued-done";
  await seedJob(env, id, { id, ownerHash: await sha256Hex("owner-gh"), status: "queued", mediaBackend: "github" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(res.status, 200);
  const job = JSON.parse(await env.JOBS.get(`job:${id}`));
  assert.equal(job.status, "done");
});

test("media-private: github queued -> running -> done is accepted", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-gh-queued-running-done";
  await seedJob(env, id, { id, ownerHash: await sha256Hex("owner-gh"), status: "queued", mediaBackend: "github" });
  const r1 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "running" }),
  }), env);
  assert.equal(r1.status, 200);
  const r2 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(r2.status, 200);
  const job = JSON.parse(await env.JOBS.get(`job:${id}`));
  assert.equal(job.status, "done");
});

test("media-private: github running -> done is accepted", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-gh-running-done";
  await seedJob(env, id, { id, ownerHash: await sha256Hex("owner-gh"), status: "running", mediaBackend: "github" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(res.status, 200);
  const job = JSON.parse(await env.JOBS.get(`job:${id}`));
  assert.equal(job.status, "done");
});

test("media-private: supabase queued -> done without manifest is rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-sb-queued-done";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "queued", mediaBackend: "supabase" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(res.status, 422);
  const job = JSON.parse(await env.JOBS.get(`job:${id}`));
  assert.equal(job.status, "queued");
});

test("media-private: supabase running -> done without manifest is rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-sb-running-nomanifest";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done" }),
  }), env);
  assert.equal(res.status, 422);
  const job = JSON.parse(await env.JOBS.get(`job:${id}`));
  assert.equal(job.status, "running");
});

test("media-private: supabase running -> done with invalid manifest is rejected", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-sb-invalid-manifest";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
    body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files: [] } }),
  }), env);
  assert.equal(res.status, 422);
});

test("media-private: duplicate authorize request returns the same active authorization", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-dup-authz";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "dup-token" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const r1 = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    const b1 = await r1.json();
    const r2 = await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    const b2 = await r2.json();
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(b1.files[0].authId, b2.files[0].authId);
    assert.equal(b1.files[0].uploadUrl, b2.files[0].uploadUrl);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: authorization for one file cannot validate a different file", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-cross-file";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "t" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: ["final.mp4"] }),
    }), env);
    const files = [{ name: "poster.jpg", size: 1, mime: "image/jpeg" }];
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files } }),
    }), env);
    assert.equal(res.status, 422);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: partial manifest retry does not consume authorizations", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-partial-retry";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "t" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).includes("/storage/v1/object/")) {
      const name = REQUIRED_UPLOAD_FILES.find((f) => String(url).includes(encodeURIComponent(f))) || "";
      const mime = name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain";
      return new Response("", { status: 200, headers: { "Content-Length": "1", "Content-Type": mime } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: REQUIRED_UPLOAD_FILES }),
    }), env);

    const partialFiles = REQUIRED_UPLOAD_FILES.slice(0, 3).map((name) => ({
      name,
      size: 1,
      mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain",
    }));
    const r1 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files: partialFiles } }),
    }), env);
    assert.equal(r1.status, 422);

    const fullFiles = REQUIRED_UPLOAD_FILES.map((name) => ({
      name,
      size: 1,
      mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain",
    }));
    const r2 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest: { jobId: id, mediaBackend: "supabase", files: fullFiles } }),
    }), env);
    assert.equal(r2.status, 200);
    const job = JSON.parse(await env.JOBS.get(`job:${id}`));
    assert.equal(job.status, "done");
    assert.equal(job.mediaManifest.files.length, REQUIRED_UPLOAD_FILES.length);
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: repeated valid done callback is idempotent", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p31-repeated-done";
  await seedJob(env, id, { id, tenantId: "tenant-a", createdBy: "user-1", ownerHash: await sha256Hex("sb:user-1"), status: "running", mediaBackend: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/storage/v1/object/upload/sign/")) {
      return new Response(JSON.stringify({ url: "/storage/v1/object/upload/sign/harrek-media-staging/x", token: "t" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).includes("/storage/v1/object/")) {
      const name = REQUIRED_UPLOAD_FILES.find((f) => String(url).includes(encodeURIComponent(f))) || "";
      const mime = name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain";
      return new Response("", { status: 200, headers: { "Content-Length": "1", "Content-Type": mime } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    await call(worker, new Request(`https://example.com/api/jobs/${id}/media/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ files: REQUIRED_UPLOAD_FILES }),
    }), env);
    const files = REQUIRED_UPLOAD_FILES.map((name) => ({
      name,
      size: 1,
      mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".json") ? "application/json" : "text/plain",
    }));
    const manifest = { jobId: id, mediaBackend: "supabase", files };
    const r1 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest }),
    }), env);
    assert.equal(r1.status, 200);
    const r2 = await call(worker, new Request(`https://example.com/api/jobs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harrek-Secret": "topsecret" },
      body: JSON.stringify({ status: "done", manifest }),
    }), env);
    assert.equal(r2.status, 200);
    const job = JSON.parse(await env.JOBS.get(`job:${id}`));
    assert.equal(job.status, "done");
  } finally {
    global.fetch = origFetch;
  }
});

// ---------- Phase 3.20.37 B3/B4 regression tests ----------

test("media-private: handleGetJob does not auto-promote supabase job to done on GH success", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p37-promo-sb";
  const token = "owner-promo-sb";
  await seedJob(env, id, {
    id,
    ownerHash: await sha256Hex(token),
    status: "running",
    mediaBackend: "supabase",
    triggeredAt: new Date().toISOString(),
    wf: "render.yml",
  });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/actions/workflows/") && String(url).includes("/runs")) {
      return new Response(JSON.stringify({ workflow_runs: [{ id: 99, created_at: new Date().toISOString(), status: "completed", conclusion: "success", html_url: "http://example.com/run/99" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    }), env);
    assert.equal(res.status, 200);
    const job = (await res.json()).job;
    assert.notEqual(job.status, "done", "supabase job must not auto-promote to done");
    assert.equal(job.status, "running");
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: handleGetJob keeps github legacy auto-promotion to done on GH success", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const id = "20250101-000000-p37-promo-gh";
  const token = "owner-promo-gh";
  await seedJob(env, id, {
    id,
    ownerHash: await sha256Hex(token),
    status: "running",
    mediaBackend: "github",
    triggeredAt: new Date().toISOString(),
    wf: "render.yml",
  });
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("/actions/workflows/") && String(url).includes("/runs")) {
      return new Response(JSON.stringify({ workflow_runs: [{ id: 100, created_at: new Date().toISOString(), status: "completed", conclusion: "success", html_url: "http://example.com/run/100" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const res = await call(worker, new Request(`https://example.com/api/jobs/${id}`, {
      method: "GET", headers: { "X-Harrek-Owner": token },
    }), env);
    assert.equal(res.status, 200);
    const job = (await res.json()).job;
    assert.equal(job.status, "done");
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: dispatch payload includes mediaBackend", async () => {
  const worker = await loadWorker();
  const env = makeEnv({ MEDIA_BACKEND: "supabase" });
  let captured = null;
  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (String(url).includes("/actions/workflows/") && String(url).includes("/dispatches")) {
      captured = JSON.parse(init.body);
      return new Response(null, { status: 204 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const req = new Request("https://example.com/api/jobs", {
      method: "POST",
      headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json" },
      body: JSON.stringify({ brief: "dispatch mediaBackend test", duration: 4 }),
    });
    const res = await call(worker, req, env);
    assert.equal(res.status, 201);
    assert.ok(captured, "dispatch body captured");
    assert.equal(captured.inputs.mediaBackend, "supabase");
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: dispatch payload github backend when env github", async () => {
  const worker = await loadWorker();
  const env = makeEnv({ MEDIA_BACKEND: "github" });
  let captured = null;
  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (String(url).includes("/actions/workflows/") && String(url).includes("/dispatches")) {
      captured = JSON.parse(init.body);
      return new Response(null, { status: 204 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const req = new Request("https://example.com/api/jobs", {
      method: "POST",
      headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json" },
      body: JSON.stringify({ brief: "dispatch mediaBackend github test", duration: 4 }),
    });
    const res = await call(worker, req, env);
    assert.equal(res.status, 201);
    assert.equal(captured.inputs.mediaBackend, "github");
  } finally {
    global.fetch = origFetch;
  }
});

test("media-private: retry/idempotency preserves mediaBackend", async () => {
  const worker = await loadWorker();
  const env = makeEnv({ MEDIA_BACKEND: "supabase" });
  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (String(url).includes("/actions/workflows/") && String(url).includes("/dispatches")) {
      return new Response(null, { status: 204 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const idemKey = "retry-mb-key";
    const req1 = new Request("https://example.com/api/jobs", {
      method: "POST",
      headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json", "Idempotency-Key": idemKey },
      body: JSON.stringify({ brief: "retry preserve backend", duration: 4 }),
    });
    const res1 = await call(worker, req1, env);
    assert.equal(res1.status, 201);
    const id = (await res1.json()).id;
    const job1 = JSON.parse(await env.JOBS.get(`job:${id}`));
    assert.equal(job1.mediaBackend, "supabase");

    // second identical request should be idempotent and keep backend
    const req2 = new Request("https://example.com/api/jobs", {
      method: "POST",
      headers: { Origin: "https://kasso.eu.cc", "Content-Type": "application/json", "Idempotency-Key": idemKey },
      body: JSON.stringify({ brief: "retry preserve backend", duration: 4 }),
    });
    const res2 = await call(worker, req2, env);
    assert.ok(res2.status === 200 || res2.status === 201);
    const body2 = await res2.json();
    const job2 = JSON.parse(await env.JOBS.get(`job:${body2.id}`));
    assert.equal(job2.mediaBackend, "supabase");
  } finally {
    global.fetch = origFetch;
  }
});
