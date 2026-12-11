"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Empty, ErrorNote, Field, Input, Seg, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { sb, errText } from "@/lib/supabase";
import { rp, num, parseRp, isoDate, dateIso, dateShort, daysBetween, fromIso, waLink } from "@/lib/format";
import { PAY_LABEL, woTotal, paidSum, type PayMethod, type WorkOrder } from "@/lib/types";

interface Row {
  w: WorkOrder;
  total: number;
  paid: number;
  rest: number;
  late: number;
}

export default function Piutang() {
  const [sel, setSel] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PayMethod>("tunai");
  const [busy, setBusy] = useState(false);

  const { data, loading, error, reload } = useLoad(async () => {
    const [wos, buys, st] = await Promise.all([
      sb()
        .from("work_orders")
        .select("*, vehicles(plate,model), customers(name,phone), work_order_items(kind,qty,unit_price), payments(*)")
        .eq("status", "piutang")
        .order("due_date", { ascending: true }),
      sb().from("purchases").select("total,due_date,suppliers(name)").eq("payment", "tempo").eq("paid", false).order("due_date"),
      sb().from("settings").select("shop_name").order("id").limit(1).maybeSingle(),
    ]);
    return {
      wos: must(wos) as unknown as WorkOrder[],
      buys: must(buys) as unknown as { total: number; due_date: string | null; suppliers: { name: string } | null }[],
      shop: (st.data as { shop_name: string } | null)?.shop_name || "GEARO",
    };
  });

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) setSel(id);
  }, []);

  const rows = useMemo<Row[]>(() => {
    const today = new Date();
    return (data?.wos ?? []).map((w) => {
      const total = woTotal(w);
      const paid = paidSum(w);
      return { w, total, paid, rest: total - paid, late: w.due_date ? daysBetween(fromIso(w.due_date), today) : 0 };
    });
  }, [data]);

  const cur = rows.find((r) => r.w.id === sel) ?? null;
  useEffect(() => {
    setAmount(cur ? num(cur.rest) : "");
  }, [cur?.w.id, cur?.rest]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <GearLoader label="Membuka piutang" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const restAll = rows.reduce((s, r) => s + r.rest, 0);
  const late = rows.filter((r) => r.late > 0);
  const lateSum = late.reduce((s, r) => s + r.rest, 0);
  const buyDebt = data.buys.reduce((s, b) => s + b.total, 0);
  const nextBuy = data.buys[0];

  const billText = (r: Row) =>
    `Halo ${r.w.customers?.name ?? ""}, mengingatkan tagihan servis ${r.w.vehicles?.model ?? ""} ${r.w.vehicles?.plate ?? ""} (${r.w.number}) di ${data.shop}: sisa ${rp(r.rest)}${
      r.w.due_date ? `, janji bayar ${dateIso(r.w.due_date)}` : ""
    }. Bisa bayar tunai di bengkel atau transfer. Terima kasih.`;

  async function receive() {
    if (!cur) return;
    const v = parseRp(amount);
    if (!v) return toast.error("Isi jumlah yang dibayar");
    setBusy(true);
    const { error: err } = await sb().rpc("receive_payment", { p_id: cur.w.id, p_amount: v, p_method: method });
    setBusy(false);
    if (err) return toast.error(errText(err));
    toast.success(v >= cur.rest ? "Lunas. Nota pindah ke daftar lunas." : `Cicilan ${rp(v)} dicatat`);
    if (v >= cur.rest) setSel(null);
    void reload();
  }

  return (
    <>
      <PageHead eyebrow="Nota yang disimpan dengan pilihan bayar nanti" title="Piutang" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card delay={40} aria-label="Belum dibayar">
          <p className="text-sm text-muted">Belum dibayar</p>
          <p className="num mt-1 text-[34px] leading-none">{rp(restAll)}</p>
          <p className="mt-1 text-sm text-muted">{rows.length} nota</p>
        </Card>
        <Card delay={70} className={late.length ? "border-[#f1c5c0] bg-badbg" : ""} aria-label="Lewat janji bayar">
          <p className={cn("text-sm", late.length ? "text-bad" : "text-muted")}>Lewat janji bayar</p>
          <p className={cn("num mt-1 text-[34px] leading-none", late.length && "text-bad")}>{rp(lateSum)}</p>
          <p className="mt-1 text-sm text-muted">{late.length} nota</p>
        </Card>
        <Card delay={100} aria-label="Utang bengkel ke supplier">
          <p className="text-sm text-muted">Utang bengkel ke supplier</p>
          <p className="num mt-1 text-[34px] leading-none">{rp(buyDebt)}</p>
          <p className="mt-1 text-sm text-muted">
            {nextBuy ? `${nextBuy.suppliers?.name ?? "Supplier"}${nextBuy.due_date ? `, jatuh tempo ${dateIso(nextBuy.due_date)}` : ""}` : "Tidak ada belanja tempo"}
          </p>
        </Card>
      </div>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <Card className="overflow-hidden p-0 xl:flex-[2]" delay={130} aria-labelledby="pl">
          <div className="px-5 pb-3 pt-4">
            <h2 id="pl" className="text-[17px] font-bold">
              Pelanggan yang belum bayar
            </h2>
          </div>
          {rows.length === 0 ? (
            <Empty title="Tidak ada piutang">Nota yang disimpan dengan pilihan bayar nanti muncul di sini.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl min-w-[640px]">
                <thead>
                  <tr>
                    <th scope="col">Pelanggan</th>
                    <th scope="col">Nota</th>
                    <th scope="col">Janji bayar</th>
                    <th scope="col" className="r">
                      Sisa
                    </th>
                    <th scope="col" className="w-24">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.w.id} className={cn(sel === r.w.id && "bg-[#fff8d9]")}>
                      <td>
                        <div className="font-semibold">{r.w.customers?.name}</div>
                        <div className="text-[13px] text-muted">
                          {r.w.vehicles?.model} {r.w.vehicles?.plate}
                        </div>
                      </td>
                      <td>
                        <Link href={`/servis/${r.w.id}`} className="num underline-offset-4 hover:underline">
                          {r.w.number}
                        </Link>
                        <div className="text-[13px] text-muted">{dateShort(r.w.closed_at ?? r.w.created_at)}</div>
                      </td>
                      <td>
                        <div>{r.w.due_date ? dateIso(r.w.due_date) : "Belum diisi"}</div>
                        {r.late > 0 ? <Chip tone="bad">Lewat {r.late} hari</Chip> : r.late === 0 ? <Chip tone="warn">Hari ini</Chip> : null}
                      </td>
                      <td className="r num text-lg">{rp(r.rest)}</td>
                      <td>
                        <Button size="sm" variant={sel === r.w.id ? "dark" : "outline"} onClick={() => setSel(r.w.id)}>
                          Pilih
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-line2 px-5 py-3 text-[13px] text-muted">Pelanggan yang masih punya piutang ditandai saat platnya diketik di nota servis baru.</p>
        </Card>

        <Card as="aside" className="flex flex-col gap-3 xl:sticky xl:top-4 xl:flex-1" delay={160} aria-labelledby="tp">
          <h2 id="tp" className="text-[17px] font-bold">
            Terima pembayaran
          </h2>
          {!cur ? (
            <p className="text-sm text-muted">Pilih nota di daftar untuk mencatat pembayaran atau cicilan.</p>
          ) : (
            <>
              <div>
                <p className="font-semibold">{cur.w.customers?.name}</p>
                <p className="text-[13px] text-muted">
                  {cur.w.number}, {cur.w.vehicles?.model} {cur.w.vehicles?.plate}
                </p>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-soft px-3.5 py-3 text-[15px]">
                <div className="flex justify-between">
                  <span>Total nota</span>
                  <span>{rp(cur.total)}</span>
                </div>
                {(cur.w.payments ?? []).map((p) => (
                  <div key={p.id} className="flex justify-between text-[#4a4e54]">
                    <span>
                      {PAY_LABEL[p.method]} {dateShort(p.paid_at)}
                    </span>
                    <span>- {rp(p.amount)}</span>
                  </div>
                ))}
                <div className="mt-1 flex items-baseline justify-between border-t border-line pt-2">
                  <strong>Sisa tagihan</strong>
                  <strong className="num text-2xl">{rp(cur.rest)}</strong>
                </div>
              </div>
              <Field label="Jumlah dibayar sekarang" htmlFor="amt" hint="Boleh dicicil. Sisa tetap tercatat sampai lunas.">
                <Input id="amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-lg font-semibold" />
              </Field>
              <Seg
                label="Cara bayar"
                value={method}
                onChange={setMethod}
                className="flex"
                options={[
                  { value: "tunai", label: "Tunai" },
                  { value: "transfer", label: "Transfer" },
                  { value: "qris", label: "QRIS" },
                ]}
              />
              <Button variant="primary" size="lg" busy={busy} disabled={!parseRp(amount) || parseRp(amount) > cur.rest} onClick={receive}>
                Simpan pembayaran
              </Button>
              {parseRp(amount) > cur.rest && <p className="text-sm text-bad">Lebih dari sisa tagihan.</p>}
              <div className="flex flex-wrap gap-2">
                {cur.w.customers?.phone ? (
                  <a href={waLink(cur.w.customers.phone, billText(cur))} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 font-semibold hover:border-ink">
                    <Icon name="chat" />
                    Tagih lewat WA
                  </a>
                ) : (
                  <p className="text-sm text-warn">Nomor WA pelanggan belum diisi.</p>
                )}
                <a href={`/struk/${cur.w.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-soft">
                  <Icon name="print" />
                  Cetak nota
                </a>
              </div>
              <p className="text-xs text-muted">Hari ini {dateIso(isoDate())}</p>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
