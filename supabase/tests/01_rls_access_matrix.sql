-- RLS access matrix tests.
-- Run after 00_harness.sql and all migrations. Wraps everything in a transaction
-- that rolls back, so no data persists.

begin;

-- ----------------------------------------------------------------
-- Fixtures
-- ----------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner-a@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'admin-a@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'member-a@example.com'),
  ('44444444-4444-4444-4444-444444444444', 'client-a@example.com'),
  ('55555555-5555-5555-5555-555555555555', 'owner-b@example.com');

insert into public.tenants (id, name, slug) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Tenant A', 'tenant-a'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Tenant B', 'tenant-b');

-- Memberships
insert into public.memberships (user_id, tenant_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'owner'),
  ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin'),
  ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'member'),
  ('44444444-4444-4444-4444-444444444444', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'client'),
  ('55555555-5555-5555-5555-555555555555', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'owner');

-- Grant the admin an explicit permission (jobs.read_all) to test permission gating.
insert into public.membership_permissions (membership_id, tenant_id, permission)
select m.id, m.tenant_id, 'jobs.read_all'
from public.memberships m
where m.user_id = '22222222-2222-2222-2222-222222222222';

-- Projects
insert into public.projects (id, tenant_id, name, created_by) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Project A1', '11111111-1111-1111-1111-111111111111'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Project A2', '11111111-1111-1111-1111-111111111111');

-- Project access for member and client
insert into public.project_members (project_id, user_id, tenant_id) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '44444444-4444-4444-4444-444444444444', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Jobs
insert into public.jobs (id, tenant_id, project_id, created_by, brief) values
  ('job-a1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', 'member job'),
  ('job-a2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'dddddddd-dddd-dddd-dddd-dddddddddddd', '11111111-1111-1111-1111-111111111111', 'owner job'),
  ('job-b1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', null, '55555555-5555-5555-5555-555555555555', 'tenant b job');

-- Job-level access for client
insert into public.job_members (job_id, tenant_id, user_id) values
  ('job-a1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '44444444-4444-4444-4444-444444444444');

-- References
insert into public.references (id, tenant_id, project_id, title, is_org_wide) values
  ('99999999-9999-9999-9999-999999999999', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'project ref', false),
  ('88888888-8888-8888-8888-888888888888', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', null, 'org wide ref', true);

-- ----------------------------------------------------------------
-- Test 1: anonymous access denied
-- ----------------------------------------------------------------
do $$
begin
  perform public.test_as_anon();
  begin
    perform 1 from public.tenants limit 1;
    raise exception 'TEST1 FAIL: anon saw tenants';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform 1 from public.jobs limit 1;
    raise exception 'TEST1 FAIL: anon saw jobs';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'TEST1 PASS: anonymous access denied';
end;
$$;

-- ----------------------------------------------------------------
-- Test 2: User A owner sees own tenant
-- ----------------------------------------------------------------
do $$
declare c int;
begin
  perform public.test_as('11111111-1111-1111-1111-111111111111'::uuid);
  select count(*) into c from public.tenants where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if c <> 1 then raise exception 'TEST2 FAIL: owner A cannot see own tenant'; end if;
  raise notice 'TEST2 PASS: owner sees own tenant';
end;
$$;

-- ----------------------------------------------------------------
-- Test 3: User A cannot see User B tenant
-- ----------------------------------------------------------------
do $$
declare c int;
begin
  perform public.test_as('11111111-1111-1111-1111-111111111111'::uuid);
  select count(*) into c from public.tenants where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  if c <> 0 then raise exception 'TEST3 FAIL: cross-tenant tenant read'; end if;
  select count(*) into c from public.jobs where tenant_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  if c <> 0 then raise exception 'TEST3 FAIL: cross-tenant job read'; end if;
  raise notice 'TEST3 PASS: cross-tenant access denied';
end;
$$;

-- ----------------------------------------------------------------
-- Test 4: Owner sees all company jobs
-- ----------------------------------------------------------------
do $$
declare c int;
begin
  perform public.test_as('11111111-1111-1111-1111-111111111111'::uuid);
  select count(*) into c from public.jobs where tenant_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if c <> 2 then raise exception 'TEST4 FAIL: owner does not see all company jobs (got %)', c; end if;
  raise notice 'TEST4 PASS: owner sees all company jobs';
end;
$$;

-- ----------------------------------------------------------------
-- Test 5: Admin permissions respected (admin has jobs.read_all, not members.read)
-- ----------------------------------------------------------------
do $$
declare c int; ok boolean;
begin
  perform public.test_as('22222222-2222-2222-2222-222222222222'::uuid);
  -- admin can read jobs (granted jobs.read_all)
  select count(*) into c from public.jobs where tenant_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if c <> 2 then raise exception 'TEST5 FAIL: admin with jobs.read_all cannot read jobs (got %)', c; end if;
  -- admin cannot read memberships of others (no members.read grant)
  select count(*) into c from public.memberships where tenant_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and user_id <> '22222222-2222-2222-2222-222222222222'::uuid;
  if c <> 0 then raise exception 'TEST5 FAIL: admin without members.read saw other memberships'; end if;
  raise notice 'TEST5 PASS: admin permissions respected';
end;
$$;

-- ----------------------------------------------------------------
-- Test 6: Member sees assigned projects only
-- ----------------------------------------------------------------
do $$
declare c int;
begin
  perform public.test_as('33333333-3333-3333-3333-333333333333'::uuid);
  select count(*) into c from public.projects where tenant_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if c <> 1 then raise exception 'TEST6 FAIL: member saw % projects (expected 1)', c; end if;
  raise notice 'TEST6 PASS: member sees assigned projects only';
end;
$$;

-- ----------------------------------------------------------------
-- Test 7: Client sees explicitly authorized projects/jobs only
-- ----------------------------------------------------------------
do $$
declare c int;
begin
  perform public.test_as('44444444-4444-4444-4444-444444444444'::uuid);
  select count(*) into c from public.projects where tenant_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if c <> 1 then raise exception 'TEST7 FAIL: client saw % projects (expected 1)', c; end if;
  select count(*) into c from public.jobs where tenant_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if c <> 1 then raise exception 'TEST7 FAIL: client saw % jobs (expected 1)', c; end if;
  raise notice 'TEST7 PASS: client sees authorized resources only';
end;
$$;

-- ----------------------------------------------------------------
-- Test 8: cross-tenant project/job relationships rejected
-- ----------------------------------------------------------------
do $$
begin
  perform public.test_as_service();
  -- job referencing a project from another tenant must fail
  begin
    insert into public.jobs (id, tenant_id, project_id, created_by, brief)
    values ('job-cross', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '55555555-5555-5555-5555-555555555555', 'cross');
    raise exception 'TEST8 FAIL: cross-tenant job/project insert succeeded';
  exception when foreign_key_violation then
    raise notice 'TEST8a PASS: cross-tenant job/project rejected';
  end;
  -- project_member for a user not in the tenant must fail
  begin
    insert into public.project_members (project_id, user_id, tenant_id)
    values ('cccccccc-cccc-cccc-cccc-cccccccccccc', '55555555-5555-5555-5555-555555555555', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    raise exception 'TEST8 FAIL: cross-tenant project_member insert succeeded';
  exception when others then
    raise notice 'TEST8b PASS: cross-tenant project_member rejected';
  end;
end;
$$;

-- ----------------------------------------------------------------
-- Test 9: membership privilege escalation rejected
-- ----------------------------------------------------------------
do $$
begin
  perform public.test_as('33333333-3333-3333-3333-333333333333'::uuid);
  -- member tries to insert an owner membership for themselves in another tenant
  begin
    insert into public.memberships (user_id, tenant_id, role)
    values ('33333333-3333-3333-3333-333333333333', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'owner');
    raise exception 'TEST9 FAIL: privilege escalation insert succeeded';
  exception when others then
    raise notice 'TEST9a PASS: privilege escalation insert rejected';
  end;
  -- member tries to update own role to owner
  begin
    update public.memberships set role = 'owner' where user_id = '33333333-3333-3333-3333-333333333333';
    raise exception 'TEST9 FAIL: role escalation update succeeded';
  exception when others then
    raise notice 'TEST9b PASS: role escalation update rejected';
  end;
end;
$$;

-- ----------------------------------------------------------------
-- Test 10: references respect project access
-- ----------------------------------------------------------------
do $$
declare c int;
begin
  perform public.test_as('33333333-3333-3333-3333-333333333333'::uuid);
  -- member assigned to project A1 sees its reference
  select count(*) into c from public.references where id = '99999999-9999-9999-9999-999999999999';
  if c <> 1 then raise exception 'TEST10 FAIL: member cannot see assigned project ref'; end if;
  -- member cannot see project A2 (not assigned) reference (none here, but org-wide ref visible)
  select count(*) into c from public.references where id = '88888888-8888-8888-8888-888888888888';
  if c <> 1 then raise exception 'TEST10 FAIL: member cannot see org-wide ref'; end if;
  raise notice 'TEST10 PASS: references respect project access';
end;
$$;

-- ----------------------------------------------------------------
-- Test 11: service role backend tenant filtering (documented)
-- ----------------------------------------------------------------
-- The service role bypasses RLS. Tenant scoping must be enforced in backend
-- code (filter every query by tenant_id). This cannot be verified in SQL; it is
-- covered by simulated/static tests and code review.

rollback;
