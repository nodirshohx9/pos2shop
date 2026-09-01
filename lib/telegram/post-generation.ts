import type { SupabaseClient } from "@supabase/supabase-js";
import { generateTelegramCaption } from "@/lib/ai/telegram-caption-generator";
import { getImageForTelegramPost } from "@/lib/ai/image-provider";
import { researchProduct } from "@/lib/ai/product-research";
import { sendMessage, sendPhoto } from "./api";
import type { Product, TelegramPost, TelegramPostStyle } from "@/types";
import type { Lang } from "./i18n";

// Telegram's hard limit for a photo caption. Above this, sendPhoto is
// rejected outright — we never silently fail, we split into photo (short
// caption) + a follow-up text message with the rest.
const TELEGRAM_PHOTO_CAPTION_LIMIT = 1024;

/**
 * Generates a Telegram post (caption + preview image) for a product and
 * upserts the telegram_posts row. Used by both the bot's post-composer
 * conversation and the /create/telegram web form, so "regenerate" /
 * "change style" behave identically everywhere.
 *
 * Product research (lib/ai/product-research.ts) only runs once per product
 * and is cached on products.researched_facts — regenerating a caption or
 * switching styles reuses it instead of paying for another Gemini call
 * every time.
 */
export interface GenerateOptions {
  /** Regenerate the caption text. Default true. */
  text?: boolean;
  /** Regenerate the preview image. Default true. */
  image?: boolean;
}

export async function generateTelegramPost(
  db: SupabaseClient,
  product: Product,
  style: TelegramPostStyle,
  language: Lang,
  appUrl: string,
  existingPostId?: string,
  options?: GenerateOptions
): Promise<TelegramPost> {
  const wantText = options?.text ?? true;
  const wantImage = options?.image ?? true;
  console.log(`[post] generating for product ${product.id} (style=${style}, existing=${Boolean(existingPostId)}, text=${wantText}, image=${wantImage})`);

  let existingPost: TelegramPost | null = null;
  if (existingPostId) {
    await db.from("telegram_posts").update({ status: "generating" }).eq("id", existingPostId);
    if (!wantText || !wantImage) {
      const { data } = await db.from("telegram_posts").select("*").eq("id", existingPostId).single();
      existingPost = data as TelegramPost;
    }
  }

  let researchedFacts = product.researched_facts ?? [];
  if (researchedFacts.length === 0 && !existingPostId) {
    // First-ever generation for this product — research once, cache the
    // result on the product row so later regenerate/style-change calls
    // (which land here with existingPostId set) skip straight past this.
    const research = await researchProduct({
      productName: product.name,
      color: product.colors[0] ?? null,
      category: product.category,
      language,
      sellerDescription: product.description,
      sellerDelivery: product.delivery_info,
    });
    researchedFacts = research.facts;
    if (researchedFacts.length > 0) {
      await db.from("products").update({ researched_facts: researchedFacts }).eq("id", product.id);
    }
  }

  console.log("[post] product data complete");

  const image = product.product_images?.[0]?.image_url ?? null;

  const [captionResult, imageUrl] = await Promise.all([
    wantText
      ? generateTelegramCaption({
          productName: product.name,
          price: product.price,
          oldPrice: product.old_price,
          currency: product.currency,
          description: product.description,
          sizes: product.sizes,
          colors: product.colors,
          delivery: product.delivery_info,
          sellerContact: product.seller_contact,
          category: product.category,
          brandName: product.brand_name,
          researchedFacts,
          selectedStyle: style,
          language,
        })
      : Promise.resolve({
          headline: existingPost?.headline ?? "",
          caption: existingPost?.caption ?? "",
          hashtags: existingPost?.hashtags ?? [],
          style,
          provider: "cached",
        }),
    wantImage
      ? getImageForTelegramPost(
          {
            productImageUrl: image,
            productName: product.name,
            brandName: product.brand_name,
            price: product.price,
            oldPrice: product.old_price,
            currency: product.currency,
            style,
          },
          appUrl
        ).then((r) => r.url)
      : Promise.resolve(existingPost?.preview_image_url ?? null),
  ]);
  console.log(`[preview] generated (text=${wantText}, image=${wantImage}, caption provider=${captionResult.provider})`);

  await db.from("generation_jobs").insert({
    product_id: product.id,
    job_type: "telegram_caption",
    status: "ready",
    provider: captionResult.provider,
    input: { style, language, researchedFacts },
    output: captionResult,
    completed_at: new Date().toISOString(),
  });

  const patch = {
    product_id: product.id,
    shop_id: product.shop_id,
    style,
    language,
    headline: captionResult.headline,
    caption: captionResult.caption,
    hashtags: captionResult.hashtags,
    preview_image_url: imageUrl,
    status: "ready" as const,
  };

  if (existingPostId) {
    const { data, error } = await db.from("telegram_posts").update(patch).eq("id", existingPostId).select("*").single();
    if (error || !data) throw new Error(error?.message ?? "Failed to update Telegram post.");
    return data as TelegramPost;
  }

  const { data, error } = await db.from("telegram_posts").insert(patch).select("*").single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create Telegram post.");
  return data as TelegramPost;
}

export interface PublishResult {
  ok: boolean;
  telegramMessageId?: number;
  error?: string;
}

function classifyTelegramError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("not enough rights") || m.includes("chat_admin_required") || m.includes("not an administrator")) {
    return "BOT_NOT_ADMIN";
  }
  if (m.includes("have no rights to send") || m.includes("post_messages")) return "NO_POST_PERMISSION";
  if (m.includes("chat not found") || m.includes("channel_invalid")) return "CHANNEL_NOT_FOUND";
  return "UNKNOWN";
}

/**
 * Publishes a ready telegram_posts row (image + caption) to a connected
 * channel. Never fails silently: every outcome updates the post's status
 * and, on failure, records a classified error for a clear seller-facing
 * message (see lib/telegram/post-composer.ts).
 */
export async function publishTelegramPost(db: SupabaseClient, postId: string, channelDbId: string): Promise<PublishResult> {
  console.log(`[publish] channel selected (post=${postId}, channel=${channelDbId})`);

  const [{ data: post }, { data: channel }] = await Promise.all([
    db.from("telegram_posts").select("*").eq("id", postId).single(),
    db.from("telegram_channels").select("id, telegram_channel_id, status").eq("id", channelDbId).single(),
  ]);

  if (!post) return { ok: false, error: "CHANNEL_NOT_FOUND" };
  if (!channel || channel.status !== "active") return { ok: false, error: "CHANNEL_NOT_FOUND" };
  if (!post.preview_image_url) return { ok: false, error: "No preview image to publish." };

  try {
    let messageId: number;

    if (post.caption.length <= TELEGRAM_PHOTO_CAPTION_LIMIT) {
      const sent = await sendPhoto(channel.telegram_channel_id, post.preview_image_url, { caption: post.caption });
      messageId = (sent as { message_id: number }).message_id;
    } else {
      // Caption too long for a photo caption — send the image first, then
      // the full caption as a follow-up message, instead of truncating or
      // silently failing.
      await sendPhoto(channel.telegram_channel_id, post.preview_image_url);
      const sentText = await sendMessage(channel.telegram_channel_id, post.caption);
      messageId = (sentText as { message_id: number }).message_id;
    }

    await db
      .from("telegram_posts")
      .update({
        channel_id: channel.id,
        telegram_message_id: messageId,
        status: "published",
        published_at: new Date().toISOString(),
      })
      .eq("id", postId);

    console.log(`[publish] success (message_id=${messageId})`);
    return { ok: true, telegramMessageId: messageId };
  } catch (err) {
    const message = (err as Error).message;
    const code = classifyTelegramError(message);
    console.error(`[publish] failed: ${code}`, message);
    await db.from("telegram_posts").update({ status: "failed", error: code }).eq("id", postId);
    return { ok: false, error: code };
  }
}
