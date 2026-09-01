/**
 * Races a promise against a timeout so a slow/unreachable database never
 * blocks a bot response for its full network timeout (which can be tens of
 * seconds when the configured Supabase URL is unreachable/misconfigured).
 *
 * On timeout, resolves with `fallback` instead of rejecting — callers use
 * this for reads where "assume default" is safe (e.g. language
 * preference), never for writes or anything correctness-sensitive.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);

    promise.then(
      (value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      }
    );
  });
}
