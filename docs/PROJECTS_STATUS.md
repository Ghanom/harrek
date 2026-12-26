# Projects storage status (phase 3.4)

## Current state
Projects are stored only in Supabase (`public.projects`). There are no project
routes in the Node backend (`server/index.mjs`); the backend never reads or
writes the `projects` table directly. Project access control is enforced by
Supabase RLS and grants (see migrations 000006-000009).

## Tenant isolation
Tenant isolation for projects is provided by Supabase RLS (`has_permission`,
`is_org_owner`) and composite foreign keys, not by the Node backend. The Node
backend does not expose project endpoints, so no backend-side project tenant
filtering exists yet.

## Future work
- Add authenticated Node backend routes for projects if needed.
- When added, enforce tenant filtering on every query (service role bypasses RLS).
- Add integration tests for project tenant isolation at that time.

Status: NOT COMPLETE at the backend level. Do not claim project isolation is
implemented in the Node backend.
