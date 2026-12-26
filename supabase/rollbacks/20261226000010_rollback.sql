-- Rollback: 20261226000010_audit_log_protection
-- Reverses the audit-log append-only protection (restore pre-000010 grant state).

drop trigger if exists audit_logs_prevent_mutation on public.audit_logs;
drop function if exists public.prevent_audit_log_mutation() cascade;

-- Restore grants to the 000009 least-privilege baseline (service_role full DML).
grant update, delete on table public.audit_logs to service_role;
-- authenticated stays SELECT-only (unchanged by 000010).