"use client";
import { useEffect, useMemo, useState } from "react";

type CartLine = { productId:string; quantity:number; hamperId?:string };
type Props = {
  itemId:string;
  type:"product"|"addon"|"hamper";
  name:string;
  price:number;
  salePrice:number|null;
};

const CART_KEY="vasthrapetty-cart";
const PDP_HAMPER_KEY="vasthrapetty-pdp-hamper-id";

export default function ProductDetailActions({itemId,type,name,price,salePrice}:Props) {
  const [cart,setCart]=useState<CartLine[]>([]);
  const [added,setAdded]=useState(false);
  const [ready,setReady]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    try {
      const saved=localStorage.getItem(CART_KEY);
      if(saved){const parsed=JSON.parse(saved);if(Array.isArray(parsed))setCart(parsed);}
    } catch { localStorage.removeItem(CART_KEY); }
    setReady(true);
  },[]);
  const productId=type==="hamper"?"curated-hamper:"+itemId:itemId;
  const lineCount=cart.reduce((sum,line)=>sum+line.quantity,0);
  const effectivePrice=salePrice!=null&&salePrice>0&&salePrice<price?salePrice:price;
  const itemTotal=useMemo(()=>cart.filter(line=>line.productId===productId).reduce((sum,line)=>sum+line.quantity,0),[cart,productId]);
  function addItem(){
    const next=[...cart];
    if(type==="hamper"){
      next.push({productId,quantity:1,hamperId:crypto.randomUUID()});
      setMessage("Ready-made hamper added to your shopping bag.");
    } else {
      let hamperId=localStorage.getItem(PDP_HAMPER_KEY);
      if(!hamperId){hamperId=crypto.randomUUID();localStorage.setItem(PDP_HAMPER_KEY,hamperId);}
      const existing=next.find(line=>line.productId===productId&&line.hamperId===hamperId);
      if(existing)existing.quantity=Math.min(20,existing.quantity+1);
      else next.push({productId,quantity:1,hamperId});
      setMessage("Added to your hamper. You can keep browsing and add more items.");
    }
    localStorage.setItem(CART_KEY,JSON.stringify(next));
    setCart(next);
    window.dispatchEvent(new CustomEvent("vasthrapetty-cart-updated",{detail:next}));
    setAdded(true);
  }
  if(!ready)return <button type="button" className="button pdp-add-button" disabled>Loading bag…</button>;
  return <div className="pdp-shopping-actions">
    <button type="button" className="button pdp-add-button" onClick={addItem}>{type==="hamper"?"Add to cart":"Add to hamper"} <span>＋</span></button>
    {added&&<div className="pdp-added-panel" role="status" aria-live="polite">
      <div className="pdp-added-heading"><span className="pdp-added-check">✓</span><div><strong>{message}</strong><small>Your shopping bag · {lineCount} item{lineCount===1?"":"s"}</small></div></div>
      <div className="pdp-added-item"><span>{name}</span><strong>₹{effectivePrice.toLocaleString("en-IN")}</strong></div>
      <div className="pdp-added-footer"><span>Item quantity in bag</span><b>{type==="hamper"?itemTotal:cart.filter(line=>line.hamperId===localStorage.getItem(PDP_HAMPER_KEY)).reduce((sum,line)=>sum+line.quantity,0)}</b></div>
    </div>}
  </div>;
}
