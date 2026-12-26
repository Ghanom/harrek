# Phase 2.1 Controlled Merge Report

Date: 2026-12-26. Repository: Ghanom/harrek. Branch: main.

## Merged Branches (in order)

1. phase2/sharp-0.35.6 — merge commit 7fe27cb2e6d55d591cf9c15784bccf6d6019fd7b. Branch tip b2b141a8b817a60262e9df0a9392f6a3d9f751a0.
2. phase2/worker-security — merge commit 2b3e587dc2478d595a5522e0cd1ef10d611c9121. Branch tip 0f6fa785ebb11d999c4f2566165b1924a8abcc42.
3. phase2/render-tests — conflict in .github/workflows/ci.yml and PROJECT_STATUS.md resolved; remote commit 2f4064cb8bf1706532fd4a33f777bb84620d000e plus PROJECT_STATUS restore afa40b8eb1ef7835455b4abae4cb74ac93e7a453. Branch tip aa271d36bb0d2555d04b022372b810cf0f49d3b2.
4. phase2/cloud3d-verify — conflict in PROJECT_STATUS.md resolved; remote commit 0ed0fefdf7bb601ea63213ebfdb444ff0a5e9458 plus PROJECT_STATUS restore 76eda1af88ba84f75b6f5fa1bf50ac7db90a1018. Branch tip bbbf3473ac005a62e3170613eaa57a76e0035e3b.

Main HEAD after merge: 76eda1af88ba84f75b6f5fa1bf50ac7db90a1018.

## Test Results (combined, on main)

- npm test: 26 tests, 26 pass, 0 fail (10 sharp + 13 worker-security + 3 smoke).
- npm run check:skills: OK.
- node --check (server/index.mjs, deploy/cloudflare-worker.js, server/*.mjs): all pass.
- cloud3d/test/shapes.test.mjs: 30 pass, 0 fail.
- tests/render/ffmpeg.test.mjs: 1 pass, 0 fail (verified locally).
- tests/render/remotion.test.mjs, hyperframes.test.mjs, e2e.test.mjs: fail locally due to missing chromium system libs (libxcb.so.1, libxkbcommon.so.0, libasound.so.2, libatspi.so.0). Verified passing in CI run 51943856180.
- npm audit --omit=dev: 5 moderate, 0 high, 0 critical (semver ReDoS in Remotion chain; see below).

## Remaining Vulnerabilities

5 moderate severity, all semver ReDoS in range parsing (GHSA-rfgr-cjwv-66j6):
- semver 7.0.0-7.8.5 (installed 7.5.3), transitively via @remotion/cli, @remotion/studio, @remotion/bundler, @remotion/studio-server.
- Fix available via npm audit fix: bumps semver to 7.8.6 and Remotion 4.0.550 to 4.0.551 (patch only; no package.json change).
- Investigated on separate branch phase2/remotion-semver (commit 2fd325d8e7d24339b4c6ef18a132058223545e52): npm test 26 pass, npm audit 0, ffmpeg render pass. Not merged into main; left as a separate branch for review.

## Security Verification (code-level)

- Production origins (kasso.eu.cc, www.kasso.eu.cc) present in DEFAULT_ALLOWED_ORIGINS in deploy/cloudflare-worker.js. Override via ALLOWED_ORIGINS env var supported.
- allowedAttachment rejects image/svg+xml, application/javascript, text/html, application/xhtml+xml; rejects text/xml.
- Media job IDs validated with regex ^[A-Za-z0-9_-]{1,64}$ plus .. check; allowed file set enforced; returns 404 on failure.
- No e.message leakage in worker (grep for .message returned no matches).
- Node server rejects SVG (ALLOWED_MIME excludes image/svg+xml; ALLOWED_EXT excludes svg).
- Content-Disposition: attachment set on served files.
- No secrets committed (git grep for keys returned no matches; only .env.local holds keys, gitignored).
- Production Cloudflare Worker deployment and live KV bindings NOT tested (no Cloudflare account access). Do not claim production security verified.

## Features Not Verified in Production

- Cloudflare Worker live deployment, real KV bindings, production origins under load.
- End-to-end media redirect to real GitHub Release asset.
- CSP browser enforcement.
- Cloud3D real RunPod path (requires RUNPOD_API_KEY).
- Oversized upload (>20MB) rejection path.
- GPU rendering (CI is CPU-only).

## Known Limitations

- Render tests (Remotion, HyperFrames, full e2e) cannot run in this sandbox (no chromium system libs); verified in CI only.
- Cloud3D Blender render verified on CPU CI only.
- Auto-editor silence trim and 45s portrait render not covered by tests.
- Local sandbox user is not root, so system packages cannot be installed.

## Main Safety Assessment

Main is safe for the next development phase. All available local tests pass (26/26 npm test, 30/30 Cloud3D shapes, 1/1 ffmpeg render), check:skills OK, node --check OK, no high or critical vulnerabilities. Five moderate advisories remain, documented and investigated; a tested fix exists on branch phase2/remotion-semver. No force pushes, no audit fix --force, no placeholder implementations introduced.
