"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Select, Textarea, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useLoad, must } from "@/lib/use-load";
import { sb, errText } from "@/lib/supabase";
import { uploadPublic } from "@/lib/upload";
import { num, parseRp, rp } from "@/lib/format";
import type { Part, StorageLocation, Supplier } from "@/lib/types";

const UNITS = ["pcs", "set", "botol", "liter", "pasang", "meter", "kaleng"];

/** Photo of a part, or its initials on a neutral tile when no photo was uploaded. */
export function PartThumb({ part, size = 44, className }: { part: Pick<Part, "name" | "image_url">; size?: number; className?: string }) {
  if (part.image_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={part.image_url} alt="" width={size} height={size} loading="lazy" className={cn("shrink-0 rounded-xl border border-line bg-white object-cover", className)} style={{ width: size, height: size }} />
    );
  }
  const initials = part.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-xl bg-greybg font-cond font-bold text-[#6b6f75]", className)} style={{ width: size, height: size, fontSize: size * 0.34 }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function PartDialog({ part, suppliers, onClose, onSaved }: { part: Partial<Part>; suppliers: Supplier[]; onClose: () => void; onSaved: (id?: string) => Promise<void> | void }) {
  const isNew = !part.id;
  const meta = useLoad(async () => {
    const [c, l] = await Promise.all([sb().from("part_categories").select("name").order("name"), sb().from("storage_locations").select("*").order("name")]);
    return { cats: (must(c) as { name: string }[]).map((x) => x.name), locs: must(l) as StorageLocation[] };
  });
  const [f, setF] = useState({
    name: part.name ?? "",
    sku: part.sku ?? "",
    brand: part.brand ?? "",
    category: part.category ?? "",
    unit: part.unit ?? "pcs",
    fits: part.fits ?? "",
    location_id: part.location_id ?? "",
    supplier_id: part.supplier_id ?? "",
    buy: part.buy_price ? num(part.buy_price) : "",
    sell: part.sell_price ? num(part.sell_price) : "",
    stock: String(part.stock ?? 0),
    min_stock: String(part.min_stock ?? 2),
    notes: part.notes ?? "",
    image_url: part.image_url ?? null,
  });
  const [newLoc, setNewLoc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const cats = meta.data?.cats ?? [];
  const catIsNew = f.category.trim() !== "" && !cats.some((c) => c.toLowerCase() === f.category.trim().toLowerCase());
  const buy = parseRp(f.buy);
  const sell = parseRp(f.sell);
  const margin = sell > 0 ? Math.round(((sell - buy) / sell) * 100) : 0;

  async function pickImage(file: File) {
    setUploading(true);
    try {
      set("image_url", await uploadPublic("parts", file, { max: 900 }));
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (!f.name.trim()) throw new Error("Nama barang wajib diisi.");
      let locId = f.location_id || null;
      if (newLoc !== null) {
        const name = newLoc.trim();
        if (name) {
          const existing = meta.data?.locs.find((l) => l.name.toLowerCase() === name.toLowerCase());
          locId = existing ? existing.id : (must(await sb().from("storage_locations").insert({ name }).select("id").single()) as { id: string }).id;
        }
      }
      const row = {
        name: f.name.trim(),
        sku: f.sku.trim(),
        brand: f.brand.trim(),
        category: f.category.trim() || "Lainnya",
        unit: f.unit.trim() || "pcs",
        fits: f.fits.trim(),
        location_id: locId,
        supplier_id: f.supplier_id || null,
        buy_price: buy,
        sell_price: sell,
        min_stock: parseInt(f.min_stock, 10) || 0,
        notes: f.notes.trim(),
        image_url: f.image_url,
      };
      let id = part.id;
      if (isNew) id = (must(await sb().from("parts").insert({ ...row, stock: parseInt(f.stock, 10) || 0 }).select("id").single()) as { id: string }).id;
      else must(await sb().from("parts").update(row).eq("id", part.id!));
      toast.success(isNew ? "Barang ditambahkan" : "Barang diperbarui");
      if (catIsNew) toast.message(`Kategori ${row.category} ditambahkan ke pilihan`);
      await onSaved(id);
      onClose();
    } catch (err) {
      toast.error(errText(err));
      setBusy(false);
    }
  }

  async function archive() {
    setBusy(true);
    const { error } = await sb().from("parts").update({ active: false }).eq("id", part.id!);
    if (error) {
      setBusy(false);
      return toast.error(errText(error));
    }
    toast.success("Barang disembunyikan dari daftar");
    await onSaved();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={isNew ? "Tambah barang" : `Ubah ${part.name}`} wide="xl">
      <form onSubmit={save} className="flex flex-col gap-5">
        <div className="flex flex-col gap-5 md:flex-row">
          <div className="flex shrink-0 flex-col items-center gap-2 md:w-[200px]">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative grid size-[180px] place-items-center overflow-hidden rounded-[20px] border border-dashed border-[#bdbeb8] bg-soft text-muted transition-colors hover:border-ink"
              aria-label={f.image_url ? "Ganti foto barang" : "Tambah foto barang"}
            >
              {f.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.image_url} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-1.5 px-4 text-center text-sm">
                  <Icon name="image" size={28} />
                  Foto barang
                  <span className="text-xs">Opsional, memudahkan mencari di rak</span>
                </span>
              )}
              {uploading && <span className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-semibold text-ink">Mengunggah</span>}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void pickImage(e.target.files[0])} />
            {f.image_url && (
              <Button type="button" size="sm" variant="ghost" onClick={() => set("image_url", null)}>
                Hapus foto
              </Button>
            )}
          </div>

          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Field label="Nama barang" htmlFor="pn" className="sm:col-span-2">
              <Input id="pn" value={f.name} onChange={(e) => set("name", e.target.value)} required autoFocus={isNew} placeholder="Kampas rem depan Beat" />
            </Field>
            <Field label="Kode barang" htmlFor="pk" hint="Kode sendiri atau nomor part pabrik. Boleh kosong.">
              <Input id="pk" value={f.sku} onChange={(e) => set("sku", e.target.value.toUpperCase())} placeholder="REM-BEAT-DPN" />
            </Field>
            <Field label="Merek" htmlFor="pmk">
              <Input id="pmk" value={f.brand} onChange={(e) => set("brand", e.target.value)} placeholder="AHM, NGK, IRC" />
            </Field>
            <Field label="Kategori" htmlFor="pc" hint={catIsNew ? `Kategori baru "${f.category.trim()}" ikut tersimpan jadi pilihan.` : "Pilih atau ketik kategori baru."}>
              <Input id="pc" list="cat-list" value={f.category} onChange={(e) => set("category", e.target.value)} placeholder="Oli, Rem, CVT" autoComplete="off" />
              <datalist id="cat-list">
                {cats.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Satuan" htmlFor="pu">
              <Input id="pu" list="unit-list" value={f.unit} onChange={(e) => set("unit", e.target.value)} autoComplete="off" />
              <datalist id="unit-list">
                {UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
            <Field label="Cocok untuk motor" htmlFor="pf" className="sm:col-span-2" hint="Membantu kasir dan mekanik memilih barang yang pas.">
              <Input id="pf" value={f.fits} onChange={(e) => set("fits", e.target.value)} placeholder="Beat, Scoopy, Vario 110" />
            </Field>
          </div>
        </div>

        <fieldset className="grid grid-cols-1 gap-3.5 rounded-2xl border border-line p-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-bold">Lokasi dan supplier</legend>
          <Field label="Lokasi simpan" htmlFor="pl" hint={newLoc === null ? "Rak atau tempat barang ini disimpan." : "Lokasi baru tersimpan bersama barang."}>
            {newLoc === null ? (
              <div className="flex gap-2">
                <Select id="pl" value={f.location_id} onChange={(e) => set("location_id", e.target.value)}>
                  <option value="">Belum diatur</option>
                  {meta.data?.locs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                      {l.note ? `, ${l.note}` : ""}
                    </option>
                  ))}
                </Select>
                <Button type="button" onClick={() => setNewLoc("")} className="shrink-0">
                  <Icon name="plus" size={16} strokeWidth={2.4} />
                  Baru
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Input id="pl" value={newLoc} onChange={(e) => setNewLoc(e.target.value)} placeholder="Rak C1" autoFocus />
                <Button type="button" variant="ghost" onClick={() => setNewLoc(null)} className="shrink-0">
                  Batal
                </Button>
              </div>
            )}
          </Field>
          <Field label="Supplier utama" htmlFor="ps">
            <Select id="ps" value={f.supplier_id} onChange={(e) => set("supplier_id", e.target.value)}>
              <option value="">Belum ada</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </fieldset>

        <fieldset className="grid grid-cols-2 gap-3.5 rounded-2xl border border-line p-4 sm:grid-cols-4">
          <legend className="px-1 text-sm font-bold">Harga dan stok</legend>
          <Field label="Harga beli" htmlFor="pb">
            <Input id="pb" value={f.buy} onChange={(e) => set("buy", e.target.value)} inputMode="numeric" placeholder="48.000" className="text-right" />
          </Field>
          <Field label="Harga jual" htmlFor="pj">
            <Input id="pj" value={f.sell} onChange={(e) => set("sell", e.target.value)} inputMode="numeric" placeholder="58.000" className="text-right" />
          </Field>
          {isNew ? (
            <Field label="Stok awal" htmlFor="pst" hint="Setelah ini, stok bertambah lewat Belanja.">
              <Input id="pst" value={f.stock} onChange={(e) => set("stock", e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
            </Field>
          ) : (
            <Field label="Stok sekarang" htmlFor="pst2" hint="Ubah lewat Hitung ulang.">
              <Input id="pst2" value={`${part.stock ?? 0} ${f.unit}`} disabled />
            </Field>
          )}
          <Field label="Batas minimum" htmlFor="pm" hint="Di bawah ini ditandai hampir habis.">
            <Input id="pm" value={f.min_stock} onChange={(e) => set("min_stock", e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
          </Field>
          {sell > 0 && buy > 0 && (
            <p className="col-span-2 text-sm sm:col-span-4">
              Untung per {f.unit || "barang"}: <strong className={sell - buy < 0 ? "text-bad" : "text-ok"}>{rp(sell - buy)}</strong>, margin {margin}% dari harga jual.
            </p>
          )}
        </fieldset>

        <Field label="Catatan" htmlFor="pnt">
          <Textarea id="pnt" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Misalnya ukuran, nomor seri, atau cara pasang" />
        </Field>

        <div className="flex flex-wrap justify-between gap-2">
          {!isNew ? (
            <Button type="button" variant="danger" onClick={archive} disabled={busy}>
              Sembunyikan barang
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" variant="primary" busy={busy} disabled={uploading}>
              Simpan barang
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
