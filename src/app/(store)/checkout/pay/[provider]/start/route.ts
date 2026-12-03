import { NextResponse } from "next/server";

import {
  buildPaymentForm,
  isTrustedPaymentAction,
  parsePaymentMethod,
  submitPaymentForm,
} from "@/lib/payments/gateway";
import { loadPaymentResult } from "@/lib/payments/payment-data";
import { loadCheckoutProviders } from "@/lib/payments/provider-data";
import { isPaymentPending, paymentAccessTokenSchema } from "@/lib/payments/state";

/**
 * Server-side start of a hosted gateway payment.
 *
 * The browser posts only the guest token here. The signed provider form is
 * built from the database-snapshotted order total and submitted from the
 * server, so the JazzCash merchant password never reaches the browser. The
 * response is the gateway's redirect or its own auto-submit page.
 */

function messagePage(title: string, message: string, status: number): NextResponse {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.5rem;color:#1f2937"><h1 style="font-size:1.25rem">${title}</h1><p style="line-height:1.6">${message}</p><p><a href="/checkout" style="color:#2f5d50">Return to checkout</a></p></body></html>`;

  return new NextResponse(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/**
 * The gateway's own page is served from our origin, so sandbox it: it may run
 * its own scripts and forms, but it cannot read our cookies or storage.
 */
function gatewayPage(html: string, action: string): NextResponse {
  let document = html;
  const origin = new URL(action).origin;
  const base = `<meta charset="utf-8"><base href="${origin}/">`;

  if (/<head[^>]*>/i.test(document)) {
    document = document.replace(/<head[^>]*>/i, (match) => `${match}${base}`);
  } else {
    document = `<!doctype html><html><head>${base}</head><body>${document}</body></html>`;
  }

  return new NextResponse(document, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy":
        "sandbox allow-forms allow-scripts allow-popups allow-modals allow-top-navigation",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: rawProvider } = await params;
  const provider = parsePaymentMethod(rawProvider);

  if (!provider) {
    return messagePage("Payment unavailable", "This payment method is not supported.", 404);
  }

  let token: FormDataEntryValue | null;
  try {
    const form = await request.formData();
    token = form.get("token");
  } catch {
    return messagePage("Payment unavailable", "The payment request was malformed.", 400);
  }

  if (typeof token !== "string" || !paymentAccessTokenSchema.safeParse(token).success) {
    return messagePage("Payment unavailable", "This payment link is invalid.", 400);
  }

  const result = await loadPaymentResult(token);

  if (!result || result.paymentMethod !== provider) {
    return messagePage("Payment unavailable", "This payment link is invalid or no longer available.", 400);
  }

  if (!isPaymentPending(result.paymentStatus)) {
    return NextResponse.redirect(
      new URL(`/checkout/payment-result?token=${encodeURIComponent(token)}`, request.url),
      303,
    );
  }

  const providers = await loadCheckoutProviders();
  const option = providers.find((candidate) => candidate.method === provider);

  if (!option?.available) {
    return messagePage(
      "Payment unavailable",
      `${option?.label ?? "This payment method"} is not available right now. No payment was taken. Please return to checkout and choose cash on delivery.`,
      503,
    );
  }

  let form;

  try {
    form = buildPaymentForm(provider, {
      orderNumber: result.orderNumber,
      amountPaisa: BigInt(result.totalPaisa),
    });
  } catch (error) {
    console.error(
      `${provider} form build failed`,
      error instanceof Error ? error.message : "Unknown error",
    );
    return messagePage(
      "Payment unavailable",
      "We could not start the secure payment. No payment was taken. Please return to checkout and try again.",
      502,
    );
  }

  if (!isTrustedPaymentAction(provider, form.action)) {
    console.error(`${provider} form action failed the trusted-host check`);
    return messagePage(
      "Payment unavailable",
      "We could not start the secure payment. No payment was taken. Please return to checkout and try again.",
      502,
    );
  }

  try {
    const submitted = await submitPaymentForm(form);

    if (submitted.kind === "redirect" && submitted.location) {
      return NextResponse.redirect(submitted.location, 303);
    }

    if (submitted.kind === "html" && submitted.html) {
      return gatewayPage(submitted.html, form.action);
    }

    return messagePage(
      "Payment unavailable",
      "The payment provider did not return a usable response. No payment was taken. Please return to checkout and try again.",
      502,
    );
  } catch (error) {
    console.error(
      `${provider} gateway submit failed`,
      error instanceof Error ? error.message : "Unknown error",
    );
    return messagePage(
      "Payment unavailable",
      "We could not reach the payment provider. No payment was taken. Please return to checkout and try again.",
      502,
    );
  }
}
