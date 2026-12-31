-- 004: web address reservation. Run once, after 003.
begin;

create table public.root_domains (
  domain     text primary key,
  is_active  boolean not null default true,
  sort_order int not null default 1
);
insert into public.root_domains (domain, sort_order) values
  ('luswaclinton.online', 1), ('5gtradingbot.shop', 2);

create table public.reserved_subdomains (label text primary key);
insert into public.reserved_subdomains (label)
select unnest(string_to_array(
  'www,webbuilder,websitebuilder,api,admin,administrator,root,mail,email,smtp,imap,pop,ftp,ns1,ns2,cpanel,app,apps,dashboard,login,signin,signup,register,account,support,help,info,contact,billing,pay,payment,payments,mpesa,safaricom,airtel,bank,kcb,equity,kra,gov,secure,security,verify,official,luswa,luswasites,test,dev,staging,cdn,static,assets,status,blog,shop,store,autodiscover', ','));

create table public.domains (
  id             uuid primary key default gen_random_uuid(),
  website_id     uuid not null unique references public.websites (id) on delete cascade,
  root_domain    text not null references public.root_domains (domain),
  label          text not null check (label ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  hostname       text generated always as (label || '.' || root_domain) stored unique,
  status         text not null default 'reserved' check (status in ('reserved','active','suspended')),
  reserved_until timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index domains_root_domain_idx on public.domains (root_domain);
create trigger domains_updated_at before update on public.domains
  for each row execute function public.set_updated_at();

alter table public.root_domains enable row level security;
alter table public.reserved_subdomains enable row level security;
alter table public.domains enable row level security;

revoke all on public.root_domains, public.reserved_subdomains, public.domains from anon, authenticated;
grant select on public.root_domains, public.domains to authenticated;

create policy "read active root domains" on public.root_domains
  for select to authenticated using (is_active);
create policy "read own domains" on public.domains
  for select to authenticated using (exists (
    select 1 from public.websites w
    where w.id = website_id and w.owner_id = (select auth.uid())));

-- Returns an empty string when the address can be taken, otherwise the reason.
create function public.check_subdomain(p_label text, p_root text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return 'Please log in first.';
  end if;
  if p_label is null or p_label !~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'
     or substr(p_label, 3, 2) = '--' then
    return 'Use 3 to 30 letters, numbers or hyphens, not starting or ending with a hyphen.';
  end if;
  if not exists (select 1 from public.root_domains where domain = p_root and is_active) then
    return 'Choose one of the offered endings.';
  end if;
  if exists (select 1 from public.reserved_subdomains where label = p_label) then
    return 'That name is not available.';
  end if;
  if exists (
    select 1 from public.domains d join public.websites w on w.id = d.website_id
    where d.hostname = p_label || '.' || p_root
      and w.owner_id <> auth.uid()
      and (d.status <> 'reserved' or d.reserved_until > now())) then
    return 'That address is taken.';
  end if;
  return '';
end;
$$;

-- The only way to reserve an address. A reservation lasts 7 days until published.
create function public.reserve_subdomain(p_website uuid, p_label text, p_root text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  problem text;
begin
  perform 1 from public.websites
    where id = p_website and owner_id = auth.uid() and status <> 'suspended'
    for update;
  if not found then
    raise exception 'Website not found.';
  end if;
  problem := public.check_subdomain(p_label, p_root);
  if problem <> '' then
    raise exception '%', problem;
  end if;
  if exists (select 1 from public.domains where website_id = p_website and status <> 'reserved') then
    raise exception 'A published address cannot be changed here.';
  end if;

  delete from public.domains
    where hostname = p_label || '.' || p_root
      and status = 'reserved' and reserved_until <= now();

  insert into public.domains (website_id, root_domain, label, reserved_until)
  values (p_website, p_root, p_label, now() + interval '7 days')
  on conflict (website_id) do update
    set root_domain = excluded.root_domain,
        label = excluded.label,
        reserved_until = excluded.reserved_until;
  return p_label || '.' || p_root;
exception
  when unique_violation then
    raise exception 'That address was just taken.';
end;
$$;

revoke execute on function public.check_subdomain(text, text) from public, anon;
revoke execute on function public.reserve_subdomain(uuid, text, text) from public, anon;
grant execute on function public.check_subdomain(text, text) to authenticated;
grant execute on function public.reserve_subdomain(uuid, text, text) to authenticated;

commit;
