"use client";
export default function ProductDetailActions({itemId,type}:{itemId:string;type:"product"|"addon"|"hamper"}) {
  const href=type==="hamper"?"/?addToCart=curated-hamper:"+encodeURIComponent(itemId):"/?addToHamper="+encodeURIComponent(itemId)+"#collection";
  return <a className="button pdp-add-button" href={href}>{type==="hamper"?"Add to cart":"Add to hamper"} <span>＋</span></a>;
}
