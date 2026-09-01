"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { deleteProduct, toggleProductStatus, toggleStockStatus } from "@/app/dashboard/products/actions";
import type { Product } from "@/types";

export function ProductRowActions({ product }: { product: Product }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/dashboard/products/${product.id}/edit`}>
        <Button size="sm" variant="outline">
          🌐 Website
        </Button>
      </Link>
      <Link href={`/dashboard/products/${product.id}/telegram`}>
        <Button size="sm" variant="outline">
          📢 Telegram Post
        </Button>
      </Link>
      <Link href={`/dashboard/products/${product.id}/edit`}>
        <Button size="sm" variant="outline">
          ✏️ Edit
        </Button>
      </Link>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await toggleProductStatus(product.id, product.status === "published" ? "hidden" : "published");
            router.refresh();
          })
        }
      >
        {product.status === "published" ? "Hide" : "Publish"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await toggleStockStatus(product.id, product.stock_status === "in_stock" ? "out_of_stock" : "in_stock");
            router.refresh();
          })
        }
      >
        {product.stock_status === "in_stock" ? "Mark out of stock" : "Mark in stock"}
      </Button>
      {confirmingDelete ? (
        <Button
          size="sm"
          variant="destructive"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await deleteProduct(product.id);
              router.refresh();
            })
          }
        >
          Confirm delete
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setConfirmingDelete(true)}>
          🗑 Delete
        </Button>
      )}
    </div>
  );
}
