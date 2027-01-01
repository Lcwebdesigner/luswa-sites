-- 008: offer luswaclinton.online only. Run once, after 007.
begin;

-- Drop unpublished reservations on the removed ending.
delete from public.domains where root_domain = '5gtradingbot.shop' and status = 'reserved';

update public.root_domains set is_active = false where domain = '5gtradingbot.shop';

commit;
