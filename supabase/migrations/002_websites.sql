-- 002: plans, categories and websites. Run once, after 001.
begin;

create table public.plans (
  id           text primary key,
  name         text not null,
  max_websites int  not null check (max_websites >= 0)
);
insert into public.plans values ('free', 'Free', 1);

create table public.website_categories (
  id          text primary key,
  name        text not null,
  description text not null,
  sort_order  int  not null,
  is_active   boolean not null default true
);
insert into public.website_categories (id, name, description, sort_order) values
  ('portfolio',  'Portfolio',    'Show your work',              1),
  ('blog',       'Blog',         'Share stories and updates',   2),
  ('business',   'Business',     'List services and contacts',  3),
  ('store',      'Online store', 'Products and WhatsApp orders',4),
  ('restaurant', 'Restaurant',   'Menu, hours and location',    5),
  ('education',  'Education',    'Courses and notices',         6),
  ('personal',   'Personal',     'Your own space',              7),
  ('other',      'Other',        'Events, groups and more',     8);

create table public.websites (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  category_id text not null references public.website_categories (id),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  status      text not null default 'draft' check (status in ('draft','published','suspended')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index websites_owner_id_idx on public.websites (owner_id);
create index websites_category_id_idx on public.websites (category_id);
create trigger websites_updated_at before update on public.websites
  for each row execute function public.set_updated_at();

alter table public.plans enable row level security;
alter table public.website_categories enable row level security;
alter table public.websites enable row level security;

revoke all on public.plans, public.website_categories, public.websites from anon, authenticated;
grant select on public.plans, public.website_categories, public.websites to authenticated;
grant update (name, category_id) on public.websites to authenticated;

create policy "read plans" on public.plans
  for select to authenticated using (true);
create policy "read active categories" on public.website_categories
  for select to authenticated using (is_active);
create policy "read own websites" on public.websites
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "update own websites" on public.websites
  for update to authenticated
  using ((select auth.uid()) = owner_id and status <> 'suspended')
  with check ((select auth.uid()) = owner_id);

-- The only way to create a website. Enforces the plan limit on the server.
create function public.create_website(p_name text, p_category text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  allowed int;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Please log in first.';
  end if;
  -- One creation at a time per user, so two quick taps cannot beat the limit.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  -- Everyone is on the free plan until subscriptions are added.
  select max_websites into allowed from public.plans where id = 'free';
  if (select count(*) from public.websites where owner_id = uid) >= allowed then
    raise exception 'Your plan allows % website.', allowed;
  end if;
  if not exists (select 1 from public.website_categories where id = p_category and is_active) then
    raise exception 'Choose a website type.';
  end if;

  insert into public.websites (owner_id, category_id, name)
  values (uid, p_category, btrim(p_name))
  returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function public.create_website(text, text) from public, anon;
grant execute on function public.create_website(text, text) to authenticated;

commit;
