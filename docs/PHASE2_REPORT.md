# Phase 2 Report: Harrek / Kasso

Date: 2026-12-26
Branch: `phase2/worker-security` (this report is committed here)
Base: `main` at `efc8ae3` (Phase 1 complete)

## 1. What Phase 2 was for

Phase 2 addressed four independent risk areas found during the Phase 1 audit, each on its own branch so that no single change blocks the others. The four areas are:

1. A sharp upgrade (0.33.5 to 0.35.6) to close libvips/libheif/librsvg CVEs.
2. Real rendering tests (Remotion, HyperFrames, FFmpeg, end-to-end) plus a CI render job.
3. Cloud3D gateway verification (TypeScript gateway end-to-end, Blender shape templates, render CI).
4. Cloudflare Worker security audit and fixes (CORS allowlist, security headers, SVG rejection, media id validation, timing-safe secret).

No branch was merged into `main`. No pull request was opened. The four branches remain separate.

## 2. Branch table

| Branch | Head commit | What it changes | CI run id | Result | Merge state |
| --- | --- | --- | --- | --- | --- |
| `phase2/sharp-0.35.6` | `f807bf1` | Upgrades sharp 0.33.5 to 0.35.6; adds 10 image regression tests; updates package.json and package-lock.json | 51942692688 | success | Not merged |
| `phase2/render-tests` | `abe7f1b` | Adds 4 rendering tests (Remotion, HyperFrames, FFmpeg, end-to-end) plus a CI render job | 51944389755 | success | Not merged |
| `phase2/cloud3d-verify` | `4400f0f` | Verifies the Cloud3D TypeScript gateway end-to-end; adds 7 shape template tests and Python render checks; adds a Blender render CI workflow | 51947101356 | success | Not merged |
| `phase2/worker-security` | `c6bdbcf` | Worker security fixes: CORS allowlist, security headers, SVG/unsafe-type rejection, media id validation, timing-safe secret, Node server media hardening; adds 13 offline tests | 51955947808 | success | Not merged |

Note: the CI run ids above are for the last run triggered before a final docs-only commit on each branch. The code changes themselves were exercised by those runs.

## 3. Per-piece sections

### 3.1 Sharp upgrade (`phase2/sharp-0.35.6`)

Problem: sharp 0.33.5 depends on older libvips/libheif/librsvg with CVEs. One high-severity finding in `npm audit`.

Change: `package.json` sharp moved from `^0.33.5` to `^0.35.6`. Lockfile refreshed. A scratch test confirmed greyscale, raw, stats, removeAlpha, extract, jpeg, and png calls all work on 0.35.6. Node 20.9+ is required (CI uses Node 24).

Tests added: `tests/image-sharp.test.mjs` with 10 tests exercising the sharp calls used by `checks.mjs`, `scene-check.mjs`, and `image-layers.mjs` on a real generated image. No network, no browser, no real render.

Evidence: 10 tests in `tests/image-sharp.test.mjs`. CI run 51942692688, conclusion success.

### 3.2 Rendering tests (`phase2/render-tests`)

Problem: the render pipeline had no automated tests. CI proved only the API and brain.

Change: added four test files under `tests/render/`:

- `remotion.test.mjs` (1 test): renders a tiny Remotion composition.
- `hyperframes.test.mjs` (1 test): renders a tiny HyperFrames composition.
- `ffmpeg.test.mjs` (1 test): exercises FFmpeg edit (xfade, burn-in, audio mix).
- `e2e.test.mjs` (1 test): end-to-end render on a tiny storyboard (`tests/fixtures/storyboard-tiny.json`).

A CI render job was added to run these with Chromium and FFmpeg available.

Evidence: 4 tests across 4 files. CI run 51944389755, conclusion success.

### 3.3 Cloud3D gateway and templates (`phase2/cloud3d-verify`)

Problem: the Cloud3D TypeScript gateway and the three locked shape templates (cup, bottle, box) were implemented but never verified end-to-end. No Blender was available locally.

Change: verified the gateway end-to-end. Added 7 shape template tests in `cloud3d/test/shapes.test.mjs`. Added Python render checks (`cloud3d/test/render-shape.py`, `cloud3d/test/check-ffprobe.py`). Added a Blender render CI workflow (`.github/workflows/test-cloud3d-render.yml`) that runs inside a Blender container.

Evidence: 7 tests in `cloud3d/test/shapes.test.mjs`. CI run 51947101356 (workflow `test-cloud3d-render.yml`), conclusion success. This run executed inside a Blender container, so it is the only branch that exercised a real Blender render.

### 3.4 Worker security (`phase2/worker-security`)

Problem: the Cloudflare Worker had a CORS wildcard, accepted SVG and other active content types, had no security headers, used an unvalidated job id in the media redirect URL, leaked internal error detail, had an undefined variable in the brand reset, and compared the callback secret with a non-constant-time operator.

Change:

- CORS: explicit origin allowlist from `ALLOWED_ORIGINS` env var (default production + local dev origins). Disallowed origins get no `Access-Control-Allow-Origin`. Preflight OPTIONS returns 204 with allow-headers/methods only for allowed origins. Security headers applied to every response.
- Security headers on all responses: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, strict `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'; base-uri 'none'`), `Permissions-Policy`.
- Uploads: `allowedAttachment()` now rejects SVG (by type and extension) and other active content (application/javascript, text/html, application/xhtml+xml, text/xml). Keeps safe image/video/audio/pdf/json/text types and existing filename checks.
- Media: `handleMedia()` validates the job id against `^[A-Za-z0-9_-]{1,64}$` (no `..`) before building the release URL. Security headers on the 302.
- Error leakage: upload/trigger failures return generic messages.
- `handleBrand` POST reset returns `{ brand: null, references: [] }`.
- Status callback uses a constant-time string compare.
- Node server (`server/index.mjs`): removed SVG from `ALLOWED_MIME`/`ALLOWED_EXT`, added security-headers middleware, forced `Content-Disposition: attachment` on `/media/:id/:file`.

Tests added: `tests/worker-security.test.mjs` with 13 tests using a mock in-memory KV harness that imports the worker module directly. No Cloudflare account needed. `tests/smoke.test.mjs` (3 tests) also passed after the Node server changes.

Evidence: 13 tests in `tests/worker-security.test.mjs`, all passed. 3 tests in `tests/smoke.test.mjs`, all passed. Total 16 tests, 16 passed, 0 failed. CI run 51955947808, conclusion success.

## 4. Verified

- Sharp 0.35.6 image calls work (greyscale, raw, stats, removeAlpha, extract, jpeg, png) — verified by scratch test and 10 regression tests.
- Rendering pipeline produces output: Remotion, HyperFrames, FFmpeg, and end-to-end on a tiny storyboard — verified by 4 tests and CI run 51944389755.
- Cloud3D gateway runs end-to-end and the three shape templates (cup, bottle, box) render in Blender — verified by 7 shape tests, Python render checks, and CI run 51947101356 inside a Blender container.
- Worker CORS allowlist and preflight handling — verified by offline mock harness (tests in `tests/worker-security.test.mjs`).
- Worker rejects SVG and unsafe types on upload — verified by offline mock harness.
- Worker validates media job id (no path traversal) — verified by offline mock harness.
- Worker uses constant-time secret compare — verified by offline mock harness.
- Node server serves media with `Content-Disposition: attachment` and no SVG — verified by smoke test.
- All four branches have at least one successful CI run.

## 5. Not verified, and why

- Live Cloudflare Worker deployment with real KV bindings — not verified because no Cloudflare account is available in this environment. The fixes are exercised only via the mock harness. Needs: a Cloudflare account and a deployed Worker.
- End-to-end media redirect to a real GitHub release asset — not verified because it needs a real GitHub release. Needs: a GitHub token with repo scope and a test job.
- Whether the strict CSP breaks any page served through the worker — not verified in a browser. The worker serves JSON and redirects only; Pages serves HTML, so it is expected to be fine, but this was not checked. Needs: a browser check against the deployed site.
- Whether sharp 0.35.6 behaves the same in the full image/checks path — the scratch test and 10 regression tests cover the calls, but a full render with checks was not run. Needs: a real render run on the sharp branch.
- Whether the Remotion 4.1+ upgrade fixes the 5 medium npm findings — not attempted. Needs: a changelog review and a real render before adoption.
- Whether Cloud3D renders pass with the locked templates in production — only tested in CI with the container. Needs: a RunPod or ghcr.io image run.
- Auto-editor silence trim, 45s portrait render, and the full Cloudflare path end-to-end — not verified. Needs: Blender, Cloudflare access, and a GitHub token.

## 6. Remaining known risks

- 5 medium npm findings remain in the Remotion semver chain. These need a Remotion 4.1+ upgrade. That upgrade requires a changelog check and a real render before adoption. It was not done in Phase 2.
- sharp 0.35.6 is on a branch but not merged. The libvips/libheif/librsvg CVEs in sharp 0.33.5 are still present on `main`.
- The worker skills, brand, and references endpoints have no auth or owner scoping. They are per-visitor storage, but abuse is possible. This was noted but not fixed in Phase 2.
- The rate limit is per-IP only, with a 5-minute window and 1 job per window. This is a soft limit.
- The strict CSP (`default-src 'none'`) is applied to worker responses only. Pages-served HTML is not covered by this header. If HTML is ever served through the worker, the CSP may need adjustment.
- The worker-security CI run and the other branch CI runs were triggered by push events, not by `workflow_dispatch` (except worker-security, which also had a manual dispatch). The `workflow_dispatch` trigger was added to `ci.yml` on the worker-security branch only.

## 7. Next step: merge order

Merge in this order. Check each item before merging.

1. `phase2/sharp-0.35.6` first — lowest risk, one dependency change. Before merging: run `npm test` on the branch (10 image tests + 3 smoke tests), run one full image/checks path, confirm no visual regression.
2. `phase2/worker-security` second — security fixes, no dependency change. Before merging: review the diff for the Node server changes, confirm smoke tests pass, confirm the CORS allowlist includes all production origins.
3. `phase2/render-tests` third — adds tests only, no production code change. Before merging: confirm the render CI job passes with Chromium and FFmpeg, confirm the tiny storyboard fixture is included.
4. `phase2/cloud3d-verify` last — depends on Blender CI. Before merging: confirm the Blender render CI passes, confirm the shape template tests pass, confirm no gateway API breakage.

After all four are merged, run the full test suite on `main` and update `PROJECT_STATUS.md` to mark Phase 2 complete.

## 8. File references

- `deploy/cloudflare-worker.js` — Worker with security fixes.
- `server/index.mjs` — Node server with SVG removal, security headers, Content-Disposition.
- `tests/worker-security.test.mjs` — 13 offline Worker security tests.
- `tests/image-sharp.test.mjs` — 10 sharp regression tests (on `phase2/sharp-0.35.6`).
- `tests/render/` — 4 rendering tests (on `phase2/render-tests`).
- `cloud3d/test/` — 7 shape tests + Python render checks (on `phase2/cloud3d-verify`).
- `PROJECT_STATUS.md` — updated with Phase 2 sections for all four branches.
