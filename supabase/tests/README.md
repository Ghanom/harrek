# Supabase SQL security tests (prepared, not executed)

These SQL files are intended to run against a real PostgreSQL database (local or the
Harrek Supabase project). They are NOT executed in CI today because no PostgreSQL
instance is available in this repository's test environment.

## How to run locally

1. Start a local PostgreSQL 15+ instance (for example with Docker):

   docker run --rm -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:15

2. Create the auth schema stub and load migrations:

   psql -h localhost -U postgres -d postgres -f supabase/tests/00_harness.sql
   for f in supabase/migrations/*.sql; do psql -h localhost -U postgres -d postgres -f "$f"; done

3. Run the tests:

   psql -h localhost -U postgres -d postgres -f supabase/tests/01_rls_access_matrix.sql

Each test file wraps its assertions in a transaction that rolls back, so no data
persists.

## Distinction of test kinds

- Local SQL tests (this directory): prepared, require a running PostgreSQL instance.
  They are NOT executed in this repository's CI.
- Simulated/static tests: tests/supabase-migration-security.test.mjs, executed by
  `npm test` in CI. They check migration files for required patterns only.
- Tests against the actual Supabase project: to be run manually after the project
  exists and migrations are applied, using the same SQL files with the Supabase SQL
  editor or psql against the project connection string.

## What is NOT done here

- No database is created. No migration is applied. No Owner account is created.
