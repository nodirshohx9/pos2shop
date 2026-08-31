import Link from "next/link";
import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { getShopAnalytics } from "@/lib/analytics";
import { getPlanLimits } from "@/lib/plans";
import { publicShopUrl } from "@/lib/constants";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function DashboardOverview() {
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const { count: productCount } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("shop_id", shop.id);

  const { count: channelCount } = await supabase
    .from("telegram_channels")
    .select("id", { count: "exact", head: true })
    .eq("shop_id", shop.id)
    .eq("status", "active");

  const analytics = await getShopAnalytics(supabase, shop.id);
  const limits = getPlanLimits(shop.plan);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{shop.name}</h1>
          <Link href={publicShopUrl(shop.slug)} target="_blank" className="text-sm text-neutral-500 hover:underline">
            {publicShopUrl(shop.slug)}
          </Link>
        </div>
        <Badge variant={shop.plan === "free" ? "secondary" : "success"}>{limits.label} plan</Badge>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Products" value={`${productCount ?? 0}${limits.maxProducts !== Infinity ? ` / ${limits.maxProducts}` : ""}`} />
        <StatCard label="Shop views" value={analytics.shopViews} />
        <StatCard label="Product views" value={analytics.productViews} />
        <StatCard label="Telegram clicks" value={analytics.ctaClicks} />
      </div>

      {!channelCount && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-sm font-medium text-amber-900">Telegram kanal ulanmagan</p>
              <p className="text-sm text-amber-700">Mahsulotlar avtomatik qo&apos;shilishi uchun kanalni ulang.</p>
            </div>
            <Link href="/dashboard/telegram" className="text-sm font-medium text-amber-900 underline">
              Ulash →
            </Link>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Eng ko&apos;p ko&apos;rilgan mahsulotlar</CardTitle>
          <CardDescription>Oxirgi voqealar asosida</CardDescription>
        </CardHeader>
        <CardContent>
          {analytics.topProducts.length === 0 ? (
            <p className="text-sm text-neutral-400">Hali ma&apos;lumot yo&apos;q.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {analytics.topProducts.map((p) => (
                <li key={p.productId} className="flex items-center justify-between py-2 text-sm">
                  <span>{p.name}</span>
                  <span className="text-neutral-400">{p.views} views</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
