import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const env = (name: string) => Deno.env.get(name) ?? "";
const supabaseHeaders = () => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), "content-type": "application/json" });
const rpc = (name: string, body: unknown) => fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + name, { method: "POST", headers: supabaseHeaders(), body: JSON.stringify(body) });
const cashfreeHeaders = () => ({ "x-client-id": env("CASHFREE_APP_ID"), "x-client-secret": env("CASHFREE_SECRET_KEY"), "x-api-version": "2025-01-01", accept: "application/json", "content-type": "application/json" });
const internalOk = (req: Request) => !!env("VASTHRAPETTY_INTERNAL_SECRET") && req.headers.get("x-internal-secret") === env("VASTHRAPETTY_INTERNAL_SECRET");
const validConfig = () => !!env("CASHFREE_APP_ID") && !!env("CASHFREE_SECRET_KEY") && env("CASHFREE_ENVIRONMENT") === "sandbox" && !!env("SUPABASE_URL") && !!env("SUPABASE_SERVICE_ROLE_KEY");

Deno.serve(async (req: Request) => {
 if(req.method!=="POST") return json({error:"Method not allowed."},405);
 if(!internalOk(req)) return json({error:"Unauthorized."},401);
 if(!validConfig()) return json({error:"Cashfree sandbox function secrets are not configured."},503);
 let body:{enquiryId?:string}; try{body=await req.json()}catch{return json({error:"Invalid checkout request."},400)}
 if(!body.enquiryId||!/^[0-9a-f-]{36}$/i.test(body.enquiryId)) return json({error:"Invalid enquiry reference."},400);
 try {
  const cr=await rpc("get_cashfree_checkout_context",{p_enquiry_id:body.enquiryId}); const rows=await cr.json();
  if(!cr.ok||!Array.isArray(rows)||!rows.length) return json({error:"We couldn't verify the order total. Please contact Vasthrapetty."},400);
  const c=rows[0], amount=Number(c.amount), rawPhone=String(c.customer_phone||"").trim(), compactPhone=rawPhone.replace(/[\\s().-]/g,""), digits=rawPhone.replace(/\D/g,"");
  // Cashfree accepts a leading '+' to identify an international phone number.
  // Keep domestic Indian numbers in the existing 10-digit format.
  const phone = /^\d{10}$/.test(digits) ? digits
    : /^91\d{10}$/.test(digits) && !rawPhone.startsWith("+") ? digits.slice(2)
    : /^\+[1-9]\d{7,14}$/.test(compactPhone) ? compactPhone : "";
  if(!Number.isFinite(amount)||amount<=0) return json({error:"This order does not have a payable product total."},400);
  if(!phone) return json({error:"Please enter a valid phone number with its country code (for example, +44 7700 900123)."},400);
  const orderId="vp_"+crypto.randomUUID().replace(/-/g,""), origin=req.headers.get("x-app-base-url")||env("APP_BASE_URL");
  if(!origin.startsWith("https://")) return json({error:"Application base URL is not configured."},503);
  const gateway=await fetch("https://sandbox.cashfree.com/pg/orders",{method:"POST",headers:cashfreeHeaders(),body:JSON.stringify({order_id:orderId,order_amount:Number(amount.toFixed(2)),order_currency:"INR",customer_details:{customer_id:"vp_"+body.enquiryId.replace(/-/g,"").slice(0,24),customer_name:String(c.customer_name||"Vasthrapetty Customer").slice(0,100),customer_email:c.customer_email||undefined,customer_phone:phone},order_meta:{return_url:origin.replace(/\/+$/,"")+"/payment/return?order_id={order_id}",notify_url:env("SUPABASE_URL")+"/functions/v1/cashfree-webhook"},order_note:"Vasthrapetty test checkout"})});
  const cf=await gateway.json().catch(()=>null); if(!gateway.ok||!cf?.payment_session_id) return json({error:"Cashfree couldn't start checkout. Please try again."},502);
  const ledger=await rpc("create_cashfree_payment",{p_enquiry_id:body.enquiryId,p_amount:Number(amount.toFixed(2)),p_order_id:orderId});
  if(!ledger.ok) return json({error:"The payment session was created but couldn't be recorded. Please contact Vasthrapetty before retrying."},500);
  return json({ok:true,orderId,paymentSessionId:cf.payment_session_id,amount:Number(amount.toFixed(2)),currency:"INR",environment:"sandbox"});
 } catch(e){console.error("Cashfree create-order failed",e);return json({error:"Cashfree test checkout is temporarily unavailable."},503)}
});