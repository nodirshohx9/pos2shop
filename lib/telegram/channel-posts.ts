import type { SupabaseClient } from "@supabase/supabase-js";
import { getFileUrl, sendMessage } from "./api";
import { getLanguage, setSession } from "./session";
import { ingestTelegramPost } from "@/lib/products/ingest";
import { productAddedMessage, missingFieldQuestion } from "./product-format";
import { t, type Lang } from "./i18n";
import { channelShopCache, shopBasicsCache, invalidateChannelShop, type ShopBasics } from "./cache";
import { timed, startTimer } from "./perf";
import { wouldUseRealAi } from "@/lib/ai";
import type { TgMessage, TgPhotoSize } from "./types";
import type { Plan } from "@/types";

interface ShopChannel {
  shop_id: string;
}

async function findChannel(db: SupabaseClient, telegramChannelId: number): Promise<ShopChannel | null> {
  const cached = channelShopCache.get(telegramChannelId);
  if (cached !== undefined) return cached;

  const { data } = await timed(
    "db:findChannel",
    db.from("telegram_channels").select("shop_id").eq("telegram_channel_id", telegramChannelId).eq("status", "active").maybeSingle()
  );

  channelShopCache.set(telegramChannelId, data);
  return data;
}

/** Shop plan/slug/owner in one cached row — avoids a fresh query on every single post. */
async function getShopBasics(db: SupabaseClient, shopId: string): Promise<ShopBasics | null> {
  const cached = shopBasicsCache.get(shopId);
  if (cached !== undefined) return cached;

  const { data } = await timed(
    "db:getShopBasics",
    db.from("shops").select("plan, slug, telegram_owner_id").eq("id", shopId).maybeSingle()
  );

  shopBasicsCache.set(shopId, data);
  return data;
}

/**
 * Handles a `/connect CODE` message posted inside a not-yet-linked channel —
 * the fallback pairing method for shops created via the web Website Builder
 * (app/onboarding/create), where there's no Telegram conversation to forward
 * a message through. The bot-conversation flow (lib/telegram/channel-connect.ts)
 * is the primary method for shops created via /start.
 */
async function tryHandleConnectCommand(db: SupabaseClient, message: TgMessage): Promise<boolean> {
  const text = (message.text || message.caption || "").trim();
  const match = text.match(/^\/connect[@\w]*\s+([A-Z0-9]{4,10})$/i);
  if (!match) return false;

  const code = match[1].toUpperCase();
  const { data: codeRow } = await db
    .from("channel_connect_codes")
    .select("id, shop_id, used, expires_at")
    .eq("code", code)
    .maybeSingle();

  if (!codeRow || codeRow.used || new Date(codeRow.expires_at) < new Date()) {
    return true;
  }

  await db.from("telegram_channels").upsert(
    {
      shop_id: codeRow.shop_id,
      telegram_channel_id: message.chat.id,
      channel_username: message.chat.username ?? null,
      channel_title: message.chat.title ?? null,
      status: "active",
    },
    { onConflict: "telegram_channel_id" }
  );
  invalidateChannelShop(message.chat.id);

  await db.from("channel_connect_codes").update({ used: true }).eq("id", codeRow.id);

  const { data: shop } = await db.from("shops").select("telegram_owner_id, name").eq("id", codeRow.shop_id).maybeSingle();
  if (shop?.telegram_owner_id) {
    const lang = (await getLanguage(db, shop.telegram_owner_id)) ?? "uz";
    await sendMessage(
      shop.telegram_owner_id,
      t(lang, "channelPost.connectCodeSuccess", message.chat.title ?? message.chat.username ?? String(message.chat.id), shop.name)
    );
  }

  return true;
}

/**
 * Picks a reasonably sized image for the storefront (Telegram's `photo`
 * array is sorted smallest-to-largest). The absolute largest variant is
 * frequently 1280px+ and not worth the extra download/CDN weight for a
 * product thumbnail/gallery — the second-largest (~800px on most uploads)
 * is plenty, with the largest kept as a fallback for small photos.
 */
function pickPhotoSize(sizes: TgPhotoSize[]): TgPhotoSize {
  return sizes.length >= 2 ? sizes[sizes.length - 2] : sizes[sizes.length - 1];
}

async function resolveImageUrls(message: TgMessage): Promise<string[]> {
  if (!message.photo || message.photo.length === 0) return [];
  const chosen = pickPhotoSize(message.photo);
  try {
    return [await getFileUrl(chosen.file_id)];
  } catch {
    return [];
  }
}

/** Resolves the shop's Telegram owner + their chosen bot language in one place. */
async function getOwner(db: SupabaseClient, shopId: string): Promise<{ ownerId: number; lang: Lang } | null> {
  const basics = await getShopBasics(db, shopId);
  if (!basics?.telegram_owner_id) return null;
  const lang = (await getLanguage(db, basics.telegram_owner_id)) ?? "uz";
  return { ownerId: basics.telegram_owner_id, lang };
}

/**
 * After a product is created/updated, tell the seller. If a critical field
 * (currently: price) is missing, ask for it directly in the DM instead of
 * pointing them at the dashboard — their next private reply fills it in
 * (see lib/telegram/product-commands.ts handleProductFieldReply, which
 * shares the same "awaiting_product_field" session state).
 */
async function notifyProductResult(db: SupabaseClient, shopId: string, productId: string, warnings: string[]) {
  const [{ data: product }, owner] = await Promise.all([
    db.from("products").select("*, shops(slug)").eq("id", productId).single(),
    getOwner(db, shopId),
  ]);
  if (!product || !owner) return;
  const shopSlug = (product.shops as unknown as { slug: string } | null)?.slug;
  const { ownerId, lang } = owner;

  const { text, keyboard } = productAddedMessage(product, shopSlug, lang);
  const warningLine = warnings.length ? `\n\n⚠️ ${warnings.join("\n")}` : "";
  await sendMessage(ownerId, `${t(lang, "channelPost.added")}\n\n${text}${warningLine}`, { replyMarkup: keyboard });

  // Ask about one missing critical detail at a time. Price takes priority
  // (matches the seller's usual next question to themselves); if a name
  // also couldn't be determined, that's chained in after the price reply
  // (see handleProductFieldReply in product-commands.ts).
  if (product.price === null) {
    await setSession(db, ownerId, { state: "awaiting_product_field", data: { productId, field: "price" } });
    await sendMessage(ownerId, missingFieldQuestion("price", lang));
  } else if (product.name === "Untitled product") {
    await setSession(db, ownerId, { state: "awaiting_product_field", data: { productId, field: "name" } });
    await sendMessage(ownerId, missingFieldQuestion("name", lang));
  }
}

/**
 * Handles a new `channel_post` update from a connected channel.
 */
export async function handleChannelPost(db: SupabaseClient, message: TgMessage) {
  const timer = startTimer(`channel_post ${message.message_id}`);
  if (await tryHandleConnectCommand(db, message)) return;

  const channel = await findChannel(db, message.chat.id);
  if (!channel) return; // Not a connected channel — ignore.
  timer.mark("channel resolved");

  const caption = message.caption || message.text || "";

  // Telegram photo albums arrive as one channel_post per photo, sharing the
  // same media_group_id; only the first carries the caption. If we already
  // created a product for this album in the last couple of minutes, just
  // attach this image to it instead of creating a duplicate product.
  if (message.media_group_id) {
    const { data: sibling } = await db
      .from("telegram_messages")
      .select("product_id, created_at")
      .eq("media_group_id", message.media_group_id)
      .not("product_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const isRecent = sibling && Date.now() - new Date(sibling.created_at).getTime() < 2 * 60 * 1000;

    if (isRecent && sibling?.product_id) {
      const imageUrls = await resolveImageUrls(message);
      if (imageUrls.length > 0) {
        const { count } = await db
          .from("product_images")
          .select("id", { count: "exact", head: true })
          .eq("product_id", sibling.product_id);
        await db.from("product_images").insert({
          product_id: sibling.product_id,
          image_url: imageUrls[0],
          sort_order: count ?? 0,
        });
      }
      await db.from("telegram_messages").insert({
        shop_id: channel.shop_id,
        telegram_channel_id: message.chat.id,
        telegram_message_id: message.message_id,
        message_type: "new",
        media_group_id: message.media_group_id,
        raw_payload: message,
        processed: true,
        product_id: sibling.product_id,
      });
      return;
    }
  }

  // Downloading the image (a Telegram API round trip) and looking up the
  // shop's plan (a DB round trip) are independent — run them together
  // instead of back to back.
  const [imageUrls, basics] = await Promise.all([resolveImageUrls(message), getShopBasics(db, channel.shop_id)]);
  const plan = (basics?.plan ?? "free") as Plan;
  timer.mark("image + shop plan resolved");

  // Only show a "processing" message when a real (network) AI call is
  // actually about to happen — most posts are parsed instantly by the local
  // parser and get their "✅ Product added" reply directly, no filler
  // message needed.
  let owner: Awaited<ReturnType<typeof getOwner>> = null;
  if (wouldUseRealAi(caption)) {
    owner = await getOwner(db, channel.shop_id);
    if (owner) await sendMessage(owner.ownerId, t(owner.lang, "channelPost.processing"));
    timer.mark("sent processing notice");
  }

  const result = await ingestTelegramPost(db, {
    shopId: channel.shop_id,
    shopPlan: plan,
    telegramChannelId: message.chat.id,
    telegramMessageId: message.message_id,
    messageType: "new",
    caption,
    imageUrls,
  });
  timer.mark("ingest finished");

  await db.from("telegram_messages").insert({
    shop_id: channel.shop_id,
    telegram_channel_id: message.chat.id,
    telegram_message_id: message.message_id,
    message_type: "new",
    media_group_id: message.media_group_id ?? null,
    raw_payload: message,
    processed: result.ok,
    product_id: result.productId ?? null,
  });

  if (result.ok && result.productId) {
    await notifyProductResult(db, channel.shop_id, result.productId, result.warnings);
  } else {
    owner = owner ?? (await getOwner(db, channel.shop_id));
    if (owner) {
      await sendMessage(owner.ownerId, t(owner.lang, "channelPost.couldNotUnderstand", result.reason ?? ""));
    }
  }
  timer.mark("seller notified");
}

/** Handles an `edited_channel_post` update. */
export async function handleEditedChannelPost(db: SupabaseClient, message: TgMessage) {
  const channel = await findChannel(db, message.chat.id);
  if (!channel) return;

  const caption = message.caption || message.text || "";

  const [imageUrls, basics] = await Promise.all([resolveImageUrls(message), getShopBasics(db, channel.shop_id)]);
  const plan = (basics?.plan ?? "free") as Plan;

  const result = await ingestTelegramPost(db, {
    shopId: channel.shop_id,
    shopPlan: plan,
    telegramChannelId: message.chat.id,
    telegramMessageId: message.message_id,
    messageType: "edited",
    caption,
    imageUrls,
  });

  await db.from("telegram_messages").insert({
    shop_id: channel.shop_id,
    telegram_channel_id: message.chat.id,
    telegram_message_id: message.message_id,
    message_type: "edited",
    raw_payload: message,
    processed: result.ok,
    product_id: result.productId ?? null,
  });

  if (result.ok && result.isUpdate) {
    const owner = await getOwner(db, channel.shop_id);
    if (owner) await sendMessage(owner.ownerId, t(owner.lang, "channelPost.edited"));
  }
}
