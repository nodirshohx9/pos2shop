import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createDevStoreClient } from "./dev-store";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

// Every request the Supabase client makes goes through this — a real but
// unreachable/overloaded database must never be able to hang a request
// forever (this is what let a stuck DB write leave the Telegram bot on
// "✨ Mahsulot tayyorlanmoqda..." indefinitely). Generous enough that a
// genuinely slow-but-working production database still succeeds normally;
// the tighter, dev-specific 3s budget for session/language lookups lives
// in lib/telegram/session.ts on top of this.
const DB_FETCH_TIMEOUT_MS = 10_000;

// The exact placeholder values shipped in .env.example / a fresh .env.local
// scaffold. Recognizing these lets us skip the network entirely instead of
// waiting out a real (and slow — DNS/connect failures against a fake host
// take several seconds) request that was always going to fail.
const PLACEHOLDER_VALUES = new Set([
  "https://placeholder.supabase.co",
  "placeholder-anon-key",
  "placeholder-service-role-key",
]);

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return false;
  if (PLACEHOLDER_VALUES.has(value)) return true;
  // Also catch "https://<anything>placeholder<anything>.supabase.co" style
  // edits, and any *.supabase.co host that's obviously not a real project.
  return /placeholder/i.test(value);
}

/**
 * True when Supabase is configured with the literal placeholder values from
 * .env.example (or clearly placeholder-shaped ones), as opposed to missing
 * entirely or a real (possibly just unreachable) project. Checked BEFORE any
 * network call — this is what lets development fall back to the in-memory
 * store instantly instead of waiting out a ~7s DNS/connect failure.
 */
export function isPlaceholderSupabaseConfig(): boolean {
  return (
    isPlaceholder(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    isPlaceholder(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    isPlaceholder(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

/**
 * `next dev` (recommended for local work — see README) reliably sets
 * NODE_ENV=development; `next build` + `next start` reliably set it to
 * "production". Checked explicitly (both directions) rather than only
 * inferring "not production" so the intent here is auditable: a real
 * production run is the ONLY thing that should ever hard-fail.
 */
function isProductionMode(): boolean {
  return process.env.NODE_ENV === "production";
}
function isDevelopmentMode(): boolean {
  return process.env.NODE_ENV === "development";
}

/**
 * Service-role Supabase client. Bypasses Row Level Security.
 *
 * ONLY use this in trusted server-side code that never runs in the browser:
 * the Telegram webhook handler, the dev mock-importer, and admin-only server
 * actions. Never import this file from a Client Component or expose
 * SUPABASE_SERVICE_ROLE_KEY to the client bundle.
 *
 * Placeholder/missing config is detected up front, never by waiting for a
 * failed network call:
 *  - development (NODE_ENV=development, e.g. `npm run dev`): transparently
 *    returns the in-memory dev store (see ./dev-store.ts) so the whole bot
 *    — webhook, /start, /help, Create Product Post, /skip, session state —
 *    works with zero real credentials.
 *  - production (NODE_ENV=production, e.g. `npm run start` / `next start`):
 *    fails immediately with a clear error instead of hanging or silently
 *    using fake data.
 *  - anything else (NODE_ENV unset/"test", e.g. a standalone tsx script):
 *    treated as development-safe — the dev store is used, with a note in
 *    the log, since a real production deploy always sets NODE_ENV=production
 *    itself and never leaves it unset.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const configured = Boolean(url && serviceKey);

  if (!configured || isPlaceholderSupabaseConfig()) {
    if (isProductionMode()) {
      throw new Error(
        "Supabase is not configured for production (missing or placeholder NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY). " +
          "Set real project credentials in your production environment — see .env.example. " +
          "If you're actually testing locally, this means something is running in production mode: " +
          "use `npm run dev` (not `npm run build && npm start`), and check for a leftover `next start` " +
          "process still bound to your port from an earlier build/test (e.g. `netstat -ano | findstr :3000` " +
          "on Windows, then stop that process) — a stray production server is a common cause of seeing this " +
          "message while you believe you're in development."
      );
    }
    if (!isDevelopmentMode()) {
      console.warn(
        `[supabase] NODE_ENV is "${process.env.NODE_ENV ?? "unset"}" (neither "development" nor "production") — ` +
          "treating this as a development-safe context and using the in-memory dev store. Set NODE_ENV=production " +
          "explicitly for a real deploy."
      );
    }
    return createDevStoreClient();
  }

  return createSupabaseClient(url!, serviceKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) => fetchWithTimeout(String(input), init ?? {}, DB_FETCH_TIMEOUT_MS),
    },
  });
}

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
