-- Migration: 20261226000007_grants_and_rls
-- Purpose: Explicit GRANT/REVOKE and redefined RLS policies that:
--          - remove recursive self-references on public.memberships;
--          - enforce the permission model (Admin is not treated as Owner);
--          - enforce project-level reference isolation;
--          - enforce tenant consistency at the policy layer.
-- Status: PREPARED, NOT APPLIED.
-- Depends on: 20261226000006_security_hardening.

-- ============================================================
-- 1. RLS enabled on every application table (idempotent)
-- ============================================================
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_permissions enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.jobs enable row level security;
alter table public.job_members enable row level security;
alter table public.brand_kits enable row level security;
alter table public.references enable row level security;
alter table public.api_keys enable row level security;
alter table public.usage_records enable row level security;
alter table public.audit_logs enable row level security;

-- ============================================================
-- 2. Explicit grants (auto-grant is ON in this project; we override)
-- ============================================================

-- anon: no access to application tables.
revoke all on table public.tenants from anon;
revoke all on table public.memberships from anon;
revoke all on table public.membership_permissions from anon;
revoke all on table public.projects from anon;
revoke all on table public.project_members from anon;
revoke all on table public.jobs from anon;
revoke all on table public.job_members from anon;
revoke all on table public.brand_kits from anon;
revoke all on table public.references from anon;
revoke all on table public.api_keys from anon;
revoke all on table public.usage_records from anon;
revoke all on table public.audit_logs from anon;

-- authenticated: least-privilege base grants; RLS narrows rows.
grant select, update on table public.tenants to authenticated;
grant select, insert, delete on table public.memberships to authenticated;
grant select, insert, delete on table public.membership_permissions to authenticated;
grant select, insert, update, delete on table public.projects to authenticated;
grant select, insert, delete on table public.project_members to authenticated;
grant select, insert, update, delete on table public.jobs to authenticated;
grant select, insert, delete on table public.job_members to authenticated;
grant select, insert, update on table public.brand_kits to authenticated;
grant select, insert, update, delete on table public.references to authenticated;
grant select, insert, update, delete on table public.api_keys to authenticated;
grant select, insert on table public.usage_records to authenticated;
grant select on table public.audit_logs to authenticated;

-- service_role: full access (bypasses RLS anyway, but explicit).
grant all on table public.tenants to service_role;
grant all on table public.memberships to service_role;
grant all on table public.membership_permissions to service_role;
grant all on table public.projects to service_role;
grant all on table public.project_members to service_role;
grant all on table public.jobs to service_role;
grant all on table public.job_members to service_role;
grant all on table public.brand_kits to service_role;
grant all on table public.references to service_role;
grant all on table public.api_keys to service_role;
grant all on table public.usage_records to service_role;
grant all on table public.audit_logs to service_role;

-- Function privileges: helpers usable by authenticated (for RLS), service_role, not anon.
revoke all on function public.has_membership(uuid) from public, anon;
revoke all on function public.is_org_owner(uuid) from public, anon;
revoke all on function public.is_org_admin(uuid) from public, anon;
revoke all on function public.has_permission(uuid, text) from public, anon;
revoke all on function public.is_admin_membership(uuid) from public, anon;
revoke all on function public.has_project_access(uuid) from public, anon;
revoke all on function public.has_job_access(text) from public, anon;
revoke all on function public.bootstrap_owner(uuid, text, text) from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.prevent_owner_escalation() from public, anon, authenticated;
revoke all on function public.prevent_last_owner_removal() from public, anon, authenticated;
revoke all on function public.validate_project_member() from public, anon, authenticated;

grant execute on function public.has_membership(uuid) to authenticated, service_role;
grant execute on function public.is_org_owner(uuid) to authenticated, service_role;
grant execute on function public.is_org_admin(uuid) to authenticated, service_role;
grant execute on function public.has_permission(uuid, text) to authenticated, service_role;
grant execute on function public.is_admin_membership(uuid) to authenticated, service_role;
grant execute on function public.has_project_access(uuid) to authenticated, service_role;
grant execute on function public.has_job_access(text) to authenticated, service_role;
grant execute on function public.bootstrap_owner(uuid, text, text) to service_role;

-- ============================================================
-- 3. Drop legacy policies (from 000004) and redefine
-- ============================================================

-- tenants
drop policy if exists tenants_select on public.tenants;
drop policy if exists tenants_update on public.tenants;

-- memberships
drop policy if exists memberships_select on public.memberships;
drop policy if exists memberships_insert on public.memberships;
drop policy if exists memberships_delete on public.memberships;

-- projects
drop policy if exists projects_select on public.projects;
drop policy if exists projects_insert on public.projects;
drop policy if exists projects_update on public.projects;
drop policy if exists projects_delete on public.projects;

-- project_members
drop policy if exists project_members_select on public.project_members;
drop policy if exists project_members_insert on public.project_members;
drop policy if exists project_members_delete on public.project_members;

-- jobs
drop policy if exists jobs_select on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_update on public.jobs;
drop policy if exists jobs_delete on public.jobs;

-- brand_kits
drop policy if exists brand_kits_select on public.brand_kits;
drop policy if exists brand_kits_insert on public.brand_kits;
drop policy if exists brand_kits_update on public.brand_kits;

-- references
drop policy if exists references_select on public.references;
drop policy if exists references_insert on public.references;
drop policy if exists references_update on public.references;
drop policy if exists references_delete on public.references;

-- api_keys
drop policy if exists api_keys_all on public.api_keys;

-- usage_records
drop policy if exists usage_records_select on public.usage_records;
drop policy if exists usage_records_insert on public.usage_records;

-- audit_logs
drop policy if exists audit_logs_select on public.audit_logs;

-- ============================================================
-- 4. Redefined policies
-- ============================================================

-- tenants
create policy tenants_select on public.tenants for select
  using (public.has_membership(id));
create policy tenants_update on public.tenants for update
  using (public.has_permission(id, 'settings.manage'))
  with check (public.has_permission(id, 'settings.manage'));

-- memberships (no recursion: uses security-definer helpers only)
create policy memberships_select on public.memberships for select
  using (
    user_id = auth.uid()
    or public.has_permission(tenant_id, 'members.read')
    or public.has_permission(tenant_id, 'members.manage')
  );
create policy memberships_insert on public.memberships for insert
  with check (
    public.has_permission(tenant_id, 'members.manage')
    and (role <> 'owner'::public.app_role or public.is_org_owner(tenant_id))
  );
create policy memberships_delete on public.memberships for delete
  using (
    public.has_permission(tenant_id, 'members.manage')
    and (role <> 'owner'::public.app_role or public.is_org_owner(tenant_id))
  );

-- membership_permissions
create policy membership_permissions_select on public.membership_permissions for select
  using (
    public.has_permission(tenant_id, 'members.read')
    or public.has_permission(tenant_id, 'members.manage')
    or exists (
      select 1 from public.memberships m
      where m.id = membership_permissions.membership_id
        and m.user_id = auth.uid()
    )
  );
create policy membership_permissions_insert on public.membership_permissions for insert
  with check (
    public.has_permission(tenant_id, 'members.manage')
    and public.is_admin_membership(membership_id)
  );
create policy membership_permissions_delete on public.membership_permissions for delete
  using (
    public.has_permission(tenant_id, 'members.manage')
    and public.is_admin_membership(membership_id)
  );

-- projects
create policy projects_select on public.projects for select
  using (public.has_project_access(id));
create policy projects_insert on public.projects for insert
  with check (
    public.has_permission(tenant_id, 'projects.manage')
    and created_by = auth.uid()
  );
create policy projects_update on public.projects for update
  using (public.has_permission(tenant_id, 'projects.manage'))
  with check (public.has_permission(tenant_id, 'projects.manage'));
create policy projects_delete on public.projects for delete
  using (public.has_permission(tenant_id, 'projects.manage'));

-- project_members
create policy project_members_select on public.project_members for select
  using (
    user_id = auth.uid()
    or public.has_permission(tenant_id, 'projects.manage')
    or public.has_permission(tenant_id, 'members.read')
  );
create policy project_members_insert on public.project_members for insert
  with check (public.has_permission(tenant_id, 'projects.manage'));
create policy project_members_delete on public.project_members for delete
  using (public.has_permission(tenant_id, 'projects.manage'));

-- jobs
create policy jobs_select on public.jobs for select
  using (public.has_job_access(id));
create policy jobs_insert on public.jobs for insert
  with check (
    public.has_membership(tenant_id)
    and created_by = auth.uid()
    and (
      public.has_permission(tenant_id, 'jobs.manage')
      or (project_id is not null and public.has_project_access(project_id))
    )
  );
create policy jobs_update on public.jobs for update
  using (
    public.has_permission(tenant_id, 'jobs.manage')
    or created_by = auth.uid()
    or (project_id is not null and public.has_project_access(project_id))
  )
  with check (
    public.has_permission(tenant_id, 'jobs.manage')
    or created_by = auth.uid()
    or (project_id is not null and public.has_project_access(project_id))
  );
create policy jobs_delete on public.jobs for delete
  using (public.has_permission(tenant_id, 'jobs.manage'));

-- job_members
create policy job_members_select on public.job_members for select
  using (
    user_id = auth.uid()
    or public.has_permission(tenant_id, 'jobs.manage')
    or public.has_permission(tenant_id, 'jobs.read_all')
  );
create policy job_members_insert on public.job_members for insert
  with check (public.has_permission(tenant_id, 'jobs.manage'));
create policy job_members_delete on public.job_members for delete
  using (public.has_permission(tenant_id, 'jobs.manage'));

-- brand_kits
create policy brand_kits_select on public.brand_kits for select
  using (public.has_membership(tenant_id));
create policy brand_kits_insert on public.brand_kits for insert
  with check (public.has_permission(tenant_id, 'brand.manage'));
create policy brand_kits_update on public.brand_kits for update
  using (public.has_permission(tenant_id, 'brand.manage'))
  with check (public.has_permission(tenant_id, 'brand.manage'));

-- references (project-level isolation + explicit org-wide)
create policy references_select on public.references for select
  using (
    (project_id is not null and public.has_project_access(project_id))
    or (project_id is null and is_org_wide = true and public.has_membership(tenant_id))
    or public.has_permission(tenant_id, 'references.read_all')
    or public.has_permission(tenant_id, 'references.manage')
  );
create policy references_insert on public.references for insert
  with check (
    public.has_membership(tenant_id)
    and (
      public.has_permission(tenant_id, 'references.manage')
      or (project_id is not null and public.has_project_access(project_id))
    )
  );
create policy references_update on public.references for update
  using (public.has_permission(tenant_id, 'references.manage'))
  with check (public.has_permission(tenant_id, 'references.manage'));
create policy references_delete on public.references for delete
  using (public.has_permission(tenant_id, 'references.manage'));

-- api_keys
create policy api_keys_all on public.api_keys for all
  using (public.has_permission(tenant_id, 'api_keys.manage'))
  with check (public.has_permission(tenant_id, 'api_keys.manage'));

-- usage_records
create policy usage_records_select on public.usage_records for select
  using (
    public.has_permission(tenant_id, 'usage.read')
    or user_id = auth.uid()
  );
create policy usage_records_insert on public.usage_records for insert
  with check (public.has_membership(tenant_id));

-- audit_logs (no insert/update/delete for authenticated; service role only)
create policy audit_logs_select on public.audit_logs for select
  using (public.has_permission(tenant_id, 'audit.read'));

-- ============================================================
-- End of migration 000007.
-- ============================================================
