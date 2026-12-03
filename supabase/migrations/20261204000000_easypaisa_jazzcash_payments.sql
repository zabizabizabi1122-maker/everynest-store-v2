-- =============================================================================
-- EveryNest - Easypaisa and JazzCash online payments
-- =============================================================================
-- Replaces the earlier SafePay proof of concept with the two Pakistani wallets
-- the store actually uses. The guest, no-account checkout model and the COD
-- path are unchanged.
--
-- Security model:
--   * `public.place_order` still creates COD orders. `place_online_order`
--     wraps it, snapshots the database-calculated total, opens a 30 minute
--     window and issues a per-order 256-bit guest result token.
--   * The browser never receives merchant secrets. Signed gateway fields are
--     built in a Server Component and posted from our own /checkout/pay route.
--   * Only a callback whose HMAC/secure hash validates may change payment
--     state. Verification happens in the route handler before the service-role
--     RPC runs; the RPC repeats the amount and provider checks.
--   * `payment_events` is an append-only ledger keyed by a unique event token,
--     so gateway retries cannot credit an order twice. No raw payloads, wallet
--     numbers or card data are stored.
--   * Enabling a provider is an explicit database setting; credentials remain
--     server environment variables and are never written to the database.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Retire the SafePay routines
-- -----------------------------------------------------------------------------
drop function if exists public.record_safepay_payment_event(text, text, text, bigint, text, uuid, text);
drop function if exists public.get_safepay_payment_result(text);
drop function if exists public.expire_safepay_orders();
drop function if exists public.abandon_safepay_order(uuid, text);
drop function if exists public.attach_safepay_tracker(uuid, text, text);
drop function if exists public.place_safepay_order(uuid, jsonb, text, text, text, text, text, text, text);

-- -----------------------------------------------------------------------------
-- 1. Shared JSON helpers without the gateway tracker column
-- -----------------------------------------------------------------------------
create or replace function private.order_result_json(p_order public.orders)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_order.id,
    'orderNumber', p_order.order_number,
    'status', p_order.status,
    'subtotalPaisa', p_order.subtotal_paisa::text,
    'shippingPaisa', p_order.shipping_paisa::text,
    'discountPaisa', p_order.discount_paisa::text,
    'totalPaisa', p_order.total_paisa::text,
    'paymentMethod', p_order.payment_method,
    'paymentStatus', p_order.payment_status,
    'paymentAmountPaisa', p_order.payment_amount_paisa::text,
    'paymentAccessToken', p_order.payment_result_token,
    'paymentExpiresAt', p_order.payment_expires_at,
    'customerName', p_order.customer_name,
    'phone', p_order.phone,
    'email', p_order.email,
    'address', p_order.address,
    'city', p_order.city,
    'requirements', p_order.requirements,
    'notes', p_order.notes,
    'createdAt', p_order.created_at,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'productName', oi.product_name,
            'variantLabel', oi.variant_label,
            'quantity', oi.quantity,
            'pricePaisa', oi.price_paisa,
            'lineTotalPaisa', (oi.price_paisa::bigint * oi.quantity::bigint)::text
          )
          order by oi.id
        )
        from public.order_items oi
        where oi.order_id = p_order.id
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function private.order_result_json(public.orders) from public;
revoke all on function private.order_result_json(public.orders) from anon;
revoke all on function private.order_result_json(public.orders) from authenticated;

create or replace function private.order_detail_json(p_order public.orders)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_order.id,
    'orderNumber', p_order.order_number,
    'status', p_order.status,
    'subtotalPaisa', p_order.subtotal_paisa::text,
    'shippingPaisa', p_order.shipping_paisa::text,
    'discountPaisa', p_order.discount_paisa::text,
    'totalPaisa', p_order.total_paisa::text,
    'paymentMethod', p_order.payment_method,
    'paymentStatus', p_order.payment_status,
    'paymentAmountPaisa', p_order.payment_amount_paisa::text,
    'paymentCurrency', p_order.payment_currency,
    'paymentExpiresAt', p_order.payment_expires_at,
    'paidAt', p_order.paid_at,
    'paymentReference', p_order.payment_reference,
    'paymentFailureReason', p_order.payment_failure_reason,
    'customerName', p_order.customer_name,
    'phone', p_order.phone,
    'email', p_order.email,
    'address', p_order.address,
    'city', p_order.city,
    'requirements', p_order.requirements,
    'notes', p_order.notes,
    'createdAt', p_order.created_at,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', oi.id,
            'productName', oi.product_name,
            'variantLabel', oi.variant_label,
            'pricePaisa', oi.price_paisa,
            'quantity', oi.quantity,
            'lineTotalPaisa', (oi.price_paisa::bigint * oi.quantity::bigint)::text
          )
          order by oi.id
        )
        from public.order_items oi
        where oi.order_id = p_order.id
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function private.order_detail_json(public.orders) from public;
revoke all on function private.order_detail_json(public.orders) from anon;
revoke all on function private.order_detail_json(public.orders) from authenticated;

create or replace function private.order_summary_json(p_order public.orders)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_order.id,
    'orderNumber', p_order.order_number,
    'status', p_order.status,
    'totalPaisa', p_order.total_paisa::text,
    'paymentMethod', p_order.payment_method,
    'paymentStatus', p_order.payment_status,
    'customerName', p_order.customer_name,
    'city', p_order.city,
    'itemCount', (select count(*)::integer from public.order_items oi where oi.order_id = p_order.id),
    'createdAt', p_order.created_at
  );
$$;

revoke all on function private.order_summary_json(public.orders) from public;
revoke all on function private.order_summary_json(public.orders) from anon;
revoke all on function private.order_summary_json(public.orders) from authenticated;

-- -----------------------------------------------------------------------------
-- 2. Order payment state: replace SafePay with Easypaisa / JazzCash
-- -----------------------------------------------------------------------------
alter table public.orders
  drop constraint if exists orders_payment_consistency_check,
  drop constraint if exists orders_payment_tracker_format,
  drop constraint if exists orders_payment_method_check;

drop index if exists public.orders_payment_tracker_unique;

-- The SafePay feature never went live in this project. Normalise any local
-- experiment rows before the new method check is applied, then drop the
-- provider-specific tracker column.
update public.orders
   set payment_method = 'cod',
       payment_status = 'not_required',
       payment_amount_paisa = null,
       payment_currency = null,
       payment_tracker = null,
       payment_result_token = null,
       payment_expires_at = null,
       payment_reference = null,
       paid_at = null,
       payment_failure_reason = null
 where payment_method not in ('cod', 'easypaisa', 'jazzcash');

alter table public.orders drop column if exists payment_tracker;

alter table public.orders
  add constraint orders_payment_method_check check (
    payment_method in ('cod', 'easypaisa', 'jazzcash')
  ),
  add constraint orders_payment_consistency_check check (
    (
      payment_method = 'cod'
      and payment_status = 'not_required'
      and payment_amount_paisa is null
      and payment_currency is null
      and payment_result_token is null
      and payment_expires_at is null
      and paid_at is null
    )
    or (
      payment_method in ('easypaisa', 'jazzcash')
      and payment_status in (
        'awaiting_payment', 'paid', 'expired', 'failed', 'refunded'
      )
      and payment_amount_paisa is not null
      and payment_currency = 'PKR'
      and payment_result_token is not null
      and payment_expires_at is not null
    )
  );

comment on column public.orders.payment_method is
  'cod (default), easypaisa or jazzcash. COD orders never carry gateway state.';
comment on column public.orders.payment_status is
  'not_required for COD; awaiting_payment/paid/expired/failed/refunded for online orders. Only a verified callback sets paid.';
comment on column public.orders.payment_amount_paisa is
  'Database-calculated total snapshot sent to the gateway, in paisa.';
comment on column public.orders.payment_currency is
  'Gateway currency; always PKR for EveryNest.';
comment on column public.orders.payment_result_token is
  '256-bit guest capability token for the display-only payment result page.';
comment on column public.orders.payment_expires_at is
  'Deadline after which an unpaid online order is cancelled and stock restored.';
comment on column public.orders.payment_reference is
  'Verified gateway reference (provider:transaction). Never wallet or card data.';
comment on column public.orders.paid_at is
  'Set only by a verified payment callback.';
comment on column public.orders.payment_failure_reason is
  'Short internal reason such as gateway_payment_failed or payment_expired. No wallet data.';

-- -----------------------------------------------------------------------------
-- 3. Payment event ledger: generic provider column
-- -----------------------------------------------------------------------------
-- SafePay ledger rows are meaningless after the gateway was retired and cannot
-- be mapped to the new providers. Remove only those legacy experiment rows.
delete from public.payment_events where provider = 'safepay';

alter table public.payment_events drop constraint if exists payment_events_provider_check;
alter table public.payment_events rename column provider_tracker to provider_reference;

alter table public.payment_events
  add constraint payment_events_provider_check check (
    provider in ('easypaisa', 'jazzcash')
  );

create index if not exists payment_events_provider_idx
  on public.payment_events (provider, received_at desc);
create index if not exists payment_events_outcome_idx
  on public.payment_events (outcome, received_at desc);

comment on table public.payment_events is
  'Append-only Easypaisa/JazzCash callback ledger. No raw payloads, wallet numbers or card data. Written only by the service-role RPC.';

-- -----------------------------------------------------------------------------
-- 4. Provider enable/disable settings (credentials stay in env)
-- -----------------------------------------------------------------------------
create table if not exists public.payment_provider_settings (
  provider    text primary key
              check (provider in ('easypaisa', 'jazzcash')),
  enabled     boolean not null default false,
  sandbox     boolean not null default true,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);

alter table public.payment_provider_settings enable row level security;

revoke all on table public.payment_provider_settings from public;
revoke all on table public.payment_provider_settings from anon;
revoke all on table public.payment_provider_settings from authenticated;

grant select on table public.payment_provider_settings to authenticated;
grant select, insert, update on table public.payment_provider_settings to service_role;

drop policy if exists payment_provider_settings_select_staff
  on public.payment_provider_settings;

create policy payment_provider_settings_select_staff
  on public.payment_provider_settings
  for select
  to authenticated
  using (private.is_staff());

insert into public.payment_provider_settings (provider, enabled, sandbox)
values
  ('easypaisa', false, true),
  ('jazzcash', false, true)
on conflict (provider) do nothing;

comment on table public.payment_provider_settings is
  'Admin-controlled enable/sandbox switches. Merchant credentials are environment variables, never stored here.';

-- The anonymous checkout only needs to know which methods are switched on.
-- This exposes no credentials and no settings beyond the provider name.
create or replace function public.get_enabled_payment_providers()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(provider order by provider),
    '[]'::jsonb
  )
  from public.payment_provider_settings
  where enabled;
$$;

revoke all on function public.get_enabled_payment_providers() from public;
revoke all on function public.get_enabled_payment_providers() from anon;
revoke all on function public.get_enabled_payment_providers() from authenticated;

comment on function public.get_enabled_payment_providers() is
  'Public, secret-free list of providers an admin has switched on.';

grant execute on function public.get_enabled_payment_providers()
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Start an online checkout
-- -----------------------------------------------------------------------------
create or replace function public.place_online_order(
  p_method          text,
  p_idempotency_key uuid,
  p_items           jsonb,
  p_customer_name   text,
  p_phone           text,
  p_address         text,
  p_city            text,
  p_email           text default null,
  p_requirements    text default null,
  p_notes           text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_method   text := lower(btrim(coalesce(p_method, '')));
  v_result   jsonb;
  v_order    public.orders;
  v_existing public.orders;
  v_token    text;
begin
  if v_method not in ('easypaisa', 'jazzcash') then
    raise exception 'Unsupported online payment method'
      using errcode = '22023';
  end if;

  if p_idempotency_key is null then
    raise exception 'A valid checkout key is required'
      using errcode = '22023';
  end if;

  -- Serialize retries for one checkout key. Without this, two browser retries
  -- could race and try to turn the same order into an online order twice.
  perform pg_advisory_xact_lock(
    hashtextextended('checkout:' || p_idempotency_key::text, 0)
  );

  select *
    into v_existing
    from public.orders o
   where o.idempotency_key = p_idempotency_key;

  if found then
    -- `place_order` revalidates the request fingerprint for an existing key.
    v_result := public.place_order(
      p_idempotency_key,
      p_items,
      p_customer_name,
      p_phone,
      p_address,
      p_city,
      p_email,
      p_requirements,
      p_notes
    );

    if v_existing.payment_method in ('easypaisa', 'jazzcash') then
      if v_existing.payment_status = 'paid' then
        return private.order_result_json(v_existing);
      end if;

      if v_existing.payment_method <> v_method then
        raise exception 'This checkout was already started with another payment method'
          using errcode = 'P0003';
      end if;

      if v_existing.status = 'cancelled'
         or v_existing.payment_status in ('expired', 'failed', 'refunded') then
        raise exception 'This checkout can no longer be used'
          using errcode = 'P0003';
      end if;

      return private.order_result_json(v_existing);
    end if;

    -- A previous COD order must never be converted into an online payment.
    raise exception 'This checkout key was used with different details'
      using errcode = 'P0003';
  end if;

  -- Reuses the COD validation, stock locking, rate limit and idempotency path.
  v_result := public.place_order(
    p_idempotency_key,
    p_items,
    p_customer_name,
    p_phone,
    p_address,
    p_city,
    p_email,
    p_requirements,
    p_notes
  );

  select *
    into v_order
    from public.orders o
   where o.id = (v_result ->> 'id')::uuid
     for update;

  if not found then
    raise exception 'The order could not be confirmed'
      using errcode = 'P0001';
  end if;

  if v_order.payment_method in ('easypaisa', 'jazzcash') then
    -- A concurrent online retry won the same key.
    if v_order.payment_method <> v_method then
      raise exception 'This checkout was already started with another payment method'
        using errcode = 'P0003';
    end if;

    if v_order.status = 'cancelled'
       or v_order.payment_status in ('expired', 'failed', 'refunded') then
      raise exception 'This checkout can no longer be used'
        using errcode = 'P0003';
    end if;

    return private.order_result_json(v_order);
  end if;

  if v_order.payment_method <> 'cod' or v_order.payment_status <> 'not_required' then
    raise exception 'This checkout key was used with different details'
      using errcode = 'P0003';
  end if;

  -- `place_order` stamps created_at with this transaction's now(). If a
  -- concurrent COD request won the key, its timestamp belongs to another
  -- transaction, so refuse to convert it.
  if v_order.created_at <> now() then
    raise exception 'This checkout key was used with different details'
      using errcode = 'P0003';
  end if;

  -- 256 bits of randomness. This token only unlocks the display-only result
  -- page; it cannot change payment state.
  v_token := replace(
    gen_random_uuid()::text || gen_random_uuid()::text,
    '-',
    ''
  );

  update public.orders
     set payment_method = v_method,
         payment_status = 'awaiting_payment',
         payment_amount_paisa = total_paisa,
         payment_currency = 'PKR',
         payment_result_token = v_token,
         payment_expires_at = now() + interval '30 minutes',
         payment_failure_reason = null
   where id = v_order.id
  returning * into v_order;

  return private.order_result_json(v_order);
end;
$$;

revoke all on function public.place_online_order(text, uuid, jsonb, text, text, text, text, text, text, text) from public;
revoke all on function public.place_online_order(text, uuid, jsonb, text, text, text, text, text, text, text) from anon;
revoke all on function public.place_online_order(text, uuid, jsonb, text, text, text, text, text, text, text) from authenticated;

comment on function public.place_online_order(text, uuid, jsonb, text, text, text, text, text, text, text) is
  'Guest Easypaisa/JazzCash checkout. Wraps place_order, snapshots the DB total and issues a 30 minute payment window.';

grant execute on function public.place_online_order(text, uuid, jsonb, text, text, text, text, text, text, text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Abandon an order when the signed form cannot be created
-- -----------------------------------------------------------------------------
create or replace function public.abandon_online_order(
  p_order_id     uuid,
  p_access_token text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_item  record;
  v_token text := lower(btrim(coalesce(p_access_token, '')));
begin
  if p_order_id is null or v_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid payment reference'
      using errcode = 'P0006';
  end if;

  select *
    into v_order
    from public.orders o
   where o.id = p_order_id
     for update;

  if not found
     or v_order.payment_method not in ('easypaisa', 'jazzcash')
     or v_order.payment_result_token <> v_token then
    raise exception 'Invalid payment reference'
      using errcode = 'P0006';
  end if;

  -- Never let a guest-triggered cleanup touch a paid order.
  if v_order.payment_status = 'paid'
     or v_order.status = 'cancelled'
     or v_order.payment_status not in ('awaiting_payment', 'failed') then
    return false;
  end if;

  update public.orders
     set status = 'cancelled',
         payment_status = 'failed',
         payment_failure_reason = 'checkout_setup_failed'
   where id = v_order.id
  returning * into v_order;

  for v_item in
    select oi.variant_id, oi.quantity
      from public.order_items oi
     where oi.order_id = v_order.id
     order by oi.variant_id
  loop
    perform private.apply_stock_movement(
      v_item.variant_id,
      v_item.quantity,
      'return',
      null,
      'Payment setup failure for order ' || v_order.order_number,
      v_order.id
    );
  end loop;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    null,
    'order.payment_setup_failed',
    'orders',
    v_order.id::text,
    jsonb_build_object('orderNumber', v_order.order_number)
  );

  return true;
end;
$$;

revoke all on function public.abandon_online_order(uuid, text) from public;
revoke all on function public.abandon_online_order(uuid, text) from anon;
revoke all on function public.abandon_online_order(uuid, text) from authenticated;

comment on function public.abandon_online_order(uuid, text) is
  'Cancels an unpaid Easypaisa/JazzCash order and restores stock once. Requires the guest result token.';

grant execute on function public.abandon_online_order(uuid, text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Verified callback processing (service role only)
-- -----------------------------------------------------------------------------
create or replace function public.record_payment_event(
  p_provider          text,
  p_event_token       text,
  p_event_type        text,
  p_order_number      text,
  p_provider_reference text default null,
  p_amount_paisa      bigint default null,
  p_currency          text default null,
  p_state             text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event       public.payment_events;
  v_order       public.orders;
  v_outcome     text;
  v_provider    text := lower(btrim(coalesce(p_provider, '')));
  v_event_token text := btrim(coalesce(p_event_token, ''));
  v_event_type  text := btrim(coalesce(p_event_type, ''));
  v_order_no    text := btrim(coalesce(p_order_number, ''));
  v_reference   text := nullif(btrim(coalesce(p_provider_reference, '')), '');
  v_currency    text := nullif(upper(btrim(coalesce(p_currency, ''))), '');
  -- Negative/invalid amounts are recorded as NULL instead of rejecting the whole
  -- signed event, so a malformed gateway retry cannot wedge the retry queue.
  v_amount      bigint := case
    when p_amount_paisa is not null and p_amount_paisa >= 0 then p_amount_paisa
    else null
  end;
begin
  if v_provider not in ('easypaisa', 'jazzcash') then
    raise exception 'Unsupported payment provider'
      using errcode = '22023';
  end if;

  if char_length(v_event_token) < 4 or char_length(v_event_token) > 200 then
    raise exception 'Invalid event token'
      using errcode = '22023';
  end if;

  if v_event_type not in ('payment.succeeded', 'payment.failed') then
    raise exception 'Unsupported event type'
      using errcode = '22023';
  end if;

  if char_length(v_order_no) < 4 or char_length(v_order_no) > 40 then
    raise exception 'Invalid order reference'
      using errcode = '22023';
  end if;

  -- Serialize concurrent retries of the same event. The unique constraint is
  -- the final guard; this lock prevents two workers from both seeing "not yet
  -- recorded" for one event token.
  perform pg_advisory_xact_lock(
    hashtextextended('payment-event:' || v_provider || ':' || v_event_token, 0)
  );

  -- Idempotency: providers retry the same callback.
  select * into v_event
    from public.payment_events e
   where e.event_token = v_event_token;

  if found then
    return jsonb_build_object(
      'duplicate', true,
      'outcome', v_event.outcome,
      'orderId', v_event.order_id
    );
  end if;

  select *
    into v_order
    from public.orders o
   where o.order_number = v_order_no
     for update;

  if not found or v_order.payment_method <> v_provider then
    insert into public.payment_events (
      provider, event_token, event_type, order_id, provider_reference,
      amount_paisa, currency, state, outcome
    )
    values (
      v_provider, v_event_token, v_event_type, null, v_reference,
      v_amount, v_currency, nullif(btrim(coalesce(p_state, '')), ''),
      'unknown_order'
    );

    return jsonb_build_object(
      'duplicate', false,
      'outcome', 'unknown_order',
      'orderId', null
    );
  end if;

  if v_event_type = 'payment.succeeded' then
    if v_order.payment_status = 'paid' then
      v_outcome := 'paid';
    elsif v_order.payment_status = 'refunded' then
      v_outcome := 'ignored';
    elsif v_amount is null
       or v_order.payment_amount_paisa is null
       or v_amount <> v_order.payment_amount_paisa
       or v_currency is distinct from 'PKR' then
      v_outcome := 'rejected_amount';
    else
      v_outcome := case
        when v_order.status = 'cancelled' then 'paid_after_cancel'
        else 'paid'
      end;

      update public.orders
         set payment_status = 'paid',
             paid_at = coalesce(paid_at, now()),
             payment_reference = v_provider || ':' || v_event_token,
             payment_failure_reason = null
       where id = v_order.id;

      insert into public.audit_log (actor_id, action, entity, entity_id, details)
      values (
        null,
        'order.payment_paid',
        'orders',
        v_order.id::text,
        jsonb_build_object(
          'orderNumber', v_order.order_number,
          'provider', v_provider,
          'eventToken', v_event_token,
          'outcome', v_outcome
        )
      );
    end if;
  else
    if v_order.payment_status = 'paid' then
      -- A late failure callback must never downgrade a captured payment.
      v_outcome := 'paid';
    elsif v_order.payment_status = 'refunded' then
      v_outcome := 'ignored';
    elsif v_order.payment_status in ('awaiting_payment', 'failed') then
      update public.orders
         set payment_status = 'failed',
             payment_failure_reason = 'gateway_payment_failed'
       where id = v_order.id;

      v_outcome := 'failed';
    else
      v_outcome := 'ignored';
    end if;
  end if;

  insert into public.payment_events (
    provider, event_token, event_type, order_id, provider_reference,
    amount_paisa, currency, state, outcome
  )
  values (
    v_provider, v_event_token, v_event_type, v_order.id, v_reference,
    v_amount, v_currency, nullif(btrim(coalesce(p_state, '')), ''),
    v_outcome
  );

  return jsonb_build_object(
    'duplicate', false,
    'outcome', v_outcome,
    'orderId', v_order.id
  );
end;
$$;

revoke all on function public.record_payment_event(text, text, text, text, text, bigint, text, text) from public;
revoke all on function public.record_payment_event(text, text, text, text, text, bigint, text, text) from anon;
revoke all on function public.record_payment_event(text, text, text, text, text, bigint, text, text) from authenticated;

comment on function public.record_payment_event(text, text, text, text, text, bigint, text, text) is
  'Service-role-only verified Easypaisa/JazzCash callback processor. Idempotent by event token; amount is checked against the DB snapshot.';

grant execute on function public.record_payment_event(text, text, text, text, text, bigint, text, text)
  to service_role;

-- -----------------------------------------------------------------------------
-- 8. Display-only payment result (guest token gated)
-- -----------------------------------------------------------------------------
create or replace function public.get_payment_result(p_access_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token text := lower(btrim(coalesce(p_access_token, '')));
  v_order public.orders;
begin
  if v_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select *
    into v_order
    from public.orders o
   where o.payment_result_token = v_token
     and o.payment_method in ('easypaisa', 'jazzcash');

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'orderNumber', v_order.order_number,
    'paymentMethod', v_order.payment_method,
    'paymentStatus', v_order.payment_status,
    'totalPaisa', v_order.total_paisa::text,
    'paymentCurrency', v_order.payment_currency,
    'paymentExpiresAt', v_order.payment_expires_at,
    'paidAt', v_order.paid_at,
    'createdAt', v_order.created_at
  );
end;
$$;

revoke all on function public.get_payment_result(text) from public;
revoke all on function public.get_payment_result(text) from anon;
revoke all on function public.get_payment_result(text) from authenticated;

comment on function public.get_payment_result(text) is
  'Minimal, PII-free payment status for the guest result page. Display only; never mutates state.';

grant execute on function public.get_payment_result(text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9. Expire unpaid online orders (service role / cron only)
-- -----------------------------------------------------------------------------
create or replace function public.expire_online_orders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order   public.orders;
  v_item    record;
  v_expired integer := 0;
begin
  for v_order in
    select o.*
      from public.orders o
     where o.payment_method in ('easypaisa', 'jazzcash')
       and o.payment_status in ('awaiting_payment', 'failed')
       and o.payment_expires_at is not null
       and o.payment_expires_at <= now()
       and o.status <> 'cancelled'
       and o.status <> 'delivered'
     order by o.payment_expires_at
     for update skip locked
  loop
    update public.orders
       set status = 'cancelled',
           payment_status = 'expired',
           payment_failure_reason = 'payment_expired'
     where id = v_order.id;

    for v_item in
      select oi.variant_id, oi.quantity
        from public.order_items oi
       where oi.order_id = v_order.id
       order by oi.variant_id
    loop
      perform private.apply_stock_movement(
        v_item.variant_id,
        v_item.quantity,
        'return',
        null,
        'Payment expiry for order ' || v_order.order_number,
        v_order.id
      );
    end loop;

    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (
      null,
      'order.payment_expired',
      'orders',
      v_order.id::text,
      jsonb_build_object(
        'orderNumber', v_order.order_number,
        'provider', v_order.payment_method
      )
    );

    v_expired := v_expired + 1;
  end loop;

  return jsonb_build_object('expired', v_expired);
end;
$$;

revoke all on function public.expire_online_orders() from public;
revoke all on function public.expire_online_orders() from anon;
revoke all on function public.expire_online_orders() from authenticated;

comment on function public.expire_online_orders() is
  'Service-role-only cron sweep: cancels expired unpaid online orders and restores stock exactly once.';

grant execute on function public.expire_online_orders()
  to service_role;

-- -----------------------------------------------------------------------------
-- 10. Keep staff cancellation and payment state consistent
-- -----------------------------------------------------------------------------
create or replace function public.transition_order_status(
  p_order_id      uuid,
  p_target_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order      public.orders;
  v_item       record;
  v_old_status text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required to change an order'
      using errcode = '42501';
  end if;

  if not private.is_staff() then
    raise exception 'Only staff may change order status'
      using errcode = '42501';
  end if;

  if p_order_id is null then
    raise exception 'A valid order id is required'
      using errcode = '22023';
  end if;

  if p_target_status is null or p_target_status not in (
    'contacted', 'verified', 'processing', 'shipped', 'delivered', 'cancelled'
  ) then
    raise exception 'Invalid order status'
      using errcode = '22023';
  end if;

  select o.*
    into v_order
    from public.orders o
   where o.id = p_order_id
     for update;

  if not found then
    raise exception 'Order not found'
      using errcode = 'P0002';
  end if;

  if v_order.status = p_target_status then
    return private.order_detail_json(v_order);
  end if;

  v_old_status := v_order.status;

  if not (
    (v_old_status = 'pending'     and p_target_status in ('contacted', 'cancelled'))
    or (v_old_status = 'contacted'  and p_target_status in ('verified', 'cancelled'))
    or (v_old_status = 'verified'   and p_target_status in ('processing', 'cancelled'))
    or (v_old_status = 'processing' and p_target_status in ('shipped', 'cancelled'))
    or (v_old_status = 'shipped'    and p_target_status = 'delivered')
  ) then
    raise exception 'Invalid order status transition'
      using errcode = '22023';
  end if;

  update public.orders
     set status = p_target_status
   where id = v_order.id
  returning * into v_order;

  -- Cancelling an unpaid online order closes its payment window. The stock
  -- restore below is the single restore for this cancellation.
  if p_target_status = 'cancelled'
     and v_order.payment_method in ('easypaisa', 'jazzcash')
     and v_order.payment_status in ('awaiting_payment', 'failed') then
    update public.orders
       set payment_status = 'expired',
           payment_failure_reason = 'cancelled_by_staff'
     where id = v_order.id
    returning * into v_order;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    (select auth.uid()),
    'order.status_change',
    'orders',
    v_order.id::text,
    jsonb_build_object(
      'from', v_old_status,
      'to', p_target_status,
      'orderNumber', v_order.order_number
    )
  );

  -- Cancelling an unpaid order returns its reserved stock exactly once.
  if p_target_status = 'cancelled' then
    for v_item in
      select oi.variant_id, oi.quantity
        from public.order_items oi
       where oi.order_id = v_order.id
       order by oi.variant_id
    loop
      perform private.apply_stock_movement(
        v_item.variant_id,
        v_item.quantity,
        'return',
        null,
        'Cancellation of order ' || v_order.order_number,
        v_order.id
      );
    end loop;
  end if;

  return private.order_detail_json(v_order);
end;
$$;

revoke all on function public.transition_order_status(uuid, text) from public;
revoke all on function public.transition_order_status(uuid, text) from anon;

comment on function public.transition_order_status(uuid, text) is
  'Staff-only atomic status change. Cancellation restores stock once and closes an unpaid online payment window.';

grant execute on function public.transition_order_status(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 11. Admin transaction list and provider switches
-- -----------------------------------------------------------------------------
create or replace function public.list_payment_transactions(
  p_page      integer default 1,
  p_page_size integer default 20,
  p_provider  text default null,
  p_outcome   text default null,
  p_search    text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_page        integer := greatest(coalesce(p_page, 1), 1);
  v_page_size   integer := least(greatest(coalesce(p_page_size, 20), 1), 100);
  v_provider    text := nullif(lower(btrim(coalesce(p_provider, ''))), '');
  v_outcome     text := nullif(lower(btrim(coalesce(p_outcome, ''))), '');
  v_search      text := nullif(btrim(coalesce(p_search, '')), '');
  v_total       bigint := 0;
  v_rows        jsonb;
  v_stats       jsonb;
begin
  if not (
    private.has_permission('orders.view')
    or private.has_permission('settings.view')
  ) then
    raise exception 'Payment transaction permission is required'
      using errcode = '42501';
  end if;

  if v_provider is not null and v_provider not in ('easypaisa', 'jazzcash') then
    raise exception 'Unsupported payment provider'
      using errcode = '22023';
  end if;

  if v_outcome is not null and v_outcome not in (
    'paid', 'paid_after_cancel', 'failed', 'rejected_amount',
    'unknown_order', 'ignored'
  ) then
    raise exception 'Unsupported payment outcome'
      using errcode = '22023';
  end if;

  if v_search is not null then
    v_search := left(v_search, 100);
  end if;

  select count(*)
    into v_total
    from public.payment_events e
    left join public.orders o on o.id = e.order_id
   where (v_provider is null or e.provider = v_provider)
     and (v_outcome is null or e.outcome = v_outcome)
     and (
       v_search is null
       or position(lower(v_search) in lower(coalesce(o.order_number, ''))) > 0
       or position(lower(v_search) in lower(coalesce(o.customer_name, ''))) > 0
       or position(lower(v_search) in lower(coalesce(o.phone, ''))) > 0
       or position(lower(v_search) in lower(coalesce(e.provider_reference, ''))) > 0
     );

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', e.id,
               'orderId', o.id,
               'orderNumber', o.order_number,
               'provider', e.provider,
               'eventType', e.event_type,
               'outcome', e.outcome,
               'amountPaisa', e.amount_paisa::text,
               'currency', e.currency,
               'providerReference', e.provider_reference,
               'state', e.state,
               'receivedAt', e.received_at,
               'orderStatus', o.status,
               'paymentStatus', o.payment_status,
               'customerName', o.customer_name,
               'phone', o.phone,
               'city', o.city
             )
             order by e.received_at desc, e.id desc
           ),
           '[]'::jsonb
         )
    into v_rows
    from (
      select e.*
        from public.payment_events e
        left join public.orders o on o.id = e.order_id
       where (v_provider is null or e.provider = v_provider)
         and (v_outcome is null or e.outcome = v_outcome)
         and (
           v_search is null
           or position(lower(v_search) in lower(coalesce(o.order_number, ''))) > 0
           or position(lower(v_search) in lower(coalesce(o.customer_name, ''))) > 0
           or position(lower(v_search) in lower(coalesce(o.phone, ''))) > 0
           or position(lower(v_search) in lower(coalesce(e.provider_reference, ''))) > 0
         )
       order by e.received_at desc, e.id desc
       limit v_page_size
       offset (v_page - 1) * v_page_size
    ) as e
    left join public.orders o on o.id = e.order_id;

  select jsonb_build_object(
           'transactions', count(*),
           'paid', count(*) filter (where outcome in ('paid', 'paid_after_cancel')),
           'failed', count(*) filter (where outcome = 'failed'),
           'rejected', count(*) filter (where outcome = 'rejected_amount'),
           'confirmedPaisa', coalesce(
             sum(amount_paisa) filter (
               where outcome in ('paid', 'paid_after_cancel')
             ),
             0
           )::text
         )
    into v_stats
    from public.payment_events;

  return jsonb_build_object(
    'transactions', v_rows,
    'total', v_total,
    'page', v_page,
    'pageSize', v_page_size,
    'stats', v_stats
  );
end;
$$;

revoke all on function public.list_payment_transactions(integer, integer, text, text, text) from public;
revoke all on function public.list_payment_transactions(integer, integer, text, text, text) from anon;
revoke all on function public.list_payment_transactions(integer, integer, text, text, text) from authenticated;

comment on function public.list_payment_transactions(integer, integer, text, text, text) is
  'Staff-only paged Easypaisa/JazzCash ledger with provider/outcome/search filters and real confirmed totals.';

grant execute on function public.list_payment_transactions(integer, integer, text, text, text)
  to authenticated;

create or replace function public.set_payment_provider_settings(
  p_provider text,
  p_enabled  boolean,
  p_sandbox  boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_row      public.payment_provider_settings;
begin
  if not private.has_permission('settings.manage') then
    raise exception 'Payment settings permission is required'
      using errcode = '42501';
  end if;

  if v_provider not in ('easypaisa', 'jazzcash') then
    raise exception 'Unsupported payment provider'
      using errcode = '22023';
  end if;

  insert into public.payment_provider_settings (
    provider, enabled, sandbox, updated_by, updated_at
  )
  values (
    v_provider,
    coalesce(p_enabled, false),
    coalesce(p_sandbox, true),
    (select auth.uid()),
    now()
  )
  on conflict (provider) do update
     set enabled = excluded.enabled,
         sandbox = excluded.sandbox,
         updated_by = excluded.updated_by,
         updated_at = now()
  returning * into v_row;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    (select auth.uid()),
    'payment.provider_settings',
    'payment_provider_settings',
    v_provider,
    jsonb_build_object('enabled', v_row.enabled, 'sandbox', v_row.sandbox)
  );

  return jsonb_build_object(
    'provider', v_row.provider,
    'enabled', v_row.enabled,
    'sandbox', v_row.sandbox,
    'updatedAt', v_row.updated_at
  );
end;
$$;

revoke all on function public.set_payment_provider_settings(text, boolean, boolean) from public;
revoke all on function public.set_payment_provider_settings(text, boolean, boolean) from anon;
revoke all on function public.set_payment_provider_settings(text, boolean, boolean) from authenticated;

comment on function public.set_payment_provider_settings(text, boolean, boolean) is
  'Admin-only provider enable/sandbox switch. Credentials remain environment variables.';

grant execute on function public.set_payment_provider_settings(text, boolean, boolean)
  to authenticated;
