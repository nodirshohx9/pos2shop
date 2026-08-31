"use client";

import { useActionState, useState } from "react";
import { createShopFromWeb, type CreateShopState } from "@/app/onboarding/create/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CATEGORIES, THEMES } from "@/lib/constants";
import { toSlug } from "@/lib/slug";

const initialState: CreateShopState = { error: null };

export function CreateShopForm() {
  const [state, formAction, pending] = useActionState(createShopFromWeb, initialState);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) setSlug(toSlug(value));
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Do&apos;kon nomi</Label>
        <Input id="name" name="name" required value={name} onChange={(e) => handleNameChange(e.target.value)} placeholder="Nike House" />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="slug">Manzil (slug)</Label>
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(toSlug(e.target.value));
          }}
        />
        <p className="text-xs text-neutral-400">post2shop.uz/shop/{slug || "…"}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="category">Kategoriya</Label>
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
        <Label htmlFor="theme">Vizual tema</Label>
        <Select id="theme" name="theme" defaultValue="minimal">
          {THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label} — {t.description}
            </option>
          ))}
        </Select>
      </div>

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Yaratilmoqda..." : "Do'konni yaratish"}
      </Button>
    </form>
  );
}
