import Storefront from "@/components/Storefront";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ProductRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  categories: { name: string } | null;
  catalogue_type: "product" | "addon";
  is_hero: boolean;
  product_images: { storage_path: string; display_order: number }[];
};
type CuratedHamperRow = {
  id: string; name: string; description: string | null; price: number; currency: string;
  curated_hamper_images: { storage_path: string; display_order: number }[];
  curated_hamper_components: { component_type: "product" | "addon"; quantity: number; products: { name: string } | null }[];
};

export default async function HomePage() {
  let products: {
    id: string;
    name: string;
    description: string | null;
    price: number;
    currency: string;
    categoryName: string | null;
    imageUrl: string | null;
    catalogueType: "product" | "addon";
    isHero: boolean;
  }[] = [];
  let curatedHampers: { id: string; name: string; description: string | null; price: number; currency: string; imageUrl: string | null; contents: string[] }[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase
        .from("products")
        .select("id,name,description,price,currency,catalogue_type,is_hero,categories(name),product_images(storage_path,display_order)")
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (!error && data) {
        products = (data as unknown as ProductRow[]).map((product) => {
          const firstImage = [...(product.product_images || [])]
            .sort((a, b) => a.display_order - b.display_order)[0];
          const imageUrl = firstImage
            ? supabase.storage.from("product-images").getPublicUrl(firstImage.storage_path).data.publicUrl
            : null;

          return {
            id: product.id,
            name: product.name,
            description: product.description,
            price: Number(product.price),
            currency: product.currency || "INR",
            categoryName: product.categories?.name || null,
            imageUrl,
            catalogueType: product.catalogue_type || "product",
            isHero: product.is_hero,
          };
        });
        const { data: hamperData, error: hamperError } = await supabase
          .from("curated_hampers")
          .select("id,name,description,price,currency,curated_hamper_images(storage_path,display_order),curated_hamper_components(component_type,quantity,products(name))")
          .eq("status", "published")
          .order("created_at", { ascending: false });
        if (!hamperError && hamperData) {
          curatedHampers = (hamperData as unknown as CuratedHamperRow[]).map((hamper) => {
            const firstImage = [...(hamper.curated_hamper_images || [])].sort((a,b)=>a.display_order-b.display_order)[0];
            const imageUrl = firstImage ? supabase.storage.from("product-images").getPublicUrl(firstImage.storage_path).data.publicUrl : null;
            const contents = (hamper.curated_hamper_components || []).map(component => {
              const name = component.products?.name || "Catalogue item";
              return component.quantity > 1 ? name + " × " + component.quantity : name;
            });
            return { id: hamper.id, name: hamper.name, description: hamper.description, price: Number(hamper.price), currency: hamper.currency || "INR", imageUrl, contents };
          });
        }
      } else if (error) {
        console.error("Could not load published catalogue:", error.message);
      }
    } catch (error) {
      console.error("Storefront catalogue configuration error:", error);
    }
  }

  return <Storefront heroProducts={products.filter(item => item.catalogueType === "product" && item.isHero)} products={products.filter(item => item.catalogueType === "product")} addons={products.filter(item => item.catalogueType === "addon")} curatedHampers={curatedHampers} />;
}
