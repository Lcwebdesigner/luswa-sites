-- 003: templates. Run once, after 002.
begin;

create table public.website_templates (
  id          text primary key,
  category_id text not null references public.website_categories (id),
  name        text not null,
  style       text not null check (style in ('classic','bold')),
  sort_order  int  not null default 1,
  is_active   boolean not null default true,
  unique (id, category_id)
);

insert into public.website_templates (id, category_id, name, style, sort_order)
select c.id || '-' || s.style, c.id, s.name, s.style, s.n
from public.website_categories c
cross join (values ('classic','Classic',1), ('bold','Bold',2)) as s(style, name, n);

alter table public.website_templates enable row level security;
revoke all on public.website_templates from anon, authenticated;
grant select on public.website_templates to authenticated;
create policy "read active templates" on public.website_templates
  for select to authenticated using (is_active);

-- A website can only use a template from its own category.
alter table public.websites add column template_id text;
alter table public.websites add constraint websites_template_fk
  foreign key (template_id, category_id)
  references public.website_templates (id, category_id);
create index websites_template_id_idx on public.websites (template_id);
grant update (template_id) on public.websites to authenticated;

create function public.check_website_template() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Changing the website type clears the old template.
  if new.category_id is distinct from old.category_id
     and new.template_id is not distinct from old.template_id then
    new.template_id := null;
  end if;
  if new.template_id is distinct from old.template_id and new.template_id is not null
     and not exists (select 1 from public.website_templates t
                     where t.id = new.template_id and t.is_active) then
    raise exception 'That template is not available.';
  end if;
  return new;
end;
$$;

create trigger websites_check_template before update on public.websites
  for each row execute function public.check_website_template();

commit;
