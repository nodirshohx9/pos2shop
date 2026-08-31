import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Telegram is the primary control surface, so all multi-step conversations
 * (connecting a channel, editing a product field, confirming an old-post
 * import) are driven by a state machine persisted in the
 * `telegram_bot_sessions` table — never kept only in memory, so it survives
 * serverless cold starts and multiple instances.
 */
export type BotState =
  | "idle"
  | "awaiting_channel_shop_name"
  | "awaiting_channel_shop_slug"
  | "awaiting_channel_forward"
  | "awaiting_product_field"
  | "awaiting_import_confirmation";

export interface BotSessionData {
  // channel-connect flow
  name?: string;
  slug?: string;
  // product field edit flow
  productId?: string;
  field?: "name" | "price" | "description" | "availability";
  // old-post import confirmation
  pendingImport?: {
    shopId: string;
    shopName: string;
    telegramChannelId: number;
    telegramMessageId: number;
    caption: string;
    imageUrls: string[];
  };
}

export interface BotSession {
  state: BotState;
  data: BotSessionData;
}

export async function getSession(db: SupabaseClient, telegramUserId: number): Promise<BotSession> {
  const { data } = await db
    .from("telegram_bot_sessions")
    .select("state, data")
    .eq("telegram_user_id", telegramUserId)
    .maybeSingle();

  if (!data) return { state: "idle", data: {} };
  return { state: data.state as BotState, data: (data.data as BotSessionData) ?? {} };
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
