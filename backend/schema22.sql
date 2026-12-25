-- schema22: приём модели маленькими частями. Некоторые провайдеры (МТС в России, 25.12.2026) обрывают
-- большие отправки на сервер, а запросы в несколько КБ пропускают. Скрипт KONTUR 4.36 при обрыве сжимает
-- модель (gzip → base64) и шлёт частями сюда; собирает и записывает их функция model-parts правами владельца.
create table if not exists public.upload_parts (
  owner uuid not null references public.profiles(id) on delete cascade,
  up uuid not null,
  at integer not null,              -- место части в общей строке base64
  body text not null,
  created_at timestamptz not null default now(),
  primary key (owner, up, at)
);
alter table public.upload_parts enable row level security;   -- правил нет: только через функции ниже
revoke all on public.upload_parts from anon, authenticated;

create or replace function public.part_put(p_up uuid, p_at integer, p_body text)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid();
begin
  if me is null or i_am_blocked() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if p_up is null or p_at is null or p_at < 0 or p_body is null or length(p_body) not between 1 and 12000 then
    raise exception 'Неверная часть' using errcode = '22023'; end if;
  if p_at = 0 then
    delete from upload_parts where owner = me and up <> p_up and created_at < now() - interval '1 hour';
  end if;
  if (select count(*) from upload_parts where owner = me) >= 4000 then
    raise exception 'Модель слишком большая для отправки частями' using errcode = '54000'; end if;
  insert into upload_parts(owner, up, at, body) values (me, p_up, p_at, p_body)
    on conflict (owner, up, at) do update set body = excluded.body, created_at = now();
  return length(p_body);
end $$;

-- Целая строка; null — частей не хватает или они не сходятся по длине.
create or replace function public.part_get(p_up uuid, p_len integer)
returns text language sql stable security definer set search_path to 'public' as $$
  select case when bool_and(ok) and sum(length(body)) = p_len then string_agg(body, '' order by at) end
  from (select at, body, at = coalesce(sum(length(body)) over (order by at rows between unbounded preceding and 1 preceding), 0) as ok
        from upload_parts where owner = auth.uid() and up = p_up) t;
$$;

create or replace function public.part_drop(p_up uuid)
returns void language sql security definer set search_path to 'public' as $$
  delete from upload_parts where owner = auth.uid() and up = p_up;
$$;

revoke all on function public.part_put(uuid, integer, text), public.part_get(uuid, integer), public.part_drop(uuid) from public, anon;
grant execute on function public.part_put(uuid, integer, text), public.part_get(uuid, integer), public.part_drop(uuid) to authenticated;

select cron.schedule('upload-parts-clean', '17 3 * * *', $$delete from public.upload_parts where created_at < now() - interval '1 day'$$);
