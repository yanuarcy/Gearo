-- GEARO: staff accounts with a username (made by the owner, no email needed),
-- sign-up closed once an owner exists, and app icons for the installable app.

-- 1. Username on profiles
alter table public.profiles add column if not exists username text;
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9][a-z0-9._]{2,23}$');
create unique index if not exists profiles_username_key on public.profiles (username);

-- The username is tied to the login address, so it only changes through a function.
create or replace function public.profiles_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.username is distinct from old.username and coalesce(current_setting('gearo.via_fn', true), '') <> '1' then
    raise exception 'Username hanya bisa diatur lewat menu Pengguna';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
for each row execute function public.profiles_guard();
revoke execute on function public.profiles_guard() from public, anon, authenticated;

-- 2. Only the very first account signs itself up (the owner, with email verification).
--    After that, accounts are made by the owner.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  owner_exists boolean;
begin
  perform pg_advisory_xact_lock(424242);
  select exists (select 1 from public.profiles where role = 'pemilik') into owner_exists;
  if owner_exists and coalesce(current_setting('gearo.new_staff', true), '') <> '1' then
    raise exception 'Pendaftaran sendiri sudah ditutup. Akun pegawai dibuat oleh pemilik di menu Pengguna.';
  end if;
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    case when owner_exists then 'pending'::public.staff_role else 'pemilik'::public.staff_role end
  );
  return new;
end $$;
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- 3. Owner adds an account: username + temporary password. The login address is
--    <username>@pegawai.gearo.invalid, a reserved domain that never receives mail.
create or replace function public.admin_create_account(
  p_username text, p_name text, p_password text, p_role public.staff_role,
  p_mechanic uuid default null, p_must_change boolean default true
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user text := lower(trim(coalesce(p_username, '')));
  v_name text := trim(coalesce(p_name, ''));
  v_email text;
  v_id uuid := gen_random_uuid();
  v_now timestamptz := now();
begin
  if not public.is_owner() then raise exception 'Hanya pemilik yang boleh menambah akun'; end if;
  if v_name = '' then raise exception 'Isi nama pemilik akun'; end if;
  if v_user !~ '^[a-z0-9][a-z0-9._]{2,23}$' then
    raise exception 'Username 3 sampai 24 karakter, huruf kecil, angka, titik, atau garis bawah';
  end if;
  if p_role is null or p_role = 'pending' then raise exception 'Pilih peran akun'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password minimal 8 karakter'; end if;
  v_email := v_user || '@pegawai.gearo.invalid';
  if exists (select 1 from public.profiles where username = v_user)
     or exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Username % sudah dipakai', v_user;
  end if;
  if p_mechanic is not null and not exists (select 1 from public.mechanics where id = p_mechanic and profile_id is null) then
    raise exception 'Data pegawai itu sudah punya akun';
  end if;

  perform set_config('gearo.new_staff', '1', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf', 10)), v_now,
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'full_name', v_name, 'username', v_user,
                       'email_verified', true, 'phone_verified', false),
    v_now, v_now, '', '', '', ''
  );
  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
  values (
    v_id::text, v_id,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'full_name', v_name,
                       'email_verified', true, 'phone_verified', false),
    'email', v_now, v_now
  );
  perform set_config('gearo.new_staff', '', true);

  perform set_config('gearo.via_fn', '1', true);
  update public.profiles
     set role = p_role, username = v_user, full_name = v_name, must_change_password = coalesce(p_must_change, true)
   where id = v_id;
  perform set_config('gearo.via_fn', '', true);

  if p_mechanic is not null then
    update public.mechanics set profile_id = v_id where id = p_mechanic;
  end if;
  perform public.log_activity('Tambah akun ' || v_name || ' (' || v_user || ')', v_id);
  return v_id;
end $$;
revoke execute on function public.admin_create_account(text, text, text, public.staff_role, uuid, boolean) from public, anon;
grant execute on function public.admin_create_account(text, text, text, public.staff_role, uuid, boolean) to authenticated;

-- 4. App icons made from the uploaded logo, used by the installable app
alter table public.settings
  add column if not exists app_icon_192 text,
  add column if not exists app_icon_512 text;

drop function if exists public.public_shop();
create function public.public_shop()
returns table (shop_name text, logo_url text, tagline text, app_icon_192 text, app_icon_512 text)
language sql stable security definer set search_path = public as $$
  select shop_name, logo_url, tagline, app_icon_192, app_icon_512 from public.settings where id = 1
$$;
revoke execute on function public.public_shop() from public;
grant execute on function public.public_shop() to anon, authenticated;
