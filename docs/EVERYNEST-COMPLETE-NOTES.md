# EveryNest — Complete Project Documentation, Module Reference, and API Guide

> **Scope:** This document is the single consolidated reference for the EveryNest project at `E:\Desktop\ZABI-STORE`. It explains what the project is, how the major modules work, how the API layer is used, how data flows through the system, and the current operational state.

---

## 1. Purpose and scope

EveryNest is a single-store commerce application for clothes, shoes, and stationery, combined with a secure admin panel.

The project has two primary surfaces:

1. **Public storefront**
   - Homepage
   - Product catalog
   - Product detail
   - Cart
   - Checkout
   - Guest browsing, cart, COD checkout and optional SafePay hosted payments
     (customer accounts removed)
2. **Admin panel**
   - Dashboard
   - Orders
   - Products
   - Categories
   - Inventory
   - Suppliers
   - Customers
   - Filters
   - Settings
   - Admin management
   - Reports and analytics
   - Coupons
   - Reviews

The central design rule is:

> Supabase is the source of truth for authentication and data. The Next.js app adds server-side authorization, validation, safe UI actions, and hardened transport.

---

## 2. Project snapshot

| Item | Value |
|---|---|
| Project name | EveryNest |
| Project location | `E:\Desktop\ZABI-STORE` |
| Live production URL | `https://everynest-store-v2.vercel.app` |
| Vercel project | `everynest-store-v2` |
| Vercel project ID | `prj_nJbRaBaucBR5SyucExxltRxjZzZI` |
| Current production deployment | `dpl_AnAejrzii67uG9WAaSHMhCXbwDST` |
| Current head | `723c613` |
| Latest commit subject | `feat: add branded route loading bar` |
| Stack | Next.js 16.4.6, React 19.3, TypeScript, Tailwind CSS 4, Supabase Postgres/Auth/Storage/RLS |
| Database | Supabase PostgreSQL |
| Auth | Supabase Auth |
| Validation | Zod |
| Styling/UI | Tailwind CSS 4, custom design tokens, branded loading bar |
| Tests | Vitest, Playwright, Supabase CLI/pgTAP where applicable |
| Live QA state | 192 tests passed; TypeScript, lint, build passed; browser QA clean |

### Recent commit chain

1. `b1a225a` — feat: secure admin auth, management and storefront polish
2. `16e8816` — fix: return to sign-in after logout and add view website button
3. `723c613` — feat: add branded route loading bar

### Live deployment chain

1. Initial auth deployment: `dpl_3MiyfBMwpgEjGgT4KrrrXtCk3JBf`
2. Logout/button fix deployment: `dpl_FMpeYeGEDxo8JpGSFJdRcK37qE4Y`
3. Loading bar deployment: `dpl_AnAejrzii67uG9WAaSHMhCXbwDST`

---

## 3. Architecture overview

### 3.1 High-level layers

EveryNest uses a modern Next.js App Router architecture with these layers:

1. **Browser / client layer**
   - Public storefront components
   - Admin client components
   - Browser Supabase client
2. **Next.js server layer**
   - Server Components
   - Server Actions
   - Route Handlers
   - Proxy / middleware equivalent
3. **Domain library layer**
   - `src/lib/*` modules for auth, catalog, cart, checkout, orders, inventory, coupons, reviews, reports, settings, etc.
4. **Database layer**
   - Supabase PostgreSQL
   - Supabase Auth
   - Supabase Storage
   - Row Level Security
   - Trusted database RPCs
5. **External services**
   - Supabase Auth for identity/session
   - Supabase Postgres for data
   - Supabase Storage for product images
   - Vercel for hosting/deployment

### 3.2 Architectural pattern

The app uses a **server-first data pattern**:

- Pages load initial data server-side.
- Client components handle optimistic or interactive state.
- Server Actions perform mutations and revalidate/load data.
- Supabase clients are used on both browser and server.
- Authorization is re-checked server-side.
- Database RLS is the final data boundary.

### 3.3 Key architectural decisions

- Supabase Auth is the single source of truth for admin identity, password, session, verification, and recovery.
- No duplicate auth system is used.
- No auth tokens are stored in `localStorage`.
- Sessions use HTTP-only, SameSite cookies via `@supabase/ssr`.
- Server-side authorization uses `auth.getUser()` and database profile rows.
- Navigation is not the security boundary; server guards and RLS are authoritative.
- Admin management and password reset use the Supabase service-role client after normal guards.
- Checkout is guest-only under the approved current model; customer accounts are
  removed. Admin authentication is still required for staff/admin areas.
- Cash on Delivery is the default payment method. SafePay hosted checkout is
  optional; only a signature-verified SafePay webhook can mark an order paid,
  and the display-only result page cannot mutate payment state.

---

## 4. Technology stack and tooling

### 4.1 Runtime and framework

| Dependency | Version |
|---|---|
| Next.js | 16.4.6 |
| React | 19.3.0 |
| TypeScript | 5.x |
| Tailwind CSS | 4.3.3 |
| Supabase JS | 2.119.0 |
| Supabase SSR | 0.12.7 |
| Zod | 4.6.7 |

### 4.2 Tooling

| Tool | Purpose |
|---|---|
| npm | Package manager |
| Vitest | Unit tests |
| Playwright | E2E tests |
| Supabase CLI | Migrations, local/remote DB operations, types |
| ESLint | Lint |
| TypeScript | Type checking |
| Vercel | Deployment/hosting |
| Docker | Optional local Supabase stack; not installed on current machine |

### 4.3 Environment versions used in final QA

- Node.js: `24.17.0`
- npm: `11.13.0`
- Production build passed with Next.js 16.4.6
- Final test count: 23 test files / 192 tests passed

---

## 5. Environment and configuration

### 5.1 Required public environment variables

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<sb_publishable_...>
```

### 5.2 Server-only environment variables

```bash
SUPABASE_SERVICE_ROLE_KEY=<server-only-secret>
APP_URL=https://everynest-store-v2.vercel.app
AUTH_SESSION_MAX_AGE_SECONDS=2592000
```

### 5.3 Supabase dashboard environment

- Email provider: SMTP configured in Supabase Dashboard.
- Confirm email: enabled.
- Secure password change: enabled.
- Redirect URLs must include local and production callback URLs.
- Email templates: confirmation, recovery, password changed notification from `supabase/templates/`.

### 5.4 Environment module behavior

`src/lib/env.ts` validates:

- `NEXT_PUBLIC_SUPABASE_URL` — required, valid http(s) URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — required, minimum length.
- Optional service-role access through server helper.
- `APP_URL` used for canonical origin in auth links.
- `AUTH_SESSION_MAX_AGE_SECONDS` defaults to 30 days, valid range 60–40 days.

---

## 6. Database and data layer

### 6.1 Database provider

Supabase PostgreSQL with Row Level Security.

### 6.2 Development database

- Project ref: `bnmvzfeatuewmwuqfdnc`
- Org: `zabi-dev`
- Region: Singapore
- Postgres version: 17.12
- Migrations applied during development.
- Generated types in `src/types/database.types.ts`.

### 6.3 Data modules and tables

| Module | Main data/domain |
|---|---|
| Auth | `profiles`, `auth_login_throttle`, `email_verification_throttle`, Supabase Auth users/sessions |
| Catalog | categories, products, product variants, product images, filters |
| Inventory | stock, stock movements, suppliers |
| Commerce | orders, order lines, coupons, reviews, reports |
| Admin | profiles roles, admin access, admin accounts |

### 6.4 Trusted RPCs used by modules

| RPC | Module | Purpose |
|---|---|---|
| `check_login_allowed` | Auth | Login throttle check |
| `record_login_attempt` | Auth | Record success/failure and enforce lockout |
| `can_request_email_verification` | Auth | Verification resend cooldown |
| `can_request_password_reset` | Auth | Password reset request cooldown |
| `get_my_admin_access` | Admin | Effective permissions for current admin |
| `place_order` | Checkout/Orders | Atomic order placement, pricing, stock, idempotency |
| `adjust_stock` | Inventory | Stock movement/adjustment |
| `validate_coupon` | Checkout/Coupons | Coupon validation |
| `submit_review` | Reviews | Purchase-verified review submission |
| `set_review_status` | Reviews | Admin moderation |
| `set_default_address` | Addresses | Default address selection |
| `get_reports_data` | Reports | Sales/report data |

### 6.5 Database security model

- RLS enabled across application tables.
- Least-privilege grants.
- `SECURITY DEFINER` RPCs with pinned empty `search_path`.
- Application roles cannot directly mutate guarded tables where RPCs are required.
- Stock mutations go through trusted RPC.
- Admin role comes from database profile, not cookie/JWT/form.

---

## 7. Module reference

The project is organized into focused domain modules under `src/lib/` and corresponding UI/server-action modules under `src/app/`.

### 7.1 Supabase client module

**Files:**

- `src/lib/supabase/client.ts`
- `src/lib/supabase/server.ts`
- `src/lib/supabase/proxy.ts`
- `src/lib/supabase/admin.ts`

#### Browser client

- Uses `@supabase/ssr` `createBrowserClient`.
- Uses public env: Supabase URL + publishable key.
- Safe for browser use because RLS and database privileges protect data.

#### Server client

- Uses `cookies()` from `next/headers`.
- Uses public env.
- Uses hardened cookie options from auth-security module.
- Writes refreshed cookies where possible; ignores read-only write errors in server components.

#### Proxy client

- Runs in Next.js proxy.
- Refreshes session.
- Validates session via `auth.getUser()`.
- Clears stale auth cookies when session invalid.
- Returns response, user, sessionInvalid.

#### Admin client

- Uses `@supabase/supabase-js` `createClient`.
- Uses service-role key.
- `autoRefreshToken: false`, `persistSession: false`.
- Server-only by usage; caller must pass normal guards.

---

### 7.2 Environment module

**File:** `src/lib/env.ts`

- Public env schema with Zod.
- Lazy validation.
- Cached public env.
- `isSupabaseConfigured()`.
- Throws readable errors when missing/invalid.

---

### 7.3 Authentication module

**Primary files:**

- `src/lib/auth.ts`
- `src/app/(auth)/actions.ts`
- `src/app/auth/callback/route.ts`
- `src/app/auth/session/route.ts`
- `src/app/(auth)/*`
- `src/components/admin/session-monitor.tsx`
- `src/proxy.ts`
- `src/lib/auth-security.ts`
- `src/lib/login-throttle.ts`
- `src/lib/password-recovery.ts`
- `src/lib/admin-management.ts`
- `src/lib/auth-errors.ts`
- `src/lib/roles.ts`
- `src/lib/validators.ts`

#### Auth responsibilities

- Supabase Auth is source of truth.
- Admin login/logout.
- Email verification.
- Password reset.
- Session refresh/expiry.
- RBAC.
- Throttling.
- Generic errors.
- Admin account creation/reset.

#### Auth data flow

1. User opens admin area or auth pages.
2. Proxy refreshes session and checks auth.
3. Admin layout/page calls `requireStaff()`.
4. `requireStaff()` calls `requireUser()`, loads profile, checks active status and admin role, checks email confirmation.
5. Login action validates, throttles, signs in, checks confirmation, checks admin role/active, signs out invalid, redirects.
6. Session monitor polls `/auth/session`, detects invalid, logs out server-side.

#### Auth module functions

| Function | Purpose |
|---|---|
| `getCurrentUser` | Cached Supabase user via `auth.getUser()` |
| `requireUser` | Redirects to login if no user |
| `getCurrentProfile` | Loads current user profile |
| `requireStaff` | Admin authorization gate |
| `requireAdmin` | Admin gate via staff gate |
| `requireSuperAdmin` | Super admin gate |
| `getAdminAccess` | Loads effective permissions via RPC |
| `requirePermission` | Permission-specific admin gate |

#### Auth security module

- `getAuthCookieOptions`: path `/`, SameSite Lax, HttpOnly, Secure in production, max age.
- `getSessionMaxAgeSeconds`: default 30 days, valid 60–40 days.
- `hashClientIp`: SHA-256 truncated to 32 hex chars; never stores raw IP.

#### Login throttle module

- `isLoginAllowed(email, ipHash)`: calls `check_login_allowed`.
- `recordLoginAttempt(email, ipHash, success)`: calls `record_login_attempt`.
- Supabase Auth provider limits remain as fallback.

#### Password recovery module

- `forgotPasswordSchema`, `resetPasswordSchema`.
- `canRequestPasswordReset(email)`: calls `can_request_password_reset`.
- Generic success message prevents enumeration.

#### Admin management module

- Parses RPC results with Zod.
- Types: `AdminAccount`, `AdminDetail`, `AdminPermission`, `AdminCatalog`.
- Groups permissions by category.

#### Auth API routes

- `GET /auth/callback`: exchanges PKCE code, checks user, verifies email/admin, redirects to safe next path.
- `GET /auth/session`: returns `{ authenticated: boolean, expiresAt?: number | null }`.
- `POST /auth/session`: server-side logout, clears auth cookies.

#### Auth server actions

- `loginAction`
- `signOutAction`
- `resendVerificationAction`
- `requestPasswordResetAction`
- `updatePasswordAction`

#### Auth working flow summary

1. Visitor/admin opens protected admin route.
2. Proxy refreshes session.
3. Admin layout calls `requireStaff()`.
4. If no session, proxy redirects to login.
5. If session valid, admin checks profile and permissions.
6. Login action authenticates with Supabase password.
7. Login throttle and email confirmation checks.
8. Admin role check.
9. Session cookie set.
10. Admin area renders.
11. Logout signs out globally and redirects to `/login?notice=signed-out`.

---

### 7.4 Catalog and storefront modules

#### Catalog module

**Files:** `src/lib/catalog.ts`, `src/lib/category-data.ts`, `src/lib/product-data.ts`, `src/lib/storefront.ts`.

Responsibilities:

- Public categories.
- Featured products.
- Latest products.
- Catalog facets.
- Product listing with filters/sort/pagination.
- Product detail.
- Attributes to record.
- Effective pricing.

Working flow:

1. Server component calls `loadPublicCategories`.
2. Calls `loadFeaturedProducts` / `loadLatestProducts`.
3. Product listing uses query with filters/sort/pagination.
4. RLS restricts public reads.
5. Product detail resolves slug and joins variants/images.

#### Category schema module

**File:** `src/lib/category-schema.ts`

Responsibilities:

- Parse category attribute schemas.
- Merge parent attributes.
- Resolve effective attributes.
- Validate schema changes.
- Generate/filter variant rows.

#### Product module

**Files:** product pages, `src/lib/product-data.ts`, admin product actions/pages.

Responsibilities:

- Product detail.
- Variant normalization.
- Images.
- SKU conflict checks.
- Admin create/update/delete/activate.
- Image upload/remove/reorder/delete via server actions.

#### Inventory module

**Files:** `src/lib/inventory.ts`, `src/app/admin/inventory/*`.

Responsibilities:

- Stock reasons: purchase, return, adjustment.
- Low stock.
- Stock labels.
- `adjust_stock` RPC.
- Admin adjust stock action.

#### Supplier module

**Files:** supplier lib/actions/pages.

Responsibilities:

- Supplier form schema.
- Create/update/activate supplier.
- Admin server actions.

#### Cart module

**File:** `src/lib/cart.ts`.

Responsibilities:

- Cart item shape: variantId, quantity, display snapshot.
- Normalize/add/set/remove.
- Count/subtotal.
- Storage key: `everynest-cart-v1`.
- Browser storage read/write.

#### Checkout module

**Files:** `src/lib/checkout.ts`, `src/app/(store)/checkout/actions.ts`.

Responsibilities:

- Checkout schema.
- Items from cart.
- Idempotency key generation.
- Totals estimation.
- Error descriptions.
- `placeOrderAction`.
- Calls `place_order` RPC.

Working flow:

1. Cart items loaded.
2. Checkout items mapped.
3. Totals estimated.
4. Place order action validates and calls RPC.
5. RPC transaction handles stock/pricing/order/coupon.
6. Result returned and UI displays confirmation/error.

#### Order module

**Files:** `src/lib/orders.ts`, `src/lib/order-data.ts`, admin order actions/pages.

Responsibilities:

- Order status enum/transitions.
- Order list/detail schemas.
- Staff transitions.
- Admin transition action.
- Cancel action restores stock via `apply_stock_movement`.

#### Coupon module

**Files:** `src/lib/coupons.ts`, admin coupon actions/pages.

Responsibilities:

- Coupon code/terms schemas.
- Discount estimation.
- Create/set-active coupon.
- `place_order` applies discount.

#### Review module

**Files:** `src/lib/reviews.ts`, `src/lib/review-data.ts`, admin review actions/pages.

Responsibilities:

- Review submit schema.
- Status labels.
- Average rating.
- Purchase-verified submission.
- Admin moderation.

#### Wishlist module — removed

**Files:** `src/lib/wishlist.ts` (customer-facing screens removed with the customer accounts).

Responsibilities:

- Wishlist action state/schema and product wishlist interface are no longer part of the
  customer-facing guest flow.

#### Address module — removed

**Files:** `src/lib/addresses.ts` (customer-facing screens removed with the customer accounts).

Responsibilities:

- Saved addresses, default address and prefill are no longer part of the guest flow; guests
  enter delivery details directly at checkout.

#### Reports module

**Files:** `src/lib/reports.ts`, `src/lib/report-data.ts`, admin reports page.

Responsibilities:

- Report days: 7, 30, 90.
- Sales, top products, low stock.
- Data loading.

#### Site settings module

**File:** `src/lib/site-settings.ts`.

Responsibilities:

- Promo settings.
- Contact settings.
- Socials.
- Hero slides.
- Admin settings actions.

#### Customer module

**Files:** `src/lib/customers.ts`, `src/lib/customer-data.ts`, admin customers page.

Responsibilities:

- Customer list, search, role filter, pagination.

#### Filters module

**Files:** `src/lib/filters.ts`, admin filters actions/pages.

Responsibilities:

- Filter definitions/types/options/sorts.
- Product filter criteria.
- CRUD actions.

#### Money module

**File:** `src/lib/money.ts`.

Responsibilities:

- Paisa conversions.
- Safe money.
- Effective price.

#### Validators / form state modules

- `src/lib/validators.ts`: Zod schemas, phone normalization, safeNextPath.
- `src/lib/form-state.ts`: form action state, field errors, formString.

---

### 7.4.1 Storefront module detail

#### Public storefront routes

- `src/app/(store)/page.tsx`
- `src/app/(store)/products/page.tsx`
- `src/app/(store)/products/[slug]/page.tsx`
- `src/app/(store)/cart/page.tsx`
- `src/app/(store)/checkout/page.tsx`

#### Storefront layout

- `src/app/(store)/layout.tsx`
- Cart provider, promo bar, header, cart drawer, footer.

#### Storefront behavior

- Guest browsing allowed.
- Cart stored client-side in localStorage under `everynest-cart-v1`.
- Checkout uses guest flow under approved model.
- Orders are admin-managed.

---

### 7.5 Admin module detail

#### Admin layout

**File:** `src/app/admin/layout.tsx`.

Responsibilities:

- Metadata title.
- `instant = false`.
- Suspense fallback.
- `StaffArea` calls `connection`, `requireStaff`, `getAdminAccess`, renders AdminShell.

#### Admin shell

**File:** `src/components/admin/admin-shell.tsx`.

Responsibilities:

- Responsive sidebar/top bar/mobile drawer.
- Session monitor.
- Skip link.
- Logout button.
- Navigation filtering by permissions.

#### Admin nav

**File:** `src/components/admin/nav-items.ts`.

Items:

- Dashboard
- Orders
- Products
- Categories
- Inventory
- Suppliers
- Customers
- Filter Management
- Website Settings
- Admin Management
- Reports & Analytics
- Coupons
- Reviews
- Profile Settings

#### Admin pages and actions by module:

- **Dashboard:** `src/app/admin/page.tsx`, reports data.
- **Orders:** page, detail, actions; `transitionOrderStatusAction`.
- **Products:** list/new/[id], product form, images, actions; create/update/activate/delete/upload/remove/move.
- **Categories:** list/new/[id], form, actions; create/update/activate/delete.
- **Inventory:** page, adjust form, actions; `adjustStockAction`.
- **Suppliers:** list/new/[id], form, actions; create/update/activate.
- **Customers:** page; customer data/actions.
- **Filters:** list/new/[id], form, actions; create/update/activate/delete.
- **Settings:** page, actions, forms; promo/contact/socials/hero slides.
- **Admins:** list/new/[id], admin form, actions; create/update/activate/delete/reset password.
- **Reports:** page, report data/actions.
- **Coupons:** page, form, actions; create/set active.
- **Reviews:** page, actions; moderate.
- **Profile:** page, form, actions; update own profile.

#### Admin module working summary

- Admin shell renders sidebar/top bar/mobile drawer.
- `requireStaff` gate.
- `getAdminAccess` gets permissions.
- Admin nav filters by permissions.
- Admin actions re-check permissions via server guards.

---

### 7.6 Design and UX module

#### Route progress bar

**Files:** `src/components/ui/route-progress-bar.tsx`, mounted in `src/app/layout.tsx`.

Responsibilities:

- Fixed top 3px bar.
- Gradient primary → accent → primary.
- Glow.
- Initial sweep.
- Link click start.
- Popstate start.
- Finish at 100%.
- Hide delay.
- Safety timer.
- Ignore external/hash/download/modified.
- Motion reduce.
- Screen-reader hidden.

#### Design tokens

- Warm Nest palette:
  - background `#faf7f2`
  - surface `#ffffff`
  - foreground `#1f2421`
  - muted `#6b6f6a`
  - primary `#2f5d50`
  - primary-hover `#264d42`
  - accent `#d9733f`
  - border `#e8e1d6`
  - surface-warm `#f6efe4`
  - footer `#1f3b33`

---

### 7.7 Testing, QA, and deployment module

#### Tests

- Final state: 23 files / 192 tests passed.
- TypeScript, lint, build passed.
- Browser QA: initial progress samples and navigation; 0 console errors, 0 failed requests.

#### Deployment

- Vercel production alias: `https://everynest-store-v2.vercel.app`.
- Deployment IDs.
- Auth docs/templates.
- Migration `20261123120000_auth_security.sql`.

#### Open operational items

- `SUPABASE_SERVICE_ROLE_KEY` missing in Vercel and `.env.local`.
- Hosted Supabase Auth settings unconfirmed.
- Live admin flows not fully exercised.
- pgTAP not executed.
- Vercel bypass secret pending revocation.
- QA order pending.

---

## 8. API layer and integration behavior

### 8.1 Next.js HTTP route handlers

#### `GET /auth/callback`

- Purpose: shared Supabase auth callback for verification and password recovery.
- Input: query params `code`, optional `next`, optional `type`.
- Validation: Zod.
- Exchange: `auth.exchangeCodeForSession(code)`.
- User check: `auth.getUser()`.
- Verification branch: checks `email_confirmed_at` and admin access.
- Recovery branch: safe next path to reset password.
- Output: redirect.

#### `GET /auth/session`

- Purpose: session status for monitor.
- Output: `{ authenticated: boolean, expiresAt?: number | null }`.
- `POST /auth/session`: server logout.

### 8.2 Server Actions

Server Actions are the primary mutation API for UI flows.

#### Auth actions

- `loginAction`: login mutation.
- `signOutAction`: logout mutation.

#### Verification actions

- `resendVerificationAction`: resend verification.

#### Password actions

- `requestPasswordResetAction`: forgot password.
- `updatePasswordAction`: reset password.

#### Checkout action

- `placeOrderAction`: place order.

#### Admin actions

- Settings: `savePromoAction`, `saveContactAction`, `saveSocialsAction`, `createHeroSlideAction`, `updateHeroSlideAction`, `toggleHeroSlideAction`, `deleteHeroSlideAction`, `reorderHeroSlideAction`.
- Suppliers: `createSupplierAction`, `updateSupplierAction`, `setSupplierActiveAction`.
- Inventory: `adjustStockAction`.
- Coupons: `createCouponAction`, `setCouponActiveAction`.
- Reviews: `moderateReviewAction`.
- Orders: `transitionOrderStatusAction`.
- Admins: `createAdminAction`, `updateAdminAction`, `setAdminActiveAction`, `deleteAdminAction`, `resetAdminPasswordAction`.
- Categories: `createCategoryAction`, `updateCategoryAction`, `setCategoryActiveAction`, `deleteCategoryAction`.
- Products: `createProductAction`, `updateProductAction`, `setProductActiveAction`, `uploadProductImageAction`, `removeProductImageAction`, `moveProductImageAction`, `deleteProductAction`.
- Profile: `updateMyProfileAction`.

### 8.3 Supabase Auth API operations

Used through Supabase clients:

- `auth.getUser()`
- `auth.getSession()`
- `auth.signInWithPassword()`
- `auth.signOut({ scope: "global" })`
- `auth.exchangeCodeForSession()`
- Email verification/resend flows via Auth.
- Password reset flows via Auth.

### 8.4 Supabase Database / RPC operations

| RPC | Called by module |
|---|---|
| `check_login_allowed` | Auth |
| `record_login_attempt` | Auth |
| `can_request_email_verification` | Auth |
| `can_request_password_reset` | Auth |
| `get_my_admin_access` | Admin/Auth |
| `place_order` | Checkout |
| `adjust_stock` | Inventory |
| `validate_coupon` | Checkout/Coupons |
| `submit_review` | Reviews |
| `set_review_status` | Reviews |
| `set_default_address` | Addresses |
| `get_reports_data` | Reports |

### 8.5 Validation and error handling

- Zod schemas for server actions.
- Form action state.
- Safe next path.
- Generic auth errors.
- Friendly error descriptions.
- RPC result parsing where applicable.

---

## 9. End-to-end working flows

### 9.1 Visitor storefront flow

1. Visitor browses homepage.
2. Homepage loads featured/latest products and settings.
3. Visitor opens products page.
4. Filters/sort/pagination applied via catalog module.
5. Visitor opens product detail.
6. Variants/images loaded.
7. Visitor adds to cart.
8. Cart stored in browser storage.
9. Visitor checks out.
10. `placeOrderAction` calls `place_order`.
11. Order created atomically.
12. Admin sees order and updates status.

### 9.2 Admin authentication flow

1. Anonymous user visits `/admin`.
2. Proxy sees no user and redirects to `/login?next=...`.
3. User submits login.
4. Login action validates, throttles, authenticates, checks confirmation, checks admin role.
5. On success, redirect to `/admin`.
6. Admin layout calls `requireStaff` and `getAdminAccess`.
7. Admin shell renders.
8. Session monitor checks session.
9. Logout global sign-out and redirect to `/login?notice=signed-out`.

### 9.3 Email verification flow

1. Admin created unverified.
2. Verification email sent.
3. Callback exchanges code.
4. Checks user/email confirmation/admin access.
5. Redirects to success/failure.
6. Resend cooldown via RPC.

### 9.4 Password reset flow

1. Forgot password request.
2. Cooldown check.
3. Supabase sends reset link.
4. Callback exchanges code.
5. Redirects to reset password.
6. Update password.
7. Sign out all sessions.
8. Redirect to login.

### 9.5 Checkout and order flow

1. Guest cart.
2. Checkout form.
3. `placeOrderAction`.
4. `place_order` RPC.
5. Order status pending.
6. Admin transitions.
7. Cancel restores stock.

### 9.6 Admin management flow

1. Super admin creates admin.
2. Service client creates unverified user.
3. Verification email sent.
4. Admin claims account via RPC.
5. Admin updates role/permissions.
6. Admin reset password.

---

## 10. Security architecture

- Supabase Auth source of truth.
- HTTP-only cookies.
- SameSite Lax.
- Secure in production.
- Session refresh via proxy.
- CSRF/origin checks for mutating methods.
- RBAC via DB.
- RLS.
- Trusted RPCs.
- Login throttle.
- Generic errors.
- Safe next path.
- Global logout.
- Session monitor.
- Admin deactivation checks.
- Service role server-only.

---

## 11. Testing, QA, deployment, and operations

- Unit tests: 192 passed final.
- TypeScript/lint/build passed.
- Browser QA clean.
- Production deploy.
- Auth docs/templates.
- Migration applied.
- Known open items.

---

## 12. LinguaFlow comparison context

- LinguaFlow artifact: language-learning app, 15 screens, learner/admin, colors, etc.
- Comparison concluded not a match for EveryNest e-commerce.
- Flow plan created at `E:\Desktop\LINGUAFLOW-FIGMA-FLOW-PLAN.md`.

---

## 13. Open items and known gaps

- Missing `SUPABASE_SERVICE_ROLE_KEY` in Vercel/`.env.local`.
- Supabase hosted settings unconfirmed.
- Live auth flows not fully exercised.
- pgTAP not run locally.
- Vercel bypass secret pending revocation.
- Pending QA order.

---

## 14. Single-module working summary

The project can be understood as:

1. **Infra/config module** — env, Supabase clients, design tokens.
2. **Auth module** — identity/session/RBAC/security.
3. **Catalog module** — storefront data.
4. **Cart/checkout/order module** — commerce transaction.
5. **Admin module** — staff operations.
6. **Design/UX module** — loading bar, shell, palette.
7. **QA/deployment module** — tests, deploy, docs.

Each module communicates through typed database clients, server actions, RPCs, and RLS.

---

## 15. Final consolidated statement

EveryNest is a Next.js 16 + Supabase e-commerce and admin application. It uses server-first rendering/actions, Supabase Auth, PostgreSQL/RLS, trusted RPCs, server-side RBAC, hardened cookies, branded loading UX, and full QA/deployment history.

The complete project is documented in this single file:

`E:\Desktop\ZABI-STORE\docs/EVERYNEST-COMPLETE-NOTES.md`
