import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "./i18n";
import { languageCache } from "./cache";
import { withTimeout } from "./with-timeout";
import { timed } from "./perf";

/**
 * Telegram is the primary control surface, so all multi-step conversations
 * (connecting a channel, editing a product field, confirming an old-post
 * import) are driven by a state machine persisted in the
 * `telegram_bot_sessions` table — never kept only in memory, so it survives
 * serverless cold starts and multiple instances.
 */
export type BotState =
  | "idle"
  | "awaiting_channel_identifier"
  | "awaiting_product_field"
  | "awaiting_import_confirmation"
  // Telegram post composer (bot-native "one product -> premium post" flow)
  | "awaiting_post_image"
  | "awaiting_post_name"
  | "awaiting_post_color"
  | "awaiting_post_size"
  | "awaiting_post_price"
  | "awaiting_post_delivery_details"
  | "awaiting_post_contact"
  | "awaiting_post_edit_field";

export type PostEditField = "name" | "price" | "description" | "delivery" | "contact" | "color" | "sizes" | "caption";

export interface PostDraft {
  imageUrl?: string;
  name?: string;
  price?: number;
  oldPrice?: number;
  description?: string;
  sizes?: string[];
  colors?: string[];
  deliveryAvailable?: boolean;
  delivery?: string;
  sellerContact?: string;
  productId?: string;
  telegramPostId?: string;
  editField?: PostEditField;
}

export interface PendingChannel {
  telegramChannelId: number;
  title: string;
  username: string | null;
}

export interface BotSessionData {
  // channel-connect flow: a channel identified (via forward or @username)
  // but not yet verified/saved (used by the "🔄 Check Again" callback).
  pendingChannel?: PendingChannel;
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
  // Telegram post composer draft (image -> name -> price -> info -> style)
  postDraft?: PostDraft;
}

export interface BotSession {
  state: BotState;
  data: BotSessionData;
}

export async function getSession(db: SupabaseClient, telegramUserId: number): Promise<BotSession> {
  const { data } = await timed(
    "db:getSession",
    db.from("telegram_bot_sessions").select("state, data").eq("telegram_user_id", telegramUserId).maybeSingle()
  );

  if (!data) return { state: "idle", data: {} };
  return { state: data.state as BotState, data: (data.data as BotSessionData) ?? {} };
}

export async function setSession(db: SupabaseClient, telegramUserId: number, session: BotSession): Promise<void> {
  await timed(
    "db:setSession",
    db.from("telegram_bot_sessions").upsert(
      {
        telegram_user_id: telegramUserId,
        state: session.state,
        data: session.data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "telegram_user_id" }
    )
  );
}

export async function clearSession(db: SupabaseClient, telegramUserId: number): Promise<void> {
  await setSession(db, telegramUserId, { state: "idle", data: {} });
}

const LANG_TIMEOUT_MS = 2500;
/** Sentinel distinguishing "DB confirmed no preference" from "DB too slow to ask". */
const TIMED_OUT = Symbol("lang-lookup-timed-out");

/**
 * The seller's chosen bot language, served from an in-memory cache first
 * (see lib/telegram/cache.ts) so repeat /start and callback taps never hit
 * the database at all. On a cache miss, the DB read is raced against a
 * short timeout — a slow/misconfigured database must never make the bot
 * feel unresponsive; callers get a safe "uz" default instead of hanging.
 *
 * Returns null only when the database was reachable and confirmed the
 * seller has never picked a language — that's the one case the caller
 * should show the language picker for.
 */
export async function getLanguage(db: SupabaseClient, telegramUserId: number): Promise<Lang | null> {
  const cached = languageCache.get(telegramUserId);
  if (cached) return cached as Lang;

  const lookup = (async () => {
    const { data } = await db
      .from("telegram_bot_sessions")
      .select("language")
      .eq("telegram_user_id", telegramUserId)
      .maybeSingle();
    return (data?.language as Lang | null) ?? null;
  })();

  const result = await withTimeout(timed("db:getLanguage", lookup), LANG_TIMEOUT_MS, TIMED_OUT as unknown as Lang | null);

  if (result === (TIMED_OUT as unknown)) {
    // Don't cache a timeout result — retry properly (fast, via cache-miss
    // path) once the DB responds. Fall back to a sensible default so the
    // bot still answers instantly.
    return "uz";
  }

  if (result) languageCache.set(telegramUserId, result);
  return result;
}

export async function setLanguage(db: SupabaseClient, telegramUserId: number, lang: Lang): Promise<void> {
  languageCache.set(telegramUserId, lang);
  await timed(
    "db:setLanguage",
    db.from("telegram_bot_sessions").upsert(
      { telegram_user_id: telegramUserId, language: lang, updated_at: new Date().toISOString() },
      { onConflict: "telegram_user_id" }
    )
  );
}
