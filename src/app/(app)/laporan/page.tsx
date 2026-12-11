"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHead } from "@/components/page-head";
import { Button, Card, Empty, ErrorNote, Pills, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { DayBars, type DayBar } from "@/components/day-bars";
import { useLoad, must } from "@/lib/use-load";
import { sb } from "@/lib/supabase";
import { rp, num, isoDate, addDays, startOfToday, dayShort, dayLong, monthLong } from "@/lib/format";
import { PAY_LABEL, woTax, type Payment, type PayMethod, type WorkOrder } from "@/lib/types";

type P = "today" | "7" | "month" | "last";

function range(p: P) {
  const t = startOfToday();
  if (p === "today") return { start: t, end: t, label: "hari ini" };
  if (p === "7") return { start: addDays(t, -6), end: t, label: "7 hari terakhir" };
  if (p === "month") return { start: new Date(t.getFullYear(), t.getMonth(), 1), end: t, label: monthLong(t) };
  const s = new Date(t.getFullYear(), t.getMonth() - 1, 1);
  return { start: s, end: new Date(t.getFullYear(), t.getMonth(), 0), label: monthLong(s) };
}

type Wo = WorkOrder & { mechanics: { name: string } | null };

export default function Laporan() {
  const [p, setP] = useState<P>("month");
  const [asTable, setAsTable] = useState(false);
  const r = range(p);

  const { data, loading, error, reload } = useLoad(async () => {
    const from = r.start.toISOString();
    const to = addDays(r.end, 1).toISOString();
    const [wos, pays, ex] = await Promise.all([
      sb()
        .from("work_orders")
        .select("id,discount,tax_rate,tax_inclusive,closed_at,mechanic_id,mechanics(name),work_order_items(kind,name,qty,unit_price,unit_cost)")
        .in("status", ["lunas", "piutang"])
        .gte("closed_at", from)
        .lt("closed_at", to),
      sb().from("payments").select("amount,method,work_order_id").gte("paid_at", from).lt("paid_at", to),
      sb().from("expenses").select("amount,category").gte("spent_on", isoDate(r.start)).lte("spent_on", isoDate(r.end)),
    ]);
    return {
      wos: must(wos) as unknown as Wo[],
      pays: must(pays) as Pick<Payment, "amount" | "method" | "work_order_id">[],
      ex: must(ex) as { amount: number; category: string }[],
    };
  }, [p]);

  const v = useMemo(() => {
    if (!data) return null;
    let jasa = 0, part = 0, hpp = 0, disc = 0, tax = 0, taxIncl = 0;
    const svc = new Map<string, { n: number; rev: number }>();
    const prt = new Map<string, { n: number; gain: number }>();
    const mech = new Map<string, { motors: number; jasa: number }>();
    const perDay = new Map<string, { jasa: number; part: number }>();
    for (const w of data.wos) {
      const day = isoDate(new Date(w.closed_at!));
      const d = perDay.get(day) ?? { jasa: 0, part: 0 };
      let wj = 0;
      for (const i of w.work_order_items ?? []) {
        const amt = i.qty * i.unit_price;
        if (i.kind === "jasa") {
          jasa += amt;
          wj += amt;
          d.jasa += amt;
          const s = svc.get(i.name) ?? { n: 0, rev: 0 };
          s.n += i.qty;
          s.rev += amt;
          svc.set(i.name, s);
        } else {
          part += amt;
          hpp += i.qty * i.unit_cost;
          d.part += amt;
          const s = prt.get(i.name) ?? { n: 0, gain: 0 };
          s.n += i.qty;
          s.gain += i.qty * (i.unit_price - i.unit_cost);
          prt.set(i.name, s);
        }
      }
      disc += w.discount ?? 0;
      const t = woTax(w);
      tax += t;
      if (w.tax_inclusive) taxIncl += t;
      perDay.set(day, d);
      const mn = w.mechanics?.name ?? "Tanpa mekanik";
      const m = mech.get(mn) ?? { motors: 0, jasa: 0 };
      m.motors += 1;
      m.jasa += wj;
      mech.set(mn, m);
    }
    const cost = data.ex.reduce((s, e) => s + e.amount, 0);
    const days: DayBar[] = [];
    for (let d = new Date(r.start); d <= r.end; d = addDays(d, 1)) {
      const k = isoDate(d);
      const x = perDay.get(k) ?? { jasa: 0, part: 0 };
      days.push({ key: k, label: String(d.getDate()), long: dayLong(d), jasa: x.jasa, part: x.part });
    }
    const byMethod = (["tunai", "transfer", "qris"] as PayMethod[]).map((m) => {
      const ps = data.pays.filter((x) => x.method === m);
      return { m, sum: ps.reduce((s, x) => s + x.amount, 0), n: new Set(ps.map((x) => x.work_order_id)).size };
    });
    return {
      jasa, part, hpp, gainPart: part - hpp, disc, cost, tax, taxIncl, net: jasa + part - hpp - disc - taxIncl - cost,
      days, byMethod, totalIn: byMethod.reduce((s, b) => s + b.sum, 0), notaCount: data.wos.length,
      svc: [...svc.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6),
      prt: [...prt.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6),
      mech: [...mech.entries()].sort((a, b) => b[1].jasa - a[1].jasa),
    };
  }, [data, r.start, r.end]);

  if (loading && !data) return <GearLoader label="Menyusun laporan" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data || !v) return null;

  return (
    <>
      <PageHead eyebrow={`Laporan ${r.label}, ${dayShort(r.start)} sampai ${dayShort(r.end)}`} title="Laporan">
        <Pills
          label="Periode laporan"
          value={p}
          onChange={setP}
          options={[
            { value: "today", label: "Hari ini" },
            { value: "7", label: "7 hari" },
            { value: "month", label: "Bulan ini" },
            { value: "last", label: "Bulan lalu" },
          ]}
        />
        <div className="no-print flex gap-2">
          <Button variant="ghost" onClick={() => void reload()}>
            Muat ulang
          </Button>
          <Button onClick={() => window.print()}>
            <Icon name="print" />
            Cetak laporan
          </Button>
        </div>
      </PageHead>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card className="flex flex-col" delay={40} aria-labelledby="laba">
          <h2 id="laba" className="mb-2 text-[17px] font-bold">
            Hitungan laba
          </h2>
          <Line a="Pendapatan jasa" b={rp(v.jasa)} />
          <Line a="Penjualan suku cadang" b={rp(v.part)} />
          <Line a="Dikurangi harga beli barang yang terjual" b={`(${rp(v.hpp)})`} muted />
          <Line a="Untung suku cadang" b={rp(v.gainPart)} strong />
          {v.disc > 0 && <Line a="Dikurangi potongan harga" b={`(${rp(v.disc)})`} muted />}
          {v.taxIncl > 0 && <Line a="Dikurangi PPN yang sudah termasuk di harga" b={`(${rp(v.taxIncl)})`} muted />}
          <Line a="Dikurangi biaya (gaji, sewa, listrik, lain-lain)" b={`(${rp(v.cost)})`} muted />
          <div className="mt-2 flex items-baseline justify-between gap-3 border-t-2 border-ink pt-3">
            <span className="text-[17px] font-bold">Laba bersih</span>
            <span className={cn("num text-[40px] leading-none", v.net < 0 ? "text-bad" : "text-ok")}>{rp(v.net)}</span>
          </div>
          <p className="mt-3 text-[13px] text-muted">
            Belanja barang ke supplier tidak langsung dihitung sebagai biaya. Yang dihitung adalah harga beli barang yang sudah terjual. Nota bayar nanti ikut dihitung saat motor diserahkan.
          </p>
          {v.tax > 0 && <p className="mt-2 text-[13px] font-semibold">PPN dipungut periode ini {rp(v.tax)}. Uang ini disetor ke negara, jadi tidak dihitung sebagai laba.</p>}
        </Card>
        <Card className="flex flex-col" delay={70} aria-labelledby="masuk">
          <h2 id="masuk" className="text-[17px] font-bold">
            Uang masuk per cara bayar
          </h2>
          <p className="mb-2 text-[13px] text-muted">Untuk mencocokkan laci kasir dan mutasi rekening</p>
          {v.byMethod.map((b) => (
            <Line key={b.m} a={`${PAY_LABEL[b.m]}${b.n ? ` (${b.n} nota)` : ""}`} b={rp(b.sum)} />
          ))}
          <div className="mt-2 flex items-baseline justify-between gap-3 border-t-2 border-ink pt-3">
            <span className="font-bold">Total</span>
            <span className="num text-[32px] leading-none">{rp(v.totalIn)}</span>
          </div>
          <p className="mt-3 text-[13px] text-muted">{v.notaCount} nota selesai di periode ini.</p>
        </Card>
      </div>

      <Card className="flex flex-col gap-3" delay={100} aria-labelledby="harian">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="harian" className="text-[17px] font-bold">
            Pendapatan per hari, {dayShort(r.start)} sampai {dayShort(r.end)}
          </h2>
          <Button size="sm" variant="ghost" className="no-print" onClick={() => setAsTable(!asTable)}>
            {asTable ? "Lihat grafik" : "Lihat tabel"}
          </Button>
        </div>
        {asTable ? (
          <div className="max-h-[360px] overflow-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">Tanggal</th>
                  <th scope="col" className="r">
                    Jasa
                  </th>
                  <th scope="col" className="r">
                    Suku cadang
                  </th>
                  <th scope="col" className="r">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {v.days.map((d) => (
                  <tr key={d.key}>
                    <td>{d.long}</td>
                    <td className="r">{rp(d.jasa)}</td>
                    <td className="r">{rp(d.part)}</td>
                    <td className="r font-semibold">{rp(d.jasa + d.part)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <DayBars days={v.days} />
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Rank
          title="Jasa paling sering"
          cols={["Jasa", "Kali", "Pendapatan"]}
          rows={v.svc.map(([n, s]) => [n, num(s.n), rp(s.rev)])}
          delay={130}
        />
        <Rank
          title="Barang paling laku"
          cols={["Barang", "Terjual", "Untung"]}
          rows={v.prt.map(([n, s]) => [n, num(s.n), rp(s.gain)])}
          delay={160}
        />
        <Rank
          title="Per mekanik"
          cols={["Mekanik", "Motor", "Jasa"]}
          rows={v.mech.map(([n, s]) => [n, num(s.motors), rp(s.jasa)])}
          delay={190}
          foot={
            <Link href="/gaji" className="text-sm font-semibold underline-offset-4 hover:underline">
              Gaji dan komisi
            </Link>
          }
        />
      </div>
    </>
  );
}

function Line({ a, b, muted, strong }: { a: string; b: string; muted?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line2 py-2.5 first-of-type:border-t-0">
      <span className={cn(muted && "text-muted", strong && "font-semibold")}>{a}</span>
      <span className={cn("num text-lg", muted && "text-muted")}>{b}</span>
    </div>
  );
}

function Rank({ title, cols, rows, delay, foot }: { title: string; cols: string[]; rows: string[][]; delay: number; foot?: React.ReactNode }) {
  return (
    <Card className="overflow-hidden p-0" delay={delay} aria-label={title}>
      <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
        <h2 className="text-[17px] font-bold">{title}</h2>
        {foot}
      </div>
      {rows.length === 0 ? (
        <Empty title="Belum ada data">Belum ada nota di periode ini.</Empty>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th key={c} scope="col" className={i ? "r" : ""}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                {r.map((c, i) => (
                  <td key={i} className={i ? "r" : "font-semibold"}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
