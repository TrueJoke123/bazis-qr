-- schema19.sql — отчёт «Сервисы»: сколько раз открывали калькуляторы и другие инструменты сайта.
-- Только добавляет таблицу и функцию, существующие данные не меняются. Можно запускать повторно.
create table if not exists public.service_use (
  service text not null check (service ~ '^[a-z0-9_-]{2,24}$'),
  day     date not null,                                                  -- день по времени Алматы
  who     text not null check (length(who) between 1 and 48),             -- вошедший — его id, гость — id устройства
  uid     uuid references auth.users(id) on delete cascade,
  n       integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (service, day, who)
);
create index if not exists service_use_day_idx on public.service_use (day);
alter table public.service_use enable row level security;
revoke all on public.service_use from anon, authenticated;
grant select on public.service_use to authenticated;
drop policy if exists "service_use admin read" on public.service_use;
create policy "service_use admin read" on public.service_use for select to authenticated using ((select public.is_admin()));

-- Отметка «открыли сервис» — и от гостей. Писать в таблицу напрямую нельзя.
create or replace function public.service_ping(p_service text, p_visitor text default '')
returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Almaty')::date; u uuid := auth.uid(); w text;
begin
  if p_service is null or p_service !~ '^[a-z0-9_-]{2,24}$' then return; end if;
  w := coalesce(u::text, 'g:' || coalesce(nullif(left(regexp_replace(coalesce(p_visitor, ''), '[^a-zA-Z0-9]', '', 'g'), 40), ''), '-'));
  -- предел строк в день: чтобы таблицу нельзя было забить поддельными гостями
  if u is null and (select count(*) from public.service_use where day = d) > 20000 then return; end if;
  insert into public.service_use(service, day, who, uid) values (p_service, d, w, u)
  on conflict (service, day, who) do update set n = least(1000, public.service_use.n + 1), last_at = now();
end; $$;
revoke all on function public.service_ping(text, text) from public;
grant execute on function public.service_ping(text, text) to anon, authenticated;
