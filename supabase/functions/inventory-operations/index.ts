import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const expectedSecret = Deno.env.get("VASTHRAPETTY_INTERNAL_SECRET") ?? "";
  const suppliedSecret = req.headers.get("x-internal-secret") ?? "";
  if (!expectedSecret || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ error: "Unauthorized." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Supabase function environment is incomplete.");
    return json({ error: "Inventory service is not configured." }, 503);
  }

  let body: { action?: string; enquiryId?: string; reservationId?: string; paymentId?: string; providerOrderId?: string; paymentSessionId?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {


    if (body.action === "payment_context") {
      if (!body.paymentId || !uuidPattern.test(body.paymentId)) return json({ error: "A valid paymentId is required." }, 400);
      const { data: payment, error: paymentError } = await supabase.from("payments")
        .select("id, enquiry_id, amount, currency, provider, status")
        .eq("id", body.paymentId).eq("provider", "cashfree").maybeSingle();
      if (paymentError || !payment) return json({ error: "Payment record not found." }, 404);
      const { data: enquiry, error: enquiryError } = await supabase.from("enquiries")
        .select("customer_id").eq("id", payment.enquiry_id).maybeSingle();
      if (enquiryError || !enquiry) return json({ error: "Order details not found." }, 404);
      const { data: customer } = await supabase.from("customers")
        .select("full_name, whatsapp_number, email").eq("id", enquiry.customer_id).maybeSingle();
      return json({ ok: true, payment, customer: customer ?? {} });
    }

    if (body.action === "payment_succeeded") {
      if (!body.providerOrderId || typeof body.providerOrderId !== "string" || !body.providerOrderId.length) {
        return json({ error: "A provider order ID is required." }, 400);
      }
      const { data: payment, error: lookupError } = await supabase.from("payments")
        .select("id, status, metadata").eq("provider_order_id", body.providerOrderId)
        .eq("provider", "cashfree").maybeSingle();
      if (lookupError || !payment) return json({ error: "Payment record not found." }, 404);
      if (payment.status === "succeeded") return json({ ok: true, alreadySucceeded: true });
      const { error: updateError } = await supabase.from("payments")
        .update({ status: "succeeded", provider_payment_id: body.paymentId ?? null, provider_signature_verified: true, paid_at: new Date().toISOString() })
        .eq("id", payment.id);
      if (updateError) return json({ error: "Could not update payment status." }, 500);
      const reservationId = (payment.metadata as Record<string, unknown>)?.reservation_id;
      if (typeof reservationId === "string" && uuidPattern.test(reservationId)) {
        const { error: commitError } = await supabase.rpc("commit_enquiry_inventory", {
          p_reservation_id: reservationId, p_payment_id: payment.id,
        });
        if (commitError) {
          console.error("Payment succeeded but inventory commit failed:", commitError.message);
          return json({ error: "Payment is verified, but inventory confirmation needs attention.", paymentId: payment.id }, 500);
        }
      }
      await supabase.from("enquiries").update({ order_stage: "payment_received" }).eq("id", payment.enquiry_id);
      return json({ ok: true, paymentId: payment.id });
    }

    if (body.action === "prepare_checkout") {
      if (!body.enquiryId || !uuidPattern.test(body.enquiryId)) {
        return json({ error: "A valid enquiryId is required." }, 400);
      }

      const { data: packages, error: packageError } = await supabase
        .from("gift_packages")
        .select("id, hamper_type, hamper_price_snapshot")
        .eq("enquiry_id", body.enquiryId);
      if (packageError || !packages?.length) {
        console.error("Checkout package lookup failed:", packageError?.message ?? "No packages");
        return json({ error: "The order has no saved gift packages." }, 422);
      }

      const packageIds = packages.map((item) => item.id);
      const [{ data: items, error: itemsError }, { data: addons, error: addonsError }] = await Promise.all([
        supabase.from("gift_package_items").select("gift_package_id, unit_price_snapshot, quantity").in("gift_package_id", packageIds),
        supabase.from("gift_package_addons").select("gift_package_id, addon_product_id, unit_price_snapshot, quantity").in("gift_package_id", packageIds),
      ]);
      if (itemsError || addonsError) {
        console.error("Checkout line lookup failed:", itemsError?.message ?? addonsError?.message);
        return json({ error: "Could not calculate the order total." }, 500);
      }

      let amount = 0;
      for (const pkg of packages) {
        if (pkg.hamper_type === "curated") {
          const price = Number(pkg.hamper_price_snapshot);
          if (!Number.isFinite(price) || price < 0) return json({ error: "A curated hamper has an invalid saved price." }, 422);
          amount += price;
        } else {
          for (const item of (items ?? []).filter((line) => line.gift_package_id === pkg.id)) {
            const price = Number(item.unit_price_snapshot);
            const quantity = Number(item.quantity);
            if (!Number.isFinite(price) || price < 0 || !Number.isInteger(quantity) || quantity < 1) {
              return json({ error: "A custom hamper contains an invalid item price or quantity." }, 422);
            }
            amount += price * quantity;
          }
          for (const addon of (addons ?? []).filter((line) => line.gift_package_id === pkg.id)) {
            if (!addon.addon_product_id || addon.unit_price_snapshot === null) {
              return json({ error: "A custom add-on is missing a catalogue price. Please remove it and add it again." }, 422);
            }
            const price = Number(addon.unit_price_snapshot);
            const quantity = Number(addon.quantity);
            if (!Number.isFinite(price) || price < 0 || !Number.isInteger(quantity) || quantity < 1) {
              return json({ error: "A custom hamper contains an invalid add-on price or quantity." }, 422);
            }
            amount += price * quantity;
          }
        }
      }

      if (!Number.isFinite(amount) || amount <= 0) return json({ error: "The order total must be greater than zero." }, 422);
      const roundedAmount = Math.round(amount * 100) / 100;

      const { data: reservationId, error: reservationError } = await supabase.rpc("reserve_enquiry_inventory", {
        p_enquiry_id: body.enquiryId,
      });
      if (reservationError) {
        console.error("Checkout reservation failed:", reservationError.message);
        return json({ error: reservationError.message }, 409);
      }

      const { data: payment, error: paymentError } = await supabase
        .from("payments")
        .insert({ enquiry_id: body.enquiryId, amount: roundedAmount, currency: "INR", provider: "cashfree", status: "created", metadata: { reservation_id: reservationId } })
        .select("id")
        .single();
      if (paymentError || !payment) {
        await supabase.rpc("release_enquiry_inventory", { p_reservation_id: reservationId });
        console.error("Payment record creation failed:", paymentError?.message);
        return json({ error: "Could not prepare the payment record." }, 500);
      }

      const { error: linkError } = await supabase
        .from("inventory_reservations")
        .update({ payment_id: payment.id })
        .eq("id", reservationId);
      if (linkError) {
        await supabase.from("payments").delete().eq("id", payment.id);
        await supabase.rpc("release_enquiry_inventory", { p_reservation_id: reservationId });
        console.error("Reservation linking failed:", linkError.message);
        return json({ error: "Could not link the payment to the stock reservation." }, 500);
      }

      return json({ ok: true, reservationId, paymentId: payment.id, amount: roundedAmount, currency: "INR" });
    }

    if (body.action === "attach_order") {
      if (!body.paymentId || !uuidPattern.test(body.paymentId) || !body.providerOrderId || !body.paymentSessionId) {
        return json({ error: "Payment ID, provider order ID and payment session ID are required." }, 400);
      }
      const { data: existing, error: existingError } = await supabase
        .from("payments").select("metadata").eq("id", body.paymentId).eq("provider", "cashfree").maybeSingle();
      if (existingError || !existing) return json({ error: "Payment record not found." }, 404);
      const { data, error } = await supabase
        .from("payments")
        .update({ provider_order_id: body.providerOrderId, status: "pending", metadata: { ...(existing.metadata as Record<string, unknown>), cashfree_payment_session_id: body.paymentSessionId } })
        .eq("id", body.paymentId)
        .eq("provider", "cashfree")
        .in("status", ["created", "pending"])
        .select("id")
        .maybeSingle();
      if (error || !data) {
        console.error("Cashfree order attachment failed:", error?.message ?? "Payment not found");
        return json({ error: "Could not attach the Cashfree order." }, 409);
      }
      return json({ ok: true });
    }

    if (body.action === "reserve") {
      if (!body.enquiryId || !uuidPattern.test(body.enquiryId)) {
        return json({ error: "A valid enquiryId is required." }, 400);
      }
      const { data, error } = await supabase.rpc("reserve_enquiry_inventory", {
        p_enquiry_id: body.enquiryId,
      });
      if (error) {
        console.error("Inventory reservation failed:", error.message);
        return json({ error: error.message }, 409);
      }
      return json({ ok: true, reservationId: data });
    }

    if (body.action === "commit") {
      if (!body.reservationId || !uuidPattern.test(body.reservationId) ||
          !body.paymentId || !uuidPattern.test(body.paymentId)) {
        return json({ error: "Valid reservationId and paymentId are required." }, 400);
      }
      const { data, error } = await supabase.rpc("commit_enquiry_inventory", {
        p_reservation_id: body.reservationId,
        p_payment_id: body.paymentId,
      });
      if (error) {
        console.error("Inventory commit failed:", error.message);
        return json({ error: error.message }, 409);
      }
      return json({ ok: true, committed: data });
    }

    if (body.action === "release") {
      if (!body.reservationId || !uuidPattern.test(body.reservationId)) {
        return json({ error: "A valid reservationId is required." }, 400);
      }
      const { data, error } = await supabase.rpc("release_enquiry_inventory", {
        p_reservation_id: body.reservationId,
      });
      if (error) {
        console.error("Inventory release failed:", error.message);
        return json({ error: error.message }, 409);
      }
      return json({ ok: true, released: data });
    }

    return json({ error: "Unsupported inventory action." }, 400);
  } catch (error) {
    console.error("Inventory function error:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Inventory operation failed." }, 500);
  }
});
