import crypto from "node:crypto";

import {
  getAppBaseUrl,
  getGatewayEnvironment,
  normalizeEventState,
  normalizeEventToken,
  readEnv,
  safeEqual,
} from "@/lib/payments/config";

/**
 * Server-only JazzCash (page redirect / DoTransaction) helpers.
 *
 * Documented contract:
 *   - Form POST to /ApplicationAPI/API/Payment/DoTransaction.
 *   - `pp_Amount` is integer paisa, `pp_TxnDateTime` is Asia/Karachi
 *     yyyyMMddHHmmss.
 *   - Secure hash = uppercase HMAC-SHA256(integrity salt as key, alphabetically
 *     sorted `key=value` pairs joined with `&`, excluding pp_SecureHash).
 *   - Success response code is `000`.
 *
 * The exact sorted-string construction is isolated in one function and covered
 * by tamper tests. Confirm it against the live sandbox response before enabling
 * production; never weaken the comparison.
 */

export const JAZZCASH_CURRENCY = "PKR" as const;

export function getJazzCashEndpoint(): string {
  return getGatewayEnvironment("jazzcash") === "production"
    ? "https://payments.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction"
    : "https://sandbox.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction";
}

export function getJazzCashCallbackUrl(): string {
  return `${getAppBaseUrl()}/api/payments/jazzcash/callback`;
}

function requireEnv(name: string): string {
  const value = readEnv(name);
  if (!value) throw new Error(`${name} is required for JazzCash payments.`);
  return value;
}

/** JazzCash takes integer paisa; never a decimal number. */
export function formatJazzCashAmount(amountPaisa: bigint): string {
  if (amountPaisa <= 0n) throw new Error("JazzCash amount must be greater than zero.");
  if (amountPaisa > 9_999_999_999_999n) {
    throw new Error("JazzCash amount exceeds the supported range.");
  }

  return amountPaisa.toString();
}

/** Asia/Karachi is UTC+5 with no daylight saving, but use Intl to be explicit. */
export function formatJazzCashDateTime(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

/**
 * Uppercase HMAC-SHA256 over alphabetically sorted `key=value` pairs.
 * `pp_SecureHash` is never part of its own hash. Empty values are included
 * because JazzCash echoes every pp_* field back in the response.
 */
export function computeJazzCashSecureHash(
  params: Record<string, string | undefined>,
  integritySalt: string,
): string {
  const pairs = Object.entries(params)
    .filter(([key]) => key !== "pp_SecureHash")
    .map(([key, value]) => [key, value ?? ""] as const)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return crypto
    .createHmac("sha256", integritySalt)
    .update(pairs, "utf8")
    .digest("hex")
    .toUpperCase();
}

export interface JazzCashForm {
  action: string;
  fields: Record<string, string>;
}

/** Builds the signed hosted-checkout form. Secrets never leave the server. */
export function buildJazzCashForm(params: {
  orderNumber: string;
  amountPaisa: bigint;
  now?: Date;
}): JazzCashForm {
  const merchantId = requireEnv("JAZZCASH_MERCHANT_ID");
  const password = requireEnv("JAZZCASH_PASSWORD");
  const integritySalt = requireEnv("JAZZCASH_INTEGRITY_SALT");

  const now = params.now ?? new Date();
  const expires = new Date(now.getTime() + 30 * 60 * 1000);

  const fields: Record<string, string> = {
    pp_Version: "1.1",
    pp_TxnType: readEnv("JAZZCASH_TXN_TYPE") ?? "MWALLET",
    pp_Language: "EN",
    pp_MerchantID: merchantId,
    pp_SubMerchantID: "",
    pp_Password: password,
    pp_BankID: readEnv("JAZZCASH_BANK_ID") ?? "TBANK",
    pp_ProductID: readEnv("JAZZCASH_PRODUCT_ID") ?? "RETL",
    pp_TxnRefNo: params.orderNumber,
    pp_Amount: formatJazzCashAmount(params.amountPaisa),
    pp_TxnCurrency: JAZZCASH_CURRENCY,
    pp_TxnDateTime: formatJazzCashDateTime(now),
    pp_BillReference: params.orderNumber,
    pp_Description: `EveryNest order ${params.orderNumber}`,
    pp_TxnExpiryDateTime: formatJazzCashDateTime(expires),
    pp_ReturnURL: getJazzCashCallbackUrl(),
    ppmpf_1: params.orderNumber,
    ppmpf_2: "",
    ppmpf_3: "",
    ppmpf_4: "",
    ppmpf_5: "",
  };

  fields.pp_SecureHash = computeJazzCashSecureHash(fields, integritySalt);

  return { action: getJazzCashEndpoint(), fields };
}

export interface JazzCashCallback {
  outcome: "paid" | "failed";
  orderNumber: string;
  amountPaisa: bigint | null;
  providerReference: string | null;
  eventToken: string;
  state: string;
}

const MAX_CALLBACK_VALUE = 200;

function clean(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_CALLBACK_VALUE ? trimmed : null;
}

/**
 * Verifies a JazzCash return POST. Returns null for anything that fails the
 * secure hash, reference, amount or currency checks. The caller must still
 * compare the amount with the database snapshot.
 */
export function verifyJazzCashCallback(
  params: Record<string, string | undefined>,
): JazzCashCallback | null {
  const integritySalt = requireEnv("JAZZCASH_INTEGRITY_SALT");

  const receivedHash = clean(params.pp_SecureHash);
  if (!receivedHash) return null;

  const expectedHash = computeJazzCashSecureHash(params, integritySalt);
  if (!safeEqual(expectedHash, receivedHash.toUpperCase())) return null;

  const orderNumber = clean(params.pp_TxnRefNo);
  if (!orderNumber || !/^ZS-[0-9]{6}-[0-9]{1,12}$/.test(orderNumber)) return null;

  const responseCode = clean(params.pp_ResponseCode);
  if (!responseCode) return null;

  const currency = clean(params.pp_TxnCurrency);
  if (currency !== JAZZCASH_CURRENCY) return null;

  const rawAmount = clean(params.pp_Amount);
  if (!rawAmount || !/^[0-9]{1,15}$/.test(rawAmount)) return null;

  const amountPaisa = BigInt(rawAmount);
  const reference =
    clean(params.pp_RetreivalReferenceNo) ?? clean(params.pp_TxnRefNo);
  const paid = responseCode === "000";

  const eventToken = reference
    ? `jazzcash:${reference}:${responseCode}`
    : `jazzcash:${orderNumber}:${responseCode}:${expectedHash.slice(0, 24)}`;

  return {
    outcome: paid ? "paid" : "failed",
    orderNumber,
    amountPaisa,
    providerReference: reference,
    eventToken: normalizeEventToken(eventToken),
    state: normalizeEventState(responseCode),
  };
}

/** True only for the exact hosted-checkout host this environment uses. */
export function isTrustedJazzCashAction(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;

    return (
      getGatewayEnvironment("jazzcash") === "production"
        ? url.hostname === "payments.jazzcash.com.pk"
        : url.hostname === "sandbox.jazzcash.com.pk"
    ) && url.pathname === "/ApplicationAPI/API/Payment/DoTransaction";
  } catch {
    return false;
  }
}
