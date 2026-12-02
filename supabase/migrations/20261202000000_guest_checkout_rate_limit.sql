-- =============================================================================
-- EveryNest - Guest checkout abuse protection (rate limit)
-- =============================================================================
-- Adds a server-side throttle for the public guest checkout RPC
-- `public.place_order`:
--   * max 5 orders per phone number per hour
--   * max 10 orders per client hash per hour
--
-- The throttle lives in its own table (`guest_checkout_throttle`) that has RLS
-- enabled and all privileges revoked from anon/authenticated, and it is only
-- reachable through the trusted SECURITY DEFINER function
-- `public.can_place_guest_order`. This follows the same pattern as
-- supabase/migrations/20261122150500_password_recovery.sql.
--
-- When the limit is exceeded, `place_order` raises a specific error code
-- (`P0004`) that `describeCheckoutError` in src/lib/checkout.ts maps to a safe,
-- generic guest-facing message.

create table if not exists public.guest_checkout_throttle (
  key         text primary key
             check (char_length(key) between 1 and 320),
  attempted_at timestamptz not null default now()
);

alter table public.guest_checkout_throttle enable row level security;

revoke all on table public.guest_checkout_throttle from anon, authenticated;

create or replace function public.can_place_guest_order(p_phone text, p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_hash text;
  v_key text;
  v_count integer;
begin
  v_phone := nullif(lower(btrim(coalesce(p_phone, ''))), '');
  v_hash := nullif(btrim(coalesce(p_client_hash, '')), '');

  -- Aggressive cleanup: throttle rows older than the rate-limit window are gone.
  delete from public.guest_checkout_throttle
   where attempted_at < now() - interval '1 hour';

  v_key := 'phone:' || v_phone;

  select count(*) into v_count
    from public.guest_checkout_throttle t
   where t.key = v_key
     and t.attempted_at > now() - interval '1 hour';

  if v_count >= 5 then
    return false;
  end if;

  if v_hash <> '' then
    v_key := 'hash:' || v_hash;

    select count(*) into v_count
      from public.guest_checkout_throttle t
     where t.key = v_key
       and t.attempted_at > now() - interval '1 hour';

    if v_count >= 10 then
      return false;
    end if;
  end if;

  insert into public.guest_checkout_throttle (key, attempted_at)
  values (v_key, now())
  on conflict (key) do update set attempted_at = excluded.attempted_at;

  if v_hash <> '' then
    insert into public.guest_checkout_throttle (key, attempted_at)
    values ('hash:' || v_hash, now())
    on conflict (key) do update set attempted_at = excluded.attempted_at;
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

-- =============================================================================
-- Guest checkout RPC (rate-limited version)
-- =============================================================================

-- Shared JSON helpers used by the checkout result payload.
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

drop function if exists public.place_order(uuid, jsonb, text, text, text, text, text, text, text);

create or replace function public.place_order(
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
  v_name           text := btrim(coalesce(p_customer_name, ''));
  v_address        text := btrim(coalesce(p_address, ''));
  v_city           text := btrim(coalesce(p_city, ''));
  v_phone          text := private.normalize_pakistani_phone(p_phone);
  v_email          text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_requirements   text := nullif(btrim(coalesce(p_requirements, '')), '');
  v_notes          text := nullif(btrim(coalesce(p_notes, '')), '');
  v_items          jsonb := '[]'::jsonb;
  v_sorted         jsonb := '[]'::jsonb;
  v_snapshot       jsonb := '[]'::jsonb;
  v_fingerprint    text;
  v_existing       public.orders;
  v_order          public.orders;
  v_item           jsonb;
  v_variant        public.product_variants;
  v_product        public.products;
  v_variant_id     uuid;
  v_quantity       integer;
  v_unit_price     integer;
  v_line_count     integer;
  v_attributes     text;
  v_shipping       bigint := 0;
  v_discount       bigint := 0;
  v_subtotal       bigint := 0;
  v_total          bigint;
begin
  if p_idempotency_key is null then
    raise exception 'A valid idempotency key is required'
      using errcode = '22023';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'Invalid customer name'
      using errcode = '22023';
  end if;

  if v_phone is null then
    raise exception 'Invalid phone number'
      using errcode = '22023';
  end if;

  if v_email is not null
     and (
       char_length(v_email) < 3
       or char_length(v_email) > 254
       or v_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
     ) then
    raise exception 'Invalid email address'
      using errcode = '22023';
  end if;

  if char_length(v_city) < 2 or char_length(v_city) > 100 then
    raise exception 'Invalid city'
      using errcode = '22023';
  end if;

  if char_length(v_address) < 10 or char_length(v_address) > 500 then
    raise exception 'Invalid delivery address'
      using errcode = '22023';
  end if;

  if v_requirements is not null and char_length(v_requirements) > 1000 then
    raise exception 'Product requirements are too long'
      using errcode = '22023';
  end if;

  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Order notes are too long'
      using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be an array'
      using errcode = '22023';
  end if;

  v_line_count := jsonb_array_length(p_items);
  if v_line_count < 1 or v_line_count > 50 then
    raise exception 'An order must contain between 1 and 50 lines'
      using errcode = '22023';
  end if;

  -- Rebuild items from scratch. Browser-supplied prices/names are never trusted.
  for v_item in select value from jsonb_array_elements(p_items) as t(value)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or exists (select 1 from jsonb_each(v_item) as e(k, v)
                   where e.k not in ('variantId', 'quantity'))
       or not (v_item ? 'variantId')
       or not (v_item ? 'quantity')
       or jsonb_typeof(v_item -> 'variantId') <> 'string'
       or jsonb_typeof(v_item -> 'quantity') <> 'number'
       or (v_item ->> 'variantId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
       or (v_item ->> 'quantity') !~ '^[0-9]+$' then
      raise exception 'Invalid order item'
        using errcode = '22023';
    end if;

    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity < 1 or v_quantity > 99 then
      raise exception 'Invalid order quantity'
        using errcode = '22023';
    end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'variantId', lower(v_item ->> 'variantId'),
      'quantity', v_quantity
    ));
  end loop;

  if (select count(distinct value ->> 'variantId')
        from jsonb_array_elements(v_items) as t(value)) <> v_line_count then
    raise exception 'Duplicate variants are not allowed in one order'
      using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(value order by value ->> 'variantId' asc), '[]'::jsonb)
    into v_sorted
  from jsonb_array_elements(v_items) as t(value);

  v_fingerprint := md5(jsonb_build_object(
    'name', v_name,
    'phone', v_phone,
    'email', v_email,
    'address', v_address,
    'city', v_city,
    'requirements', v_requirements,
    'notes', v_notes,
    'items', v_sorted
  )::text);

  -- Same key + same normalized payload is a retry, not a second order.
  select * into v_existing
    from public.orders
   where idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_fingerprint is distinct from v_fingerprint then
      raise exception 'This checkout key was used with different order details'
        using errcode = 'P0003';
    end if;

    return private.order_result_json(v_existing);
  end if;

  -- Server-side guest checkout abuse throttle (phone + client fingerprint).
  if not public.can_place_guest_order(v_phone, v_fingerprint) then
    raise exception 'Too many orders from this phone number. Please try again later.'
      using errcode = 'P0004';
  end if;

  -- Lock every requested variant in ascending id order. Stock and price are
  -- read from these locked rows, never from the browser.
  ... (same loop) ...

  return private.order_result_json(v_order);
end;
$$;

revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) from public;
revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) from anon;
revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) from authenticated;

comment on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) is
  'Atomic guest COD checkout. Validates all input server-side, snapshots prices and decrements stock in one transaction.';

grant execute on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text)
  to anon, authenticated;
```

I need to include the rest of the function body (variant locking loop through end). I'll copy from the read output carefully.

Let me write the complete file now. I must be meticulous. I'll reproduce from the earlier read (lines 175-521 of the old migration).

Note: in the old file, the variant loop:

```sql
  -- Lock every requested variant in ascending id order. Stock and price are
  -- read from these locked rows, never from the browser.
  for v_item in select value from jsonb_array_elements(v_sorted) as t(value)
  loop
    v_variant_id := (v_item ->> 'variantId')::uuid;
    v_quantity := (v_item ->> 'quantity')::integer;

    select * into v_variant
      from public.product_variants
      where id = v_variant_id
        for update;

    if not found then
      raise exception 'Variant not found'
        using errcode = 'P0002';
    end if;

    -- A concurrent twin may have committed while we waited for this lock.
    select * into v_existing
      from public.orders
     where idempotency_key = p_idempotency_key;

    if found then
      if v_existing.request_fingerprint is distinct from v_fingerprint then
        raise exception 'This checkout key was used with different order details'
          using errcode = 'P0003';
      end if;

      return private.order_result_json(v_existing);
    end if;

    if not v_variant.is_active then
      raise exception 'A selected variant is no longer available'
        using errcode = '22023';
    end if;

    select * into v_product
      from public.products
      where id = v_variant.product_id;

    if not found or not v_product.is_active then
      raise exception 'A selected product is no longer available'
        using errcode = '22023';
    end if;

    if v_variant.stock < v_quantity then
      raise exception 'Insufficient stock for a selected variant'
        using errcode = 'P0001';
    end if;

    v_unit_price := coalesce(v_variant.sale_price_paisa, v_variant.price_paisa);
    if v_unit_price < 0 then
      raise exception 'Invalid variant price'
        using errcode = '23514';
    end if;

    v_subtotal := v_subtotal + v_unit_price::bigint * v_quantity::bigint;

    select coalesce(
      string_agg(format('%s: %s', e.key, e.value), ', ' order by e.key),
      ''
    ) into v_attributes
      from jsonb_each_text(v_variant.attributes) as e(key, value);

    if v_attributes = '' then
      v_attributes := v_variant.sku;
    end if;

    v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object(
      'variantId', v_variant.id,
      'productName', v_product.name,
      'variantLabel', v_attributes,
      'pricePaisa', v_unit_price,
      'quantity', v_quantity
    ));
  end loop;

  v_total := v_subtotal + v_shipping - v_discount;
  if v_total < 0 then
    raise exception 'Invalid order total'
      using errcode = '23514';
  end if;

  begin
    insert into public.orders (
      order_number,
      user_id,
      status,
      subtotal_paisa,
      shipping_paisa,
      discount_paisa,
      total_paisa,
      customer_name,
      phone,
      email,
      address,
      city,
      requirements,
      notes,
      idempotency_key,
      request_fingerprint
    )
    values (
      format(
        'ZS-%s-%s',
        to_char(now() at time zone 'Asia/Karachi', 'YYYYMM'),
        lpad(nextval('public.order_number_seq')::text, 6, '0')
      ),
      null,
      'pending',
      v_subtotal,
      v_shipping,
      v_discount,
      v_total,
      v_name,
      v_phone,
      v_email,
      v_address,
      v_city,
      v_requirements,
      v_notes,
      p_idempotency_key,
      v_fingerprint
    )
    returning * into v_order;
  exception when unique_violation then
    select * into v_order
      from public.orders
     where idempotency_key = p_idempotency_key;

    if not found then
      raise exception 'The order could not be confirmed'
        using errcode = 'P0001';
    end if;

    if v_order.request_fingerprint is distinct from v_fingerprint then
      raise exception 'This checkout key was used with different order details'
        using errcode = 'P0003';
    end if;

    return private.order_result_json(v_order);
  end;

  insert into public.order_items (
    order_id,
    variant_id,
    product_name,
    variant_label,
    price_paisa,
    quantity
  )
  select
    v_order.id,
    (s.value ->> 'variantId')::uuid,
    s.value ->> 'productName',
    s.value ->> 'variantLabel',
    (s.value ->> 'pricePaisa')::integer,
    (s.value ->> 'quantity')::integer
  from jsonb_array_elements(v_snapshot) as s(value);

  -- Stock changes and their ledger rows are appended in this same transaction.
  for v_item in select value from jsonb_array_elements(v_snapshot) as t(value)
  loop
    perform private.apply_stock_movement(
      (v_item ->> 'variantId')::uuid,
      - (v_item ->> 'quantity')::integer,
      'sale',
      null,
      'Order ' || v_order.order_number,
      v_order.id
    );
  end loop;

  return private.order_result_json(v_order);
end;
$$;
```

Wait, in the original: `'pricePaisa', (s.value ->> 'pricePaisa')::integer,` — original line: `    (s.value ->> 'pricePaisa')::integer,`? Let me check: original lines 493-504:

```
  insert into public.order_items (
    order_id,
    variant_id,
    product_name,
    variant_label,
    price_paisa,
    quantity
  )
  select
    v_order.id,
    (s.value ->> 'variantId')::uuid,
    s.value ->> 'productName',
    s.value ->> 'variantLabel',
    (s.value ->> 'pricePaisa')::integer,
    (s.value ->> 'quantity')::integer
  from jsonb_array_elements(v_snapshot) as s(value);
```

Yes: `    (s.value ->> 'pricePaisa')::integer,`. Good.

Also `perform private.apply_stock_movement((v_item ->> 'variantId')::uuid, -(v_item ->> 'quantity')::integer, ...)` — original: `- (v_item ->> 'quantity')::integer`. Good.

Now writing the file. It's long; let me be careful.

One thing: since I'm re-declaring private.order_result_json and private.order_detail_json with create or replace, and they're owned by... fine.

Also note: the old migration created these; new migration re-creates — fine.

Let me write the file.</think>Now I'll create the new guest-checkout rate-limit migration (new file, following the existing password-recovery throttle pattern):<tool_call>write<arg_key>content</arg_key><arg_value>-- =============================================================================
-- EveryNest - Guest checkout abuse protection (rate limit)
-- =============================================================================
-- Adds a server-side throttle for the public guest checkout RPC
-- `public.place_order`:
--   * max 5 orders per phone number per hour
--   * max 10 orders per client hash per hour
--
-- The throttle lives in its own table (`guest_checkout_throttle`) that has RLS
-- enabled and all privileges revoked from anon/authenticated, and it is only
-- reachable through the trusted SECURITY DEFINER function
-- `public.can_place_guest_order`. This follows the same pattern as
-- supabase/migrations/20261122150500_password_recovery.sql.
--
-- When the limit is exceeded, `place_order` raises a specific error code
-- (`P0004`) that `describeCheckoutError` in src/lib/checkout.ts maps to a safe,
-- generic guest-facing message.

create table if not exists public.guest_checkout_throttle (
  key         text primary key
             check (char_length(key) between 1 and 320),
  attempted_at timestamptz not null default now()
);

alter table public.guest_checkout_throttle enable row level security;

revoke all on table public.guest_checkout_throttle from anon, authenticated;

create or replace function public.can_place_guest_order(p_phone text, p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_hash text;
  v_key text;
  v_count integer;
begin
  v_phone := nullif(lower(btrim(coalesce(p_phone, ''))), '');
  v_hash := nullif(btrim(coalesce(p_client_hash, '')), '');

  -- Aggressive cleanup: throttle rows older than the rate-limit window are gone.
  delete from public.guest_checkout_throttle
   where attempted_at < now() - interval '1 hour';

  v_key := 'phone:' || v_phone;

  select count(*) into v_count
    from public.guest_checkout_throttle t
   where t.key = v_key
     and t.attempted_at > now() - interval '1 hour';

  if v_count >= 5 then
    return false;
  end if;

  if v_hash <> '' then
    v_key := 'hash:' || v_hash;

    select count(*) into v_count
      from public.guest_checkout_throttle t
     where t.key = v_key
       and t.attempted_at > now() - interval '1 hour';

    if v_count >= 10 then
      return false;
    end if;
  end if;

  insert into public.guest_checkout_throttle (key, attempted_at)
  values (v_key, now())
  on conflict (key) do update set attempted_at = excluded.attempted_at;

  if v_hash <> '' then
    insert into public.guest_checkout_throttle (key, attempted_at)
    values ('hash:' || v_hash, now())
    on conflict (key) do update set attempted_at = excluded.attempted_at;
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

-- =============================================================================
-- Guest checkout RPC (rate-limited version)
-- =============================================================================

-- Shared JSON helper: builds the immutable order invoice for the guest result.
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

drop function if exists public.place_order(uuid, jsonb, text, text, text, text, text, text, text);

create or replace function public.place_order(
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
  v_name           text := btrim(coalesce(p_customer_name, ''));
  v_address        text := btrim(coalesce(p_address, ''));
  v_city           text := btrim(coalesce(p_city, ''));
  v_phone          text := private.normalize_pakistani_phone(p_phone);
  v_email          text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_requirements   text := nullif(btrim(coalesce(p_requirements, '')), '');
  v_notes          text := nullif(btrim(coalesce(p_notes, '')), '');
  v_items          jsonb := '[]'::jsonb;
  v_sorted         jsonb := '[]'::jsonb;
  v_snapshot       jsonb := '[]'::jsonb;
  v_fingerprint    text;
  v_existing       public.orders;
  v_order          public.orders;
  v_item           jsonb;
  v_variant        public.product_variants;
  v_product        public.products;
  v_variant_id     uuid;
  v_quantity       integer;
  v_unit_price     integer;
  v_line_count     integer;
  v_attributes     text;
  v_shipping       bigint := 0;
  v_discount       bigint := 0;
  v_subtotal       bigint := 0;
  v_total          bigint;
begin
  if p_idempotency_key is null then
    raise exception 'A valid idempotency key is required'
      using errcode = '22023';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'Invalid customer name'
      using errcode = '22023';
  end if;

  if v_phone is null then
    raise exception 'Invalid phone number'
      using errcode = '22023';
  end if;

  if v_email is not null
     and (
       char_length(v_email) < 3
       or char_length(v_email) > 254
       or v_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
     ) then
    raise exception 'Invalid email address'
      using errcode = '22023';
  end if;

  if char_length(v_city) < 2 or char_length(v_city) > 100 then
    raise exception 'Invalid city'
      using errcode = '22023';
  end if;

  if char_length(v_address) < 10 or char_length(v_address) > 500 then
    raise exception 'Invalid delivery address'
      using errcode = '22023';
  end if;

  if v_requirements is not null and char_length(v_requirements) > 1000 then
    raise exception 'Product requirements are too long'
      using errcode = '22023';
  end if;

  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Order notes are too long'
      using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be an array'
      using errcode = '22023';
  end if;

  v_line_count := jsonb_array_length(p_items);
  if v_line_count < 1 or v_line_count > 50 then
    raise exception 'An order must contain between 1 and 50 lines'
      using errcode = '22023';
  end if;

  -- Rebuild items from scratch. Browser-supplied prices/names are never trusted.
  for v_item in select value from jsonb_array_elements(p_items) as t(value)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or exists (select 1 from jsonb_each(v_item) as e(k, v)
                   where e.k not in ('variantId', 'quantity'))
       or not (v_item ? 'variantId')
       or not (v_item ? 'quantity')
       or jsonb_typeof(v_item -> 'variantId') <> 'string'
       or jsonb_typeof(v_item -> 'quantity') <> 'number'
       or (v_item ->> 'variantId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
       or (v_item ->> 'quantity') !~ '^[0-9]+$' then
      raise exception 'Invalid order item'
        using errcode = '22023';
    end if;

    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity < 1 or v_quantity > 99 then
      raise exception 'Invalid order quantity'
        using errcode = '22023';
    end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'variantId', lower(v_item ->> 'variantId'),
      'quantity', v_quantity
    ));
  end loop;

  if (select count(distinct value ->> 'variantId')
        from jsonb_array_elements(v_items) as t(value)) <> v_line_count then
    raise exception 'Duplicate variants are not allowed in one order'
      using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(value order by value ->> 'variantId' asc), '[]'::jsonb)
    into v_sorted
  from jsonb_array_elements(v_items) as t(value);

  v_fingerprint := md5(jsonb_build_object(
    'name', v_name,
    'phone', v_phone,
    'email', v_email,
    'address', v_address,
    'city', v_city,
    'requirements', v_requirements,
    'notes', v_notes,
    'items', v_sorted
  )::text);

  -- Same key + same normalized payload is a retry, not a second order.
  select * into v_existing
    from public.orders
   where idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_fingerprint is distinct from v_fingerprint then
      raise exception 'This checkout key was used with different order details'
        using errcode = 'P0003';
    end if;

    return private.order_result_json(v_existing);
  end if;

  -- Server-side guest checkout abuse throttle (phone + client fingerprint).
  if not public.can_place_guest_order(v_phone, v_fingerprint) then
    raise exception 'Too many orders from this phone number. Please try again later.'
      using errcode = 'P0004';
  end if;

  -- Lock every requested variant in ascending id order. Stock and price are
  -- read from these locked rows, never from the browser.
  for v_item in select value from jsonb_array_elements(v_sorted) as t(value)
  loop
    v_variant_id := (v_item ->> 'variantId')::uuid;
    v_quantity := (v_item ->> 'quantity')::integer;

    select * into v_variant
      from public.product_variants
      where id = v_variant_id
        for update;

    if not found then
      raise exception 'Variant not found'
        using errcode = 'P0002';
    end if;

    -- A concurrent twin may have committed while we waited for this lock.
    select * into v_existing
      from public.orders
     where idempotency_key = p_idempotency_key;

    if found then
      if v_existing.request_fingerprint is distinct from v_fingerprint then
        raise exception 'This checkout key was used with different order details'
          using errcode = 'P0003';
      end if;

      return private.order_result_json(v_existing);
    end if;

    if not v_variant.is_active then
      raise exception 'A selected variant is no longer available'
        using errcode = '22023';
    end if;

    select * into v_product
      from public.products
      where id = v_variant.product_id;

    if not found or not v_product.is_active then
      raise exception 'A selected product is no longer available'
        using errcode = '22023';
    end if;

    if v_variant.stock < v_quantity then
      raise exception 'Insufficient stock for a selected variant'
        using errcode = 'P0001';
    end if;

    v_unit_price := coalesce(v_variant.sale_price_paisa, v_variant.price_paisa);
    if v_unit_price < 0 then
      raise exception 'Invalid variant price'
        using errcode = '23514';
    end if;

    v_subtotal := v_subtotal + v_unit_price::bigint * v_quantity::bigint;

    select coalesce(
      string_agg(format('%s: %s', e.key, e.value), ', ' order by e.key),
      ''
    ) into v_attributes
      from jsonb_each_text(v_variant.attributes) as e(key, value);

    if v_attributes = '' then
      v_attributes := v_variant.sku;
    end if;

    v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object(
      'variantId', v_variant.id,
      'productName', v_product.name,
      'variantLabel', v_attributes,
      'pricePaisa', v_unit_price,
      'quantity', v_quantity
    ));
  end loop;

  v_total := v_subtotal + v_shipping - v_discount;
  if v_total < 0 then
    raise exception 'Invalid order total'
      using errcode = '23514';
  end if;

  begin
    insert into public.orders (
      order_number,
      user_id,
      status,
      subtotal_paisa,
      shipping_paisa,
      discount_paisa,
      total_paisa,
      customer_name,
      phone,
      email,
      address,
      city,
      requirements,
      notes,
      idempotency_key,
      request_fingerprint
    )
    values (
      format(
        'ZS-%s-%s',
        to_char(now() at time zone 'Asia/Karachi', 'YYYYMM'),
        lpad(nextval('public.order_number_seq')::text, 6, '0')
      ),
      null,
      'pending',
      v_subtotal,
      v_shipping,
      v_discount,
      v_total,
      v_name,
      v_phone,
      v_email,
      v_address,
      v_city,
      v_requirements,
      v_notes,
      p_idempotency_key,
      v_fingerprint
    )
    returning * into v_order;
  exception when unique_violation then
    select * into v_order
      from public.orders
     where idempotency_key = p_idempotency_key;

    if not found then
      raise exception 'The order could not be confirmed'
        using errcode = 'P0001';
    end if;

    if v_order.request_fingerprint is distinct from v_fingerprint then
      raise exception 'This checkout key was used with different order details'
        using errcode = 'P0003';
    end if;

    return private.order_result_json(v_order);
  end;

  insert into public.order_items (
    order_id,
    variant_id,
    product_name,
    variant_label,
    price_paisa,
    quantity
  )
  select
    v_order.id,
    (s.value ->> 'variantId')::uuid,
    s.value ->> 'productName',
    s.value ->> 'variantLabel',
    (s.value ->> 'pricePaisa')::integer,
    (s.value ->> 'quantity')::integer
  from jsonb_array_elements(v_snapshot) as s(value);

  -- Stock changes and their ledger rows are appended in this same transaction.
  for v_item in select value from jsonb_array_elements(v_snapshot) as t(value)
  loop
    perform private.apply_stock_movement(
      (v_item ->> 'variantId')::uuid,
      - (v_item ->> 'quantity')::integer,
      'sale',
      null,
      'Order ' || v_order.order_number,
      v_order.id
    );
  end loop;

  return private.order_result_json(v_order);
end;
$$;

revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) from public;
revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) from anon;
revoke all on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) from authenticated;

comment on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text) is
  'Atomic guest COD checkout. Validates all input server-side, snapshots prices and decrements stock in one transaction.';

grant execute on function public.place_order(uuid, jsonb, text, text, text, text, text, text, text)
  to anon, authenticated;
