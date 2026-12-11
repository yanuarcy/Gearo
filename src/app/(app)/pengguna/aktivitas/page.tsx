"use client";

import { useMemo, useState } from "react";
import { PageHead } from "@/components/page-head";
import { SubNav } from "@/components/sub-nav";
import { Card, Empty, ErrorNote, Input, Pills, Select } from "@/components/ui";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb } from "@/lib/supabase";
import { addDays, dateShort, dayLong, startOfToday, time } from "@/lib/format";

type Row = { id: number; at: string; actor_name: string | null; action: string };

export default function AktivitasPage() {
  const { profile } = useAuth();
  const [range, setRange] = useState<"today" | "7" | "30">("today");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const { data, loading, error } = useLoad(async () => {
    const since = range === "today" ? startOfToday() : addDays(startOfToday(), range === "7" ? -6 : -29);
    return must(await sb().from("activity_log").select("id,at,actor_name,action").gte("at", since.toISOString()).order("at", { ascending: false }).limit(500)) as Row[];
  }, [range]);

  const people = useMemo(() => [...new Set((data ?? []).map((r) => r.actor_name ?? "Sistem"))].sort(), [data]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data ?? []).filter((r) => (!who || (r.actor_name ?? "Sistem") === who) && (!t || r.action.toLowerCase().includes(t)));
  }, [data, who, q]);
  const byDay = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const k = new Date(r.at).toDateString();
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()];
  }, [rows]);

  if (!can.owner(profile)) return <ErrorNote>Halaman ini khusus pemilik.</ErrorNote>;

  return (
    <>
      <PageHead eyebrow="Pengguna dan akses" title="Catatan aktivitas" />
      <SubNav section="/pengguna" />
      <div className="flex flex-wrap items-center gap-2.5">
        <Pills
          label="Rentang"
          value={range}
          onChange={setRange}
          options={[
            { value: "today", label: "Hari ini" },
            { value: "7", label: "7 hari" },
            { value: "30", label: "30 hari" },
          ]}
        />
        <Select aria-label="Saring orang" value={who} onChange={(e) => setWho(e.target.value)} className="w-auto">
          <option value="">Semua orang</option>
          {people.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Select>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari, misalnya potongan atau SRV-2612" aria-label="Cari aktivitas" className="sm:ml-auto sm:w-80" />
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat catatan" />
      ) : (
        <Card className="p-0" delay={40} aria-label="Catatan aktivitas">
          {byDay.length === 0 ? (
            <Empty title="Belum ada aktivitas">Perubahan nota, pembayaran, biaya, modal, gaji, PIN, dan password tercatat di sini.</Empty>
          ) : (
            byDay.map(([day, list]) => (
              <section key={day} className="border-t border-line first:border-t-0">
                <h2 className="sticky top-0 bg-soft px-5 py-2 text-[13px] font-semibold text-muted">
                  {dayLong(new Date(list[0].at))}, {list.length} catatan
                </h2>
                <ol>
                  {list.map((a) => (
                    <li key={a.id} className="flex gap-4 border-t border-line2 px-5 py-2.5 first:border-t-0">
                      <span className="num w-12 shrink-0 pt-0.5 text-[15px] text-muted">{time(a.at)}</span>
                      <span className="min-w-0">
                        <span className="block text-[15px]">{a.action}</span>
                        <span className="text-[13px] text-muted">{a.actor_name ?? "Sistem"}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            ))
          )}
        </Card>
      )}
      <p className="text-xs text-muted">Catatan tidak bisa diubah dari aplikasi. Menampilkan paling banyak 500 catatan terbaru{range !== "today" ? ` sejak ${dateShort(addDays(startOfToday(), range === "7" ? -6 : -29).toISOString())}` : ""}.</p>
    </>
  );
}
