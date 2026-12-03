import { z } from "zod";

import { onlinePaymentMethodSchema, type OnlinePaymentMethod } from "@/lib/payments/state";
import { createClient } from "@/lib/supabase/server";

/**
 * Level 10 — admin payment ledger and provider-switch contract.
 *
 * The RPCs are the authority: `list_payment_transactions` returns real
 * `payment_events` rows joined to their orders and enforces staff permission
 * inside the database, and `set_payment_provider_settings` re-checks
 * `settings.manage` before writing. This module only validates the JSON
 * envelope and builds filter links, so a malformed response becomes a friendly
 * error instead of invented rows.
 */

const decimalPaisaSchema = z.string().regex(/^[0-9]+$/, "Expected a non-negative integer amount.");

export const PAYMENT_TRANSACTION_OUTCOMES = [
  "paid",
  "paid_after_cancel",
  "failed",
  "rejected_amount",
  "unknown_order",
  "ignored",
] as const;

export type PaymentTransactionOutcome = (typeof PAYMENT_TRANSACTION_OUTCOMES)[number];

export const TRANSACTION_PAGE_SIZE = 20;

const paymentTransactionSchema = z.object({
  id: z.string().uuid(),
  orderId: z.string().uuid().nullable(),
  orderNumber: z.string().nullable(),
  provider: onlinePaymentMethodSchema,
  eventType: z.string(),
  outcome: z.enum(PAYMENT_TRANSACTION_OUTCOMES),
  amountPaisa: decimalPaisaSchema.nullable(),
  currency: z.string().nullable(),
  providerReference: z.string().nullable(),
  state: z.string().nullable(),
  receivedAt: z.string(),
  orderStatus: z.string().nullable(),
  paymentStatus: z.string().nullable(),
  customerName: z.string().nullable(),
  phone: z.string().nullable(),
  city: z.string().nullable(),
});

export type PaymentTransaction = z.infer<typeof paymentTransactionSchema>;

const nonNegativeCount = z.coerce.number().int().nonnegative();

export const paymentTransactionListSchema = z.object({
  transactions: z.array(paymentTransactionSchema),
  total: nonNegativeCount,
  page: z.coerce.number().int().positive(),
  pageSize: z.coerce.number().int().positive(),
  stats: z.object({
    transactions: nonNegativeCount,
    paid: nonNegativeCount,
    failed: nonNegativeCount,
    rejected: nonNegativeCount,
    confirmedPaisa: decimalPaisaSchema,
  }),
});

export type PaymentTransactionList = z.infer<typeof paymentTransactionListSchema>;

export interface PaymentTransactionFilters {
  page: number;
  provider: OnlinePaymentMethod | null;
  outcome: PaymentTransactionOutcome | null;
  search: string | null;
}

function parsePage(value: unknown): number {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 10000) : 1;
}

function parseToken(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 100);
  return trimmed || null;
}

function parseProvider(value: unknown): OnlinePaymentMethod | null {
  const parsed = onlinePaymentMethodSchema.safeParse(parseToken(value));
  return parsed.success ? parsed.data : null;
}

function parseOutcome(value: unknown): PaymentTransactionOutcome | null {
  const parsed = z.enum(PAYMENT_TRANSACTION_OUTCOMES).safeParse(parseToken(value));
  return parsed.success ? parsed.data : null;
}

/** Normalizes untrusted search params into safe RPC arguments. */
export function parseTransactionFilters(
  params: Record<string, unknown>,
): PaymentTransactionFilters {
  return {
    page: parsePage(params.page),
    provider: parseProvider(params.provider),
    outcome: parseOutcome(params.outcome),
    search: parseToken(params.q),
  };
}

/**
 * Builds a transactions link. `patch` overrides individual filters; passing
 * `page: 1` drops the page parameter so filter changes restart at page one.
 */
export function transactionsHref(
  filters: PaymentTransactionFilters,
  patch: Partial<PaymentTransactionFilters> = {},
): string {
  const next: PaymentTransactionFilters = { ...filters, ...patch };
  const params = new URLSearchParams();

  if (next.provider) params.set("provider", next.provider);
  if (next.outcome) params.set("outcome", next.outcome);
  if (next.search) params.set("q", next.search);
  if (next.page > 1) params.set("page", String(next.page));

  const query = params.toString();
  return query ? `/admin/payments?${query}` : "/admin/payments";
}

/**
 * Loads one page of the verified callback ledger through
 * `public.list_payment_transactions`.
 *
 * The RPC enforces `orders.view` or `settings.view` inside the database.
 * Any error or malformed payload is logged server-side and rethrown so the
 * page can show a real error state instead of partial data.
 */
export async function loadPaymentTransactions(
  filters: PaymentTransactionFilters,
): Promise<PaymentTransactionList> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_payment_transactions", {
    p_page: filters.page,
    p_page_size: TRANSACTION_PAGE_SIZE,
    ...(filters.provider ? { p_provider: filters.provider } : {}),
    ...(filters.outcome ? { p_outcome: filters.outcome } : {}),
    ...(filters.search ? { p_search: filters.search } : {}),
  });

  if (error) {
    console.error("list_payment_transactions failed", error.code, error.message);
    throw new Error(databaseUnavailable(error.code));
  }

  const parsed = paymentTransactionListSchema.safeParse(data);
  if (!parsed.success) {
    console.error("list_payment_transactions returned an unexpected payload", parsed.error.issues);
    throw new Error("The payment ledger returned an unexpected response.");
  }

  return parsed.data;
}

/** Honest error copy for a database that has not received the migration yet. */
export function databaseUnavailable(code: string | undefined): string {
  if (code === "PGRST202" || code === "42883" || code === "PGRST302") {
    return "The payment database functions are not available yet. Apply the latest migration, then reload.";
  }
  return "The payment ledger could not be loaded right now. Please try again.";
}

/* -------------------------------------------------------------------------- */
/* Provider settings                                                          */
/* -------------------------------------------------------------------------- */

export const providerSettingsFormSchema = z.object({
  provider: onlinePaymentMethodSchema,
  enabled: z.boolean(),
  sandbox: z.boolean(),
});

export type ProviderSettingsFormValues = z.infer<typeof providerSettingsFormSchema>;

/** Reads the settings form: a checkbox for "on", radios for the environment. */
export function readProviderSettingsForm(formData: FormData): {
  raw: { provider: string; enabled: boolean; environment: string };
  values: ProviderSettingsFormValues | null;
} {
  const raw = {
    provider: typeof formData.get("provider") === "string" ? String(formData.get("provider")) : "",
    enabled: formData.has("enabled"),
    environment:
      typeof formData.get("environment") === "string" ? String(formData.get("environment")) : "",
  };

  const parsed = providerSettingsFormSchema.safeParse({
    provider: raw.provider,
    enabled: raw.enabled,
    sandbox: raw.environment === "sandbox",
  });

  // A missing or unknown environment radio must not silently mean production.
  if (raw.environment !== "sandbox" && raw.environment !== "production") {
    return { raw, values: null };
  }

  return { raw, values: parsed.success ? parsed.data : null };
}

/** Human labels for the six ledger outcomes. Never invented: DB enum only. */
export const PAYMENT_OUTCOME_LABELS: Record<PaymentTransactionOutcome, string> = {
  paid: "Paid",
  paid_after_cancel: "Paid after cancel",
  failed: "Gateway failed",
  rejected_amount: "Amount mismatch",
  unknown_order: "Unknown order",
  ignored: "Ignored",
};

export const PAYMENT_OUTCOME_TONES: Record<PaymentTransactionOutcome, string> = {
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  paid_after_cancel: "bg-amber-50 text-amber-700 ring-amber-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
  rejected_amount: "bg-red-50 text-red-700 ring-red-200",
  unknown_order: "bg-violet-50 text-violet-700 ring-violet-200",
  ignored: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
