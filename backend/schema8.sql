-- PROFI3D, шаг 8: где показывать логотип мастера (экран загрузки модели / листы чертежей).
-- Выполнить один раз в Supabase → SQL Editor. Повторный запуск безопасен, данные не удаляются.
-- Без этого шага сайт работает, но выбор действует только на устройстве мастера,
-- а клиенты по ссылке видят логотип в обоих местах.

alter table public.profiles add column if not exists brand_opts jsonb;

create or replace function public.set_my_brand_opts(p_opts jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нет доступа'; end if;
  update public.profiles
     set brand_opts = jsonb_build_object(
           'load', coalesce((p_opts->>'load')::boolean, true),
           'draw', coalesce((p_opts->>'draw')::boolean, true))
   where id = auth.uid();
end; $$;
grant execute on function public.set_my_brand_opts(jsonb) to authenticated;

create or replace function public.model_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', m.name, 'ord', m.ord, 'data', m.data, 'review', m.review,
                            'brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon,
                            'opts', p.brand_opts,
                            'author', coalesce(p.display_name, p.login::text))
  from public.models m join public.profiles p on p.id = m.owner
  where m.share_code = p_code;
$$;
grant execute on function public.model_by_share(text) to anon, authenticated;

-- Только бренд: маленький ответ, логотип успевает появиться, пока качается модель.
create or replace function public.brand_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('brand', p.brand_name, 'logo', p.brand_logo, 'opts', p.brand_opts)
  from public.models m join public.profiles p on p.id = m.owner
  where m.share_code = p_code;
$$;
grant execute on function public.brand_by_share(text) to anon, authenticated;

create or replace function public.brand_of_model(p_model uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon, 'opts', p.brand_opts)
  from public.models m join public.profiles p on p.id = m.owner
  where m.id = p_model and (m.owner = auth.uid() or public.is_admin());
$$;
grant execute on function public.brand_of_model(uuid) to authenticated;
