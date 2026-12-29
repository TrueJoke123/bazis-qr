-- schema24.sql — уведомления на телефон (приложение KONTUR 1.0.5) и «модель изменена».
-- Только добавляет: две таблицы, функции и два триггера. Существующие данные не меняются. Можно запускать повторно.
-- Телефон получает отдельный ключ: по нему можно только прочитать свои новые уведомления, войти в аккаунт нельзя.
-- Правка модели → владельцу и вошедшим, кто открывал её по ссылке (пока ссылка действует), кроме автора правки.
-- Правки подряд собираются: по одной модели не чаще раза в 30 минут, непрочитанная запись одна.

create table if not exists public.push_devices (
  id         uuid primary key default gen_random_uuid(),
  usr        uuid not null references public.profiles(id) on delete cascade,
  key_hash   text not null unique,            -- сам ключ хранится только в телефоне
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists push_devices_usr on public.push_devices (usr, seen_at desc);
alter table public.push_devices enable row level security;   -- правил нет: только через функции ниже
revoke all on public.push_devices from anon, authenticated;

alter table public.notifications add column if not exists url text;   -- куда вести по нажатию (только для «edit»)

create table if not exists public.model_watch (
  model uuid not null references public.models(id) on delete cascade,
  usr   uuid not null references public.profiles(id) on delete cascade,
  at    timestamptz not null default now(),
  primary key (model, usr)
);
alter table public.model_watch enable row level security;
revoke all on public.model_watch from anon, authenticated;

-- Вошедший открыл чужую модель по ссылке — будет узнавать о её правках.
create or replace function public.watch_model(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if auth.uid() is null or public.i_am_blocked() then return; end if;
  select id into mid from public.models where share_code = p_code and public.share_live(share_until) and owner <> auth.uid();
  if mid is null then return; end if;
  insert into public.model_watch(model, usr) values (mid, auth.uid()) on conflict (model, usr) do update set at = now();
end $$;
revoke all on function public.watch_model(text) from public, anon;
grant execute on function public.watch_model(text) to authenticated;

create or replace function public.model_edited(p_model uuid, p_author uuid, p_who text, p_what text) returns void
language plpgsql security definer set search_path = public as $$
declare m record; r record; nid bigint; old_body text;
begin
  select id, owner, name, share_code, share_until into m from public.models where id = p_model;
  if m.id is null then return; end if;
  for r in
    select m.owner as usr
    union
    select usr from (select w.usr from public.model_watch w join public.profiles p on p.id = w.usr and not p.blocked
      where w.model = p_model and w.at > now() - interval '180 days' and m.share_code is not null and public.share_live(m.share_until)
      order by w.at desc limit 100) q
  loop
    continue when r.usr is not distinct from p_author;
    nid := null;
    select id, body into nid, old_body from public.notifications
      where usr = r.usr and model = p_model and kind = 'edit' and not read and created_at > now() - interval '30 minutes'
      order by created_at desc limit 1;
    if nid is not null then
      if position(p_what in coalesce(old_body, '')) = 0 then
        update public.notifications set body = left(old_body || ', ' || p_what, 300) where id = nid;
      end if;
    else
      delete from public.notifications where usr = r.usr and model = p_model and kind = 'edit' and not read;
      insert into public.notifications(usr, kind, title, body, model, url)
      values (r.usr, 'edit', 'Модель «' || left(m.name, 120) || '» изменена', left(coalesce(p_who || ': ', '') || p_what, 300), p_model,
        case when r.usr = m.owner then '?id=' || m.id else '?s=' || m.share_code end);
    end if;
  end loop;
end $$;
revoke all on function public.model_edited(uuid, uuid, text, text) from public, anon, authenticated;

create or replace function public.edit_who(p_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select left(coalesce(nullif(display_name, ''), nullif(first_name, ''), login::text), 60) from public.profiles where id = p_uid;
$$;
revoke all on function public.edit_who(uuid) from public, anon, authenticated;

-- Ошибка в уведомлении не должна мешать сохранить модель или выноску, поэтому всё под exception.
create or replace function public.models_edited() returns trigger
language plpgsql security definer set search_path = public as $$
declare who uuid := coalesce(auth.uid(), new.owner);   -- выгрузка из Базиса частями идёт правами владельца
begin
  begin
    if new.data is distinct from old.data then
      perform public.model_edited(new.id, who, public.edit_who(who), 'новая выгрузка');
    elsif new.review is distinct from old.review then
      perform public.model_edited(new.id, who, public.edit_who(who), 'правки на сайте');
    end if;
  exception when others then raise warning 'models_edited: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.models_edited() from public, anon, authenticated;
drop trigger if exists models_edited on public.models;
create trigger models_edited after update of data, review on public.models for each row execute function public.models_edited();

create or replace function public.callouts_edited() returns trigger
language plpgsql security definer set search_path = public as $$
declare mid uuid := case when tg_op = 'DELETE' then old.model else new.model end;
begin
  begin
    perform public.model_edited(mid, auth.uid(), coalesce(public.edit_who(auth.uid()), case when tg_op <> 'DELETE' then new.name end, 'Гость'), 'выноски');
  exception when others then raise warning 'callouts_edited: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.callouts_edited() from public, anon, authenticated;
drop trigger if exists callouts_edited on public.callouts;
create trigger callouts_edited after insert or update or delete on public.callouts for each row execute function public.callouts_edited();

-- Телефон: получить ключ (вошедший), забыть ключ, спросить новое.
create or replace function public.push_register() returns text
language plpgsql security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нужен вход'; end if;
  insert into public.push_devices(usr, key_hash) values (auth.uid(), encode(sha256(convert_to(k, 'UTF8')), 'hex'));
  delete from public.push_devices where usr = auth.uid() and id not in
    (select id from public.push_devices where usr = auth.uid() order by seen_at desc, created_at desc limit 10);
  return k;
end $$;
revoke all on function public.push_register() from public, anon;
grant execute on function public.push_register() to authenticated;

create or replace function public.push_forget(p_key text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_devices where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
$$;
revoke all on function public.push_forget(text) from public;
grant execute on function public.push_forget(text) to anon, authenticated;

-- Ответ: {"now": метка для следующего вопроса, "items": [...]}; {"gone": true} — ключ больше не действует.
create or replace function public.push_poll(p_key text, p_after timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; adm boolean; mark timestamptz := now() - interval '10 seconds';
begin
  select v.id, v.usr, v.seen_at, p.role into d from public.push_devices v join public.profiles p on p.id = v.usr and not p.blocked
    where v.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if d.id is null then return jsonb_build_object('gone', true); end if;
  if d.seen_at < now() - interval '1 hour' then update public.push_devices set seen_at = now() where id = d.id; end if;
  adm := d.role = 'admin';
  return jsonb_build_object('now', mark, 'items', case when p_after is null then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', left(n.body, 300), 'url',
      case when n.kind = 'edit' and n.url is not null then n.url
           when n.kind = 'note' and m.owner = d.usr then '?id=' || m.id || '&notes=1'
           when n.kind = 'support' and adm then '?admin=1&support=1'
           when n.kind = 'order' and adm then '?scripts=1&t=orders'
           when n.kind = 'order-reply' then '?scripts=1'
           else '?bell=1' end) order by n.created_at)
    from (select * from public.notifications where usr = d.usr and not read and created_at > greatest(p_after, now() - interval '3 days')
          order by created_at desc limit 20) n
    left join public.models m on m.id = n.model), '[]'::jsonb) end);
end $$;
revoke all on function public.push_poll(text, timestamptz) from public;
grant execute on function public.push_poll(text, timestamptz) to anon, authenticated;
