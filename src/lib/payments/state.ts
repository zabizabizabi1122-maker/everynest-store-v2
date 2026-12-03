import { z } from "zod";

/**
 * Payment presentation and validation contracts shared by the checkout form,
 * the display-only result page and the admin order/payment screens.
 *
 * No wallet number, card number or merchant secret is ever part of these types.
 * Only the method/status, the database-snapshotted amount and verified gateway
 * references are represented.
 */

export const PAYMENT_METHODS = ["cod", "easypaisa", "jazzcash"] as const;
export const ONLINE_PAYMENT_METHODS = ["easypaisa", "jazzcash"] as const;
export const PAYMENT_STATUSES = [
  "not_required",
  "awaiting_payment",
  "paid",
  "expired",
  "failed",
  "refunded",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type OnlinePaymentMethod = (typeof ONLINE_PAYMENT_METHODS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export const onlinePaymentMethodSchema = z.enum(ONLINE_PAYMENT_METHODS);
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);

export const PAYMENT_ACCESS_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export const paymentAccessTokenSchema = z.string().regex(PAYMENT_ACCESS_TOKEN_PATTERN);

export const paymentGatewayReferenceSchema = z
  .string()
  .regex(/^(easypaisa|jazzcash):[A-Za-z0-9._~:-]{1,180}$/);

const decimalPaisaSchema = z.string().regex(/^[0-9]+$/, "Expected a non-negative integer amount.");

export const paymentResultSchema = z
  .object({
    orderNumber: z.string().regex(/^ZS-[0-9]{6}-[0-9]+$/, "Unexpected order number."),
    paymentMethod: onlinePaymentMethodSchema,
    paymentStatus: paymentStatusSchema,
    totalPaisa: decimalPaisaSchema,
    paymentCurrency: z.literal("PKR").nullable(),
    paymentExpiresAt: z.string().min(1).nullable(),
    paidAt: z.string().min(1).nullable(),
    createdAt: z.string().min(1),
  })
  .strict();

export type PaymentResult = z.infer<typeof paymentResultSchema>;

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: "Cash on Delivery",
  easypaisa: "Easypaisa",
  jazzcash: "JazzCash",
};

const METHOD_SHORT_LABELS: Record<PaymentMethod, string> = {
  cod: "COD",
  easypaisa: "Easypaisa",
  jazzcash: "JazzCash",
};

const STATUS_LABELS: Record<PaymentStatus, string> = {
  not_required: "Not required",
  awaiting_payment: "Awaiting payment",
  paid: "Paid",
  expired: "Expired",
  failed: "Failed",
  refunded: "Refunded",
};

export function isOnlinePaymentMethod(value: unknown): value is OnlinePaymentMethod {
  return (
    typeof value === "string" &&
    (ONLINE_PAYMENT_METHODS as readonly string[]).includes(value)
  );
}

export function paymentMethodLabel(method: PaymentMethod): string {
  return METHOD_LABELS[method] ?? method;
}

export function paymentMethodShortLabel(method: PaymentMethod): string {
  return METHOD_SHORT_LABELS[method] ?? method;
}

export function paymentStatusLabel(status: PaymentStatus): string {
  return STATUS_LABELS[status] ?? status;
}

export function paymentStatusTone(status: PaymentStatus): string {
  switch (status) {
    case "not_required":
      return "bg-neutral-100 text-neutral-600";
    case "awaiting_payment":
      return "bg-amber-50 text-amber-700";
    case "paid":
      return "bg-emerald-50 text-emerald-700";
    case "expired":
      return "bg-neutral-100 text-neutral-600";
    case "failed":
      return "bg-rose-50 text-rose-700";
    case "refunded":
      return "bg-sky-50 text-sky-700";
  }
}

/** The result page keeps polling only while a verified callback can change state. */
export function isPaymentPending(status: PaymentStatus): boolean {
  return status === "awaiting_payment";
}

const PAYMENT_RESULT_PATH = "/checkout/payment-result";
const PAYMENT_PAGE_PREFIX = "/checkout/pay/";

/**
 * Client-side allow-list for the redirect returned by the checkout action.
 *
 * The gateway form lives on our own origin, so the browser never follows a
 * server-supplied external URL. This check means a malformed action response
 * cannot become an open redirect either.
 */
export function isSafeCheckoutNavigation(value: string): boolean {
  try {
    const url = new URL(value, "https://everynest.invalid");

    if (url.origin !== "https://everynest.invalid") return false;

    if (url.pathname === PAYMENT_RESULT_PATH) {
      return paymentAccessTokenSchema.safeParse(url.searchParams.get("token") ?? "").success;
    }

    if (url.pathname.startsWith(PAYMENT_PAGE_PREFIX)) {
      const provider = url.pathname.slice(PAYMENT_PAGE_PREFIX.length);
      return (
        isOnlinePaymentMethod(provider) &&
        paymentAccessTokenSchema.safeParse(url.searchParams.get("token") ?? "").success
      );
    }

    return false;
  } catch {
    return false;
  }
}
