-- ====================================================================
-- schema6: превью моделей (картинка для списка «Модели папки» и «Мои работы»).
-- Вставьте в Supabase → SQL Editor → Run. Повторный запуск безопасен.
-- Картинку (маленький JPEG data:image/jpeg;base64, ≤ 80 КБ) сайт сохраняет сам,
-- когда владелец открывает модель. Права — как у самой модели (владелец / админ).
-- ====================================================================
alter table public.models add column if not exists thumb text;
alter table public.models drop constraint if exists models_thumb_size;
alter table public.models add constraint models_thumb_size check (thumb is null or length(thumb) <= 120000);
