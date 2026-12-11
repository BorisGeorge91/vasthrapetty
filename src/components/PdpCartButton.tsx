"use client";
import { useEffect, useState } from "react";
type Line={productId:string;quantity:number;hamperId?:string};
export default function PdpCartButton(){
 const [lines,setLines]=useState<Line[]>([]);
 const [open,setOpen]=useState(false);
 useEffect(()=>{
  const refresh=()=>{try{const raw=localStorage.getItem("vasthrapetty-cart");const parsed=raw?JSON.parse(raw):[];setLines(Array.isArray(parsed)?parsed.filter((x:any)=>x&&typeof x.productId==="string"&&Number.isInteger(x.quantity)&&x.quantity>0):[])}catch{setLines([])}};
  refresh();
  window.addEventListener("storage",refresh);
  window.addEventListener("vasthrapetty-cart-updated",refresh);
  window.addEventListener("pageshow",refresh);
  return()=>{window.removeEventListener("storage",refresh);window.removeEventListener("vasthrapetty-cart-updated",refresh);window.removeEventListener("pageshow",refresh)};
 },[]);
 const count=lines.reduce((n,line)=>n+line.quantity,0);
 return <div className="pdp-cart-wrap">
  <button type="button" className="cart-nav pdp-cart-nav" onClick={()=>setOpen(v=>!v)} aria-label={`Open shopping bag, ${count} items`}>
   <span className="cart-nav-icon-wrap"><svg className="cart-nav-icon" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 5h4l3.2 16.2a2 2 0 0 0 2 1.6h13.5a2 2 0 0 0 1.9-1.4L31 10H9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/><circle cx="13" cy="27" r="2" fill="currentColor"/><circle cx="25" cy="27" r="2" fill="currentColor"/></svg><span className="cart-nav-count">{count}</span></span><span className="cart-nav-label">Cart</span>
  </button>
  {open&&<div className="pdp-cart-popover" role="dialog" aria-label="Shopping bag">
   <div className="pdp-cart-popover-head"><strong>Your shopping bag</strong><button type="button" onClick={()=>setOpen(false)} aria-label="Close shopping bag">×</button></div>
   {count===0?<p>Your bag is currently empty.</p>:<><p>{count} item{count===1?"":"s"} in your bag</p><ul>{lines.map((line,index)=><li key={index}><span>{line.productId.startsWith("curated-hamper:")?"Ready-made hamper":line.productId.startsWith("custom-")?"Custom hamper item":"Catalogue item"}</span><b>× {line.quantity}</b></li>)}</ul></>}
   <a href="/#collection" onClick={()=>setOpen(false)}>Continue shopping</a>
  </div>}
 </div>;
}
