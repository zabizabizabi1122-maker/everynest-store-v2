import { cache } from "react";

import {
  getProviderReadiness,
  ONLINE_PROVIDERS,
  readEnv,
  type ProviderReadiness,
} from "@/lib/payments/config";
import {
  isOnlinePaymentMethod,
  type OnlinePaymentMethod,
} from "@/lib/payments/state";
import { createClient } from "@/lib/supabase/server";

/**
 * Provider state for the checkout page and the admin settings screen.
 *
 * The database decides whether an admin has switched a provider on. The server
 * environment decides whether its merchant credentials exist. A method is only
 * offered when both are true, so a half-configured gateway can never reach a
 * customer.
 */

export interface CheckoutProvider {
  method: OnlinePaymentMethod;
  label: string;
  description: string;
  /** Switched on by an admin. */
  enabled: boolean;
  /** Every required environment variable is present. */
  configured: boolean;
  /** Enabled and configured; safe to render as a usable option. */
  available: boolean;
  environment: "sandbox" | "production";
}

export interface AdminProviderSettings extends CheckoutProvider {
  readiness: ProviderReadiness;
  /**
   * The admin's saved environment switch from `payment_provider_settings`.
   * The gateway host itself is chosen by the server environment variable; the
   * settings action refuses to save a switch that disagrees with it.
   */
  sandboxMode: boolean;
  updatedAt: string | null;
  updatedByEmail: string | null;
}

interface ProviderRow {
  provider: string;
  enabled: boolean;
  sandbox: boolean;
  updated_at: string;
}

function fallbackProviders(): CheckoutProvider[] {
  return ONLINE_PROVIDERS.map((method) => {
    const readiness = getProviderReadiness(method);
    return {
      method,
      label: method === "easypaisa" ? "Easypaisa" : "JazzCash",
      description:
        method === "easypaisa"
          ? "Pay with your Easypaisa mobile account."
          : "Pay with your JazzCash mobile account.",
      enabled: false,
      configured: readiness.configured,
      available: false,
      environment: readiness.environment,
    };
  });
}

async function readEnabledProviderNames(): Promise<string[] | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_enabled_payment_providers");

    if (error) {
      console.error("get_enabled_payment_providers failed", error.code, error.message);
      return null;
    }

    return Array.isArray(data)
      ? data.filter((value): value is string => typeof value === "string")
      : [];
  } catch (error) {
    console.error(
      "get_enabled_payment_providers threw",
      error instanceof Error ? error.message : "Unknown error",
    );
    return null;
  }
}

export const loadCheckoutProviders = cache(async (): Promise<CheckoutProvider[]> => {
  const enabledNames = await readEnabledProviderNames();

  if (enabledNames === null) {
    // Never block COD because an online provider lookup failed.
    return fallbackProviders();
  }

  const enabled = new Set(enabledNames.filter(isOnlinePaymentMethod));

  return ONLINE_PROVIDERS.map((method) => {
    const readiness = getProviderReadiness(method);
    const isEnabled = enabled.has(method);

    return {
      method,
      label: method === "easypaisa" ? "Easypaisa" : "JazzCash",
      description:
        method === "easypaisa"
          ? "Pay with your Easypaisa mobile account."
          : "Pay with your JazzCash mobile account.",
      enabled: isEnabled,
      configured: readiness.configured,
      available: isEnabled && readiness.configured,
      environment: readiness.environment,
    };
  });
});

export async function loadAdminProviderSettings(): Promise<AdminProviderSettings[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment_provider_settings")
    .select("provider, enabled, sandbox, updated_at");

  if (error) {
    console.error("payment_provider_settings read failed", error.code, error.message);
    throw new Error("Could not load payment provider settings.");
  }

  const rows = (data ?? []) as ProviderRow[];

  return ONLINE_PROVIDERS.map((method) => {
    const readiness = getProviderReadiness(method);
    const row = rows.find((candidate) => candidate.provider === method);
    const enabled = row?.enabled ?? false;

    return {
      method,
      label: method === "easypaisa" ? "Easypaisa" : "JazzCash",
      description:
        method === "easypaisa"
          ? "Pay with your Easypaisa mobile account."
          : "Pay with your JazzCash mobile account.",
      enabled,
      configured: readiness.configured,
      available: enabled && readiness.configured,
      environment: readiness.environment,
      readiness,
      sandboxMode: row?.sandbox ?? true,
      updatedAt: row?.updated_at ?? null,
      updatedByEmail: null,
    };
  });
}

/** True when at least one online provider is ready for the checkout UI. */
export async function hasUsableOnlineProvider(): Promise<boolean> {
  if (!readEnv("APP_URL") && process.env.NODE_ENV === "production") {
    // The callback URL would be wrong in production without APP_URL, so do not
    // offer an online method that cannot return to a verified callback.
    return false;
  }

  const providers = await loadCheckoutProviders();
  return providers.some((provider) => provider.available);
}
