import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildJazzCashForm,
  computeJazzCashSecureHash,
  formatJazzCashAmount,
  formatJazzCashDateTime,
  getJazzCashEndpoint,
  isTrustedJazzCashAction,
  verifyJazzCashCallback,
} from "./jazzcash";

const MERCHANT_ID = "MC12345";
const PASSWORD = "pw-secret";
const SALT = "integrity-salt";

function stubJazzCashEnv(overrides: Record<string, string | undefined> = {}) {
  const env: Record<string, string> = {
    APP_URL: "https://shop.example.com",
    JAZZCASH_MERCHANT_ID: MERCHANT_ID,
    JAZZCASH_PASSWORD: PASSWORD,
    JAZZCASH_INTEGRITY_SALT: SALT,
    JAZZCASH_ENVIRONMENT: "sandbox",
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

describe("formatJazzCashAmount", () => {
  it("formats integer paisa amounts", () => {
    expect(formatJazzCashAmount(1n)).toBe("1");
    expect(formatJazzCashAmount(10050n)).toBe("10050");
  });

  it("rejects zero and out-of-range amounts", () => {
    expect(() => formatJazzCashAmount(0n)).toThrow("JazzCash amount must be greater than zero.");
    expect(() => formatJazzCashAmount(-1n)).toThrow("JazzCash amount must be greater than zero.");
    expect(() => formatJazzCashAmount(10_000_000_000_000n)).toThrow(
      "JazzCash amount exceeds the supported range.",
    );
  });
});

describe("formatJazzCashDateTime", () => {
  it("formats in Asia/Karachi (UTC+5)", () => {
    const date = new Date("2026-12-03T12:30:45.000Z");
    expect(formatJazzCashDateTime(date)).toBe("20261203173045");
  });
});

describe("computeJazzCashSecureHash", () => {
  it("is deterministic, uppercase, alphabetical, excludes pp_SecureHash, includes empty values", () => {
    const params = {
      pp_Amount: "10000",
      pp_BillReference: "ZS-202612-000001",
      pp_SecureHash: "SHOULD_NOT_BE_INCLUDED",
      pp_Description: "",
      pp_MerchantID: MERCHANT_ID,
    };

    const hash = computeJazzCashSecureHash(params, SALT);
    expect(hash).toBe(computeJazzCashSecureHash(params, SALT));
    expect(hash).toMatch(/^[0-9A-F]{64}$/);

    const withoutSecureHash = Object.fromEntries(
      Object.entries(params).filter(([key]) => key !== "pp_SecureHash"),
    );
    expect(computeJazzCashSecureHash(withoutSecureHash, SALT)).toBe(hash);

    const withoutEmpty = Object.fromEntries(
      Object.entries(params).filter(([key]) => key !== "pp_Description"),
    );
    expect(computeJazzCashSecureHash(withoutEmpty, SALT)).not.toBe(hash);
  });

  it("changes when salt or any signed field changes", () => {
    const params = {
      pp_Amount: "10000",
      pp_TxnRefNo: "ZS-202612-000001",
      pp_MerchantID: MERCHANT_ID,
    };
    const hash = computeJazzCashSecureHash(params, SALT);
    expect(computeJazzCashSecureHash(params, "different-salt")).not.toBe(hash);
    expect(computeJazzCashSecureHash({ ...params, pp_Amount: "10001" }, SALT)).not.toBe(hash);
  });
});

describe("buildJazzCashForm", () => {
  it("builds form with required fields and valid hash on sandbox", () => {
    stubJazzCashEnv({ JAZZCASH_ENVIRONMENT: "sandbox" });
    const now = new Date("2026-12-03T12:00:00.000Z");
    const form = buildJazzCashForm({
      orderNumber: "ZS-202612-000001",
      amountPaisa: 150050n,
      now,
    });

    expect(form.action).toBe(getJazzCashEndpoint());
    expect(form.action).toBe(
      "https://sandbox.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
    );
    expect(form.fields.pp_Version).toBe("1.1");
    expect(form.fields.pp_TxnType).toBe("MWALLET");
    expect(form.fields.pp_Language).toBe("EN");
    expect(form.fields.pp_MerchantID).toBe(MERCHANT_ID);
    expect(form.fields.pp_Password).toBe(PASSWORD);
    expect(form.fields.pp_TxnRefNo).toBe("ZS-202612-000001");
    expect(form.fields.pp_Amount).toBe("150050");
    expect(form.fields.pp_TxnCurrency).toBe("PKR");
    expect(form.fields.pp_TxnDateTime).toBe("20261203170000");
    expect(form.fields.pp_TxnExpiryDateTime).toBe("20261203173000");
    expect(form.fields.pp_BillReference).toBe("ZS-202612-000001");
    expect(form.fields.pp_ReturnURL).toBe("https://shop.example.com/api/payments/jazzcash/callback");
    expect(form.fields.ppmpf_1).toBe("ZS-202612-000001");
    expect(form.fields.pp_SecureHash).toBe(computeJazzCashSecureHash(form.fields, SALT));
    expect(Object.values(form.fields)).not.toContain(SALT);
  });

  it("uses production host when configured", () => {
    stubJazzCashEnv({ JAZZCASH_ENVIRONMENT: "production" });
    const form = buildJazzCashForm({
      orderNumber: "ZS-202612-000001",
      amountPaisa: 100n,
      now: new Date("2026-12-03T12:00:00.000Z"),
    });
    expect(form.action).toBe(
      "https://payments.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
    );
  });
});

describe("verifyJazzCashCallback", () => {
  function validParams(overrides: Record<string, string | undefined> = {}) {
    const base: Record<string, string> = {
      pp_MerchantID: MERCHANT_ID,
      pp_TxnRefNo: "ZS-202612-000001",
      pp_Amount: "150050",
      pp_TxnCurrency: "PKR",
      pp_ResponseCode: "000",
      pp_RetreivalReferenceNo: "RET123",
    };
    const pp_SecureHash = computeJazzCashSecureHash(base, SALT);
    return { ...base, pp_SecureHash, ...overrides };
  }

  it("accepts valid paid callback", () => {
    stubJazzCashEnv();
    const result = verifyJazzCashCallback(validParams());
    expect(result).toMatchObject({
      outcome: "paid",
      orderNumber: "ZS-202612-000001",
      amountPaisa: 150050n,
      providerReference: "RET123",
      state: "000",
    });
    expect(result?.eventToken).toBe("jazzcash:RET123:000");
  });

  it("accepts failed non-000 callback", () => {
    stubJazzCashEnv();
    const params = validParams({ pp_ResponseCode: "121", pp_RetreivalReferenceNo: "" });
    params.pp_SecureHash = computeJazzCashSecureHash(params, SALT);
    const result = verifyJazzCashCallback(params);
    expect(result?.outcome).toBe("failed");
    expect(result?.state).toBe("121");
    expect(result?.providerReference).toBe("ZS-202612-000001");
  });

  it("rejects tampered hash/currency/amount/ref", () => {
    stubJazzCashEnv();
    const base = validParams();

    expect(verifyJazzCashCallback({ ...base, pp_SecureHash: "BADHASH" })).toBeNull();

    const tamperedCurrency = { ...base, pp_TxnCurrency: "USD" };
    expect(verifyJazzCashCallback(tamperedCurrency)).toBeNull();

    const tamperedAmount = { ...base, pp_Amount: "999999" };
    expect(verifyJazzCashCallback(tamperedAmount)).toBeNull();

    const tamperedRef = { ...base, pp_TxnRefNo: "ZS-202612-000002" };
    expect(verifyJazzCashCallback(tamperedRef)).toBeNull();
  });
});

describe("isTrustedJazzCashAction", () => {
  it("allows only exact host/path/protocol for environment", () => {
    stubJazzCashEnv({ JAZZCASH_ENVIRONMENT: "sandbox" });
    expect(
      isTrustedJazzCashAction(
        "https://sandbox.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
      ),
    ).toBe(true);
    expect(
      isTrustedJazzCashAction(
        "https://payments.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
      ),
    ).toBe(false);

    stubJazzCashEnv({ JAZZCASH_ENVIRONMENT: "production" });
    expect(
      isTrustedJazzCashAction(
        "https://payments.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
      ),
    ).toBe(true);
  });

  it("rejects attacker host, http, and other paths", () => {
    stubJazzCashEnv({ JAZZCASH_ENVIRONMENT: "sandbox" });
    expect(
      isTrustedJazzCashAction("https://evil.example.com/ApplicationAPI/API/Payment/DoTransaction"),
    ).toBe(false);
    expect(
      isTrustedJazzCashAction(
        "http://sandbox.jazzcash.com.pk/ApplicationAPI/API/Payment/DoTransaction",
      ),
    ).toBe(false);
    expect(isTrustedJazzCashAction("https://sandbox.jazzcash.com.pk/other/path")).toBe(false);
    expect(isTrustedJazzCashAction("not-a-url")).toBe(false);
  });
});
