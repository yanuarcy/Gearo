"use client";

import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { buttonVariants, cn } from "@/components/ui";

/** Staff no longer sign themselves up. The owner makes their account with a username. */
export default function DaftarPage() {
  return (
    <AuthShell
      title="Akun pegawai dibuat pemilik"
      subtitle="Kasir dan mekanik tidak perlu email. Pemilik membuatkan username dan password sementara."
      footer={
        <p>
          Sudah dapat username?{" "}
          <Link href="/login" className="font-semibold text-gear underline-offset-4 hover:underline">
            Masuk
          </Link>
        </p>
      }
    >
      <ol className="flex list-decimal flex-col gap-2.5 pl-5 text-[15px] text-[#e3e2de]">
        <li>Minta pemilik membuka menu Pengguna, lalu tekan Tambah akun.</li>
        <li>Pemilik memberi kamu username dan password sementara.</li>
        <li>Masuk pakai username itu. Aplikasi langsung meminta kamu membuat password sendiri.</li>
      </ol>
      <Link
        href="/login"
        className={cn(buttonVariants({ variant: "primary", size: "lg" }), "mt-6 w-full")}
      >
        Ke halaman masuk
      </Link>
    </AuthShell>
  );
}
