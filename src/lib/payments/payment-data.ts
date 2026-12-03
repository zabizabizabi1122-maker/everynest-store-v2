import { cache } from "react";

import {
  paymentAccessTokenSchema,
  paymentResultSchema,
  type PaymentResult,
} from "@/lib/payments/state";
import { createClient } from "@/lib/supabase/server";

/**
 * Reads the display-only payment status for one guest token.
 *
 * The RPC returns no customer PII and never mutates an order. Invalid tokens
 * are rejected before the database call, and malformed responses are treated
 * as unavailable rather than rendered.
 */
export const loadPaymentResult = cache(
  async (token: string): Promise<PaymentResult | null> => {
    if (!paymentAccessTokenSchema.safeParse(token).success) return null;

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_payment_result", {
      p_access_token: token,
    });

    if (error) {
      console.error("get_payment_result failed", error.code, error.message);
      return null;
    }

    if (!data) return null;

    const parsed = paymentResultSchema.safeParse(data);
    if (!parsed.success) {
      console.error("get_payment_result returned an unexpected payload", parsed.error.issues);
      return null;
    }

    return parsed.data;
  },
);
