import { describe, expect, it } from "vitest";

import {
  isPaymentPending,
  isSafeCheckoutNavigation,
  paymentMethodLabel,
  paymentMethodShortLabel,
  paymentResultSchema,
  paymentStatusLabel,
  paymentStatusTone,
  PAYMENT_STATUSES,
} from "./state";

const TOKEN = "a".repeat(64);

describe("payment presentation contracts", () => {
  it("keeps every status labelled and styled", () => {
    for (const status of PAYMENT_STATUSES) {
      expect(paymentStatusLabel(status)).toBeTruthy();
      expect(paymentStatusTone(status)).toContain("bg-");
    }
    expect(paymentMethodLabel("cod")).toBe("Cash on Delivery");
    expect(paymentMethodShortLabel("easypaisa")).toBe("Easypaisa");
    expect(paymentMethodShortLabel("jazzcash")).toBe("JazzCash");
  });

  it("polls only while a verified callback can still change the result", () => {
    expect(isPaymentPending("awaiting_payment")).toBe(true);
    expect(isPaymentPending("paid")).toBe(false);
    expect(isPaymentPending("failed")).toBe(false);
    expect(isPaymentPending("expired")).toBe(false);
  });

  it("accepts only the minimal display payload", () => {
    const result = {
      orderNumber: "ZS-202612-000001",
      paymentMethod: "easypaisa",
      paymentStatus: "paid",
      totalPaisa: "100000",
      paymentCurrency: "PKR",
      paymentExpiresAt: "2026-12-02T10:30:00.000Z",
      paidAt: "2026-12-02T10:05:00.000Z",
      createdAt: "2026-12-02T10:00:00.000Z",
    };

    expect(paymentResultSchema.safeParse(result).success).toBe(true);
    expect(paymentResultSchema.safeParse({ ...result, customerName: "PII" }).success).toBe(false);
    expect(paymentResultSchema.safeParse({ ...result, totalPaisa: 100000 }).success).toBe(false);
    expect(paymentResultSchema.safeParse({ ...result, paymentMethod: "cod" }).success).toBe(false);
  });
});

describe("isSafeCheckoutNavigation", () => {
  it("accepts our token-gated result and payment pages", () => {
    expect(isSafeCheckoutNavigation(`/checkout/payment-result?token=${TOKEN}`)).toBe(true);
    expect(isSafeCheckoutNavigation(`/checkout/payment-result?token=${TOKEN}&cancelled=1`)).toBe(true);
    expect(isSafeCheckoutNavigation(`/checkout/pay/easypaisa?token=${TOKEN}`)).toBe(true);
    expect(isSafeCheckoutNavigation(`/checkout/pay/jazzcash?token=${TOKEN}`)).toBe(true);
  });

  it("rejects open redirects, external hosts and unsupported methods", () => {
    expect(isSafeCheckoutNavigation("https://example.com/checkout")).toBe(false);
    expect(isSafeCheckoutNavigation("https://getsafepay.com/embedded/")).toBe(false);
    expect(isSafeCheckoutNavigation("http://localhost:3000/checkout/payment-result")).toBe(false);
    expect(isSafeCheckoutNavigation(`/checkout/pay/safepay?token=${TOKEN}`)).toBe(false);
    expect(isSafeCheckoutNavigation(`/checkout/pay/easypaisa?token=short`)).toBe(false);
    expect(isSafeCheckoutNavigation("/checkout/payment-result?token=short")).toBe(false);
    expect(isSafeCheckoutNavigation("/checkout/payment-result")).toBe(false);
    expect(isSafeCheckoutNavigation("javascript:alert(1)")).toBe(false);
  });
});
