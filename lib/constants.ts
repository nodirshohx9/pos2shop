import type { ShopTheme } from "@/types";

export const CATEGORIES = [
  "Kiyim-kechak",
  "Poyabzal",
  "Aksessuarlar",
  "Elektronika",
  "Kosmetika",
  "Uy-ro'zg'or",
  "Boshqa",
] as const;

export const THEMES: { id: ShopTheme; label: string; description: string }[] = [
  { id: "minimal", label: "Minimal", description: "Clean, white, lots of space. Works for anything." },
  { id: "fashion", label: "Fashion", description: "Editorial look with bold type — clothing & accessories." },
  { id: "premium", label: "Premium", description: "Dark, elegant, boutique feel — for higher-end goods." },
  { id: "electronics", label: "Electronics", description: "Specs-forward, compact grid — gadgets & devices." },
  { id: "universal", label: "Universal", description: "A safe, friendly default for any kind of shop." },
];

export const DASHBOARD_BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export function publicShopUrl(slug: string): string {
  return `${DASHBOARD_BASE_URL}/shop/${slug}`;
}

export function publicProductUrl(shopSlug: string, productSlug: string): string {
  return `${DASHBOARD_BASE_URL}/shop/${shopSlug}/${productSlug}`;
}
