"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, Seg, Select, Textarea } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { sb, errText } from "@/lib/supabase";
import { usePin } from "@/components/pin";
import { waLink, addDays } from "@/lib/format";
import { rp, num, parseRp, dateShort, isoDate, startOfMonth, monthLong } from "@/lib/format";
import type { Part, Supplier } from "@/lib/types";

type Row = { key: number; part_id: string; qty: string; price: string };
type Prefill = { id: number; supplier: string; rows: { part_id: string; qty: number; price: number }[] };
type Purchase = { id: string; supplier_id: string | null; ref_no: string; purchased_at: string; payment: string; due_date: string | null; paid: boolean; total: number; purchase_items: { name: string; qty: number; unit_price: number }[] };

let rowKey = 1;
const blank = (): Row => ({ key: rowKey++, part_id: "", qty: "1", price: "" });

export default function BelanjaPage() {
  const [tab, setTab] = useState<"saran" | "catat" | "riwayat" | "supplier">("catat");
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const { data, loading, error, reload } = useLoad(async () => {
    const [p, s, b, mv, st] = await Promise.all([
      sb().from("parts").select("*").eq("active", true).order("name"),
      sb().from("suppliers").select("*").order("name"),
      sb().from("purchases").select("*, purchase_items(name,qty,unit_price)").gte("purchased_at", isoDate(new Date(startOfMonth().getTime() - 62 * 864e5))).order("purchased_at", { ascending: false }).order("created_at", { ascending: false }),
      sb().from("stock_moves").select("part_id,delta").eq("reason", "servis").gte("created_at", addDays(new Date(), -30).toISOString()),
      sb().from("settings").select("shop_name").order("id").limit(1).maybeSingle(),
    ]);
    return {
      parts: must(p) as Part[],
      suppliers: must(s) as Supplier[],
      buys: must(b) as Purchase[],
      moves: must(mv) as { part_id: string; delta: number }[],
      shop: (st.data as { shop_name: string } | null)?.shop_name || "GEARO",
    };
  });

  return (
    <>
      <PageHead eyebrow="Barang masuk dari supplier menambah stok dan jadi harga beli" title="Belanja barang">
        <Seg
          label="Bagian"
          className="max-w-full overflow-x-auto"
          value={tab}
          onChange={setTab}
          options={[
            { value: "saran", label: "Saran belanja" },
            { value: "catat", label: "Catat belanja" },
            { value: "riwayat", label: "Riwayat" },
            { value: "supplier", label: "Supplier" },
          ]}
        />
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat belanja" />
      ) : !data ? null : tab === "saran" ? (
        <Saran
          parts={data.parts}
          suppliers={data.suppliers}
          moves={data.moves}
          shop={data.shop}
          onUse={(pf) => {
            setPrefill(pf);
            setTab("catat");
          }}
        />
      ) : tab === "catat" ? (
        <Catat key={prefill?.id ?? 0} prefill={prefill} parts={data.parts} suppliers={data.suppliers} onSaved={async () => {
          setPrefill(null);
          await reload();
          setTab("riwayat");
        }} />
      ) : tab === "riwayat" ? (
        <Riwayat buys={data.buys} suppliers={data.suppliers} onChange={reload} />
      ) : (
        <Suppliers suppliers={data.suppliers} buys={data.buys} onChange={reload} />
      )}
    </>
  );
}

function Catat({ parts, suppliers, onSaved, prefill }: { parts: Part[]; suppliers: Supplier[]; onSaved: () => Promise<void>; prefill: Prefill | null }) {
  const need = usePin();
  const [sup, setSup] = useState(prefill?.supplier ?? "");
  const [date, setDate] = useState(isoDate());
  const [ref, setRef] = useState("");
  const [rows, setRows] = useState<Row[]>(() =>
    prefill?.rows.length ? prefill.rows.map((r) => ({ key: rowKey++, part_id: r.part_id, qty: String(r.qty), price: num(r.price) })) : [blank()],
  );
  const [pay, setPay] = useState<"tunai" | "transfer" | "tempo">("tunai");
  const [fromDrawer, setFromDrawer] = useState(false);
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (k: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  const total = rows.reduce((s, r) => s + (parseInt(r.qty, 10) || 0) * parseRp(r.price), 0);
  const valid = rows.filter((r) => r.part_id && (parseInt(r.qty, 10) || 0) > 0);

  async function save() {
    if (!(await need("spend", "mencatat belanja"))) return;
    setBusy(true);
    const { error } = await sb().rpc("create_purchase", {
      p_supplier: sup || null,
      p_ref: ref,
      p_date: date,
      p_payment: pay,
      p_due: pay === "tempo" && due ? due : null,
      p_items: valid.map((r) => ({ part_id: r.part_id, qty: parseInt(r.qty, 10), unit_price: parseRp(r.price) })),
      p_from_drawer: pay === "tunai" && fromDrawer,
    });
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success("Belanja disimpan, stok bertambah");
    setRows([blank()]);
    setRef("");
    await onSaved();
  }

  if (parts.length === 0) {
    return (
      <Card>
        <Empty title="Belum ada barang">Tambahkan barang dulu di menu Stok, lalu catat belanjanya di sini.</Empty>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-4" delay={40} aria-label="Catat belanja">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Field label="Supplier" htmlFor="sup">
          <Select id="sup" value={sup} onChange={(e) => setSup(e.target.value)}>
            <option value="">Tanpa supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tanggal" htmlFor="tgl">
          <Input id="tgl" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Nomor nota supplier" htmlFor="ref">
          <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Boleh kosong" />
        </Field>
      </div>

      <div className="overflow-x-auto rounded-[14px] border border-line">
        <table className="tbl min-w-[620px]">
          <thead>
            <tr>
              <th scope="col">Barang</th>
              <th scope="col" className="w-24">Jumlah</th>
              <th scope="col" className="w-40">Harga beli</th>
              <th scope="col" className="r w-36">Subtotal</th>
              <th scope="col" className="w-12"><span className="sr-only">Hapus</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const p = parts.find((x) => x.id === r.part_id);
              const q = parseInt(r.qty, 10) || 0;
              return (
                <tr key={r.key}>
                  <td>
                    <Select
                      value={r.part_id}
                      aria-label={`Barang baris ${i + 1}`}
                      onChange={(e) => {
                        const np = parts.find((x) => x.id === e.target.value);
                        set(r.key, { part_id: e.target.value, price: np && !r.price ? num(np.buy_price) : r.price });
                      }}
                    >
                      <option value="">Pilih barang</option>
                      {parts.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </Select>
                    {p && (
                      <p className="mt-1 text-xs text-muted">
                        Stok {p.stock} menjadi {p.stock + q}
                        {parseRp(r.price) && parseRp(r.price) !== p.buy_price ? `, harga beli lama ${rp(p.buy_price)}` : ""}
                      </p>
                    )}
                  </td>
                  <td>
                    <Input value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} inputMode="numeric" className="text-center" aria-label={`Jumlah baris ${i + 1}`} />
                  </td>
                  <td>
                    <Input value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} inputMode="numeric" className="text-right" aria-label={`Harga beli baris ${i + 1}`} />
                  </td>
                  <td className="r font-semibold">{rp(q * parseRp(r.price))}</td>
                  <td>
                    {rows.length > 1 && (
                      <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-soft hover:text-bad" aria-label={`Hapus baris ${i + 1}`}>
                        <Icon name="x" size={16} strokeWidth={2.2} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex justify-between gap-3 border-t border-line px-4 py-3 font-bold">
          <span>Total belanja</span>
          <span className="num text-[22px]">{rp(total)}</span>
        </div>
      </div>
      <Button variant="dashed" className="self-start" onClick={() => setRows((rs) => [...rs, blank()])}>
        <Icon name="plus" size={16} strokeWidth={2.4} />
        Tambah baris barang
      </Button>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold text-[#4a4e54]">Pembayaran ke supplier</legend>
        <div className="flex flex-wrap items-end gap-2">
          <Seg
            label="Cara bayar ke supplier"
            value={pay}
            onChange={setPay}
            options={[
              { value: "tunai", label: "Tunai" },
              { value: "transfer", label: "Transfer" },
              { value: "tempo", label: "Tempo" },
            ]}
          />
          {pay === "tempo" && (
            <Field label="Jatuh tempo" htmlFor="due">
              <Input id="due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </Field>
          )}
        </div>
        {pay === "tunai" && (
          <label className="mt-1 flex items-start gap-2.5 text-[15px]">
            <input type="checkbox" className="mt-0.5 size-5 accent-[#16181b]" checked={fromDrawer} onChange={(e) => setFromDrawer(e.target.checked)} />
            Uangnya diambil dari laci kasir (masuk hitungan tutup kasir)
          </label>
        )}
      </fieldset>
      <Button variant="primary" size="lg" className="self-end" busy={busy} disabled={valid.length === 0} onClick={save}>
        Simpan, stok bertambah
      </Button>
    </Card>
  );
}

function Riwayat({ buys, suppliers, onChange }: { buys: Purchase[]; suppliers: Supplier[]; onChange: () => Promise<void> }) {
  const name = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? "Tanpa supplier";
  const month = buys.filter((b) => b.purchased_at >= isoDate(startOfMonth()));
  const total = month.reduce((s, b) => s + b.total, 0);

  async function markPaid(b: Purchase) {
    const { error } = await sb().from("purchases").update({ paid: true }).eq("id", b.id);
    if (error) return toast.error(errText(error));
    toast.success("Tempo ditandai lunas");
    await onChange();
  }

  return (
    <Card className="overflow-hidden p-0" delay={40} aria-label="Riwayat belanja">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-3 pt-4">
        <h2 className="text-[17px] font-bold">Belanja {monthLong()}</h2>
        <strong className="num text-xl">{rp(total)}</strong>
      </div>
      {buys.length === 0 ? (
        <Empty title="Belum ada belanja">Belanja yang dicatat akan muncul di sini.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="tbl min-w-[720px]">
            <thead>
              <tr>
                <th scope="col">Tanggal</th>
                <th scope="col">Supplier</th>
                <th scope="col">Barang</th>
                <th scope="col">Bayar</th>
                <th scope="col" className="r">Total</th>
              </tr>
            </thead>
            <tbody>
              {buys.map((b) => (
                <tr key={b.id}>
                  <td className="whitespace-nowrap">{dateShort(b.purchased_at)}</td>
                  <td>
                    <div className="font-semibold">{name(b.supplier_id)}</div>
                    {b.ref_no && <div className="text-[13px] text-muted">{b.ref_no}</div>}
                  </td>
                  <td className="text-sm">{b.purchase_items.map((i) => `${i.name} x${i.qty}`).join(", ")}</td>
                  <td>
                    {b.payment === "tempo" && !b.paid ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip tone="warn">Tempo{b.due_date ? ` ${dateShort(b.due_date)}` : ""}</Chip>
                        <Button size="sm" variant="ghost" onClick={() => markPaid(b)}>
                          Tandai lunas
                        </Button>
                      </div>
                    ) : (
                      <span className="capitalize">{b.payment === "tempo" ? "Tempo, lunas" : b.payment}</span>
                    )}
                  </td>
                  <td className="r font-semibold">{rp(b.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Suppliers({ suppliers, buys, onChange }: { suppliers: Supplier[]; buys: Purchase[]; onChange: () => Promise<void> }) {
  const [edit, setEdit] = useState<Partial<Supplier> | null>(null);
  const monthStart = isoDate(startOfMonth());
  return (
    <>
      <Card className="overflow-hidden p-0" delay={40} aria-label="Supplier">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4">
          <h2 className="text-[17px] font-bold">Supplier</h2>
          <Button size="sm" variant="primary" onClick={() => setEdit({})}>
            <Icon name="plus" size={16} strokeWidth={2.4} />
            Tambah supplier
          </Button>
        </div>
        {suppliers.length === 0 ? (
          <Empty title="Belum ada supplier">Toko atau distributor tempat bengkel belanja barang.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[720px]">
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">WhatsApp</th>
                  <th scope="col">Catatan</th>
                  <th scope="col" className="r">Belanja bulan ini</th>
                  <th scope="col" className="r">Belum dibayar</th>
                  <th scope="col"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => {
                  const mine = buys.filter((b) => b.supplier_id === s.id);
                  const month = mine.filter((b) => b.purchased_at >= monthStart).reduce((t, b) => t + b.total, 0);
                  const owed = mine.filter((b) => !b.paid).reduce((t, b) => t + b.total, 0);
                  return (
                    <tr key={s.id}>
                      <td className="font-semibold">{s.name}</td>
                      <td className="text-sm">{s.phone || <span className="text-muted">Belum diisi</span>}</td>
                      <td className="text-sm">{s.notes}</td>
                      <td className="r">{rp(month)}</td>
                      <td className={`r ${owed ? "font-bold text-warn" : ""}`}>{rp(owed)}</td>
                      <td className="r">
                        <Button size="sm" variant="ghost" onClick={() => setEdit(s)} aria-label={`Ubah ${s.name}`}>
                          <Icon name="edit" size={16} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {edit && <SupplierDialog sup={edit} onClose={() => setEdit(null)} onSaved={onChange} />}
    </>
  );
}

function SupplierDialog({ sup, onClose, onSaved }: { sup: Partial<Supplier>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(sup.name ?? "");
  const [phone, setPhone] = useState(sup.phone ?? "");
  const [notes, setNotes] = useState(sup.notes ?? "");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = { name: name.trim(), phone: phone.trim(), notes: notes.trim() };
    const { error } = sup.id ? await sb().from("suppliers").update(row).eq("id", sup.id) : await sb().from("suppliers").insert(row);
    if (error) {
      setBusy(false);
      return toast.error(errText(error));
    }
    toast.success("Supplier disimpan");
    await onSaved();
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={sup.id ? "Ubah supplier" : "Tambah supplier"}>
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <Field label="Nama" htmlFor="sn">
          <Input id="sn" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="WhatsApp" htmlFor="sw">
          <Input id="sw" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </Field>
        <Field label="Biasa beli apa" htmlFor="sc">
          <Textarea id="sc" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" busy={busy} disabled={!name.trim()} className="self-end">
          Simpan
        </Button>
      </form>
    </Dialog>
  );
}

interface Suggest {
  part: Part;
  used: number;
  qty: number;
}

/** Parts that will run out soon, from the minimum stock and how fast they sold in the last 30 days. */
function Saran({ parts, suppliers, moves, shop, onUse }: { parts: Part[]; suppliers: Supplier[]; moves: { part_id: string; delta: number }[]; shop: string; onUse: (p: Prefill) => void }) {
  const groups = useMemo(() => {
    const used = new Map<string, number>();
    for (const m of moves) used.set(m.part_id, (used.get(m.part_id) ?? 0) - m.delta);
    const list: Suggest[] = [];
    for (const p of parts) {
      const u = Math.max(0, used.get(p.id) ?? 0);
      const daily = u / 30;
      const reorder = Math.max(p.min_stock, Math.ceil(daily * 7));
      if (p.stock > reorder) continue;
      const target = Math.max(p.min_stock * 2, Math.ceil(daily * 21));
      list.push({ part: p, used: u, qty: Math.max(1, target - p.stock) });
    }
    const by = new Map<string, Suggest[]>();
    for (const x of list) {
      const k = x.part.supplier_id ?? "";
      by.set(k, [...(by.get(k) ?? []), x]);
    }
    return [...by.entries()].map(([sid, items]) => ({ sup: suppliers.find((s) => s.id === sid) ?? null, items }));
  }, [parts, suppliers, moves]);

  if (groups.length === 0)
    return (
      <Card>
        <Empty title="Stok masih cukup">Saran belanja muncul saat stok mendekati batas minimum atau hampir habis dengan laju jual 30 hari terakhir.</Empty>
      </Card>
    );

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Dihitung dari batas minimum dan barang yang terpakai di nota servis 30 hari terakhir. Jumlah saran cukup untuk sekitar 3 minggu.</p>
      {groups.map((g, gi) => {
        const total = g.items.reduce((s, x) => s + x.qty * x.part.buy_price, 0);
        const order = [`Halo ${g.sup?.name ?? ""}, kami mau pesan:`, ...g.items.map((x) => `- ${x.part.name} x ${x.qty}`), `Terima kasih, ${shop}.`].join("\n");
        return (
          <Card key={g.sup?.id ?? "none"} className="overflow-hidden p-0" delay={40 + gi * 40} aria-label={`Saran belanja ${g.sup?.name ?? "tanpa supplier"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4">
              <div>
                <h2 className="text-[17px] font-bold">{g.sup?.name ?? "Belum ada supplier"}</h2>
                <p className="text-[13px] text-muted">
                  {g.items.length} barang, perkiraan {rp(total)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {g.sup?.phone && (
                  <a href={waLink(g.sup.phone, order)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold hover:border-ink">
                    <Icon name="chat" size={16} />
                    Pesan lewat WA
                  </a>
                )}
                <Button size="sm" variant="primary" onClick={() => onUse({ id: Date.now(), supplier: g.sup?.id ?? "", rows: g.items.map((x) => ({ part_id: x.part.id, qty: x.qty, price: x.part.buy_price })) })}>
                  Masukkan ke catatan belanja
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl min-w-[560px]">
                <thead>
                  <tr>
                    <th scope="col">Barang</th>
                    <th scope="col" className="r">
                      Stok
                    </th>
                    <th scope="col" className="r">
                      Terpakai 30 hari
                    </th>
                    <th scope="col" className="r">
                      Saran beli
                    </th>
                    <th scope="col" className="r">
                      Perkiraan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((x) => (
                    <tr key={x.part.id}>
                      <td className="font-semibold">{x.part.name}</td>
                      <td className="r">
                        <span className={x.part.stock < x.part.min_stock ? "font-bold text-warn" : ""}>{x.part.stock}</span>
                        <span className="text-muted"> / min {x.part.min_stock}</span>
                      </td>
                      <td className="r">{x.used}</td>
                      <td className="r num text-lg">{x.qty}</td>
                      <td className="r">{rp(x.qty * x.part.buy_price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
