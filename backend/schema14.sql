-- schema14.sql — «Устройства»: пользователь видит, где выполнен вход в его аккаунт, и может выйти удалённо.
-- Таблиц не меняет и данные не удаляет. Каждый видит и завершает только СВОИ входы.
-- Выполнить один раз в Supabase → SQL Editor. Повторный запуск безопасен.
begin;

-- Мои входы: cur — это устройство; used — последнее использование
create or replace function public.my_sessions()
returns table (id uuid, ua text, created_at timestamptz, used timestamptz, cur boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, left(s.user_agent, 300), s.created_at,
         coalesce(s.refreshed_at at time zone 'utc', s.updated_at, s.created_at),
         s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
    from auth.sessions s
   where s.user_id = auth.uid() and (s.not_after is null or s.not_after > now())
   order by 5 desc, 4 desc;
$$;

-- Выйти на одном своём устройстве (вместе со входом удаляются и его ключи обновления)
create or replace function public.end_session(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions s where s.id = p_id and s.user_id = auth.uid();
  return found;
end $$;

revoke all on function public.my_sessions() from public, anon;
revoke all on function public.end_session(uuid) from public, anon;
grant execute on function public.my_sessions() to authenticated;
grant execute on function public.end_session(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
