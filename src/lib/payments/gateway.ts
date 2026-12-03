import { buildEasypaisaForm, isTrustedEasypaisaAction, verifyEasypaisaCallback } from "@/lib/payments/easypaisa";
import { buildJazzCashForm, isTrustedJazzCashAction, verifyJazzCashCallback } from "@/lib/payments/jazzcash";
import type { OnlinePaymentMethod } from "@/lib/payments/state";

/**
 * Provider-neutral gateway facade used by the checkout page, the signed form
 * route and the callback routes. Keeping one entry point means the route layer
 * never branches on provider-specific field names.
 */

export interface PaymentForm {
  action: string;
  fields: Record<string, string>;
}

export interface VerifiedPaymentCallback {
  outcome: "paid" | "failed";
  orderNumber: string;
  amountPaisa: bigint | null;
  providerReference: string | null;
  eventToken: string;
  state: string;
}

export function buildPaymentForm(
  method: OnlinePaymentMethod,
  params: { orderNumber: string; amountPaisa: bigint },
): PaymentForm {
  switch (method) {
    case "easypaisa":
      return buildEasypaisaForm(params);
    case "jazzcash":
      return buildJazzCashForm(params);
  }
}

export function verifyPaymentCallback(
  method: OnlinePaymentMethod,
  params: Record<string, string | undefined>,
): VerifiedPaymentCallback | null {
  switch (method) {
    case "easypaisa":
      return verifyEasypaisaCallback(params);
    case "jazzcash":
      return verifyJazzCashCallback(params);
  }
}

export function isTrustedPaymentAction(method: OnlinePaymentMethod, action: string): boolean {
  switch (method) {
    case "easypaisa":
      return isTrustedEasypaisaAction(action);
    case "jazzcash":
      return isTrustedJazzCashAction(action);
  }
}

/** Parses an untrusted route parameter into a supported provider. */
export function parsePaymentMethod(value: string | undefined): OnlinePaymentMethod | null {
  return value === "easypaisa" || value === "jazzcash" ? value : null;
}

export function paymentCallbackPath(method: OnlinePaymentMethod): string {
  return `/api/payments/${method}/callback`;
}

export interface GatewaySubmitResult {
  kind: "redirect" | "html";
  /** Absolute HTTPS location for `redirect`. */
  location?: string;
  /** Raw gateway HTML for `html`. */
  html?: string;
}

/**
 * Server-side submit of the signed gateway form.
 *
 * Merchant credentials (notably the JazzCash API password) must never be
 * written into a page served to the browser, so the form is posted from the
 * server. The caller returns the gateway's redirect or HTML response to the
 * visitor. The exact response shape must be confirmed against each provider's
 * sandbox before production is enabled.
 */
export async function submitPaymentForm(form: PaymentForm): Promise<GatewaySubmitResult> {
  const response = await fetch(form.action, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      accept: "text/html,application/xhtml+xml",
    },
    body: new URLSearchParams(form.fields).toString(),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) throw new Error("Gateway returned a redirect without a location.");

    const target = new URL(location, form.action);
    if (target.protocol !== "https:") {
      throw new Error("Gateway returned an insecure redirect.");
    }

    return { kind: "redirect", location: target.toString() };
  }

  if (!response.ok) {
    throw new Error(`Gateway responded with HTTP ${response.status}.`);
  }

  return { kind: "html", html: await response.text() };
}
