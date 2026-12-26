-- Rollback: 20261226000003_functions
drop function if exists public.has_job_access(text);
drop function if exists public.has_project_access(uuid);
drop function if exists public.is_org_admin(uuid);
drop function if exists public.has_membership(uuid);
