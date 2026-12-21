import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCashfreeConfig } from "@/lib/payments/cashfree";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-webhook-signature") || "";
  const timestamp = request.headers.get("x-webhook-timestamp") || "";

  if (!signature || !timestamp || !rawBody) {
    return NextResponse.json({ error: "Invalid webhook request." }, { status: 400 });
  }

  try {
    const config = getCashfreeConfig(request.url);
    const expected = createHmac("sha256", config.clientSecret)
      .update(timestamp + rawBody)
      .digest("base64");
    const receivedBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);

    if (receivedBuffer.length !== expectedBuffer.length || !timingSafeEqual(receivedBuffer, expectedBuffer)) {
      return NextResponse.json({ error: "Webhook signature verification failed." }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        order?: { order_id?: string };
        payment?: { cf_payment_id?: string | number; payment_status?: string };
      };
    };
    const orderId = payload.data?.order?.order_id;
    const paymentId = payload.data?.payment?.cf_payment_id;
    const paymentStatus = (payload.data?.payment?.payment_status || "").toUpperCase();

    if (!orderId || !/^[a-zA-Z0-9_-]{3,45}$/.test(orderId)) {
      return NextResponse.json({ error: "Webhook order reference is missing." }, { status: 400 });
    }

    let status: "succeeded" | "failed" | "pending";
    if (paymentStatus === "SUCCESS") status = "succeeded";
    else if (paymentStatus === "FAILED" || paymentStatus === "USER_DROPPED" || paymentStatus === "CANCELLED") status = "failed";
    else status = "pending";

    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.rpc("record_cashfree_payment_update", {
      p_order_id: orderId,
      p_payment_id: paymentId == null ? null : String(paymentId),
      p_status: status,
      p_signature_verified: true,
    });

    if (error) {
      console.error("Cashfree webhook ledger update failed:", error.message);
      return NextResponse.json({ error: "Payment update could not be recorded." }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Cashfree webhook processing failed:", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
