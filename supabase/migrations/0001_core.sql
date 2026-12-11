-- GEARO core schema: staff, customers, vehicles, price list, stock, work orders, purchases
create extension if not exists pgcrypto;

create type public.staff_role as enum ('pemilik', 'kasir', 'mekanik', 'pending');
create type public.wo_status as enum ('cek', 'menunggu_setuju', 'dikerjakan', 'selesai', 'lunas', 'batal');
create type public.pay_method as enum ('tunai', 'transfer', 'qris');
create type public.item_kind as enum ('jasa', 'part');

-- staff profiles ---------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role public.staff_role not null default 'pending',
  created_at timestamptz not null default now()
);

create or replace function public.my_role() returns public.staff_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('pemilik', 'kasir', 'mekanik') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_desk() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('pemilik', 'kasir') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'pemilik' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.has_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where role = 'pemilik')
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  owner_exists boolean;
begin
  perform pg_advisory_xact_lock(424242);
  select exists (select 1 from public.profiles where role = 'pemilik') into owner_exists;
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    case when owner_exists then 'pending'::public.staff_role else 'pemilik'::public.staff_role end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- shop settings (single row) --------------------------------------------
create table public.settings (
  id int primary key default 1 check (id = 1),
  shop_name text not null default 'GEARO',
  address text not null default '',
  phone text not null default '',
  bank_name text not null default '',
  bank_account text not null default '',
  bank_holder text not null default '',
  receipt_note text not null default 'Garansi jasa 7 hari dengan membawa nota ini.',
  oil_interval_km int not null default 2000,
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

-- master data -------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  created_at timestamptz not null default now()
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete set null,
  plate text not null unique,
  model text not null default '',
  last_km int,
  created_at timestamptz not null default now()
);

create table public.mechanics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  profile_id uuid references public.profiles (id) on delete set null,
  commission_pct numeric(5, 2) not null default 10,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price int not null default 0 check (price >= 0),
  minutes int not null default 30,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.parts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'Lainnya',
  stock int not null default 0,
  min_stock int not null default 0,
  buy_price int not null default 0 check (buy_price >= 0),
  sell_price int not null default 0 check (sell_price >= 0),
  supplier_id uuid references public.suppliers (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.stock_moves (
  id bigint generated always as identity primary key,
  part_id uuid not null references public.parts (id) on delete cascade,
  delta int not null,
  reason text not null,
  ref_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- numbering ---------------------------------------------------------------
create table public.counters (
  key text primary key,
  value int not null
);

create or replace function public.next_number(prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare
  k text := prefix || '-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMM');
  v int;
begin
  insert into public.counters (key, value) values (k, 1)
  on conflict (key) do update set value = public.counters.value + 1
  returning value into v;
  return k || '-' || lpad(v::text, 4, '0');
end $$;

-- work orders -----------------------------------------------------------
create table public.work_orders (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  kind text not null default 'servis' check (kind in ('servis', 'jual')),
  vehicle_id uuid references public.vehicles (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  mechanic_id uuid references public.mechanics (id) on delete set null,
  km int,
  complaint text not null default '',
  check_notes text not null default '',
  tools_needed text not null default '',
  extra_findings text not null default '',
  status public.wo_status not null default 'cek',
  checked_at timestamptz,
  approval_method text check (approval_method in ('langsung', 'wa')),
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  finished_at timestamptz,
  discount int not null default 0 check (discount >= 0),
  payment_method public.pay_method,
  paid_amount int,
  paid_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index work_orders_status_idx on public.work_orders (status);
create index work_orders_paid_at_idx on public.work_orders (paid_at);
create index work_orders_created_at_idx on public.work_orders (created_at desc);

create or replace function public.work_orders_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.number is null then
    new.number := public.next_number(case when new.kind = 'jual' then 'JUAL' else 'SRV' end);
  end if;
  return new;
end $$;
create trigger work_orders_number before insert on public.work_orders
for each row execute function public.work_orders_number();

create table public.work_order_items (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders (id) on delete cascade,
  kind public.item_kind not null,
  service_id uuid references public.services (id) on delete set null,
  part_id uuid references public.parts (id) on delete set null,
  name text not null,
  qty int not null default 1 check (qty > 0),
  unit_price int not null default 0 check (unit_price >= 0),
  unit_cost int not null default 0,
  done boolean not null default false,
  stock_applied boolean not null default false,
  created_at timestamptz not null default now()
);
create index work_order_items_wo_idx on public.work_order_items (work_order_id);

-- stock follows approved parts --------------------------------------------
create or replace function public.wo_is_approved(wo uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status in ('dikerjakan', 'selesai', 'lunas') from public.work_orders where id = wo), false)
$$;

create or replace function public.items_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  via boolean := coalesce(current_setting('gearo.via_fn', true), '') = '1';
  st public.wo_status;
  approved boolean;
begin
  select status into st from public.work_orders where id = new.work_order_id;
  approved := st in ('dikerjakan', 'selesai', 'lunas');
  if not via then
    if st in ('lunas', 'batal') then raise exception 'Nota sudah lunas atau batal, rincian tidak bisa diubah'; end if;
    if tg_op = 'INSERT' and approved and not public.is_desk() then
      raise exception 'Temuan baru dikirim ke kasir dulu untuk disetujui pelanggan';
    end if;
    if tg_op = 'UPDATE' then
      new.stock_applied := old.stock_applied;
      new.unit_cost := old.unit_cost;
      new.part_id := old.part_id;
      new.kind := old.kind;
      new.work_order_id := old.work_order_id;
      if approved and not public.is_desk() then
        new.qty := old.qty; new.unit_price := old.unit_price; new.name := old.name;
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.stock_applied := false;
  end if;
  if new.kind = 'part' and new.part_id is not null then
    if tg_op = 'INSERT' then
      if approved then
        update public.parts set stock = stock - new.qty where id = new.part_id returning buy_price into new.unit_cost;
        insert into public.stock_moves (part_id, delta, reason, ref_id) values (new.part_id, -new.qty, 'servis', new.work_order_id);
        new.stock_applied := true;
      else
        select buy_price into new.unit_cost from public.parts where id = new.part_id;
      end if;
    elsif tg_op = 'UPDATE' and old.stock_applied and new.qty <> old.qty then
      update public.parts set stock = stock - (new.qty - old.qty) where id = new.part_id;
      insert into public.stock_moves (part_id, delta, reason, ref_id) values (new.part_id, -(new.qty - old.qty), 'servis', new.work_order_id);
    end if;
  end if;
  return new;
end $$;
create trigger items_before_write before insert or update on public.work_order_items
for each row execute function public.items_before_write();

create or replace function public.items_after_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.stock_applied and old.part_id is not null then
    update public.parts set stock = stock + old.qty where id = old.part_id;
    insert into public.stock_moves (part_id, delta, reason, ref_id) values (old.part_id, old.qty, 'batal item', old.work_order_id);
  end if;
  return old;
end $$;
create trigger items_after_delete after delete on public.work_order_items
for each row execute function public.items_after_delete();

create or replace function public.items_before_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  st public.wo_status;
begin
  if coalesce(current_setting('gearo.via_fn', true), '') = '1' then return old; end if;
  select status into st from public.work_orders where id = old.work_order_id;
  if st in ('lunas', 'batal') then raise exception 'Nota sudah lunas atau batal, rincian tidak bisa diubah'; end if;
  if st in ('dikerjakan', 'selesai') and not public.is_desk() then raise exception 'Menghapus pekerjaan yang sudah disetujui harus lewat kasir'; end if;
  return old;
end $$;
create trigger items_before_delete before delete on public.work_order_items
for each row execute function public.items_before_delete();

-- work order guard: approval, payment and cancel only through the functions
create or replace function public.wo_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('gearo.via_fn', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'cek';
    new.approval_method := null; new.approved_at := null; new.approved_by := null;
    new.payment_method := null; new.paid_amount := null; new.paid_at := null;
    return new;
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
     or new.approved_by is distinct from old.approved_by or new.approval_method is distinct from old.approval_method then
    raise exception 'Persetujuan dan pembayaran hanya dicatat lewat kasir';
  end if;
  if old.status in ('lunas', 'batal') then raise exception 'Nota sudah lunas atau batal'; end if;
  return new;
end $$;
create trigger wo_guard before insert or update on public.work_orders
for each row execute function public.wo_guard();

-- workflow functions -------------------------------------------------------
create or replace function public.approve_work_order(p_id uuid, p_method text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  perform set_config('gearo.via_fn', '1', true);
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh mencatat persetujuan'; end if;
  if p_method not in ('langsung', 'wa') then raise exception 'Cara persetujuan tidak dikenal'; end if;
  perform 1 from public.work_orders where id = p_id and status in ('cek', 'menunggu_setuju') for update;
  if not found then raise exception 'Nota sudah disetujui atau tidak ada'; end if;
  for r in select * from public.work_order_items where work_order_id = p_id and kind = 'part' and part_id is not null and not stock_applied loop
    update public.parts set stock = stock - r.qty where id = r.part_id;
    update public.work_order_items set stock_applied = true,
      unit_cost = coalesce((select buy_price from public.parts where id = r.part_id), 0)
      where id = r.id;
    insert into public.stock_moves (part_id, delta, reason, ref_id) values (r.part_id, -r.qty, 'servis', p_id);
  end loop;
  update public.work_orders
    set status = 'dikerjakan', approval_method = p_method, approved_at = now(), approved_by = auth.uid()
    where id = p_id;
end $$;

create or replace function public.pay_work_order(p_id uuid, p_method public.pay_method, p_amount int, p_discount int) returns void
language plpgsql security definer set search_path = public as $$
declare
  st public.wo_status;
begin
  perform set_config('gearo.via_fn', '1', true);
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh menerima pembayaran'; end if;
  select status into st from public.work_orders where id = p_id for update;
  if st is null then raise exception 'Nota tidak ada'; end if;
  if st in ('lunas', 'batal') then raise exception 'Nota sudah lunas atau dibatalkan'; end if;
  if st in ('cek', 'menunggu_setuju') then
    perform public.approve_work_order(p_id, 'langsung');
  end if;
  update public.work_orders
    set status = 'lunas', payment_method = p_method, paid_amount = p_amount, discount = greatest(coalesce(p_discount, 0), 0),
        paid_at = now(), finished_at = coalesce(finished_at, now())
    where id = p_id;
end $$;

create or replace function public.cancel_work_order(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  perform set_config('gearo.via_fn', '1', true);
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh membatalkan nota'; end if;
  perform 1 from public.work_orders where id = p_id and status <> 'lunas' for update;
  if not found then raise exception 'Nota lunas tidak bisa dibatalkan'; end if;
  for r in select * from public.work_order_items where work_order_id = p_id and stock_applied loop
    update public.parts set stock = stock + r.qty where id = r.part_id;
    insert into public.stock_moves (part_id, delta, reason, ref_id) values (r.part_id, r.qty, 'nota batal', p_id);
  end loop;
  update public.work_order_items set stock_applied = false where work_order_id = p_id;
  update public.work_orders set status = 'batal' where id = p_id;
end $$;

-- purchases -----------------------------------------------------------------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.suppliers (id) on delete set null,
  ref_no text not null default '',
  purchased_at date not null default ((now() at time zone 'Asia/Jakarta')::date),
  payment text not null default 'tunai' check (payment in ('tunai', 'transfer', 'tempo')),
  due_date date,
  paid boolean not null default true,
  total int not null default 0,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  part_id uuid references public.parts (id) on delete set null,
  name text not null default '',
  qty int not null check (qty > 0),
  unit_price int not null check (unit_price >= 0)
);

create or replace function public.create_purchase(
  p_supplier uuid, p_ref text, p_date date, p_payment text, p_due date, p_items jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
  it jsonb;
  q int;
  price int;
  part_row public.parts%rowtype;
  tot int := 0;
begin
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh mencatat belanja'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Belanja masih kosong'; end if;
  insert into public.purchases (supplier_id, ref_no, purchased_at, payment, due_date, paid)
  values (p_supplier, coalesce(p_ref, ''), coalesce(p_date, (now() at time zone 'Asia/Jakarta')::date), p_payment,
          case when p_payment = 'tempo' then p_due else null end, p_payment <> 'tempo')
  returning id into pid;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it ->> 'qty')::int;
    price := (it ->> 'unit_price')::int;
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

create or replace function public.adjust_stock(p_part uuid, p_new_stock int) returns void
language plpgsql security definer set search_path = public as $$
declare
  cur int;
begin
  if not public.is_desk() then raise exception 'Hanya kasir atau pemilik yang boleh mengubah stok'; end if;
  select stock into cur from public.parts where id = p_part for update;
  if not found then raise exception 'Barang tidak ditemukan'; end if;
  if p_new_stock <> cur then
    update public.parts set stock = p_new_stock where id = p_part;
    insert into public.stock_moves (part_id, delta, reason) values (p_part, p_new_stock - cur, 'hitung ulang');
  end if;
end $$;

-- row level security --------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.mechanics enable row level security;
alter table public.services enable row level security;
alter table public.suppliers enable row level security;
alter table public.parts enable row level security;
alter table public.stock_moves enable row level security;
alter table public.counters enable row level security;
alter table public.work_orders enable row level security;
alter table public.work_order_items enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;

create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy profiles_owner_update on public.profiles for update to authenticated using (public.is_owner()) with check (public.is_owner());

create policy settings_read on public.settings for select to authenticated using (public.is_staff());
create policy settings_owner_update on public.settings for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- operational tables: every active staff member reads and writes; deleting is for the desk
create policy customers_rw on public.customers for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy vehicles_rw on public.vehicles for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy wo_read on public.work_orders for select to authenticated using (public.is_staff());
create policy wo_insert on public.work_orders for insert to authenticated with check (public.is_staff());
create policy wo_update on public.work_orders for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy wo_delete on public.work_orders for delete to authenticated using (public.is_desk());
create policy woi_read on public.work_order_items for select to authenticated using (public.is_staff());
create policy woi_insert on public.work_order_items for insert to authenticated with check (public.is_staff());
create policy woi_update on public.work_order_items for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy woi_delete on public.work_order_items for delete to authenticated using (public.is_staff());

-- price list, stock master and suppliers: staff read, desk writes
create policy mechanics_read on public.mechanics for select to authenticated using (public.is_staff());
create policy mechanics_write on public.mechanics for all to authenticated using (public.is_desk()) with check (public.is_desk());
create policy services_read on public.services for select to authenticated using (public.is_staff());
create policy services_write on public.services for all to authenticated using (public.is_desk()) with check (public.is_desk());
create policy suppliers_read on public.suppliers for select to authenticated using (public.is_staff());
create policy suppliers_write on public.suppliers for all to authenticated using (public.is_desk()) with check (public.is_desk());
create policy parts_read on public.parts for select to authenticated using (public.is_staff());
create policy parts_write on public.parts for all to authenticated using (public.is_desk()) with check (public.is_desk());
create policy stock_moves_read on public.stock_moves for select to authenticated using (public.is_staff());
create policy purchases_read on public.purchases for select to authenticated using (public.is_staff());
create policy purchases_update on public.purchases for update to authenticated using (public.is_desk()) with check (public.is_desk());
create policy purchase_items_read on public.purchase_items for select to authenticated using (public.is_staff());

-- grants ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.counters from authenticated;
revoke insert, update, delete on public.stock_moves from authenticated;
revoke insert, delete on public.purchases from authenticated;
revoke insert, update, delete on public.purchase_items from authenticated;
revoke insert, delete on public.settings from authenticated;
revoke insert, delete on public.profiles from authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
grant execute on function public.work_orders_number(), public.items_before_write(), public.items_after_delete(),
  public.items_before_delete(), public.wo_guard(), public.wo_is_approved(uuid), public.next_number(text) to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.has_owner() to anon, authenticated;
grant execute on function public.my_role(), public.is_staff(), public.is_desk(), public.is_owner() to authenticated;
grant execute on function public.approve_work_order(uuid, text), public.pay_work_order(uuid, public.pay_method, int, int),
  public.cancel_work_order(uuid), public.create_purchase(uuid, text, date, text, date, jsonb), public.adjust_stock(uuid, int)
  to authenticated;

create or replace function public.public_shop() returns table (shop_name text)
language sql stable security definer set search_path = public as $$
  select shop_name from public.settings where id = 1
$$;
grant execute on function public.public_shop() to anon, authenticated;
