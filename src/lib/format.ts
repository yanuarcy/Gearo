export const rp = (n: number | null | undefined) => "Rp " + Math.round(n ?? 0).toLocaleString("id-ID");

export const num = (n: number | null | undefined) => Math.round(n ?? 0).toLocaleString("id-ID");

/** Reads "Rp 1.250.000", "1250000" or "1.250" back into a number. */
export const parseRp = (s: string) => {
  const d = s.replace(/[^\d]/g, "");
  return d ? parseInt(d, 10) : 0;
};

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export const dayLong = (d = new Date()) => `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
export const dateShort = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const time = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
};
export const dateTime = (iso?: string | null) => (iso ? `${dateShort(iso)}, ${time(iso)}` : "");
export const monthLong = (d = new Date()) => `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;

export const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
export const startOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
};
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "l4512ab" or "L  4512 ab" becomes "L 4512 AB". */
export const normPlate = (s: string) => {
  const t = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = t.match(/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/);
  if (!m) return s.toUpperCase().replace(/\s+/g, " ").trim();
  return [m[1], m[2], m[3]].filter(Boolean).join(" ");
};

/** 0812..., +62812..., 62812... become 62812... for wa.me links. */
export const waNumber = (phone: string) => {
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d;
};
export const waLink = (phone: string, text: string) =>
  `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

/** Local calendar date from a yyyy-mm-dd string, at local midnight. */
export const fromIso = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
export const dayShort = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
export const dateIso = (iso: string) => {
  const d = fromIso(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const daysBetween = (a: Date, b: Date) => Math.round((fromIso(isoDate(b)).getTime() - fromIso(isoDate(a)).getTime()) / 86400000);
/** Compact rupiah for chart ticks: 1,2 jt or 850 rb. */
export const rpShort = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : n >= 1000 ? `${Math.round(n / 1000)} rb` : String(n);

export function minutesSince(iso: string | null, now = Date.now()) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} menit` : `${Math.floor(m / 60)} jam ${m % 60} menit`;
}
