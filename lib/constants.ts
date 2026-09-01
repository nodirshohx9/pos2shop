import type { ShopTheme, TelegramPostStyle } from "@/types";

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
  { id: "beauty", label: "Beauty", description: "Soft, warm palette — cosmetics & personal care." },
];

export const TELEGRAM_POST_STYLES: { id: TelegramPostStyle; label: string; emoji: string; description: string }[] = [
  { id: "premium", label: "Premium", emoji: "✨", description: "Polished, confident, a little aspirational." },
  { id: "minimal", label: "Minimal", emoji: "🖤", description: "Short, clean, no fluff." },
  { id: "fashion", label: "Fashion", emoji: "👗", description: "Editorial tone — clothing & accessories." },
  { id: "electronics", label: "Electronics", emoji: "⚡", description: "Specs-forward, tech-savvy tone." },
  { id: "urgent_sale", label: "Urgent Sale", emoji: "🔥", description: "Limited-time, act-now energy." },
  { id: "luxury", label: "Luxury", emoji: "💎", description: "Understated, premium, exclusive." },
];

export const DASHBOARD_BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export function publicShopUrl(slug: string): string {
  return `${DASHBOARD_BASE_URL}/shop/${slug}`;
}

export function publicProductUrl(shopSlug: string, productSlug: string): string {
  return `${DASHBOARD_BASE_URL}/shop/${shopSlug}/${productSlug}`;
}
