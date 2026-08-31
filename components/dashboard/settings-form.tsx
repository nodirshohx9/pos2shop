"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { LogoUploader } from "@/components/dashboard/logo-uploader";
import { updateShopSettings } from "@/app/dashboard/settings/actions";
import { THEMES, CATEGORIES } from "@/lib/constants";
import { getPlanLimits } from "@/lib/plans";
import type { Shop, ShopTheme } from "@/types";

export function SettingsForm({ shop }: { shop: Shop }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState(shop.name);
  const [description, setDescription] = useState(shop.description ?? "");
  const [category, setCategory] = useState(shop.category ?? "");
  const [theme, setTheme] = useState<ShopTheme>(shop.theme);
  const [telegramUsername, setTelegramUsername] = useState(shop.telegram_username ?? "");
  const [orderUrl, setOrderUrl] = useState(shop.order_url ?? "");
  const [logoUrl, setLogoUrl] = useState(shop.logo_url);

  const allowedThemes = getPlanLimits(shop.plan).themes;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    startTransition(async () => {
      try {
        await updateShopSettings({
          shopId: shop.id,
          name,
          description: description || null,
          category: category || null,
          theme,
          telegramUsername: telegramUsername || null,
          orderUrl: orderUrl || null,
          logoUrl,
        });
        setSaved(true);
        router.refresh();
      } catch (err) {
        setError((err as Error).message);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label>Logo</Label>
        <LogoUploader shopId={shop.id} currentUrl={logoUrl} onUploaded={setLogoUrl} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Shop name</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="category">Category</Label>
        <Select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">—</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Theme</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEMES.map((t) => {
            const allowed = allowedThemes.includes(t.id);
            return (
              <button
                type="button"
                key={t.id}
                disabled={!allowed}
                onClick={() => setTheme(t.id)}
                className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                  theme === t.id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-200 hover:border-neutral-400"
                } ${!allowed ? "cursor-not-allowed opacity-40" : ""}`}
              >
                <p className="font-medium">{t.label}</p>
                <p className="text-xs opacity-70">{allowed ? t.description : "Requires Pro/Business"}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="telegramUsername">Telegram contact (@username, used as order CTA)</Label>
        <Input
          id="telegramUsername"
          value={telegramUsername}
          onChange={(e) => setTelegramUsername(e.target.value)}
          placeholder="@sellername"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="orderUrl">Custom order URL (optional, overrides Telegram contact)</Label>
        <Input id="orderUrl" value={orderUrl} onChange={(e) => setOrderUrl(e.target.value)} placeholder="https://..." />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save settings"}
        </Button>
        {saved && !pending && <span className="text-sm text-green-700">Saved ✓</span>}
      </div>
    </form>
  );
}
