-- =============================================================================
-- EveryNest - Restore lineTotalPaisa in the order detail payload
-- =============================================================================
-- Migration 20261203000000 (SafePay era) dropped `lineTotalPaisa` from the
-- `items` array built by `private.order_detail_json`, and 20261204000000
-- copied that shape. The app validates `get_order` against a `.strict()`
-- `orderLineSchema` that requires `lineTotalPaisa`, so every admin order
-- detail page failed with "get_order returned an unexpected payload".
--
-- Restore the computed line total exactly as the original
-- 20261122120000_guest_checkout.sql helper built it.
-- =============================================================================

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

comment on function private.order_detail_json(public.orders) is
  'Staff-only order detail payload; items include lineTotalPaisa required by the strict app schema.';
