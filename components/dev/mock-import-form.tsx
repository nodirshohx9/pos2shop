"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const SAMPLE_CAPTION = `Nike Air Max\n750 000 so'm\n40-44 razmer\nToshkent bo'ylab dostavka bor\nBuyurtma uchun @sellername`;

export function MockImportForm({ shops }: { shops: { id: string; name: string; slug: string }[] }) {
  const router = useRouter();
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [caption, setCaption] = useState(SAMPLE_CAPTION);
  const [imageUrl, setImageUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [creatingShop, setCreatingShop] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/dev/mock-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shopId, caption, imageUrls: imageUrl ? [imageUrl] : [] }),
      });
      const json = await res.json();
      setResult(json);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateDemoShop() {
    setCreatingShop(true);
    try {
      const res = await fetch("/api/dev/create-demo-shop", { method: "POST" });
      const json = await res.json();
      if (json.ok) {
        router.refresh();
      }
    } finally {
      setCreatingShop(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {shops.length === 0 ? (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex items-center justify-between py-4">
            <p className="text-sm text-amber-900">No shops yet. Create a demo shop to get started.</p>
            <Button size="sm" onClick={handleCreateDemoShop} disabled={creatingShop}>
              {creatingShop ? "Creating..." : "Create demo shop"}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>Target shop</Label>
            <Select value={shopId} onChange={(e) => setShopId(e.target.value)}>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (/shop/{s.slug})
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Caption (simulates a Telegram post&apos;s text/caption)</Label>
            <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={6} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Image URL (optional — a public https image URL)</Label>
            <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." />
          </div>

          <Button type="submit" disabled={loading}>
            {loading ? "Processing..." : "Simulate incoming Telegram post"}
          </Button>
        </form>
      )}

      {result && (
        <Card>
          <CardHeader>
            <CardTitle>{(result.ok as boolean) ? "✅ Product created/updated" : "⚠️ Could not process"}</CardTitle>
            <CardDescription>Raw pipeline result</CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded bg-neutral-900 p-4 text-xs text-neutral-100">
              {JSON.stringify(result, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
