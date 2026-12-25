-- schema21: кеш модели по ссылке (меньше трафика Supabase).
-- model_by_share_v(p_code, p_ver): то же, что model_by_share, плюс 'ver' (md5 данных модели).
-- Если p_ver совпадает с текущей версией, данные (data) не отдаются, приходит 'same': true —
-- браузер берёт модель из своего кеша (IndexedDB kontur-shares). Старая model_by_share не меняется.
create or replace function public.model_by_share_v(p_code text, p_ver text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select case when not public.share_live(m.share_until) then jsonb_build_object('expired', true, 'until', m.share_until)
         else jsonb_build_object('name', m.name, 'ord', m.ord, 'review', m.review,
                            'brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon,
                            'opts', p.brand_opts, 'until', m.share_until,
                            'author', coalesce(p.display_name, p.login::text), 'ver', v.ver)
              || case when p_ver is not null and p_ver = v.ver then jsonb_build_object('same', true)
                      else jsonb_build_object('data', m.data) end end
  from public.models m join public.profiles p on p.id = m.owner
  cross join lateral (select md5(m.data::text) as ver) v
  where m.share_code = p_code;
$$;
grant execute on function public.model_by_share_v(text, text) to anon, authenticated;
