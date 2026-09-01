/**
 * Lightweight request-scoped timing profiler for the bot pipeline.
 *
 * Logs in the format: `[telegram] <label> +<deltaMs>ms (total <totalMs>ms)`
 * Never logs payloads, tokens, or message content — only stage names and
 * durations, so it's safe to leave on in production if desired.
 *
 * Enabled by default; set TELEGRAM_DISABLE_TIMING_LOGS=1 to silence it
 * (e.g. for a quiet production deploy once you've verified latency).
 */

const ENABLED = process.env.TELEGRAM_DISABLE_TIMING_LOGS !== "1";

export interface Timer {
  mark(label: string): void;
  /** Elapsed ms since the timer was created. */
  elapsed(): number;
}

let requestCounter = 0;

export function startTimer(context: string): Timer {
  const id = ENABLED ? ++requestCounter : 0;
  const start = performance.now();
  let last = start;

  return {
    mark(label: string) {
      if (!ENABLED) return;
      const now = performance.now();
      const delta = Math.round(now - last);
      const total = Math.round(now - start);
      last = now;
      console.log(`[telegram#${id}] ${context}: ${label} +${delta}ms (total ${total}ms)`);
    },
    elapsed() {
      return Math.round(performance.now() - start);
    },
  };
}

/**
 * Times a single async operation and logs it as one mark. Takes the
 * thenable directly (not a thunk) so Supabase's query builders — which are
 * lazily-executed thenables, not real Promise instances — can be passed
 * straight through without TypeScript's generic inference tripping over
 * their complex builder types, e.g. `timed("db:x", db.from("t").select("*"))`.
 * Building the query is synchronous/free; only awaiting it hits the network,
 * so timing starts here is still accurate.
 */
export async function timed<T>(label: string, promiseLike: PromiseLike<T>): Promise<T> {
  if (!ENABLED) return promiseLike;
  const start = performance.now();
  try {
    return await promiseLike;
  } finally {
    console.log(`[telegram] ${label} +${Math.round(performance.now() - start)}ms`);
  }
}
