-- ====================================================================
-- schema18: монеты для игры «Сдача объекта» по заявке.
-- Игрок выбирает набор и переводит деньги, админ подтверждает, игра забирает монеты сама (my_coins).
-- Писать в таблицы напрямую никто не может, только через функции ниже. Можно запускать повторно.
-- ====================================================================
create table if not exists public.game_shop (
  id    integer primary key default 1 check (id = 1),
  pay   text not null default '',              -- куда переводить; пусто = продажа выключена
  packs jsonb not null default '[{"coins":500,"price":500},{"coins":1500,"price":1200},{"coins":4000,"price":2500}]'::jsonb
);
alter table public.game_shop add column if not exists open boolean not null default false;   -- false = раздел видят только админы
insert into public.game_shop (id) values (1) on conflict (id) do nothing;
alter table public.game_shop enable row level security;
revoke all on public.game_shop from anon, authenticated;
grant select on public.game_shop to authenticated;
drop policy if exists "game_shop read" on public.game_shop;
create policy "game_shop read" on public.game_shop for select to authenticated using (open or (select public.is_admin()));

create table if not exists public.coin_orders (
  id         bigint generated always as identity primary key,
  usr        uuid references public.profiles on delete set null,
  login      text not null,
  coins      integer not null check (coins between 1 and 1000000),
  price      integer not null check (price between 1 and 10000000),   -- тенге
  note       text not null,                                           -- от кого перевод
  status     text not null default 'new' check (status in ('new', 'paid', 'declined')),
  reply      text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists coin_orders_usr on public.coin_orders (usr, status);
alter table public.coin_orders enable row level security;
revoke all on public.coin_orders from anon, authenticated;
grant select on public.coin_orders to authenticated;
drop policy if exists "coin_orders read" on public.coin_orders;
create policy "coin_orders read" on public.coin_orders for select to authenticated
  using (usr = (select auth.uid()) or (select public.is_admin()));

-- Заявка: цена берётся из базы. p_coins и p_price — то, что игрок видел на экране.
create or replace function public.order_coins(p_coins integer, p_price integer, p_note text)
returns bigint language plpgsql security definer set search_path = public as $$
declare oid bigint; who text; s public.game_shop;
begin
  if auth.uid() is null or public.i_am_blocked() then raise exception 'нужно войти'; end if;
  perform pg_advisory_xact_lock(hashtext('coins' || auth.uid()::text));
  select * into s from public.game_shop where id = 1;
  if coalesce(trim(s.pay), '') = '' or not (s.open or public.is_admin()) then raise exception 'продажа монет сейчас выключена'; end if;
  if not exists (select 1 from jsonb_array_elements(s.packs) q where (q->>'coins')::int = p_coins and (q->>'price')::int = p_price) then
    raise exception 'цены изменились, обновите страницу'; end if;
  if length(trim(coalesce(p_note, ''))) < 2 then raise exception 'напишите, от кого перевод'; end if;
  if (select count(*) from public.coin_orders where usr = auth.uid() and status = 'new') >= 3 then
    raise exception 'у вас уже 3 заявки ждут проверки'; end if;
  select login::text into who from public.profiles where id = auth.uid();
  if who is null then raise exception 'нужно войти'; end if;
  insert into public.coin_orders (usr, login, coins, price, note)
  values (auth.uid(), who, p_coins, p_price, left(trim(p_note), 120)) returning id into oid;
  insert into public.notifications (usr, kind, title, body, ref)
  select p.id, 'coins', 'Монеты для игры: ' || left(who, 60) || ', ' || p_coins || ' за ' || p_price || ' ₸', left(trim(p_note), 120), oid
  from public.profiles p where p.role = 'admin' and not p.blocked;
  return oid;
end; $$;

-- Решение админа. Меняется только заявка со статусом new, поэтому начислить дважды нельзя.
create or replace function public.decide_coins(p_id bigint, p_paid boolean, p_reply text default '')
returns void language plpgsql security definer set search_path = public as $$
declare o public.coin_orders;
begin
  if not public.is_admin() then raise exception 'нет доступа'; end if;
  if p_paid is null then raise exception 'неверное решение'; end if;
  update public.coin_orders set status = case when p_paid then 'paid' else 'declined' end,
         reply = nullif(left(trim(coalesce(p_reply, '')), 300), ''), decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'new' returning * into o;
  if o.id is null then raise exception 'заявка не найдена или уже решена'; end if;
  if o.usr is not null then
    insert into public.notifications (usr, kind, title, body, ref)
    values (o.usr, 'coins-reply', case when p_paid then 'Монеты начислены: ' || o.coins else 'Заявка на монеты отклонена' end,
            case when p_paid then 'Откройте игру «Сдача объекта», они появятся сами.' else coalesce(o.reply, 'Перевод не найден.') end, o.id);
  end if;
end; $$;

-- Сколько монет куплено за всё время. Игра помнит, сколько уже забрала.
create or replace function public.my_coins()
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(coins), 0)::bigint from public.coin_orders where usr = auth.uid() and status = 'paid';
$$;

create or replace function public.set_game_shop(p_pay text, p_packs jsonb, p_open boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'нет доступа'; end if;
  if jsonb_typeof(p_packs) is distinct from 'array' then raise exception 'неверные наборы'; end if;
  if jsonb_array_length(p_packs) not between 1 and 6 then raise exception 'наборов должно быть от 1 до 6'; end if;
  if exists (select 1 from jsonb_array_elements(p_packs) q where coalesce(q->>'coins', '') !~ '^[1-9][0-9]{0,5}$' or coalesce(q->>'price', '') !~ '^[1-9][0-9]{0,6}$') then
    raise exception 'монеты и цена — целые числа больше нуля'; end if;
  update public.game_shop set pay = left(trim(coalesce(p_pay, '')), 500), packs = p_packs, open = coalesce(p_open, false) where id = 1;
end; $$;

revoke all on function public.order_coins(integer, integer, text), public.decide_coins(bigint, boolean, text), public.my_coins(), public.set_game_shop(text, jsonb, boolean) from public, anon;
grant execute on function public.order_coins(integer, integer, text), public.decide_coins(bigint, boolean, text), public.my_coins(), public.set_game_shop(text, jsonb, boolean) to authenticated;
