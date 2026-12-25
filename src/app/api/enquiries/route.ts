import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const enquirySchema = z.object({
  checkoutMode: z.enum(["guest", "registered"]).optional().default("guest"),
  deliveryDate: z.string().max(10).optional().default(""),
  city: z.string().max(1200).optional().default(""),
  deliveryPlaceId: z.string().max(256).optional().default(""),
  deliveryInstructions: z.string().max(1200).optional().default(""),
  pin: z.string().max(20).optional().default(""),
  deliveryLat: z.number().min(-90).max(90).nullable().optional(),
  deliveryLon: z.number().min(-180).max(180).nullable().optional(),
  occasion: z.string().max(120).optional().default(""),
  giftingArrangement: z.enum(["one_hamper","multiple_same_recipient","multiple_recipients",""]).optional().default(""),
  recipientBrief: z.string().max(2000).optional().default(""),
  selectedProduct: z.string().uuid().optional().or(z.literal("")).default(""),
  cartItems: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).max(20).optional().default([]),
  addons: z.array(z.string().max(160)).max(20).optional().default([]),
  giftPackages: z.array(z.object({
    hamperType: z.enum(["custom","curated"]).default("custom"),
    curatedHamperId: z.string().uuid().optional().or(z.literal("")),
    recipientName: z.string().max(160).optional().default(""),
    occasion: z.string().max(120).optional().default(""),
    deliveryDate: z.string().max(10).optional().default(""),
    deliveryAddress: z.string().max(1200).optional().default(""),
    deliveryPostcode: z.string().max(20).optional().default(""),
    deliveryLat: z.number().min(-90).max(90).nullable().optional(),
    deliveryLon: z.number().min(-180).max(180).nullable().optional(),
    deliveryInstructions: z.string().max(1200).optional().default(""),
    recipientMessage: z.string().max(2000).optional().default(""),
    notes: z.string().max(2000).optional().default(""),
    items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(20) })).max(20).optional().default([]),
    addons: z.array(z.object({ addonId: z.string().uuid().optional(), name: z.string().max(160).optional(), quantity: z.number().int().min(1).max(20).default(1) })).max(20).optional().default([]),
  })).max(20).optional().default([]),
  customNotes: z.string().max(2000).optional().default(""),
  name: z.string().trim().max(500).optional().default(""),
  phone: z.string().trim().max(80).optional().default(""),
  email: z.string().max(500).optional().or(z.literal("")).default(""),
  brief: z.string().max(3000).optional().default(""),
  website: z.string().max(0).optional().default(""),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Please submit a valid enquiry." }, { status: 400 });
  }

  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) {
    console.error("Enquiry validation failed:", JSON.stringify(parsed.error.issues.map(issue => ({
      field: issue.path.join("."),
      message: issue.message,
    }))));
    return NextResponse.json(
      { error: "We couldn’t complete your request just now. Please try again." },
      { status: 400 },
    );
  }

  const rawPhone = parsed.data.phone.trim();
  const compactPhone = rawPhone.replace(/[\s().-]/g, "");
  const phoneDigits = rawPhone.replace(/\D/g, "");
  const validPhone = /^\d{10}$/.test(phoneDigits)
    || (/^91\d{10}$/.test(phoneDigits) && !rawPhone.startsWith("+"))
    || /^\+[1-9]\d{7,14}$/.test(compactPhone);
  if (!validPhone) {
    return NextResponse.json(
      { error: "Enter a valid phone number with country code (e.g. +91 98765 43210 or +44 7700 900123)." },
      { status: 400 },
    );
  }

  const payload = {
    ...parsed.data,
    brief: [parsed.data.brief, parsed.data.deliveryInstructions ? "Delivery instructions: " + parsed.data.deliveryInstructions : ""]
      .filter(Boolean).join("\n\n").slice(0, 3000),
  };
  // Ensure every custom-cart line is represented in the saved hamper packages
  // with the same total quantity before persisting the enquiry.
  const cartQuantities = new Map<string, number>();
  for (const line of payload.cartItems) {
    cartQuantities.set(line.productId, (cartQuantities.get(line.productId) || 0) + line.quantity);
  }
  const packageQuantities = new Map<string, number>();
  for (const pkg of payload.giftPackages) {
    if (pkg.hamperType !== "custom") continue;
    for (const line of pkg.items) {
      packageQuantities.set(line.productId, (packageQuantities.get(line.productId) || 0) + line.quantity);
    }
    for (const line of pkg.addons) {
      if (!line.addonId) continue;
      packageQuantities.set(line.addonId, (packageQuantities.get(line.addonId) || 0) + line.quantity);
    }
  }
  const productIds = new Set([...cartQuantities.keys(), ...packageQuantities.keys()]);
  for (const productId of productIds) {
    if ((cartQuantities.get(productId) || 0) !== (packageQuantities.get(productId) || 0)) {
      return NextResponse.json(
        { error: "Your hamper quantities changed before checkout. Please review your cart and try again." },
        { status: 409 },
      );
    }
  }

  if (payload.deliveryDate && !/^\d{4}-\d{2}-\d{2}$/.test(payload.deliveryDate)) {
    return NextResponse.json({ error: "Please enter a valid delivery date." }, { status: 400 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("submit_enquiry", { p_payload: payload });
    if (error) {
      console.error("Supabase enquiry submission failed:", error.message);
      return NextResponse.json({ error: "We couldn't save your enquiry. Please try again." }, { status: 500 });
    }
    if (payload.giftPackages?.length) {
      const { error: packagesError } = await supabase.rpc("save_enquiry_gift_packages", {
        p_enquiry_id: data,
        p_packages: payload.giftPackages,
      });
      if (packagesError) {
        console.error("Saving gift packages failed:", packagesError.message);
        return NextResponse.json({ error: "Your enquiry was created, but we couldn't save its gift package details. Please contact us with reference " + data + "." }, { status: 500 });
      }
    }
    const { data: authResult } = await supabase.auth.getUser();
    if (payload.checkoutMode === "registered" && !authResult.user) {
      return NextResponse.json({ error: "Please sign in again to receive the registered-customer discount." }, { status: 401 });
    }
    if (payload.checkoutMode === "registered" && authResult.user) {
      const { error: accountError } = await supabase.rpc("attach_enquiry_customer_account", {
        p_enquiry_id: data,
      });
      if (accountError) {
        console.error("Attaching verified customer account failed:", accountError.message);
        return NextResponse.json({
          error: "Your mobile number could not be matched to this customer account. Please use the same number you verified or continue as a guest.",
        }, { status: 403 });
      }
    }
    return NextResponse.json({ ok: true, enquiryId: data }, { status: 201 });
  } catch (error) {
    console.error("Enquiry API configuration error:", error);
    return NextResponse.json({ error: "The enquiry service is not configured yet. Please try again later." }, { status: 503 });
  }
}
