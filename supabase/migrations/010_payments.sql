-- 010: premium plan, M-Pesa payments and plan limits. Run once, after 009.
begin;

alter table public.plans
  add column max_pages int not null default 5,
  add column max_photos int not null default 40,
  add column price_month int not null default 0,
  add column price_year int not null default 0;

-- Prices in Kenya shillings. To change them later:
--   update public.plans set price_year = 2000 where id = 'premium';
insert into public.plans (id, name, max_websites, max_pages, max_photos, price_month, price_year)
values ('premium', 'Premium', 1, 20, 200, 200, 2500);

create table public.subscriptions (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  plan_id    text not null references public.plans (id),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  period      text not null check (period in ('month','year')),
  amount      int  not null check (amount > 0),
  phone       text not null check (phone ~ '^254[17][0-9]{8}$'),
  status      text not null default 'pending' check (status in ('pending','paid','failed')),
  checkout_id text unique,
  receipt     text unique,
  detail      text not null default '',
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);
create index payments_user_id_idx on public.payments (user_id, created_at desc);

-- Customers can read their own records and write nothing.
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
revoke all on public.subscriptions, public.payments from anon, authenticated;
grant select on public.subscriptions, public.payments to authenticated;
create policy "read own subscription" on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own payments" on public.payments
  for select to authenticated using ((select auth.uid()) = user_id);

-- The plan in force now. An expired subscription is the free plan again.
create function public.plan_of(p_user uuid) returns public.plans
language sql stable security definer set search_path = '' as $$
  select p.* from public.plans p
  where p.id = coalesce(
    (select s.plan_id from public.subscriptions s where s.user_id = p_user and s.expires_at > now()),
    'free');
$$;

create function public.my_plan() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) || jsonb_build_object('expires_at',
    (select s.expires_at from public.subscriptions s where s.user_id = auth.uid() and s.expires_at > now()))
  from public.plan_of(auth.uid()) p;
$$;

create or replace function public.limit_website_pages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  allowed int;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.website_id::text, 1));
  select (public.plan_of(owner_id)).max_pages into allowed from public.websites where id = new.website_id;
  if (select count(*) from public.website_pages where website_id = new.website_id) >= allowed then
    raise exception 'Your plan allows % pages.', allowed;
  end if;
  return new;
end;
$$;

create or replace function public.can_upload_image() returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from public.websites
      where owner_id = auth.uid() and status <> 'suspended')
    and (select count(*) from storage.objects
      where bucket_id = 'site-images' and split_part(name, '/', 1) = auth.uid()::text)
      < (public.plan_of(auth.uid())).max_photos;
$$;

-- Premium websites are shown without the Luswa Sites badge.
create or replace function public.get_published_site(p_host text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p.snapshot || jsonb_build_object('premium', (public.plan_of(w.owner_id)).id = 'premium')
  from public.domains d
  join public.websites w on w.id = d.website_id
  join public.website_publications p on p.website_id = w.id
  where d.hostname = p_host and d.status = 'active' and w.status = 'published';
$$;

-- The next three are for the payment server only (service role).
create function public.billing_start(p_user uuid, p_period text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  price int;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 2));
  select case p_period when 'month' then price_month when 'year' then price_year end
    into price from public.plans where id = 'premium';
  if price is null then
    raise exception 'Choose monthly or yearly.';
  end if;
  if exists (select 1 from public.payments
      where user_id = p_user and status = 'pending' and created_at > now() - interval '1 minute') then
    raise exception 'A payment request was just sent. Check your phone, or wait a minute.';
  end if;
  if (select count(*) from public.payments
      where user_id = p_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many attempts. Try again in an hour.';
  end if;
  insert into public.payments (user_id, period, amount, phone)
  values (p_user, p_period, price, p_phone) returning id into new_id;
  return jsonb_build_object('id', new_id, 'amount', price);
end;
$$;

create function public.billing_attach(p_id uuid, p_checkout text, p_error text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set checkout_id = p_checkout,
    status = case when p_checkout is null then 'failed' else status end,
    detail = coalesce(p_error, '')
  where id = p_id and status = 'pending';
$$;

-- Records the result once. Calling it again never adds time twice.
create function public.billing_finish(p_checkout text, p_paid boolean, p_receipt text, p_amount int, p_detail text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments;
  length interval;
begin
  select * into pay from public.payments where checkout_id = p_checkout for update;
  if not found then
    return;
  end if;
  if pay.status = 'paid' then
    update public.payments set receipt = p_receipt where id = pay.id and receipt is null and p_paid;
    return;
  end if;
  if not p_paid or (p_amount is not null and p_amount < pay.amount) then
    update public.payments set status = 'failed',
      detail = case when p_paid then 'Amount paid was too low.' else coalesce(p_detail, '') end
    where id = pay.id;
    return;
  end if;
  update public.payments set status = 'paid', receipt = p_receipt, paid_at = now(), detail = '' where id = pay.id;
  length := case pay.period when 'year' then interval '1 year' else interval '1 month' end;
  insert into public.subscriptions (user_id, plan_id, expires_at)
  values (pay.user_id, 'premium', now() + length)
  on conflict (user_id) do update
    set plan_id = 'premium',
        expires_at = greatest(public.subscriptions.expires_at, now()) + length,
        updated_at = now();
end;
$$;

create function public.admin_payments() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'total', (select coalesce(sum(amount), 0) from public.payments where status = 'paid'),
    'subscribers', (select count(*) from public.subscriptions where expires_at > now()),
    'payments', (select coalesce(jsonb_agg(x order by x.created desc), '[]') from (
      select y.amount, y.period, y.phone, y.status, y.receipt, y.detail, y.created_at as created, u.email::text as email
      from public.payments y join auth.users u on u.id = y.user_id
      order by y.created_at desc limit 100) x));
end;
$$;

revoke execute on function public.plan_of(uuid), public.my_plan(), public.admin_payments(),
  public.billing_start(uuid, text, text), public.billing_attach(uuid, text, text),
  public.billing_finish(text, boolean, text, int, text) from public, anon, authenticated;
grant execute on function public.my_plan(), public.admin_payments() to authenticated;
grant execute on function public.billing_start(uuid, text, text), public.billing_attach(uuid, text, text),
  public.billing_finish(text, boolean, text, int, text) to service_role;

commit;
