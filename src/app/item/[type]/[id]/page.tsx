import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import ProductDetailActions from "@/components/ProductDetailActions";
import PdpCartButton from "@/components/PdpCartButton";

type RouteProps = { params: Promise<{ type: string; id: string }> };

export default async function CatalogueItemPage({ params }: RouteProps) {
  const { type, id } = await params;
  if (!["product", "addon", "hamper"].includes(type)) notFound();
  const supabase = await createSupabaseServerClient();
  let nextItemHref: string | null = null;
  let item: {
    id: string; name: string; description: string | null; price: number; salePrice: number | null;
    currency: string; category: string; images: string[]; contents: string[];
  } | null = null;

  if (type === "hamper") {
    const { data, error } = await supabase.from("curated_hampers")
      .select("id,name,description,price,sale_price,currency,curated_hamper_images(storage_path,display_order),curated_hamper_components(component_type,quantity,products(name))")
      .eq("id", id).eq("status", "published").maybeSingle();
    if (error || !data) notFound();
    const row = data as unknown as {
      id:string; name:string; description:string|null; price:number; sale_price:number|null; currency:string|null;
      curated_hamper_images:{storage_path:string;display_order:number}[];
      curated_hamper_components:{component_type:string;quantity:number;products:{name:string}|null}[];
    };
    const { data: orderedHampers } = await supabase.from("curated_hampers").select("id").eq("status","published").order("created_at",{ascending:false});
    const hamperIds=(orderedHampers||[]).map(entry=>entry.id);
    const hamperIndex=hamperIds.indexOf(id);
    if(hamperIndex>=0 && hamperIndex<hamperIds.length-1) nextItemHref="/item/hamper/"+hamperIds[hamperIndex+1];
    item = {
      id:row.id,name:row.name,description:row.description,price:Number(row.price),
      salePrice:row.sale_price==null?null:Number(row.sale_price),currency:row.currency||"INR",category:"Ready-made hamper",
      images:[...(row.curated_hamper_images||[])].sort((a,b)=>a.display_order-b.display_order).map(image=>supabase.storage.from("product-images").getPublicUrl(image.storage_path).data.publicUrl),
      contents:(row.curated_hamper_components||[]).map(component=>(component.products?.name||"Catalogue item")+(component.quantity>1?" × "+component.quantity:"")),
    };
  } else {
    const { data, error } = await supabase.from("products")
      .select("id,name,description,price,sale_price,currency,catalogue_type,categories(name),product_images(storage_path,display_order)")
      .eq("id",id).eq("status","published").eq("catalogue_type",type).maybeSingle();
    if(error||!data) notFound();
    const row=data as unknown as {
      id:string;name:string;description:string|null;price:number;sale_price:number|null;currency:string|null;catalogue_type:string;
      categories:{name:string}|null;product_images:{storage_path:string;display_order:number}[];
    };
    const { data: orderedItems } = await supabase.from("products").select("id").eq("status","published").eq("catalogue_type",type).order("created_at",{ascending:false});
    const itemIds=(orderedItems||[]).map(entry=>entry.id);
    const itemIndex=itemIds.indexOf(id);
    if(itemIndex>=0 && itemIndex<itemIds.length-1) nextItemHref="/item/"+type+"/"+itemIds[itemIndex+1];
    item={
      id:row.id,name:row.name,description:row.description,price:Number(row.price),
      salePrice:row.sale_price==null?null:Number(row.sale_price),currency:row.currency||"INR",
      category:type==="addon"?"Optional add-on":row.categories?.name||"The collection",contents:[],
      images:[...(row.product_images||[])].sort((a,b)=>a.display_order-b.display_order).map(image=>supabase.storage.from("product-images").getPublicUrl(image.storage_path).data.publicUrl),
    };
  }
  if(!item) notFound();
  const discounted=item.salePrice!=null&&item.salePrice>0&&item.salePrice<item.price;
  const percent=discounted?Math.round((1-item.salePrice!/item.price)*100):0;
  return <><header className="site-header pdp-site-header"><Link className="brand" href="/" aria-label="Vasthrapetty home"><img className="brand-logo" src="/images/vasthrapetty-emblem.png" alt="" /><span className="brand-wordmark">VASTHRAPETTY</span></Link><nav><Link href={`/?catalogue=${type === "hamper" ? "curated" : "custom"}#collection`}>Back to collection</Link><PdpCartButton/><Link href="/admin">Admin ↗</Link></nav></header><main className="pdp-page">
    <div className="pdp-breadcrumb"><Link href={`/?catalogue=${type === "hamper" ? "curated" : "custom"}#collection`}>The collection</Link><span>/</span><span>{item.category}</span></div>
    <div className="pdp-layout">
      <div className="pdp-gallery">
        {item.images.length?item.images.map((src,index)=><div className="pdp-image" key={src}><Image src={src} alt={item!.name+" · image "+(index+1)} width={1100} height={1100} unoptimized priority={index===0}/></div>):<div className="pdp-image pdp-placeholder">{item.name}</div>}
      </div>
      <section className="pdp-details">
        <div className="eyebrow">{item.category}</div>
        <h1>{item.name}</h1>
        {item.description&&<p className="pdp-description">{item.description}</p>}
        <div className="pdp-price"><strong>₹{(discounted?item.salePrice!:item.price).toLocaleString("en-IN")}</strong>{discounted&&<div className="pdp-mrp">M.R.P.: <s>₹{item.price.toLocaleString("en-IN")}</s> <b>({percent}% off)</b></div>}</div>
        {item.contents.length>0&&<div className="pdp-contents"><h2>What's inside</h2><ul>{item.contents.map((content,index)=><li key={index}>{content}</li>)}</ul></div>}
        <ProductDetailActions itemId={item.id} type={type as "product"|"addon"|"hamper"} name={item.name} price={item.price} salePrice={item.salePrice}/>
        <div className="pdp-navigation"><Link className="pdp-back-button" href={`/?catalogue=${type === "hamper" ? "curated" : "custom"}#collection`}>← Back to listing</Link>{nextItemHref ? <Link className="pdp-next-button" href={nextItemHref}>Next item <span>→</span></Link> : <span className="pdp-next-end">You’re viewing the last item</span>}</div>
        <p className="pdp-note">{type==="hamper"?"A ready-made hamper, thoughtfully assembled and ready to gift.":"Add this item to your hamper and personalise it for your recipient."}</p>
      </section>
    </div>
  </main></>;
}
