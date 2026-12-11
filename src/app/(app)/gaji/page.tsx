"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, Seg, Select, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { ShopLogo } from "@/lib/shop";
import { sb, errText } from "@/lib/supabase";
import { rp, num, parseRp, isoDate, dateIso, addDays, dayShort, startOfToday, fromIso, dateShort } from "@/lib/format";
import { terbilang } from "@/lib/terbilang";
import { itemsTotal, type Advance, type Mechanic, type Payroll, type PayrollLine, type Settings, type WorkOrder } from "@/lib/types";

type Cycle = Settings["pay_cycle"];
const CYCLE_LABEL: Record<Cycle, string> = { sabtu: "Sabtu", jumat: "Jumat", akhir_bulan: "Akhir bulan" };

function period(cycle: Cycle, offset: number) {
  const t = startOfToday();
  if (cycle === "akhir_bulan") {
    const start = new Date(t.getFullYear(), t.getMonth() - offset, 1);
    const end = new Date(t.getFullYear(), t.getMonth() - offset + 1, 0);
    return { start, end };
  }
  const endDow = cycle === "sabtu" ? 6 : 5;
  const end = addDays(t, ((endDow - t.getDay() + 7) % 7) - 7 * offset);
  return { start: addDays(end, -6), end };
}

type Adj = { bonus: string; bonus_note: string; deduction: string; deduction_note: string };
const NO_ADJ: Adj = { bonus: "", bonus_note: "", deduction: "", deduction_note: "" };

interface SlipData {
  id: string;
  name: string;
  position: string;
  phone: string;
  takes_jobs: boolean;
  base: number;
  allowance: number;
  pct: number;
  jasa: number;
  comm: number;
  bonus: number;
  bonus_note: string;
  deduction: number;
  deduction_note: string;
  advances: { date: string; amount: number; note: string | null }[];
  adv: number;
  jobs: { number: string; plate: string; date: string; jasa: number }[];
  gross: number;
  cut: number;
  net: number;
}

type Shop = Pick<Settings, "shop_name" | "address" | "phone" | "logo_url">;

export default function Gaji() {
  const { profile } = useAuth();
  const owner = can.owner(profile);
  const [offset, setOffset] = useState(0);
  const [tab, setTab] = useState<"kasbon" | "riwayat" | "aturan">("kasbon");
  const [sel, setSel] = useState<string | null>(null);
  const [adjs, setAdjs] = useState<Record<string, Adj>>({});
  const [printIds, setPrintIds] = useState<string[]>([]);

  const { data, loading, error, reload } = useLoad(async () => {
    const st = must(await sb().from("settings").select("pay_cycle,shop_name,address,phone,logo_url").order("id").limit(1).maybeSingle()) as (Shop & { pay_cycle: Cycle }) | null;
    const cycle = st?.pay_cycle ?? "sabtu";
    const p = period(cycle, offset);
    const startIso = isoDate(p.start);
    const endIso = isoDate(p.end);
    const [mechs, wos, adv, pays] = await Promise.all([
      sb().from("mechanics").select("*").order("name"),
      sb()
        .from("work_orders")
        .select("id,number,mechanic_id,paid_at,vehicles(plate),work_order_items(kind,qty,unit_price)")
        .eq("status", "lunas")
        .gte("paid_at", p.start.toISOString())
        .lt("paid_at", addDays(p.end, 1).toISOString())
        .order("paid_at"),
      sb().from("mechanic_advances").select("*").order("given_on"),
      sb().from("payrolls").select("*").order("period_end", { ascending: false }).limit(24),
    ]);
    const payrolls = must(pays) as Payroll[];
    const done = payrolls.find((x) => x.period_start === startIso && x.period_end === endIso) ?? null;
    const overlap = !done ? payrolls.find((x) => x.period_start <= endIso && x.period_end >= startIso) ?? null : null;
    const lines = done ? (must(await sb().from("payroll_lines").select("*").eq("payroll_id", done.id)) as PayrollLine[]) : [];
    return {
      cycle,
      shop: st as Shop | null,
      ...p,
      startIso,
      endIso,
      mechs: must(mechs) as Mechanic[],
      wos: must(wos) as unknown as (WorkOrder & { vehicles: { plate: string } | null })[],
      adv: must(adv) as Advance[],
      payrolls,
      done,
      overlap,
      lines,
    };
  }, [offset]);

  useEffect(() => {
    setAdjs({});
  }, [offset]);

  const slips = useMemo<SlipData[]>(() => {
    if (!data) return [];
    const jobsOf = (id: string) =>
      data.wos
        .filter((w) => w.mechanic_id === id)
        .map((w) => ({ number: w.number, plate: w.vehicles?.plate ?? "", date: w.paid_at ?? "", jasa: itemsTotal(w.work_order_items, "jasa") }));
    if (data.done) {
      return data.lines
        .map((l) => {
          const m = data.mechs.find((x) => x.id === l.mechanic_id);
          const advances = data.adv.filter((a) => a.payroll_id === data.done!.id && a.mechanic_id === l.mechanic_id).map((a) => ({ date: a.given_on, amount: a.amount, note: a.note }));
          const gross = l.base_pay + l.allowance + l.commission + l.bonus;
          return {
            id: l.mechanic_id,
            name: l.name ?? m?.name ?? "Pegawai",
            position: l.position ?? m?.position ?? "Mekanik",
            phone: m?.phone ?? "",
            takes_jobs: m?.takes_jobs ?? l.jobs > 0,
            base: l.base_pay,
            allowance: l.allowance,
            pct: Number(l.commission_pct),
            jasa: l.jasa_total,
            comm: l.commission,
            bonus: l.bonus,
            bonus_note: l.bonus_note ?? "",
            deduction: l.deduction,
            deduction_note: l.deduction_note ?? "",
            advances,
            adv: l.advances,
            jobs: jobsOf(l.mechanic_id),
            gross,
            cut: l.advances + l.deduction,
            net: l.paid,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return data.mechs
      .filter((m) => m.active)
      .map((m) => {
        const jobs = jobsOf(m.id);
        const jasa = jobs.reduce((s, j) => s + j.jasa, 0);
        const comm = m.takes_jobs ? Math.round((jasa * (m.commission_pct ?? 0)) / 100) : 0;
        const advList = data.adv.filter((a) => a.mechanic_id === m.id && !a.payroll_id && a.given_on <= data.endIso);
        const adv = advList.reduce((s, a) => s + a.amount, 0);
        const a = adjs[m.id] ?? NO_ADJ;
        const bonus = parseRp(a.bonus);
        const deduction = parseRp(a.deduction);
        const gross = (m.base_pay ?? 0) + (m.allowance ?? 0) + comm + bonus;
        return {
          id: m.id,
          name: m.name,
          position: m.position || "Mekanik",
          phone: m.phone ?? "",
          takes_jobs: m.takes_jobs,
          base: m.base_pay ?? 0,
          allowance: m.allowance ?? 0,
          pct: Number(m.commission_pct ?? 0),
          jasa,
          comm,
          bonus,
          bonus_note: a.bonus_note,
          deduction,
          deduction_note: a.deduction_note,
          advances: advList.map((x) => ({ date: x.given_on, amount: x.amount, note: x.note })),
          adv,
          jobs,
          gross,
          cut: adv + deduction,
          net: gross - adv - deduction,
        };
      })
      .filter((s) => s.gross > 0 || s.adv > 0);
  }, [data, adjs]);

  useEffect(() => {
    if (slips.length && (!sel || !slips.some((s) => s.id === sel))) setSel(slips[0].id);
  }, [slips, sel]);

  useEffect(() => {
    if (printIds.length === 0) return;
    const t = setTimeout(() => window.print(), 80);
    const done = () => setPrintIds([]);
    window.addEventListener("afterprint", done, { once: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printIds]);

  const [paying, setPaying] = useState(false);
  const [confirmPay, setConfirmPay] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);

  if (loading && !data) return <GearLoader label="Menghitung gaji" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const done = data.done;
  const total = { gross: slips.reduce((s, l) => s + l.gross, 0), comm: slips.reduce((s, l) => s + l.comm, 0), cut: slips.reduce((s, l) => s + l.cut, 0), net: slips.reduce((s, l) => s + l.net, 0) };
  const notYet = data.end > startOfToday();
  const label = `${dayShort(data.start)} sampai ${dayShort(data.end)} ${data.end.getFullYear()}`;
  const negative = slips.find((s) => s.net < 0);
  const cur = slips.find((s) => s.id === sel) ?? null;
  const paidOn = done ? dateIso(done.paid_at.slice(0, 10)) : null;

  async function pay() {
    setPaying(true);
    const p_adj = Object.entries(adjs)
      .map(([mechanic_id, a]) => ({ mechanic_id, bonus: parseRp(a.bonus), bonus_note: a.bonus_note.trim(), deduction: parseRp(a.deduction), deduction_note: a.deduction_note.trim() }))
      .filter((a) => a.bonus || a.deduction);
    const { error: err } = await sb().rpc("pay_payroll", { p_start: data!.startIso, p_end: data!.endIso, p_adj });
    setPaying(false);
    setConfirmPay(false);
    if (err) return toast.error(errText(err));
    toast.success("Gaji dibayar dan tercatat di Biaya. Slip siap dicetak.");
    void reload();
  }

  const setAdj = (id: string, patch: Partial<Adj>) => setAdjs((x) => ({ ...x, [id]: { ...(x[id] ?? NO_ADJ), ...patch } }));

  return (
    <>
      <style>{`@media print { @page { size: A5 portrait; margin: 9mm; } }`}</style>
      <div className="no-print flex flex-col gap-5">
        <PageHead eyebrow={`Periode gajian ${CYCLE_LABEL[data.cycle].toLowerCase()}`} title="Gaji dan komisi">
          <div className="flex items-center gap-1 rounded-[14px] border border-line bg-card p-1">
            <button type="button" onClick={() => setOffset(offset + 1)} className="grid size-10 place-items-center rounded-[10px] hover:bg-soft" aria-label="Periode sebelumnya">
              <Icon name="back" />
            </button>
            <span className="min-w-[176px] px-1 text-center text-sm font-semibold">{offset === 0 ? "Periode ini" : offset === 1 ? "Periode lalu" : `${offset} periode lalu`}</span>
            <button type="button" onClick={() => setOffset(Math.max(0, offset - 1))} disabled={offset === 0} className="grid size-10 place-items-center rounded-[10px] hover:bg-soft disabled:opacity-30" aria-label="Periode berikutnya">
              <Icon name="chevron" />
            </button>
          </div>
          {slips.length > 0 && (
            <Button onClick={() => setPrintIds(slips.map((s) => s.id))}>
              <Icon name="print" />
              Cetak semua slip
            </Button>
          )}
        </PageHead>

        <Card className="flex flex-col gap-4" delay={30} aria-label="Ringkasan gaji">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-cond text-2xl font-bold">{label}</p>
            {done ? <Chip tone="ok">Dibayar {paidOn}</Chip> : notYet ? <Chip tone="warn" pulse>Periode berjalan, bisa dibayar mulai {dayShort(data.end)}</Chip> : <Chip tone="warn">Belum dibayar</Chip>}
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Fig k="Pegawai digaji" v={String(slips.length)} />
            <Fig k="Komisi jasa" v={rp(total.comm)} />
            <Fig k="Potongan dan kasbon" v={rp(total.cut)} />
            <Fig k={done ? "Sudah dibayar" : "Total dibayar"} v={rp(total.net)} strong />
          </div>
          {data.overlap && <p className="rounded-xl bg-warnbg px-3.5 py-2.5 text-sm font-semibold text-warn">Ada gaji lain yang sudah dibayar untuk sebagian tanggal ini ({dateIso(data.overlap.period_start)} sampai {dateIso(data.overlap.period_end)}). Hari gajian mungkin pernah diganti.</p>}
        </Card>

        {slips.length === 0 ? (
          <Card>
            <Empty title="Belum ada gaji di periode ini" action={owner ? <Link href="/pengguna/pegawai" className="font-semibold underline-offset-4 hover:underline">Atur pegawai dan gaji pokok</Link> : undefined}>
              Tambahkan pegawai beserta gaji pokoknya, atau tunggu nota lunas untuk komisi.
            </Empty>
          </Card>
        ) : (
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
            <Card className="overflow-hidden p-0 xl:w-[380px] xl:shrink-0" delay={60} aria-label="Daftar pegawai">
              <ul>
                {slips.map((l) => (
                  <li key={l.id} className="border-t border-line2 first:border-t-0">
                    <button type="button" onClick={() => setSel(l.id)} aria-pressed={sel === l.id} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors", sel === l.id ? "bg-[#fff8d9]" : "hover:bg-soft")}>
                      <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl font-cond text-lg font-bold", sel === l.id ? "bg-gear text-ink" : "bg-ink text-gear")}>{l.name.slice(0, 2).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{l.name}</span>
                        <span className="block truncate text-[13px] text-muted">
                          {l.position}
                          {l.takes_jobs ? `, ${l.jobs.length} motor` : ""}
                        </span>
                      </span>
                      <span className={cn("num shrink-0 text-xl", l.net < 0 && "text-bad")}>{rp(l.net)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {owner && !done && (
                <div className="flex flex-col gap-2 border-t border-line bg-soft px-4 py-4">
                  <Button variant="primary" size="lg" disabled={notYet || total.net <= 0 || !!negative || !!data.overlap} onClick={() => setConfirmPay(true)}>
                    Bayar gaji semua, catat ke biaya
                  </Button>
                  {notYet && <p className="text-sm text-muted">Bisa dibayar mulai {dayShort(data.end)}, supaya semua nota periode ini ikut terhitung.</p>}
                  {negative && <p className="text-sm font-semibold text-bad">Potongan {negative.name} melebihi gajinya.</p>}
                </div>
              )}
            </Card>

            {cur && (
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                {owner && !done && (
                  <Card className="flex flex-col gap-3" delay={80} aria-labelledby="adj">
                    <div>
                      <h2 id="adj" className="text-[17px] font-bold">
                        Bonus dan potongan {cur.name}
                      </h2>
                      <p className="text-[13px] text-muted">Hanya untuk periode ini. Kasbon sudah otomatis dipotong.</p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[160px_1fr]">
                      <Field label="Bonus" htmlFor="bb">
                        <Input id="bb" inputMode="numeric" value={adjs[cur.id]?.bonus ?? ""} onChange={(e) => setAdj(cur.id, { bonus: e.target.value })} placeholder="0" className="text-right" />
                      </Field>
                      <Field label="Keterangan bonus" htmlFor="bn">
                        <Input id="bn" value={adjs[cur.id]?.bonus_note ?? ""} onChange={(e) => setAdj(cur.id, { bonus_note: e.target.value })} placeholder="Misalnya lembur Minggu atau target tercapai" />
                      </Field>
                      <Field label="Potongan lain" htmlFor="dd">
                        <Input id="dd" inputMode="numeric" value={adjs[cur.id]?.deduction ?? ""} onChange={(e) => setAdj(cur.id, { deduction: e.target.value })} placeholder="0" className="text-right" />
                      </Field>
                      <Field label="Keterangan potongan" htmlFor="dn">
                        <Input id="dn" value={adjs[cur.id]?.deduction_note ?? ""} onChange={(e) => setAdj(cur.id, { deduction_note: e.target.value })} placeholder="Misalnya ganti barang rusak" />
                      </Field>
                    </div>
                  </Card>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[17px] font-bold">Slip gaji {cur.name}</h2>
                  <Button variant="dark" onClick={() => setPrintIds([cur.id])}>
                    <Icon name="print" />
                    Cetak slip {cur.name}
                  </Button>
                </div>
                <div className="overflow-x-auto rounded-[20px] border border-line bg-[#e9eae6] p-3 sm:p-6">
                  <div className="mx-auto w-[560px] max-w-none rounded-md bg-white p-7 shadow-[0_14px_34px_-22px_rgba(22,24,27,.55)]">
                    <Slip s={cur} shop={data.shop} label={label} paidOn={paidOn} />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <Card className="flex flex-col gap-4" delay={120}>
          <Seg
            label="Bagian"
            value={tab}
            onChange={setTab}
            className="self-start"
            options={[
              { value: "kasbon", label: "Kasbon" },
              { value: "riwayat", label: "Riwayat gaji" },
              { value: "aturan", label: "Aturan gaji" },
            ]}
          />
          {tab === "kasbon" && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted">Kasbon dipotong otomatis di gaji periode berikutnya.</p>
                <Button size="sm" onClick={() => setAdvOpen(true)}>
                  <Icon name="plus" size={16} strokeWidth={2.4} />
                  Catat kasbon
                </Button>
              </div>
              {data.adv.filter((a) => !a.payroll_id).length === 0 && <p className="py-2 text-sm text-muted">Tidak ada kasbon yang belum dipotong.</p>}
              {data.adv
                .filter((a) => !a.payroll_id)
                .map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 border-t border-line2 pt-2.5">
                    <span>
                      <strong className="block">{data.mechs.find((m) => m.id === a.mechanic_id)?.name}</strong>
                      <span className="text-[13px] text-muted">
                        {dateIso(a.given_on)}
                        {a.note ? `, ${a.note}` : ""}
                        {a.from_drawer ? ", diambil dari laci" : ""}
                      </span>
                    </span>
                    <strong className="num text-lg">{rp(a.amount)}</strong>
                  </div>
                ))}
            </div>
          )}
          {tab === "riwayat" && (
            <div className="flex flex-col">
              {data.payrolls.length === 0 && <p className="py-2 text-sm text-muted">Belum ada gaji yang dibayar lewat aplikasi.</p>}
              {data.payrolls.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 border-t border-line2 py-2.5 first:border-t-0">
                  <span>
                    <strong className="block">
                      {dayShort(fromIso(p.period_start))} sampai {dayShort(fromIso(p.period_end))} {fromIso(p.period_end).getFullYear()}
                    </strong>
                    <span className="text-[13px] text-muted">
                      Dibayar {dateShort(p.paid_at)}, kotor {rp(p.gross)}, potongan {rp(p.advances + (p.deductions ?? 0))}
                    </span>
                  </span>
                  <span className="num text-lg">{rp(p.paid)}</span>
                </div>
              ))}
            </div>
          )}
          {tab === "aturan" && <Rules cycle={data.cycle} mechs={data.mechs} owner={owner} onSaved={reload} />}
        </Card>
      </div>

      <div className="hidden print:block">
        {slips
          .filter((s) => printIds.includes(s.id))
          .map((s, i, arr) => (
            <div key={s.id} style={{ breakAfter: i < arr.length - 1 ? "page" : "auto" }}>
              <Slip s={s} shop={data.shop} label={label} paidOn={paidOn} />
            </div>
          ))}
      </div>

      <Dialog
        open={confirmPay}
        onOpenChange={setConfirmPay}
        title={`Bayar gaji ${label}?`}
        description={`${slips.length} pegawai menerima total ${rp(total.net)}. Biaya gaji ${rp(total.gross - slips.reduce((s, l) => s + l.deduction, 0))} dicatat di Biaya dan modal, kasbon ditandai lunas.`}
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirmPay(false)}>Tidak jadi</Button>
          <Button variant="primary" busy={paying} onClick={pay}>
            Ya, bayar
          </Button>
        </div>
      </Dialog>

      {advOpen && <AdvanceDialog mechs={data.mechs.filter((m) => m.active)} onClose={() => setAdvOpen(false)} onSaved={reload} />}
    </>
  );
}

function Fig({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-sm text-muted">{k}</p>
      <p className={cn("num mt-1 leading-none", strong ? "text-[34px]" : "text-[28px]")}>{v}</p>
    </div>
  );
}

/** One payslip, the same on screen and on paper. */
function Slip({ s, shop, label, paidOn }: { s: SlipData; shop: Shop | null; label: string; paidOn: string | null }) {
  const earn: [string, number, string?][] = [
    ["Gaji pokok", s.base],
    ...(s.allowance ? ([["Tunjangan tetap", s.allowance]] as [string, number][]) : []),
    ...(s.takes_jobs ? ([[`Komisi jasa ${s.pct}%`, s.comm, `dari jasa ${rp(s.jasa)}`]] as [string, number, string][]) : []),
    ...(s.bonus ? ([["Bonus", s.bonus, s.bonus_note]] as [string, number, string][]) : []),
  ];
  const cut: [string, number, string?][] = [
    ...s.advances.map((a) => ["Kasbon", a.amount, `${dateIso(a.date)}${a.note ? `, ${a.note}` : ""}`] as [string, number, string]),
    ...(s.deduction ? ([["Potongan lain", s.deduction, s.deduction_note]] as [string, number, string][]) : []),
  ];
  return (
    <article className="flex flex-col gap-4 text-[12.5px] leading-[17px] text-ink">
      <header className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3">
        <div className="flex items-center gap-3">
          <ShopLogo size={46} url={shop?.logo_url ?? null} rounded="rounded-[10px]" />
          <div>
            <p className="font-cond text-[22px] font-bold uppercase leading-none tracking-[.04em]">{shop?.shop_name || "Bengkel"}</p>
            {shop?.address && <p className="mt-1 max-w-[260px] text-[11px] leading-[14px] text-[#3c4046]">{shop.address}</p>}
            {shop?.phone && <p className="text-[11px] text-[#3c4046]">WA {shop.phone}</p>}
          </div>
        </div>
        <div className="text-right">
          <p className="font-cond text-[20px] font-bold tracking-[.12em]">SLIP GAJI</p>
          <p className="text-[11px]">Periode {label}</p>
          <p className="text-[11px]">{paidOn ? `Dibayar ${paidOn}` : "Belum dibayar"}</p>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
        <Kv k="Nama" v={s.name} />
        <Kv k="Jabatan" v={s.position} />
        {s.phone && <Kv k="Nomor HP" v={s.phone} />}
        {s.takes_jobs && <Kv k="Motor dikerjakan" v={`${s.jobs.length} motor`} />}
      </dl>

      <div className="grid grid-cols-2 gap-5">
        <section>
          <p className="border-b border-ink pb-1 text-[11px] font-bold tracking-[.14em]">PENDAPATAN</p>
          {earn.map(([k, v, note], i) => (
            <Money key={i} k={k} v={v} note={note} />
          ))}
          <div className="mt-1 flex justify-between border-t border-ink pt-1 font-bold">
            <span>Total pendapatan</span>
            <span>{num(s.gross)}</span>
          </div>
        </section>
        <section>
          <p className="border-b border-ink pb-1 text-[11px] font-bold tracking-[.14em]">POTONGAN</p>
          {cut.length === 0 && <p className="py-1.5 text-[#55595f]">Tidak ada potongan</p>}
          {cut.map(([k, v, note], i) => (
            <Money key={i} k={k} v={v} note={note} />
          ))}
          <div className="mt-1 flex justify-between border-t border-ink pt-1 font-bold">
            <span>Total potongan</span>
            <span>{num(s.cut)}</span>
          </div>
        </section>
      </div>

      <div className="rounded-md border-2 border-ink px-4 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] font-bold tracking-[.1em]">GAJI BERSIH DITERIMA</span>
          <span className="font-cond text-[28px] font-bold leading-none">{rp(s.net)}</span>
        </div>
        <p className="mt-1 italic">Terbilang: {terbilang(s.net)}</p>
      </div>

      {s.takes_jobs && s.jobs.length > 0 && (
        <section>
          <p className="border-b border-ink pb-1 text-[11px] font-bold tracking-[.14em]">RINCIAN JASA YANG DIKERJAKAN</p>
          <table className="w-full text-[11.5px]">
            <tbody>
              {s.jobs.map((j) => (
                <tr key={j.number} className="border-b border-dashed border-[#c9cac4]">
                  <td className="py-0.5 pr-2">{j.date ? dateShort(j.date) : ""}</td>
                  <td className="py-0.5 pr-2">{j.number}</td>
                  <td className="py-0.5 pr-2">{j.plate}</td>
                  <td className="py-0.5 text-right">{num(j.jasa)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="mt-2 grid grid-cols-2 gap-10 text-center">
        <div>
          <p>Diterima oleh,</p>
          <div className="h-14" />
          <p className="border-t border-ink pt-1 font-semibold">{s.name}</p>
        </div>
        <div>
          <p>Disetujui,</p>
          <div className="h-14" />
          <p className="border-t border-ink pt-1 font-semibold">{shop?.shop_name || "Pemilik"}</p>
        </div>
      </footer>
    </article>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-[110px] shrink-0 text-[#55595f]">{k}</dt>
      <dd className="font-semibold">{v}</dd>
    </div>
  );
}

function Money({ k, v, note }: { k: string; v: number; note?: string }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <span className="min-w-0">
        {k}
        {note && <span className="block text-[11px] text-[#55595f]">{note}</span>}
      </span>
      <span className="shrink-0">{num(v)}</span>
    </div>
  );
}

function Rules({ cycle, mechs, owner, onSaved }: { cycle: Cycle; mechs: Mechanic[]; owner: boolean; onSaved: () => Promise<void> }) {
  const [c, setC] = useState<Cycle>(cycle);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await sb().from("settings").update({ pay_cycle: c }).gte("id", 0);
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success("Hari gajian disimpan");
    await onSaved();
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table className="tbl min-w-[560px]">
          <thead>
            <tr>
              <th scope="col">Pegawai</th>
              <th scope="col" className="r">
                Gaji pokok
              </th>
              <th scope="col" className="r">
                Tunjangan
              </th>
              <th scope="col" className="r">
                Komisi jasa
              </th>
            </tr>
          </thead>
          <tbody>
            {mechs
              .filter((m) => m.active)
              .map((m) => (
                <tr key={m.id}>
                  <td className="font-semibold">
                    {m.name}
                    <span className="block text-[13px] font-normal text-muted">{m.position}</span>
                  </td>
                  <td className="r">{rp(m.base_pay)}</td>
                  <td className="r">{rp(m.allowance)}</td>
                  <td className="r">{m.takes_jobs ? `${Number(m.commission_pct)}%` : "Tidak ada"}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {owner && (
        <Link href="/pengguna/pegawai" className="self-start text-sm font-semibold underline-offset-4 hover:underline">
          Ubah gaji pokok, tunjangan, dan komisi di menu Pegawai
        </Link>
      )}
      {owner && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Hari gajian" htmlFor="cyc" className="min-w-[280px]">
            <Select id="cyc" value={c} onChange={(e) => setC(e.target.value as Cycle)}>
              <option value="sabtu">Sabtu (minggu Minggu sampai Sabtu)</option>
              <option value="jumat">Jumat (minggu Sabtu sampai Jumat)</option>
              <option value="akhir_bulan">Akhir bulan</option>
            </Select>
          </Field>
          <Button busy={busy} disabled={c === cycle} onClick={save}>
            Simpan hari gajian
          </Button>
        </div>
      )}
      <p className="text-sm text-muted">Komisi dihitung dari jasa di nota yang sudah lunas. Suku cadang tidak dihitung.</p>
    </div>
  );
}

function AdvanceDialog({ mechs, onClose, onSaved }: { mechs: Mechanic[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ mech: "", amount: "", note: "", drawer: true });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseRp(f.amount);
    if (!f.mech || !amount) return toast.error("Pilih pegawai dan isi jumlah");
    setBusy(true);
    const { error } = await sb().from("mechanic_advances").insert({ mechanic_id: f.mech, amount, note: f.note.trim() || null, from_drawer: f.drawer, created_by: profile?.id });
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success("Kasbon dicatat, dipotong di gaji berikutnya");
    await onSaved();
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Catat kasbon" description="Dipotong otomatis dari gaji periode berikutnya.">
      <form className="flex flex-col gap-3" onSubmit={save}>
        <Field label="Pegawai" htmlFor="am">
          <Select id="am" value={f.mech} onChange={(e) => setF({ ...f, mech: e.target.value })}>
            <option value="">Pilih pegawai</option>
            {mechs.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}, {m.position}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Jumlah" htmlFor="aa">
          <Input id="aa" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="text-right font-semibold" />
        </Field>
        <Field label="Keterangan" htmlFor="an">
          <Input id="an" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Boleh kosong" />
        </Field>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" className="mt-0.5 size-5 accent-[#16181b]" checked={f.drawer} onChange={(e) => setF({ ...f, drawer: e.target.checked })} />
          Diambil dari laci kasir hari ini
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            Simpan kasbon
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
