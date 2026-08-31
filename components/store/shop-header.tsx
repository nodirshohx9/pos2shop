import Image from "next/image";
import Link from "next/link";
import type { Shop } from "@/types";
import { getTheme } from "@/lib/themes";
import { getPlanLimits } from "@/lib/plans";
import { cn } from "@/lib/utils";

export function ShopHeader({ shop }: { shop: Shop }) {
  const t = getTheme(shop.theme);
  const showBranding = getPlanLimits(shop.plan).branding;

  return (
    <header className={cn(t.header)}>
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-5">
        <Link href={`/shop/${shop.slug}`} className="flex items-center gap-3">
          {shop.logo_url ? (
            <Image
              src={shop.logo_url}
              alt={shop.name}
              width={48}
              height={48}
              className="h-12 w-12 rounded-full object-cover"
              unoptimized
            />
          ) : (
            <div className={cn("flex h-12 w-12 items-center justify-center rounded-full text-lg font-bold", t.badge)}>
              {shop.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className={t.headerTitle}>{shop.name}</h1>
            {shop.category && <p className={t.headerSubtitle}>{shop.category}</p>}
          </div>
        </Link>
        {showBranding && (
          <span className="ml-auto text-xs text-neutral-400">
            Powered by <span className="font-semibold">Post2Shop</span>
          </span>
        )}
      </div>
    </header>
  );
}
