# API Security Report

Date: 2026-12-26. Branch: phase2/api-auth. Repository: Ghanom/harrek.

## Part A — Remotion security patch merge

- Branch: phase2/remotion-semver (commit 89521db, based on main c233a0f).
- Diff: only package-lock.json (semver 7.5.3 -> 7.8.6, Remotion 4.0.550 -> 4.0.551). No source code or package.json changes.
- Advisory: GHSA-rfgr-cjwv-66j6 (semver ReDoS in range parsing). Fixed by bumping semver to 7.8.6 and Remotion to 4.0.551 (patch only).
- Verification: npm test 26/26 pass; npm audit --omit=dev: 0 vulnerabilities; check:skills OK; ffmpeg render test 1/1 pass.
- Merge: fast-forward into main locally (89521db), then lockfile push committed as 523c5a6. Main is now at 523c5a6 and synced with origin/main. Audit: 0 vulnerabilities.
- No force push, no audit fix --force, no placeholders.

## Part B — API authentication design

Design document: docs/API_AUTH_DESIGN.md (revised). Covers three Supabase options, recommended dedicated project, proposed schema (tenants, memberships, projects, jobs, brand_kits, references, api_keys, audit_logs) with RLS, resources that stay outside Supabase (video files on GitHub Releases, live job state in Cloudflare KV), roles, auth methods, tenant isolation, rate limiting, uploads, WebSocket auth, media protection, audit logs, implementation plan, open questions. Implementation plan is phased; minimal version uses Supabase Auth + Supabase client. Dev mode keeps a "default" principal so local dev and CI still work.

## Part C — Security tests

New file: tests/security.test.mjs (21 tests: 6 passing + 15 todo).
New file: tests/supabase-migration-security.test.mjs (static checks for the Supabase security migrations).
Passing (existing controls): active content type rejection (js, html), media path traversal rejection, unknown file rejection, no error leakage, no wildcard CORS.
Todo (future auth): unauthenticated requests, invalid/expired tokens, revoked API keys, unauthorized roles, cross-tenant job/media access, WebSocket auth, rate limiting, oversized upload, magic-byte validation, admin route protection, password storage, API key shown once, audit logging.

## Part D — Delivery

- docs/API_AUTH_DESIGN.md created (revised for Supabase).
- docs/API_SECURITY_REPORT.md updated (this file).
- tests/security.test.mjs created (full file).
- Branch: phase2/api-auth (not merged to main; left for review).

## Supabase assessment note

A Supabase project already exists (ddwfeozfkzwhapzgfeay) but belongs to a different app (kasso-core-engine). It has no tenant model, no API keys, no audit table. Harrek has zero Supabase code. See docs/API_AUTH_DESIGN.md section 3 for the three options and section 4 for the recommendation. No Supabase code, schema, or policy has been changed.

## Main safety

Main is safe at 523c5a6. Part A merged and pushed (audit 0). Part B/C/D are design + test scaffolding on a separate branch; no production code changed except tests. npm test: 47 + static migration checks (see tests/supabase-migration-security.test.mjs), 0 fail. npm audit --omit=dev: 0 vulnerabilities. check:skills: OK.

## Open items needing user input

- Choose Supabase option: (a) separate schema in existing project, (b) new dedicated project (recommended), or (c) no Supabase.
- If (b): same organization as kasso, or separate organization/account.
- Region for the new project.
- Email + password only in v1, or OAuth (Google) too.
- Whether Cloudflare Access / Zero Trust should front the worker.
- Billing/plan tiers and quotas.
- Cloudflare account access for production verification.
- Blender/RunPod access for Cloud3D verification.
