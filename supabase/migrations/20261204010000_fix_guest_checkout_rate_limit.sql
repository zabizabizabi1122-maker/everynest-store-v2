-- =============================================================================
-- EveryNest - Fix guest checkout rate-limit counter storage
-- =============================================================================
-- Migration 20261202000000 created `guest_checkout_throttle` with `key text
-- primary key` and updated that single row on conflict, which kept count(*)
-- at <= 1 so the 5/hour phone and 10/hour client-hash limits could never fire.
--
-- Replace the primary key on `key` with a surrogate identity `id` so each
-- allowed attempt writes one timestamped row, index `(key, attempted_at desc)`,
-- and update `public.can_place_guest_order` accordingly.
-- =============================================================================

alter table public.guest_checkout_throttle
  drop constraint if exists guest_checkout_throttle_pkey;

alter table public.guest_checkout_throttle
  add column if not exists id bigint generated always as identity;

alter table public.guest_checkout_throttle
  add constraint guest_checkout_throttle_pkey primary key (id);

create index if not exists guest_checkout_throttle_key_attempted_idx
  on public.guest_checkout_throttle (key, attempted_at desc);

create or replace function public.can_place_guest_order(p_phone text, p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_hash text;
  v_phone_key text;
  v_hash_key text;
  v_count integer;
begin
  v_phone := nullif(lower(btrim(coalesce(p_phone, ''))), '');
  v_hash := nullif(btrim(coalesce(p_client_hash, '')), '');

  if v_phone is null then
    return false;
  end if;

  -- Aggressive cleanup: throttle rows older than the rate-limit window are gone.
  delete from public.guest_checkout_throttle
   where attempted_at < now() - interval '1 hour';

  v_phone_key := 'phone:' || v_phone;

  select count(*) into v_count
    from public.guest_checkout_throttle t
   where t.key = v_phone_key
     and t.attempted_at > now() - interval '1 hour';

  if v_count >= 5 then
    return false;
  end if;

  v_hash_key := case
    when v_hash is null then null
    else 'hash:' || v_hash
  end;

  if v_hash_key is not null then
    select count(*) into v_count
      from public.guest_checkout_throttle t
     where t.key = v_hash_key
       and t.attempted_at > now() - interval '1 hour';

    if v_count >= 10 then
      return false;
    end if;
  end if;

  insert into public.guest_checkout_throttle (key, attempted_at)
  values (v_phone_key, now());

  if v_hash_key is not null then
    insert into public.guest_checkout_throttle (key, attempted_at)
    values (v_hash_key, now());
  end if;

  return true;
end;
$$;

revoke all on function public.can_place_guest_order(text, text) from public;
revoke all on function public.can_place_guest_order(text, text) from anon;
revoke all on function public.can_place_guest_order(text, text) from authenticated;

grant execute on function public.can_place_guest_order(text, text) to anon, authenticated;

comment on function public.can_place_guest_order(text, text) is
  'Server-side guest checkout rate limit: max 5 orders per phone and 10 per client hash per hour.';
