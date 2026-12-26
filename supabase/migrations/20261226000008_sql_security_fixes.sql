-- Migration: 20261226000008_sql_security_fixes
-- Purpose: Second-pass security fixes (phase 2.4):
--   1. Fix prevent_last_owner_removal() to return NEW on UPDATE, OLD on DELETE.
--   2. Fix reference deletion / org-wide exposure (constraint + policy).
--   3. Fix job authorization: tenant membership required; protect tenant_id/created_by.
--   4. Restrict usage_records insertion to service_role.
--   5. Ensure revoked members lose job access.
-- Depends on: 20261226000007_grants_and_rls.
-- Status: PREPARED, NOT APPLIED.

-- ============================================================
-- 1. Fix prevent_last_owner_removal()
-- ============================================================
create or replace function public.prevent_last_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_OP = 'DELETE' then
    if old.role = 'owner'::public.app_role then
      if auth.uid() is not null and not exists (
        select 1 from public.memberships m
        where m.tenant_id = old.tenant_id
          and m.role = 'owner'::public.app_role
          and m.id <> old.id
      ) then
        raise exception 'cannot remove the last owner of an organization';
      end if;
    end if;
    return old;
  end if;
  -- UPDATE
  if old.role = 'owner'::public.app_role and new.role <> 'owner'::public.app_role then
    if auth.uid() is not null and not exists (
      select 1 from public.memberships m
      where m.tenant_id = old.tenant_id
        and m.role = 'owner'::public.app_role
        and m.id <> old.id
    ) then
      raise exception 'cannot demote the last owner of an organization';
    end if;
  end if;
  return new;
end;
$$;

-- ============================================================
-- 2. Fix references: prevent silent org-wide exposure on project delete
-- ============================================================
alter table public.references drop constraint if exists references_org_wide_check;
alter table public.references
  add constraint references_org_wide_check
  check (project_id is null or is_org_wide = false);

-- ============================================================
-- 3. Fix job authorization
-- ============================================================

-- has_job_access: creator access requires active membership.
create or replace function public.has_job_access(j text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.jobs jb
    where jb.id = j
      and (
        public.is_org_owner(jb.tenant_id)
        or public.has_permission(jb.tenant_id, 'jobs.read_all')
        or public.has_permission(jb.tenant_id, 'jobs.manage')
        or (jb.created_by = auth.uid() and public.has_membership(jb.tenant_id))
        or exists (
          select 1 from public.job_members jm
          where jm.job_id = jb.id and jm.user_id = auth.uid()
            and public.has_membership(jb.tenant_id)
        )
        or (jb.project_id is not null and public.has_project_access(jb.project_id))
      )
  );
$$;

-- Protect tenant_id and created_by on jobs.
create or replace function public.protect_job_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.tenant_id is distinct from old.tenant_id then
    if auth.uid() is not null then
      raise exception 'cannot change job tenant';
    end if;
  end if;
  if new.created_by is distinct from old.created_by then
    if auth.uid() is not null and not public.has_permission(old.tenant_id, 'jobs.manage') then
      raise exception 'cannot change job creator';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_protect_fields on public.jobs;
create trigger jobs_protect_fields
  before update on public.jobs
  for each row execute function public.protect_job_fields();

-- Redefine jobs policies with tenant membership enforcement.
drop policy if exists jobs_select on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_update on public.jobs;
drop policy if exists jobs_delete on public.jobs;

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
    or (created_by = auth.uid() and public.has_membership(tenant_id))
    or (project_id is not null and public.has_project_access(project_id))
  )
  with check (
    public.has_membership(tenant_id)
    and (
      public.has_permission(tenant_id, 'jobs.manage')
      or (created_by = auth.uid() and public.has_membership(tenant_id))
      or (project_id is not null and public.has_project_access(project_id))
    )
  );

create policy jobs_delete on public.jobs for delete
  using (public.has_permission(tenant_id, 'jobs.manage'));

-- job_members: require org membership too.
drop policy if exists job_members_select on public.job_members;
drop policy if exists job_members_insert on public.job_members;
drop policy if exists job_members_delete on public.job_members;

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

-- ============================================================
-- 3b. memberships: allow legitimate updates (was missing)
-- ============================================================
grant update on table public.memberships to authenticated;

drop policy if exists memberships_update on public.memberships;
create policy memberships_update on public.memberships for update
  using (
    public.has_permission(tenant_id, 'members.manage')
    and (role <> 'owner'::public.app_role or public.is_org_owner(tenant_id))
  )
  with check (
    public.has_permission(tenant_id, 'members.manage')
    and (role <> 'owner'::public.app_role or public.is_org_owner(tenant_id))
  );

-- ============================================================
-- 4. usage_records: service_role only insertion
-- ============================================================
drop policy if exists usage_records_insert on public.usage_records;
-- No insert policy for authenticated => denied by default (service role bypasses RLS).

revoke insert on table public.usage_records from authenticated;

-- ============================================================
-- 5. Grants for new/changed functions
-- ============================================================
revoke all on function public.protect_job_fields() from public, anon, authenticated;
-- trigger function; no execute needed.

-- ============================================================
-- End of migration 000008.
-- ============================================================
