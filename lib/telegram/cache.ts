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

// Language rarely changes mid-session; 10 minutes keeps repeat /start and
// callback taps from ever touching the DB.
export const languageCache = new TTLCache<number, string>(10 * 60 * 1000);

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
