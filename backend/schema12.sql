-- schema12.sql — «Портфолио» на странице «Мои работы» (п.28).
-- Только добавляет: таблицу и функцию. Существующие данные не меняются.
-- У каждого пользователя одно портфолио: заголовок и упорядоченный список своих моделей.
-- По ссылке ./?pf=<code> любой видит список (название, заказ, обложка) и открывает модель по ссылке для клиента (только 3D).
create table if not exists public.portfolios (
  owner      uuid primary key references auth.users(id) on delete cascade,
  code       text not null unique default substr(md5(gen_random_uuid()::text), 1, 16),
  title      text not null default '' check (char_length(title) <= 120),
  items      uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.portfolios enable row level security;
drop policy if exists "portfolios owner" on public.portfolios;
drop policy if exists "portfolios admin read" on public.portfolios;
create policy "portfolios owner" on public.portfolios for all to authenticated
  using (owner = auth.uid() and not public.i_am_blocked())
  with check (owner = auth.uid() and not public.i_am_blocked() and cardinality(items) <= 200);
create policy "portfolios admin read" on public.portfolios for select to authenticated using (public.is_admin());
grant select, insert, update, delete on public.portfolios to authenticated;

-- Публичный просмотр портфолио по коду ссылки: только модели самого владельца, в его порядке.
create or replace function public.portfolio_by_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'title', p.title,
    'author', coalesce(nullif(pr.display_name, ''), nullif(pr.first_name, ''), pr.login::text),
    'brand', pr.brand_name, 'logo', pr.brand_logo, 'updated', p.updated_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'ord', m.ord, 'thumb', m.thumb, 'code', m.share_code, 'parts', m.parts)
                       order by array_position(p.items, m.id))
      from public.models m
      where m.id = any(p.items) and m.owner = p.owner and m.share_code is not null), '[]'::jsonb))
  from public.portfolios p join public.profiles pr on pr.id = p.owner
  where p.code = p_code;
$$;
revoke all on function public.portfolio_by_code(text) from public;
grant execute on function public.portfolio_by_code(text) to anon, authenticated;
