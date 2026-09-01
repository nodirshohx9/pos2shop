import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { clearSession, setLanguage } from "./session";
import { t, LANGUAGES, type Lang } from "./i18n";

export function languagePickerKeyboard() {
  return inlineKeyboard([LANGUAGES.map((l) => ({ text: l.label, callback_data: `lang:${l.id}` }))]);
}

export async function sendLanguagePicker(chatId: number, lang: Lang = "uz") {
  await sendMessage(chatId, t(lang, "lang.prompt"), { replyMarkup: languagePickerKeyboard() });
}

// Exact button set/order from the product spec: Create Product Post ->
// Connect Channel -> My Channels -> My Products -> Create Website -> How it
// works. Website generation is kept (per spec: "do not remove it") but the
// Telegram bot flow is the primary MVP path.
export function mainMenuKeyboard(lang: Lang) {
  return inlineKeyboard([
    [{ text: t(lang, "menu.btn.telegramPost"), callback_data: "menu:telegram_post" }],
    [{ text: t(lang, "menu.btn.connectChannel"), callback_data: "menu:connect_channel" }],
    [{ text: t(lang, "menu.btn.myChannels"), callback_data: "menu:my_channels" }],
    [{ text: t(lang, "menu.btn.myProducts"), callback_data: "menu:my_products" }],
    [{ text: t(lang, "menu.btn.createWebsite"), callback_data: "menu:create_website" }],
    [{ text: t(lang, "menu.btn.howItWorks"), callback_data: "menu:how_it_works" }],
  ]);
}

export async function sendMainMenu(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "menu.welcome"), { replyMarkup: mainMenuKeyboard(lang) });
}

/** Handles the `lang:xx` callback — used both for first-time selection and for changing it later via /language. */
export async function handleLanguageCallback(db: SupabaseClient, lang: Lang, chatId: number, telegramUserId: number) {
  await setLanguage(db, telegramUserId, lang);
  await sendMessage(chatId, t(lang, "lang.changed"));
  await sendMainMenu(chatId, lang);
}

export async function handleStartCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  await clearSession(db, telegramUserId);
  await sendMainMenu(chatId, lang);
}

export async function handleHelpCommand(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "menu.help"));
}

/** "❓ How it works" — the exact numbered instructions from the product spec (Section 13). */
export async function handleHowItWorksCallback(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "howItWorks.text"));
}

export async function handleCancelCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  await clearSession(db, telegramUserId);
  await sendMessage(chatId, t(lang, "menu.cancelled"));
  await sendMainMenu(chatId, lang);
}

export async function handleCreateWebsiteCallback(chatId: number, lang: Lang) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  await sendMessage(chatId, t(lang, "menu.createWebsite.text"), {
    replyMarkup: inlineKeyboard([[{ text: t(lang, "menu.createWebsite.btn"), url: `${appUrl}/create/website` }]]),
  });
}
