import crypto from "node:crypto";

import type { OnlinePaymentMethod } from "@/lib/payments/state";

/**
 * Server-only payment configuration shared by both gateways.
 *
 * Merchant credentials live only in environment variables. They are never sent
 * to the browser, written to the database or included in logs. The admin
 * screens display whether a variable is present, never its value.
 */

export type PaymentEnvironment = "sandbox" | "production";

export interface ProviderEnvRequirement {
  /** Environment variable name shown in the admin readiness panel. */
  key: string;
  label: string;
}

export interface ProviderDefinition {
  method: OnlinePaymentMethod;
  label: string;
  description: string;
  envRequirements: readonly ProviderEnvRequirement[];
  docsUrl: string;
}

export const PAYMENT_PROVIDERS: Record<OnlinePaymentMethod, ProviderDefinition> = {
  easypaisa: {
    method: "easypaisa",
    label: "Easypaisa",
    description: "Easypaisa mobile account and card checkout hosted by Easypay.",
    envRequirements: [
      { key: "EASYPAISA_STORE_ID", label: "Store ID" },
      { key: "EASYPAISA_HASH_KEY", label: "Hash key" },
      { key: "EASYPAISA_ENVIRONMENT", label: "Environment" },
    ],
    docsUrl:
      "https://easypay.easypaisa.com.pk/easypay-merchant/faces/pg/site/IntegrationGuides.jsf",
  },
  jazzcash: {
    method: "jazzcash",
    label: "JazzCash",
    description: "JazzCash mobile wallet and card checkout hosted by JazzCash.",
    envRequirements: [
      { key: "JAZZCASH_MERCHANT_ID", label: "Merchant ID" },
      { key: "JAZZCASH_PASSWORD", label: "Merchant password" },
      { key: "JAZZCASH_INTEGRITY_SALT", label: "Integrity salt" },
      { key: "JAZZCASH_ENVIRONMENT", label: "Environment" },
    ],
    docsUrl: "https://sandbox.jazzcash.com.pk/SandboxDocumentation/",
  },
};

export const ONLINE_PROVIDERS = Object.keys(PAYMENT_PROVIDERS) as OnlinePaymentMethod[];

export function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function getGatewayEnvironment(method: OnlinePaymentMethod): PaymentEnvironment {
  const raw = (readEnv(
    method === "easypaisa" ? "EASYPAISA_ENVIRONMENT" : "JAZZCASH_ENVIRONMENT",
  ) ?? "sandbox").toLowerCase();

  if (raw === "sandbox" || raw === "production") return raw;

  throw new Error(
    `${method === "easypaisa" ? "EASYPAISA_ENVIRONMENT" : "JAZZCASH_ENVIRONMENT"} must be sandbox or production.`,
  );
}

export interface ProviderReadiness {
  method: OnlinePaymentMethod;
  configured: boolean;
  environment: PaymentEnvironment;
  /** Variable names that are missing; never the values. */
  missing: string[];
}

export function getProviderReadiness(method: OnlinePaymentMethod): ProviderReadiness {
  const definition = PAYMENT_PROVIDERS[method];
  const missing: string[] = [];

  for (const requirement of definition.envRequirements) {
    if (!readEnv(requirement.key)) missing.push(requirement.key);
  }

  let environment: PaymentEnvironment = "sandbox";
  try {
    environment = getGatewayEnvironment(method);
  } catch {
    missing.push(
      method === "easypaisa" ? "EASYPAISA_ENVIRONMENT" : "JAZZCASH_ENVIRONMENT",
    );
  }

  return {
    method,
    configured: missing.length === 0,
    environment,
    missing: [...new Set(missing)],
  };
}

export function isProviderConfigured(method: OnlinePaymentMethod): boolean {
  return getProviderReadiness(method).configured;
}

export function getAppBaseUrl(): string {
  const configured = readEnv("APP_URL");
  if (configured) return configured.replace(/\/+$/, "");

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
}

export function getCronSecret(): string {
  const value = readEnv("CRON_SECRET");
  if (!value) throw new Error("CRON_SECRET is required for the payment expiry job.");
  return value;
}

/**
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` to scheduled endpoints.
 * Compare the complete value in constant time so the route cannot be driven by
 * unauthenticated callers or timing probes.
 */
export function verifyCronAuthorization(header: string | null): boolean {
  if (!header) return false;

  let secret: string;
  try {
    secret = getCronSecret();
  } catch {
    return false;
  }

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const received = Buffer.from(header.trim(), "utf8");

  if (expected.length !== received.length) return false;

  try {
    return crypto.timingSafeEqual(expected, received);
  } catch {
    return false;
  }
}

/** Constant-time comparison of two hex/base64 digests. */
export function safeEqual(expected: string, received: string): boolean {
  const expectedBytes = Buffer.from(expected, "utf8");
  const receivedBytes = Buffer.from(received.trim(), "utf8");

  if (expectedBytes.length !== receivedBytes.length) return false;

  try {
    return crypto.timingSafeEqual(expectedBytes, receivedBytes);
  } catch {
    return false;
  }
}

/**
 * Keeps a provider-supplied idempotency key inside the `payment_events`
 * database check (`char_length between 4 and 200`). Over-long values are
 * replaced with a deterministic SHA-256 digest, so retries of the same
 * callback still map to the same ledger row instead of failing forever.
 */
export function normalizeEventToken(token: string): string {
  const value = token.trim();
  if (value.length >= 4 && value.length <= 200) return value;
  return `evt:${crypto.createHash("sha256").update(value, "utf8").digest("hex")}`;
}

/**
 * Keeps the short display-only `state` label inside the ledger check
 * (`char_length <= 100`). Never used for verification or uniqueness.
 */
export function normalizeEventState(state: string): string {
  return state.trim().slice(0, 100);
}
