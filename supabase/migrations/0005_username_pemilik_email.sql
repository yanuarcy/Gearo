-- GEARO: username for the owner, username changes, and changing the owner's email.

-- 1. profiles.email follows the login address, whichever way it changes
create or replace function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id returning coalesce(nullif(full_name, ''), email) into v_name;
    if lower(coalesce(old.email, '')) not like '%@pegawai.gearo.invalid' and v_name is not null then
      insert into public.activity_log (actor, actor_name, action, ref_id) values (new.id, v_name, 'Email akun diganti', new.id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
for each row execute function public.sync_profile_email();
revoke execute on function public.sync_profile_email() from public, anon, authenticated;
grant execute on function public.sync_profile_email() to supabase_auth_admin;

-- 2. Owner sets or changes the username of any account, including their own.
--    Staff accounts sign in with <username>@pegawai.gearo.invalid, so their login address moves with it.
create or replace function public.set_username(p_user uuid, p_username text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user text := nullif(lower(trim(coalesce(p_username, ''))), '');
  v_old text;
  v_name text;
  v_email text;
  v_staff boolean;
  v_new_email text;
begin
  if not public.is_owner() then raise exception 'Hanya pemilik yang boleh mengatur username'; end if;
  select username, coalesce(nullif(full_name, ''), email) into v_old, v_name from public.profiles where id = p_user;
  if v_name is null then raise exception 'Akun tidak ditemukan'; end if;
  select email into v_email from auth.users where id = p_user;
  v_staff := lower(coalesce(v_email, '')) like '%@pegawai.gearo.invalid';
  if v_user is null then
    if v_staff then raise exception 'Akun pegawai wajib punya username untuk masuk'; end if;
  elsif v_user !~ '^[a-z0-9][a-z0-9._]{2,23}$' then
    raise exception 'Username 3 sampai 24 karakter, huruf kecil, angka, titik, atau garis bawah';
  end if;
  if v_user is not distinct from v_old then return; end if;
  if v_user is not null and (
       exists (select 1 from public.profiles where username = v_user and id <> p_user)
       or exists (select 1 from auth.users where lower(email) = v_user || '@pegawai.gearo.invalid' and id <> p_user)) then
    raise exception 'Username % sudah dipakai', v_user;
  end if;

  if v_staff then
    v_new_email := v_user || '@pegawai.gearo.invalid';
    update auth.users
       set email = v_new_email,
           raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('email', v_new_email, 'username', v_user),
           updated_at = now()
     where id = p_user;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_new_email), updated_at = now()
     where user_id = p_user and provider = 'email';
  end if;

  perform set_config('gearo.via_fn', '1', true);
  update public.profiles set username = v_user where id = p_user;
  perform set_config('gearo.via_fn', '', true);
  perform public.log_activity(
    case when v_user is null then 'Hapus username ' || v_name else 'Atur username ' || v_name || ' jadi ' || v_user end, p_user);
end $$;
revoke execute on function public.set_username(uuid, text) from public, anon;
grant execute on function public.set_username(uuid, text) to authenticated;

-- 3. The owner can sign in with a username too. Only the owner's own address is looked up;
--    staff addresses are derived from the username in the browser.
create or replace function public.login_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select u.email
    from public.profiles p join auth.users u on u.id = p.id
   where p.username = lower(trim(coalesce(p_username, '')))
     and p.role = 'pemilik'
     and lower(u.email) not like '%@pegawai.gearo.invalid'
   limit 1
$$;
revoke execute on function public.login_email(text) from public;
grant execute on function public.login_email(text) to anon, authenticated;

-- 4. Direct email change for the owner, after the current password is checked.
--    Used when the confirmation email cannot be sent (no SMTP set up yet).
create or replace function public.change_my_email(p_password text, p_email text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_hash text;
  v_old text;
begin
  if v_id is null or not public.is_owner() then raise exception 'Hanya pemilik yang bisa mengganti email di sini'; end if;
  select encrypted_password, email into v_hash, v_old from auth.users where id = v_id;
  if v_hash is null or v_hash <> extensions.crypt(coalesce(p_password, ''), v_hash) then raise exception 'Password salah'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'Format email belum benar'; end if;
  if v_email like '%@pegawai.gearo.invalid' then raise exception 'Pakai alamat email sungguhan'; end if;
  if v_email = lower(coalesce(v_old, '')) then raise exception 'Itu email yang sedang dipakai'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email and id <> v_id) then raise exception 'Email itu sudah dipakai akun lain'; end if;
  update auth.users
     set email = v_email,
         email_confirmed_at = now(),
         email_change = '',
         email_change_token_new = '',
         email_change_token_current = '',
         email_change_confirm_status = 0,
         email_change_sent_at = null,
         raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('email', v_email, 'email_verified', true),
         updated_at = now()
   where id = v_id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_email, 'email_verified', true), updated_at = now()
   where user_id = v_id and provider = 'email';
end $$;
revoke execute on function public.change_my_email(text, text) from public, anon;
grant execute on function public.change_my_email(text, text) to authenticated;
