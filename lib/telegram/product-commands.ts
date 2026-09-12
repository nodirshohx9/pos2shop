import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { productAddedMessage, missingFieldQuestion } from "./product-format";
import { t, type Lang } from "./i18n";
import type { TgMessage } from "./types";

async function loadOwnedProduct(db: SupabaseClient, productId: string, telegramUserId: number) {
  const { data: product } = await db
    .from("products")
    .select("*, shops!inner(slug, telegram_owner_id)")
    .eq("id", productId)
    .maybeSingle();

  if (!product) return null;
  const shop = product.shops as unknown as { slug: string; telegram_owner_id: number | null };
  if (shop.telegram_owner_id !== telegramUserId) return null;
  return { product, shopSlug: shop.slug };
}

export async function handleProductEditMenu(db: SupabaseClient, productId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const owned = await loadOwnedProduct(db, productId, telegramUserId);
  if (!owned) {
    await sendMessage(chatId, t(lang, "product.notFound"));
    return;
  }

  await sendMessage(chatId, t(lang, "product.editMenuTitle", owned.product.name), {
    parseMode: null,
    replyMarkup: inlineKeyboard([
      [
        { text: t(lang, "product.field.name"), callback_data: `editfield:name:${productId}` },
        { text: t(lang, "product.field.price"), callback_data: `editfield:price:${productId}` },
      ],
      [
        { text: t(lang, "product.field.description"), callback_data: `editfield:description:${productId}` },
        { text: t(lang, "product.field.availability"), callback_data: `editfield:availability:${productId}` },
      ],
    ]),
  });
}

export async function handleEditFieldCallback(
  db: SupabaseClient,
  field: "name" | "price" | "description" | "availability",
  productId: string,
  chatId: number,
  telegramUserId: number,
  lang: Lang
) {
  const owned = await loadOwnedProduct(db, productId, telegramUserId);
  if (!owned) {
    await sendMessage(chatId, t(lang, "product.notFound"));
    return;
  }

  if (field === "availability") {
    await sendMessage(chatId, t(lang, "product.chooseAvailability"), {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "product.inStockBtn"), callback_data: `setavail:in_stock:${productId}` },
          { text: t(lang, "product.outOfStockBtn"), callback_data: `setavail:out_of_stock:${productId}` },
        ],
      ]),
    });
    return;
  }

  const prompts: Record<typeof field, string> = {
    name: t(lang, "product.promptName"),
    price: t(lang, "product.promptPrice"),
    description: t(lang, "product.promptDescription"),
  };

  await setSession(db, telegramUserId, { state: "awaiting_product_field", data: { productId, field } });
  await sendMessage(chatId, prompts[field]);
}

export async function handleSetAvailabilityCallback(
  db: SupabaseClient,
  stockStatus: "in_stock" | "out_of_stock",
  productId: string,
  chatId: number,
  telegramUserId: number,
  lang: Lang
) {
  const owned = await loadOwnedProduct(db, productId, telegramUserId);
  if (!owned) {
    await sendMessage(chatId, t(lang, "product.notFound"));
    return;
  }
  await db.from("products").update({ stock_status: stockStatus }).eq("id", productId);
  await sendMessage(chatId, stockStatus === "in_stock" ? t(lang, "product.markedInStock") : t(lang, "product.markedOutOfStock"));
}

export async function handleProductVisibilityCallback(
  db: SupabaseClient,
  action: "hide" | "show",
  productId: string,
  chatId: number,
  telegramUserId: number,
  lang: Lang
) {
  const owned = await loadOwnedProduct(db, productId, telegramUserId);
  if (!owned) {
    await sendMessage(chatId, t(lang, "product.notFound"));
    return;
  }
  await db.from("products").update({ status: action === "hide" ? "hidden" : "published" }).eq("id", productId);
  await sendMessage(chatId, action === "hide" ? t(lang, "product.hidden") : t(lang, "product.shown"));
}

/** Handles the seller's text reply while editing a product field. */
export async function handleProductFieldReply(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.text) return false;

  const session = await getSession(db, telegramUserId);
  if (session.state !== "awaiting_product_field" || !session.data.productId || !session.data.field) return false;

  const { productId, field } = session.data;
  const owned = await loadOwnedProduct(db, productId, telegramUserId);
  if (!owned) {
    await clearSession(db, telegramUserId);
    await sendMessage(chatId, t(lang, "product.notFound"));
    return true;
  }

  const value = message.text.trim();
  const update: Record<string, unknown> = {};

  if (field === "price") {
    const num = Number(value.replace(/[^\d]/g, ""));
    if (!num) {
      await sendMessage(chatId, t(lang, "product.invalidPrice"));
      return true;
    }
    update.price = num;
  } else if (field === "name") {
    if (value.length < 2) {
      await sendMessage(chatId, t(lang, "connect.nameTooShort"));
      return true;
    }
    update.name = value;
  } else if (field === "description") {
    update.description = value;
  }

  await db.from("products").update(update).eq("id", productId);
  const { data: updated } = await db.from("products").select("*").eq("id", productId).single();

  // Chain straight into asking for the name if it's still the placeholder —
  // covers the case where a channel post had an image but no usable caption
  // (name AND price both missing), without asking two questions at once.
  if (field === "price" && updated?.name === "Untitled product") {
    await setSession(db, telegramUserId, { state: "awaiting_product_field", data: { productId, field: "name" } });
    await sendMessage(chatId, `${t(lang, "product.priceSavedThenAskName")}\n\n${missingFieldQuestion("name", lang)}`);
    return true;
  }

  await clearSession(db, telegramUserId);
  const card = productAddedMessage(updated, owned.shopSlug, lang);
  await sendMessage(chatId, `${t(lang, "product.updated")}\n\n${card.text}`, { replyMarkup: card.keyboard });
  return true;
}
