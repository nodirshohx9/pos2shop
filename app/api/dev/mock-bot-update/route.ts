import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { processTelegramUpdate } from "@/lib/telegram/dispatch";
import { getMockOutbox, resetMockOutbox, isTelegramConfigured } from "@/lib/telegram/api";
import type { TgUpdate } from "@/lib/telegram/types";

/**
 * Dev-only endpoint that drives the real Telegram conversation state machine
 * (lib/telegram/dispatch.ts) without a Telegram bot token. Outgoing "sends"
 * are captured instead of hitting the Telegram API — see the mock mode in
 * lib/telegram/api.ts — and returned here so /dev/mock-bot can render them
 * as chat bubbles. Session state is real (persisted in
 * telegram_bot_sessions), so this is a faithful test of onboarding, channel
 * connect, and product editing.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false, error: "Disabled in production." }, { status: 403 });
  }
  if (isTelegramConfigured()) {
    return NextResponse.json(
      { ok: false, error: "TELEGRAM_BOT_TOKEN is set — mock mode is only available without a real bot token." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  if (!body?.chatId || !body?.kind) {
    return NextResponse.json({ ok: false, error: "chatId and kind are required." }, { status: 400 });
  }

  const chatId = Number(body.chatId);
  const now = Math.floor(Date.now() / 1000);
  const messageId = Date.now() % 1000000000;

  let update: TgUpdate;

  if (body.kind === "text") {
    update = {
      update_id: messageId,
      message: {
        message_id: messageId,
        date: now,
        chat: { id: chatId, type: "private" },
        from: { id: chatId, is_bot: false, first_name: "Dev seller", username: body.username || "dev_seller" },
        text: String(body.text ?? ""),
      },
    };
  } else if (body.kind === "callback") {
    update = {
      update_id: messageId,
      callback_query: {
        id: `mockcb${messageId}`,
        from: { id: chatId, is_bot: false, first_name: "Dev seller" },
        message: { message_id: messageId, date: now, chat: { id: chatId, type: "private" } },
        data: String(body.callbackData ?? ""),
      },
    };
  } else if (body.kind === "forward") {
    update = {
      update_id: messageId,
      message: {
        message_id: messageId,
        date: now,
        chat: { id: chatId, type: "private" },
        from: { id: chatId, is_bot: false, first_name: "Dev seller", username: body.username || "dev_seller" },
        caption: body.caption || undefined,
        text: body.caption || undefined,
        photo: body.imageUrl
          ? [{ file_id: body.imageUrl, file_unique_id: "mock", width: 800, height: 800 }]
          : undefined,
        forward_from_chat: {
          id: Number(body.channelId),
          type: "channel",
          title: body.channelTitle || "Mock Channel",
          username: body.channelUsername || undefined,
        },
        forward_from_message_id: Number(body.forwardMessageId) || messageId,
      },
    };
  } else {
    return NextResponse.json({ ok: false, error: "Unknown kind." }, { status: 400 });
  }

  resetMockOutbox();
  try {
    const db = createAdminClient();
    await processTelegramUpdate(db, update);
  } catch (err) {
    // Never let a Supabase/config problem surface as an opaque 500 to the
    // /dev/mock-bot UI — report it the same way the real webhook does.
    console.error("Mock bot update error:", err);
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, sent: getMockOutbox() });
}
