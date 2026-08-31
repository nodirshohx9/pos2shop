import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatMoney } from "@/lib/utils";
import { publicShopUrl } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function AdminShopDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = createAdminClient();

  const { data: shop } = await db.from("shops").select("*").eq("id", id).maybeSingle();
  if (!shop) notFound();

  const [{ data: channel }, { data: products }] = await Promise.all([
    db.from("telegram_channels").select("*").eq("shop_id", id).maybeSingle(),
    db.from("products").select("id, name, price, currency, status, created_at").eq("shop_id", id).order("created_at", { ascending: false }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin" className="text-sm text-neutral-400 hover:underline">
          ← Admin
        </Link>
        <div className="mt-1 flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{shop.name}</h1>
          <Badge>{shop.plan}</Badge>
        </div>
        <Link href={publicShopUrl(shop.slug)} target="_blank" className="text-sm text-neutral-500 hover:underline">
          {publicShopUrl(shop.slug)}
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Shop info</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm text-neutral-600">
            <p>Category: {shop.category ?? "—"}</p>
            <p>Theme: {shop.theme}</p>
            <p>Telegram contact: {shop.telegram_username ?? "—"}</p>
            <p>Created: {formatDate(shop.created_at)}</p>
            <p>Product limit: {shop.product_limit}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Telegram channel</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm text-neutral-600">
            {channel ? (
              <>
                <p>Title: {channel.channel_title ?? "—"}</p>
                <p>Username: {channel.channel_username ?? "—"}</p>
                <p>Status: {channel.status}</p>
                <p>Connected: {formatDate(channel.connected_at)}</p>
              </>
            ) : (
              <p>Not connected.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Products ({products?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-neutral-100">
            {(products ?? []).map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                <span>{p.name}</span>
                <span className="text-neutral-400">
                  {formatMoney(p.price, p.currency)} · {p.status}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
