# API Authentication and Authorization Design

Status: DESIGN (not implemented). Branch: phase2/api-auth. Date: 2026-12-26.

## 1. Goal

Add secure authentication and authorization to Harrek/Kasso so the product can become a multi-tenant SaaS. Preserve local development and mock workflows. Do not break existing render jobs.

## 2. Current state (inspected)

### Node server (server/index.mjs)
Routes (no auth today):
- GET /api/health (public)
- GET/PUT /api/brand, POST /api/brand/reset (brand kit)
- POST /api/references (reference descriptions)
- GET/POST /api/jobs (list/create)
- GET /api/jobs/:id (job detail)
- GET /media/:id/:file (media download)
- Static: /brand, /fonts, /references, public/

Storage: file-based (server/store.mjs, JOBS_DIR). No users, no tenants. Brand kit and references are global (single tenant).

### Cloudflare Worker (deploy/cloudflare-worker.js)
Routes:
- GET /api/health
- POST/GET /api/jobs
- POST /api/jobs/:id/status (callback with secret)
- GET /api/jobs/:id
- GET /media/:id/:file (redirect to GitHub Release asset)
- /api/skills, /api/brand, POST /api/references
Storage: KV (JOBS, brand, references). CORS allowlist + security headers already in place (Phase 2 worker-security).

### Cloud3D gateway (cloud3d/gateway)
- GET /health, POST /mcp (Bearer GATEWAY_TOKEN or MCP_TOKEN). Pod-level MCP_TOKEN for pod access.

### Existing security (Phase 2)
- CORS allowlist, security headers, SVG rejection, media id validation, timing-safe secret compare, no error leakage.

## 3. Roles

- Owner: full control of a tenant (billing, users, brand, jobs, media).
- Admin: manage jobs, brand, references, users within tenant (no billing/delete tenant).
- Client: create and view own jobs, view own media, read brand.
- Internal Worker/Service: machine-to-machine; can update job status, upload artifacts; scoped to a tenant or global (service account).

## 4. Authentication methods

- Users (Owner/Admin/Client): email + password with bcrypt (cost >= 12) or Argon2id. Passwords never stored in plain text. Optional: OAuth (Google) later.
- API clients: per-client API keys (prefix `hk_` + 32 random bytes, hashed at rest with SHA-256). Shown once at creation. Revocable.
- Internal services: service tokens (JWT or opaque) with short TTL, rotated.

Tokens:
- Session token: short-lived JWT (15 min) + refresh token (7 days, httpOnly cookie, rotated on use, revoked on logout).
- API key: long-lived, hashed at rest, scoped to tenant + role. Used via `Authorization: Bearer <key>` or `X-API-Key`.
- Service token: JWT signed with server secret, audience=harrek-internal, 5 min TTL.

Storage of tokens: never in frontend code. Refresh tokens in httpOnly, Secure, SameSite=Strict cookies. Access tokens in memory (not localStorage). API keys stored hashed (SHA-256) in DB/KV; raw shown once.

Revocation: refresh tokens tracked in a revocation list (or rotated token family). API keys have `revoked_at` timestamp; checked on every request. Service tokens expire quickly (no revocation needed, but support a deny list).

## 5. Authorization model

- Every request resolves to a principal: { userId or serviceId, tenantId, role }.
- Tenant isolation: all data (jobs, media, brand kits, references, projects) scoped by tenantId. Queries filter by tenantId. Cross-tenant access returns 404 (not 403) to avoid leaking existence.
- Role checks: middleware `requireRole(...roles)` on routes.
- Resource ownership: jobs belong to a tenant (and optionally a user). A Client can only see own jobs unless Admin/Owner.

## 6. Rate limiting

- Per user/client (not IP only). Key: `rate:<tenantId>:<principalId>`.
- Sliding window: e.g. 60 req/min for API, 10 job creates/hour for Client, higher for Admin/Owner.
- Store counters in KV (Cloudflare) or in-memory (Node dev). Return 429 with Retry-After.

## 7. Upload restrictions

- Already: ALLOWED_MIME, ALLOWED_EXT, 25MB limit, 21 files. Keep and tighten:
  - Max file size 25MB (configurable per tenant/plan).
  - Reject SVG and active types (already).
  - Validate magic bytes (not just extension/mime) for images.
  - Virus scan hook (optional, future).
  - Per-tenant storage quota.

## 8. WebSocket authentication

- If WebSockets are added (job progress stream), authenticate via query param token or first message. Validate token before accepting. Scope events to tenant. Currently no WS; design only.

## 9. Media endpoint protection

- /media/:id/:file and /api/jobs/:id: require auth. Validate that the job belongs to the caller's tenant. Return 404 for cross-tenant (no existence leak).

## 10. Audit logs

- Log sensitive operations: login, logout, API key create/revoke, brand change, job create/delete, user invite/remove, tenant changes.
- Fields: timestamp, tenantId, principalId, role, action, resource, ip, userAgent, result.
- Store in append-only log (file or KV). Never log secrets/tokens.

## 11. Password handling (if password auth)

- bcrypt cost >= 12 or Argon2id (memory 64MB, iterations 3, parallelism 4).
- Password reset via email token (15 min, single use).
- Lockout after N failed attempts (per account + per IP).
- Never log passwords.

## 12. Tenant isolation in storage

- Node: add tenantId to job records; store under jobs/<tenantId>/<id>. Brand/references under brand/<tenantId>. Or keep single global for dev (default tenant "default").
- Worker: KV keys prefixed with tenantId (e.g. `job:<tenantId>:<id>`). Brand: `brand:<tenantId>`.
- Migration: existing data assigned to default tenant.

## 13. Implementation plan (future)

Phase 1 (minimal, no new deps beyond crypto):
- Add users table (file-based JSON for dev, KV for worker): { id, email, passwordHash, role, tenantId, createdAt }.
- Add API keys table: { id, tenantId, role, keyHash, name, createdAt, revokedAt }.
- Middleware: authenticate(req) -> principal or 401.
- Middleware: requireRole(...roles).
- Middleware: tenantScope(req) injects tenantId filter.
- Protect all /api/* except /api/health (and login/signup).
- Add /api/auth/login, /api/auth/refresh, /api/auth/logout, /api/auth/me.
- Add /api/keys (create/list/revoke) for Owner/Admin.
- Keep mock/dev mode: if no users exist, allow a "dev" principal (tenant "default", role Owner) so local dev and CI still work. Gate behind env (AUTH_DISABLED=1 for dev only; never in production).

Phase 2 (optional, future):
- OAuth, SSO, billing, per-tenant quotas, magic-byte validation, virus scan.

## 14. Constraints and non-goals

- Do not introduce heavy auth dependencies unless needed; prefer Node crypto + bcrypt (or Argon2). Inspect existing deps first.
- Preserve local dev and mock workflows (AUTH_DISABLED=1 or auto-dev principal).
- Do not break existing render jobs (job queue unchanged).
- Do not expose admin routes publicly without auth.
- No shared API key for all clients (per-client keys).
- No secrets in frontend code or logs.

## 15. Open questions for user

- Choose password hasher: bcrypt vs Argon2id.
- Choose session store: stateless JWT vs server-side sessions.
- Whether to support OAuth/SSO in v1.
- Billing/plan tiers and quotas.
- Whether Cloudflare Access / Zero Trust should front the worker instead of app-level auth.
