import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cashfreeApiHeaders, getCashfreeConfig } from "@/lib/payments/cashfree";

export const runtime = "nodejs";

const schema = z.object({
  orderId: z.string().regex(/^[a-zA-Z0-9_-]{3,45}$/),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }

  try {
    const config = getCashfreeConfig(request.url);
    const headers = cashfreeApiHeaders(config);
    const orderResponse = await fetch(
      config.apiBaseUrl + "/orders/" + encodeURIComponent(parsed.data.orderId),
      { headers, cache: "no-store" },
    );
    const order = await orderResponse.json().catch(() => null);

    if (!orderResponse.ok || !order) {
      return NextResponse.json({ error: "We couldn't verify this payment with Cashfree yet." }, { status: 502 });
    }

    const paymentsResponse = await fetch(
      config.apiBaseUrl + "/orders/" + encodeURIComponent(parsed.data.orderId) + "/payments",
      { headers, cache: "no-store" },
    );
    const transactions = paymentsResponse.ok
      ? await paymentsResponse.json().catch(() => [])
      : [];
    const paymentList = Array.isArray(transactions) ? transactions : [];
    const successful = paymentList.find((item: { payment_status?: string }) => item.payment_status === "SUCCESS");
    const pending = paymentList.some((item: { payment_status?: string }) => item.payment_status === "PENDING");
    const failed = paymentList.some((item: { payment_status?: string }) =>
      ["FAILED", "USER_DROPPED", "CANCELLED"].includes(item.payment_status || ""),
    );

    let status: "succeeded" | "failed" | "pending";
    if (order.order_status === "PAID" || successful) status = "succeeded";
    else if (pending) status = "pending";
    else if (failed || order.order_status === "EXPIRED") status = "failed";
    else status = "pending";

    const paymentId = successful?.cf_payment_id || paymentList[paymentList.length - 1]?.cf_payment_id || null;
    const supabase = createSupabaseAdminClient();
    const { error: ledgerError } = await supabase.rpc("record_cashfree_payment_update", {
      p_order_id: parsed.data.orderId,
      p_payment_id: paymentId == null ? null : String(paymentId),
      p_status: status,
      p_signature_verified: true,
    });

    if (ledgerError) {
      console.error("Cashfree return verification ledger update failed:", ledgerError.message);
      return NextResponse.json({ error: "The payment was verified but its status could not be saved." }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      status,
      orderId: parsed.data.orderId,
      message: status === "succeeded"
        ? "Your test payment was successful."
        : status === "failed"
          ? "The payment was not completed. Your enquiry is still saved."
          : "Cashfree is still processing this payment. You can refresh this page shortly.",
    });
  } catch (error) {
    console.error("Cashfree payment verification configuration error:", error);
    return NextResponse.json({ error: "Payment verification is temporarily unavailable." }, { status: 503 });
  }
}
