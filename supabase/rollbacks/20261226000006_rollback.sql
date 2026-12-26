-- Rollback: 20261226000006_security_hardening
-- WARNING: destructive. Drops columns and tables added by 000006.

drop trigger if exists project_members_validate on public.project_members;
drop trigger if exists memberships_prevent_last_owner_removal on public.memberships;
drop trigger if exists memberships_prevent_owner_escalation on public.memberships;

drop function if exists public.validate_project_member() cascade;
drop function if exists public.prevent_last_owner_removal() cascade;
drop function if exists public.prevent_owner_escalation() cascade;
drop function if exists public.bootstrap_owner(uuid, text, text) cascade;
drop function if exists public.is_admin_membership(uuid) cascade;
drop function if exists public.has_job_access(text) cascade;
drop function if exists public.has_project_access(uuid) cascade;
drop function if exists public.has_permission(uuid, text) cascade;
drop function if exists public.is_org_admin(uuid) cascade;
drop function if exists public.is_org_owner(uuid) cascade;
-- has_membership and set_updated_at are restored by re-running 000003/000005.

drop table if exists public.job_members cascade;
drop table if exists public.membership_permissions cascade;

-- Restore references project FK to simple form.
alter table public.references drop constraint if exists references_project_tenant_fk;
alter table public.references drop constraint if exists references_org_wide_check;
alter table public.references drop column if exists is_org_wide;

-- Restore jobs project FK to simple form.
alter table public.jobs drop constraint if exists jobs_project_tenant_fk;

-- Restore project_members to original shape.
alter table public.project_members drop constraint if exists project_members_user_tenant_fk;
alter table public.project_members drop constraint if exists project_members_project_tenant_fk;
alter table public.project_members drop constraint if exists project_members_tenant_fk;
alter table public.project_members drop column if exists tenant_id;

-- Drop composite unique keys added by 000006.
alter table public.memberships drop constraint if exists memberships_id_tenant_key;
alter table public.jobs drop constraint if exists jobs_id_tenant_key;
alter table public.projects drop constraint if exists projects_id_tenant_key;

-- Restore simple FKs.
alter table public.jobs
  add constraint jobs_project_id_fkey foreign key (project_id) references public.projects(id) on delete set null;
alter table public.references
  add constraint references_project_id_fkey foreign key (project_id) references public.projects(id) on delete set null;
