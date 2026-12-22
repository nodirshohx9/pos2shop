import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "./i18n";
import { botSessionCache, type BotSessionCacheEntry } from "./cache";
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
  // Telegram post composer (bot-native "one product -> premium post" flow).
  // Collects everything in ONE message (photo optional + a free-text
  // caption with name/price/color/size/delivery/contact) instead of asking
  // step by step — awaiting_post_name/_price/_contact are only a fallback
  // for whichever field wasn't found in that message (name and price are
  // required; contact is asked for only when no saved default exists
  // either, since a post with no way to order isn't useful).
  | "awaiting_post_input"
  | "awaiting_post_name"
  | "awaiting_post_price"
  | "awaiting_post_contact"
  | "awaiting_post_edit_field";

export type PostEditField = "name" | "price" | "description" | "delivery" | "contact" | "color" | "sizes" | "caption";

export interface PostDraft {
  imageUrl?: string;
  /** No photo was found: one the seller sends at the style picker is still used. */
  awaitingPhoto?: boolean;
  name?: string;
  price?: number;
  /** "USD" when the seller priced in dollars; defaults to UZS. */
  currency?: string;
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
  /** Set by normalizeProductName() (lib/ai/product-normalize.ts) once `name` is known — see proceedAfterInput. */
  brandName?: string;
  category?: string;
  /** "exact" = a specific model was recognized (safe to search a real photo for); "generic"/"unknown" = don't search, use the themed template instead. */
  nameConfidence?: "exact" | "generic" | "unknown";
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

const DB_TIMEOUT_MS = 2500;
/** Sentinel distinguishing "DB confirmed no row" from "DB too slow to answer". */
const TIMED_OUT = Symbol("bot-session-lookup-timed-out");

/**
 * Loads the full telegram_bot_sessions row (state + data + language) in ONE
 * query and populates the shared cache (lib/telegram/cache.ts) all three
 * fields at once. getSession() and getLanguage() both call this — whichever
 * runs first for a given update pays for a single DB round trip, and every
 * other call site for the rest of that update (and for LANG_CACHE_MS
 * afterward) reads the cache instead of touching the database again.
 *
 * The read is raced against a short timeout so a slow/unreachable database
 * (misconfigured Supabase, network blip) can never make the bot hang —
 * callers get a safe default instead. A timeout result is deliberately NOT
 * cached, so the very next call retries the real DB rather than getting
 * stuck on a stale guess.
 */
async function loadRow(db: SupabaseClient, telegramUserId: number): Promise<BotSessionCacheEntry> {
  const cached = botSessionCache.get(telegramUserId);
  if (cached) return cached;

  const lookup = (async () => {
    const { data, error } = await db
      .from("telegram_bot_sessions")
      .select("state, data, language")
      .eq("telegram_user_id", telegramUserId)
      .maybeSingle();
    if (error) console.error("[telegram] session lookup failed:", error.message);
    return data as { state?: string; data?: unknown; language?: string | null } | null;
  })();

  const result = await withTimeout(
    timed("db:loadBotSession", lookup),
    DB_TIMEOUT_MS,
    TIMED_OUT as unknown as { state?: string; data?: unknown; language?: string | null } | null
  );

  if (result === (TIMED_OUT as unknown)) {
    return { state: "idle", data: {}, language: null };
  }

  const row: BotSessionCacheEntry = {
    state: result?.state ?? "idle",
    data: result?.data ?? {},
    language: result?.language ?? null,
  };
  botSessionCache.set(telegramUserId, row);
  return row;
}

export async function getSession(db: SupabaseClient, telegramUserId: number): Promise<BotSession> {
  const row = await loadRow(db, telegramUserId);
  return { state: row.state as BotState, data: (row.data as BotSessionData) ?? {} };
}

export async function setSession(db: SupabaseClient, telegramUserId: number, session: BotSession): Promise<void> {
  // Write-through immediately, so any other handler still processing this
  // same update (or a later one, within the cache TTL) sees the new state
  // with no extra DB round trip. Only merge into an existing cache entry —
  // if the cache is cold we don't know the real `language`, and fabricating
  // one here (e.g. defaulting to null) could wrongly make a later
  // getLanguage() call think a returning seller has no language preference.
  // The next getSession()/getLanguage() call will do one real, correct read.
  const existing = botSessionCache.get(telegramUserId);
  if (existing) {
    botSessionCache.set(telegramUserId, { ...existing, state: session.state, data: session.data });
  }

  const { error } = await timed(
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
  if (error) console.error("[telegram] failed to save session state:", error.message);
}

export async function clearSession(db: SupabaseClient, telegramUserId: number): Promise<void> {
  await setSession(db, telegramUserId, { state: "idle", data: {} });
}

/**
 * The seller's chosen bot language — see loadRow() above for the shared,
 * single-query cache this and getSession() both draw from.
 *
 * Returns null only when the database was reachable and confirmed the
 * seller has never picked a language — that's the one case the caller
 * should show the language picker for. On a DB timeout, returns a safe
 * "uz" default instead of hanging or wrongly re-triggering the picker.
 */
export async function getLanguage(db: SupabaseClient, telegramUserId: number): Promise<Lang | null> {
  const cached = botSessionCache.get(telegramUserId);
  if (!cached) {
    // Distinguish a genuine cold cache (worth a real DB read that might
    // time out -> safe "uz" default) from a confirmed "no row" answer.
    const row = await loadRow(db, telegramUserId);
    return (row.language as Lang | null) ?? (botSessionCache.get(telegramUserId) ? null : "uz");
  }
  return cached.language as Lang | null;
}

export async function setLanguage(db: SupabaseClient, telegramUserId: number, lang: Lang): Promise<void> {
  const existing = botSessionCache.get(telegramUserId);
  botSessionCache.set(telegramUserId, existing ? { ...existing, language: lang } : { state: "idle", data: {}, language: lang });

  const { error } = await timed(
    "db:setLanguage",
    db.from("telegram_bot_sessions").upsert(
      { telegram_user_id: telegramUserId, language: lang, updated_at: new Date().toISOString() },
      { onConflict: "telegram_user_id" }
    )
  );
  if (error) console.error("[telegram] failed to save language:", error.message);
}
