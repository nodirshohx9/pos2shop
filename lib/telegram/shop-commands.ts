import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage } from "./api";
import { publicShopUrl } from "@/lib/constants";

const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export async function handleMyShopsCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  const { data: shops } = await db
    .from("shops")
    .select("id, name, slug")
    .eq("telegram_owner_id", telegramUserId)
    .order("created_at", { ascending: false });

  if (!shops || shops.length === 0) {
    await sendMessage(chatId, "Sizda hali Telegram orqali ulangan do'kon yo'q. /start bosing.");
    return;
  }

  for (const shop of shops) {
    const { count } = await db
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("shop_id", shop.id);

    await sendMessage(chatId, `🛍 *${shop.name}*\n${count ?? 0} ta mahsulot`, {
      replyMarkup: inlineKeyboard([
        [
          { text: "🌐 Do'konni ochish", url: publicShopUrl(shop.slug) },
          { text: "📦 Mahsulotlar", callback_data: `shop:products:${shop.id}` },
        ],
        [{ text: "⚙️ Sozlamalar (dashboard)", url: `${APP_URL()}/dashboard/settings` }],
      ]),
    });
  }
}

export async function handleShopProductsCallback(db: SupabaseClient, shopId: string, chatId: number) {
  const { data: products } = await db
    .from("products")
    .select("id, name, price, currency, status, slug")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false })
    .limit(10);

  const { data: shop } = await db.from("shops").select("slug").eq("id", shopId).maybeSingle();

  if (!products || products.length === 0) {
    await sendMessage(chatId, "Bu do'konda hali mahsulot yo'q.");
    return;
  }

  await sendMessage(chatId, `Oxirgi ${products.length} ta mahsulot:`);

  for (const p of products) {
    const priceLine = p.price ? `${p.price.toLocaleString()} ${p.currency}` : "narx yo'q";
    await sendMessage(chatId, `*${p.name}*\n${priceLine} · ${p.status}`, {
      replyMarkup: inlineKeyboard([
        [
          { text: "🌐 Ko'rish", url: `${publicShopUrl(shop?.slug ?? "")}/${p.slug}` },
          { text: "✏️ Tahrirlash", callback_data: `product:editmenu:${p.id}` },
          {
            text: p.status === "published" ? "🙈 Yashirish" : "👁 Ko'rsatish",
            callback_data: `product:${p.status === "published" ? "hide" : "show"}:${p.id}`,
          },
        ],
      ]),
    });
  }
}

export async function handleProductsCommand(db: SupabaseClient, chatId: number, telegramUserId: number) {
  const { data: shops } = await db.from("shops").select("id, name").eq("telegram_owner_id", telegramUserId);

  if (!shops || shops.length === 0) {
    await sendMessage(chatId, "Sizda hali do'kon yo'q. /start bosing.");
    return;
  }

  if (shops.length === 1) {
    await handleShopProductsCallback(db, shops[0].id, chatId);
    return;
  }

  await sendMessage(chatId, "Qaysi do'kon?", {
    replyMarkup: inlineKeyboard(shops.map((s) => [{ text: s.name, callback_data: `shop:products:${s.id}` }])),
  });
}
