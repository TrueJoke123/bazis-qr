-- schema23.sql — «Папки» (договоры) на странице «Мои работы»: несколько изделий под одной ссылкой.
-- Только добавляет: таблицу и функцию. Существующие данные не меняются.
-- Ссылка ./?fd=<code> открывает список изделий папки; срок ссылки — share_until (пусто — без срока).
create table if not exists public.folders (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code        text not null unique default substr(md5(gen_random_uuid()::text), 1, 16),
  title       text not null default '' check (char_length(title) <= 120),
  num         text not null default '' check (char_length(num) <= 60),
  client      text not null default '' check (char_length(client) <= 120),
  due         date,
  share_until timestamptz,
  items       uuid[] not null default '{}' check (cardinality(items) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists folders_owner on public.folders(owner);
alter table public.folders enable row level security;
drop policy if exists "folders owner" on public.folders;
create policy "folders owner" on public.folders for all to authenticated
  using (owner = (select auth.uid()) and not public.i_am_blocked())
  with check (owner = (select auth.uid()) and not public.i_am_blocked());
revoke all on public.folders from anon;
grant select, insert, update, delete on public.folders to authenticated;

-- Просмотр папки по коду: только изделия самого владельца, в его порядке; у чьей ссылки вышел срок — без кода.
create or replace function public.folder_by_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.share_live(f.share_until) then jsonb_build_object('expired', true)
  else jsonb_build_object(
    'title', f.title, 'num', f.num, 'client', f.client, 'due', f.due, 'until', f.share_until,
    'author', coalesce(nullif(pr.display_name, ''), nullif(pr.first_name, ''), pr.login::text),
    'brand', pr.brand_name, 'logo', pr.brand_logo,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'ord', m.ord, 'thumb', m.thumb, 'parts', m.parts,
                         'code', case when public.share_live(m.share_until) then m.share_code end)
                       order by array_position(f.items, m.id))
      from public.models m
      where m.id = any(f.items) and m.owner = f.owner and m.share_code is not null), '[]'::jsonb)) end
  from public.folders f join public.profiles pr on pr.id = f.owner
  where f.code = p_code;
$$;
revoke all on function public.folder_by_code(text) from public;
grant execute on function public.folder_by_code(text) to anon, authenticated;
