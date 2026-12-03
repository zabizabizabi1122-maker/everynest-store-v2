"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth";
import { type FormActionState } from "@/lib/form-state";
import { databaseUnavailable, readProviderSettingsForm } from "@/lib/payment-admin";
import { PAYMENT_PROVIDERS, getProviderReadiness } from "@/lib/payments/config";
import { createClient } from "@/lib/supabase/server";

/**
 * Persists one provider's enable/environment switch.
 *
 * The permission is re-checked here (and again inside the RPC), and the
 * server environment must already match the environment being saved, so the
 * admin screen can never claim a mode the gateway will not actually use.
 * Merchant credentials stay in environment variables and are never part of
 * this form.
 */

function echo(values: {
  provider: string;
  enabled: boolean;
  environment: string;
}): Record<string, string> {
  return {
    provider: values.provider,
    enabled: values.enabled ? "true" : "false",
    environment: values.environment,
  };
}

export async function saveProviderSettingsAction(
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  await requirePermission("settings.manage", "/admin/payments/settings");

  const { raw, values } = readProviderSettingsForm(formData);

  if (!values) {
    return {
      status: "error",
      message: "Please choose a valid provider and environment.",
      fieldErrors: {},
      values: echo({ ...raw, enabled: raw.enabled }),
    };
  }

  const label = PAYMENT_PROVIDERS[values.provider].label;
  const readiness = getProviderReadiness(values.provider);
  const envKey =
    values.provider === "easypaisa" ? "EASYPAISA_ENVIRONMENT" : "JAZZCASH_ENVIRONMENT";

  const savedEnvironment = values.sandbox ? "sandbox" : "production";

  if (savedEnvironment !== readiness.environment) {
    return {
      status: "error",
      message: `${label} would be saved as ${savedEnvironment}, but this server is configured for ${readiness.environment} through ${envKey}. Change ${envKey} on the server first, then save.`,
      fieldErrors: {},
      values: echo({ provider: values.provider, enabled: values.enabled, environment: values.sandbox ? "sandbox" : "production" }),
    };
  }

  if (!values.sandbox && !readiness.configured) {
    return {
      status: "error",
      message: `Production cannot be enabled until every ${label} environment variable is present on the server: ${readiness.missing.join(", ")}.`,
      fieldErrors: {},
      values: echo({ provider: values.provider, enabled: values.enabled, environment: "production" }),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_payment_provider_settings", {
    p_provider: values.provider,
    p_enabled: values.enabled,
    p_sandbox: values.sandbox,
  });

  if (error) {
    console.error("set_payment_provider_settings failed", error.code, error.message);

    if (error.code === "42501") {
      return {
        status: "error",
        message: "You do not have permission to change payment settings.",
        fieldErrors: {},
        values: echo({ provider: values.provider, enabled: values.enabled, environment: values.sandbox ? "sandbox" : "production" }),
      };
    }

    return {
      status: "error",
      message: databaseUnavailable(error.code),
      fieldErrors: {},
      values: echo({ provider: values.provider, enabled: values.enabled, environment: values.sandbox ? "sandbox" : "production" }),
    };
  }

  revalidatePath("/admin/payments/settings");
  revalidatePath("/admin/payments");
  revalidatePath("/checkout");

  return {
    status: "success",
    message: `${label} settings saved. ${
      values.enabled && readiness.configured
        ? "It is now offered at checkout."
        : values.enabled
          ? "It stays hidden at checkout until its credentials are configured."
          : "It is no longer offered at checkout."
    }`,
    fieldErrors: {},
    values: {},
  };
}
