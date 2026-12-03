-- =============================================================================
-- EveryNest - Include unmatched payment events in the admin transaction list
-- =============================================================================
-- `list_payment_transactions` originally INNER JOINed `payment_events` to
-- `orders`, so a verified callback recorded with outcome `unknown_order`
-- (order_id is null) could never appear — even when the outcome filter asked
-- for it. Use LEFT JOINs so every ledger row is listed, countable and
-- searchable, with order fields rendered as null when no order matched.
-- =============================================================================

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

comment on function public.list_payment_transactions(integer, integer, text, text, text) is
  'Staff-only paged Easypaisa/JazzCash ledger with provider/outcome/search filters and real confirmed totals. LEFT JOINs keep unknown-order events visible.';
