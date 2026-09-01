-- Post2Shop: AI product generation (website + Telegram post) schema.
--
-- Adds the tables needed for the "one product, two outputs" flow: a
-- reusable product library, AI-generated website copy, generated Telegram
-- posts (caption + preview image + publish state), a single global
-- AI-provider settings row (admin-only, encrypted keys), and a lightweight
-- generation-job log for auditing/debugging AI calls.

-- ---------------------------------------------------------------------------
-- products: a few more optional fields used by the manual product forms
-- (/create/website, /create/telegram). Everything else the forms collect
-- already has a home (name, price, old_price, description, category,
-- sizes, colors, delivery_info, seller_contact).
-- ---------------------------------------------------------------------------
alter table public.products add column if not exists brand_name text;
alter table public.products add column if not exists payment_info text;
alter table public.products add column if not exists cta_text text;

-- ---------------------------------------------------------------------------
-- generated_websites: AI-authored marketing copy for a product's public
-- page, layered on top of the plain product fields. One active row per
-- product (regenerating replaces it) — the storefront renders this when
-- present and falls back to the plain fields otherwise, so products created
-- straight from a Telegram channel post (no website generation involved)
-- keep working exactly as before.
-- ---------------------------------------------------------------------------
create table if not exists public.generated_websites (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products (id) on delete cascade,
  template text not null default 'universal',
  headline text,
  tagline text,
  description text,
  features text[] not null default '{}',
  faq jsonb not null default '[]'::jsonb, -- [{question, answer}]
  delivery_section text,
  cta_text text,
  status text not null default 'ready' check (status in ('draft', 'ready')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists generated_websites_product_id_idx on public.generated_websites (product_id);

-- ---------------------------------------------------------------------------
-- telegram_posts: a generated (and optionally published) Telegram channel
-- post — distinct from telegram_messages, which logs *inbound* updates.
-- This is the outbound artifact created by the bot's post-composer flow or
-- the /create/telegram web form.
-- ---------------------------------------------------------------------------
create table if not exists public.telegram_posts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  channel_id uuid references public.telegram_channels (id) on delete set null,
  style text not null default 'premium',
  language text not null default 'uz',
  headline text,
  caption text not null,
  hashtags text[] not null default '{}',
  preview_image_url text,
  telegram_message_id bigint,
  status text not null default 'draft' check (status in ('draft', 'generating', 'ready', 'published', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists telegram_posts_product_id_idx on public.telegram_posts (product_id);
create index if not exists telegram_posts_shop_id_idx on public.telegram_posts (shop_id);

-- ---------------------------------------------------------------------------
-- ai_provider_settings: a single global row — the platform owner's AI
-- credentials, never per-shop. API keys are AES-256-GCM encrypted with
-- APP_ENCRYPTION_KEY before being stored (see lib/ai/crypto.ts) and are
-- never sent back to any client; the UI only ever shows "Configured ✅".
-- ---------------------------------------------------------------------------
create table if not exists public.ai_provider_settings (
  id boolean primary key default true, -- singleton row trick: id is always `true`
  text_provider text not null default 'mock' check (text_provider in ('mock', 'openai', 'anthropic', 'gemini')),
  text_api_key_encrypted text,
  image_provider text not null default 'template' check (image_provider in ('mock', 'template', 'openai', 'gemini')),
  image_api_key_encrypted text,
  updated_at timestamptz not null default now(),
  constraint ai_provider_settings_singleton check (id)
);

-- ---------------------------------------------------------------------------
-- generation_jobs: lightweight audit log for AI generation calls (website
-- copy, Telegram captions, AI image generation) — mirrors ai_parsing_logs'
-- role for the Telegram-caption-from-channel-post pipeline.
-- ---------------------------------------------------------------------------
create table if not exists public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete cascade,
  job_type text not null check (job_type in ('website', 'telegram_caption', 'telegram_image')),
  status text not null default 'pending' check (status in ('pending', 'running', 'ready', 'failed')),
  provider text,
  input jsonb,
  output jsonb,
  error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists generation_jobs_product_id_idx on public.generation_jobs (product_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.generated_websites enable row level security;
alter table public.telegram_posts enable row level security;
alter table public.ai_provider_settings enable row level security;
alter table public.generation_jobs enable row level security;

-- generated_websites: public can read (it's rendered on the public product
-- page); only the owning shop can write.
create policy "generated_websites_public_select" on public.generated_websites
  for select using (
    exists (
      select 1 from public.products p
      join public.shops s on s.id = p.shop_id
      where p.id = generated_websites.product_id and (p.status = 'published' or s.user_id = auth.uid())
    )
  );
create policy "generated_websites_owner_write" on public.generated_websites
  for all using (
    exists (
      select 1 from public.products p join public.shops s on s.id = p.shop_id
      where p.id = generated_websites.product_id and s.user_id = auth.uid()
    )
  );

-- telegram_posts: owner-only (not public — these are drafts/published logs
-- managed from the dashboard/bot, not rendered as a public page in the MVP).
create policy "telegram_posts_owner_select" on public.telegram_posts
  for select using (exists (select 1 from public.shops s where s.id = telegram_posts.shop_id and s.user_id = auth.uid()));
create policy "telegram_posts_owner_write" on public.telegram_posts
  for all using (exists (select 1 from public.shops s where s.id = telegram_posts.shop_id and s.user_id = auth.uid()));

-- ai_provider_settings / generation_jobs: no public/authenticated policies —
-- only the service-role client (admin-only server actions, gated on
-- profiles.is_admin) ever touches these, same pattern as
-- channel_connect_codes / shop_link_codes in 0001_init.sql.
