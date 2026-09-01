/**
 * Tiny in-memory TTL cache for non-sensitive, low-churn lookups (bot
 * language preference, channel -> shop mapping, basic shop metadata).
 *
 * Deliberately process-local with short TTLs — this is a latency
 * optimization, not a source of truth. Never cache anything whose
 * staleness could cause incorrect product state (prices, stock, product
 * content are always read fresh).
 */

interface Entry<V> {
  value: V;
  expiresAt: number;
}

class TTLCache<K, V> {
  private store = new Map<K, Entry<V>>();

  constructor(private ttlMs: number) {}

  get(key: K): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: K, value: V): void {
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  delete(key: K): void {
    this.store.delete(key);
  }
}

// The full telegram_bot_sessions row (state + conversation data + language),
// keyed by telegram_user_id. getSession()/getLanguage() in session.ts both
// read from this ONE shared cache and populate it together from a single
// combined query, so a whole Telegram update — which routinely calls both,
// from dispatch.ts plus several sub-handlers checking conversation state —
// costs at most one database round trip no matter how many call sites ask.
// setSession()/setLanguage() write through it immediately, so state set
// earlier in the same update is visible to later reads with zero DB calls.
// 10 minutes: long enough that an active conversation never re-hits the DB
// between steps, short enough to reconcile with the DB again periodically.
export interface BotSessionCacheEntry {
  state: string;
  data: unknown;
  language: string | null;
}
export const botSessionCache = new TTLCache<number, BotSessionCacheEntry>(10 * 60 * 1000);

// Channel -> shop mapping only changes when a seller (dis)connects a
// channel — a short TTL is enough to absorb bursty posting without going
// stale for long if they do reconnect.
export const channelShopCache = new TTLCache<number, { shop_id: string } | null>(60 * 1000);

// Basic shop metadata (plan + slug + owner) used on almost every bot
// action. 30s TTL: fast enough to matter, short enough that a plan/slug
// change shows up promptly.
export interface ShopBasics {
  plan: string;
  slug: string;
  telegram_owner_id: number | null;
}
export const shopBasicsCache = new TTLCache<string, ShopBasics | null>(30 * 1000);

export function invalidateShopBasics(shopId: string) {
  shopBasicsCache.delete(shopId);
}

export function invalidateChannelShop(telegramChannelId: number) {
  channelShopCache.delete(telegramChannelId);
}

// Telegram can redeliver the same update (e.g. if a webhook response was
// slow/dropped) — a short-TTL "seen" set makes reprocessing a no-op instead
// of risking a duplicate product/message or a confusing repeat DM. 10
// minutes covers realistic retry windows without growing unbounded.
const seenUpdateIds = new TTLCache<number, true>(10 * 60 * 1000);

/** Returns true and records the id the first time it's seen; false (already seen) on repeats. */
export function markUpdateSeen(updateId: number): boolean {
  if (seenUpdateIds.get(updateId)) return false;
  seenUpdateIds.set(updateId, true);
  return true;
}
