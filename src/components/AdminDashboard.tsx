"use client";

import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { User } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import CRM from "@/components/CRM";
import BusinessInformation from "@/components/BusinessInformation";

type Category = { id: string; name: string; slug: string };
type Testimonial = { id: string; customer_name: string; quote: string; image_path: string | null; display_order: number; is_published: boolean };
type CuratedHamperAdmin = { id: string; name: string; description: string | null; price: number | string; sale_price: number | string | null; status: string; is_hero: boolean; hero_sort_order: number; hero_badge_label: string | null; hero_badge_subtitle: string | null; hero_countdown_at: string | null; curated_hamper_images?: { storage_path: string; display_order: number }[]; curated_hamper_components?: { component_type: "product" | "addon"; product_id: string; quantity: number }[] };
type Product = { id: string; name: string; description: string | null; price: number | string; sale_price: number | string | null; stock_quantity: number | null; is_out_of_stock: boolean; status: string; is_hero: boolean; hero_sort_order: number; hero_badge_label: string | null; hero_badge_subtitle: string | null; hero_countdown_at: string | null; catalogue_type: "product" | "addon"; category_id: string | null; categories?: { name: string } | null; product_images?: { storage_path: string; display_order: number }[] };
type Payment = { id: string; enquiry_id: string; amount: number | string; currency: string; provider: string; payment_method: string | null; provider_signature_verified?: boolean; status: string; provider_order_id: string | null; provider_payment_id: string | null; gateway_fee: number | string | null; settlement_amount: number | string | null; refunded_amount: number | string; created_at: string; paid_at: string | null; settled_at: string | null; refunded_at: string | null };
type Enquiry = { id: string; created_at: string; status: string; order_stage: string; demo_payment_status: "not_attempted" | "failed" | "succeeded"; demo_payment_amount: number | null; demo_payment_attempt_count: number; demo_payment_updated_at: string | null; occasion: string | null; budget: string | null; delivery_date: string | null; delivery_address: string | null; delivery_postcode: string | null; delivery_latitude?: number | null; delivery_longitude?: number | null; notes: string | null; original_form_payload?: Record<string, unknown> | null; customers?: { full_name: string | null; whatsapp_number: string | null; email: string | null } | null; enquiry_items?: { product_name_snapshot: string; unit_price_snapshot: number | null; quantity?: number }[]; enquiry_addons?: { addon_name: string }[]; gift_packages?: { id: string; package_number: number; hamper_type?: "custom" | "curated"; hamper_name_snapshot?: string | null; hamper_price_snapshot?: number | null; preparation_status: string; dispatch_status: string; customer_confirmation_status: string; review_status: string; review_rating: number | null; recipient_name: string | null; occasion: string | null; delivery_date: string | null; delivery_address: string | null; delivery_postcode: string | null; recipient_message: string | null; delivery_instructions: string | null; gift_package_items?: { product_name_snapshot: string; unit_price_snapshot: number; quantity: number }[]; gift_package_addons?: { addon_name: string; quantity: number; unit_price_snapshot?: number | null }[] }[] };
const money = (n: number | string) => "₹" + Number(n || 0).toLocaleString("en-IN");
const demoPaymentLabel = (status: Enquiry["demo_payment_status"]) => status === "succeeded" ? "Demo successful" : status === "failed" ? "Demo failed" : "Not attempted";
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export default function AdminDashboard() {
  const [db, setDb] = useState<ReturnType<typeof createSupabaseBrowserClient> | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [adminMembership, setAdminMembership] = useState<{ userId: string; allowed: boolean } | null>(null);
  const isAdmin = user && adminMembership && adminMembership.userId === user.id ? adminMembership.allowed : null;
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [tab, setTab] = useState("overview");
  const [products, setProducts] = useState<Product[]>([]);
  const [curatedHampers, setCuratedHampers] = useState<CuratedHamperAdmin[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [testimonialName, setTestimonialName] = useState("");
  const [testimonialQuote, setTestimonialQuote] = useState("");
  const [testimonialOrder, setTestimonialOrder] = useState("0");
  const [testimonialImage, setTestimonialImage] = useState<File | null>(null);
  const [testimonialImagePath, setTestimonialImagePath] = useState<string | null>(null);
  const [editingTestimonialId, setEditingTestimonialId] = useState<string | null>(null);
  const [savingTestimonial, setSavingTestimonial] = useState(false);
  const [hamperName, setHamperName] = useState("");
  const [hamperDescription, setHamperDescription] = useState("");
  const [hamperPrice, setHamperPrice] = useState("");
  const [hamperStatus, setHamperStatus] = useState<"draft" | "published">("draft");
  const [hamperImages, setHamperImages] = useState<File[]>([]);
  const [hamperComponents, setHamperComponents] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [selectedEnquiry, setSelectedEnquiry] = useState<Enquiry | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingKind, setEditingKind] = useState<"product" | "hamper" | null>(null);
  const [name, setName] = useState("");
  const [stockQuantity, setStockQuantity] = useState("0");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [catalogueType, setCatalogueType] = useState<"hamper" | "product" | "addon">("product");
  const [heroDialog, setHeroDialog] = useState<{ kind: "product" | "hamper"; id: string; name: string; isHero: boolean; badgeLabel: string | null; badgeSubtitle: string | null; countdownAt: string; sortOrder: number } | null>(null);
  const [includeHeroSticker, setIncludeHeroSticker] = useState(false);
  const [heroBadgeLabel, setHeroBadgeLabel] = useState("");
  const [heroBadgeSubtitle, setHeroBadgeSubtitle] = useState("");
  const [heroCountdownAt, setHeroCountdownAt] = useState("");
  const [savingHero, setSavingHero] = useState(false);
  const [images, setImages] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("amount_desc");
  const [deliveryFilter, setDeliveryFilter] = useState("all");
  const [overviewPeriod, setOverviewPeriod] = useState("30");
  const [trendMetric, setTrendMetric] = useState("both");
  const [trendGrouping, setTrendGrouping] = useState("weekly");
  const [overviewSections, setOverviewSections] = useState({ business: true, trends: true, funnel: true, fulfilment: false, payments: false, diagnostics: false });

  const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const client = createSupabaseBrowserClient();
    setDb(client);
    client.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null)).finally(() => setAuthLoading(false));
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      // This callback synchronizes React with Supabase's external Auth session.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, [supabaseConfigured]);

  useEffect(() => {
    if (!db || !user) return;
    let alive = true;
    db.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle().then(({ data, error }) => {
      if (alive) setAdminMembership({ userId: user.id, allowed: !error && !!data });
    });
    return () => { alive = false; };
  }, [db, user]);

  const loadData = useCallback(async (showSpinner = true) => {
    if (!db) return;
    if (showSpinner) setLoading(true);
    setError("");
    const [cats, prods, hampers, enqs, pays, reviews] = await Promise.all([
      db.from("categories").select("id,name,slug").order("display_order"),
      db.from("products").select("id,name,description,price,sale_price,stock_quantity,is_out_of_stock,status,is_hero,hero_sort_order,hero_badge_label,hero_badge_subtitle,hero_countdown_at,catalogue_type,category_id,categories(name),product_images(storage_path,display_order)").order("created_at", { ascending: false }),
      db.from("curated_hampers").select("id,name,description,price,status,is_hero,hero_sort_order,hero_badge_label,hero_badge_subtitle,hero_countdown_at,curated_hamper_images(storage_path,display_order),curated_hamper_components(component_type,product_id,quantity)").order("created_at", { ascending: false }),
      db.from("enquiries").select("id,created_at,status,order_stage,demo_payment_status,demo_payment_amount,demo_payment_attempt_count,demo_payment_updated_at,occasion,budget,delivery_date,delivery_address,delivery_postcode,delivery_latitude,delivery_longitude,notes,original_form_payload,customers(full_name,whatsapp_number,email),enquiry_items(product_name_snapshot,unit_price_snapshot,quantity),enquiry_addons(addon_name),gift_packages(id,package_number,hamper_type,hamper_name_snapshot,hamper_price_snapshot,recipient_name,occasion,delivery_date,delivery_address,delivery_postcode,recipient_message,delivery_instructions,preparation_status,dispatch_status,customer_confirmation_status,review_status,review_rating,gift_package_items(product_name_snapshot,unit_price_snapshot,quantity),gift_package_addons(addon_name,quantity,unit_price_snapshot))").order("created_at", { ascending: false }).limit(1000),
      db.from("payments").select("id,enquiry_id,amount,currency,provider,payment_method,provider_signature_verified,status,provider_order_id,provider_payment_id,gateway_fee,settlement_amount,refunded_amount,created_at,paid_at,settled_at,refunded_at").order("created_at", { ascending: false }).limit(2000),
      db.from("testimonials").select("id,customer_name,quote,image_path,display_order,is_published").order("display_order", { ascending: true }).order("created_at", { ascending: false }),
    ]);
    if (cats.error || prods.error || hampers.error || enqs.error || pays.error || reviews.error) setError(cats.error?.message || prods.error?.message || hampers.error?.message || enqs.error?.message || pays.error?.message || reviews.error?.message || "Could not load workspace data.");
    setCategories((cats.data || []) as Category[]);
    setProducts((prods.data || []) as unknown as Product[]);
    setCuratedHampers((hampers.data || []) as unknown as CuratedHamperAdmin[]);
    setEnquiries((enqs.data || []) as unknown as Enquiry[]);
    setPayments((pays.data || []) as unknown as Payment[]);
    setTestimonials((reviews.data || []) as Testimonial[]);
    setLoading(false);
  }, [db]);

  useEffect(() => {
    if (!isAdmin) return;
    const timer = window.setTimeout(() => { void loadData(false); }, 0);
    return () => window.clearTimeout(timer);
  }, [isAdmin, loadData]);

  const shownEnquiries = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysUntil = (date: string | null) => {
      if (!date) return null;
      const delivery = new Date(date + "T00:00:00");
      return Number.isNaN(delivery.getTime()) ? null : Math.round((delivery.getTime() - today.getTime()) / 86400000);
    };
    return enquiries
      .filter(enquiry => filter === "all" || enquiry.status === filter)
      .filter(enquiry => {
        const days = daysUntil(enquiry.delivery_date);
        if (deliveryFilter === "unscheduled") return days === null;
        if (days === null) return deliveryFilter === "all";
        if (deliveryFilter === "overdue") return days < 0;
        if (deliveryFilter === "next7") return days >= 0 && days <= 7;
        if (deliveryFilter === "next30") return days >= 0 && days <= 30;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "amount_asc") return Number(a.demo_payment_amount || 0) - Number(b.demo_payment_amount || 0);
        if (sortBy === "delivery_asc") return (a.delivery_date || "9999-12-31").localeCompare(b.delivery_date || "9999-12-31");
        if (sortBy === "delivery_desc") return (b.delivery_date || "").localeCompare(a.delivery_date || "");
        if (sortBy === "created_asc") return a.created_at.localeCompare(b.created_at);
        if (sortBy === "created_desc") return b.created_at.localeCompare(a.created_at);
        return Number(b.demo_payment_amount || 0) - Number(a.demo_payment_amount || 0);
      });
  }, [filter, deliveryFilter, sortBy, enquiries]);


  function clearTestimonialEditor() {
    setEditingTestimonialId(null); setTestimonialName(""); setTestimonialQuote("");
    setTestimonialOrder("0"); setTestimonialImage(null); setTestimonialImagePath(null);
  }
  function editTestimonial(item: Testimonial) {
    setEditingTestimonialId(item.id); setTestimonialName(item.customer_name);
    setTestimonialQuote(item.quote); setTestimonialOrder(String(item.display_order));
    setTestimonialImage(null); setTestimonialImagePath(item.image_path); setTab("testimonials");
    setMessage(""); setError("");
  }
  async function saveTestimonial(event: FormEvent) {
    event.preventDefault();
    if (!db) return;
    setSavingTestimonial(true); setError(""); setMessage("");
    let imagePath = testimonialImagePath;
    let uploadedPath: string | null = null;
    try {
      if (testimonialImage) {
        if (!["image/jpeg","image/png","image/webp"].includes(testimonialImage.type) || testimonialImage.size > 5 * 1024 * 1024) {
          throw new Error("Choose a JPG, PNG or WebP image up to 5 MB.");
        }
        const extension = testimonialImage.name.split(".").pop()?.toLowerCase() || "jpg";
        uploadedPath = "testimonials/" + crypto.randomUUID() + "." + extension;
        const { error: uploadError } = await db.storage.from("product-images").upload(uploadedPath, testimonialImage, { contentType: testimonialImage.type });
        if (uploadError) throw uploadError;
        imagePath = uploadedPath;
      }
      const payload = { customer_name: testimonialName.trim(), quote: testimonialQuote.trim(), image_path: imagePath, display_order: Math.max(0, Number(testimonialOrder) || 0) };
      const result = editingTestimonialId
        ? await db.from("testimonials").update(payload).eq("id", editingTestimonialId).select("id,customer_name,quote,image_path,display_order,is_published").single()
        : await db.from("testimonials").insert({ ...payload, is_published: false }).select("id,customer_name,quote,image_path,display_order,is_published").single();
      if (result.error) throw result.error;
      setTestimonials(current => editingTestimonialId
        ? current.map(item => item.id === editingTestimonialId ? result.data as Testimonial : item).sort((a,b)=>a.display_order-b.display_order)
        : [...current, result.data as Testimonial].sort((a,b)=>a.display_order-b.display_order));
      setMessage(editingTestimonialId ? "Testimonial updated." : "Testimonial saved as a draft. Publish it when ready.");
      clearTestimonialEditor();
    } catch (e) {
      if (uploadedPath) await db.storage.from("product-images").remove([uploadedPath]);
      setError(e instanceof Error ? e.message : "Could not save testimonial.");
    } finally { setSavingTestimonial(false); }
  }
  async function toggleTestimonial(item: Testimonial) {
    if (!db) return;
    const next = !item.is_published;
    const { error } = await db.from("testimonials").update({ is_published: next }).eq("id", item.id);
    if (error) { setError(error.message); return; }
    setTestimonials(current => current.map(row => row.id === item.id ? { ...row, is_published: next } : row));
    setMessage(item.customer_name + (next ? " published." : " unpublished."));
  }
  async function deleteTestimonial(item: Testimonial) {
    if (!db || !window.confirm("Delete this testimonial? This cannot be undone.")) return;
    const { error } = await db.from("testimonials").delete().eq("id", item.id);
    if (error) { setError(error.message); return; }
    if (item.image_path && !item.image_path.startsWith("http")) await db.storage.from("product-images").remove([item.image_path]);
    setTestimonials(current => current.filter(row => row.id !== item.id));
    if (editingTestimonialId === item.id) clearTestimonialEditor();
    setMessage("Testimonial deleted.");
  }

  async function updateOrderStage(enquiry: Enquiry, next: string) {
    if (!db) return;
    const { error } = await db.from("enquiries").update({ order_stage: next }).eq("id", enquiry.id);
    if (error) { setError(error.message); return; }
    setEnquiries(current => current.map(e => e.id === enquiry.id ? { ...e, order_stage: next } : e));
    setSelectedEnquiry(current => current?.id === enquiry.id ? { ...current, order_stage: next } : current);
    setMessage("Order funnel stage updated.");
  }
  async function updatePackageStage(packageId: string, field: "preparation_status" | "dispatch_status" | "customer_confirmation_status" | "review_status", value: string) {
    if (!db) return;
    const { error } = await db.from("gift_packages").update({ [field]: value, ...(field === "customer_confirmation_status" && value === "confirmed" ? { customer_confirmed_at: new Date().toISOString() } : {}), ...(field === "review_status" && value === "received" ? { review_received_at: new Date().toISOString() } : {}) }).eq("id", packageId);
    if (error) { setError(error.message); return; }
    setEnquiries(current => current.map(e => ({ ...e, gift_packages: e.gift_packages?.map(pkg => pkg.id === packageId ? { ...pkg, [field]: value } : pkg) })));
    setSelectedEnquiry(current => current ? { ...current, gift_packages: current.gift_packages?.map(pkg => pkg.id === packageId ? { ...pkg, [field]: value } : pkg) } : current);
    setMessage("Gift package lifecycle updated.");
  }

  async function signIn(event: FormEvent) {
    event.preventDefault(); if (!db) return;
    setAuthError(""); setAuthLoading(true);
    const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setAuthError(error.message);
    setAuthLoading(false);
  }
  async function signOut() { await db?.auth.signOut(); setTab("overview"); }
  function clearEditor() {
    setEditingId(null); setEditingKind(null); setName(""); setDescription(""); setPrice(""); setSalePrice("");
    setCategoryId(categories[0]?.id || ""); setStatus("draft"); setCatalogueType("product"); setStockQuantity("0"); setImages([]);
  }
  function editProduct(product: Product) {
    setEditingId(product.id); setEditingKind("product"); setName(product.name); setDescription(product.description || "");
    setPrice(String(product.price)); setSalePrice(product.sale_price == null ? "" : String(product.sale_price)); setCategoryId(product.category_id || "");
    setStatus(product.status === "published" ? "published" : "draft"); setCatalogueType(product.catalogue_type || "product"); setStockQuantity(product.stock_quantity == null ? "unlimited" : String(product.stock_quantity)); setImages([]);
    setTab("add"); setMessage("");
  }
  function editCuratedHamper(hamper: CuratedHamperAdmin) {
    setEditingId(hamper.id); setEditingKind("hamper"); setName(hamper.name); setDescription(hamper.description || "");
    setPrice(String(hamper.price)); setSalePrice(hamper.sale_price == null ? "" : String(hamper.sale_price)); setCategoryId(""); setStatus(hamper.status === "published" ? "published" : "draft");
    setCatalogueType("hamper"); setStockQuantity("0"); setImages([]); setTab("add"); setMessage("");
  }

  async function saveProduct(event: FormEvent) {
    event.preventDefault(); if (!db) return;
    setSaving(true); setError(""); setMessage("");
    try {
      if (!name.trim() || price === "" || Number(price) <= 0) throw new Error("Enter a name and a valid M.R.P.");
      if (salePrice !== "" && (!Number.isFinite(Number(salePrice)) || Number(salePrice) <= 0 || Number(salePrice) >= Number(price))) throw new Error("Sale price must be greater than zero and lower than the M.R.P.");
      if (catalogueType !== "hamper" && stockQuantity !== "unlimited" && (!/^\d+$/.test(stockQuantity) || !Number.isSafeInteger(Number(stockQuantity)) || Number(stockQuantity) < 0)) throw new Error("Stock quantity must be a whole number, zero or greater.");
      if (catalogueType === "hamper") {
        if (images.some(f => !["image/jpeg", "image/png", "image/webp"].includes(f.type) || f.size > 5 * 1024 * 1024)) throw new Error("Images must be JPG, PNG or WebP and no larger than 5 MB.");
        const convertingProduct = Boolean(editingId && editingKind === "product");
        let hamperId = editingKind === "hamper" ? editingId : null;
        if (hamperId) {
          const { data, error } = await db.from("curated_hampers").update({ name: name.trim(), description: description.trim() || null, price: Number(price), sale_price: salePrice === "" ? null : Number(salePrice), status }).eq("id", hamperId).select("id").maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("The curated hamper was not found. Reload the catalogue and try again.");
        } else {
          const { data, error } = await db.from("curated_hampers").insert({ name: name.trim(), slug: slugify(name) + "-" + crypto.randomUUID().slice(0,8), description: description.trim() || null, price: Number(price), sale_price: salePrice === "" ? null : Number(salePrice), currency: "INR", status }).select("id").single();
          if (error) throw error;
          hamperId = data.id;
        }
        if (convertingProduct && editingId) {
          const { data: sourceImages, error: sourceError } = await db.from("product_images").select("storage_path,alt_text,display_order").eq("product_id", editingId).order("display_order");
          if (sourceError) throw sourceError;
          if (!images.length && sourceImages?.length) {
            const copiedPaths: string[] = [];
            try {
              for (const image of sourceImages) {
                const { data: file, error: downloadError } = await db.storage.from("product-images").download(image.storage_path);
                if (downloadError || !file) throw downloadError || new Error("Could not read an existing product image.");
                const ext = image.storage_path.split(".").pop() || "jpg";
                const path = "hampers/" + hamperId + "/" + crypto.randomUUID() + "." + ext;
                const { error: uploadError } = await db.storage.from("product-images").upload(path, file, { upsert: false });
                if (uploadError) throw uploadError;
                copiedPaths.push(path);
              }
              const { error: imageError } = await db.from("curated_hamper_images").insert(copiedPaths.map((storage_path, display_order) => ({ curated_hamper_id: hamperId, storage_path, alt_text: name.trim(), display_order })));
              if (imageError) throw imageError;
            } catch (copyError) {
              if (copiedPaths.length) await db.storage.from("product-images").remove(copiedPaths);
              throw copyError;
            }
          }

        }
        if (images.length) {
          const { data: previousImages, error: previousError } = await db.from("curated_hamper_images").select("storage_path").eq("curated_hamper_id", hamperId);
          if (previousError) throw previousError;
          const uploadedPaths: string[] = [];
          try {
            for (let index = 0; index < images.length; index++) {
              const file = images[index];
              const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
              const path = "hampers/" + hamperId + "/" + crypto.randomUUID() + "." + ext;
              const { error } = await db.storage.from("product-images").upload(path, file, { contentType: file.type });
              if (error) throw error;
              uploadedPaths.push(path);
            }
            const { error } = await db.from("curated_hamper_images").insert(uploadedPaths.map((storage_path, display_order) => ({ curated_hamper_id: hamperId, storage_path, alt_text: name.trim(), display_order })));
            if (error) throw error;
          } catch (uploadError) {
            if (uploadedPaths.length) await db.storage.from("product-images").remove(uploadedPaths);
            throw uploadError;
          }
          const oldPaths = (previousImages || []).map(item => item.storage_path);
          if (oldPaths.length) {
            const { error } = await db.from("curated_hamper_images").delete().eq("curated_hamper_id", hamperId);
            if (error) throw error;
            const { error: storageError } = await db.storage.from("product-images").remove(oldPaths);
            if (storageError) throw storageError;
          }
        }
        if (convertingProduct && editingId) {
          const { data: archived, error: archiveError } = await db.from("products").update({ status: "archived", is_hero: false }).eq("id", editingId).select("id").maybeSingle();
          if (archiveError) throw archiveError;
          if (!archived) throw new Error("The source product could not be archived. The new hamper remains saved; the original product was left unchanged.");
        }
        await loadData();
        setMessage(editingKind === "product" ? "Product converted to a curated hamper. The original product was archived to preserve order history." : editingId ? "Hamper updated successfully." : "Hamper added to catalogue.");
        clearEditor(); setTab("products"); return;
      }
      if (images.some(f => !["image/jpeg", "image/png", "image/webp"].includes(f.type) || f.size > 5 * 1024 * 1024)) throw new Error("Images must be JPG, PNG or WebP and no larger than 5 MB.");
      const payload = { name: name.trim(), slug: slugify(name) || crypto.randomUUID(), description: description.trim() || null, price: Number(price), sale_price: salePrice === "" ? null : Number(salePrice), currency: "INR", category_id: categoryId || null, status, catalogue_type: catalogueType, stock_quantity: stockQuantity === "unlimited" ? null : Number(stockQuantity), is_out_of_stock: stockQuantity !== "unlimited" && Number(stockQuantity) === 0 };
      const convertingHamper = Boolean(editingId && editingKind === "hamper");
      let productId = editingKind === "product" ? editingId : null;
      if (productId) {
        const { data, error } = await db.from("products").update(payload).eq("id", productId).select("id").maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("The product was not found. Reload the catalogue and try again.");
      } else {
        const { data, error } = await db.from("products").insert(payload).select("id").single();
        if (error) throw error;
        productId = data.id;
      }
      if (convertingHamper && editingId) {
        const { data: sourceImages, error: sourceError } = await db.from("curated_hamper_images").select("storage_path,alt_text,display_order").eq("curated_hamper_id", editingId).order("display_order");
        if (sourceError) throw sourceError;
        if (!images.length && sourceImages?.length) {
          const copiedPaths: string[] = [];
          try {
            for (const image of sourceImages) {
              const { data: file, error: downloadError } = await db.storage.from("product-images").download(image.storage_path);
              if (downloadError || !file) throw downloadError || new Error("Could not read an existing hamper image.");
              const ext = image.storage_path.split(".").pop() || "jpg";
              const path = "products/" + productId + "/" + crypto.randomUUID() + "." + ext;
              const { error: uploadError } = await db.storage.from("product-images").upload(path, file, { upsert: false });
              if (uploadError) throw uploadError;
              copiedPaths.push(path);
            }
            const { error: imageError } = await db.from("product_images").insert(copiedPaths.map((storage_path, display_order) => ({ product_id: productId, storage_path, alt_text: name.trim(), display_order })));
            if (imageError) throw imageError;
          } catch (copyError) {
            if (copiedPaths.length) await db.storage.from("product-images").remove(copiedPaths);
            throw copyError;
          }
        }

      }
      if (images.length > 0) {
        // A newly selected image set replaces the previous set. Upload first so a failed
        // upload never removes the currently displayed product image.
        const { data: previousImages, error: previousError } = await db.from("product_images").select("storage_path").eq("product_id", productId);
        if (previousError) throw previousError;
        const uploadedPaths: string[] = [];
        try {
          for (let index = 0; index < images.length; index++) {
            const file = images[index];
            const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
            const path = "products/" + productId + "/" + crypto.randomUUID() + "." + ext;
            const { error: uploadError } = await db.storage.from("product-images").upload(path, file, { contentType: file.type });
            if (uploadError) throw uploadError;
            uploadedPaths.push(path);
          }
          const { error: imageInsertError } = await db.from("product_images").insert(uploadedPaths.map((storage_path, display_order) => ({
            product_id: productId, storage_path, alt_text: name.trim(), display_order
          })));
          if (imageInsertError) throw imageInsertError;
        } catch (uploadOrInsertError) {
          if (uploadedPaths.length) await db.storage.from("product-images").remove(uploadedPaths);
          throw uploadOrInsertError;
        }
        const oldPaths = (previousImages || []).map(item => item.storage_path);
        if (oldPaths.length) {
          const { error: deleteRowsError } = await db.from("product_images").delete().eq("product_id", productId).in("storage_path", oldPaths);
          if (deleteRowsError) throw deleteRowsError;
          const { error: deleteFilesError } = await db.storage.from("product-images").remove(oldPaths);
          if (deleteFilesError) throw deleteFilesError;
        }
      }
      if (convertingHamper && editingId) {
        const { data: archived, error: archiveError } = await db.from("curated_hampers").update({ status: "archived", is_hero: false }).eq("id", editingId).select("id").maybeSingle();
        if (archiveError) throw archiveError;
        if (!archived) throw new Error("The source hamper could not be archived. The new product remains saved; the original hamper was left unchanged.");
      }
      await loadData();
      setMessage(editingKind === "hamper" ? "Curated hamper converted to a product. The original hamper was archived to preserve order history." : editingId ? "Product updated successfully." : "Product added successfully.");
      clearEditor(); setTab("products");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Product could not be saved.");
    } finally { setSaving(false); }
  }

  function openHeroDialog(target: { kind: "product" | "hamper"; id: string; name: string; is_hero: boolean; hero_badge_label: string | null; hero_badge_subtitle: string | null; hero_countdown_at: string | null; hero_sort_order: number | null }) {
    const countdownLocal = target.hero_countdown_at ? new Date(target.hero_countdown_at) : null;
    const countdownValue = countdownLocal && !Number.isNaN(countdownLocal.getTime()) ? new Date(countdownLocal.getTime() - countdownLocal.getTimezoneOffset() * 60000).toISOString().slice(0,16) : "";
    setHeroDialog({ kind: target.kind, id: target.id, name: target.name, isHero: target.is_hero, badgeLabel: target.hero_badge_label, badgeSubtitle: target.hero_badge_subtitle, countdownAt: countdownValue, sortOrder: target.hero_sort_order || 0 });
    setIncludeHeroSticker(Boolean(target.hero_badge_label || target.hero_badge_subtitle));
    setHeroBadgeLabel(target.hero_badge_label || "");
    setHeroBadgeSubtitle(target.hero_badge_subtitle || "");
    setHeroCountdownAt(countdownValue);
    setError("");
  }

  async function saveHeroPlacement(remove = false) {
    if (!db || !heroDialog) return;
    if (!remove && includeHeroSticker && !heroBadgeLabel.trim() && !heroBadgeSubtitle.trim()) {
      setError("Enter a sticker headline or supporting text, or turn the sticker off.");
      return;
    }
    setSavingHero(true); setError("");
    const payload = {
      is_hero: !remove,
      hero_badge_label: !remove && includeHeroSticker ? heroBadgeLabel.trim() || null : null,
      hero_badge_subtitle: !remove && includeHeroSticker ? heroBadgeSubtitle.trim() || null : null,
      hero_countdown_at: !remove && heroCountdownAt ? new Date(heroCountdownAt).toISOString() : null,
      hero_sort_order: heroDialog.sortOrder,
    };
    const result = heroDialog.kind === "product"
      ? await db.from("products").update(payload).eq("id", heroDialog.id)
      : await db.from("curated_hampers").update(payload).eq("id", heroDialog.id);
    if (result.error) { setError(result.error.message); setSavingHero(false); return; }
    if (heroDialog.kind === "product") {
      setProducts(current => current.map(item => item.id === heroDialog.id ? { ...item, ...payload } : item));
    } else {
      setCuratedHampers(current => current.map(item => item.id === heroDialog.id ? { ...item, ...payload } : item));
    }
    setMessage(heroDialog.name + (remove ? " removed from" : " saved to") + " the homepage hero.");
    setHeroDialog(null); setSavingHero(false);
  }

  async function setProductStatus(product: Product, next: string) {
    if (!db) return;
    const { error } = await db.from("products").update({ status: next }).eq("id", product.id);
    if (error) { setError(error.message); return; }
    setProducts(current => current.map(p => p.id === product.id ? { ...p, status: next } : p));
    setMessage(product.name + " is now " + next + ".");
  }
  async function deleteProduct(product: Product) {
    if (!db) return;
    const typeLabel = product.catalogue_type === "addon" ? "add-on" : "product";
    if (!window.confirm(`Permanently delete "${product.name}"? This cannot be undone. If it is referenced by existing gift configurations or orders, deletion will be blocked to protect that data.`)) return;
    setError(""); setMessage("");
    const imagePaths = (product.product_images || []).map(image => image.storage_path);
    const { error } = await db.from("products").delete().eq("id", product.id);
    if (error) {
      setError(error.message.includes("foreign key") || error.code === "23503"
        ? `"${product.name}" cannot be deleted because it is referenced by existing records. Archive it instead.`
        : `Could not delete ${typeLabel}: ${error.message}`);
      return;
    }
    setProducts(current => current.filter(item => item.id !== product.id));
    if (imagePaths.length) {
      const { error: storageError } = await db.storage.from("product-images").remove(imagePaths);
      if (storageError) setMessage(`${product.name} was deleted, but some image files could not be removed from storage.`);
      else setMessage(`${product.name} deleted.`);
    } else setMessage(`${product.name} deleted.`);
  }

  async function deleteHamper(hamper: CuratedHamperAdmin) {
    if (!db) return;
    if (!window.confirm(`Permanently delete hamper "${hamper.name}"? This cannot be undone. If it is referenced by an existing order, deletion will be blocked to protect order history.`)) return;
    setError(""); setMessage("");
    const imagePaths = (hamper.curated_hamper_images || []).map(image => image.storage_path);
    const { error } = await db.from("curated_hampers").delete().eq("id", hamper.id);
    if (error) {
      setError(error.message.includes("foreign key") || error.code === "23503"
        ? `"${hamper.name}" cannot be deleted because it is referenced by existing records. Archive it instead.`
        : `Could not delete hamper: ${error.message}`);
      return;
    }
    setCuratedHampers(current => current.filter(item => item.id !== hamper.id));
    if (imagePaths.length) {
      const { error: storageError } = await db.storage.from("product-images").remove(imagePaths);
      if (storageError) setMessage(`${hamper.name} was deleted, but some image files could not be removed from storage.`);
      else setMessage(`${hamper.name} deleted.`);
    } else setMessage(`${hamper.name} deleted.`);
  }

  async function updateEnquiryStatus(enquiry: Enquiry, next: string) {
    if (!db) return;
    const { error } = await db.from("enquiries").update({ status: next }).eq("id", enquiry.id);
    if (error) { setError(error.message); return; }
    await db.from("activity_log").insert({ enquiry_id: enquiry.id, action: "enquiry_status_changed", details: { from: enquiry.status, to: next } });
    setEnquiries(current => current.map(e => e.id === enquiry.id ? { ...e, status: next } : e));
    setMessage("Enquiry status updated.");
  }

  if (!supabaseConfigured) return <main className="admin-login-page"><section className="admin-login"><div className="eyebrow">Configuration required</div><h1>Supabase is not connected.</h1><p>Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the application environment, then reload this page.</p></section></main>;
  if (authLoading) return <div className="admin-loading">Opening your workspace…</div>;
  if (!user) return <main className="admin-login-page"><form className="admin-login" onSubmit={signIn}>
    <Link href="/" className="admin-back">← Vasthrapetty storefront</Link><div className="eyebrow">Private workspace</div><h1>Welcome back.</h1><p>Sign in to manage your collection and customer enquiries.</p>
    {authError && <div className="admin-error">{authError}</div>}
    <label className="admin-form-field"><span>Email address</span><input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username"/></label>
    <label className="admin-form-field"><span>Password</span><input type="password" required value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"/></label>
    <button className="button admin-submit" disabled={authLoading}>Sign in ↗</button>
  </form></main>;
  if (isAdmin === null) return <div className="admin-loading">Checking workspace access…</div>;
  if (isAdmin === false) return <main className="admin-login-page"><section className="admin-login">
    <div className="eyebrow">Access not enabled</div><h1>One final setup step.</h1><p>Your account is signed in, but it has not yet been added to the Vasthrapetty admin allowlist.</p>
    <p className="user-id-label">Your Supabase user ID</p><code className="user-id">{user.id}</code>
    <p>In Supabase → SQL Editor, run the following statement with this UUID:</p><pre className="sql-copy">{"insert into public.admin_users (user_id) values ('" + user.id + "');"}</pre>
    <button className="button button-outline" onClick={signOut}>Sign out</button>
  </section></main>;

  return <main className="admin-page">
    <aside className="admin-sidebar"><div className="admin-side-brand">VASTHRAPETTY</div><div className="admin-side-label">WORKSPACE</div>
      {["overview", "products", "add", "enquiries", "testimonials", "crm", "business"].map(item => <button key={item} className={tab === item ? "admin-side-link active" : "admin-side-link"} onClick={() => { setTab(item); setError(""); setMessage(""); if (item === "add" && !editingId) clearEditor(); }}>{item === "add" ? "Add to catalogue" : item === "products" ? "Products & add-ons" : item === "enquiries" ? "Enquiries" : item === "testimonials" ? "Testimonials" : item === "crm" ? "CRM" : item === "business" ? "Business Information" : "Overview"}</button>)}
      <div className="admin-side-label">SITE</div><Link className="admin-side-link" href="/">View storefront ↗</Link>
    </aside>
    <section className="admin-main">
      <div className="admin-top"><div><div className="eyebrow">Vasthrapetty workspace</div><h1>{tab === "add" ? (editingId ? "Edit catalogue item" : "Add to catalogue") : tab === "products" ? "Products & add-ons" : tab === "enquiries" ? "Customer enquiries" : tab === "testimonials" ? "Customer testimonials" : tab === "crm" ? "Customer Relationship Management" : tab === "business" ? "Business Information" : "Business Overview"}</h1><p>Signed in as {user.email}</p></div><button className="button button-outline" onClick={signOut}>Sign out</button></div>
      {message && <div className="admin-toast">{message}</div>}{error && <div className="admin-error">{error}</div>}
      {tab === "crm" && db && <CRM db={db} />}
      {tab === "business" && db && <BusinessInformation db={db} />}
      {tab === "overview" && (() => {
        const days = Number(overviewPeriod);
        const now = new Date();
        const periodStart = new Date(now); periodStart.setHours(0,0,0,0); periodStart.setDate(periodStart.getDate() - days + 1);
        const priorStart = new Date(periodStart); priorStart.setDate(priorStart.getDate() - days);
        const inRange = (date: string | null | undefined, from: Date, to: Date) => !!date && new Date(date).getTime() >= from.getTime() && new Date(date).getTime() < to.getTime();
        const periodEnquiries = enquiries.filter(e => inRange(e.created_at, periodStart, now) && e.order_stage !== "cancelled");
        const priorEnquiries = enquiries.filter(e => inRange(e.created_at, priorStart, periodStart) && e.order_stage !== "cancelled");
        const verified = payments.filter(p => p.provider_signature_verified === true && ["succeeded","partially_refunded","refunded"].includes(p.status));
        const periodPayments = verified.filter(p => inRange(p.paid_at || p.created_at, periodStart, now));
        const priorPayments = verified.filter(p => inRange(p.paid_at || p.created_at, priorStart, periodStart));
        const revenueOf = (rows: Payment[]) => rows.reduce((sum,p) => sum + Math.max(0, Number(p.amount || 0) - Number(p.refunded_amount || 0) - Number(p.gateway_fee || 0)), 0);
        const revenue = revenueOf(periodPayments), priorRevenue = revenueOf(priorPayments);
        const paidOrders = new Set(periodPayments.map(p=>p.enquiry_id)).size, priorPaidOrders = new Set(priorPayments.map(p=>p.enquiry_id)).size;
        const conversion = periodEnquiries.length ? paidOrders / periodEnquiries.length * 100 : 0;
        const priorConversion = priorEnquiries.length ? priorPaidOrders / priorEnquiries.length * 100 : 0;
        const changePct = (current:number, previous:number) => previous ? ((current-previous)/previous)*100 : null;
        const changeLabel = (current:number, previous:number, suffix="%") => { const v=changePct(current,previous); return v === null ? "No prior-period baseline" : (v>=0?"↑ ":"↓ ")+Math.abs(v).toFixed(1)+suffix+" vs previous "+days+" days"; };
        const conversionChange = priorEnquiries.length ? ((conversion-priorConversion)>=0?"↑ ":"↓ ")+Math.abs(conversion-priorConversion).toFixed(1)+" pp vs previous "+days+" days" : "No prior-period baseline";
        const qualified = periodEnquiries.filter(e=>["qualified","order_confirmed","payment_received"].includes(e.order_stage)).length;
        const confirmed = periodEnquiries.filter(e=>["order_confirmed","payment_received"].includes(e.order_stage)).length;
        const funnel = [
          {label:"Enquiries",count:periodEnquiries.length},
          {label:"Qualified",count:qualified},
          {label:"Order confirmed",count:confirmed},
          {label:"Verified paid",count:paidOrders}
        ];
        const funnelMax = Math.max(1,periodEnquiries.length);
        const currentIds = new Set(periodEnquiries.map(e=>e.id));
        const periodPackages = enquiries.filter(e=>currentIds.has(e.id)).flatMap(e=>e.gift_packages||[]);
        const processing = periodPackages.filter(p=>!["quality_checked"].includes(p.preparation_status)).length;
        const shipped = periodPackages.filter(p=>["dispatched","in_transit","delivery_attempted"].includes(p.dispatch_status)).length;
        const delivered = periodPackages.filter(p=>p.dispatch_status==="delivered").length;
        const periodAllPayments = payments.filter(p=>inRange(p.created_at,periodStart,now));
        const pending = periodAllPayments.filter(p=>["created","pending"].includes(p.status)).length;
        const failed = periodAllPayments.filter(p=>p.status==="failed").length;
        const refunded = periodAllPayments.reduce((sum,p)=>sum+Number(p.refunded_amount||0),0);
        const fees = periodAllPayments.reduce((sum,p)=>sum+Number(p.gateway_fee||0),0);
        const periodDemo = enquiries.filter(e=>inRange(e.created_at,periodStart,now));
        const demoSuccess = periodDemo.filter(e=>e.demo_payment_status==="succeeded");
        const demoFailed = periodDemo.filter(e=>e.demo_payment_status==="failed");
        const demoTotal = demoSuccess.reduce((sum,e)=>sum+Number(e.demo_payment_amount||0),0);
        const bucketCount = trendGrouping==="daily" ? Math.min(days,14) : trendGrouping==="monthly" ? Math.min(6,Math.max(1,Math.ceil(days/30))) : 7;
        const bucketSize = days / bucketCount;
        const buckets = Array.from({length:bucketCount},(_,i)=>{
          const from = new Date(periodStart.getTime()+i*bucketSize*86400000);
          const to = new Date(periodStart.getTime()+(i+1)*bucketSize*86400000);
          const label = trendGrouping==="monthly" ? from.toLocaleDateString("en-IN",{month:"short"}) : from.toLocaleDateString("en-IN",{day:"numeric",month:"short"});
          const paymentsInBucket = periodPayments.filter(p=>{const d=new Date(p.paid_at||p.created_at).getTime();return d>=from.getTime()&&d<to.getTime();});
          const enquiriesInBucket = periodEnquiries.filter(e=>{const d=new Date(e.created_at).getTime();return d>=from.getTime()&&d<to.getTime();});
          return {label,revenue:revenueOf(paymentsInBucket),orders:new Set(paymentsInBucket.map(p=>p.enquiry_id)).size,enquiries:enquiriesInBucket.length};
        });
        const maxRevenue = Math.max(1,...buckets.map(b=>b.revenue));
        const maxOrders = Math.max(1,...buckets.map(b=>b.orders));
        const section = (key:keyof typeof overviewSections, title:string, icon:string, summary:string, body:ReactNode) => <section className="overview-section">
          <button type="button" className="overview-section-heading" onClick={()=>setOverviewSections(v=>({...v,[key]:!v[key]}))}>
            <span className="overview-section-title"><span className="overview-chevron">{overviewSections[key]?"⌄":"›"}</span><span className="overview-section-icon">{icon}</span><b>{title}</b></span><span className="overview-section-summary">{summary}</span>
          </button>
          {overviewSections[key] && <div className="overview-section-body">{body}</div>}
        </section>;
        return <div className="admin-overview-v2">
          <div className="overview-toolbar"><div><div className="eyebrow">ADMIN · BUSINESS OVERVIEW</div><h2>Business Overview</h2><p>Your business at a glance</p></div><div className="overview-controls"><label><span>Period</span><select value={overviewPeriod} onChange={e=>setOverviewPeriod(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select></label><span className="overview-compare">Compare to previous {days} days</span><small>Timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone || "Local"}</small></div></div>
          <div className="overview-global-actions"><button type="button" className="quiet-action" onClick={()=>setOverviewSections({business:true,trends:true,funnel:true,fulfilment:true,payments:true,diagnostics:true})}>↗ Expand all</button><button type="button" className="quiet-action" onClick={()=>setOverviewSections({business:false,trends:false,funnel:false,fulfilment:false,payments:false,diagnostics:false})}>⌃ Collapse all</button></div>
          {section("business","Business overview","▤",money(revenue)+" net revenue · "+paidOrders+" paid orders · "+conversion.toFixed(1)+"% conversion",<>
            <div className="overview-kpis">
              <article className="overview-kpi"><span>Net revenue</span><strong>{money(revenue)}</strong><small>{changeLabel(revenue,priorRevenue)}</small></article>
              <article className="overview-kpi"><span>Paid orders</span><strong>{paidOrders}</strong><small>{changeLabel(paidOrders,priorPaidOrders)}</small></article>
              <article className="overview-kpi"><span>Conversion</span><strong>{conversion.toFixed(1)}%</strong><small>{conversionChange}</small></article>
            </div>
            <p className="overview-data-note">Revenue and paid orders include only successful payments with verified gateway signatures. Demo checkouts are excluded.</p>
          </>)}
          <div className="overview-two-col">
            {section("trends","Revenue & order trends","▥",money(revenue)+" revenue · "+paidOrders+" paid orders",<>
              <div className="overview-chart-controls"><div className="overview-segments">{[["both","Revenue & Orders"],["revenue","Revenue"],["orders","Orders"]].map(([value,label])=><button type="button" key={value} className={trendMetric===value?"active":""} onClick={()=>setTrendMetric(value)}>{label}</button>)}</div><div className="overview-segments compact">{[["daily","Daily"],["weekly","Weekly"],["monthly","Monthly"]].map(([value,label])=><button type="button" key={value} className={trendGrouping===value?"active":""} onClick={()=>setTrendGrouping(value)}>{label}</button>)}</div></div>
              <div className="overview-chart">
                <div className="overview-chart-grid">{[0,1,2,3].map(n=><span key={n}>{money(maxRevenue*(3-n)/3)}</span>)}</div>
                <div className="overview-chart-bars" style={{gridTemplateColumns:`repeat(${buckets.length},minmax(0,1fr))`}}>{buckets.map((b,i)=><div className="overview-chart-column" key={i}><div className="overview-chart-bar-stack">
                  {trendMetric!=="orders"&&<i className="revenue-bar" style={{height:(b.revenue/maxRevenue*100)+"%"}} title={money(b.revenue)}/>}
                  {trendMetric!=="revenue"&&<i className="orders-bar" style={{height:(b.orders/maxOrders*100)+"%"}} title={b.orders+" orders"}/>}
                </div><small>{b.label}</small></div>)}</div>
              </div>
              <div className="overview-chart-legend"><span><i className="revenue-dot"/> Revenue</span><span><i className="orders-dot"/> Verified paid orders</span></div>
              {!periodPayments.length && <p className="overview-empty-note">No verified gateway revenue or paid orders in this period. Enquiry activity is shown in the funnel.</p>}
            </>)}
            {section("funnel","Customer conversion funnel","♡",paidOrders+" verified purchases · "+conversion.toFixed(1)+"% overall",<>
              <div className="overview-funnel-layout"><div className="overview-funnel">
                {funnel.map((stage,i)=><div className="overview-funnel-stage" key={stage.label} style={{width:(Math.max(20,stage.count/funnelMax*100))+"%"}}><b>{stage.label}</b><strong>{stage.count}</strong><small>{periodEnquiries.length?((stage.count/periodEnquiries.length)*100).toFixed(1):"0.0"}%</small></div>)}
              </div><div className="overview-conversion-breakdown"><h3>Conversion breakdown</h3><p>Enquiry → Qualified <b>{periodEnquiries.length?(qualified/periodEnquiries.length*100).toFixed(1):"0.0"}%</b></p><p>Qualified → Confirmed <b>{qualified?(confirmed/qualified*100).toFixed(1):"0.0"}%</b></p><p>Confirmed → Paid <b>{confirmed?(paidOrders/confirmed*100).toFixed(1):"0.0"}%</b></p><strong>Overall conversion <em>{conversion.toFixed(1)}%</em></strong><small>Checkout-start events are not currently captured, so they are not estimated.</small></div></div>
            </>)}
          </div>
          {section("fulfilment","Order fulfilment","◇",processing+" processing · "+shipped+" shipped · "+delivered+" delivered",<>
            <div className="overview-operational-grid"><div><strong>{processing}</strong><span>Processing</span></div><div><strong>{shipped}</strong><span>Shipped / in transit</span></div><div><strong>{delivered}</strong><span>Delivered</span></div><div><strong>{periodPackages.length}</strong><span>Total gift packages</span></div></div>
            <p className="overview-data-note">Package counts are based on enquiries created in the selected period.</p>
          </>)}
          {section("payments","Payment health","▣",pending+" pending · "+failed+" failed · "+money(refunded)+" refunded · "+money(fees)+" fees",<>
            <div className="overview-operational-grid"><div><strong>{pending}</strong><span>Pending</span></div><div><strong>{failed}</strong><span>Failed</span></div><div><strong>{money(refunded)}</strong><span>Refunded</span></div><div><strong>{money(fees)}</strong><span>Gateway fees</span></div></div>
            <p className="overview-data-note">Payment status counts include all gateway records created in the selected period; revenue KPIs use verified successful transactions only.</p>
          </>)}
          {section("diagnostics","Testing & diagnostics","⚗",demoSuccess.length+" successful · "+demoFailed.length+" failed · "+money(demoTotal)+" simulated",<>
            <div className="overview-operational-grid"><div><strong>{demoSuccess.length}</strong><span>Successful simulations</span></div><div><strong>{demoFailed.length}</strong><span>Failed simulations</span></div><div><strong>{money(demoTotal)}</strong><span>Simulated amount</span></div><div><strong>{periodDemo.reduce((sum,e)=>sum+e.demo_payment_attempt_count,0)}</strong><span>Total test attempts</span></div></div>
            <p className="overview-data-note">Test-mode checkouts are isolated from revenue, paid orders, refunds and gateway fees.</p>
          </>)}
          <div className="overview-period-footnote">Showing {periodStart.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})} – {now.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}. Comparisons use the immediately preceding period of equal length.</div>
        </div>;
      })()}
      {tab === "products" && <div className="admin-panel"><div className="admin-panel-heading"><h2>Your catalogue</h2><button className="button" onClick={() => { clearEditor(); setTab("add"); }}>Add a product +</button></div>
        {loading ? <p>Loading catalogue…</p> : <div className="admin-product-grid">{products.map(product => { const image = product.product_images?.slice().sort((a, b) => a.display_order - b.display_order)[0]; const url = image ? db?.storage.from("product-images").getPublicUrl(image.storage_path).data.publicUrl : null; return <article className="admin-product" key={product.id}>{url ? <Image src={url} alt={product.name} width={640} height={480} unoptimized/> : <div className="admin-product-placeholder">V</div>}<div className="admin-product-body"><small>{product.catalogue_type === "addon" ? "Add-on" : "Product"} · {product.categories?.name || "Uncategorised"} · {product.status}</small><h3>{product.name}</h3><p>{product.sale_price != null && Number(product.sale_price) < Number(product.price) ? <><b>{money(product.sale_price)}</b> <s>{money(product.price)}</s> <small>({Math.round((1-Number(product.sale_price)/Number(product.price))*100)}% off)</small></> : money(product.price)}</p><p className="admin-stock-status">Stock: <strong>{product.stock_quantity == null ? "Unlimited" : product.stock_quantity === 0 || product.is_out_of_stock ? "Out of stock" : `${product.stock_quantity} available`}</strong></p><div className="admin-product-actions"><button className="button button-outline" onClick={() => editProduct(product)}>Edit</button><button type="button" className={`button button-outline ${product.is_hero ? "is-hero-active" : ""}`} onClick={() => openHeroDialog({ kind: "product", ...product })}>{product.is_hero ? "★ In hero · Edit sticker" : "＋ Add to hero"}</button><button className="button button-outline" onClick={() => setProductStatus(product, product.status === "published" ? "draft" : "published")}>{product.status === "published" ? "Unpublish" : "Publish"}</button><button className="quiet-action" onClick={() => setProductStatus(product, "archived")}>Archive</button><button type="button" className="quiet-action" onClick={() => deleteProduct(product)}>Delete</button></div></div></article>; })}</div>}
        {curatedHampers.length > 0 && <><h2 className="admin-subheading">Hampers</h2><div className="admin-product-grid">{curatedHampers.map(hamper => { const image = hamper.curated_hamper_images?.slice().sort((a,b)=>a.display_order-b.display_order)[0]; const url = image ? db?.storage.from("product-images").getPublicUrl(image.storage_path).data.publicUrl : null; return <article className="admin-product" key={hamper.id}>{url ? <Image src={url} alt={hamper.name} width={640} height={480} unoptimized/> : <div className="admin-product-placeholder">V</div>}<div className="admin-product-body"><small>Hamper · {hamper.status}</small><h3>{hamper.name}</h3><p>{hamper.sale_price != null && Number(hamper.sale_price) < Number(hamper.price) ? <><b>{money(hamper.sale_price)}</b> <s>{money(hamper.price)}</s> <small>({Math.round((1-Number(hamper.sale_price)/Number(hamper.price))*100)}% off)</small></> : money(hamper.price)}</p><div className="admin-product-actions"><button className="button button-outline" onClick={() => editCuratedHamper(hamper)}>Edit</button><button type="button" className={`button button-outline ${hamper.is_hero ? "is-hero-active" : ""}`} onClick={() => openHeroDialog({ kind: "hamper", ...hamper })}>{hamper.is_hero ? "★ In hero · Edit sticker" : "＋ Add to hero"}</button><button className="button button-outline" onClick={async () => { const next = hamper.status === "published" ? "draft" : "published"; const { error } = await db!.from("curated_hampers").update({ status: next }).eq("id", hamper.id); if (error) { setError(error.message); return; } setCuratedHampers(current => current.map(item => item.id === hamper.id ? { ...item, status: next } : item)); setMessage(hamper.name + " is now " + next + "."); }}>{hamper.status === "published" ? "Unpublish" : "Publish"}</button><button className="quiet-action" onClick={async () => { const { error } = await db!.from("curated_hampers").update({ status: "archived" }).eq("id", hamper.id); if (error) { setError(error.message); return; } setCuratedHampers(current => current.map(item => item.id === hamper.id ? { ...item, status: "archived" } : item)); setMessage(hamper.name + " archived."); }}>Archive</button><button type="button" className="quiet-action" onClick={() => deleteHamper(hamper)}>Delete</button></div></div></article>; })}</div></>}
        {!products.length && !curatedHampers.length && !loading && <p>No catalogue items yet. Add your first item.</p>}
      </div>}
      {tab === "add" && <div className="admin-panel"><h2>{editingId ? "Edit catalogue item" : "Add to catalogue"}</h2><form onSubmit={saveProduct}><div className="admin-form-grid">
        <label className="admin-form-field"><span>Catalogue type</span><select value={catalogueType} onChange={e => setCatalogueType(e.target.value as "hamper" | "product" | "addon")}><option value="hamper">Hamper · Pre-configured gift set</option><option value="product">Product · Used to build custom hampers</option><option value="addon">Add-on · Optional extra for a hamper</option></select></label>
        <label className="admin-form-field"><span>{catalogueType === "hamper" ? "Hamper name *" : catalogueType === "addon" ? "Add-on name *" : "Product name *"}</span><input required value={name} onChange={e => setName(e.target.value)} placeholder="The Heirloom Edit"/></label>
        <label className="admin-form-field"><span>M.R.P. (INR) *</span><input required type="number" min="1" step="1" value={price} onChange={e => setPrice(e.target.value)} placeholder="2199"/></label>
        <label className="admin-form-field"><span>Sale price (INR) · optional</span><input type="number" min="1" step="1" value={salePrice} onChange={e => setSalePrice(e.target.value)} placeholder="1504"/><small>Leave blank to sell at M.R.P. The discount percentage is calculated automatically.</small>{salePrice !== "" && Number(price) > Number(salePrice) && Number(salePrice) > 0 && <small className="admin-sale-preview">{Math.round((1-Number(salePrice)/Number(price))*100)}% off · Customer pays {money(Number(salePrice))}</small>}</label>
        <label className="admin-form-field"><span>Category</span><select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">Choose a category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {catalogueType !== "hamper" && <><label className="admin-form-field"><span>Stock availability</span><select value={stockQuantity === "unlimited" ? "unlimited" : "limited"} onChange={e => setStockQuantity(e.target.value === "unlimited" ? "unlimited" : "0")}><option value="limited">Limited quantity</option><option value="unlimited">Unlimited quantity</option></select><small>Choose whether this product or add-on is tracked by stock quantity.</small></label>{stockQuantity !== "unlimited" && <label className="admin-form-field"><span>Stock quantity *</span><input type="number" min="0" step="1" required value={stockQuantity} onChange={e => setStockQuantity(e.target.value)}/><small>Available units. Set to 0 to mark this item out of stock.</small></label>}</> }
        <label className="admin-form-field"><span>Visibility</span><select value={status} onChange={e => setStatus(e.target.value as "draft" | "published")}><option value="draft">Draft · Hidden from website</option><option value="published">Published · Visible on website</option></select></label>
        <label className="admin-form-field wide"><span>Description</span><textarea rows={4} value={description} onChange={e => setDescription(e.target.value)} placeholder="A concise description of the hamper and its details."/></label>
        <label className="admin-form-field wide"><span>Product images · JPG, PNG or WebP · Up to 5 MB each</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e => setImages(Array.from(e.target.files || []))}/><small>{images.length ? images.map(f => f.name).join(", ") : "Select one or more images to upload to Supabase Storage."}</small></label>
      </div><div className="admin-actions"><button type="button" className="button button-outline" onClick={clearEditor}>Clear</button><button type="submit" className="button" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : catalogueType === "hamper" ? "Save hamper" : "Save catalogue item"}</button></div></form></div>}
      {tab === "testimonials" && <div className="admin-testimonials-layout">
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h2>{editingTestimonialId ? "Edit testimonial" : "Add a testimonial"}</h2><p>Customer name, their words and an optional portrait. New entries are saved as drafts.</p></div></div>
          <form onSubmit={saveTestimonial} className="admin-testimonial-form">
            <label className="admin-form-field"><span>Customer name *</span><input required maxLength={80} value={testimonialName} onChange={e=>setTestimonialName(e.target.value)} placeholder="e.g. Ananya Rao"/></label>
            <label className="admin-form-field"><span>Testimonial *</span><textarea required maxLength={420} rows={4} value={testimonialQuote} onChange={e=>setTestimonialQuote(e.target.value)} placeholder="What did the customer say about their experience?"/></label>
            <div className="admin-form-grid">
              <label className="admin-form-field"><span>Customer picture · JPG, PNG or WebP · up to 5 MB</span><input type="file" required={!editingTestimonialId && !testimonialImagePath} accept="image/jpeg,image/png,image/webp" onChange={e=>setTestimonialImage(e.target.files?.[0] || null)}/><small>{testimonialImage ? testimonialImage.name : testimonialImagePath ? "Current picture will be retained unless replaced." : "Optional portrait."}</small></label>
              <label className="admin-form-field"><span>Display order</span><input type="number" min="0" step="1" value={testimonialOrder} onChange={e=>setTestimonialOrder(e.target.value)}/><small>Lower numbers appear first.</small></label>
            </div>
            <div className="admin-actions"><button type="button" className="button button-outline" onClick={clearTestimonialEditor}>Clear</button><button type="submit" className="button" disabled={savingTestimonial}>{savingTestimonial ? "Saving…" : editingTestimonialId ? "Save changes" : "Save as draft"}</button></div>
          </form>
        </section>
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h2>All testimonials</h2><p>{testimonials.filter(item=>item.is_published).length} published · {testimonials.length} total</p></div></div>
          {testimonials.length ? <div className="admin-testimonial-list">{testimonials.map(item=>{
            const imageUrl = item.image_path ? item.image_path.startsWith("http") ? item.image_path : db?.storage.from("product-images").getPublicUrl(item.image_path).data.publicUrl : null;
            return <article className="admin-testimonial-row" key={item.id}>
              {imageUrl ? <Image src={imageUrl} alt={item.customer_name} width={64} height={64} unoptimized/> : <div className="admin-testimonial-avatar">{item.customer_name.slice(0,1).toUpperCase()}</div>}
              <div className="admin-testimonial-details"><div className="admin-testimonial-title"><b>{item.customer_name}</b><span className={item.is_published ? "admin-testimonial-status published" : "admin-testimonial-status"}>{item.is_published ? "Published" : "Draft"}</span></div><p>“{item.quote}”</p><small>Display order: {item.display_order}</small></div>
              <div className="admin-testimonial-actions"><button type="button" className="button button-outline" onClick={()=>editTestimonial(item)}>Edit</button><button type="button" className="button button-outline" onClick={()=>toggleTestimonial(item)}>{item.is_published ? "Unpublish" : "Publish"}</button><button type="button" className="quiet-action" onClick={()=>deleteTestimonial(item)}>Delete</button></div>
            </article>;
          })}</div> : <p>No testimonials added yet.</p>}
          <p className="admin-testimonial-note">The storefront only displays published testimonials. Dummy entries are illustrative placeholders, not verified customer reviews.</p>
        </section>
      </div>}
      {heroDialog && <div className="admin-detail-backdrop hero-placement-backdrop" role="presentation" onClick={() => !savingHero && setHeroDialog(null)}>
        <section className="admin-detail-modal hero-placement-modal" role="dialog" aria-modal="true" aria-labelledby="hero-placement-title" onClick={event => event.stopPropagation()}>
          <div className="admin-panel-heading"><div><div className="eyebrow">Homepage merchandising</div><h2 id="hero-placement-title">{heroDialog.isHero ? "Edit hero placement" : "Add to homepage hero"}</h2></div><button type="button" className="quiet-action" onClick={() => setHeroDialog(null)} disabled={savingHero}>Close ×</button></div>
          <p className="hero-placement-product-name">{heroDialog.name}</p>
          <label className="admin-form-field hero-order-field"><span>Display position</span><input type="number" min="1" step="1" value={heroDialog.sortOrder || 1} onChange={event => setHeroDialog(current => current ? { ...current, sortOrder: Math.max(1, Number(event.target.value) || 1) } : current)}/><small>Lower numbers appear first in the homepage hero. Use the same position only if you want to allow a tie.</small></label>
          <label className="hero-sticker-choice"><input type="checkbox" checked={includeHeroSticker} onChange={event => setIncludeHeroSticker(event.target.checked)}/><span><b>Include a promotional sticker</b><small>Display a badge on this item’s card in the homepage hero.</small></span></label>
          {includeHeroSticker && <div className="hero-sticker-fields">
            <label className="admin-form-field"><span>Sticker headline</span><input maxLength={32} value={heroBadgeLabel} onChange={event => setHeroBadgeLabel(event.target.value)} placeholder="55% off"/></label>
            <label className="admin-form-field"><span>Supporting text</span><input maxLength={64} value={heroBadgeSubtitle} onChange={event => setHeroBadgeSubtitle(event.target.value)} placeholder="Limited time deal"/></label>
            <div className="hero-sticker-preview"><div className="hero-sticker-preview-badge">{heroBadgeLabel.trim() || "Your offer"}</div>{heroBadgeSubtitle.trim() && <b>{heroBadgeSubtitle}</b>}</div>
          </div>}
          <label className="admin-form-field hero-countdown-field"><span>Countdown timer · optional</span><input type="datetime-local" value={heroCountdownAt} onChange={event => setHeroCountdownAt(event.target.value)}/><small>Choose the exact date and time the offer ends. The card will show a live countdown until then; leave blank to hide the timer. Time is saved using your local time zone.</small></label>
          <div className="admin-actions">
            {heroDialog.isHero && <button type="button" className="button button-outline" disabled={savingHero} onClick={() => saveHeroPlacement(true)}>Remove from hero</button>}
            <button type="button" className="button button-outline" disabled={savingHero} onClick={() => setHeroDialog(null)}>Cancel</button>
            <button type="button" className="button" disabled={savingHero} onClick={() => saveHeroPlacement(false)}>{savingHero ? "Saving…" : heroDialog.isHero ? "Save changes" : "Add to hero"}</button>
          </div>
        </section>
      </div>}
      {selectedEnquiry && <div className="admin-detail-backdrop" role="presentation" onClick={()=>setSelectedEnquiry(null)}>
        <section className="admin-detail-modal" role="dialog" aria-modal="true" aria-labelledby="enquiry-detail-title" onClick={event=>event.stopPropagation()}>
          <div className="admin-panel-heading"><div><div className="eyebrow">Complete customer brief</div><h2 id="enquiry-detail-title">{selectedEnquiry.customers?.full_name || "Customer enquiry"}</h2><small>{new Date(selectedEnquiry.created_at).toLocaleString("en-IN")} · {selectedEnquiry.id}</small></div><button type="button" className="button button-outline" onClick={()=>setSelectedEnquiry(null)}>Close ✕</button></div>
          <div className="admin-detail-section order-stage-editor"><h3>Order funnel stage</h3><select value={selectedEnquiry.order_stage} onChange={e=>updateOrderStage(selectedEnquiry,e.target.value)}>{["enquiry_received","qualified","order_confirmed","payment_received","cancelled"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></div><div className="enquiry-detail-grid">
            <div><b>Customer name</b><span>{selectedEnquiry.customers?.full_name || "Not provided"}</span></div>
            <div><b>WhatsApp</b><span>{selectedEnquiry.customers?.whatsapp_number || "Not provided"}</span></div>
            <div><b>Email</b><span>{selectedEnquiry.customers?.email || "Not provided"}</span></div>
            <div><b>Occasion</b><span>{selectedEnquiry.occasion || "Not specified"}</span></div>
            
            <div><b>Delivery date</b><span>{selectedEnquiry.delivery_date || "Not specified"}</span></div>
            <div className="wide"><b>Delivery address</b><span>{selectedEnquiry.delivery_address || "Not provided"}</span></div>
            <div><b>PIN code</b><span>{selectedEnquiry.delivery_postcode || "Not provided"}</span></div>
            <div><b>Map coordinates</b><span>{selectedEnquiry.delivery_latitude != null && selectedEnquiry.delivery_longitude != null ? selectedEnquiry.delivery_latitude + ", " + selectedEnquiry.delivery_longitude : "Not available"}</span></div>
            {selectedEnquiry.delivery_latitude != null && selectedEnquiry.delivery_longitude != null && <div className="wide"><a className="text-link" href={`https://www.google.com/maps/search/?api=1&query=${selectedEnquiry.delivery_latitude},${selectedEnquiry.delivery_longitude}`} target="_blank" rel="noreferrer">Open delivery pin in Google Maps ↗</a></div>}
          </div>
          <div className="admin-detail-section"><h3>Real payment history</h3>{payments.filter(p=>p.enquiry_id===selectedEnquiry.id).length ? payments.filter(p=>p.enquiry_id===selectedEnquiry.id).map(payment=><div className="admin-detail-answer" key={payment.id}><b>{payment.provider} · {payment.status}</b><span>{money(payment.amount)} {payment.currency} · {payment.payment_method || "Method not recorded"} · {payment.paid_at ? new Date(payment.paid_at).toLocaleString("en-IN") : "Not paid"}{payment.refunded_amount && Number(payment.refunded_amount)>0 ? " · Refunded "+money(payment.refunded_amount) : ""}{payment.gateway_fee ? " · Fee "+money(payment.gateway_fee) : ""}{payment.provider_payment_id ? " · Ref "+payment.provider_payment_id : ""}</span></div>) : <p>No real gateway payment recorded. Demo status: {demoPaymentLabel(selectedEnquiry.demo_payment_status)} · {selectedEnquiry.demo_payment_attempt_count} test attempts.</p>}</div>
          {selectedEnquiry.gift_packages?.length ? <div className="admin-detail-section"><h3>Gift packages ({selectedEnquiry.gift_packages.length})</h3>{selectedEnquiry.gift_packages.map(pkg=><div className="admin-detail-package" key={pkg.id}><h4>Gift {pkg.package_number}{pkg.recipient_name ? " · " + pkg.recipient_name : ""}</h4><div className="admin-detail-answer"><b>Hamper type</b><span>{pkg.hamper_type === "curated" ? "Curated · " + (pkg.hamper_name_snapshot || "Ready-made hamper") + (pkg.hamper_price_snapshot != null ? " · " + money(pkg.hamper_price_snapshot) : "") : "Custom-built hamper"}</span></div><div className="admin-detail-answer"><b>Occasion / delivery</b><span>{pkg.occasion || "—"} · {pkg.delivery_date || "Date not set"}</span></div><div className="admin-detail-answer"><b>Address</b><span>{[pkg.delivery_address,pkg.delivery_postcode].filter(Boolean).join(" · ") || "Not provided"}</span></div><div className="admin-detail-answer"><b>Products</b><span>{pkg.gift_package_items?.map(item=>item.product_name_snapshot+" × "+item.quantity+" ("+money(item.unit_price_snapshot)+" each)").join(", ") || "None"}</span></div><div className="admin-detail-answer"><b>Add-ons</b><span>{pkg.gift_package_addons?.map(item=>item.addon_name+" × "+item.quantity+(item.unit_price_snapshot != null ? " ("+money(item.unit_price_snapshot)+" each)" : "")).join(", ") || "None"}</span></div><div className="admin-detail-answer"><b>Recipient message</b><span>{pkg.recipient_message || "None"}</span></div><div className="admin-detail-answer"><b>Delivery instructions</b><span>{pkg.delivery_instructions || "None"}</span></div><div className="package-lifecycle-controls">
  <label><span>Preparation</span><select value={pkg.preparation_status} onChange={e=>updatePackageStage(pkg.id,"preparation_status",e.target.value)}>{["not_started","in_progress","packed","quality_checked"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>
  <label><span>Dispatch / delivery</span><select value={pkg.dispatch_status} onChange={e=>updatePackageStage(pkg.id,"dispatch_status",e.target.value)}>{["not_dispatched","dispatched","in_transit","delivery_attempted","delivered"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>
  <label><span>Customer confirmation</span><select value={pkg.customer_confirmation_status} onChange={e=>updatePackageStage(pkg.id,"customer_confirmation_status",e.target.value)}>{["awaiting_confirmation","confirmation_requested","confirmed","issue_reported"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>
  <label><span>Customer review</span><select value={pkg.review_status} onChange={e=>updatePackageStage(pkg.id,"review_status",e.target.value)}>{["not_requested","requested","received","published","no_response"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>
</div></div>)}</div> : null}<div className="admin-detail-section"><h3>Questionnaire responses</h3>
            {Object.entries(selectedEnquiry.original_form_payload || {}).filter(([key])=>!["website","name","phone","email","city","pin","deliveryLat","deliveryLon","deliveryDate","occasion","budget","addons","selectedProduct","brief","deliveryPlaceId"].includes(key)).map(([key,value])=><div className="admin-detail-answer" key={key}><b>{key.replace(/([A-Z])/g," $1").replace(/^./,s=>s.toUpperCase())}</b><span>{Array.isArray(value)?value.join(", "):String(value ?? "—") || "—"}</span></div>)}
            <div className="admin-detail-answer"><b>Selected hamper</b><span>{selectedEnquiry.enquiry_items?.map(item=>item.product_name_snapshot+" × "+(item.quantity || 1)+" ("+money(item.unit_price_snapshot || 0)+" each)").join(", ") || "No existing hamper selected"}</span></div>
            <div className="admin-detail-answer"><b>Hamper additions</b><span>{selectedEnquiry.enquiry_addons?.map(item=>item.addon_name).join(", ") || "None selected"}</span></div>
            <div className="admin-detail-answer"><b>Additional notes</b><span>{selectedEnquiry.notes || "None"}</span></div>
            <div className="admin-detail-answer"><b>Delivery instructions</b><span>{String(selectedEnquiry.original_form_payload?.deliveryInstructions || "None")}</span></div>
          </div>
        </section>
      </div>}
      {tab === "enquiries" && <div className="admin-panel"><div className="admin-panel-heading enquiry-tools"><h2>Customer enquiries</h2><div className="enquiry-tool-filters"><label><span>Status</span><select className="enquiry-filter status-filter" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All statuses</option>{["new", "contacted", "in_progress", "completed", "cancelled"].map(s => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></label><label><span>Delivery</span><select className="enquiry-filter" value={deliveryFilter} onChange={e => setDeliveryFilter(e.target.value)}><option value="all">All delivery dates</option><option value="overdue">Overdue</option><option value="next7">Due in 7 days</option><option value="next30">Due in 30 days</option><option value="unscheduled">No date set</option></select></label><label><span>Sort by</span><select className="enquiry-filter" value={sortBy} onChange={e => setSortBy(e.target.value)}><option value="amount_desc">Indicative amount · highest first</option><option value="amount_asc">Indicative amount · lowest first</option><option value="delivery_asc">Delivery date · soonest first</option><option value="delivery_desc">Delivery date · latest first</option><option value="created_desc">Enquiry date · newest first</option><option value="created_asc">Enquiry date · oldest first</option></select></label></div></div>
        {loading ? <p>Loading enquiries…</p> : shownEnquiries.length ? <div className="admin-enquiries">{shownEnquiries.map(enquiry => <article className="admin-enquiry" key={enquiry.id}><div className="admin-enquiry-heading"><div><small>{new Date(enquiry.created_at).toLocaleString("en-IN")}</small><h3>{enquiry.customers?.full_name || "Customer enquiry"}</h3><p>{enquiry.customers?.whatsapp_number || enquiry.customers?.email || "No contact details provided"}</p><button type="button" className="quiet-action" onClick={()=>setSelectedEnquiry(enquiry)}>View full questionnaire ↗</button></div><select className={`enquiry-status-select status-${enquiry.status}`} value={enquiry.status} onChange={e => updateEnquiryStatus(enquiry, e.target.value)} aria-label={`Status for ${enquiry.customers?.full_name || "customer enquiry"}`}>{["new", "contacted", "in_progress", "completed", "cancelled"].map(s => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></div>
          <div className="enquiry-facts"><span><b>Occasion</b>{enquiry.occasion || "Not specified"}</span><span><b>Delivery date</b>{enquiry.delivery_date || "Not specified"}{enquiry.delivery_date && <small className="delivery-countdown">{(() => { const days = Math.ceil((new Date(enquiry.delivery_date + "T00:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 86400000); return days < 0 ? `${Math.abs(days)} days overdue` : days === 0 ? "Due today" : `${days} days remaining`; })()}</small>}</span><span><b>Demo payment</b>{demoPaymentLabel(enquiry.demo_payment_status)}</span><span><b>Indicative subtotal</b>{enquiry.demo_payment_amount == null ? "—" : money(enquiry.demo_payment_amount)}</span></div>
          {enquiry.demo_payment_attempt_count > 0 && <p className="enquiry-detail">Demo attempts: {enquiry.demo_payment_attempt_count} · Last attempt: {enquiry.demo_payment_updated_at ? new Date(enquiry.demo_payment_updated_at).toLocaleString("en-IN") : "—"}</p>}
          <p className="enquiry-address">{enquiry.delivery_address || "No delivery address provided"} {enquiry.delivery_postcode || ""}</p>
          {enquiry.enquiry_items?.map((item, i) => <p className="enquiry-detail" key={i}>{item.quantity && item.quantity > 1 ? `${item.quantity} × ` : ""} {item.product_name_snapshot} {item.unit_price_snapshot !== null ? "· " + money(item.unit_price_snapshot) + " each" : ""}</p>)}
          {enquiry.enquiry_addons?.length ? <p className="enquiry-detail">Add-ons: {enquiry.enquiry_addons.map(a => a.addon_name).join(", ")}</p> : null}
          {enquiry.notes && <p className="enquiry-detail">Notes: {enquiry.notes}</p>}
        </article>)}</div> : <p>No enquiries in this view.</p>}
      </div>}
    </section>
  </main>;
}
