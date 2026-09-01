# Post2Shop

**Sell on Telegram. Your website updates itself.**

Post2Shop is **Telegram-first**. A seller's entire day-to-day workflow —
creating a shop, connecting a channel, adding/editing products, hiding items
— happens by chatting with the bot. The website exists for three things:
public storefronts, the (optional) seller dashboard for deeper management,
and a "Website Builder" onboarding flow for sellers who'd rather not use
Telegram to set up their shop. The core product loop is entirely inside
Telegram.

---

## 1. What was implemented

### Telegram bot (the primary interface)
- **Main menu** on `/start`: 🛍 Create a website · 📢 Connect my Telegram
  channel · ⚙️ My shops · ❓ Help ([lib/telegram/menu.ts](lib/telegram/menu.ts)).
- **Channel-connect flow**, entirely inside the bot ([lib/telegram/channel-connect.ts](lib/telegram/channel-connect.ts)):
  ask shop name → ask slug → instructions to add the bot as channel admin →
  seller **forwards any message from the channel** to the bot → the bot
  verifies it's actually an admin there (`getChatMember`) → creates the shop
  + channel record → confirms with an "Open Store" button.
- **Automatic product ingestion** from real channel posts, edits, and
  forwarded old posts, all through one shared pipeline
  ([lib/products/ingest.ts](lib/products/ingest.ts)). If a critical field
  (price) is missing, the bot DMs the seller **"⚠️ I need one more detail —
  Price?"** and their next reply fills it in directly — no dashboard trip.
- **Old-post import with confirmation**: forwarding a post from an
  *already-connected* channel prompts "Import this into `<Shop>`? ✅/❌"
  before creating anything.
- **Bot-native product management**: `/myshops`, `/products`, and inline
  `[View] [Edit] [Hide]` buttons per product
  ([lib/telegram/shop-commands.ts](lib/telegram/shop-commands.ts),
  [lib/telegram/product-commands.ts](lib/telegram/product-commands.ts)).
  Editing name/price/description/availability happens by replying to the
  bot's question directly in chat — never routed to the dashboard for these.
- **Persisted conversation state** — every multi-step flow (channel connect,
  field edits, import confirmations) is stored in the `telegram_bot_sessions`
  table ([lib/telegram/session.ts](lib/telegram/session.ts)), not in memory,
  so it survives serverless cold starts.
- **Mock mode, no bot token required** — when `TELEGRAM_BOT_TOKEN` is unset,
  every outgoing Telegram API call is intercepted and recorded instead of
  failing ([lib/telegram/api.ts](lib/telegram/api.ts)). `/dev/mock-bot` is a
  small chat UI that drives the *exact same* conversation handlers
  ([lib/telegram/dispatch.ts](lib/telegram/dispatch.ts)) end-to-end.

### AI parsing (unchanged core guarantee)
A zero-dependency regex/heuristic parser works with no API key; an optional
Anthropic provider can be enabled. Every AI output is sanitized against the
source caption — price/size/color/delivery claims that aren't textually
verifiable are stripped, never invented ([lib/ai/](lib/ai)).

### Website (secondary interface)
- **Public storefront** — `/shop/[slug]`, 5 themes, search/filter, Telegram
  order CTA. Unchanged and fully working.
- **Website Builder** (`/onboarding/create`) — the destination for the bot's
  "🛍 Create a website" button. A short logged-in web form (name, slug,
  category, theme) creates a shop without needing a Telegram channel at all.
  Its owner can connect a channel later from `/dashboard/telegram` (a
  `/connect CODE` message posted in the channel — the fallback pairing method
  for shops that didn't originate from the bot's conversational flow).
- **Seller dashboard** (`/dashboard`) — optional, for advanced/bulk
  management. A normal seller never needs to open it.
- **Admin panel** (`/admin`) — totals, recent shops, per-shop detail.

## 2. What currently works right now

- **Without any credentials at all** (just a Supabase project): the full
  Telegram conversation via `/dev/mock-bot` — main menu, channel connect,
  channel-post ingestion, missing-field follow-up, `/myshops`/`/products`,
  product editing, old-post import — every flow described above, verified
  end-to-end.
- The public storefront, dashboard, admin panel, and Website Builder.
- `/dev/mock-telegram` — a lower-level tool that calls the ingestion pipeline
  directly (useful for testing just the parser, without the conversation).

## 3. What requires credentials

| Feature | Requires |
|---|---|
| Everything in the app | A Supabase project (free tier is fine) |
| Real Telegram bot (talking to actual Telegram, not `/dev/mock-bot`) | `TELEGRAM_BOT_TOKEN`, a public HTTPS URL for the webhook |
| AI-assisted parsing/copy (optional) | `ANTHROPIC_API_KEY` (otherwise the built-in heuristic parser is used, with identical guardrails) |

## 4. Environment variables

See [`.env.example`](.env.example) for the full annotated list. Summary:

```
NEXT_PUBLIC_SUPABASE_URL          # required
NEXT_PUBLIC_SUPABASE_ANON_KEY     # required
SUPABASE_SERVICE_ROLE_KEY         # required (server-only)
NEXT_PUBLIC_APP_URL               # required (used to build shop links, bot buttons)

TELEGRAM_BOT_TOKEN                # optional — unset = mock mode (/dev/mock-bot)
TELEGRAM_BOT_USERNAME             # optional — shown in bot messages + homepage CTA
TELEGRAM_WEBHOOK_SECRET           # optional — required once TELEGRAM_BOT_TOKEN is set

AI_PROVIDER=mock                  # "mock" (default) or "anthropic" — used for parsing channel-post captions
ANTHROPIC_API_KEY                 # optional
ANTHROPIC_MODEL=claude-sonnet-5   # optional

# Website copy + Telegram caption/image generation (see §12) — these are dev
# fallbacks; the persistent way to configure them is /dashboard/settings/ai.
OPENAI_API_KEY                    # optional
GEMINI_API_KEY                    # optional
APP_ENCRYPTION_KEY                # required only to SAVE keys via /dashboard/settings/ai
```

---

## 5. Supabase setup

1. Create a project at [supabase.com](https://supabase.com) (free tier).
2. Project Settings → API → copy the **Project URL**, **anon public** key,
   and **service_role** key into `.env.local`.
3. Open the SQL Editor and run, in order:
   - [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) — schema, triggers, RLS.
   - [`supabase/migrations/0002_storage.sql`](supabase/migrations/0002_storage.sql) — the public `shop-logos` bucket + policies.
4. Authentication → Providers → Email: for local testing, turn **off**
   "Confirm email" so signup logs you in immediately.
5. (Optional) **Google sign-in** — `/login` has a "Google orqali davom etish"
   button already wired up; to make it work:
   1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials) →
      create an OAuth 2.0 Client ID (type: Web application).
   2. Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`
      (Supabase shows you this exact URL on the provider settings page below).
   3. Supabase Dashboard → Authentication → Providers → **Google** → paste the
      Client ID and Client Secret → Save.
   4. Supabase Dashboard → Authentication → URL Configuration → add your app's
      origin(s) to **Redirect URLs** (e.g. `http://localhost:3000/auth/callback`
      for local dev, and your production URL's `/auth/callback` once deployed).

   The app-side callback route is [app/auth/callback/route.ts](app/auth/callback/route.ts) —
   nothing else to configure on the Post2Shop side. Until Google is enabled in
   Supabase, clicking the button just shows an error from Supabase; email/password
   sign-in is unaffected either way.
6. (Optional, for the admin panel) After creating your dashboard account:
   ```sql
   update public.profiles set is_admin = true where email = 'you@example.com';
   ```

## 6. Local development

```bash
npm install
cp .env.example .env.local   # fill in your Supabase values, or leave the placeholders — see below
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

**`npm run dev` is the only recommended way to run this locally.** It sets
`NODE_ENV=development`, which is what lets the app run with zero Supabase
credentials in the first place (see the placeholder-config note below).
Don't use `npm run build && npm start` for local testing — that's
production mode (`NODE_ENV=production`), which *requires* real Supabase
credentials and fails fast on purpose if they're missing.

> **Seeing "Supabase is not configured for production" while testing
> locally?** That error only fires in production mode. If you only ran
> `npm run dev`, the most common cause is a leftover `next start` (or an
> old `npm run dev`) process still bound to the port from an earlier
> build/test — kill it and restart. On Windows:
> `netstat -ano | findstr :3000` to find the PID, then `taskkill /PID <pid> /F`.
> On macOS/Linux: `lsof -i :3000` then `kill <pid>`.

### Running without real Supabase credentials

You do not need a Supabase project to develop the Telegram bot. If
`NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are missing or
still hold the placeholder values from `.env.example`, the app
automatically uses an in-memory development data store (see
`lib/supabase/dev-store.ts`) for Telegram sessions, conversation drafts,
language, connected channels, and seller preferences — `/start`, `/help`,
"Create Product Post", `/skip`, and the rest of the conversation all work
end-to-end. It's process-local and resets when the dev server restarts;
configure a real Supabase project (section 5) once you need data to
persist. This fallback is **development-only** — a production run
(`NODE_ENV=production`) always requires real credentials.

```bash
npm run typecheck
npm run lint
npm run build
```

## 7. Testing the Telegram flows without a real bot token

Leave `TELEGRAM_BOT_TOKEN` unset and go to **`/dev/mock-bot`**. It's a chat
UI backed by `/api/dev/mock-bot-update`, which feeds synthetic Telegram
updates into `processTelegramUpdate()` — the *same* function the real
webhook calls — and shows you the bot's replies, including tappable inline
buttons. You can:

- Send `/start` and walk the main menu.
- Tap "📢 Connect my Telegram channel", give it a name/slug, then use the
  "Simulate forwarding a channel post" panel to fake a forwarded message from
  a channel (any numeric channel id, e.g. `-1001111111111`) — the bot treats
  the bot as always-admin in mock mode, so the channel connects immediately.
- Use the same forward panel again with a real caption + the *same* channel
  id to simulate a live channel post arriving.
- Type replies to the bot's follow-up questions (missing price, field edits)
  directly in the text box.
- Run `/myshops`, `/products`, tap `Edit`/`Hide` on a product.

`/dev/mock-telegram` is a separate, lower-level tool for testing just the
parsing → product pipeline (paste a caption, optional image URL, no
conversation).

Both dev routes hard-check `NODE_ENV !== "production"` and refuse to run
otherwise.

## 8. Performance

The bot is designed so simple commands never wait on anything slow:

- **Timing logs.** Every update logs its own stage timings —
  `[telegram#N] update <id> (<kind>): <stage> +Xms` — from the webhook route
  down through language resolution, DB calls, and the final `sendMessage`.
  Set `TELEGRAM_DISABLE_TIMING_LOGS=1` to turn them off.
- **In-memory caching** ([lib/telegram/cache.ts](lib/telegram/cache.ts)) —
  language preference, channel→shop mapping, and shop plan/slug/owner are
  cached with short TTLs, so repeat `/start`/`/help`/button taps from the
  same seller don't touch the database at all.
- **A hard timeout on the one remaining hot-path DB read**
  ([lib/telegram/with-timeout.ts](lib/telegram/with-timeout.ts)) — if the
  database is slow or unreachable, the bot falls back to a default instead
  of hanging.
- **AI is skipped whenever the fast local parser is confident** — a caption
  with a clear price and name (`"750 000 so'm"`) never triggers a network AI
  call, even with `AI_PROVIDER=anthropic` configured.
- `answerCallbackQuery` is called immediately on every button tap, before
  any processing, so Telegram's loading spinner clears right away.

Run `npm run telegram:bench` any time to check real-world latency:

```bash
npm run telegram:bench
```

It reports `getMe` latency, a database ping, current delivery mode
(webhook vs. polling), and whether duplicate polling is possible — without
ever printing your token or keys.

### An alternative to tunnels: long polling

Webhooks need a public HTTPS URL (a tunnel, or a real deployment). For local
development without any tunnel, run the bot as a long-polling worker
instead:

```bash
npm run dev         # terminal 1 — the Next.js app (public shop, dashboard)
npm run telegram    # terminal 2 — long-polling worker, no public URL needed
```

`npm run telegram` deletes any existing webhook on startup (Telegram only
allows one delivery mode at a time), then holds a `getUpdates` long-poll
open and processes updates the instant they arrive — no artificial sleep
loops between polls. If you accidentally run it twice, Telegram returns a
`409 Conflict` to the second instance and it exits immediately instead of
competing with the first.

## 9. Connecting a real Telegram bot

### Creating the bot with BotFather
1. Open Telegram, message [@BotFather](https://t.me/BotFather).
2. Send `/newbot`, give it a display name, then a username ending in `bot`
   (e.g. `Post2ShopBot`).
3. BotFather replies with an API token — copy it.

### Where to paste the token
In `.env.local` (or your Vercel project's environment variables):
```
TELEGRAM_BOT_TOKEN=123456789:AAExampleTokenFromBotFather
TELEGRAM_BOT_USERNAME=Post2ShopBot
TELEGRAM_WEBHOOK_SECRET=<run: openssl rand -hex 32>
```
As soon as `TELEGRAM_BOT_TOKEN` is set, mock mode turns off — `/dev/mock-bot`
will refuse to run, and the bot only responds to real Telegram messages via
the webhook.

### Starting the bot locally
Webhooks need a public HTTPS URL. Two options:

**Option A — long polling, no tunnel needed (simplest):** see §8 above,
just run `npm run dev` + `npm run telegram` in two terminals. Skip the rest
of this subsection entirely.

**Option B — webhook + tunnel** (needed if you specifically want to test
the production-style webhook path locally):
```bash
npm run dev
npx cloudflared tunnel --url http://localhost:3000   # no account needed
```
(`ngrok http 3000` works too, but recent ngrok versions require a free
account/authtoken; Cloudflare's quick tunnel doesn't.) Then register the
webhook with the tunnel's URL:
```bash
npm run webhook:set -- https://<your-tunnel-domain>
```
(This calls Telegram's `setWebhook` with your URL + secret token — see
`scripts/set-telegram-webhook.mjs`.)

### Testing /start
In Telegram, search for your bot's username and send `/start`. You should
immediately get the 4-button main menu.

### Connecting a test Telegram channel
1. Create a Telegram channel (or use an existing test one) if you don't have
   one — Telegram → New Channel.
2. In your channel: **Administrators → Add Administrator** → add your bot.
   (Bots only receive channel posts when they're an admin.)
3. In the bot chat: `/start` → **📢 Connect my Telegram channel** → answer
   shop name and slug.
4. Open your channel, pick any existing message (or post a throwaway one),
   tap **Forward**, and send it to your bot's private chat.
5. The bot verifies it's an admin of that channel and replies **"✅ Channel
   connected!"** with an "Open Store" button.

### Testing a real channel product post
1. In your now-connected channel, post a photo with a caption like:
   ```
   Nike Air Max
   750 000 so'm
   40-44 razmer
   Toshkent bo'ylab dostavka bor
   Buyurtma uchun @sellername
   ```
2. Within a few seconds you should get a private DM from the bot: **"✅
   Product added"** with the parsed name/price and `[View] [Edit] [Hide]`
   buttons.
3. Visit your shop (`NEXT_PUBLIC_APP_URL/shop/<slug>`) — the product is
   there automatically.
4. Try editing the channel post's caption — Telegram sends an
   `edited_channel_post` update and the matching product updates in place.

### Known Telegram API limitations (by design, documented here)
- **No channel history access.** The Bot API cannot retrieve messages posted
  before the bot joined. Workaround: forward the old post to the bot
  directly — it detects `forward_from_chat` and, for an already-connected
  channel, asks **"Import this product into `<Shop>`?"** before creating it.
- **No reliable delete events.** If a seller deletes a channel post, Telegram
  does not reliably notify bots. Post2Shop does not fake this — hide/delete
  the product via `/products` in the bot, or from the dashboard.
- **Photo albums** (multiple photos in one post) arrive as several
  `channel_post` updates sharing a `media_group_id`, with only the first
  carrying the caption. The webhook buffers this on a best-effort basis
  ([lib/telegram/channel-posts.ts](lib/telegram/channel-posts.ts)) and
  attaches extra photos to the product created from the first message.

## 10. The "Website Builder" path (no Telegram channel yet)

Some sellers want a shop before they've decided on a channel, or prefer a
web form. From the bot's main menu, **🛍 Create a website** opens
`/onboarding/create` (requires a Supabase Auth login). It creates a shop tied
to the web account directly (no `telegram_owner_id`). That shop can connect a
channel later from `/dashboard/telegram`, which generates a `/connect CODE`
message to post once in the channel — the fallback pairing method for shops
that didn't originate from the bot's conversational flow.

Separately, any shop *can* be linked to a dashboard account after the fact:
send the bot `/link` to get a one-time code, then redeem it at
`/onboarding/link`.

## 11. Deploying to Vercel

1. Push this repo to GitHub.
2. Import it in [Vercel](https://vercel.com/new).
3. Add all the environment variables from `.env.example`.
4. Deploy. Note your production URL, set `NEXT_PUBLIC_APP_URL` to it, and
   redeploy (so bot-generated links/buttons are correct).
5. Point the Telegram webhook at your Vercel URL (§9, "Starting the bot
   locally" step, using the production URL instead of a tunnel).
6. Re-run the Supabase migrations against your production project if it
   differs from the one you developed against.

## 12. AI Product Generation (Website + Telegram Post)

Two primary services, from one product entry:

- **Website Generator** ([app/create/website](app/create/website)) — AI writes a
  headline, description, features, and FAQ around your product facts (never
  inventing price/material/warranty/delivery claims — see
  [lib/ai/marketing-guardrails.ts](lib/ai/marketing-guardrails.ts)) and layers
  it onto the existing public product page.
- **Telegram Post Generator** ([app/create/telegram](app/create/telegram), and
  the bot's "📢 Telegram Channel Post" flow) — a structured, validated caption
  ([lib/ai/telegram-caption-generator.ts](lib/ai/telegram-caption-generator.ts))
  in one of 6 styles (Premium/Minimal/Fashion/Electronics/Urgent Sale/Luxury)
  plus a preview image, ready to send straight to a connected channel.

**Preview images** ([lib/preview/render-card.tsx](lib/preview/render-card.tsx))
use `next/og`'s `ImageResponse` (already bundled with Next.js — no extra
native deps) to compose a 1080×1350 marketing card server-side, with zero AI
required. This is always the fallback; an image AI provider (System B, see
[lib/ai/image-provider.ts](lib/ai/image-provider.ts)) can be layered on top
later without changing any call sites.

**Configuring AI providers** — `/dashboard/settings/ai` (admin-only, same
`profiles.is_admin` flag as `/admin`) lets you pick a text provider
(OpenAI/Anthropic/Gemini/mock) and an image provider (OpenAI/Gemini/template
renderer/mock) and save API keys. Keys are AES-256-GCM encrypted with
`APP_ENCRYPTION_KEY` before being stored and are **never** sent back to any
client — the UI only ever shows "Configured ✅". `.env.local` keys
(`OPENAI_API_KEY`/`ANTHROPIC_API_KEY`/`GEMINI_API_KEY`) work too, for local
dev, and are used whenever no database setting exists. With nothing
configured anywhere, everything runs in mock mode: deterministic template
copy for text, the template renderer for images — the app is fully
functional with zero AI credentials.

**Product library** — `/dashboard/products` and the bot's `/products`
("🛍 My Products") both list saved products with **[🌐 Website] [📢 Telegram
Post] [✏️ Edit] [🗑 Delete]**, so a product is entered once and reused for
either or both outputs at any time.

---

## Project structure

```
app/
  page.tsx                      marketing home page — "Start with Telegram" is the primary CTA
  login/                        Supabase Auth sign in/up
  onboarding/create/            Website Builder (bot's "Create a website" destination)
  onboarding/link/              redeem a bot-issued /link code to attach a shop to a web account
  dev/mock-bot/                 dev-only: full Telegram conversation tester (mock mode)
  dev/mock-telegram/            dev-only: raw parsing → product pipeline tester
  shop/[slug]/                  public storefront
  shop/[slug]/[productSlug]/    public product page
  dashboard/                    seller dashboard (optional, protected)
  admin/                        internal admin panel (protected + is_admin)
  api/telegram/webhook/         the one real Telegram webhook endpoint
  api/dev/                      dev-only mock endpoints (disabled in production)
  api/analytics/track/          client-side event beacon endpoint
components/
  ui/                           small hand-rolled shadcn-style primitives
  store/                        public storefront components
  dashboard/                    dashboard + Website Builder + link-code components
  dev/                          dev tool components (mock bot chat UI)
lib/
  telegram/
    api.ts                      Bot API client + mock-mode outgoing-call interception
    dispatch.ts                 single entry point: routes any Telegram update to the right handler
    menu.ts                     /start main menu + its callbacks
    channel-connect.ts          connect-channel flow, forward verification, old-post import offer
    shop-commands.ts            /myshops, /products, shop-scoped product listing
    product-commands.ts         product edit menu, field-edit conversation, hide/show, availability
    channel-posts.ts            real channel_post / edited_channel_post ingestion + /connect CODE fallback
    account-link.ts             /link — optional dashboard account linking
    session.ts                  persisted conversation state (telegram_bot_sessions)
    product-format.ts           shared "✅ Product added" card formatting
  ai/                           provider abstraction, mock + Anthropic providers, extractor/sanitizer
  products/                     the shared Telegram-post → product ingestion pipeline
  supabase/                     server/browser/admin Supabase clients + middleware
  analytics/                    event tracking + aggregation
  plans.ts, themes.ts, constants.ts, slug.ts, utils.ts
types/                          shared TypeScript types (mirrors the DB schema)
supabase/migrations/            SQL schema, RLS policies, storage bucket
proxy.ts                        Next.js 16 "Proxy" (formerly middleware): auth guard + session refresh
scripts/set-telegram-webhook.mjs
```

## Security notes

- All dashboard/admin/onboarding routes are protected in `proxy.ts` (redirect
  to `/login` when unauthenticated) and further scoped by Postgres RLS
  (`auth.uid()` must own the shop).
- `SUPABASE_SERVICE_ROLE_KEY` is only ever imported from server-only files
  (`lib/supabase/admin.ts`) used by the webhook, dev tools, and a few
  narrowly-scoped server actions — never bundled to the client.
- The Telegram webhook verifies `X-Telegram-Bot-Api-Secret-Token` against
  `TELEGRAM_WEBHOOK_SECRET` before processing anything.
- Every bot-driven product edit/hide/show verifies the caller's Telegram user
  id actually owns the shop the product belongs to before writing
  ([lib/telegram/product-commands.ts](lib/telegram/product-commands.ts)),
  independent of Telegram-side authenticity (which the webhook secret + TLS
  already establish).
- Logo uploads are validated client-side (type + 2MB size) and storage RLS
  restricts writes to the owning shop's folder.
- The dev-only mock routes hard-check `NODE_ENV === "production"` (refuse to
  run) and `/api/dev/mock-bot-update` additionally refuses to run once a real
  `TELEGRAM_BOT_TOKEN` is configured.

## MVP scope boundaries (intentionally not built)

Per the product spec, this MVP deliberately excludes: real payments/billing,
a full order/inventory system, customer accounts, a mobile app, a
drag-and-drop site builder, a CRM, custom-domain automation, affiliates, and
advertising. The plan/limit fields exist so these can be layered on later
without a schema rewrite.

## Next 5 highest-priority improvements

1. **Real billing** — wire `subscriptions`/`shops.plan` to a payment
   provider instead of the current manual plan field.
2. **Robust media-group handling** — the current album buffering is
   best-effort (time-window heuristic); a durable queue would remove the
   race condition.
3. **Multi-channel / multi-shop per seller in the bot UX** — `/myshops`
   already lists multiple shops, but a seller with several channels has to
   run the connect flow once per channel; batching or clearer channel
   labeling would help at scale.
4. **Richer bot-side editing** — image reordering/removal and variant
   (size/color) editing currently require the dashboard; they could become
   bot conversations too.
5. **Real-time notifications** — Supabase Realtime so the dashboard reflects
   bot-driven changes (new products, edits) without a manual refresh.
