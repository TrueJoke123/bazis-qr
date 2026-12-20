-- schema11.sql — файлы Базиса (.b3d) у моделей, время на сайте, вес файлов (для «Управления»).
-- Только добавляет: новые столбцы (пустые), таблицу, функции, хранилище. Существующие данные не меняются.

-- 1) Файл Базиса (.b3d) у модели. Сам файл — в приватном хранилище «bfiles» по пути <владелец>/<id модели>.b3d.
--    Загружает и удаляет только владелец (или админ). Скачивание: владелец, админ — напрямую;
--    по ссылке «Для конструктора» — через функцию bfile (Edge Function), она проверяет код ссылки.
alter table public.models add column if not exists bfile_name text;
alter table public.models add column if not exists bfile_size bigint;

insert into storage.buckets (id, name, public, file_size_limit)
values ('bfiles', 'bfiles', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "bfiles owner" on storage.objects;
drop policy if exists "bfiles admin" on storage.objects;
create policy "bfiles owner" on storage.objects for all to authenticated
  using (bucket_id = 'bfiles' and (storage.foldername(name))[1] = auth.uid()::text and not public.i_am_blocked())
  with check (bucket_id = 'bfiles' and (storage.foldername(name))[1] = auth.uid()::text and not public.i_am_blocked()
    and exists (select 1 from public.models m where m.owner = auth.uid() and objects.name = m.owner::text || '/' || m.id::text || '.b3d'));
create policy "bfiles admin" on storage.objects for all to authenticated
  using (bucket_id = 'bfiles' and public.is_admin()) with check (bucket_id = 'bfiles' and public.is_admin());

-- 2) Время на сайте: секунды по часам (час и день — по времени Алматы). Пишет только сам пользователь
--    через time_ping (не больше 2 минут за раз и часа в час), читают только админы.
create table if not exists public.user_time (
  uid  uuid not null references auth.users(id) on delete cascade,
  day  date not null,
  hour smallint not null check (hour between 0 and 23),
  sec  integer not null default 0,
  primary key (uid, day, hour)
);
create index if not exists user_time_day_idx on public.user_time (day);
alter table public.user_time enable row level security;
drop policy if exists "user_time admin read" on public.user_time;
create policy "user_time admin read" on public.user_time for select using (public.is_admin());
grant select on public.user_time to authenticated;

create or replace function public.time_ping(p_sec integer)
returns void language plpgsql security definer set search_path = public as $$
declare t timestamp := now() at time zone 'Asia/Almaty';
begin
  if auth.uid() is null then return; end if;
  insert into public.user_time(uid, day, hour, sec)
  values (auth.uid(), t::date, extract(hour from t)::smallint, greatest(1, least(coalesce(p_sec, 0), 120)))
  on conflict (uid, day, hour) do update set sec = least(3600, public.user_time.sec + excluded.sec);
end; $$;
revoke all on function public.time_ping(integer) from public, anon;
grant execute on function public.time_ping(integer) to authenticated;

-- 3) Вес файлов моделей (для админов): данные модели (как выгружены), обложка, файл Базиса.
create or replace function public.model_sizes()
returns table (id uuid, owner uuid, data_bytes bigint, thumb_bytes bigint, bfile_bytes bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Нужны права администратора'; end if;
  return query select m.id, m.owner, octet_length(m.data::text)::bigint,
    coalesce(octet_length(m.thumb), 0)::bigint, coalesce(m.bfile_size, 0)::bigint from public.models m;
end; $$;
revoke all on function public.model_sizes() from public, anon;
grant execute on function public.model_sizes() to authenticated;

-- 4) Для Edge Function «bfile»: найти файл Базиса модели по коду ссылки «Для конструктора».
--    Вызывает только серверная функция (service_role); у service_role нет прав на таблицы напрямую.
create or replace function public.bfile_by_share(p_code text)
returns table (id uuid, owner uuid, name text, bfile_name text, bfile_size bigint)
language sql stable security definer set search_path = public as $$
  select m.id, m.owner, m.name, m.bfile_name, m.bfile_size from public.models m where m.share_code = p_code limit 1;
$$;
revoke all on function public.bfile_by_share(text) from public, anon, authenticated;
grant execute on function public.bfile_by_share(text) to service_role;
