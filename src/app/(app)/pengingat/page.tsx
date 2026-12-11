"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Card, Chip, Empty, ErrorNote, Field, Pills, Select, Textarea, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import { loadDue, type DueRow } from "@/lib/reminders";
import { rp, num, dateShort, daysBetween, startOfToday, waLink } from "@/lib/format";
import { woTotal, type WorkOrder } from "@/lib/types";

type Kind = "oli" | "rutin";
const TEMPLATES: Record<Kind, { label: string; text: string }> = {
  oli: {
    label: "Waktunya ganti oli",
    text: "Halo {nama}, motor {motor} {plat} sudah waktunya ganti oli (terakhir {terakhir}). Mau dijadwalkan? Balas pesan ini ya. {bengkel}",
  },
  rutin: {
    label: "Servis rutin",
    text: "Halo {nama}, sudah {bulan} bulan sejak servis terakhir {motor} {plat} di {bengkel}. Yuk servis rutin supaya tetap enak dipakai. Balas pesan ini untuk pesan jadwal.",
  },
};
const STORE = "gearo-reminder-templates";

export default function Pengingat() {
  const { profile } = useAuth();
  const [view, setView] = useState<"todo" | "all">("todo");
  const [kind, setKind] = useState<Kind>("oli");
  const [tpl, setTpl] = useState<Record<Kind, string>>({ oli: TEMPLATES.oli.text, rutin: TEMPLATES.rutin.text });
  const [pick, setPick] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (saved?.oli && saved?.rutin) setTpl(saved);
    } catch {
      /* stored templates are optional */
    }
  }, []);

  const { data, loading, error, reload } = useLoad(async () => {
    const [due, ready] = await Promise.all([
      loadDue(),
      sb().from("work_orders").select("id,discount,tax_rate,tax_inclusive,finished_at,vehicles(plate,model),customers(name,phone),work_order_items(qty,unit_price,kind)").eq("status", "selesai").order("finished_at"),
    ]);
    return { ...due, ready: must(ready) as unknown as WorkOrder[] };
  });

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => view === "all" || !r.sent_at), [data, view]);
  const cur = rows.find((r) => r.vehicle_id === pick) ?? rows[0] ?? null;

  function fill(r: DueRow) {
    return tpl[kind]
      .replaceAll("{nama}", r.customer || "Bapak/Ibu")
      .replaceAll("{motor}", r.model || "motor")
      .replaceAll("{plat}", r.plate)
      .replaceAll("{terakhir}", dateShort(r.last_at.toISOString()))
      .replaceAll("{bulan}", String(data?.months ?? 2))
      .replaceAll("{bengkel}", data?.shop ?? "");
  }

  function saveTpl(v: string) {
    const next = { ...tpl, [kind]: v };
    setTpl(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* ignore when storage is unavailable */
    }
  }

  async function markSent(r: DueRow) {
    const { error: err } = await sb().from("reminders").insert({ vehicle_id: r.vehicle_id, kind, sent_by: profile?.id });
    if (err) return toast.error(errText(err));
    void reload();
  }

  if (loading && !data) return <GearLoader label="Mencari motor yang perlu diingatkan" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const todo = data.rows.filter((r) => !r.sent_at).length;
  const today = startOfToday();

  return (
    <>
      <PageHead eyebrow="Dihitung dari tanggal dan KM servis terakhir tiap motor" title="Pengingat servis">
        <Pills
          label="Tampilan"
          value={view}
          onChange={setView}
          options={[
            { value: "todo", label: `Waktunya diingatkan (${todo})` },
            { value: "all", label: `Semua (${data.rows.length})` },
          ]}
        />
      </PageHead>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <Card className="overflow-hidden p-0 xl:flex-[1.7]" delay={40} aria-labelledby="dl">
          <div className="px-5 pb-3 pt-4">
            <h2 id="dl" className="text-[17px] font-bold">
              Pelanggan dan motor
            </h2>
            <p className="text-[13px] text-muted">
              Ganti oli tiap {data.months} bulan{data.km ? ` atau ${num(data.km)} km` : ""}. Motor yang sudah servis lagi di sini otomatis keluar dari daftar.
            </p>
          </div>
          {rows.length === 0 ? (
            <Empty title={view === "todo" ? "Semua sudah diingatkan" : "Belum ada motor yang jatuh tempo"}>Motor muncul di sini seminggu sebelum waktunya ganti oli.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl min-w-[620px]">
                <thead>
                  <tr>
                    <th scope="col">Pelanggan dan motor</th>
                    <th scope="col">Terakhir servis</th>
                    <th scope="col">Jatuh tempo</th>
                    <th scope="col" className="w-36">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const late = daysBetween(r.due_at, today);
                    return (
                      <tr key={r.vehicle_id} className={cn(cur?.vehicle_id === r.vehicle_id && "bg-[#fff8d9]")} onClick={() => setPick(r.vehicle_id)}>
                        <td>
                          <span className="plate">{r.plate}</span>
                          <div className="mt-1 font-semibold">{r.customer || "Tanpa nama"}</div>
                          <div className="text-[13px] text-muted">{r.model}</div>
                        </td>
                        <td>
                          <div>{dateShort(r.last_at.toISOString())}</div>
                          {r.last_km ? <div className="text-[13px] text-muted">KM {num(r.last_km)}</div> : null}
                        </td>
                        <td>
                          <div>{dateShort(r.due_at.toISOString())}</div>
                          {late > 0 ? <Chip tone="bad">Lewat {late} hari</Chip> : late === 0 ? <Chip tone="warn">Hari ini</Chip> : <Chip>{-late} hari lagi</Chip>}
                          {r.due_km ? <div className="text-[13px] text-muted">atau KM {num(r.due_km)}</div> : null}
                        </td>
                        <td>
                          {r.sent_at ? (
                            <Chip tone="ok">Terkirim {dateShort(r.sent_at)}</Chip>
                          ) : r.phone ? (
                            <a
                              href={waLink(r.phone, fill(r))}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                void markSent(r);
                              }}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-ink px-3 text-sm font-semibold text-white"
                            >
                              <Icon name="chat" size={16} />
                              Kirim WA
                            </a>
                          ) : (
                            <span className="text-sm text-warn">Nomor WA kosong</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="flex min-w-0 flex-col gap-5 xl:sticky xl:top-4 xl:flex-1">
          <Card className="flex flex-col gap-3" delay={70} aria-labelledby="isi">
            <h2 id="isi" className="text-[17px] font-bold">
              Isi pesan
            </h2>
            <Field label="Jenis pesan" htmlFor="jp">
              <Select id="jp" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                {(Object.keys(TEMPLATES) as Kind[]).map((k) => (
                  <option key={k} value={k}>
                    {TEMPLATES[k].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Teks pesan" htmlFor="tx" hint="Kata dalam kurung kurawal diisi otomatis: {nama}, {motor}, {plat}, {terakhir}, {bulan}, {bengkel}.">
              <Textarea id="tx" rows={4} value={tpl[kind]} onChange={(e) => saveTpl(e.target.value)} />
            </Field>
            {cur && (
              <div>
                <p className="mb-1 text-[13px] font-semibold text-[#4a4e54]">Contoh untuk {cur.customer || cur.plate}</p>
                <p className="whitespace-pre-wrap rounded-[14px_14px_14px_4px] border border-line bg-soft p-3.5 text-sm leading-relaxed">{fill(cur)}</p>
              </div>
            )}
            <button type="button" onClick={() => saveTpl(TEMPLATES[kind].text)} className="self-start text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
              Kembalikan teks bawaan
            </button>
          </Card>

          <Card className="flex flex-col gap-2" delay={100} aria-labelledby="cara">
            <h2 id="cara" className="text-[17px] font-bold">
              Cara kirim
            </h2>
            <p className="text-[15px]">
              <strong>Buka WhatsApp dengan pesan terisi.</strong> Gratis. Kasir tinggal tekan kirim di HP atau WhatsApp Web, lalu baris ditandai terkirim.
            </p>
            <p className="text-sm text-muted">Kirim otomatis tiap pagi butuh WhatsApp Business API dari penyedia resmi dan ada biaya per pesan.</p>
          </Card>

          <Card className="flex flex-col gap-2" delay={130} aria-labelledby="siap">
            <h2 id="siap" className="text-[17px] font-bold">
              Motor siap diambil
            </h2>
            {data.ready.length === 0 && <p className="text-sm text-muted">Tidak ada motor yang menunggu diambil.</p>}
            {data.ready.map((w) => {
              const total = woTotal(w);
              const msg = `Halo ${w.customers?.name ?? ""}, motor ${w.vehicles?.model ?? ""} ${w.vehicles?.plate ?? ""} sudah selesai dan siap diambil. Total ${rp(total)}. Terima kasih, ${data.shop}.`;
              return (
                <div key={w.id} className="flex items-center justify-between gap-2 border-t border-line2 pt-2 first-of-type:border-t-0">
                  <Link href={`/servis/${w.id}`} className="min-w-0">
                    <span className="plate">{w.vehicles?.plate}</span>
                    <span className="ml-2 text-sm">
                      {w.customers?.name}, {rp(total)}
                    </span>
                  </Link>
                  {w.customers?.phone && (
                    <a href={waLink(w.customers.phone, msg)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold hover:border-ink">
                      <Icon name="chat" size={16} />
                      Kabari
                    </a>
                  )}
                </div>
              );
            })}
            <Link href="/piutang" className="mt-1 text-sm font-semibold underline-offset-4 hover:underline">
              Tagihan belum dibayar ada di Piutang
            </Link>
          </Card>
        </div>
      </div>
    </>
  );
}
