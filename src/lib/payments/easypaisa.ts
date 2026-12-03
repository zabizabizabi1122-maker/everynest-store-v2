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
 * Server-only Easypaisa (Easypay hosted checkout) helpers.
 *
 * Documented contract:
 *   - Hosted form POST to /easypay/Index.jsf (sandbox host uses easypaystg).
 *   - Request hash = Base64(HMAC-SHA256(storeId + amount + postBackURL +
 *     orderRefNum, hashKey)).
 *   - The gateway posts back orderRefNum, status, errorCode, transactionId,
 *     amount and a response hash.
 *
 * The response-hash field order below is the one published with the Easypay
 * merchant integration pack. Merchant onboarding packs have shipped minor
 * variants over time, so the exact concatenation is isolated in one function
 * and covered by tamper tests. Confirm it against the live sandbox response
 * before enabling production; never weaken the comparison.
 */

export const EASYPAISA_CURRENCY = "PKR" as const;

export function getEasypaisaEndpoint(): string {
  return getGatewayEnvironment("easypaisa") === "production"
    ? "https://easypay.easypaisa.com.pk/easypay/Index.jsf"
    : "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf";
}

export function getEasypaisaCallbackUrl(): string {
  return `${getAppBaseUrl()}/api/payments/easypaisa/callback`;
}

function requireEnv(name: string): string {
  const value = readEnv(name);
  if (!value) throw new Error(`${name} is required for Easypaisa payments.`);
  return value;
}

/**
 * Easypay expects rupees, not paisa, and its published examples use one
 * decimal place for whole amounts (`100.0`) and two otherwise.
 */
export function formatEasypaisaAmount(amountPaisa: bigint): string {
  if (amountPaisa <= 0n) throw new Error("Easypaisa amount must be greater than zero.");

  const rupees = amountPaisa / 100n;
  const paise = amountPaisa % 100n;

  if (paise === 0n) return `${rupees}.0`;

  return `${rupees}.${paise.toString().padStart(2, "0")}`;
}

/** Strictly parses a gateway rupee amount back to integer paisa. */
export function parseEasypaisaAmountToPaisa(value: string | null | undefined): bigint | null {
  if (typeof value !== "string") return null;

  const match = /^([0-9]{1,15})(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) return null;

  const rupees = BigInt(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");

  return rupees * 100n + BigInt(fraction || "0");
}

export function computeEasypaisaRequestHash(params: {
  storeId: string;
  amount: string;
  postBackUrl: string;
  orderRefNum: string;
  hashKey: string;
}): string {
  const payload = `${params.storeId}${params.amount}${params.postBackUrl}${params.orderRefNum}`;
  return crypto.createHmac("sha256", params.hashKey).update(payload, "utf8").digest("base64");
}

export function computeEasypaisaResponseHash(params: {
  orderRefNum: string;
  status: string;
  errorCode: string;
  transactionId: string;
  amount: string;
  hashKey: string;
}): string {
  const payload = `${params.orderRefNum}${params.status}${params.errorCode}${params.transactionId}${params.amount}`;
  return crypto.createHmac("sha256", params.hashKey).update(payload, "utf8").digest("base64");
}

export interface EasypaisaForm {
  action: string;
  fields: Record<string, string>;
}

/** Builds the signed hosted-checkout form. Secrets never leave the server. */
export function buildEasypaisaForm(params: {
  orderNumber: string;
  amountPaisa: bigint;
}): EasypaisaForm {
  const storeId = requireEnv("EASYPAISA_STORE_ID");
  const hashKey = requireEnv("EASYPAISA_HASH_KEY");
  const amount = formatEasypaisaAmount(params.amountPaisa);
  const postBackUrl = getEasypaisaCallbackUrl();

  const fields: Record<string, string> = {
    storeId,
    amount,
    postBackURL: postBackUrl,
    orderRefNum: params.orderNumber,
    autoRedirect: "true",
    paymentMethod: readEnv("EASYPAISA_PAYMENT_METHOD") ?? "MA_PAYMENT_METHOD",
  };

  fields.hash = computeEasypaisaRequestHash({
    storeId,
    amount,
    postBackUrl,
    orderRefNum: params.orderNumber,
    hashKey,
  });

  return { action: getEasypaisaEndpoint(), fields };
}

export interface EasypaisaCallback {
  outcome: "paid" | "failed";
  orderNumber: string;
  amountPaisa: bigint | null;
  providerReference: string | null;
  eventToken: string;
  state: string;
}

const MAX_CALLBACK_VALUE = 200;

function clean(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_CALLBACK_VALUE ? trimmed : null;
}

/**
 * Verifies a postback. Returns null for anything that fails the signature,
 * store check, order reference format or amount format. The caller must still
 * compare the amount with the database snapshot.
 */
export function verifyEasypaisaCallback(
  params: Record<string, string | undefined>,
): EasypaisaCallback | null {
  const storeId = requireEnv("EASYPAISA_STORE_ID");
  const hashKey = requireEnv("EASYPAISA_HASH_KEY");

  const receivedStore = clean(params.storeId);
  const orderNumber = clean(params.orderRefNum);
  const status = clean(params.status);
  const errorCode = clean(params.errorCode) ?? "";
  const transactionId = clean(params.transactionId) ?? "";
  const amount = clean(params.amount);
  const hash = clean(params.hash);

  if (!receivedStore || receivedStore !== storeId) return null;
  if (!orderNumber || !/^ZS-[0-9]{6}-[0-9]{1,12}$/.test(orderNumber)) return null;
  if (!status || !amount || !hash) return null;

  const expectedHash = computeEasypaisaResponseHash({
    orderRefNum: orderNumber,
    status,
    errorCode,
    transactionId,
    amount,
    hashKey,
  });

  if (!safeEqual(expectedHash, hash)) return null;

  const amountPaisa = parseEasypaisaAmountToPaisa(amount);
  if (amountPaisa === null) return null;

  const normalizedStatus = status.toUpperCase();
  const paid =
    (normalizedStatus === "PAID" ||
      normalizedStatus === "SUCCESS" ||
      normalizedStatus === "COMPLETED") &&
    (errorCode === "" || errorCode === "0" || errorCode === "000");

  const eventToken = transactionId
    ? `easypaisa:${transactionId}`
    : `easypaisa:${orderNumber}:${status}:${errorCode}:${hash.slice(0, 24)}`;

  return {
    outcome: paid ? "paid" : "failed",
    orderNumber,
    amountPaisa,
    providerReference: transactionId || null,
    eventToken: normalizeEventToken(eventToken),
    state: normalizeEventState(`${status}${errorCode ? `/${errorCode}` : ""}`),
  };
}

/** True only for the exact hosted-checkout host this environment uses. */
export function isTrustedEasypaisaAction(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;

    return (
      getGatewayEnvironment("easypaisa") === "production"
        ? url.hostname === "easypay.easypaisa.com.pk"
        : url.hostname === "easypaystg.easypaisa.com.pk"
    ) && url.pathname === "/easypay/Index.jsf";
  } catch {
    return false;
  }
}
