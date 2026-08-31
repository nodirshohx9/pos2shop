import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMessage } from "./api";
import { randomCode } from "@/lib/slug";

/**
 * Optional/advanced: lets a seller link a Telegram-created shop to a
 * Supabase Auth dashboard account, for the rare cases they want the web
 * dashboard (bulk edits, deeper analytics). Not required for day-to-day use
 * — everything a normal seller needs happens in the bot.
 */
export async function handleLinkCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  const { data: shop } = await db
    .from("shops")
    .select("id, name")
    .eq("telegram_owner_id", telegramUserId)
    .maybeSingle();

  if (!shop) {
    await sendMessage(chatId, "Sizda hali Telegram orqali ulangan do'kon yo'q. /start bosing.");
    return;
  }

  const code = randomCode(6);
  await db.from("shop_link_codes").insert({
    shop_id: shop.id,
    code,
    expires_at: new Date(Date.now() + 1000 * 60 * 15).toISOString(), // 15 min
  });

  await sendMessage(
    chatId,
    `🔑 Dashboard uchun bir martalik kod: \`${code}\`

${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/onboarding/link saytiga o'ting, saytga kiring (ro'yxatdan o'ting) va shu kodni kiriting. Kod 15 daqiqa amal qiladi.

Eslatma: dashboard ixtiyoriy — kundalik ishlar (mahsulot qo'shish/tahrirlash) uchun shart emas.`
  );
}
