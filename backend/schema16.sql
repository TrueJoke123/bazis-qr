-- Картинки материалов и рендер хранятся в models.review. Прежний предел 60 000 знаков для них мал:
-- картинки приходится сильно уменьшать, а рендер владельца не помещается. Поднимаем до 2 000 000 (около 1,5 МБ).
-- Права доступа не меняются. Выполнять в Supabase → SQL Editor.
alter table public.models drop constraint if exists models_review_size;
alter table public.models add constraint models_review_size check (review is null or length(review::text) <= 2000000);
