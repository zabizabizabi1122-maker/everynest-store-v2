import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { secondaryButtonClass } from "@/components/ui/form";
import { formatOrderPaisa } from "@/lib/orders";
import { parsePaymentMethod } from "@/lib/payments/gateway";
import { loadPaymentResult } from "@/lib/payments/payment-data";
import { loadCheckoutProviders } from "@/lib/payments/provider-data";
import { isPaymentPending } from "@/lib/payments/state";

import { AutoSubmitForm } from "./auto-submit-form";

export const metadata: Metadata = {
  title: "Secure payment · EveryNest",
  description: "Continue to the secure Easypaisa or JazzCash payment page.",
  robots: { index: false, follow: false },
  // The token is a guest capability and must not leak to the gateway or any
  // subsequent site through the Referer header.
  referrer: "no-referrer",
};

export const instant = false;

interface PaymentPageProps {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}

function UnavailablePayment({ message }: { message: string }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 pb-20 pt-10">
      <section className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-[color:var(--foreground)]">Payment unavailable</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-[color:var(--muted)]">{message}</p>
        <Link href="/products" className={`${secondaryButtonClass} mt-6`}>
          Browse products
        </Link>
      </section>
    </div>
  );
}

export default async function PaymentPage({ params, searchParams }: PaymentPageProps) {
  await connection();

  const { provider: rawProvider } = await params;
  const provider = parsePaymentMethod(rawProvider);
  if (!provider) notFound();

  const query = await searchParams;
  const token = Array.isArray(query.token) ? query.token[0] : query.token;

  if (!token) {
    return (
      <UnavailablePayment message="This payment link is incomplete. Please return to checkout and try again." />
    );
  }

  const result = await loadPaymentResult(token);

  if (!result) {
    return (
      <UnavailablePayment message="This payment link is invalid or no longer available. Please return to checkout and try again." />
    );
  }

  if (result.paymentMethod !== provider) {
    return (
      <UnavailablePayment message="This payment link does not match the selected payment method." />
    );
  }

  // A gateway callback may already have finished the order. Never post a second
  // payment for a completed, failed or expired order.
  if (!isPaymentPending(result.paymentStatus)) {
    redirect(`/checkout/payment-result?token=${encodeURIComponent(token)}`);
  }

  const providers = await loadCheckoutProviders();
  const option = providers.find((candidate) => candidate.method === provider);

  if (!option?.available) {
    return (
      <UnavailablePayment message={`${option?.label ?? "This payment method"} is not available right now. Please return to checkout and choose cash on delivery.`}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 pb-20 pt-10">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-[color:var(--muted)]">
        <Link href="/" className="hover:text-[color:var(--primary)]">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href="/cart" className="hover:text-[color:var(--primary)]">Cart</Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-[color:var(--foreground)]">Secure payment</span>
      </nav>

      <header className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--primary)]">
          {option.label}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Complete your payment</h1>
        <p className="mt-1.5 text-sm text-[color:var(--muted)]">
          Order {result.orderNumber} · {formatOrderPaisa(result.totalPaisa)}{" "}
          {result.paymentCurrency ? `(${result.paymentCurrency})` : null}
        </p>
      </header>

      <section className="mt-8 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
        <p className="text-sm text-[color:var(--foreground)]">
          You are being redirected to the secure {option.label} payment page. Enter your wallet or card
          details only on the provider&apos;s page. EveryNest never sees or stores them.
        </p>

        <AutoSubmitForm provider={provider} token={token} label={option.label} />

        <p className="mt-4 text-xs text-[color:var(--muted)]">
          If you are not redirected, use the button above. Your order is marked paid only after the
          gateway sends a verified confirmation.
        </p>
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href={`/checkout/payment-result?token=${encodeURIComponent(token)}`} className={secondaryButtonClass}>
          View payment status
        </Link>
        <Link href="/cart" className={secondaryButtonClass}>
          Back to cart
        </Link>
      </div>
    </div>
  );
}
