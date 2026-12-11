"use client";

import { useEffect, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { useStage } from "@/components/stage/stage-provider";
import { GearLoader, GearMark } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth } from "@/lib/auth";
import { sb } from "@/lib/supabase";
import { num, rp, dateShort, time, dateIso, addMonths, dateTime } from "@/lib/format";
import { PAY_LABEL, itemsTotal, woSub, woTax, woTotal, type Settings, type WorkOrder } from "@/lib/types";

export default function Struk() {
  const { id } = useParams<{ id: string }>();
  const stage = useStage();
  const { ready, session } = useAuth();

  useEffect(() => {
    stage.show(false);
  }, [stage]);

  const { data, error } = useLoad(async () => {
    if (!session) return null;
    const [wo, st] = await Promise.all([
      sb().from("work_orders").select("*, vehicles(plate,model), customers(name,phone), mechanics(name), work_order_items(*), payments(*)").eq("id", id).single(),
      sb().from("settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    return { wo: must(wo) as unknown as WorkOrder, s: (st.data as Settings | null) ?? null };
  }, [id, session?.user.id]);

  useEffect(() => {
    if (data?.wo) {
      const t = setTimeout(() => window.print(), 700);
      return () => clearTimeout(t);
    }
  }, [data]);

  if (!ready || (session && !data && !error)) return <div className="min-h-dvh bg-white"><GearLoader label="Menyiapkan struk" /></div>;
  if (!session) return <p className="min-h-dvh bg-white p-6">Masuk dulu untuk mencetak struk.</p>;
  if (error || !data) return <p className="min-h-dvh bg-white p-6">{error ?? "Nota tidak ditemukan."}</p>;

  const { wo, s } = data;
  const narrow = s?.receipt_width === "58";
  const items = wo.work_order_items ?? [];
  const jasa = items.filter((i) => i.kind === "jasa");
  const part = items.filter((i) => i.kind === "part");
  const gross = itemsTotal(items);
  const sub = woSub(wo);
  const tax = woTax(wo);
  const total = woTotal(wo);
  const rate = Number(wo.tax_rate ?? 0);
  const pays = wo.payments ?? [];
  const paidSoFar = pays.reduce((a, p) => a + p.amount, 0);
  const debt = wo.status === "piutang";
  const received = wo.paid_amount ?? total;
  const when = wo.paid_at ?? wo.closed_at ?? wo.created_at;
  const nextKm = wo.km && s?.oil_interval_km ? wo.km + s.oil_interval_km : null;
  const nextDate = s?.oil_interval_months ? addMonths(new Date(when), s.oil_interval_months) : null;
  const servis = wo.kind === "servis";
  const W = narrow ? 220 : 302;

  return (
    <div className="min-h-dvh bg-[#e9eae6] py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${narrow ? "58mm" : "80mm"} auto; margin: 0; } @media print { .struk { width: ${narrow ? "48mm" : "72mm"} !important; padding: 2mm 0 6mm !important; margin: 0 auto !important; box-shadow: none !important; } }`}</style>
      <div className="no-print mx-auto mb-4 flex gap-2" style={{ width: W }}>
        <button type="button" onClick={() => window.print()} className="min-h-11 flex-1 rounded-xl bg-gear font-bold">
          Cetak lagi
        </button>
        <button type="button" onClick={() => window.close()} className="min-h-11 flex-1 rounded-xl border border-line bg-white font-semibold">
          Tutup
        </button>
      </div>
      <article
        className={`struk mx-auto flex flex-col bg-white px-4 py-5 text-ink shadow-[0_10px_30px_-18px_rgba(22,24,27,.5)] ${narrow ? "text-[11px] leading-[15px]" : "text-[12.5px] leading-[17px]"}`}
        style={{ width: W, fontVariantNumeric: "tabular-nums" }}
      >
        <header className="flex flex-col items-center gap-0.5 pb-3 text-center">
          {s?.receipt_show_logo !== false &&
            (s?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.logo_url} alt="" className="mb-1.5 object-contain grayscale" style={{ width: narrow ? 40 : 52, height: narrow ? 40 : 52 }} />
            ) : (
              <span className="mb-1.5 grid place-items-center rounded-[10px] border-2 border-ink" style={{ width: narrow ? 36 : 44, height: narrow ? 36 : 44 }}>
                <GearMark size={narrow ? 22 : 26} spin={false} />
              </span>
            ))}
          <h1 className={`font-cond font-bold uppercase tracking-[.06em] ${narrow ? "text-[18px] leading-[20px]" : "text-[22px] leading-[24px]"}`}>{s?.shop_name || "GEARO"}</h1>
          {s?.tagline && <p className="italic">{s.tagline}</p>}
          {s?.address && <p className="mt-0.5 whitespace-pre-line">{s.address}</p>}
          {(s?.phone || s?.instagram) && (
            <p>
              {s?.phone ? `WA ${s.phone}` : ""}
              {s?.phone && s?.instagram ? ", " : ""}
              {s?.instagram ? `IG @${s.instagram}` : ""}
            </p>
          )}
          {rate > 0 && s?.npwp && <p>NPWP {s.npwp}</p>}
        </header>

        <Rule />
        <div className="flex items-center justify-between gap-2 py-2">
          <strong className="tracking-[.12em]">{servis ? "NOTA SERVIS" : "NOTA PENJUALAN"}</strong>
          <span className={`rounded-[4px] border border-ink px-1.5 text-[10px] font-bold tracking-[.1em] ${debt ? "" : "bg-ink text-white"}`}>{debt ? "BELUM LUNAS" : "LUNAS"}</span>
        </div>
        <section className="flex flex-col gap-0.5 pb-2">
          <Row a="No." b={<strong>{wo.number}</strong>} />
          <Row a="Tanggal" b={`${dateShort(when)}, ${time(when)}`} />
          {wo.customers?.name && <Row a={servis ? "Pelanggan" : "Pembeli"} b={wo.customers.name} />}
          {servis && wo.mechanics?.name && <Row a="Mekanik" b={wo.mechanics.name} />}
        </section>

        {servis && wo.vehicles && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-[6px] border-[1.5px] border-ink px-2.5 py-1.5">
            <span className="font-cond text-[19px] font-bold leading-none tracking-[.06em]">{wo.vehicles.plate}</span>
            <span className="text-right leading-tight">
              {wo.vehicles.model}
              {wo.km ? <span className="block">KM {num(wo.km)}</span> : null}
            </span>
          </div>
        )}

        <Rule />
        {jasa.length > 0 && (
          <section className="flex flex-col gap-1 pt-2">
            <p className="text-[10.5px] font-bold tracking-[.14em]">JASA</p>
            {jasa.map((i) => (
              <Row key={i.id} a={i.qty > 1 ? `${i.name} x${i.qty}` : i.name} b={num(i.qty * i.unit_price)} />
            ))}
          </section>
        )}
        {part.length > 0 && (
          <section className="flex flex-col gap-1 pt-2">
            <p className="text-[10.5px] font-bold tracking-[.14em]">SUKU CADANG</p>
            {part.map((i) => (
              <div key={i.id}>
                <div>{i.name}</div>
                <Row a={<span className="pl-2">{`${i.qty} x ${num(i.unit_price)}`}</span>} b={num(i.qty * i.unit_price)} />
              </div>
            ))}
          </section>
        )}

        <div className="pt-2.5">
          <Rule />
        </div>
        <section className="flex flex-col gap-0.5 py-2">
          <Row a="Subtotal" b={num(gross)} />
          {wo.discount > 0 && <Row a="Potongan" b={`-${num(wo.discount)}`} />}
          {rate > 0 && wo.tax_inclusive && (
            <>
              <Row a="DPP" b={num(sub - tax)} />
              <Row a={`PPN ${rate}% (termasuk)`} b={num(tax)} />
            </>
          )}
          {rate > 0 && !wo.tax_inclusive && (
            <>
              {wo.discount > 0 && <Row a="Dasar pengenaan pajak" b={num(sub)} />}
              <Row a={`PPN ${rate}%`} b={num(tax)} />
            </>
          )}
        </section>
        <div className="flex items-baseline justify-between gap-2 border-y-2 border-ink py-1.5">
          <strong className="tracking-[.1em]">TOTAL</strong>
          <strong className={`font-cond leading-none ${narrow ? "text-[22px]" : "text-[27px]"}`}>{rp(total)}</strong>
        </div>
        <section className="flex flex-col gap-0.5 py-2">
          {debt || pays.length > 1 ? (
            <>
              {pays.map((p) => (
                <Row key={p.id} a={`${PAY_LABEL[p.method]}, ${dateShort(p.paid_at)}`} b={num(p.amount)} />
              ))}
              {debt && (
                <>
                  <Row a={<strong>SISA TAGIHAN</strong>} b={<strong>{num(total - paidSoFar)}</strong>} />
                  {wo.due_date && <Row a="Janji bayar" b={dateIso(wo.due_date)} />}
                </>
              )}
            </>
          ) : (
            <>
              {wo.payment_method && <Row a={wo.payment_method === "tunai" ? "Tunai diterima" : PAY_LABEL[wo.payment_method]} b={num(wo.payment_method === "tunai" ? Math.max(received, total) : total)} />}
              {wo.payment_method === "tunai" && received > total && <Row a="Kembalian" b={num(received - total)} />}
            </>
          )}
        </section>

        {servis && (nextKm || nextDate) && (
          <div className="my-1 rounded-[6px] border border-dashed border-ink px-2.5 py-2 text-center">
            <p className="text-[10.5px] font-bold tracking-[.12em]">SERVIS BERIKUTNYA</p>
            <p>
              {nextKm ? `KM ${num(nextKm)}` : ""}
              {nextKm && nextDate ? " atau " : ""}
              {nextDate ? dateShort(nextDate.toISOString()) : ""}
            </p>
          </div>
        )}

        <footer className="flex flex-col items-center gap-1.5 pt-2 text-center">
          {debt && s?.bank_account && (
            <p>
              Transfer {s.bank_name} {s.bank_account}
              <br />
              a.n. {s.bank_holder}
            </p>
          )}
          {s?.receipt_note && <p className="whitespace-pre-line">{s.receipt_note}</p>}
          {s?.open_hours && <p>Buka {s.open_hours}</p>}
          <p className={`font-cond font-bold tracking-[.08em] ${narrow ? "text-[15px]" : "text-[17px]"}`}>TERIMA KASIH</p>
          <p className="text-[10px] text-[#55595f]">Dicetak {dateTime(new Date().toISOString())}</p>
        </footer>
      </article>
    </div>
  );
}

function Rule() {
  return <div className="border-t border-dashed border-ink" aria-hidden="true" />;
}

function Row({ a, b }: { a: ReactNode; b: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="min-w-0">{a}</span>
      <span className="shrink-0 text-right">{b}</span>
    </div>
  );
}
