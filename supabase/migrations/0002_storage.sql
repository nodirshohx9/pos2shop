-- Storage buckets used by the dashboard (shop logos). Product images that
-- come from Telegram are hot-linked from Telegram's CDN (api.telegram.org),
-- so no bucket is required for those in the MVP.
--
-- Run this after 0001_init.sql. If you prefer, you can instead create the
-- "shop-logos" bucket manually in the Supabase Dashboard (Storage > New
-- bucket > Public bucket) and skip this file.

insert into storage.buckets (id, name, public)
values ('shop-logos', 'shop-logos', true)
on conflict (id) do nothing;

-- Anyone can view logos (public storefronts need to render them).
create policy "shop_logos_public_read"
  on storage.objects for select
  using (bucket_id = 'shop-logos');

-- Only the authenticated shop owner can upload/replace/delete their own
-- shop's logo. Files are uploaded under a `${shop_id}/...` path (see
-- components/dashboard/logo-uploader.tsx), so we check that the uploader
-- owns the shop whose id is the first path segment.
create policy "shop_logos_owner_write"
  on storage.objects for insert
  with check (
    bucket_id = 'shop-logos'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[1]
        and s.user_id = auth.uid()
    )
  );

create policy "shop_logos_owner_update"
  on storage.objects for update
  using (
    bucket_id = 'shop-logos'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[1]
        and s.user_id = auth.uid()
    )
  );

create policy "shop_logos_owner_delete"
  on storage.objects for delete
  using (
    bucket_id = 'shop-logos'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[1]
        and s.user_id = auth.uid()
    )
  );
