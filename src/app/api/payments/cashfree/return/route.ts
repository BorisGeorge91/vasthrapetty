import { NextResponse } from "next/server";

async function inventoryAction(payload: Record<string, unknown>) {
  const response = await fetch((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") + "/functions/v1/inventory-operations", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-secret": process.env.VASTHRAPETTY_INTERNAL_SECRET ?? "" },
    body: JSON.stringify(payload), cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Payment update failed.");
  return result;
}
export async function GET(request: Request) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get("order_id");
  if (!orderId) return NextResponse.redirect(new URL("/?payment=missing", url.origin));
  try {
    const response = await fetch("https://sandbox.cashfree.com/pg/orders/" + encodeURIComponent(orderId) + "/payments", {
      headers: {
        "x-client-id": process.env.CASHFREE_APP_ID ?? "",
        "x-client-secret": process.env.CASHFREE_SECRET_KEY ?? "",
        "x-api-version": "2025-01-01",
      },
      cache: "no-store",
    });
    const payments = await response.json().catch(() => []);
    const success = response.ok && Array.isArray(payments) && payments.some((payment: { payment_status?: string; cf_payment_id?: string | number }) => payment.payment_status === "SUCCESS");
    if (success) {
      const successful = payments.find((payment: { payment_status?: string }) => payment.payment_status === "SUCCESS");
      await inventoryAction({ action: "payment_succeeded", providerOrderId: orderId, paymentId: String(successful.cf_payment_id ?? "") });
      return NextResponse.redirect(new URL("/?payment=success", url.origin));
    }
    return NextResponse.redirect(new URL("/?payment=pending", url.origin));
  } catch (error) {
    console.error("Cashfree return verification failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.redirect(new URL("/?payment=verification_error", url.origin));
  }
}
