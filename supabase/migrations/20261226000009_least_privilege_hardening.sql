-- Migration: 20261226000009_least_privilege_hardening
-- Phase 2.6: Supabase least-privilege hardening.
-- Additive migration: tightens PostgreSQL grants for anon, authenticated, service_role
-- and PUBLIC. Does NOT change any RLS policy, table, or function definition.

-- ---------------------------------------------------------------------------
-- 1. Schema privileges: no role may CREATE objects in public.
-- ---------------------------------------------------------------------------
revoke create on schema public from anon, authenticated, service_role, public;

-- ---------------------------------------------------------------------------
-- 2. Tables: revoke everything, then grant only what RLS + design require.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on table public.%I from anon, authenticated, service_role, public', t);
  end loop;
end $$;

-- authenticated: per-table grants aligned with the existing RLS policies.
grant select, insert, update, delete on public.api_keys to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert, update on public.brand_kits to authenticated;
grant select, insert, delete on public.job_members to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;
grant select, insert, delete on public.membership_permissions to authenticated;
grant select, insert, update, delete on public.memberships to authenticated;
grant select, insert, delete on public.project_members to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.references to authenticated;
grant select, update on public.tenants to authenticated;
grant select on public.usage_records to authenticated;

-- service_role: full DML on every application table (trusted backend).
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end $$;

-- anon: no table privileges at all (defense in depth).
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Sequences: revoke all privileges (none currently exist in public).
-- ---------------------------------------------------------------------------
do $$
declare s text;
begin
  for s in select sequence_name from information_schema.sequences where sequence_schema = 'public' loop
    execute format('revoke all on sequence public.%I from anon, authenticated, service_role, public', s);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Functions: revoke EXECUTE from PUBLIC/anon everywhere, then grant
--    explicitly to the roles that actually need each function.
-- ---------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated', f.proname, f.args);
  end loop;
end $$;

-- authenticated needs the RLS helper functions (used inside policies).
grant execute on function public.has_job_access(text) to authenticated;
grant execute on function public.has_membership(uuid) to authenticated;
grant execute on function public.has_permission(uuid, text) to authenticated;
grant execute on function public.has_project_access(uuid) to authenticated;
grant execute on function public.is_admin_membership(uuid) to authenticated;
grant execute on function public.is_org_admin(uuid) to authenticated;
grant execute on function public.is_org_owner(uuid) to authenticated;

-- service_role executes every function (trusted backend + bootstrap_owner).
do $$
declare f record;
begin
  for f in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('grant execute on function public.%I(%s) to service_role', f.proname, f.args);
  end loop;
end $$;

-- bootstrap_owner stays service_role-only (no grant to authenticated/anon above).

-- ---------------------------------------------------------------------------
-- 5. Default privileges: keep future objects from being world-readable.
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on types from public, anon, authenticated;
