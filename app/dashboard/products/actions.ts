"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { toSlug } from "@/lib/slug";

export async function toggleProductStatus(productId: string, nextStatus: "published" | "hidden") {
  const supabase = await createClient();
  const { error } = await supabase.from("products").update({ status: nextStatus }).eq("id", productId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/products");
}

export async function toggleStockStatus(productId: string, nextStatus: "in_stock" | "out_of_stock") {
  const supabase = await createClient();
  const { error } = await supabase.from("products").update({ stock_status: nextStatus }).eq("id", productId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/products");
}

export async function deleteProduct(productId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("products").delete().eq("id", productId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/products");
}

export interface UpdateProductInput {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  category: string | null;
  sizes: string[];
  colors: string[];
  deliveryInfo: string | null;
  sellerContact: string | null;
}

export async function updateProduct(input: UpdateProductInput) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("products")
    .update({
      name: input.name,
      description: input.description,
      price: input.price,
      old_price: input.oldPrice,
      currency: input.currency,
      category: input.category,
      sizes: input.sizes,
      colors: input.colors,
      delivery_info: input.deliveryInfo,
      seller_contact: input.sellerContact,
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/products");
  revalidatePath(`/dashboard/products/${input.id}/edit`);
}

export async function reorderProductImages(productId: string, orderedImageIds: string[]) {
  const supabase = await createClient();
  await Promise.all(
    orderedImageIds.map((id, index) => supabase.from("product_images").update({ sort_order: index }).eq("id", id))
  );
  revalidatePath(`/dashboard/products/${productId}/edit`);
}

export async function deleteProductImage(productId: string, imageId: string) {
  const supabase = await createClient();
  await supabase.from("product_images").delete().eq("id", imageId);
  revalidatePath(`/dashboard/products/${productId}/edit`);
}

export interface CreateProductInput {
  shopId: string;
  name: string;
  price: number | null;
  currency: string;
  description: string | null;
}

export async function createManualProduct(input: CreateProductInput) {
  const supabase = await createClient();
  const base = toSlug(input.name);
  let candidate = base;
  let attempt = 1;
  for (;;) {
    const { data } = await supabase.from("products").select("id").eq("shop_id", input.shopId).eq("slug", candidate).maybeSingle();
    if (!data) break;
    attempt += 1;
    candidate = `${base}-${attempt}`;
  }

  const { data, error } = await supabase
    .from("products")
    .insert({
      shop_id: input.shopId,
      name: input.name,
      slug: candidate,
      price: input.price,
      currency: input.currency,
      description: input.description,
      status: "draft",
      source: "manual",
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/products");
  return data.id as string;
}
