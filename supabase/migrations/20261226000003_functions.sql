-- Migration: 20261226000003_functions
-- Purpose: Helper functions used by RLS policies.
-- Status: PREPARED, NOT APPLIED.

-- Is the current user a member of the given organization?
create or replace function public.has_membership(t uuid)
returns boolean
language sql stable security definer
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.tenant_id = t
  );
$$;

-- Is the current user an owner or admin of the given organization?
create or replace function public.is_org_admin(t uuid)
returns boolean
language sql stable security definer
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.tenant_id = t
      and m.role in ('owner','admin')
  );
$$;

-- Does the current user have access to the given project?
-- Owners/admins of the project's organization have access; members/clients need an explicit project_members row.
create or replace function public.has_project_access(p uuid)
returns boolean
language sql stable security definer
as $$
  select exists (
    select 1 from public.projects pr
    where pr.id = p
      and (
        public.is_org_admin(pr.tenant_id)
        or exists (
          select 1 from public.project_members pm
          where pm.project_id = pr.id and pm.user_id = auth.uid()
        )
      )
  );
$$;

-- Does the current user have access to the given job?
-- Owners/admins of the job's organization have access; the creator has access;
-- members/clients need project access (or explicit ownership).
create or replace function public.has_job_access(j text)
returns boolean
language sql stable security definer
as $$
  select exists (
    select 1 from public.jobs jb
    where jb.id = j
      and (
        public.is_org_admin(jb.tenant_id)
        or jb.created_by = auth.uid()
        or (jb.project_id is not null and public.has_project_access(jb.project_id))
      )
  );
$$;
