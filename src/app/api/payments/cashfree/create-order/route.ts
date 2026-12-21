import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cashfreeApiHeaders, getCashfreeConfig } from "@/lib/payments/cashfree";

export const runtime = "nodejs";

const schema = z.object({
  enquiryId: z.string().uuid(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid checkout request." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid enquiry reference." }, { status: 400 });
  }

  try {
    const config = getCashfreeConfig(request.url);
    const supabase = createSupabaseAdminClient();
    const { data: contextRows, error: contextError } = await supabase.rpc(
      "get_cashfree_checkout_context",
      { p_enquiry_id: parsed.data.enquiryId },
    );

    if (contextError || !contextRows?.length) {
      console.error("Cashfree checkout context lookup failed:", contextError?.message || "No order context.");
      return NextResponse.json({ error: "We couldn't verify the order total. Please contact Vasthrapetty." }, { status: 400 });
    }

    const context = contextRows[0] as {
      amount: number | string;
      customer_name: string | null;
      customer_phone: string | null;
      customer_email: string | null;
    };
    const amount = Number(context.amount);
    const phoneDigits = (context.customer_phone || "").replace(/\D/g, "");
    const phone = phoneDigits.length === 12 && phoneDigits.startsWith("91")
      ? phoneDigits.slice(2)
      : phoneDigits;

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "This order does not have a payable product total." }, { status: 400 });
    }
    if (!/^\d{10}$/.test(phone)) {
      return NextResponse.json({ error: "Please provide a valid 10-digit Indian mobile number before payment." }, { status: 400 });
    }

    const orderId = "vp_" + crypto.randomUUID().replace(/-/g, "");
    const cashfreeResponse = await fetch(config.apiBaseUrl + "/orders", {
      method: "POST",
      headers: cashfreeApiHeaders(config),
      cache: "no-store",
      body: JSON.stringify({
        order_id: orderId,
        order_amount: Number(amount.toFixed(2)),
        order_currency: "INR",
        customer_details: {
          customer_id: "vp_" + parsed.data.enquiryId.replace(/-/g, "").slice(0, 24),
          customer_name: (context.customer_name || "Vasthrapetty Customer").slice(0, 100),
          customer_email: context.customer_email || undefined,
          customer_phone: phone,
        },
        order_meta: {
          return_url: config.appBaseUrl + "/payment/return?order_id={order_id}",
          notify_url: config.appBaseUrl + "/api/payments/cashfree/webhook",
        },
        order_note: "Vasthrapetty test checkout",
      }),
    });

    const cashfreeOrder = await cashfreeResponse.json().catch(() => null);
    if (!cashfreeResponse.ok || !cashfreeOrder?.payment_session_id) {
      console.error("Cashfree order creation failed:", cashfreeResponse.status, cashfreeOrder?.message || cashfreeOrder?.type || "Unknown gateway error.");
      return NextResponse.json({ error: "Cashfree couldn't start checkout. Please try again." }, { status: 502 });
    }

    const { error: ledgerError } = await supabase.rpc("create_cashfree_payment", {
      p_enquiry_id: parsed.data.enquiryId,
      p_amount: Number(amount.toFixed(2)),
      p_order_id: orderId,
    });

    if (ledgerError) {
      console.error("Cashfree payment ledger insert failed:", ledgerError.message);
      return NextResponse.json({ error: "The payment session was created but couldn't be recorded. Please contact Vasthrapetty before retrying." }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      orderId,
      paymentSessionId: cashfreeOrder.payment_session_id,
      amount: Number(amount.toFixed(2)),
      currency: "INR",
      environment: "sandbox",
    });
  } catch (error) {
    console.error("Cashfree create-order configuration error:", error);
    return NextResponse.json({ error: "Cashfree test checkout is not configured yet." }, { status: 503 });
  }
}
