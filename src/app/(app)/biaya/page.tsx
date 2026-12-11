"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, Select, Textarea, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can, usePerm } from "@/lib/auth";
import { usePin } from "@/components/pin";
import { sb, errText } from "@/lib/supabase";
import { rp, num, parseRp, isoDate, dateIso, monthLong } from "@/lib/format";
import { EXPENSE_CATS, PAYROLL_CAT, type CapitalMove, type Expense, type WorkOrder } from "@/lib/types";
import { profitOf } from "@/lib/profit";

const CATS = EXPENSE_CATS.filter((c) => c !== PAYROLL_CAT);

function monthRange(offset: number) {
  const d = new Date();
  const start = new Date(d.getFullYear(), d.getMonth() - offset, 1);
  const end = new Date(d.getFullYear(), d.getMonth() - offset + 1, 0);
  return { start: isoDate(start), end: isoDate(end), label: monthLong(start) };
}

export default function BiayaModal() {
  const { profile } = useAuth();
  const perm = usePerm();
  const need = usePin();
  const owner = can.owner(profile);
  const finance = perm("finance");
  const [offset, setOffset] = useState(0);
  const range = monthRange(offset);

  const { data, loading, error, reload } = useLoad(async () => {
    const from = new Date(`${range.start}T00:00:00`).toISOString();
    const to = new Date(new Date(`${range.end}T00:00:00`).getTime() + 86400000).toISOString();
    const [ex, cap, closed, allEx, month] = await Promise.all([
      sb().from("expenses").select("*").gte("spent_on", range.start).lte("spent_on", range.end).order("spent_on", { ascending: false }).order("created_at", { ascending: false }),
      finance ? sb().from("capital_moves").select("*").order("moved_on", { ascending: false }) : Promise.resolve({ data: [], error: null }),
      finance
        ? sb().from("work_orders").select("discount,tax_rate,tax_inclusive,work_order_items(kind,qty,unit_price,unit_cost)").in("status", ["lunas", "piutang"])
        : Promise.resolve({ data: [], error: null }),
      finance ? sb().from("expenses").select("amount") : Promise.resolve({ data: [], error: null }),
      finance
        ? sb().from("work_orders").select("discount,tax_rate,tax_inclusive,work_order_items(kind,qty,unit_price,unit_cost)").in("status", ["lunas", "piutang"]).gte("closed_at", from).lt("closed_at", to)
        : Promise.resolve({ data: [], error: null }),
    ]);
    return {
      expenses: must(ex) as Expense[],
      capital: must(cap) as CapitalMove[],
      closed: must(closed) as unknown as WorkOrder[],
      allExpense: (must(allEx) as { amount: number }[]).reduce((s, e) => s + e.amount, 0),
      month: must(month) as unknown as WorkOrder[],
    };
  }, [range.start, finance]);

  const [form, setForm] = useState({ category: CATS[0] as string, note: "", amount: "", date: isoDate(), drawer: false });
  const [saving, setSaving] = useState(false);
  const [capOpen, setCapOpen] = useState<null | "tambah" | "ambil">(null);
  const [cap, setCap] = useState({ amount: "", date: isoDate(), note: "" });
  const [delRow, setDelRow] = useState<Expense | null>(null);

  const profitAll = useMemo(() => (data ? profitOf(data.closed, data.allExpense).net : 0), [data]);
  const sum = useMemo(() => {
    if (!data || !finance) return null;
    const pay = data.expenses.filter((e) => e.category === PAYROLL_CAT || e.payroll_id).reduce((s, e) => s + e.amount, 0);
    const ops = data.expenses.reduce((s, e) => s + e.amount, 0) - pay;
    return { ...profitOf(data.month, ops + pay), ops, pay };
  }, [data, finance]);

  async function saveExpense(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseRp(form.amount);
    if (!amount) return toast.error("Isi jumlah biaya");
    if (!(await need("spend", "mencatat biaya"))) return;
    setSaving(true);
    const { error: err } = await sb()
      .from("expenses")
      .insert({ category: form.category, note: form.note.trim() || null, amount, spent_on: form.date, from_drawer: form.drawer, created_by: profile?.id });
    setSaving(false);
    if (err) return toast.error(errText(err));
    toast.success("Biaya dicatat");
    setForm({ ...form, note: "", amount: "", drawer: false });
    void reload();
  }

  async function saveCapital() {
    const amount = parseRp(cap.amount);
    if (!amount || !capOpen) return toast.error("Isi jumlah");
    const { error: err } = await sb().from("capital_moves").insert({ kind: capOpen, amount, moved_on: cap.date, note: cap.note.trim() || null, created_by: profile?.id });
    if (err) return toast.error(errText(err));
    toast.success(capOpen === "tambah" ? "Modal ditambah" : "Pengambilan dicatat");
    setCapOpen(null);
    setCap({ amount: "", date: isoDate(), note: "" });
    void reload();
  }

  async function removeExpense() {
    if (!delRow) return;
    const { error: err } = await sb().from("expenses").delete().eq("id", delRow.id);
    if (err) return toast.error(errText(err));
    setDelRow(null);
    toast.success("Biaya dihapus");
    void reload();
  }

  if (loading && !data) return <GearLoader label="Membuka biaya" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const total = data.expenses.reduce((s, e) => s + e.amount, 0);
  const capitalIn = data.capital.reduce((s, c) => s + (c.kind === "tambah" ? c.amount : -c.amount), 0);
  const back = capitalIn > 0 ? Math.max(0, Math.round((profitAll / capitalIn) * 100)) : 0;

  return (
    <>
      <PageHead eyebrow="Pengeluaran selain belanja barang, dan uang modal pemilik" title="Biaya dan modal" />
      {sum && <MarginCard s={sum} label={range.label} />}

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-col gap-5 xl:flex-1">
          <Card as="div" className="flex flex-col gap-3.5" delay={40}>
            <h2 className="text-[17px] font-bold">Catat biaya</h2>
            <form className="flex flex-col gap-3" onSubmit={saveExpense}>
              <Field label="Jenis biaya" htmlFor="cat">
                <Select id="cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {CATS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Keterangan" htmlFor="nt">
                <Input id="nt" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Misalnya token listrik dan PDAM" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Jumlah" htmlFor="am">
                  <Input id="am" inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" className="text-right font-semibold" />
                </Field>
                <Field label="Tanggal" htmlFor="dt">
                  <Input id="dt" type="date" value={form.date} max={isoDate()} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </Field>
              </div>
              <label className="flex items-start gap-2.5 text-[15px]">
                <input type="checkbox" className="mt-0.5 size-5 accent-[#16181b]" checked={form.drawer} onChange={(e) => setForm({ ...form, drawer: e.target.checked })} />
                Diambil dari laci kasir (masuk hitungan tutup kasir)
              </label>
              <Button type="submit" variant="primary" busy={saving}>
                Simpan biaya
              </Button>
              <p className="text-xs text-muted">
                Gaji pegawai tercatat otomatis dari halaman{" "}
                <Link href="/gaji" className="font-semibold underline-offset-4 hover:underline">
                  Gaji dan komisi
                </Link>
                .
              </p>
            </form>
          </Card>

          {finance && (
            <Card as="div" className="flex flex-col gap-3" delay={80}>
              <div>
                <h2 className="text-[17px] font-bold">Modal pemilik</h2>
                <p className="text-[13px] text-muted">Uang yang dimasukkan atau diambil pemilik. Bukan pendapatan, bukan biaya.</p>
              </div>
              <p className="num text-[40px] leading-none">{rp(capitalIn)}</p>
              <div>
                <div className="flex justify-between text-sm">
                  <span>Sudah kembali dari laba</span>
                  <strong>
                    {rp(Math.max(0, profitAll))} ({back}%)
                  </strong>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-line2">
                  <span className="block h-full origin-left animate-[growx_1s_cubic-bezier(.2,.8,.2,1)_.2s_backwards] rounded-full bg-ok" style={{ width: `${Math.min(100, back)}%` }} />
                </div>
              </div>
              <ul className="flex flex-col">
                {data.capital.length === 0 && <li className="py-2 text-sm text-muted">Belum ada catatan modal.</li>}
                {data.capital.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 border-t border-line2 py-2.5 first:border-t-0">
                    <span className="min-w-0">
                      <strong className="block">{c.kind === "tambah" ? "Tambah modal" : "Diambil pemilik"}</strong>
                      <span className="block text-[13px] text-muted">
                        {dateIso(c.moved_on)}
                        {c.note ? `, ${c.note}` : ""}
                      </span>
                    </span>
                    <strong className={cn("num shrink-0 text-lg", c.kind === "tambah" ? "text-ok" : "text-bad")}>
                      {c.kind === "tambah" ? "+ " : "- "}
                      {rp(c.amount)}
                    </strong>
                  </li>
                ))}
              </ul>
              {owner && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setCapOpen("tambah")}>
                    <Icon name="plus" size={16} strokeWidth={2.4} />
                    Tambah modal
                  </Button>
                  <Button variant="ghost" onClick={() => setCapOpen("ambil")}>
                    Ambil uang
                  </Button>
                </div>
              )}
            </Card>
          )}
        </div>

        <Card className="overflow-hidden p-0 xl:flex-[1.6]" delay={60} aria-labelledby="bl">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4">
            <div>
              <h2 id="bl" className="text-[17px] font-bold">
                Biaya {range.label}
              </h2>
              {!finance && <p className="text-[13px] text-muted">Hanya biaya yang kamu catat</p>}
            </div>
            <Select aria-label="Bulan" value={offset} onChange={(e) => setOffset(Number(e.target.value))} className="w-auto">
              {[0, 1, 2, 3, 4, 5].map((o) => (
                <option key={o} value={o}>
                  {monthRange(o).label}
                </option>
              ))}
            </Select>
          </div>
          {data.expenses.length === 0 ? (
            <Empty title="Belum ada biaya bulan ini">Catat sewa, listrik, alat, dan biaya lain supaya laba di Laporan tepat.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl min-w-[560px]">
                <thead>
                  <tr>
                    <th scope="col">Tanggal</th>
                    <th scope="col">Jenis</th>
                    <th scope="col">Keterangan</th>
                    <th scope="col" className="r">
                      Jumlah
                    </th>
                    {owner && (
                      <th scope="col" className="w-12">
                        <span className="sr-only">Hapus</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.expenses.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap">{dateIso(e.spent_on)}</td>
                      <td>
                        <div className="font-semibold">{e.category}</div>
                        {e.from_drawer && <Chip className="mt-1 text-xs">Dari laci</Chip>}
                      </td>
                      <td className="text-[#4a4e54]">{e.note}</td>
                      <td className="r num text-lg">{rp(e.amount)}</td>
                      {owner && (
                        <td>
                          {!e.payroll_id && (
                            <button type="button" onClick={() => setDelRow(e)} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-soft hover:text-bad" aria-label={`Hapus biaya ${e.category}`}>
                              <Icon name="trash" size={16} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-line px-5 py-3 font-bold">
            <span>Total</span>
            <span className="num text-xl">{rp(total)}</span>
          </div>
        </Card>
      </div>

      <Dialog open={!!capOpen} onOpenChange={(v) => !v && setCapOpen(null)} title={capOpen === "tambah" ? "Tambah modal" : "Ambil uang dari bengkel"} description="Tidak dihitung sebagai pendapatan atau biaya.">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void saveCapital();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jumlah" htmlFor="ca">
              <Input id="ca" autoFocus inputMode="numeric" value={cap.amount} onChange={(e) => setCap({ ...cap, amount: e.target.value })} className="text-right font-semibold" />
            </Field>
            <Field label="Tanggal" htmlFor="cd">
              <Input id="cd" type="date" value={cap.date} onChange={(e) => setCap({ ...cap, date: e.target.value })} />
            </Field>
          </div>
          <Field label="Keterangan" htmlFor="cn">
            <Textarea id="cn" rows={2} value={cap.note} onChange={(e) => setCap({ ...cap, note: e.target.value })} placeholder={capOpen === "tambah" ? "Misalnya beli kompresor" : "Misalnya keperluan pribadi"} />
          </Field>
          {parseRp(cap.amount) > 0 && <p className="text-sm text-muted">{num(parseRp(cap.amount))} rupiah</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setCapOpen(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={!!delRow} onOpenChange={(v) => !v && setDelRow(null)} title="Hapus biaya ini?" description={delRow ? `${delRow.category} ${rp(delRow.amount)}, ${dateIso(delRow.spent_on)}` : undefined}>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDelRow(null)}>Tidak jadi</Button>
          <Button variant="danger" onClick={removeExpense}>
            Hapus
          </Button>
        </div>
      </Dialog>
    </>
  );
}

type Sum = ReturnType<typeof profitOf> & { ops: number; pay: number };

function MarginCard({ s, label }: { s: Sum; label: string }) {
  const parts = [
    { k: "Modal barang terjual", v: s.hpp, c: "#9aa0a6" },
    { k: "Biaya operasional", v: s.ops, c: "#e0a100" },
    { k: "Gaji pegawai", v: s.pay, c: "#2e64a8" },
    { k: s.net >= 0 ? "Laba bersih" : "Rugi", v: Math.abs(s.net), c: s.net >= 0 ? "#1f7a45" : "#b42318" },
  ];
  const base = Math.max(1, s.revenue);
  return (
    <Card className="flex flex-col gap-4" delay={20} aria-labelledby="mrg">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="mrg" className="text-[17px] font-bold">
            Margin {label}
          </h2>
          <p className="text-[13px] text-muted">Dari nota yang selesai bulan ini, setelah modal barang, biaya, dan gaji. PPN tidak dihitung sebagai pendapatan.</p>
        </div>
        <Link href="/laporan" className="text-sm font-semibold underline-offset-4 hover:underline">
          Laporan lengkap
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Fig k="Pendapatan" v={rp(s.revenue)} sub={`${s.count} nota`} />
        <Fig k="Laba kotor" v={rp(s.gross)} sub={`Margin kotor ${s.marginGross.toLocaleString("id-ID")}%`} />
        <Fig k="Biaya dan gaji" v={rp(s.ops + s.pay)} sub={`Operasional ${rp(s.ops)}, gaji ${rp(s.pay)}`} />
        <Fig k={s.net >= 0 ? "Laba bersih" : "Rugi bersih"} v={rp(s.net)} sub={`Margin bersih ${s.marginNet.toLocaleString("id-ID")}%`} tone={s.net >= 0 ? "ok" : "bad"} />
      </div>
      {s.revenue > 0 && s.net < 0 && (
        <p className="rounded-xl bg-badbg px-3.5 py-2.5 text-sm font-semibold text-bad">
          Laba kotor {rp(s.gross)} belum menutup biaya dan gaji {rp(s.ops + s.pay)}. Kurang {rp(-s.net)} lagi supaya bulan ini tidak rugi.
        </p>
      )}
      {s.revenue > 0 && s.net >= 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Dari setiap Rp 100.000 pendapatan</p>
          <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-line2" role="img" aria-label={parts.map((p) => `${p.k} ${Math.round((p.v / base) * 100)}%`).join(", ")}>
            {parts
              .filter((p) => p.v > 0)
              .map((p) => (
                <span key={p.k} className="h-full origin-left animate-[growx_1s_cubic-bezier(.2,.8,.2,1)_.2s_backwards]" style={{ flex: p.v, background: p.c }} title={`${p.k}: ${rp(p.v)}`} />
              ))}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {parts.map((p) => (
              <span key={p.k} className="inline-flex items-center gap-2">
                <i className="size-[11px] rounded-[3px]" style={{ background: p.c }} />
                {p.k} <strong className="num text-[16px]">{rp(Math.round((p.v / base) * 100000))}</strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

function Fig({ k, v, sub, tone }: { k: string; v: string; sub: string; tone?: "ok" | "bad" }) {
  return (
    <div>
      <p className="text-sm text-muted">{k}</p>
      <p className={cn("num mt-1 text-[28px] leading-none", tone === "ok" && "text-ok", tone === "bad" && "text-bad")}>{v}</p>
      <p className="mt-1 text-[13px] text-muted">{sub}</p>
    </div>
  );
}
