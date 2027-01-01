-- Тестировщик: метка в «Управлении» и ранний доступ к новым функциям (js/early.js). Меняет только админ — profiles_guard.
alter table public.profiles add column if not exists tester boolean not null default false;

create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.is_admin() then
    new.id := old.id;
    new.role := old.role;
    new.blocked := old.blocked;
    new.paused := old.paused;
    new.tester := old.tester;
    new.login := old.login;
    new.email := left(new.email, 254);
    new.display_name := left(new.display_name, 60);
    new.brand_name := left(new.brand_name, 40);
    new.first_name := left(new.first_name, 60);
    new.country := left(new.country, 60);
    new.city := left(new.city, 60);
    if new.gender is distinct from old.gender and new.gender not in ('m', 'f') then new.gender := old.gender; end if;
    if new.brand_neon is distinct from old.brand_neon and new.brand_neon !~* '^#[0-9a-f]{6}$' then new.brand_neon := old.brand_neon; end if;
    if new.brand_opts is distinct from old.brand_opts and length(new.brand_opts::text) > 500 then new.brand_opts := old.brand_opts; end if;
    if new.brand_logo is distinct from old.brand_logo and new.brand_logo is not null
       and (length(new.brand_logo) > 300000 or new.brand_logo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$') then
      raise exception 'логотип должен быть картинкой PNG, JPEG или WEBP до 300 КБ';
    end if;
  end if;
  return new;
end; $function$;
