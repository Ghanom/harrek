# API Authentication and Authorization Design

Status: DESIGN (not implemented). Branch: phase2/api-auth. Date: 2026-12-26.

Supersedes the earlier custom-auth draft. Revised after the Supabase assessment: a Supabase project already exists, but it belongs to a different app (kasso-core-engine). This document compares options and proposes a Supabase-based architecture. No code has been changed.

## 1. Goal

Add secure authentication and authorization to Harrek/Kasso so the product can become a multi-tenant SaaS. Preserve local development and mock workflows. Do not break existing render jobs.

## 2. Current state (inspected)

### Node server (server/index.mjs)
Routes (no auth today):
- GET /api/health (public)
- GET/PUT /api/brand, POST /api/brand/reset (brand kit)
- POST /api/references (reference descriptions)
- GET/POST /api/jobs (list/create)
- GET /api/jobs/:id (job detail)
- GET /media/:id/:file (media download)
- Static: /brand, /fonts, /references, public/

Storage: file-based (server/store.mjs, JOBS_DIR). No users, no tenants. Brand kit and references are global (single tenant).

### Cloudflare Worker (deploy/cloudflare-worker.js)
Routes:
- GET /api/health
- POST/GET /api/jobs
- POST /api/jobs/:id/status (callback with secret)
- GET /api/jobs/:id
- GET /media/:id/:file (redirect to GitHub Release asset)
- /api/skills, /api/brand, POST /api/references

Storage: KV (JOBS, brand, references). CORS allowlist + security headers already in place (Phase 2 worker-security).

### Cloud3D gateway (cloud3d/gateway)
- GET /health, POST /mcp (Bearer GATEWAY_TOKEN or MCP_TOKEN). Pod-level MCP_TOKEN for pod access.

### Existing security (Phase 2)
- CORS allowlist, security headers, SVG rejection, media id validation, timing-safe secret compare, no error leakage.

### Supabase (inspected, read-only)
- Project ddwfeozfkzwhapzgfeay ("Kasso Bot", eu-west-1, Nano) belongs to the kasso-core-engine app (Lovable). It was paused; now resumed.
- Tables (all 0 rows): profiles, user_roles, categories, products, plans, api_providers, ai_agents, usage_logs, settings, view api_cost_summary.
- Auth enabled with 2 users (nexiosghit@gmail.com, aitoolsdz1@gmail.com).
- Storage: one bucket `uploads`, 4 policies, 50 MB limit, any MIME type. No Edge Functions.
- Migrations: 6 files, RLS on 8 tables, 23 policies, `app_role` enum, `has_role()` function, `handle_new_user` trigger.
- Harrek repo has zero Supabase code, deps, or secrets.

Conclusion: this Supabase project has no tenant model, no API keys, no audit table, and serves a different app. It cannot be reused for Harrek as-is.

## 3. Three options

### Option (a): separate schema `harrek` inside project ddwfeozfkzwhapzgfeay

Tables added (in schema `harrek`): tenants, memberships, projects, jobs, brand_kits, references, api_keys, audit_logs (8 tables). Plus helper functions has_membership, has_role, is_admin_or_owner.

RLS: same shape as section 6, inside the `harrek` schema. Policies use auth.uid() and the membership table.

Risks of sharing with kasso-core-engine:
- Same database and compute: Harrek load affects kasso and vice versa (noisy neighbor).
- Same Supabase Auth user pool: a user registered in kasso exists in auth.users; Harrek must scope by membership, or a bug leaks access.
- Same storage bucket namespace and edge functions: name collisions; kasso's `handle_new_user` trigger may create profiles for Harrek signups unless coordinated.
- Same pause lifecycle: if either app is inactive for 7 days, the whole project pauses, taking both down.
- Shared org quotas (MAU, egress, storage, edge invocations) counted together.
- Free plan: 500 MB DB shared across both apps; 1 GB storage shared; 50 MB upload limit; 50k MAU shared; 5 GB egress shared; no backups; 1 day logs.

Best for: saving a free project slot when coupling is acceptable.

### Option (b): new dedicated Supabase project (recommended)

Tables added: same 8 tables, in the public schema (or `harrek` schema; public is fine for a dedicated project).

RLS: same shape as section 6.

Risks:
- Uses one of the 2 free active project slots. kasso already uses one, so Harrek becomes the second. No free slot remains for a third project.
- If created in the same organization as kasso, org-level quotas (MAU, egress, storage, edge invocations) are still summed across both projects. DB size is per project.
- A separate organization/account gives fully independent quotas and pausing, but requires a separate login and management.
- More operational surface: two dashboards, two sets of secrets.

Benefits:
- Independent pause lifecycle: kasso inactivity does not take Harrek down.
- Clean isolation: separate DB, auth users, storage, secrets.
- No trigger or schema collisions with kasso.

Free plan limits (per project, shared at org level): 500 MB DB, 1 GB storage, 50 MB upload, 50k MAU, 5 GB egress, 500k edge invocations, 2M realtime messages, pausing after 7 days inactivity, no automatic backups, 1 day logs.

### Option (c): no Supabase (custom auth in Harrek)

Tables added: none in Supabase. Auth implemented in Node/Worker with bcrypt or Argon2, JWT, file/KV storage.

RLS: none (tenant isolation enforced in application code only).

Risks:
- Reinvents password hashing, session revocation, OAuth, rate limiting.
- Tenant isolation depends entirely on correct application code; no database-level protection.
- File/KV storage scaling limits; harder to query audit logs.
- More maintenance burden.

Benefits:
- No external dependency, no quota, no pause, no cost.
- Fits existing file/KV architecture.
- Full control over data location.

## 4. Recommendation

Prefer Option (b): a new dedicated Supabase project. It gives independent pausing and clean isolation without coupling Harrek to kasso. Avoid Option (a) because shared pausing and shared auth users are risky for a client-facing SaaS. Choose Option (c) only if you prefer no external dependency and are willing to implement and maintain auth yourself.

If Option (b) is chosen, prefer a separate organization/account so quotas and pausing are fully independent. If that is not acceptable, create the project in the existing organization and accept shared org-level quotas.

## 5. Architecture (if Supabase is used)

- Supabase Auth handles users, passwords, sessions, and password reset. No custom password hashing.
- Postgres holds tenants, memberships, projects, jobs, brand_kits, references, api_keys, audit_logs.
- RLS enforces tenant isolation for direct Supabase client access using auth.uid() and membership checks.
- Per-client API keys are stored hashed (SHA-256) in api_keys. The backend validates them; they are not Supabase Auth users.
- The backend (Node/Worker) validates Supabase JWTs using the Supabase JWT secret or Supabase Auth getUser().
- Service-role credentials stay server-side only (Node/Worker). They never reach the frontend.
- Because service-role calls bypass RLS, the backend must filter every query by tenant_id in code. RLS alone does not protect service-role access.
- Never trust a tenant_id supplied by the frontend. Derive it from the verified principal's membership.

## 6. Proposed schema (SQL)

All statements are for a dedicated project (Option (b)). For Option (a), place tables in schema `harrek` and qualify names.

```sql
-- Extensions
create extension if not exists "pgcrypto";

-- Tenants
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  plan text not null default 'free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Memberships (user <-> tenant)
create type public.app_role as enum ('owner','admin','client');

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  role public.app_role not null default 'client',
  created_at timestamptz not null default now(),
  unique (user_id, tenant_id)
);

-- Projects
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  description text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Jobs (durable job record; live render state stays in KV, see section 7)
create table public.jobs (
  id text primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  created_by uuid references auth.users(id),
  brief text,
  status text not null default 'queued',
  media_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Brand kits (one per tenant)
create table public.brand_kits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

-- References
create table public.references (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text,
  description text,
  url text,
  created_at timestamptz not null default now()
);

-- API keys (per-client, machine auth)
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  key_hash text not null unique,
  key_prefix text not null,
  role public.app_role not null default 'client',
  scopes text[] not null default '{}',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

-- Audit logs (append-only)
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_api_key_id uuid references public.api_keys(id) on delete set null,
  role text,
  action text not null,
  resource_type text,
  resource_id text,
  ip text,
  user_agent text,
  result text not null default 'success',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
```

Helper functions (security definer, stable):

```sql
create or replace function public.has_membership(t uuid)
returns boolean language sql stable security definer as $$
  select exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = t);
$$;

create or replace function public.is_admin_or_owner(t uuid)
returns boolean language sql stable security definer as $$
  select exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = t and m.role in ('owner','admin'));
$$;
```

RLS policy shape (enable RLS on every table; service role bypasses RLS):

```sql
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
alter table public.projects enable row level security;
alter table public.jobs enable row level security;
alter table public.brand_kits enable row level security;
alter table public.references enable row level security;
alter table public.api_keys enable row level security;
alter table public.audit_logs enable row level security;

-- tenants: members read; owners update
create policy tenants_select on public.tenants for select
  using (exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = tenants.id));
create policy tenants_update on public.tenants for update
  using (exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = tenants.id and m.role = 'owner'));

-- memberships: see own + same-tenant (admin/owner see all in tenant)
create policy memberships_select on public.memberships for select
  using (user_id = auth.uid() or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = memberships.tenant_id and m.role in ('owner','admin')));
create policy memberships_insert on public.memberships for insert
  with check (exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = memberships.tenant_id and m.role = 'owner'));
create policy memberships_delete on public.memberships for delete
  using (exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.tenant_id = memberships.tenant_id and m.role = 'owner'));

-- projects: members read; any member create; admin/owner update/delete
create policy projects_select on public.projects for select using (public.has_membership(tenant_id));
create policy projects_insert on public.projects for insert with check (public.has_membership(tenant_id));
create policy projects_update on public.projects for update using (public.is_admin_or_owner(tenant_id));
create policy projects_delete on public.projects for delete using (public.is_admin_or_owner(tenant_id));

-- jobs: members read; any member create; members update; admin/owner delete
create policy jobs_select on public.jobs for select using (public.has_membership(tenant_id));
create policy jobs_insert on public.jobs for insert with check (public.has_membership(tenant_id));
create policy jobs_update on public.jobs for update using (public.has_membership(tenant_id));
create policy jobs_delete on public.jobs for delete using (public.is_admin_or_owner(tenant_id));

-- brand_kits: members read; admin/owner write
create policy brand_kits_select on public.brand_kits for select using (public.has_membership(tenant_id));
create policy brand_kits_insert on public.brand_kits for insert with check (public.is_admin_or_owner(tenant_id));
create policy brand_kits_update on public.brand_kits for update using (public.is_admin_or_owner(tenant_id));

-- references: members read; any member create; admin/owner update/delete
create policy references_select on public.references for select using (public.has_membership(tenant_id));
create policy references_insert on public.references for insert with check (public.has_membership(tenant_id));
create policy references_update on public.references for update using (public.is_admin_or_owner(tenant_id));
create policy references_delete on public.references for delete using (public.is_admin_or_owner(tenant_id));

-- api_keys: admin/owner only
create policy api_keys_all on public.api_keys for all
  using (public.is_admin_or_owner(tenant_id)) with check (public.is_admin_or_owner(tenant_id));

-- audit_logs: admin/owner read; no direct insert (service role only)
create policy audit_logs_select on public.audit_logs for select using (public.is_admin_or_owner(tenant_id));
```

## 7. Resources that stay outside Supabase

- Video files (MP4) stay on GitHub Releases. Reason: Supabase free storage is 1 GB per project with a 50 MB per-file upload limit; rendered videos exceed this. Existing release workflow already serves them. Do not move binaries into Supabase.
- Live job state stays in Cloudflare KV (Worker) and the Node file store. Reason: existing render pipeline depends on it; low-latency status updates; avoiding a migration that could break jobs. Supabase jobs table stores ownership and audit metadata (tenant, creator, media URL, status mirror), not the live render state. Migration of live state to Postgres is optional and phased.
- Brand assets that exceed 50 MB stay in existing storage (GitHub/Cloudflare). Only small metadata and references go to Supabase.
- Secrets (CALLBACK_SECRET, GEMINI_API_KEY, etc.) stay in GitHub secrets / Cloudflare env, never in Supabase tables.

## 8. Roles

- Owner: full control of an organization (billing, users, brand, jobs, media). Sees all organization resources.
- Admin: manage jobs, brand, references, users within an organization (no billing/delete organization). Sees organization resources within assigned permissions.
- Member: sees only assigned projects and resources.
- Client: sees explicitly authorized projects and jobs.
- Internal Worker/Service: machine-to-machine; can update job status, upload artifacts; scoped to an organization or global (service account).

Note: the canonical schema, RLS policies and helper functions now live in the version-controlled migration files under `supabase/migrations/`. The SQL in section 6 is a summary; the migration files are authoritative.

## 9. Authentication methods

- Users (Owner/Admin/Client): Supabase Auth (email + password). Supabase handles hashing and sessions. No custom password hashing.
- API clients: per-client API keys (prefix `hk_` + 32 random bytes, hashed at rest with SHA-256). Shown once at creation. Revocable.
- Internal services: service tokens (JWT) with short TTL, rotated. Or rely on CALLBACK_SECRET for worker callbacks.

Tokens:
- Session: Supabase Auth session (access token + refresh token managed by Supabase client; httpOnly cookie on server).
- API key: long-lived, hashed at rest, scoped to tenant + role. Used via `Authorization: Bearer <key>` or `X-API-Key`.
- Service token: JWT signed with server secret, audience=harrek-internal, 5 min TTL.

Storage of tokens: never in frontend code. API keys stored hashed in Postgres; raw shown once.

Revocation: API keys have `revoked_at` timestamp; checked on every request. Supabase Auth handles user session revocation.

## 9. Authentication methods

- Users (Owner/Admin/Client): Supabase Auth (email + password). Supabase handles hashing and sessions. No custom password hashing.
- API clients: per-client API keys (prefix `hk_` + 32 random bytes, hashed at rest with SHA-256). Shown once at creation. Revocable.
- Internal services: service tokens (JWT) with short TTL, rotated. Or rely on CALLBACK_SECRET for worker callbacks.

Tokens:
- Session: Supabase Auth session (access token + refresh token managed by Supabase client; httpOnly cookie on server).
- API key: long-lived, hashed at rest, scoped to tenant + role. Used via `Authorization: Bearer <key>` or `X-API-Key`.
- Service token: JWT signed with server secret, audience=harrek-internal, 5 min TTL.

Storage of tokens: never in frontend code. API keys stored hashed in Postgres; raw shown once.

Revocation: API keys have `revoked_at` timestamp; checked on every request. Supabase Auth handles user session revocation.

## 10. Authorization model

- Every request resolves to a principal: { userId or serviceId, tenantId, role }.
- Tenant isolation: all data scoped by tenantId. Queries filter by tenantId. Cross-tenant access returns 404 (not 403) to avoid leaking existence.
- Role checks: middleware `requireRole(...roles)` on routes.
- Resource ownership: jobs belong to a tenant (and optionally a user). A Client can only see own jobs unless Admin/Owner.

## 11. Rate limiting

- Per user/client (not IP only). Key: `rate:<tenantId>:<principalId>`.
- Sliding window: e.g. 60 req/min for API, 10 job creates/hour for Client, higher for Admin/Owner.
- Store counters in KV (Cloudflare) or in-memory (Node dev). Return 429 with Retry-After.

## 12. Upload restrictions

- Already: ALLOWED_MIME, ALLOWED_EXT, 25MB limit, 21 files. Keep and tighten:
  - Max file size 25MB (configurable per tenant/plan). Note Supabase free upload limit is 50 MB; keep 25 MB to stay safe.
  - Reject SVG and active types (already).
  - Validate magic bytes (not just extension/mime) for images.
  - Virus scan hook (optional, future).
  - Per-tenant storage quota.

## 13. WebSocket authentication

- If WebSockets are added (job progress stream), authenticate via query param token or first message. Validate token before accepting. Scope events to tenant. Currently no WS; design only.

## 14. Media endpoint protection

- /media/:id/:file and /api/jobs/:id: require auth. Validate that the job belongs to the caller's tenant. Return 404 for cross-tenant (no existence leak).

## 15. Audit logs

- Log sensitive operations: login, logout, API key create/revoke, brand change, job create/delete, user invite/remove, tenant changes.
- Fields: timestamp, tenantId, principalId, role, action, resource, ip, userAgent, result.
- Store in audit_logs table (append-only). Never log secrets/tokens. Insert via service role.

## 16. Password handling

- Handled by Supabase Auth. No custom hashing. If Option (c) is chosen instead, use bcrypt cost >= 12 or Argon2id.

## 17. Tenant isolation in storage

- Node: add tenantId to job records; store under jobs/<tenantId>/<id>. Brand/references under brand/<tenantId>. Or keep single global for dev (default tenant "default").
- Worker: KV keys prefixed with tenantId (e.g. `job:<tenantId>:<id>`). Brand: `brand:<tenantId>`.
- Migration: existing data assigned to default tenant.

## 18. Implementation plan (future)

Phase 1 (minimal):
- Create Supabase project (Option (b)) and run the schema SQL above.
- Add Supabase client to Node server and Worker (env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY).
- Add users via Supabase Auth; create a default tenant + membership on signup (trigger or backend).
- Add API keys table usage: create/list/revoke endpoints for Owner/Admin.
- Middleware: authenticate(req) -> principal or 401 (validate Supabase JWT or API key).
- Middleware: requireRole(...roles).
- Middleware: tenantScope(req) injects tenantId filter.
- Protect all /api/* except /api/health (and login/signup).
- Add /api/auth/login, /api/auth/refresh, /api/auth/logout, /api/auth/me (or use Supabase Auth directly).
- Add /api/keys (create/list/revoke) for Owner/Admin.
- Keep mock/dev mode: if no users exist, allow a "dev" principal (tenant "default", role Owner). Gate behind env (AUTH_DISABLED=1 for dev only; never in production).

Phase 2 (optional, future):
- OAuth/SSO, billing, per-tenant quotas, magic-byte validation, virus scan, migrate live job state to Postgres.

## 19. Constraints and non-goals

- Do not introduce heavy auth dependencies unless needed; Supabase client is the only new dependency.
- Preserve local dev and mock workflows (AUTH_DISABLED=1 or auto-dev principal).
- Do not break existing render jobs (job queue unchanged).
- Do not expose admin routes publicly without auth.
- No shared API key for all clients (per-client keys).
- No secrets in frontend code or logs.
- Service-role key never in frontend or committed.

## 20. Open questions / decisions needed

1. Option choice: (a), (b), or (c).
2. If (b): same organization as kasso, or separate organization/account.
3. Region for the new project (eu-west-1 to match kasso, or closer to users).
4. Email + password only in v1, or OAuth (Google) too.
5. Whether Cloudflare Access / Zero Trust should front the worker.
6. Billing/plan tiers and quotas.
7. Whether to migrate live job state from KV to Postgres (phased recommended: no).
8. Whether large videos stay on GitHub Releases (recommended: yes).
9. API key scopes (fine-grained vs role-based).

## 21. Migration plan (existing data)

- No Harrek data exists in Supabase today. No data migration needed for Option (b) or (c).
- For Option (a), coordinate with kasso migrations to avoid enum/trigger collisions.
- Existing Node/KV data: assign to default tenant "default" on first run (dev mode).
- Existing video files remain on GitHub Releases (no migration).
