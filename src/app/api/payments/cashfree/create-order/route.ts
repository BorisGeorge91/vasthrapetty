import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid checkout request." }, { status: 400 }); }
  const payload = body as { enquiryId?: unknown };
  if (typeof payload.enquiryId !== "string" || !/^[0-9a-f-]{36}$/i.test(payload.enquiryId)) {
    return NextResponse.json({ error: "Invalid enquiry reference." }, { status: 400 });
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const internalSecret = process.env.VASTHRAPETTY_INTERNAL_SECRET;
  if (!supabaseUrl || !internalSecret) return NextResponse.json({ error: "Payment service is not configured." }, { status: 503 });
  try {
    const response = await fetch((supabaseUrl.endsWith("/") ? supabaseUrl.slice(0, -1) : supabaseUrl) + "/functions/v1/cashfree-create-order", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", "x-internal-secret": internalSecret, "x-app-base-url": new URL(request.url).origin },
      body: JSON.stringify({ enquiryId: payload.enquiryId }),
    });
    const result = await response.json().catch(() => ({ error: "Payment service returned an invalid response." }));
    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    console.error("Cashfree Edge Function request failed:", error);
    return NextResponse.json({ error: "Cashfree test checkout is temporarily unavailable." }, { status: 503 });
  }
}
