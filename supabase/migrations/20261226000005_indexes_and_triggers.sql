-- Migration: 20261226000005_indexes_and_triggers
-- Purpose: Add indexes and updated_at triggers.
-- Status: PREPARED, NOT APPLIED.

-- Indexes for common lookups
create index if not exists memberships_user_idx on public.memberships (user_id);
create index if not exists memberships_tenant_idx on public.memberships (tenant_id);
create index if not exists projects_tenant_idx on public.projects (tenant_id);
create index if not exists project_members_project_idx on public.project_members (project_id);
create index if not exists project_members_user_idx on public.project_members (user_id);
create index if not exists jobs_tenant_idx on public.jobs (tenant_id);
create index if not exists jobs_project_idx on public.jobs (project_id);
create index if not exists jobs_created_by_idx on public.jobs (created_by);
create index if not exists api_keys_tenant_idx on public.api_keys (tenant_id);
create index if not exists api_keys_hash_idx on public.api_keys (key_hash);
create index if not exists usage_records_tenant_idx on public.usage_records (tenant_id);
create index if not exists audit_logs_tenant_idx on public.audit_logs (tenant_id);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at);

-- Generic updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Apply updated_at triggers
drop trigger if exists tenants_set_updated_at on public.tenants;
create trigger tenants_set_updated_at
  before update on public.tenants
  for each row execute function public.set_updated_at();

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

drop trigger if exists brand_kits_set_updated_at on public.brand_kits;
create trigger brand_kits_set_updated_at
  before update on public.brand_kits
  for each row execute function public.set_updated_at();
