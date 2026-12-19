-- schema10.sql — сообщения администраторов всем пользователям (всплывают окном в красной рамке).
-- Только добавляет таблицу; существующие данные не меняет.
-- Писать, менять и убирать сообщения могут только админы (RLS, public.is_admin()).
-- only_to = id пользователя — сообщение видит только он (проверка «отправить только себе»); null — видят все.
-- Режим техработ хранится в site_settings, ключ 'maint': { on: true|false, text: '...' } (schema7.sql).
create table if not exists public.broadcasts (
  id          bigint generated always as identity primary key,
  title       text not null default '' check (char_length(title) <= 120),
  body        text not null check (char_length(body) between 1 and 2000),
  only_to     uuid references auth.users(id) on delete cascade,
  active      boolean not null default true,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists broadcasts_created_idx on public.broadcasts (created_at desc);
alter table public.broadcasts enable row level security;
drop policy if exists "broadcasts read" on public.broadcasts;
drop policy if exists "broadcasts admin" on public.broadcasts;
create policy "broadcasts read" on public.broadcasts for select
  using ((active and (only_to is null or only_to = auth.uid())) or public.is_admin());
create policy "broadcasts admin" on public.broadcasts for all
  using (public.is_admin()) with check (public.is_admin());
grant select on public.broadcasts to anon, authenticated;
grant insert, update, delete on public.broadcasts to authenticated;
