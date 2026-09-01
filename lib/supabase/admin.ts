import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createDevStoreClient } from "./dev-store";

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
 * Service-role Supabase client. Bypasses Row Level Security.
 *
 * ONLY use this in trusted server-side code that never runs in the browser:
 * the Telegram webhook handler, the dev mock-importer, and admin-only server
 * actions. Never import this file from a Client Component or expose
 * SUPABASE_SERVICE_ROLE_KEY to the client bundle.
 *
 * Placeholder/missing config is detected up front, never by waiting for a
 * failed network call:
 *  - development: transparently returns the in-memory dev store (see
 *    ./dev-store.ts) so the whole bot works with zero real credentials.
 *  - production: fails immediately with a clear error instead of hanging.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const configured = Boolean(url && serviceKey);

  if (!configured || isPlaceholderSupabaseConfig()) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Supabase is not configured for production (missing or placeholder NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY). " +
          "Set real project credentials — see .env.example."
      );
    }
    return createDevStoreClient();
  }

  return createSupabaseClient(url!, serviceKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
