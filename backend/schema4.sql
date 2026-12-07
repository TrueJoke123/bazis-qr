-- PROFI3D — цвет неона для тёмной темы (настройки бренда «Профиль и бренд»).
-- Вставьте целиком в Supabase → SQL Editor → Run. Один раз, после schema2.sql.
-- Можно запускать повторно.

alter table public.profiles add column if not exists brand_neon text;   -- '#rrggbb'

-- Пользователь меняет цвет неона только в своём профиле.
create or replace function public.set_my_neon(p_color text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нет доступа'; end if;
  if coalesce(p_color, '') <> '' and p_color !~* '^#[0-9a-f]{6}$' then raise exception 'неверный цвет'; end if;
  update public.profiles set brand_neon = nullif(lower(p_color), '') where id = auth.uid();
end; $$;
grant execute on function public.set_my_neon(text) to authenticated;

-- Ссылка для клиента отдаёт и цвет неона владельца модели.
create or replace function public.model_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', m.name, 'ord', m.ord, 'data', m.data,
                            'brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon,
                            'author', coalesce(p.display_name, p.login::text))
  from public.models m join public.profiles p on p.id = m.owner
  where m.share_code = p_code;
$$;
grant execute on function public.model_by_share(text) to anon, authenticated;

create or replace function public.brand_of_model(p_model uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon)
  from public.models m join public.profiles p on p.id = m.owner
  where m.id = p_model and (m.owner = auth.uid() or public.is_admin());
$$;
grant execute on function public.brand_of_model(uuid) to authenticated;
