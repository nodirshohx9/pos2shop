import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMessage } from "./api";
import { randomCode } from "@/lib/slug";
import { t, type Lang } from "./i18n";

/**
 * Optional/advanced: lets a seller link a Telegram-created shop to a
 * Supabase Auth dashboard account, for the rare cases they want the web
 * dashboard (bulk edits, deeper analytics). Not required for day-to-day use
 * — everything a normal seller needs happens in the bot.
 */
export async function handleLinkCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: shop } = await db
    .from("shops")
    .select("id, name")
    .eq("telegram_owner_id", telegramUserId)
    .maybeSingle();

  if (!shop) {
    await sendMessage(chatId, t(lang, "link.noShop"));
    return;
  }

  const code = randomCode(6);
  await db.from("shop_link_codes").insert({
    shop_id: shop.id,
    code,
    expires_at: new Date(Date.now() + 1000 * 60 * 15).toISOString(), // 15 min
  });

  await sendMessage(chatId, t(lang, "link.code", code, process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"));
}
