"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteProductImage, updateProduct } from "@/app/dashboard/products/actions";
import type { Product } from "@/types";

export function ProductEditForm({ product }: { product: Product }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description ?? "");
  const [price, setPrice] = useState(product.price?.toString() ?? "");
  const [oldPrice, setOldPrice] = useState(product.old_price?.toString() ?? "");
  const [currency, setCurrency] = useState(product.currency);
  const [category, setCategory] = useState(product.category ?? "");
  const [sizes, setSizes] = useState(product.sizes.join(", "));
  const [colors, setColors] = useState(product.colors.join(", "));
  const [deliveryInfo, setDeliveryInfo] = useState(product.delivery_info ?? "");
  const [sellerContact, setSellerContact] = useState(product.seller_contact ?? "");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    startTransition(async () => {
      await updateProduct({
        id: product.id,
        name,
        description: description || null,
        price: price ? Number(price) : null,
        oldPrice: oldPrice ? Number(oldPrice) : null,
        currency,
        category: category || null,
        sizes: sizes.split(",").map((s) => s.trim()).filter(Boolean),
        colors: colors.split(",").map((c) => c.trim()).filter(Boolean),
        deliveryInfo: deliveryInfo || null,
        sellerContact: sellerContact || null,
      });
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-8 md:grid-cols-[2fr_1fr]">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Price">
            <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Old price">
            <Input type="number" value={oldPrice} onChange={(e) => setOldPrice(e.target.value)} />
          </Field>
          <Field label="Currency">
            <Input value={currency} onChange={(e) => setCurrency(e.target.value)} />
          </Field>
        </div>
        <Field label="Category">
          <Input value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sizes (comma separated)">
            <Input value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="40, 41, 42" />
          </Field>
          <Field label="Colors (comma separated)">
            <Input value={colors} onChange={(e) => setColors(e.target.value)} placeholder="Black, White" />
          </Field>
        </div>
        <Field label="Delivery info">
          <Input value={deliveryInfo} onChange={(e) => setDeliveryInfo(e.target.value)} />
        </Field>
        <Field label="Seller contact (Telegram @username)">
          <Input value={sellerContact} onChange={(e) => setSellerContact(e.target.value)} placeholder="@sellername" />
        </Field>

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save changes"}
          </Button>
          {saved && !pending && <span className="text-sm text-green-700">Saved ✓</span>}
        </div>
      </form>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-neutral-700">Images</h3>
        {(product.product_images ?? []).length === 0 && (
          <p className="text-sm text-neutral-400">No images. Telegram posts with photos attach automatically.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {(product.product_images ?? [])
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((img) => (
              <div key={img.id} className="group relative aspect-square overflow-hidden rounded-lg border border-neutral-200">
                <Image src={img.image_url} alt="" fill className="object-cover" unoptimized />
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      await deleteProductImage(product.id, img.id);
                      router.refresh();
                    })
                  }
                  className="absolute right-1 top-1 hidden rounded-full bg-black/70 px-2 py-0.5 text-xs text-white group-hover:block"
                >
                  Remove
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
