import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getAppBaseUrl,
  getGatewayEnvironment,
  getProviderReadiness,
  readEnv,
  safeEqual,
  verifyCronAuthorization,
} from "./config";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("readEnv", () => {
  it("returns trimmed value or null for missing/empty", () => {
    vi.stubEnv("TEST_READ_ENV", "  value  ");
    expect(readEnv("TEST_READ_ENV")).toBe("value");

    vi.stubEnv("TEST_READ_ENV_EMPTY", "   ");
    expect(readEnv("TEST_READ_ENV_EMPTY")).toBeNull();

    delete process.env.TEST_READ_ENV_MISSING;
    expect(readEnv("TEST_READ_ENV_MISSING")).toBeNull();
  });
});

describe("getGatewayEnvironment", () => {
  it("defaults to sandbox when unset", () => {
    delete process.env.EASYPAISA_ENVIRONMENT;
    delete process.env.JAZZCASH_ENVIRONMENT;
    expect(getGatewayEnvironment("easypaisa")).toBe("sandbox");
    expect(getGatewayEnvironment("jazzcash")).toBe("sandbox");
  });

  it("returns production when configured", () => {
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "production");
    vi.stubEnv("JAZZCASH_ENVIRONMENT", " PRODUCTION ");
    expect(getGatewayEnvironment("easypaisa")).toBe("production");
    expect(getGatewayEnvironment("jazzcash")).toBe("production");
  });

  it("throws for invalid environment", () => {
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "staging");
    expect(() => getGatewayEnvironment("easypaisa")).toThrow(
      "EASYPAISA_ENVIRONMENT must be sandbox or production.",
    );

    vi.stubEnv("JAZZCASH_ENVIRONMENT", "live");
    expect(() => getGatewayEnvironment("jazzcash")).toThrow(
      "JAZZCASH_ENVIRONMENT must be sandbox or production.",
    );
  });
});

describe("getProviderReadiness", () => {
  it("reports missing env names and configured status for easypaisa", () => {
    delete process.env.EASYPAISA_STORE_ID;
    delete process.env.EASYPAISA_HASH_KEY;
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "sandbox");

    const readiness = getProviderReadiness("easypaisa");
    expect(readiness).toEqual({
      method: "easypaisa",
      configured: false,
      environment: "sandbox",
      missing: ["EASYPAISA_STORE_ID", "EASYPAISA_HASH_KEY"],
    });
  });

  it("reports configured when all required env vars are present", () => {
    vi.stubEnv("JAZZCASH_MERCHANT_ID", "MC123");
    vi.stubEnv("JAZZCASH_PASSWORD", "pw");
    vi.stubEnv("JAZZCASH_INTEGRITY_SALT", "salt");
    vi.stubEnv("JAZZCASH_ENVIRONMENT", "production");

    const readiness = getProviderReadiness("jazzcash");
    expect(readiness).toEqual({
      method: "jazzcash",
      configured: true,
      environment: "production",
      missing: [],
    });
  });

  it("includes environment var name when environment is invalid", () => {
    vi.stubEnv("EASYPAISA_STORE_ID", "store");
    vi.stubEnv("EASYPAISA_HASH_KEY", "hash");
    vi.stubEnv("EASYPAISA_ENVIRONMENT", "staging");

    const readiness = getProviderReadiness("easypaisa");
    expect(readiness.configured).toBe(false);
    expect(readiness.environment).toBe("sandbox");
    expect(readiness.missing).toContain("EASYPAISA_ENVIRONMENT");
  });
});

describe("getAppBaseUrl", () => {
  it("prefers APP_URL and strips trailing slashes", () => {
    vi.stubEnv("APP_URL", "https://example.com///");
    vi.stubEnv("VERCEL_URL", "ignored.vercel.app");
    expect(getAppBaseUrl()).toBe("https://example.com");
  });

  it("falls back to VERCEL_URL with https", () => {
    delete process.env.APP_URL;
    vi.stubEnv("VERCEL_URL", "my-app.vercel.app/");
    expect(getAppBaseUrl()).toBe("https://my-app.vercel.app");
  });

  it("falls back to localhost", () => {
    delete process.env.APP_URL;
    delete process.env.VERCEL_URL;
    expect(getAppBaseUrl()).toBe("http://localhost:3000");
  });
});

describe("verifyCronAuthorization", () => {
  it("accepts exact Bearer secret", () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    expect(verifyCronAuthorization("Bearer top-secret")).toBe(true);
  });

  it("rejects wrong, missing, or malformed secret", () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    expect(verifyCronAuthorization("Bearer wrong-secret")).toBe(false);
    expect(verifyCronAuthorization(null)).toBe(false);
    expect(verifyCronAuthorization("Basic top-secret")).toBe(false);
  });

  it("rejects when CRON_SECRET is missing", () => {
    delete process.env.CRON_SECRET;
    expect(verifyCronAuthorization("Bearer anything")).toBe(false);
  });
});

describe("safeEqual", () => {
  it("compares equal strings and rejects different/trimmed-length mismatches", () => {
    expect(safeEqual("abc123", "abc123")).toBe(true);
    expect(safeEqual("abc123", " abc123 ")).toBe(true);
    expect(safeEqual("abc123", "abc124")).toBe(false);
    expect(safeEqual("short", "longer")).toBe(false);
  });
});
