-- PROFI3D — схема базы для Supabase.
-- Вставьте целиком в Supabase → SQL Editor → Run (один раз при настройке).
-- Содержит: аккаунты (логин + пароль, почта по желанию), модели, посещения, роли, блокировку.

create extension if not exists citext;
create extension if not exists pgcrypto;

-- ====================================================================
-- ПРОФИЛИ (аккаунты)
-- ====================================================================
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  login      citext unique not null,
  email      text,                         -- по желанию; нужна только для восстановления пароля
  role       text    not null default 'user',   -- 'user' | 'admin'
  blocked    boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Текущий пользователь — админ (и не заблокирован)?
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'admin' and not blocked);
$$;

-- Я заблокирован?
create or replace function public.i_am_blocked()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select blocked from public.profiles where id = auth.uid()), false);
$$;

-- Вход по логину: вернуть служебный e-mail аккаунта (чтобы не требовать настоящую почту).
create or replace function public.login_email(p_login citext)
returns text language sql stable security definer set search_path = public, auth as $$
  select u.email from auth.users u
  join public.profiles p on p.id = u.id
  where p.login = p_login limit 1;
$$;
grant execute on function public.login_email(citext) to anon, authenticated;

-- Чтение/изменение профиля: свой — себе, админ — все.
create policy "profiles read" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy "profiles self update" on public.profiles for update
  using (id = auth.uid() and not i_am_blocked());
create policy "profiles admin update" on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());

-- Профиль создаётся автоматически при регистрации.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, login, email)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'login', split_part(new.email, '@', 1)),
          nullif(new.raw_user_meta_data->>'real_email', ''));
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ====================================================================
-- МОДЕЛИ
-- ====================================================================
create table if not exists public.models (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null references public.profiles on delete cascade,
  slug       text not null,                -- для ссылок и QR (как сейчас ?m=)
  name       text not null,
  ord        text,
  parts      int,
  data       jsonb not null,               -- сама модель (как файл сейчас)
  share_code text unique default encode(gen_random_bytes(8), 'hex'),  -- код ссылки для клиента
  views      int  not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, slug)
);
alter table public.models enable row level security;

-- Владелец (если не заблокирован) — всё со своими; админ — со всеми.
create policy "models owner" on public.models for all
  using (owner = auth.uid() and not i_am_blocked())
  with check (owner = auth.uid() and not i_am_blocked());
create policy "models admin" on public.models for all
  using (public.is_admin()) with check (public.is_admin());

-- Клиент открывает модель по секретному коду, без входа.
create or replace function public.model_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'ord', ord, 'data', data)
  from public.models where share_code = p_code;
$$;
grant execute on function public.model_by_share(text) to anon, authenticated;

-- ====================================================================
-- ПОСЕЩЕНИЯ (счётчик)
-- ====================================================================
create table if not exists public.visits (
  id      bigint generated always as identity primary key,
  model   uuid references public.models on delete set null,
  visitor text,                           -- метка браузера (приблизительно «уникальные»)
  client  boolean not null default false, -- открыли ссылку для клиента?
  at      timestamptz not null default now()
);
alter table public.visits enable row level security;
create policy "visits admin read" on public.visits for select using (public.is_admin());

-- Записать посещение (доступно всем, в т.ч. без входа).
create or replace function public.log_visit(p_model uuid, p_visitor text, p_client boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.visits(model, visitor, client)
  values (p_model, left(coalesce(p_visitor, ''), 64), coalesce(p_client, false));
  if p_model is not null then
    update public.models set views = views + 1 where id = p_model;
  end if;
end; $$;
grant execute on function public.log_visit(uuid, text, boolean) to anon, authenticated;

-- Сводка посещений по дням — только для админа.
create or replace function public.visit_stats()
returns table(day date, total bigint, uniq bigint)
language sql stable security definer set search_path = public as $$
  select date_trunc('day', at)::date as day, count(*) as total, count(distinct visitor) as uniq
  from public.visits
  where public.is_admin()
  group by 1 order by 1;
$$;
grant execute on function public.visit_stats() to authenticated;

-- ====================================================================
-- ПРАВА ДОСТУПА (табличные GRANT'ы; строки всё равно фильтрует RLS выше)
-- ====================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.models   to authenticated;
grant select on public.visits to authenticated;

-- ====================================================================
-- ПОСЛЕ ПЕРВОЙ РЕГИСТРАЦИИ: сделать себя админом (поменяйте логин).
--   update public.profiles set role = 'admin' where login = 'ваш_логин';
-- ====================================================================
