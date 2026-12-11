"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { Card, Chip, Empty, ErrorNote, Input, Pills, Select, btn } from "@/components/ui";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb } from "@/lib/supabase";
import { rp, time, dateShort, startOfToday } from "@/lib/format";
import { STATUS, woTotal, PAY_LABEL, type WorkOrder, type WoStatus } from "@/lib/types";

type Tab = "aktif" | "setuju" | "siap" | "piutang" | "lunas" | "semua";
type Range = "today" | "7" | "30";

const TAB_STATUS: Record<Tab, WoStatus[] | null> = {
  aktif: ["cek", "menunggu_setuju", "dikerjakan", "selesai"],
  setuju: ["menunggu_setuju"],
  siap: ["selesai"],
  piutang: ["piutang"],
  lunas: ["lunas"],
  semua: null,
};

export default function DaftarServis() {
  const { profile } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("aktif");
  const [range, setRange] = useState<Range>("30");
  const [q, setQ] = useState("");

  const { data, loading, error } = useLoad(async () => {
    const since = new Date(startOfToday());
    if (range !== "today") since.setDate(since.getDate() - Number(range));
    const res = await sb()
      .from("work_orders")
      .select("*, vehicles(plate,model), customers(name,phone), mechanics(name), work_order_items(kind,qty,unit_price)")
      .or(`created_at.gte.${since.toISOString()},status.in.(cek,menunggu_setuju,dikerjakan,selesai,piutang)`)
      .order("created_at", { ascending: false })
      .limit(300);
    return must(res) as unknown as WorkOrder[];
  }, [range]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const w of data ?? []) c[w.status] = (c[w.status] ?? 0) + 1;
    return c;
  }, [data]);

  const rows = useMemo(() => {
    const want = TAB_STATUS[tab];
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((w) => {
      if (want && !want.includes(w.status)) return false;
      if (!term) return true;
      return [w.number, w.vehicles?.plate, w.vehicles?.model, w.customers?.name].some((s) => s?.toLowerCase().includes(term));
    });
  }, [data, tab, q]);

  return (
    <>
      <PageHead eyebrow="Nota servis dan penjualan suku cadang" title="Daftar servis">
        {can.desk(profile) && (
          <Link href="/servis/baru?jual=1" className={btn()}>
            Jual barang saja
          </Link>
        )}
      </PageHead>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["Sedang dicek", "cek", ""],
            ["Menunggu setuju", "menunggu_setuju", "text-warn"],
            ["Dikerjakan", "dikerjakan", "text-info"],
            ["Siap diambil", "selesai", "text-ok"],
          ] as const
        ).map(([label, st, cls], i) => (
          <Card key={st} className="px-4 py-3.5" delay={40 + i * 30}>
            <p className="text-sm text-muted">{label}</p>
            <p className={`num mt-0.5 text-[32px] leading-none ${cls}`}>{counts[st] ?? 0}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Pills
          label="Saring nota"
          value={tab}
          onChange={setTab}
          options={[
            { value: "aktif", label: "Masih di bengkel" },
            { value: "setuju", label: "Menunggu setuju" },
            { value: "siap", label: "Siap diambil" },
            { value: "piutang", label: "Piutang" },
            { value: "lunas", label: "Lunas" },
            { value: "semua", label: "Semua" },
          ]}
        />
        <div className="ml-auto flex w-full flex-wrap gap-2 sm:w-auto">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari plat, nama, nomor" aria-label="Cari nota" className="sm:w-64" />
          <Select value={range} onChange={(e) => setRange(e.target.value as Range)} aria-label="Rentang waktu" className="w-auto">
            <option value="today">Hari ini</option>
            <option value="7">7 hari terakhir</option>
            <option value="30">30 hari terakhir</option>
          </Select>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      <Card className="overflow-hidden p-0" delay={160} aria-label="Nota servis">
        {loading && !data ? (
          <GearLoader label="Memuat nota" />
        ) : rows.length === 0 ? (
          <Empty title="Tidak ada nota di saringan ini">Coba ganti saringan atau rentang waktunya.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[820px]">
              <thead>
                <tr>
                  <th scope="col">Nota</th>
                  <th scope="col">Plat</th>
                  <th scope="col">Motor dan pelanggan</th>
                  <th scope="col">Status</th>
                  <th scope="col">Bayar</th>
                  <th scope="col" className="r">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => {
                  const total = woTotal(w);
                  return (
                    <tr key={w.id} className="cursor-pointer" onClick={() => router.push(`/servis/${w.id}`)}>
                      <td>
                        <Link href={`/servis/${w.id}`} className="num text-base font-semibold underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>
                          {w.number}
                        </Link>
                        <div className="text-[13px] text-muted">
                          {dateShort(w.created_at)}, {time(w.created_at)}
                        </div>
                      </td>
                      <td>{w.vehicles ? <span className="plate">{w.vehicles.plate}</span> : <span className="text-sm text-muted">Tanpa motor</span>}</td>
                      <td>
                        <div className="font-semibold">{w.vehicles?.model ?? "Beli barang saja"}</div>
                        <div className="text-[13px] text-muted">{w.customers?.name ?? "Pembeli umum"}</div>
                      </td>
                      <td>
                        <Chip tone={STATUS[w.status].tone}>{STATUS[w.status].label}</Chip>
                      </td>
                      <td className={w.payment_method ? "" : "font-semibold text-warn"}>{w.payment_method ? PAY_LABEL[w.payment_method] : w.status === "batal" ? "" : w.status === "piutang" ? "Bayar nanti" : "Belum bayar"}</td>
                      <td className="r num text-lg">{total > 0 ? rp(total) : <span className="font-sans text-sm font-normal text-muted">Belum ada</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-sm text-muted">
        Alurnya: kasir catat motor dan keluhan, mekanik cek dan kirim hasil cek, kasir menjelaskan ke pelanggan lalu mencatat setujunya, baru dikerjakan. Stok berkurang saat pelanggan setuju.
      </p>
    </>
  );
}
