import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default async function OrdersPage() {
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const { data: clicks } = await supabase
    .from("analytics_events")
    .select("id, created_at, product_id, products(name)")
    .eq("shop_id", shop.id)
    .eq("event_type", "cta_click")
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Orders</h1>
        <p className="text-sm text-neutral-500">
          Post2Shop hozircha to&apos;liq buyurtma tizimini boshqarmaydi — xaridorlar &quot;Telegram orqali buyurtma&quot;
          tugmasi orqali to&apos;g&apos;ridan-to&apos;g&apos;ri sizga yozadi. Quyida shu tugma bosilgan &quot;lead&quot;lar
          ro&apos;yxati.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Telegram CTA clicks</CardTitle>
          <CardDescription>Eng so&apos;nggi 50 ta</CardDescription>
        </CardHeader>
        <CardContent>
          {!clicks || clicks.length === 0 ? (
            <p className="text-sm text-neutral-400">Hali hech kim buyurtma tugmasini bosmagan.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {clicks.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <span>{(c.products as unknown as { name: string } | null)?.name ?? "Shop page"}</span>
                  <span className="text-neutral-400">{formatDate(c.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
