-- PROPOSED / DRAFT MIGRATION — NOT APPLIED (Phase 2.7 audit recommendation)
-- File: supabase/proposed/20261226000010_audit_log_protection_PROPOSED_NOT_APPLIED.sql
-- Status: DRAFT ONLY. Do NOT apply to any database without separate explicit authorization.
-- Purpose: Protect audit_logs history from UPDATE/DELETE even by service_role, while
--          preserving INSERT (trusted backend) and SELECT (auditors/owners).
--
-- Rationale (Phase 2.7):
--   - audit_logs is documented as append-only.
--   - After Phase 2.6, service_role still holds DELETE,INSERT,SELECT,UPDATE on audit_logs.
--   - A compromised trusted backend (or any service_role caller) can tamper with or
--     erase audit history, defeating non-repudiation.
--
-- Proposed approach (choose one, or both):
--   Option A (recommended, minimal): revoke UPDATE and DELETE from service_role on
--     audit_logs. Keep INSERT and SELECT. Trusted backend writes via INSERT only.
--   Option B (defense in depth): keep grants but add a BEFORE UPDATE OR DELETE trigger
--     that raises an exception unconditionally (regardless of role), so even
--     service_role/postgres cannot modify history through normal DML. Provide a
--     separate, explicitly privileged maintenance path only if ever needed.
--
-- This draft implements Option A + Option B (belt and braces). Review before use.

-- Option A: tighten grants
revoke update, delete on table public.audit_logs from service_role;

-- Option B: append-only trigger
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only: % is not allowed', TG_OP;
end;
$$;

drop trigger if exists audit_logs_prevent_mutation on public.audit_logs;
create trigger audit_logs_prevent_mutation
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- Lock down the trigger function itself
revoke all on function public.prevent_audit_log_mutation() from public, anon, authenticated;
grant execute on function public.prevent_audit_log_mutation() to service_role;

-- NOTE: If a future, explicitly authorized maintenance operation needs to correct
-- audit history, it must run as a superuser with the trigger temporarily disabled
-- (or via a dedicated SECURITY DEFINER function added in a later migration).
-- That is intentionally out of scope for this draft.
