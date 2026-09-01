import { notFound } from "next/navigation";
import Link from "next/link";
import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { ProductEditForm } from "@/components/dashboard/product-edit-form";
import { WebsiteCopyPanel } from "@/components/dashboard/website-copy-panel";
import type { GeneratedWebsite, Product } from "@/types";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const [{ data }, { data: website }] = await Promise.all([
    supabase.from("products").select("*, product_images(*)").eq("id", id).eq("shop_id", shop.id).maybeSingle(),
    supabase.from("generated_websites").select("*").eq("product_id", id).maybeSingle(),
  ]);

  if (!data) notFound();
  const product = data as Product;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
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
        <Link href={`/dashboard/products/${product.id}/telegram`}>
          <button className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-50">
            📢 Telegram Post →
          </button>
        </Link>
      </div>

      <ProductEditForm product={product} />

      <WebsiteCopyPanel
        productId={product.id}
        shopSlug={shop.slug}
        productSlug={product.slug}
        isPublished={product.status === "published"}
        website={website as GeneratedWebsite | null}
      />
    </div>
  );
}
