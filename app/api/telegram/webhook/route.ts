import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { answerCallbackQuery, sendMessage } from "@/lib/telegram/api";
import {
  handleCancelCommand,
  handleHelpCommand,
  handleLinkCommand,
  handleMyShopCommand,
  handleOnboardingCallback,
  handleOnboardingMessage,
  handleStartCommand,
} from "@/lib/telegram/onboarding";
import { handleChannelPost, handleEditedChannelPost, handleForwardedMessage } from "@/lib/telegram/channel-posts";
import type { TgUpdate } from "@/lib/telegram/types";

export const runtime = "nodejs";

/**
 * Single entry point for all Telegram updates. Configure this URL as your
 * bot's webhook (see README.md "Telegram webhook setup").
 */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret) {
    const header = req.headers.get("x-telegram-bot-api-secret-token");
    if (header !== secret) {
      return NextResponse.json({ ok: false, error: "invalid secret" }, { status: 401 });
    }
  }

  let update: TgUpdate;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const db = createAdminClient();

  try {
    if (update.message) {
      const message = update.message;
      if (message.chat.type === "private") {
        const text = message.text?.trim() ?? "";
        const telegramUserId = message.from?.id;

        if (message.forward_from_chat) {
          const handled = await handleForwardedMessage(db, message);
          if (handled) return NextResponse.json({ ok: true });
        }

        if (text === "/start" && telegramUserId) {
          await handleStartCommand(db, message.chat.id, telegramUserId);
        } else if (text === "/help") {
          await handleHelpCommand(message.chat.id);
        } else if (text === "/cancel" && telegramUserId) {
          await handleCancelCommand(db, message.chat.id, telegramUserId);
        } else if (text === "/myshop" && telegramUserId) {
          await handleMyShopCommand(db, message.chat.id, telegramUserId);
        } else if (text === "/link" && telegramUserId) {
          await handleLinkCommand(db, message.chat.id, telegramUserId);
        } else if (telegramUserId) {
          await handleOnboardingMessage(db, message);
        }
      }
    } else if (update.channel_post) {
      await handleChannelPost(db, update.channel_post);
    } else if (update.edited_channel_post) {
      await handleEditedChannelPost(db, update.edited_channel_post);
    } else if (update.callback_query) {
      const cb = update.callback_query;
      if (cb.data?.startsWith("hide:") || cb.data?.startsWith("show:")) {
        const [action, productId] = cb.data.split(":");
        await db
          .from("products")
          .update({ status: action === "hide" ? "hidden" : "published" })
          .eq("id", productId);
        await answerCallbackQuery(cb.id, action === "hide" ? "Yashirildi" : "Ko'rsatildi");
        if (cb.message) {
          await sendMessage(cb.message.chat.id, action === "hide" ? "🙈 Mahsulot yashirildi." : "👁 Mahsulot ko'rsatildi.");
        }
      } else {
        await handleOnboardingCallback(db, cb);
        await answerCallbackQuery(cb.id);
      }
    }
  } catch (err) {
    console.error("Telegram webhook error:", err);
    // Still return 200 so Telegram doesn't retry-storm us; the error is logged.
  }

  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json({ ok: true, message: "Post2Shop Telegram webhook is alive." });
}
