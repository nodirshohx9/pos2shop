import type { SupabaseClient } from "@supabase/supabase-js";
import { answerCallbackQuery, sendMessage } from "./api";
import { getLanguage, getSession } from "./session";
import { t, type Lang } from "./i18n";
import {
  handleCancelCommand,
  handleCreateWebsiteCallback,
  handleHelpCommand,
  handleLanguageCallback,
  handleStartCommand,
  sendLanguagePicker,
} from "./menu";
import { handleLinkCommand } from "./account-link";
import {
  handleChannelFlowText,
  handleForwardedPrivateMessage,
  handleImportCallback,
  startChannelConnectFlow,
} from "./channel-connect";
import { handleMyShopsCommand, handleProductsCommand, handleShopProductsCallback } from "./shop-commands";
import {
  handleEditFieldCallback,
  handleProductEditMenu,
  handleProductFieldReply,
  handleProductVisibilityCallback,
  handleSetAvailabilityCallback,
} from "./product-commands";
import { handleChannelPost, handleEditedChannelPost } from "./channel-posts";
import type { TgUpdate } from "./types";

/**
 * Single entry point for all Telegram updates — used by the real webhook
 * route (app/api/telegram/webhook/route.ts) AND the dev mock-bot route
 * (app/api/dev/mock-bot-update/route.ts), so both paths exercise the exact
 * same conversation logic.
 */
export async function processTelegramUpdate(db: SupabaseClient, update: TgUpdate): Promise<void> {
  if (update.message) {
    await handlePrivateMessage(db, update);
  } else if (update.channel_post) {
    await handleChannelPost(db, update.channel_post);
  } else if (update.edited_channel_post) {
    await handleEditedChannelPost(db, update.edited_channel_post);
  } else if (update.callback_query) {
    await handleCallback(db, update);
  }
}

async function handlePrivateMessage(db: SupabaseClient, update: TgUpdate) {
  const message = update.message!;
  if (message.chat.type !== "private") return;

  const telegramUserId = message.from?.id;
  if (!telegramUserId) return;
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";

  const storedLang = await getLanguage(db, telegramUserId);

  // First-ever /start (or any message) from a seller who hasn't picked a
  // language yet: ask first, before anything else.
  if (!storedLang && text !== "/language") {
    await sendLanguagePicker(chatId);
    return;
  }
  const lang: Lang = storedLang ?? "uz";

  if (text === "/language") return sendLanguagePicker(chatId, lang);

  // 1. Forwarded messages: channel verification or old-post import offer.
  if (message.forward_from_chat) {
    if (await handleForwardedPrivateMessage(db, message, lang)) return;
  }

  // 2. Commands.
  if (text === "/start") return handleStartCommand(db, chatId, telegramUserId, lang);
  if (text === "/help") return handleHelpCommand(chatId, lang);
  if (text === "/cancel") return handleCancelCommand(db, chatId, telegramUserId, lang);
  if (text === "/myshops") return handleMyShopsCommand(db, chatId, telegramUserId, lang);
  if (text === "/products") return handleProductsCommand(db, chatId, telegramUserId, lang);
  if (text === "/link") return handleLinkCommand(db, chatId, telegramUserId, lang);

  // 3. Free text: dispatch based on the seller's current conversation state.
  if (await handleProductFieldReply(db, message, lang)) return;
  if (await handleChannelFlowText(db, message, lang)) return;

  // 4. Nothing matched — remind them how to get back to the menu.
  const session = await getSession(db, telegramUserId);
  if (session.state === "idle") {
    await sendMessage(chatId, t(lang, "menu.idleHint"));
  }
}

async function handleCallback(db: SupabaseClient, update: TgUpdate) {
  const cb = update.callback_query!;
  const chatId = cb.message?.chat.id;
  const telegramUserId = cb.from.id;
  if (!chatId || !cb.data) return;

  const storedLang = await getLanguage(db, telegramUserId);
  const lang: Lang = storedLang ?? "uz";

  const [kind, action, id] = cb.data.split(":");

  try {
    if (kind === "lang") {
      await handleLanguageCallback(db, action as Lang, chatId, telegramUserId);
    } else if (kind === "menu") {
      if (action === "create_website") await handleCreateWebsiteCallback(chatId, lang);
      else if (action === "connect_channel") await startChannelConnectFlow(db, chatId, telegramUserId, lang);
      else if (action === "my_shops") await handleMyShopsCommand(db, chatId, telegramUserId, lang);
      else if (action === "help") await handleHelpCommand(chatId, lang);
      else if (action === "language") await sendLanguagePicker(chatId, lang);
    } else if (kind === "shop" && action === "products" && id) {
      await handleShopProductsCallback(db, id, chatId, lang);
    } else if (kind === "product" && action === "editmenu" && id) {
      await handleProductEditMenu(db, id, chatId, telegramUserId, lang);
    } else if (kind === "product" && (action === "hide" || action === "show") && id) {
      await handleProductVisibilityCallback(db, action, id, chatId, telegramUserId, lang);
    } else if (kind === "editfield" && id) {
      await handleEditFieldCallback(db, action as "name" | "price" | "description" | "availability", id, chatId, telegramUserId, lang);
    } else if (kind === "setavail" && id) {
      await handleSetAvailabilityCallback(db, action as "in_stock" | "out_of_stock", id, chatId, telegramUserId, lang);
    } else if (kind === "import") {
      await handleImportCallback(db, cb.data, chatId, telegramUserId, lang);
    }
  } finally {
    await answerCallbackQuery(cb.id);
  }
}
