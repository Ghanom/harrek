-- Rollback: 20261226000009_least_privilege_hardening
-- Restores the pre-hardening broad grant state. For recovery/syntax validation only.

grant create on schema public to public;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('grant all on table public.%I to anon, authenticated, service_role, public', t);
  end loop;
end $$;

do $$
declare s text;
begin
  for s in select sequence_name from information_schema.sequences where sequence_schema = 'public' loop
    execute format('grant all on sequence public.%I to anon, authenticated, service_role, public', s);
  end loop;
end $$;

do $$
declare f record;
begin
  for f in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('grant all on function public.%I(%s) to public, anon, authenticated, service_role', f.proname, f.args);
  end loop;
end $$;

alter default privileges in schema public grant all on tables to public, anon, authenticated;
alter default privileges in schema public grant all on sequences to public, anon, authenticated;
alter default privileges in schema public grant all on functions to public, anon, authenticated;
alter default privileges in schema public grant all on types to public, anon, authenticated;
