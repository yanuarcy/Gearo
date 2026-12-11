export type Role = "pemilik" | "kasir" | "mekanik" | "pending";
export type WoStatus = "cek" | "menunggu_setuju" | "dikerjakan" | "selesai" | "piutang" | "lunas" | "batal";
export type PermKey = "price" | "cancel" | "finance" | "spend" | "close";
export type Permissions = { kasir?: Partial<Record<PermKey, boolean>>; mekanik?: Partial<Record<PermKey, boolean>> };
export type PayMethod = "tunai" | "transfer" | "qris";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  created_at: string;
  must_change_password?: boolean;
  username?: string | null;
}
export interface Settings {
  shop_name: string;
  address: string;
  phone: string;
  bank_name: string;
  bank_account: string;
  bank_holder: string;
  receipt_note: string;
  oil_interval_km: number;
  oil_interval_months: number;
  opening_float: number;
  owner_wa: string | null;
  qris_url: string | null;
  pay_cycle: "sabtu" | "jumat" | "akhir_bulan";
  permissions: Permissions;
  logo_url: string | null;
  tagline: string;
  email: string;
  open_hours: string;
  instagram: string;
  npwp: string;
  tax_enabled: boolean;
  tax_rate: number;
  tax_inclusive: boolean;
  receipt_width: "58" | "80";
  receipt_show_logo: boolean;
  app_icon_192: string | null;
  app_icon_512: string | null;
}
export interface Customer {
  id: string;
  name: string;
  phone: string;
  created_at: string;
}
export interface Vehicle {
  id: string;
  customer_id: string | null;
  plate: string;
  model: string;
  last_km: number | null;
}
export interface Mechanic {
  id: string;
  name: string;
  profile_id: string | null;
  commission_pct: number;
  base_pay: number;
  active: boolean;
  position: string;
  phone: string;
  allowance: number;
  takes_jobs: boolean;
  joined_on: string | null;
}
export interface Service {
  id: string;
  name: string;
  price: number;
  minutes: number;
  active: boolean;
}
export interface Supplier {
  id: string;
  name: string;
  phone: string;
  notes: string;
}
export interface Part {
  id: string;
  name: string;
  category: string;
  stock: number;
  min_stock: number;
  buy_price: number;
  sell_price: number;
  supplier_id: string | null;
  active: boolean;
  image_url: string | null;
  sku: string;
  brand: string;
  unit: string;
  fits: string;
  location_id: string | null;
  notes: string;
  created_at?: string;
}
export interface StorageLocation {
  id: string;
  name: string;
  note: string;
}
export interface WoItem {
  id: string;
  work_order_id: string;
  kind: "jasa" | "part";
  service_id: string | null;
  part_id: string | null;
  name: string;
  qty: number;
  unit_price: number;
  unit_cost: number;
  done: boolean;
  stock_applied: boolean;
}
export interface WorkOrder {
  id: string;
  number: string;
  kind: "servis" | "jual";
  vehicle_id: string | null;
  customer_id: string | null;
  mechanic_id: string | null;
  km: number | null;
  complaint: string;
  check_notes: string;
  tools_needed: string;
  extra_findings: string;
  status: WoStatus;
  checked_at: string | null;
  approval_method: "langsung" | "wa" | null;
  approved_at: string | null;
  finished_at: string | null;
  discount: number;
  tax_rate: number;
  tax_inclusive: boolean;
  payment_method: PayMethod | null;
  paid_amount: number | null;
  paid_at: string | null;
  closed_at: string | null;
  due_date: string | null;
  new_findings: string | null;
  findings_pending: boolean;
  work_note: string | null;
  created_at: string;
  payments?: Payment[];
  vehicles?: Pick<Vehicle, "plate" | "model"> | null;
  customers?: Pick<Customer, "name" | "phone"> | null;
  mechanics?: Pick<Mechanic, "name"> | null;
  work_order_items?: WoItem[];
}

export interface Payment {
  id: string;
  work_order_id: string;
  amount: number;
  method: PayMethod;
  paid_at: string;
}
export interface Expense {
  id: string;
  spent_on: string;
  category: string;
  note: string | null;
  amount: number;
  from_drawer: boolean;
  payroll_id: string | null;
  created_at: string;
}
export interface CapitalMove {
  id: string;
  moved_on: string;
  kind: "tambah" | "ambil";
  amount: number;
  note: string | null;
}
export interface Advance {
  id: string;
  mechanic_id: string;
  given_on: string;
  amount: number;
  note: string | null;
  from_drawer: boolean;
  payroll_id: string | null;
}
export interface Payroll {
  id: string;
  period_start: string;
  period_end: string;
  paid_at: string;
  gross: number;
  advances: number;
  deductions: number;
  paid: number;
}
export interface PayrollLine {
  payroll_id: string;
  mechanic_id: string;
  jobs: number;
  jasa_total: number;
  commission_pct: number;
  commission: number;
  base_pay: number;
  allowance: number;
  bonus: number;
  bonus_note: string | null;
  deduction: number;
  deduction_note: string | null;
  advances: number;
  paid: number;
  name: string | null;
  position: string | null;
}
export interface CashClosing {
  id: string;
  closed_on: string;
  opening: number;
  cash_in: number;
  cash_out: number;
  expected: number;
  counted: number;
  diff: number;
  note: string | null;
  keep_float: number;
  deposit: number;
  closed_at: string;
}

export const EXPENSE_CATS = ["Sewa tempat", "Listrik dan air", "Alat dan perbaikan alat", "Bahan habis pakai", "Gaji pegawai", "Lain-lain"] as const;
export const PAYROLL_CAT = "Gaji pegawai";

export const STATUS: Record<WoStatus, { label: string; tone: "grey" | "warn" | "info" | "ok" | "dark" | "bad" | "gear" }> = {
  cek: { label: "Sedang dicek", tone: "grey" },
  menunggu_setuju: { label: "Menunggu setuju", tone: "warn" },
  dikerjakan: { label: "Dikerjakan", tone: "info" },
  selesai: { label: "Siap diambil", tone: "ok" },
  piutang: { label: "Piutang", tone: "gear" },
  lunas: { label: "Lunas", tone: "dark" },
  batal: { label: "Batal", tone: "bad" },
};

export const PAY_LABEL: Record<PayMethod, string> = { tunai: "Tunai", transfer: "Transfer", qris: "QRIS" };

export const itemsTotal = (items: Pick<WoItem, "qty" | "unit_price" | "kind">[] = [], kind?: "jasa" | "part") =>
  items.filter((i) => !kind || i.kind === kind).reduce((s, i) => s + i.qty * i.unit_price, 0);

export const partsProfit = (items: Pick<WoItem, "qty" | "unit_price" | "unit_cost" | "kind">[] = []) =>
  items.filter((i) => i.kind === "part").reduce((s, i) => s + i.qty * (i.unit_price - i.unit_cost), 0);

type Totaled = Pick<WorkOrder, "discount" | "work_order_items"> & Partial<Pick<WorkOrder, "tax_rate" | "tax_inclusive">>;
/** Items minus discount, before PPN is added on top. */
export const woSub = (w: Totaled) => Math.max(0, itemsTotal(w.work_order_items) - (w.discount ?? 0));
/** PPN of a nota: carved out of the price when inclusive, added on top otherwise. */
export const woTax = (w: Totaled) => {
  const r = Number(w.tax_rate ?? 0);
  if (r <= 0) return 0;
  const sub = woSub(w);
  return Math.round(w.tax_inclusive ? (sub * r) / (100 + r) : (sub * r) / 100);
};
/** What the customer pays. */
export const woTotal = (w: Totaled) => woSub(w) + (Number(w.tax_rate ?? 0) > 0 && !w.tax_inclusive ? woTax(w) : 0);
/** Revenue that belongs to the shop: the total without the PPN owed to the state. */
export const woNet = (w: Totaled) => woTotal(w) - woTax(w);
export const paidSum = (w: Pick<WorkOrder, "payments">) => (w.payments ?? []).reduce((s, p) => s + p.amount, 0);
/** Columns every total needs; add to selects that compute money. */
export const TOTAL_COLS = "discount,tax_rate,tax_inclusive";
