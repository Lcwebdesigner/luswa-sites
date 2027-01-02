-- 009: platform administrator. Run once, after 008.
-- Every admin function checks the caller in the database. Admins are added only from the SQL Editor.
begin;

create table public.admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.admin_log (
  id         bigint generated always as identity primary key,
  admin_id   uuid not null references public.profiles (id) on delete cascade,
  action     text not null,
  target     text not null default '',
  created_at timestamptz not null default now()
);
create index admin_log_admin_id_idx on public.admin_log (admin_id);
alter table public.admins enable row level security;
alter table public.admin_log enable row level security;
revoke all on public.admins, public.admin_log from anon, authenticated;

alter table public.abuse_reports add column resolved_at timestamptz;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create function public.require_admin() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Administrators only.';
  end if;
end;
$$;

create function public.admin_note(p_action text, p_target text) returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_log (admin_id, action, target) values (auth.uid(), p_action, coalesce(p_target, ''));
$$;

create function public.admin_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'customers', (select count(*) from public.profiles),
      'new_this_week', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
      'websites', (select count(*) from public.websites),
      'published', (select count(*) from public.websites where status = 'published'),
      'suspended', (select count(*) from public.websites where status = 'suspended'),
      'open_reports', (select count(*) from public.abuse_reports where resolved_at is null)),
    'activity', (select coalesce(jsonb_agg(a order by a.at desc), '[]') from (
      select * from (
        select created_at as at, 'New account' as what, u.email::text as who from auth.users u
        union all
        select w.created_at, 'Website created', w.name from public.websites w
        union all
        select p.published_at, 'Published', w.name from public.website_publications p join public.websites w on w.id = p.website_id
        union all
        select r.created_at, 'Abuse report', w.name from public.abuse_reports r join public.websites w on w.id = r.website_id
        union all
        select l.created_at, 'Admin: ' || l.action, l.target from public.admin_log l
      ) everything where at is not null order by at desc limit 30) a));
end;
$$;

create function public.admin_customers(p_search text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select coalesce(jsonb_agg(c order by c.joined desc), '[]') from (
    select u.email::text as email, p.full_name as name, p.phone, p.created_at as joined,
           w.name as website, w.status
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.websites w on w.owner_id = p.id
    where strpos(lower(concat_ws(' ', u.email, p.full_name, p.phone, w.name)), lower(btrim(coalesce(p_search, '')))) > 0
       or btrim(coalesce(p_search, '')) = ''
    order by p.created_at desc limit 100) c);
end;
$$;

create function public.admin_websites(p_search text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select coalesce(jsonb_agg(s order by s.created desc), '[]') from (
    select w.id, w.name, w.category_id as category, w.status, w.created_at as created,
           d.hostname, u.email::text as email,
           (select count(*) from public.abuse_reports r where r.website_id = w.id and r.resolved_at is null) as reports
    from public.websites w
    join auth.users u on u.id = w.owner_id
    left join public.domains d on d.website_id = w.id
    where strpos(lower(concat_ws(' ', w.name, d.hostname, u.email)), lower(btrim(coalesce(p_search, '')))) > 0
       or btrim(coalesce(p_search, '')) = ''
    order by w.created_at desc limit 100) s);
end;
$$;

create function public.admin_set_suspended(p_website uuid, p_suspended boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  site_name text;
  live boolean;
begin
  perform public.require_admin();
  select name into site_name from public.websites where id = p_website for update;
  if not found then
    raise exception 'Website not found.';
  end if;
  live := exists (select 1 from public.website_publications where website_id = p_website);
  update public.websites set status = case
      when p_suspended then 'suspended' when live then 'published' else 'draft' end
    where id = p_website;
  update public.domains set
      status = case when p_suspended then 'suspended' when live then 'active' else 'reserved' end,
      reserved_until = case when not p_suspended and not live then now() + interval '7 days' end
    where website_id = p_website;
  perform public.admin_note(case when p_suspended then 'suspended website' else 'restored website' end, site_name);
end;
$$;

-- Frees the address of a website that is not live.
create function public.admin_release_address(p_website uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  host text;
begin
  perform public.require_admin();
  if exists (select 1 from public.websites where id = p_website and status = 'published') then
    raise exception 'Suspend the website before releasing its address.';
  end if;
  delete from public.domains where website_id = p_website returning hostname into host;
  if host is null then
    raise exception 'This website has no address.';
  end if;
  perform public.admin_note('released address', host);
end;
$$;

create function public.admin_reports() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select coalesce(jsonb_agg(x order by x.created desc), '[]') from (
    select r.id, r.reason, r.created_at as created, w.id as website_id, w.name, w.status, d.hostname
    from public.abuse_reports r
    join public.websites w on w.id = r.website_id
    left join public.domains d on d.website_id = w.id
    where r.resolved_at is null
    order by r.created_at desc limit 100) x);
end;
$$;

create function public.admin_resolve_report(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.abuse_reports set resolved_at = now() where id = p_report and resolved_at is null;
  if found then
    perform public.admin_note('closed report', p_report::text);
  end if;
end;
$$;

create function public.admin_settings() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', is_active) order by sort_order)
                   from public.website_categories),
    'templates', (select jsonb_agg(jsonb_build_object('id', t.id, 'name', c.name || ' · ' || t.name, 'active', t.is_active)
                                   order by c.sort_order, t.sort_order)
                  from public.website_templates t join public.website_categories c on c.id = t.category_id),
    'reserved', (select coalesce(jsonb_agg(label order by label), '[]') from public.reserved_subdomains),
    'plans', (select jsonb_agg(jsonb_build_object('name', name, 'websites', max_websites)) from public.plans));
end;
$$;

create function public.admin_set_category(p_id text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.website_categories set is_active = p_active where id = p_id;
  if not found then raise exception 'Category not found.'; end if;
  perform public.admin_note(case when p_active then 'enabled category' else 'hid category' end, p_id);
end;
$$;

create function public.admin_set_template(p_id text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.website_templates set is_active = p_active where id = p_id;
  if not found then raise exception 'Template not found.'; end if;
  perform public.admin_note(case when p_active then 'enabled template' else 'hid template' end, p_id);
end;
$$;

create function public.admin_set_reserved(p_label text, p_reserved boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  word text := lower(btrim(coalesce(p_label, '')));
begin
  perform public.require_admin();
  if word !~ '^[a-z0-9-]{1,30}$' then
    raise exception 'Use letters, numbers or hyphens only.';
  end if;
  if p_reserved then
    insert into public.reserved_subdomains (label) values (word) on conflict do nothing;
  else
    -- The platform's own names can never be handed to a customer.
    if word in ('www','webbuilder','websitebuilder','admin','api','learn','send','rsend','resend') then
      raise exception '% is used by the platform and stays reserved.', word;
    end if;
    delete from public.reserved_subdomains where label = word;
  end if;
  perform public.admin_note(case when p_reserved then 'reserved name' else 'released name' end, word);
end;
$$;

revoke execute on function public.is_admin(), public.require_admin(), public.admin_note(text, text),
  public.admin_overview(), public.admin_customers(text), public.admin_websites(text),
  public.admin_set_suspended(uuid, boolean), public.admin_release_address(uuid),
  public.admin_reports(), public.admin_resolve_report(uuid), public.admin_settings(),
  public.admin_set_category(text, boolean), public.admin_set_template(text, boolean),
  public.admin_set_reserved(text, boolean)
  from public, anon, authenticated;
grant execute on function public.is_admin(),
  public.admin_overview(), public.admin_customers(text), public.admin_websites(text),
  public.admin_set_suspended(uuid, boolean), public.admin_release_address(uuid),
  public.admin_reports(), public.admin_resolve_report(uuid), public.admin_settings(),
  public.admin_set_category(text, boolean), public.admin_set_template(text, boolean),
  public.admin_set_reserved(text, boolean)
  to authenticated;

commit;
