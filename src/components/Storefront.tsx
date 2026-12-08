"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  categoryName: string | null;
  imageUrl: string | null;
};
type CartLine = { productId: string; quantity: number };
type GiftPackageDraft = {
  id: string;
  recipientName: string;
  occasion: string;
  deliveryDate: string;
  deliveryAddress: string;
  deliveryPostcode: string;
  deliveryLat: number | null;
  deliveryLon: number | null;
  deliveryInstructions: string;
  recipientMessage: string;
  notes: string;
  items: CartLine[];
  addons: string[];
};
type AddressSuggestion = { placeId: string; text: string };
type AddressDetails = {
  placeId: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  postcode: string;
};
type EnquiryData = {
  deliveryDate: string; city: string; pin: string;
  deliveryLat: number | null; deliveryLon: number | null; deliveryPlaceId: string;
  deliveryInstructions: string; occasion: string;
  recipientBrief: string; selectedProduct: string; cartItems: CartLine[]; addons: string[];
  customNotes: string; name: string; phone: string; email: string; brief: string;
};
const blank: EnquiryData = {
  deliveryDate:"", city:"", pin:"", deliveryLat:null, deliveryLon:null,
  deliveryPlaceId:"", deliveryInstructions:"", occasion:"", recipientBrief:"", selectedProduct:"", cartItems:[], addons:[], customNotes:"",
  name:"", phone:"", email:"", brief:"",
};
const steps = ["Delivery details","Occasion","Curate your hamper","Your details"];
const addonGroups = [
  {title:"Words & wishes",items:["Birthday cards","Wedding wish cards","Anniversary messages","Personalized handwritten notes","Custom quotes or messages","Occasion-specific greeting cards"]},
  {title:"Jewellery & keepsakes",items:["Matching bangles","Small gold or silver chain","Earrings / Jhumkas","Bindi","Watches","Perfume (including mini perfumes)"]},
  {title:"Personalised keepsake",items:["Custom photo engraving on a wooden plaque"]},
];

export default function Storefront({ products }: { products: Product[] }) {
  const [step,setStep] = useState(0);
  const [form,setForm] = useState<EnquiryData>(blank);
  const [suggestions,setSuggestions] = useState<AddressSuggestion[]>([]);
  const [submitting,setSubmitting] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState(false);
  const [demoPaymentStatus,setDemoPaymentStatus] = useState<"ready"|"failed"|"paid">("ready");
  const [submittedEnquiryId,setSubmittedEnquiryId] = useState("");
  const [submittedAmount,setSubmittedAmount] = useState(0);
  const [paymentBusy,setPaymentBusy] = useState(false);
  const [paymentError,setPaymentError] = useState("");
  const [cart,setCart] = useState<CartLine[]>([]);
  const [giftPackages,setGiftPackages] = useState<GiftPackageDraft[]>([]);
  const [cartOpen,setCartOpen] = useState(false);
  const [cartReady,setCartReady] = useState(false);
  const [addressBusy,setAddressBusy] = useState(false);
  const [addressError,setAddressError] = useState("");
  const addressSessionToken = useRef<string | null>(null);
  const cartProducts = useMemo(()=>cart.map(line=>({ ...line, product: products.find(p=>p.id===line.productId) })).filter((line): line is CartLine & { product: Product } => Boolean(line.product)),[cart,products]);
  const cartCount = cartProducts.reduce((sum,line)=>sum+line.quantity,0);
  const cartTotal = cartProducts.reduce((sum,line)=>sum+Number(line.product.price)*line.quantity,0);
  const visibleSuggestions = form.city.trim().length >= 3 && !form.deliveryPlaceId ? suggestions : [];

  const addressLookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addressLookupController = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("vasthrapetty-cart");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCart(parsed.filter((line): line is CartLine => line && typeof line.productId === "string" && Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 20));
      }
    } catch { localStorage.removeItem("vasthrapetty-cart"); }
    setCartReady(true);
  }, []);
  useEffect(() => {
    if (cartReady) localStorage.setItem("vasthrapetty-cart", JSON.stringify(cart));
  }, [cart,cartReady]);

  useEffect(() => () => {
    if (addressLookupTimer.current) clearTimeout(addressLookupTimer.current);
    addressLookupController.current?.abort();
  }, []);

  function changeCity(value: string) {
    setForm(current => ({
      ...current, city: value, deliveryLat: null, deliveryLon: null,
      deliveryPlaceId: "", pin: "", deliveryInstructions: current.deliveryInstructions,
    }));
    setSuggestions([]);
    setAddressError("");
    if (addressLookupController.current) addressLookupController.current.abort();
    if (addressLookupTimer.current) clearTimeout(addressLookupTimer.current);
    const query = value.trim();
    if (query.length < 3) {
      setAddressBusy(false);
      addressSessionToken.current = null;
      return;
    }
    if (!addressSessionToken.current) addressSessionToken.current = crypto.randomUUID();
    setAddressBusy(true);
    addressLookupTimer.current = setTimeout(async () => {
      const controller = new AbortController();
      addressLookupController.current = controller;
      try {
        const response = await fetch("/api/places/autocomplete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ input: query, sessionToken: addressSessionToken.current }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Address search is unavailable.");
        if (!controller.signal.aborted) setSuggestions(result.suggestions || []);
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) {
          setSuggestions([]);
          setAddressError(e instanceof Error ? e.message : "Address search is unavailable.");
        }
      } finally {
        if (!controller.signal.aborted) setAddressBusy(false);
      }
    }, 350);
  }
  function change<K extends keyof EnquiryData>(key: K, value: EnquiryData[K]) {
    if (key === "city") {
      changeCity(String(value));
      return;
    }
    setForm(current => ({...current, [key]: value}));
  }
  async function chooseAddress(item: AddressSuggestion) {
    if (addressLookupTimer.current) clearTimeout(addressLookupTimer.current);
    addressLookupController.current?.abort();
    setAddressBusy(true);
    setAddressError("");
    try {
      const response = await fetch("/api/places/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeId: item.placeId, sessionToken: addressSessionToken.current }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "We couldn't verify that address.");
      const place = result.place as AddressDetails;
      setForm(current => ({
        ...current,
        city: place.formattedAddress,
        deliveryLat: place.latitude,
        deliveryLon: place.longitude,
        deliveryPlaceId: place.placeId,
        pin: place.postcode || current.pin,
      }));
      setSuggestions([]);
      addressSessionToken.current = null;
    } catch (e) {
      setAddressError(e instanceof Error ? e.message : "We couldn't verify that address.");
    } finally {
      setAddressBusy(false);
    }
  }
  function addToCart(productId: string) {
    setCart(current => {
      const existing = current.find(line => line.productId === productId);
      if (existing) return current.map(line => line.productId === productId ? { ...line, quantity: Math.min(20, line.quantity + 1) } : line);
      return [...current, { productId, quantity: 1 }];
    });
    setCartOpen(true);
  }
  function updateCartQuantity(productId: string, quantity: number) {
    if (quantity < 1) {
      setCart(current => current.filter(line => line.productId !== productId));
      return;
    }
    setCart(current => current.map(line => line.productId === productId ? { ...line, quantity: Math.min(20, quantity) } : line));
  }
  function toggleAddon(item:string) {
    setForm(current=>({...current,addons:current.addons.includes(item)?current.addons.filter(x=>x!==item):[...current.addons,item]}));
  }
  function updateGiftPackage(id: string, patch: Partial<GiftPackageDraft>) {
    setGiftPackages(current => current.map(pkg => pkg.id === id ? { ...pkg, ...patch } : pkg));
  }
  function addGiftPackage() {
    const first = giftPackages[0];
    setGiftPackages(current => [...current, {
      id: crypto.randomUUID(), recipientName: "", occasion: form.occasion,
      deliveryDate: first?.deliveryDate || form.deliveryDate,
      deliveryAddress: first?.deliveryAddress || form.city,
      deliveryPostcode: first?.deliveryPostcode || form.pin,
      deliveryLat: first?.deliveryLat ?? form.deliveryLat,
      deliveryLon: first?.deliveryLon ?? form.deliveryLon,
      deliveryInstructions: first?.deliveryInstructions || form.deliveryInstructions,
      recipientMessage: "", notes: "", items: [], addons: [],
    }]);
  }
  function setGiftItemQuantity(packageId: string, productId: string, quantity: number) {
    setGiftPackages(current => current.map(pkg => {
      if (pkg.id !== packageId) return pkg;
      const items = pkg.items.filter(item => item.productId !== productId);
      if (quantity > 0) items.push({ productId, quantity });
      return { ...pkg, items };
    }));
  }
  function copyFirstAddress(packageId: string) {
    const first = giftPackages[0];
    if (!first) return;
    updateGiftPackage(packageId, {
      deliveryAddress: first.deliveryAddress, deliveryPostcode: first.deliveryPostcode,
      deliveryLat: first.deliveryLat, deliveryLon: first.deliveryLon,
      deliveryInstructions: first.deliveryInstructions,
    });
  }
  function splitGiftUnit(packageId: string, productId: string) {
    setGiftPackages(current => {
      const source = current.find(pkg => pkg.id === packageId);
      const line = source?.items.find(item => item.productId === productId);
      if (!source || !line || line.quantity <= 1) return current;
      return [
        ...current.map(pkg => pkg.id !== packageId ? pkg : { ...pkg, items: pkg.items.map(item => item.productId === productId ? { ...item, quantity: item.quantity - 1 } : item) }),
        { ...source, id: crypto.randomUUID(), items: [{ productId, quantity: 1 }], addons: [], recipientName: "", recipientMessage: "" }
      ];
    });
  }
  function removeGiftPackage(id: string) {
    setGiftPackages(current => {
      const removed = current.find(pkg => pkg.id === id);
      const remaining = current.filter(pkg => pkg.id !== id);
      if (!removed || !remaining.length) return current;
      const first = remaining[0];
      const merged = [...first.items];
      for (const line of removed.items) {
        const existing = merged.find(item => item.productId === line.productId);
        if (existing) existing.quantity += line.quantity;
        else merged.push({ ...line });
      }
      return remaining.map((pkg, index) => index === 0 ? { ...pkg, items: merged } : pkg);
    });
  }
  function togglePackageAddon(packageId: string, item: string) {
    setGiftPackages(current => current.map(pkg => pkg.id !== packageId ? pkg : {
      ...pkg, addons: pkg.addons.includes(item) ? pkg.addons.filter(value => value !== item) : [...pkg.addons, item]
    }));
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < 4) { setStep(current => Math.min(4, current + 1)); return; }
    if (step === 4) {
      if (form.name.trim().length < 2) { setError("Please enter your name before submitting."); return; }
      if (!/^[+]?[-\d\s()]{7,20}$/.test(form.phone.trim())) { setError("Please enter a valid WhatsApp number."); return; }
    }
    setError(""); setSubmitting(true);
    try {
      const allocated = new Map<string, number>();
      for (const pkg of giftPackages) for (const item of pkg.items) allocated.set(item.productId, (allocated.get(item.productId) || 0) + item.quantity);
      const allocationErrors = cartProducts.filter(line => (allocated.get(line.productId) || 0) !== line.quantity);
      if (!giftPackages.length || giftPackages.some(pkg => pkg.items.length === 0)) throw new Error("Please assign every selected product to at least one gift package.");
      if (allocationErrors.length) throw new Error("The quantities assigned across gift packages must exactly match your shopping bag.");
      const response=await fetch("/api/enquiries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form, cartItems: cartProducts.map(line => ({ productId: line.productId, quantity: line.quantity })), giftPackages: giftPackages.map(pkg => ({ ...pkg, items: pkg.items, addons: pkg.addons.map(name => ({ name, quantity: 1 })) }))})});
      const result=await response.json();
      if(!response.ok || !result.ok) throw new Error(result.error||"We couldn't save your enquiry. Please try again.");
      setSubmittedEnquiryId(String(result.enquiryId || ""));
      setSubmittedAmount(cartTotal);
      setDemoPaymentStatus("ready");
      setSuccess(true);
    } catch(e) {
      setError(e instanceof Error?e.message:"Something went wrong. Please try again.");
    } finally { setSubmitting(false); }
  }
  async function recordDemoPayment(next: "failed" | "succeeded") {
    if (!submittedEnquiryId || paymentBusy) return;
    setPaymentBusy(true); setPaymentError("");
    try {
      const response = await fetch("/api/enquiries/" + submittedEnquiryId + "/demo-payment", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "We couldn't record this demo payment attempt.");
      setDemoPaymentStatus(next === "failed" ? "failed" : "paid");
    } catch (e) {
      setPaymentError(e instanceof Error ? e.message : "We couldn't record this demo payment attempt.");
    } finally { setPaymentBusy(false); }
  }
  function reset() {setGiftPackages([]);if(addressLookupTimer.current)clearTimeout(addressLookupTimer.current);addressLookupController.current?.abort();setAddressBusy(false);setSuggestions([]);setForm(blank);setStep(0);setError("");setSuccess(false);setDemoPaymentStatus("ready");setSubmittedEnquiryId("");setSubmittedAmount(0);setCart([]);setCartOpen(false);}

  const today=new Date(); const minDate=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const googleMapsUrl=form.deliveryLat!==null && form.deliveryLon!==null
    ? `https://www.google.com/maps/search/?api=1&query=${form.deliveryLat},${form.deliveryLon}`
    : "";

  return <main>
    <div className="announcement">Thoughtful gifting · Considered details · Made personal</div>
    <header className="site-header">
      <a className="brand" href="#"><span className="brand-mark">V</span><span><b>VASTHRAPETTY</b><small>Elegance in every detail.</small></span></a>
      <nav><a href="#collection">The collection</a><a href="#enquire">Curate a hamper</a><button type="button" className="cart-nav" onClick={()=>setCartOpen(true)} aria-label={`Open cart, ${cartCount} items`}>Bag ({cartCount})</button><a className="nav-admin" href="/admin">Admin ↗</a></nav>
    </header>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow">Modern heritage · Quiet luxury · Timeless form</div><h1>Elegance in<br/><em>every detail.</em></h1><p>Thoughtfully curated hampers for moments worth remembering. Personal, considered gifts, brought together with care.</p><a className="button" href="#enquire">Create a meaningful gift <span>↗</span></a></div>
      <div className="hero-art"><div className="hero-art-inner"><span className="hero-art-kicker">THE ART OF GIVING</span><span className="hero-art-initial">V</span><span className="hero-art-bottom">A CONSIDERED COLLECTION</span></div></div>
    </section>
    <section className="section" id="collection">
      <div className="section-heading"><div className="eyebrow">The collection</div><h2>Considered gifting,<br/><em>beautifully presented.</em></h2><p>Each hamper is an invitation to make an occasion feel more personal.</p></div>
      {products.length ? <div className="product-grid">{products.map(product=><article className="product-card" key={product.id}>
        <div className="product-image">{product.imageUrl?<Image src={product.imageUrl} alt={product.name} width={700} height={700} unoptimized/>:<div className="product-placeholder">{product.name}</div>}</div>
        <div className="product-info"><div className="eyebrow">{product.categoryName||"The collection"}</div><h3>{product.name}</h3><p>{product.description}</p><div className="product-price">₹{Number(product.price).toLocaleString("en-IN")}</div><button type="button" className="button product-add-button" onClick={()=>addToCart(product.id)}>Add to cart <span>＋</span></button></div>
      </article>)}</div> : <div className="empty-catalogue">Our collection is being thoughtfully prepared. Please enquire to begin a bespoke hamper.</div>}
    </section>
    <section className="note-band"><h2>A little more personal. A little more memorable.</h2><p>THOUGHTFULLY CURATED · BEAUTIFULLY GIFTED</p></section>
    <section className="section enquiry-section" id="enquire">
      <div className="section-heading"><div className="eyebrow">Begin a conversation</div><h2>Tell us what you have in mind.</h2><p>Share a few details and our team will help bring your gifting idea together.</p></div>
      <div className="enquiry-wrap">
      {success ? <div className="success-card" role="status">
        <div className="eyebrow">Demo checkout · No real payment</div>
        {demoPaymentStatus === "ready" && <>
          <div className="success-check">₹</div><h2>Review your test checkout.</h2>
          <p>Your enquiry has been saved. You can now simulate the payment experience. No money will be collected.</p>
          {submittedEnquiryId && <p><b>Enquiry reference:</b> {submittedEnquiryId}</p>}
          <div className="demo-payment-summary">
            <div><span>Selected products</span><b>₹{submittedAmount.toLocaleString("en-IN")}</b></div>
            {cartProducts.map(line=><div key={line.productId}><span>{line.product.name} × {line.quantity}</span><span>₹{(Number(line.product.price)*line.quantity).toLocaleString("en-IN")}</span></div>)}
            <div><span>Custom additions</span><span>Pricing not configured</span></div>
            <div><span>Delivery</span><span>To be configured</span></div>
            <div><span>Taxes</span><span>To be confirmed</span></div>
            <div className="demo-payment-total"><span>Indicative product subtotal</span><b>₹{submittedAmount.toLocaleString("en-IN")}</b></div>
          </div>
          <p className="demo-payment-notice">TEST MODE ONLY. This amount is an indicative product subtotal, not a final payable total. Add-on pricing, delivery and taxes are not included. No gateway is connected.</p>
          {paymentError && <p className="form-error" role="alert">{paymentError}</p>}
          <div className="form-actions demo-payment-actions">
            <button type="button" className="button button-outline" disabled={paymentBusy} onClick={()=>recordDemoPayment("failed")}>{paymentBusy ? "Recording…" : "Simulate failed payment"}</button>
            <button type="button" className="button" disabled={paymentBusy} onClick={()=>recordDemoPayment("succeeded")}>{paymentBusy ? "Recording…" : "Simulate successful payment ↗"}</button>
          </div>
        </>}
        {demoPaymentStatus === "failed" && <>
          <div className="success-check">!</div><h2>Payment not completed.</h2>
          <p>This is a simulated failure. No money was charged and your enquiry remains saved for admin review.</p>
          <div className="form-actions demo-payment-actions"><button type="button" className="button button-outline" onClick={reset}>Return to storefront</button><button type="button" className="button" onClick={()=>{setPaymentError("");setDemoPaymentStatus("ready");}}>Try demo payment again</button></div>
        </>}
        {demoPaymentStatus === "paid" && <>
          <div className="success-check">✓</div><div className="eyebrow">Demo payment complete</div><h2>Test payment successful.</h2>
          <p>This is a simulated success only. No money was charged, no payment gateway was contacted, and the enquiry is not marked as a real paid order.</p>
          {submittedEnquiryId && <p><b>Enquiry reference:</b> {submittedEnquiryId}</p>}
          <button className="button button-outline" onClick={reset}>Start another test</button>
        </>}
      </div> :
      <form className="enquiry-card" onSubmit={submit} noValidate onKeyDown={e=>{if(e.key==="Enter" && (e.target as HTMLElement).tagName!=="TEXTAREA" && (e.target as HTMLElement).tagName!=="BUTTON"){e.preventDefault();}}}>
        <div className="eyebrow">Your gifting brief · Step {String(step+1).padStart(2,"0")} of 04</div><div className="step-top"><h2>{steps[step]}</h2><span>{Math.round(((step+1)/4)*100)}%</span></div><div className="progress-track"><span style={{width:`${((step+1)/4)*100}%`}}/></div>

        {step===0 && <section className="form-step"><div className="eyebrow">Delivery details</div><h3>When and where should the hamper arrive?</h3><p>Share the preferred delivery date and destination.</p><label className="form-field"><span>Delivery date</span><input type="date" min={minDate} value={form.deliveryDate} onChange={e=>change("deliveryDate",e.target.value)}/></label><label className="form-field address-field"><span>Delivery address / location</span><input autoComplete="street-address" placeholder="Start typing building, street, area or PIN code" value={form.city} onChange={e=>change("city",e.target.value)}/>{addressBusy&&<small>Finding matching addresses…</small>}{visibleSuggestions.length>0&&<div className="suggestions">{visibleSuggestions.map(item=><button type="button" key={item.placeId} onClick={()=>chooseAddress(item)}>{item.text}</button>)}</div>}{addressError&&<small className="form-error" role="alert">{addressError}</small>}{form.deliveryPlaceId&&<small>✓ Location selected and coordinates saved.</small>}<small>Select a Google suggestion to verify the address and automatically fill its PIN code.</small></label>{googleMapsUrl&&<a className="text-link" href={googleMapsUrl} target="_blank" rel="noreferrer">Check selected pin in Google Maps ↗</a>}<label className="form-field"><span>Apartment / house number / floor / landmark</span><input value={form.deliveryInstructions} onChange={e=>change("deliveryInstructions",e.target.value)} placeholder="Flat number, building name, floor, nearby landmark"/></label><label className="form-field"><span>PIN code</span><input inputMode="numeric" autoComplete="postal-code" value={form.pin} onChange={e=>change("pin",e.target.value)} placeholder="Auto-filled from selected address"/></label></section>}
        {step===1 && <section className="form-step"><div className="eyebrow">Occasion</div><h3>What’s the occasion you’re planning this hamper for?</h3><p>Choose the occasion that best describes the moment.</p><label className="form-field"><span>Occasion</span><select value={form.occasion} onChange={e=>change("occasion",e.target.value)}><option value="">Select an occasion</option>{["Wedding","Engagement","Anniversary","Birthday","Festive gifting","Housewarming","Retirement","Thoughtful surprise","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label className="form-field"><span>What would you like to include in the note for the recipient? (optional)</span><textarea value={form.recipientBrief} onChange={e=>change("recipientBrief",e.target.value)} placeholder="Write a short personal message to accompany the gift."/></label></section>}
        
        {step===2 && <section className="form-step"><div className="eyebrow">Your gift packages</div><h3>Arrange gifts for each recipient</h3><p>Create one package for each recipient and delivery destination. Add multiple products to one package, share an address across packages, or set a different address for each.</p>
          {!giftPackages.length && <button type="button" className="button button-outline" onClick={()=>setGiftPackages([{id:crypto.randomUUID(),recipientName:"",occasion:form.occasion,deliveryDate:form.deliveryDate,deliveryAddress:form.city,deliveryPostcode:form.pin,deliveryLat:form.deliveryLat,deliveryLon:form.deliveryLon,deliveryInstructions:form.deliveryInstructions,recipientMessage:form.recipientBrief,notes:"",items:cartProducts.map(line=>({productId:line.productId,quantity:line.quantity})),addons:[]}])}>Start assigning gifts</button>}
          {giftPackages.map((pkg,index)=><div className="gift-package-card" key={pkg.id}>
            <div className="gift-package-card-heading"><div><div className="eyebrow">Package {String(index+1).padStart(2,"0")}</div><h4>{pkg.recipientName.trim() || "New recipient"}</h4></div>{giftPackages.length>1&&<button type="button" className="quiet-action" onClick={()=>removeGiftPackage(pkg.id)}>Remove package</button>}</div>
            <label className="form-field"><span>Who is this gift for?</span><input value={pkg.recipientName} onChange={e=>updateGiftPackage(pkg.id,{recipientName:e.target.value})} placeholder="Recipient name"/></label>
            <div className="two-fields"><label className="form-field"><span>Occasion</span><select value={pkg.occasion} onChange={e=>updateGiftPackage(pkg.id,{occasion:e.target.value})}><option value="">Select occasion</option>{["Wedding","Engagement","Anniversary","Birthday","Festive gifting","Housewarming","Retirement","Thoughtful surprise","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label className="form-field"><span>Delivery date</span><input type="date" min={minDate} value={pkg.deliveryDate} onChange={e=>updateGiftPackage(pkg.id,{deliveryDate:e.target.value})}/></label></div>
            <div className="gift-allocation"><b>Assign products to this package</b><small>Set the quantity of each product going to this recipient. Quantities across all packages must add up to your bag.</small>
              {cartProducts.map(line=><div className="gift-allocation-row" key={line.productId}><span>{line.product.name}<small>In your bag: {line.quantity}</small></span><label><span className="sr-only">Quantity of {line.product.name} in package {index+1}</span><input type="number" min="0" max={line.quantity} step="1" value={pkg.items.find(item=>item.productId===line.productId)?.quantity || 0} onChange={e=>setGiftItemQuantity(pkg.id,line.productId,Math.max(0,Math.min(line.quantity,Number(e.target.value)||0)))}/></label></div>)}
            </div>
            <label className="form-field"><span>Delivery address</span><input value={pkg.deliveryAddress} onChange={e=>updateGiftPackage(pkg.id,{deliveryAddress:e.target.value,deliveryLat:null,deliveryLon:null})} placeholder="Full address for this recipient"/></label>
            {index>0&&<button type="button" className="quiet-action" onClick={()=>copyFirstAddress(pkg.id)}>Use the same address as Package 1</button>}
            <div className="two-fields"><label className="form-field"><span>PIN code</span><input value={pkg.deliveryPostcode} onChange={e=>updateGiftPackage(pkg.id,{deliveryPostcode:e.target.value})} placeholder="PIN code"/></label><label className="form-field"><span>Apartment / floor / landmark</span><input value={pkg.deliveryInstructions} onChange={e=>updateGiftPackage(pkg.id,{deliveryInstructions:e.target.value})} placeholder="Optional instructions"/></label></div>
            <label className="form-field"><span>Message for this recipient</span><textarea value={pkg.recipientMessage} onChange={e=>updateGiftPackage(pkg.id,{recipientMessage:e.target.value})} placeholder="A personal note to accompany this gift."/></label>
          </div>)}
          <button type="button" className="button button-outline gift-add-package" onClick={addGiftPackage}>＋ Add another recipient / delivery package</button>
          <div className="eyebrow">Personalise each package</div><h3>Additional touches</h3><p>Choose additions separately for each recipient.</p>{giftPackages.map((pkg,index)=><div className="addon-group" key={pkg.id}><h4>Package {index+1} · {pkg.recipientName || "Recipient"}</h4>{addonGroups.flatMap(group=>group.items).map(item=><label className="addon-choice" key={item}><input type="checkbox" checked={pkg.addons.includes(item)} onChange={()=>togglePackageAddon(pkg.id,item)}/><span>{item}</span></label>)}</div>)}<label className="form-field"><span>Other preferences (optional)</span><textarea value={form.customNotes} onChange={e=>change("customNotes",e.target.value)} placeholder="Any other accessories, colours, personalisation or details?"/></label>
          <div className="gift-allocation-summary"><b>Allocation check</b>{cartProducts.map(line=>{const assigned=giftPackages.reduce((sum,pkg)=>sum+(pkg.items.find(item=>item.productId===line.productId)?.quantity||0),0);return <div key={line.productId}><span>{line.product.name}</span><span>{assigned} / {line.quantity} assigned {assigned===line.quantity?"✓":""}</span></div>;})}</div>
        </section>}
        {step===3 && <section className="form-step"><div className="eyebrow">Your details</div><h3>Where can we reach you?</h3><p>Share your contact details so our team can discuss the hamper with you.</p><div className="two-fields"><label className="form-field"><span>Your name *</span><input required minLength={2} autoComplete="name" value={form.name} onChange={e=>change("name",e.target.value)} placeholder="Name"/></label><label className="form-field"><span>WhatsApp number *</span><input required type="tel" minLength={7} maxLength={20} autoComplete="tel" value={form.phone} onChange={e=>change("phone",e.target.value)} placeholder="+91 98765 43210"/></label></div><label className="form-field"><span>Email (optional)</span><input type="email" value={form.email} onChange={e=>change("email",e.target.value)} placeholder="Email address"/></label><label className="form-field"><span>Anything else you&apos;d like us to know? (optional)</span><textarea value={form.brief} onChange={e=>change("brief",e.target.value)} placeholder="Additional notes for our team."/></label></section>}
        {error&&<div className="form-error" role="alert">{error}</div>}
        <div className="form-actions"><button type="button" className="button button-outline" disabled={step===0||submitting} onClick={()=>setStep(v=>Math.max(0,v-1))}>← Back</button><span className="form-note">You can leave any question unanswered.</span>{step<3?<button type="button" className="button" onClick={()=>setStep(v=>Math.min(3,v+1))}>Continue →</button>:<button type="submit" className="button" disabled={submitting}>{submitting?"Saving enquiry…":"Submit form ↗"}</button>}</div>
      </form>}
      </div>
    </section>
    {cartOpen&&<div className="cart-backdrop" role="presentation" onClick={()=>setCartOpen(false)}><aside className="cart-drawer" role="dialog" aria-modal="true" aria-label="Your shopping bag" onClick={event=>event.stopPropagation()}><div className="cart-drawer-heading"><div><div className="eyebrow">Your selection</div><h2>Your shopping bag</h2></div><button type="button" className="cart-close" onClick={()=>setCartOpen(false)} aria-label="Close cart">×</button></div>{cartProducts.length===0?<div className="cart-empty"><p>Your bag is waiting for something thoughtful.</p><button type="button" className="button" onClick={()=>{setCartOpen(false);document.getElementById("collection")?.scrollIntoView({behavior:"smooth"});}}>Explore the collection</button></div>:<><div className="cart-lines">{cartProducts.map(line=><div className="cart-line" key={line.productId}><div className="cart-line-image">{line.product.imageUrl?<Image src={line.product.imageUrl} alt={line.product.name} width={100} height={100} unoptimized/>:<span>V</span>}</div><div className="cart-line-info"><b>{line.product.name}</b><span>₹{Number(line.product.price).toLocaleString("en-IN")}</span><div className="cart-quantity"><button type="button" onClick={()=>updateCartQuantity(line.productId,line.quantity-1)} aria-label="Decrease quantity">−</button><span>{line.quantity}</span><button type="button" onClick={()=>updateCartQuantity(line.productId,line.quantity+1)} aria-label="Increase quantity" disabled={line.quantity>=20}>＋</button><button type="button" className="cart-remove" onClick={()=>updateCartQuantity(line.productId,0)}>Remove</button></div></div><strong>₹{(Number(line.product.price)*line.quantity).toLocaleString("en-IN")}</strong></div>)}</div><div className="cart-total"><span>Estimated hamper total</span><b>₹{cartTotal.toLocaleString("en-IN")}</b></div><p className="cart-disclaimer">Delivery and any custom additions will be discussed with our team.</p><button type="button" className="button cart-checkout" onClick={()=>{setCartOpen(false);setGiftPackages([{id:crypto.randomUUID(),recipientName:"",occasion:form.occasion,deliveryDate:form.deliveryDate,deliveryAddress:form.city,deliveryPostcode:form.pin,deliveryLat:form.deliveryLat,deliveryLon:form.deliveryLon,deliveryInstructions:form.deliveryInstructions,recipientMessage:form.recipientBrief,notes:"",items:cartProducts.map(line=>({productId:line.productId,quantity:line.quantity})),addons:form.addons}]);setStep(0);document.getElementById("enquire")?.scrollIntoView({behavior:"smooth"});}}>Continue to gifting brief ↗</button><button type="button" className="cart-clear" onClick={()=>setCart([])}>Clear bag</button></>}</aside></div>}
    <footer className="site-footer"><div className="footer-brand">VASTHRAPETTY</div><p>Elegance in every detail.</p><span>© {new Date().getFullYear()} Vasthrapetty</span></footer>
  </main>;
}
