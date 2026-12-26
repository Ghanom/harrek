-- Rollback: 20261226000007_grants_and_rls
-- WARNING: destructive. Run only to undo migration 000007.
-- Restores the legacy (pre-review) policies and re-grants are not re-applied.

drop policy if exists audit_logs_select on public.audit_logs;
drop policy if exists usage_records_insert on public.usage_records;
drop policy if exists usage_records_select on public.usage_records;
drop policy if exists api_keys_all on public.api_keys;
drop policy if exists references_delete on public.references;
drop policy if exists references_update on public.references;
drop policy if exists references_insert on public.references;
drop policy if exists references_select on public.references;
drop policy if exists brand_kits_update on public.brand_kits;
drop policy if exists brand_kits_insert on public.brand_kits;
drop policy if exists brand_kits_select on public.brand_kits;
drop policy if exists job_members_delete on public.job_members;
drop policy if exists job_members_insert on public.job_members;
drop policy if exists job_members_select on public.job_members;
drop policy if exists jobs_delete on public.jobs;
drop policy if exists jobs_update on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_select on public.jobs;
drop policy if exists project_members_delete on public.project_members;
drop policy if exists project_members_insert on public.project_members;
drop policy if exists project_members_select on public.project_members;
drop policy if exists projects_delete on public.projects;
drop policy if exists projects_update on public.projects;
drop policy if exists projects_insert on public.projects;
drop policy if exists projects_select on public.projects;
drop policy if exists membership_permissions_delete on public.membership_permissions;
drop policy if exists membership_permissions_insert on public.membership_permissions;
drop policy if exists membership_permissions_select on public.membership_permissions;
drop policy if exists memberships_delete on public.memberships;
drop policy if exists memberships_insert on public.memberships;
drop policy if exists memberships_select on public.memberships;
drop policy if exists tenants_update on public.tenants;
drop policy if exists tenants_select on public.tenants;
