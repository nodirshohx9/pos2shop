-- Post2Shop: Telegram bot fixes — cached product research, channel
-- connection reliability (bot_can_post tracking, username-based connect),
-- and per-seller default settings so repeated posting doesn't require
-- re-typing the same contact/delivery/style every time.

-- ---------------------------------------------------------------------------
-- products: cache AI research so regenerating a caption/style doesn't
-- re-trigger a (slow, quota-limited) Gemini research call every time.
-- ---------------------------------------------------------------------------
alter table public.products add column if not exists researched_facts text[] not null default '{}';

-- ---------------------------------------------------------------------------
-- telegram_channels: track whether the bot actually has posting rights
-- (checked at connect time and on-demand via "Check Again"), and allow a
-- channel to be identified by @username (Method B) without requiring a
-- forwarded message first.
-- ---------------------------------------------------------------------------
alter table public.telegram_channels add column if not exists bot_can_post boolean not null default false;
alter table public.telegram_channels add column if not exists connected_by_telegram_user_id bigint;

-- ---------------------------------------------------------------------------
-- shops: per-seller defaults so the bot can offer "use previous contact?"
-- instead of asking again on every post.
-- ---------------------------------------------------------------------------
alter table public.shops add column if not exists default_delivery text;
alter table public.shops add column if not exists preferred_style text;
alter table public.shops add column if not exists last_channel_id uuid references public.telegram_channels (id) on delete set null;
