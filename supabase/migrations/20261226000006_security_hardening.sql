-- Migration: 20261226000006_security_hardening
-- Purpose: Security review fixes layered on top of migrations 000001..000005.
--          - Harden SECURITY DEFINER functions: empty search_path, fully qualified objects.
--          - Add an explicit permission model (membership_permissions) so Admin is not
--            silently treated as Owner.
--          - Add job_members for explicit job-level authorization (Client).
--          - Add tenant_id to project_members and membership_permissions and enforce
--            tenant consistency with composite foreign keys and triggers.
--          - Add is_org_wide to references for project-level reference isolation.
--          - Prevent owner self-assignment / privilege escalation via trigger.
--          - Prepare a one-time Owner bootstrap function (service-role only).
-- Status: PREPARED, NOT APPLIED.
-- Depends on: 20261226000001..20261226000005 (in order).
-- PostgreSQL: requires PG 15+ (composite ON DELETE SET NULL (column)).
-- This migration is written to be re-runnable; see supabase/rollbacks/.

-- ============================================================
-- 1. Schema changes
-- ============================================================

-- Permissions array is replaced by a normalized table, but keep a helper column free.
-- Add normalized permission storage.
create table if not exists public.membership_permissions (
  membership_id uuid not null,
  tenant_id uuid not null,
  permission text not null,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (membership_id, permission)
);

-- Add tenant consistency columns.
alter table public.project_members add column if not exists tenant_id uuid;
alter table public.references add column if not exists is_org_wide boolean not null default false;

-- Backfill tenant_id for existing project_members rows (none expected, but safe).
update public.project_members pm
set tenant_id = pr.tenant_id
from public.projects pr
where pr.id = pm.project_id
  and pm.tenant_id is null;

-- Backfill is_org_wide for existing references rows (org-wide = no project).
update public.references r
set is_org_wide = true
where r.project_id is null
  and r.is_org_wide = false;

-- Add job_members table for explicit job-level authorization.
create table if not exists public.job_members (
  job_id text not null,
  tenant_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (job_id, user_id)
);

-- Composite unique keys needed as FK targets (id is already PK, but composite required).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'projects_id_tenant_key') then
    alter table public.projects add constraint projects_id_tenant_key unique (id, tenant_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'jobs_id_tenant_key') then
    alter table public.jobs add constraint jobs_id_tenant_key unique (id, tenant_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'memberships_id_tenant_key') then
    alter table public.memberships add constraint memberships_id_tenant_key unique (id, tenant_id);
  end if;
end $$;

-- Enforce tenant consistency on project_members: user must be a member of the project's org.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'project_members_tenant_fk') then
    alter table public.project_members
      add constraint project_members_tenant_fk
      foreign key (tenant_id) references public.tenants(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'project_members_project_tenant_fk') then
    alter table public.project_members
      add constraint project_members_project_tenant_fk
      foreign key (project_id, tenant_id) references public.projects(id, tenant_id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'project_members_user_tenant_fk') then
    alter table public.project_members
      add constraint project_members_user_tenant_fk
      foreign key (user_id, tenant_id) references public.memberships(user_id, tenant_id) on delete cascade;
  end if;
end $$;

-- Enforce tenant consistency on membership_permissions.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'membership_permissions_tenant_fk') then
    alter table public.membership_permissions
      add constraint membership_permissions_tenant_fk
      foreign key (tenant_id) references public.tenants(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'membership_permissions_membership_tenant_fk') then
    alter table public.membership_permissions
      add constraint membership_permissions_membership_tenant_fk
      foreign key (membership_id, tenant_id) references public.memberships(id, tenant_id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'membership_permissions_granted_by_fk') then
    alter table public.membership_permissions
      add constraint membership_permissions_granted_by_fk
      foreign key (granted_by) references auth.users(id) on delete set null;
  end if;
end $$;

-- Enforce tenant consistency on job_members.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'job_members_tenant_fk') then
    alter table public.job_members
      add constraint job_members_tenant_fk
      foreign key (tenant_id) references public.tenants(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'job_members_job_tenant_fk') then
    alter table public.job_members
      add constraint job_members_job_tenant_fk
      foreign key (job_id, tenant_id) references public.jobs(id, tenant_id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'job_members_user_tenant_fk') then
    alter table public.job_members
      add constraint job_members_user_tenant_fk
      foreign key (user_id, tenant_id) references public.memberships(user_id, tenant_id) on delete cascade;
  end if;
end $$;

-- references: composite FK to projects for tenant consistency.
alter table public.references drop constraint if exists references_project_id_fkey;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'references_project_tenant_fk') then
    alter table public.references
      add constraint references_project_tenant_fk
      foreign key (project_id, tenant_id) references public.projects(id, tenant_id) on delete set null (project_id);
  end if;
end $$;

-- jobs: composite FK to projects for tenant consistency.
alter table public.jobs drop constraint if exists jobs_project_id_fkey;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'jobs_project_tenant_fk') then
    alter table public.jobs
      add constraint jobs_project_tenant_fk
      foreign key (project_id, tenant_id) references public.projects(id, tenant_id) on delete set null (project_id);
  end if;
end $$;

-- project_members tenant_id must be not null after backfill.
alter table public.project_members alter column tenant_id set not null;

-- references: org-wide flag must agree with project_id.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'references_org_wide_check') then
    alter table public.references
      add constraint references_org_wide_check
      check (is_org_wide = (project_id is null));
  end if;
end $$;

-- membership_permissions: allowed permission keys.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'membership_permissions_allowed_check') then
    alter table public.membership_permissions
      add constraint membership_permissions_allowed_check
      check (permission in (
        'members.read','members.manage',
        'projects.read_all','projects.manage',
        'jobs.read_all','jobs.manage',
        'brand.manage',
        'references.read_all','references.manage',
        'api_keys.manage',
        'usage.read',
        'audit.read',
        'settings.manage'
      ));
  end if;
end $$;

-- ============================================================
-- 2. Permission keys reference (documentation)
-- ============================================================
-- Owner implicitly holds every permission (see has_permission).
-- Admin holds only the rows present in membership_permissions.
-- Member and Client hold none at org level; they use project_members / job_members.

-- ============================================================
-- 3. Hardened helper functions (empty search_path, fully qualified)
-- ============================================================

create or replace function public.has_membership(t uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.tenant_id = t
  );
$$;

create or replace function public.is_org_owner(t uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.tenant_id = t
      and m.role = 'owner'::public.app_role
  );
$$;

-- Deprecated for resource access: role predicate only. Do not use for authorization.
create or replace function public.is_org_admin(t uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.tenant_id = t
      and m.role in ('owner'::public.app_role, 'admin'::public.app_role)
  );
$$;

create or replace function public.has_permission(t uuid, p text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid()
      and m.tenant_id = t
      and (
        m.role = 'owner'::public.app_role
        or (
          m.role = 'admin'::public.app_role
          and exists (
            select 1 from public.membership_permissions mp
            where mp.membership_id = m.id
              and mp.tenant_id = m.tenant_id
              and mp.permission = p
          )
        )
      )
  );
$$;

create or replace function public.is_admin_membership(mid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.id = mid and m.role = 'admin'::public.app_role
  );
$$;

create or replace function public.has_project_access(p uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects pr
    where pr.id = p
      and (
        public.is_org_owner(pr.tenant_id)
        or public.has_permission(pr.tenant_id, 'projects.read_all')
        or public.has_permission(pr.tenant_id, 'projects.manage')
        or exists (
          select 1 from public.project_members pm
          where pm.project_id = pr.id and pm.user_id = auth.uid()
        )
      )
  );
$$;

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

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- 4. Owner escalation / bootstrap guards
-- ============================================================

create or replace function public.prevent_owner_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'owner'::public.app_role then
    if auth.uid() is not null and not public.is_org_owner(new.tenant_id) then
      raise exception 'only an existing owner can grant the owner role';
    end if;
  end if;
  return new;
end;
$$;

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

drop trigger if exists memberships_prevent_owner_escalation on public.memberships;
create trigger memberships_prevent_owner_escalation
  before insert or update on public.memberships
  for each row execute function public.prevent_owner_escalation();

drop trigger if exists memberships_prevent_last_owner_removal on public.memberships;
create trigger memberships_prevent_last_owner_removal
  before delete or update on public.memberships
  for each row execute function public.prevent_last_owner_removal();

-- Project member tenant consistency is enforced by composite FKs plus this trigger.
create or replace function public.validate_project_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.projects pr where pr.id = new.project_id and pr.tenant_id = new.tenant_id
  ) then
    raise exception 'project does not belong to the given organization';
  end if;
  if not exists (
    select 1 from public.memberships m
    where m.user_id = new.user_id and m.tenant_id = new.tenant_id
  ) then
    raise exception 'user is not a member of the project organization';
  end if;
  return new;
end;
$$;

drop trigger if exists project_members_validate on public.project_members;
create trigger project_members_validate
  before insert or update on public.project_members
  for each row execute function public.validate_project_member();

-- ============================================================
-- 5. One-time Owner bootstrap (service-role only, not executed here)
-- ============================================================

create or replace function public.bootstrap_owner(
  p_user_id uuid,
  p_tenant_name text,
  p_tenant_slug text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
begin
  if p_user_id is null or p_tenant_name is null or p_tenant_slug is null then
    raise exception 'all bootstrap parameters are required';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user does not exist; create it via Supabase Auth first';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = p_user_id) then
    raise exception 'user already has a membership; bootstrap is one-time';
  end if;
  if exists (select 1 from public.tenants t where t.slug = p_tenant_slug) then
    raise exception 'tenant slug already exists';
  end if;
  insert into public.tenants (name, slug)
    values (p_tenant_name, p_tenant_slug)
    returning id into v_tenant_id;
  insert into public.memberships (user_id, tenant_id, role)
    values (p_user_id, v_tenant_id, 'owner'::public.app_role);
  return v_tenant_id;
end;
$$;

-- ============================================================
-- 6. Indexes for the new tables
-- ============================================================

create index if not exists membership_permissions_tenant_idx
  on public.membership_permissions (tenant_id);
create index if not exists membership_permissions_membership_idx
  on public.membership_permissions (membership_id);
create index if not exists job_members_tenant_idx
  on public.job_members (tenant_id);
create index if not exists job_members_user_idx
  on public.job_members (user_id);
create index if not exists project_members_tenant_idx
  on public.project_members (tenant_id);
create index if not exists references_org_wide_idx
  on public.references (tenant_id, is_org_wide);

-- ============================================================
-- End of migration 000006. RLS policies and grants are in 000007.
-- ============================================================
