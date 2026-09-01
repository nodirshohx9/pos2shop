import type { SupabaseClient } from "@supabase/supabase-js";
import { toSlug } from "@/lib/slug";
import type { Product } from "@/types";

export interface ManualProductInput {
  productId?: string; // when set, update this product instead of creating a new one
  shopId: string;
  name: string;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  description: string | null;
  category: string | null;
  sizes: string[];
  colors: string[];
  deliveryInfo: string | null;
  paymentInfo: string | null;
  brandName: string | null;
  sellerContact: string | null;
  ctaText: string | null;
  imageUrls: string[];
  /** false while the seller is still composing (e.g. mid bot conversation). */
  publish?: boolean;
}

async function uniqueProductSlug(db: SupabaseClient, shopId: string, name: string, excludeId?: string): Promise<string> {
  const base = toSlug(name);
  let candidate = base;
  let attempt = 1;
  for (;;) {
    let query = db.from("products").select("id").eq("shop_id", shopId).eq("slug", candidate);
    if (excludeId) query = query.neq("id", excludeId);
    const { data } = await query.maybeSingle();
    if (!data) return candidate;
    attempt += 1;
    candidate = `${base}-${attempt}`;
  }
}

/**
 * Creates or updates a product from manually-entered data — the shared path
 * behind /create/website, /create/telegram, and the bot's post-composer
 * conversation (as opposed to lib/products/ingest.ts, which parses a raw
 * Telegram channel-post caption).
 */
export async function upsertManualProduct(db: SupabaseClient, input: ManualProductInput): Promise<Product> {
  const slug = await uniqueProductSlug(db, input.shopId, input.name, input.productId);

  const patch = {
    shop_id: input.shopId,
    name: input.name,
    slug,
    price: input.price,
    old_price: input.oldPrice,
    currency: input.currency || "UZS",
    description: input.description,
    category: input.category,
    sizes: input.sizes,
    colors: input.colors,
    delivery_info: input.deliveryInfo,
    payment_info: input.paymentInfo,
    brand_name: input.brandName,
    seller_contact: input.sellerContact,
    cta_text: input.ctaText,
    source: "manual" as const,
    status: input.publish ? ("published" as const) : ("draft" as const),
  };

  let product: Product;

  if (input.productId) {
    const { data, error } = await db.from("products").update(patch).eq("id", input.productId).select("*").single();
    if (error || !data) throw new Error(error?.message ?? "Failed to update product.");
    product = data as Product;
  } else {
    const { data, error } = await db.from("products").insert(patch).select("*").single();
    if (error || !data) throw new Error(error?.message ?? "Failed to create product.");
    product = data as Product;
  }

  if (input.imageUrls.length > 0) {
    await db.from("product_images").delete().eq("product_id", product.id);
    await db.from("product_images").insert(
      input.imageUrls.map((url, i) => ({ product_id: product.id, image_url: url, sort_order: i }))
    );
  }

  return product;
}
