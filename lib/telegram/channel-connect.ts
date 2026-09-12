import type { SupabaseClient } from "@supabase/supabase-js";
import { checkBotChannelPermissions, getChat, getFileUrl, inlineKeyboard, sendMessage } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { toSlug } from "@/lib/slug";
import { ingestTelegramPost } from "@/lib/products/ingest";
import { productAddedMessage } from "./product-format";
import { t, type Lang } from "./i18n";
import type { PendingChannel } from "./session";
import type { TgMessage } from "./types";
import type { Plan } from "@/types";

const BOT_USERNAME = () => process.env.TELEGRAM_BOT_USERNAME || "Post2ShopBot";

function instructionsKeyboard(lang: Lang) {
  return inlineKeyboard([
    [{ text: t(lang, "connect.showInstructionsBtn"), callback_data: "connect:instructions" }],
    [{ text: t(lang, "connect.cancelBtn"), callback_data: "connect:cancel" }],
  ]);
}

export async function startChannelConnectFlow(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  console.log(`[telegram] connect channel started (user=${telegramUserId})`);
  await setSession(db, telegramUserId, { state: "awaiting_channel_identifier", data: {} });
  await sendMessage(chatId, t(lang, "connect.instructions", BOT_USERNAME()), { parseMode: null, replyMarkup: instructionsKeyboard(lang) });
}

export async function handleConnectInstructionsCallback(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "connect.instructions", BOT_USERNAME()), { parseMode: null, replyMarkup: instructionsKeyboard(lang) });
}

export async function handleConnectCancelCallback(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  await clearSession(db, telegramUserId);
  await sendMessage(chatId, t(lang, "menu.cancelled"));
}

/** Finds (or auto-creates) the shop for this Telegram seller — one seller can own several channels under the same shop. */
async function findOrCreateShop(db: SupabaseClient, telegramUserId: number, fallbackName: string) {
  const { data: existing } = await db.from("shops").select("*").eq("telegram_owner_id", telegramUserId).maybeSingle();
  if (existing) return existing;

  const name = fallbackName || "My Shop";
  let slug = toSlug(name);
  const { data: slugTaken } = await db.from("shops").select("id").eq("slug", slug).maybeSingle();
  if (slugTaken) slug = `${slug}-${Date.now().toString(36)}`;

  // Deliberately NOT pre-filling telegram_username from the seller's own
  // Telegram account handle here — that's the account they messaged the
  // bot from, not necessarily the contact they want customers to order
  // through. Silently borrowing it made the post composer skip ever asking
  // for an order contact, even on someone's very first post.
  // shops.telegram_username is only ever set once a seller explicitly
  // confirms a contact for an actual product post (post-composer.ts).
  const { data: created, error } = await db
    .from("shops")
    .insert({
      name,
      slug,
      theme: "universal",
      telegram_owner_id: telegramUserId,
    })
    .select("*")
    .single();

  if (error || !created) throw new Error(error?.message ?? "Failed to create shop.");
  return created;
}

/** Verifies bot admin/post permissions for a pending channel and, if OK, saves it. Shared by the initial attempt and "🔄 Check Again". */
async function verifyAndSaveChannel(db: SupabaseClient, pending: PendingChannel, telegramUserId: number, chatId: number, lang: Lang) {
  console.log(`[telegram] channel detected (id=${pending.telegramChannelId}, title=${pending.title})`);

  const perms = await checkBotChannelPermissions(pending.telegramChannelId);

  if (!perms.exists) {
    await sendMessage(chatId, t(lang, "connect.channelNotFound"));
    return;
  }

  if (!perms.isAdmin || !perms.canPost) {
    console.log("[telegram] admin permission NOT verified — asking seller to fix and check again");
    await setSession(db, telegramUserId, { state: "awaiting_channel_identifier", data: { pendingChannel: pending } });
    await sendMessage(chatId, t(lang, "connect.notAdminDetailed", BOT_USERNAME()), {
      parseMode: null,
      replyMarkup: inlineKeyboard([[{ text: t(lang, "connect.checkAgainBtn"), callback_data: "connect:recheck" }]]),
    });
    return;
  }

  console.log("[telegram] admin permission verified");

  // Prevent hijacking a channel someone else already connected.
  const { data: existingChannel } = await db
    .from("telegram_channels")
    .select("id, shop_id, shops(telegram_owner_id)")
    .eq("telegram_channel_id", pending.telegramChannelId)
    .eq("status", "active")
    .maybeSingle();

  if (existingChannel) {
    const owner = (existingChannel.shops as unknown as { telegram_owner_id: number | null } | null)?.telegram_owner_id;
    if (owner && owner !== telegramUserId) {
      await sendMessage(chatId, t(lang, "connect.alreadyConnectedElsewhere"));
      await clearSession(db, telegramUserId);
      return;
    }
  }

  let shop;
  try {
    shop = await findOrCreateShop(db, telegramUserId, pending.title);
  } catch (err) {
    await sendMessage(chatId, t(lang, "connect.error", (err as Error).message));
    await clearSession(db, telegramUserId);
    return;
  }

  await db.from("telegram_channels").upsert(
    {
      shop_id: shop.id,
      telegram_channel_id: pending.telegramChannelId,
      channel_username: pending.username,
      channel_title: pending.title,
      status: "active",
      bot_can_post: true,
      connected_by_telegram_user_id: telegramUserId,
    },
    { onConflict: "telegram_channel_id" }
  );
  await clearSession(db, telegramUserId);

  const usernameLine = pending.username ? `@${pending.username}` : "—";
  await sendMessage(chatId, t(lang, "connect.success", pending.title, usernameLine), {
    parseMode: null,
    replyMarkup: inlineKeyboard([
      [{ text: t(lang, "connect.createPostBtn"), callback_data: "menu:telegram_post" }],
      [{ text: t(lang, "connect.connectAnotherBtn"), callback_data: "menu:connect_channel" }],
    ]),
  });
}

export async function handleRecheckCallback(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  const session = await getSession(db, telegramUserId);
  const pending = session.data.pendingChannel;
  if (!pending) {
    await sendMessage(chatId, t(lang, "connect.channelNotFound"));
    return;
  }
  await verifyAndSaveChannel(db, pending, telegramUserId, chatId, lang);
}

/** METHOD B: seller sends "@channelusername" while in the connect flow. */
export async function handleChannelFlowText(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.text) return false;

  const session = await getSession(db, telegramUserId);
  if (session.state !== "awaiting_channel_identifier") return false;

  const text = message.text.trim();
  if (!/^@[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(text)) return false; // not a username — let other handlers try

  const chat = await getChat(text);
  if (!chat || chat.type !== "channel") {
    await sendMessage(chatId, t(lang, "connect.channelNotFound"));
    return true;
  }

  const pending: PendingChannel = { telegramChannelId: chat.id, title: chat.title || text, username: chat.username ?? text.slice(1) };
  await verifyAndSaveChannel(db, pending, telegramUserId, chatId, lang);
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

/** A forwarded channel post from an ALREADY connected channel: offer to import it as a product. */
async function offerOldPostImport(
  db: SupabaseClient,
  message: TgMessage,
  chatId: number,
  telegramUserId: number,
  shopId: string,
  shopName: string,
  lang: Lang
) {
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

  await sendMessage(chatId, t(lang, "connect.importPrompt", shopName), {
    parseMode: null,
    replyMarkup: inlineKeyboard([
      [
        { text: t(lang, "connect.importBtn"), callback_data: "import:confirm" },
        { text: t(lang, "connect.cancelBtn"), callback_data: "import:cancel" },
      ],
    ]),
  });
}

/**
 * METHOD A + old-post import: entry point for any forwarded private
 * message. Covers three cases:
 *  1. Mid channel-connect flow, forwarding to identify the target channel.
 *  2. Forwarding an old post from an already-connected channel (import offer).
 *  3. Forwarding from an unconnected channel outside the connect flow (explain).
 */
export async function handleForwardedPrivateMessage(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.forward_from_chat || message.forward_from_chat.type !== "channel") return false;

  const session = await getSession(db, telegramUserId);
  const forwardChat = message.forward_from_chat;

  if (session.state === "awaiting_channel_identifier") {
    const pending: PendingChannel = {
      telegramChannelId: forwardChat.id,
      title: forwardChat.title || forwardChat.username || String(forwardChat.id),
      username: forwardChat.username ?? null,
    };
    await verifyAndSaveChannel(db, pending, telegramUserId, chatId, lang);
    return true;
  }

  const { data: channel } = await db
    .from("telegram_channels")
    .select("shop_id, shops(name)")
    .eq("telegram_channel_id", forwardChat.id)
    .eq("status", "active")
    .maybeSingle();

  if (channel && message.forward_from_message_id) {
    const shopName = (channel.shops as unknown as { name: string } | null)?.name ?? "your shop";
    await offerOldPostImport(db, message, chatId, telegramUserId, channel.shop_id, shopName, lang);
    return true;
  }

  await sendMessage(chatId, t(lang, "connect.notConnected"));
  return true;
}

/** Handles the `import:confirm` / `import:cancel` callback buttons. */
export async function handleImportCallback(db: SupabaseClient, data: string, chatId: number, telegramUserId: number, lang: Lang) {
  const session = await getSession(db, telegramUserId);
  const pending = session.data.pendingImport;

  if (!pending) {
    await sendMessage(chatId, t(lang, "connect.importExpired"));
    return;
  }

  await clearSession(db, telegramUserId);

  if (data === "import:cancel") {
    await sendMessage(chatId, t(lang, "menu.cancelled"));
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
    await sendMessage(chatId, t(lang, "connect.importFailed", result.reason ?? "unknown error"));
    return;
  }

  const { data: product } = await db.from("products").select("*").eq("id", result.productId).single();
  const card = productAddedMessage(product, shopRow?.slug, lang);
  await sendMessage(chatId, `${t(lang, "connect.imported")}\n\n${card.text}`, { replyMarkup: card.keyboard });
}
