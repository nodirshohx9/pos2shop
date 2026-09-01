import type { SupabaseClient } from "@supabase/supabase-js";
import { getFileUrl, sendMessage } from "./api";
import { setSession } from "./session";
import { ingestTelegramPost } from "@/lib/products/ingest";
import { productAddedMessage, missingFieldQuestion } from "./product-format";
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
  const largest = message.photo[message.photo.length - 1];
  try {
    return [await getFileUrl(largest.file_id)];
  } catch {
    return [];
  }
}

async function notifyOwner(db: SupabaseClient, shopId: string, text: string, keyboard?: ReturnType<typeof import("./api").inlineKeyboard>) {
  const { data: shop } = await db.from("shops").select("telegram_owner_id").eq("id", shopId).maybeSingle();
  if (!shop?.telegram_owner_id) return null;
  await sendMessage(shop.telegram_owner_id, text, keyboard ? { replyMarkup: keyboard } : undefined);
  return shop.telegram_owner_id as number;
}

/**
 * After a product is created/updated, tell the seller. If a critical field
 * (currently: price) is missing, ask for it directly in the DM instead of
 * pointing them at the dashboard — their next private reply fills it in
 * (see lib/telegram/product-commands.ts handleProductFieldReply, which
 * shares the same "awaiting_product_field" session state).
 */
async function notifyProductResult(db: SupabaseClient, shopId: string, productId: string, warnings: string[]) {
  const { data: product } = await db.from("products").select("*, shops(slug)").eq("id", productId).single();
  if (!product) return;
  const shopSlug = (product.shops as unknown as { slug: string } | null)?.slug;

  const { text, keyboard } = productAddedMessage(product, shopSlug);
  const warningLine = warnings.length ? `\n\n⚠️ ${warnings.join("\n")}` : "";
  const ownerId = await notifyOwner(db, shopId, `✅ Mahsulot qo'shildi\n\n${text}${warningLine}`, keyboard);

  if (!ownerId) return;

  // Ask about one missing critical detail at a time. Price takes priority
  // (matches the seller's usual next question to themselves); if a name
  // also couldn't be determined, that's chained in after the price reply
  // (see handleProductFieldReply in product-commands.ts).
  if (product.price === null) {
    await setSession(db, ownerId, { state: "awaiting_product_field", data: { productId, field: "price" } });
    await sendMessage(ownerId, missingFieldQuestion("price"));
  } else if (product.name === "Untitled product") {
    await setSession(db, ownerId, { state: "awaiting_product_field", data: { productId, field: "name" } });
    await sendMessage(ownerId, missingFieldQuestion("name"));
  }
}

/**
 * Handles a new `channel_post` update from a connected channel.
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
    await notifyProductResult(db, channel.shop_id, result.productId, result.warnings);
  } else {
    await notifyOwner(
      db,
      channel.shop_id,
      `⚠️ Ushbu postni tushuna olmadim.\n\n${result.reason ?? ""}\n\nMahsulot nomi va narxini aniqroq yozib, qaytadan urinib ko'ring, yoki /products orqali qo'lda tahrirlang.`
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
    await notifyOwner(db, channel.shop_id, "♻️ Mahsulot yangilandi (kanal postidan).");
  }
}
