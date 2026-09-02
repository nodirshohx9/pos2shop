/**
 * A plain `fetch()` has no timeout of its own — if the network stalls (a
 * dropped connection, a provider that never responds), it can hang
 * indefinitely. That was the root cause of the Telegram bot getting stuck
 * on "✨ Mahsulot tayyorlanmoqda..." for hours: every external call in
 * lib/ai (Gemini, OpenAI) and lib/telegram/api.ts was a bare `fetch()`.
 *
 * This wraps `fetch()` with an AbortController tied to a hard deadline —
 * every external HTTP call in this codebase should go through this instead
 * of calling `fetch()` directly.
 */
export async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs}ms: ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
