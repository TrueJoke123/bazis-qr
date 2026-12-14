-- ====================================================================
-- PROFI3D, шаг 9: защита от чужих правок.
-- Выполнить один раз в Supabase → SQL Editor. Повторный запуск безопасен, данные не удаляются.
-- ====================================================================

-- 1. ВЫНОСКИ ----------------------------------------------------------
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

-- 2. ПРОФИЛЬ ----------------------------------------------------------
-- Роль, блокировку и логин меняет только админ; остальные поля — в пределах, которые ставит сайт.
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.id := old.id;
    new.role := old.role;
    new.blocked := old.blocked;
    new.login := old.login;
    new.email := left(new.email, 254);
    new.display_name := left(new.display_name, 60);
    new.brand_name := left(new.brand_name, 40);
    new.first_name := left(new.first_name, 60);
    new.country := left(new.country, 60);
    new.city := left(new.city, 60);
    if new.gender is distinct from old.gender and new.gender not in ('m', 'f') then new.gender := old.gender; end if;
    if new.brand_neon is distinct from old.brand_neon and new.brand_neon !~* '^#[0-9a-f]{6}$' then new.brand_neon := old.brand_neon; end if;
    if new.brand_opts is distinct from old.brand_opts and length(new.brand_opts::text) > 500 then new.brand_opts := old.brand_opts; end if;
    if new.brand_logo is distinct from old.brand_logo and new.brand_logo is not null
       and (length(new.brand_logo) > 300000 or new.brand_logo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$') then
      raise exception 'логотип должен быть картинкой PNG, JPEG или WEBP до 300 КБ';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- Логин при регистрации: то же правило, что на сайте, но теперь его проверяет и сервер.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare md jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if md->>'login' is not null and lower(md->>'login') !~ '^[a-z0-9_-]{3,32}$' then
    raise exception 'логин: латинские буквы, цифры, «-» или «_», от 3 до 32 символов';
  end if;
  insert into public.profiles (id, login, email, first_name, gender, country, city)
  values (new.id,
          coalesce(md->>'login', split_part(new.email, '@', 1)),
          nullif(left(md->>'real_email', 254), ''),
          nullif(left(trim(coalesce(md->>'first_name', '')), 60), ''),
          case when md->>'gender' in ('m', 'f') then md->>'gender' end,
          nullif(left(trim(coalesce(md->>'country', '')), 60), ''),
          nullif(left(trim(coalesce(md->>'city', '')), 60), ''));
  return new;
end; $$;

-- 3. ПОДДЕРЖКА: адрес страницы принимается только http(s) ---------------
create or replace function public.send_support(p_name text, p_contact text, p_body text, p_page text, p_files jsonb default '[]'::jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare sid bigint; who text; f jsonb;
begin
  p_files := coalesce(p_files, '[]'::jsonb);
  if jsonb_typeof(p_files) <> 'array' then raise exception 'неверный список файлов'; end if;
  if jsonb_array_length(p_files) > 5 then raise exception 'не больше 5 файлов'; end if;
  for f in select * from jsonb_array_elements(p_files) loop
    if coalesce(f->>'path', '') !~ '^in/[0-9a-f-]{36}/' then raise exception 'неверный файл'; end if;
  end loop;
  if length(trim(coalesce(p_body, ''))) < 3 and jsonb_array_length(p_files) = 0 then raise exception 'напишите сообщение'; end if;
  if length(p_body) > 4000 then raise exception 'сообщение длиннее 4000 символов'; end if;
  if (select count(*) from public.support where created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'слишком много обращений, попробуйте позже';
  end if;
  who := coalesce(nullif(trim(p_name), ''),
                  (select coalesce(display_name, login::text) from public.profiles where id = auth.uid()), 'Гость');
  insert into public.support(author, name, contact, body, page, files)
  values (auth.uid(), left(who, 60), left(p_contact, 120), coalesce(p_body, ''), case when p_page ~* '^https?://' then left(p_page, 300) end, p_files)
  returning id into sid;
  insert into public.notifications(usr, kind, title, body, ref)
  select p.id, 'support', 'Поддержка: новое обращение от ' || left(who, 60),
         left(coalesce(p_body, ''), 300) || case when jsonb_array_length(p_files) > 0 then ' 📎' || jsonb_array_length(p_files) else '' end, sid
  from public.profiles p where p.role = 'admin' and not p.blocked;
  return sid;
end; $$;

-- 4. СЧЁТЧИК ПОСЕЩЕНИЙ: не больше 300 записей в минуту на весь сайт ------
create index if not exists visits_at on public.visits (at);
create or replace function public.log_visit(p_model uuid, p_visitor text, p_client boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.visits where at > now() - interval '1 minute') >= 300 then return; end if;
  insert into public.visits(model, visitor, client)
  values (p_model, left(coalesce(p_visitor, ''), 64), coalesce(p_client, false));
  if p_model is not null then
    update public.models set views = views + 1 where id = p_model;
  end if;
end; $$;
