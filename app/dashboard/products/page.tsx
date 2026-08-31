import Image from "next/image";
import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { ProductRowActions } from "@/components/dashboard/product-row-actions";
import type { Product } from "@/types";

export default async function ProductsPage() {
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("*, product_images(*)")
    .eq("shop_id", shop.id)
    .order("created_at", { ascending: false });

  const products = (data as Product[]) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Products</h1>
        <span className="text-sm text-neutral-500">{products.length} total</span>
      </div>

      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-500">
          Hali mahsulot yo&apos;q. Telegram kanalingizga mahsulot posting — bu yerda avtomatik paydo bo&apos;ladi. Yoki{" "}
          <a href="/dev/mock-telegram" className="underline">
            dev simulyator
          </a>{" "}
          orqali sinab ko&apos;ring.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-400">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="flex items-center gap-3 px-4 py-3">
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                      {p.product_images?.[0] && (
                        <Image src={p.product_images[0].image_url} alt="" fill className="object-cover" unoptimized />
                      )}
                    </div>
                    <span className="font-medium">{p.name}</span>
                  </td>
                  <td className="px-4 py-3">{formatMoney(p.price, p.currency)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <Badge variant={p.status === "published" ? "success" : p.status === "hidden" ? "secondary" : "outline"}>
                        {p.status}
                      </Badge>
                      {p.stock_status === "out_of_stock" && <Badge variant="warning">out of stock</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-3 capitalize text-neutral-500">{p.source}</td>
                  <td className="px-4 py-3 text-neutral-500">{formatDate(p.created_at)}</td>
                  <td className="px-4 py-3">
                    <ProductRowActions product={p} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
