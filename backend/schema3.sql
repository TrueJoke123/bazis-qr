-- ====================================================================
-- schema3: поддержка — удаление обращений админом и вложения (PDF, картинки и т.д.)
-- Выполнить один раз в Supabase → SQL Editor. Повторный запуск безопасен.
-- ====================================================================

-- Вложения обращения: [{ "path": "in/<uuid>/file.pdf", "name": "file.pdf", "size": 12345, "type": "application/pdf" }]
alter table public.support add column if not exists files jsonb not null default '[]'::jsonb;

-- Закрытая корзина для файлов поддержки (до 10 МБ на файл).
insert into storage.buckets (id, name, public, file_size_limit)
values ('support', 'support', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Загружать может любой посетитель, но только в папку in/…; читать и удалять — только админ.
drop policy if exists "support files upload" on storage.objects;
create policy "support files upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'support' and (storage.foldername(name))[1] = 'in');
drop policy if exists "support files admin read" on storage.objects;
create policy "support files admin read" on storage.objects for select to authenticated
  using (bucket_id = 'support' and public.is_admin());
drop policy if exists "support files admin delete" on storage.objects;
create policy "support files admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'support' and public.is_admin());

-- Отправка обращения — теперь со списком файлов (p_files).
drop function if exists public.send_support(text, text, text, text);
create or replace function public.send_support(p_name text, p_contact text, p_body text, p_page text, p_files jsonb default '[]'::jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare sid bigint; who text; f jsonb;
begin
  p_files := coalesce(p_files, '[]'::jsonb);
  if jsonb_typeof(p_files) <> 'array' then raise exception 'неверный список файлов'; end if;
  if jsonb_array_length(p_files) > 5 then raise exception 'не больше 5 файлов'; end if;
  for f in select * from jsonb_array_elements(p_files) loop
    if coalesce(f->>'path', '') !~ '^in/[0-9a-f-]{36}/' then raise exception 'неверный файл'; end if;
  end loop;
  if length(trim(coalesce(p_body, ''))) < 3 and jsonb_array_length(p_files) = 0 then raise exception 'напишите сообщение'; end if;
  if length(p_body) > 4000 then raise exception 'сообщение длиннее 4000 символов'; end if;
  if (select count(*) from public.support where created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'слишком много обращений, попробуйте позже';
  end if;
  who := coalesce(nullif(trim(p_name), ''),
                  (select coalesce(display_name, login::text) from public.profiles where id = auth.uid()), 'Гость');
  insert into public.support(author, name, contact, body, page, files)
  values (auth.uid(), left(who, 60), left(p_contact, 120), coalesce(p_body, ''), left(p_page, 300), p_files)
  returning id into sid;
  insert into public.notifications(usr, kind, title, body, ref)
  select p.id, 'support', 'Поддержка: новое обращение от ' || left(who, 60),
         left(coalesce(p_body, ''), 300) || case when jsonb_array_length(p_files) > 0 then ' 📎' || jsonb_array_length(p_files) else '' end, sid
  from public.profiles p where p.role = 'admin' and not p.blocked;
  return sid;
end; $$;
grant execute on function public.send_support(text, text, text, text, jsonb) to anon, authenticated;

-- Удалить обращение (только админ): вместе с уведомлениями о нём. Возвращает список файлов,
-- чтобы сайт удалил их из хранилища.
create or replace function public.delete_support(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare fl jsonb;
begin
  if not public.is_admin() then raise exception 'нет доступа'; end if;
  delete from public.support where id = p_id returning files into fl;
  delete from public.notifications where kind in ('support', 'reply') and ref = p_id;
  return coalesce(fl, '[]'::jsonb);
end; $$;
grant execute on function public.delete_support(bigint) to authenticated;

notify pgrst, 'reload schema';
