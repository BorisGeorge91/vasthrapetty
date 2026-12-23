import Storefront from "@/components/Storefront";
import type { CustomerTestimonial } from "@/components/TestimonialsRibbon";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ProductRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  sale_price: number | null;
  stock_quantity: number | null;
  is_out_of_stock: boolean;
  currency: string;
  categories: { name: string } | null;
  catalogue_type: "product" | "addon";
  is_hero: boolean;
  hero_sort_order: number;
  hero_badge_label: string | null;
  hero_badge_subtitle: string | null;
  hero_countdown_at: string | null;
  product_images: { storage_path: string; display_order: number }[];
};

type CuratedHamperRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  sale_price: number | null;
  currency: string;
  is_hero: boolean;
  hero_sort_order: number;
  hero_badge_label: string | null;
  hero_badge_subtitle: string | null;
  hero_countdown_at: string | null;
  curated_hamper_images: { storage_path: string; display_order: number }[];
  curated_hamper_components: {
    component_type: "product" | "addon";
    quantity: number;
    products: { name: string; stock_quantity: number | null; is_out_of_stock: boolean } | null;
  }[];
};

export default async function HomePage() {
  let products: {
    id: string;
    name: string;
    description: string | null;
    price: number;
    salePrice: number | null;
    stockQuantity: number | null;
    isOutOfStock: boolean;
    currency: string;
    categoryName: string | null;
    imageUrl: string | null;
    catalogueType: "product" | "addon";
    isHero: boolean;
    heroSortOrder: number;
    heroBadgeLabel: string | null;
    heroBadgeSubtitle: string | null;
    heroCountdownAt: string | null;
  }[] = [];

  let testimonials: CustomerTestimonial[] = [];

  let curatedHampers: {
    id: string;
    name: string;
    description: string | null;
    price: number;
    currency: string;
    imageUrl: string | null;
    contents: string[];
    isOutOfStock: boolean;
    salePrice: number | null;
    isHero: boolean;
    heroSortOrder: number;
    heroBadgeLabel: string | null;
    heroBadgeSubtitle: string | null;
    heroCountdownAt: string | null;
  }[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const supabase = await createSupabaseServerClient();

      // Load each catalogue independently: a failure in one must not hide the other.
      const [productsResult, hampersResult, testimonialsResult] = await Promise.all([
        supabase
          .from("products")
          .select("id,name,description,price,sale_price,stock_quantity,is_out_of_stock,currency,catalogue_type,is_hero,hero_sort_order,hero_badge_label,hero_badge_subtitle,hero_countdown_at,categories(name),product_images(storage_path,display_order)")
          .eq("status", "published")
          .order("created_at", { ascending: false }),
        supabase
          .from("curated_hampers")
          .select("id,name,description,price,sale_price,currency,is_hero,hero_sort_order,hero_badge_label,hero_badge_subtitle,hero_countdown_at,curated_hamper_images(storage_path,display_order),curated_hamper_components(component_type,quantity,products(name,stock_quantity,is_out_of_stock))")
          .eq("status", "published")
          .order("created_at", { ascending: false }),
        supabase
          .from("testimonials")
          .select("id,customer_name,quote,image_path,display_order")
          .eq("is_published", true)
          .order("display_order", { ascending: true })
          .order("created_at", { ascending: false }),
      ]);

      if (testimonialsResult.error) {
        console.error("Could not load published testimonials:", testimonialsResult.error.message);
      } else {
        testimonials = (testimonialsResult.data || []).map(item => ({
          ...item,
          image_path: item.image_path
            ? item.image_path.startsWith("http")
              ? item.image_path
              : supabase.storage.from("product-images").getPublicUrl(item.image_path).data.publicUrl
            : null,
        })) as CustomerTestimonial[];
      }

      if (productsResult.error) {
        console.error("Could not load published products:", productsResult.error.message);
      } else {
        products = (productsResult.data as unknown as ProductRow[]).map((product) => {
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
            salePrice: product.sale_price == null ? null : Number(product.sale_price),
            stockQuantity: product.stock_quantity,
            isOutOfStock: product.is_out_of_stock || (product.stock_quantity !== null && product.stock_quantity <= 0),
            currency: product.currency || "INR",
            categoryName: product.categories?.name || null,
            imageUrl,
            catalogueType: product.catalogue_type || "product",
            isHero: product.is_hero,
            heroSortOrder: product.hero_sort_order || 0,
            heroBadgeLabel: product.hero_badge_label,
            heroBadgeSubtitle: product.hero_badge_subtitle,
            heroCountdownAt: product.hero_countdown_at,
          };
        });
      }

      if (hampersResult.error) {
        console.error("Could not load published curated hampers:", hampersResult.error.message);
      } else {
        curatedHampers = (hampersResult.data as unknown as CuratedHamperRow[]).map((hamper) => {
          const firstImage = [...(hamper.curated_hamper_images || [])]
            .sort((a, b) => a.display_order - b.display_order)[0];
          const imageUrl = firstImage
            ? supabase.storage.from("product-images").getPublicUrl(firstImage.storage_path).data.publicUrl
            : null;
          const contents = (hamper.curated_hamper_components || []).map((component) => {
            const name = component.products?.name || "Catalogue item";
            return component.quantity > 1 ? name + " × " + component.quantity : name;
          });

          return {
            id: hamper.id,
            name: hamper.name,
            description: hamper.description,
            price: Number(hamper.price),
            salePrice: hamper.sale_price == null ? null : Number(hamper.sale_price),
            currency: hamper.currency || "INR",
            imageUrl,
            contents,
            isOutOfStock: (hamper.curated_hamper_components || []).some(component => !component.products || component.products.is_out_of_stock || component.products.stock_quantity == null || component.products.stock_quantity < component.quantity),
            isHero: hamper.is_hero,
            heroSortOrder: hamper.hero_sort_order || 0,
            heroBadgeLabel: hamper.hero_badge_label,
            heroBadgeSubtitle: hamper.hero_badge_subtitle,
            heroCountdownAt: hamper.hero_countdown_at,
          };
        });
      }
    } catch (error) {
      console.error("Storefront catalogue configuration error:", error);
    }
  }

  const heroProducts = [
    ...products.filter((item) => item.isHero),
    ...curatedHampers
      .filter((item) => item.isHero)
      .map((item) => ({
        id: "curated-hamper:" + item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        salePrice: item.salePrice,
        currency: item.currency,
        categoryName: "Curated hamper",
        imageUrl: item.imageUrl,
        catalogueType: "product" as const,
        stockQuantity: 20,
        isOutOfStock: item.isOutOfStock,
        isHero: true,
        heroSortOrder: item.heroSortOrder,
        isCuratedHamper: true,
        heroBadgeLabel: item.heroBadgeLabel,
        heroBadgeSubtitle: item.heroBadgeSubtitle,
        heroCountdownAt: item.heroCountdownAt,
      })),
  ].sort((a, b) => a.heroSortOrder - b.heroSortOrder);

  return (
    <Storefront
      heroProducts={heroProducts}
      testimonials={testimonials}
      products={products.filter((item) => item.catalogueType === "product")}
      addons={products.filter((item) => item.catalogueType === "addon")}
      curatedHampers={curatedHampers}
    />
  );
}
