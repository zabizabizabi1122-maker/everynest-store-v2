import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildEasypaisaForm,
  computeEasypaisaRequestHash,
  computeEasypaisaResponseHash,
  formatEasypaisaAmount,
  getEasypaisaCallbackUrl,
  getEasypaisaEndpoint,
  isTrustedEasypaisaAction,
  parseEasypaisaAmountToPaisa,
  verifyEasypaisaCallback,
} from "./easypaisa";

const STORE_ID = "store-123";
const HASH_KEY = "secret-hash-key";

function stubEasypaisaEnv(overrides: Record<string, string | undefined> = {}) {
  const env: Record<string, string> = {
    APP_URL: "https://shop.example.com",
    EASYPAISA_STORE_ID: STORE_ID,
    EASYPAISA_HASH_KEY: HASH_KEY,
    EASYPAISA_ENVIRONMENT: "sandbox",
    ...overrides,
  };

  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else vi.stubEnv(key, value);
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("formatEasypaisaAmount", () => {
  it("formats whole rupees with one decimal and paise with two", () => {
    expect(formatEasypaisaAmount(10000n)).toBe("100.0");
    expect(formatEasypaisaAmount(10050n)).toBe("100.50");
    expect(formatEasypaisaAmount(1n)).toBe("0.01");
  });

  it("throws for zero or negative amounts", () => {
    expect(() => formatEasypaisaAmount(0n)).toThrow("Easypaisa amount must be greater than zero.");
    expect(() => formatEasypaisaAmount(-100n)).toThrow(
      "Easypaisa amount must be greater than zero.",
    );
  });
});

describe("parseEasypaisaAmountToPaisa", () => {
  it("parses valid rupee amounts to paisa", () => {
    expect(parseEasypaisaAmountToPaisa("100.0")).toBe(10000n);
    expect(parseEasypaisaAmountToPaisa("100.50")).toBe(10050n);
    expect(parseEasypaisaAmountToPaisa("0.01")).toBe(1n);
    expect(parseEasypaisaAmountToPaisa(" 42 ")).toBe(4200n);
  });

  it("rejects invalid amounts", () => {
    expect(parseEasypaisaAmountToPaisa("-1.00")).toBeNull();
    expect(parseEasypaisaAmountToPaisa("1.234")).toBeNull();
    expect(parseEasypaisaAmountToPaisa("abc")).toBeNull();
    expect(parseEasypaisaAmountToPaisa(null)).toBeNull();
    expect(parseEasypaisaAmountToPaisa(undefined)).toBeNull();
  });
});

describe("computeEasypaisaRequestHash", () => {
  it("is deterministic and changes on each signed field", () => {
    const base = {
      storeId: STORE_ID,
      amount: "100.0",
      postBackUrl: "https://shop.example.com/api/payments/easypaisa/callback",
      orderRefNum: "ZS-202612-000001",
      hashKey: HASH_KEY,
    };

    const hash = computeEasypaisaRequestHash(base);
    expect(hash).toBe(computeEasypaisaRequestHash(base));
    expect(computeEasypaisaRequestHash({ ...base, storeId: "other" })).not.toBe(hash);
    expect(computeEasypaisaRequestHash({ ...base, amount: "101.0" })).not.toBe(hash);
    expect(
      computeEasypaisaRequestHash({ ...base, postBackUrl: "https://other.example.com/cb" }),
    ).not.toBe(hash);
    expect(computeEasypaisaRequestHash({ ...base, orderRefNum: "ZS-202612-000002" })).not.toBe(
      hash,
    );
    expect(computeEasypaisaRequestHash({ ...base, hashKey: "other-key" })).not.toBe(hash);
  });
});

describe("computeEasypaisaResponseHash", () => {
  it("is deterministic", () => {
    const base = {
      orderRefNum: "ZS-202612-000001",
      status: "PAID",
      errorCode: "0",
      transactionId: "TXN123",
      amount: "100.0",
      hashKey: HASH_KEY,
    };

    expect(computeEasypaisaResponseHash(base)).toBe(computeEasypaisaResponseHash(base));
  });
});

describe("buildEasypaisaForm", () => {
  it("builds sandbox form with expected fields and valid hash", () => {
    stubEasypaisaEnv({ EASYPAISA_ENVIRONMENT: "sandbox" });
    const form = buildEasypaisaForm({
      orderNumber: "ZS-202612-000001",
      amountPaisa: 10050n,
    });

    expect(form.action).toBe(getEasypaisaEndpoint());
    expect(form.action).toBe("https://easypaystg.easypaisa.com.pk/easypay/Index.jsf");
    expect(form.fields).toMatchObject({
      storeId: STORE_ID,
      amount: "100.50",
      postBackURL: "https://shop.example.com/api/payments/easypaisa/callback",
      orderRefNum: "ZS-202612-000001",
      autoRedirect: "true",
      paymentMethod: "MA_PAYMENT_METHOD",
    });
    expect(form.fields.hash).toBe(
      computeEasypaisaRequestHash({
        storeId: STORE_ID,
        amount: "100.50",
        postBackUrl: getEasypaisaCallbackUrl(),
        orderRefNum: "ZS-202612-000001",
        hashKey: HASH_KEY,
      }),
    );
    expect(Object.values(form.fields)).not.toContain(HASH_KEY);
    expect(form.fields).not.toHaveProperty("hashKey");
  });

  it("uses production host when configured", () => {
    stubEasypaisaEnv({ EASYPAISA_ENVIRONMENT: "production" });
    const form = buildEasypaisaForm({ orderNumber: "ZS-202612-000001", amountPaisa: 100n });
    expect(form.action).toBe("https://easypay.easypaisa.com.pk/easypay/Index.jsf");
  });
});

describe("verifyEasypaisaCallback", () => {
  function validParams(overrides: Record<string, string | undefined> = {}) {
    const base = {
      storeId: STORE_ID,
      orderRefNum: "ZS-202612-000001",
      status: "PAID",
      errorCode: "0",
      transactionId: "TXN-123",
      amount: "100.0",
    };
    const hash = computeEasypaisaResponseHash({ ...base, hashKey: HASH_KEY });
    return { ...base, hash, ...overrides };
  }

  it("accepts valid paid callback", () => {
    stubEasypaisaEnv();
    const result = verifyEasypaisaCallback(validParams());
    expect(result).toMatchObject({
      outcome: "paid",
      orderNumber: "ZS-202612-000001",
      amountPaisa: 10000n,
      providerReference: "TXN-123",
      state: "PAID/0",
    });
    expect(result?.eventToken).toBe("easypaisa:TXN-123");
  });

  it("accepts failed callback statuses", () => {
    stubEasypaisaEnv();
    const params = validParams({ status: "FAILED", errorCode: "101", transactionId: "" });
    const hash = computeEasypaisaResponseHash({
      orderRefNum: params.orderRefNum!,
      status: params.status!,
      errorCode: params.errorCode!,
      transactionId: "",
      amount: params.amount!,
      hashKey: HASH_KEY,
    });
    const result = verifyEasypaisaCallback({ ...params, hash });
    expect(result?.outcome).toBe("failed");
    expect(result?.providerReference).toBeNull();
    expect(result?.eventToken).toContain("easypaisa:ZS-202612-000001:FAILED:101:");
  });

  it("rejects tampered hash/amount/order/status/store", () => {
    stubEasypaisaEnv();
    const base = validParams();
    expect(verifyEasypaisaCallback({ ...base, hash: "tampered" })).toBeNull();

    const tamperedAmount = { ...base, amount: "101.0" };
    expect(verifyEasypaisaCallback(tamperedAmount)).toBeNull();

    const tamperedOrder = { ...base, orderRefNum: "ZS-202612-000002" };
    expect(verifyEasypaisaCallback(tamperedOrder)).toBeNull();

    const tamperedStatus = { ...base, status: "FAILED" };
    expect(verifyEasypaisaCallback(tamperedStatus)).toBeNull();

    const tamperedStore = { ...base, storeId: "other-store" };
    expect(verifyEasypaisaCallback(tamperedStore)).toBeNull();
  });

  it("rejects malformed order reference", () => {
    stubEasypaisaEnv();
    const bad = validParams({ orderRefNum: "BAD-ORDER" });
    const hash = computeEasypaisaResponseHash({
      orderRefNum: "BAD-ORDER",
      status: "PAID",
      errorCode: "0",
      transactionId: "TXN-123",
      amount: "100.0",
      hashKey: HASH_KEY,
    });
    expect(verifyEasypaisaCallback({ ...bad, hash })).toBeNull();
  });
});

describe("isTrustedEasypaisaAction", () => {
  it("allows only exact host/path/protocol for environment", () => {
    stubEasypaisaEnv({ EASYPAISA_ENVIRONMENT: "sandbox" });
    expect(isTrustedEasypaisaAction("https://easypaystg.easypaisa.com.pk/easypay/Index.jsf")).toBe(
      true,
    );
    expect(isTrustedEasypaisaAction("https://easypay.easypaisa.com.pk/easypay/Index.jsf")).toBe(
      false,
    );

    stubEasypaisaEnv({ EASYPAISA_ENVIRONMENT: "production" });
    expect(isTrustedEasypaisaAction("https://easypay.easypaisa.com.pk/easypay/Index.jsf")).toBe(
      true,
    );
  });

  it("rejects attacker host, http, and other paths", () => {
    stubEasypaisaEnv({ EASYPAISA_ENVIRONMENT: "sandbox" });
    expect(isTrustedEasypaisaAction("https://evil.example.com/easypay/Index.jsf")).toBe(false);
    expect(isTrustedEasypaisaAction("http://easypaystg.easypaisa.com.pk/easypay/Index.jsf")).toBe(
      false,
    );
    expect(isTrustedEasypaisaAction("https://easypaystg.easypaisa.com.pk/other")).toBe(false);
    expect(isTrustedEasypaisaAction("not-a-url")).toBe(false);
  });
});
