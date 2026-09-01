import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { t, type Lang } from "./i18n";

/** "📺 My Channels" — lists every channel connected to the seller's shop(s). */
export async function handleMyChannelsCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: shops } = await db.from("shops").select("id").eq("telegram_owner_id", telegramUserId);

  const shopIds = (shops ?? []).map((s) => s.id);
  const { data: channels } = shopIds.length
    ? await db.from("telegram_channels").select("*").in("shop_id", shopIds).eq("status", "active").order("connected_at", { ascending: false })
    : { data: [] };

  if (!channels || channels.length === 0) {
    await sendMessage(chatId, t(lang, "channels.none"), {
      replyMarkup: inlineKeyboard([[{ text: t(lang, "menu.btn.connectChannel"), callback_data: "menu:connect_channel" }]]),
    });
    return;
  }

  await sendMessage(chatId, t(lang, "channels.title"));

  for (const c of channels) {
    const suffix = c.bot_can_post === false ? t(lang, "channels.cannotPostWarning") : "";
    await sendMessage(chatId, `*${c.channel_title || "Channel"}*${suffix}\n${c.channel_username ? `@${c.channel_username}` : ""}`, {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "connect.createPostBtn"), callback_data: "menu:telegram_post" },
          { text: t(lang, "channels.disconnectBtn"), callback_data: `channel:disconnect:${c.id}` },
        ],
      ]),
    });
  }
}

export async function handleDisconnectChannelCallback(db: SupabaseClient, channelDbId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: channel } = await db
    .from("telegram_channels")
    .select("id, shop_id, shops!inner(telegram_owner_id)")
    .eq("id", channelDbId)
    .maybeSingle();

  const owner = (channel?.shops as unknown as { telegram_owner_id: number | null } | null)?.telegram_owner_id;
  if (!channel || owner !== telegramUserId) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }

  await db.from("telegram_channels").update({ status: "disconnected" }).eq("id", channelDbId);
  await sendMessage(chatId, t(lang, "channels.disconnected"));
}
