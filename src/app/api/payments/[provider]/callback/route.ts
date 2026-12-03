import { NextResponse } from "next/server";

import { parsePaymentMethod, verifyPaymentCallback } from "@/lib/payments/gateway";
import { paymentAccessTokenSchema } from "@/lib/payments/state";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuidSchema } from "@/lib/validators";

const MAX_CALLBACK_BYTES = 32 * 1024;

/**
 * Easypaisa / JazzCash return endpoint.
 *
 * The provider's secure hash is verified before any database work. Only then
 * does the service-role RPC apply the event, which is idempotent by event token
 * and re-checks the amount against the database snapshot. Raw callback data is
 * never stored.
 */

function messagePage(title: string, message: string, status: number): NextResponse {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.5rem;color:#1f2937"><h1 style="font-size:1.25rem">${title}</h1><p style="line-height:1.6">${message}</p><p><a href="/products" style="color:#2f5d50">Continue shopping</a></p></body></html>`;

  return new NextResponse(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

async function readCallbackParams(request: Request): Promise<Record<string, string> | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_CALLBACK_BYTES) return null;

  const params: Record<string, string> = {};

  for (const [key, value] of new URL(request.url).searchParams) {
    params[key] = value;
  }

  if (request.method === "POST") {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      // Read the body ourselves so a chunked request (no content-length) is
      // still bounded before anything is parsed into memory.
      const body = await request.text();
      if (body.length > MAX_CALLBACK_BYTES) return null;

      for (const [key, value] of new URLSearchParams(body)) {
        params[key] = value;
      }
    } else if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();

      for (const [key, value] of form.entries()) {
        if (typeof value === "string") params[key] = value;
      }
    }
  }

  return params;
}

async function handleCallback(
  request: Request,
  rawProvider: string,
): Promise<NextResponse> {
  const provider = parsePaymentMethod(rawProvider);

  if (!provider) {
    return messagePage("Payment unavailable", "This payment method is not supported.", 404);
  }

  const params = await readCallbackParams(request);

  if (!params) {
    return messagePage("Payment unavailable", "The payment confirmation was too large.", 413);
  }

  let callback;

  try {
    callback = verifyPaymentCallback(provider, params);
  } catch (error) {
    console.error(
      `${provider} callback verification is unavailable`,
      error instanceof Error ? error.message : "Unknown configuration error",
    );
    // Missing merchant credentials: the gateway is not configured on this
    // server. 503 (not 500) so monitoring does not page on an expected state,
    // matching the signed-form route's "not configured" response.
    return messagePage(
      "Payment confirmation unavailable",
      "We could not verify this payment confirmation. Please contact our team with your order ID.",
      503,
    );
  }

  if (!callback) {
    return messagePage(
      "Payment confirmation rejected",
      "This payment confirmation could not be verified. No order was changed. Please contact our team with your order ID.",
      400,
    );
  }

  const amount = callback.amountPaisa;

  if (amount !== null && amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    return messagePage(
      "Payment confirmation rejected",
      "This payment confirmation could not be verified. No order was changed.",
      400,
    );
  }

  let result: { outcome?: string; orderId?: string | null } | null = null;

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc("record_payment_event", {
      p_provider: provider,
      p_event_token: callback.eventToken,
      p_event_type: callback.outcome === "paid" ? "payment.succeeded" : "payment.failed",
      p_order_number: callback.orderNumber,
      p_provider_reference: callback.providerReference ?? undefined,
      p_amount_paisa: amount === null ? undefined : Number(amount),
      p_currency: "PKR",
      p_state: callback.state || undefined,
    });

    if (error) {
      console.error("record_payment_event failed", error.code, error.message);
      return messagePage(
        "Payment confirmation delayed",
        "We could not record this payment confirmation yet. The provider will retry automatically.",
        500,
      );
    }

    result = (data as { outcome?: string; orderId?: string | null } | null) ?? null;
  } catch (error) {
    console.error(
      `${provider} callback processing failed`,
      error instanceof Error ? error.message : "Unknown error",
    );
    return messagePage(
      "Payment confirmation delayed",
      "We could not record this payment confirmation yet. The provider will retry automatically.",
      500,
    );
  }

  const orderId = result?.orderId ? uuidSchema.safeParse(result.orderId) : null;

  if (!orderId?.success) {
    // A verified payment for an unknown order is recorded in the ledger for
    // staff investigation, but there is no guest result page to show.
    return messagePage(
      "Payment received",
      "We received a verified payment confirmation but could not match it to an order. Our team has been notified. Please contact us with your order ID.",
      200,
    );
  }

  try {
    const supabase = createAdminClient();
    const { data: order, error } = await supabase
      .from("orders")
      .select("payment_result_token")
      .eq("id", orderId.data)
      .maybeSingle();

    if (error) {
      console.error("payment callback result token read failed", error.code, error.message);
      return messagePage(
        "Payment received",
        "We received your payment confirmation. Please open the payment status link from your checkout confirmation.",
        200,
      );
    }

    const token = order?.payment_result_token;

    if (token && paymentAccessTokenSchema.safeParse(token).success) {
      return NextResponse.redirect(
        new URL(`/checkout/payment-result?token=${encodeURIComponent(token)}`, request.url),
        303,
      );
    }
  } catch (error) {
    console.error(
      `${provider} callback result token read threw`,
      error instanceof Error ? error.message : "Unknown error",
    );
  }

  return messagePage(
    "Payment received",
    "We received your payment confirmation. Our team will verify it and contact you if needed.",
    200,
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  return handleCallback(request, provider);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  return handleCallback(request, provider);
}
