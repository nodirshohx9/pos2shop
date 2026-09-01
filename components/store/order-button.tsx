"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function OrderButton({
  shopId,
  productId,
  contactOrUrl,
  className,
  label = "Telegram orqali buyurtma",
}: {
  shopId: string;
  productId: string;
  contactOrUrl: string | null;
  className?: string;
  label?: string;
}) {
  function handleClick() {
    fetch("/api/analytics/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shopId, productId, eventType: "cta_click" }),
      keepalive: true,
    }).catch(() => {});

    if (!contactOrUrl) return;
    const isPhone = /^\+?\d{7,15}$/.test(contactOrUrl.replace(/[\s-]/g, ""));
    const url = contactOrUrl.startsWith("http")
      ? contactOrUrl
      : isPhone
        ? `tel:${contactOrUrl.replace(/[\s-]/g, "")}`
        : `https://t.me/${contactOrUrl.replace(/^@/, "")}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <Button onClick={handleClick} disabled={!contactOrUrl} className={cn("w-full", className)} size="lg">
      {contactOrUrl ? label : "Kontakt ko'rsatilmagan"}
    </Button>
  );
}
