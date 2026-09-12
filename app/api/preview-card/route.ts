import { NextRequest } from "next/server";
import { renderProductCard } from "@/lib/preview/render-card";
import type { TelegramPostStyle } from "@/types";

export const runtime = "nodejs";

/**
 * Renders the "System A" marketing card (see lib/preview/render-card.tsx)
 * on the fly from query params — no database row required, so both the bot
 * post-composer and the /create/telegram web form can preview (and Telegram
 * itself can fetch, when used as a sendPhoto URL) before anything is saved.
 *
 * Query params: name (required), price, oldPrice, currency, brand, image, style.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;

  const name = params.get("name") || "Product";
  const price = params.get("price") ? Number(params.get("price")) : null;
  const oldPrice = params.get("oldPrice") ? Number(params.get("oldPrice")) : null;
  const currency = params.get("currency") || "UZS";
  const brand = params.get("brand") || null;
  const image = params.get("image") || null;
  const style = (params.get("style") as TelegramPostStyle) || "premium";
  const category = params.get("category") || null;
  const colorLabel = params.get("color") || null;

  return renderProductCard({
    productName: name,
    brandName: brand,
    price,
    oldPrice,
    currency,
    imageUrl: image,
    style,
    category,
    colorLabel,
  });
}
