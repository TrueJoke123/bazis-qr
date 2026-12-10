-- ====================================================================
-- schema-feed: лента «Работы пользователей» на главной.
-- Модель попадает в ленту, только если владелец сам нажал «В ленту»
-- в «Мои работы» (models.published = true). Приватные модели не видны.
-- Вставьте целиком в Supabase → SQL Editor → Run. Один раз, после
-- schema7.sql. Можно запускать повторно.
-- ====================================================================

alter table public.models add column if not exists published boolean not null default false;
alter table public.models add column if not exists published_at timestamptz;
create index if not exists models_published_idx on public.models (published_at desc) where published;

-- Владелец (или админ) включает/выключает показ своей модели в ленте.
-- Обычное обновление строки тоже работает по RLS «models owner», но функция
-- сразу ставит дату публикации и проверяет блокировку.
create or replace function public.set_published(p_model uuid, p_on boolean)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t timestamptz;
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нет доступа'; end if;
  update public.models
     set published = coalesce(p_on, false),
         published_at = case when coalesce(p_on, false) then coalesce(published_at, now()) else null end
   where id = p_model and (owner = auth.uid() or public.is_admin())
  returning published_at into t;
  if not found then raise exception 'модель не найдена'; end if;
  return t;
end; $$;
grant execute on function public.set_published(uuid, boolean) to authenticated;

-- Лента для всех (и без входа): только опубликованные модели незаблокированных
-- авторов. Отдаём лишь то, что нужно карточке: код ссылки (открывает модель
-- в режиме клиента), название, превью, автора. Без id и без данных модели.
-- Постранично: p_before — published_at последней показанной карточки.
create or replace function public.public_works(p_limit int default 20, p_before timestamptz default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(w order by pub desc), '[]'::jsonb) from (
    select jsonb_build_object(
             'code',   m.share_code,
             'name',   m.name,
             'thumb',  m.thumb,
             'parts',  m.parts,
             'author', coalesce(nullif(p.display_name, ''), p.login::text),
             'brand',  p.brand_name,
             'at',     m.published_at) as w, m.published_at as pub
      from public.models m join public.profiles p on p.id = m.owner
     where m.published and m.share_code is not null and not coalesce(p.blocked, false)
       and (p_before is null or m.published_at < p_before)
     order by m.published_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) s;
$$;
grant execute on function public.public_works(int, timestamptz) to anon, authenticated;
