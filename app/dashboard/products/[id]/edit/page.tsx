import { notFound } from "next/navigation";
import Link from "next/link";
import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { ProductEditForm } from "@/components/dashboard/product-edit-form";
import type { Product } from "@/types";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("*, product_images(*)")
    .eq("id", id)
    .eq("shop_id", shop.id)
    .maybeSingle();

  if (!data) notFound();
  const product = data as Product;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/dashboard/products" className="text-sm text-neutral-400 hover:underline">
          ← Products
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{product.name}</h1>
        {product.raw_caption && (
          <details className="mt-2 text-xs text-neutral-400">
            <summary className="cursor-pointer">Original Telegram caption</summary>
            <pre className="mt-1 whitespace-pre-wrap rounded bg-neutral-100 p-2">{product.raw_caption}</pre>
          </details>
        )}
      </div>
      <ProductEditForm product={product} />
    </div>
  );
}
