-- =============================================================================
-- EveryNest - Easypaisa and JazzCash payments tests (pgTAP)
-- =============================================================================
-- Run with a local Supabase database after applying all migrations:
--
--   npx supabase start
--   npx supabase test db
--
-- STATUS: NOT EXECUTED YET (no local Docker engine in this environment).
-- These assertions verify the Easypaisa/JazzCash schema, RLS, grants,
-- provider toggles, online checkout wrapper, callback verification, and
-- expiry sweep.
-- =============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(20);

-- -----------------------------------------------------------------------------
-- 1. Ledger & provider settings tables: RLS and least-privilege grants.
-- -----------------------------------------------------------------------------
select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'payment_events'
      and c.relrowsecurity
  ),
  'payment_events has RLS enabled'
);

select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'payment_provider_settings'
      and c.relrowsecurity
  ),
  'payment_provider_settings has RLS enabled'
);

select ok(
  not has_table_privilege('anon', 'public.payment_events', 'SELECT'),
  'anon cannot read payment_events'
);

select ok(
  not has_table_privilege('authenticated', 'public.payment_events', 'SELECT'),
  'authenticated cannot read payment_events'
);

select ok(
  not has_table_privilege('anon', 'public.payment_provider_settings', 'SELECT'),
  'anon cannot read payment_provider_settings directly'
);

select ok(
  not has_table_privilege('authenticated', 'public.payment_provider_settings', 'UPDATE'),
  'authenticated cannot update payment_provider_settings directly'
);

-- -----------------------------------------------------------------------------
-- 2. RPC execute surface.
-- -----------------------------------------------------------------------------
select ok(
  has_function_privilege('anon', 'public.get_enabled_payment_providers()', 'EXECUTE'),
  'anon can call get_enabled_payment_providers'
);

select ok(
  has_function_privilege('anon', 'public.place_online_order(text, uuid, jsonb, text, text, text, text, text, text, text)', 'EXECUTE'),
  'anon can call place_online_order'
);

select ok(
  has_function_privilege('anon', 'public.abandon_online_order(uuid, text)', 'EXECUTE'),
  'anon can call abandon_online_order'
);

select ok(
  has_function_privilege('anon', 'public.get_payment_result(text)', 'EXECUTE'),
  'anon can call get_payment_result'
);

select ok(
  not has_function_privilege('anon', 'public.record_payment_event(text, text, text, text, text, bigint, text, text)', 'EXECUTE'),
  'anon cannot call record_payment_event'
);

select ok(
  not has_function_privilege('authenticated', 'public.record_payment_event(text, text, text, text, text, bigint, text, text)', 'EXECUTE'),
  'authenticated cannot call record_payment_event'
);

select ok(
  not has_function_privilege('anon', 'public.expire_online_orders()', 'EXECUTE'),
  'anon cannot call expire_online_orders'
);

select ok(
  not has_function_privilege('authenticated', 'public.expire_online_orders()', 'EXECUTE'),
  'authenticated cannot call expire_online_orders'
);

select ok(
  not has_function_privilege('anon', 'public.list_payment_transactions(integer, integer, text, text, text)', 'EXECUTE'),
  'anon cannot call list_payment_transactions'
);

select ok(
  not has_function_privilege('anon', 'public.set_payment_provider_settings(text, boolean, boolean)', 'EXECUTE'),
  'anon cannot call set_payment_provider_settings'
);

-- -----------------------------------------------------------------------------
-- 3. Default provider settings & SafePay retirement.
-- -----------------------------------------------------------------------------
select ok(
  not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'place_safepay_order'
  ),
  'legacy SafePay RPC place_safepay_order was retired'
);

select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'payment_tracker'
  ),
  'legacy payment_tracker column was dropped from orders'
);

select is(
  (select count(*)::integer from public.payment_provider_settings where provider in ('easypaisa', 'jazzcash')),
  2,
  'both easypaisa and jazzcash settings rows exist'
);

select is(
  public.get_payment_result('invalid-token'),
  null::jsonb,
  'get_payment_result returns null for malformed tokens'
);

select * from finish();

rollback;
