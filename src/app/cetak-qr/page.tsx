"use client";

import { useEffect } from "react";
import { useStage } from "@/components/stage/stage-provider";
import { GearLoader } from "@/components/brand/gear";
import { useLoad } from "@/lib/use-load";
import { useAuth } from "@/lib/auth";
import { sb } from "@/lib/supabase";
import type { Settings } from "@/lib/types";

export default function CetakQr() {
  const stage = useStage();
  const { ready, session } = useAuth();
  useEffect(() => {
    stage.show(false);
  }, [stage]);

  const { data } = useLoad(async () => {
    if (!session) return null;
    const { data: s } = await sb().from("settings").select("*").order("id").limit(1).maybeSingle();
    return (s as Settings | null) ?? null;
  }, [session?.user.id]);

  if (!ready || (session && data === null)) return <div className="min-h-dvh bg-white"><GearLoader label="Menyiapkan kertas QR" /></div>;
  if (!session) return <p className="min-h-dvh bg-white p-6">Masuk dulu untuk mencetak kertas QR.</p>;
  const s = data;

  return (
    <div className="min-h-dvh bg-[#e9eae6] py-6 print:bg-white print:py-0">
      <style>{`@page { size: A5 portrait; margin: 10mm; }`}</style>
      <div className="no-print mx-auto mb-4 flex w-[420px] max-w-[calc(100vw-24px)] gap-2">
        <button type="button" onClick={() => window.print()} className="min-h-11 flex-1 rounded-xl bg-gear font-bold">
          Cetak
        </button>
        <button type="button" onClick={() => window.close()} className="min-h-11 flex-1 rounded-xl border border-line bg-white font-semibold">
          Tutup
        </button>
      </div>
      <article className="mx-auto flex w-[420px] max-w-[calc(100vw-24px)] flex-col items-center gap-4 rounded-[22px] bg-white px-8 py-9 text-center text-ink print:w-full print:max-w-none print:rounded-none print:p-0">
        {s?.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.logo_url} alt="" className="size-16 object-contain" />
        )}
        <p className="font-cond text-[26px] font-bold tracking-wide">{s?.shop_name || "GEARO"}</p>
        <div>
          <h1 className="font-cond text-[44px] font-bold leading-none">Bayar di sini</h1>
          <p className="mt-2 text-[15px] text-[#4a4e54]">Scan QRIS pakai aplikasi bank atau e-wallet apa saja</p>
        </div>
        {s?.qris_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.qris_url} alt="QRIS" className="w-[260px] max-w-full" />
        ) : (
          <div className="grid size-[240px] place-items-center rounded-2xl border-2 border-dashed border-[#a9aaa4] p-6 text-sm text-muted">Tempel QRIS dari bank di sini</div>
        )}
        {s?.bank_account && (
          <div className="w-full border-t border-dashed border-ink pt-4">
            <p className="text-sm text-[#4a4e54]">Atau transfer ke</p>
            <p className="mt-1 text-lg font-semibold">{s.bank_name}</p>
            <p className="font-cond text-[30px] font-bold leading-tight tracking-wide">{s.bank_account}</p>
            <p>a.n. {s.bank_holder}</p>
          </div>
        )}
        <p className="rounded-xl bg-[#fff8d9] px-4 py-2.5 text-[15px] font-semibold">Sudah bayar? Tunjukkan bukti bayar ke kasir.</p>
      </article>
    </div>
  );
}
