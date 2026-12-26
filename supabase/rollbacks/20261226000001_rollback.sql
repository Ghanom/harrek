-- Rollback: 20261226000001_extensions_and_enums
drop type if exists public.app_role cascade;
-- pgcrypto extension is left in place (shared, harmless).
