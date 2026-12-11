-- GEARO revisi 2b: barang lengkap, lokasi rak, kategori, PPN, logo, pegawai, slip gaji, reset password, rincian laci

-- 1. Pengaturan bengkel
alter table public.settings
  add column if not exists logo_url text,
  add column if not exists tagline text not null default '',
  add column if not exists email text not null default '',
  add column if not exists open_hours text not null default '',
  add column if not exists instagram text not null default '',
  add column if not exists npwp text not null default '',
  add column if not exists tax_enabled boolean not null default false,
  add column if not exists tax_rate numeric(5,2) not null default 11,
  add column if not exists tax_inclusive boolean not null default false,
  add column if not exists receipt_width text not null default '80',
  add column if not exists receipt_show_logo boolean not null default true;
alter table public.settings drop constraint if exists settings_tax_rate_chk;
alter table public.settings add constraint settings_tax_rate_chk check (tax_rate >= 0 and tax_rate <= 100);
alter table public.settings drop constraint if exists settings_receipt_width_chk;
alter table public.settings add constraint settings_receipt_width_chk check (receipt_width in ('58', '80'));

drop function if exists public.public_shop();
create function public.public_shop()
returns table (shop_name text, logo_url text, tagline text)
language sql stable security definer set search_path = public as $$
  select shop_name, logo_url, tagline from public.settings where id = 1
$$;
revoke execute on function public.public_shop() from public;
grant execute on function public.public_shop() to anon, authenticated;

-- 2. Lokasi simpan dan kategori barang
create table if not exists public.storage_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists storage_locations_name_key on public.storage_locations (lower(name));
alter table public.storage_locations enable row level security;
drop policy if exists storage_locations_read on public.storage_locations;
create policy storage_locations_read on public.storage_locations for select to authenticated using (public.is_staff());
drop policy if exists storage_locations_write on public.storage_locations;
create policy storage_locations_write on public.storage_locations for all to authenticated using (public.is_desk()) with check (public.is_desk());

create table if not exists public.part_categories (
  name text primary key,
  created_at timestamptz not null default now()
);
create unique index if not exists part_categories_lower_key on public.part_categories (lower(name));
alter table public.part_categories enable row level security;
drop policy if exists part_categories_read on public.part_categories;
create policy part_categories_read on public.part_categories for select to authenticated using (public.is_staff());
drop policy if exists part_categories_write on public.part_categories;
create policy part_categories_write on public.part_categories for all to authenticated using (public.is_desk()) with check (public.is_desk());

insert into public.part_categories (name)
select c from unnest(array['Oli', 'Rem', 'CVT', 'Kelistrikan', 'Ban', 'Mesin', 'Lainnya']) c
on conflict do nothing;
insert into public.part_categories (name)
select distinct on (lower(btrim(category))) btrim(category) from public.parts
where btrim(category) <> '' and not exists (select 1 from public.part_categories k where lower(k.name) = lower(btrim(parts.category)));

alter table public.parts
  add column if not exists image_url text,
  add column if not exists sku text not null default '',
  add column if not exists brand text not null default '',
  add column if not exists unit text not null default 'pcs',
  add column if not exists fits text not null default '',
  add column if not exists location_id uuid references public.storage_locations (id) on delete set null,
  add column if not exists notes text not null default '';

create or replace function public.parts_category_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare existing text;
begin
  new.category := coalesce(nullif(btrim(new.category), ''), 'Lainnya');
  new.sku := btrim(coalesce(new.sku, ''));
  new.unit := coalesce(nullif(btrim(new.unit), ''), 'pcs');
  select name into existing from public.part_categories where lower(name) = lower(new.category);
  if existing is null then
    insert into public.part_categories (name) values (new.category);
  else
    new.category := existing;
  end if;
  return new;
end $$;
drop trigger if exists parts_category_sync on public.parts;
create trigger parts_category_sync before insert or update of category, sku, unit on public.parts
  for each row execute function public.parts_category_sync();

-- desk staff may upload part photos into gearo-public/parts/
drop policy if exists "gearo desk upload parts" on storage.objects;
create policy "gearo desk upload parts" on storage.objects for insert to authenticated
  with check (bucket_id = 'gearo-public' and (storage.foldername(name))[1] = 'parts' and public.is_desk());

-- 3. PPN per nota
alter table public.work_orders
  add column if not exists tax_rate numeric(5,2) not null default 0,
  add column if not exists tax_inclusive boolean not null default false;

create or replace function public.wo_sub(p_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when public.is_staff() then
    greatest(coalesce((select sum(qty * unit_price) from public.work_order_items where work_order_id = p_id), 0)
      - coalesce((select discount from public.work_orders where id = p_id), 0), 0)::integer
  end
$$;

create or replace function public.wo_tax(p_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when public.is_staff() then (
    select case
      when w.tax_rate <= 0 then 0
      when w.tax_inclusive then round(public.wo_sub(p_id) * w.tax_rate / (100 + w.tax_rate))
      else round(public.wo_sub(p_id) * w.tax_rate / 100)
    end
    from public.work_orders w where w.id = p_id)::integer
  end
$$;

create or replace function public.wo_total(p_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when public.is_staff() then (
    select public.wo_sub(p_id) + case when w.tax_rate > 0 and not w.tax_inclusive then public.wo_tax(p_id) else 0 end
    from public.work_orders w where w.id = p_id)::integer
  end
$$;

create or replace function public.wo_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.settings;
begin
  if coalesce(current_setting('gearo.via_fn', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    select * into s from public.settings where id = 1;
    new.status := 'cek';
    new.approval_method := null; new.approved_at := null; new.approved_by := null;
    new.payment_method := null; new.paid_amount := null; new.paid_at := null;
    new.closed_at := null; new.due_date := null; new.discount := 0;
    new.tax_rate := case when coalesce(s.tax_enabled, false) then coalesce(s.tax_rate, 0) else 0 end;
    new.tax_inclusive := coalesce(s.tax_inclusive, false);
    return new;
  end if;
  if old.status in ('lunas', 'batal', 'piutang') then
    -- the kilometre reading may still be filled in after the nota is closed
    if (to_jsonb(new) - 'km') = (to_jsonb(old) - 'km') then return new; end if;
    raise exception 'Nota sudah ditutup';
  end if;
  if new.status is distinct from old.status then
    if not ((old.status in ('cek', 'menunggu_setuju') and new.status in ('cek', 'menunggu_setuju'))
         or (old.status = 'dikerjakan' and new.status = 'selesai')
         or (old.status = 'selesai' and new.status = 'dikerjakan')) then
      raise exception 'Perubahan status ini harus lewat kasir';
    end if;
  end if;
  if new.paid_at is distinct from old.paid_at or new.paid_amount is distinct from old.paid_amount
     or new.payment_method is distinct from old.payment_method or new.approved_at is distinct from old.approved_at
     or new.approved_by is distinct from old.approved_by or new.approval_method is distinct from old.approval_method
     or new.closed_at is distinct from old.closed_at or new.due_date is distinct from old.due_date then
    raise exception 'Persetujuan dan pembayaran hanya dicatat lewat kasir';
  end if;
  if coalesce(new.discount, 0) <> coalesce(old.discount, 0) and not public.can_do('price') then
    raise exception 'Potongan perlu izin pemilik';
  end if;
  if (new.tax_rate, new.tax_inclusive) is distinct from (old.tax_rate, old.tax_inclusive) then
    if not public.can_do('price') then raise exception 'Ubah PPN perlu izin pemilik'; end if;
    if new.tax_rate < 0 or new.tax_rate > 100 then raise exception 'Tarif PPN tidak valid'; end if;
  end if;
  return new;
end $$;

-- apply a PPN choice inside the payment functions
create or replace function public._apply_tax(p_id uuid, p_tax boolean)
returns void language plpgsql security definer set search_path = public as $$
declare w public.work_orders; s public.settings; r numeric;
begin
  if p_tax is null then return; end if;
  select * into w from public.work_orders where id = p_id;
  select * into s from public.settings where id = 1;
  r := case when p_tax then coalesce(s.tax_rate, 0) else 0 end;
  if r = w.tax_rate and (r = 0 or s.tax_inclusive = w.tax_inclusive) then return; end if;
  if not public.can_do('price') then raise exception 'Ubah PPN perlu izin pemilik'; end if;
  update public.work_orders set tax_rate = r, tax_inclusive = coalesce(s.tax_inclusive, false) where id = p_id;
  perform public.log_activity(case when r > 0 then 'Pakai PPN ' || r::text || '% di ' else 'Tanpa PPN di ' end || w.number, p_id);
end $$;
revoke execute on function public._apply_tax(uuid, boolean) from public, anon, authenticated;

drop function if exists public.pay_work_order(uuid, public.pay_method, integer, integer);
create function public.pay_work_order(p_id uuid, p_method public.pay_method, p_amount integer, p_discount integer, p_tax boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare w public.work_orders; rest integer; disc integer := greatest(coalesce(p_discount, 0), 0);
begin
  perform set_config('gearo.via_fn', '1', true);
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh menerima pembayaran'; end if;
  select * into w from public.work_orders where id = p_id for update;
  if w.id is null then raise exception 'Nota tidak ada'; end if;
  if w.status in ('lunas', 'batal', 'piutang') then raise exception 'Nota sudah lunas, batal, atau tercatat sebagai piutang'; end if;
  if disc > 0 and disc <> coalesce(w.discount, 0) and not public.can_do('price') then raise exception 'Potongan perlu izin pemilik'; end if;
  if w.status in ('cek', 'menunggu_setuju') then perform public.approve_work_order(p_id, 'langsung'); end if;
  update public.work_orders set discount = disc where id = p_id;
  perform public._apply_tax(p_id, p_tax);
  rest := public.wo_total(p_id) - public.wo_paid(p_id);
  if rest > 0 then insert into public.payments (work_order_id, amount, method) values (p_id, rest, p_method); end if;
  update public.work_orders
    set status = 'lunas', payment_method = p_method, paid_amount = p_amount, paid_at = now(),
        closed_at = coalesce(closed_at, now()), finished_at = coalesce(finished_at, now())
    where id = p_id;
end $$;

drop function if exists public.defer_work_order(uuid, date, integer, public.pay_method, integer);
create function public.defer_work_order(p_id uuid, p_due date, p_down integer, p_method public.pay_method, p_discount integer, p_tax boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare w public.work_orders; total integer; down integer := greatest(coalesce(p_down, 0), 0); disc integer := greatest(coalesce(p_discount, 0), 0);
begin
  perform set_config('gearo.via_fn', '1', true);
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh mencatat piutang'; end if;
  select * into w from public.work_orders where id = p_id for update;
  if w.id is null then raise exception 'Nota tidak ada'; end if;
  if w.status not in ('dikerjakan', 'selesai') then raise exception 'Hanya nota yang sudah disetujui yang bisa dibayar nanti'; end if;
  if w.customer_id is null then raise exception 'Nota bayar nanti perlu nama pelanggan'; end if;
  if p_due is null or p_due < public.local_date(now()) then raise exception 'Isi tanggal janji bayar'; end if;
  if disc > 0 and disc <> coalesce(w.discount, 0) and not public.can_do('price') then raise exception 'Potongan perlu izin pemilik'; end if;
  update public.work_orders set discount = disc where id = p_id;
  perform public._apply_tax(p_id, p_tax);
  total := public.wo_total(p_id);
  if down >= total then raise exception 'Uang muka sudah menutup total. Pakai tombol lunas'; end if;
  if down > 0 then insert into public.payments (work_order_id, amount, method) values (p_id, down, coalesce(p_method, 'tunai')); end if;
  update public.work_orders
    set status = 'piutang', due_date = p_due, closed_at = now(), finished_at = coalesce(finished_at, now())
    where id = p_id;
end $$;

-- KM filled later keeps the motor's last reading current
create or replace function public.wo_km_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.km is not null and new.vehicle_id is not null and (tg_op = 'INSERT' or new.km is distinct from old.km) then
    update public.vehicles set last_km = new.km where id = new.vehicle_id and (last_km is null or last_km < new.km);
  end if;
  return null;
end $$;
drop trigger if exists wo_km_sync on public.work_orders;
create trigger wo_km_sync after insert or update of km on public.work_orders for each row execute function public.wo_km_sync();

-- 4. Pegawai dan gaji
alter table public.mechanics
  add column if not exists position text not null default 'Mekanik',
  add column if not exists phone text not null default '',
  add column if not exists allowance integer not null default 0,
  add column if not exists takes_jobs boolean not null default true,
  add column if not exists joined_on date;
drop policy if exists mechanics_write on public.mechanics;
create policy mechanics_write on public.mechanics for all to authenticated using (public.is_owner()) with check (public.is_owner());

alter table public.payroll_lines
  add column if not exists allowance integer not null default 0,
  add column if not exists bonus integer not null default 0,
  add column if not exists bonus_note text,
  add column if not exists deduction integer not null default 0,
  add column if not exists deduction_note text,
  add column if not exists name text,
  add column if not exists position text;
alter table public.payrolls add column if not exists deductions integer not null default 0;

update public.expenses set category = 'Gaji pegawai' where category = 'Gaji mekanik';

drop function if exists public.pay_payroll(date, date);
create function public.pay_payroll(p_start date, p_end date, p_adj jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  pid uuid; m record; adj jsonb; n_jobs integer; jasa integer; adv integer; comm integer;
  bonus integer; ded integer; gm integer; g integer := 0; a integer := 0; d integer := 0;
begin
  if not public.is_owner() then raise exception 'Hanya pemilik yang boleh membayar gaji'; end if;
  if p_start is null or p_end is null or p_end < p_start then raise exception 'Periode gaji tidak valid'; end if;
  if exists (select 1 from public.payrolls where daterange(period_start, period_end, '[]') && daterange(p_start, p_end, '[]')) then
    raise exception 'Gaji periode ini sudah dibayar';
  end if;
  insert into public.payrolls (period_start, period_end) values (p_start, p_end) returning id into pid;
  for m in select * from public.mechanics where active order by name loop
    adj := null;
    select x.value into adj from jsonb_array_elements(coalesce(p_adj, '[]'::jsonb)) as x where x.value ->> 'mechanic_id' = m.id::text limit 1;
    select count(distinct w.id), coalesce(sum(i.qty * i.unit_price) filter (where i.kind = 'jasa'), 0)
      into n_jobs, jasa
      from public.work_orders w left join public.work_order_items i on i.work_order_id = w.id
      where w.mechanic_id = m.id and w.status = 'lunas' and public.local_date(w.paid_at) between p_start and p_end;
    select coalesce(sum(amount), 0) into adv from public.mechanic_advances
      where mechanic_id = m.id and payroll_id is null and given_on <= p_end;
    comm := case when m.takes_jobs then round(jasa * coalesce(m.commission_pct, 0) / 100.0) else 0 end;
    bonus := greatest(coalesce((adj ->> 'bonus')::integer, 0), 0);
    ded := greatest(coalesce((adj ->> 'deduction')::integer, 0), 0);
    gm := m.base_pay + m.allowance + comm + bonus;
    if gm = 0 and adv = 0 then continue; end if;
    if gm - adv - ded < 0 then raise exception 'Kasbon dan potongan % melebihi gaji periode ini', m.name; end if;
    insert into public.payroll_lines (payroll_id, mechanic_id, jobs, jasa_total, commission_pct, commission, base_pay, advances, paid,
                                      allowance, bonus, bonus_note, deduction, deduction_note, name, position)
    values (pid, m.id, n_jobs, jasa, coalesce(m.commission_pct, 0), comm, m.base_pay, adv, gm - adv - ded,
            m.allowance, bonus, nullif(btrim(adj ->> 'bonus_note'), ''), ded, nullif(btrim(adj ->> 'deduction_note'), ''), m.name, m.position);
    update public.mechanic_advances set payroll_id = pid where mechanic_id = m.id and payroll_id is null and given_on <= p_end;
    g := g + gm; a := a + adv; d := d + ded;
  end loop;
  if g = 0 then raise exception 'Belum ada gaji atau komisi di periode ini'; end if;
  update public.payrolls set gross = g, advances = a, deductions = d, paid = g - a - d where id = pid;
  insert into public.expenses (spent_on, category, note, amount, from_drawer, payroll_id, created_by)
    values (p_end, 'Gaji pegawai', 'Gaji ' || to_char(p_start, 'DD/MM') || ' sampai ' || to_char(p_end, 'DD/MM/YYYY'), g - d, false, pid, auth.uid());
  perform public.log_activity('Bayar gaji pegawai ' || public.fmt_rp(g - a - d) || ', periode ' || to_char(p_start, 'DD/MM') || ' sampai ' || to_char(p_end, 'DD/MM'), pid);
  return pid;
end $$;

-- 5. Belanja dari laci dan rincian laci
alter table public.purchases add column if not exists from_drawer boolean not null default false;

drop function if exists public.create_purchase(uuid, text, date, text, date, jsonb);
create function public.create_purchase(p_supplier uuid, p_ref text, p_date date, p_payment text, p_due date, p_items jsonb, p_from_drawer boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  pid uuid; it jsonb; q int; price int; part_row public.parts%rowtype; tot int := 0;
begin
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh mencatat belanja'; end if;
  if p_payment not in ('tunai', 'transfer', 'tempo') then raise exception 'Cara bayar tidak dikenal'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Belanja masih kosong'; end if;
  insert into public.purchases (supplier_id, ref_no, purchased_at, payment, due_date, paid, from_drawer)
  values (p_supplier, coalesce(p_ref, ''), coalesce(p_date, public.local_date(now())), p_payment,
          case when p_payment = 'tempo' then p_due else null end, p_payment <> 'tempo', p_payment = 'tunai' and coalesce(p_from_drawer, false))
  returning id into pid;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it ->> 'qty')::int;
    price := (it ->> 'unit_price')::int;
    if q is null or q <= 0 or price is null or price < 0 then raise exception 'Jumlah atau harga belanja tidak valid'; end if;
    select * into part_row from public.parts where id = (it ->> 'part_id')::uuid for update;
    if not found then raise exception 'Barang tidak ditemukan'; end if;
    insert into public.purchase_items (purchase_id, part_id, name, qty, unit_price) values (pid, part_row.id, part_row.name, q, price);
    update public.parts set
      buy_price = case when part_row.stock > 0 then round((part_row.stock * part_row.buy_price + q * price)::numeric / (part_row.stock + q))::int else price end,
      stock = part_row.stock + q,
      supplier_id = coalesce(p_supplier, part_row.supplier_id)
      where id = part_row.id;
    insert into public.stock_moves (part_id, delta, reason, ref_id) values (part_row.id, q, 'belanja', pid);
    tot := tot + q * price;
  end loop;
  update public.purchases set total = tot where id = pid;
  return pid;
end $$;

create or replace function public.drawer_status(p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare opening integer; opening_src text := 'tutup'; cin integer; cin_n integer; cout integer; ins jsonb; outs jsonb;
begin
  if not public.is_desk() then raise exception 'Akses ditolak'; end if;
  select keep_float into opening from public.cash_closings where closed_on < p_date order by closed_on desc limit 1;
  if opening is null then
    select opening_float into opening from public.settings order by id limit 1;
    opening_src := 'pengaturan';
  end if;
  select coalesce(sum(p.amount), 0), count(distinct p.work_order_id),
         coalesce(jsonb_agg(jsonb_build_object('at', p.paid_at, 'amount', p.amount, 'number', w.number,
           'who', coalesce(c.name, v.plate, 'Pembeli umum'), 'plate', v.plate, 'piutang', w.status = 'piutang' or p.paid_at > w.closed_at + interval '1 minute',
           'id', w.id) order by p.paid_at), '[]'::jsonb)
    into cin, cin_n, ins
    from public.payments p join public.work_orders w on w.id = p.work_order_id
    left join public.customers c on c.id = w.customer_id left join public.vehicles v on v.id = w.vehicle_id
    where p.method = 'tunai' and public.local_date(p.paid_at) = p_date;
  select coalesce(sum(amount), 0), coalesce(jsonb_agg(x order by x ->> 'at'), '[]'::jsonb) into cout, outs from (
    select e.amount, jsonb_build_object('kind', 'Biaya', 'label', e.category || coalesce(', ' || nullif(e.note, ''), ''), 'amount', e.amount, 'at', e.created_at) x
      from public.expenses e where e.from_drawer and e.spent_on = p_date
    union all
    select a.amount, jsonb_build_object('kind', 'Kasbon', 'label', coalesce(m.name, 'Pegawai') || coalesce(', ' || nullif(a.note, ''), ''), 'amount', a.amount, 'at', a.created_at)
      from public.mechanic_advances a left join public.mechanics m on m.id = a.mechanic_id where a.from_drawer and a.given_on = p_date
    union all
    select b.total, jsonb_build_object('kind', 'Belanja', 'label', coalesce(s.name, 'Tanpa supplier') || coalesce(', nota ' || nullif(b.ref_no, ''), ''), 'amount', b.total, 'at', b.created_at)
      from public.purchases b left join public.suppliers s on s.id = b.supplier_id where b.from_drawer and b.purchased_at = p_date
  ) t(amount, x);
  return jsonb_build_object('opening', coalesce(opening, 0), 'opening_src', opening_src, 'cash_in', cin, 'cash_in_count', cin_n,
    'cash_out', cout, 'expected', coalesce(opening, 0) + cin - cout, 'in_items', ins, 'out_items', outs);
end $$;

-- 6. Password sementara dari pemilik
alter table public.profiles add column if not exists must_change_password boolean not null default false;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare who text;
begin
  if not public.is_owner() then raise exception 'Hanya pemilik yang boleh mengatur password pengguna'; end if;
  if p_user = auth.uid() then raise exception 'Untuk akunmu sendiri, pakai Ganti password'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password sementara minimal 8 karakter'; end if;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = p_user;
  if who is null then raise exception 'Akun tidak ditemukan'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_user;
  update public.profiles set must_change_password = true where id = p_user;
  perform public.log_activity('Atur password sementara untuk ' || who, p_user);
end $$;
revoke execute on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;

create or replace function public.password_changed()
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set must_change_password = false where id = auth.uid() and must_change_password;
  if found then perform public.log_activity('Ganti password sendiri'); end if;
end $$;
revoke execute on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;

-- 7. Grants for the new and rebuilt functions
revoke execute on function public.wo_sub(uuid) from public, anon;
grant execute on function public.wo_sub(uuid) to authenticated;
revoke execute on function public.wo_tax(uuid) from public, anon;
grant execute on function public.wo_tax(uuid) to authenticated;
revoke execute on function public.pay_work_order(uuid, public.pay_method, integer, integer, boolean) from public, anon;
grant execute on function public.pay_work_order(uuid, public.pay_method, integer, integer, boolean) to authenticated;
revoke execute on function public.defer_work_order(uuid, date, integer, public.pay_method, integer, boolean) from public, anon;
grant execute on function public.defer_work_order(uuid, date, integer, public.pay_method, integer, boolean) to authenticated;
revoke execute on function public.pay_payroll(date, date, jsonb) from public, anon;
grant execute on function public.pay_payroll(date, date, jsonb) to authenticated;
revoke execute on function public.create_purchase(uuid, text, date, text, date, jsonb, boolean) from public, anon;
grant execute on function public.create_purchase(uuid, text, date, text, date, jsonb, boolean) to authenticated;
revoke execute on function public.parts_category_sync() from public, anon, authenticated;
revoke execute on function public.wo_km_sync() from public, anon, authenticated;

