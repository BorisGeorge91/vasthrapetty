import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function CuratedHamperDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: hamper } = await supabase.from("curated_hampers")
    .select("id,name,slug,description,price,currency,curated_hamper_images(storage_path,alt_text,display_order),curated_hamper_components(component_type,quantity,products(name,description))")
    .eq("slug", slug).eq("status", "published").maybeSingle();
  if (!hamper) notFound();
  const images = [...(hamper.curated_hamper_images || [])].sort((a,b)=>a.display_order-b.display_order);
  const imageUrl = images[0] ? supabase.storage.from("product-images").getPublicUrl(images[0].storage_path).data.publicUrl : null;
  return <main className="detail-page">
    <header className="detail-header"><Link href="/" className="brand"><img className="brand-logo" src="/images/vasthrapetty-emblem.png" alt=""/> <span className="brand-wordmark">VASTHRAPETTY</span></Link><Link href="/#collection" className="text-link">← Back to collection</Link></header>
    <section className="detail-layout">
      <div className="detail-image">{imageUrl?<Image src={imageUrl} alt={images[0]?.alt_text || hamper.name} width={1200} height={1400} unoptimized priority/>:<div className="product-placeholder">{hamper.name}</div>}</div>
      <div className="detail-copy"><div className="eyebrow">Ready-made collection</div><h1>{hamper.name}</h1><p className="detail-description">{hamper.description || "A thoughtfully assembled gift from Vasthrapetty."}</p><div className="detail-price">₹{Number(hamper.price).toLocaleString("en-IN")}</div><h2>Inside this hamper</h2><ul className="detail-contents">{(hamper.curated_hamper_components || []).map((item,index)=><li key={index}>{item.products?.[0]?.name || "Selected piece"}{item.quantity>1?" × "+item.quantity:""}</li>)}</ul><Link className="button" href="/#collection">Choose this hamper ↗</Link><p className="detail-note">Thoughtfully arranged. Made personal. Shared with care.</p></div>
    </section>
  </main>;
}
