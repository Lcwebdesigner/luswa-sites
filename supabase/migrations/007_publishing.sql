-- 007: publishing, abuse reports and suspension. Run once, after 006.
begin;

-- The public copy of a website. Edits stay private until published again.
create table public.website_publications (
  website_id   uuid primary key references public.websites (id) on delete cascade,
  snapshot     jsonb not null,
  published_at timestamptz not null default now()
);
alter table public.website_publications enable row level security;
revoke all on public.website_publications from anon, authenticated;
grant select on public.website_publications to authenticated;
create policy "read own publication" on public.website_publications
  for select to authenticated using (exists (select 1 from public.websites w
    where w.id = website_id and w.owner_id = (select auth.uid())));

create function public.publish_website(p_website uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  site public.websites;
  host text;
  pages jsonb;
  look text;
begin
  select * into site from public.websites
    where id = p_website and owner_id = auth.uid() and status <> 'suspended'
    for update;
  if not found then
    raise exception 'Website not found.';
  end if;
  select style into look from public.website_templates where id = site.template_id;
  if look is null then
    raise exception 'Choose a template first.';
  end if;
  select hostname into host from public.domains
    where website_id = p_website and status <> 'suspended';
  if host is null then
    raise exception 'Choose your web address first.';
  end if;
  select jsonb_agg(jsonb_build_object('slug', slug, 'title', title, 'sections', sections)
                   order by slug <> '', sort_order)
    into pages from public.website_pages where website_id = p_website;
  if pages is null then
    raise exception 'Save your website first.';
  end if;

  insert into public.website_publications (website_id, snapshot)
  values (p_website, jsonb_build_object('name', site.name, 'category', site.category_id,
          'style', look, 'palette', site.palette, 'pages', pages))
  on conflict (website_id) do update
    set snapshot = excluded.snapshot, published_at = now();
  update public.websites set status = 'published' where id = p_website;
  update public.domains set status = 'active', reserved_until = null where website_id = p_website;
  return host;
end;
$$;

create function public.unpublish_website(p_website uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.websites set status = 'draft'
    where id = p_website and owner_id = auth.uid() and status = 'published';
  if not found then
    raise exception 'This website is not published.';
  end if;
  delete from public.website_publications where website_id = p_website;
end;
$$;

-- Visitors can read only a published, active website, by its address.
create function public.get_published_site(p_host text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p.snapshot
  from public.domains d
  join public.websites w on w.id = d.website_id
  join public.website_publications p on p.website_id = w.id
  where d.hostname = p_host and d.status = 'active' and w.status = 'published';
$$;

create table public.abuse_reports (
  id         uuid primary key default gen_random_uuid(),
  website_id uuid not null references public.websites (id) on delete cascade,
  reason     text not null check (char_length(reason) between 10 and 1000),
  created_at timestamptz not null default now()
);
create index abuse_reports_website_id_idx on public.abuse_reports (website_id);
alter table public.abuse_reports enable row level security;
revoke all on public.abuse_reports from anon, authenticated;

create function public.report_site(p_host text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  site uuid;
begin
  select website_id into site from public.domains where hostname = lower(btrim(p_host));
  if site is null then
    raise exception 'We could not find that website.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 1000 then
    raise exception 'Describe the problem in 10 to 1000 characters.';
  end if;
  -- Stops one website filling the table.
  if (select count(*) from public.abuse_reports
      where website_id = site and created_at > now() - interval '1 day') < 20 then
    insert into public.abuse_reports (website_id, reason) values (site, btrim(p_reason));
  end if;
end;
$$;

-- For the platform owner only: run from the SQL Editor.
-- select public.set_site_suspended('name.luswaclinton.online', true);
create function public.set_site_suspended(p_host text, p_suspended boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  site uuid;
begin
  select website_id into site from public.domains where hostname = p_host;
  if site is null then
    raise exception 'Address not found.';
  end if;
  update public.websites set status = case
      when p_suspended then 'suspended'
      when exists (select 1 from public.website_publications where website_id = site) then 'published'
      else 'draft' end
    where id = site;
  update public.domains set status = case when p_suspended then 'suspended' else 'active' end
    where website_id = site;
end;
$$;

revoke execute on function public.publish_website(uuid), public.unpublish_website(uuid),
  public.get_published_site(text), public.report_site(text, text),
  public.set_site_suspended(text, boolean) from public, anon, authenticated;
grant execute on function public.publish_website(uuid), public.unpublish_website(uuid) to authenticated;
grant execute on function public.get_published_site(text), public.report_site(text, text) to anon, authenticated;

commit;
