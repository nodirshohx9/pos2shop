import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ingestTelegramPost } from "@/lib/products/ingest";
import type { Plan } from "@/types";

/**
 * Dev-only endpoint that simulates receiving a Telegram channel post, without
 * needing a real bot token or a connected channel. Lets you exercise the
 * full parsing → product pipeline locally. Disabled outside development.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false, error: "Disabled in production." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body?.shopId || !body?.caption) {
    return NextResponse.json({ ok: false, error: "shopId and caption are required." }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: shop } = await db.from("shops").select("plan").eq("id", body.shopId).maybeSingle();
  if (!shop) return NextResponse.json({ ok: false, error: "Shop not found." }, { status: 404 });

  const fakeMessageId = Date.now() % 1000000000;

  const result = await ingestTelegramPost(db, {
    shopId: body.shopId,
    shopPlan: (shop.plan ?? "free") as Plan,
    telegramChannelId: -1, // synthetic "dev" channel id
    telegramMessageId: fakeMessageId,
    messageType: "manual",
    caption: body.caption,
    imageUrls: Array.isArray(body.imageUrls) ? body.imageUrls.filter(Boolean) : [],
  });

  return NextResponse.json(result);
}

/** Dev-only: lists shops so the mock importer page can offer a picker. */
export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false, error: "Disabled in production." }, { status: 403 });
  }
  const db = createAdminClient();
  const { data } = await db.from("shops").select("id, name, slug").order("created_at", { ascending: false });
  return NextResponse.json({ ok: true, shops: data ?? [] });
}
