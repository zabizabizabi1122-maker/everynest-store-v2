# EveryNest — Easypaisa & JazzCash Online Payments

EveryNest keeps guest checkout and Cash on Delivery (COD). Easypaisa and JazzCash
add optional hosted online payments for customers without accounts. The app
never renders card/PIN fields, never stores wallet numbers or merchant secrets in
the database, and never trusts browser-supplied prices or payment statuses.

## Payment methods and state

| Method | `payment_method` | Initial `payment_status` | Meaning |
|---|---|---|---|
| Cash on Delivery | `cod` | `not_required` | Staff verify the order; payment is collected on delivery. |
| Easypaisa | `easypaisa` | `awaiting_payment` | Guest posts a server-signed form to Easypaisa hosted checkout. |
| JazzCash | `jazzcash` | `awaiting_payment` | Guest posts a server-signed form to JazzCash hosted checkout. |

Online payment statuses are `awaiting_payment`, `paid`, `failed`, `expired`, and
`refunded`. COD orders always stay `not_required`. A database consistency
constraint enforces this split.

## Server configuration

Set these variables only in `.env.local` or your hosting provider's server-side
environment. Never commit them and never prefix them with `NEXT_PUBLIC_`.

```dotenv
APP_URL="https://your-production-domain.example"
SUPABASE_SERVICE_ROLE_KEY="..."
CRON_SECRET="a-long-random-value"

# Easypaisa (sandbox until verified end to end)
EASYPAISA_ENVIRONMENT="sandbox"
EASYPAISA_STORE_ID="..."
EASYPAISA_HASH_KEY="..."

# JazzCash (sandbox until verified end to end)
JAZZCASH_ENVIRONMENT="sandbox"
JAZZCASH_MERCHANT_ID="..."
JAZZCASH_PASSWORD="..."
JAZZCASH_INTEGRITY_SALT="..."
JAZZCASH_TXN_TYPE="MWALLET"
```

- A provider appears on `/checkout` only when **both** its server credentials
  are present **and** an admin enables it in `/admin/payments/settings`.
- In production (`NODE_ENV === "production"`), `hasUsableOnlineProvider()` also
  requires `APP_URL` so callbacks never target `localhost`.
- `SUPABASE_SERVICE_ROLE_KEY` is required by the payment callback and expiry
  cron routes (as well as Admin Management).
- `CRON_SECRET` protects `GET /api/payments/expire`.

## Checkout flow

1. The guest chooses Easypaisa or JazzCash on `/checkout`. Only variant IDs and
   quantities are submitted; the browser never sends prices or totals.
2. `public.place_online_order` calls `place_order`, marks the order
   `awaiting_payment`, snapshots `total_paisa`, sets a 30-minute
   `payment_expires_at`, and issues a 256-bit `payment_result_token`.
3. The browser navigates to `/checkout/pay/[provider]?token=<result-token>`,
   which posts the token to `POST /checkout/pay/[provider]/start`.
4. The server builds and signs the gateway form from the database-snapshotted
   total and posts/redirects the guest to Easypaisa or JazzCash.
5. If setup fails before handoff, `public.abandon_online_order` cancels the
   unpaid order and restores reserved stock once.
6. The gateway calls `GET` or `POST /api/payments/[provider]/callback`. The route
   verifies the provider HMAC/secure hash before calling the service-role-only
   `public.record_payment_event` RPC, then redirects the guest to
   `/checkout/payment-result?token=<result-token>`.
7. `/checkout/payment-result` is display-only (`public.get_payment_result`); it
   never mutates order or payment state.

## Expiry & Admin screens

- `vercel.json` schedules `GET /api/payments/expire` every 10 minutes with
  `Authorization: Bearer <CRON_SECRET>`. It calls `public.expire_online_orders`
  to cancel unpaid orders past their 30-minute deadline and restore stock once.
- `/admin/payments` displays the verified `payment_events` ledger with
  provider/outcome/search filters (`public.list_payment_transactions`).
- `/admin/payments/settings` displays credential readiness (variable names only)
  and lets admins toggle providers via `public.set_payment_provider_settings`.
