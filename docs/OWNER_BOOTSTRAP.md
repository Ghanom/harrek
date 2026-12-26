# Owner Bootstrap (prepared, not executed)

Date: 2026-12-26. Branch: phase2/auth-security-review.

## Goal

Create the first Owner for the Harrek Supabase project without exposing the service-role key and without allowing normal users to self-assign the Owner role.

## Constraints

- Do not execute this procedure now. It runs only after the owner approves the dedicated project and the migrations are applied.
- No hardcoded credentials. The Owner password is set out of band via Supabase Auth.
- The service-role key is never printed, committed, or sent to the frontend.
- Normal users cannot self-assign the Owner role (enforced by RLS and a trigger).

## Procedure (one-time, manual)

1. Create a dedicated Supabase project for Harrek (see docs/SUPABASE_ARCHITECTURE.md section 1).
2. Apply migrations 000001 through 000007 in order.
3. Create the Owner user in Supabase Auth using the dashboard or the admin API from a trusted server. Set a strong password. Record the user id (uuid) and email. Do not reuse users from the kasso project.
4. In the Supabase SQL editor (as postgres), run:

   select public.bootstrap_owner(
     '<OWNER_USER_UUID>'::uuid,
     '<TENANT_NAME>',
     '<TENANT_SLUG>'
   );

   The function is SECURITY DEFINER and executable only by the service role / postgres. It:
   - checks that the auth user exists;
   - refuses if the user already has a membership;
   - refuses if the tenant slug already exists;
   - creates the tenant and the Owner membership with role 'owner'.
5. Sign in as the Owner and grant permissions to any Admin accounts (membership_permissions rows) via the application or SQL.
6. Verify with the queries in supabase/bootstrap/owner_bootstrap.sql.

## How self-assignment is prevented

- memberships_insert RLS policy requires has_permission(tenant_id, 'members.manage'), which is false for Member and Client and requires an explicit grant for Admin.
- The trigger prevent_owner_escalation raises an error if a non-Owner attempts to insert or update a row with role = 'owner'.
- bootstrap_owner is executable only by the service role / postgres (revoked from anon, authenticated, public).

## Rollback

- If bootstrap fails partway, delete the created tenant and membership (service role), then retry. Do not delete the auth user unless intended.
- Full rollback: run supabase/rollbacks/000006_rollback.sql then 000007_rollback.sql (destroys all data).

## What is NOT done by this document

- No project is created. No migration is applied. No Owner account is created.
