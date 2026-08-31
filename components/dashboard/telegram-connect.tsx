"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { generateConnectCode, disconnectChannel } from "@/app/dashboard/telegram/actions";
import type { TelegramChannel } from "@/types";

export function TelegramConnect({
  channel,
  botUsername,
}: {
  channel: TelegramChannel | null;
  botUsername: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (channel && channel.status === "active") {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-5">
        <p className="text-sm font-medium text-green-900">
          ✅ Connected to {channel.channel_title || channel.channel_username || channel.telegram_channel_id}
        </p>
        <p className="mt-1 text-sm text-green-700">
          New posts in this channel are automatically added to your shop.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await disconnectChannel(channel.id);
              router.refresh();
            })
          }
        >
          Disconnect
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <ol className="list-decimal space-y-2 pl-5 text-sm text-neutral-600">
        <li>
          Add <strong>@{botUsername}</strong> to your Telegram channel as <strong>administrator</strong>.
        </li>
        <li>Generate a connect code below.</li>
        <li>
          Post the code as a message in your channel, exactly like: <code>/connect ABC123</code>
        </li>
        <li>The bot will confirm the connection here and via DM. You can then delete that verification post.</li>
      </ol>

      <Button
        className="mt-4"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await generateConnectCode();
            if ("error" in result) setError(result.error);
            else setCode(result.code);
          })
        }
      >
        {pending ? "Generating..." : "Generate connect code"}
      </Button>

      {code && (
        <div className="mt-4 rounded-lg bg-neutral-100 p-4 text-center">
          <p className="text-xs uppercase tracking-wide text-neutral-400">Post this in your channel</p>
          <p className="mt-1 font-mono text-lg font-semibold">/connect {code}</p>
          <p className="mt-1 text-xs text-neutral-400">Expires in 24 hours</p>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
