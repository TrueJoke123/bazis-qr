-- PROFI3D — дополнение к схеме: заметки к моделям, уведомления, поддержка, своё имя и логотип.
-- Вставьте целиком в Supabase → SQL Editor → Run. Один раз, после schema.sql.
-- Можно запускать повторно: всё написано через «if not exists» / «or replace».

-- ====================================================================
-- ПРОФИЛЬ: отображаемое имя и свой бренд (название + логотип вместо «PROFI3D»)
-- ====================================================================
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists brand_name   text;
alter table public.profiles add column if not exists brand_logo   text;   -- маленькая картинка data:image/png;base64 (≤ 300 КБ)

-- ЗАЩИТА: правило «profiles self update» разрешало менять в своём профиле ЛЮБОЕ поле, в том числе
-- role — то есть сделать себя админом. Теперь роль и блокировку может менять только админ.
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.role := old.role;
    new.blocked := old.blocked;
    new.login := old.login;
  end if;
  return new;
end; $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- Пользователь меняет только эти поля своего профиля (роль и блокировку — нет).
create or replace function public.set_my_brand(p_display text, p_brand text, p_logo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нет доступа'; end if;
  if length(coalesce(p_logo, '')) > 300000 then raise exception 'логотип слишком большой'; end if;
  update public.profiles
     set display_name = nullif(left(trim(coalesce(p_display, '')), 60), ''),
         brand_name   = nullif(left(trim(coalesce(p_brand, '')), 40), ''),
         brand_logo   = nullif(p_logo, '')
   where id = auth.uid();
end; $$;
grant execute on function public.set_my_brand(text, text, text) to authenticated;

-- Ссылка для клиента теперь отдаёт и бренд владельца модели.
create or replace function public.model_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', m.name, 'ord', m.ord, 'data', m.data,
                            'brand', p.brand_name, 'logo', p.brand_logo,
                            'author', coalesce(p.display_name, p.login::text))
  from public.models m join public.profiles p on p.id = m.owner
  where m.share_code = p_code;
$$;
grant execute on function public.model_by_share(text) to anon, authenticated;

-- Бренд владельца модели по id (для страницы модели у самого владельца/админа).
create or replace function public.brand_of_model(p_model uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('brand', p.brand_name, 'logo', p.brand_logo)
  from public.models m join public.profiles p on p.id = m.owner
  where m.id = p_model and (m.owner = auth.uid() or public.is_admin());
$$;
grant execute on function public.brand_of_model(uuid) to authenticated;

-- ====================================================================
-- УВЕДОМЛЕНИЯ (в кабинете на сайте, не почтой)
-- ====================================================================
create table if not exists public.notifications (
  id         bigint generated always as identity primary key,
  usr        uuid not null references public.profiles on delete cascade,
  kind       text not null,                 -- 'note' | 'support' | 'reply'
  title      text not null,
  body       text,
  model      uuid references public.models on delete cascade,
  ref        bigint,                        -- id заметки / обращения
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_usr on public.notifications (usr, read, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "notif own read" on public.notifications;
drop policy if exists "notif own update" on public.notifications;
drop policy if exists "notif own delete" on public.notifications;
create policy "notif own read"   on public.notifications for select using (usr = auth.uid());
create policy "notif own update" on public.notifications for update using (usr = auth.uid()) with check (usr = auth.uid());
create policy "notif own delete" on public.notifications for delete using (usr = auth.uid());
grant select, update, delete on public.notifications to authenticated;

-- ====================================================================
-- ЗАМЕТКИ К МОДЕЛИ (#4): оставляет любой, у кого есть ссылка; читает владелец (и автор ссылки)
-- ====================================================================
create table if not exists public.notes (
  id         bigint generated always as identity primary key,
  model      uuid not null references public.models on delete cascade,
  author     uuid references public.profiles on delete set null,  -- если автор вошёл
  name       text not null,                 -- как подписался автор
  part_n     int,                           -- номер детали (если заметка к детали)
  part_name  text,
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists notes_model on public.notes (model, created_at);
alter table public.notes enable row level security;
drop policy if exists "notes owner read" on public.notes;
drop policy if exists "notes owner delete" on public.notes;
create policy "notes owner read" on public.notes for select
  using (public.is_admin() or exists (select 1 from public.models m where m.id = model and m.owner = auth.uid()));
create policy "notes owner delete" on public.notes for delete
  using (public.is_admin() or exists (select 1 from public.models m where m.id = model and m.owner = auth.uid()));
grant select, delete on public.notes to authenticated;

-- Оставить заметку: по коду ссылки клиента (p_code) или по id своей модели (p_model).
create or replace function public.add_note(p_code text, p_model uuid, p_name text, p_part_n int, p_part_name text, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare mid uuid; mowner uuid; mname text; nid bigint; who text;
begin
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'пустая заметка'; end if;
  if length(p_body) > 2000 then raise exception 'заметка длиннее 2000 символов'; end if;
  if p_code is not null and p_code <> '' then
    select id, owner, name into mid, mowner, mname from public.models where share_code = p_code;
  else
    select id, owner, name into mid, mowner, mname from public.models
     where id = p_model and (owner = auth.uid() or public.is_admin());
  end if;
  if mid is null then raise exception 'модель не найдена'; end if;
  -- Простая защита от спама: не больше 30 заметок к модели за час.
  if (select count(*) from public.notes where model = mid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'слишком много заметок, попробуйте позже';
  end if;
  who := left(coalesce(nullif(trim(p_name), ''), 'Гость'), 60);
  insert into public.notes(model, author, name, part_n, part_name, body)
  values (mid, auth.uid(), who, p_part_n, left(p_part_name, 120), p_body)
  returning id into nid;
  if mowner is distinct from auth.uid() then
    insert into public.notifications(usr, kind, title, body, model, ref)
    values (mowner, 'note', who || ' оставил(а) заметку к модели «' || mname || '»', left(p_body, 300), mid, nid);
  end if;
  return nid;
end; $$;
grant execute on function public.add_note(text, uuid, text, int, text, text) to anon, authenticated;

-- Заметки модели для того, у кого есть ссылка клиента (видят общий разговор по модели).
create or replace function public.notes_by_share(p_code text)
returns table(id bigint, name text, part_n int, part_name text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.name, n.part_n, n.part_name, n.body, n.created_at
  from public.notes n join public.models m on m.id = n.model
  where m.share_code = p_code order by n.created_at;
$$;
grant execute on function public.notes_by_share(text) to anon, authenticated;

-- ====================================================================
-- ПОДДЕРЖКА (#6): пишет любой посетитель; читают и отвечают админы
-- ====================================================================
create table if not exists public.support (
  id         bigint generated always as identity primary key,
  author     uuid references public.profiles on delete set null,
  name       text,
  contact    text,                          -- телефон/телеграм/почта для ответа (по желанию)
  body       text not null,
  page       text,                          -- откуда написали (ссылка)
  reply      text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.support enable row level security;
drop policy if exists "support admin read" on public.support;
drop policy if exists "support own read" on public.support;
create policy "support admin read" on public.support for select using (public.is_admin());
create policy "support own read"   on public.support for select using (author = auth.uid());
grant select on public.support to authenticated;

create or replace function public.send_support(p_name text, p_contact text, p_body text, p_page text)
returns bigint language plpgsql security definer set search_path = public as $$
declare sid bigint; who text;
begin
  if length(trim(coalesce(p_body, ''))) < 3 then raise exception 'напишите сообщение'; end if;
  if length(p_body) > 4000 then raise exception 'сообщение длиннее 4000 символов'; end if;
  if (select count(*) from public.support where created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'слишком много обращений, попробуйте позже';
  end if;
  who := coalesce(nullif(trim(p_name), ''),
                  (select coalesce(display_name, login::text) from public.profiles where id = auth.uid()), 'Гость');
  insert into public.support(author, name, contact, body, page)
  values (auth.uid(), left(who, 60), left(p_contact, 120), p_body, left(p_page, 300))
  returning id into sid;
  insert into public.notifications(usr, kind, title, body, ref)
  select p.id, 'support', 'Поддержка: новое обращение от ' || left(who, 60), left(p_body, 300), sid
  from public.profiles p where p.role = 'admin' and not p.blocked;
  return sid;
end; $$;
grant execute on function public.send_support(text, text, text, text) to anon, authenticated;

create or replace function public.answer_support(p_id bigint, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if not public.is_admin() then raise exception 'нет доступа'; end if;
  update public.support set reply = left(p_reply, 4000), replied_at = now() where id = p_id returning author into a;
  if a is not null then
    insert into public.notifications(usr, kind, title, body, ref)
    values (a, 'reply', 'Поддержка ответила на ваше обращение', left(p_reply, 300), p_id);
  end if;
end; $$;
grant execute on function public.answer_support(bigint, text) to authenticated;
