-- schema13.sql — «Таймер» ссылки: после share_until модель по ссылке (клиенту и цеху) не открывается.
-- Владелец и админ открывают свою модель как раньше (по ?id=). null — без срока. Данные не удаляются.
-- Выполнить один раз в Supabase → SQL Editor. Повторный запуск безопасен.
begin;
alter table public.models add column if not exists share_until timestamptz;

-- Жива ли ссылка
create or replace function public.share_live(p_until timestamptz)
returns boolean language sql stable set search_path = public as $$ select p_until is null or p_until > now() $$;

create or replace function public.model_by_share(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.share_live(m.share_until) then jsonb_build_object('expired', true, 'until', m.share_until)
         else jsonb_build_object('name', m.name, 'ord', m.ord, 'data', m.data, 'review', m.review,
                            'brand', p.brand_name, 'logo', p.brand_logo, 'neon', p.brand_neon,
                            'opts', p.brand_opts, 'until', m.share_until,
                            'author', coalesce(p.display_name, p.login::text)) end
  from public.models m join public.profiles p on p.id = m.owner
  where m.share_code = p_code;
$$;

create or replace function public.notes_by_share(p_code text)
returns table(id bigint, name text, part_n int, part_name text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.name, n.part_n, n.part_name, n.body, n.created_at
  from public.notes n join public.models m on m.id = n.model
  where m.share_code = p_code and public.share_live(m.share_until) order by n.created_at;
$$;

create or replace function public.bfile_by_share(p_code text)
returns table (id uuid, owner uuid, name text, bfile_name text, bfile_size bigint)
language sql stable security definer set search_path = public as $$
  select m.id, m.owner, m.name, m.bfile_name, m.bfile_size from public.models m
   where m.share_code = p_code and public.share_live(m.share_until) limit 1;
$$;

create or replace function public.callout_model(p_code text, p_model uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.models
   where (coalesce(p_code, '') <> '' and share_code = p_code and public.share_live(share_until))
      or (coalesce(p_code, '') = '' and id = p_model and (owner = auth.uid() or public.is_admin()))
   limit 1;
$$;

create or replace function public.add_note(p_code text, p_model uuid, p_name text, p_part_n int, p_part_name text, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare mid uuid; mowner uuid; mname text; nid bigint; who text;
begin
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'пустая заметка'; end if;
  if length(p_body) > 2000 then raise exception 'заметка длиннее 2000 символов'; end if;
  if p_code is not null and p_code <> '' then
    select id, owner, name into mid, mowner, mname from public.models where share_code = p_code and public.share_live(share_until);
  else
    select id, owner, name into mid, mowner, mname from public.models
     where id = p_model and (owner = auth.uid() or public.is_admin());
  end if;
  if mid is null then raise exception 'модель не найдена'; end if;
  if (select count(*) from public.notes where model = mid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'слишком много заметок, попробуйте позже';
  end if;
  who := left(coalesce(nullif(trim(p_name), ''), 'Гость'), 60);
  insert into public.notes(model, author, name, part_n, part_name, body)
  values (mid, auth.uid(), who, p_part_n, left(p_part_name, 120), p_body)
  returning id into nid;
  if mowner is distinct from auth.uid() then
    insert into public.notifications(usr, kind, title, body, model, ref)
    values (mowner, 'note', who || ' оставил(а) заметку к модели «' || mname || '»', left(p_body, 300), mid, nid);
  end if;
  return nid;
end; $$;

-- Лента и портфолио: модели с истёкшим сроком не показываем
create or replace function public.public_works(p_limit int default 20, p_before timestamptz default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(w order by pub desc), '[]'::jsonb) from (
    select jsonb_build_object('code', m.share_code, 'name', m.name, 'thumb', m.thumb, 'parts', m.parts,
             'author', coalesce(nullif(p.display_name, ''), p.login::text), 'brand', p.brand_name, 'at', m.published_at) as w, m.published_at as pub
      from public.models m join public.profiles p on p.id = m.owner
     where m.published and m.share_code is not null and not coalesce(p.blocked, false) and public.share_live(m.share_until)
       and (p_before is null or m.published_at < p_before)
     order by m.published_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) s;
$$;

create or replace function public.portfolio_by_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'title', p.title,
    'author', coalesce(nullif(pr.display_name, ''), nullif(pr.first_name, ''), pr.login::text),
    'brand', pr.brand_name, 'logo', pr.brand_logo, 'updated', p.updated_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'thumb', m.thumb, 'code', m.share_code, 'parts', m.parts)
                       order by array_position(p.items, m.id))
      from public.models m
      where m.id = any(p.items) and m.owner = p.owner and m.share_code is not null and public.share_live(m.share_until)), '[]'::jsonb))
  from public.portfolios p join public.profiles pr on pr.id = p.owner
  where p.code = p_code;
$$;
-- create or replace сохраняет прежние права функций (grant/revoke из schema2/8/11/12, feed, callouts).
notify pgrst, 'reload schema';
commit;
