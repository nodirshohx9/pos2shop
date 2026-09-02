/**
 * Optional long-polling Telegram worker — an alternative to the webhook
 * route for local development when you don't want to run a public tunnel.
 *
 * Run with: `npm run telegram` (separate from `npm run dev`).
 *
 * - Uses Telegram's getUpdates long-polling correctly: each request blocks
 *   on Telegram's end for up to POLL_TIMEOUT_SECONDS waiting for an update,
 *   so there is no "poll every N seconds" sleep loop — the loop re-issues
 *   the request immediately after each response (whether it contained
 *   updates or timed out empty).
 * - Deletes any existing webhook on startup (Telegram allows only one
 *   delivery mode per bot at a time).
 * - Maintains `offset` = last processed update_id + 1, so acknowledged
 *   updates are never re-delivered.
 * - If Telegram returns 409 Conflict (another getUpdates poller is already
 *   running for this token), this exits immediately with a clear message
 *   instead of retry-storming — that's the mechanism that keeps `npm run
 *   telegram` safe to accidentally run twice.
 * - On any other transient error, backs off briefly (a few seconds, not a
 *   tight loop) before retrying.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function loadEnvLocal() {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const envPath = path.join(dir, "..", ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvLocal();

const POLL_TIMEOUT_SECONDS = 30;
const ERROR_BACKOFF_MS = 3000;

async function main() {
  const { deleteWebhook, getMe, getUpdates } = await import("../lib/telegram/api");
  const { createAdminClient } = await import("../lib/supabase/admin");
  const { processTelegramUpdate } = await import("../lib/telegram/dispatch");

  if (!process.env.TELEGRAM_BOT_TOKEN) {
    console.error("TELEGRAM_BOT_TOKEN is not set. Nothing to poll — see README.md 'Connecting a real Telegram bot'.");
    process.exit(1);
  }

  console.log("[telegram-poll] deleting any existing webhook (polling and webhooks are mutually exclusive)...");
  try {
    await deleteWebhook();
  } catch (err) {
    console.warn("[telegram-poll] deleteWebhook failed (continuing anyway):", (err as Error).message);
  }

  const me = await getMe();
  console.log(`[telegram-poll] running as @${me.username} (id ${me.id}). Long-polling started.`);

  // A loud, impossible-to-miss check — repeated confusion over "why isn't
  // the AI feature working" always traced back to this same cause,
  // silently buried a dozen lines into later logs. Never blocks startup;
  // the bot works fine (deterministic fallback) either way.
  if ((process.env.AI_PROVIDER || "mock") === "gemini" && process.env.GEMINI_API_KEY) {
    try {
      const { pingGemini, geminiModel } = await import("../lib/ai/text-client");
      const result = await pingGemini(process.env.GEMINI_API_KEY);
      if (result.ok) {
        console.log(`[telegram-poll] Gemini check OK (model ${geminiModel()}, ${result.latencyMs}ms).`);
      } else if (result.error?.includes("429") || result.error?.toLowerCase().includes("quota")) {
        // Distinct from a genuinely broken key: the key IS valid, the
        // free-tier quota is just temporarily used up. Every AI step
        // already falls back to local templates on this, and it resolves
        // on its own once the quota window resets (or with billing).
        console.warn(
          "\n" +
            "⚠️  Gemini quota exceeded right now — key is fine, this is temporary.\n" +
            `   ${result.error}\n` +
            "   Research, AI captions, and the internet photo search will fall back to\n" +
            "   local templates until the quota resets. See https://ai.dev/rate-limit\n" +
            "   or enable billing on the project for more headroom.\n"
        );
      } else {
        console.warn(
          "\n" +
            "⚠️  ⚠️  ⚠️  GEMINI_API_KEY IS NOT WORKING  ⚠️  ⚠️  ⚠️\n" +
            `   ${result.error}\n` +
            "   Research, AI captions, and the internet photo search will all silently\n" +
            "   fall back to local templates until this is fixed. Get a real key from\n" +
            "   https://aistudio.google.com/apikey and run `npm run ai:check` to verify.\n"
        );
      }
    } catch (err) {
      console.warn("[telegram-poll] Gemini check itself failed (non-fatal):", (err as Error).message);
    }
  }

  let offset = 0;
  let running = true;
  const stop = () => {
    console.log("\n[telegram-poll] shutting down...");
    running = false;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const db = createAdminClient();

  while (running) {
    let updates: Awaited<ReturnType<typeof getUpdates>>;
    try {
      // This call blocks (server-side, held open by Telegram) for up to
      // POLL_TIMEOUT_SECONDS — that's the long-poll, not a client sleep.
      updates = await getUpdates(offset, POLL_TIMEOUT_SECONDS);
    } catch (err) {
      const errorCode = (err as { errorCode?: number }).errorCode;
      if (errorCode === 409) {
        console.error(
          "[telegram-poll] 409 Conflict — another getUpdates poller is already running for this bot token. Exiting instead of competing with it."
        );
        process.exit(1);
      }
      console.error("[telegram-poll] getUpdates failed, retrying shortly:", (err as Error).message);
      await new Promise((r) => setTimeout(r, ERROR_BACKOFF_MS));
      continue;
    }

    for (const update of updates as Array<{ update_id: number }>) {
      offset = update.update_id + 1;
      // Process immediately, one at a time, in receipt order — no waiting
      // for a "next cycle". A failure in one update is logged and doesn't
      // stop the others or crash the worker.
      try {
        await processTelegramUpdate(db, update as Parameters<typeof processTelegramUpdate>[1]);
      } catch (err) {
        console.error(`[telegram-poll] error handling update ${update.update_id}:`, err);
      }
    }
  }

  process.exit(0);
}

main().catch((err) => {
  console.error("[telegram-poll] fatal:", err);
  process.exit(1);
});
