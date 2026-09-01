"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { generateAndSaveWebsiteCopy } from "@/lib/ai/website-generator";
import type { Product, ShopTheme } from "@/types";

export async function regenerateWebsiteCopy(productId: string, template: ShopTheme) {
  const supabase = await createClient();
  const { data: product, error } = await supabase.from("products").select("*, product_images(*)").eq("id", productId).single();
  if (error || !product) throw new Error("Product not found.");
  await generateAndSaveWebsiteCopy(supabase, product as Product, template);
  revalidatePath(`/dashboard/products/${productId}/edit`);
}

export async function publishProductWebsite(productId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("products").update({ status: "published" }).eq("id", productId);
  if (error) throw new Error(error.message);
  revalidatePath(`/dashboard/products/${productId}/edit`);
  revalidatePath("/dashboard/products");
}
