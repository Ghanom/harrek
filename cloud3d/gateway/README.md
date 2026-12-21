# Harrek Cloud3D — بوابة MCP على Cloudflare Worker (المرحلة 3)

Worker يقدّم URL ثابت لـMCP (Streamable HTTP) ويشغّل Pods على RunPod v2 لصورة `ghcr.io/ghanom/harrek-cloud3d:latest`.
**RUNPOD_MOCK=1** (الافتراضي في `wrangler.toml`) يشغّل كل شيء بلا RunPod وبلا فلوس: Pod وهمي، نتائج وهمية، نفس الواجهة بالضبط.

## الملفات

- `src/index.ts` — المسارات: `POST /mcp` (يتطلب `Authorization: Bearer $GATEWAY_TOKEN`، وإلا 401)، `GET /health` بلا توكن، وcron كل 5 دقائق.
- `src/mcp.ts` — JSON-RPC تاع MCP: `initialize`، `tools/list`، `tools/call`، `ping` + تعريف الأدوات الثمانية.
- `src/gateway.ts` — منطق الأدوات، تتبّع KV (`pod:<id>`، `job:<id>`، `active_pod`)، بود واحد في نفس الوقت، والـwatchdog.
- `src/runpod.ts` — عميل RunPod REST v2 (`RealRunpodClient`) ومحاكيه (`MockRunpodClient`) بنفس الواجهة. التبديل بـ`RUNPOD_MOCK`.
- `src/pod-client.ts` — نداء أدوات MCP على البود عبر `https://<pod-id>-21849.proxy.runpod.net/mcp` بتوكن البود (وفي MOCK: ردود جاهزة).
- `src/blender-script.ts` — يحوّل الـprompt إلى سكريبت Blender (primitive + material + light + camera + animation + render) يُنفَّذ على البود عبر أداة `exec_python`.
- `test/e2e.mjs` — اختبار كامل عبر `wrangler dev` محلي (miniflare) في وضع MOCK.

## الأدوات

| الأداة | الوظيفة |
|---|---|
| `cloud_gpu_start {gpu, max_minutes, budget_cap}` | ينشئ Pod عبر `POST /v2/pods` (الصورة، منفذ `21849/http`، `MCP_TOKEN` عشوائي لكل Pod، `IDLE_STOP_MINUTES`، `stopAt`، `terminateOnExit:true`). GPU مسموح: A5000/A6000/3090/4090 فقط، `max_minutes ≤ 60`، ويرفض إن كان هناك Pod نشط أو تجاوز `budget_cap`/الرصيد. |
| `cloud_gpu_status {}` | حالة الـPod، السعر (من API أو تقديري)، الدقائق المنقضية/المتبقية، التكلفة التقديرية، الرصيد إن رجع من `/v2/billing/balance`. |
| `cloud_gpu_stop {mode, pod_id?}` | `stop` → `POST /v2/pods/{id}/action {"action":"stop"}`؛ `terminate` (الافتراضي) → `DELETE /v2/pods/{id}`. |
| `blender_job_run {prompt\|script, mode, resolution, seconds, samples, fps}` | يشغّل البود إن كان متوقفاً، يبني السكريبت، يناديه بـ`exec_python`، ويسجّل `job:<job_id>` في KV. |
| `blender_job_status {job_id}` | حالة المهمة والمعطيات. |
| `blender_job_result {job_id, mode?}` | يرجع الملفات وروابطها ثم يوقف/يطفي البود (افتراضياً `terminate`). |
| `blender_upload {name, url}` | ينزّل ملفاً من URL ويرفعه لجلسة البود `shared` بقطع 1 MiB (سقف 20 MB). |
| `blender_files {}` | قائمة ملفات جلسة `shared` + `blender_health` تاع البود. |

ملاحظة: بود المرحلة 2 يعرض MCP فقط (بلا HTTP لتحميل الملفات)، لذلك في الوضع الحقيقي يرجع `blender_job_result` لكل ملف `mcp_url` + `session_id` + `path` وتُنزَّل بأداة البود `download_file`. في MOCK يرجع روابط وهمية.

## الإيقاف التلقائي

- `blender_job_result` يوقف/يطفي البود بعد تسليم النتيجة.
- cron (`*/5 * * * *`) يطفي أي Pod تجاوز `expiresAt` (`max_minutes`) أو بلا مهمة شغّالة لمدة `IDLE_POD_MINUTES` (10 افتراضياً)، ويسجّل المهام الشغّالة فاشلة.

## المتغيّرات والأسرار

`wrangler.toml` `[vars]`: `RUNPOD_MOCK` (`1` وهمي / `0` حقيقي)، `CLOUD3D_IMAGE`، `RUNPOD_API_BASE`، `IDLE_POD_MINUTES`.

أسرار (`wrangler secret put`): `GATEWAY_TOKEN`، `RUNPOD_API_KEY`.

## محلياً

```bash
cd cloud3d/gateway
npm install
cp .dev.vars.example .dev.vars        # عدّل GATEWAY_TOKEN
npm run dev                           # http://127.0.0.1:8787  (/health و /mcp)
npm run typecheck
npm test                              # 46 فحص عبر wrangler dev محلي + MOCK
```

## النشر (مرحلة لاحقة)

```bash
wrangler kv namespace create CLOUD3D_STATE     # ضع الـid في wrangler.toml
wrangler secret put GATEWAY_TOKEN
wrangler secret put RUNPOD_API_KEY
wrangler deploy
```

ثم عيّن `RUNPOD_MOCK = "0"` في `wrangler.toml` (أو `wrangler secret put RUNPOD_MOCK` بالقيمة `0`) للانتقال للـRunPod الحقيقي.
