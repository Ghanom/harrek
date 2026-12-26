# Supabase Architecture for Harrek (prepared, not applied)

Date: 2026-12-26. Branch: phase2/api-auth. Status: PREPARED. Nothing has been applied to any database.

## 1. Project setup requirements (do not apply yet)

- Create a NEW dedicated Supabase project for Harrek. Do not touch the existing project `ddwfeozfkzwhapzgfeay` (it belongs to `Ghanom/kasso-core-engine-dbe7bbbd`).
- Prefer a separate organization/account for independent quotas and pausing. The owner must decide. If the same organization is used, org-level quotas (MAU, egress, storage, edge invocations) are summed across both projects.
- Region: eu-west-1 (to match the existing project) or closer to users.
- Plan: Free plan for now. Do not purchase a paid plan without explicit approval.
- Free plan limits to expect: 500 MB database, 1 GB file storage, 50 MB max upload, 50,000 monthly active users, 5 GB egress, 500,000 edge function calls, 2 active projects per organization, pausing after 7 days of inactivity, no automatic backups, 1 day of logs.
- Before creating: check available project slots and organization permissions. If a new project cannot be created, report the blocker and propose the isolated-schema fallback (Option (a)) for approval.
- Enable email + password auth only. Disable OAuth providers for v1 (Google OAuth is a later release).
- Disable public sign-up if a closed beta is wanted; otherwise allow registration for future customers.
- Create the first Owner account manually after the project exists. Do not reuse the two users from the other application.
- Service-role key and JWT secret stay server-side only. Never commit them.

## 2. Placeholders (fill in after creation)

- Project ref: `<HARREK_SUPABASE_REF>`
- Project URL: `https://<HARREK_SUPABASE_REF>.supabase.co`
- Anon key: `<HARREK_SUPABASE_ANON_KEY>`
- Service role key: `<HARREK_SUPABASE_SERVICE_ROLE_KEY>` (server-side only)
- JWT secret: `<HARREK_SUPABASE_JWT_SECRET>` (server-side only)

Never print or commit real values.

## 3. Proposed database schema

See `supabase/migrations/` for the authoritative SQL. Summary:

Tables:
- tenants (organizations)
- memberships (user <-> organization, with role)
- membership_permissions (explicit Admin permissions)
- projects (belong to an organization)
- project_members (explicit project access for Member/Client)
- job_members (explicit job-level access for Client)
- jobs (durable job record; live state stays in Cloudflare KV)
- brand_kits (one per organization)
- references (project-scoped or explicitly org-wide)
- api_keys (per-client, hashed)
- usage_records
- audit_logs (append-only)

Roles (app_role enum): owner, admin, member, client, internal.

Permission model:
- Owner implicitly holds every permission.
- Admin holds only the rows present in membership_permissions.
- Member and Client hold no org-level permissions; they use project_members and job_members.

Helper functions: has_membership, is_org_owner, is_org_admin (deprecated for access checks), has_permission, is_admin_membership, has_project_access, has_job_access, set_updated_at, bootstrap_owner, prevent_owner_escalation, prevent_last_owner_removal, validate_project_member.

Tenant consistency:
- Composite foreign keys enforce that jobs.project_id, references.project_id and project_members rows belong to the same tenant as their parent.
- project_members and job_members require the user to be a member of the project's or job's organization.

Grants:
- anon: no access to application tables.
- authenticated: least-privilege per table (audit_logs read-only; memberships no update).
- service_role: full access.
- Helper functions executable by authenticated and service_role only; bootstrap and trigger functions service-role only.

Owner bootstrap:
- See docs/OWNER_BOOTSTRAP.md and supabase/bootstrap/owner_bootstrap.sql. Not executed.

Access rules:
- Owner sees all resources in their organization.
- Admin sees organization resources within assigned permissions.
- Member sees only assigned projects and resources.
- Client sees explicitly authorized projects and jobs.
- No user can access another organization's private resources.
- A company Owner sees all company jobs, including those created by other employees.

## 4. RLS policy design

- RLS is enabled on every table.
- The service role bypasses RLS, so the Harrek backend must still filter every query by tenant_id in code. RLS alone does not protect service-role access.
- Tenant isolation comes from has_membership / is_org_admin / has_project_access / has_job_access, all based on auth.uid() and the memberships table.
- Cross-tenant access returns no rows (404 at the API layer, not 403, to avoid leaking existence).
- audit_logs has no insert policy for authenticated users; inserts happen through the service role (backend).

## 5. Environment variable requirements

Backend (Node server and Cloudflare Worker), server-side only:
- SUPABASE_URL
- SUPABASE_ANON_KEY (safe to expose to frontend if needed)
- SUPABASE_SERVICE_ROLE_KEY (never in frontend, never committed)
- SUPABASE_JWT_SECRET (if validating tokens locally)

Development only:
- AUTH_DISABLED=1 (dev/CI only; never in production)
- DEFAULT_TENANT_ID (dev only)

Existing variables remain unchanged: GEMINI_API_KEY, OPENROUTER_API_KEY, CALLBACK_SECRET, ALLOWED_ORIGINS, GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO, etc.

## 6. Migration plan (not applied)

1. Create the dedicated Supabase project (section 1).
2. Fill in the placeholders in section 2 (as Freebuff project secrets / Convex-style env, never in the repo).
3. Run migrations in order using the Supabase CLI or the dashboard SQL editor:
   - 20261226000001_extensions_and_enums.sql
   - 20261226000002_tables.sql
   - 20261226000003_functions.sql
   - 20261226000004_rls.sql
   - 20261226000005_indexes_and_triggers.sql
4. Create the first Owner account manually.
5. Create a default organization and membership for that Owner.
6. Verify RLS with test queries (select as anon, as authenticated user, as service role).
7. Only then wire the Harrek backend to Supabase (separate task, separate approval).

## 7. Rollback plan

- Nothing is applied yet, so rollback is currently trivial: do not run the migrations.
- If a migration fails partway, fix the SQL and re-run from the last successful step. Each statement uses `if not exists` / `create or replace` where possible.
- If a migration must be undone after apply, use the rollback scripts in `supabase/rollbacks/` (to be created alongside each migration when applied).
- Never delete or modify the kasso project's schema, data, auth users, policies, migrations, or storage.

## 8. What stays outside Supabase

- Video files (MP4) stay on GitHub Releases (50 MB upload limit, 1 GB storage).
- Live job state stays in Cloudflare KV and the Node file store.
- Secrets stay in GitHub secrets / Cloudflare env.
- Brand assets over 50 MB stay in existing storage.

## 9. Backend authorization (to be implemented later, not now)

- authenticate(req) resolves a principal (userId or serviceId, tenantId, role) from a Supabase JWT or an API key.
- requireRole(...roles) middleware on routes.
- tenantScope(req) injects tenantId into every query.
- Cross-tenant access returns 404.
- Dev mode keeps a "default" principal when AUTH_DISABLED=1 (dev/CI only).

## 11. Security review (phase 2.3)

- Migration 000006 (security hardening) and 000007 (grants and RLS) layer the fixes on top of migrations 000001-000005 without rewriting them.
- RLS recursion on memberships removed: policies use SECURITY DEFINER helpers only.
- SECURITY DEFINER functions use SET search_path = '' and fully qualified object names.
- Admin is no longer treated as Owner: explicit permission rows required.
- References are project-scoped unless explicitly marked org-wide.
- Tenant consistency enforced by composite foreign keys and triggers.
- Grants and RLS set explicitly (auto-grant ON, auto-RLS OFF in this project).
- Owner bootstrap documented in docs/OWNER_BOOTSTRAP.md (not executed).
- Rollback scripts: supabase/rollbacks/.
- SQL tests: supabase/tests/ (prepared, not executed; no local PostgreSQL available).
- Static tests: tests/supabase-migration-security.test.mjs (run by npm test).

## 10. Verification checklist (before any apply)

- [ ] Dedicated project created and ref recorded as a placeholder.
- [ ] Migrations reviewed and approved.
- [ ] RLS tested with anon, authenticated, and service-role clients.
- [ ] No secrets committed.
- [ ] No changes to the kasso project.
- [ ] Local dev and render workflows still pass.
