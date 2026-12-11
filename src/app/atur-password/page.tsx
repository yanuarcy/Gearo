"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AuthShell, darkField } from "@/components/auth-shell";
import { Button, ErrorNote } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { sb, errText, recovery } from "@/lib/supabase";

/** Landing page of the reset email: the link signs the owner in, then a new password is set here. */
export default function AturPasswordPage() {
  const router = useRouter();
  const { ready, session } = useAuth();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const q = new URLSearchParams(window.location.search);
    const code = h.get("error_code") || q.get("error_code");
    if (code) setLinkError(code === "otp_expired" ? "Tautan sudah kedaluwarsa atau sudah dipakai." : h.get("error_description") || q.get("error_description") || "Tautan tidak berlaku.");
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pw.length < 8) return setError("Password baru minimal 8 karakter.");
    if (pw !== pw2) return setError("Kedua password belum sama.");
    setBusy(true);
    const { error: err } = await sb().auth.updateUser({ password: pw });
    if (err) {
      setBusy(false);
      return setError(errText(err));
    }
    await sb().rpc("password_changed");
    recovery.clear();
    toast.success("Password baru sudah aktif");
    router.replace("/beranda");
  }

  return (
    <AuthShell
      title="Buat password baru"
      subtitle="Setelah disimpan, kamu langsung masuk ke kasir."
      footer={
        <p>
          <Link href="/login" className="font-semibold text-gear underline-offset-4 hover:underline">
            Kembali ke halaman masuk
          </Link>
        </p>
      }
    >
      {!ready ? (
        <p className="text-[15px] text-[#b5b9bf]">Membuka tautan</p>
      ) : !session ? (
        <div className="flex flex-col gap-3 text-[15px] text-[#e3e2de]">
          <p className="font-cond text-2xl font-bold text-white">Tautan tidak bisa dipakai</p>
          <p>{linkError ?? "Tautan sudah kedaluwarsa atau dibuka di browser lain."} Minta tautan baru, lalu buka dari HP atau komputer yang sama.</p>
          <Link href="/lupa-password" className="font-semibold text-gear underline-offset-4 hover:underline">
            Kirim tautan baru
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div>
            <label htmlFor="np" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
              Password baru
            </label>
            <div className="relative">
              <input id="np" type={show ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={darkField + " pr-20"} />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                className="absolute right-1.5 top-1/2 min-h-9 -translate-y-1/2 rounded-lg px-2.5 text-xs font-semibold text-[#c9ccd1] hover:bg-white/10"
                aria-pressed={show}
              >
                {show ? "Sembunyi" : "Lihat"}
              </button>
            </div>
            <p className="mt-1 text-xs text-[#8e939a]">Minimal 8 karakter.</p>
          </div>
          <div>
            <label htmlFor="np2" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
              Ulangi password baru
            </label>
            <input id="np2" type={show ? "text" : "password"} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={darkField} />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" variant="primary" size="lg" busy={busy}>
            Simpan dan masuk
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
