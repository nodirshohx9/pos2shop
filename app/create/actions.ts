"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyShop } from "@/lib/dashboard-data";
import { upsertManualProduct } from "@/lib/products/manual";
import { generateAndSaveWebsiteCopy } from "@/lib/ai/website-generator";
import { generateTelegramPost } from "@/lib/telegram/post-generation";
import { toSlug } from "@/lib/slug";
import type { Shop, TelegramPostStyle } from "@/types";

export interface CreateProductState {
  error: string | null;
}

async function requireShop(brandNameHint: string): Promise<Shop> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please log in first.");

  let shop = await getMyShop();
  if (!shop) {
    // Frictionless first-run: auto-create a minimal shop so the seller
    // never has to do a separate "create a shop" step before generating
    // their first product website/post.
    const name = brandNameHint || "My Shop";
    let slug = toSlug(name);
    const { data: existing } = await supabase.from("shops").select("id").eq("slug", slug).maybeSingle();
    if (existing) slug = `${slug}-${Date.now().toString(36)}`;

    const { data: created, error } = await supabase
      .from("shops")
      .insert({ user_id: user.id, name, slug, theme: "universal" })
      .select("*")
      .single();
    if (error || !created) throw new Error(error?.message ?? "Could not create a shop.");
    shop = created as Shop;
  }
  return shop;
}

function parseFormFields(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  const priceRaw = String(formData.get("price") || "").replace(/[^\d]/g, "");
  const oldPriceRaw = String(formData.get("oldPrice") || "").replace(/[^\d]/g, "");
  const images = String(formData.get("images") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const sizes = String(formData.get("sizes") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const colors = String(formData.get("colors") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    name,
    price: priceRaw ? Number(priceRaw) : null,
    oldPrice: oldPriceRaw ? Number(oldPriceRaw) : null,
    currency: String(formData.get("currency") || "UZS"),
    description: String(formData.get("description") || "").trim() || null,
    category: String(formData.get("category") || "").trim() || null,
    sizes,
    colors,
    deliveryInfo: String(formData.get("deliveryInfo") || "").trim() || null,
    paymentInfo: String(formData.get("paymentInfo") || "").trim() || null,
    brandName: String(formData.get("brandName") || "").trim() || null,
    telegramUsername: String(formData.get("telegramUsername") || "").trim() || null,
    phone: String(formData.get("phone") || "").trim() || null,
    ctaText: String(formData.get("ctaText") || "").trim() || null,
    images,
  };
}

export async function createProduct(_prev: CreateProductState, formData: FormData): Promise<CreateProductState> {
  let redirectTo: string | null = null;

  try {
    const fields = parseFormFields(formData);
    if (fields.name.length < 2) return { error: "Product name is required (min 2 characters)." };
    if (fields.price === null) return { error: "Price is required." };
    if (fields.images.length === 0) return { error: "At least one product image is required." };

    const outputs = String(formData.get("outputs") || "website"); // "website" | "telegram" | "both"

    const shop = await requireShop(fields.brandName || fields.name);
    const supabase = await createClient();

    const sellerContact = fields.telegramUsername
      ? fields.telegramUsername.startsWith("@")
        ? fields.telegramUsername
        : `@${fields.telegramUsername}`
      : fields.phone || null;

    const product = await upsertManualProduct(supabase, {
      shopId: shop.id,
      name: fields.name,
      price: fields.price,
      oldPrice: fields.oldPrice,
      currency: fields.currency,
      description: fields.description,
      category: fields.category,
      sizes: fields.sizes,
      colors: fields.colors,
      deliveryInfo: fields.deliveryInfo,
      paymentInfo: fields.paymentInfo,
      brandName: fields.brandName,
      sellerContact,
      ctaText: fields.ctaText,
      imageUrls: fields.images,
      publish: false,
    });

    if (outputs === "website" || outputs === "both") {
      await generateAndSaveWebsiteCopy(supabase, product, shop.theme);
      await supabase.from("products").update({ status: "published" }).eq("id", product.id);
    }

    if (outputs === "telegram" || outputs === "both") {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const fullProduct = { ...product, product_images: fields.images.map((url, i) => ({ id: "", product_id: product.id, image_url: url, sort_order: i, telegram_file_id: null })) };
      await generateTelegramPost(supabase, fullProduct, "premium" as TelegramPostStyle, "uz", appUrl);
    }

    redirectTo = outputs === "telegram" ? `/dashboard/products/${product.id}/telegram` : `/dashboard/products/${product.id}/edit`;
  } catch (err) {
    return { error: (err as Error).message };
  }

  redirect(redirectTo);
}
