-- Storage bucket for manually-uploaded product images (the /create/website
-- and /create/telegram forms, and the bot's post-composer photo upload
-- resolves to a Telegram-hosted URL instead and doesn't need this bucket).

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "product_images_bucket_public_read"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- Uploaded under `${user_id}/...` — any authenticated user can upload to
-- their own folder (the product doesn't exist yet at upload time, so we
-- can't check shop ownership the way shop-logos does).
create policy "product_images_bucket_owner_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "product_images_bucket_owner_delete"
  on storage.objects for delete
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
