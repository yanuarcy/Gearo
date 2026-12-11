"use client";

import { useMemo, useState } from "react";
import { Dialog, Input, Chip } from "@/components/ui";
import { rp } from "@/lib/format";
import type { Part, Service } from "@/lib/types";

export function ServicePicker({ open, onOpenChange, services, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; services: Service[]; onPick: (s: Service) => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => services.filter((s) => s.active && s.name.toLowerCase().includes(q.trim().toLowerCase())), [services, q]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Tambah jasa" description="Pilih dari daftar harga jasa. Harga bisa diubah kasir di nota.">
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari jasa" aria-label="Cari jasa" />
      <div className="mt-3 flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
        {list.length === 0 && <p className="py-4 text-sm text-muted">Tidak ada jasa yang cocok. Tambah di menu Stok, tab Harga jasa.</p>}
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s)}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5 text-left transition-colors hover:border-ink"
          >
            <span>
              <span className="block font-semibold">{s.name}</span>
              <span className="text-xs text-muted">Sekitar {s.minutes} menit</span>
            </span>
            <strong className="whitespace-nowrap">{rp(s.price)}</strong>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function PartPicker({ open, onOpenChange, parts, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; parts: Part[]; onPick: (p: Part) => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return parts.filter((p) => p.active && (p.name.toLowerCase().includes(t) || p.category.toLowerCase().includes(t)));
  }, [parts, q]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Ambil dari stok" description="Stok baru berkurang setelah pelanggan setuju.">
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari barang atau kategori" aria-label="Cari barang" />
      <div className="mt-3 flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
        {list.length === 0 && <p className="py-4 text-sm text-muted">Tidak ada barang yang cocok. Tambah barang di menu Stok.</p>}
        {list.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5 text-left transition-colors hover:border-ink"
          >
            <span className="min-w-0">
              <span className="block font-semibold">{p.name}</span>
              <span className="text-xs text-muted">{p.category}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <Chip tone={p.stock <= 0 ? "bad" : p.stock < p.min_stock ? "warn" : "grey"}>Stok {p.stock}</Chip>
              <strong className="whitespace-nowrap">{rp(p.sell_price)}</strong>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
