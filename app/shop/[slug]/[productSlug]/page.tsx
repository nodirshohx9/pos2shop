import { notFound } from "next/navigation";
import Link from "next/link";
import { getGeneratedWebsite, getProductBySlug, getShopBySlug } from "@/lib/shop-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { trackEvent } from "@/lib/analytics";
import { ShopHeader } from "@/components/store/shop-header";
import { ProductGallery } from "@/components/store/product-gallery";
import { OrderButton } from "@/components/store/order-button";
import { getTheme } from "@/lib/themes";
import { formatMoney, cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string; productSlug: string }>;
}) {
  const { slug, productSlug } = await params;
  const shop = await getShopBySlug(slug);
  if (!shop) notFound();

  const product = await getProductBySlug(shop.id, productSlug);
  if (!product || product.status !== "published") notFound();

  trackEvent(createAdminClient(), { shopId: shop.id, productId: product.id, eventType: "product_view" }).catch(() => {});

  const website = await getGeneratedWebsite(product.id);

  const t = getTheme(shop.theme);
  const hasDiscount = product.old_price && product.old_price > (product.price ?? 0);
  const contact = product.seller_contact || shop.telegram_username || shop.order_url;

  return (
    <div className={cn("min-h-screen", t.page, t.font)}>
      <ShopHeader shop={shop} />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Link href={`/shop/${shop.slug}`} className="mb-6 inline-block text-sm text-neutral-400 hover:underline">
          ← {shop.name}
        </Link>

        <div className="grid gap-8 md:grid-cols-2">
          <ProductGallery images={product.product_images ?? []} name={product.name} bg={t.cardImage} />

          <div className="flex flex-col gap-5">
            <div>
              <h1 className="text-2xl font-semibold">{website?.headline || product.name}</h1>
              {website?.tagline && <p className="mt-1 text-sm text-neutral-400">{website.tagline}</p>}
              {!website?.tagline && product.category && <p className="mt-1 text-sm text-neutral-400">{product.category}</p>}
            </div>

            <div className="flex items-baseline gap-3">
              <span className={cn("text-2xl", t.price)}>{formatMoney(product.price, product.currency)}</span>
              {hasDiscount && <span className={t.oldPrice}>{formatMoney(product.old_price, product.currency)}</span>}
            </div>

            {product.stock_status === "out_of_stock" && (
              <span className="w-fit rounded-full bg-neutral-900/10 px-3 py-1 text-xs font-medium">Tugagan</span>
            )}

            {(website?.description || product.description) && (
              <p className="whitespace-pre-line text-sm leading-relaxed text-neutral-500">
                {website?.description || product.description}
              </p>
            )}

            {website && website.features.length > 0 && (
              <ul className="flex flex-col gap-1.5 text-sm">
                {website.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className={t.accentText}>✓</span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            )}

            {product.sizes.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-400">O&apos;lchamlar</p>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((s) => (
                    <span key={s} className="rounded-md border border-neutral-300 px-3 py-1 text-sm">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {product.colors.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-400">Ranglar</p>
                <div className="flex flex-wrap gap-2">
                  {product.colors.map((c) => (
                    <span key={c} className="rounded-md border border-neutral-300 px-3 py-1 text-sm">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(website?.delivery_section || product.delivery_info) && (
              <div className="rounded-lg bg-neutral-500/5 p-3 text-sm">🚚 {website?.delivery_section || product.delivery_info}</div>
            )}

            <OrderButton
              shopId={shop.id}
              productId={product.id}
              contactOrUrl={contact}
              className={t.button}
              label={product.cta_text || website?.cta_text || (shop.order_url ? "Buyurtma berish" : "Telegram orqali buyurtma")}
            />
          </div>
        </div>

        {website && website.faq.length > 0 && (
          <div className="mt-12 max-w-2xl">
            <h2 className="mb-4 text-lg font-semibold">FAQ</h2>
            <div className="flex flex-col gap-4">
              {website.faq.map((f, i) => (
                <div key={i}>
                  <p className="text-sm font-medium">{f.question}</p>
                  <p className="mt-1 text-sm text-neutral-500">{f.answer}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
