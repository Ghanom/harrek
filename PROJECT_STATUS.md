# Project Status

Last updated: 2026-12-26
Last audit: 2026-12-26, mode: AUDIT
Auditor: Buffy (Freebuff coding agent)

## Summary

Harrek (UI brand: Kasso) is an agentic Motion Graphics studio. The local MVP pipeline (plan → voice → build → render → edit → check → self-correct) is implemented and has run end-to-end successfully (README §9). The public/Cloudflare path and the Cloud3D/Blender path are implemented but not verified end-to-end. No automated tests exist for the main app. Estimated completion: 78%.

## Health

| Area | Status | Notes |
| --- | --- | --- |
| Architecture and source | partial | Large files (job.mjs 469 lines, image-motion.mjs 603), mixed brand rename, no lint/test scripts |
| Missing features | partial | Cloudflare path, auto-editor, 45s portrait, reference upload, silence trim, Cloud3D render unverified |
| Bugs | partial | Invalid Gemini model names (gemini-3.5-flash-lite), stale README brand/colors |
| Dependencies and config | partial | 9 npm audit vulns (4 high), .env.example missing GEMINI_* vars, multer 1.x CVE |
| Database and API | pass | No DB; file-based store; REST endpoints present and health OK |
| Security | partial | CORS wildcard in worker, SVG served statically, no security headers, no auth on public deploy |
| UI and UX | partial | Kasso UI present; README still says Harrek with old colors |
| Testing and deployment | fail | No tests for main app; CI has no test/build step; Cloudflare path unverified |

Finding counts: critical 0, high 2, medium 7, low 4.

## Completed work

- [x] Web UI (studio, library, brand) — public/index.html, public/chat.js (2026-12-26)
- [x] REST API and job queue — server/index.mjs, server/store.mjs, server/pipeline/job.mjs (health verified 2026-12-26)
- [x] Brain (LLM + mock + schema validation + repair) — server/brain/* (2026-12-26)
- [x] TTS (edge-tts) + SRT/ASS subtitles — server/pipeline/tts.mjs, srt.mjs (2026-12-26)
- [x] HyperFrames render — server/pipeline/engine-hf.mjs (2026-12-26)
- [x] Remotion render — server/pipeline/remotion-render.mjs (2026-12-26)
- [x] FFmpeg edit (xfade, burn-in, audio mix, loudnorm) — server/pipeline/ffmpeg.mjs (2026-12-26)
- [x] Automated checks (15) — server/pipeline/checks.mjs (2026-12-26)
- [x] Self-correction (revise + repair) — server/brain/index.mjs (2026-12-26)
- [x] Contact sheet + poster — server/pipeline/ffmpeg.mjs (2026-12-26)
- [x] Music bed generation — server/pipeline/ffmpeg.mjs (2026-12-26)
- [x] Brand kit — brand/harrek.brandkit.json, server/pipeline/brandkit.mjs (2026-12-26)
- [x] Motion.md generation — server/pipeline/job.mjs (2026-12-26)
- [x] Reference video upload + contact sheet — server/index.mjs (2026-12-26)
- [x] Docker image — Dockerfile, docker-compose.yml (2026-12-26)
- [x] Cloudflare Worker API — deploy/cloudflare-worker.js (2026-12-26)
- [x] Cloud3D gateway (TypeScript) — cloud3d/gateway (typecheck passed 2026-12-26)
- [x] Skills system (16 skills + check:skills) — lib/skills.mjs, scripts/check-skills.mjs (check:skills OK 2026-12-26)
- [x] Locked 3D shape templates (cup/bottle/box) — cloud3d/shapes.mjs (node --check OK 2026-12-26)
- [x] npm run check:skills passes — blender 4685, hyperframes 4735, remotion 3427, ffmpeg 3633 chars (2026-12-26)
- [x] node --check passes for all server/cloud3d/lib/scripts files (2026-12-26)
- [x] Gateway tsc --noEmit passes (2026-12-26)
- [x] npm audit: 9 vulns (5 moderate, 4 high) recorded (2026-12-26)

## Remaining tasks

- [ ] Automated tests for main app pipeline (high) — affected: server/, tests/ — smallest fix: add smoke test that starts server and hits /api/health + one job with mock provider
- [ ] Fix multer 1.4.4 CVE (high) — affected: package.json — smallest fix: upgrade to multer 1.4.4-lts.1 or 2.x and update upload code
- [ ] Fix invalid Gemini model names (medium) — affected: server/env.mjs defaults, cloud3d/planner.mjs — smallest fix: use real model ids (gemini-2.0-flash) or remove Gemini-first path
- [ ] Document GEMINI_* env vars in .env.example (medium) — affected: .env.example — smallest fix: add GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODEL
- [ ] Restrict CORS in Cloudflare Worker (medium) — affected: deploy/cloudflare-worker.js — smallest fix: allowlist known origins instead of "*"
- [ ] Block SVG upload or sanitize (medium) — affected: server/index.mjs upload filter — smallest fix: remove svg from ALLOWED_EXT or serve with content-disposition
- [ ] Add security headers (low) — affected: server/index.mjs — smallest fix: add helmet or manual headers
- [ ] Complete brand rename Harrek→Kasso (low) — affected: README.md, brand/harrek.brandkit.json id/handle, @harrek.motion — smallest fix: update id/handle and README
- [ ] Verify Cloudflare path end-to-end (medium) — affected: deploy/* — needs Cloudflare account; not verified
- [ ] Verify auto-editor silence trim end-to-end (medium) — not tested
- [ ] Verify 45s portrait render (medium) — not tested
- [ ] Verify reference video upload end-to-end (medium) — not tested
- [ ] Verify Cloud3D render with locked templates (medium) — no Blender locally; not verified
- [ ] Add silhouette guard to render_demo.py on main (medium) — local change not pushed; affected: cloud3d/demo/render_demo.py
- [ ] Fix sharp/libvips CVEs (medium) — requires breaking upgrade to sharp 0.35.x; verify image processing still works
- [ ] Add /api auth for public deploy (medium) — affected: server/index.mjs — needs decision on auth method

## Blockers

- No Blender locally to verify Cloud3D renders (needs Docker image ghcr.io/ghanom/harrek-cloud3d or RunPod).
- Cloudflare account and GitHub token needed to verify public path.
- CI has no test/build step, so regressions are not caught automatically.
- Brand rename incomplete creates inconsistency between README and UI.

## Next steps

1. Run `npm run check:skills` and `node --check` after any change (already passing).
2. Add a minimal smoke test for the main app and wire it into CI.
3. Upgrade multer to fix CVE-2022-24434.
4. Fix Gemini model names or remove Gemini-first path.
5. Update .env.example with GEMINI_* variables.
6. Push the missing silhouette guard to render_demo.py on main.

## Unknowns

- Whether Cloudflare Worker is deployed and working (no access to Cloudflare dashboard) — not verified.
- Whether Cloud3D renders pass with locked templates (no Blender) — not verified.
- Whether auto-editor silence trim works end-to-end — not verified.
- Whether 45s portrait renders succeed — not verified.
- Last CI run status — not checked (would need GitHub Actions access).
- Whether sharp works after --ignore-scripts in CI — not verified.

## Audit evidence (commands run)

- `npm install` → 425 packages added in 22s (2026-12-26)
- `npm run check:skills` → OK (blender 4685, hyperframes 4735, remotion 3427, ffmpeg 3633 chars)
- `node --check` on all server/cloud3d/lib/scripts/*.mjs → all OK
- `node scripts/doctor.mjs` → tools present, Chrome libs/browser missing, .env absent
- server start + curl /api/health → ok:true, provider gemini
- `npm audit --omit=dev` → 9 vulnerabilities (5 moderate, 4 high)
- `npx tsc --noEmit` in cloud3d/gateway → no errors
- grep TODO/FIXME/HACK in code → none found
- grep secrets in tracked files → only placeholders in docs
