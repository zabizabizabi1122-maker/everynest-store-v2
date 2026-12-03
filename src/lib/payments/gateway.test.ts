import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildPaymentForm,
  isTrustedPaymentAction,
  parsePaymentMethod,
  submitPaymentForm,
  verifyPaymentCallback,
} from "./gateway";
import { computeEasypaisaResponseHash } from "./easypaisa";
import { computeJazzCashSecureHash } from "./jazzcash";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parsePaymentMethod", () => {
  it("accepts only easypaisa and jazzcash", () => {
    expect(parsePaymentMethod("easypaisa")).toBe("easypaisa");
    expect(parsePaymentMethod("jazzcash")).toBe("jazzcash");
    expect(parsePaymentMethod("cod")).toBeNull();
    expect(parsePaymentMethod("stripe")).toBeNull();
    expect(parsePaymentMethod(undefined)).toBeNull();
  });
});

describe("buildPaymentForm", () => {
  it("delegates to easypaisa and produces expected action", () => {
    vi.stubEnv("APP_URL", "https://shop.example.com");
    vi.stubEnv("EASYPAISA_STORE_ID", "store-123");
    vi.stubEnv("EASYPAISA_HASH_KEY", "hash-key");
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "sandbox");

    const form = buildPaymentForm("easypaisa", {
      orderNumber: "ZS-202612-000001",
      amountPaisa: 10000n,
    });
    expect(form.action).toBe("https://easypaystg.easypaisa.com.pk/easypay/Index.jsf");
    expect(form.fields.orderRefNum).toBe("ZS-202612-000001");
  });

  it("delegates to jazzcash and produces expected action", () => {
    vi.stubEnv("APP_URL", "https://shop.example.com");
    vi.stubEnv("JAZZCASH_MERCHANT_ID", "MC123");
    vi.stubEnv("JAZZCASH_PASSWORD", "pw");
    vi.stubEnv("JAZZCASH_INTEGRITY_SALT", "salt");
    vi.stubEnv("JAZZCASH_ENVIRONMENT", "sandbox");

    const form = buildPaymentForm("jazzcash", {
      orderNumber: "ZS-202612-000001",
      amountPaisa: 10000n,
    });
    expect(form.action).toBe(
      "https://sandbox.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
    );
    expect(form.fields.pp_TxnRefNo).toBe("ZS-202612-000001");
  });
});

describe("verifyPaymentCallback", () => {
  it("delegates easypaisa verification", () => {
    vi.stubEnv("EASYPAISA_STORE_ID", "store-123");
    vi.stubEnv("EASYPAISA_HASH_KEY", "hash-key");
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "sandbox");

    const base = {
      storeId: "store-123",
      orderRefNum: "ZS-202612-000001",
      status: "PAID",
      errorCode: "0",
      transactionId: "TXN-1",
      amount: "100.0",
    };
    const hash = computeEasypaisaResponseHash({ ...base, hashKey: "hash-key" });
    const result = verifyPaymentCallback("easypaisa", { ...base, hash });
    expect(result?.outcome).toBe("paid");
    expect(result?.orderNumber).toBe("ZS-202612-000001");
  });

  it("delegates jazzcash verification", () => {
    vi.stubEnv("JAZZCASH_MERCHANT_ID", "MC123");
    vi.stubEnv("JAZZCASH_PASSWORD", "pw");
    vi.stubEnv("JAZZCASH_INTEGRITY_SALT", "salt");
    vi.stubEnv("JAZZCASH_ENVIRONMENT", "sandbox");

    const params: Record<string, string> = {
      pp_MerchantID: "MC123",
      pp_TxnRefNo: "ZS-202612-000001",
      pp_Amount: "10000",
      pp_TxnCurrency: "PKR",
      pp_ResponseCode: "000",
      pp_RetreivalReferenceNo: "RET1",
    };
    params.pp_SecureHash = computeJazzCashSecureHash(params, "salt");
    const result = verifyPaymentCallback("jazzcash", params);
    expect(result?.outcome).toBe("paid");
    expect(result?.orderNumber).toBe("ZS-202612-000001");
  });
});

describe("isTrustedPaymentAction", () => {
  it("delegates to provider trust checks", () => {
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "sandbox");
    vi.stubEnv("JAZZCASH_ENVIRONMENT", "sandbox");

    expect(
      isTrustedPaymentAction(
        "easypaisa",
        "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf",
      ),
    ).toBe(true);
    expect(
      isTrustedPaymentAction(
        "jazzcash",
        "https://sandbox.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
      ),
    ).toBe(true);
    expect(isTrustedPaymentAction("easypaisa", "https://evil.example.com")).toBe(false);
  });
});

describe("submitPaymentForm", () => {
  it("preserves https redirect location", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 303,
        headers: { location: "https://gateway.example.com/pay/next" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitPaymentForm({
      action: "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf",
      fields: { a: "1", b: "2" },
    });

    expect(result).toEqual({ kind: "redirect", location: "https://gateway.example.com/pay/next" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://easypaystg.easypaisa.com.pk/easypay/Index.jsf");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(init.body).toBe(new URLSearchParams({ a: "1", b: "2" }).toString());
    expect((init.headers as Record<string, string>)["content-type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    if (init.signal) {
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("preserves 302 redirects and resolves relative locations against action", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: "/next-step" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitPaymentForm({
      action: "https://payments.example.com/submit",
      fields: {},
    });
    expect(result).toEqual({ kind: "redirect", location: "https://payments.example.com/next-step" });
  });

  it("rejects http redirect, missing location, and non-ok responses", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: "http://evil.example.com" } }),
    );
    await expect(
      submitPaymentForm({ action: "https://gateway.example.com", fields: {} }),
    ).rejects.toThrow("Gateway returned an insecure redirect.");

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 303 }));
    await expect(
      submitPaymentForm({ action: "https://gateway.example.com", fields: {} }),
    ).rejects.toThrow("Gateway returned a redirect without a location.");

    fetchMock.mockResolvedValueOnce(new Response("bad", { status: 500 }));
    await expect(
      submitPaymentForm({ action: "https://gateway.example.com", fields: {} }),
    ).rejects.toThrow("Gateway responded with HTTP 500.");
  });

  it("returns html for 200 responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("<html>ok</html>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitPaymentForm({
      action: "https://gateway.example.com",
      fields: { token: "abc" },
    });
    expect(result).toEqual({ kind: "html", html: "<html>ok</html>" });
  });
});
