import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { publicShopUrl } from "@/lib/constants";
import { t, type Lang } from "./i18n";
import { timed } from "./perf";

const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export async function handleMyShopsCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: shops } = await timed(
    "db:myShops",
    db.from("shops").select("id, name, slug").eq("telegram_owner_id", telegramUserId).order("created_at", { ascending: false })
  );

  if (!shops || shops.length === 0) {
    await sendMessage(chatId, t(lang, "shops.none"));
    return;
  }

  // Independent count queries — run in parallel instead of one DB round
  // trip per shop.
  const counts = await timed(
    "db:myShopsCounts",
    Promise.all(
      shops.map((shop: { id: string }) => db.from("products").select("id", { count: "exact", head: true }).eq("shop_id", shop.id))
    )
  );

  for (let i = 0; i < shops.length; i++) {
    const shop = shops[i];
    const count = counts[i].count;
    await sendMessage(chatId, `🛍 *${shop.name}*\n${t(lang, "shops.productCount", count ?? 0)}`, {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "shops.openShopBtn"), url: publicShopUrl(shop.slug) },
          { text: t(lang, "shops.productsBtn"), callback_data: `shop:products:${shop.id}` },
        ],
        [{ text: t(lang, "shops.settingsBtn"), url: `${APP_URL()}/dashboard/settings` }],
      ]),
    });
  }
}

export async function handleShopProductsCallback(db: SupabaseClient, shopId: string, chatId: number, lang: Lang) {
  // Independent lookups — run in parallel.
  const [{ data: products }, { data: shop }] = await timed(
    "db:shopProducts",
    Promise.all([
      db
        .from("products")
        .select("id, name, price, currency, status, slug")
        .eq("shop_id", shopId)
        .order("created_at", { ascending: false })
        .limit(10),
      db.from("shops").select("slug").eq("id", shopId).maybeSingle(),
    ])
  );

  if (!products || products.length === 0) {
    await sendMessage(chatId, t(lang, "shops.noProducts"));
    return;
  }

  await sendMessage(chatId, t(lang, "shops.recentProducts", products.length));

  for (const p of products) {
    const priceLine = p.price ? `${p.price.toLocaleString()} ${p.currency}` : t(lang, "productCard.noPrice");
    await sendMessage(chatId, `*${p.name}*\n${priceLine} · ${p.status}`, {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "productCard.viewBtn"), url: `${publicShopUrl(shop?.slug ?? "")}/${p.slug}` },
          { text: t(lang, "productCard.editBtn"), callback_data: `product:editmenu:${p.id}` },
          {
            text: p.status === "published" ? t(lang, "productCard.hideBtn") : t(lang, "productCard.showBtn"),
            callback_data: `product:${p.status === "published" ? "hide" : "show"}:${p.id}`,
          },
        ],
      ]),
    });
  }
}

export async function handleProductsCommand(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: shops } = await timed(
    "db:productsShopLookup",
    db.from("shops").select("id, name").eq("telegram_owner_id", telegramUserId)
  );

  if (!shops || shops.length === 0) {
    await sendMessage(chatId, t(lang, "shops.none"));
    return;
  }

  if (shops.length === 1) {
    await handleShopProductsCallback(db, shops[0].id, chatId, lang);
    return;
  }

  await sendMessage(chatId, t(lang, "shops.whichShop"), {
    replyMarkup: inlineKeyboard(shops.map((s) => [{ text: s.name, callback_data: `shop:products:${s.id}` }])),
  });
}
