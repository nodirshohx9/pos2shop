import type { TelegramPostStyle } from "@/types";

export interface PreviewCardParams {
  name: string;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  brand: string | null;
  image: string | null;
  style: TelegramPostStyle;
  category?: string | null;
  colorLabel?: string | null;
}

/**
 * Builds the /api/preview-card URL for a given product+style. Deterministic
 * from its inputs, so it doubles as a stable `preview_image_url` to persist
 * on a telegram_posts row — no separate image upload/storage needed for the
 * template-renderer path.
 */
export function buildPreviewCardUrl(baseUrl: string, params: PreviewCardParams): string {
  const url = new URL("/api/preview-card", baseUrl);
  url.searchParams.set("name", params.name);
  if (params.price !== null) url.searchParams.set("price", String(params.price));
  if (params.oldPrice !== null) url.searchParams.set("oldPrice", String(params.oldPrice));
  url.searchParams.set("currency", params.currency);
  if (params.brand) url.searchParams.set("brand", params.brand);
  if (params.image) url.searchParams.set("image", params.image);
  url.searchParams.set("style", params.style);
  if (params.category) url.searchParams.set("category", params.category);
  if (params.colorLabel) url.searchParams.set("color", params.colorLabel);
  return url.toString();
}
