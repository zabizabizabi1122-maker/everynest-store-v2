import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";

import { StatCard } from "@/components/admin/stat-card";
import { TransactionsFilterBar } from "@/components/admin/transactions-filter-bar";
import { CopyButton } from "@/components/ui/copy-button";
import { secondaryButtonClass } from "@/components/ui/form";
import { requirePermission } from "@/lib/auth";
import { formatDecimalPaisa } from "@/lib/checkout";
import { formatOrderDate } from "@/lib/orders";
import {
  PAYMENT_OUTCOME_LABELS,
  PAYMENT_OUTCOME_TONES,
  PAYMENT_TRANSACTION_OUTCOMES,
  TRANSACTION_PAGE_SIZE,
  loadPaymentTransactions,
  parseTransactionFilters,
  transactionsHref,
} from "@/lib/payment-admin";
import { loadCheckoutProviders } from "@/lib/payments/provider-data";
import { paymentMethodShortLabel } from "@/lib/payments/state";

export const metadata: Metadata = {
  title: "Transactions · EveryNest Admin",
};

export const instant = false;

interface AdminPaymentsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function outcomeBadge(outcome: keyof typeof PAYMENT_OUTCOME_TONES): string {
  return `inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${PAYMENT_OUTCOME_TONES[outcome]}`;
}

export default async function AdminPaymentsPage({ searchParams }: AdminPaymentsPageProps) {
  // Supabase's token-expiry check reads Date.now(); mark this page
  // request-bound before that read so Next.js does not prerender it.
  await connection();

  const { access } = await requirePermission("orders.view", "/admin/payments");
  const canViewSettings = access.isSuperAdmin || access.permissions.includes("settings.view");

  const filters = parseTransactionFilters(await searchParams);

  let list: Awaited<ReturnType<typeof loadPaymentTransactions>> | null = null;
  let loadError: string | null = null;

  const [txOutcome, providers] = await Promise.all([
    loadPaymentTransactions(filters).then(
      (data) => ({ data, error: null as string | null }),
      (error) => ({
        data: null,
        error:
          error instanceof Error ? error.message : "Transactions could not be loaded right now.",
      }),
    ),
    loadCheckoutProviders(),
  ]);

  list = txOutcome.data;
  loadError = txOutcome.error;

  const total = list?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / TRANSACTION_PAGE_SIZE));
  const stats = list?.stats;
  const hasFilters = Boolean(filters.provider || filters.outcome || filters.search);

  const quickOutcomeLinks = [
    {
      value: null,
      label: "All events",
      href: transactionsHref(filters, { outcome: null, page: 1 }),
      active: filters.outcome === null,
    },
    {
      value: "paid",
      label: "Paid",
      href: transactionsHref(filters, { outcome: "paid", page: 1 }),
      active: filters.outcome === "paid",
    },
    {
      value: "failed",
      label: "Gateway failed",
      href: transactionsHref(filters, { outcome: "failed", page: 1 }),
      active: filters.outcome === "failed",
    },
    {
      value: "rejected_amount",
      label: "Amount mismatch",
      href: transactionsHref(filters, { outcome: "rejected_amount", page: 1 }),
      active: filters.outcome === "rejected_amount",
    },
    {
      value: "paid_after_cancel",
      label: "Paid after cancel",
      href: transactionsHref(filters, { outcome: "paid_after_cancel", page: 1 }),
      active: filters.outcome === "paid_after_cancel",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--brand)]">
            Payment operations
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Transactions</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Every Easypaisa and JazzCash callback our servers verified, newest first. Amounts come
            from the signed gateway events, never from the browser.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {canViewSettings ? (
            <Link href="/admin/payments/settings" className={secondaryButtonClass}>
              Payment settings
            </Link>
          ) : null}
          <Link href="/admin/orders" className={secondaryButtonClass}>
            View orders
          </Link>
          <Link href="/admin" className={secondaryButtonClass}>
            Back to dashboard
          </Link>
        </div>
      </header>

      <section
        aria-label="Customer checkout methods"
        className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--border)] bg-white px-5 py-3.5 shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold uppercase tracking-wide text-neutral-500">
            Customer checkout:
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-600" />
            Cash on Delivery · Active
          </span>
          {providers.map((provider) => (
            <span
              key={provider.method}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ring-1 ring-inset ${
                provider.available
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                  : provider.configured
                    ? "bg-amber-50 text-amber-800 ring-amber-200"
                    : "bg-neutral-100 text-neutral-600 ring-neutral-200"
              }`}
            >
              {provider.label} ·{" "}
              {provider.available
                ? `Active (${provider.environment})`
                : provider.configured
                  ? "Off in settings"
                  : "Needs credentials"}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
          {canViewSettings ? (
            <Link href="/admin/payments/settings" className="text-[color:var(--brand)] hover:underline">
              Configure gateways →
            </Link>
          ) : null}
          <Link href="/checkout" className="text-neutral-600 hover:text-neutral-900 hover:underline">
            Preview checkout ↗
          </Link>
        </div>
      </section>

      <section aria-label="Ledger summary" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Verified events"
          value={stats ? String(stats.transactions) : "—"}
          hint={stats ? `${total} matching the current filter` : "Ledger total"}
        />
        <StatCard
          label="Paid"
          value={stats ? String(stats.paid) : "—"}
          hint="Callbacks that recorded a payment"
          delay={60}
        />
        <StatCard
          label="Failed or rejected"
          value={stats ? String(stats.failed + stats.rejected) : "—"}
          hint={`${stats ? stats.rejected : 0} amount mismatch · ${stats ? stats.failed : 0} gateway failures`}
          delay={120}
        />
        <StatCard
          label="Confirmed amount"
          value={stats ? formatDecimalPaisa(stats.confirmedPaisa) : "—"}
          hint="Sum of paid ledger events"
          delay={180}
        />
      </section>

      <TransactionsFilterBar
        search={filters.search ?? ""}
        provider={filters.provider ?? ""}
        outcome={filters.outcome ?? ""}
        hasFilters={hasFilters}
        outcomes={PAYMENT_TRANSACTION_OUTCOMES.map((value) => ({
          value,
          label: PAYMENT_OUTCOME_LABELS[value],
        }))}
        quickOutcomeLinks={quickOutcomeLinks}
        transactions={list?.transactions ?? []}
      />

      {loadError ? (
        <section
          role="alert"
          className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-8 text-center"
        >
          <h2 className="text-base font-semibold text-red-800">Transactions unavailable</h2>
          <p className="mt-1 text-sm text-red-700">{loadError}</p>
          <Link
            href={transactionsHref(filters)}
            className={`${secondaryButtonClass} mt-4 inline-flex border-red-300 bg-white`}
          >
            Try again
          </Link>
        </section>
      ) : (
        <section className="mt-6 overflow-hidden rounded-2xl border border-[color:var(--border)] bg-white shadow-sm">
          {list && list.transactions.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-neutral-700">
                {hasFilters
                  ? "No transactions match these filters."
                  : "No gateway callbacks have been recorded yet."}
              </p>
              <p className="mt-1 text-sm text-neutral-500">
                {hasFilters
                  ? "Try a different provider, outcome or search term."
                  : "Verified Easypaisa and JazzCash callbacks will appear here after the first online checkout."}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {hasFilters ? (
                  <Link href="/admin/payments" className={secondaryButtonClass}>
                    Show all transactions
                  </Link>
                ) : (
                  <>
                    {canViewSettings ? (
                      <Link href="/admin/payments/settings" className={secondaryButtonClass}>
                        Manage payment gateways
                      </Link>
                    ) : null}
                    <Link href="/admin/orders" className={secondaryButtonClass}>
                      Review COD orders
                    </Link>
                  </>
                )}
              </div>
            </div>
          ) : list ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-3xl text-left text-sm">
                <thead className="border-b border-[color:var(--border)] bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">Order</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Customer</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Provider</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Outcome</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Amount</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Received</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {list.transactions.map((tx) => (
                    <tr key={tx.id} className="align-top transition hover:bg-neutral-50">
                      <td className="px-5 py-4 font-medium text-neutral-900">
                        {tx.orderId && tx.orderNumber ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/admin/orders/${tx.orderId}`}
                              className="text-[color:var(--brand)] hover:underline"
                            >
                              {tx.orderNumber}
                            </Link>
                            <CopyButton value={tx.orderNumber} label="Copy" />
                          </div>
                        ) : (
                          <span className="text-neutral-500">No matching order</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-neutral-700">
                        <p>{tx.customerName ?? "—"}</p>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          {[tx.city, tx.phone].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-neutral-700">
                        {paymentMethodShortLabel(tx.provider)}
                      </td>
                      <td className="px-5 py-4">
                        <span className={outcomeBadge(tx.outcome)}>
                          {PAYMENT_OUTCOME_LABELS[tx.outcome]}
                        </span>
                        <p className="mt-1 text-xs text-neutral-500">{tx.eventType}</p>
                      </td>
                      <td className="px-5 py-4 font-semibold text-neutral-900">
                        {tx.amountPaisa ? formatDecimalPaisa(tx.amountPaisa) : "—"}
                        <p className="mt-0.5 text-xs font-normal text-neutral-500">
                          {tx.currency ?? "PKR"}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-neutral-600">{formatOrderDate(tx.receivedAt)}</td>
                      <td className="px-5 py-4 text-neutral-600">
                        <details className="group">
                          <summary className="cursor-pointer list-none text-[color:var(--brand)] hover:underline">
                            View<span className="sr-only"> transaction details</span>
                          </summary>
                          <dl className="mt-2 space-y-1.5 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <dt className="font-semibold text-neutral-700">Reference:</dt>
                              <dd className="font-mono">{tx.providerReference ?? "—"}</dd>
                              {tx.providerReference ? (
                                <CopyButton value={tx.providerReference} label="Copy" />
                              ) : null}
                            </div>
                            <div>
                              <dt className="inline font-semibold text-neutral-700">State: </dt>
                              <dd className="inline">{tx.state ?? "—"}</dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold text-neutral-700">Order status: </dt>
                              <dd className="inline">{tx.orderStatus ?? "—"}</dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold text-neutral-700">Payment status: </dt>
                              <dd className="inline">{tx.paymentStatus ?? "—"}</dd>
                            </div>
                            {tx.orderId && tx.orderNumber ? (
                              <Link
                                href={`/admin/orders/${tx.orderId}`}
                                className="inline-block font-medium text-[color:var(--brand)] hover:underline"
                              >
                                Open order {tx.orderNumber} →
                              </Link>
                            ) : null}
                          </dl>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-10 text-center text-sm text-neutral-500">Loading transactions…</div>
          )}
        </section>
      )}

      {!loadError && list && pageCount > 1 ? (
        <nav aria-label="Transactions pagination" className="mt-5 flex items-center justify-between gap-3 text-sm">
          <Link
            href={transactionsHref(filters, { page: Math.max(1, filters.page - 1) })}
            aria-disabled={filters.page <= 1}
            className={`${secondaryButtonClass} ${filters.page <= 1 ? "pointer-events-none opacity-50" : ""}`}
          >
            Previous
          </Link>
          <span className="text-neutral-600">
            Page {filters.page} of {pageCount} · {total} events
          </span>
          <Link
            href={transactionsHref(filters, {
              page: Math.min(pageCount, filters.page + 1),
            })}
            aria-disabled={filters.page >= pageCount}
            className={`${secondaryButtonClass} ${filters.page >= pageCount ? "pointer-events-none opacity-50" : ""}`}
          >
            Next
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
