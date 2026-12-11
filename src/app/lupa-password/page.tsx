"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthShell, darkField } from "@/components/auth-shell";
import { Button, ErrorNote } from "@/components/ui";
import { sb, errText, maskEmail } from "@/lib/supabase";

/** Password reset by email. Only the owner signs in with an email; staff ask the owner instead. */
export default function LupaPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    let v = email.trim().toLowerCase();
    if (!v) return setError("Isi email atau username pemilik dulu.");
    setBusy(true);
    let shown = v;
    if (!v.includes("@")) {
      const { data } = await sb().rpc("login_email", { p_username: v });
      if (typeof data !== "string" || !data) {
        setBusy(false);
        return setError("Username ini bukan milik akun pemilik yang punya email. Akun kasir atau mekanik direset oleh pemilik di menu Pengguna.");
      }
      v = data;
      shown = maskEmail(data);
    }
    const { error: err } = await sb().auth.resetPasswordForEmail(v, { redirectTo: `${window.location.origin}/atur-password` });
    setBusy(false);
    if (err) return setError(errText(err));
    setSent(shown);
  }

  return (
    <AuthShell
      title="Lupa password"
      subtitle="Untuk akun pemilik. Isi email atau username pemilik, lalu kami kirim tautan untuk membuat password baru ke email pemilik."
      footer={
        <p>
          Ingat lagi?{" "}
          <Link href="/login" className="font-semibold text-gear underline-offset-4 hover:underline">
            Kembali masuk
          </Link>
        </p>
      }
    >
      {sent ? (
        <div className="flex flex-col gap-3 text-[15px] text-[#e3e2de]">
          <p className="font-cond text-2xl font-bold text-white">Cek email kamu</p>
          <p>
            Kalau <strong className="text-white">{sent}</strong> terdaftar, tautan untuk membuat password baru sudah dikirim. Tautan berlaku sekitar 1 jam.
          </p>
          <p className="text-[#b5b9bf]">Tidak ada di kotak masuk? Cek folder Spam atau Promosi.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div>
            <label htmlFor="em" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
              Email atau username pemilik
            </label>
            <input
              id="em"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={darkField}
              placeholder="nama@email.com"
            />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" variant="primary" size="lg" busy={busy}>
            Kirim tautan
          </Button>
          <div className="rounded-xl border border-[#2c3035] px-3.5 py-3 text-sm text-[#b5b9bf]">
            <p className="font-semibold text-[#e3e2de]">Kasir atau mekanik?</p>
            <p className="mt-0.5">Akun pegawai tidak pakai email. Minta pemilik menekan Reset password di menu Pengguna.</p>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
