"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { darkField } from "@/components/auth-shell";
import { Button, ErrorNote } from "@/components/ui";
import { useStage } from "@/components/stage/stage-provider";
import { sb, errText } from "@/lib/supabase";

/** Sign-up form for the first account, the owner. Staff accounts are made by the owner instead. */
export function RegisterForm({ owner }: { owner: boolean }) {
  const router = useRouter();
  const stage = useStage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !email.trim()) return setError("Isi nama dan email dulu.");
    if (password.length < 6) return setError("Kata sandi minimal 6 karakter.");
    setBusy(true);
    const { data, error: err } = await sb().auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/login` },
    });
    setBusy(false);
    if (err) return setError(errText(err));
    if (data.session) {
      stage.morph("ring", { dur: 0.9, spin: 5 });
      await stage.closeCurtain({ color: "gear", label: owner ? "Bengkel siap" : "Akun dibuat" });
      router.replace("/beranda");
    } else {
      setSent(true);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-3 text-[15px] text-[#e3e2de]">
        <p className="font-cond text-2xl font-bold text-white">Cek email kamu</p>
        <p>
          Kami mengirim tautan konfirmasi ke <strong className="text-white">{email}</strong>. Klik tautannya, lalu kembali ke sini untuk masuk.
        </p>
        <p className="text-[#b5b9bf]">Tidak ada di kotak masuk? Cek folder Spam atau Promosi.</p>
        <Link href="/login" className="mt-1 font-semibold text-gear underline-offset-4 hover:underline">
          Ke halaman masuk
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div>
        <label htmlFor="nm" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
          Nama
        </label>
        <input id="nm" required value={name} onChange={(e) => setName(e.target.value)} className={darkField} autoComplete="name" />
      </div>
      <div>
        <label htmlFor="em" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
          Email
        </label>
        <input id="em" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={darkField} autoComplete="email" />
      </div>
      <div>
        <label htmlFor="pw" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
          Kata sandi
        </label>
        <input id="pw" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className={darkField} autoComplete="new-password" />
        <p className="mt-1 text-xs text-[#8e939a]">Minimal 6 karakter.</p>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button type="submit" variant="primary" size="lg" busy={busy}>
        {owner ? "Buat akun pemilik" : "Daftar"}
      </Button>
    </form>
  );
}
