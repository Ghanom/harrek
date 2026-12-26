-- Rollback: 20261226000008_sql_security_fixes
-- Reverts the second-pass fixes to the 000007 state.

drop policy if exists memberships_update on public.memberships;
drop policy if exists jobs_select on public.jobs;
drop policy if exists jobs_insert on public.jobs;
drop policy if exists jobs_update on public.jobs;
drop policy if exists jobs_delete on public.jobs;

-- Restore jobs policies from 000007 by re-running 000007 (not done here).

drop trigger if exists jobs_protect_fields on public.jobs;

-- Restore has_job_access to 000006 version (creator access without membership check).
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
        or jb.created_by = auth.uid()
        or exists (
          select 1 from public.job_members jm
          where jm.job_id = jb.id and jm.user_id = auth.uid()
        )
        or (jb.project_id is not null and public.has_project_access(jb.project_id))
      )
  );
$$;

-- Restore references_org_wide_check to original.
alter table public.references drop constraint if exists references_org_wide_check;
alter table public.references
  add constraint references_org_wide_check
  check (is_org_wide = (project_id is null));

-- Restore prevent_last_owner_removal to original (returns old).
create or replace function public.prevent_last_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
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
end;
$$;

-- Restore usage_records insert for authenticated.
grant insert on table public.usage_records to authenticated;

-- Restore memberships update revocation.
revoke update on table public.memberships from authenticated;

-- Drop helper function.
drop function if exists public.protect_job_fields() cascade;

-- Note: jobs/memberships policies are not restored here in full; re-run 000007 to restore.
