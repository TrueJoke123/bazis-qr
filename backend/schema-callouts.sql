-- ====================================================================
-- «Выноски» в 3D — текстовые подписи с линией к точке на детали.
-- Ставят все, кто открыл модель: владелец, админ и любой по ссылке
-- «Поделиться» (код share_code). Правят и удаляют: владелец модели,
-- админ и вошедший автор.
-- Вставьте целиком в Supabase → SQL Editor → Run. Один раз.
-- Можно запускать повторно.
-- ====================================================================

create table if not exists public.callouts (
  id         bigint generated always as identity primary key,
  model      uuid not null references public.models on delete cascade,
  part_idx   int,                     -- порядковый номер детали в модели (model.parts)
  part_n     int,                     -- номер позиции детали (для проверки)
  pt         jsonb not null,          -- точка на детали в её собственных координатах [x,y,z]
  off        jsonb,                   -- сдвиг подписи на экране [dx,dy] в пикселях
  body       text not null,
  name       text,                    -- кто поставил/изменил (как подписался)
  author     uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists callouts_model on public.callouts (model, created_at);
alter table public.callouts enable row level security;
-- Прямого доступа к таблице нет: всё через функции ниже (они проверяют ссылку/владельца).
revoke all on public.callouts from anon, authenticated;

-- Модель, к которой у вызывающего есть доступ: по коду ссылки или своя/админская по id.
create or replace function public.callout_model(p_code text, p_model uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.models
   where (coalesce(p_code, '') <> '' and share_code = p_code)
      or (coalesce(p_code, '') = '' and id = p_model and (owner = auth.uid() or public.is_admin()))
   limit 1;
$$;
revoke execute on function public.callout_model(text, uuid) from public, anon, authenticated;

create or replace function public.callouts_list(p_code text, p_model uuid)
returns table(id bigint, part_idx int, part_n int, pt jsonb, off jsonb, body text, name text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.part_idx, c.part_n, c.pt, c.off, c.body, c.name, c.created_at, c.updated_at
  from public.callouts c
  where c.model = public.callout_model(p_code, p_model)
  order by c.created_at;
$$;
grant execute on function public.callouts_list(text, uuid) to anon, authenticated;

-- Кто может править и удалять выноску: владелец модели, админ или вошедший автор.
-- Гость по ссылке только добавляет: после сохранения изменить её сам он не может.
create or replace function public.callout_can(p_owner uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not coalesce(public.i_am_blocked(), false)
     and (p_owner = auth.uid() or coalesce(p_author = auth.uid(), false) or public.is_admin());
$$;
revoke execute on function public.callout_can(uuid, uuid) from public, anon, authenticated;

-- Номера выносок, которые вызывающий может править (для кнопок на сайте).
create or replace function public.callouts_mine(p_code text, p_model uuid)
returns setof bigint language sql stable security definer set search_path = public as $$
  select c.id from public.callouts c join public.models m on m.id = c.model
  where c.model = public.callout_model(p_code, p_model) and public.callout_can(m.owner, c.author);
$$;
grant execute on function public.callouts_mine(text, uuid) to anon, authenticated;

-- Добавить (p_id = null) или изменить выноску. Возвращает её id.
create or replace function public.callout_save(p_code text, p_model uuid, p_id bigint,
  p_part_idx int, p_part_n int, p_pt jsonb, p_off jsonb, p_body text, p_name text)
returns bigint language plpgsql security definer set search_path = public as $$
declare mid uuid; cid bigint; who text;
begin
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'пустая выноска'; end if;
  if length(p_body) > 500 then raise exception 'выноска длиннее 500 символов'; end if;
  if p_pt is null or jsonb_typeof(p_pt) <> 'array' or length(p_pt::text) > 200 then raise exception 'неверная точка'; end if;
  if p_off is not null and length(p_off::text) > 100 then raise exception 'неверный сдвиг'; end if;
  mid := public.callout_model(p_code, p_model);
  if mid is null then raise exception 'модель не найдена'; end if;
  who := left(coalesce(nullif(trim(p_name), ''), 'Гость'), 60);
  if p_id is null then
    -- Защита от спама: не больше 60 новых выносок к модели за час и 300 всего.
    if (select count(*) from public.callouts where model = mid and created_at > now() - interval '1 hour') >= 60 then
      raise exception 'слишком много выносок, попробуйте позже';
    end if;
    if (select count(*) from public.callouts where model = mid) >= 300 then
      raise exception 'у модели уже 300 выносок';
    end if;
    insert into public.callouts(model, part_idx, part_n, pt, off, body, name, author)
    values (mid, p_part_idx, p_part_n, p_pt, p_off, p_body, who, auth.uid())
    returning id into cid;
  else
    update public.callouts set
      part_idx = coalesce(p_part_idx, part_idx), part_n = coalesce(p_part_n, part_n),
      pt = p_pt, off = p_off, body = p_body, name = case when author = auth.uid() then who else name end, updated_at = now()
    where id = p_id and model = mid
      and public.callout_can((select owner from public.models where id = mid), author)
    returning id into cid;
    if cid is null then raise exception 'менять выноску может владелец модели или её автор'; end if;
  end if;
  return cid;
end; $$;
grant execute on function public.callout_save(text, uuid, bigint, int, int, jsonb, jsonb, text, text) to anon, authenticated;

create or replace function public.callout_delete(p_code text, p_model uuid, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  mid := public.callout_model(p_code, p_model);
  if mid is null then raise exception 'модель не найдена'; end if;
  delete from public.callouts where id = p_id and model = mid
     and public.callout_can((select owner from public.models where id = mid), author);
  if not found then raise exception 'удалить выноску может владелец модели или её автор'; end if;
end; $$;
grant execute on function public.callout_delete(text, uuid, bigint) to anon, authenticated;
