import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: product } = await supabase.from("products")
    .select("id,name,slug,description,price,currency,catalogue_type,is_out_of_stock,hero_badge,offer_ends_at,compare_at_price,product_images(storage_path,alt_text,display_order),categories(name)")
    .eq("slug", slug).eq("status", "published").maybeSingle();
  if (!product) notFound();
  const images = [...(product.product_images || [])].sort((a,b)=>a.display_order-b.display_order);
  const imageUrl = images[0] ? supabase.storage.from("product-images").getPublicUrl(images[0].storage_path).data.publicUrl : null;
  return <main className="detail-page">
    <header className="detail-header"><Link href="/" className="brand"><img className="brand-logo" src="/images/vasthrapetty-emblem.png" alt=""/> <span className="brand-wordmark">VASTHRAPETTY</span></Link><Link href="/#collection" className="text-link">← Back to collection</Link></header>
    <section className="detail-layout">
      <div className="detail-image">{imageUrl?<Image src={imageUrl} alt={images[0]?.alt_text || product.name} width={1200} height={1400} unoptimized priority/>:<div className="product-placeholder">{product.name}</div>}</div>
      <div className="detail-copy"><div className="eyebrow">{product.categories?.[0]?.name || "The collection"}</div><h1>{product.name}</h1>{product.hero_badge && <span className="hero-product-badge detail-badge">{product.hero_badge}</span>}<p className="detail-description">{product.description || "A considered piece from the Vasthrapetty collection."}</p><div className="detail-price">₹{Number(product.price).toLocaleString("en-IN")}</div>{product.compare_at_price && Number(product.compare_at_price)>Number(product.price) && <p className="detail-compare"><del>₹{Number(product.compare_at_price).toLocaleString("en-IN")}</del></p>}{product.offer_ends_at && new Date(product.offer_ends_at).getTime()>Date.now() && <p className="detail-offer">Limited-time offer · Ends {new Date(product.offer_ends_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})}</p>}{product.is_out_of_stock ? <p className="detail-unavailable">Currently out of stock</p> : <Link className="button" href="/#collection">Explore gifting options ↗</Link>}<p className="detail-note">Thoughtfully arranged. Made personal. Shared with care.</p></div>
    </section>
  </main>;
}
