import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalyticsEventType } from "@/types";

export async function trackEvent(
  db: SupabaseClient,
  params: { shopId: string; productId?: string | null; eventType: AnalyticsEventType; meta?: Record<string, unknown> }
) {
  // Analytics is best-effort — never let a tracking failure break the page.
  try {
    await db.from("analytics_events").insert({
      shop_id: params.shopId,
      product_id: params.productId ?? null,
      event_type: params.eventType,
      meta: params.meta ?? null,
    });
  } catch (err) {
    console.error("trackEvent failed", err);
  }
}

export interface ShopAnalyticsSummary {
  shopViews: number;
  productViews: number;
  ctaClicks: number;
  topProducts: { productId: string; name: string; views: number }[];
}

export async function getShopAnalytics(db: SupabaseClient, shopId: string): Promise<ShopAnalyticsSummary> {
  const { data: events } = await db
    .from("analytics_events")
    .select("event_type, product_id")
    .eq("shop_id", shopId);

  const rows = events ?? [];
  const shopViews = rows.filter((r) => r.event_type === "shop_view").length;
  const productViews = rows.filter((r) => r.event_type === "product_view").length;
  const ctaClicks = rows.filter((r) => r.event_type === "cta_click").length;

  const viewCounts = new Map<string, number>();
  for (const r of rows) {
    if (r.event_type === "product_view" && r.product_id) {
      viewCounts.set(r.product_id, (viewCounts.get(r.product_id) ?? 0) + 1);
    }
  }

  const topIds = Array.from(viewCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id]) => id);

  let topProducts: ShopAnalyticsSummary["topProducts"] = [];
  if (topIds.length > 0) {
    const { data: products } = await db.from("products").select("id, name").in("id", topIds);
    topProducts = topIds.map((id) => ({
      productId: id,
      name: products?.find((p) => p.id === id)?.name ?? "—",
      views: viewCounts.get(id) ?? 0,
    }));
  }

  return { shopViews, productViews, ctaClicks, topProducts };
}
