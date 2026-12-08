import Storefront from "@/components/Storefront";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ProductRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  categories: { name: string } | null;
  product_images: { storage_path: string; display_order: number }[];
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
  }[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase
        .from("products")
        .select("id,name,description,price,currency,categories(name),product_images(storage_path,display_order)")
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
          };
        });
      } else if (error) {
        console.error("Could not load published catalogue:", error.message);
      }
    } catch (error) {
      console.error("Storefront catalogue configuration error:", error);
    }
  }

  return <Storefront products={products} />;
}
