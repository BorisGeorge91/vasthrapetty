import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const env = (name: string) => Deno.env.get(name) ?? "";
const supabaseHeaders = () => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), "content-type": "application/json" });
const rpc = (name: string, body: unknown) => fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + name, { method: "POST", headers: supabaseHeaders(), body: JSON.stringify(body) });
const cashfreeHeaders = () => ({ "x-client-id": env("CASHFREE_APP_ID"), "x-client-secret": env("CASHFREE_SECRET_KEY"), "x-api-version": "2025-01-01", accept: "application/json", "content-type": "application/json" });
const internalOk = (req: Request) => !!env("VASTHRAPETTY_INTERNAL_SECRET") && req.headers.get("x-internal-secret") === env("VASTHRAPETTY_INTERNAL_SECRET");
const validConfig = () => !!env("CASHFREE_APP_ID") && !!env("CASHFREE_SECRET_KEY") && env("CASHFREE_ENVIRONMENT") === "sandbox" && !!env("SUPABASE_URL") && !!env("SUPABASE_SERVICE_ROLE_KEY");

const verifySignature=async(secret:string,timestamp:string,raw:string,signature:string)=>{const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const signed=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(timestamp+raw));let binary="";new Uint8Array(signed).forEach(b=>binary+=String.fromCharCode(b));return btoa(binary)===signature};
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"Method not allowed."},405);
 if(!validConfig())return json({error:"Cashfree webhook is not configured."},503);
 const raw=await req.text(),sig=req.headers.get("x-webhook-signature")||"",ts=req.headers.get("x-webhook-timestamp")||"";
 if(!raw||!sig||!ts||!await verifySignature(env("CASHFREE_SECRET_KEY"),ts,raw,sig))return json({error:"Webhook signature verification failed."},401);
 try{const p=JSON.parse(raw),orderId=p.data?.order?.order_id,paymentId=p.data?.payment?.cf_payment_id,ps=String(p.data?.payment?.payment_status||"").toUpperCase();
 if(!orderId||!/^[a-zA-Z0-9_-]{3,45}$/.test(orderId))return json({error:"Webhook order reference is missing."},400);
 const status=ps==="SUCCESS"?"succeeded":["FAILED","USER_DROPPED","CANCELLED"].includes(ps)?"failed":"pending";
 const saved=await rpc("record_cashfree_payment_update",{p_order_id:orderId,p_payment_id:paymentId==null?null:String(paymentId),p_status:status,p_signature_verified:true});
 if(!saved.ok)return json({error:"Payment update could not be recorded."},500);return json({ok:true});
 }catch(e){console.error("Cashfree webhook failed",e);return json({error:"Webhook processing failed."},500)}
});