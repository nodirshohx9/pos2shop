"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import type { ProductImage } from "@/types";

export function ProductGallery({ images, name, bg }: { images: ProductImage[]; name: string; bg: string }) {
  const [active, setActive] = useState(0);
  const sorted = [...images].sort((a, b) => a.sort_order - b.sort_order);

  if (sorted.length === 0) {
    return (
      <div className={cn("flex aspect-square w-full items-center justify-center rounded-xl text-sm text-neutral-400", bg)}>
        Rasm yo&apos;q
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("relative aspect-square w-full overflow-hidden rounded-xl", bg)}>
        <Image src={sorted[active].image_url} alt={name} fill className="object-cover" unoptimized />
      </div>
      {sorted.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {sorted.map((img, i) => (
            <button
              key={img.id}
              onClick={() => setActive(i)}
              className={cn(
                "relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2",
                i === active ? "border-neutral-900" : "border-transparent"
              )}
            >
              <Image src={img.image_url} alt="" fill className="object-cover" unoptimized />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
