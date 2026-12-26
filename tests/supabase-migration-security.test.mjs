import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url).pathname;
function read(rel) { return readFileSync(root + rel, "utf8"); }

const M6 = "supabase/migrations/20261226000006_security_hardening.sql";
const M7 = "supabase/migrations/20261226000007_grants_and_rls.sql";
const M8 = "supabase/migrations/20261226000008_sql_security_fixes.sql";
const M9 = "supabase/migrations/20261226000009_least_privilege_hardening.sql";

test("security migration 000006 exists", () => {
  assert.ok(existsSync(root + M6));
});

test("security migration 000007 exists", () => {
  assert.ok(existsSync(root + M7));
});

test("security migration 000008 exists", () => {
  assert.ok(existsSync(root + M8));
});

test("security migration 000009 exists", () => {
  assert.ok(existsSync(root + M9));
});

test("functions use empty search_path", () => {
  const s = read(M6);
  const matches = s.match(/set search_path = ''/g) || [];
  assert.ok(matches.length >= 8, "expected at least 8 hardened functions, got " + matches.length);
});

test("functions fully qualify auth.uid", () => {
  const s = read(M6);
  assert.ok(s.includes("auth.uid()"), "auth.uid() must be schema-qualified");
});

test("permission model table exists", () => {
  const s = read(M6);
  assert.ok(s.includes("create table if not exists public.membership_permissions"));
  assert.ok(s.includes("create table if not exists public.job_members"));
});

test("admin permission helper exists", () => {
  const s = read(M6);
  assert.ok(s.includes("create or replace function public.has_permission"));
  assert.ok(s.includes("create or replace function public.is_org_owner"));
});

test("tenant consistency composite foreign keys exist", () => {
  const s = read(M6);
  assert.ok(s.includes("jobs_project_tenant_fk"));
  assert.ok(s.includes("references_project_tenant_fk"));
  assert.ok(s.includes("project_members_project_tenant_fk"));
  assert.ok(s.includes("project_members_user_tenant_fk"));
});

test("references org-wide isolation column exists", () => {
  const s = read(M6);
  assert.ok(s.includes("is_org_wide boolean not null default false"));
  assert.ok(s.includes("references_org_wide_check"));
});

test("owner escalation guard exists", () => {
  const s = read(M6);
  assert.ok(s.includes("prevent_owner_escalation"));
  assert.ok(s.includes("prevent_last_owner_removal"));
  assert.ok(s.includes("bootstrap_owner"));
});

test("migration 000007 revokes anon access", () => {
  const s = read(M7);
  assert.ok(s.includes("revoke all on table public.tenants from anon"));
  assert.ok(s.includes("revoke all on table public.audit_logs from anon"));
});

test("migration 000007 grants service_role full access", () => {
  const s = read(M7);
  assert.ok(s.includes("grant all on table public.tenants to service_role"));
  assert.ok(s.includes("grant all on table public.audit_logs to service_role"));
});

test("migration 000007 removes legacy recursive policies", () => {
  const s = read(M7);
  assert.ok(s.includes("drop policy if exists memberships_select"));
  // New memberships policy must not self-reference memberships in a subquery.
  const policyBlock = s.slice(s.indexOf("create policy memberships_select"));
  assert.ok(!policyBlock.includes("select 1 from public.memberships m\n      where m.user_id = auth.uid()"));
});

test("migration 000007 defines audit_logs as read-only for authenticated", () => {
  const s = read(M7);
  assert.ok(s.includes("grant select on table public.audit_logs to authenticated"));
  // No insert/update/delete grant for audit_logs to authenticated.
  assert.ok(!s.includes("grant select, insert on table public.audit_logs"));
});

test("rollback files exist for all migrations", () => {
  for (let i = 1; i <= 9; i++) {
    const n = String(i).padStart(6, "0");
    assert.ok(existsSync(root + `supabase/rollbacks/20261226${n}_rollback.sql`), `missing rollback for ${i}`);
  }
});

test("migration 000008 fixes last owner removal for update", () => {
  const s = read(M8);
  assert.ok(s.includes("if TG_OP = 'DELETE'"));
  assert.ok(s.includes("return new;"));
});

test("migration 000008 changes references check to prevent exposure", () => {
  const s = read(M8);
  assert.ok(s.includes("check (project_id is null or is_org_wide = false)"));
});

test("migration 000008 protects job fields", () => {
  const s = read(M8);
  assert.ok(s.includes("protect_job_fields"));
  assert.ok(s.includes("cannot change job tenant"));
});

test("migration 000008 restricts usage_records insert", () => {
  const s = read(M8);
  assert.ok(s.includes("revoke insert on table public.usage_records from authenticated"));
});

test("migration 000009 revokes dangerous table privileges", () => {
  const s = read(M9);
  assert.ok(s.includes("revoke all on table"));
  assert.ok(s.includes("revoke create on schema public"));
});

test("migration 000009 restricts authenticated usage_records to select", () => {
  const s = read(M9);
  assert.ok(s.includes("grant select on public.usage_records to authenticated"));
});

test("migration 000009 restricts authenticated audit_logs to select", () => {
  const s = read(M9);
  assert.ok(s.includes("grant select on public.audit_logs to authenticated"));
});

test("migration 000009 keeps bootstrap_owner service_role only", () => {
  const s = read(M9);
  assert.ok(s.includes("bootstrap_owner stays service_role-only"));
});
