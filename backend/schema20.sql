-- schema20.sql — агент: сам проверяет каждую новую и перевыгруженную модель (функция backend/functions/agent).
-- Модель записана → триггер ставит её в очередь и будит функцию; раз в 5 минут подстраховка agent_tick().
-- Данные моделей не меняет. Можно запускать повторно.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.model_checks (
  model_id   uuid primary key references public.models(id) on delete cascade,
  state      text not null default 'queued' check (state in ('queued', 'run', 'done', 'fail')),
  seq        integer not null default 1,        -- растёт с каждой выгрузкой: ответ на старую версию не запишется
  tries      integer not null default 0,
  quiet      boolean not null default false,    -- проверка по кнопке: владельцу не писать
  queued_at  timestamptz not null default now(),
  started_at timestamptz,
  checked_at timestamptz,
  rules      text,
  src        text,
  report     jsonb,                             -- { e: [главные ошибки с деталями], k: { пункты «Анализа модели» } }
  errs       integer not null default 0,
  told       jsonb not null default '[]',       -- о чём владельцу уже писали
  fail       text,
  notice_at  timestamptz,                       -- есть сообщение владельцу
  seen_at    timestamptz                        -- владелец его закрыл
);
create index if not exists model_checks_queue on public.model_checks (queued_at) where state in ('queued', 'run');
alter table public.model_checks enable row level security;
revoke all on public.model_checks from public, anon, authenticated;
grant select on public.model_checks to authenticated;
drop policy if exists "model_checks owner read" on public.model_checks;
create policy "model_checks owner read" on public.model_checks for select to authenticated using (
  not (select public.i_am_blocked()) and exists (select 1 from public.models m where m.id = model_id and m.owner = (select auth.uid())));
drop policy if exists "model_checks admin read" on public.model_checks;
create policy "model_checks admin read" on public.model_checks for select to authenticated using ((select public.is_admin()));

-- Настройки: site_settings 'agent' = { on: true, notify: 'off' | 'admins' | 'all' }. Нет записи — работает, но никому не пишет.
create or replace function public.agent_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value->>'on')::boolean from public.site_settings where key = 'agent'), true);
$$;
create or replace function public.agent_wake() returns void language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(url := 'https://bdrgkzucrqnrpjsettpb.supabase.co/functions/v1/agent', body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

-- Ошибка здесь не должна мешать сохранить модель, поэтому всё под exception.
create or replace function public.models_agent() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.data is not distinct from old.data
     and (new.review->'anim') is not distinct from (old.review->'anim') then return null; end if;
  begin
    insert into public.model_checks(model_id) values (new.id)
    on conflict (model_id) do update set state = 'queued', seq = model_checks.seq + 1, tries = 0, quiet = false, queued_at = now(), fail = null;
    if public.agent_on() then perform public.agent_wake(); end if;
  exception when others then raise warning 'agent: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists models_agent on public.models;
create trigger models_agent after insert or update of data, review on public.models for each row execute function public.models_agent();

-- Функция берёт одну модель. Застрявшие (не хватило времени или памяти) — ещё до двух попыток.
create or replace function public.agent_claim()
returns table (id uuid, seq integer, data jsonb, anim jsonb, told jsonb, quiet boolean, role text, cfg jsonb, ex jsonb, notify text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r public.model_checks;
begin
  if not public.agent_on() then return; end if;
  update public.model_checks c set state = 'fail', checked_at = now(), fail = 'Не удалось проверить за 3 попытки: модель слишком большая'
   where c.state = 'run' and c.started_at < now() - interval '3 minutes' and c.tries >= 3;
  select * into r from public.model_checks c
   where c.state = 'queued' or (c.state = 'run' and c.started_at < now() - interval '3 minutes')
   order by c.queued_at limit 1 for update skip locked;
  if not found then return; end if;
  update public.model_checks c set state = 'run', started_at = now(), tries = c.tries + 1 where c.model_id = r.model_id;
  return query select m.id, r.seq, m.data, m.review->'anim', r.told, r.quiet, p.role::text,
      (select value from public.site_settings where key = 'analysis'),
      (select value->'x' from public.site_settings where key = 'analysis_report'),
      coalesce((select value->>'notify' from public.site_settings where key = 'agent'), 'off')
    from public.models m join public.profiles p on p.id = m.owner where m.id = r.model_id;
end $$;

create or replace function public.agent_done(p_id uuid, p_seq integer, p_rules text, p_src text, p_report jsonb, p_errs integer, p_told jsonb, p_notice boolean, p_fail text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.model_checks set state = case when p_fail is null then 'done' else 'fail' end, checked_at = now(), rules = p_rules, src = p_src,
    report = p_report, errs = p_errs, fail = left(p_fail, 300), told = coalesce(p_told, told),
    notice_at = case when p_notice then now() when p_errs = 0 then null else notice_at end,
    seen_at = case when p_notice then null else seen_at end
  where model_id = p_id and seq = p_seq and state = 'run';
  -- в очереди ещё есть — будим функцию для следующей
  if public.agent_on() and exists (select 1 from public.model_checks where state = 'queued') then perform public.agent_wake(); end if;
end $$;

-- Подстраховка: модели, которых нет в таблице, и недопроверенные; будит функцию по одной на модель.
create or replace function public.agent_tick(p_max integer default 10) returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.agent_on() then return 0; end if;
  insert into public.model_checks(model_id, quiet) select id, true from public.models on conflict do nothing;
  select count(*) into n from public.model_checks where state = 'queued' or (state = 'run' and started_at < now() - interval '3 minutes');
  n := least(n, p_max);
  for i in 1..n loop perform public.agent_wake(); end loop;
  return n;
end $$;

-- Кнопка «Проверить заново»: владелец — свою модель, админ — любую; p_model = null — все (только админ). Владельцу не пишем.
create or replace function public.agent_recheck(p_model uuid default null) returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'Нужен вход'; end if;
  if not public.is_admin() and (p_model is null or not exists (select 1 from public.models where id = p_model and owner = auth.uid())) then
    raise exception 'Нет доступа'; end if;
  insert into public.model_checks(model_id, quiet) select id, true from public.models where p_model is null or id = p_model
  on conflict (model_id) do update set state = 'queued', seq = model_checks.seq + 1, tries = 0, quiet = true, queued_at = now(), fail = null
    where model_checks.state in ('done', 'fail');                 -- уже в очереди — не дёргать
  get diagnostics n = row_count;
  if n > 0 and public.agent_on() then perform public.agent_tick(20); end if;
  return n;
end $$;
create or replace function public.agent_seen(p_model uuid) returns void language sql security definer set search_path = public as $$
  update public.model_checks c set seen_at = now() where c.model_id = p_model
    and exists (select 1 from public.models m where m.id = p_model and m.owner = auth.uid());
$$;

revoke all on function public.agent_on(), public.agent_wake(), public.models_agent(), public.agent_claim(), public.agent_tick(integer),
  public.agent_done(uuid, integer, text, text, jsonb, integer, jsonb, boolean, text), public.agent_recheck(uuid), public.agent_seen(uuid) from public, anon, authenticated;
grant execute on function public.agent_claim(), public.agent_done(uuid, integer, text, text, jsonb, integer, jsonb, boolean, text) to service_role;
grant execute on function public.agent_recheck(uuid), public.agent_seen(uuid) to authenticated;

select cron.schedule('kontur-agent', '*/5 * * * *', 'select public.agent_tick(10)');
