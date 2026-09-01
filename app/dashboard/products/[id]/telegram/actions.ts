"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { generateTelegramPost, publishTelegramPost } from "@/lib/telegram/post-generation";
import type { Product, TelegramPostStyle } from "@/types";

async function loadOwnedProduct(productId: string): Promise<Product> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("products").select("*, product_images(*)").eq("id", productId).single();
  if (error || !data) throw new Error("Product not found.");
  return data as Product;
}

export async function regenerateTelegramPost(productId: string, style: TelegramPostStyle, existingPostId?: string) {
  const supabase = await createClient();
  const product = await loadOwnedProduct(productId);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  await generateTelegramPost(supabase, product, style, "uz", appUrl, existingPostId);
  revalidatePath(`/dashboard/products/${productId}/telegram`);
}

export async function sendTelegramPostToChannel(postId: string, channelId: string, productId: string) {
  const supabase = await createClient();
  const result = await publishTelegramPost(supabase, postId, channelId);
  revalidatePath(`/dashboard/products/${productId}/telegram`);
  return result;
}
