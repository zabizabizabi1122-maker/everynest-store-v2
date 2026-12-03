-- =============================================================================
-- EveryNest - Guest checkout abuse protection tests (pgTAP)
-- =============================================================================
-- Run with a local Supabase database after applying all migrations:
--
--   npx supabase start
--   npx supabase test db
--
-- STATUS: NOT EXECUTED YET (no local Docker engine in this environment).
-- These assertions describe the intended guarantees of the guest checkout
-- rate limit and must be run against a local stack before the layer is treated
-- as verified.
-- =============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(15);

-- -----------------------------------------------------------------------------
-- Throttle table: RLS enabled, no client access.
-- -----------------------------------------------------------------------------
select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'guest_checkout_throttle'
      and c.relrowsecurity
  ),
  'guest_checkout_throttle has RLS enabled'
);

select ok(
  not has_table_privilege('anon', 'public.guest_checkout_throttle', 'SELECT'),
  'anon cannot read the guest checkout throttle table directly'
);

select ok(
  not has_table_privilege('anon', 'public.guest_checkout_throttle', 'INSERT'),
  'anon cannot insert into the guest checkout throttle table directly'
);

select ok(
  not has_table_privilege('anon', 'public.guest_checkout_throttle', 'UPDATE'),
  'anon cannot update the guest checkout throttle table directly'
);

select ok(
  not has_table_privilege('anon', 'public.guest_checkout_throttle', 'DELETE'),
  'anon cannot delete from the guest checkout throttle table directly'
);

-- -----------------------------------------------------------------------------
-- Trusted server function and its call surface.
-- -----------------------------------------------------------------------------
select ok(
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'can_place_guest_order'
      and p.prosecdef
  ),
  'can_place_guest_order is SECURITY DEFINER'
);

select ok(
  has_function_privilege('anon', 'public.can_place_guest_order(text, text)', 'EXECUTE'),
  'anon can call can_place_guest_order (trusted server-side RPC)'
);

select ok(
  not has_function_privilege('public', 'public.can_place_guest_order(text, text)', 'EXECUTE'),
  'public cannot call can_place_guest_order'
);

-- -----------------------------------------------------------------------------
-- Rate limit behaviour: 5 orders per phone per hour, 10 per client hash per hour.
-- -----------------------------------------------------------------------------
delete from public.guest_checkout_throttle;

insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');
insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');
insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');
insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');
insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');

select is(
  public.can_place_guest_order('+923001234567', 'client-hash-1'),
  false,
  'guest checkout phone rate limit of 5 per hour is enforced'
);

delete from public.guest_checkout_throttle;

insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');
insert into public.guest_checkout_throttle (key) values ('phone:+923001234567');

select is(
  public.can_place_guest_order('+923001234567', 'client-hash-1'),
  true,
  'guest checkout allows a phone under the 5 per hour limit'
);

select ok(
  exists (
    select 1 from public.guest_checkout_throttle
    where key = 'phone:+923001234567'
  ),
  'an allowed checkout records the phone throttle key'
);

select ok(
  exists (
    select 1 from public.guest_checkout_throttle
    where key = 'hash:client-hash-1'
  ),
  'an allowed checkout records the client hash throttle key'
);

delete from public.guest_checkout_throttle;

insert into public.guest_checkout_throttle (key)
select 'hash:client-hash-2' from generate_series(1, 10) as g;

select is(
  public.can_place_guest_order('+923001234567', 'client-hash-2'),
  false,
  'guest checkout client hash rate limit of 10 per hour is enforced'
);

select ok(
  not exists (
    select 1 from public.guest_checkout_throttle
    where key = 'phone:+923001234567'
  ),
  'a blocked checkout does not record a phone throttle key'
);

delete from public.guest_checkout_throttle;

insert into public.guest_checkout_throttle (key)
select 'hash:client-hash-2' from generate_series(1, 9) as g;

select is(
  public.can_place_guest_order('+923001234567', 'client-hash-2'),
  true,
  'guest checkout allows a client hash under the 10 per hour limit'
);

select * from finish();

rollback;
