-- Migration: 20261226000004_rls
-- Purpose: Enable row level security and define tenant isolation policies.
-- Status: PREPARED, NOT APPLIED.
-- Note: the service role bypasses RLS; the Harrek backend must still filter by tenant_id in code.

-- Enable RLS on every table
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.jobs enable row level security;
alter table public.brand_kits enable row level security;
alter table public.references enable row level security;
alter table public.api_keys enable row level security;
alter table public.usage_records enable row level security;
alter table public.audit_logs enable row level security;

-- tenants: members read; owners update
create policy tenants_select on public.tenants for select
  using (public.has_membership(id));
create policy tenants_update on public.tenants for update
  using (public.is_org_admin(id));

-- memberships: see own + same organization (admin/owner see all in org)
create policy memberships_select on public.memberships for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.tenant_id = memberships.tenant_id
        and m.role in ('owner','admin')
    )
  );
create policy memberships_insert on public.memberships for insert
  with check (
    exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.tenant_id = memberships.tenant_id
        and m.role = 'owner'
    )
  );
create policy memberships_delete on public.memberships for delete
  using (
    exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.tenant_id = memberships.tenant_id
        and m.role = 'owner'
    )
  );

-- projects: members of the org read; owners/admins write; explicit project access for members/clients
create policy projects_select on public.projects for select
  using (public.has_membership(tenant_id) and public.has_project_access(id));
create policy projects_insert on public.projects for insert
  with check (public.is_org_admin(tenant_id));
create policy projects_update on public.projects for update
  using (public.is_org_admin(tenant_id));
create policy projects_delete on public.projects for delete
  using (public.is_org_admin(tenant_id));

-- project_members: org admin manages; members/clients see their own rows
create policy project_members_select on public.project_members for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.projects pr
      where pr.id = project_members.project_id and public.is_org_admin(pr.tenant_id)
    )
  );
create policy project_members_insert on public.project_members for insert
  with check (
    exists (
      select 1 from public.projects pr
      where pr.id = project_members.project_id and public.is_org_admin(pr.tenant_id)
    )
  );
create policy project_members_delete on public.project_members for delete
  using (
    exists (
      select 1 from public.projects pr
      where pr.id = project_members.project_id and public.is_org_admin(pr.tenant_id)
    )
  );

-- jobs: org members read own/assigned; creators read own; org admin reads all
create policy jobs_select on public.jobs for select
  using (public.has_job_access(id));
create policy jobs_insert on public.jobs for insert
  with check (public.has_membership(tenant_id));
create policy jobs_update on public.jobs for update
  using (public.has_job_access(id));
create policy jobs_delete on public.jobs for delete
  using (public.is_org_admin(tenant_id));

-- brand_kits: org members read; org admin write
create policy brand_kits_select on public.brand_kits for select
  using (public.has_membership(tenant_id));
create policy brand_kits_insert on public.brand_kits for insert
  with check (public.is_org_admin(tenant_id));
create policy brand_kits_update on public.brand_kits for update
  using (public.is_org_admin(tenant_id));

-- references: org members read; org admin write
create policy references_select on public.references for select
  using (public.has_membership(tenant_id));
create policy references_insert on public.references for insert
  with check (public.has_membership(tenant_id));
create policy references_update on public.references for update
  using (public.is_org_admin(tenant_id));
create policy references_delete on public.references for delete
  using (public.is_org_admin(tenant_id));

-- api_keys: org admin only
create policy api_keys_all on public.api_keys for all
  using (public.is_org_admin(tenant_id))
  with check (public.is_org_admin(tenant_id));

-- usage_records: org members read own org; org admin reads all
create policy usage_records_select on public.usage_records for select
  using (public.has_membership(tenant_id));
create policy usage_records_insert on public.usage_records for insert
  with check (public.has_membership(tenant_id));

-- audit_logs: org admin read; no direct insert (service role only)
create policy audit_logs_select on public.audit_logs for select
  using (public.is_org_admin(tenant_id));
