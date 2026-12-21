import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const env = (name: string) => Deno.env.get(name) ?? "";
const supabaseHeaders = () => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), "content-type": "application/json" });
const rpc = (name: string, body: unknown) => fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + name, { method: "POST", headers: supabaseHeaders(), body: JSON.stringify(body) });
const cashfreeHeaders = () => ({ "x-client-id": env("CASHFREE_APP_ID"), "x-client-secret": env("CASHFREE_SECRET_KEY"), "x-api-version": "2025-01-01", accept: "application/json", "content-type": "application/json" });
const internalOk = (req: Request) => !!env("VASTHRAPETTY_INTERNAL_SECRET") && req.headers.get("x-internal-secret") === env("VASTHRAPETTY_INTERNAL_SECRET");
const validConfig = () => !!env("CASHFREE_APP_ID") && !!env("CASHFREE_SECRET_KEY") && env("CASHFREE_ENVIRONMENT") === "sandbox" && !!env("SUPABASE_URL") && !!env("SUPABASE_SERVICE_ROLE_KEY");

Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"Method not allowed."},405);
 if(!internalOk(req))return json({error:"Unauthorized."},401);
 if(!validConfig())return json({error:"Cashfree verification function secrets are not configured."},503);
 let body:{orderId?:string};try{body=await req.json()}catch{return json({error:"Invalid payment reference."},400)}
 if(!body.orderId||!/^[a-zA-Z0-9_-]{3,45}$/.test(body.orderId))return json({error:"Invalid payment reference."},400);
 try{const base="https://sandbox.cashfree.com/pg/orders/"+encodeURIComponent(body.orderId),headers=cashfreeHeaders();
 const or=await fetch(base,{headers}),order=await or.json().catch(()=>null);if(!or.ok||!order)return json({error:"We couldn't verify this payment with Cashfree yet."},502);
 const pr=await fetch(base+"/payments",{headers}),raw=pr.ok?await pr.json().catch(()=>[]):[],payments=Array.isArray(raw)?raw:[];
 const success=payments.find((p:{payment_status?:string})=>p.payment_status==="SUCCESS"),pending=payments.some((p:{payment_status?:string})=>p.payment_status==="PENDING"),failed=payments.some((p:{payment_status?:string})=>["FAILED","USER_DROPPED","CANCELLED"].includes(p.payment_status||""));
 const status=order.order_status==="PAID"||success?"succeeded":pending?"pending":failed||order.order_status==="EXPIRED"?"failed":"pending",paymentId=success?.cf_payment_id||payments[payments.length-1]?.cf_payment_id||null;
 const saved=await rpc("record_cashfree_payment_update",{p_order_id:body.orderId,p_payment_id:paymentId==null?null:String(paymentId),p_status:status,p_signature_verified:true});
 if(!saved.ok)return json({error:"The payment was verified but its status could not be saved."},500);
 return json({ok:true,status,orderId:body.orderId,message:status==="succeeded"?"Your test payment was successful.":status==="failed"?"The payment was not completed. Your enquiry is still saved.":"Cashfree is still processing this payment. You can refresh this page shortly."});
 }catch(e){console.error("Cashfree verify failed",e);return json({error:"Payment verification is temporarily unavailable."},503)}
});