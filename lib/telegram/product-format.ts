import { inlineKeyboard } from "./api";
import { publicProductUrl } from "@/lib/constants";
import type { Product } from "@/types";

/** Consistent "✅ Product added" style card used across the bot. */
export function productAddedMessage(product: Product | null, shopSlug: string | undefined) {
  if (!product) {
    return { text: "Mahsulot topilmadi.", keyboard: undefined };
  }

  const priceLine = product.price ? `${product.price.toLocaleString()} ${product.currency}` : "narx ko'rsatilmagan";
  const text = `*${product.name}*\n${priceLine}`;

  const buttons = [];
  if (shopSlug) buttons.push({ text: "🌐 Ko'rish", url: publicProductUrl(shopSlug, product.slug) });
  buttons.push({ text: "✏️ Tahrirlash", callback_data: `product:editmenu:${product.id}` });
  buttons.push({
    text: product.status === "published" ? "🙈 Yashirish" : "👁 Ko'rsatish",
    callback_data: `product:${product.status === "published" ? "hide" : "show"}:${product.id}`,
  });

  return { text, keyboard: inlineKeyboard([buttons]) };
}

export function missingFieldQuestion(field: "price" | "name"): string {
  if (field === "price") return "⚠️ Bitta narsa yetishmayapti.\n\nNarxi qancha? (faqat raqam, masalan: 750000)";
  return "⚠️ Bitta narsa yetishmayapti.\n\nMahsulot nomi qanday?";
}
