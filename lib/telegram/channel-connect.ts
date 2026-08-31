import type { SupabaseClient } from "@supabase/supabase-js";
import { getFileUrl, inlineKeyboard, isBotAdminOfChat, sendMessage } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { toSlug } from "@/lib/slug";
import { publicShopUrl } from "@/lib/constants";
import { ingestTelegramPost } from "@/lib/products/ingest";
import { productAddedMessage } from "./product-format";
import type { TgMessage } from "./types";
import type { Plan } from "@/types";

const BOT_USERNAME = () => process.env.TELEGRAM_BOT_USERNAME || "Post2ShopBot";

export async function startChannelConnectFlow(db: SupabaseClient, chatId: number, telegramUserId: number) {
  await setSession(db, telegramUserId, { state: "awaiting_channel_shop_name", data: {} });
  await sendMessage(
    chatId,
    "Kanalingizni ulaymiz! Avval do'kon nomini kiriting (masalan: *Nike House*)."
  );
}

async function askSlug(chatId: number, suggestion: string) {
  await sendMessage(
    chatId,
    `Do'kon manzili (slug): \`${suggestion}\`

Shu manzil bilan roziligingiz bo'lsa "${suggestion}" deb yozing, aks holda boshqa variant kiriting (faqat lotin harf/raqam/tire).`
  );
}

async function askForward(chatId: number) {
  await sendMessage(
    chatId,
    `Ajoyib! Endi kanalni ulaymiz:

1. @${BOT_USERNAME()} ni kanalingizga *administrator* qilib qo'shing.
2. Kanaldan istalgan xabarni shu botga *forward* qiling (bu orqali botga qaysi kanal ekanligini bildirasiz).

Botni admin qilib qo'shgach, kanaldagi istalgan postni forward qiling.`
  );
}

/** Handles the seller's text reply while in the "connect channel" flow. */
export async function handleChannelFlowText(db: SupabaseClient, message: TgMessage): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.text) return false;

  const session = await getSession(db, telegramUserId);
  const text = message.text.trim();

  if (session.state === "awaiting_channel_shop_name") {
    if (text.length < 2) {
      await sendMessage(chatId, "Kamida 2 belgidan iborat nom kiriting.");
      return true;
    }
    const suggestion = toSlug(text);
    await setSession(db, telegramUserId, {
      state: "awaiting_channel_shop_slug",
      data: { name: text, slug: suggestion },
    });
    await askSlug(chatId, suggestion);
    return true;
  }

  if (session.state === "awaiting_channel_shop_slug") {
    const candidate = toSlug(text);
    const { data: existing } = await db.from("shops").select("id").eq("slug", candidate).maybeSingle();
    if (existing) {
      await sendMessage(chatId, `"${candidate}" band. Boshqa variant kiriting.`);
      return true;
    }
    await setSession(db, telegramUserId, {
      state: "awaiting_channel_forward",
      data: { ...session.data, slug: candidate },
    });
    await askForward(chatId);
    return true;
  }

  return false;
}

/**
 * A forwarded message from a channel arrived while the user is mid
 * channel-connect flow: verify the bot is admin there, then create the shop
 * + telegram_channels row.
 */
async function completeChannelConnect(db: SupabaseClient, message: TgMessage, telegramUserId: number, chatId: number) {
  const session = await getSession(db, telegramUserId);
  const channel = message.forward_from_chat!;

  const isAdmin = await isBotAdminOfChat(channel.id);
  if (!isAdmin) {
    await sendMessage(
      chatId,
      `⚠️ @${BOT_USERNAME()} hali "${channel.title ?? channel.username}" kanalida administrator emas. Botni admin qilib qo'shing, so'ng kanaldan xabarni yana forward qiling.`
    );
    return;
  }

  const name = session.data.name || channel.title || "My Shop";
  const slug = session.data.slug || toSlug(name);

  const { data: shop, error } = await db
    .from("shops")
    .insert({
      name,
      slug,
      theme: "universal",
      telegram_owner_id: telegramUserId,
      telegram_username: message.from?.username ? `@${message.from.username}` : null,
    })
    .select("id, slug, name")
    .single();

  if (error || !shop) {
    await sendMessage(chatId, `Xatolik: ${error?.message ?? "noma'lum xato"}. Qaytadan /start bosing.`);
    await clearSession(db, telegramUserId);
    return;
  }

  await db.from("telegram_channels").upsert(
    {
      shop_id: shop.id,
      telegram_channel_id: channel.id,
      channel_username: channel.username ?? null,
      channel_title: channel.title ?? null,
      status: "active",
    },
    { onConflict: "telegram_channel_id" }
  );

  await clearSession(db, telegramUserId);

  await sendMessage(
    chatId,
    `✅ Kanal ulandi!

Endi kanalingizga oddiy tarzda mahsulot post qiling — men avtomatik ravishda ularni onlayn do'koningizga qo'shaman.

Do'kon: ${publicShopUrl(shop.slug)}`,
    { replyMarkup: inlineKeyboard([[{ text: "🌐 Do'konni ochish", url: publicShopUrl(shop.slug) }]]) }
  );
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

/** A forwarded channel post from an ALREADY connected channel: offer to import it as a product. */
async function offerOldPostImport(db: SupabaseClient, message: TgMessage, chatId: number, telegramUserId: number, shopId: string, shopName: string) {
  const caption = message.caption || message.text || "";
  const imageUrls = await resolveImageUrls(message);

  await setSession(db, telegramUserId, {
    state: "awaiting_import_confirmation",
    data: {
      pendingImport: {
        shopId,
        shopName,
        telegramChannelId: message.forward_from_chat!.id,
        telegramMessageId: message.forward_from_message_id!,
        caption,
        imageUrls,
      },
    },
  });

  await sendMessage(chatId, `Bu mahsulotni *${shopName}* do'koniga import qilaymi?`, {
    replyMarkup: inlineKeyboard([
      [
        { text: "✅ Import", callback_data: "import:confirm" },
        { text: "❌ Bekor qilish", callback_data: "import:cancel" },
      ],
    ]),
  });
}

/**
 * Entry point for any forwarded private message. Covers three cases:
 *  1. Mid channel-connect flow, forwarding to verify the target channel.
 *  2. Forwarding an old post from an already-connected channel (import offer).
 *  3. Forwarding from an unconnected channel outside the connect flow (explain).
 */
export async function handleForwardedPrivateMessage(db: SupabaseClient, message: TgMessage): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.forward_from_chat || message.forward_from_chat.type !== "channel") return false;

  const session = await getSession(db, telegramUserId);

  if (session.state === "awaiting_channel_forward") {
    await completeChannelConnect(db, message, telegramUserId, chatId);
    return true;
  }

  const { data: channel } = await db
    .from("telegram_channels")
    .select("shop_id, shops(name)")
    .eq("telegram_channel_id", message.forward_from_chat.id)
    .eq("status", "active")
    .maybeSingle();

  if (channel && message.forward_from_message_id) {
    const shopName = (channel.shops as unknown as { name: string } | null)?.name ?? "your shop";
    await offerOldPostImport(db, message, chatId, telegramUserId, channel.shop_id, shopName);
    return true;
  }

  await sendMessage(
    chatId,
    "Bu kanal hali hech qanday do'konga ulanmagan. Avval /start → \"📢 Telegram kanalimni ulash\" orqali ulang."
  );
  return true;
}

/** Handles the `import:confirm` / `import:cancel` callback buttons. */
export async function handleImportCallback(db: SupabaseClient, data: string, chatId: number, telegramUserId: number) {
  const session = await getSession(db, telegramUserId);
  const pending = session.data.pendingImport;

  if (!pending) {
    await sendMessage(chatId, "Bu so'rov muddati tugagan.");
    return;
  }

  await clearSession(db, telegramUserId);

  if (data === "import:cancel") {
    await sendMessage(chatId, "Bekor qilindi.");
    return;
  }

  const { data: shopRow } = await db.from("shops").select("plan, slug").eq("id", pending.shopId).single();
  const result = await ingestTelegramPost(db, {
    shopId: pending.shopId,
    shopPlan: (shopRow?.plan ?? "free") as Plan,
    telegramChannelId: pending.telegramChannelId,
    telegramMessageId: pending.telegramMessageId,
    messageType: "forwarded",
    caption: pending.caption,
    imageUrls: pending.imageUrls,
  });

  await db.from("telegram_messages").insert({
    shop_id: pending.shopId,
    telegram_channel_id: pending.telegramChannelId,
    telegram_message_id: pending.telegramMessageId,
    message_type: "forwarded",
    raw_payload: { caption: pending.caption },
    processed: result.ok,
    product_id: result.productId ?? null,
  });

  if (!result.ok || !result.productId) {
    await sendMessage(chatId, `⚠️ Import qilib bo'lmadi: ${result.reason ?? "noma'lum xato"}`);
    return;
  }

  const { data: product } = await db.from("products").select("*").eq("id", result.productId).single();
  await sendMessage(chatId, `✅ Mahsulot import qilindi.\n\n${productAddedMessage(product, shopRow?.slug).text}`, {
    replyMarkup: productAddedMessage(product, shopRow?.slug).keyboard,
  });
}
