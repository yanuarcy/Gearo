"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Dialog, ErrorNote, Field, Input, Textarea, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { usePin } from "@/components/pin";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { useShop } from "@/lib/shop";
import { sb, errText } from "@/lib/supabase";
import { rp, num, parseRp, isoDate, dayLong, time, startOfToday, addDays, dateIso, waLink, dateTime } from "@/lib/format";
import { itemsTotal, woTax, type CashClosing, type Payment, type WorkOrder } from "@/lib/types";

const DENOMS = [100000, 50000, 20000, 10000, 5000, 2000, 1000];

interface InItem {
  at: string;
  amount: number;
  number: string;
  who: string;
  plate: string | null;
  piutang: boolean;
  id: string;
}
interface OutItem {
  kind: "Biaya" | "Kasbon" | "Belanja";
  label: string;
  amount: number;
  at: string;
}
interface Drawer {
  opening: number;
  opening_src: "tutup" | "pengaturan";
  cash_in: number;
  cash_in_count: number;
  cash_out: number;
  expected: number;
  in_items: InItem[];
  out_items: OutItem[];
}

export default function TutupKasir() {
  const { profile } = useAuth();
  const { shop } = useShop();
  const need = usePin();
  const owner = can.owner(profile);
  const today = isoDate();

  const { data, loading, error, reload } = useLoad(async () => {
    const from = startOfToday().toISOString();
    const to = addDays(startOfToday(), 1).toISOString();
    const [drawer, closing, pays, wos, open, st, hist] = await Promise.all([
      sb().rpc("drawer_status", { p_date: today }),
      sb().from("cash_closings").select("*").eq("closed_on", today).maybeSingle(),
      sb().from("payments").select("amount,method,work_order_id,paid_at,work_orders(number)").gte("paid_at", from).lt("paid_at", to),
      sb().from("work_orders").select("id,discount,tax_rate,tax_inclusive,work_order_items(kind,qty,unit_price)").in("status", ["lunas", "piutang"]).gte("closed_at", from).lt("closed_at", to),
      sb().from("work_orders").select("id", { count: "exact", head: true }).in("status", ["cek", "menunggu_setuju", "dikerjakan", "selesai"]),
      sb().from("settings").select("opening_float,owner_wa").order("id").limit(1).maybeSingle(),
      sb().from("cash_closings").select("*").order("closed_on", { ascending: false }).limit(8),
    ]);
    const d = must(drawer) as unknown as Drawer;
    return {
      drawer: { ...d, in_items: d.in_items ?? [], out_items: d.out_items ?? [] },
      closing: (closing.data as CashClosing | null) ?? null,
      pays: must(pays) as unknown as (Pick<Payment, "amount" | "method" | "work_order_id" | "paid_at"> & { work_orders: { number: string } | null })[],
      wos: must(wos) as unknown as WorkOrder[],
      inShop: open.count ?? 0,
      settings: (st.data as { opening_float: number; owner_wa: string | null } | null) ?? null,
      hist: (must(hist) as CashClosing[]).filter((h) => h.closed_on !== today).slice(0, 7),
    };
  });

  const [counts, setCounts] = useState<Record<string, string>>({});
  const [coins, setCoins] = useState("");
  const [note, setNote] = useState("");
  const [keep, setKeep] = useState("");
  const keepTouched = useRef(false);
  const [tfOk, setTfOk] = useState(false);
  const [qrOk, setQrOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reopen, setReopen] = useState(false);

  // Fill the float suggestion once; after that the field belongs to the cashier, even when emptied.
  useEffect(() => {
    if (data && !keepTouched.current) setKeep(num(data.drawer.opening || data.settings?.opening_float || 0));
  }, [data]);

  const counted = useMemo(() => DENOMS.reduce((s, d) => s + d * (parseInt(counts[d] || "0", 10) || 0), 0) + parseRp(coins), [counts, coins]);

  if (loading && !data) return <GearLoader label="Menghitung laci" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const d = data.drawer;
  const c = data.closing;
  const byMethod = (m: string) => data.pays.filter((p) => p.method === m);
  const tf = byMethod("transfer");
  const qr = byMethod("qris");
  const tfSum = tf.reduce((s, p) => s + p.amount, 0);
  const qrSum = qr.reduce((s, p) => s + p.amount, 0);
  const jasa = data.wos.reduce((s, w) => s + itemsTotal(w.work_order_items, "jasa"), 0);
  const part = data.wos.reduce((s, w) => s + itemsTotal(w.work_order_items, "part"), 0);
  const tax = data.wos.reduce((s, w) => s + woTax(w), 0);
  const expected = c ? c.expected : d.expected;
  const countedV = c ? c.counted : counted;
  const diff = countedV - expected;
  const keepV = c ? c.keep_float : parseRp(keep);
  const deposit = Math.max(0, countedV - keepV);
  const untouched = !c && counted === 0;
  const keepTooBig = !c && keepV > counted && counted > 0;

  const recapLines: [string, string][] = [
    ["Modal laci pagi", rp(c ? c.opening : d.opening)],
    ["Masuk tunai", rp(c ? c.cash_in : d.cash_in)],
    ["Keluar dari laci", rp(c ? c.cash_out : d.cash_out)],
    ["Seharusnya ada", rp(expected)],
    ["Uang dihitung", rp(countedV)],
    ["Selisih", diff === 0 ? "Pas" : `${diff < 0 ? "Kurang" : "Lebih"} ${rp(Math.abs(diff))}`],
    ["Transfer", rp(tfSum)],
    ["QRIS", rp(qrSum)],
    ["Disetor ke pemilik", rp(deposit)],
    ["Modal laci besok", rp(keepV)],
  ];

  const recapText = () =>
    [
      `Rekap kasir ${shop.shop_name}, ${dayLong()}`,
      `Nota selesai: ${data.wos.length}`,
      `Jasa servis: ${rp(jasa)}`,
      `Suku cadang: ${rp(part)}`,
      tax > 0 ? `PPN dipungut: ${rp(tax)}` : "",
      ...recapLines.map(([a, b]) => `${a}: ${b}`),
      (c?.note ?? note) ? `Catatan: ${c?.note ?? note}` : "",
      `Motor masih di bengkel: ${data.inShop}`,
    ]
      .filter(Boolean)
      .join("\n");

  async function close() {
    if (diff !== 0 && !note.trim()) return toast.error("Isi catatan selisih supaya pemilik tahu sebabnya");
    if (keepV > counted) return toast.error("Modal laci besok lebih besar dari uang yang dihitung");
    if (!(await need("close", "tutup kasir"))) return;
    setBusy(true);
    const { error: err } = await sb().rpc("close_cash", {
      p_date: today,
      p_counted: counted,
      p_denoms: { ...Object.fromEntries(DENOMS.map((x) => [x, parseInt(counts[x] || "0", 10) || 0])), coins: parseRp(coins) },
      p_note: note,
      p_keep: keepV,
      p_summary: { nota: data!.wos.length, jasa, part, tax, transfer: tfSum, qris: qrSum, in_shop: data!.inShop },
    });
    setBusy(false);
    if (err) return toast.error(errText(err));
    toast.success("Kasir ditutup");
    await reload();
    setTimeout(() => window.print(), 300);
  }

  async function doReopen() {
    if (!c) return;
    const { error: err } = await sb().from("cash_closings").delete().eq("id", c.id);
    setReopen(false);
    if (err) return toast.error(errText(err));
    toast.success("Tutup kasir dibuka lagi");
    void reload();
  }

  const step = c ? 5 : untouched ? 2 : 3;

  return (
    <>
      <style>{`@media print { @page { size: 80mm auto; margin: 0; } }`}</style>
      <div className="no-print flex flex-col gap-5">
        <PageHead eyebrow={`${dayLong()}, kasir ${profile?.full_name ?? ""}`} title="Tutup kasir">
          <Chip tone={c ? "ok" : "warn"} pulse={!c}>
            {c ? `Ditutup ${time(c.closed_at)}` : "Belum ditutup hari ini"}
          </Chip>
        </PageHead>

        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Langkah tutup kasir">
          {["Cek uang seharusnya", "Hitung uang fisik", "Cocokkan non-tunai", "Setor dan tutup"].map((t, i) => (
            <li key={t} className={cn("flex items-center gap-2.5 rounded-2xl border px-3 py-2.5", i + 1 < step ? "border-[#bfe0cb] bg-okbg" : i + 1 === step ? "border-gear bg-[#fff8d9]" : "border-line bg-card")}>
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full font-cond text-sm font-bold", i + 1 < step ? "bg-ok text-white" : i + 1 === step ? "bg-gear text-ink" : "bg-greybg text-muted")}>
                {i + 1 < step ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
              </span>
              <span className="text-sm font-semibold leading-tight">{t}</span>
            </li>
          ))}
        </ol>

        <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
          <div className="flex min-w-0 flex-col gap-5 xl:flex-[1.35]">
            <Card className="flex flex-col gap-1" delay={40} aria-labelledby="laci">
              <div className="mb-2">
                <h2 id="laci" className="text-[17px] font-bold">
                  1. Uang yang seharusnya ada di laci
                </h2>
                <p className="text-[13px] text-muted">Tekan baris untuk melihat rinciannya</p>
              </div>
              <Expand
                title="Modal laci pagi ini"
                hint={d.opening_src === "tutup" ? "Sisa modal dari tutup kasir sebelumnya" : "Dari Pengaturan bengkel, karena belum pernah tutup kasir"}
                value={rp(c ? c.opening : d.opening)}
              />
              <Expand title={`Masuk tunai (${d.in_items.length} pembayaran)`} hint="Pembayaran tunai hari ini, termasuk uang muka dan cicilan piutang" value={`+ ${rp(c ? c.cash_in : d.cash_in)}`} tone="ok" open={d.in_items.length > 0 && d.in_items.length <= 6}>
                {d.in_items.length === 0 ? (
                  <p className="py-2 text-sm text-muted">Belum ada pembayaran tunai hari ini.</p>
                ) : (
                  d.in_items.map((x, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="num w-11 shrink-0 text-muted">{time(x.at)}</span>
                        <Link href={`/servis/${x.id}`} className="min-w-0 truncate underline-offset-4 hover:underline">
                          {x.number}, {x.who}
                        </Link>
                        {x.piutang && <Chip tone="gear" className="text-xs">Cicilan piutang</Chip>}
                      </span>
                      <span className="num shrink-0 text-lg">{rp(x.amount)}</span>
                    </div>
                  ))
                )}
              </Expand>
              <Expand title={`Keluar dari laci (${d.out_items.length})`} hint="Biaya, kasbon, dan belanja yang dicentang diambil dari laci kasir" value={`- ${rp(c ? c.cash_out : d.cash_out)}`} tone="bad" open={d.out_items.length > 0 && d.out_items.length <= 6}>
                {d.out_items.length === 0 ? (
                  <p className="py-2 text-sm text-muted">Tidak ada uang yang diambil dari laci hari ini.</p>
                ) : (
                  d.out_items.map((x, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="num w-11 shrink-0 text-muted">{time(x.at)}</span>
                        <Chip tone={x.kind === "Kasbon" ? "info" : x.kind === "Belanja" ? "grey" : "warn"} className="text-xs">
                          {x.kind}
                        </Chip>
                        <span className="min-w-0 truncate">{x.label}</span>
                      </span>
                      <span className="num shrink-0 text-lg">{rp(x.amount)}</span>
                    </div>
                  ))
                )}
                <p className="pt-1 text-xs text-muted">
                  Salah centang? Perbaiki di{" "}
                  <Link href="/biaya" className="font-semibold underline-offset-4 hover:underline">
                    Biaya
                  </Link>
                  ,{" "}
                  <Link href="/gaji" className="font-semibold underline-offset-4 hover:underline">
                    kasbon
                  </Link>
                  , atau{" "}
                  <Link href="/belanja" className="font-semibold underline-offset-4 hover:underline">
                    Belanja
                  </Link>
                  .
                </p>
              </Expand>
              <div className="mt-1 flex items-baseline justify-between gap-3 border-t-2 border-ink pt-3">
                <span className="font-bold">Seharusnya ada di laci</span>
                <span className="num text-[34px] leading-none">{rp(expected)}</span>
              </div>
            </Card>

            <Card className="flex flex-col gap-3" delay={70} aria-labelledby="hitung">
              <div>
                <h2 id="hitung" className="text-[17px] font-bold">
                  2. Hitung uang fisik
                </h2>
                <p className="text-[13px] text-muted">Isi jumlah lembar, aplikasi yang menjumlahkan</p>
              </div>
              {!c && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DENOMS.map((x) => {
                    const n = parseInt(counts[x] || "0", 10) || 0;
                    return (
                      <div key={x} className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-1.5", n ? "border-[#c9cac4] bg-soft" : "border-line2")}>
                        <span className="w-[78px] shrink-0 font-semibold">{rp(x)}</span>
                        <button type="button" className="grid size-10 place-items-center rounded-lg border border-line bg-card text-lg font-bold disabled:opacity-40" disabled={n === 0} onClick={() => setCounts({ ...counts, [x]: String(Math.max(0, n - 1)) })} aria-label={`Kurangi lembar ${rp(x)}`}>
                          -
                        </button>
                        <Input
                          inputMode="numeric"
                          aria-label={`Lembar ${rp(x)}`}
                          value={counts[x] ?? ""}
                          onChange={(e) => setCounts({ ...counts, [x]: e.target.value.replace(/\D/g, "") })}
                          className="min-h-10 w-14 px-1 text-center"
                          placeholder="0"
                        />
                        <button type="button" className="grid size-10 place-items-center rounded-lg border border-line bg-card text-lg font-bold" onClick={() => setCounts({ ...counts, [x]: String(n + 1) })} aria-label={`Tambah lembar ${rp(x)}`}>
                          +
                        </button>
                        <span className="ml-auto text-right text-sm text-muted">{n ? rp(x * n) : ""}</span>
                      </div>
                    );
                  })}
                  <label className="flex items-center gap-2.5 rounded-xl border border-line2 px-2.5 py-1.5">
                    <span className="shrink-0 font-semibold">Koin (nominal)</span>
                    <Input inputMode="numeric" aria-label="Nominal koin" value={coins} onChange={(e) => setCoins(e.target.value)} className="ml-auto min-h-10 w-28 text-right" placeholder="0" />
                  </label>
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex items-baseline justify-between gap-3 rounded-xl bg-soft px-3.5 py-3">
                  <span className="font-bold">Uang dihitung</span>
                  <span className="num text-[28px] leading-none">{rp(countedV)}</span>
                </div>
                <p className={cn("flex items-center rounded-xl px-3.5 py-3 font-semibold", untouched ? "bg-soft text-muted" : diff === 0 ? "bg-okbg text-ok" : "bg-badbg text-bad")} role="status">
                  {untouched ? "Selisih muncul setelah uang dihitung" : diff === 0 ? "Pas, tidak ada selisih" : `Selisih: ${diff < 0 ? "kurang" : "lebih"} ${rp(Math.abs(diff))}`}
                </p>
              </div>
              {c ? (
                c.note && <p className="text-sm">Catatan: {c.note}</p>
              ) : (
                diff !== 0 &&
                !untouched && (
                  <Field label="Catatan selisih" htmlFor="nt" hint="Wajib diisi supaya pemilik tahu sebabnya">
                    <Textarea id="nt" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misalnya kembalian salah ke pelanggan" />
                  </Field>
                )
              )}
            </Card>
          </div>

          <div className="flex min-w-0 flex-col gap-5 xl:flex-1">
            <Card className="flex flex-col gap-2.5" delay={90} aria-labelledby="non">
              <h2 id="non" className="text-[17px] font-bold">
                3. Cocokkan non-tunai
              </h2>
              <Check label={`Transfer (${new Set(tf.map((p) => p.work_order_id)).size} nota)`} sum={tfSum} hint="Cocokkan dengan mutasi rekening" ok={!!c || tfOk} onChange={setTfOk} disabled={!!c} list={tf.map((p) => `${time(p.paid_at)} ${p.work_orders?.number ?? ""}: ${rp(p.amount)}`)} />
              <Check label={`QRIS (${new Set(qr.map((p) => p.work_order_id)).size} nota)`} sum={qrSum} hint="Cocokkan dengan notifikasi QRIS" ok={!!c || qrOk} onChange={setQrOk} disabled={!!c} list={qr.map((p) => `${time(p.paid_at)} ${p.work_orders?.number ?? ""}: ${rp(p.amount)}`)} />
            </Card>

            <Card className="flex flex-col gap-3" delay={110} aria-labelledby="setor">
              <h2 id="setor" className="text-[17px] font-bold">
                4. Setor dan tutup
              </h2>
              <Field label="Sisakan di laci untuk modal besok" htmlFor="kp">
                <Input
                  id="kp"
                  inputMode="numeric"
                  value={c ? num(c.keep_float) : keep}
                  disabled={!!c}
                  onChange={(e) => {
                    keepTouched.current = true;
                    setKeep(e.target.value.replace(/[^\d.]/g, ""));
                  }}
                  onBlur={() => keep && setKeep(num(parseRp(keep)))}
                  className="text-right text-lg font-semibold"
                  placeholder="0"
                />
              </Field>
              {!c && (
                <div className="flex flex-wrap gap-1.5">
                  {[...new Set([data.settings?.opening_float ?? 0, d.opening, 0])].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        keepTouched.current = true;
                        setKeep(num(v));
                      }}
                      className="min-h-10 rounded-lg border border-line px-3 text-sm font-semibold hover:border-ink"
                    >
                      {v === 0 ? "Kosongkan laci" : rp(v)}
                    </button>
                  ))}
                </div>
              )}
              {keepTooBig && <p className="text-sm font-semibold text-bad">Lebih besar dari uang yang dihitung.</p>}
              <div className="flex items-baseline justify-between gap-3 border-t-2 border-ink pt-3">
                <span className="font-bold">Disetor ke pemilik</span>
                <span className="num text-[34px] leading-none">{rp(deposit)}</span>
              </div>
              {!c ? (
                <Button variant="primary" size="lg" busy={busy} disabled={(counted === 0 && d.expected > 0) || keepTooBig} onClick={close}>
                  <Icon name="print" />
                  Tutup kasir dan cetak rekap
                </Button>
              ) : (
                <Button variant="dark" onClick={() => window.print()}>
                  <Icon name="print" />
                  Cetak rekap lagi
                </Button>
              )}
              {data.settings?.owner_wa ? (
                <a href={waLink(data.settings.owner_wa, recapText())} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line font-semibold hover:border-ink">
                  <Icon name="chat" />
                  Kirim rekap ke WA pemilik
                </a>
              ) : (
                <p className="text-sm text-muted">Isi nomor WA pemilik di Pengaturan, Kasir dan pengingat, supaya rekap bisa dikirim.</p>
              )}
              {c && owner && (
                <Button variant="ghost" size="sm" onClick={() => setReopen(true)}>
                  Buka lagi tutup kasir hari ini
                </Button>
              )}
            </Card>

            <Card className="flex flex-col" delay={130} aria-labelledby="rekap">
              <h2 id="rekap" className="mb-1 text-[17px] font-bold">
                Rekap hari ini
              </h2>
              <dl>
                <Row a="Nota selesai" b={String(data.wos.length)} />
                <Row a="Jasa servis" b={rp(jasa)} />
                <Row a="Suku cadang" b={rp(part)} />
                {tax > 0 && <Row a="PPN dipungut" b={rp(tax)} />}
                <Row a="Motor masih di bengkel" b={String(data.inShop)} />
              </dl>
            </Card>

            {data.hist.length > 0 && (
              <Card className="flex flex-col" delay={150} aria-labelledby="hist">
                <h2 id="hist" className="mb-1 text-[17px] font-bold">
                  Tutup kasir sebelumnya
                </h2>
                {data.hist.map((h) => (
                  <div key={h.id} className="flex justify-between gap-3 border-t border-line2 py-2 first:border-t-0">
                    <span>
                      {dateIso(h.closed_on)}
                      <span className="block text-[13px] text-muted">Setor {rp(h.deposit)}</span>
                    </span>
                    <span className={cn("font-semibold", h.diff ? "text-bad" : "text-ok")}>{h.diff ? `Selisih ${rp(h.diff)}` : "Pas"}</span>
                  </div>
                ))}
              </Card>
            )}
          </div>
        </div>
      </div>

      <article className="mx-auto hidden w-[72mm] flex-col gap-1 bg-white pt-2 text-[12px] leading-[17px] text-ink print:flex">
        <p className="text-center font-cond text-[20px] font-bold uppercase tracking-[.06em]">{shop.shop_name}</p>
        <p className="text-center font-bold tracking-[.12em]">REKAP TUTUP KASIR</p>
        <p className="text-center">{dayLong()}</p>
        <p className="text-center">Kasir {profile?.full_name}</p>
        <div className="my-1 border-t border-dashed border-ink" />
        {recapLines.map(([a, b]) => (
          <div key={a} className="flex justify-between gap-2">
            <span>{a}</span>
            <span>{b}</span>
          </div>
        ))}
        <div className="my-1 border-t border-dashed border-ink" />
        <div className="flex justify-between gap-2">
          <span>Nota selesai</span>
          <span>{data.wos.length}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Jasa servis</span>
          <span>{rp(jasa)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Suku cadang</span>
          <span>{rp(part)}</span>
        </div>
        {(c?.note ?? note) && <p className="mt-1">Catatan: {c?.note ?? note}</p>}
        <div className="mt-6 grid grid-cols-2 gap-4 text-center">
          <span className="border-t border-ink pt-1">Kasir</span>
          <span className="border-t border-ink pt-1">Pemilik</span>
        </div>
        <p className="mt-2 text-center text-[10px]">Dicetak {dateTime(new Date().toISOString())}</p>
      </article>

      <Dialog open={reopen} onOpenChange={setReopen} title="Buka lagi tutup kasir?" description="Catatan tutup kasir hari ini dihapus, lalu kasir bisa menghitung ulang.">
        <div className="flex justify-end gap-2">
          <Button onClick={() => setReopen(false)}>Tidak jadi</Button>
          <Button variant="danger" onClick={doReopen}>
            Buka lagi
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function Expand({ title, hint, value, tone, children, open }: { title: string; hint: string; value: string; tone?: "ok" | "bad"; children?: ReactNode; open?: boolean }) {
  const [on, setOn] = useState(!!open);
  const body = !!children;
  return (
    <div className="border-t border-line2 first:border-t-0">
      <button type="button" disabled={!body} onClick={() => setOn(!on)} aria-expanded={body ? on : undefined} className="flex w-full items-center justify-between gap-3 py-2.5 text-left disabled:cursor-default">
        <span className="flex min-w-0 items-start gap-2">
          {body && <Icon name="chevron" size={16} className={cn("mt-1 shrink-0 text-muted transition-transform", on && "rotate-90")} />}
          <span className="min-w-0">
            <span className="block text-[15px] text-[#26292d]">{title}</span>
            <span className="block text-[13px] text-muted">{hint}</span>
          </span>
        </span>
        <span className={cn("num shrink-0 text-xl", tone === "ok" && "text-ok", tone === "bad" && "text-bad")}>{value}</span>
      </button>
      {body && on && <div className="mb-2 ml-6 rounded-xl bg-soft px-3.5 py-1.5">{children}</div>}
    </div>
  );
}

function Row({ a, b }: { a: string; b: string }) {
  return (
    <div className="flex justify-between gap-3 border-t border-line2 py-2.5 first:border-t-0">
      <dt className="text-[#4a4e54]">{a}</dt>
      <dd className="num text-lg">{b}</dd>
    </div>
  );
}

function Check({ label, sum, hint, ok, onChange, disabled, list }: { label: string; sum: number; hint: string; ok: boolean; onChange: (v: boolean) => void; disabled: boolean; list: string[] }) {
  return (
    <label className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3", ok ? "border-[#bfe0cb] bg-okbg" : "border-line2")}>
      <input type="checkbox" className="mt-1 size-5 accent-[#1f7a45]" checked={ok} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2">
          <strong>{label}</strong>
          <span className="num text-lg">{rp(sum)}</span>
        </span>
        <span className="text-sm text-muted">{hint}</span>
        {list.length > 0 && (
          <span className="mt-1.5 flex flex-col text-[13px] text-[#4a4e54]">
            {list.map((t, i) => (
              <span key={i}>{t}</span>
            ))}
          </span>
        )}
      </span>
    </label>
  );
}
