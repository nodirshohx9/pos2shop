import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getPublishedProducts, getShopBySlug, getShopCategories } from "@/lib/shop-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { trackEvent } from "@/lib/analytics";
import { ShopHeader } from "@/components/store/shop-header";
import { ShopFilters } from "@/components/store/shop-filters";
import { ProductCard } from "@/components/store/product-card";
import { getTheme } from "@/lib/themes";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ShopPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const { slug } = await params;
  const { q, category } = await searchParams;

  const shop = await getShopBySlug(slug);
  if (!shop) notFound();

  const [products, categories] = await Promise.all([
    getPublishedProducts(shop.id, { q, category }),
    getShopCategories(shop.id),
  ]);

  trackEvent(createAdminClient(), { shopId: shop.id, eventType: "shop_view" }).catch(() => {});

  const t = getTheme(shop.theme);

  return (
    <div className={cn("min-h-screen", t.page, t.font)}>
      <ShopHeader shop={shop} />
      <main className="mx-auto max-w-6xl px-4 py-8">
        {shop.description && <p className="mb-6 max-w-2xl text-sm text-neutral-500">{shop.description}</p>}

        <Suspense>
          <ShopFilters categories={categories} theme={shop.theme} />
        </Suspense>

        {products.length === 0 ? (
          <div className="mt-16 text-center text-neutral-400">
            <p>Hozircha mahsulotlar yo&apos;q.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} shopSlug={shop.slug} theme={shop.theme} />
            ))}
          </div>
        )}
      </main>
      <footer className="mx-auto max-w-6xl px-4 py-10 text-center text-xs text-neutral-400">
        {shop.name} · {new Date().getFullYear()}
      </footer>
    </div>
  );
}
