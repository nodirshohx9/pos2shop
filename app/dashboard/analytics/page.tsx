import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { getShopAnalytics } from "@/lib/analytics";
import { getPlanLimits } from "@/lib/plans";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default async function AnalyticsPage() {
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const analytics = await getShopAnalytics(supabase, shop.id);
  const limits = getPlanLimits(shop.plan);

  const conversion = analytics.productViews > 0 ? ((analytics.ctaClicks / analytics.productViews) * 100).toFixed(1) : "0";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Analytics</h1>
        <p className="text-sm text-neutral-500">
          {limits.analytics === "advanced" ? "Advanced analytics" : "Basic analytics"} — shop views, product views, and
          Telegram CTA clicks.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Metric label="Shop views" value={analytics.shopViews} />
        <Metric label="Product views" value={analytics.productViews} />
        <Metric label="Telegram clicks" value={analytics.ctaClicks} />
        <Metric label="View → click rate" value={`${conversion}%`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Most viewed products</CardTitle>
          <CardDescription>All-time</CardDescription>
        </CardHeader>
        <CardContent>
          {analytics.topProducts.length === 0 ? (
            <p className="text-sm text-neutral-400">No data yet.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {analytics.topProducts.map((p, i) => (
                <li key={p.productId} className="flex items-center justify-between py-2 text-sm">
                  <span>
                    {i + 1}. {p.name}
                  </span>
                  <span className="text-neutral-400">{p.views} views</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {limits.analytics !== "advanced" && (
        <p className="text-xs text-neutral-400">
          Upgrade to Business for advanced analytics (traffic sources, time-series charts, export).
        </p>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
