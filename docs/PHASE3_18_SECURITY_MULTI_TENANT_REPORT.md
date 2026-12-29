# Phase 3.18 — Security Hardening & Multi-Tenant Production Gate Report

## 1. Initial Security Audit

Repository branch at audit time: `main`, HEAD `e2335f7b1555e35cd8b62a159e70ce564c173762`.

Audit scope:
- `server/auth.mjs`: Supabase JWT (ES256 JWKS, optional HS256), user lookup, memberships, service identity.
- `server/tenant.mjs`: principal-derived tenant scope, client override rejection.
- `server/rbac.mjs`: owner/admin/member/client roles and permissions.
- `server/index.mjs`: API routing, CSP, uploads, project APIs, job APIs, SSE, media and private file delivery.
- `server/store.mjs`: tenant-scoped job folders and `job.json` persistence.
- `server/projects.mjs`: tenant-scoped project JSON storage and atomic writes.
- `server/fileValidation.mjs`: size, extension, MIME, and magic-byte validation.
- `public/saas.js`: token storage, auth flows, escaping, SSE consumption.
- Existing tests under `tests/`.

Already-proven protections were reused:
- Tenant IDs are derived from the verified principal, not client input.
- `rejectClientTenantOverride()` blocks `tenant_id` / `tenantId` in body and query.
- Jobs are stored under `data/jobs/<tenant>/<id>/job.json`.
- `loadJob(id, tenantId)` verifies `job.tenantId === tenantId`.
- Media uses `authenticate()` + `tenantScope` and `loadJob(id, req.tenantId)`.
- Private files use `data/references/<tenant>/` containment.
- Uploads are validated by `validateUploads()` before job creation.
- Error responses use generic messages such as `internal error`, `job not found`, and `file too large`.
- CSP restricts scripts to `'self'`.

No Production or Staging Supabase settings were changed.

## 2. Risk Matrix

| Risk | Affected component | Existing protection | Missing protection | Severity | Proposed fix |
|---|---|---|---|---|---|
| Access and refresh tokens in `localStorage` | `public/saas.js` | CSP limits script sources to `'self'`; user text escaped | Token remains readable by any XSS that bypasses CSP | High | Document risk; full HttpOnly cookie migration requires backend auth redesign and is not safe in this phase |
| Project deletion leaves job references | `server/projects.mjs`, `server/index.mjs` | Atomic project writes | Jobs retained `projectId` after project deletion | Medium | Implemented cleanup helpers that null job project references on project deletion |
| Job deletion leaves project `jobIds` entries | `server/store.mjs`, `server/projects.mjs` | Project deletion cleanup | Project lists could retain deleted job IDs | Medium | Implemented cleanup that removes deleted job IDs from project records |
| Partial JSON writes under process failure | `server/store.mjs` | Atomic writes in `server/projects.mjs` | Job writes used direct `fs.writeFileSync` | Medium | Made `saveJob()` atomic with temp file plus rename |
| XSS through unvalidated numeric progress | `public/saas.js` | `escapeHtml()` for text | Progress value was interpolated into a CSS width style | Low | Clamped and rounded progress before rendering |
| CSP missing object/frame/form restrictions | `server/index.mjs` | Restrictive CSP with no `unsafe-inline` or `unsafe-eval` | No explicit `object-src`, `frame-src`, or `form-action` | Low | Added explicit restrictive directives |
| Cross-process project locking | `server/projects.mjs` | Atomic rename prevents partial files | No cross-process lock or transactional update | Medium | Documented as production limitation; no unsafe lock implementation added |
| Live Supabase auth unverified | `server/auth.mjs`, frontend | JWT verification and membership resolution code | No approved live test environment or credentials | High | Left pending with prerequisites documented; no fake evidence claimed |

## 3. Fixes Implemented

1. `server/index.mjs`
   - Added `object-src 'none'`, `frame-src 'none'`, and `form-action 'self'` to CSP.
   - Imported `removeJobFromProjects` and `removeProjectFromJobs`.
   - Project deletion now calls `removeProjectFromJobs()` so jobs no longer retain a deleted project ID.
   - Job deletion now calls `removeJobFromProjects()` so projects no longer retain a deleted job ID.

2. `server/projects.mjs`
   - Added `removeJobFromProjects(jobId, tenantId)`.
   - Added `removeProjectFromJobs(projectId, tenantId)`.
   - `deleteProject()` now removes project references from jobs before removing the project file.
   - `atomicWriteJson()` now uses a unique temp file and cleans up the temp file in `finally`.

3. `server/store.mjs`
   - `saveJob()` now writes to a unique temp file and renames it into place, preventing partial `job.json` files.

4. `public/saas.js`
   - Progress used in `style="width:${progress}%"` is now finite, clamped to 0-100, and rounded.

5. `tests/projects.test.mjs`
   - Added a test proving project deletion clears job `projectId` and `request.projectId`.
   - Added a test proving job deletion removes the job from the project job list.

## 4. Authentication and Session Review

Reviewed complete Supabase authentication implementation:
- `resolvePrincipal()` verifies bearer tokens, with optional `harrek_session` cookie fallback.
- `verifyJwt()` rejects `none`, unsupported algorithms, bad issuer, bad audience, expired tokens, and missing `sub`.
- ES256 uses JWKS; HS256 is only enabled when `SUPABASE_JWT_SECRET` is configured.
- `getUser()` and membership lookup use the user access token.
- Roles are restricted to `owner`, `admin`, `member`, and `client`; `internal` is never accepted from a user JWT.
- Production disables auth bypass through `isAuthDisabled()`.
- Dev bypass remains only in non-production when `AUTH_DISABLED=1` or Supabase is not configured.

Session findings:
- Access and refresh tokens are stored in browser `localStorage` under `kasso_token` and `kasso_refresh`.
- Refresh token rotation depends on Supabase responses; the frontend stores the returned refresh token.
- Logout clears local state only; it does not call a backend session revocation endpoint because the backend has no Supabase session revocation proxy.
- Expired access tokens trigger one refresh attempt in `api()`.

HttpOnly cookie evaluation:
- The backend already accepts a `harrek_session` cookie in `resolvePrincipal()`.
- A full move to HttpOnly cookies would require backend endpoints for login, signup, recovery, reset, refresh, and logout, plus CSRF protection.
- That redesign was not implemented in this phase because it would risk breaking existing sessions and APIs.
- Recommendation: keep the current architecture for beta, retain strict CSP and escaping, and evaluate an auth proxy in a later phase.

No service-role key or secret is exposed to the frontend. `/api/health` returns only Supabase URL and anon key.

## 5. Tenant Isolation Evidence

Tenant isolation remains principal-derived:
- `tenantScope()` sets `req.tenantId = req.principal.tenantId`.
- `rejectClientTenantOverride()` rejects client `tenant_id` / `tenantId` in body and query.
- Service identity derives tenant context from trusted server-side values, not a client header alone.

Storage isolation:
- Jobs: `data/jobs/<tenant>/<id>/job.json`.
- Projects: `data/projects/<tenant>/<id>.json`.
- References: `data/references/<tenant>/...`.
- Brand data: `data/tenants/<tenant>/...`.

Authorization evidence:
- `loadJob(id, tenantId)` returns `null` when the tenant does not match.
- `/media/:id/:file` uses `loadJob(id, req.tenantId)`.
- `/api/jobs/:id/events` uses `loadJob(id, req.tenantId)` and sends an error event for missing jobs.
- `/api/files/:name` resolves files only inside `data/references/<tenant>/`.
- Cross-tenant project access is tested in `tests/projects.test.mjs` (`project file isolation`).
- Cross-tenant job access is tested in `tests/tenant-storage.test.mjs`.

New cleanup behavior was tested:
- `tests/projects.test.mjs`: `project deletion clears dangling job references`.
- `tests/projects.test.mjs`: `job deletion removes job from project job list`.

## 6. File and Media Security

Existing controls:
- Upload limit: 25 MB per file, 21 files maximum.
- `ALLOWED_MIME` and `ALLOWED_EXT` checks in `server/index.mjs`.
- `validateUploads()` checks size, extension agreement, declared MIME agreement, and magic bytes.
- SVG and active HTML content are rejected.
- `/references` is not served statically; direct access returns 404.
- `/api/files/:name` validates filenames with `isSafeFileName()` and path containment.
- `/media/:id/:file` validates ID and filename format, allowed output filenames, job existence, tenant scope, and path containment.
- Generated media responses use `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.

Remaining limitation:
- `mov` uploads may be rejected because magic-byte detection returns `video/mp4` for ftyp-based files while the extension maps to `video/quicktime`. This is a compatibility limitation, not a security bypass.

## 7. CSP Review

Actual response header observed on `/api/health`:

`Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; frame-src 'none'; form-action 'self'; base-uri 'self'`

Assessment:
- No `unsafe-inline` or `unsafe-eval`.
- Scripts are limited to same origin.
- Styles are limited to same origin and Google Fonts.
- Fonts are limited to same origin and Google Fonts.
- Frames and objects are blocked.
- Form submissions are limited to same origin.

Frontend rendering:
- `escapeHtml()` is used for user-controlled values in `public/saas.js`.
- Progress is now clamped before style interpolation.
- No `eval()`, `new Function()`, or dynamic script insertion was found in the audited frontend files.

## 8. Storage and Concurrency Findings

`server/projects.mjs`:
- Project files are tenant-scoped under `data/projects/<tenant>/<id>.json`.
- `safeTenant()` and `safeProjectId()` validate path components.
- Corrupt JSON is ignored during listing and treated as not found during lookup.
- Writes use atomic temp-file-plus-rename.
- Project deletion now cleans job references.
- No cross-process locking is implemented.

`server/store.mjs`:
- Job files are tenant-scoped under `data/jobs/<tenant>/<id>/job.json`.
- `saveJob()` now uses atomic temp-file-plus-rename.
- `loadJob()` verifies tenant ownership.
- `jobDir()` has backwards-compatible lookup behavior, but API paths require tenant scope.
- No cross-process locking is implemented.

Production limitation:
- Concurrent updates from multiple Node.js processes can still lose updates because no cross-process lock or transactional storage is implemented.
- This is documented, not claimed as safe.

## 9. Job Queue Security Findings

Reviewed queue behavior in `server/index.mjs` and `server/pipeline/job.mjs`:
- Job creation validates templates against `TEMPLATES` and `getTemplate()`.
- Invalid templates return HTTP 400.
- Project association is validated with `getProject(requestedProjectId, req.tenantId)`.
- Uploads are validated before job creation.
- Failed creation compensates by deleting partial references, jobs, multer files, and contact sheets.
- Job deletion requires tenant-scoped lookup first.
- SSE uses tenant-scoped `loadJob()` and stops when the job is missing or terminal.
- SSE disconnects only clear the interval; they do not cancel job execution.
- Job errors are stored internally; API responses use generic messages.
- Render output remains under the tenant job directory and is served through `/media` authorization.

Remaining limitation:
- The in-process `chain` queue serializes jobs in one Node process. Multi-process job coordination is not proven and is not claimed.

## 10. Test Results

Executed:
- `npm test`: 271 tests, 256 pass, 0 fail, 15 todo.
- `npm run check:skills`: OK.
- `npm audit --omit=dev`: 0 vulnerabilities.
- `node --test tests/projects.test.mjs`: 6 tests, 6 pass, 0 fail.
- Syntax checks passed for `server/index.mjs`, `server/projects.mjs`, `server/store.mjs`, and `public/saas.js`.
- CSP header was verified from the running application.

Targeted security tests present or added:
- Tenant storage isolation: `tests/tenant-storage.test.mjs`.
- Project file isolation: `tests/projects.test.mjs`.
- Upload validation and magic bytes: `tests/phase3-5-3-security.test.mjs`.
- Path traversal and media file restrictions: `tests/worker-security.test.mjs`, `tests/file-delivery.test.mjs`.
- Error disclosure: `tests/phase3-5-3-security.test.mjs`.
- Project and job reference cleanup: `tests/projects.test.mjs`.

## 11. Remaining Risks

1. Live Supabase authentication is not verified. Registration, email confirmation, login, recovery, reset, refresh, logout, and expired session behavior were not exercised against an approved environment.
2. Browser token storage in `localStorage` remains exposed to XSS if CSP is bypassed.
3. Development auth bypass must never be enabled in production.
4. Cross-process locking and transactional updates are not implemented.
5. Multi-process job queue coordination is not proven.
6. Project deletion previously could leave dangling references; new cleanup covers project/job references, but historical data created before this change may still contain stale references.
7. `mov` upload compatibility is limited by magic-byte detection.

## 12. Supabase Verification Limitations

Supabase is not configured in this environment:
- `SUPABASE_URL`: not set
- `SUPABASE_ANON_KEY`: not set
- `SUPABASE_SERVICE_ROLE_KEY`: not set
- `SUPABASE_JWT_SECRET`: not set

No Production or Staging settings were changed. No migrations, RLS changes, auth settings, email templates, redirect URLs, or user records were modified.

Prerequisites for live validation:
- A safe isolated Supabase test environment.
- Supabase project URL and anon key.
- Approved test credentials or a dedicated test tenant.
- Email confirmation and recovery redirect configuration for that environment.

Live authentication success is not claimed.

## 13. Exact Modified Files

- `server/index.mjs`
- `server/projects.mjs`
- `server/store.mjs`
- `public/saas.js`
- `tests/projects.test.mjs`
- `docs/PHASE3_18_SECURITY_MULTI_TENANT_REPORT.md`

Phase 3.18.1 subsequently committed and pushed these changes to GitHub `main` via the connected GitHub integration (see `docs/PHASE3_18_1_DEPLOYMENT_REPORT.md` section 10 for push evidence). No force-push or history rewrite was performed. No deploy, merge, or Supabase change was performed.

## 14. Recommendations for Phase 3.19 and Phase 3.20

Phase 3.19:
- Add an approved isolated Supabase test environment and run live auth lifecycle tests.
- Add CSRF-protected backend auth proxy only if cookie-based sessions are required.
- Add stale-reference repair for historical project and job records.
- Add cross-process coordination design, or document single-process production deployment as the supported mode.

Phase 3.20:
- Add production observability for auth failures, tenant access denials, and job failures.
- Add backup and disaster recovery procedures for filesystem storage.
- Perform dependency and secret scanning in CI.
- Re-run full security regression suite before commercial beta.

## 15. Final Decision

PARTIAL — concrete hardening was implemented and regression tests pass. Tenant isolation, file/media authorization, CSP, atomic writes, and project/job reference cleanup are verified by code and tests. Live Supabase authentication and cross-process safety remain unverified and are documented as limitations. No production security certification or commercial launch readiness is claimed.
