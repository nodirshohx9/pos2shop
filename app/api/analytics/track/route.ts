import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { trackEvent } from "@/lib/analytics";
import type { AnalyticsEventType } from "@/types";

const VALID_EVENTS: AnalyticsEventType[] = ["shop_view", "product_view", "cta_click"];

/**
 * Lightweight public endpoint for client-side analytics events (CTA clicks)
 * that can't be captured during server rendering. Fire-and-forget from the
 * browser via fetch(..., { keepalive: true }).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || !body.shopId || !VALID_EVENTS.includes(body.eventType)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const db = createAdminClient();
  await trackEvent(db, {
    shopId: body.shopId,
    productId: body.productId ?? null,
    eventType: body.eventType,
    meta: body.meta ?? null,
  });

  return NextResponse.json({ ok: true });
}
