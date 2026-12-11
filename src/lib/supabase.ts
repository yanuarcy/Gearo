import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/** Staff made by the owner sign in with a username. Behind it sits this reserved address, which never receives mail. */
export const STAFF_DOMAIN = "pegawai.gearo.invalid";

/** "andi" becomes the staff login address; anything with an @ is used as typed. */
export function loginEmail(input: string) {
  const v = input.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${STAFF_DOMAIN}`;
}

/**
 * Turns what was typed in the login box into the address to sign in with:
 * an email as typed, the owner's email for the owner's username, otherwise the staff address.
 */
export async function resolveLogin(input: string): Promise<string> {
  const v = input.trim().toLowerCase();
  if (v.includes("@")) return v;
  const { data } = await sb().rpc("login_email", { p_username: v });
  return typeof data === "string" && data ? data : `${v}@${STAFF_DOMAIN}`;
}

/** "yanuar@gmail.com" becomes "ya***@gmail.com" for messages shown before sign-in. */
export function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!domain) return email;
  return `${name.slice(0, Math.min(2, name.length))}***@${domain}`;
}

export const isStaffEmail = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith(`@${STAFF_DOMAIN}`);

/** What to show for an account: the username when it has one, otherwise the email. */
export function accountLabel(p: { username?: string | null; email?: string | null }) {
  return p.username || (isStaffEmail(p.email) ? (p.email ?? "").split("@")[0] : p.email ?? "");
}

const RECOVERY_KEY = "gearo-recovery";
/** Set when the page was opened from a password reset email, so the app can ask for a new password first. */
export const recovery = {
  pending: () => typeof window !== "undefined" && window.sessionStorage.getItem(RECOVERY_KEY) === "1",
  clear: () => typeof window !== "undefined" && window.sessionStorage.removeItem(RECOVERY_KEY),
};

/** One browser client for the whole app. Row level security in the database decides what each role sees. */
export function sb(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Supabase belum diatur: NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    // Read before the client consumes the link: a reset email lands here with type=recovery in the hash.
    if (typeof window !== "undefined" && /type=recovery/.test(window.location.hash)) window.sessionStorage.setItem(RECOVERY_KEY, "1");
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "gearo-auth" },
    });
  }
  return client;
}

/** Turns Supabase and Postgres errors into short Indonesian messages for the person at the desk. */
export function errText(e: unknown): string {
  const msg = typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e ?? "");
  if (/Invalid login credentials/i.test(msg)) return "Username, email, atau kata sandi salah.";
  if (/Database error saving new user|Pendaftaran sendiri sudah ditutup/i.test(msg)) return "Pendaftaran sendiri sudah ditutup. Minta pemilik membuatkan akun di menu Pengguna.";
  if (/Email address not authorized/i.test(msg)) return "Email tidak bisa dikirim ke alamat ini. Pemilik aplikasi perlu memasang layanan email (SMTP) di Supabase.";
  if (/otp_expired|Email link is invalid or has expired/i.test(msg)) return "Tautan sudah kedaluwarsa. Minta tautan baru.";
  if (/already been registered|email_exists/i.test(msg)) return "Email itu sudah dipakai akun lain.";
  if (/Email not confirmed/i.test(msg)) return "Email belum dikonfirmasi. Buka email dari Supabase lalu klik tautannya.";
  if (/User already registered/i.test(msg)) return "Email ini sudah terdaftar. Silakan masuk.";
  if (/Password should be at least/i.test(msg)) return "Kata sandi minimal 6 karakter.";
  if (/duplicate key value.*vehicles_plate/i.test(msg)) return "Plat nomor ini sudah terdaftar.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Tidak tersambung ke server. Cek koneksi internet.";
  if (/rate limit/i.test(msg)) return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  return msg || "Terjadi kesalahan.";
}
