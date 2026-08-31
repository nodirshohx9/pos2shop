import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toSlug } from "@/lib/slug";

/** Dev-only convenience: creates a shop with no user_id/telegram owner so you
 * can test the product pipeline before setting up Telegram or logging in. */
export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false, error: "Disabled in production." }, { status: 403 });
  }

  const db = createAdminClient();
  const name = "Demo Shop";
  let slug = toSlug(name);
  const { data: existing } = await db.from("shops").select("id").eq("slug", slug).maybeSingle();
  if (existing) slug = `${slug}-${Date.now().toString(36)}`;

  const { data, error } = await db
    .from("shops")
    .insert({ name, slug, theme: "universal", category: "Boshqa", telegram_username: "@demo_seller" })
    .select("id, slug")
    .single();

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, shop: data });
}
