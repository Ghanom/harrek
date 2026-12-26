-- Migration: 20261226000011_owner_bootstrap_hardening
-- Phase 2.8: One-time, concurrency-safe Owner bootstrap with audit logging.
-- Additive only. Replaces public.bootstrap_owner via CREATE OR REPLACE (same
-- signature/return type, so grants are preserved; re-asserted below).
-- Depends on: 20261226000010_audit_log_protection.
-- Status: PREPARED, NOT APPLIED to the real Supabase project in this phase.

-- ============================================================
-- 1. Hardened bootstrap_owner
-- ============================================================
create or replace function public.bootstrap_owner(
  p_user_id uuid,
  p_tenant_name text,
  p_tenant_slug text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_name text;
  v_slug text;
begin
  -- Concurrency safety: serialize ALL bootstrap attempts with a transaction-
  -- level advisory lock. The lock is released automatically at commit/rollback.
  -- This makes the "no existing owner" check + creation atomic across sessions.
  perform pg_advisory_xact_lock(987654321::bigint);

  -- Required parameters.
  if p_user_id is null or p_tenant_name is null or p_tenant_slug is null then
    raise exception 'all bootstrap parameters are required'
      using errcode = '22023';
  end if;

  -- Validate tenant name: reject NULL/empty/whitespace-only.
  v_name := btrim(p_tenant_name);
  if v_name = '' or length(v_name) > 200 then
    raise exception 'tenant name must be non-empty after trim and at most 200 characters'
      using errcode = '22023';
  end if;

  -- Validate slug: lowercase alphanumeric with hyphens, no leading/trailing
  -- hyphen, no consecutive hyphens, length 1..63.
  v_slug := btrim(p_tenant_slug);
  if v_slug = '' or length(v_slug) > 63
     or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'tenant slug must be lowercase alphanumeric with single hyphens, 1..63 chars, no leading/trailing hyphen'
      using errcode = '22023';
  end if;

  -- The Auth user must already exist.
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user does not exist; create it via Supabase Auth first'
      using errcode = '23503';
  end if;

  -- One-time guard: ANY existing owner membership blocks another bootstrap.
  if exists (select 1 from public.memberships m where m.role = 'owner'::public.app_role) then
    raise exception 'bootstrap already completed: an owner membership already exists'
      using errcode = '23505';
  end if;

  -- The requested user must not already have a membership.
  if exists (select 1 from public.memberships m where m.user_id = p_user_id) then
    raise exception 'user already has a membership; bootstrap is one-time'
      using errcode = '23505';
  end if;

  -- Duplicate slug (also enforced by the unique constraint).
  if exists (select 1 from public.tenants t where t.slug = v_slug) then
    raise exception 'tenant slug already exists'
      using errcode = '23505';
  end if;

  -- Atomic creation: tenant + owner membership + audit event in one transaction.
  insert into public.tenants (name, slug)
    values (v_name, v_slug)
    returning id into v_tenant_id;

  insert into public.memberships (user_id, tenant_id, role)
    values (p_user_id, v_tenant_id, 'owner'::public.app_role);

  -- Audit event (append-only). If this fails, the whole bootstrap rolls back.
  insert into public.audit_logs (tenant_id, actor_user_id, role, action, resource_type, resource_id, result, metadata)
    values (
      v_tenant_id,
      p_user_id,
      'owner',
      'owner.bootstrap',
      'tenant',
      v_tenant_id::text,
      'success',
      jsonb_build_object('tenant_name', v_name, 'tenant_slug', v_slug)
    );

  return v_tenant_id;
end;
$$;

-- ============================================================
-- 2. Re-assert grants (preserved by CREATE OR REPLACE, verified here).
-- ============================================================
revoke all on function public.bootstrap_owner(uuid, text, text) from public, anon, authenticated;
grant execute on function public.bootstrap_owner(uuid, text, text) to service_role;

-- ============================================================
-- End of migration 000011.
-- ============================================================