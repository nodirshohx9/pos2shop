/**
 * `npm run telegram:bench` — safely measures the bot's real-world latency
 * without exposing secrets (tokens/keys are read from the environment and
 * never printed).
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
// Don't spam timing logs from the very calls we're independently timing here.
process.env.TELEGRAM_DISABLE_TIMING_LOGS = "1";

async function time<T>(fn: () => Promise<T>): Promise<{ ms: number; result?: T; error?: string }> {
  const start = performance.now();
  try {
    const result = await fn();
    return { ms: Math.round(performance.now() - start), result };
  } catch (err) {
    return { ms: Math.round(performance.now() - start), error: (err as Error).message };
  }
}

function line(label: string, value: string) {
  console.log(`${label.padEnd(28)} ${value}`);
}

async function main() {
  console.log("Post2Shop Telegram bench\n" + "=".repeat(40));

  const { isTelegramConfigured, getMe, getWebhookInfo } = await import("../lib/telegram/api");
  const { createAdminClient } = await import("../lib/supabase/admin");

  // --- Mode -----------------------------------------------------------
  if (!isTelegramConfigured()) {
    line("Telegram mode:", "mock (no TELEGRAM_BOT_TOKEN — bot runs against /dev/mock-bot only)");
  } else {
    const webhookCheck = await time(() => getWebhookInfo());
    const info = webhookCheck.result as { url?: string; last_error_message?: string } | undefined;
    if (webhookCheck.error) {
      line("Telegram mode:", `unknown — getWebhookInfo failed: ${webhookCheck.error}`);
    } else if (info?.url) {
      line("Telegram mode:", `webhook (${info.url})`);
      if (info.last_error_message) line("  last webhook error:", info.last_error_message);
      line("Duplicate polling:", "not possible — a webhook is active, so getUpdates cannot run concurrently (Telegram enforces one delivery mode).");
    } else {
      line("Telegram mode:", "no webhook registered — either using `npm run telegram` (long polling) or not wired up yet.");
      line(
        "Duplicate polling:",
        "cannot be safely checked from here without risking disrupting a real poller. To verify, run `npm run telegram` and watch for a '409 Conflict' in its own startup log — that means one is already running."
      );
    }
  }

  // --- getMe latency ----------------------------------------------------
  if (isTelegramConfigured()) {
    const me = await time(() => getMe());
    line("getMe latency:", me.error ? `FAILED after ${me.ms}ms: ${me.error}` : `${me.ms}ms (bot: @${(me.result as { username: string }).username})`);
  } else {
    line("getMe latency:", "skipped (mock mode)");
  }

  // --- DB ping ------------------------------------------------------------
  const dbPing = await time(async () => {
    const db = createAdminClient();
    const { error, count } = await db.from("shops").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return count;
  });
  line("Database ping:", dbPing.error ? `FAILED after ${dbPing.ms}ms: ${dbPing.error}` : `${dbPing.ms}ms (shops table reachable)`);

  // --- sendMessage round trip (only if a bench chat id is provided) -------
  const benchChatId = process.env.TELEGRAM_BENCH_CHAT_ID;
  if (isTelegramConfigured() && benchChatId) {
    const { sendMessage } = await import("../lib/telegram/api");
    const send = await time(() => sendMessage(Number(benchChatId), "🩺 Post2Shop latency bench ping"));
    line("sendMessage latency:", send.error ? `FAILED after ${send.ms}ms: ${send.error}` : `${send.ms}ms (sent to TELEGRAM_BENCH_CHAT_ID)`);
  } else if (isTelegramConfigured()) {
    line("sendMessage latency:", "skipped — set TELEGRAM_BENCH_CHAT_ID (your own chat id) to test a real send");
  } else {
    line("sendMessage latency:", "skipped (mock mode)");
  }

  console.log("\nDone. Targets: /start and button taps should feel near-instant once the values above are in the tens-to-low-hundreds of ms range.");
}

main().catch((err) => {
  console.error("[telegram-bench] fatal:", err);
  process.exit(1);
});
