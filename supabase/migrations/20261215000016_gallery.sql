-- Public gallery of after-groom photos, shown on /gallery
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "gallery public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'gallery');
create policy "gallery staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'gallery' and (select public.is_admin()));
create policy "gallery staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'gallery' and (select public.is_admin()));
