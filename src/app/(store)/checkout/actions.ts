"use server";

import { revalidatePath } from "next/cache";

import {
  checkoutInputSchema,
  describeCheckoutError,
  GUEST_ORDER_CONFIRMATION_MESSAGE,
  ONLINE_PAYMENT_REDIRECT_MESSAGE,
  placeOrderResultSchema,
  type CheckoutActionState,
  type PlaceOrderResult,
} from "@/lib/checkout";
import { formString, toFieldErrors } from "@/lib/form-state";
import { buildPaymentForm, isTrustedPaymentAction } from "@/lib/payments/gateway";
import { loadCheckoutProviders } from "@/lib/payments/provider-data";
import { isOnlinePaymentMethod } from "@/lib/payments/state";
import { createClient } from "@/lib/supabase/server";

function resultPageUrl(token: string): string {
  return `/checkout/payment-result?token=${encodeURIComponent(token)}`;
}

function paymentPageUrl(method: string, token: string): string {
  return `/checkout/pay/${encodeURIComponent(method)}?token=${encodeURIComponent(token)}`;
}

function checkoutError(
  message: string,
  values: Record<string, string>,
  options?: { resetKey?: boolean; fieldErrors?: Record<string, string[]> },
): CheckoutActionState {
  return {
    status: "error",
    message,
    fieldErrors: options?.fieldErrors ?? {},
    values,
    order: null,
    redirectUrl: null,
    resetKey: options?.resetKey ?? false,
  };
}

function checkoutSuccess(
  order: PlaceOrderResult,
  message: string,
  redirectUrl: string | null,
): CheckoutActionState {
  return {
    status: "success",
    message,
    fieldErrors: {},
    values: {},
    order,
    redirectUrl,
    resetKey: false,
  };
}

/**
 * Places a COD, Easypaisa or JazzCash order without a customer account.
 *
 * COD goes straight through `public.place_order`. An online method first
 * creates the order (and reserves stock) through `public.place_online_order`,
 * then sends the browser to our own signed-form route. Merchant secrets stay on
 * the server; the browser only ever posts a form we generated.
 *
 * Amounts always come from the validated database result; a client-submitted
 * price is ignored.
 */
export async function placeOrderAction(
  _previousState: CheckoutActionState,
  formData: FormData,
): Promise<CheckoutActionState> {
  const values = {
    customerName: formString(formData, "customerName"),
    phone: formString(formData, "phone"),
    email: formString(formData, "email"),
    city: formString(formData, "city"),
    address: formString(formData, "address"),
    requirements: formString(formData, "requirements"),
    notes: formString(formData, "notes"),
    paymentMethod: formString(formData, "paymentMethod") || "cod",
  };

  // Honeypot: hidden field bots tend to fill. A filled value means this is not
  // a real guest submission, so drop it before validation or the database call.
  if (formString(formData, "company").trim() !== "") {
    return checkoutError(
      "Your order could not be placed right now. Please try again.",
      values,
    );
  }

  let items: unknown;
  try {
    items = JSON.parse(formString(formData, "items"));
  } catch {
    items = null;
  }

  const parsed = checkoutInputSchema.safeParse({
    idempotencyKey: formString(formData, "idempotencyKey"),
    items,
    ...values,
  });

  if (!parsed.success) {
    return checkoutError("Please check the highlighted fields.", values, {
      fieldErrors: toFieldErrors(parsed.error),
    });
  }

  const supabase = await createClient();

  if (isOnlinePaymentMethod(parsed.data.paymentMethod)) {
    const method = parsed.data.paymentMethod;
    const provider = (await loadCheckoutProviders()).find(
      (candidate) => candidate.method === method,
    );

    if (!provider?.available) {
      return checkoutError(
        `${provider?.label ?? "Online payment"} is not available right now. Please choose cash on delivery.`,
        values,
      );
    }

    const { data, error } = await supabase.rpc("place_online_order", {
      p_method: method,
      p_idempotency_key: parsed.data.idempotencyKey,
      p_items: parsed.data.items,
      p_customer_name: parsed.data.customerName,
      p_phone: parsed.data.phone,
      p_address: parsed.data.address,
      p_city: parsed.data.city,
      p_email: parsed.data.email || undefined,
      p_requirements: parsed.data.requirements || undefined,
      p_notes: parsed.data.notes || undefined,
    });

    if (error) {
      console.error("place_online_order failed", error.code, error.message);
      return checkoutError(describeCheckoutError(error.code), values, {
        resetKey: error.code === "P0003" || error.code === "P0006",
      });
    }

    const parsedResult = placeOrderResultSchema.safeParse(data);
    if (!parsedResult.success) {
      console.error("place_online_order returned an unexpected payload");
      return checkoutError(
        "Your order could not be recorded right now. Please try again.",
        values,
        { resetKey: true },
      );
    }

    const order = parsedResult.data;
    const token = order.paymentAccessToken;

    if (order.paymentMethod !== method || !token || order.paymentAmountPaisa === null) {
      console.error("place_online_order returned an inconsistent payment state");
      return checkoutError(
        "Your order could not be recorded right now. Please try again.",
        values,
        { resetKey: true },
      );
    }

    // A verified callback can win the race before the browser leaves this action.
    if (order.paymentStatus === "paid") {
      revalidatePath("/products");
      revalidatePath("/admin/inventory");
      revalidatePath("/admin/orders");
      revalidatePath("/admin/payments");
      return checkoutSuccess(order, ONLINE_PAYMENT_REDIRECT_MESSAGE, resultPageUrl(token));
    }

    if (order.paymentStatus !== "awaiting_payment") {
      return checkoutError(
        "This payment can no longer be completed. Please start a new checkout.",
        values,
        { resetKey: true },
      );
    }

    try {
      // Build once here so a missing credential or bad endpoint fails before the
      // guest is sent to the payment page. The page rebuilds the form with a
      // fresh timestamp at POST time.
      const form = buildPaymentForm(method, {
        orderNumber: order.orderNumber,
        amountPaisa: BigInt(order.paymentAmountPaisa),
      });

      if (!isTrustedPaymentAction(method, form.action)) {
        throw new Error("Refusing to post to an untrusted gateway host.");
      }

      revalidatePath("/products");
      revalidatePath("/admin/inventory");
      revalidatePath("/admin/orders");
      revalidatePath("/admin/payments");

      return checkoutSuccess(
        order,
        ONLINE_PAYMENT_REDIRECT_MESSAGE,
        paymentPageUrl(method, token),
      );
    } catch (setupError) {
      console.error(
        `${method} checkout setup failed`,
        setupError instanceof Error ? setupError.message : "Unknown error",
      );

      // If a callback marked the order paid while setup was failing, show the
      // result page instead of cancelling a captured payment.
      const { data: statusData } = await supabase.rpc("get_payment_result", {
        p_access_token: token,
      });
      const latestStatus = (statusData as { paymentStatus?: unknown } | null)?.paymentStatus;

      if (latestStatus === "paid") {
        revalidatePath("/products");
        revalidatePath("/admin/inventory");
        revalidatePath("/admin/orders");
        revalidatePath("/admin/payments");
        return checkoutSuccess(order, ONLINE_PAYMENT_REDIRECT_MESSAGE, resultPageUrl(token));
      }

      const { error: abandonError } = await supabase.rpc("abandon_online_order", {
        p_order_id: order.id,
        p_access_token: token,
      });

      if (abandonError) {
        console.error("abandon_online_order failed", abandonError.code, abandonError.message);
      }

      revalidatePath("/products");
      revalidatePath("/admin/inventory");
      revalidatePath("/admin/orders");
      revalidatePath("/admin/payments");

      return checkoutError(
        "We could not start the secure online payment. No payment was taken. Please try again or choose cash on delivery.",
        values,
        { resetKey: true },
      );
    }
  }

  const { data, error } = await supabase.rpc("place_order", {
    p_idempotency_key: parsed.data.idempotencyKey,
    p_items: parsed.data.items,
    p_customer_name: parsed.data.customerName,
    p_phone: parsed.data.phone,
    p_address: parsed.data.address,
    p_city: parsed.data.city,
    p_email: parsed.data.email || undefined,
    p_requirements: parsed.data.requirements || undefined,
    p_notes: parsed.data.notes || undefined,
  });

  if (error) {
    // Technical detail stays on the server; the client sees a safe message.
    console.error("place_order failed", error.code, error.message);
    return checkoutError(describeCheckoutError(error.code), values, {
      resetKey: error.code === "P0003",
    });
  }

  const result = placeOrderResultSchema.safeParse(data);
  if (!result.success) {
    console.error("place_order returned an unexpected payload");
    return checkoutError(
      "Your order could not be recorded right now. Please try again.",
      values,
    );
  }

  const order = result.data;

  // The same idempotency key can belong to an online order (for example after a
  // lost response). Send the guest back to its display-only result page.
  if (isOnlinePaymentMethod(order.paymentMethod) && order.paymentAccessToken) {
    return checkoutSuccess(
      order,
      ONLINE_PAYMENT_REDIRECT_MESSAGE,
      resultPageUrl(order.paymentAccessToken),
    );
  }

  if (order.paymentMethod !== "cod") {
    return checkoutError(
      "This checkout was already submitted with different details. Please refresh and try again.",
      values,
      { resetKey: true },
    );
  }

  // Stock changed, so catalogue availability and the admin screens are stale.
  revalidatePath("/products");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/payments");

  return checkoutSuccess(order, GUEST_ORDER_CONFIRMATION_MESSAGE, null);
}
