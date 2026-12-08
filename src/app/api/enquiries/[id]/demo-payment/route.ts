import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({ status: z.enum(["failed", "succeeded"]) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid enquiry reference." }, { status: 400 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid payment attempt." }, { status: 400 }); }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid demo payment status." }, { status: 400 });

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("record_demo_payment", {
      p_enquiry_id: id,
      p_status: parsed.data.status,
    });
    if (error || !data?.length) {
      console.error("Demo payment recording failed:", error?.message || "No payment result returned.");
      return NextResponse.json({ error: "We couldn't record this demo payment attempt. Please try again." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, payment: data[0] });
  } catch (error) {
    console.error("Demo payment API configuration error:", error);
    return NextResponse.json({ error: "Demo checkout is temporarily unavailable." }, { status: 503 });
  }
}
