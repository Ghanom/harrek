-- Rollback: 20261226000011_owner_bootstrap_hardening
-- Reverts bootstrap_owner to the pre-000011 version (migration 000006).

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

revoke all on function public.bootstrap_owner(uuid, text, text) from public, anon, authenticated;
grant execute on function public.bootstrap_owner(uuid, text, text) to service_role;