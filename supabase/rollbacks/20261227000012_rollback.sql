drop function if exists public.rate_limit_cleanup();
drop function if exists public.rate_limit_increment(text, integer);
drop table if exists public.rate_limits;
