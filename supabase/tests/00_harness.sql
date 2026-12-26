-- Test harness for local PostgreSQL (Supabase-compatible subset).
-- Creates a minimal auth schema + auth.uid() if missing, so the tests can run
-- on plain Postgres. On a real Supabase project the auth schema already exists
-- and this file is a no-op for those objects.

create schema if not exists auth;

do $$ begin
  create table if not exists auth.users (
    id uuid primary key default gen_random_uuid(),
    email text
  );
exception when others then null; end $$;

create or replace function auth.uid()
returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- Helper to run subsequent statements as a given user.
create or replace function public.test_as(p_user_id uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user_id::text, ''), true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user_id)::text, true);
end;
$$;

create or replace function public.test_as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);
end;
$$;

create or replace function public.test_as_service()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;
