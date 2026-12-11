"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, Pills, Seg, Select, Textarea } from "@/components/ui";
import { PartDialog, PartThumb } from "@/components/part-dialog";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import { rp, num, parseRp } from "@/lib/format";
import type { Part, Service, StorageLocation, Supplier } from "@/lib/types";

export default function StokPage() {
  const { profile } = useAuth();
  const desk = can.desk(profile);
  const [view, setView] = useState<"part" | "jasa" | "lokasi">("part");
  const [filter, setFilter] = useState<"semua" | "tipis">("semua");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [loc, setLoc] = useState("");
  const [editLoc, setEditLoc] = useState<Partial<StorageLocation> | null>(null);
  const [editPart, setEditPart] = useState<Partial<Part> | null>(null);
  const [editSvc, setEditSvc] = useState<Partial<Service> | null>(null);
  const [adjust, setAdjust] = useState<Part | null>(null);

  const { data, loading, error, reload } = useLoad(async () => {
    const [p, s, sup, l] = await Promise.all([
      sb().from("parts").select("*").order("name"),
      sb().from("services").select("*").order("name"),
      sb().from("suppliers").select("*").order("name"),
      sb().from("storage_locations").select("*").order("name"),
    ]);
    return { parts: must(p) as Part[], services: must(s) as Service[], suppliers: must(sup) as Supplier[], locs: must(l) as StorageLocation[] };
  });

  const parts = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.parts ?? []).filter(
      (p) =>
        p.active &&
        (filter === "semua" || p.stock < p.min_stock) &&
        (!cat || p.category === cat) &&
        (!loc || (loc === "-" ? !p.location_id : p.location_id === loc)) &&
        (!t || [p.name, p.category, p.sku, p.brand, p.fits].some((x) => (x ?? "").toLowerCase().includes(t))),
    );
  }, [data, filter, q, cat, loc]);
  const cats = useMemo(() => [...new Set((data?.parts ?? []).filter((p) => p.active).map((p) => p.category))].sort(), [data]);

  const stats = useMemo(() => {
    const act = (data?.parts ?? []).filter((p) => p.active);
    return { value: act.reduce((s, p) => s + Math.max(0, p.stock) * p.buy_price, 0), kinds: act.length, low: act.filter((p) => p.stock < p.min_stock).length };
  }, [data]);

  const supName = (id: string | null) => data?.suppliers.find((s) => s.id === id)?.name ?? "";
  const locName = (id: string | null) => data?.locs.find((l) => l.id === id)?.name ?? "";
  const newPart = () => setEditPart({ category: "", min_stock: 2, stock: 0, unit: "pcs" });

  return (
    <>
      <PageHead eyebrow="Suku cadang yang dijual dan ongkos kerja" title="Stok barang">
        <Seg
          label="Jenis"
          value={view}
          onChange={setView}
          options={[
            { value: "part", label: "Suku cadang" },
            { value: "jasa", label: "Harga jasa" },
            { value: "lokasi", label: "Lokasi rak" },
          ]}
        />
        {desk && (
          <Button variant="primary" onClick={() => (view === "part" ? newPart() : view === "jasa" ? setEditSvc({ minutes: 30 }) : setEditLoc({}))}>
            <Icon name="plus" strokeWidth={2.4} />
            {view === "part" ? "Tambah barang" : view === "jasa" ? "Tambah jasa" : "Tambah lokasi"}
          </Button>
        )}
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat stok" />
      ) : view === "part" ? (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <Card delay={40}>
              <p className="text-sm text-muted">Nilai stok (harga beli)</p>
              <p className="num mt-1 text-[32px] leading-none">{rp(stats.value)}</p>
            </Card>
            <Card delay={70}>
              <p className="text-sm text-muted">Jenis barang</p>
              <p className="num mt-1 text-[32px] leading-none">{stats.kinds}</p>
            </Card>
            <Card delay={100}>
              <p className="text-sm text-muted">Hampir habis</p>
              <p className="num mt-1 text-[32px] leading-none text-warn">{stats.low}</p>
            </Card>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Pills
              label="Saring stok"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "semua", label: "Semua barang" },
                { value: "tipis", label: `Hampir habis (${stats.low})` },
              ]}
            />
            <Select aria-label="Saring kategori" value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto">
              <option value="">Semua kategori</option>
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            <Select aria-label="Saring lokasi" value={loc} onChange={(e) => setLoc(e.target.value)} className="w-auto">
              <option value="">Semua lokasi</option>
              {data?.locs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
              <option value="-">Belum diatur</option>
            </Select>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, kode, merek, atau motor" aria-label="Cari barang" className="sm:ml-auto sm:w-72" />
          </div>
          <Card className="overflow-hidden p-0" delay={130} aria-label="Daftar suku cadang">
            {parts.length === 0 ? (
              <Empty title={data?.parts.length ? "Tidak ada barang di saringan ini" : "Belum ada barang"} action={desk && !data?.parts.length ? <Button variant="primary" onClick={newPart}>Tambah barang pertama</Button> : undefined}>
                Barang yang dijual ke pelanggan, misalnya oli, kampas rem, busi.
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl min-w-[960px]">
                  <thead>
                    <tr>
                      <th scope="col">Barang</th>
                      <th scope="col">Lokasi</th>
                      <th scope="col">Stok</th>
                      <th scope="col" className="r">Harga beli</th>
                      <th scope="col" className="r">Harga jual</th>
                      <th scope="col" className="r">Untung/pcs</th>
                      <th scope="col">Supplier</th>
                      {desk && <th scope="col"><span className="sr-only">Aksi</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {parts.map((p) => {
                      const lowp = p.stock < p.min_stock;
                      const pct = Math.min(100, Math.round((Math.max(0, p.stock) / Math.max(1, p.min_stock * 2)) * 100));
                      return (
                        <tr key={p.id}>
                          <td>
                            <Link href={`/stok/${p.id}`} className="group flex items-center gap-3">
                              <PartThumb part={p} />
                              <span className="min-w-0">
                                <span className="block font-semibold group-hover:underline group-hover:underline-offset-4">{p.name}</span>
                                <span className="block text-[13px] text-muted">
                                  {[p.category, p.brand, p.sku].filter(Boolean).join(", ")}
                                </span>
                              </span>
                            </Link>
                          </td>
                          <td className="whitespace-nowrap text-sm">{locName(p.location_id) || <span className="text-muted">Belum diatur</span>}</td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <strong className={`num min-w-6 text-[22px] ${lowp ? "text-warn" : ""}`}>{p.stock}</strong>
                              <span className="-ml-1.5 text-xs text-muted">{p.unit}</span>
                              <div className="flex min-w-[70px] flex-1 flex-col gap-1">
                                <div className="h-1.5 overflow-hidden rounded-full bg-line2">
                                  <span className={`block h-full rounded-full ${lowp ? "bg-[#e07b00]" : "bg-ok"}`} style={{ width: `${pct}%` }} />
                                </div>
                                <span className="text-xs text-muted">min {p.min_stock}</span>
                              </div>
                            </div>
                          </td>
                          <td className="r">{rp(p.buy_price)}</td>
                          <td className="r font-semibold">{rp(p.sell_price)}</td>
                          <td className="r font-semibold text-ok">{rp(p.sell_price - p.buy_price)}</td>
                          <td className="text-sm">{supName(p.supplier_id)}</td>
                          {desk && (
                            <td className="r">
                              <Button size="sm" variant="ghost" onClick={() => setAdjust(p)}>
                                Hitung ulang
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setEditPart(p)} aria-label={`Ubah ${p.name}`}>
                                <Icon name="edit" size={16} />
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <p className="text-sm text-muted">Harga beli dihitung rata-rata dari belanja. Barang di bawah batas minimum muncul di Beranda.</p>
        </>
      ) : view === "lokasi" ? (
        <LocationsView locs={data?.locs ?? []} parts={data?.parts ?? []} desk={desk} onEdit={setEditLoc} onOpen={(id) => { setLoc(id); setView("part"); }} />
      ) : (
        <Card className="overflow-hidden p-0" delay={40} aria-label="Daftar harga jasa">
          <div className="overflow-x-auto">
            <table className="tbl min-w-[560px]">
              <thead>
                <tr>
                  <th scope="col">Jasa</th>
                  <th scope="col">Perkiraan waktu</th>
                  <th scope="col" className="r">Harga</th>
                  {desk && <th scope="col"><span className="sr-only">Aksi</span></th>}
                </tr>
              </thead>
              <tbody>
                {(data?.services ?? []).map((s) => (
                  <tr key={s.id} className={s.active ? "" : "opacity-50"}>
                    <td className="font-semibold">
                      {s.name} {!s.active && <Chip>Tidak dipakai</Chip>}
                    </td>
                    <td>{s.minutes} menit</td>
                    <td className="r font-semibold">{rp(s.price)}</td>
                    {desk && (
                      <td className="r">
                        <Button size="sm" variant="ghost" onClick={() => setEditSvc(s)} aria-label={`Ubah ${s.name}`}>
                          <Icon name="edit" size={16} />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {editPart && <PartDialog part={editPart} suppliers={data?.suppliers ?? []} onClose={() => setEditPart(null)} onSaved={() => reload()} />}
      {editLoc && <LocationDialog loc={editLoc} onClose={() => setEditLoc(null)} onSaved={reload} />}
      {editSvc && <ServiceDialog svc={editSvc} onClose={() => setEditSvc(null)} onSaved={reload} />}
      {adjust && <AdjustDialog part={adjust} onClose={() => setAdjust(null)} onSaved={reload} />}
    </>
  );
}

function ServiceDialog({ svc, onClose, onSaved }: { svc: Partial<Service>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(svc.name ?? "");
  const [price, setPrice] = useState(svc.price ? num(svc.price) : "");
  const [minutes, setMinutes] = useState(String(svc.minutes ?? 30));
  const [active, setActive] = useState(svc.active ?? true);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const row = { name: name.trim(), price: parseRp(price), minutes: parseInt(minutes, 10) || 0, active };
      if (!row.name) throw new Error("Nama jasa wajib diisi.");
      if (svc.id) must(await sb().from("services").update(row).eq("id", svc.id));
      else must(await sb().from("services").insert(row));
      toast.success("Harga jasa disimpan");
      await onSaved();
      onClose();
    } catch (err) {
      toast.error(errText(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={svc.id ? "Ubah jasa" : "Tambah jasa"}>
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <Field label="Nama jasa" htmlFor="sn">
          <Input id="sn" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Harga" htmlFor="sp">
            <Input id="sp" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" />
          </Field>
          <Field label="Perkiraan menit" htmlFor="sm">
            <Input id="sm" value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="numeric" />
          </Field>
        </div>
        {svc.id && (
          <label className="flex items-center gap-2.5">
            <input type="checkbox" className="size-5 accent-[#16181b]" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Masih dipakai
          </label>
        )}
        <Button type="submit" variant="primary" busy={busy} className="self-end">
          Simpan
        </Button>
      </form>
    </Dialog>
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
    if (error) {
      setBusy(false);
      return toast.error(errText(error));
    }
    toast.success("Stok diperbarui");
    await onSaved();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Hitung ulang stok" description={`${part.name}. Isi jumlah yang ada di rak sekarang.`}>
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <Field label="Jumlah di rak" htmlFor="cnt">
          <Input id="cnt" value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" autoFocus />
        </Field>
        <p className="text-sm">
          Tercatat {part.stock}.{" "}
          {diff !== 0 && <strong className={diff < 0 ? "text-bad" : "text-ok"}>Selisih {diff > 0 ? `+${diff}` : diff}</strong>}
        </p>
        <Button type="submit" variant="primary" busy={busy} className="self-end">
          Simpan stok
        </Button>
      </form>
    </Dialog>
  );
}

function LocationsView({ locs, parts, desk, onEdit, onOpen }: { locs: StorageLocation[]; parts: Part[]; desk: boolean; onEdit: (l: StorageLocation) => void; onOpen: (id: string) => void }) {
  const unset = parts.filter((p) => p.active && !p.location_id).length;
  return (
    <>
      {locs.length === 0 ? (
        <Card>
          <Empty title="Belum ada lokasi rak">Buat lokasi seperti Rak A1 atau Gudang belakang, lalu pilih lokasinya di data barang. Mekanik jadi cepat menemukan barang.</Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {locs.map((l, i) => {
            const here = parts.filter((p) => p.active && p.location_id === l.id);
            const low = here.filter((p) => p.stock < p.min_stock).length;
            return (
              <Card key={l.id} className="flex flex-col gap-3" delay={30 + i * 25}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-xl bg-ink text-gear">
                      <Icon name="pin" />
                    </span>
                    <div>
                      <h3 className="font-cond text-2xl font-bold leading-none">{l.name}</h3>
                      <p className="mt-1 text-[13px] text-muted">{l.note || "Tanpa keterangan"}</p>
                    </div>
                  </div>
                  {desk && (
                    <Button size="sm" variant="ghost" onClick={() => onEdit(l)} aria-label={`Ubah ${l.name}`}>
                      <Icon name="edit" size={16} />
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Chip>{here.length} barang</Chip>
                  {low > 0 && <Chip tone="warn">{low} hampir habis</Chip>}
                </div>
                {here.length > 0 && (
                  <p className="line-clamp-2 text-sm text-[#4a4e54]">{here.map((p) => p.name).join(", ")}</p>
                )}
                <Button size="sm" className="self-start" onClick={() => onOpen(l.id)} disabled={here.length === 0}>
                  Lihat barangnya
                </Button>
              </Card>
            );
          })}
        </div>
      )}
      {unset > 0 && <p className="text-sm text-muted">{unset} barang belum punya lokasi simpan.</p>}
    </>
  );
}

function LocationDialog({ loc, onClose, onSaved }: { loc: Partial<StorageLocation>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(loc.name ?? "");
  const [note, setNote] = useState(loc.note ?? "");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const row = { name: name.trim(), note: note.trim() };
    const { error } = loc.id ? await sb().from("storage_locations").update(row).eq("id", loc.id) : await sb().from("storage_locations").insert(row);
    setBusy(false);
    if (error) return toast.error(/duplicate/i.test(error.message) ? "Nama lokasi ini sudah ada" : errText(error));
    toast.success("Lokasi disimpan");
    await onSaved();
    onClose();
  }

  async function remove() {
    if (!loc.id) return;
    setBusy(true);
    const { error } = await sb().from("storage_locations").delete().eq("id", loc.id);
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success("Lokasi dihapus. Barangnya jadi belum punya lokasi.");
    await onSaved();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={loc.id ? `Ubah ${loc.name}` : "Tambah lokasi rak"}>
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <Field label="Nama lokasi" htmlFor="ln" hint="Singkat dan mudah dicari, misalnya Rak A1.">
          <Input id="ln" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
        </Field>
        <Field label="Keterangan" htmlFor="lk">
          <Textarea id="lk" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misalnya oli dan cairan, dekat meja kasir" />
        </Field>
        <div className="flex flex-wrap justify-between gap-2">
          {loc.id ? (
            <Button type="button" variant="danger" onClick={remove} disabled={busy}>
              Hapus lokasi
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" busy={busy}>
            Simpan
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
