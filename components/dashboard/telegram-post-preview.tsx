"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { TELEGRAM_POST_STYLES } from "@/lib/constants";
import { regenerateTelegramPost, sendTelegramPostToChannel } from "@/app/dashboard/products/[id]/telegram/actions";
import type { TelegramChannel, TelegramPost, TelegramPostStyle } from "@/types";

export function TelegramPostPreview({
  productId,
  post,
  channels,
}: {
  productId: string;
  post: TelegramPost;
  channels: TelegramChannel[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [style, setStyle] = useState<TelegramPostStyle>(post.style);
  const [channelId, setChannelId] = useState(channels[0]?.id ?? "");
  const [publishResult, setPublishResult] = useState<{ ok: boolean; error?: string } | null>(null);

  function regenerate(nextStyle?: TelegramPostStyle) {
    startTransition(async () => {
      await regenerateTelegramPost(productId, nextStyle ?? style, post.id);
      router.refresh();
    });
  }

  function send() {
    if (!channelId) return;
    startTransition(async () => {
      const result = await sendTelegramPostToChannel(post.id, channelId, productId);
      setPublishResult(result);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card className="overflow-hidden">
        {post.preview_image_url && (
          <div className="relative aspect-[4/5] w-full bg-neutral-100">
            <Image src={post.preview_image_url} alt="Preview" fill className="object-cover" unoptimized />
          </div>
        )}
        <CardContent className="whitespace-pre-line text-sm">{post.caption}</CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-neutral-800">Style</label>
          <Select value={style} onChange={(e) => setStyle(e.target.value as TelegramPostStyle)}>
            {TELEGRAM_POST_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.emoji} {s.label}
              </option>
            ))}
          </Select>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => regenerate(style)}>
            🎨 Apply style / Regenerate
          </Button>
        </div>

        {post.status === "published" ? (
          <div className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
            ✅ Published {post.published_at ? new Date(post.published_at).toLocaleString() : ""}
          </div>
        ) : channels.length === 0 ? (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            No connected Telegram channel yet — connect one from{" "}
            <a href="/dashboard/telegram" className="underline">
              Dashboard → Telegram
            </a>{" "}
            before sending.
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-4">
            <label className="text-sm font-medium text-neutral-800">Send to channel</label>
            <Select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.channel_title || c.channel_username || c.telegram_channel_id}
                </option>
              ))}
            </Select>
            <Button disabled={pending} onClick={send}>
              {pending ? "Sending..." : "✅ Send to Channel"}
            </Button>
            {publishResult && !publishResult.ok && <p className="text-sm text-red-600">⚠️ {publishResult.error}</p>}
          </div>
        )}

        <Button variant="outline" disabled={pending} onClick={() => regenerate()}>
          {pending ? "Working..." : "🔄 Regenerate caption + image"}
        </Button>
      </div>
    </div>
  );
}
