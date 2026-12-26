-- Rollback: 20261226000002_tables
-- WARNING: drops all application data.
drop table if exists public.audit_logs cascade;
drop table if exists public.usage_records cascade;
drop table if exists public.api_keys cascade;
drop table if exists public.references cascade;
drop table if exists public.brand_kits cascade;
drop table if exists public.jobs cascade;
drop table if exists public.project_members cascade;
drop table if exists public.projects cascade;
drop table if exists public.memberships cascade;
drop table if exists public.tenants cascade;
