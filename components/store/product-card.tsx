import Link from "next/link";
import Image from "next/image";
import type { Product, ProductImage } from "@/types";
import { getTheme } from "@/lib/themes";
import { formatMoney, cn } from "@/lib/utils";

export function ProductCard({
  product,
  shopSlug,
  theme,
}: {
  product: Product & { product_images?: ProductImage[] };
  shopSlug: string;
  theme: string;
}) {
  const t = getTheme(theme);
  const image = product.product_images?.[0]?.image_url;
  const hasDiscount = product.old_price && product.old_price > (product.price ?? 0);

  return (
    <Link href={`/shop/${shopSlug}/${product.slug}`} className={cn("group flex flex-col rounded-xl overflow-hidden", t.card)}>
      <div className={cn("relative aspect-square w-full overflow-hidden", t.cardImage)}>
        {image ? (
          <Image
            src={image}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            unoptimized
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-neutral-400">Rasm yo&apos;q</div>
        )}
        {product.stock_status === "out_of_stock" && (
          <span className="absolute left-2 top-2 rounded-full bg-neutral-900/80 px-2 py-0.5 text-[10px] font-medium text-white">
            Tugagan
          </span>
        )}
        {hasDiscount && (
          <span className={cn("absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-medium", t.badge)}>
            Chegirma
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1 p-3">
        <h3 className={cn("line-clamp-2", t.cardTitle)}>{product.name}</h3>
        <div className="flex items-baseline gap-2">
          <span className={t.price}>{formatMoney(product.price, product.currency)}</span>
          {hasDiscount && <span className={t.oldPrice}>{formatMoney(product.old_price, product.currency)}</span>}
        </div>
      </div>
    </Link>
  );
}
