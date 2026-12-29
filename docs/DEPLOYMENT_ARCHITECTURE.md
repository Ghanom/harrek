# Harrek — Deployment Architecture

## 1. Overview

Harrek is a SaaS motion-graphics studio. It has four runtime parts:

1. **Frontend** — static HTML/CSS/JS in `public/`. Served by Cloudflare Pages today (`kasso.eu.cc`) and intended to also be served by Vercel.
2. **Backend** — persistent Node.js/Express server in `server/`. Runs rendering (FFmpeg, Remotion, HyperFrames), job queue, uploads, media delivery, auth, tenant isolation.
3. **Cloudflare Worker + KV** — serverless API gateway (`harrek-mcp` / `deploy/cloudflare-worker.js`) used by the Cloudflare Pages deployment. Handles `/api/*` and `/media/*` via KV-backed job state and GitHub Actions triggers.
4. **Supabase** — authentication and (future) database. Projects `qjalnbpazbsvszpvqoou` (production) and `oyjdlhfqojpuizrakrbr` (staging). Not modified by this phase.

## 2. Deployment responsibility

| Component | Where it runs | Why |
|---|---|---|
| Frontend static files | Cloudflare Pages (current) and Vercel (target) | No server runtime needed; CDN-friendly |
| Backend Express + render pipeline | Existing/persistent Linux server (Docker) | Needs FFmpeg, Chromium, long-running jobs, persistent storage |
| Cloudflare Worker + KV | Cloudflare | Serverless API gateway for the Pages deployment |
| Supabase | Managed (Supabase) | Auth + database |

Vercel does **not** run the rendering pipeline. The backend is not compatible with Vercel's serverless runtime (needs FFmpeg, Chromium, long-running processes, persistent disk). Only the frontend is deployed to Vercel.

## 3. Frontend/backend communication

- Frontend uses relative paths (`/api/...`, `/media/...`).
- In self-hosted mode (Docker), frontend and backend share one origin, so relative paths work.
- In Cloudflare Pages mode, Cloudflare Routes send `/api/*` and `/media/*` to the Worker.
- In Vercel mode, Vercel Rewrites (configured in the Vercel dashboard or `vercel.json`) must send `/api/*` and `/media/*` to the backend URL. The backend URL is not known yet (no backend server provisioned); configure it via the `BACKEND_URL` environment variable / Vercel rewrite once a server exists.
- The backend has **no CORS configuration today**. If the frontend is served from a different origin than the backend, the backend must add CORS for the allowed frontend origins. This is a required follow-up before cross-origin deployment.

## 4. Backend server requirements

The backend needs a Linux host with:

- Node.js 24
- ffmpeg + ffprobe (with libass for Arabic subtitles)
- Chromium (shared by HyperFrames and Remotion)
- Python venv with edge-tts (Arabic TTS)
- Persistent disk for `data/jobs`, `data/references`, `data/tenants`
- Process manager (systemd or Docker) with restart-on-failure
- Health check: `GET /api/health` returns 200 with `{ ok: true }`

The `Dockerfile` and `docker-compose.yml` in the repo build this image. The deployment guide is `deploy/oracle-cloud.md` (Oracle Cloud Always Free) or `deploy/codespaces.md` (GitHub Codespaces for testing).

## 5. Environment variables

See `.env.example` for the full list. Key groups:

- **LLM**: `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, model overrides.
- **Supabase (backend only)**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`.
- **Service identity**: `HARREK_SERVICE_TOKEN`, `HARREK_SERVICE_TENANT_ID`, `HARREK_SERVICE_ALLOWED_TENANTS`.
- **Web server**: `PORT` (default 3001), `JWKS_TIMEOUT_MS`.
- **Media**: `FFMPEG_PATH`, `FFPROBE_PATH`, `HARREK_BROWSER_PATH`.
- **Voice**: `HARREK_VOICE`, `HARREK_RATE`, `HARREK_LOUDNESS_LUFS`.

Never commit `.env` or `.env.local`. Never expose service-role keys or JWT secrets to the frontend. `/api/health` exposes only the Supabase URL and anon key.

## 6. CI (GitHub Actions)

`.github/workflows/ci.yml` runs on push/PR to `main`:

- `npm ci`
- `npm run check:skills`
- Node syntax check (`node --check` on `server/*.mjs`, `cloud3d/*.mjs`, `lib/*.mjs`, `scripts/*.mjs`)
- `npm test` (smoke tests)
- A separate `render` job runs `npm run test:render` with ffmpeg + Chromium libs

Additional workflows exist for Cloudflare/Blender/HyperFrames rendering.

## 7. Release policy (future phases)

Every completed and approved phase must:

1. Pass tests (`npm test`, `npm run check:skills`, `npm audit --omit=dev`).
2. Be committed.
3. Be pushed to GitHub.
4. Be deployed to Vercel Preview/Production per release policy.
5. Be deployed to the existing backend server when backend changes require it.
6. Pass deployed-environment verification (health check + smoke).

Production deployment is never claimed merely because GitHub or Vercel deployment succeeded. A deployed URL and health endpoint must be verified.

## 8. Current status (Phase 3.18.1)

- GitHub remote: `https://github.com/Ghanom/harrek.git`. Local `main` is ahead of `origin/main` by ~50 commits (phases 3.9–3.18). No git push credentials in this environment; pushes use the GitHub integration.
- Vercel: no Vercel CLI, token, or project found in this environment. Repository-side `vercel.json` added; account setup is a manual step.
- Backend server: no SSH keys, server IP, or provisioned host found. Deployment procedure documented; server access is a blocker.
- Cloudflare: Pages project `harrek` serves `kasso.eu.cc`; Worker `harrek-mcp` with KV `JOBS` exists. Not redeployed in this phase.
- Supabase: production `qjalnbpazbsvszpvqoou` and staging `oyjdlhfqojpuizrakrbr` untouched.
