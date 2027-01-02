-- Номер договора на обложке ссылки (js/sharecard.js). Выполнен в Supabase 2027-01-02.
-- card_no — номер, исправленный вручную в окне «Поделиться»; пусто — берём из папки-договора, иначе номер заказа из Базиса.
alter table public.models add column if not exists card_no text;
alter table public.models drop constraint if exists models_card_no_ok;
alter table public.models add constraint models_card_no_ok check (card_no is null or char_length(card_no) <= 60);

create or replace function public.share_card(p_code text, p_pic boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', m.name,
    'no', coalesce(nullif(m.card_no, ''),
      (select coalesce(nullif(f.num, ''), nullif(left(f.title, 60), '')) from public.folders f where f.owner = m.owner and m.id = any(f.items) order by f.updated_at desc limit 1),
      nullif(left(m.ord, 60), ''), ''),
    'pic', case when p_pic then coalesce(m.card, m.thumb) end)
  from public.models m join public.profiles p on p.id = m.owner
  where coalesce(p_code, '') <> '' and m.share_code = p_code and public.share_live(m.share_until) and not coalesce(p.blocked, false);
$$;
revoke all on function public.share_card(text, boolean) from public;
grant execute on function public.share_card(text, boolean) to anon, authenticated;
