import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  GUEST_ORDER_CONFIRMATION_MESSAGE,
  ONLINE_PAYMENT_REDIRECT_MESSAGE,
  initialCheckoutState,
} from "@/lib/checkout";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadCheckoutProviders: vi.fn(),
  buildPaymentForm: vi.fn(),
  isTrustedPaymentAction: vi.fn(() => true),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: mocks.rpc })),
}));
vi.mock("@/lib/payments/provider-data", () => ({
  loadCheckoutProviders: mocks.loadCheckoutProviders,
}));
vi.mock("@/lib/payments/gateway", () => ({
  buildPaymentForm: mocks.buildPaymentForm,
  isTrustedPaymentAction: mocks.isTrustedPaymentAction,
}));

import { placeOrderAction } from "./actions";

const validResult = {
  id: "00000000-0000-4000-8000-000000000002",
  orderNumber: "ZS-261122-000001",
  status: "pending",
  subtotalPaisa: "100000",
  shippingPaisa: "0",
  discountPaisa: "0",
  totalPaisa: "100000",
  paymentMethod: "cod",
  paymentStatus: "not_required",
  paymentAmountPaisa: null,
  paymentAccessToken: null,
  paymentExpiresAt: null,
  customerName: "Test Customer",
  phone: "+923001234567",
  email: "test@example.com",
  address: "12 Main Road, Lahore",
  city: "Lahore",
  requirements: "Size M",
  notes: null,
  createdAt: "2026-11-22T00:00:00.000Z",
  items: [
    {
      productName: "Cotton Shirt",
      variantLabel: "size: M",
      quantity: 1,
      pricePaisa: 100000,
      lineTotalPaisa: "100000",
    },
  ],
};

const easypaisaResult = {
  ...validResult,
  paymentMethod: "easypaisa",
  paymentStatus: "awaiting_payment",
  paymentAmountPaisa: "100000",
  paymentAccessToken: "a".repeat(64),
  paymentExpiresAt: "2026-11-22T00:30:00.000Z",
};

const RESULT_TOKEN = easypaisaResult.paymentAccessToken;

const providerOptions = [
  {
    method: "easypaisa",
    label: "Easypaisa",
    description: "Pay with your Easypaisa mobile account.",
    enabled: true,
    configured: true,
    available: true,
    environment: "sandbox",
  },
  {
    method: "jazzcash",
    label: "JazzCash",
    description: "Pay with your JazzCash mobile account.",
    enabled: false,
    configured: false,
    available: false,
    environment: "sandbox",
  },
];

function checkoutForm(overrides: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set("idempotencyKey", "00000000-0000-4000-8000-000000000001");
  form.set("items", JSON.stringify([{ variantId: "00000000-0000-4000-8000-000000000003", quantity: 1 }]));
  form.set("customerName", "Test Customer");
  form.set("phone", "03001234567");
  form.set("email", "test@example.com");
  form.set("city", "Lahore");
  form.set("address", "12 Main Road, Lahore");
  form.set("requirements", "Size M");
  form.set("notes", "");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

describe("placeOrderAction", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.rpc.mockResolvedValue({ data: validResult, error: null });

    mocks.loadCheckoutProviders.mockReset();
    mocks.loadCheckoutProviders.mockResolvedValue(providerOptions);

    mocks.buildPaymentForm.mockReset();
    mocks.buildPaymentForm.mockReturnValue({
      action: "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf",
      fields: { storeId: "store", amount: "1000.0", hash: "signed" },
    });

    mocks.isTrustedPaymentAction.mockReset();
    mocks.isTrustedPaymentAction.mockReturnValue(true);
  });

  it("places a guest order without requiring a session", async () => {
    const result = await placeOrderAction(initialCheckoutState, checkoutForm());

    expect(result.status).toBe("success");
    expect(result.message).toBe(GUEST_ORDER_CONFIRMATION_MESSAGE);
    expect(result.order?.orderNumber).toBe("ZS-261122-000001");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "place_order",
      expect.objectContaining({
        p_email: "test@example.com",
        p_requirements: "Size M",
        p_notes: undefined,
      }),
    );
  });

  it("omits optional email, requirements and notes when left blank", async () => {
    await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ email: "", requirements: "", notes: "" }),
    );

    expect(mocks.rpc).toHaveBeenCalledWith(
      "place_order",
      expect.objectContaining({
        p_email: undefined,
        p_requirements: undefined,
        p_notes: undefined,
      }),
    );
  });

  it("does not call the RPC when validation fails", async () => {
    const result = await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ phone: "123" }),
    );

    expect(result.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects honeypot submissions before touching the database", async () => {
    const result = await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ company: "spam-bot-value" }),
    );

    expect(result.status).toBe("error");
    expect(result.order).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("creates an Easypaisa order and routes to our signed payment page", async () => {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "place_online_order") return { data: easypaisaResult, error: null };
      throw new Error(`Unexpected RPC ${name}`);
    });

    const result = await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ paymentMethod: "easypaisa" }),
    );

    expect(result.status).toBe("success");
    expect(result.message).toBe(ONLINE_PAYMENT_REDIRECT_MESSAGE);
    expect(result.order?.paymentMethod).toBe("easypaisa");
    expect(result.redirectUrl).toBe(`/checkout/pay/easypaisa?token=${RESULT_TOKEN}`);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "place_online_order",
      expect.objectContaining({
        p_method: "easypaisa",
        p_idempotency_key: "00000000-0000-4000-8000-000000000001",
        p_email: "test@example.com",
      }),
    );
    expect(mocks.buildPaymentForm).toHaveBeenCalledWith("easypaisa", {
      orderNumber: easypaisaResult.orderNumber,
      amountPaisa: 100000n,
    });
  });

  it("refuses an online method that is not enabled and configured", async () => {
    const result = await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ paymentMethod: "jazzcash" }),
    );

    expect(result.status).toBe("error");
    expect(result.redirectUrl).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("cancels the online order when signing the gateway form fails", async () => {
    mocks.buildPaymentForm.mockImplementation(() => {
      throw new Error("missing credential");
    });
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "place_online_order") return { data: easypaisaResult, error: null };
      if (name === "get_payment_result") {
        return { data: { paymentStatus: "awaiting_payment" }, error: null };
      }
      if (name === "abandon_online_order") return { data: true, error: null };
      throw new Error(`Unexpected RPC ${name}`);
    });

    const result = await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ paymentMethod: "easypaisa" }),
    );

    expect(result.status).toBe("error");
    expect(result.redirectUrl).toBeNull();
    expect(result.resetKey).toBe(true);
    expect(result.message).toContain("No payment was taken");
    expect(mocks.rpc).toHaveBeenCalledWith("abandon_online_order", {
      p_order_id: easypaisaResult.id,
      p_access_token: RESULT_TOKEN,
    });
  });

  it("shows the result page instead of cancelling when a callback won the race", async () => {
    mocks.buildPaymentForm.mockImplementation(() => {
      throw new Error("missing credential");
    });
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "place_online_order") return { data: easypaisaResult, error: null };
      if (name === "get_payment_result") {
        return { data: { paymentStatus: "paid" }, error: null };
      }
      throw new Error(`Unexpected RPC ${name}`);
    });

    const result = await placeOrderAction(
      initialCheckoutState,
      checkoutForm({ paymentMethod: "easypaisa" }),
    );

    expect(result.status).toBe("success");
    expect(result.redirectUrl).toBe(`/checkout/payment-result?token=${RESULT_TOKEN}`);
    expect(mocks.rpc).not.toHaveBeenCalledWith("abandon_online_order", expect.anything());
  });
});
