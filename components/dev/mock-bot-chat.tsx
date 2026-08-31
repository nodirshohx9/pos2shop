"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";

interface Button_ {
  text: string;
  callback_data?: string;
  url?: string;
}

interface OutboxEntry {
  method: string;
  chatId?: number | string;
  text?: string;
  replyMarkup?: { inline_keyboard: Button_[][] };
}

interface Bubble {
  from: "user" | "bot";
  text: string;
  buttons?: Button_[][];
}

const DEFAULT_CHAT_ID = 900000001;

export function MockBotChat() {
  const [chatId, setChatId] = useState(DEFAULT_CHAT_ID);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [text, setText] = useState("/start");
  const [loading, setLoading] = useState(false);
  const [showForward, setShowForward] = useState(false);

  const [channelId, setChannelId] = useState("-1001111111111");
  const [channelTitle, setChannelTitle] = useState("Nike House Channel");
  const [channelUsername, setChannelUsername] = useState("nikehousechannel");
  const [caption, setCaption] = useState(
    "Nike Air Max\n750 000 so'm\n40-44 razmer\nToshkent bo'ylab dostavka bor"
  );
  const [imageUrl, setImageUrl] = useState("");
  const [forwardMessageId, setForwardMessageId] = useState(() => String(Date.now() % 1000000));

  async function send(body: Record<string, unknown>, userLabel: string) {
    setLoading(true);
    setBubbles((b) => [...b, { from: "user", text: userLabel }]);
    try {
      const res = await fetch("/api/dev/mock-bot-update", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chatId, ...body }),
      });
      const json = await res.json();
      if (!json.ok) {
        setBubbles((b) => [...b, { from: "bot", text: `⚠️ ${json.error}` }]);
        return;
      }
      const sent = (json.sent as OutboxEntry[]).filter((e) => e.method === "sendMessage");
      setBubbles((b) => [
        ...b,
        ...sent.map((e) => ({
          from: "bot" as const,
          text: e.text ?? "",
          buttons: e.replyMarkup?.inline_keyboard,
        })),
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    send({ kind: "text", text }, text);
    setText("");
  }

  function handleButtonClick(btn: Button_) {
    if (btn.url) {
      window.open(btn.url, "_blank", "noopener,noreferrer");
      return;
    }
    if (btn.callback_data) {
      send({ kind: "callback", callbackData: btn.callback_data }, `[${btn.text}]`);
    }
  }

  function handleForward(e: React.FormEvent) {
    e.preventDefault();
    send(
      {
        kind: "forward",
        channelId,
        channelTitle,
        channelUsername,
        caption,
        imageUrl: imageUrl || undefined,
        forwardMessageId,
      },
      `↪️ Forwarded from "${channelTitle}"`
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Label htmlFor="chatId" className="shrink-0">
          Dev seller (Telegram user id)
        </Label>
        <Input id="chatId" type="number" value={chatId} onChange={(e) => setChatId(Number(e.target.value))} className="max-w-[180px]" />
        <Button type="button" variant="outline" size="sm" onClick={() => setBubbles([])}>
          Clear chat
        </Button>
      </div>

      <Card>
        <CardContent className="flex max-h-[500px] min-h-[300px] flex-col gap-3 overflow-y-auto py-4">
          {bubbles.length === 0 && (
            <p className="text-sm text-neutral-400">Send &quot;/start&quot; to open the main menu.</p>
          )}
          {bubbles.map((b, i) => (
            <div key={i} className={`flex ${b.from === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm whitespace-pre-line ${
                  b.from === "user" ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-900"
                }`}
              >
                {b.text}
                {b.buttons && (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {b.buttons.map((row, ri) => (
                      <div key={ri} className="flex flex-wrap gap-1.5">
                        {row.map((btn, bi) => (
                          <button
                            key={bi}
                            onClick={() => handleButtonClick(btn)}
                            className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                          >
                            {btn.text}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && <p className="text-xs text-neutral-400">bot is typing…</p>}
        </CardContent>
      </Card>

      <form onSubmit={handleSendText} className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message, e.g. /start" />
        <Button type="submit" disabled={loading}>
          Send
        </Button>
      </form>

      <button
        type="button"
        className="self-start text-xs text-neutral-400 underline"
        onClick={() => setShowForward((s) => !s)}
      >
        {showForward ? "Hide" : "Simulate forwarding a channel post"}
      </button>

      {showForward && (
        <Card>
          <CardContent className="flex flex-col gap-3 py-4">
            <p className="text-xs text-neutral-500">
              Simulates the seller forwarding a message from their channel — used both for channel-connect
              verification and for importing an old post from an already-connected channel.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Channel ID</Label>
                <Input value={channelId} onChange={(e) => setChannelId(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Channel title</Label>
                <Input value={channelTitle} onChange={(e) => setChannelTitle(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Channel username</Label>
                <Input value={channelUsername} onChange={(e) => setChannelUsername(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Forwarded message id</Label>
                <Input value={forwardMessageId} onChange={(e) => setForwardMessageId(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Caption</Label>
              <Input value={caption} onChange={(e) => setCaption(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Image URL (optional)</Label>
              <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." />
            </div>
            <Button type="button" onClick={handleForward} disabled={loading}>
              Forward this message
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
