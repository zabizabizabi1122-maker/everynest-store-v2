-- =============================================================================
-- EveryNest - Login throttle hardening (server-only execution)
-- =============================================================================
-- The app-level login throttle functions are server-only by design: they accept
-- a pseudonymous client IP hash and enforce per-email lockouts. Browser and
-- session clients must therefore never execute them directly. The Next.js
-- server calls them through the server-only Supabase service-role client.
--
-- This migration revokes EXECUTE from `anon`, `authenticated` and `public` on
-- the throttle functions. The Supabase Auth service itself (and the trusted
-- SECURITY DEFINER functions behind it) remain the provider-level defence.

revoke all on function public.check_login_allowed(text, text) from public;
revoke all on function public.check_login_allowed(text, text) from anon;
revoke all on function public.check_login_allowed(text, text) from authenticated;

revoke all on function public.record_login_attempt(text, text, boolean) from public;
revoke all on function public.record_login_attempt(text, text, boolean) from anon;
revoke all on function public.record_login_attempt(text, text, boolean) from authenticated;

-- Failure rows are cleaned up aggressively (1 day) while recording attempts as
-- well as while checking, so the throttle table cannot accumulate stale rows.

create or replace function public.record_login_attempt(
  p_email text,
  p_ip_hash text,
  p_success boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_ip text;
  v_key text;
  v_failures integer;
begin
  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_ip := nullif(btrim(coalesce(p_ip_hash, '')), '');

  if v_email is null or v_ip is null
     or char_length(v_email) > 254 or char_length(v_ip) > 64
  then
    return;
  end if;

  v_key := v_email || ':' || v_ip;

  delete from public.auth_login_throttle
   where last_failed_at < now() - interval '1 day';

  if coalesce(p_success, false) then
    delete from public.auth_login_throttle where key = v_key;
    return;
  end if;

  insert into public.auth_login_throttle (key, failures, first_failed_at, last_failed_at)
  values (v_key, 1, now(), now())
  on conflict (key) do update
    set failures = auth_login_throttle.failures + 1,
        last_failed_at = now(),
        blocked_until = case
          when auth_login_throttle.failures + 1 >= 5
            then now() + interval '15 minutes'
          else auth_login_throttle.blocked_until
        end;
end;
$$;

comment on function public.record_login_attempt(text, text, boolean) is
  'Records a login result. Five failures lock the pair for 15 minutes; success clears it. Server-only.';
