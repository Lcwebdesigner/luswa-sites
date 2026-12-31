-- 006: photo storage. Run once, after 005.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-images', 'site-images', true, 2097152, array['image/jpeg']);

-- Free plan: up to 40 photos, and only for owners of a website that is not suspended.
create function public.can_upload_image() returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from public.websites
      where owner_id = auth.uid() and status <> 'suspended')
    and (select count(*) from storage.objects
      where bucket_id = 'site-images' and split_part(name, '/', 1) = auth.uid()::text) < 40;
$$;
revoke execute on function public.can_upload_image() from public, anon;
grant execute on function public.can_upload_image() to authenticated;

create policy "see own images" on storage.objects for select to authenticated
  using (bucket_id = 'site-images' and split_part(name, '/', 1) = (select auth.uid())::text);

create policy "upload own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-images'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and public.can_upload_image());

create policy "delete own images" on storage.objects for delete to authenticated
  using (bucket_id = 'site-images' and split_part(name, '/', 1) = (select auth.uid())::text);

commit;
