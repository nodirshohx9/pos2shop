import type { ProductCategory } from "@/lib/ai/product-normalize";

/**
 * Category-aware visual accents for the preview card (lib/preview/render-card.tsx)
 * — the second axis alongside the seller's chosen style (premium/minimal/
 * fashion/electronics/urgent_sale/luxury, see card-styles.ts). A style picks
 * the color palette/mood; a category picks the small icon/eyebrow label that
 * makes a tech poster read as tech and a shoe poster read as footwear, even
 * under the same style.
 */
export const CATEGORY_ICON: Record<ProductCategory, string> = {
  smartphone: "📱",
  footwear: "👟",
  clothing: "👗",
  electronics: "🎧",
  accessory: "👜",
  beauty: "💄",
  home: "🏠",
  other: "🛍️",
};

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  smartphone: "TECH",
  footwear: "FOOTWEAR",
  clothing: "FASHION",
  electronics: "ELECTRONICS",
  accessory: "ACCESSORY",
  beauty: "BEAUTY",
  home: "HOME",
  other: "PRODUCT",
};

export function categoryIcon(category: string | null | undefined): string {
  return CATEGORY_ICON[(category as ProductCategory) ?? "other"] ?? CATEGORY_ICON.other;
}

export function categoryLabel(category: string | null | undefined): string | null {
  if (!category) return null;
  return CATEGORY_LABEL[category as ProductCategory] ?? null;
}
