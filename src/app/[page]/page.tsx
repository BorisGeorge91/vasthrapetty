import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const pages = {
  about: { title: "About Vasthrapetty", field: "about_content" },
  contact: { title: "Contact Us", field: "contact_content" },
  shipping: { title: "Shipping & Delivery", field: "shipping_content" },
  privacy: { title: "Privacy Policy", field: "privacy_content" },
  terms: { title: "Terms & Conditions", field: "terms_content" },
  refunds: { title: "Refund Policy", field: "refund_content" },
  cancellations: { title: "Cancellation Policy", field: "cancellation_content" },
} as const;
type PageKey = keyof typeof pages;
type Info = { business_name:string; contact_email:string; contact_phone:string; business_address:string; about_content:string; shipping_content:string; privacy_content:string; terms_content:string; refund_content:string; cancellation_content:string };
const defaults:Info={business_name:"Vasthrapetty",contact_email:"hello@vasthrapetty.example",contact_phone:"+91 00000 00000",business_address:"",about_content:"",shipping_content:"",privacy_content:"",terms_content:"",refund_content:"",cancellation_content:""};
export default async function BusinessPage({params}:{params:Promise<{page:string}>}) {
 const {page}=await params;
 if(!(page in pages))notFound();
 const key=page as PageKey, config=pages[key];
 let info:Info=defaults;
 try {const db=await createSupabaseServerClient();const {data}=await db.from("business_information").select("*").eq("id",true).maybeSingle();if(data)info={...defaults,...data};}catch(error){console.error("Business information unavailable:",error);}
 const content=key==="contact"? "For questions about products, orders, delivery or support, use the contact details below.":info[config.field as keyof Info];
 return <main className="business-page"><header className="business-page-header"><Link href="/" className="business-page-brand">{info.business_name.toUpperCase()}</Link><Link href="/" className="business-page-back">← Back to storefront</Link></header><article className="business-page-content"><div className="eyebrow">Vasthrapetty · Customer information</div><h1>{config.title}</h1>{key==="contact"?<div className="business-contact-details"><p><strong>Email</strong><a href={`mailto:${info.contact_email}`}>{info.contact_email}</a></p><p><strong>Phone / WhatsApp</strong><a href={`tel:${info.contact_phone.replace(/[^+\\d]/g,"")}`}>{info.contact_phone}</a></p>{info.business_address&&<p><strong>Business address</strong><span>{info.business_address}</span></p>}</div>:<div className="business-page-copy">{content.split(/\n\s*\n/).map((paragraph,i)=><p key={i}>{paragraph}</p>)}</div>}<div className="business-page-contact">Need help? <a href={`mailto:${info.contact_email}`}>{info.contact_email}</a> · <a href={`tel:${info.contact_phone.replace(/[^+\\d]/g,"")}`}>{info.contact_phone}</a></div></article><footer className="business-page-footer"><span>© {new Date().getFullYear()} {info.business_name}</span><Link href="/">Return to Vasthrapetty</Link></footer></main>;
}
