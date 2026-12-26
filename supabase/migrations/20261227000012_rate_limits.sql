-- Distributed rate limiting store (phase 3.4).
-- Atomic counter per key within a sliding window. Used by the Node backend
-- via the rate_limit_increment RPC so that multiple instances share one limit.

create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 minute'
);

alter table public.rate_limits enable row level security;

-- Only service_role may read/write; authenticated/anon have no access.
revoke all on table public.rate_limits from anon;
revoke all on table public.rate_limits from authenticated;
grant all on table public.rate_limits to service_role;

create or replace function public.rate_limit_increment(p_key text, p_window_ms integer)
returns table (count integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_window interval := (p_window_ms || ' milliseconds')::interval;
  v_row public.rate_limits%rowtype;
begin
  -- Atomic upsert with row lock.
  insert into public.rate_limits (key, count, window_start, expires_at)
  values (p_key, 1, v_now, v_now + v_window)
  on conflict (key) do update
    set count = case
          when public.rate_limits.expires_at < v_now then 1
          else public.rate_limits.count + 1
        end,
        window_start = case
          when public.rate_limits.expires_at < v_now then v_now
          else public.rate_limits.window_start
        end,
        expires_at = case
          when public.rate_limits.expires_at < v_now then v_now + v_window
          else public.rate_limits.expires_at
        end
  returning * into v_row;

  count := v_row.count;
  reset_at := v_row.expires_at;
  return next;
end;
$$;

revoke all on function public.rate_limit_increment(text, integer) from public;
grant execute on function public.rate_limit_increment(text, integer) to service_role;

-- Cleanup helper for expired rows (optional, run periodically).
create or replace function public.rate_limit_cleanup()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.rate_limits where expires_at < now();
$$;
revoke all on function public.rate_limit_cleanup() from public;
grant execute on function public.rate_limit_cleanup() to service_role;
