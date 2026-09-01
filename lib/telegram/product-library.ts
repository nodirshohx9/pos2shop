import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage, sendPhoto } from "./api";
import { generateAndSaveWebsiteCopy } from "@/lib/ai/website-generator";
import { generateTelegramPost } from "./post-generation";
import { publicProductUrl, TELEGRAM_POST_STYLES } from "@/lib/constants";
import { setSession } from "./session";
import { t, type Lang } from "./i18n";
import type { Product, TelegramPostStyle } from "@/types";

/**
 * "🛍 My Products" — a reusable product library so a seller never has to
 * re-enter the same product twice: [🌐 Website] [📢 Telegram Post] [✏️ Edit]
 * [🗑 Delete] per product, exactly matching /dashboard/products.
 */
export async function handleMyProductsCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: shops } = await db.from("shops").select("id").eq("telegram_owner_id", telegramUserId);
  if (!shops || shops.length === 0) {
    await sendMessage(chatId, t(lang, "shops.none"));
    return;
  }
  const shopIds = shops.map((s) => s.id);

  const { data: products } = await db
    .from("products")
    .select("id, name, price, currency, status, slug, shop_id")
    .in("shop_id", shopIds)
    .order("created_at", { ascending: false })
    .limit(10);

  if (!products || products.length === 0) {
    await sendMessage(chatId, t(lang, "library.none"));
    return;
  }

  for (const p of products) {
    const priceLine = p.price ? `${p.price.toLocaleString()} ${p.currency}` : t(lang, "productCard.noPrice");
    await sendMessage(chatId, `*${p.name}*\n${priceLine}`, {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "library.websiteBtn"), callback_data: `product:genwebsite:${p.id}` },
          { text: t(lang, "library.telegramBtn"), callback_data: `product:gentelegram:${p.id}` },
        ],
        [
          { text: t(lang, "productCard.editBtn"), callback_data: `product:editmenu:${p.id}` },
          { text: t(lang, "library.deleteBtn"), callback_data: `product:askdelete:${p.id}` },
        ],
      ]),
    });
  }
}

async function loadOwnedProduct(db: SupabaseClient, productId: string, telegramUserId: number): Promise<Product | null> {
  const { data } = await db.from("products").select("*, product_images(*), shops!inner(telegram_owner_id)").eq("id", productId).maybeSingle();
  if (!data) return null;
  const owner = (data.shops as unknown as { telegram_owner_id: number | null }).telegram_owner_id;
  if (owner !== telegramUserId) return null;
  return data as Product;
}

/** "🌐 Website" on a saved product — generates (if needed) and publishes the public product page. */
export async function handleGenerateWebsiteCallback(db: SupabaseClient, productId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const product = await loadOwnedProduct(db, productId, telegramUserId);
  if (!product) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }

  await sendMessage(chatId, t(lang, "library.generatingWebsite"));
  await generateAndSaveWebsiteCopy(db, product, "universal");
  await db.from("products").update({ status: "published" }).eq("id", productId);

  const { data: shop } = await db.from("shops").select("slug").eq("id", product.shop_id).maybeSingle();
  const url = shop ? publicProductUrl(shop.slug, product.slug) : "";
  await sendMessage(chatId, t(lang, "library.websiteReady", url));
}

/** "📢 Telegram Post" on a saved product — skips straight to the style picker using saved fields. */
export async function handleGenerateTelegramFromProduct(db: SupabaseClient, productId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const product = await loadOwnedProduct(db, productId, telegramUserId);
  if (!product) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }
  await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { productId } } });
  await sendMessage(chatId, t(lang, "composer.chooseStyle"), {
    replyMarkup: inlineKeyboard(
      TELEGRAM_POST_STYLES.map((s) => [{ text: `${s.emoji} ${s.label}`, callback_data: `library:style:${productId}:${s.id}` }])
    ),
  });
}

export async function handleLibraryStyleCallback(db: SupabaseClient, productId: string, style: TelegramPostStyle, chatId: number, telegramUserId: number, lang: Lang) {
  const product = await loadOwnedProduct(db, productId, telegramUserId);
  if (!product) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }
  await sendMessage(chatId, t(lang, "composer.generating"));
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const post = await generateTelegramPost(db, product, style, lang, appUrl);

  const buttons = inlineKeyboard([
    [{ text: t(lang, "composer.sendToChannelBtn"), callback_data: `post:send:${post.id}` }],
    [
      { text: t(lang, "composer.editBtn"), callback_data: `post:editmenu:${post.id}` },
      { text: t(lang, "composer.regenerateBtn"), callback_data: `post:regen:${post.id}` },
    ],
    [
      { text: t(lang, "composer.changeStyleBtn"), callback_data: `post:restyle:${post.id}` },
      { text: t(lang, "composer.cancelBtn"), callback_data: `post:cancel:${post.id}` },
    ],
  ]);

  if (post.preview_image_url) await sendPhoto(chatId, post.preview_image_url, { caption: post.caption, replyMarkup: buttons });
  else await sendMessage(chatId, post.caption, { replyMarkup: buttons });
}

export async function handleAskDeleteCallback(db: SupabaseClient, productId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const product = await loadOwnedProduct(db, productId, telegramUserId);
  if (!product) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }
  await sendMessage(chatId, t(lang, "library.confirmDelete"), {
    replyMarkup: inlineKeyboard([[{ text: t(lang, "library.confirmDeleteBtn"), callback_data: `product:delete:${productId}` }]]),
  });
}

export async function handleDeleteCallback(db: SupabaseClient, productId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const product = await loadOwnedProduct(db, productId, telegramUserId);
  if (!product) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }
  await db.from("products").delete().eq("id", productId);
  await sendMessage(chatId, t(lang, "library.deleted"));
}
