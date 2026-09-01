"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { THEMES, publicProductUrl } from "@/lib/constants";
import { regenerateWebsiteCopy, publishProductWebsite } from "@/app/dashboard/products/[id]/website-actions";
import type { GeneratedWebsite, ShopTheme } from "@/types";

export function WebsiteCopyPanel({
  productId,
  shopSlug,
  productSlug,
  isPublished,
  website,
}: {
  productId: string;
  shopSlug: string;
  productSlug: string;
  isPublished: boolean;
  website: GeneratedWebsite | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [template, setTemplate] = useState<ShopTheme>(website?.template ?? "universal");

  function regenerate() {
    startTransition(async () => {
      await regenerateWebsiteCopy(productId, template);
      router.refresh();
    });
  }

  function publish() {
    startTransition(async () => {
      await publishProductWebsite(productId);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI Website Copy</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Select value={template} onChange={(e) => setTemplate(e.target.value as ShopTheme)} className="max-w-[220px]">
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <Button variant="outline" size="sm" disabled={pending} onClick={regenerate}>
            {pending ? "Generating..." : website ? "🔄 Regenerate" : "✨ Generate"}
          </Button>
          {!isPublished && website && (
            <Button size="sm" disabled={pending} onClick={publish}>
              Publish
            </Button>
          )}
          {isPublished && (
            <Link href={publicProductUrl(shopSlug, productSlug)} target="_blank" className="text-sm text-indigo-600 underline">
              View live page →
            </Link>
          )}
        </div>

        {website ? (
          <div className="flex flex-col gap-3 rounded-lg bg-neutral-50 p-4 text-sm">
            <p className="text-lg font-semibold">{website.headline}</p>
            <p className="text-neutral-500">{website.tagline}</p>
            <p className="whitespace-pre-line">{website.description}</p>
            {website.features.length > 0 && (
              <ul className="list-disc pl-5">
                {website.features.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
            {website.faq.length > 0 && (
              <div className="flex flex-col gap-1">
                {website.faq.map((f, i) => (
                  <div key={i}>
                    <p className="font-medium">{f.question}</p>
                    <p className="text-neutral-500">{f.answer}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-neutral-400">No website copy generated yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
