import Storefront from "@/components/Storefront";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ProductRow = {
  id: string; slug: string; name: string; description: string | null; price: number; currency: string;
  is_hero?: boolean; hero_badge?: string | null; offer_ends_at?: string | null; compare_at_price?: number | null; is_out_of_stock?: boolean;
  categories: { name: string } | null;
  catalogue_type?: "product" | "addon";
  product_images: { storage_path: string; display_order: number }[];
};
type CuratedHamperRow = {
  id: string; slug: string; name: string; description: string | null; price: number; currency: string;
  curated_hamper_images: { storage_path: string; display_order: number }[];
  curated_hamper_components: { component_type: "product" | "addon"; quantity: number; products: { name: string } | null }[];
};

export default async function HomePage() {
  let products: { id: string; name: string; description: string | null; price: number; currency: string; categoryName: string | null; imageUrl: string | null; catalogueType: "product" | "addon"; slug: string; isHero: boolean; heroBadge: string | null; offerEndsAt: string | null; compareAtPrice: number | null; isOutOfStock: boolean; }[] = [];
  let curatedHampers: { id: string; slug: string; name: string; description: string | null; price: number; currency: string; imageUrl: string | null; contents: string[] }[] = [];
  let testimonials: { id: string; customerName: string; quote: string; imageUrl: string | null }[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const supabase = await createSupabaseServerClient();
      const extended = await supabase.from("products")
        .select("id,slug,name,description,price,currency,catalogue_type,is_hero,hero_badge,offer_ends_at,compare_at_price,is_out_of_stock,categories(name),product_images(storage_path,display_order)")
        .eq("status", "published").order("created_at", { ascending: false });
      // Pre-migration databases do not have V1 merchandising columns. Retry with the
      // established schema so the live catalogue remains available during rollout.
      const catalogue = extended.error
        ? await supabase.from("products").select("id,slug,name,description,price,currency,catalogue_type,categories(name),product_images(storage_path,display_order)").eq("status", "published").order("created_at", { ascending: false })
        : extended;
      if (!catalogue.error && catalogue.data) {
        products = (catalogue.data as unknown as ProductRow[]).map(product => {
          const firstImage = [...(product.product_images || [])].sort((a,b)=>a.display_order-b.display_order)[0];
          return {
            id: product.id, slug: product.slug, name: product.name, description: product.description,
            price: Number(product.price), currency: product.currency || "INR", categoryName: product.categories?.name || null,
            imageUrl: firstImage ? supabase.storage.from("product-images").getPublicUrl(firstImage.storage_path).data.publicUrl : null,
            catalogueType: product.catalogue_type || "product", isHero: product.is_hero || false, heroBadge: product.hero_badge || null,
            offerEndsAt: product.offer_ends_at || null, compareAtPrice: product.compare_at_price == null ? null : Number(product.compare_at_price),
            isOutOfStock: product.is_out_of_stock || false,
          };
        });
      } else if (catalogue.error) console.error("Could not load published catalogue:", catalogue.error.message);

      const { data: hamperData, error: hamperError } = await supabase.from("curated_hampers")
        .select("id,slug,name,description,price,currency,curated_hamper_images(storage_path,display_order),curated_hamper_components(component_type,quantity,products(name))")
        .eq("status", "published").order("created_at", { ascending: false });
      if (!hamperError && hamperData) curatedHampers = (hamperData as unknown as CuratedHamperRow[]).map(hamper => {
        const firstImage = [...(hamper.curated_hamper_images || [])].sort((a,b)=>a.display_order-b.display_order)[0];
        const contents = (hamper.curated_hamper_components || []).map(component => {
          const name = component.products?.name || "Catalogue item";
          return component.quantity > 1 ? name + " × " + component.quantity : name;
        });
        return { id: hamper.id, slug: hamper.slug, name: hamper.name, description: hamper.description, price: Number(hamper.price), currency: hamper.currency || "INR", imageUrl: firstImage ? supabase.storage.from("product-images").getPublicUrl(firstImage.storage_path).data.publicUrl : null, contents };
      });
      // Testimonials are an optional V1 feature until its migration is deployed.
      const { data: testimonialData, error: testimonialError } = await supabase.from("testimonials")
        .select("id,customer_name,quote,image_path").eq("is_published", true).order("display_order").limit(12);
      if (!testimonialError && testimonialData) testimonials = testimonialData.map(item => ({
        id: item.id, customerName: item.customer_name, quote: item.quote,
        imageUrl: item.image_path ? supabase.storage.from("product-images").getPublicUrl(item.image_path).data.publicUrl : null,
      }));
    } catch (error) { console.error("Storefront catalogue configuration error:", error); }
  }
  return <Storefront products={products.filter(item => item.catalogueType === "product")} addons={products.filter(item => item.catalogueType === "addon")} curatedHampers={curatedHampers} testimonials={testimonials} />;
}
