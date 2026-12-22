import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A free Supabase project is paused after a week without traffic, which takes
 * the whole bot down. Vercel Cron (vercel.json) calls this once a day with one
 * tiny read so the database always counts as active.
 */
export async function GET() {
  try {
    const { error } = await createAdminClient().from("shops").select("id").limit(1);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[keepalive] database check failed:", (err as Error).message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
