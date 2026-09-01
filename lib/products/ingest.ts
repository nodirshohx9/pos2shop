import type { SupabaseClient } from "@supabase/supabase-js";
import { extractProduct, getAiProvider } from "@/lib/ai";
import type { ParseResult } from "@/lib/ai/types";
import { toSlug } from "@/lib/slug";
import { getPlanLimits } from "@/lib/plans";
import { timed } from "@/lib/telegram/perf";
import type { Plan } from "@/types";

export interface IngestInput {
  shopId: string;
  shopPlan: Plan;
  telegramChannelId: number | null;
  telegramMessageId: number | null;
  messageType: "new" | "edited" | "forwarded" | "manual";
  caption: string;
  imageUrls: string[];
  /** Used only when the caption doesn't already contain an @handle. */
  fallbackSellerContact?: string | null;
}

export interface IngestResult {
  ok: boolean;
  productId?: string;
  isUpdate?: boolean;
  warnings: string[];
  reason?: string;
}

/**
 * The single pipeline that turns a Telegram post (new, edited, or forwarded)
 * into a product row. Used by both the real Telegram webhook and the dev
 * mock-importer, so both paths are exercised identically.
 */
export async function ingestTelegramPost(
  db: SupabaseClient,
  input: IngestInput
): Promise<IngestResult> {
  // Fast path: try the deterministic local parser first (regex-based, zero
  // network calls, sub-millisecond). If it confidently got both critical
  // fields (name + price), use it directly and skip the AI call entirely —
  // "750 000 so'm" should never need a network round trip just to read a
  // price. Only fall through to the configured provider (which is itself
  // instant for the mock provider, or a real network call for Anthropic)
  // when local extraction couldn't get everything.
  const localFast = extractProduct(input.caption);
  let result: ParseResult;
  if (localFast.name && localFast.price !== null) {
    result = { data: localFast, provider: "local-fast-path", confidence: "high", warnings: [] };
  } else {
    const provider = getAiProvider();
    result = await timed(`ai:${provider.name}`, provider.parseProduct(input.caption));
  }
  const warnings = [...result.warnings];

  await db.from("ai_parsing_logs").insert({
    shop_id: input.shopId,
    provider: result.provider,
    input_text: input.caption,
    output_json: result.data,
    success: true,
  });

  if (!result.data.name && input.imageUrls.length === 0) {
    return { ok: false, warnings, reason: "Couldn't find a product name, price, or image in this post." };
  }

  // Editing an existing product (edited_channel_post): find by
  // (channel_id, message_id) and update in place.
  if (input.messageType === "edited" && input.telegramChannelId && input.telegramMessageId) {
    const { data: existing } = await db
      .from("products")
      .select("id")
      .eq("shop_id", input.shopId)
      .eq("telegram_channel_id", input.telegramChannelId)
      .eq("telegram_message_id", input.telegramMessageId)
      .maybeSingle();

    if (existing) {
      await db
        .from("products")
        .update({
          name: result.data.name || undefined,
          description: result.data.description,
          price: result.data.price,
          old_price: result.data.oldPrice,
          currency: result.data.currency || "UZS",
          sizes: result.data.sizes,
          colors: result.data.colors,
          delivery_info: result.data.deliveryInfo,
          seller_contact: result.data.sellerContact || input.fallbackSellerContact || null,
          raw_caption: input.caption,
        })
        .eq("id", existing.id);

      if (input.imageUrls.length > 0) {
        await db.from("product_images").delete().eq("product_id", existing.id);
        await insertImages(db, existing.id, input.imageUrls);
      }

      return { ok: true, productId: existing.id, isUpdate: true, warnings };
    }
    // No existing product for this edited post — fall through and create one.
  }

  // Enforce the plan's product limit before creating a new product.
  if (input.messageType !== "edited") {
    const { count } = await db
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("shop_id", input.shopId);
    const limits = getPlanLimits(input.shopPlan);
    if ((count ?? 0) >= limits.maxProducts) {
      return {
        ok: false,
        warnings,
        reason: `Product limit reached for the ${limits.label} plan (${limits.maxProducts}). Upgrade to add more products.`,
      };
    }
  }

  const name = result.data.name || "Untitled product";
  const slug = await uniqueProductSlug(db, input.shopId, name);

  const { data: created, error } = await db
    .from("products")
    .insert({
      shop_id: input.shopId,
      telegram_message_id: input.telegramMessageId,
      telegram_channel_id: input.telegramChannelId,
      name,
      slug,
      description: result.data.description,
      price: result.data.price,
      old_price: result.data.oldPrice,
      currency: result.data.currency || "UZS",
      category: result.data.category,
      sizes: result.data.sizes,
      colors: result.data.colors,
      delivery_info: result.data.deliveryInfo,
      seller_contact: result.data.sellerContact || input.fallbackSellerContact || null,
      status: "published",
      stock_status: "in_stock",
      source: input.messageType === "forwarded" ? "forwarded" : input.messageType === "manual" ? "manual" : "telegram",
      raw_caption: input.caption,
    })
    .select("id")
    .single();

  if (error || !created) {
    return { ok: false, warnings, reason: error?.message ?? "Failed to save product." };
  }

  if (input.imageUrls.length > 0) {
    await insertImages(db, created.id, input.imageUrls);
  }

  return { ok: true, productId: created.id, isUpdate: false, warnings };
}

async function insertImages(db: SupabaseClient, productId: string, urls: string[]) {
  const rows = urls.map((url, i) => ({ product_id: productId, image_url: url, sort_order: i }));
  await db.from("product_images").insert(rows);
}

async function uniqueProductSlug(db: SupabaseClient, shopId: string, name: string): Promise<string> {
  const base = toSlug(name);
  let candidate = base;
  let attempt = 1;
  for (;;) {
    const { data } = await db
      .from("products")
      .select("id")
      .eq("shop_id", shopId)
      .eq("slug", candidate)
      .maybeSingle();
    if (!data) return candidate;
    attempt += 1;
    candidate = `${base}-${attempt}`;
  }
}
