-- Most of the lookup columns the bot hits on every request (telegram_user_id,
-- telegram_channel_id, shop_id, user_id, slug) are already covered by the
-- unique constraints / indexes in 0001_init.sql. This adds the one composite
-- index missing for the bot's hottest read pattern: "recent/published
-- products for a shop" (used by /products, /myshops counts, and the public
-- storefront).
create index if not exists products_shop_status_created_idx
  on public.products (shop_id, status, created_at desc);
