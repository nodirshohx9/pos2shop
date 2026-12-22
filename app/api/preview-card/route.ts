import { NextRequest } from "next/server";
import { renderProductCard } from "@/lib/preview/render-card";
import { isSampleImage } from "@/lib/ai/sample-image";
import { fetchImage } from "@/lib/ai/remote-image";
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
  let image = params.get("image") || null;
  const imageIsSample = isSampleImage(image);
  if (image && imageIsSample) {
    // A third-party host can vanish or refuse the renderer's own fetch — load it
    // here so a dead link becomes the no-photo card instead of a broken one.
    const fetched = await fetchImage(image, 6_000);
    image = fetched ? `data:${fetched.mimeType};base64,${fetched.data.toString("base64")}` : null;
  }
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
    imageIsSample,
    style,
    category,
    colorLabel,
  });
}
