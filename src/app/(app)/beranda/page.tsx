"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Empty, ErrorNote, btn, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can, usePerm } from "@/lib/auth";
import { loadDue } from "@/lib/reminders";
import { sb, errText } from "@/lib/supabase";
import { rp, startOfToday, startOfMonth, monthLong, isoDate } from "@/lib/format";
import { STATUS, itemsTotal, partsProfit, woTotal, woNet, woTax, paidSum, type Part, type Payment, type WorkOrder, PAY_LABEL, type PayMethod } from "@/lib/types";

const ACTIVE = ["cek", "menunggu_setuju", "dikerjakan", "selesai"];

export default function Beranda() {
  const { profile } = useAuth();
  const perm = usePerm();
  const finance = perm("finance");
  const [seeding, setSeeding] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const [paid, active, parts, buys, anyWo, pays, debts, due] = await Promise.all([
      sb().from("work_orders").select("id,discount,tax_rate,tax_inclusive,payment_method,work_order_items(kind,qty,unit_price,unit_cost)").in("status", ["lunas", "piutang"]).gte("closed_at", startOfToday().toISOString()),
      sb()
        .from("work_orders")
        .select("*, vehicles(plate,model), customers(name,phone), mechanics(name), work_order_items(kind,qty,unit_price)")
        .in("status", ACTIVE)
        .order("created_at", { ascending: true }),
      sb().from("parts").select("*").eq("active", true).order("name"),
      sb().from("purchases").select("total,payment,paid,due_date").gte("purchased_at", startOfMonth().toISOString().slice(0, 10)),
      sb().from("work_orders").select("id", { count: "exact", head: true }),
      sb().from("payments").select("amount,method").gte("paid_at", startOfToday().toISOString()),
      sb().from("work_orders").select("id,discount,tax_rate,tax_inclusive,due_date,work_order_items(qty,unit_price),payments(amount)").eq("status", "piutang"),
      loadDue().catch(() => null),
    ]);
    return {
      paid: must(paid) as unknown as WorkOrder[],
      active: must(active) as unknown as WorkOrder[],
      parts: must(parts) as Part[],
      buys: must(buys) as { total: number; payment: string; paid: boolean; due_date: string | null }[],
      woCount: anyWo.count ?? 0,
      pays: must(pays) as Pick<Payment, "amount" | "method">[],
      debts: must(debts) as unknown as WorkOrder[],
      dueCount: due ? due.rows.filter((r) => !r.sent_at).length : 0,
    };
  });

  async function seed() {
    setSeeding(true);
    const { error: err } = await sb().rpc("load_sample_data");
    setSeeding(false);
    if (err) return toast.error(errText(err));
    toast.success("Data contoh terisi");
    void reload();
  }

  if (loading && !data) return <GearLoader label="Menghitung hari ini" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const jasa = data.paid.reduce((s, w) => s + itemsTotal(w.work_order_items, "jasa"), 0);
  const part = data.paid.reduce((s, w) => s + itemsTotal(w.work_order_items, "part"), 0);
  const disc = data.paid.reduce((s, w) => s + (w.discount ?? 0), 0);
  const revenue = data.paid.reduce((s, w) => s + woNet(w), 0);
  const taxToday = data.paid.reduce((s, w) => s + woTax(w), 0);
  void disc;
  const profit = data.paid.reduce((s, w) => s + partsProfit(w.work_order_items), 0);
  const byMethod = (["tunai", "transfer", "qris"] as PayMethod[]).map((m) => ({
    m,
    v: data.pays.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0),
  }));
  const debtLeft = data.debts.reduce((s, w) => s + woTotal(w) - paidSum(w), 0);
  const today = isoDate();
  const debtDue = data.debts.filter((w) => w.due_date && w.due_date <= today);
  const findings = data.active.filter((w) => w.findings_pending);
  const low = data.parts.filter((p) => p.stock < p.min_stock);
  const waiting = data.active.filter((w) => w.status === "menunggu_setuju");
  const ready = data.active.filter((w) => w.status === "selesai");
  const buyTotal = data.buys.reduce((s, b) => s + b.total, 0);
  const tempo = data.buys.filter((b) => !b.paid);
  const fresh = data.woCount === 0 && data.parts.length === 0;

  return (
    <>
      <PageHead eyebrow="Ringkasan bengkel hari ini" title="Beranda">
        {can.desk(profile) && (
          <Link href="/belanja" className={btn()}>
            Catat belanja
          </Link>
        )}
      </PageHead>

      {fresh && (
        <Card className="flex flex-col gap-4 border-ink bg-ink text-white sm:flex-row sm:items-center" delay={40}>
          <div className="flex-1">
            <h2 className="font-cond text-2xl font-bold">Bengkel masih kosong</h2>
            <p className="mt-1 text-[15px] text-[#c9ccd1]">
              Mulai dengan mengisi daftar barang di Stok, atau isi data contoh dulu untuk mencoba alur nota servis. Data contoh bisa dikosongkan lagi di Pengaturan.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {can.owner(profile) && (
              <Button variant="primary" busy={seeding} onClick={seed}>
                Isi data contoh
              </Button>
            )}
            <Link href="/stok" className={btn({ variant: "ondark" })}>
              Tambah barang
            </Link>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex flex-col gap-3.5 sm:col-span-2" delay={60} aria-labelledby="pend">
          <div className="flex items-center justify-between gap-2">
            <h2 id="pend" className="text-[17px] font-bold">
              Pendapatan hari ini
            </h2>
            <Chip tone="ok">{data.paid.length} nota selesai</Chip>
          </div>
          <p className="num text-[46px] leading-none sm:text-[54px]">{rp(revenue)}</p>
          <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-line2" aria-hidden="true">
            {jasa + part > 0 && (
              <>
                <span className="h-full origin-left animate-[growx_1s_cubic-bezier(.2,.8,.2,1)_.2s_backwards] bg-jasa" style={{ flex: jasa }} />
                <span className="h-full origin-left animate-[growx_1s_cubic-bezier(.2,.8,.2,1)_.3s_backwards] bg-gear-deep" style={{ flex: part }} />
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1.5">
            <span className="inline-flex items-center gap-2">
              <i className="size-[11px] rounded-[3px] bg-jasa" />
              Jasa servis <strong className="num text-[19px]">{rp(jasa)}</strong>
            </span>
            <span className="inline-flex items-center gap-2">
              <i className="size-[11px] rounded-[3px] bg-gear-deep" />
              Suku cadang <strong className="num text-[19px]">{rp(part)}</strong>
            </span>
          </div>
          {taxToday > 0 && <p className="text-sm text-muted">Tidak termasuk PPN {rp(taxToday)} yang dipungut untuk disetor.</p>}
        </Card>
        {finance ? (
          <Card className="flex flex-col gap-2.5" delay={100} aria-labelledby="untung">
            <h2 id="untung" className="text-[17px] font-bold">
              Untung suku cadang
            </h2>
            <p className="num text-[40px] leading-none text-ok">{rp(profit)}</p>
            <p className="text-sm text-muted">Harga jual dikurangi harga beli barang yang terjual hari ini</p>
          </Card>
        ) : (
          <Card className="flex flex-col gap-2.5" delay={100} aria-labelledby="piu">
            <h2 id="piu" className="text-[17px] font-bold">
              Belum dibayar pelanggan
            </h2>
            <p className="num text-[40px] leading-none">{rp(debtLeft)}</p>
            <p className="text-sm text-muted">{data.debts.length} nota bayar nanti</p>
          </Card>
        )}
        <Card className="flex flex-col" delay={140} aria-labelledby="masuk">
          <h2 id="masuk" className="mb-1 text-[17px] font-bold">
            Uang masuk hari ini
          </h2>
          {byMethod.map((b) => (
            <div key={b.m} className="flex justify-between gap-3 border-t border-line2 py-2.5 first:border-t-0">
              <span>{PAY_LABEL[b.m]}</span>
              <strong className="num text-lg">{rp(b.v)}</strong>
            </div>
          ))}
        </Card>
      </div>

      <section aria-labelledby="perlu" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="perlu" className="text-[19px] font-bold">
            Perlu perhatian
          </h2>
          <span className="text-sm text-muted">Dihitung otomatis dari nota, stok, dan belanja</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {findings.length > 0 && (
            <Tip href={`/servis/${findings[0].id}`} delay={160} title={`${findings.length} temuan baru dari mekanik`} sub="Perlu dijelaskan ke pelanggan sebelum dikerjakan" go="Buka nota" hot />
          )}
          <Tip href="/servis" delay={180} title={waiting.length ? `${waiting.length} motor menunggu setuju` : "Tidak ada yang menunggu setuju"} sub="Hasil cek sudah masuk, tinggal dijelaskan ke pelanggan" go="Buka daftar servis" hot={waiting.length > 0} />
          <Tip href="/servis" delay={210} title={ready.length ? `${ready.length} motor siap diambil` : "Belum ada yang siap diambil"} sub="Kabari pelanggan lewat WA dari halaman nota" go="Lihat yang siap" />
          <Tip href="/stok" delay={240} title={low.length ? `${low.length} barang hampir habis` : "Stok aman"} sub="Di bawah batas minimum yang kamu atur" go="Buka stok" hot={low.length > 0} />
          <Tip
            href="/piutang"
            delay={255}
            title={debtDue.length ? `${debtDue.length} piutang jatuh tempo` : data.debts.length ? `${data.debts.length} nota bayar nanti` : "Tidak ada piutang"}
            sub={data.debts.length ? `Sisa ${rp(debtLeft)}` : "Semua pelanggan sudah lunas"}
            go="Buka piutang"
            hot={debtDue.length > 0}
          />
          <Tip href="/pengingat" delay={262} title={data.dueCount ? `${data.dueCount} motor waktunya ganti oli` : "Belum ada yang perlu diingatkan"} sub="Kirim pengingat lewat WA dari daftar" go="Buka pengingat" hot={data.dueCount > 0} />
          <Tip href="/belanja" delay={270} title={tempo.length ? `${tempo.length} belanja tempo belum lunas` : "Tidak ada utang ke supplier"} sub={tempo.length ? `Total ${rp(tempo.reduce((s, b) => s + b.total, 0))}` : "Belanja bulan ini lunas semua"} go="Buka belanja" />
        </div>
      </section>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <Card className="overflow-hidden p-0 xl:flex-[2]" delay={300} aria-labelledby="antre">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4">
            <div>
              <h2 id="antre" className="text-[17px] font-bold">
                Motor di bengkel sekarang
              </h2>
              <p className="text-[13px] text-muted">{data.active.length} motor</p>
            </div>
            <Link href="/servis" className={btn({ size: "sm" })}>
              Semua nota
            </Link>
          </div>
          {data.active.length === 0 ? (
            <Empty title="Bengkel sedang kosong">Nota servis baru akan muncul di sini.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl min-w-[600px]">
                <thead>
                  <tr>
                    <th scope="col">Plat</th>
                    <th scope="col">Motor dan keluhan</th>
                    <th scope="col">Mekanik</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="r">
                      Sementara
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.active.map((w) => (
                    <tr key={w.id}>
                      <td>
                        <Link href={`/servis/${w.id}`} className="plate hover:bg-gear">
                          {w.vehicles?.plate ?? "Jual"}
                        </Link>
                      </td>
                      <td>
                        <div className="font-semibold">{w.vehicles?.model ?? w.customers?.name}</div>
                        <div className="line-clamp-1 text-[13px] text-muted">{w.complaint || w.customers?.name}</div>
                      </td>
                      <td>{w.mechanics?.name ?? "Belum ada"}</td>
                      <td>
                        <Chip tone={STATUS[w.status].tone} pulse={w.status === "dikerjakan" || w.status === "menunggu_setuju"}>
                          {STATUS[w.status].label}
                        </Chip>
                      </td>
                      <td className="r num text-lg">{itemsTotal(w.work_order_items) ? rp(itemsTotal(w.work_order_items)) : <span className="font-sans text-sm font-normal text-muted">Belum ada</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-5 xl:flex-1">
          <Card className="flex flex-col gap-3" delay={340} aria-labelledby="tipis">
            <div className="flex items-center justify-between gap-2">
              <h2 id="tipis" className="text-[17px] font-bold">
                Stok hampir habis
              </h2>
              <Link href="/stok" className={btn({ size: "sm" })}>
                Stok
              </Link>
            </div>
            {low.length === 0 && <p className="text-sm text-muted">Semua barang di atas batas minimum.</p>}
            {low.slice(0, 6).map((p) => (
              <div key={p.id} className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-2">
                  <span>{p.name}</span>
                  <strong className="text-warn">
                    {p.stock} / min {p.min_stock}
                  </strong>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-line2">
                  <span className="block h-full origin-left animate-[growx_1s_cubic-bezier(.2,.8,.2,1)_.3s_backwards] rounded-full bg-[#e07b00]" style={{ width: `${Math.max(4, Math.min(100, (p.stock / Math.max(1, p.min_stock)) * 100))}%` }} />
                </div>
              </div>
            ))}
          </Card>
          <Card className="flex flex-col" delay={380} aria-labelledby="keluar">
            <h2 id="keluar" className="mb-1 text-[17px] font-bold">
              Belanja {monthLong()}
            </h2>
            <div className="flex justify-between gap-3 py-2.5">
              <span>Total belanja barang</span>
              <strong className="num text-lg">{rp(buyTotal)}</strong>
            </div>
            <div className="flex justify-between gap-3 border-t border-line2 py-2.5">
              <span>Jumlah nota belanja</span>
              <strong className="num text-lg">{data.buys.length}</strong>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Tip({ href, title, sub, go, delay, hot }: { href: string; title: string; sub: string; go: string; delay: number; hot?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex animate-rise flex-col gap-2 rounded-[20px] border p-5 transition-[transform,box-shadow] duration-300 ease-out-soft hover:-translate-y-[3px] hover:shadow-[0_16px_30px_-20px_rgba(22,24,27,.45)]",
        hot ? "border-gear bg-[#fff8d9]" : "border-line bg-card",
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <strong className="text-base">{title}</strong>
      <span className="text-sm text-muted">{sub}</span>
      <span className="mt-auto inline-flex items-center gap-1.5 pt-1 text-sm font-bold">
        {go}
        <Icon name="arrow" size={16} strokeWidth={2.2} />
      </span>
    </Link>
  );
}
