import { inlineKeyboard } from "./api";
import { publicProductUrl } from "@/lib/constants";
import { t, type Lang } from "./i18n";
import type { Product } from "@/types";

/** Consistent "✅ Product added" style card used across the bot. */
export function productAddedMessage(product: Product | null, shopSlug: string | undefined, lang: Lang) {
  if (!product) {
    return { text: t(lang, "productCard.notFound"), keyboard: undefined };
  }

  const priceLine = product.price ? `${product.price.toLocaleString()} ${product.currency}` : t(lang, "productCard.noPrice");
  const text = `*${product.name}*\n${priceLine}`;

  const buttons = [];
  if (shopSlug) buttons.push({ text: t(lang, "productCard.viewBtn"), url: publicProductUrl(shopSlug, product.slug) });
  buttons.push({ text: t(lang, "productCard.editBtn"), callback_data: `product:editmenu:${product.id}` });
  buttons.push({
    text: product.status === "published" ? t(lang, "productCard.hideBtn") : t(lang, "productCard.showBtn"),
    callback_data: `product:${product.status === "published" ? "hide" : "show"}:${product.id}`,
  });

  return { text, keyboard: inlineKeyboard([buttons]) };
}

export function missingFieldQuestion(field: "price" | "name", lang: Lang): string {
  return field === "price" ? t(lang, "productCard.missingPrice") : t(lang, "productCard.missingName");
}
