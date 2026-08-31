import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { CATEGORIES, THEMES, publicShopUrl } from "@/lib/constants";
import { toSlug, randomCode } from "@/lib/slug";
import type { TgMessage, TgCallbackQuery } from "./types";

const WELCOME = `👋 *Post2Shop* ga xush kelibsiz!

Siz Telegram kanalingizdagi postlarni avtomatik ravishda onlayn do'konga aylantira olasiz.

Sell on Telegram. Your website updates itself.

Do'kon yaratish uchun quyidagi tugmani bosing.`;

function mainMenuKeyboard() {
  return inlineKeyboard([[{ text: "🛍 Do'kon yaratish", callback_data: "create_shop" }]]);
}

export async function handleStartCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  await clearSession(db, telegramUserId);
  await sendMessage(chatId, WELCOME, { replyMarkup: mainMenuKeyboard() });
}

export async function handleHelpCommand(chatId: number) {
  await sendMessage(
    chatId,
    `*Post2Shop qanday ishlaydi*

1. /start orqali do'kon yarating (nomi, slug, kategoriya, tema)
2. Botni Telegram kanalingizga *administrator* qilib qo'shing
3. Kanalda tasdiqlash kodini (masalan \`/connect ABC123\`) post qiling
4. Shundan keyin kanalga qo'shgan har bir mahsulot posti avtomatik ravishda do'koningizga qo'shiladi

Eski postlarni import qilish uchun ularni shu botga *forward* qiling.

Buyruqlar: /start /myshop /link /help /cancel`
  );
}

export async function handleCancelCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  await clearSession(db, telegramUserId);
  await sendMessage(chatId, "Bekor qilindi. Qaytadan boshlash uchun /start yozing.");
}

export async function handleMyShopCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  const { data: shop } = await db
    .from("shops")
    .select("id, name, slug, theme, category")
    .eq("telegram_owner_id", telegramUserId)
    .maybeSingle();

  if (!shop) {
    await sendMessage(chatId, "Sizda hali do'kon yo'q. Yaratish uchun /start yozing.");
    return;
  }

  const { data: channel } = await db
    .from("telegram_channels")
    .select("channel_title, channel_username")
    .eq("shop_id", shop.id)
    .maybeSingle();

  await sendMessage(
    chatId,
    `🛍 *${shop.name}*
Havola: ${publicShopUrl(shop.slug)}
Tema: ${shop.theme}
Kanal: ${channel ? channel.channel_title || channel.channel_username || "ulangan" : "❌ ulanmagan"}

Dashboard orqali boshqarish uchun ${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/login saytiga kiring va Sozlamalar > Telegram bo'limida ulanish kodini kiriting.`
  );
}

async function askShopName(chatId: number) {
  await sendMessage(chatId, "Do'kon nomini kiriting (masalan: *Nike House*).");
}

async function askSlug(chatId: number, suggestion: string) {
  await sendMessage(
    chatId,
    `Do'koningiz uchun manzil (slug) tanlang. Taklif: \`${suggestion}\`

Shu taklifni ishlatish uchun "${suggestion}" deb yozing, yoki boshqa variant kiriting (faqat lotin harflari, raqam va tire).`
  );
}

async function askCategory(chatId: number) {
  const rows = CATEGORIES.map((c) => [{ text: c, callback_data: `cat:${c}` }]);
  await sendMessage(chatId, "Do'kon kategoriyasini tanlang:", { replyMarkup: inlineKeyboard(rows) });
}

async function askTheme(chatId: number) {
  const rows = THEMES.map((t) => [{ text: t.label, callback_data: `theme:${t.id}` }]);
  await sendMessage(
    chatId,
    "Vizual temani tanlang:\n\n" + THEMES.map((t) => `*${t.label}* — ${t.description}`).join("\n"),
    { replyMarkup: inlineKeyboard(rows) }
  );
}

async function askSellerContact(chatId: number) {
  await sendMessage(
    chatId,
    "Xaridorlar buyurtma berish uchun murojaat qiladigan Telegram username'ingizni kiriting (masalan: @sellername)."
  );
}

async function finishOnboarding(db: SupabaseClient, chatId: number, telegramUserId: number, shopId: string, slug: string) {
  const code = randomCode(6);
  await db.from("channel_connect_codes").insert({
    shop_id: shopId,
    code,
    expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(), // 24h
  });

  await sendMessage(
    chatId,
    `✅ Do'koningiz tayyor!

🔗 ${publicShopUrl(slug)}

*Endi kanalni ulang:*
1. @${process.env.TELEGRAM_BOT_USERNAME || "Post2ShopBot"} ni kanalingizga *administrator* qilib qo'shing.
2. Kanalda ushbu xabarni post qiling: \`/connect ${code}\`
3. Bot tasdiqlagach, shu postni o'chirib tashlashingiz mumkin.

Shundan keyin kanalga joylagan har bir mahsulot posti avtomatik ravishda saytga qo'shiladi.

Eski postlarni qo'shish uchun ularni shu botga forward qiling.

*Web-dashboard orqali boshqarish:* ${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/login saytida ro'yxatdan o'ting, so'ng /link buyrug'ini yuboring — sizga bir martalik kod beriladi.`
  );

  await clearSession(db, telegramUserId);
}

export async function handleLinkCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  const { data: shop } = await db
    .from("shops")
    .select("id, name")
    .eq("telegram_owner_id", telegramUserId)
    .maybeSingle();

  if (!shop) {
    await sendMessage(chatId, "Sizda hali do'kon yo'q. Yaratish uchun /start yozing.");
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

${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/onboarding/link saytiga o'ting, saytga kiring (ro'yxatdan o'ting) va shu kodni kiriting. Kod 15 daqiqa amal qiladi.`
  );
}

export async function handleOnboardingMessage(db: SupabaseClient, message: TgMessage) {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.text) return;

  const session = await getSession(db, telegramUserId);
  const text = message.text.trim();

  switch (session.state) {
    case "awaiting_shop_name": {
      if (text.length < 2) {
        await sendMessage(chatId, "Iltimos, kamida 2 belgidan iborat nom kiriting.");
        return;
      }
      const suggestion = toSlug(text);
      await setSession(db, telegramUserId, {
        state: "awaiting_slug",
        data: { ...session.data, name: text, slug: suggestion },
      });
      await askSlug(chatId, suggestion);
      return;
    }
    case "awaiting_slug": {
      const candidate = toSlug(text);
      const { data: existing } = await db.from("shops").select("id").eq("slug", candidate).maybeSingle();
      if (existing) {
        await sendMessage(chatId, `"${candidate}" band. Boshqa variant kiriting.`);
        return;
      }
      await setSession(db, telegramUserId, {
        state: "awaiting_category",
        data: { ...session.data, slug: candidate },
      });
      await askCategory(chatId);
      return;
    }
    case "awaiting_seller_contact": {
      const handle = text.startsWith("@") ? text : `@${text}`;
      const data = { ...session.data, sellerContact: handle };

      const { data: shop, error } = await db
        .from("shops")
        .insert({
          name: data.name,
          slug: data.slug,
          category: data.category,
          theme: data.theme,
          telegram_owner_id: telegramUserId,
          telegram_username: handle,
        })
        .select("id, slug")
        .single();

      if (error || !shop) {
        await sendMessage(chatId, `Xatolik yuz berdi: ${error?.message ?? "noma'lum xato"}. Qaytadan /start bosing.`);
        await clearSession(db, telegramUserId);
        return;
      }

      await finishOnboarding(db, chatId, telegramUserId, shop.id, shop.slug);
      return;
    }
    default:
      await sendMessage(chatId, "Boshlash uchun /start yozing.");
  }
}

export async function handleOnboardingCallback(db: SupabaseClient, cb: TgCallbackQuery) {
  const telegramUserId = cb.from.id;
  const chatId = cb.message?.chat.id;
  if (!chatId || !cb.data) return;

  const session = await getSession(db, telegramUserId);

  if (cb.data === "create_shop") {
    await setSession(db, telegramUserId, { state: "awaiting_shop_name", data: {} });
    await askShopName(chatId);
    return;
  }

  if (cb.data.startsWith("cat:")) {
    const category = cb.data.slice(4);
    await setSession(db, telegramUserId, {
      state: "awaiting_theme",
      data: { ...session.data, category },
    });
    await askTheme(chatId);
    return;
  }

  if (cb.data.startsWith("theme:")) {
    const theme = cb.data.slice(6);
    await setSession(db, telegramUserId, {
      state: "awaiting_seller_contact",
      data: { ...session.data, theme },
    });
    await askSellerContact(chatId);
    return;
  }
}
