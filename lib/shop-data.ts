import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { GeneratedWebsite, Product, ProductImage, Shop } from "@/types";

/**
 * Memoized per-request shop lookup, so both a route's layout and page can
 * call this without doubling the Supabase round-trip.
 */
export const getShopBySlug = cache(async (slug: string): Promise<Shop | null> => {
  const supabase = await createClient();
  const { data } = await supabase.from("shops").select("*").eq("slug", slug).maybeSingle();
  return data as Shop | null;
});

export interface ShopProductsFilter {
  q?: string;
  category?: string;
}

export async function getPublishedProducts(shopId: string, filter: ShopProductsFilter = {}): Promise<Product[]> {
  const supabase = await createClient();
  let query = supabase
    .from("products")
    .select("*, product_images(*)")
    .eq("shop_id", shopId)
    .eq("status", "published")
    .order("created_at", { ascending: false });

  if (filter.q) query = query.ilike("name", `%${filter.q}%`);
  if (filter.category) query = query.eq("category", filter.category);

  const { data } = await query;
  return (data as Product[]) ?? [];
}

export async function getProductBySlug(shopId: string, slug: string): Promise<Product | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("*, product_images(*)")
    .eq("shop_id", shopId)
    .eq("slug", slug)
    .maybeSingle();
  return data as Product | null;
}

export async function getShopCategories(shopId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("category")
    .eq("shop_id", shopId)
    .eq("status", "published")
    .not("category", "is", null);
  const set = new Set((data ?? []).map((r) => r.category as string).filter(Boolean));
  return Array.from(set);
}

export function pickProductImages(product: Product): ProductImage[] {
  return product.product_images ?? [];
}

/** AI-generated website copy layered on top of the plain product fields, if any was generated. */
export async function getGeneratedWebsite(productId: string): Promise<GeneratedWebsite | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("generated_websites").select("*").eq("product_id", productId).maybeSingle();
  return data as GeneratedWebsite | null;
}
