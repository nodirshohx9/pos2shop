"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { getTheme } from "@/lib/themes";
import { cn } from "@/lib/utils";

export function ShopFilters({
  categories,
  theme,
}: {
  categories: string[];
  theme: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [, startTransition] = useTransition();
  const t = getTheme(theme);
  const activeCategory = searchParams.get("category") ?? "";

  function pushParams(next: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && pushParams({ q })}
        onBlur={() => pushParams({ q })}
        placeholder="Mahsulot qidirish..."
        className="sm:max-w-xs"
      />
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => pushParams({ category: null })}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium border",
              !activeCategory ? t.button : "border-neutral-300 text-neutral-600"
            )}
          >
            Barchasi
          </button>
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => pushParams({ category: c })}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium border",
                activeCategory === c ? t.button : "border-neutral-300 text-neutral-600"
              )}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
