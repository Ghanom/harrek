# API Security Report

Date: 2026-12-26. Branch: phase2/api-auth. Repository: Ghanom/harrek.

## Part A — Remotion security patch merge

- Branch: phase2/remotion-semver (commit 89521db, based on main 89521db).
- Diff: only package-lock.json (186 insertions, 231 deletions). No source code or package.json changes.
- Advisory: GHSA-rfgr-cjwv-66j6 (semver ReDoS in range parsing). Fixed by bumping semver 7.5.3 -> 7.8.6 and Remotion 4.0.550 -> 4.0.551 (patch only).
- Verification: npm test 26/26 pass; npm audit --omit=dev: 0 vulnerabilities; check:skills OK; ffmpeg render test 1/1 pass.
- Merge: fast-forward into main locally (89521db). Remote push of the lockfile is pending (240KB; transport limit via integration tool). User should run `git push origin main` from a machine with credentials, or I will retry the push.
- No force push, no audit fix --force, no placeholders.

## Part B — API authentication design

Design document: docs/API_AUTH_DESIGN.md. Covers roles (Owner/Admin/Client/Internal), auth methods (password + bcrypt/Argon2, per-client API keys, service tokens), token storage and revocation, RBAC, tenant isolation, per-user rate limiting, upload restrictions, WebSocket auth, media protection, audit logs, password handling. Implementation plan is phased; minimal version uses only Node crypto (no heavy deps). Dev mode keeps a "default" principal so local dev and CI still work.

## Part C — Security tests

New file: tests/security.test.mjs (21 tests: 6 passing + 15 todo).
Passing (existing controls): active content type rejection (js, html), media path traversal rejection, unknown file rejection, no error leakage, no wildcard CORS.
Todo (future auth): unauthenticated requests, invalid/expired tokens, revoked API keys, unauthorized roles, cross-tenant job/media access, WebSocket auth, rate limiting, oversized upload, magic-byte validation, admin route protection, password storage, API key shown once, audit logging.

## Part D — Delivery

- docs/API_AUTH_DESIGN.md created.
- docs/API_SECURITY_REPORT.md created (this file).
- tests/security.test.mjs created.
- PROJECT_STATUS.md updated (see below).
- Branch: phase2/api-auth (not merged to main; left for review).

## Main safety

Main is safe. Part A merged locally (audit 0). Part B/C/D are design + test scaffolding on a separate branch; no production code changed except tests.

## Open items needing user input

- Push the lockfile change to remote main (run `git push origin main` with credentials).
- Choose password hasher (bcrypt vs Argon2id) and session store (JWT vs server-side).
- Decide on OAuth/SSO in v1 and billing/quotas.
- Whether Cloudflare Access / Zero Trust should front the worker.
- Cloudflare account access for production verification.
- Blender/RunPod access for Cloud3D verification.
