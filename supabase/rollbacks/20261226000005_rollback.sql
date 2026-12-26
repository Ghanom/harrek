-- Rollback: 20261226000005_indexes_and_triggers
drop trigger if exists brand_kits_set_updated_at on public.brand_kits;
drop trigger if exists jobs_set_updated_at on public.jobs;
drop trigger if exists projects_set_updated_at on public.projects;
drop trigger if exists tenants_set_updated_at on public.tenants;
drop function if exists public.set_updated_at();
drop index if exists audit_logs_created_at_idx;
drop index if exists audit_logs_tenant_idx;
drop index if exists usage_records_tenant_idx;
drop index if exists api_keys_hash_idx;
drop index if exists api_keys_tenant_idx;
drop index if exists jobs_created_by_idx;
drop index if exists jobs_project_idx;
drop index if exists jobs_tenant_idx;
drop index if exists project_members_user_idx;
drop index if exists project_members_project_idx;
drop index if exists projects_tenant_idx;
drop index if exists memberships_tenant_idx;
drop index if exists memberships_user_idx;
