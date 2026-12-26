-- Rollback: 20261226000002_tables
-- WARNING: drops all application data.
drop table if exists public.audit_logs;
drop table if exists public.usage_records;
drop table if exists public.api_keys;
drop table if exists public.references;
drop table if exists public.brand_kits;
drop table if exists public.jobs;
drop table if exists public.project_members;
drop table if exists public.projects;
drop table if exists public.memberships;
drop table if exists public.tenants;
