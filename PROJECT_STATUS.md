# Project Status

Last updated: 2026-12-26
Last audit: 2026-12-26, mode: MERGE
Last phase: Phase 2.1 controlled merge — sharp, worker-security, render-tests, cloud3d-verify merged into main (2026-12-26)
Auditor / implementer: Buffy (Freebuff coding agent)

## Summary

Harrek (UI brand: Kasso) is an agentic Motion Graphics studio. The local MVP pipeline (plan → voice → build → render → edit → check → self-correct) is implemented and has run end-to-end successfully (README §9). The public/Cloudflare path and the Cloud3D/Blender path are implemented but not verified end-to-end.

Phase 1 is done: multer is upgraded to the patched 1.4.x LTS release, npm vulnerabilities went from 9 (4 high) to 6 (1 high), the Gemini model ids were verified against the live models API (they are valid, no code change needed), `.env.example` documents the GEMINI_* variables, three smoke tests run with Node's test runner, and a CI workflow runs checks and tests on every push and pull request.

Estimated completion: 82%.

## Health

| Area | Status | Notes |
| --- | --- | --- |
| Architecture and source | partial | Large files (job.mjs 469 lines, image-motion.mjs 603), mixed brand rename |
| Missing features | partial | Cloudflare path, auto-editor, 45s portrait, silence trim, Cloud3D render unverified |
| Bugs | partial | Stale README brand/colors; invalid-model finding from the first audit was wrong (ids verified) |
| Dependencies and config | partial | Phase 2 (branch): sharp upgraded 0.33.5 -> 0.35.6 (libvips 8.18.8); npm audit now 5 vulns (5 moderate, 0 high); semver chain under Remotion; .env.example documents GEMINI_* |
| Database and API | pass | No DB; file-based store; REST endpoints present, health OK, upload tested |
| Security | partial | CORS wildcard in worker, SVG served statically, no security headers, no auth on public deploy |
| UI and UX | partial | Kasso UI present; README still says Harrek with old colors |
| Testing and deployment | partial | Smoke tests + real render tests (remotion/hyperframes/ffmpeg/e2e) added and wired into CI (separate `render` job) |

Finding counts after Phase 1: critical 0, high 1, medium 6, low 4. After Phase 2 (branch): high 0 (sharp gone), medium 6, low 4.

## Completed work

- [x] Web UI (studio, library, brand) — public/index.html, public/chat.js
- [x] REST API and job queue — server/index.mjs, server/store.mjs, server/pipeline/job.mjs
- [x] Brain (LLM + mock + schema validation + repair) — server/brain/*
- [x] TTS (edge-tts) + SRT/ASS subtitles — server/pipeline/tts.mjs, srt.mjs
- [x] HyperFrames render — server/pipeline/engine-hf.mjs
- [x] Remotion render — server/pipeline/remotion-render.mjs
- [x] FFmpeg edit (xfade, burn-in, audio mix, loudnorm) — server/pipeline/ffmpeg.mjs
- [x] Automated checks (15) — server/pipeline/checks.mjs
- [x] Self-correction (revise + repair) — server/brain/index.mjs
- [x] Contact sheet + poster — server/pipeline/ffmpeg.mjs
- [x] Music bed generation — server/pipeline/ffmpeg.mjs
- [x] Brand kit — brand/harrek.brandkit.json, server/pipeline/brandkit.mjs
- [x] Motion.md generation — server/pipeline/job.mjs
- [x] Reference video upload + contact sheet — server/index.mjs
- [x] Docker image — Dockerfile, docker-compose.yml
- [x] Cloudflare Worker API — deploy/cloudflare-worker.js
- [x] Cloud3D gateway (TypeScript) — cloud3d/gateway
- [x] Skills system (16 skills + check:skills) — lib/skills.mjs, scripts/check-skills.mjs
- [x] Locked 3D shape templates (cup/bottle/box) — cloud3d/shapes.mjs
- [x] project-audit skill — .agents/skills/project-audit (SKILL.md, TESTS.md, references/)
- [x] **Phase 1** multer upgraded 1.4.4 → 1.4.5-lts.2 (patched LTS, same API) — package.json, package-lock.json
- [x] **Phase 1** upload path verified after the upgrade (test posts a file and checks it is stored) — tests/smoke.test.mjs
- [x] **Phase 1** Gemini model ids verified against the Gemini models API: gemini-3.5-flash-lite and gemini-3.8-flash are both listed and support generateContent, so the defaults in server/env.mjs and cloud3d/planner.mjs are correct
- [x] **Phase 1** GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODEL documented in .env.example (no secrets)
- [x] **Phase 1** smoke tests: server startup, /api/health, mock job creation with an upload, plan stage builds a storyboard — tests/smoke.test.mjs
- [x] **Phase 1** CI workflow: npm ci, check:skills, node --check, npm test — .github/workflows/ci.yml
- [x] **Phase 1** `npm test` script added to package.json

## Remaining tasks

- [x] Upgrade sharp 0.33.5 → 0.35.6 (high) — MERGED into main (Phase 2.1): sharp ^0.35.6 (libvips 8.18.8); tests/image-sharp.test.mjs 10 pass; audit 5 moderate / 0 high. Merge commit 7fe27cb.
- [ ] Reduce the 5 moderate semver/Remotion advisories (moderate) — needs a Remotion 4.1+ upgrade; inspect changelog and run a render before adopting.
- [ ] Fix CORS wildcard in Cloudflare Worker (medium) — deploy/cloudflare-worker.js; allowlist known origins.
- [ ] Block SVG upload or serve it with content-disposition (medium) — server/index.mjs ALLOWED_EXT filter.
- [ ] Add security headers (low) — server/index.mjs.
- [ ] Complete brand rename Harrek → Kasso in README and brand kit (low).
- [ ] Verify Cloudflare path end-to-end (medium) — deploy/*; needs Cloudflare access.
- [ ] Verify auto-editor silence trim end-to-end (medium).
- [ ] Verify 45s portrait render (medium).
- [ ] Verify Cloud3D render with locked templates (medium) — needs Blender.
- [ ] Add silhouette guard to render_demo.py on main (medium) — cloud3d/demo/render_demo.py.
- [ ] Add /api auth for the public deploy (medium) — needs a decision on the auth method.
- [x] Add a render smoke test on a tiny storyboard (low) — Chromium + ffmpeg in CI; `tests/render/*.mjs` behind `npm run test:render` (CI run 51943856180 green).

## Blockers

- No Blender locally to verify Cloud3D renders (needs ghcr.io/ghanom/harrek-cloud3d or RunPod).
- Cloudflare account and GitHub token needed to verify the public path.
- The render pipeline now has automated tests (Chromium + ffmpeg in CI `render` job); local sandbox still lacks Chrome system libs.

## Next steps

1. Merge phase2/sharp-0.35.6 to main once CI is green (sharp 0.35.6, 10 image tests pass).
2. Review Remotion 4.1+ for the semver advisories.
3. Add auth and CORS restrictions for the public deploy.
4. Verify the Cloudflare and Cloud3D paths once access is available.
5. Finish the Harrek → Kasso rename in README and brand kit.

## Phase 1 verification (commands and results, 2026-12-26)

- `npm install` → dependencies installed, 425 packages.
- `npm audit --omit=dev` before → 9 vulnerabilities (5 moderate, 4 high: multer, busboy, dicer, sharp).
- `npm install --save-exact multer@1.4.5-lts.2` → `import("multer")` OK.
- `npm audit --omit=dev` after → 6 vulnerabilities (5 moderate, 1 high: sharp). multer, busboy and dicer are gone.
- Gemini models API list → gemini-3.5-flash-lite and gemini-3.8-flash exist with generateContent (no code change needed).
- sharp 0.35.6 scratch test → greyscale/raw/stats/removeAlpha/extract/jpeg/png all OK.
- `npm run check:skills` → OK (blender 4685, hyperframes 4735, remotion 3427, ffmpeg 3633 chars).
- `node --check` on all server/, cloud3d/, lib/, scripts/ and tests/ files → all OK.
- `.github/workflows/ci.yml` → valid YAML, one job with 7 steps.
- `npm test` → 3 tests, 3 passed, 0 failed (about 2.3 s).

## Files changed in Phase 1

- package.json (test script, multer 1.4.5-lts.2)
- package-lock.json (multer tree refreshed; busboy 1.x, dicer removed)
- .env.example (GEMINI_* documented, no secrets)
- tests/smoke.test.mjs (new smoke tests)
- .github/workflows/ci.yml (new CI workflow)
- PROJECT_STATUS.md (this file)

## Phase 2 verification (branch phase2/sharp-0.35.6, 2026-12-26)

- `npm install sharp@0.35.6` → sharp 0.35.6, libvips 8.18.8 (Node v24.22.1, Linux x64).
- `node --check` on server/pipeline/scene-check.mjs, checks.mjs, image-layers.mjs, scripts/make-brand-assets.mjs, tests/image-sharp.test.mjs → all OK.
- `node --test tests/image-sharp.test.mjs` → 10 tests, 10 passed, 0 failed (~0.35 s).
- `npm audit --omit=dev` before → 6 vulnerabilities (5 moderate, 1 high: sharp).
- `npm audit --omit=dev` after → 5 vulnerabilities (5 moderate, 0 high). sharp high gone; no high remains.
- CI updated to run on push to phase2/sharp-0.35.6.

## Files changed in Phase 2 (branch)

- package.json (sharp ^0.35.6)
- package-lock.json (sharp tree refreshed to 0.35.6)
- tests/image-sharp.test.mjs (new, 10 image-processing regression tests)
- .github/workflows/ci.yml (run on phase2/sharp-0.35.6 branch push)
- PROJECT_STATUS.md (this file)

## Unknowns

- Whether the Cloudflare Worker is deployed and working — not verified.
- Whether Cloud3D renders pass with locked templates — verified on CPU CI (run 51946859895, success: cup/bottle/box all h264 320x568 12f ~1s).
- Whether auto-editor silence trim and 45s portrait renders succeed — not verified.
- Whether the render pipeline still behaves the same after the sharp upgrade — must be checked when that upgrade happens.

## Phase 2 — Worker security (branch `phase2/worker-security`, 2026-12-26)

### Audit findings (deploy/cloudflare-worker.js)

Serious:
- CORS wildcard `Access-Control-Allow-Origin: *` on every response (cors(), ~line 40) — allows any origin to call the API cross-origin.
- `allowedAttachment()` (~line 228) accepted SVG (`svg` in name regex) and `application/javascript` / `application/xml` types — stored assets could carry scripts (XSS when served).
- No security headers anywhere (X-Content-Type-Options, Referrer-Policy, CSP, HSTS, X-Frame-Options).
- `handleMedia()` used the unvalidated `id` straight into the GitHub release URL (path injection risk).
- Error responses leaked internal detail (`e.message` from GitHub API in handleCreateJob).
- `handleBrand` POST reset branch referenced an undefined `brand` variable.
- Status callback secret compared with `!==` (timing leak).

Lower severity: skills/brand/references endpoints have no auth or owner scoping (abuse risk, but intended as per-visitor storage); rate limit is per-IP only.

### Fixes applied

- CORS: explicit origin allowlist from `ALLOWED_ORIGINS` env var (default production + local dev origins); disallowed origins get no `Access-Control-Allow-Origin`. Preflight OPTIONS returns 204 with allow-headers/methods only for allowed origins. Security headers applied to every response.
- Security headers on all responses: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, strict `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'; base-uri 'none'`), `Permissions-Policy`.
- Uploads: `allowedAttachment()` now rejects SVG (by type and extension) and other active content (application/javascript, text/html, application/xhtml+xml, text/xml); keeps safe image/video/audio/pdf/json/text types and the existing safe-name checks.
- Media: `handleMedia()` validates the job id against `^[A-Za-z0-9_-]{1,64}$` (no `..`) before building the release URL; security headers on the 302.
- Error leakage: upload/trigger failures return generic messages.
- `handleBrand` POST reset returns `{ brand: null, references: [] }`.
- Status callback uses a constant-time string compare.
- Node server (`server/index.mjs`): removed SVG from `ALLOWED_MIME`/`ALLOWED_EXT`, added security-headers middleware, forced `Content-Disposition: attachment` on `/media/:id/:file`.

### Tests

- `tests/worker-security.test.mjs` (new): mock in-memory KV harness, imports the worker module directly, no Cloudflare account. 13 tests, 13 passed, 0 failed:
  - CORS preflight from allowed origin → 204 + allow-origin + security headers.
  - CORS preflight from disallowed origin → 204, no allow-origin, security headers still present.
  - Simple response echoes origin + all security headers.
  - Disallowed origin gets no CORS header but security headers.
  - Upload rejects SVG by type (400).
  - Upload rejects SVG by extension even with image/png type (400).
  - Upload accepts a safe png (not an unsupported-type rejection).
  - Media route rejects invalid id (path traversal) → 404.
  - Media route rejects disallowed file → 404.
  - Media route redirects for valid id/file → 302 + location + nosniff.
  - Status callback rejects wrong secret → 401.
  - Status callback accepts correct secret → 200.
  - Wildcard origin is not reflected (old bad behaviour fails).
- `tests/smoke.test.mjs`: 3/3 passed (server still starts, upload works, plan stage builds storyboard) after the Node media/security changes.

## Phase 2 — Cloud3D gateway verification (branch `phase2/cloud3d-verify`, 2026-12-26)

### What was verified

- Gateway contract (offline, `RUNPOD_MOCK=1`, wrangler dev): `GET /health` returns `status: ok`, `runpod_mock: true`, `gateway_token_configured: true`; `POST /mcp` without/wrong token -> 401; `initialize` returns `serverInfo.name === "harrek-mcp"`; `notifications/initialized` -> 202; `tools/list` includes all 8 Cloud3D tools (cloud_gpu_start/status/stop, blender_job_run/status/result, blender_upload, blender_files); invalid JSON body -> 400 parse error (`-32700`).
- Cloud GPU mock flow: status (active=false, mock=true, balance 42.18), validation (disallowed GPU, max_minutes>60, budget_cap below estimate), start (pod_id pod_mock_*, RUNNING, RTX 4090, mcp_url on port 21849, stop_at + estimate), one-pod cap (pod_already_active), status active=true with cost/elapsed/remaining, cron watchdog terminates expired/idle pods, stop/terminate modes, default mode.
- Blender job validation + missing/expired job id: job_run without prompt/script -> error; invalid mode/resolution/seconds/fps -> error; job_status/result without id -> error; job_status/result with unknown id (job_000000000000) -> job_not_found.
- Upload/paths: blender_files without pod -> no_active_pod; upload invalid url -> invalid_url; upload unsafe name (../evil.png) -> invalid_name; upload mock ok; files returns health + list.
- Locked templates (offline): `cloud3d/test/shapes.test.mjs` -> 30 passed, 0 failed. cup/bottle/box each: buildBpy returns >400 chars, validLockedBpy, python syntax ok, contains Hero, bmesh.new(), bm.to_mesh(mesh), no bpy.ops. normalizeProduct maps aliases and unknown/disallowed shapes to box; buildBpy("unknown") === buildBpy("box").

### Tests added / updated

- `cloud3d/gateway/test/e2e.mjs`: updated stale expectations (serverInfo name `harrek-mcp`, tools list subset check), replaced the GitHub-Actions-dependent blender_job_run success path with validation + missing/expired job id error paths, added bad-payload (invalid JSON) and invalid-url checks, terminate pod before section 7. Result: **53 passed, 0 failed**.
- `cloud3d/test/shapes.test.mjs`: new offline test (30 checks) for the three locked templates.
- `cloud3d/test/render-shape.py`, `cloud3d/test/check-ffprobe.py`: Blender headless render + ffprobe verification helpers.
- `.github/workflows/test-cloud3d-render.yml`: new CPU workflow (workflow_dispatch + push to phase2/cloud3d-verify) that installs Blender + ffmpeg, renders cup/bottle/box, and ffprobes each MP4 (h264, 320x568, 12 frames, ~1s).

### CI run ids and results

- Gateway e2e: run locally via `npm test` in `cloud3d/gateway` (wrangler dev, RUNPOD_MOCK=1). Result: 53/53 passed, 0 failed. Log: `/tmp/e2e-run.log` (run completed 2026-12-26).
- Shape template render (Blender): **success**. CI run `51946859895` (workflow `test-cloud3d-render`, run #12, job `160609671730`) on branch `phase2/cloud3d-verify` at commit `58faa73e680494a61975534c1c838816ce1fdf1b` completed 2026-12-26 with conclusion `success`. Log evidence (step "Render cup, bottle and box"):
  - cup: `HERO_OK Hero 890 ...`; `RENDER_OK cup /tmp/cup_frame_`; ffmpeg assembled `/tmp/cup.mp4`; `codec h264 dims 320 x 568 frames 12 dur 1.000000`; `FFPROBE_OK /tmp/cup.mp4`.
  - bottle: `HERO_OK Hero 386 ...`; `RENDER_OK bottle ...`; `MP4_OK bottle ...`; `FFPROBE_OK /tmp/bottle.mp4`.
  - box: `HERO_OK Hero 12 ...`; `RENDER_OK box ...`; `MP4_OK box ...`; `FFPROBE_OK /tmp/box.mp4`.
  - Final: `ALL_SHAPES_RENDERED_OK`. All three locked templates (cup, bottle, box) render a real h264 MP4 at 320x568, 12 frames, ~1.0s on CPU (Blender 5.0.1, Cycles 4 samples). The earlier failed run `51946628076` (run #11) failed at step 4 because Blender 5.0 removed `FFMPEG` from `image_settings.file_format`; fixed by rendering PNG frames and assembling with ffmpeg in `render-shape.py` (commit `58faa73`).

### Verified vs unverified

Verified:
- CORS allowlist + preflight + security headers (offline mock harness).
- SVG/unsafe-type rejection on upload (offline).
- Media id validation (offline).
- Timing-safe secret compare (offline).
- Node server media Content-Disposition + no SVG (smoke test).

Unverified:
- Live Cloudflare Worker deployment and real KV bindings (no Cloudflare account in this environment); the fixes are exercised only via the mock harness.
- End-to-end behaviour against a real GitHub release asset (media redirect target).
- Whether the strict CSP breaks any page served through the worker (worker serves JSON/redirects only; Pages serves HTML, so expected OK, but not verified in a browser).

### Files changed in Phase 2 (Worker security)

- deploy/cloudflare-worker.js (updated)
- server/index.mjs (updated)
- tests/worker-security.test.mjs (new)
- PROJECT_STATUS.md (this section)

### CI evidence

- Branch: `phase2/worker-security`, head commit `ae8430deb792484eda3bf90abdd6638625c84785`.
- CI run id: `51955947808`, conclusion: `success` (all steps including Smoke tests passed).
- Local tests: `npm test` → 16 tests, 16 passed, 0 failed (3 smoke + 13 worker-security).

### Final report

- `docs/PHASE2_REPORT.md` — full Phase 2 report covering all four branches, verified/unverified lists, remaining risks, and merge order.
## Phase 2 task 2 — real rendering tests (branch `phase2/render-tests`, 2026-12-26)

Branch: `phase2/render-tests` from main (efc8ae3). Commit: aca8bc7368ff0daaa9a01215865d3ac3ee692da3 (CI run 51943856180, conclusion: success). Sharp stays 0.33.5; phase2/sharp-0.35.6 left alone.

### Tests added

- `tests/render/remotion.test.mjs` — renders a 320x568, 15-frame composition through `@remotion/renderer` (bundle `remotion/index.tsx`, composition `Scene`) using chrome-headless-shell; ffprobe asserts h264, 320x568, duration > 0.
- `tests/render/hyperframes.test.mjs` — renders a tiny scene through `renderHfScene` from `server/pipeline/engine-hf.mjs` (kinetic_text template); ffprobe asserts h264, duration > 0.
- `tests/render/ffmpeg.test.mjs` — generates a tiny clip via lavfi, runs `xfadeMaster`, `mixAudio`, `muxFinal`; ffprobe asserts h264, 320x568, duration > 0.
- `tests/render/e2e.test.mjs` — `createJobRecord` + `processJob` with `STORYBOARD_PATH=tests/fixtures/storyboard-tiny.json`, mock/local provider, voice/subtitles/music false; asserts `final.mp4` exists, non-empty, ffprobe h264, duration > 0, dimensions > 0.
- `tests/fixtures/storyboard-tiny.json` — 2-scene offline storyboard (kinetic_text + result_cta).
- `package.json` — `test:render` script (`node --test tests/render/*.mjs`); `npm test` glob (`tests/*.mjs`) does not pick up render tests.
- `.github/workflows/ci.yml` — second job `render` (ubuntu-latest, Node 24, ffmpeg + Chromium system libs, npm cache, `npx remotion browser ensure`, `npm run test:render`), timeout 25 min.

### Verified (CI run 51943856180, both jobs green)

- `test` job: npm ci, check:skills, node --check, npm test (3 smoke tests pass).
- `render` job: apt-get Chromium system libs install, npm ci, `npx remotion browser ensure`, `npm run test:render` → all 4 render tests pass (remotion, hyperframes, ffmpeg, e2e) on ubuntu-latest Node 24.
- Remotion render path (`server/pipeline/remotion-render.mjs` equivalent via @remotion/renderer) produces a valid h264 MP4 at 320x568.
- HyperFrames render path (`server/pipeline/engine-hf.mjs`) produces a valid h264 MP4.
- FFmpeg edit path (`server/pipeline/ffmpeg.mjs`: xfadeMaster/mixAudio/muxFinal) produces a valid h264 MP4 with expected dimensions.
- End-to-end pipeline (`server/pipeline/job.mjs` processJob) with mock brain and tiny storyboard produces a real final MP4 on disk.

### Still unverified and why

- Remotion/HyperFrames render tests cannot run in the local sandbox (no root, no Chrome system libraries: libnspr4.so, libglib-2.0.so.0, etc.); CI has root and installs them. Documented honestly; not faked.
- Cloudflare Worker path — needs Cloudflare account/access (unchanged).
- Cloud3D/Blender render — needs Blender (unchanged); no GPU in plain Linux container.
- Auto-editor silence trim, 45s portrait render — not covered by these tests (tiny 2-scene storyboard only).
- sharp 0.35.6 upgrade — separate branch phase2/sharp-0.35.6, not merged.

### CI run ids

- 51943512598 — first render job attempt: failed at apt-get (libasound2 has no candidate on Ubuntu 26.04; package is libasound2t64).
- 51943856180 — after fix: both `test` and `render` jobs success; all render tests pass.
- Gateway MCP contract, auth, tools list, health.
- Cloud GPU mock lifecycle (start/status/stop/terminate/cron watchdog).
- Blender job validation and missing/expired job id error paths.
- Upload validation (invalid url, unsafe name) and files without pod.
- Locked template bpy scripts: syntax, structure, normalization, disallowed-shape handling (offline).

Unverified (and why):
- Blender actual render of cup/bottle/box to a video file: **now verified** on CPU CI (run `51946859895`, success) — see CI run ids above. No Blender binary locally, so local verification is still not possible; the verified evidence is the CI run.
- KV job record creation, polling/status and media URL for a real blender_job_run: in mock mode (`RUNPOD_MOCK=1`) blender_job_run routes to GitHub Actions and needs `GITHUB_TOKEN`; without a token it cannot be exercised. The RunPod path (which creates `job:<id>` records in KV) needs `RUNPOD_API_KEY`. Neither is available in this environment, so those remain unverified.
- Oversized upload (>20 MB, `file_too_large`): the size check is skipped in mock mode; needs a real pod.
- Cloudflare public path: needs Cloudflare access.
- GPU rendering: CPU-only CI (no GPU) per project constraints.

### Files changed in Phase 2 (Cloud3D)

- cloud3d/gateway/test/e2e.mjs (updated)
- cloud3d/test/shapes.test.mjs (new)
- cloud3d/test/render-shape.py (new)
- cloud3d/test/check-ffprobe.py (new)
- .github/workflows/test-cloud3d-render.yml (new)
- PROJECT_STATUS.md (this section)

## Phase 2.1 controlled merge (2026-12-26)

All four Phase 2 branches merged into main in order: sharp, worker-security, render-tests, cloud3d-verify. Main HEAD: 76eda1af88ba84f75b6f5fa1bf50ac7db90a1018. Merge report: docs/PHASE2_MERGE_REPORT.md.

- npm test: 26/26 pass (10 sharp + 13 worker-security + 3 smoke).
- check:skills: OK.
- node --check: all server/*.mjs and deploy/cloudflare-worker.js pass.
- cloud3d/test/shapes.test.mjs: 30/30 pass.
- tests/render/ffmpeg.test.mjs: 1/1 pass (local).
- tests/render/remotion, hyperframes, e2e: blocked locally by missing chromium system libs; passing in CI run 51943856180.
- npm audit --omit=dev: 5 moderate (semver ReDoS in Remotion chain), 0 high. Tested fix on branch phase2/remotion-semver (commit 2fd325d8e7d24339b4c6ef18a132058223545e52): audit 0, tests pass.
- Security code review: production origins in ALLOWED_ORIGINS; SVG/active types rejected; media job IDs validated; no error leakage; no secrets committed.
- Production Cloudflare Worker not tested (no account). Cloud3D GPU/RunPod paths unverified.
