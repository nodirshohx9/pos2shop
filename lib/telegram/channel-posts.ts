import type { SupabaseClient } from "@supabase/supabase-js";
import { getFileUrl, inlineKeyboard, sendMessage } from "./api";
import { ingestTelegramPost } from "@/lib/products/ingest";
import { publicProductUrl } from "@/lib/constants";
import type { TgMessage } from "./types";
import type { Plan } from "@/types";

interface ShopChannel {
  shop_id: string;
  telegram_channel_id: number;
}

async function findChannel(db: SupabaseClient, telegramChannelId: number): Promise<ShopChannel | null> {
  const { data } = await db
    .from("telegram_channels")
    .select("shop_id, telegram_channel_id")
    .eq("telegram_channel_id", telegramChannelId)
    .eq("status", "active")
    .maybeSingle();
  return data;
}

/**
 * Handles a `/connect CODE` message posted inside a not-yet-linked channel.
 * Returns true if the message was a connect attempt (handled either way).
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
    // We can't DM the channel meaningfully without admin context; nothing to
    // do here besides silently ignore — the seller will notice via /myshop.
    return true;
  }

  await db
    .from("telegram_channels")
    .upsert(
      {
        shop_id: codeRow.shop_id,
        telegram_channel_id: message.chat.id,
        channel_username: message.chat.username ?? null,
        channel_title: message.chat.title ?? null,
        status: "active",
      },
      { onConflict: "telegram_channel_id" }
    );

  await db.from("channel_connect_codes").update({ used: true }).eq("id", codeRow.id);

  const { data: shop } = await db.from("shops").select("telegram_owner_id, name").eq("id", codeRow.shop_id).maybeSingle();
  if (shop?.telegram_owner_id) {
    await sendMessage(
      shop.telegram_owner_id,
      `✅ Kanal ulandi: *${message.chat.title ?? message.chat.username ?? message.chat.id}*\n\n"${shop.name}" do'koningiz endi shu kanaldagi postlarni avtomatik kuzatadi.`
    );
  }

  return true;
}

async function resolveImageUrls(message: TgMessage): Promise<string[]> {
  if (!message.photo || message.photo.length === 0) return [];
  // Telegram sends multiple resolutions of the same photo; use the largest.
  const largest = message.photo[message.photo.length - 1];
  try {
    const url = await getFileUrl(largest.file_id);
    return [url];
  } catch {
    return [];
  }
}

async function notifyOwner(db: SupabaseClient, shopId: string, text: string, buttons?: Parameters<typeof inlineKeyboard>[0]) {
  const { data: shop } = await db.from("shops").select("telegram_owner_id").eq("id", shopId).maybeSingle();
  if (!shop?.telegram_owner_id) return;
  await sendMessage(shop.telegram_owner_id, text, buttons ? { replyMarkup: inlineKeyboard(buttons) } : undefined);
}

/**
 * Handles a new `channel_post` update.
 */
export async function handleChannelPost(db: SupabaseClient, message: TgMessage) {
  if (await tryHandleConnectCommand(db, message)) return;

  const channel = await findChannel(db, message.chat.id);
  if (!channel) return; // Not a connected channel — ignore.

  const caption = message.caption || message.text || "";
  const imageUrls = await resolveImageUrls(message);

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

  const { data: shopRow } = await db.from("shops").select("plan").eq("id", channel.shop_id).single();
  const plan = (shopRow?.plan ?? "free") as Plan;

  const result = await ingestTelegramPost(db, {
    shopId: channel.shop_id,
    shopPlan: plan,
    telegramChannelId: message.chat.id,
    telegramMessageId: message.message_id,
    messageType: "new",
    caption,
    imageUrls,
  });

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
    const { data: product } = await db
      .from("products")
      .select("name, price, currency, slug, shops(slug)")
      .eq("id", result.productId)
      .single();
    const shopSlug = (product?.shops as unknown as { slug: string } | null)?.slug;
    const priceLine = product?.price ? `${product.price.toLocaleString()} ${product.currency}` : "narx ko'rsatilmagan";

    await notifyOwner(
      db,
      channel.shop_id,
      `✅ Mahsulot qo'shildi\n\n*${product?.name}*\n${priceLine}${result.warnings.length ? `\n\n⚠️ ${result.warnings.join("\n")}` : ""}`,
      shopSlug && product
        ? [[{ text: "🔗 Ko'rish", url: publicProductUrl(shopSlug, product.slug) }, { text: "🙈 Yashirish", callback_data: `hide:${result.productId}` }]]
        : undefined
    );
  } else {
    await notifyOwner(
      db,
      channel.shop_id,
      `⚠️ Ushbu postni tushuna olmadim.\n\n${result.reason ?? ""}\n\nIltimos, mahsulot nomi va narxini aniqroq yozing, yoki mahsulotni dashboard orqali qo'lda qo'shing/tahrirlang.`
    );
  }
}

/** Handles an `edited_channel_post` update. */
export async function handleEditedChannelPost(db: SupabaseClient, message: TgMessage) {
  const channel = await findChannel(db, message.chat.id);
  if (!channel) return;

  const caption = message.caption || message.text || "";
  const imageUrls = await resolveImageUrls(message);

  const { data: shopRow } = await db.from("shops").select("plan").eq("id", channel.shop_id).single();
  const plan = (shopRow?.plan ?? "free") as Plan;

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
    await notifyOwner(db, channel.shop_id, `♻️ Mahsulot yangilandi (kanal postidan).`);
  }
}

/**
 * Handles a forwarded channel post sent directly to the bot in a private
 * chat — the documented workaround for importing posts published before the
 * bot was added to the channel (Telegram's Bot API has no channel history
 * endpoint).
 */
export async function handleForwardedMessage(db: SupabaseClient, message: TgMessage): Promise<boolean> {
  if (!message.forward_from_chat || message.forward_from_chat.type !== "channel" || !message.forward_from_message_id) {
    return false;
  }

  const channel = await findChannel(db, message.forward_from_chat.id);
  if (!channel) {
    await sendMessage(
      message.chat.id,
      "Bu kanal hali do'koningizga ulanmagan. Avval kanalni ulang (/myshop orqali holatni tekshiring), keyin eski postlarni forward qiling."
    );
    return true;
  }

  const caption = message.caption || message.text || "";
  const imageUrls = await resolveImageUrls(message);
  const { data: shopRow } = await db.from("shops").select("plan").eq("id", channel.shop_id).single();
  const plan = (shopRow?.plan ?? "free") as Plan;

  const result = await ingestTelegramPost(db, {
    shopId: channel.shop_id,
    shopPlan: plan,
    telegramChannelId: message.forward_from_chat.id,
    telegramMessageId: message.forward_from_message_id,
    messageType: "forwarded",
    caption,
    imageUrls,
  });

  await db.from("telegram_messages").insert({
    shop_id: channel.shop_id,
    telegram_channel_id: message.forward_from_chat.id,
    telegram_message_id: message.forward_from_message_id,
    message_type: "forwarded",
    raw_payload: message,
    processed: result.ok,
    product_id: result.productId ?? null,
  });

  await sendMessage(
    message.chat.id,
    result.ok
      ? `✅ Eski post import qilindi${result.isUpdate ? " (yangilandi)" : ""}.`
      : `⚠️ Import qilib bo'lmadi: ${result.reason ?? "noma'lum xato"}`
  );

  return true;
}
