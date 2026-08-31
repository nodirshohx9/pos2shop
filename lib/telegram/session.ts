import type { SupabaseClient } from "@supabase/supabase-js";

export type OnboardingState =
  | "idle"
  | "awaiting_shop_name"
  | "awaiting_slug"
  | "awaiting_category"
  | "awaiting_theme"
  | "awaiting_seller_contact"
  | "awaiting_channel_confirmation"
  | "done";

export interface OnboardingData {
  shopId?: string;
  name?: string;
  slug?: string;
  category?: string;
  theme?: string;
  sellerContact?: string;
  connectCode?: string;
}

export interface BotSession {
  state: OnboardingState;
  data: OnboardingData;
}

export async function getSession(db: SupabaseClient, telegramUserId: number): Promise<BotSession> {
  const { data } = await db
    .from("telegram_bot_sessions")
    .select("state, data")
    .eq("telegram_user_id", telegramUserId)
    .maybeSingle();

  if (!data) return { state: "idle", data: {} };
  return { state: data.state as OnboardingState, data: (data.data as OnboardingData) ?? {} };
}

export async function setSession(
  db: SupabaseClient,
  telegramUserId: number,
  session: BotSession
): Promise<void> {
  await db.from("telegram_bot_sessions").upsert(
    {
      telegram_user_id: telegramUserId,
      state: session.state,
      data: session.data,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "telegram_user_id" }
  );
}

export async function clearSession(db: SupabaseClient, telegramUserId: number): Promise<void> {
  await setSession(db, telegramUserId, { state: "idle", data: {} });
}
