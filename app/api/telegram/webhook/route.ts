import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { processTelegramUpdate } from "@/lib/telegram/dispatch";
import { startTimer } from "@/lib/telegram/perf";
import type { TgUpdate } from "@/lib/telegram/types";

export const runtime = "nodejs";
// Caption writing and the photo search (with vision checks) can take ~25-30s.
export const maxDuration = 60;

/**
 * Single entry point for all Telegram updates. Configure this URL as your
 * bot's webhook (see README.md "Telegram webhook setup").
 */
export async function POST(req: NextRequest) {
  const timer = startTimer("webhook");
  timer.mark("http request received");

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
  timer.mark("body parsed");

  try {
    // processTelegramUpdate runs its own detailed per-stage timer (see
    // lib/telegram/dispatch.ts) — this outer one just brackets the HTTP
    // layer so you can see proxy/parse overhead vs. actual bot processing.
    await processTelegramUpdate(createAdminClient(), update);
  } catch (err) {
    console.error("Telegram webhook error:", err);
    // Still return 200 so Telegram doesn't retry-storm us; the error is logged.
  }
  timer.mark("dispatch finished, responding to Telegram");

  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json({ ok: true, message: "Post2Shop Telegram webhook is alive." });
}
