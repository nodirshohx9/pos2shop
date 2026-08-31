-- Post2Shop initial schema
-- Run this in the Supabase SQL editor, or via `supabase db push` / the CLI migration flow.
-- See README.md "Supabase setup" for step-by-step instructions.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles: one row per Supabase Auth user (dashboard/admin login)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  is_admin boolean not null default false,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  created_at timestamptz not null default now()
);

-- Auto-create a profile row whenever a new Supabase Auth user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------------------------
-- shops
-- ---------------------------------------------------------------------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  logo_url text,
  theme text not null default 'minimal' check (theme in ('minimal', 'fashion', 'premium', 'electronics', 'universal')),
  category text,
  telegram_username text,
  telegram_owner_id bigint,
  order_url text,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  product_limit int not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shops_user_id_idx on public.shops (user_id);
create index if not exists shops_telegram_owner_id_idx on public.shops (telegram_owner_id);

-- One-time codes used to link a shop (created via the Telegram bot) to a
-- Supabase Auth dashboard account.
create table if not exists public.shop_link_codes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- telegram_channels
-- ---------------------------------------------------------------------------
create table if not exists public.telegram_channels (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  telegram_channel_id bigint not null unique,
  channel_username text,
  channel_title text,
  status text not null default 'active' check (status in ('active', 'disconnected')),
  connected_at timestamptz not null default now()
);

create index if not exists telegram_channels_shop_id_idx on public.telegram_channels (shop_id);

-- Pending "post this code in your channel" verification codes.
create table if not exists public.channel_connect_codes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  telegram_message_id bigint,
  telegram_channel_id bigint,
  name text not null,
  slug text not null,
  description text,
  price numeric,
  old_price numeric,
  currency text not null default 'UZS',
  category text,
  sizes text[] not null default '{}',
  colors text[] not null default '{}',
  delivery_info text,
  seller_contact text,
  status text not null default 'published' check (status in ('published', 'hidden', 'draft')),
  stock_status text not null default 'in_stock' check (stock_status in ('in_stock', 'out_of_stock')),
  source text not null default 'telegram' check (source in ('telegram', 'forwarded', 'manual')),
  raw_caption text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, slug)
);

create unique index if not exists products_telegram_message_unique
  on public.products (shop_id, telegram_channel_id, telegram_message_id)
  where telegram_message_id is not null;

create index if not exists products_shop_id_idx on public.products (shop_id);
create index if not exists products_status_idx on public.products (status);

-- ---------------------------------------------------------------------------
-- product_images
-- ---------------------------------------------------------------------------
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  image_url text not null,
  sort_order int not null default 0,
  telegram_file_id text
);

create index if not exists product_images_product_id_idx on public.product_images (product_id);

-- ---------------------------------------------------------------------------
-- product_variants (sizes/colors modeled as rows too, for future stock-per-variant)
-- ---------------------------------------------------------------------------
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  type text not null check (type in ('size', 'color')),
  value text not null,
  sort_order int not null default 0
);

create index if not exists product_variants_product_id_idx on public.product_variants (product_id);

-- ---------------------------------------------------------------------------
-- telegram_messages: raw log of every update the webhook received
-- ---------------------------------------------------------------------------
create table if not exists public.telegram_messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops (id) on delete set null,
  telegram_channel_id bigint not null,
  telegram_message_id bigint not null,
  message_type text not null check (message_type in ('new', 'edited', 'forwarded')),
  media_group_id text,
  raw_payload jsonb,
  processed boolean not null default false,
  product_id uuid references public.products (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists telegram_messages_lookup_idx
  on public.telegram_messages (telegram_channel_id, telegram_message_id);
create index if not exists telegram_messages_media_group_idx
  on public.telegram_messages (media_group_id) where media_group_id is not null;

-- ---------------------------------------------------------------------------
-- ai_parsing_logs
-- ---------------------------------------------------------------------------
create table if not exists public.ai_parsing_logs (
  id uuid primary key default gen_random_uuid(),
  telegram_message_id uuid references public.telegram_messages (id) on delete set null,
  shop_id uuid references public.shops (id) on delete set null,
  provider text not null,
  input_text text not null,
  output_json jsonb,
  success boolean not null default true,
  error text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- analytics_events
-- ---------------------------------------------------------------------------
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  event_type text not null check (event_type in ('shop_view', 'product_view', 'cta_click')),
  meta jsonb,
  created_at timestamptz not null default now()
);

create index if not exists analytics_events_shop_id_idx on public.analytics_events (shop_id);
create index if not exists analytics_events_created_at_idx on public.analytics_events (created_at);

-- ---------------------------------------------------------------------------
-- subscriptions (plan bookkeeping only — no real billing in MVP)
-- ---------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null unique references public.shops (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  status text not null default 'active' check (status in ('active', 'canceled')),
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- telegram_bot_sessions: conversation state for the onboarding chat flow
-- ---------------------------------------------------------------------------
create table if not exists public.telegram_bot_sessions (
  id uuid primary key default gen_random_uuid(),
  telegram_user_id bigint not null unique,
  state text not null default 'idle',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists shops_set_updated_at on public.shops;
create trigger shops_set_updated_at before update on public.shops
  for each row execute procedure public.set_updated_at();

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at before update on public.products
  for each row execute procedure public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.shop_link_codes enable row level security;
alter table public.telegram_channels enable row level security;
alter table public.channel_connect_codes enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.telegram_messages enable row level security;
alter table public.ai_parsing_logs enable row level security;
alter table public.analytics_events enable row level security;
alter table public.subscriptions enable row level security;
alter table public.telegram_bot_sessions enable row level security;

-- profiles: user can read/update their own row
create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id);

-- shops: public can read (needed for public storefronts); owner can write
create policy "shops_public_select" on public.shops for select using (true);
create policy "shops_owner_insert" on public.shops for insert with check (auth.uid() = user_id);
create policy "shops_owner_update" on public.shops for update using (auth.uid() = user_id);
create policy "shops_owner_delete" on public.shops for delete using (auth.uid() = user_id);

-- products: public can read published products; owner can read/write everything on their shop
create policy "products_public_select_published" on public.products
  for select using (
    status = 'published'
    or exists (select 1 from public.shops s where s.id = products.shop_id and s.user_id = auth.uid())
  );
create policy "products_owner_write" on public.products
  for all using (exists (select 1 from public.shops s where s.id = products.shop_id and s.user_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = products.shop_id and s.user_id = auth.uid()));

-- product_images / product_variants: follow the parent product's visibility
create policy "product_images_public_select" on public.product_images
  for select using (
    exists (
      select 1 from public.products p
      join public.shops s on s.id = p.shop_id
      where p.id = product_images.product_id
        and (p.status = 'published' or s.user_id = auth.uid())
    )
  );
create policy "product_images_owner_write" on public.product_images
  for all using (
    exists (
      select 1 from public.products p join public.shops s on s.id = p.shop_id
      where p.id = product_images.product_id and s.user_id = auth.uid()
    )
  );

create policy "product_variants_public_select" on public.product_variants
  for select using (
    exists (
      select 1 from public.products p
      join public.shops s on s.id = p.shop_id
      where p.id = product_variants.product_id
        and (p.status = 'published' or s.user_id = auth.uid())
    )
  );
create policy "product_variants_owner_write" on public.product_variants
  for all using (
    exists (
      select 1 from public.products p join public.shops s on s.id = p.shop_id
      where p.id = product_variants.product_id and s.user_id = auth.uid()
    )
  );

-- telegram_channels: owner only
create policy "telegram_channels_owner_select" on public.telegram_channels
  for select using (exists (select 1 from public.shops s where s.id = telegram_channels.shop_id and s.user_id = auth.uid()));
create policy "telegram_channels_owner_write" on public.telegram_channels
  for all using (exists (select 1 from public.shops s where s.id = telegram_channels.shop_id and s.user_id = auth.uid()));

-- analytics_events: owner can read their shop's analytics; inserts happen via service role from server code
create policy "analytics_events_owner_select" on public.analytics_events
  for select using (exists (select 1 from public.shops s where s.id = analytics_events.shop_id and s.user_id = auth.uid()));

-- subscriptions: owner can read
create policy "subscriptions_owner_select" on public.subscriptions
  for select using (exists (select 1 from public.shops s where s.id = subscriptions.shop_id and s.user_id = auth.uid()));

-- Everything else (shop_link_codes, channel_connect_codes, telegram_messages,
-- ai_parsing_logs, telegram_bot_sessions) is only ever touched by trusted
-- server code using the service role key, which bypasses RLS. No public
-- policies are defined for them, so the anon/authenticated roles get no
-- access at all by default.
