# Project Status

Last updated: 2026-12-26
Last audit: 2026-12-26, mode: AUDIT
Last phase: Phase 2 (branch) — sharp 0.33.5 -> 0.35.6 upgrade with image regression tests (2026-12-26)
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

- [x] Upgrade sharp 0.33.5 → 0.35.6 (high) — Phase 2 branch phase2/sharp-0.35.6: sharp bumped to ^0.35.6 (libvips 8.18.8); image-processing regression tests added (tests/image-sharp.test.mjs, 10 pass); audit 6 (5 moderate, 1 high: sharp) -> 5 (5 moderate, 0 high). Sharp high gone. Not yet merged to main.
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
- Whether Cloud3D renders pass with locked templates — not verified (no Blender).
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
