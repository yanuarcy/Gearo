"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, btn, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { PartDialog, PartThumb } from "@/components/part-dialog";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import { rp, num, dateShort, time, addDays, startOfToday, dateIso, waLink } from "@/lib/format";
import type { Part, StorageLocation, Supplier } from "@/lib/types";

type Move = { id: number; delta: number; reason: string; ref_id: string | null; created_at: string };
type Ref = { label: string; href?: string };

export default function BarangDetail() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const desk = can.desk(profile);
  const [edit, setEdit] = useState(false);
  const [adjust, setAdjust] = useState(false);

  const { data, loading, error, reload } = useLoad(async () => {
    const since30 = addDays(startOfToday(), -29).toISOString();
    const [p, moves, buys, sold, sups, locs] = await Promise.all([
      sb().from("parts").select("*").eq("id", id).single(),
      sb().from("stock_moves").select("id,delta,reason,ref_id,created_at").eq("part_id", id).order("created_at", { ascending: false }).limit(80),
      sb().from("purchase_items").select("qty,unit_price,purchases(id,ref_no,purchased_at,supplier_id)").eq("part_id", id).limit(40),
      sb().from("work_order_items").select("qty,unit_price,unit_cost,work_orders!inner(status,closed_at)").eq("part_id", id).in("work_orders.status", ["lunas", "piutang"]).gte("work_orders.closed_at", since30),
      sb().from("suppliers").select("*").order("name"),
      sb().from("storage_locations").select("*").order("name"),
    ]);
    const part = must(p) as Part;
    const mv = must(moves) as Move[];
    const woIds = [...new Set(mv.filter((m) => m.reason === "servis" && m.ref_id).map((m) => m.ref_id!))];
    const buyIds = [...new Set(mv.filter((m) => m.reason === "belanja" && m.ref_id).map((m) => m.ref_id!))];
    const [wos, pur] = await Promise.all([
      woIds.length ? sb().from("work_orders").select("id,number,vehicles(plate),customers(name)").in("id", woIds) : Promise.resolve({ data: [], error: null }),
      buyIds.length ? sb().from("purchases").select("id,ref_no,suppliers(name)").in("id", buyIds) : Promise.resolve({ data: [], error: null }),
    ]);
    const refs = new Map<string, Ref>();
    for (const w of (must(wos) ?? []) as unknown as { id: string; number: string; vehicles: { plate: string } | null; customers: { name: string } | null }[]) {
      refs.set(w.id, { label: `Servis ${w.number}${w.vehicles?.plate ? `, ${w.vehicles.plate}` : ""}${w.customers?.name ? `, ${w.customers.name}` : ""}`, href: `/servis/${w.id}` });
    }
    for (const b of (must(pur) ?? []) as unknown as { id: string; ref_no: string; suppliers: { name: string } | null }[]) {
      refs.set(b.id, { label: `Belanja ${b.suppliers?.name ?? "tanpa supplier"}${b.ref_no ? `, nota ${b.ref_no}` : ""}`, href: "/belanja" });
    }
    return {
      part,
      moves: mv,
      refs,
      buys: (must(buys) as unknown as { qty: number; unit_price: number; purchases: { id: string; ref_no: string; purchased_at: string; supplier_id: string | null } | null }[]).sort((a, b) =>
        (b.purchases?.purchased_at ?? "").localeCompare(a.purchases?.purchased_at ?? ""),
      ),
      sold: must(sold) as unknown as { qty: number; unit_price: number; unit_cost: number }[],
      suppliers: must(sups) as Supplier[],
      locs: must(locs) as StorageLocation[],
    };
  }, [id]);

  const view = useMemo(() => {
    if (!data) return null;
    const p = data.part;
    let running = p.stock;
    const rows = data.moves.map((m) => {
      const after = running;
      running -= m.delta;
      return { ...m, after };
    });
    const qty30 = data.sold.reduce((s, x) => s + x.qty, 0);
    const rev30 = data.sold.reduce((s, x) => s + x.qty * x.unit_price, 0);
    const gain30 = data.sold.reduce((s, x) => s + x.qty * (x.unit_price - x.unit_cost), 0);
    const perDay = qty30 / 30;
    const daysLeft = perDay > 0 ? Math.floor(Math.max(0, p.stock) / perDay) : null;
    return { rows, qty30, rev30, gain30, daysLeft };
  }, [data]);

  if (loading && !data) return <GearLoader label="Membuka barang" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data || !view) return null;

  const p = data.part;
  const sup = data.suppliers.find((s) => s.id === p.supplier_id);
  const loc = data.locs.find((l) => l.id === p.location_id);
  const low = p.stock < p.min_stock;
  const margin = p.sell_price > 0 ? Math.round(((p.sell_price - p.buy_price) / p.sell_price) * 100) : 0;
  const orderText = `Halo ${sup?.name ?? ""}, mau pesan ${p.name}${p.sku ? ` (${p.sku})` : ""} sebanyak ${Math.max(p.min_stock * 2 - p.stock, 1)} ${p.unit}. Terima kasih.`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/stok" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
            <Icon name="back" size={16} />
            Stok barang
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-cond text-[34px] font-bold leading-none sm:text-[40px]">{p.name}</h1>
            {!p.active && <Chip>Disembunyikan</Chip>}
            {p.stock <= 0 ? <Chip tone="bad">Habis</Chip> : low ? <Chip tone="warn" pulse>Hampir habis</Chip> : <Chip tone="ok">Stok aman</Chip>}
          </div>
          <p className="mt-1 text-sm text-muted">{[p.category, p.brand, p.sku].filter(Boolean).join(", ")}</p>
        </div>
        {desk && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setAdjust(true)}>Hitung ulang stok</Button>
            <Button variant="primary" onClick={() => setEdit(true)}>
              <Icon name="edit" />
              Ubah data barang
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <Card className="flex flex-col gap-4 xl:sticky xl:top-4 xl:w-[360px] xl:shrink-0" delay={30} aria-label="Data barang">
          <div className="grid place-items-center overflow-hidden rounded-[18px] bg-soft">
            {p.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image_url} alt={p.name} className="aspect-square w-full object-cover" />
            ) : (
              <div className="flex aspect-square w-full flex-col items-center justify-center gap-3">
                <PartThumb part={p} size={96} />
                {desk && (
                  <Button size="sm" onClick={() => setEdit(true)}>
                    <Icon name="image" size={16} />
                    Tambah foto
                  </Button>
                )}
              </div>
            )}
          </div>
          <dl className="flex flex-col">
            <Info k="Lokasi simpan" v={loc ? `${loc.name}${loc.note ? `, ${loc.note}` : ""}` : "Belum diatur"} strong={!!loc} />
            <Info k="Kode barang" v={p.sku || "Belum ada"} />
            <Info k="Merek" v={p.brand || "Belum diisi"} />
            <Info k="Kategori" v={p.category} />
            <Info k="Satuan" v={p.unit} />
            <Info k="Cocok untuk" v={p.fits || "Belum diisi"} />
            <Info k="Supplier utama" v={sup ? sup.name : "Belum ada"} />
          </dl>
          {p.notes && <p className="rounded-xl bg-soft px-3.5 py-2.5 text-sm">{p.notes}</p>}
          {sup?.phone && (
            <a href={waLink(sup.phone, orderText)} target="_blank" rel="noreferrer" className={btn({ variant: "dark" })}>
              <Icon name="chat" />
              Pesan ke {sup.name}
            </a>
          )}
        </Card>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <Stat label="Stok sekarang" value={`${num(p.stock)} ${p.unit}`} sub={`Batas minimum ${p.min_stock}`} tone={low ? "warn" : undefined} delay={40} />
            <Stat label="Harga jual" value={rp(p.sell_price)} sub={`Beli ${rp(p.buy_price)}`} delay={60} />
            <Stat label="Untung per satuan" value={rp(p.sell_price - p.buy_price)} sub={`Margin ${margin}% dari harga jual`} tone={p.sell_price - p.buy_price < 0 ? "bad" : "ok"} delay={80} />
            <Stat label="Nilai stok (harga beli)" value={rp(Math.max(0, p.stock) * p.buy_price)} sub={`${num(p.stock)} x ${rp(p.buy_price)}`} delay={100} />
          </div>

          <Card className="grid grid-cols-1 gap-4 sm:grid-cols-3" delay={120} aria-label="Penjualan 30 hari">
            <div>
              <p className="text-sm text-muted">Terjual 30 hari terakhir</p>
              <p className="num mt-1 text-[28px] leading-none">
                {num(view.qty30)} {p.unit}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted">Pendapatan dan untung</p>
              <p className="num mt-1 text-[28px] leading-none">{rp(view.rev30)}</p>
              <p className="text-sm text-ok">untung {rp(view.gain30)}</p>
            </div>
            <div>
              <p className="text-sm text-muted">Perkiraan stok habis</p>
              <p className="num mt-1 text-[28px] leading-none">{view.daysLeft === null ? "Belum ada penjualan" : view.daysLeft === 0 ? "Sudah habis" : `${view.daysLeft} hari lagi`}</p>
              {view.daysLeft !== null && view.daysLeft > 0 && <p className="text-sm text-muted">Kira-kira {dateShort(addDays(startOfToday(), view.daysLeft).toISOString())}</p>}
            </div>
          </Card>

          <Card className="overflow-hidden p-0" delay={140} aria-labelledby="riw">
            <div className="px-5 pb-3 pt-4">
              <h2 id="riw" className="text-[17px] font-bold">
                Riwayat stok
              </h2>
              <p className="text-[13px] text-muted">Masuk dari belanja, keluar untuk servis, dan hasil hitung ulang</p>
            </div>
            {view.rows.length === 0 ? (
              <Empty title="Belum ada pergerakan stok">Stok berubah saat belanja, saat pelanggan setuju servis, atau saat hitung ulang.</Empty>
            ) : (
              <div className="max-h-[520px] overflow-auto">
                <table className="tbl min-w-[620px]">
                  <thead>
                    <tr>
                      <th scope="col">Waktu</th>
                      <th scope="col">Keterangan</th>
                      <th scope="col" className="r">
                        Masuk/keluar
                      </th>
                      <th scope="col" className="r">
                        Sisa
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((m) => {
                      const ref = m.ref_id ? data.refs.get(m.ref_id) : undefined;
                      const label = ref?.label ?? (m.reason === "hitung ulang" ? "Hitung ulang stok di rak" : m.reason === "batal" ? "Nota dibatalkan, stok kembali" : m.reason);
                      return (
                        <tr key={m.id}>
                          <td className="whitespace-nowrap text-sm">
                            {dateShort(m.created_at)}
                            <span className="block text-muted">{time(m.created_at)}</span>
                          </td>
                          <td>{ref?.href ? <Link href={ref.href} className="underline-offset-4 hover:underline">{label}</Link> : label}</td>
                          <td className={cn("r num text-lg", m.delta > 0 ? "text-ok" : "text-bad")}>{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                          <td className="r num text-lg">{m.after}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden p-0" delay={160} aria-labelledby="blj">
            <div className="px-5 pb-3 pt-4">
              <h2 id="blj" className="text-[17px] font-bold">
                Harga beli dari supplier
              </h2>
              <p className="text-[13px] text-muted">Harga beli di data barang adalah rata-rata dari stok yang ada</p>
            </div>
            {data.buys.length === 0 ? (
              <Empty title="Belum pernah dibelanjakan">Catat belanja di menu Belanja dan supplier.</Empty>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Tanggal</th>
                    <th scope="col">Supplier</th>
                    <th scope="col" className="r">
                      Jumlah
                    </th>
                    <th scope="col" className="r">
                      Harga satuan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.buys.map((b, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{b.purchases?.purchased_at ? dateIso(b.purchases.purchased_at) : ""}</td>
                      <td>{data.suppliers.find((s) => s.id === b.purchases?.supplier_id)?.name ?? "Tanpa supplier"}</td>
                      <td className="r">
                        {b.qty} {p.unit}
                      </td>
                      <td className="r font-semibold">{rp(b.unit_price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>

      {edit && <PartDialog part={p} suppliers={data.suppliers} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {adjust && <AdjustDialog part={p} onClose={() => setAdjust(false)} onSaved={reload} />}
    </>
  );
}

function Info({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 border-t border-line2 py-2.5 first:border-t-0">
      <dt className="shrink-0 text-sm text-muted">{k}</dt>
      <dd className={cn("text-right text-[15px]", strong && "font-bold")}>{v}</dd>
    </div>
  );
}

function Stat({ label, value, sub, tone, delay }: { label: string; value: string; sub?: string; tone?: "warn" | "ok" | "bad"; delay: number }) {
  return (
    <Card delay={delay}>
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("num mt-1 text-[26px] leading-none", tone === "warn" && "text-warn", tone === "bad" && "text-bad", tone === "ok" && "text-ok")}>{value}</p>
      {sub && <p className="mt-1 text-[13px] text-muted">{sub}</p>}
    </Card>
  );
}

function AdjustDialog({ part, onClose, onSaved }: { part: Part; onClose: () => void; onSaved: () => Promise<void> }) {
  const [count, setCount] = useState(String(part.stock));
  const [busy, setBusy] = useState(false);
  const n = parseInt(count, 10);
  const diff = Number.isNaN(n) ? 0 : n - part.stock;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (Number.isNaN(n)) return;
    setBusy(true);
    const { error } = await sb().rpc("adjust_stock", { p_part: part.id, p_new_stock: n });
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success("Stok diperbarui");
    await onSaved();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Hitung ulang stok" description={`${part.name}. Isi jumlah yang ada di rak sekarang.`}>
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <Field label={`Jumlah di rak (${part.unit})`} htmlFor="cnt">
          <Input id="cnt" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d-]/g, ""))} inputMode="numeric" autoFocus />
        </Field>
        <p className="text-sm">
          Tercatat {part.stock}. {diff !== 0 && <strong className={diff < 0 ? "text-bad" : "text-ok"}>Selisih {diff > 0 ? `+${diff}` : diff}</strong>}
        </p>
        <Button type="submit" variant="primary" busy={busy} className="self-end">
          Simpan stok
        </Button>
      </form>
    </Dialog>
  );
}
