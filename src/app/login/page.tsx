"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthShell, darkField } from "@/components/auth-shell";
import { Button, ErrorNote } from "@/components/ui";
import { useStage } from "@/components/stage/stage-provider";
import { sb, errText, resolveLogin } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { InstallButton } from "@/lib/pwa";

export default function LoginPage() {
  const router = useRouter();
  const stage = useStage();
  const { ready, session } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasOwner, setHasOwner] = useState<boolean | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);

  useEffect(() => {
    sb()
      .rpc("has_owner")
      .then(({ data }) => setHasOwner(Boolean(data)));
  }, []);

  useEffect(() => {
    if (ready && session && !leaving.current) router.replace("/beranda");
  }, [ready, session, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) return setError("Isi username atau email, dan kata sandi dulu.");
    setBusy(true);
    leaving.current = true;
    const { error: err } = await sb().auth.signInWithPassword({ email: await resolveLogin(email), password });
    if (err) {
      leaving.current = false;
      setBusy(false);
      setError(errText(err));
      return;
    }
    stage.cycle([], 0);
    stage.morph("ring", { dur: 0.9, spin: 5 });
    const r = btnRef.current?.getBoundingClientRect();
    await new Promise((res) => setTimeout(res, 350));
    await stage.closeCurtain({ color: "gear", x: r ? r.left + r.width / 2 : undefined, y: r ? r.top + r.height / 2 : undefined, label: "Selamat datang" });
    router.replace("/beranda");
  }

  return (
    <AuthShell
      title="Masuk ke kasir"
      subtitle="Nota servis, stok, dan laporan bengkel dalam satu tempat."
      footer={
        hasOwner === false ? (
          <p className="rounded-xl border border-gear/40 bg-gear/10 px-3.5 py-3 text-[#f3f2ee]">
            Belum ada akun pemilik.{" "}
            <Link href="/setup" className="font-bold text-gear underline-offset-4 hover:underline">
              Buat akun pemilik
            </Link>
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <p>Pegawai baru? Akunnya dibuat pemilik di menu Pengguna, lalu masuk pakai username dan password dari pemilik.</p>
            <InstallButton variant="auth" />
          </div>
        )
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-[13px] font-semibold text-[#c9ccd1]">
            Username atau email
          </label>
          <input
            id="email"
            type="text"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={darkField}
            placeholder="andi atau nama@email.com"
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <label htmlFor="pw" className="block text-[13px] font-semibold text-[#c9ccd1]">
              Kata sandi
            </label>
            <Link href="/lupa-password" className="-my-2 py-2 text-[13px] font-semibold text-gear underline-offset-4 hover:underline">
              Lupa password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="pw"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={darkField + " pr-20"}
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="absolute right-1.5 top-1/2 min-h-9 -translate-y-1/2 rounded-lg px-2.5 text-xs font-semibold text-[#c9ccd1] hover:bg-white/10"
              aria-pressed={show}
            >
              {show ? "Sembunyi" : "Lihat"}
            </button>
          </div>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button ref={btnRef} type="submit" variant="primary" size="lg" busy={busy}>
          {busy ? "Memeriksa" : "Masuk"}
        </Button>
      </form>
    </AuthShell>
  );
}
