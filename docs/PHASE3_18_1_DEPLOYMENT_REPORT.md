# Phase 3.18.1 — GitHub + Vercel + Existing Server Deployment Foundation Report

## 1. Infrastructure discovery

### GitHub

- Repository: `Ghanom/harrek` (public).
- Local branch: `main`. HEAD `e2335f7b1555e35cd8b62a159e70ce564c173762`.
- Remote: `https://github.com/Ghanom/harrek.git`.
- Local `main` is ahead of `origin/main` by ~50 commits (phases 3.9 through 3.18). `origin/main` has 3 extra scratchpad commits (`3915595`, `f9f7252`, `e265c65`) not in local; these touch only `scratchpad/`.
- Merge base: `523c5a6c8eb342dd09fc617311134f156cc7bd2b`.
- No git push credentials in this environment (`fatal: could not read Username for 'https://github.com'`). Pushes use the connected GitHub integration.
- GitHub Actions CI exists (`.github/workflows/ci.yml`).

### Vercel

- No Vercel CLI (`vercel`), no `~/.vercel`, no token, no project found in this environment.
- No `vercel.json` existed before this phase; one was added (see section 4).
- **Boundary:** Vercel account/project setup is a manual step. Repository-side config only.

### Existing backend server

- No SSH keys (`~/.ssh` absent), no server IP, no provisioned host found in this environment.
- The repo documents two self-host paths: Oracle Cloud Always Free (`deploy/oracle-cloud.md`) and GitHub Codespaces (`deploy/codespaces.md`). Neither is provisioned here.
- **Boundary:** server access is a blocker. Deployment procedure documented in `docs/DEPLOYMENT_ARCHITECTURE.md`.

### Cloudflare

- Pages project `harrek` serves `https://kasso.eu.cc` (build output `public/`).
- Worker `harrek-mcp` with KV namespace `JOBS` exists (`deploy/cloudflare-worker.js`).
- Cloudflare credentials are not present in this environment (wrangler config directory exists but no active login). Not redeployed in this phase.

### Supabase

- Production `qjalnbpazbsvszpvqoou`, staging `oyjdlhfqojpuizrakrbr`. Untouched.
- Env vars (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, service role, JWT secret) are not set in this environment.

## 2. Architecture verification

- Frontend uses relative `/api/*` and `/media/*` paths (same-origin assumption).
- Backend is Express + FFmpeg + Remotion + HyperFrames + edge-tts. Not compatible with Vercel serverless runtime. Vercel serves frontend only.
- No CORS configuration exists in the backend. Cross-origin frontend (Vercel) → backend requires CORS to be added before deployment. Documented as a follow-up.
- Health check: `GET /api/health` returns `{ ok: true, ... }` including Supabase URL/anon key (no secrets).
- SSE: `GET /api/jobs/:id/events` uses tenant-scoped `loadJob()`.
- Media: `/media/:id/:file` uses tenant-scoped authorization.
- Upload limit: 25 MB per file, 21 files.

## 3. GitHub release workflow

- Branch model: `main` is stable production; future changes use development branches + PRs.
- CI: `.github/workflows/ci.yml` runs `npm test`, `npm run check:skills`, syntax checks, and a render job.
- `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `data/jobs/`, `data/references/`, `data/tenants/`, `data/brand.json`, media outputs, local toolchains, caches. Verified: no secrets in tracked files.
- Phase 3.18 changes (5 modified files + report) plus new deployment docs and `vercel.json` were committed locally.

## 4. Vercel preparation

- No Vercel access in this environment.
- Added `vercel.json` (outputDirectory `public`, no build command, framework `null`). This does not break the existing Cloudflare Pages deploy (Cloudflare ignores `vercel.json`).
- Manual steps required: create/link Vercel project, set env vars, configure rewrites for `/api/*` and `/media/*` to the backend URL, set production branch to `main`, enable preview deployments.
- No Vercel project ID or deployment URL invented.

## 5. Backend server preparation

- No server accessible in this environment.
- Documented repeatable procedure: build Docker image from `Dockerfile`, run via `docker-compose.yml`, persist `data/` volume, expose port 3001, health check `/api/health`.
- Required system deps: Node 24, ffmpeg, Chromium, Python venv with edge-tts, Arabic fonts.
- **Blocker:** no server host, SSH key, or IP available. Write the procedure to `docs/DEPLOYMENT_ARCHITECTURE.md` (done) and mark server access as a blocker.

## 6. Deployment safety

- First deployment target must be Staging/Preview. Production not claimed.
- Supabase production (`qjalnbpazbsvszpvqoou`) and staging (`oyjdlhfqojpuizrakrbr`) untouched: no migrations, RLS, auth settings, users, or email config changes.
- No existing server data overwritten (no server access).
- Cloudflare production (`kasso.eu.cc`) not redeployed in this phase.

## 7. End-to-end deployment validation

Not possible in this environment: no Vercel project, no backend server, no Supabase env vars. Validation steps are documented for when access is available:

1. Frontend loads from Vercel URL.
2. Backend health endpoint responds.
3. Frontend reaches the correct backend.
4. Auth config present without exposing secrets.
5. API requests work.
6. SSE endpoint works.
7. Media access follows tenant authorization.
8. Controlled test rendering job completes (if environment supports it).
9. Logs do not expose credentials or sensitive data.

## 8. Test results

- `npm test`: 271 tests, 256 pass, 0 fail, 15 todo.
- `npm run check:skills`: OK.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Syntax checks passed for changed JS files.

## 9. Remaining blockers

1. **Vercel access**: no CLI/token/project. Manual account setup required.
2. **Backend server access**: no SSH keys/IP/host. Provision or provide access.
3. **Supabase env vars**: not set in this environment; live auth validation pending (from Phase 3.18).
4. **CORS**: backend has no CORS config; required before cross-origin Vercel frontend.
5. **Backend URL**: unknown until a server is provisioned; Vercel rewrites cannot be finalized.
6. **GitHub push**: performed via integration (see section 10); local git history (50 commits) preserved locally.

## 10. Commit and push evidence

Files pushed to `main` on `Ghanom/harrek` via the connected GitHub integration (`GITHUB_COMMIT_MULTIPLE_FILES`), each as a separate append commit (no force-push, no history rewrite):

1. `public/saas.js` — progress clamping for XSS prevention.
2. `server/projects.mjs` — atomic writes + cleanup helpers (`removeJobFromProjects`, `removeProjectFromJobs`).
3. `server/store.mjs` — atomic `saveJob()`.
4. `tests/projects.test.mjs` — cleanup tests.
5. `vercel.json` — minimal Vercel config (outputDirectory `public`).
6. `server/index.mjs` — CSP hardening + project/job cleanup wiring.
7. `docs/PHASE3_18_SECURITY_MULTI_TENANT_REPORT.md` — Phase 3.18 security report.
8. `docs/DEPLOYMENT_ARCHITECTURE.md` — deployment architecture.
9. `docs/PHASE3_18_1_DEPLOYMENT_REPORT.md` — this report.

- Local git history (50+ commits, phases 3.9–3.18) is preserved locally; no rewrite performed.
- `origin/main` still has 3 extra scratchpad commits not in local; merge base `523c5a6`.

## 11. Final verdict

PARTIAL — repository-side deployment foundation (docs, `vercel.json`, CI verification) is in place and tests pass. GitHub push performed via integration. Vercel and backend server access are missing, so no live deployment or health-check verification was possible. No production readiness is claimed.
