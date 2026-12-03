import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { secondaryButtonClass } from "@/components/ui/form";
import { PaymentStatusBadge } from "@/components/ui/payment-status";
import { formatOrderDate, formatOrderPaisa } from "@/lib/orders";
import { loadPaymentResult } from "@/lib/payments/payment-data";
import {
  isPaymentPending,
  paymentMethodLabel,
  type PaymentStatus,
} from "@/lib/payments/state";

import { PaymentStatusPoller } from "./payment-status-poller";

export const metadata: Metadata = {
  title: "Payment status · EveryNest",
  description: "Display-only status of an EveryNest online payment.",
  robots: { index: false, follow: false },
  // The token is a guest capability and must not leak through the Referer
  // header to any site the guest navigates to from here.
  referrer: "no-referrer",
};

export const instant = false;

interface PaymentResultPageProps {
  searchParams: Promise<{ token?: string | string[]; cancelled?: string | string[] }>;
}

const STATUS_COPY: Record<PaymentStatus, string> = {
  not_required:
    "No online payment is required for this order. Our team will contact you to verify the delivery details.",
  awaiting_payment:
    "We have not received the gateway's verified confirmation yet. Keep this page open; it checks again automatically.",
  paid:
    "Your payment has been confirmed by the provider. Your order is now with our team for verification and fulfilment.",
  failed:
    "The provider reported that the payment did not complete. No successful payment was confirmed for this order.",
  expired:
    "The payment window closed before the provider confirmed a payment, so this order was cancelled and its stock released.",
  refunded:
    "This payment has been marked as refunded. Contact our team if you need more details.",
};

function InvalidPaymentLink() {
  return (
    <section className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-8 text-center shadow-sm">
      <h1 className="text-xl font-semibold text-[color:var(--foreground)]">
        Payment status unavailable
      </h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-[color:var(--muted)]">
        This payment link is invalid, incomplete or no longer available. Please use the link from
        your checkout confirmation, or contact our team with your order ID.
      </p>
      <Link href="/products" className={`${secondaryButtonClass} mt-6`}>
        Browse products
      </Link>
    </section>
  );
}

export default async function PaymentResultPage({ searchParams }: PaymentResultPageProps) {
  await connection();

  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const cancelled = (Array.isArray(params.cancelled) ? params.cancelled[0] : params.cancelled) === "1";
  const result = token ? await loadPaymentResult(token) : null;

  if (!result) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 pb-20 pt-10">
        <InvalidPaymentLink />
      </div>
    );
  }

  const pending = isPaymentPending(result.paymentStatus);
  const cancelledWhileAwaiting = cancelled && pending;

  return (
    <div className="mx-auto w-full max-w-3xl px-6 pb-20 pt-10">
      <PaymentStatusPoller enabled={pending && !cancelled} />

      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-[color:var(--muted)]">
        <Link href="/" className="hover:text-[color:var(--primary)]">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/products" className="hover:text-[color:var(--primary)]">
          Products
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-[color:var(--foreground)]">Payment status</span>
      </nav>

      <header className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--primary)]">
            Online payment
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Payment status</h1>
          <p className="mt-1.5 text-sm text-[color:var(--muted)]">
            Order {result.orderNumber} · {paymentMethodLabel(result.paymentMethod)}
          </p>
        </div>
        <PaymentStatusBadge status={result.paymentStatus} />
      </header>

      <section
        aria-live="polite"
        className="mt-8 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm"
      >
        <p className="text-sm text-[color:var(--foreground)]">
          {cancelledWhileAwaiting
            ? "You returned before completing the payment. No payment confirmation has been received for this order yet."
            : STATUS_COPY[result.paymentStatus]}
        </p>

        {cancelledWhileAwaiting ? (
          <p className="mt-3 text-xs text-[color:var(--muted)]">
            If you still want to pay, return to the checkout link or refresh this page if you already submitted payment.
          </p>
        ) : pending ? (
          <p className="mt-3 text-xs text-[color:var(--muted)]">
            This page refreshes every few seconds. It is safe to leave it open.
          </p>
        ) : null}

        <dl className="mt-6 divide-y divide-[color:var(--border)] text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[color:var(--muted)]">Order ID</dt>
            <dd className="font-semibold text-[color:var(--foreground)]">{result.orderNumber}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[color:var(--muted)]">Total</dt>
            <dd className="font-semibold text-[color:var(--foreground)]">
              {formatOrderPaisa(result.totalPaisa)}
              {result.paymentCurrency ? (
                <span className="ml-1 text-xs font-normal text-[color:var(--muted)]">
                  ({result.paymentCurrency})
                </span>
              ) : null}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[color:var(--muted)]">Order placed</dt>
            <dd className="font-medium text-[color:var(--foreground)]">
              {formatOrderDate(result.createdAt)}
            </dd>
          </div>
          {result.paymentExpiresAt ? (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-[color:var(--muted)]">Payment window</dt>
              <dd className="font-medium text-[color:var(--foreground)]">
                Until {formatOrderDate(result.paymentExpiresAt)}
              </dd>
            </div>
          ) : null}
          {result.paidAt ? (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-[color:var(--muted)]">Paid at</dt>
              <dd className="font-medium text-[color:var(--foreground)]">
                {formatOrderDate(result.paidAt)}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <p className="mt-4 text-xs text-[color:var(--muted)]">
        Only a verified Easypaisa or JazzCash callback can mark an order paid. This page cannot change
        payment or order status.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/products" className={secondaryButtonClass}>
          Continue shopping
        </Link>
        <Link href="/cart" className={secondaryButtonClass}>
          View cart
        </Link>
      </div>
    </div>
  );
}
