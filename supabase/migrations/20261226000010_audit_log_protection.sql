-- Migration: 20261226000010_audit_log_protection
-- Phase 2.8: Audit log protection (append-only enforcement).
-- Additive only. Does not rewrite migrations 000001..000009.
-- Depends on: 20261226000009_least_privilege_hardening.
-- Status: PREPARED, NOT APPLIED to the real Supabase project in this phase.

-- ============================================================
-- 1. Tighten table grants: audit_logs is append-only.
-- ============================================================
-- authenticated keeps SELECT only (no INSERT/UPDATE/DELETE).
revoke insert, update, delete on table public.audit_logs from authenticated, anon;

-- service_role keeps SELECT + INSERT (trusted backend writes), loses UPDATE/DELETE.
revoke update, delete on table public.audit_logs from service_role;

-- anon has nothing.
revoke all on table public.audit_logs from anon;

-- ============================================================
-- 2. Append-only trigger (defense in depth, applies to every role).
-- ============================================================
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only: % is not allowed', TG_OP
    using errcode = '42501';
end;
$$;

drop trigger if exists audit_logs_prevent_mutation on public.audit_logs;
create trigger audit_logs_prevent_mutation
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- Lock down the trigger function itself.
revoke all on function public.prevent_audit_log_mutation() from public, anon, authenticated;
grant execute on function public.prevent_audit_log_mutation() to service_role;

-- ============================================================
-- End of migration 000010.
-- ============================================================