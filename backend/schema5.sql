-- ====================================================================
-- schema5: анкета профиля (Имя, Пол, Страна, Город), каталог «Скрипты», «Заказать скрипт».
-- Вставьте целиком в Supabase → SQL Editor → Run. Один раз, после schema4.sql.
-- Можно запускать повторно: всё через «if not exists» / «or replace» / «drop … if exists».
-- ====================================================================

-- --------------------------------------------------------------------
-- 1. АНКЕТА ПРОФИЛЯ
-- --------------------------------------------------------------------
alter table public.profiles add column if not exists first_name text;
alter table public.profiles add column if not exists gender     text;   -- 'm' | 'f'
alter table public.profiles add column if not exists country    text;
alter table public.profiles add column if not exists city       text;

-- Новый аккаунт: анкета приходит из формы регистрации (метаданные signUp).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare md jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, login, email, first_name, gender, country, city)
  values (new.id,
          coalesce(md->>'login', split_part(new.email, '@', 1)),
          nullif(md->>'real_email', ''),
          nullif(left(trim(coalesce(md->>'first_name', '')), 60), ''),
          case when md->>'gender' in ('m', 'f') then md->>'gender' end,
          nullif(left(trim(coalesce(md->>'country', '')), 60), ''),
          nullif(left(trim(coalesce(md->>'city', '')), 60), ''));
  return new;
end; $$;

-- Пользователь заполняет анкету только в своём профиле.
create or replace function public.set_my_info(p_name text, p_gender text, p_country text, p_city text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нет доступа'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'укажите имя'; end if;
  if coalesce(p_gender, '') not in ('m', 'f') then raise exception 'укажите пол'; end if;
  if length(trim(coalesce(p_country, ''))) < 2 then raise exception 'укажите страну'; end if;
  if length(trim(coalesce(p_city, ''))) < 2 then raise exception 'укажите город'; end if;
  update public.profiles
     set first_name = left(trim(p_name), 60), gender = p_gender,
         country = left(trim(p_country), 60), city = left(trim(p_city), 60)
   where id = auth.uid();
end; $$;
grant execute on function public.set_my_info(text, text, text, text) to authenticated;

-- --------------------------------------------------------------------
-- 2. КАТАЛОГ «СКРИПТЫ» (бесплатные / платные). Пока виден только админам:
--    пользователи видят скрипт, лишь когда у него включено «visible».
-- --------------------------------------------------------------------
create table if not exists public.scripts (
  id         bigint generated always as identity primary key,
  kind       text not null default 'free' check (kind in ('free', 'paid')),
  title      text not null,
  descr      text,
  price      text,                          -- для платных: «5 000 ₸», «по запросу»
  version    text,
  file_path  text,                          -- путь в корзине «scripts»
  file_name  text,
  video_url  text,                          -- ссылка на видео (YouTube и т.п.)
  visible    boolean not null default false,
  sort       int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.scripts enable row level security;
drop policy if exists "scripts read" on public.scripts;
drop policy if exists "scripts admin" on public.scripts;
create policy "scripts read"  on public.scripts for select using (visible or public.is_admin());
create policy "scripts admin" on public.scripts for all using (public.is_admin()) with check (public.is_admin());
grant select on public.scripts to anon, authenticated;
grant insert, update, delete on public.scripts to authenticated;

-- Файлы скриптов: закрытая корзина. Админ — всё; остальные скачивают только
-- открытые (visible) БЕСПЛАТНЫЕ скрипты.
insert into storage.buckets (id, name, public, file_size_limit)
values ('scripts', 'scripts', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists "scripts files admin" on storage.objects;
create policy "scripts files admin" on storage.objects for all to authenticated
  using (bucket_id = 'scripts' and public.is_admin()) with check (bucket_id = 'scripts' and public.is_admin());
drop policy if exists "scripts files free read" on storage.objects;
create policy "scripts files free read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'scripts' and exists (
    select 1 from public.scripts s where s.file_path = objects.name and s.visible and s.kind = 'free'));

-- --------------------------------------------------------------------
-- 3. «ЗАКАЗАТЬ СКРИПТ»: пользователь описывает задачу (+ фото/видео),
--    админы отвечают стоимостью и сроком, пользователь получает уведомление.
-- --------------------------------------------------------------------
create table if not exists public.script_orders (
  id         bigint generated always as identity primary key,
  author     uuid references public.profiles on delete set null,
  title      text not null,
  body       text not null,
  contact    text,
  files      jsonb not null default '[]'::jsonb,   -- [{ path, name, size, type }]
  status     text not null default 'new' check (status in ('new', 'quoted', 'accepted', 'done', 'declined')),
  price      text,
  term       text,
  reply      text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.script_orders enable row level security;
drop policy if exists "orders admin read" on public.script_orders;
drop policy if exists "orders own read" on public.script_orders;
create policy "orders admin read" on public.script_orders for select using (public.is_admin());
create policy "orders own read"   on public.script_orders for select using (author = auth.uid());
grant select on public.script_orders to authenticated;

-- Вложения заказа (фото, видео до 50 МБ): загрузка только в in/…; читать и удалять — админ.
insert into storage.buckets (id, name, public, file_size_limit)
values ('orders', 'orders', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists "orders files upload" on storage.objects;
create policy "orders files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'orders' and (storage.foldername(name))[1] = 'in');
drop policy if exists "orders files admin" on storage.objects;
create policy "orders files admin" on storage.objects for select to authenticated
  using (bucket_id = 'orders' and public.is_admin());
drop policy if exists "orders files admin delete" on storage.objects;
create policy "orders files admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'orders' and public.is_admin());

create or replace function public.order_script(p_title text, p_body text, p_contact text, p_files jsonb default '[]'::jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare oid bigint; who text;
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нужно войти'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'напишите, какой скрипт нужен'; end if;
  if length(trim(coalesce(p_body, ''))) < 10 then raise exception 'опишите задачу подробнее'; end if;
  if length(p_body) > 6000 then raise exception 'описание длиннее 6000 символов'; end if;
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 10 then
    raise exception 'не больше 10 файлов'; end if;
  if (select count(*) from public.script_orders where author = auth.uid() and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'слишком много заказов, попробуйте позже'; end if;
  select coalesce(first_name, display_name, login::text) into who from public.profiles where id = auth.uid();
  insert into public.script_orders(author, title, body, contact, files)
  values (auth.uid(), left(trim(p_title), 120), p_body, left(p_contact, 120), coalesce(p_files, '[]'::jsonb))
  returning id into oid;
  insert into public.notifications(usr, kind, title, body, ref)
  select p.id, 'order', 'Заказ скрипта от ' || left(coalesce(who, 'пользователя'), 60) || ': ' || left(trim(p_title), 80), left(p_body, 300), oid
  from public.profiles p where p.role = 'admin' and not p.blocked;
  return oid;
end; $$;
grant execute on function public.order_script(text, text, text, jsonb) to authenticated;

-- Ответ админа: цена, срок, комментарий, статус → уведомление автору.
create or replace function public.answer_order(p_id bigint, p_price text, p_term text, p_reply text, p_status text default 'quoted')
returns void language plpgsql security definer set search_path = public as $$
declare a uuid; t text;
begin
  if not public.is_admin() then raise exception 'нет доступа'; end if;
  if coalesce(p_status, '') not in ('new', 'quoted', 'accepted', 'done', 'declined') then raise exception 'неверный статус'; end if;
  update public.script_orders
     set price = nullif(left(trim(coalesce(p_price, '')), 60), ''), term = nullif(left(trim(coalesce(p_term, '')), 60), ''),
         reply = nullif(left(coalesce(p_reply, ''), 4000), ''), status = p_status, replied_at = now()
   where id = p_id returning author, title into a, t;
  if a is not null then
    insert into public.notifications(usr, kind, title, body, ref)
    values (a, 'order-reply', 'Ответ по заказу скрипта «' || left(t, 80) || '»',
            left(concat_ws(' · ', 'Стоимость: ' || nullif(trim(p_price), ''), 'Срок: ' || nullif(trim(p_term), ''), nullif(p_reply, '')), 300), p_id);
  end if;
end; $$;
grant execute on function public.answer_order(bigint, text, text, text, text) to authenticated;

-- Пользователь принимает или отклоняет предложение админа.
create or replace function public.decide_order(p_id bigint, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t text; who text;
begin
  update public.script_orders set status = case when p_accept then 'accepted' else 'declined' end
   where id = p_id and author = auth.uid() and status = 'quoted' returning title into t;
  if t is null then raise exception 'заказ не найден или ещё без ответа'; end if;
  select coalesce(first_name, login::text) into who from public.profiles where id = auth.uid();
  insert into public.notifications(usr, kind, title, body, ref)
  select p.id, 'order', 'Заказ «' || left(t, 80) || '»: ' || case when p_accept then 'клиент согласен' else 'клиент отказался' end,
         left(coalesce(who, ''), 60), p_id
  from public.profiles p where p.role = 'admin' and not p.blocked;
end; $$;
grant execute on function public.decide_order(bigint, boolean) to authenticated;

create or replace function public.delete_order(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'нет доступа'; end if;
  delete from public.script_orders where id = p_id;
end; $$;
grant execute on function public.delete_order(bigint) to authenticated;
