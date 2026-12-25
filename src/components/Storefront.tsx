"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import StoreProductCard from "@/components/StoreProductCard";
import CartActionControl from "@/components/CartActionControl";
import TestimonialsRibbon, { type CustomerTestimonial } from "@/components/TestimonialsRibbon";
import CashfreeCheckout from "@/components/CashfreeCheckout";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  salePrice?: number | null;
  currency: string;
  categoryName: string | null;
  imageUrl: string | null;
  catalogueType?: "product" | "addon";
  stockQuantity?: number | null;
  isOutOfStock?: boolean;
  isHero?: boolean;
  isCuratedHamper?: boolean;
  heroBadgeLabel?: string | null;
  heroBadgeSubtitle?: string | null;
  heroCountdownAt?: string | null;
};
type CuratedHamper = { id: string; name: string; description: string | null; price: number; salePrice?: number | null; currency: string; imageUrl: string | null; contents: string[]; isOutOfStock: boolean };
function effectivePrice(price: number, salePrice?: number | null) {
  return salePrice != null && salePrice > 0 && salePrice < price ? salePrice : price;
}
function PriceDisplay({ price, salePrice, className = "product-price" }: { price: number; salePrice?: number | null; className?: string }) {
  const discounted = salePrice != null && salePrice > 0 && salePrice < price;
  const percentOff = discounted ? Math.round((1 - salePrice / price) * 100) : 0;
  return <div className={className}>
    <span className="current-price">₹{effectivePrice(price, salePrice).toLocaleString("en-IN")}</span>
    {discounted && <span className="price-mrp">M.R.P.: <s>₹{price.toLocaleString("en-IN")}</s> <b>({percentOff}% off)</b></span>}
  </div>;
}
type CartLine = { productId: string; quantity: number; hamperId?: string };
type GiftPackageDraft = {
  id: string;
  sourceHamperId: string;
  hamperType: "custom" | "curated";
  curatedHamperId: string;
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
  addons: CartLine[];
};
type RecipientDraft = {
  id: string; name: string; occasion: string; deliveryDate: string;
  deliveryAddress: string; deliveryPostcode: string; deliveryLat: number | null;
  deliveryLon: number | null; deliveryInstructions: string; recipientMessage: string;
  assignedHamperIds: string[];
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
const steps = ["Choose your hampers","Your details","Review & submit"];
function isValidPhoneNumber(value: string) {
  const input = value.trim();
  const compact = input.replace(/[\s().-]/g, "");
  const digits = input.replace(/\D/g, "");
  // Preserve the existing Indian formats: 10 digits or 91 + 10 digits.
  if (/^\d{10}$/.test(digits)) return true;
  if (/^91\d{10}$/.test(digits) && !input.startsWith("+")) return true;
  // International numbers must use E.164 with an explicit + country code.
  return /^\+[1-9]\d{7,14}$/.test(compact);
}
function AddressAutocompleteInput({ value, postcode, onChange, onSelect, placeholder }: {
  value: string; postcode: string;
  onChange: (value: string) => void;
  onSelect: (place: { formattedAddress: string; postcode: string; latitude: number; longitude: number }) => void;
  placeholder: string;
}) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sessionToken = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); controller.current?.abort(); }, []);
  function handleChange(next: string) {
    onChange(next); setSuggestions([]); setError(""); controller.current?.abort();
    if (timer.current) clearTimeout(timer.current);
    if (next.trim().length < 3) { setBusy(false); sessionToken.current = null; return; }
    if (!sessionToken.current) sessionToken.current = crypto.randomUUID();
    setBusy(true);
    const query = next.trim();
    timer.current = setTimeout(async () => {
      const request = new AbortController(); controller.current = request;
      try {
        const response = await fetch("/api/places/autocomplete", { method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal, body: JSON.stringify({ input: query, sessionToken: sessionToken.current }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Address suggestions are unavailable.");
        if (!request.signal.aborted) setSuggestions(result.suggestions || []);
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : "Address suggestions are unavailable.");
      } finally { if (!request.signal.aborted) setBusy(false); }
    }, 300);
  }
  async function selectSuggestion(item: AddressSuggestion) {
    if (timer.current) clearTimeout(timer.current); controller.current?.abort(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/places/details", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ placeId: item.placeId, sessionToken: sessionToken.current }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "We couldn't verify that address.");
      onSelect(result.place); setSuggestions([]); sessionToken.current = null;
    } catch (e) { setError(e instanceof Error ? e.message : "We couldn't verify that address."); }
    finally { setBusy(false); }
  }
  return <div className="address-autocomplete">
    <input value={value} onChange={e => handleChange(e.target.value)} placeholder={placeholder} autoComplete="off" aria-autocomplete="list" aria-expanded={suggestions.length > 0}/>
    {busy && <small className="address-search-status">Searching addresses…</small>}
    {suggestions.length > 0 && <ul className="address-suggestions" role="listbox">{suggestions.map(item => <li key={item.placeId}><button type="button" role="option" onClick={() => selectSuggestion(item)}>{item.text}</button></li>)}</ul>}
    {error && <small className="address-search-error">{error}</small>}
    {postcode && <small className="address-search-status">PIN code detected: {postcode}</small>}
  </div>;
}

function HeroCountdown({ target }: { target: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setRemaining(Math.max(0, new Date(target).getTime() - Date.now()));
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [target]);
  if (remaining === null || remaining <= 0) return null;
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return <strong className="hero-countdown-value" aria-label={"Offer ends in " + days + " days, " + hours + " hours, " + minutes + " minutes and " + seconds + " seconds"}>Ends in {days > 0 ? days + "d " : ""}{String(hours).padStart(2,"0")}:{String(minutes).padStart(2,"0")}:{String(seconds).padStart(2,"0")}</strong>;
}

export default function Storefront({ heroProducts = [], testimonials = [], products, addons = [], curatedHampers = [] }: { heroProducts?: Product[]; testimonials?: CustomerTestimonial[]; products: Product[]; addons?: Product[]; curatedHampers?: CuratedHamper[] }) {
  const [step,setStep] = useState(0);
  const enquiryFormRef = useRef<HTMLFormElement | null>(null);
  const [catalogueChoice,setCatalogueChoice] = useState<"curated"|"custom"|null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedView = params.get("catalogue");
    if (requestedView === "curated" || requestedView === "custom") {
      setCatalogueChoice(requestedView);
      window.history.replaceState({}, "", "/#collection");
    }
  }, []);
  const [form,setForm] = useState<EnquiryData>(blank);
  const [suggestions,setSuggestions] = useState<AddressSuggestion[]>([]);
  const [submitting,setSubmitting] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState(false);
  const [submittedEnquiryId,setSubmittedEnquiryId] = useState("");
  const [submittedAmount,setSubmittedAmount] = useState(0);
  const [checkoutGate,setCheckoutGate] = useState(false);
  const [checkoutMethod,setCheckoutMethod] = useState<"otp"|"password"|"guest">("otp");
  const [checkoutOtpSent,setCheckoutOtpSent] = useState(false);
  const [checkoutOtp,setCheckoutOtp] = useState("");
  const [checkoutPassword,setCheckoutPassword] = useState("");
  const [newAccountPassword,setNewAccountPassword] = useState("");
  const [checkoutAuthenticated,setCheckoutAuthenticated] = useState(false);
  const [checkoutAuthBusy,setCheckoutAuthBusy] = useState(false);
  const [checkoutAuthMessage,setCheckoutAuthMessage] = useState("");
  const [cart,setCart] = useState<CartLine[]>([]);
  const [hamperDraft,setHamperDraft] = useState<CartLine[]>([]);
  const [recentlyAddedCustomHamper,setRecentlyAddedCustomHamper] = useState<{id:string;items:Product[]}|null>(null);
  const [giftPackages,setGiftPackages] = useState<GiftPackageDraft[]>([]);
  const [recipients,setRecipients] = useState<RecipientDraft[]>([]);
  const [cartOpen,setCartOpen] = useState(false);
  const [useSharedDeliveryAddress,setUseSharedDeliveryAddress] = useState(true);
  const [sharedDelivery,setSharedDelivery] = useState({ address:"", postcode:"", lat:null as number|null, lon:null as number|null, instructions:"", deliveryDate:"" });
  const [cartReady,setCartReady] = useState(false);
  const [activeHamperId,setActiveHamperId] = useState("");
  const [addressBusy,setAddressBusy] = useState(false);
  const [addressError,setAddressError] = useState("");
  const addressSessionToken = useRef<string | null>(null);
  const cartProducts = useMemo(()=>cart.map(line=>{
    const product=products.find(p=>p.id===line.productId) || addons.find(p=>p.id===line.productId);
    if(product) return {...line,product};
    if(line.productId.startsWith("curated-hamper:")){
      const hamper=curatedHampers.find(item=>item.id===line.productId.slice("curated-hamper:".length));
      if(hamper) return {...line,product:{id:line.productId,name:hamper.name,description:hamper.description,price:hamper.price,salePrice:hamper.salePrice,currency:hamper.currency,categoryName:"Curated hamper",imageUrl:hamper.imageUrl,isCuratedHamper:true} as Product};
    }
    return null;
  }).filter((line): line is CartLine & {product:Product}=>Boolean(line)),[cart,products,curatedHampers]);
  const customCartGroups = useMemo(() => {
    const groups = new Map<string, (typeof cartProducts)[number][]>();
    for (const line of cartProducts.filter(item => !item.product.isCuratedHamper)) {
      const key = line.hamperId || "legacy-custom";
      groups.set(key, [...(groups.get(key) || []), line]);
    }
    return Array.from(groups.entries()).map(([id, lines], index) => ({ id, lines, title: `Custom hamper ${index + 1}` }));
  }, [cartProducts]);
  const hamperPackageSeeds = useMemo(() => {
    const seeds: GiftPackageDraft[] = [];
    const customGroups = new Map<string, (typeof cartProducts)[number][]>();
    for (const line of cartProducts.filter(item => !item.product.isCuratedHamper)) {
      const sourceHamperId = line.hamperId || "legacy-custom";
      customGroups.set(sourceHamperId, [...(customGroups.get(sourceHamperId) || []), line]);
    }
    for (const [sourceHamperId, lines] of customGroups) {
      seeds.push({
        id: sourceHamperId,
        sourceHamperId,
        hamperType: "custom",
        curatedHamperId: "",
        recipientName: "",
        occasion: form.occasion,
        deliveryDate: form.deliveryDate,
        deliveryAddress: form.city,
        deliveryPostcode: form.pin,
        deliveryLat: form.deliveryLat,
        deliveryLon: form.deliveryLon,
        deliveryInstructions: form.deliveryInstructions,
        recipientMessage: "",
        notes: "",
        items: lines.filter(line => line.product.catalogueType !== "addon").map(line => ({ productId: line.productId, quantity: line.quantity })),
        addons: lines.filter(line => line.product.catalogueType === "addon").map(line => ({ productId: line.productId, quantity: line.quantity })),
      });
    }
    for (const line of cartProducts.filter(item => item.product.isCuratedHamper)) {
      const curatedHamperId = line.productId.slice("curated-hamper:".length);
      for (let index = 0; index < line.quantity; index++) {
        const sourceHamperId = line.hamperId ? "curated:" + line.hamperId : "curated:" + line.productId + ":" + index;
        seeds.push({
          id: sourceHamperId,
          sourceHamperId,
          hamperType: "curated",
          curatedHamperId,
          recipientName: "",
          occasion: form.occasion,
          deliveryDate: form.deliveryDate,
          deliveryAddress: form.city,
          deliveryPostcode: form.pin,
          deliveryLat: form.deliveryLat,
          deliveryLon: form.deliveryLon,
          deliveryInstructions: form.deliveryInstructions,
          recipientMessage: "",
          notes: "",
          items: [],
          addons: [],
        });
      }
    }
    return seeds;
  }, [cartProducts, form.occasion, form.deliveryDate, form.city, form.pin, form.deliveryLat, form.deliveryLon, form.deliveryInstructions]);
  // The navigation badge counts physical hampers, not individual products/add-ons.
  const cartCount = customCartGroups.length + cartProducts.filter(line => line.product.isCuratedHamper).reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cartProducts.reduce((sum,line)=>sum+effectivePrice(Number(line.product.price),line.product.salePrice)*line.quantity,0);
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
    setActiveHamperId(localStorage.getItem("vasthrapetty-pdp-hamper-id") || "");
    setCartReady(true);
  }, []);
  useEffect(() => {
    if (cartReady) localStorage.setItem("vasthrapetty-cart", JSON.stringify(cart));
  }, [cart,cartReady]);
  useEffect(() => {
    const refreshCart = () => {
      try {
        const saved = localStorage.getItem("vasthrapetty-cart");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setCart(parsed.filter((line): line is CartLine => line && typeof line.productId === "string" && Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 20));
        }
      } catch { localStorage.removeItem("vasthrapetty-cart"); }
    };
    window.addEventListener("pageshow", refreshCart);
    window.addEventListener("vasthrapetty-cart-updated", refreshCart);
    return () => {
      window.removeEventListener("pageshow", refreshCart);
      window.removeEventListener("vasthrapetty-cart-updated", refreshCart);
    };
  }, []);
  useEffect(() => {
    if (!cartReady) return;
    const params = new URLSearchParams(window.location.search);
    const addToHamperId = params.get("addToHamper");
    const addToCartId = params.get("addToCart");
    if (addToHamperId) {
      const stockItem = [...products, ...addons].find(product => product.id === addToHamperId);
      if (stockItem && !stockItem.isOutOfStock && (stockItem.stockQuantity == null || stockItem.stockQuantity > 0)) {
        setHamperDraft(current => {
          const existing = current.find(line => line.productId === addToHamperId);
          return existing
            ? current.map(line => line.productId === addToHamperId ? { ...line, quantity: Math.min(stockItem.stockQuantity ?? 20, 20, line.quantity + 1) } : line)
            : [...current, { productId: addToHamperId, quantity: 1 }];
        });
      }
      window.history.replaceState({}, "", "/#collection");
      document.getElementById("collection")?.scrollIntoView({behavior:"smooth"});
    } else if (addToCartId) {
      if (addToCartId.startsWith("curated-hamper:")) {
        const hamper = curatedHampers.find(item => "curated-hamper:" + item.id === addToCartId);
        if (hamper && !hamper.isOutOfStock) setCart(current => [...current, { productId: addToCartId, quantity: 1, hamperId: crypto.randomUUID() }]);
      } else {
        const stockItem = [...products, ...addons].find(product => product.id === addToCartId);
        if (stockItem && !stockItem.isOutOfStock && (stockItem.stockQuantity == null || stockItem.stockQuantity > 0)) {
          setCart(current => {
            const existing = current.find(line => line.productId === addToCartId);
            return existing
              ? current.map(line => line.productId === addToCartId ? { ...line, quantity: Math.min(stockItem.stockQuantity ?? 20, 20, line.quantity + 1) } : line)
              : [...current, { productId: addToCartId, quantity: 1 }];
          });
        }
      }
      window.history.replaceState({}, "", "/");
    }
  }, [cartReady]);


  // Keep the cart's completed hampers as independent, assignable units.
  useEffect(() => {
    if (step !== 0) return;
    setGiftPackages(current => {
      const existing = new Map(current.map(pkg => [pkg.sourceHamperId, pkg]));
      return hamperPackageSeeds.map(seed => {
        const saved = existing.get(seed.sourceHamperId);
        if (!saved) return seed;
        // Keep recipient edits, but always refresh cart-backed quantities.
        return { ...saved, items: seed.items, addons: seed.addons };
      });
    });
    setRecipients(current => current.length ? current : [{
      id: crypto.randomUUID(), name: "", occasion: form.occasion, deliveryDate: form.deliveryDate,
      deliveryAddress: form.city, deliveryPostcode: form.pin, deliveryLat: form.deliveryLat,
      deliveryLon: form.deliveryLon, deliveryInstructions: form.deliveryInstructions,
      recipientMessage: "", assignedHamperIds: [],
    }]);
  }, [step, hamperPackageSeeds]);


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
    if (key === "phone") {
      setCheckoutAuthenticated(false); setCheckoutOtpSent(false); setCheckoutOtp("");
      setCheckoutAuthMessage("Phone number changed. Please verify the new number to receive the discount.");
    }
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
    if (productId.startsWith("curated-hamper:")) {
      // A curated catalogue selection is one physical hamper, not a loose cart quantity.
      const hamper = curatedHampers.find(item => "curated-hamper:" + item.id === productId);
      if (!hamper || hamper.isOutOfStock) return;
      setCart(current => [...current, { productId, quantity: 1, hamperId: crypto.randomUUID() }]);
    } else {
      const item = [...products, ...addons].find(product => product.id === productId);
      if (!item || item.isOutOfStock || (item.stockQuantity != null && item.stockQuantity <= 0)) return;
      setCart(current => {
        const existing = current.find(line => line.productId === productId);
        if (existing) return current.map(line => line.productId === productId ? { ...line, quantity: Math.min(item.stockQuantity ?? 20, 20, line.quantity + 1) } : line);
        return [...current, { productId, quantity: 1 }];
      });
    }
  }
  function removeOneFromCart(productId: string) {
    setCart(current => {
      const index = current.findLastIndex(line => line.productId === productId);
      if (index < 0) return current;
      const target = current[index];
      if (productId.startsWith("curated-hamper:")) return current.filter((_, lineIndex) => lineIndex !== index);
      if (target.quantity > 1) return current.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: line.quantity - 1 } : line);
      return current.filter((_, lineIndex) => lineIndex !== index);
    });
  }
  function changeCartHamperQuantity(productId: string, delta: number) {
    const stockItem = [...products, ...addons].find(product => product.id === productId);
    if (delta > 0 && (!stockItem || stockItem.isOutOfStock || (stockItem.stockQuantity != null && stockItem.stockQuantity <= 0))) return;
    let hamperId = localStorage.getItem("vasthrapetty-pdp-hamper-id");
    if (!hamperId) {
      hamperId = crypto.randomUUID();
      localStorage.setItem("vasthrapetty-pdp-hamper-id", hamperId);
    }
    setActiveHamperId(hamperId);
    setCart(current => {
      const matching = current.filter(line => line.productId === productId && line.hamperId === hamperId);
      const quantity = matching.reduce((sum, line) => sum + line.quantity, 0);
      if (delta > 0) {
        if (quantity >= Math.min(20, stockItem!.stockQuantity as number)) return current;
        const index = current.findIndex(line => line.productId === productId && line.hamperId === hamperId);
        if (index >= 0) return current.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: Math.min(stockItem!.stockQuantity as number, 20, line.quantity + 1) } : line);
        return [...current, { productId, quantity: 1, hamperId: hamperId! }];
      }
      const index = current.findLastIndex(line => line.productId === productId && line.hamperId === hamperId);
      if (index < 0) return current;
      if (current[index].quantity > 1) return current.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: line.quantity - 1 } : line);
      return current.filter((_, lineIndex) => lineIndex !== index);
    });
  }
  function addToHamperDraft(productId: string) {
    const item = [...products, ...addons].find(product => product.id === productId);
    if (!item || item.isOutOfStock || (item.stockQuantity != null && item.stockQuantity <= 0)) return;
    setHamperDraft(current => {
      const existing = current.find(line => line.productId === productId);
      if (existing) return current.map(line => line.productId === productId ? { ...line, quantity: Math.min(item.stockQuantity as number, 20, line.quantity + 1) } : line);
      return [...current, { productId, quantity: 1 }];
    });
  }
  function updateHamperDraftQuantity(productId: string, quantity: number) {
    if (quantity < 1) { setHamperDraft(current => current.filter(line => line.productId !== productId)); return; }
    const item = [...products, ...addons].find(product => product.id === productId);
    const max = Math.min(20, item?.stockQuantity ?? 20);
    setHamperDraft(current => current.map(line => line.productId === productId ? { ...line, quantity: Math.min(max, quantity) } : line));
  }
  function addHamperDraftToCart() {
    if (!hamperDraft.length) return;
    const hamperId = crypto.randomUUID();
    const addedItems = hamperDraft.map(line => {
      const product = products.find(item => item.id === line.productId) || addons.find(item => item.id === line.productId);
      return product ? { ...product, quantity: line.quantity } : null;
    }).filter((item): item is Product & { quantity: number } => Boolean(item));
    setRecentlyAddedCustomHamper({ id: hamperId, items: addedItems.map(({quantity,...item}) => item) });
    setCart(current => [...current, ...hamperDraft.map(line => ({ ...line, hamperId }))]);
    setHamperDraft([]);
  }
  function updateCartQuantity(productId: string, quantity: number, hamperId?: string) {
    if (quantity < 1) {
      setCart(current => current.filter(line => !(line.productId === productId && line.hamperId === hamperId)));
      return;
    }
    setCart(current => current.map(line => line.productId === productId && line.hamperId === hamperId ? { ...line, quantity: Math.min(20, quantity) } : line));
  }
  function toggleAddon(item:string) {
    setForm(current=>({...current,addons:current.addons.includes(item)?current.addons.filter(x=>x!==item):[...current.addons,item]}));
  }
  function updateRecipient(id: string, patch: Partial<RecipientDraft>) {
    setRecipients(current => current.map(recipient => recipient.id === id ? { ...recipient, ...patch } : recipient));
  }
  function updateSharedDelivery(patch: Partial<typeof sharedDelivery>) {
    setSharedDelivery(current => ({ ...current, ...patch }));
  }
  function addRecipient() {
    setRecipients(current => [...current, {
      id: crypto.randomUUID(), name: "", occasion: form.occasion, deliveryDate: form.deliveryDate,
      deliveryAddress: useSharedDeliveryAddress ? sharedDelivery.address : "", deliveryPostcode: useSharedDeliveryAddress ? sharedDelivery.postcode : "",
      deliveryLat: useSharedDeliveryAddress ? sharedDelivery.lat : null, deliveryLon: useSharedDeliveryAddress ? sharedDelivery.lon : null,
      deliveryInstructions: useSharedDeliveryAddress ? sharedDelivery.instructions : "", recipientMessage: "", assignedHamperIds: [],
    }]);
  }
  function removeRecipient(id: string) {
    setRecipients(current => current.filter(recipient => recipient.id !== id));
  }
  function assignHamper(recipientId: string, hamperId: string, checked: boolean) {
    setRecipients(current => current.map(recipient => {
      if (recipient.id === recipientId) return { ...recipient, assignedHamperIds: checked ? [...recipient.assignedHamperIds.filter(id => id !== hamperId), hamperId] : recipient.assignedHamperIds.filter(id => id !== hamperId) };
      return checked ? { ...recipient, assignedHamperIds: recipient.assignedHamperIds.filter(id => id !== hamperId) } : recipient;
    }));
  }
  function continueStep() {
    setError("");
    if (step === 0) {
      if (!recipients.length) { setError("Add at least one recipient."); return; }
      if (giftPackages.some(pkg => !recipients.some(recipient => recipient.assignedHamperIds.includes(pkg.id)))) { setError("Please assign every hamper to a recipient before continuing."); return; }
      if (recipients.some(recipient => !recipient.name.trim())) { setError("Please enter a name for every recipient."); return; }
    }
    if (step === 1 && !isValidPhoneNumber(form.phone)) {
      setError("Enter a valid phone number with country code (e.g. +91 98765 43210 or +44 7700 900123).");
      return;
    }
    setStep(current => Math.min(2, current + 1));
  }
  function authPhone(value: string) {
    const compact = value.trim().replace(/[\s().-]/g, "");
    const digits = compact.replace(/\D/g, "");
    if (/^\d{10}$/.test(digits)) return "+91" + digits;
    if (/^91\d{10}$/.test(digits) && !compact.startsWith("+")) return "+" + digits;
    return compact;
  }
  async function sendCheckoutOtp() {
    setCheckoutAuthBusy(true); setCheckoutAuthMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOtp({ phone: authPhone(form.phone), options: { shouldCreateUser: true, data: { full_name: form.name.trim() } } });
      if (error) throw error;
      setCheckoutOtpSent(true); setCheckoutAuthMessage("A verification code has been sent to your mobile number.");
    } catch (e) { setCheckoutAuthMessage(e instanceof Error ? e.message : "Could not send the verification code."); }
    finally { setCheckoutAuthBusy(false); }
  }
  async function verifyCheckoutOtp() {
    setCheckoutAuthBusy(true); setCheckoutAuthMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.verifyOtp({ phone: authPhone(form.phone), token: checkoutOtp.trim(), type: "sms" });
      if (error) throw error;
      setCheckoutAuthenticated(true); setCheckoutAuthMessage("Mobile number verified. Your 10% registered-customer discount will be applied at checkout.");
    } catch (e) { setCheckoutAuthMessage(e instanceof Error ? e.message : "The verification code could not be verified."); }
    finally { setCheckoutAuthBusy(false); }
  }
  async function signInWithCheckoutPassword() {
    setCheckoutAuthBusy(true); setCheckoutAuthMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({ phone: authPhone(form.phone), password: checkoutPassword });
      if (error) throw error;
      setCheckoutAuthenticated(true); setCheckoutAuthMessage("Signed in. Your 10% registered-customer discount will be applied at checkout.");
    } catch (e) { setCheckoutAuthMessage(e instanceof Error ? e.message : "Could not sign in with those details."); }
    finally { setCheckoutAuthBusy(false); }
  }
  async function setCheckoutAccountPassword() {
    if (newAccountPassword.length < 8) { setCheckoutAuthMessage("Use a password with at least 8 characters."); return; }
    setCheckoutAuthBusy(true); setCheckoutAuthMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password: newAccountPassword });
      if (error) throw error;
      setNewAccountPassword(""); setCheckoutAuthMessage("Password saved. You can use mobile OTP or this password next time.");
    } catch (e) { setCheckoutAuthMessage(e instanceof Error ? e.message : "Could not save your password."); }
    finally { setCheckoutAuthBusy(false); }
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== 2) return;
    if (!isValidPhoneNumber(form.phone)) {
      setStep(1);
      setError("Enter a valid phone number with country code (e.g. +91 98765 43210 or +44 7700 900123) before continuing to payment.");
      return;
    }
    setError(""); setSubmitting(true);
    try {
      const response=await fetch("/api/enquiries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form, checkoutMode: checkoutAuthenticated ? "registered" : "guest", cartItems: cartProducts.filter(line => !line.product.isCuratedHamper && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(line.productId)).map(line => ({ productId: line.productId, quantity: line.quantity })), giftPackages: recipients.flatMap(recipient => recipient.assignedHamperIds.map(hamperId => { const pkg = giftPackages.find(item => item.id === hamperId)!; return { ...pkg, recipientName: recipient.name, occasion: recipient.occasion, deliveryDate: useSharedDeliveryAddress ? sharedDelivery.deliveryDate : recipient.deliveryDate, deliveryAddress: useSharedDeliveryAddress ? sharedDelivery.address : recipient.deliveryAddress, deliveryPostcode: useSharedDeliveryAddress ? sharedDelivery.postcode : recipient.deliveryPostcode, deliveryLat: useSharedDeliveryAddress ? sharedDelivery.lat : recipient.deliveryLat, deliveryLon: useSharedDeliveryAddress ? sharedDelivery.lon : recipient.deliveryLon, deliveryInstructions: useSharedDeliveryAddress ? sharedDelivery.instructions : recipient.deliveryInstructions, recipientMessage: recipient.recipientMessage, items: pkg.hamperType === "curated" ? [] : pkg.items.filter(item => new RegExp("^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$","i").test(item.productId)), addons: pkg.addons.filter(addon => new RegExp("^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$","i").test(addon.productId)).map(addon => ({ addonId: addon.productId, quantity: addon.quantity })) }; }))})});
      const result=await response.json();
      if(!response.ok || !result.ok) throw new Error(result.error||"We couldn't save your enquiry. Please try again.");
      setSubmittedEnquiryId(String(result.enquiryId || ""));
      setSubmittedAmount(cartTotal);
      setSuccess(true);
    } catch(e) {
      setError(e instanceof Error ? e.message : "We couldn’t complete your request just now. Please try again.");
    } finally { setSubmitting(false); }
  }
  function reset() {setGiftPackages([]);if(addressLookupTimer.current)clearTimeout(addressLookupTimer.current);addressLookupController.current?.abort();setAddressBusy(false);setSuggestions([]);setForm(blank);setStep(0);setError("");setSuccess(false);setSubmittedEnquiryId("");setSubmittedAmount(0);setCheckoutGate(false);setCheckoutOtpSent(false);setCheckoutOtp("");setCheckoutPassword("");setNewAccountPassword("");setCheckoutAuthenticated(false);setCheckoutMethod("otp");setCheckoutAuthMessage("");setCart([]);setHamperDraft([]);setCartOpen(false);}

  const today=new Date(); const minDate=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const googleMapsUrl=form.deliveryLat!==null && form.deliveryLon!==null
    ? `https://www.google.com/maps/search/?api=1&query=${form.deliveryLat},${form.deliveryLon}`
    : "";

  return <main>
    <div className="announcement">Thoughtful gifting · Considered details · Made personal</div>
    <header className="site-header">
      <a className="brand" href="#" aria-label="Vasthrapetty home"><img className="brand-logo" src="/images/vasthrapetty-emblem.png" alt="" /><span className="brand-wordmark">VASTHRAPETTY</span></a>
      <div className="header-info-links" aria-label="Customer information"><a href="/about">About</a><a href="/contact">Contact</a><a href="/shipping">Shipping &amp; Delivery</a><a href="/refunds">Refunds</a><a href="/cancellations">Cancellations</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div>
      <nav><button type="button" className="cart-nav" onClick={()=>setCartOpen(true)} aria-label={`Open cart, ${cartCount} items`}><span className="cart-nav-icon-wrap"><svg className="cart-nav-icon" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 5h4l3.2 16.2a2 2 0 0 0 2 1.6h13.5a2 2 0 0 0 1.9-1.4L31 10H9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/><circle cx="13" cy="27" r="2" fill="currentColor"/><circle cx="25" cy="27" r="2" fill="currentColor"/></svg><span className="cart-nav-count">{cartCount}</span></span><span className="cart-nav-label">Cart</span></button><a className="nav-admin" href="/admin">Admin ↗</a></nav>
    </header>
    <TestimonialsRibbon testimonials={testimonials}/>
    <section className="homepage-hero" aria-label="Featured products and brand film">
      {heroProducts.length > 0 && <div className="hero-products-section">
        <div className={`hero-products-grid hero-products-count-${Math.min(heroProducts.length, 10)}`}>{heroProducts.map(product => {
          const isHamper = Boolean(product.isCuratedHamper || product.id.startsWith("curated-hamper:"));
          return <StoreProductCard key={product.id} name={product.name}
            href={isHamper ? `/item/hamper/${product.id.replace("curated-hamper:","")}` : `/item/${product.catalogueType || "product"}/${product.id}`}
            imageUrl={product.imageUrl} price={Number(product.price)} salePrice={product.salePrice} disabled={product.isOutOfStock || false} maxQuantity={product.stockQuantity ?? 20}
            eyebrow={product.categoryName || "Featured selection"}
            badge={(product.heroBadgeLabel || product.heroBadgeSubtitle || product.heroCountdownAt) ? <span className="hero-product-sticker">{product.heroBadgeLabel ? <strong>{product.heroBadgeLabel}</strong> : null}{product.heroBadgeSubtitle ? <small>{product.heroBadgeSubtitle}</small> : null}{product.heroCountdownAt ? <HeroCountdown target={product.heroCountdownAt}/> : null}</span> : null}
            quantity={cart.filter(line=>line.productId===product.id&&(isHamper||line.hamperId===activeHamperId)).reduce((sum,line)=>sum+line.quantity,0)}
            addLabel={isHamper ? "Add to cart" : "Add to hamper"} statusLabel={isHamper ? "In your shopping bag" : "In your hamper"}
            onAdd={()=>isHamper ? addToCart(product.id) : changeCartHamperQuantity(product.id,1)}
            onRemoveOne={()=>isHamper ? removeOneFromCart(product.id) : changeCartHamperQuantity(product.id,-1)}/>;
        })}</div>
      </div>}
      <div className="hero-film-panel"><video className="hero-video-media" autoPlay muted loop playsInline preload="metadata" aria-label="Vasthrapetty collection film"><source src="/videos/vasthrapetty-hero.mp4" type="video/mp4"/>Your browser does not support HTML5 video.</video></div>
    </section>
    <section className="section" id="collection">
      <div className="section-heading"><div className="eyebrow">The collection</div><h2>How would you like<br/><em>to make someone feel special?</em></h2><p>Start by choosing the kind of hamper you'd like to create.</p></div>
      {!catalogueChoice ? <div className="catalogue-choice-grid">
        <button type="button" className="catalogue-choice-card catalogue-choice-curated" onClick={()=>setCatalogueChoice("curated")}>
          <span className="eyebrow">Thoughtfully put together</span><strong>Choose a curated hamper</strong><span>Explore our ready-made collections, selected and arranged by Vasthrapetty. No customisation needed.</span><span className="catalogue-choice-link">Explore curated hampers ↗</span>
        </button>
        <button type="button" className="catalogue-choice-card catalogue-choice-custom" onClick={()=>setCatalogueChoice("custom")}>
          <span className="eyebrow">Make it personal</span><strong>Create your own hamper</strong><span>Choose individual products and add-ons to put together a gift that's uniquely yours.</span><span className="catalogue-choice-link">Build your own hamper ↗</span>
        </button>
      </div> : <>
        <div className="catalogue-choice-toolbar">
          <button type="button" className="catalogue-back-link" onClick={()=>setCatalogueChoice(null)}>← Change hamper type</button>
          <div className="eyebrow">{catalogueChoice === "curated" ? "Ready-made collection" : "Build your own collection"}</div>
        </div>
        {catalogueChoice === "curated" ? <>
          <h3>Curated hampers</h3>
          {curatedHampers.length ? <div className="product-grid curated-hamper-grid">{curatedHampers.map(hamper=><StoreProductCard key={hamper.id} name={hamper.name} href={`/item/hamper/${hamper.id}`} imageUrl={hamper.imageUrl} price={Number(hamper.price)} salePrice={hamper.salePrice} eyebrow="Ready-made hamper" disabled={hamper.isOutOfStock} maxQuantity={hamper.isOutOfStock ? 0 : 20} quantity={cart.filter(line=>line.productId==="curated-hamper:"+hamper.id).reduce((sum,line)=>sum+line.quantity,0)} addLabel="Add to cart" statusLabel="In your shopping bag" onAdd={()=>addToCart("curated-hamper:"+hamper.id)} onRemoveOne={()=>removeOneFromCart("curated-hamper:"+hamper.id)}/>)}</div> : <div className="empty-catalogue">Our curated collection is being thoughtfully prepared. Please check back soon or create your own hamper.</div>}
        </> : <>
          <div className="custom-builder-layout"><div className="custom-builder-products">
          <h3>Choose your products</h3>
          <p className="catalogue-intro">Choose the products and add-ons for your hamper. Your hamper preview updates as you add each item.</p>
          {products.length ? <div className="product-grid custom-builder-grid">{products.map(product=><article className="product-card" key={product.id}>
            <div className="product-image"><Link href={`/item/product/${product.id}`} aria-label={`View ${product.name}`}>{product.imageUrl?<Image src={product.imageUrl} alt={product.name} width={700} height={700} unoptimized/>:<div className="product-placeholder">{product.name}</div>}</Link></div>
            <div className="product-info"><h3>{product.name}</h3><PriceDisplay price={Number(product.price)} salePrice={product.salePrice}/><CartActionControl name={product.name} price={effectivePrice(Number(product.price),product.salePrice)} quantity={hamperDraft.find(line=>line.productId===product.id)?.quantity||0} addLabel="Add to hamper" statusLabel="In your hamper" disabled={product.isOutOfStock || false} maxQuantity={product.stockQuantity ?? 20} onAdd={()=>addToHamperDraft(product.id)} onRemoveOne={()=>updateHamperDraftQuantity(product.id,(hamperDraft.find(line=>line.productId===product.id)?.quantity||0)-1)}/></div>
          </article>)}</div> : <div className="empty-catalogue">Our collection is being thoughtfully prepared. Please enquire to begin a bespoke hamper.</div>}
          {addons.length>0 && <div className="custom-addon-catalogue">
            <div className="eyebrow">The finishing touches</div><h3>Add-ons</h3><p className="catalogue-intro">Discover the little extras that make a gift more personal. You can choose add-ons for each recipient when you personalise your hamper.</p>
            <div className="product-grid custom-addon-grid">{addons.map(item=><article className="product-card" key={item.id}>
              <div className="product-image"><Link href={`/item/addon/${item.id}`} aria-label={`View ${item.name}`}>{item.imageUrl?<Image src={item.imageUrl} alt={item.name} width={700} height={700} unoptimized/>:<div className="product-placeholder">{item.name}</div>}</Link></div>
              <div className="product-info"><h3>{item.name}</h3><PriceDisplay price={Number(item.price)} salePrice={item.salePrice}/><CartActionControl name={item.name} price={effectivePrice(Number(item.price),item.salePrice)} quantity={hamperDraft.find(line=>line.productId===item.id)?.quantity||0} addLabel="Add to hamper" statusLabel="In your hamper" disabled={item.isOutOfStock || false} maxQuantity={item.stockQuantity ?? 20} onAdd={()=>addToHamperDraft(item.id)} onRemoveOne={()=>updateHamperDraftQuantity(item.id,(hamperDraft.find(line=>line.productId===item.id)?.quantity||0)-1)}/></div>
            </article>)}</div>
          </div>}
                    </div><aside className="hamper-builder-summary">
            <div className="hamper-builder-heading"><div><div className="eyebrow">Your selection</div><h4>Your hamper</h4></div><span className="hamper-builder-count">{hamperDraft.reduce((sum,line)=>sum+line.quantity,0)} items</span></div>
            <div className="hamper-live-preview"><div className="hamper-preview-copy"><span className="eyebrow">A gift taking shape</span><strong>{hamperDraft.length ? "Look what you’re putting together" : "Your story starts here"}</strong><span>{hamperDraft.length ? "Every choice appears in your hamper as you build it." : "Choose something from the collection and watch your hamper come to life."}</span></div><div className="hamper-preview-stage"><div className="brand-hamper-box" data-filled={hamperDraft.reduce((sum,line)=>sum+line.quantity,0)>0}><div className="brand-hamper-lid"></div><div className="brand-hamper-tissue"></div><div className="brand-hamper-fill">{Array.from({length:Math.min(4,hamperDraft.reduce((sum,line)=>sum+line.quantity,0))},(_,index)=><span className="brand-hamper-item" key={index}/>)}</div><div className="brand-hamper-front"><span>V</span></div></div><div className="brand-hamper-caption">{hamperDraft.reduce((sum,line)=>sum+line.quantity,0)} thoughtfully chosen pieces</div></div></div>
            {hamperDraft.length>0 ? <div className="hamper-builder-lines">{hamperDraft.map(line=>{const item=[...products,...addons].find(product=>product.id===line.productId);return item?<div className="hamper-builder-line" key={line.productId}><div className="hamper-builder-item"><span>{item.name}</span><small>₹{effectivePrice(Number(item.price),item.salePrice).toLocaleString("en-IN")} each</small></div><div className="hamper-builder-controls"><div className="hamper-builder-quantity"><button type="button" aria-label={"Remove one "+item.name} onClick={()=>updateHamperDraftQuantity(line.productId,line.quantity-1)}>−</button><span>{line.quantity}</span><button type="button" aria-label={"Add one "+item.name} onClick={()=>updateHamperDraftQuantity(line.productId,line.quantity+1)} disabled={line.quantity>=Math.min(20,item.stockQuantity ?? 20)}>＋</button></div><button type="button" className="hamper-builder-remove" onClick={()=>updateHamperDraftQuantity(line.productId,0)}>Remove</button></div><strong className="hamper-builder-subtotal">₹{(effectivePrice(Number(item.price),item.salePrice)*line.quantity).toLocaleString("en-IN")}</strong></div>:null;})}</div> : <p className="hamper-builder-empty">Your hamper is empty. Add products or finishing touches from the collection above.</p>}
            <div className="hamper-builder-footer"><span>Estimated hamper subtotal</span><strong>₹{hamperDraft.reduce((sum,line)=>{const item=[...products,...addons].find(product=>product.id===line.productId);return sum+(item?effectivePrice(Number(item.price),item.salePrice)*line.quantity:0);},0).toLocaleString("en-IN")}</strong></div>
            <button type="button" className="button hamper-builder-confirm" disabled={!hamperDraft.length} onClick={addHamperDraftToCart}>Confirm hamper & add to cart <span>↗</span></button>{cart.some(line=>line.hamperId) && <button type="button" className="button button-outline hamper-builder-new" onClick={()=>{setHamperDraft([]);document.getElementById("collection")?.scrollIntoView({behavior:"smooth",block:"start"});}}>＋ Create another custom hamper</button>}
          </aside></div>
        </>}
      </>}
    </section>
    <section className="note-band"><h2>A little more personal. A little more memorable.</h2><p>THOUGHTFULLY CURATED · BEAUTIFULLY GIFTED</p></section>
    <section className="section enquiry-section" id="enquire">
      <div className="section-heading"><div className="eyebrow">Begin a conversation</div><h2>Tell us what you have in mind.</h2><p>Share a few details and our team will help bring your gifting idea together.</p></div>
      <div className="enquiry-wrap">
      {success ? <div className="success-card" role="status">
        <div className="eyebrow">Cashfree checkout · Sandbox mode</div>
        <div className="success-check">₹</div>
        <h2>Your gifting order is ready.</h2>
        <p>Your enquiry and recipient details have been saved. Continue to Cashfree's secure test checkout to complete a sandbox payment.</p>
        {submittedEnquiryId && <p><b>Enquiry reference:</b> {submittedEnquiryId}</p>}
        <div className="demo-payment-summary">
          <div><span>Indicative product subtotal</span><b>₹{submittedAmount.toLocaleString("en-IN")}</b></div>
          {cartProducts.map(line=><div key={line.productId}><span>{line.product.name} × {line.quantity}</span><span>₹{(effectivePrice(Number(line.product.price),line.product.salePrice)*line.quantity).toLocaleString("en-IN")}</span></div>)}
          <div><span>Final payable amount</span><span>Recalculated securely from saved catalogue prices</span></div>
          <div><span>Delivery and taxes</span><span>Not included; to be confirmed separately</span></div>
        </div>
        <CashfreeCheckout enquiryId={submittedEnquiryId}/>
        <p className="form-note">Sandbox only. No live payment will be collected.</p>
      </div> :
      <form ref={enquiryFormRef} className="enquiry-card" onSubmit={submit} noValidate onKeyDown={e=>{if(e.key==="Enter" && (e.target as HTMLElement).tagName!=="TEXTAREA" && (e.target as HTMLElement).tagName!=="BUTTON"){e.preventDefault();}}}>
        <div className="eyebrow">Your gifting brief · Step {String(step+1).padStart(2,"0")} of 03</div><div className="step-top"><h2>{steps[step]}</h2><span>{Math.round(((step+1)/3)*100)}%</span></div><div className="progress-track"><span style={{width:`${((step+1)/3)*100}%`}}/></div>

        {step===0 && <section className="form-step"><div className="eyebrow">Recipients & hamper allocation</div><h3>Who are you gifting?</h3><p>Add each recipient, then select the completed hampers they should receive. A recipient can receive multiple hampers; each hamper can be assigned only once.</p>
          {!giftPackages.length && <div className="gift-allocation"><b>No completed hampers in your order</b><small>Build or choose your hampers first, then return here to assign them.</small></div>}
          <div className="delivery-address-mode"><div className="eyebrow">Delivery details</div><h4>Where should the gifts be delivered?</h4><div className="gift-arrangement-options"><label className={`gift-arrangement-choice${useSharedDeliveryAddress?" selected":""}`}><input type="radio" name="deliveryAddressMode" checked={useSharedDeliveryAddress} onChange={()=>setUseSharedDeliveryAddress(true)}/><span><b>One common address</b><small>Enter the delivery address once for all recipients.</small></span></label><label className={`gift-arrangement-choice${!useSharedDeliveryAddress?" selected":""}`}><input type="radio" name="deliveryAddressMode" checked={!useSharedDeliveryAddress} onChange={()=>setUseSharedDeliveryAddress(false)}/><span><b>Different addresses</b><small>Enter a separate delivery address for each recipient.</small></span></label></div>{useSharedDeliveryAddress && <><label className="form-field"><span>Apartment Number</span><input value={sharedDelivery.instructions} onChange={e=>updateSharedDelivery({instructions:e.target.value})} placeholder="Apartment number"/></label><label className="form-field"><span>Delivery address</span><AddressAutocompleteInput value={sharedDelivery.address} postcode={sharedDelivery.postcode} placeholder="Start typing the common delivery address" onChange={value=>updateSharedDelivery({address:value,postcode:"",lat:null,lon:null})} onSelect={place=>updateSharedDelivery({address:place.formattedAddress,postcode:place.postcode,lat:place.latitude,lon:place.longitude})}/></label><label className="form-field"><span>PIN code</span><input value={sharedDelivery.postcode} onChange={e=>updateSharedDelivery({postcode:e.target.value})} placeholder="PIN code"/></label><label className="form-field"><span>Delivery date</span><input type="date" min={minDate} value={sharedDelivery.deliveryDate} onChange={e=>updateSharedDelivery({deliveryDate:e.target.value})}/></label></>}</div>
          {recipients.map((recipient,index)=><div className="gift-package-card" key={recipient.id}>
            <div className="gift-package-card-heading"><div><div className="eyebrow">Recipient {String(index+1).padStart(2,"0")}</div><h4>{recipient.name.trim() || "Who is this hamper for?"}</h4></div>{recipients.length>1&&<button type="button" className="quiet-action" onClick={()=>removeRecipient(recipient.id)}>Remove recipient</button>}</div>
            <label className="form-field"><span>Recipient name</span><input value={recipient.name} onChange={e=>updateRecipient(recipient.id,{name:e.currentTarget.value})} placeholder="Enter the recipient’s name"/></label>
            <div className="two-fields"><label className="form-field"><span>Occasion</span><select value={recipient.occasion} onChange={e=>updateRecipient(recipient.id,{occasion:e.target.value})}><option value="">Select occasion</option>{["Wedding","Engagement","Anniversary","Birthday","Festive gifting","Housewarming","Retirement","Thoughtful surprise","Other"].map(x=><option key={x}>{x}</option>)}</select></label>{!useSharedDeliveryAddress && <label className="form-field"><span>Delivery date</span><input type="date" min={minDate} value={recipient.deliveryDate} onChange={e=>updateRecipient(recipient.id,{deliveryDate:e.target.value})}/></label>}</div>
            <div className="gift-allocation"><b>Assign hampers</b><small>Select every hamper this recipient should receive. Product photos help you identify each gift.</small>
              <div className="recipient-hamper-options">{giftPackages.map((pkg,hamperIndex)=>{const curated=curatedHampers.find(h=>h.id===pkg.curatedHamperId);const assignedTo=recipients.find(other=>other.id!==recipient.id&&other.assignedHamperIds.includes(pkg.id));const selected=recipient.assignedHamperIds.includes(pkg.id);const hamperItems=pkg.hamperType==="curated"?[]:[...pkg.items,...pkg.addons].map(line=>[...products,...addons].find(product=>product.id===line.productId)).filter((product):product is Product=>Boolean(product));const photos=pkg.hamperType==="curated"?(curated?.imageUrl?[curated.imageUrl]:[]):[];const title=pkg.hamperType==="curated"?(curated?.name||"Curated hamper"):"Custom hamper";const description=pkg.hamperType==="curated"?(curated?.contents.join(" · ")||"Fixed curated gift"):`Custom selection · ${hamperItems.length} products and add-ons`;return <label className={`recipient-hamper-option${selected?" selected":""}${assignedTo?" unavailable":""}`} key={pkg.id}><input type="checkbox" checked={selected} disabled={Boolean(assignedTo)} onChange={e=>assignHamper(recipient.id,pkg.id,e.target.checked)}/><span className="recipient-hamper-thumbnails">{photos.length?<span className="recipient-hamper-thumbnail"><Image src={photos[0]} alt="" width={76} height={76} unoptimized/></span>:<span className="recipient-hamper-thumbnail recipient-hamper-no-image recipient-hamper-custom-icon">V</span>}</span><span className="recipient-hamper-details"><span className="recipient-hamper-title"><b>{title}</b><small>{selected?"Selected":"Select hamper"}</small></span><small>{description||"Gift hamper"}</small>{assignedTo&&<small className="recipient-hamper-assigned">Assigned to {assignedTo.name||"another recipient"}</small>}</span></label>;})}</div>
            </div>
            {!useSharedDeliveryAddress && <><label className="form-field"><span>Apartment Number</span><input value={recipient.deliveryInstructions} onChange={e=>updateRecipient(recipient.id,{deliveryInstructions:e.target.value})} placeholder="Apartment number"/></label><label className="form-field"><span>Delivery address</span><AddressAutocompleteInput value={recipient.deliveryAddress} postcode={recipient.deliveryPostcode} placeholder="Start typing the delivery address" onChange={value=>updateRecipient(recipient.id,{deliveryAddress:value,deliveryLat:null,deliveryLon:null,deliveryPostcode:""})} onSelect={place=>updateRecipient(recipient.id,{deliveryAddress:place.formattedAddress,deliveryPostcode:place.postcode,deliveryLat:place.latitude,deliveryLon:place.longitude})}/></label><label className="form-field"><span>PIN code</span><input value={recipient.deliveryPostcode} onChange={e=>updateRecipient(recipient.id,{deliveryPostcode:e.target.value})} placeholder="PIN code"/></label></>}
          </div>)}
          <button type="button" className="button button-outline gift-add-package" onClick={addRecipient}>＋ Add another recipient</button>
          {giftPackages.length>0&&<div className="gift-allocation"><b>Your gifts are taking shape</b><small>{giftPackages.filter(pkg=>recipients.some(recipient=>recipient.assignedHamperIds.includes(pkg.id))).length} of {giftPackages.length} hampers have a recipient. Any remaining gifts can be chosen before you continue.</small></div>}
        </section>}
        {step===1 && <section className="form-step"><div className="eyebrow">Your details</div><h3>Where can we reach you?</h3><p>Share your contact details so our team can discuss the hamper with you.</p><div className="two-fields"><label className="form-field"><span>Your name *</span><input autoComplete="name" value={form.name} onChange={e=>change("name",e.target.value)} placeholder="Name"/></label><label className="form-field"><span>WhatsApp number *</span><input type="tel" autoComplete="tel" value={form.phone} onChange={e=>change("phone",e.target.value)} placeholder="+91 98765 43210 or +44 7700 900123"/></label></div><label className="form-field"><span>Email (optional)</span><input type="text" inputMode="email" autoComplete="email" value={form.email} onChange={e=>change("email",e.target.value)} placeholder="Email address"/></label><label className="form-field"><span>Anything else you&apos;d like us to know? (optional)</span><textarea value={form.brief} onChange={e=>change("brief",e.target.value)} placeholder="Additional notes for our team."/></label></section>}        {step===2 && <section className="form-step"><div className="eyebrow">Final check</div><h3>Review your gifting order</h3><p>Review each recipient and the hampers assigned to them before sending your enquiry.</p>{useSharedDeliveryAddress && <div className="gift-package-card"><div className="review-address"><b>Common delivery details</b><span>{[sharedDelivery.address,sharedDelivery.postcode,sharedDelivery.instructions].filter(Boolean).join(", ")||"Address not added"}</span><span>{sharedDelivery.deliveryDate||"Delivery date not selected"}</span></div></div>}{recipients.map((recipient,index)=><div className="gift-package-card" key={recipient.id}><div className="eyebrow">Recipient {index+1}</div><h4>{recipient.name}</h4>{giftPackages.filter(pkg=>recipient.assignedHamperIds.includes(pkg.id)).map(pkg=><div className="review-hamper-row" key={pkg.id}><b>{pkg.hamperType==="curated"?(curatedHampers.find(h=>h.id===pkg.curatedHamperId)?.name||"Curated hamper"):"Custom hamper"}</b><small>{pkg.hamperType==="curated"?(curatedHampers.find(h=>h.id===pkg.curatedHamperId)?.contents.join(" · ")||"Fixed curated gift"):[...pkg.items.map(item=>([...products,...addons].find(p=>p.id===item.productId)?.name||"Item")+" × "+item.quantity),...pkg.addons.map(item=>(addons.find(p=>p.id===item.productId)?.name||"Add-on")+" × "+item.quantity)].join(", ")}</small></div>)}<div className="review-address"><b>Delivery destination</b><span>{[useSharedDeliveryAddress?sharedDelivery.address:recipient.deliveryAddress,useSharedDeliveryAddress?sharedDelivery.postcode:recipient.deliveryPostcode,useSharedDeliveryAddress?sharedDelivery.instructions:recipient.deliveryInstructions].filter(Boolean).join(", ")||"Address not added"}</span>{!useSharedDeliveryAddress && <span>{recipient.deliveryDate||"Delivery date not selected"}</span>}</div><p><b>Occasion:</b> {recipient.occasion||"Not specified"}</p></div>)}<div className="cart-total"><span>Estimated product subtotal</span><b>₹{cartTotal.toLocaleString("en-IN")}</b></div><p className="cart-disclaimer">Next, you’ll continue to a demo checkout to test the payment experience. No money will be collected. Delivery, taxes and any unpriced custom additions will be confirmed separately.</p>{checkoutGate && <div className="gift-package-card checkout-login-gate"><div className="eyebrow">Registered customer benefit</div><h3>Sign in and save 10%</h3><p>Verify your mobile number to receive 10% off the product total. You can also continue as a guest without a discount.</p>{checkoutAuthenticated ? <div><b>Mobile number verified</b><p>Your 10% discount will be applied when the order total is calculated.</p><label className="form-field"><span>Set a password for future checkouts (optional)</span><input type="password" autoComplete="new-password" value={newAccountPassword} onChange={e=>setNewAccountPassword(e.target.value)} placeholder="At least 8 characters"/></label><button type="button" className="button button-outline" disabled={checkoutAuthBusy||!newAccountPassword} onClick={setCheckoutAccountPassword}>Save password</button></div> : <><div className="gift-arrangement-options"><label className={"gift-arrangement-choice"+(checkoutMethod==="otp"?" selected":"")}><input type="radio" name="checkoutMethod" checked={checkoutMethod==="otp"} onChange={()=>{setCheckoutMethod("otp");setCheckoutAuthMessage("");}}/><span><b>Mobile OTP</b><small>Sign in or create your account using a verification code.</small></span></label><label className={"gift-arrangement-choice"+(checkoutMethod==="password"?" selected":"")}><input type="radio" name="checkoutMethod" checked={checkoutMethod==="password"} onChange={()=>{setCheckoutMethod("password");setCheckoutAuthMessage("");}}/><span><b>Mobile number + password</b><small>For customers who have already set a password.</small></span></label></div>{checkoutMethod==="otp" ? (checkoutOtpSent ? <><label className="form-field"><span>Verification code</span><input inputMode="numeric" autoComplete="one-time-code" value={checkoutOtp} onChange={e=>setCheckoutOtp(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6-digit code"/></label><button type="button" className="button" disabled={checkoutAuthBusy||checkoutOtp.length!==6} onClick={verifyCheckoutOtp}>{checkoutAuthBusy?"Verifying…":"Verify mobile number"}</button><button type="button" className="quiet-action" disabled={checkoutAuthBusy} onClick={sendCheckoutOtp}>Resend code</button></> : <button type="button" className="button" disabled={checkoutAuthBusy||!isValidPhoneNumber(form.phone)} onClick={sendCheckoutOtp}>{checkoutAuthBusy?"Sending code…":"Send mobile OTP"}</button>) : <><label className="form-field"><span>Password</span><input type="password" autoComplete="current-password" value={checkoutPassword} onChange={e=>setCheckoutPassword(e.target.value)} placeholder="Your password"/></label><button type="button" className="button" disabled={checkoutAuthBusy||!checkoutPassword} onClick={signInWithCheckoutPassword}>{checkoutAuthBusy?"Signing in…":"Sign in"}</button></>}</>}{checkoutAuthMessage&&<p className="form-note" role="status">{checkoutAuthMessage}</p>}<button type="button" className="quiet-action" onClick={()=>{setCheckoutMethod("guest");setCheckoutAuthenticated(false);setCheckoutAuthMessage("Guest checkout selected. The 10% registered-customer discount will not apply.");}}>Continue as guest — no discount</button></div>}</section>}

        {error&&<div className="form-error" role="alert">{error}</div>}
        <div className="form-actions"><button type="button" className="button button-outline" disabled={step===0||submitting} onClick={()=>setStep(v=>Math.max(0,v-1))}>← Back</button><span className="form-note">You can leave any question unanswered.</span><button type="button" className="button" disabled={submitting} onClick={()=>step<2?continueStep():!checkoutGate?setCheckoutGate(true):(checkoutAuthenticated||checkoutMethod==="guest")?enquiryFormRef.current?.requestSubmit():undefined}>{submitting?"Preparing checkout…":step<2?"Continue →":!checkoutGate?"Continue to login & checkout ↗":checkoutAuthenticated?"Continue to payment ↗":checkoutMethod==="guest"?"Continue as guest ↗":"Complete sign-in first"}</button></div>
      </form>}
      </div>
    </section>
    {cartOpen&&<div className="cart-backdrop" role="presentation"><aside className="cart-drawer" role="complementary" aria-label="Your shopping bag"><div className="cart-drawer-heading"><div><div className="eyebrow">Your selection</div><h2>Your shopping bag</h2></div><button type="button" className="cart-close" onClick={()=>setCartOpen(false)} aria-label="Close cart">×</button></div>{cartProducts.length===0?<div className="cart-empty"><p>Your bag is waiting for something thoughtful.</p><button type="button" className="button" onClick={()=>{setCartOpen(false);document.getElementById("collection")?.scrollIntoView({behavior:"smooth"});}}>Explore the collection</button></div>:<><div className="cart-lines">
            {customCartGroups.map((group,index)=><section className="cart-hamper-card" key={group.id}>
              <div className="cart-hamper-heading"><div><div className="eyebrow">Build your own · hamper {index+1}</div><h3>{group.title}</h3></div><div className="cart-hamper-actions"><span className="cart-hamper-count">{group.lines.reduce((sum,line)=>sum+line.quantity,0)} items</span><button type="button" className="cart-hamper-remove" onClick={()=>setCart(current=>current.filter(line=>group.id==="legacy-custom" ? line.productId.startsWith("curated-hamper:") : line.hamperId!==group.id))}>Remove hamper</button></div></div>
              <div className="cart-hamper-contents">{group.lines.map(line=><div className="cart-hamper-item" key={line.productId}>
                <div className="cart-line-image">{line.product.imageUrl?<Image src={line.product.imageUrl} alt={line.product.name} width={100} height={100} unoptimized/>:<span>V</span>}</div>
                <div className="cart-line-info"><b>{line.product.name}</b><span>₹{effectivePrice(Number(line.product.price),line.product.salePrice).toLocaleString("en-IN")} each</span><div className="cart-quantity"><button type="button" onClick={()=>updateCartQuantity(line.productId,line.quantity-1,line.hamperId)} aria-label={"Decrease "+line.product.name+" quantity"}>−</button><span>{line.quantity}</span><button type="button" onClick={()=>updateCartQuantity(line.productId,line.quantity+1,line.hamperId)} aria-label={"Increase "+line.product.name+" quantity"} disabled={line.quantity>=20}>＋</button><button type="button" className="cart-remove" onClick={()=>updateCartQuantity(line.productId,0,line.hamperId)}>Remove</button></div></div><strong>₹{(effectivePrice(Number(line.product.price),line.product.salePrice)*line.quantity).toLocaleString("en-IN")}</strong>
              </div>)}</div>
              <div className="cart-hamper-subtotal"><span>{group.title} subtotal</span><strong>₹{group.lines.reduce((sum,line)=>sum+effectivePrice(Number(line.product.price),line.product.salePrice)*line.quantity,0).toLocaleString("en-IN")}</strong></div>
            </section>)}
                        {cartProducts.filter(line=>line.product.isCuratedHamper).map(line=><section className="cart-hamper-card cart-curated-card" key={line.hamperId||line.productId}>
              <div className="cart-hamper-heading"><div><div className="eyebrow">Ready-made selection</div><h3>Curated hamper</h3></div><div className="cart-hamper-actions"><span className="cart-hamper-count">{line.quantity} {line.quantity===1?"hamper":"hampers"}</span><button type="button" className="cart-hamper-remove" onClick={()=>setCart(current=>current.filter(item=>item.hamperId!==line.hamperId))}>Remove hamper</button></div></div>
              <div className="cart-hamper-item"><div className="cart-line-image">{line.product.imageUrl?<Image src={line.product.imageUrl} alt={line.product.name} width={100} height={100} unoptimized/>:<span>V</span>}</div><div className="cart-line-info"><b>{line.product.name}</b><span>₹{Number(line.product.price).toLocaleString("en-IN")} each</span><div className="cart-quantity"><button type="button" onClick={()=>updateCartQuantity(line.productId,line.quantity-1)} aria-label="Decrease hamper quantity">−</button><span>{line.quantity}</span><button type="button" onClick={()=>updateCartQuantity(line.productId,line.quantity+1)} aria-label="Increase hamper quantity" disabled={line.quantity>=20}>＋</button><button type="button" className="cart-remove" onClick={()=>updateCartQuantity(line.productId,0)}>Remove</button></div></div><strong>₹{(effectivePrice(Number(line.product.price),line.product.salePrice)*line.quantity).toLocaleString("en-IN")}</strong></div>
            </section>)}
          </div><div className="cart-total"><span>Estimated hamper total</span><b>₹{cartTotal.toLocaleString("en-IN")}</b></div><p className="cart-disclaimer">Delivery and any custom additions will be discussed with our team.</p><button type="button" className="button cart-checkout" onClick={()=>{setCartOpen(false);setGiftPackages(current=>{const base=current[0];const common={recipientName:"",occasion:base?.occasion||form.occasion,deliveryDate:base?.deliveryDate||form.deliveryDate,deliveryAddress:base?.deliveryAddress||form.city,deliveryPostcode:base?.deliveryPostcode||form.pin,deliveryLat:base?.deliveryLat??form.deliveryLat,deliveryLon:base?.deliveryLon??form.deliveryLon,deliveryInstructions:base?.deliveryInstructions||form.deliveryInstructions,recipientMessage:"",notes:"",addons:[] as CartLine[]};const next:GiftPackageDraft[]=[];for(const group of customCartGroups){const customItems=group.lines.filter(line=>line.product.catalogueType!=="addon").map(line=>({productId:line.productId,quantity:line.quantity}));const customAddons=group.lines.filter(line=>line.product.catalogueType==="addon").map(line=>({productId:line.productId,quantity:line.quantity}));if(customItems.length||customAddons.length)next.push({id:group.id,sourceHamperId:group.id,hamperType:"custom",curatedHamperId:"",...common,items:customItems,addons:customAddons});}for(const line of cartProducts.filter(item=>item.product.isCuratedHamper)){const hamperId=line.productId.slice("curated-hamper:".length);for(let count=0;count<line.quantity;count++){const sourceHamperId=line.hamperId?"curated:"+line.hamperId:"curated:"+line.productId+":"+count;next.push({id:sourceHamperId,sourceHamperId,hamperType:"curated",curatedHamperId:hamperId,...common,items:[],addons:[]});}}const existing = new Map(current.map(pkg => [pkg.sourceHamperId, pkg]));return next.map(pkg => existing.get(pkg.sourceHamperId) || pkg);});setStep(0);document.getElementById("enquire")?.scrollIntoView({behavior:"smooth"});}}>Continue to recipients & delivery ↗</button><button type="button" className="cart-clear" onClick={()=>setCart([])}>Clear bag</button></>}</aside></div>}
    <footer className="site-footer"><div className="footer-brand">VASTHRAPETTY</div><p>Elegance in every detail.</p><nav className="site-footer-links" aria-label="Customer information"><a href="/about">About</a><a href="/contact">Contact</a><a href="/shipping">Shipping & Delivery</a><a href="/refunds">Refunds</a><a href="/cancellations">Cancellations</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav><span>© {new Date().getFullYear()} Vasthrapetty</span></footer>
  </main>;
}
