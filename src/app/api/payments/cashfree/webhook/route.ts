import { NextResponse } from "next/server";

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
async function verifySignature(timestamp: string, rawBody: string, signature: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + rawBody)));
  const expected = bytesToBase64(digest);
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return mismatch === 0;
}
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
export async function POST(request: Request) {
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-webhook-timestamp") ?? "";
  const signature = request.headers.get("x-webhook-signature") ?? "";
  const secret = process.env.CASHFREE_SECRET_KEY ?? "";
  if (!timestamp || !signature || !secret || !(await verifySignature(timestamp, rawBody, signature, secret))) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }
  try {
    const event = JSON.parse(rawBody);
    const orderId = event?.data?.order?.order_id;
    const paymentStatus = event?.data?.payment?.payment_status;
    const paymentId = event?.data?.payment?.cf_payment_id;
    if (typeof orderId !== "string") return NextResponse.json({ ok: true });
    if (paymentStatus !== "SUCCESS") return NextResponse.json({ ok: true });
    const appId = process.env.CASHFREE_APP_ID ?? "";
    const verify = await fetch("https://sandbox.cashfree.com/pg/orders/" + encodeURIComponent(orderId) + "/payments", {
      headers: { "x-client-id": appId, "x-client-secret": secret, "x-api-version": "2025-01-01" },
      cache: "no-store",
    });
    const transactions = await verify.json().catch(() => []);
    const confirmed = Array.isArray(transactions) && transactions.some((item: { payment_status?: string; cf_payment_id?: string | number }) =>
      item.payment_status === "SUCCESS" && (paymentId == null || String(item.cf_payment_id) === String(paymentId)));
    if (!verify.ok || !confirmed) return NextResponse.json({ error: "Cashfree payment could not be independently verified." }, { status: 409 });
    await inventoryAction({ action: "payment_succeeded", providerOrderId: orderId, paymentId: String(paymentId ?? "") });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Cashfree webhook processing failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
