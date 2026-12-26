# Owner Bootstrap Security Audit (Phase 2.7)

Date: 2026-12-26. Branch: `phase2/owner-bootstrap-audit`.
Target Supabase project: `qjalnbpazbsvszpvqoou` (PostgreSQL 17.12).
Base branch: `phase2/supabase-least-privilege` at commit `08664b0`.
This phase is READ-ONLY against the real Supabase database. No Owner was created. `bootstrap_owner` was NOT executed on the real database.

## 1. Actual deployed function review

Deployed definition (from `pg_get_functiondef`, project `qjalnbpazbsvszpvqoou`):

```sql
CREATE OR REPLACE FUNCTION public.bootstrap_owner(p_user_id uuid, p_tenant_name text, p_tenant_slug text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant_id uuid;
begin
  if p_user_id is null or p_tenant_name is null or p_tenant_slug is null then
    raise exception 'all bootstrap parameters are required';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user does not exist; create it via Supabase Auth first';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = p_user_id) then
    raise exception 'user already has a membership; bootstrap is one-time';
  end if;
  if exists (select 1 from public.tenants t where t.slug = p_tenant_slug) then
    raise exception 'tenant slug already exists';
  end if;
  insert into public.tenants (name, slug)
    values (p_tenant_name, p_tenant_slug)
    returning id into v_tenant_id;
  insert into public.memberships (user_id, tenant_id, role)
    values (p_user_id, v_tenant_id, 'owner'::public.app_role);
  return v_tenant_id;
end;
$function$
```

Metadata:
- Owner: `postgres`
- `SECURITY DEFINER`: true
- `search_path`: `""` (empty)
- `proacl`: `{postgres=X/postgres, service_role=X/postgres}` (EXECUTE only for `postgres` and `service_role`)
- Arguments: `p_user_id uuid, p_tenant_name text, p_tenant_slug text` (no defaults)
- Return type: `uuid`

Logic summary: validates required params, requires the auth user to exist, refuses if that user already has any membership, refuses if the slug is taken, then creates the tenant and an `owner` membership in one function body, returning the new tenant id.

## 2. Repository versus deployed comparison

The repository copy lives in `supabase/migrations/20261226000006_security_hardening.sql`.
A token-level diff shows differences only in:
- keyword casing (`create` vs `CREATE`, etc.),
- the dollar-quote tag (`$$` vs `$function$`),
- `set search_path = ''` vs `SET search_path TO ''`.

No semantic difference was found. Function body, guards, grants metadata and search_path match. Verdict: IDENTICAL (semantically).

## 3. Security findings

| # | Requirement | Result | Evidence |
|---|---|---|---|
| 1 | Only `service_role` can execute | PASS | `has_function_privilege` on real DB: anon=false, authenticated=false, service_role=true. `proacl` only postgres + service_role. |
| 2 | Target user must already exist in `auth.users` | PASS | Function checks `exists (select 1 from auth.users where id = p_user_id)` and raises otherwise. Verified on local DB with nonexistent UUID. |
| 3 | Cannot be called by ordinary authenticated user | PASS | Execute revoked from authenticated (real DB + local test). Local test: `permission denied for function bootstrap_owner`. |
| 4 | Cannot create unauthorized second Owner (repeated calls / second tenant / existing owner) | RISK | Repeated call with same user is blocked (`user already has a membership`). Duplicate slug is blocked. But there is no global "first bootstrap only" guard: a service_role caller can create additional owners/tenants. Also an existing owner can grant `owner` to others via `memberships` (intended). Rely on operational discipline + service_role protection. |
| 5 | Initial Owner assigned to intended tenant | PASS | Tenant created from provided name/slug; membership uses the returned tenant id. Verified locally: role=`owner`, tenant exists. |
| 6 | Tenant and Owner membership creation atomic (single transaction) | PASS | PL/pgSQL function, no `EXCEPTION` block. Failure injection on disposable PG proved rollback. |
| 7 | Failed execution leaves no partial tenant or membership | PASS | Failure-injection tests: after injected failure, tenant and membership counts unchanged. |
| 8 | Owner privileges cannot be self-assigned via another API path | PASS (with notes) | `memberships_insert`/`memberships_update` policies require `has_permission(tenant_id,'members.manage')` AND (`role <> 'owner' OR is_org_owner(tenant_id)`). `prevent_owner_escalation` trigger raises if a non-owner authenticated user (`auth.uid() is not null` and not `is_org_owner`) sets role to owner. Grants: authenticated has INSERT/UPDATE on memberships, and INSERT/DELETE/SELECT on membership_permissions, but insert policy requires `is_admin_membership` and `members.manage`. Trigger functions are SECURITY DEFINER. Note: when `auth.uid() is null` (service_role context) the trigger allows owner creation; that is the intended trusted path. |
| 9 | Bootstrap does not expose secrets | PASS | Error messages are generic. No secrets in default args, comments, or function body. Repo SQL contains no credentials. |
| 10 | Operation is auditable | FAIL (RISK) | `bootstrap_owner` does NOT write a row to `audit_logs`. An auditor cannot tell from `audit_logs` who became the first Owner. Mitigation: backend/operator must record tenant id + user id + timestamp, or a later migration should add an `audit_logs` insert to the function. |

Additional observations:
- `prevent_owner_escalation` and `prevent_last_owner_removal` triggers are present on `memberships` (real DB), enabled.
- `bootstrap_owner` performs no validation that `p_tenant_name`/`p_tenant_slug` are non-empty. Low risk (data quality), but worth noting.
- `prevent_last_owner_removal` only blocks when `auth.uid() is not null`; service_role can remove the last owner. Intended for trusted backend, but means a service_role compromise can delete all owners.

## 4. Bootstrap test results (disposable PostgreSQL 19, real Postgres)

Environment: embedded PostgreSQL 19.0 on 127.0.0.1:54321, all migrations through 000009 applied locally (grants hardened to match real project). Auth users created directly in `auth.users`. Tests executed as real roles via `SET ROLE`.

Results (21 tests, all PASS):
- anon cannot execute `bootstrap_owner` -> permission denied.
- authenticated cannot execute `bootstrap_owner` -> permission denied.
- null parameter rejected -> `all bootstrap parameters are required`.
- nonexistent auth user rejected -> `auth user does not exist; create it via Supabase Auth first`.
- first valid bootstrap -> returns tenant id; tenant + owner membership created.
- repeated bootstrap (same user) rejected -> `user already has a membership; bootstrap is one-time`.
- duplicate slug (different user) rejected -> `tenant slug already exists`.
- admin cannot insert an `owner` membership -> blocked by RLS/trigger.
- admin cannot update a membership to `owner` -> blocked by RLS/trigger.
- owner cannot delete the last owner -> `cannot remove the last owner of an organization`.
- atomicity: injected failure during tenant creation -> function raises; counts unchanged.
- atomicity: injected failure during membership creation -> function raises; counts unchanged.
- audit_logs: service_role can UPDATE -> YES (unprotected).
- audit_logs: service_role can DELETE -> YES (unprotected).
- cleanup: `auth.users`=0, `tenants`=0, `memberships`=0.

No simulated test was used; all tests ran against a real PostgreSQL instance with real roles and RLS.

## 5. Atomicity and idempotency results

- Atomicity PASS: failure injection (triggers raising mid-function) proved that a failed `bootstrap_owner` call leaves 0 new tenants and 0 new memberships. The function has no exception handler that swallows partial work; the caller's transaction aborts and rolls back.
- Idempotency PASS for the same user and the same slug. Not idempotent across different users/slugs by design (creates a new tenant + owner); this is the "unauthorized second Owner" RISK noted above.

## 6. Audit log protection recommendations

Current state (real DB): `audit_logs` grants are `DELETE,INSERT,SELECT,UPDATE` for service_role and `SELECT` for authenticated.

Risk: service_role (and therefore any compromised trusted backend) can UPDATE or DELETE audit history, defeating non-repudiation.

Recommendation (for a later authorized migration; NOT applied in this phase):
- Option A (minimal): revoke UPDATE and DELETE on `audit_logs` from service_role; keep INSERT and SELECT.
- Option B (defense in depth): add a `BEFORE UPDATE OR DELETE` trigger that raises an exception unconditionally, regardless of role, so even service_role/postgres cannot mutate history through normal DML. Keep a separate, explicitly privileged maintenance path only if ever required.

A draft implementing Option A + Option B is provided at `supabase/proposed/20261226000010_audit_log_protection_PROPOSED_NOT_APPLIED.sql`. It is marked NOT APPLIED and was syntax-validated on disposable PostgreSQL only. It was NOT applied to Supabase.

## 7. Exact procedure required for the first Owner (later, after explicit authorization)

Prerequisites:
- Migrations 000001-000009 applied to the dedicated project (done).
- No Owner exists yet (verified: `tenants`=0, `memberships`=0, `auth.users`=0).
- Service-role credentials available only in a trusted environment (never in frontend or git).

Steps:
1. Create the Owner user in Supabase Auth (dashboard or admin API) with a strong password. Record the user id (uuid) and email. Do not reuse users from other projects.
2. Connect to the dedicated project with the service-role/postgres connection:
   - Host: `aws-1-eu-west-1.pooler.supabase.com`, port `5432`, database `postgres`, user `postgres.<project-ref>`, SSL required.
3. Run (replace placeholders with real values; do not hardcode passwords):

   ```sql
   select public.bootstrap_owner(
     '<OWNER_USER_UUID>'::uuid,
     '<TENANT_NAME>',
     '<TENANT_SLUG>'
   );
   ```

   Expected: returns the new tenant UUID. The function runs as one transaction; on any error nothing is created.
4. Verify:

   ```sql
   select id, name, slug from public.tenants;
   select user_id, tenant_id, role from public.memberships;
   select public.is_org_owner((select id from public.tenants limit 1));
   ```

   The last query must return `true` when run as the Owner (with their JWT) or via a membership check.
5. Record the tenant id, user id, and timestamp out of band (audit log is not written by the function).
6. Sign in as the Owner and grant permissions to any Admin accounts via `membership_permissions`.

Rollback (if bootstrap fails partway): the function is atomic, so a failure leaves no partial data. If a partial state ever exists, delete the created tenant and membership as service_role, then retry. Do not delete the auth user unless intended.

## 8. Final recommendation

READY to create the first Owner: core bootstrap controls pass (execution restricted to service_role, auth user required, idempotent per user/slug, atomic, no partial writes, owner self-assignment blocked via RLS + trigger, no secrets exposed).

NOT READY for full auditability: `bootstrap_owner` does not write an `audit_logs` row, and service_role can still UPDATE/DELETE `audit_logs`. Proceed only if the operator records the bootstrap result out of band and applies the audit-log protection migration in a later authorized phase.

## What was committed

- Branch `phase2/owner-bootstrap-audit` created from `phase2/supabase-least-privilege` (`08664b0`) and pushed.
- `docs/OWNER_BOOTSTRAP_AUDIT.md` (this report).
- `supabase/proposed/20261226000010_audit_log_protection_PROPOSED_NOT_APPLIED.sql` (draft, NOT applied).

## What was NOT done

- No Owner account created.
- `bootstrap_owner` NOT executed on the real Supabase database (not even a test call).
- No modification to the real Supabase database (read-only inspection only).
- No backend connected, no deploy, no merge to `main`.
- No old project (`ddwfeozfkzwhapzgfeay`) touched.
- No rollback scripts run on the real database.
- No new migration applied to Supabase (the proposed file is a draft only).
- No secrets printed, logged, committed, or quoted.

STOP. Waiting for explicit authorization before creating the first Owner or applying any migration.
