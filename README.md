# Post2Shop

**Sell on Telegram. Your website updates itself.**

Post2Shop turns a Telegram sales channel into an automatically updated online
store. Sellers keep doing what they already do — post a product photo +
caption in their Telegram channel — and Post2Shop's bot reads the post,
extracts structured product data, and creates/updates a public web shop
automatically. No double data entry.

---

## 1. What's implemented

- **Telegram bot onboarding** (`lib/telegram/onboarding.ts`) — `/start` walks
  a seller through creating a shop (name, slug, category, theme, contact),
  entirely inside Telegram, with inline-keyboard prompts.
- **Channel connection** (`lib/telegram/channel-posts.ts`) — a seller adds the
  bot as channel admin, then posts a one-time `/connect CODE` message in the
  channel to link it to their shop.
- **Automatic product ingestion** — new channel posts (`channel_post`),
  edits (`edited_channel_post`), and manually forwarded old posts are all
  parsed into structured products via one shared pipeline
  (`lib/products/ingest.ts`).
- **AI provider abstraction** (`lib/ai/`) — a zero-dependency regex/heuristic
  **mock parser** works out of the box; an **Anthropic** provider can be
  enabled with an API key. Every AI output is run through
  `sanitizeAgainstSource()`, which strips any price/size/color/delivery claim
  that isn't independently verifiable in the original caption — the model
  can polish copy, but it cannot invent facts.
- **Public storefront** (`/shop/[slug]`, `/shop/[slug]/[productSlug]`) — 5
  selectable visual themes (Minimal, Fashion, Premium, Electronics,
  Universal), search + category filter, responsive product grid, image
  gallery, and a Telegram order CTA.
- **Seller dashboard** (`/dashboard`) — overview stats, product management
  (edit, hide/publish, mark out of stock, delete, reorder/remove images),
  a Telegram-CTA-click "leads" list, basic analytics, shop settings (logo
  upload, theme, contact), and the channel-connect flow.
- **Admin panel** (`/admin`) — totals (users/shops/products/channels), recent
  shops, and a per-shop detail view.
- **Dev mode** (`/dev/mock-telegram`) — simulate an incoming Telegram post
  (paste a caption, optional image URL) and watch it flow through the real
  parsing → product pipeline, with zero Telegram/AI credentials.
- **Plan/limit scaffolding** (`lib/plans.ts`) — Free/Pro/Business limits
  (product cap, branding, themes, analytics tier) are enforced in the
  ingestion pipeline and the settings UI. No real billing.
- **Database schema + RLS** (`supabase/migrations/`) — full Postgres schema
  for shops, telegram channels, products, images, variants, message logs, AI
  parsing logs, analytics events, subscriptions, and bot conversation state,
  with Row Level Security policies.

## 2. What currently works right now (no credentials)

Without any Telegram or AI credentials, and using only a free Supabase
project:

- The marketing home page, login/signup, and dev tools.
- `/dev/mock-telegram` → creates real products in a real shop via the same
  code path the Telegram webhook uses.
- The public storefront and product pages for that shop, in all 5 themes.
- The full seller dashboard (once you link a shop to your account — see
  below).
- The admin panel (once your profile is flagged `is_admin`).

## 3. What requires credentials

| Feature | Requires |
|---|---|
| Everything in the app | A Supabase project (free tier is fine) |
| Real Telegram bot / onboarding / auto-import | `TELEGRAM_BOT_TOKEN`, a public HTTPS URL for the webhook |
| AI-assisted parsing/copy (optional) | `ANTHROPIC_API_KEY` (otherwise the built-in heuristic parser is used, with identical guardrails) |

## 4. Environment variables

See [`.env.example`](.env.example) for the full annotated list. Summary:

```
NEXT_PUBLIC_SUPABASE_URL          # required
NEXT_PUBLIC_SUPABASE_ANON_KEY     # required
SUPABASE_SERVICE_ROLE_KEY         # required (server-only)
NEXT_PUBLIC_APP_URL               # required (used to build shop links)

TELEGRAM_BOT_TOKEN                # optional — enables the real bot
NEXT_PUBLIC_TELEGRAM_BOT_USERNAME # optional — shown in UI copy
TELEGRAM_WEBHOOK_SECRET           # optional — required if TELEGRAM_BOT_TOKEN is set

AI_PROVIDER=mock                  # "mock" (default) or "anthropic"
ANTHROPIC_API_KEY                 # optional
ANTHROPIC_MODEL=claude-sonnet-5   # optional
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
   "Confirm email" so signup logs you in immediately (or check your inbox if
   you leave it on).
5. (Optional, for the admin panel) After creating your dashboard account,
   run in the SQL Editor:
   ```sql
   update public.profiles set is_admin = true where email = 'you@example.com';
   ```

## 6. Local development

```bash
npm install
cp .env.example .env.local   # fill in your Supabase values
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Useful checks:

```bash
npm run typecheck
npm run lint
npm run build
```

## 7. Testing with mock Telegram posts (no bot needed)

1. Go to `/dev/mock-telegram`.
2. Click **Create demo shop** if no shop exists yet.
3. Paste a caption, e.g.:
   ```
   Nike Air Max
   750000
   40-44 razmer
   Toshkent bo'ylab dostavka bor
   Buyurtma uchun @sellername
   ```
4. Submit — this calls the exact same `ingestTelegramPost()` pipeline the
   real Telegram webhook uses.
5. View the result at `/shop/<demo-shop-slug>`.

This endpoint (`/api/dev/mock-import`) and page are automatically disabled
when `NODE_ENV=production`.

## 8. Connecting a real Telegram bot

1. Message [@BotFather](https://t.me/BotFather) → `/newbot` → follow the
   prompts → copy the token.
2. Set `TELEGRAM_BOT_TOKEN` and `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` in your
   environment.
3. Generate a webhook secret: `openssl rand -hex 32` → set as
   `TELEGRAM_WEBHOOK_SECRET`.
4. Deploy (or tunnel your local server with something like `ngrok http 3000`
   to get a public HTTPS URL).
5. Register the webhook:
   ```bash
   npm run webhook:set -- https://your-public-url.example.com
   ```
   (this calls Telegram's `setWebhook` with your URL + secret token — see
   `scripts/set-telegram-webhook.mjs`).
6. In Telegram, message your bot: `/start`.

## 9. Connecting a real Telegram sales channel

1. In your Telegram channel, **Administrators → Add Administrator** → add
   your bot. (Bots only receive channel posts when they're an admin — being
   a plain member isn't enough, and isn't possible for bots in channels.)
2. In the bot chat, finish onboarding (or send `/myshop` if you already have
   a shop) to get a `/connect CODE` message.
3. **Post that exact message** (`/connect ABC123`) as a message *in the
   channel*. The bot detects it, links the channel to your shop, and DMs you
   a confirmation. You can delete the verification post afterward.
4. From then on, every new post in that channel is parsed and added to your
   shop automatically. Editing a channel post updates the matching product
   (if Telegram delivers the `edited_channel_post` event).

### Known Telegram API limitations (by design, documented here)

- **No channel history access.** The Bot API cannot retrieve messages posted
  before the bot joined. Workaround: open an old post in the channel, tap
  **Forward**, and send it directly to the bot in a private chat — the bot
  detects `forward_from_chat` and imports it the same way.
- **No reliable delete events.** If a seller deletes a channel post, Telegram
  does not reliably notify bots. Post2Shop does not fake this — sellers hide
  or delete the product manually from the dashboard.
- **Photo albums** (multiple photos in one post) arrive as several
  `channel_post` updates sharing a `media_group_id`, with only the first
  carrying the caption. The webhook buffers this (see
  `lib/telegram/channel-posts.ts`) and attaches extra photos to the product
  created from the first message, on a best-effort basis.

## 10. Linking your Telegram-created shop to the web dashboard

Shops are created via the bot (so shop creation never requires a web
account), but managing them from `/dashboard` requires a Supabase Auth
login:

1. Sign up at `/login`.
2. In Telegram, send the bot `/link`. It DMs you a one-time 6-character code
   (15 min expiry).
3. Go to `/onboarding/link`, enter the code. Your shop is now tied to your
   account and `/dashboard` unlocks.

## 11. Deploying to Vercel

1. Push this repo to GitHub.
2. Import it in [Vercel](https://vercel.com/new).
3. Add all the environment variables from `.env.example` in the Vercel
   project settings (Production + Preview as needed).
4. Deploy. Note your production URL.
5. Set `NEXT_PUBLIC_APP_URL` to that URL and redeploy (so bot-generated links
   are correct).
6. Point the Telegram webhook at it (§8, step 5) using your Vercel URL.
7. Re-run the Supabase migrations against your production project if it's
   different from the one you developed against.

---

## Project structure

```
app/
  page.tsx                     marketing home page
  login/                       Supabase Auth sign in/up
  onboarding/link/             redeem a bot-issued link code
  dev/mock-telegram/           dev-only Telegram post simulator
  shop/[slug]/                 public storefront
  shop/[slug]/[productSlug]/   public product page
  dashboard/                   seller dashboard (protected)
  admin/                       internal admin panel (protected + is_admin)
  api/telegram/webhook/        the one Telegram webhook endpoint
  api/dev/                     dev-only mock endpoints (disabled in prod)
  api/analytics/track/         client-side event beacon endpoint
components/
  ui/                          small hand-rolled shadcn-style primitives
  store/                       public storefront components
  dashboard/                   dashboard components
  dev/                         dev tool components
lib/
  telegram/                    Bot API client, onboarding FSM, channel-post handling
  ai/                          provider abstraction, mock + Anthropic providers, extractor/sanitizer
  products/                    the shared Telegram-post → product ingestion pipeline
  supabase/                    server/browser/admin Supabase clients + middleware
  analytics/                   event tracking + aggregation
  plans.ts, themes.ts, constants.ts, slug.ts, utils.ts
types/                         shared TypeScript types (mirrors the DB schema)
supabase/migrations/           SQL schema, RLS policies, storage bucket
proxy.ts                       Next.js 16 "Proxy" (formerly middleware): auth guard + session refresh
scripts/set-telegram-webhook.mjs
```

## Security notes

- All dashboard/admin routes are protected in `proxy.ts` (redirect to
  `/login` when unauthenticated) and further scoped by Postgres RLS
  (`auth.uid()` must own the shop).
- `SUPABASE_SERVICE_ROLE_KEY` is only ever imported from server-only files
  (`lib/supabase/admin.ts`) used by the webhook, dev tools, and a few
  narrowly-scoped server actions — never bundled to the client.
- The Telegram webhook verifies `X-Telegram-Bot-Api-Secret-Token` against
  `TELEGRAM_WEBHOOK_SECRET` before processing anything.
- Logo uploads are validated client-side (type + 2MB size) and storage RLS
  restricts writes to the owning shop's folder.
- The dev-only mock-import routes and page hard-check
  `NODE_ENV === "production"` and refuse to run.

## MVP scope boundaries (intentionally not built)

Per the product spec, this MVP deliberately excludes: real payments/billing,
a full order/inventory system, customer accounts, a mobile app, a
drag-and-drop site builder, a CRM, custom-domain automation, affiliates, and
advertising. The plan/limit fields exist so these can be layered on later
without a schema rewrite.

## Next 5 highest-priority improvements

1. **Real billing** — wire `subscriptions`/`shops.plan` to a payment
   provider (Stripe or a local Uzbekistan gateway like Payme/Click) instead
   of the current manual plan field.
2. **Robust media-group handling** — the current album buffering is
   best-effort (time-window heuristic); a durable queue (e.g. a `pending_albums`
   table with a short delayed job) would remove the race condition.
3. **Multi-channel / multi-shop per seller** — today the schema supports it,
   but the bot/dashboard UX assumes one shop per Telegram owner and one
   active channel per shop.
4. **Richer AI parsing** — category inference, multi-language normalization,
   and using Telegram album captions across all images, still bounded by the
   same no-fabrication sanitizer.
5. **Real-time dashboard updates** — Supabase Realtime subscription on
   `products`/`analytics_events` so the dashboard reflects new Telegram
   posts without a manual refresh.
