import { NextResponse } from "next/server";

import { verifyCronAuthorization } from "@/lib/payments/config";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Vercel cron endpoint for expired Easypaisa/JazzCash orders.
 *
 * The database sweep cancels unpaid orders whose 30-minute payment window has
 * passed, marks the payment expired and restores reserved stock exactly once.
 * It requires the service role, and the endpoint itself requires Vercel's
 * `Authorization: Bearer <CRON_SECRET>` header.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json({ error: "Cron is not configured" }, { status: 503 });
  }

  if (!verifyCronAuthorization(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc("expire_online_orders");

    if (error) {
      console.error("expire_online_orders failed", error.code, error.message);
      return NextResponse.json({ error: "Expiry sweep failed" }, { status: 500 });
    }

    return NextResponse.json({ ok: true, result: data });
  } catch (error) {
    console.error(
      "Payment expiry sweep failed",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Expiry sweep failed" }, { status: 500 });
  }
}
