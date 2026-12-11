"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { RegisterForm } from "@/components/register-form";
import { sb } from "@/lib/supabase";

export default function SetupPage() {
  const [hasOwner, setHasOwner] = useState<boolean | null>(null);

  useEffect(() => {
    sb()
      .rpc("has_owner")
      .then(({ data }) => setHasOwner(Boolean(data)));
  }, []);

  return (
    <AuthShell
      title="Buat akun pemilik"
      subtitle="Akun pertama jadi pemilik bengkel dan perlu verifikasi email. Akun kasir dan mekanik nanti kamu buat sendiri di menu Pengguna, cukup pakai username."
      footer={
        <p>
          Sudah punya akun?{" "}
          <Link href="/login" className="font-semibold text-gear underline-offset-4 hover:underline">
            Masuk
          </Link>
        </p>
      }
    >
      {hasOwner ? (
        <p className="text-[15px] text-[#e3e2de]">
          Akun pemilik sudah ada. Akun pegawai dibuat pemilik di menu Pengguna.{" "}
          <Link href="/login" className="font-semibold text-gear underline-offset-4 hover:underline">
            Ke halaman masuk
          </Link>
        </p>
      ) : (
        <RegisterForm owner />
      )}
    </AuthShell>
  );
}
