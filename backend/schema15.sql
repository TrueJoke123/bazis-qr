-- schema15.sql — «Приостановить» пользователя и личные настройки в аккаунте.
-- Данные не удаляет. Повторный запуск безопасен. Выполнить один раз в Supabase → SQL Editor.
begin;

-- 1. Приостановленный: войти, смотреть и делиться своими моделями может, загружать новые и перезаписывать — нет.
alter table public.profiles add column if not exists paused boolean not null default false;

create or replace function public.i_am_paused()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select paused from public.profiles where id = auth.uid()), false);
$$;
revoke all on function public.i_am_paused() from public, anon;
grant execute on function public.i_am_paused() to authenticated;

create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.is_admin() then
    new.id := old.id;
    new.role := old.role;
    new.blocked := old.blocked;
    new.paused := old.paused;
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
end; $function$;

create or replace function public.models_paused_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.i_am_paused() and not public.is_admin() then
    raise exception 'Загрузка моделей приостановлена администратором. Уже загруженные модели доступны.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.models_paused_guard() from public, anon, authenticated;
drop trigger if exists models_paused on public.models;
create trigger models_paused before insert or update of data on public.models
  for each row execute function public.models_paused_guard();

drop policy if exists "bfiles paused insert" on storage.objects;
create policy "bfiles paused insert" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'bfiles' or not public.i_am_paused() or public.is_admin());
drop policy if exists "bfiles paused update" on storage.objects;
create policy "bfiles paused update" on storage.objects as restrictive for update to authenticated
  using (true) with check (bucket_id <> 'bfiles' or not public.i_am_paused() or public.is_admin());

-- 2. Настройки человека: ключ → значение. Видит и меняет только владелец.
create table if not exists public.user_settings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (length(key) between 1 and 120),
  value text check (value is null or length(value) <= 400000),   -- null — настройка удалена
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.user_settings enable row level security;
revoke all on public.user_settings from anon;
grant select, insert, update, delete on public.user_settings to authenticated;
drop policy if exists "settings own" on public.user_settings;
create policy "settings own" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and not public.i_am_blocked());

create or replace function public.user_settings_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' and (select count(*) from public.user_settings where user_id = new.user_id) >= 1500
     and not exists (select 1 from public.user_settings where user_id = new.user_id and key = new.key) then
    raise exception 'слишком много настроек';
  end if;
  return new;
end $$;
revoke all on function public.user_settings_guard() from public, anon, authenticated;
drop trigger if exists user_settings_guard on public.user_settings;
create trigger user_settings_guard before insert or update on public.user_settings
  for each row execute function public.user_settings_guard();

notify pgrst, 'reload schema';
commit;
