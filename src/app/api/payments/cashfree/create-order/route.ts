import { NextResponse } from "next/server";

const edgeUrl = process.env.NEXT_PUBLIC_SUPABASE_URL + "/functions/v1/inventory-operations";
async function inventoryAction(payload: Record<string, unknown>) {
  const response = await fetch(edgeUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-secret": process.env.VASTHRAPETTY_INTERNAL_SECRET ?? "" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Checkout preparation failed.");
  return result;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (typeof body.enquiryId !== "string") return NextResponse.json({ error: "A valid enquiry reference is required." }, { status: 400 });
    const prepared = await inventoryAction({ action: "prepare_checkout", enquiryId: body.enquiryId });
    const context = await inventoryAction({ action: "payment_context", paymentId: prepared.paymentId });
    const customer = context.customer ?? {};
    const phone = String(customer.whatsapp_number ?? "").replace(/[^0-9]/g, "");
    if (phone.length < 10) {
      await inventoryAction({ action: "release", reservationId: prepared.reservationId }).catch(() => undefined);
      return NextResponse.json({ error: "Please provide a valid WhatsApp number before payment." }, { status: 422 });
    }

    const appId = process.env.CASHFREE_APP_ID;
    const secret = process.env.CASHFREE_SECRET_KEY;
    if (!appId || !secret) throw new Error("Cashfree sandbox credentials are not configured.");
    const origin = new URL(request.url).origin;
    const cashfreeResponse = await fetch("https://sandbox.cashfree.com/pg/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": appId,
        "x-client-secret": secret,
        "x-api-version": "2025-01-01",
      },
      body: JSON.stringify({
        order_id: prepared.paymentId,
        order_amount: Number(prepared.amount),
        order_currency: "INR",
        customer_details: {
          customer_id: phone.slice(-20),
          customer_name: String(customer.full_name ?? "Vasthrapetty customer").slice(0, 100),
          customer_phone: phone.slice(-10),
          ...(customer.email ? { customer_email: String(customer.email).slice(0, 100) } : {}),
        },
        order_meta: { return_url: origin + "/api/payments/cashfree/return?order_id={order_id}" },
        order_note: "Vasthrapetty gift order",
      }),
      cache: "no-store",
    });
    const cashfree = await cashfreeResponse.json().catch(() => ({}));
    if (!cashfreeResponse.ok || typeof cashfree.payment_session_id !== "string") {
      await inventoryAction({ action: "release", reservationId: prepared.reservationId }).catch(() => undefined);
      throw new Error(cashfree.message || cashfree.type || "Cashfree could not create a sandbox payment session.");
    }

    await inventoryAction({
      action: "attach_order",
      paymentId: prepared.paymentId,
      providerOrderId: String(cashfree.order_id ?? prepared.paymentId),
      paymentSessionId: cashfree.payment_session_id,
    });
    return NextResponse.json({
      ok: true,
      paymentSessionId: cashfree.payment_session_id,
      orderId: String(cashfree.order_id ?? prepared.paymentId),
      amount: prepared.amount,
      currency: "INR",
    });
  } catch (error) {
    console.error("Cashfree checkout creation failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to start payment." }, { status: 502 });
  }
}
