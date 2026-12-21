import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 }); }
  const payload = body as { orderId?: unknown };
  if (typeof payload.orderId !== "string" || !/^[a-zA-Z0-9_-]{3,45}$/.test(payload.orderId)) {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const internalSecret = process.env.VASTHRAPETTY_INTERNAL_SECRET;
  if (!supabaseUrl || !internalSecret) return NextResponse.json({ error: "Payment service is not configured." }, { status: 503 });
  try {
    const response = await fetch((supabaseUrl.endsWith("/") ? supabaseUrl.slice(0, -1) : supabaseUrl) + "/functions/v1/cashfree-verify", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", "x-internal-secret": internalSecret },
      body: JSON.stringify({ orderId: payload.orderId }),
    });
    const result = await response.json().catch(() => ({ error: "Payment service returned an invalid response." }));
    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    console.error("Cashfree Edge Function request failed:", error);
    return NextResponse.json({ error: "Payment verification is temporarily unavailable." }, { status: 503 });
  }
}
