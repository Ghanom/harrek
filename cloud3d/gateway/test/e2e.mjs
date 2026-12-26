#!/usr/bin/env node
/**
 * End-to-end test of the Cloud3D gateway Worker with `wrangler dev` (local miniflare)
 * and RUNPOD_MOCK=1. No Cloudflare account, no RunPod key, no money.
 *
 *   node test/e2e.mjs
 */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8787;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "test-gateway-token";
const H = {
  Authorization: `Bearer ${TOKEN}`,
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  FAIL ${name}${extra ? ` -> ${extra}` : ""}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startWrangler(port, persistDir, extraVars = []) {
  const args = [
    "wrangler",
    "dev",
    "--port",
    String(port),
    "--test-scheduled",
    "--persist-to",
    persistDir,
    "--var",
    `GATEWAY_TOKEN:${TOKEN}`,
    "--var",
    "RUNPOD_MOCK:1",
    ...extraVars.flatMap((v) => ["--var", v]),
  ];
  const child = spawn("npx", args, {
    cwd: ROOT,
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d.toString()));
  child.stderr.on("data", (d) => (log += d.toString()));
  return { child, getLog: () => log };
}

async function stopChild(child) {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([new Promise((r) => child.once("exit", r)), sleep(5000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
  await sleep(300);
}

async function waitHealthy(base, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return await res.json();
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`wrangler dev did not become healthy at ${base}`);
}

let rpcId = 1;
async function rpc(base, method, params, token = TOKEN) {
  const headers = { ...H };
  if (token === null) delete headers.Authorization;
  else if (token !== TOKEN) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params: params ?? {} }),
  });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // leave null
  }
  return { status: res.status, body, text };
}

async function callTool(base, name, args = {}) {
  const { body } = await rpc(base, "tools/call", { name, arguments: args });
  const result = body?.result;
  const text = result?.content?.[0]?.text ?? "";
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return { isError: Boolean(result?.isError), data: parsed, raw: body };
}

async function main() {
  const persist1 = path.join(ROOT, ".wrangler", "state");
  const persist2 = path.join(ROOT, ".wrangler", "state-idle");
  rmSync(persist1, { recursive: true, force: true });
  rmSync(persist2, { recursive: true, force: true });
  const dev = startWrangler(PORT, persist1);
  try {
    console.log(`Starting wrangler dev on ${BASE} (RUNPOD_MOCK=1)...`);
    const health = await waitHealthy(BASE);
    console.log("\n[1] health + auth");
    check("GET /health 200 without token", health.status === "ok");
    check("health reports runpod_mock=true", health.runpod_mock === true);
    check("health reports gateway token configured", health.gateway_token_configured === true);

    const noToken = await rpc(BASE, "tools/list", {}, null);
    check("POST /mcp without token -> 401", noToken.status === 401, `got ${noToken.status}`);
    const badToken = await rpc(BASE, "tools/list", {}, "wrong-token");
    check("POST /mcp with wrong token -> 401", badToken.status === 401, `got ${badToken.status}`);

    console.log("\n[2] initialize + tools/list");
    const init = await rpc(BASE, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "e2e", version: "0" },
    });
    check("initialize returns serverInfo", init.body?.result?.serverInfo?.name === "harrek-mcp");
    const note = await fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: H,
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });
    check("notifications/initialized -> 202", note.status === 202, `got ${note.status}`);
    const list = await rpc(BASE, "tools/list", {});
    const names = (list.body?.result?.tools ?? []).map((t) => t.name);
    const cloud3dTools = ["cloud_gpu_start", "cloud_gpu_status", "cloud_gpu_stop", "blender_job_run", "blender_job_status", "blender_job_result", "blender_upload", "blender_files"];
    check("tools/list includes the 8 cloud3d gateway tools", cloud3dTools.every((t) => names.includes(t)), JSON.stringify(names.filter((n) => cloud3dTools.includes(n))));
    check("tools/list is non-empty", names.length > 0);

    console.log("\n[2b] bad payload (invalid JSON) -> 400 parse error");
    const badPayload = await fetch(`${BASE}/mcp`, { method: "POST", headers: H, body: "{not json" });
    const badPayloadBody = await badPayload.json().catch(() => null);
    check("invalid JSON body -> 400 parse error", badPayload.status === 400 && badPayloadBody?.error?.code === -32700, `got ${badPayload.status}`);

    console.log("\n[3] cloud_gpu_status in MOCK (no pod)");
    const st0 = await callTool(BASE, "cloud_gpu_status");
    check("status active=false", st0.data.active === false);
    check("status mock=true", st0.data.mock === true);
    check("status shows mock balance", st0.data.balance?.amount_usd === 42.18);

    console.log("\n[4] cloud_gpu_start validation");
    const badGpu = await callTool(BASE, "cloud_gpu_start", { gpu: "H100" });
    check("rejects GPU outside allow-list", badGpu.isError && badGpu.data.code === "gpu_not_allowed", JSON.stringify(badGpu.data));
    const badMinutes = await callTool(BASE, "cloud_gpu_start", { gpu: "4090", max_minutes: 90 });
    check("rejects max_minutes > 60", badMinutes.isError && badMinutes.data.code === "invalid_max_minutes");
    const badBudget = await callTool(BASE, "cloud_gpu_start", { gpu: "4090", max_minutes: 60, budget_cap: 0.01 });
    check("rejects budget_cap below estimate", badBudget.isError && badBudget.data.code === "budget_cap_exceeded", JSON.stringify(badBudget.data));

    console.log("\n[5] cloud_gpu_start + one-pod cap");
    const started = await callTool(BASE, "cloud_gpu_start", { gpu: "4090", max_minutes: 30, budget_cap: 1 });
    check("start returns pod_id", typeof started.data.pod_id === "string" && started.data.pod_id.startsWith("pod_mock_"), JSON.stringify(started.data));
    check("start mock=true, status RUNNING", started.data.mock === true && started.data.status === "RUNNING");
    check("start gpu resolved to RTX 4090", started.data.gpu === "NVIDIA GeForce RTX 4090");
    check("start has proxy/mcp url on port 21849", String(started.data.mcp_url).endsWith("-21849.proxy.runpod.net/mcp"));
    check("start gives stop_at + estimate", typeof started.data.stop_at === "string" && started.data.estimated_max_cost_usd > 0);
    const pod1 = started.data.pod_id;

    const second = await callTool(BASE, "cloud_gpu_start", { gpu: "3090" });
    check("second pod rejected while one is active", second.isError && second.data.code === "pod_already_active", JSON.stringify(second.data));

    const st1 = await callTool(BASE, "cloud_gpu_status");
    check("status active=true with pod id", st1.data.active === true && st1.data.pod?.pod_id === pod1);
    check("status has cost/elapsed/remaining", st1.data.pod?.cost_per_hr_usd > 0 && st1.data.pod?.remaining_minutes > 0);

    console.log("\n[6] blender_job_run validation + missing/expired job id (MOCK, no GITHUB_TOKEN needed)");
    const noPrompt = await callTool(BASE, "blender_job_run", { mode: "animation", resolution: "640x360" });
    check("job_run without prompt/script -> error", noPrompt.isError && /provide either prompt or script/i.test(noPrompt.data?.error || ""), JSON.stringify(noPrompt.data));
    const badModeRun = await callTool(BASE, "blender_job_run", { prompt: "x", mode: "video" });
    check("job_run invalid mode -> error", badModeRun.isError, JSON.stringify(badModeRun.data));
    const badRes = await callTool(BASE, "blender_job_run", { prompt: "x", resolution: "abc" });
    check("job_run invalid resolution -> error", badRes.isError, JSON.stringify(badRes.data));
    const badSec = await callTool(BASE, "blender_job_run", { prompt: "x", seconds: 100 });
    check("job_run invalid seconds -> error", badSec.isError, JSON.stringify(badSec.data));
    const badFps = await callTool(BASE, "blender_job_run", { prompt: "x", fps: 0 });
    check("job_run invalid fps -> error", badFps.isError, JSON.stringify(badFps.data));
    const missingStatus = await callTool(BASE, "blender_job_status", {});
    check("job_status without id -> error", missingStatus.isError, JSON.stringify(missingStatus.data));
    const missingResult = await callTool(BASE, "blender_job_result", {});
    check("job_result without id -> error", missingResult.isError, JSON.stringify(missingResult.data));
    const unknownStatus = await callTool(BASE, "blender_job_status", { job_id: "job_000000000000" });
    check("job_status unknown id -> job_not_found", unknownStatus.isError && /not found/i.test(unknownStatus.data?.error || ""), JSON.stringify(unknownStatus.data));
    const unknownResult = await callTool(BASE, "blender_job_result", { job_id: "job_000000000000" });
    check("job_result unknown id -> job_not_found", unknownResult.isError && /not found/i.test(unknownResult.data?.error || ""), JSON.stringify(unknownResult.data));

    const termPod1 = await callTool(BASE, "cloud_gpu_stop", { mode: "terminate" });
    check("terminate pod #1 after validation tests", termPod1.data.status === "TERMINATED", JSON.stringify(termPod1.data));

    console.log("\n[7] pod #2: upload, files, stop; pod #3: terminate");
    const none = await callTool(BASE, "blender_files");
    check("blender_files without pod -> error", none.isError && none.data.code === "no_active_pod");
    const started2 = await callTool(BASE, "cloud_gpu_start", { gpu: "A5000", max_minutes: 15 });
    check("start pod #2 (A5000)", started2.data.mock === true && started2.data.gpu === "NVIDIA RTX A5000");
    const upBadUrl = await callTool(BASE, "blender_upload", { name: "x.png", url: "not-a-url" });
    check("upload rejects invalid url", upBadUrl.isError && upBadUrl.data.code === "invalid_url", JSON.stringify(upBadUrl.data));
    const up = await callTool(BASE, "blender_upload", { name: "logo.png", url: "https://example.com/logo.png" });
    check("blender_upload mock ok", up.data.uploaded === true && up.data.path === "shared/logo.png", JSON.stringify(up.data));
    const upBad = await callTool(BASE, "blender_upload", { name: "../evil.png", url: "https://example.com/x.png" });
    check("upload rejects unsafe name", upBad.isError && upBad.data.code === "invalid_name");
    const files = await callTool(BASE, "blender_files");
    check("blender_files returns health + list", files.data.health?.blender?.version?.includes("mock") && Array.isArray(files.data.files), JSON.stringify(files.data));
    const stopped = await callTool(BASE, "cloud_gpu_stop", { mode: "stop" });
    check("cloud_gpu_stop mode=stop -> EXITED", stopped.data.mode === "stop" && stopped.data.status === "EXITED", JSON.stringify(stopped.data));

    const started3 = await callTool(BASE, "cloud_gpu_start", { gpu: "3090", max_minutes: 20 });
    check("start pod #3 after stop", started3.data.status === "RUNNING");
    const term = await callTool(BASE, "cloud_gpu_stop", { mode: "terminate" });
    check("cloud_gpu_stop mode=terminate -> TERMINATED", term.data.mode === "terminate" && term.data.status === "TERMINATED");
    const noneStop = await callTool(BASE, "cloud_gpu_stop", { mode: "stop" });
    check("stop with no active pod -> error", noneStop.isError && noneStop.data.code === "no_active_pod");
    const badMode = await callTool(BASE, "cloud_gpu_stop", { mode: "pause" });
    check("stop invalid mode -> error invalid_mode", badMode.isError && badMode.data.code === "invalid_mode", JSON.stringify(badMode.data));

    console.log("\n[8] cron watchdog: expired pod (max_minutes=0.02 => 1.2s)");
    const exp = await callTool(BASE, "cloud_gpu_start", { gpu: "4090", max_minutes: 0.02 });
    check("short pod started", exp.data.mock === true && typeof exp.data.pod_id === "string");
    await sleep(2500);
    const cronRes = await fetch(`${BASE}/__scheduled?cron=${encodeURIComponent("*/5 * * * *")}`);
    check("scheduled handler runs (200)", cronRes.status === 200, `got ${cronRes.status}`);
    await sleep(500);
    const st3 = await callTool(BASE, "cloud_gpu_status");
    check("expired pod terminated by cron", st3.data.active === false && st3.data.last_pod?.status === "TERMINATED", JSON.stringify(st3.data));

    console.log("\n[9] cloud_gpu_stop mode missing defaults to terminate");
    const p4 = await callTool(BASE, "cloud_gpu_start", { gpu: "A6000", max_minutes: 10 });
    check("start pod #4 (A6000)", p4.data.status === "RUNNING" && p4.data.gpu === "NVIDIA RTX A6000");
    const dflt = await callTool(BASE, "cloud_gpu_stop", {});
    check("default stop mode is terminate", dflt.data.mode === "terminate" && dflt.data.status === "TERMINATED");
  } finally {
    await stopChild(dev.child);
    if (failed > 0) {
      console.log("\n--- wrangler log (tail) ---");
      console.log(dev.getLog().split("\n").slice(-30).join("\n"));
    }
  }

  console.log("\n[10] cron watchdog: idle pod with no job (IDLE_POD_MINUTES=0.02 => 1.2s, second dev server on 8788)");
  const dev2 = startWrangler(8788, persist2, ["IDLE_POD_MINUTES:0.02"]);
  const base2 = "http://127.0.0.1:8788";
  try {
    await waitHealthy(base2);
    const p = await callTool(base2, "cloud_gpu_start", { gpu: "4090", max_minutes: 30 });
    check("idle-test pod started", p.data.mock === true);
    await sleep(2500);
    const cronRes = await fetch(`${base2}/__scheduled?cron=${encodeURIComponent("*/5 * * * *")}`);
    check("scheduled handler runs on second worker (200)", cronRes.status === 200);
    await sleep(500);
    const st = await callTool(base2, "cloud_gpu_status");
    check("idle pod (no job) terminated by cron", st.data.active === false && st.data.last_pod?.status === "TERMINATED", JSON.stringify(st.data));
  } finally {
    await stopChild(dev2.child);
    if (failed > 0) {
      console.log("\n--- wrangler log 2 (tail) ---");
      console.log(dev2.getLog().split("\n").slice(-20).join("\n"));
    }
  }

  console.log(`\n==== ${passed} passed, ${failed} failed ====`);
  if (failed > 0) {
    console.log("Failed: " + failures.join("; "));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("e2e crashed:", err);
  console.error(err);
  process.exit(1);
});
