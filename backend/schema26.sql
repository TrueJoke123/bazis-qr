-- Миниатюра и название модели в ссылке (js/sharecard.js, backend/cloudflare/). Выполнен в Supabase 2027-01-01; заработает, когда на сайте заполнен SHARE_HOST.
-- card — картинка 800×420 на чёрном фоне (JPEG, data URL). В списки и в выдачу модели не входит, чтобы не тратить трафик.
alter table public.models add column if not exists card text;
alter table public.models drop constraint if exists models_card_ok;
alter table public.models add constraint models_card_ok check (card is null or (length(card) <= 160000 and card ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'));

-- По секретному коду ссылки: только название и картинка. Код и так даёт открыть модель целиком.
create or replace function public.share_card(p_code text, p_pic boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', m.name, 'pic', case when p_pic then coalesce(m.card, m.thumb) end)
  from public.models m join public.profiles p on p.id = m.owner
  where coalesce(p_code, '') <> '' and m.share_code = p_code and public.share_live(m.share_until) and not coalesce(p.blocked, false);
$$;
revoke all on function public.share_card(text, boolean) from public;
grant execute on function public.share_card(text, boolean) to anon, authenticated;
