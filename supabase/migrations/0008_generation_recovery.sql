-- Generation-hang fix: telegram_posts now gets a row immediately when
-- generation starts (status='generating') instead of only once it
-- succeeds, so a stuck/timed-out/crashed generation is always visible as a
-- real row that can be detected as stale and recovered — see
-- lib/telegram/post-generation.ts and lib/telegram/post-composer.ts.

-- The row is created before any caption text exists.
alter table public.telegram_posts alter column caption drop not null;

-- Used to detect a stale "generating" row (older than ~2 minutes with no
-- update) so the seller is never told "already generating" forever.
alter table public.telegram_posts add column if not exists generation_started_at timestamptz;
