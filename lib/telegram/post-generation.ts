import type { SupabaseClient } from "@supabase/supabase-js";
import { generateTelegramCaption } from "@/lib/ai/telegram-caption-generator";
import { getImageForTelegramPost } from "@/lib/ai/image-provider";
import { sendPhoto } from "./api";
import type { Product, TelegramPost, TelegramPostStyle } from "@/types";
import type { Lang } from "./i18n";

/**
 * Generates a Telegram post (caption + preview image) for a product and
 * upserts the telegram_posts row (status='ready'). Used by both the bot's
 * post-composer conversation and the /create/telegram web form, so
 * "regenerate" / "change style" behave identically everywhere.
 */
export async function generateTelegramPost(
  db: SupabaseClient,
  product: Product,
  style: TelegramPostStyle,
  language: Lang,
  appUrl: string,
  existingPostId?: string
): Promise<TelegramPost> {
  const image = product.product_images?.[0]?.image_url ?? null;

  const [captionResult, imageResult] = await Promise.all([
    generateTelegramCaption({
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
      selectedStyle: style,
      language,
    }),
    getImageForTelegramPost(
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
    ),
  ]);

  await db.from("generation_jobs").insert({
    product_id: product.id,
    job_type: "telegram_caption",
    status: "ready",
    provider: captionResult.provider,
    input: { style, language },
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
    preview_image_url: imageResult.url,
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

/** Publishes a ready telegram_posts row (image + caption) to a connected channel. */
export async function publishTelegramPost(db: SupabaseClient, postId: string, channelDbId: string): Promise<PublishResult> {
  const [{ data: post }, { data: channel }] = await Promise.all([
    db.from("telegram_posts").select("*").eq("id", postId).single(),
    db.from("telegram_channels").select("id, telegram_channel_id, status").eq("id", channelDbId).single(),
  ]);

  if (!post) return { ok: false, error: "Post not found." };
  if (!channel || channel.status !== "active") return { ok: false, error: "Channel not connected." };
  if (!post.preview_image_url) return { ok: false, error: "No preview image to publish." };

  try {
    const sent = await sendPhoto(channel.telegram_channel_id, post.preview_image_url, { caption: post.caption });
    const messageId = (sent as { message_id: number }).message_id;

    await db
      .from("telegram_posts")
      .update({
        channel_id: channel.id,
        telegram_message_id: messageId,
        status: "published",
        published_at: new Date().toISOString(),
      })
      .eq("id", postId);

    return { ok: true, telegramMessageId: messageId };
  } catch (err) {
    const message = (err as Error).message;
    await db.from("telegram_posts").update({ status: "failed", error: message }).eq("id", postId);
    return { ok: false, error: message };
  }
}
