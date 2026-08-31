import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { clearSession } from "./session";

const WELCOME = `👋 *Post2Shop*ga xush kelibsiz!

Telegram kanalingizdagi postlarni avtomatik onlayn do'konga aylantiring.

Nima qilmoqchisiz?`;

export function mainMenuKeyboard() {
  return inlineKeyboard([
    [{ text: "🛍 Do'kon (veb-sayt) yaratish", callback_data: "menu:create_website" }],
    [{ text: "📢 Telegram kanalimni ulash", callback_data: "menu:connect_channel" }],
    [{ text: "⚙️ Do'konlarim", callback_data: "menu:my_shops" }],
    [{ text: "❓ Yordam", callback_data: "menu:help" }],
  ]);
}

export async function sendMainMenu(chatId: number) {
  await sendMessage(chatId, WELCOME, { replyMarkup: mainMenuKeyboard() });
}

export async function handleStartCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  await clearSession(db, telegramUserId);
  await sendMainMenu(chatId);
}

export async function handleHelpCommand(chatId: number) {
  await sendMessage(
    chatId,
    `*Post2Shop qanday ishlaydi*

1. "📢 Telegram kanalimni ulash" orqali do'kon yarating va kanalni ulang
2. Botni kanalingizga *administrator* qilib qo'shing
3. Shundan keyin kanalga joylagan har bir mahsulot posti avtomatik ravishda do'koningizga qo'shiladi
4. Mahsulotni tahrirlash/yashirish uchun /products dan foydalaning
5. Barcha do'konlaringiz ro'yxati uchun /myshops

Eski postlarni import qilish uchun ularni shu botga *forward* qiling — bot tasdiqlashni so'raydi.

Buyruqlar: /start /myshops /products /link /help /cancel`
  );
}

export async function handleCancelCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  await clearSession(db, telegramUserId);
  await sendMessage(chatId, "Bekor qilindi.");
  await sendMainMenu(chatId);
}

export async function handleCreateWebsiteCallback(chatId: number) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  await sendMessage(chatId, "Do'koningizni yarating va sozlang — nomi, slug, kategoriya va vizual tema.", {
    replyMarkup: inlineKeyboard([[{ text: "🌐 Website Builder'ni ochish", url: `${appUrl}/onboarding/create` }]]),
  });
}
