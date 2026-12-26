# Supabase Security Review Report

Date: 2026-12-26. Branch: phase2/auth-security-review (based on phase2/api-auth at 4d39ed4).
Repository: Ghanom/harrek. Supabase project: qjalnbpazbsvszpvqoou (dedicated, empty, not modified).

## 1. Scope and constraints honored

- No migration applied to Supabase. No Owner account created. No production code changed. No deploy. Old project ddwfeozfkzwhapzgfeay not touched. Nothing merged into main.
- No secrets printed or committed.
- Existing migrations 000001-000005 were not rewritten; fixes are layered in new migrations 000006 and 000007. Reason: preserves the reviewed history and keeps each migration append-only.

## 2. Security issues found and fixed

1. RLS recursion on memberships: policies queried public.memberships inside their own USING/WITH CHECK. Fixed by routing all membership checks through SECURITY DEFINER helpers (has_membership, is_org_owner, has_permission).
2. SECURITY DEFINER functions lacked a safe search_path and qualified object names. Fixed: SET search_path = '' and fully qualified references (public.memberships, auth.uid(), public.app_role casts).
3. Admin was treated as Owner (is_org_admin included admin in broad access). Fixed: new has_permission(t, perm) returns true for Owner always and for Admin only when an explicit membership_permissions row grants that permission. is_org_admin is retained as a role predicate only and is no longer used for resource access.
4. Project-level reference isolation missing. Fixed: references.is_org_wide flag (must match project_id is null) and RLS that shows a project reference only to users with project access; org-wide references only when explicitly marked and the user is an org member.
5. Tenant consistency not enforced. Fixed: composite foreign keys (jobs, references, project_members) tied to projects(id, tenant_id); project_members and job_members require the user to be a member of the organization; triggers validate inserts.
6. Grants not set explicitly (auto-grant ON, auto-RLS OFF in this project). Fixed: migration 000007 revokes anon access, grants least-privilege to authenticated, full access to service_role, and restricts function EXECUTE.
7. Owner self-assignment possible. Fixed: prevent_owner_escalation and prevent_last_owner_removal triggers plus RLS policies that require members.manage and block non-Owners from granting owner.
8. No Owner bootstrap procedure. Fixed: bootstrap_owner SECURITY DEFINER function (service-role only) plus docs/OWNER_BOOTSTRAP.md. Not executed.

## 3. Permission model (summary)

Permission keys: members.read/manage, projects.read_all/manage, jobs.read_all/manage, brand.manage, references.read_all/manage, api_keys.manage, usage.read, audit.read, settings.manage.

- Owner: all permissions implicitly.
- Admin: only granted rows in membership_permissions.
- Member: no org-level permissions; access via project_members.
- Client: no org-level permissions; access via project_members and job_members.

## 4. Files changed

New:
- supabase/migrations/20261226000006_security_hardening.sql
- supabase/migrations/20261226000007_grants_and_rls.sql
- supabase/rollbacks/20261226000001_rollback.sql ... 20261226000007_rollback.sql
- supabase/bootstrap/owner_bootstrap.sql
- supabase/tests/00_harness.sql, 01_rls_access_matrix.sql, README.md
- tests/supabase-migration-security.test.mjs
- docs/OWNER_BOOTSTRAP.md
- docs/SUPABASE_SECURITY_REVIEW.md

Updated:
- docs/SUPABASE_ARCHITECTURE.md
- docs/API_SECURITY_REPORT.md

## 5. Security issues fixed (count)

8 (listed in section 2).

## 6. Remaining security risks

- Service role bypasses RLS: backend tenant scoping must be enforced in code. Not yet implemented (backend wiring is a separate task).
- No automatic backups on the free plan; point-in-time recovery unavailable.
- Project pausing after 7 days of inactivity (free plan).
- SQL injection risk in future backend code if queries are built unsafely; use parameterized queries.
- Admin permission grants are manual in v1; a management UI is a later task.
- No virus scanning or magic-byte validation on uploads yet (existing Phase 2 note).
- Audit log integrity relies on append-only convention; no DB-level immutability policy beyond no authenticated insert.
- Local SQL tests were not executed (no PostgreSQL available in this environment).

## 7. Test results

- npm test: 61 tests total, 46 pass, 15 todo, 0 fail. (Previously 47 tests: 32 pass + 15 todo. New static migration checks: 14 pass.)
- npm run check:skills: OK.
- Node syntax check (server/*.mjs, cloud3d/*.mjs, lib/*.mjs, scripts/*.mjs): OK.
- npm audit --omit=dev: 5 moderate (pre-existing semver/Remotion advisory on this branch's base; main already has the fix at 523c5a6). Not introduced by this change.
- Local SQL tests (supabase/tests/): prepared, not executed (no local PostgreSQL). To be run against the real project after approval.
- Simulated/static tests (tests/supabase-migration-security.test.mjs): executed and passing.

## 8. Migration execution order

1. 20261226000001_extensions_and_enums.sql
2. 20261226000002_tables.sql
3. 20261226000003_functions.sql
4. 20261226000004_rls.sql
5. 20261226000005_indexes_and_triggers.sql
6. 20261226000006_security_hardening.sql
7. 20261226000007_grants_and_rls.sql

Requires PostgreSQL 15+ (composite ON DELETE SET NULL (column)).

## 9. Rollback instructions

- Nothing is applied yet, so rollback is currently trivial: do not run the migrations.
- If applied and a rollback is needed, run the rollback scripts in reverse order:
  000007, 000006, 000005, 000004, 000003, 000002, 000001.
  Scripts are in supabase/rollbacks/. They are destructive (drop data).
- Re-running migrations is not guaranteed to be safe with IF NOT EXISTS alone; the new migrations use drop-if-exists before create and guarded constraint additions. See supabase/migrations/ comments.
- Never roll back by modifying the kasso project.

## 10. What still needs the owner's approval

1. Confirm Option (b) (dedicated project) and organization choice (existing "Kasso Bot" org vs separate).
2. Approve applying migrations 000001-000007 to project qjalnbpazbsvszpvqoou.
3. Approve creating the first Owner account and running bootstrap_owner.
4. Approve wiring the Harrek backend to Supabase (separate task, separate approval).

## 11. What was NOT done

- No migration applied. No Owner account created. No production code changed. No deploy. No merge to main.
- Local SQL tests not executed (no PostgreSQL in this environment).
