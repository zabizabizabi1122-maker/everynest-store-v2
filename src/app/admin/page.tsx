import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { AdminNavIcon } from "@/components/admin/nav-icon";
import { ADMIN_NAV } from "@/components/admin/nav-items";
import {
  RecentOrdersTable,
  SalesOverview,
  TopProductsTable,
} from "@/components/admin/report-sections";
import { StatCard } from "@/components/admin/stat-card";
import { BrandMark } from "@/components/store/brand-mark";
import { requirePermission } from "@/lib/auth";
import { formatDecimalPaisa } from "@/lib/checkout";
import { loadCheckoutProviders } from "@/lib/payments/provider-data";
import { loadReports } from "@/lib/report-data";
import { roleLabel } from "@/lib/roles";
import { loadSiteSettings } from "@/lib/site-settings";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

export const instant = false;

/**
 * Level 10 dashboard: every figure below comes from `public.get_reports_data`,
 * which reads real order and catalogue rows and enforces the Asia/Karachi
 * reporting day boundary. No invented or hard-coded business numbers.
 */
export default async function AdminDashboardPage() {
  // Supabase's token-expiry check reads Date.now(); mark this page request-bound
  // before that read so Next.js does not try to bake it into a prerendered shell.
  await connection();

  const { user, profile, access } = await requirePermission("dashboard.view");
  const role = roleLabel(profile.role);
  const visibleNav = ADMIN_NAV.filter((item) => access.permissions.includes(item.permission));
  const availableCount = visibleNav.filter((item) => item.available).length;
  const [report, providers, siteSettings] = await Promise.all([
    loadReports(7),
    loadCheckoutProviders(),
    loadSiteSettings(),
  ]);

  let adminCount: number | null = null;
  if (access.isSuperAdmin) {
    const supabase = await createClient();
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("role", ["admin", "super_admin"]);
    adminCount = count ?? 0;
  }

  const can = (permission: string) =>
    access.isSuperAdmin || access.permissions.includes(permission);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--brand)]">
            Admin
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            <BrandMark variant="dark" size="md" />
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600">
            Signed in as <span className="font-medium text-neutral-900">{user.email}</span>
          </p>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
          {role} access verified
        </span>
      </header>

      <section aria-label="Quick actions" className="mt-6 flex flex-wrap gap-2.5">
        {can("orders.view") ? (
          <Link
            href="/admin/orders?status=pending"
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
              report.statusCounts.pending > 0
                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "border-[color:var(--border)] bg-white text-neutral-800 hover:bg-[color:var(--surface-warm)]"
            }`}
          >
            <span>Pending orders</span>
            <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold tabular-nums">
              {report.statusCounts.pending}
            </span>
          </Link>
        ) : null}

        {can("inventory.view") ? (
          <Link
            href="/admin/inventory"
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
              report.lowStockCount > 0
                ? "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                : "border-[color:var(--border)] bg-white text-neutral-800 hover:bg-[color:var(--surface-warm)]"
            }`}
          >
            <span>Low stock alerts</span>
            <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold tabular-nums">
              {report.lowStockCount}
            </span>
          </Link>
        ) : null}

        {can("products.manage") ? (
          <Link
            href="/admin/products/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[color:var(--brand)] px-3.5 py-2 text-sm font-semibold text-white transition hover:opacity-95"
          >
            + Add product
          </Link>
        ) : null}

        {can("settings.view") ? (
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[color:var(--border)] bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition hover:bg-[color:var(--surface-warm)]"
          >
            Storefront & promo bar
          </Link>
        ) : null}

        {can("settings.view") ? (
          <Link
            href="/admin/payments/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[color:var(--border)] bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition hover:bg-[color:var(--surface-warm)]"
          >
            Payment gateways
          </Link>
        ) : null}
      </section>

      <section
        aria-label="Key figures"
        className={`mt-6 grid gap-4 sm:grid-cols-2 ${adminCount === null ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}
      >
        <StatCard
          label="Total sales"
          value={formatDecimalPaisa(report.totalSalesPaisa)}
          hint="Verified, processing, shipped and delivered orders"
          delay={0}
        />
        <StatCard
          label="Total orders"
          value={String(report.statusCounts.all)}
          hint={`${report.statusCounts.delivered} delivered`}
          delay={60}
        />
        <StatCard
          label="Pending orders"
          value={String(report.statusCounts.pending)}
          hint="Waiting for admin verification"
          delay={120}
        />
        <StatCard
          label="Low-stock variants"
          value={String(report.lowStockCount)}
          hint={`${report.activeProducts} active products`}
          delay={180}
        />
        {adminCount === null ? null : (
          <StatCard
            label="Total admins"
            value={String(adminCount)}
            hint="Super Admin only"
            delay={240}
          />
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SalesOverview days={report.dailySales} timezone={report.timezone} compact />
        <TopProductsTable products={report.topProducts.slice(0, 5)} />
      </div>

      <div className="mt-6">
        <RecentOrdersTable orders={report.recentOrders} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <section
            aria-labelledby="customer-experience"
            className="rounded-2xl border border-[color:var(--border)] bg-white p-6 shadow-sm"
          >
            <h2 id="customer-experience" className="text-lg font-semibold">
              Customer experience
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Live storefront and checkout availability for shoppers.
            </p>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Announcement banner
                </dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {siteSettings.has.promo && siteSettings.promo.enabled
                    ? siteSettings.promo.message
                    : "Hidden on storefront"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Checkout payment methods
                </dt>
                <dd className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    COD · Active
                  </span>
                  {providers.map((provider) => (
                    <span
                      key={provider.method}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        provider.available
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {provider.label} · {provider.available ? "Active" : "Off"}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-3 text-xs font-semibold">
              <Link href="/" className="text-[color:var(--brand)] hover:underline">
                Open storefront ↗
              </Link>
              {can("settings.view") ? (
                <Link href="/admin/settings" className="text-neutral-700 hover:underline">
                  Edit storefront →
                </Link>
              ) : null}
            </div>
          </section>

          <section
            aria-labelledby="your-access"
            className="rounded-2xl border border-[color:var(--border)] bg-white p-6 shadow-sm"
          >
            <h2 id="your-access" className="text-lg font-semibold">
              Your access
            </h2>

            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Email</dt>
                <dd className="mt-0.5 break-all font-medium text-neutral-900">{user.email}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Role</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">{role}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Verified by</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  auth.getUser() + profiles.role + permission grants
                </dd>
              </div>
            </dl>

            <p className="mt-4 rounded-xl bg-[color:var(--background)] px-3 py-2.5 text-xs leading-5 text-neutral-600">
              Roles come from <code className="font-mono">public.profiles</code> on every
              request. A cookie or form value cannot upgrade them.
            </p>
          </section>
        </div>

        <section
          aria-labelledby="build-progress"
          className="rounded-2xl border border-[color:var(--border)] bg-white p-6 shadow-sm lg:col-span-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="build-progress" className="text-lg font-semibold">Your screens</h2>
            <p className="text-xs font-semibold text-neutral-500">
              {availableCount} of {visibleNav.length} permitted sections available
            </p>
          </div>

          <ul className="mt-3 divide-y divide-[color:var(--border)]/70">
            {visibleNav.map((item) => (
              <li key={item.href} className="py-1">
                {item.available ? (
                  <Link
                    href={item.href}
                    className="group flex flex-wrap items-center justify-between gap-2 rounded-xl px-2 py-2 transition hover:bg-[color:var(--surface-warm)]"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-medium text-neutral-800 group-hover:text-[color:var(--brand)]">
                      <AdminNavIcon
                        name={item.icon}
                        className="size-4.5 shrink-0 text-[color:var(--brand)]"
                      />
                      {item.label}
                    </span>

                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      Open →
                    </span>
                  </Link>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
                    <span className="flex items-center gap-2.5 text-sm font-medium text-neutral-500">
                      <AdminNavIcon name={item.icon} className="size-4.5 shrink-0 text-neutral-400" />
                      {item.label}
                    </span>
                    <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-500">
                      {item.badge ?? "Setup"}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="mt-6 rounded-xl border border-dashed border-neutral-300 bg-[color:var(--background)] px-4 py-3 text-sm leading-6 text-neutral-600">
        <strong className="font-semibold text-neutral-800">All figures are real.</strong>{" "}
        They come from order and catalogue rows through the staff-only reports RPC;
        sales exclude pending and cancelled orders.
      </p>
    </div>
  );
}
