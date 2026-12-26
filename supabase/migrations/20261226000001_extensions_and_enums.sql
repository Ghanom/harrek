-- Migration: 20261226000001_extensions_and_enums
-- Purpose: Enable required extensions and define the application role enum.
-- Status: PREPARED, NOT APPLIED. Apply only after the dedicated Supabase project exists and is approved.

-- Required extension for UUID generation and crypto helpers.
create extension if not exists "pgcrypto";

-- Application roles. Note: 'member' added per the company-wide tenant access decision.
-- 'internal' is a machine role used by the Harrek worker/service account.
do $$ begin
  create type public.app_role as enum ('owner','admin','member','client','internal');
exception when duplicate_object then null; end $$;
