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

  let body: { action?: string; enquiryId?: string; reservationId?: string; paymentId?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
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
