"use client";

import { useActionState, useState } from "react";
import { createProduct, type CreateProductState } from "@/app/create/actions";
import { ProductImageUploader } from "./product-image-uploader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CATEGORIES } from "@/lib/constants";

const initialState: CreateProductState = { error: null };

export function ProductForm({ primaryOutput }: { primaryOutput: "website" | "telegram" }) {
  const [state, formAction, pending] = useActionState(createProduct, initialState);
  const [images, setImages] = useState<string[]>([]);
  const [pendingOutput, setPendingOutput] = useState<string | null>(null);

  function handleSubmitClick(output: string) {
    setPendingOutput(output);
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="images" value={images.join(",")} />

      <div className="flex flex-col gap-1.5">
        <Label>Product images *</Label>
        <ProductImageUploader onChange={setImages} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="name">Product name *</Label>
          <Input id="name" name="name" required placeholder="Nike Air Max" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="brandName">Brand / store name</Label>
          <Input id="brandName" name="brandName" placeholder="Nike House" />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="price">Price *</Label>
          <Input id="price" name="price" type="number" required placeholder="750000" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="oldPrice">Old price</Label>
          <Input id="oldPrice" name="oldPrice" type="number" placeholder="900000" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="currency">Currency</Label>
          <Select id="currency" name="currency" defaultValue="UZS">
            <option value="UZS">UZS</option>
            <option value="USD">USD</option>
            <option value="RUB">RUB</option>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="description">Short product information</Label>
        <Textarea id="description" name="description" rows={3} placeholder="Original sneakers, sizes 40–44." />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="category">Category</Label>
          <Select id="category" name="category" defaultValue="">
            <option value="">—</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ctaText">CTA text</Label>
          <Input id="ctaText" name="ctaText" placeholder="Buyurtma berish" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sizes">Sizes (comma separated)</Label>
          <Input id="sizes" name="sizes" placeholder="40, 41, 42, 43, 44" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="colors">Colors (comma separated)</Label>
          <Input id="colors" name="colors" placeholder="Black, White" />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="deliveryInfo">Delivery information</Label>
        <Input id="deliveryInfo" name="deliveryInfo" placeholder="Toshkent bo'ylab yetkazib berish mavjud" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="paymentInfo">Payment information</Label>
        <Input id="paymentInfo" name="paymentInfo" placeholder="Naqd yoki karta orqali to'lov" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="telegramUsername">Telegram username</Label>
          <Input id="telegramUsername" name="telegramUsername" placeholder="@sellername" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="phone">Phone number</Label>
          <Input id="phone" name="phone" placeholder="+998 90 123 45 67" />
        </div>
      </div>

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex flex-col gap-2 pt-2 sm:flex-row">
        <Button
          type="submit"
          name="outputs"
          value="website"
          onClick={() => handleSubmitClick("website")}
          disabled={pending}
          variant={primaryOutput === "website" ? "default" : "outline"}
          className="flex-1"
        >
          {pending && pendingOutput === "website" ? "Generating..." : "✨ Generate Website"}
        </Button>
        <Button
          type="submit"
          name="outputs"
          value="telegram"
          onClick={() => handleSubmitClick("telegram")}
          disabled={pending}
          variant={primaryOutput === "telegram" ? "default" : "outline"}
          className="flex-1"
        >
          {pending && pendingOutput === "telegram" ? "Generating..." : "📢 Create Telegram Post"}
        </Button>
        <Button
          type="submit"
          name="outputs"
          value="both"
          onClick={() => handleSubmitClick("both")}
          disabled={pending}
          variant="outline"
          className="flex-1"
        >
          {pending && pendingOutput === "both" ? "Generating..." : "✨ Create Both"}
        </Button>
      </div>
    </form>
  );
}
