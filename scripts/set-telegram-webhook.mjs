#!/usr/bin/env node
/**
 * Registers the Post2Shop webhook URL with Telegram.
 *
 * Usage:
 *   node scripts/set-telegram-webhook.mjs https://your-app.vercel.app
 *
 * Reads TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET from the environment
 * (e.g. `.env.local` — load it first with a tool like `dotenv-cli`, or just
 * export the vars in your shell).
 */

const baseUrl = process.argv[2];
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!baseUrl) {
  console.error("Usage: node scripts/set-telegram-webhook.mjs https://your-app.vercel.app");
  process.exit(1);
}
if (!token) {
  console.error("Missing TELEGRAM_BOT_TOKEN in the environment.");
  process.exit(1);
}
if (!secret) {
  console.error("Missing TELEGRAM_WEBHOOK_SECRET in the environment.");
  process.exit(1);
}

const webhookUrl = `${baseUrl.replace(/\/$/, "")}/api/telegram/webhook`;

const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ["message", "channel_post", "edited_channel_post", "callback_query"],
  }),
});

const json = await res.json();
console.log(JSON.stringify(json, null, 2));
if (!json.ok) process.exit(1);
console.log(`\nWebhook set to: ${webhookUrl}`);
