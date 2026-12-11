"use client";
import { useEffect, useMemo, useState } from "react";

type CartLine = { productId:string; quantity:number; hamperId?:string };
type Props = { itemId:string; type:"product"|"addon"|"hamper"; name:string; price:number; salePrice:number|null };
const CART_KEY="vasthrapetty-cart";
const PDP_HAMPER_KEY="vasthrapetty-pdp-hamper-id";
const CART_EVENT="vasthrapetty-cart-updated";

export default function ProductDetailActions({itemId,type,name,price,salePrice}:Props) {
  const [cart,setCart]=useState<CartLine[]>([]);
  const [ready,setReady]=useState(false);
  const productId=type==="hamper"?"curated-hamper:"+itemId:itemId;
  const effectivePrice=salePrice!=null&&salePrice>0&&salePrice<price?salePrice:price;
  const quantity=useMemo(()=>cart.filter(line=>line.productId===productId).reduce((sum,line)=>sum+line.quantity,0),[cart,productId]);

  useEffect(()=>{
    const refresh=()=>{
      try { const saved=localStorage.getItem(CART_KEY); if(saved){const parsed=JSON.parse(saved);if(Array.isArray(parsed))setCart(parsed);} }
      catch { localStorage.removeItem(CART_KEY); }
    };
    refresh();setReady(true);
    window.addEventListener(CART_EVENT,refresh);
    window.addEventListener("pageshow",refresh);
    return()=>{window.removeEventListener(CART_EVENT,refresh);window.removeEventListener("pageshow",refresh)};
  },[]);

  function commit(next:CartLine[]){
    localStorage.setItem(CART_KEY,JSON.stringify(next));
    setCart(next);
    window.dispatchEvent(new CustomEvent(CART_EVENT,{detail:next}));
  }
  function changeQuantity(delta:number){
    if(type==="hamper"){
      const next=[...cart];
      if(delta>0){
        if(quantity>=20)return;
        next.push({productId,quantity:1,hamperId:crypto.randomUUID()});
      } else {
        let index=-1;
        for(let i=next.length-1;i>=0;i--)if(next[i].productId===productId){index=i;break;}
        if(index>=0)next.splice(index,1);
      }
      commit(next);
      return;
    }
    const next=[...cart];
    let hamperId=localStorage.getItem(PDP_HAMPER_KEY);
    if(!hamperId){hamperId=crypto.randomUUID();localStorage.setItem(PDP_HAMPER_KEY,hamperId);}
    const index=next.findIndex(line=>line.productId===productId&&line.hamperId===hamperId);
    if(delta>0){
      if(quantity>=20)return;
      if(index>=0)next[index]={...next[index],quantity:Math.min(20,next[index].quantity+1)};
      else next.push({productId,quantity:1,hamperId});
    } else if(index>=0){
      if(next[index].quantity<=1)next.splice(index,1);
      else next[index]={...next[index],quantity:next[index].quantity-1};
    }
    commit(next);
  }

  if(!ready)return <button type="button" className="button pdp-add-button" disabled>Loading bag…</button>;
  return <div className="pdp-shopping-actions">
    {quantity===0
      ? <button type="button" className="button pdp-add-button" onClick={()=>changeQuantity(1)}>{type==="hamper"?"Add to cart":"Add to hamper"} <span>＋</span></button>
      : <div className="pdp-quantity-control" aria-label={name+" quantity"}>
          <button type="button" onClick={()=>changeQuantity(-1)} aria-label={"Decrease "+name+" quantity"}>−</button>
          <span>{quantity}</span>
          <button type="button" onClick={()=>changeQuantity(1)} aria-label={"Increase "+name+" quantity"} disabled={quantity>=20}>＋</button>
        </div>}
    {quantity>0&&<div className="pdp-quantity-summary" role="status" aria-live="polite">
      <span>{type==="hamper"?"In your shopping bag":"In your hamper"}</span>
      <strong>{quantity} × ₹{effectivePrice.toLocaleString("en-IN")}</strong>
      <b>₹{(quantity*effectivePrice).toLocaleString("en-IN")}</b>
    </div>}
  </div>;
}
