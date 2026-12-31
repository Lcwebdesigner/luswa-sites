-- 005: website content. Run once, after 004.
begin;

alter table public.websites add column palette text not null default 'default'
  check (palette in ('default','green','blue','red','purple','black','gold','teal'));
grant update (palette) on public.websites to authenticated;

create table public.website_pages (
  id         uuid primary key default gen_random_uuid(),
  website_id uuid not null references public.websites (id) on delete cascade,
  slug       text not null default '' check (slug ~ '^[a-z0-9-]{0,40}$'),
  title      text not null default 'Home' check (char_length(title) between 1 and 60),
  sections   jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(sections) = 'array'
      then jsonb_array_length(sections) <= 20 and octet_length(sections::text) <= 100000
      else false end),
  sort_order int not null default 1,
  updated_at timestamptz not null default now(),
  unique (website_id, slug)
);
create trigger website_pages_updated_at before update on public.website_pages
  for each row execute function public.set_updated_at();

alter table public.website_pages enable row level security;
revoke all on public.website_pages from anon, authenticated;
grant select, delete on public.website_pages to authenticated;
grant insert (website_id, slug, title, sections, sort_order) on public.website_pages to authenticated;
grant update (title, sections, sort_order) on public.website_pages to authenticated;

create policy "own pages" on public.website_pages
  for all to authenticated
  using (exists (select 1 from public.websites w
    where w.id = website_id and w.owner_id = (select auth.uid()) and w.status <> 'suspended'))
  with check (exists (select 1 from public.websites w
    where w.id = website_id and w.owner_id = (select auth.uid()) and w.status <> 'suspended'));

-- Free plan: up to 5 pages per website.
create function public.limit_website_pages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.website_id::text, 1));
  if (select count(*) from public.website_pages where website_id = new.website_id) >= 5 then
    raise exception 'Your plan allows 5 pages.';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_website_pages() from public, anon, authenticated;
create trigger website_pages_limit before insert on public.website_pages
  for each row execute function public.limit_website_pages();

commit;
