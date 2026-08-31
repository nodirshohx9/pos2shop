import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminOverview() {
  const db = createAdminClient();

  const [{ count: userCount }, { count: shopCount }, { count: productCount }, { count: channelCount }, { data: recentShops }] =
    await Promise.all([
      db.from("profiles").select("id", { count: "exact", head: true }),
      db.from("shops").select("id", { count: "exact", head: true }),
      db.from("products").select("id", { count: "exact", head: true }),
      db.from("telegram_channels").select("id", { count: "exact", head: true }).eq("status", "active"),
      db.from("shops").select("id, name, slug, plan, created_at").order("created_at", { ascending: false }).limit(10),
    ]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Admin overview</h1>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Metric label="Users" value={userCount ?? 0} />
        <Metric label="Shops" value={shopCount ?? 0} />
        <Metric label="Products" value={productCount ?? 0} />
        <Metric label="Active channels" value={channelCount ?? 0} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent shops</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-neutral-100">
            {(recentShops ?? []).map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                <Link href={`/admin/shops/${s.id}`} className="font-medium hover:underline">
                  {s.name}
                </Link>
                <span className="text-neutral-400">
                  {s.plan} · {formatDate(s.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
