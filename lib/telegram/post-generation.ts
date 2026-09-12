import type { SupabaseClient } from "@supabase/supabase-js";
import { generateTelegramCaption } from "@/lib/ai/telegram-caption-generator";
import { getImageForTelegramPost } from "@/lib/ai/image-provider";
import { researchProduct } from "@/lib/ai/product-research";
import { sendMessage, sendPhoto } from "./api";
import { startGenerationTimer, type GenerationTimer } from "./generation-timer";
import type { Product, TelegramPost, TelegramPostStyle } from "@/types";
import type { Lang } from "./i18n";

// Telegram's hard limit for a photo caption. Above this, sendPhoto is
// rejected outright — we never silently fail, we split into photo (short
// caption) + a follow-up text message with the rest.
const TELEGRAM_PHOTO_CAPTION_LIMIT = 1024;

// A "generating" row older than this is considered abandoned — the process
// that was working on it crashed, timed out some other way, or the dev
// server restarted mid-generation. Never leave the seller reading "already
// generating" forever; see findStaleGeneration()/recoverStaleGeneration().
export const STALE_GENERATION_MS = 2 * 60 * 1000;

/** Set on telegram_posts.error when /cancel interrupts an in-flight generation. */
export const CANCELLED_BY_USER = "CANCELLED_BY_USER";

/** Thrown by generateTelegramPost() when the seller cancelled while it was running — callers must not send a preview. */
export class GenerationCancelledError extends Error {
  constructor() {
    super("Generation was cancelled by the user.");
    this.name = "GenerationCancelledError";
  }
}

/** Thrown when generation could not produce a usable post at all (last resort — every AI/image step already has its own fallback). Carries the post id so the caller can offer Retry/Edit/Cancel on that exact row. */
export class GenerationFailedError extends Error {
  constructor(message: string, public readonly postId: string) {
    super(message);
    this.name = "GenerationFailedError";
  }
}

export interface GenerateOptions {
  /** Regenerate the caption text. Default true. */
  text?: boolean;
  /** Regenerate the preview image. Default true. */
  image?: boolean;
}

/**
 * Generates a Telegram post (caption + preview image) for a product and
 * upserts the telegram_posts row. Used by both the bot's post-composer
 * conversation and the /create/telegram web form, so "regenerate" /
 * "change style" behave identically everywhere.
 *
 * Reliability guarantees (this function must ALWAYS terminate — it used to
 * be able to hang indefinitely if Gemini's fetch stalled):
 *  - A telegram_posts row is created/updated to status="generating" with
 *    generation_started_at BEFORE any slow work starts, for both a
 *    brand-new post and a regenerate — so a stuck/crashed attempt is always
 *    a real, detectable row (see findStaleGeneration()).
 *  - Research (lib/ai/product-research.ts) and every AI/image provider call
 *    already have their own hard timeouts and fall back to
 *    deterministic/local alternatives internally — this function's own
 *    try/catch/finally is a LAST-RESORT safety net, only reached if
 *    something genuinely unexpected throws (e.g. a DB write failure).
 *  - On that last-resort failure, the row is marked status="failed" and a
 *    GenerationFailedError(postId) is thrown — never left in "generating".
 *  - If /cancel marked this same row CANCELLED_BY_USER while we were
 *    working, we don't clobber that back to "ready" — we throw
 *    GenerationCancelledError so the caller sends nothing further.
 *
 * Product research only runs once per product and is cached on
 * products.researched_facts — regenerating a caption or switching styles
 * reuses it instead of paying for another Gemini call every time.
 */
export async function generateTelegramPost(
  db: SupabaseClient,
  product: Product,
  style: TelegramPostStyle,
  language: Lang,
  appUrl: string,
  existingPostId?: string,
  options?: GenerateOptions,
  timer: GenerationTimer = startGenerationTimer(),
  onProgress?: (percent: number) => void | Promise<void>
): Promise<TelegramPost> {
  const wantText = options?.text ?? true;
  const wantImage = options?.image ?? true;
  timer.mark("started");
  console.log(
    `[generation#${timer.id}] generating for product ${product.id} (style=${style}, existing=${Boolean(existingPostId)}, text=${wantText}, image=${wantImage})`
  );

  let lastProgress = -1;
  const progress = async (percent: number) => {
    if (percent <= lastProgress) return;
    lastProgress = percent;
    timer.mark(`progress ${percent}%`);
    await onProgress?.(percent);
  };
  await progress(5);

  const nowIso = new Date().toISOString();
  let postId = existingPostId ?? null;
  let existingPost: TelegramPost | null = null;

  if (postId) {
    await db.from("telegram_posts").update({ status: "generating", generation_started_at: nowIso, error: null }).eq("id", postId);
    if (!wantText || !wantImage) {
      const { data } = await db.from("telegram_posts").select("*").eq("id", postId).single();
      existingPost = data as TelegramPost;
    }
  } else {
    // First-ever generation for this product — create the row immediately,
    // before any AI/image work, so there's always a persisted "generating"
    // marker to recover from if this process dies mid-flight.
    const { data, error } = await db
      .from("telegram_posts")
      .insert({
        product_id: product.id,
        shop_id: product.shop_id,
        style,
        language,
        caption: null,
        status: "generating",
        generation_started_at: nowIso,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Failed to start generation.");
    postId = (data as TelegramPost).id;
  }

  try {
    timer.mark("product loaded");
    await progress(15);

    const image = product.product_images?.[0]?.image_url ?? null;

    // Image generation depends on neither research nor the caption — kick
    // it off immediately so it runs fully in parallel with both, instead of
    // waiting behind research like it used to. For the always-available
    // template renderer this is free; it matters once a real image AI
    // provider is configured.
    timer.mark(wantImage ? "preview renderer started" : "preview renderer skipped (cached)");
    console.log(`[preview] source image decided: ${image ? "uploaded/found photo" : "none (template glyph)"}`);
    console.log(`[preview] template selected: style=${style} category=${product.category ?? "unknown"}`);
    const imagePromise = (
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
              category: product.category,
              colorLabel: product.colors?.[0] ?? null,
            },
            appUrl
          ).then((r) => r.url)
        : Promise.resolve(existingPost?.preview_image_url ?? null)
    ).then((url) => {
      timer.mark("preview renderer completed");
      console.log("[preview] generation completed");
      return url;
    });

    let researchedFacts = product.researched_facts ?? [];
    if (researchedFacts.length === 0 && !existingPostId) {
      // Research is entirely optional — researchProduct() has its own
      // (short) budget and never throws upward; a timeout/failure just
      // means we continue with the seller's own information.
      await progress(25);
      timer.mark("research started");
      const research = await researchProduct({
        productName: product.name,
        color: product.colors[0] ?? null,
        category: product.category,
        language,
        sellerDescription: product.description,
        sellerDelivery: product.delivery_info,
      });
      timer.mark("research completed");
      researchedFacts = research.facts;
      if (researchedFacts.length > 0) {
        await db.from("products").update({ researched_facts: researchedFacts }).eq("id", product.id);
      }
    }
    await progress(50);

    timer.mark(wantText ? "gemini caption started" : "gemini caption skipped (cached)");
    const captionPromise = (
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
          })
    ).then((result) => {
      timer.mark("gemini caption completed");
      console.log(`[caption] generation completed (provider=${result.provider})`);
      return result;
    });

    const [captionResult, imageUrl] = await Promise.all([captionPromise, imagePromise]);
    await progress(90);

    await db.from("generation_jobs").insert({
      product_id: product.id,
      job_type: "telegram_caption",
      status: "ready",
      provider: captionResult.provider,
      input: { style, language, researchedFacts },
      output: captionResult,
      completed_at: new Date().toISOString(),
    });

    // Cancellation guard: /cancel may have marked this exact row
    // CANCELLED_BY_USER while we were awaiting the AI/image calls above —
    // if so, don't overwrite that back to "ready", and tell the caller not
    // to send a preview for a flow the seller already walked away from.
    const { data: liveRow } = await db.from("telegram_posts").select("status, error").eq("id", postId).maybeSingle();
    if (liveRow?.status === "failed" && liveRow?.error === CANCELLED_BY_USER) {
      throw new GenerationCancelledError();
    }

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
      error: null,
    };

    const { data, error } = await db.from("telegram_posts").update(patch).eq("id", postId).select("*").single();
    if (error || !data) throw new Error(error?.message ?? "Failed to save the generated post.");

    await progress(100);
    timer.mark("completed");
    return data as TelegramPost;
  } catch (err) {
    if (err instanceof GenerationCancelledError) {
      console.log(`[generation#${timer.id}] cancelled by user`);
      throw err;
    }
    const message = (err as Error).message;
    console.error(`[generation#${timer.id}] failed:`, message);
    await db
      .from("telegram_posts")
      .update({ status: "failed", error: "GENERATION_FAILED" })
      .eq("id", postId)
      .then(
        () => {},
        () => {}
      );
    throw new GenerationFailedError(message, postId);
  }
}

/** A currently-"generating" telegram_posts row whose generation_started_at is older than STALE_GENERATION_MS. */
export async function findStaleGeneration(db: SupabaseClient, telegramUserId: number): Promise<TelegramPost | null> {
  const { data: shops } = await db.from("shops").select("id").eq("telegram_owner_id", telegramUserId);
  const shopIds = (shops ?? []).map((s: { id: string }) => s.id);
  if (shopIds.length === 0) return null;

  const { data: rows } = await db
    .from("telegram_posts")
    .select("*")
    .in("shop_id", shopIds)
    .eq("status", "generating")
    .order("created_at", { ascending: false })
    .limit(5);

  for (const row of (rows ?? []) as TelegramPost[]) {
    if (!row.generation_started_at) continue;
    if (Date.now() - new Date(row.generation_started_at).getTime() > STALE_GENERATION_MS) return row;
  }
  return null;
}

/**
 * Best-effort /cancel support: marks any of this seller's currently
 * "generating" rows as cancelled. The in-flight generateTelegramPost() call
 * (if any) checks for this right before it would otherwise send a result —
 * see the cancellation guard above — so the seller never receives a
 * preview for a post they already cancelled out of, even though the
 * original request/coroutine that's generating it can't be truly aborted
 * from a separate incoming /cancel update.
 */
export async function cancelActiveGeneration(db: SupabaseClient, telegramUserId: number): Promise<void> {
  const { data: shops } = await db.from("shops").select("id").eq("telegram_owner_id", telegramUserId);
  const shopIds = (shops ?? []).map((s: { id: string }) => s.id);
  if (shopIds.length === 0) return;

  const { data: rows } = await db.from("telegram_posts").select("id").in("shop_id", shopIds).eq("status", "generating");
  for (const row of (rows ?? []) as { id: string }[]) {
    await db.from("telegram_posts").update({ status: "failed", error: CANCELLED_BY_USER }).eq("id", row.id);
  }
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
  if (!post.caption) return { ok: false, error: "UNKNOWN" };

  try {
    let messageId: number;

    // parseMode: null — the caption is built from arbitrary product/seller
    // data (name, @username, free-typed text...); an unescaped Markdown
    // special character in any of it would otherwise make Telegram reject
    // the whole publish with "can't find end of the entity".
    if (post.caption.length <= TELEGRAM_PHOTO_CAPTION_LIMIT) {
      const sent = await sendPhoto(channel.telegram_channel_id, post.preview_image_url, { caption: post.caption, parseMode: null });
      messageId = (sent as { message_id: number }).message_id;
    } else {
      // Caption too long for a photo caption — send the image first, then
      // the full caption as a follow-up message, instead of truncating or
      // silently failing.
      await sendPhoto(channel.telegram_channel_id, post.preview_image_url);
      const sentText = await sendMessage(channel.telegram_channel_id, post.caption, { parseMode: null });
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
