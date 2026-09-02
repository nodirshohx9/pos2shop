import type { SupabaseClient } from "@supabase/supabase-js";
import { answerCallbackQuery, sendMessage } from "./api";
import { clearSession, getLanguage, getSession } from "./session";
import { t, type Lang } from "./i18n";
import { startTimer } from "./perf";
import { markUpdateSeen } from "./cache";
import {
  handleCancelCommand,
  handleCreateWebsiteCallback,
  handleHelpCommand,
  handleHowItWorksCallback,
  handleLanguageCallback,
  handleStartCommand,
  sendLanguagePicker,
} from "./menu";
import { handleLinkCommand } from "./account-link";
import {
  handleChannelFlowText,
  handleConnectCancelCallback,
  handleConnectInstructionsCallback,
  handleForwardedPrivateMessage,
  handleImportCallback,
  handleRecheckCallback,
  startChannelConnectFlow,
} from "./channel-connect";
import { handleDisconnectChannelCallback, handleMyChannelsCommand } from "./channels-list";
import { handleMyShopsCommand, handleShopProductsCallback } from "./shop-commands";
import {
  handleEditFieldCallback,
  handleProductEditMenu,
  handleProductFieldReply,
  handleProductVisibilityCallback,
  handleSetAvailabilityCallback,
} from "./product-commands";
import { handleChannelPost, handleEditedChannelPost } from "./channel-posts";
import {
  handleComposerPhoto,
  handleComposerText,
  handleEditFieldCallback as handlePostEditFieldCallback,
  handleInitialStyleCallback,
  handlePhotoChoiceCallback,
  handleSkipContactCallback,
  handlePostCallback,
  handleRetryCallback,
  handleSendToChannelCallback,
  handleSetStyleCallback,
  startPostComposer,
} from "./post-composer";
import { cancelActiveGeneration } from "./post-generation";
import {
  handleAskDeleteCallback,
  handleDeleteCallback,
  handleGenerateTelegramFromProduct,
  handleGenerateWebsiteCallback,
  handleLibraryStyleCallback,
  handleMyProductsCommand,
} from "./product-library";
import type { TgUpdate } from "./types";
import type { TelegramPostStyle } from "@/types";

/**
 * Single entry point for all Telegram updates — used by the real webhook
 * route (app/api/telegram/webhook/route.ts), the optional long-polling
 * worker (scripts/telegram-poll.ts), AND the dev mock-bot route
 * (app/api/dev/mock-bot-update/route.ts), so every path exercises the exact
 * same conversation logic.
 */
export async function processTelegramUpdate(db: SupabaseClient, update: TgUpdate): Promise<void> {
  // Telegram can redeliver the same update (e.g. a slow/dropped webhook
  // response) — skip reprocessing instead of risking a duplicate product or
  // a confusing repeat message to the seller. Cheap in-memory check, no DB.
  if (!markUpdateSeen(update.update_id)) {
    console.log(`[telegram] update ${update.update_id}: duplicate delivery, skipped`);
    return;
  }

  const kind = update.message
    ? "message"
    : update.channel_post
      ? "channel_post"
      : update.edited_channel_post
        ? "edited_channel_post"
        : update.callback_query
          ? "callback_query"
          : "unknown";
  const timer = startTimer(`update ${update.update_id} (${kind})`);
  timer.mark("received");

  if (update.message) {
    await handlePrivateMessage(db, update, timer);
  } else if (update.channel_post) {
    await handleChannelPost(db, update.channel_post);
  } else if (update.edited_channel_post) {
    await handleEditedChannelPost(db, update.edited_channel_post);
  } else if (update.callback_query) {
    await handleCallback(db, update, timer);
  }

  timer.mark("completed");
}

async function handlePrivateMessage(db: SupabaseClient, update: TgUpdate, timer: ReturnType<typeof startTimer>) {
  const message = update.message!;
  if (message.chat.type !== "private") return;

  const telegramUserId = message.from?.id;
  if (!telegramUserId) return;
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";
  timer.mark("parsed");

  // Language resolution is the only "database dependency" simple commands
  // pay for, and it's served from an in-memory cache after the seller's
  // first message (see lib/telegram/session.ts) — so /start and /help are
  // effectively a cache hit + sendMessage, no real DB round trip, no AI.
  const storedLang = await getLanguage(db, telegramUserId);
  timer.mark("language resolved");

  // First-ever /start (or any message) from a seller who hasn't picked a
  // language yet: ask first, before anything else.
  if (!storedLang && text !== "/language") {
    await sendLanguagePicker(chatId);
    timer.mark("sendMessage (language picker)");
    return;
  }
  const lang: Lang = storedLang ?? "uz";

  if (text === "/language") {
    await sendLanguagePicker(chatId, lang);
    timer.mark("sendMessage (/language)");
    return;
  }

  // 1. Forwarded messages: channel verification or old-post import offer.
  if (message.forward_from_chat) {
    if (await handleForwardedPrivateMessage(db, message, lang)) {
      timer.mark("handled (forwarded message)");
      return;
    }
  }

  // 2. A photo while composing a Telegram post.
  if (message.photo && (await handleComposerPhoto(db, message, lang))) {
    timer.mark("handled (composer photo)");
    return;
  }

  // 3. Commands. /start and /help are pure — no product/analytics/channel
  // lookups, no AI — straight to sendMessage.
  if (text === "/start") {
    await handleStartCommand(db, chatId, telegramUserId, lang);
    timer.mark("sendMessage (/start)");
    return;
  }
  if (text === "/help") {
    await handleHelpCommand(chatId, lang);
    timer.mark("sendMessage (/help)");
    return;
  }
  if (text === "/cancel") {
    // /cancel always works, from any state — but the message is
    // conversation-aware: cancelling an in-progress product post gets its
    // own specific confirmation instead of the generic "Cancelled.". Also
    // best-effort marks any of the seller's own in-flight generations as
    // cancelled (see cancelActiveGeneration) so a generation that finishes
    // after this doesn't still land a stray preview message — the seller
    // themselves is unblocked immediately either way.
    const session = await getSession(db, telegramUserId);
    await cancelActiveGeneration(db, telegramUserId);
    if (session.state.startsWith("awaiting_post_")) {
      await clearSession(db, telegramUserId);
      await sendMessage(chatId, t(lang, "composer.cancelled"));
    } else {
      await handleCancelCommand(db, chatId, telegramUserId, lang);
    }
    return timer.mark("handled (/cancel)");
  }
  if (text === "/myshops") {
    await handleMyShopsCommand(db, chatId, telegramUserId, lang);
    return timer.mark("handled (/myshops)");
  }
  if (text === "/products") {
    await handleMyProductsCommand(db, chatId, telegramUserId, lang);
    return timer.mark("handled (/products)");
  }
  if (text === "/link") {
    await handleLinkCommand(db, chatId, telegramUserId, lang);
    return timer.mark("handled (/link)");
  }

  // 4. Free text: dispatch based on the seller's current conversation state.
  if (await handleComposerText(db, message, lang)) {
    timer.mark("handled (post composer text)");
    return;
  }
  if (await handleProductFieldReply(db, message, lang)) {
    timer.mark("handled (product field reply)");
    return;
  }
  if (await handleChannelFlowText(db, message, lang)) {
    timer.mark("handled (channel flow text)");
    return;
  }

  // 5. Nothing matched — remind them how to get back to the menu.
  const session = await getSession(db, telegramUserId);
  if (session.state === "idle") {
    await sendMessage(chatId, t(lang, "menu.idleHint"));
  }
  timer.mark("handled (fallback)");
}

async function handleCallback(db: SupabaseClient, update: TgUpdate, timer: ReturnType<typeof startTimer>) {
  const cb = update.callback_query!;
  const chatId = cb.message?.chat.id;
  const telegramUserId = cb.from.id;
  if (!chatId || !cb.data) return;

  // Answer IMMEDIATELY, before any lookup or processing — this is what
  // clears Telegram's button loading spinner. Everything else can take as
  // long as it needs without the user seeing a stuck spinner.
  await answerCallbackQuery(cb.id);
  timer.mark("callback answered");

  const storedLang = await getLanguage(db, telegramUserId);
  const lang: Lang = storedLang ?? "uz";
  timer.mark("language resolved");

  const [kind, action, id, extra] = cb.data.split(":");

  if (kind === "lang") {
    await handleLanguageCallback(db, action as Lang, chatId, telegramUserId);
  } else if (kind === "menu") {
    if (action === "create_website") await handleCreateWebsiteCallback(chatId, lang);
    else if (action === "telegram_post") await startPostComposer(db, chatId, telegramUserId, lang);
    else if (action === "connect_channel") await startChannelConnectFlow(db, chatId, telegramUserId, lang);
    else if (action === "my_shops") await handleMyShopsCommand(db, chatId, telegramUserId, lang);
    else if (action === "my_products") await handleMyProductsCommand(db, chatId, telegramUserId, lang);
    else if (action === "my_channels") await handleMyChannelsCommand(db, chatId, telegramUserId, lang);
    else if (action === "how_it_works") await handleHowItWorksCallback(chatId, lang);
    else if (action === "settings") await sendMessage(chatId, `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/dashboard/settings`);
    else if (action === "help") await handleHelpCommand(chatId, lang);
    else if (action === "language") await sendLanguagePicker(chatId, lang);
  } else if (kind === "connect" && action === "instructions") {
    await handleConnectInstructionsCallback(chatId, lang);
  } else if (kind === "connect" && action === "cancel") {
    await handleConnectCancelCallback(db, chatId, telegramUserId, lang);
  } else if (kind === "connect" && action === "recheck") {
    await handleRecheckCallback(db, chatId, telegramUserId, lang);
  } else if (kind === "channel" && action === "disconnect" && id) {
    await handleDisconnectChannelCallback(db, id, chatId, telegramUserId, lang);
  } else if (kind === "composer" && action === "style" && id) {
    await handleInitialStyleCallback(db, id as TelegramPostStyle, chatId, telegramUserId, lang);
  } else if (kind === "composer" && (action === "photoyes" || action === "photono")) {
    await handlePhotoChoiceCallback(db, action === "photoyes", chatId, telegramUserId, lang);
  } else if (kind === "composer" && action === "skipcontact") {
    await handleSkipContactCallback(db, chatId, telegramUserId, lang);
  } else if (kind === "shop" && action === "products" && id) {
    await handleShopProductsCallback(db, id, chatId, lang);
  } else if (kind === "product" && action === "editmenu" && id) {
    await handleProductEditMenu(db, id, chatId, telegramUserId, lang);
  } else if (kind === "product" && (action === "hide" || action === "show") && id) {
    await handleProductVisibilityCallback(db, action, id, chatId, telegramUserId, lang);
  } else if (kind === "product" && action === "genwebsite" && id) {
    await handleGenerateWebsiteCallback(db, id, chatId, telegramUserId, lang);
  } else if (kind === "product" && action === "gentelegram" && id) {
    await handleGenerateTelegramFromProduct(db, id, chatId, telegramUserId, lang);
  } else if (kind === "product" && action === "askdelete" && id) {
    await handleAskDeleteCallback(db, id, chatId, telegramUserId, lang);
  } else if (kind === "product" && action === "delete" && id) {
    await handleDeleteCallback(db, id, chatId, telegramUserId, lang);
  } else if (kind === "library" && action === "style" && id && extra) {
    await handleLibraryStyleCallback(db, id, extra as TelegramPostStyle, chatId, telegramUserId, lang);
  } else if (kind === "editfield" && id) {
    await handleEditFieldCallback(db, action as "name" | "price" | "description" | "availability", id, chatId, telegramUserId, lang);
  } else if (kind === "setavail" && id) {
    await handleSetAvailabilityCallback(db, action as "in_stock" | "out_of_stock", id, chatId, telegramUserId, lang);
  } else if (kind === "import") {
    await handleImportCallback(db, cb.data, chatId, telegramUserId, lang);
  } else if (kind === "post" && action === "createanother") {
    await startPostComposer(db, chatId, telegramUserId, lang);
  } else if (kind === "post" && action === "setstyle" && id && extra) {
    await handleSetStyleCallback(db, id, extra as TelegramPostStyle, chatId, telegramUserId, lang);
  } else if (kind === "post" && action === "ef" && id && extra) {
    await handlePostEditFieldCallback(db, id, extra, chatId, telegramUserId, lang);
  } else if (kind === "post" && action === "sendto" && id) {
    await handleSendToChannelCallback(db, id, chatId, telegramUserId, lang);
  } else if (kind === "post" && action === "retry" && id) {
    await handleRetryCallback(db, id, chatId, telegramUserId, lang);
  } else if (kind === "post" && id) {
    await handlePostCallback(db, action, id, chatId, telegramUserId, lang);
  }

  timer.mark(`handled (${cb.data})`);
}
