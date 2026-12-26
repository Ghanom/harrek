# Project Status

Last updated: 2026-12-26
Last audit: 2026-12-26, mode: AUDIT
Last phase: Phase 1 — critical fixes and automated testing (2026-12-26)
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
| Dependencies and config | partial | 6 npm audit vulns (5 moderate, 1 high: sharp); semver chain under Remotion; .env.example now documents GEMINI_* |
| Database and API | pass | No DB; file-based store; REST endpoints present, health OK, upload tested |
| Security | partial | CORS wildcard in worker, SVG served statically, no security headers, no auth on public deploy |
| UI and UX | partial | Kasso UI present; README still says Harrek with old colors |
| Testing and deployment | partial | Smoke tests added and wired into CI; render path still has no test |

Finding counts after Phase 1: critical 0, high 1, medium 6, low 4.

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

- [ ] Upgrade sharp 0.33.5 → 0.35.6 (high) — fixes the libvips/libheif/librsvg CVEs. Semver-major, but a scratch test on 0.35.6 with the calls this repo uses (greyscale, raw, stats, removeAlpha, extract, jpeg, png) passed. Node >= 20.9 is required and CI uses Node 24. Do it on a branch, then run `npm test` and one image/checks path before merging.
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
- [ ] Add a render smoke test on a tiny storyboard (low) — needs Chromium + ffmpeg in CI.

## Blockers

- No Blender locally to verify Cloud3D renders (needs ghcr.io/ghanom/harrek-cloud3d or RunPod).
- Cloudflare account and GitHub token needed to verify the public path.
- The render pipeline has no automated test: it needs Chromium and ffmpeg, so CI currently proves the API and brain only.

## Next steps

1. Upgrade sharp to 0.35.6 on a branch, run `npm test` and the image checks, then merge.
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

## Unknowns

- Whether the Cloudflare Worker is deployed and working — not verified.
- Whether Cloud3D renders pass with locked templates — verified on CPU CI (run 51946859895, success: cup/bottle/box all h264 320x568 12f ~1s).
- Whether auto-editor silence trim and 45s portrait renders succeed — not verified.
- Whether the render pipeline still behaves the same after the sharp upgrade — must be checked when that upgrade happens.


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
