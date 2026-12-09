-- ====================================================================
-- schema7: раздел «Скачать программы», настройки сайта и «Обзор» модели
-- (блок «Сотрудничество» на главной). Вставьте целиком в Supabase →
-- SQL Editor → Run. Один раз, после schema6.sql. Можно запускать повторно.
-- ====================================================================

-- --------------------------------------------------------------------
-- 1. ПРОГРАММЫ ДЛЯ СКАЧИВАНИЯ: добавляют только админы, скачивают все.
--    Файл — в корзине «programs» (до 50 МБ) или внешняя ссылка
--    (Яндекс Диск, Google Drive…) для больших установщиков.
-- --------------------------------------------------------------------
create table if not exists public.programs (
  id         bigint generated always as identity primary key,
  title      text not null,
  descr      text,
  version    text,
  file_path  text,                 -- путь в корзине «programs»
  file_name  text,
  file_size  bigint,
  url        text,                 -- внешняя ссылка на скачивание
  visible    boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.programs enable row level security;
drop policy if exists "programs read" on public.programs;
drop policy if exists "programs admin" on public.programs;
create policy "programs read"  on public.programs for select using (visible or public.is_admin());
create policy "programs admin" on public.programs for all using (public.is_admin()) with check (public.is_admin());
grant select on public.programs to anon, authenticated;
grant insert, update, delete on public.programs to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('programs', 'programs', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists "programs files admin" on storage.objects;
create policy "programs files admin" on storage.objects for all to authenticated
  using (bucket_id = 'programs' and public.is_admin()) with check (bucket_id = 'programs' and public.is_admin());
drop policy if exists "programs files read" on storage.objects;
create policy "programs files read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'programs' and exists (
    select 1 from public.programs p where p.file_path = objects.name and p.visible));

-- --------------------------------------------------------------------
-- 2. НАСТРОЙКИ САЙТА (ключ → JSON): читают все, меняют только админы.
--    'coop' — блок «Сотрудничество»: { title, text, button, name, email, phone }
-- --------------------------------------------------------------------
create table if not exists public.site_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
drop policy if exists "settings read" on public.site_settings;
drop policy if exists "settings admin" on public.site_settings;
create policy "settings read"  on public.site_settings for select using (true);
create policy "settings admin" on public.site_settings for all using (public.is_admin()) with check (public.is_admin());
grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;

-- --------------------------------------------------------------------
-- 3. «ОБЗОР» МОДЕЛИ: пометки по блокам (хранение / применение), порядок, время.
--    Настраивает владелец модели или админ (права — как у самой модели).
--    { intro, steps: [{ block, title, store, use, open, sec }] }
-- --------------------------------------------------------------------
alter table public.models add column if not exists review jsonb;
alter table public.models drop constraint if exists models_review_size;
alter table public.models add constraint models_review_size check (review is null or length(review::text) <= 60000);

-- Клиент по ссылке тоже видит обзор.
create or replace function public.model_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', m.name, 'ord', m.ord, 'data', m.data, 'review', m.review,
                            'brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon,
                            'author', coalesce(p.display_name, p.login::text))
  from public.models m join public.profiles p on p.id = m.owner
  where m.share_code = p_code;
$$;
grant execute on function public.model_by_share(text) to anon, authenticated;
