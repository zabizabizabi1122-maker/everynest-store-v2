-- =============================================================================
-- EveryNest - SafePay hosted online payments
-- =============================================================================
-- Adds optional card/wallet payments through Safepay's hosted checkout while
-- preserving the guest, no-account checkout model and the existing COD path.
--
-- Security model:
--   * `public.place_order` is unchanged and keeps creating COD orders. It now
--     returns the new payment fields because the shared result helper is
--     replaced below.
--   * `public.place_safepay_order` wraps `place_order`, then marks the order
--     `awaiting_payment`, snapshots the database-calculated total, sets a
--     30 minute expiry and issues a per-order 256-bit access token.
--   * Only a verified webhook may set `payment_status = 'paid'`. The return
--     page reads `get_safepay_payment_result` and never mutates state.
--   * Webhook, expiry and setup-failure cleanup run through service-role-only
--     or token-gated SECURITY DEFINER functions.
--   * No card data is stored: payment_events keeps only gateway identifiers,
--     amount/currency and the event outcome. Raw webhook payloads are not
--     persisted.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Order payment state
-- -----------------------------------------------------------------------------
alter table public.orders
  add column payment_method text not null default 'cod',
  add column payment_status text not null default 'not_required',
  add column payment_amount_paisa bigint,
  add column payment_currency text,
  add column payment_tracker text,
  add column payment_result_token text,
  add column payment_expires_at timestamptz,
  add column payment_reference text,
  add column paid_at timestamptz,
  add column payment_failure_reason text;

alter table public.orders
  add constraint orders_payment_method_check check (
    payment_method in ('cod', 'safepay')
  ),
  add constraint orders_payment_status_check check (
    payment_status in (
      'not_required', 'awaiting_payment', 'paid', 'expired', 'failed', 'refunded'
    )
  ),
  add constraint orders_payment_amount_check check (
    payment_amount_paisa is null or payment_amount_paisa >= 0
  ),
  add constraint orders_payment_currency_check check (
    payment_currency is null or payment_currency = 'PKR'
  ),
  add constraint orders_payment_tracker_format check (
    payment_tracker is null
    or payment_tracker ~ '^track_[A-Za-z0-9-]{8,100}$'
  ),
  add constraint orders_payment_result_token_format check (
    payment_result_token is null
    or payment_result_token ~ '^[0-9a-f]{64}$'
  ),
  add constraint orders_payment_failure_reason_length check (
    payment_failure_reason is null or char_length(payment_failure_reason) <= 200
  ),
  add constraint orders_payment_paid_at_check check (
    payment_status <> 'paid' or paid_at is not null
  ),
  add constraint orders_payment_consistency_check check (
    (
      payment_method = 'cod'
      and payment_status = 'not_required'
      and payment_amount_paisa is null
      and payment_currency is null
      and payment_tracker is null
      and payment_result_token is null
      and payment_expires_at is null
      and paid_at is null
    )
    or (
      payment_method = 'safepay'
      and payment_status in (
        'awaiting_payment', 'paid', 'expired', 'failed', 'refunded'
      )
      and payment_amount_paisa is not null
      and payment_currency = 'PKR'
      and payment_result_token is not null
      and payment_expires_at is not null
    )
  );

create unique index orders_payment_tracker_unique
  on public.orders (payment_tracker)
  where payment_tracker is not null;

create unique index orders_payment_result_token_unique
  on public.orders (payment_result_token)
  where payment_result_token is not null;

create index orders_payment_status_idx on public.orders (payment_status);

create index orders_payment_expiry_idx
  on public.orders (payment_expires_at)
  where payment_status in ('awaiting_payment', 'failed');

comment on column public.orders.payment_method is
  'cod (default) or safepay. COD orders never carry payment gateway state.';
comment on column public.orders.payment_status is
  'not_required for COD; awaiting_payment/paid/expired/failed/refunded for SafePay. Only a verified webhook sets paid.';
comment on column public.orders.payment_amount_paisa is
  'Database-calculated total snapshot charged through SafePay, in paisa.';
comment on column public.orders.payment_currency is
  'SafePay currency; always PKR for EveryNest.';
comment on column public.orders.payment_tracker is
  'Safepay tracker token. Not a capability; the result token protects guest display.';
comment on column public.orders.payment_result_token is
  '256-bit guest capability token for the display-only payment result page.';
comment on column public.orders.payment_expires_at is
  'Deadline after which an unpaid SafePay order is cancelled and stock restored.';
comment on column public.orders.payment_reference is
  'Gateway event token that confirmed payment; never card data.';
comment on column public.orders.paid_at is
  'Set only by a verified payment.succeeded webhook.';
comment on column public.orders.payment_failure_reason is
  'Short internal reason such as gateway_payment_failed or payment_expired. No card data.';

-- -----------------------------------------------------------------------------
-- 2. Webhook event ledger
-- -----------------------------------------------------------------------------
-- One row per Safepay event token. The UNIQUE constraint makes webhook retries
-- idempotent. We deliberately do not store the raw request body so no card
-- data can ever be retained here.
create table public.payment_events (
  id               uuid primary key default gen_random_uuid(),
  provider         text not null default 'safepay'
                   check (provider = 'safepay'),
  event_token      text not null unique
                   check (char_length(event_token) between 4 and 200),
  event_type       text not null
                   check (char_length(event_type) between 1 and 100),
  order_id         uuid references public.orders (id) on delete set null,
  provider_tracker text
                   check (
                     provider_tracker is null
                     or char_length(provider_tracker) between 1 and 200
                   ),
  amount_paisa     bigint
                   check (amount_paisa is null or amount_paisa >= 0),
  currency         text
                   check (currency is null or currency = 'PKR'),
  state            text
                   check (state is null or char_length(state) <= 100),
  outcome          text not null
                   check (outcome in (
                     'paid', 'paid_after_cancel', 'failed',
                     'rejected_amount', 'unknown_order', 'ignored'
                   )),
  received_at      timestamptz not null default now(),
  processed_at     timestamptz not null default now()
);

create index payment_events_order_id_idx on public.payment_events (order_id);
create index payment_events_created_at_idx on public.payment_events (received_at desc);

alter table public.payment_events enable row level security;

revoke all on table public.payment_events from public;
revoke all on table public.payment_events from anon;
revoke all on table public.payment_events from authenticated;

-- The webhook RPC is SECURITY DEFINER, but grant the ledger explicitly so the
-- service-role client can also inspect events without relying on defaults.
grant select, insert on table public.payment_events to service_role;

comment on table public.payment_events is
  'Append-only Safepay webhook ledger. No raw payloads or card data. Written only by service-role RPCs.';

-- -----------------------------------------------------------------------------
-- 3. Shared JSON helpers (now include payment state)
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
    'paymentTracker', p_order.payment_tracker,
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
            'quantity', oi.quantity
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
-- 4. Start a SafePay checkout
-- -----------------------------------------------------------------------------
-- This wrapper reuses the fully validated `place_order` transaction, so stock,
-- prices, idempotency and rate limiting behave exactly like COD. It then adds
-- payment state that only the database can produce.
create or replace function public.place_safepay_order(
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
  v_result   jsonb;
  v_order    public.orders;
  v_existing public.orders;
  v_token    text;
begin
  if p_idempotency_key is null then
    raise exception 'A valid checkout key is required'
      using errcode = '22023';
  end if;

  -- Serialize retries for one checkout key. Without this, two browser retries
  -- could race and try to turn the same order into a SafePay order.
  perform pg_advisory_xact_lock(
    hashtextextended('checkout:' || p_idempotency_key::text, 0)
  );

  select *
    into v_existing
    from public.orders o
   where o.idempotency_key = p_idempotency_key;

  if found then
    -- `place_order` revalidates the request fingerprint for an existing key.
    -- It is safe to call because a matching retry returns the same row.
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

    if v_existing.payment_method = 'safepay' then
      if v_existing.payment_status = 'paid' then
        return private.order_result_json(v_existing);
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

  if v_order.payment_method = 'safepay' then
    -- A concurrent SafePay retry won the same key.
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
     set payment_method = 'safepay',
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

revoke all on function public.place_safepay_order(uuid, jsonb, text, text, text, text, text, text, text) from public;
revoke all on function public.place_safepay_order(uuid, jsonb, text, text, text, text, text, text, text) from anon;
revoke all on function public.place_safepay_order(uuid, jsonb, text, text, text, text, text, text, text) from authenticated;

comment on function public.place_safepay_order(uuid, jsonb, text, text, text, text, text, text, text) is
  'Guest SafePay checkout. Wraps place_order, snapshots the DB total and issues a 30 minute payment window.';

grant execute on function public.place_safepay_order(uuid, jsonb, text, text, text, text, text, text, text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Attach the gateway tracker (guest-token gated)
-- -----------------------------------------------------------------------------
create or replace function public.attach_safepay_tracker(
  p_order_id     uuid,
  p_access_token text,
  p_tracker      text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order   public.orders;
  v_token   text := lower(btrim(coalesce(p_access_token, '')));
  v_tracker text := btrim(coalesce(p_tracker, ''));
begin
  if p_order_id is null or v_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid payment reference'
      using errcode = 'P0006';
  end if;

  if v_tracker !~ '^track_[A-Za-z0-9-]{8,100}$' then
    raise exception 'Invalid payment tracker'
      using errcode = '22023';
  end if;

  select *
    into v_order
    from public.orders o
   where o.id = p_order_id
     for update;

  if not found
     or v_order.payment_method <> 'safepay'
     or v_order.payment_result_token <> v_token then
    raise exception 'Invalid payment reference'
      using errcode = 'P0006';
  end if;

  -- A verified webhook can race the browser redirect. Allow attaching the
  -- tracker to an already-paid order for reference, but never to a closed one.
  if v_order.payment_status not in ('awaiting_payment', 'paid') then
    raise exception 'This payment can no longer be updated'
      using errcode = 'P0004';
  end if;

  -- First tracker wins. Returning it makes a retried checkout idempotent even
  -- if the original response was lost between Safepay and this server.
  if v_order.payment_tracker is not null then
    return v_order.payment_tracker;
  end if;

  update public.orders
     set payment_tracker = v_tracker
   where id = v_order.id;

  return v_tracker;
end;
$$;

revoke all on function public.attach_safepay_tracker(uuid, text, text) from public;
revoke all on function public.attach_safepay_tracker(uuid, text, text) from anon;
revoke all on function public.attach_safepay_tracker(uuid, text, text) from authenticated;

comment on function public.attach_safepay_tracker(uuid, text, text) is
  'Attaches (or returns) the Safepay tracker for a guest order. Requires the 256-bit result token.';

grant execute on function public.attach_safepay_tracker(uuid, text, text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Abandon an order when the gateway session cannot be created
-- -----------------------------------------------------------------------------
create or replace function public.abandon_safepay_order(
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
     or v_order.payment_method <> 'safepay'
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

revoke all on function public.abandon_safepay_order(uuid, text) from public;
revoke all on function public.abandon_safepay_order(uuid, text) from anon;
revoke all on function public.abandon_safepay_order(uuid, text) from authenticated;

comment on function public.abandon_safepay_order(uuid, text) is
  'Cancels an unpaid SafePay order and restores stock once. Requires the guest result token.';

grant execute on function public.abandon_safepay_order(uuid, text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Verified webhook processing (service role only)
-- -----------------------------------------------------------------------------
create or replace function public.record_safepay_payment_event(
  p_event_token  text,
  p_event_type   text,
  p_tracker      text,
  p_amount_paisa bigint default null,
  p_currency     text default null,
  p_order_id     uuid default null,
  p_state        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event      public.payment_events;
  v_order      public.orders;
  v_outcome    text;
  v_event_token text := btrim(coalesce(p_event_token, ''));
  v_event_type  text := btrim(coalesce(p_event_type, ''));
  v_tracker     text := btrim(coalesce(p_tracker, ''));
  v_currency    text := nullif(upper(btrim(coalesce(p_currency, ''))), '');
  -- Negative/invalid amounts are recorded as NULL instead of rejecting the whole
  -- signed event, so a malformed gateway retry cannot wedge the retry queue.
  v_amount      bigint := case
    when p_amount_paisa is not null and p_amount_paisa >= 0 then p_amount_paisa
    else null
  end;
begin
  if char_length(v_event_token) < 4 or char_length(v_event_token) > 200 then
    raise exception 'Invalid event token'
      using errcode = '22023';
  end if;

  if v_event_type not in ('payment.succeeded', 'payment.failed') then
    raise exception 'Unsupported event type'
      using errcode = '22023';
  end if;

  -- Serialize concurrent retries of the same event. The unique constraint is
  -- the final guard; this lock prevents two workers from both seeing "not yet
  -- recorded" for one event token.
  perform pg_advisory_xact_lock(
    hashtextextended('safepay-event:' || v_event_token, 0)
  );

  -- Idempotency: Safepay retries the same event token.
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
   where (
           v_tracker <> ''
           and o.payment_tracker = v_tracker
         )
      or (
           v_tracker = ''
           and p_order_id is not null
           and o.id = p_order_id
         )
     for update;

  if not found then
    insert into public.payment_events (
      event_token, event_type, order_id, provider_tracker,
      amount_paisa, currency, state, outcome
    )
    values (
      v_event_token, v_event_type, null, nullif(v_tracker, ''),
      v_amount, v_currency, nullif(btrim(coalesce(p_state, '')), ''),
      'unknown_order'
    );

    return jsonb_build_object(
      'duplicate', false,
      'outcome', 'unknown_order',
      'orderId', null
    );
  end if;

  -- The tracker in a signed event must match the tracker we attached, unless
  -- no tracker has been attached yet (metadata-only fallback).
  if v_order.payment_method <> 'safepay'
     or (
       v_order.payment_tracker is not null
       and v_order.payment_tracker <> v_tracker
     ) then
    insert into public.payment_events (
      event_token, event_type, order_id, provider_tracker,
      amount_paisa, currency, state, outcome
    )
    values (
      v_event_token, v_event_type, v_order.id, nullif(v_tracker, ''),
      v_amount, v_currency, nullif(btrim(coalesce(p_state, '')), ''),
      'unknown_order'
    );

    return jsonb_build_object(
      'duplicate', false,
      'outcome', 'unknown_order',
      'orderId', v_order.id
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
             payment_reference = v_event_token,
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
          'eventToken', v_event_token,
          'outcome', v_outcome
        )
      );
    end if;
  else
    if v_order.payment_status = 'paid' then
      -- A late failure event must never downgrade a captured payment.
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
    event_token, event_type, order_id, provider_tracker,
    amount_paisa, currency, state, outcome
  )
  values (
    v_event_token, v_event_type, v_order.id, nullif(v_tracker, ''),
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

revoke all on function public.record_safepay_payment_event(text, text, text, bigint, text, uuid, text) from public;
revoke all on function public.record_safepay_payment_event(text, text, text, bigint, text, uuid, text) from anon;
revoke all on function public.record_safepay_payment_event(text, text, text, bigint, text, uuid, text) from authenticated;

comment on function public.record_safepay_payment_event(text, text, text, bigint, text, uuid, text) is
  'Service-role-only verified Safepay event processor. Idempotent by event token; amount is checked against the DB snapshot.';

grant execute on function public.record_safepay_payment_event(text, text, text, bigint, text, uuid, text)
  to service_role;

-- -----------------------------------------------------------------------------
-- 8. Display-only payment result (guest token gated)
-- -----------------------------------------------------------------------------
create or replace function public.get_safepay_payment_result(p_access_token text)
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
     and o.payment_method = 'safepay';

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

revoke all on function public.get_safepay_payment_result(text) from public;
revoke all on function public.get_safepay_payment_result(text) from anon;
revoke all on function public.get_safepay_payment_result(text) from authenticated;

comment on function public.get_safepay_payment_result(text) is
  'Minimal, PII-free payment status for the guest result page. Display only; never mutates state.';

grant execute on function public.get_safepay_payment_result(text)
  to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9. Expire unpaid SafePay orders (service role / cron only)
-- -----------------------------------------------------------------------------
create or replace function public.expire_safepay_orders()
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
     where o.payment_method = 'safepay'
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
      jsonb_build_object('orderNumber', v_order.order_number)
    );

    v_expired := v_expired + 1;
  end loop;

  return jsonb_build_object('expired', v_expired);
end;
$$;

revoke all on function public.expire_safepay_orders() from public;
revoke all on function public.expire_safepay_orders() from anon;
revoke all on function public.expire_safepay_orders() from authenticated;

comment on function public.expire_safepay_orders() is
  'Service-role-only cron sweep: cancels expired unpaid SafePay orders and restores stock exactly once.';

grant execute on function public.expire_safepay_orders()
  to service_role;

-- -----------------------------------------------------------------------------
-- 10. Keep staff cancellation and payment state consistent
-- -----------------------------------------------------------------------------
-- Same lifecycle rules as before, with one addition: cancelling an unpaid
-- SafePay order marks its payment expired so it cannot be "paid" silently by a
-- stale UI. A paid order stays paid (refunds are handled through the gateway
-- and the payment.refunded webhook in a future increment).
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

  -- Cancelling an unpaid SafePay order closes its payment window. The stock
  -- restore below is the single restore for this cancellation.
  if p_target_status = 'cancelled'
     and v_order.payment_method = 'safepay'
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
  'Staff-only atomic status change. Cancellation restores stock once and closes an unpaid SafePay window.';

grant execute on function public.transition_order_status(uuid, text) to authenticated;
