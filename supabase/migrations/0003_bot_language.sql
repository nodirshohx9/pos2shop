-- Adds a persisted language preference per Telegram user, independent of
-- the ephemeral conversation state/data (which gets reset on /cancel etc.).
alter table public.telegram_bot_sessions
  add column if not exists language text check (language in ('uz', 'ru', 'en'));
