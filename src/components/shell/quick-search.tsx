"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, Input, Chip } from "@/components/ui";
import { sb } from "@/lib/supabase";
import { STATUS, type WorkOrder } from "@/lib/types";
import { dateShort } from "@/lib/format";

type Hit = { kind: "wo"; wo: WorkOrder } | { kind: "cust"; id: string; name: string; plates: string };

/** Search across nota numbers, plates and customer names, opened with the "/" key. */
export function QuickSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    let alive = true;
    setBusy(true);
    const t = setTimeout(async () => {
      const like = `%${term.replace(/[%_,()]/g, " ")}%`;
      const plateLike = `%${term.toUpperCase().replace(/[^A-Z0-9]/g, "%")}%`;
      const [veh, cust, nota] = await Promise.all([
        sb().from("vehicles").select("id").ilike("plate", plateLike).limit(10),
        sb().from("customers").select("id,name,vehicles(plate)").ilike("name", like).limit(6),
        sb().from("work_orders").select("*, vehicles(plate,model), customers(name,phone)").ilike("number", like).limit(6),
      ]);
      const vehIds = ((veh.data as { id: string }[]) ?? []).map((v) => v.id);
      const byPlate = vehIds.length
        ? await sb().from("work_orders").select("*, vehicles(plate,model), customers(name,phone)").in("vehicle_id", vehIds).order("created_at", { ascending: false }).limit(8)
        : { data: [] };
      if (!alive) return;
      const seen = new Set<string>();
      const wos: Hit[] = [];
      for (const w of [...((nota.data as WorkOrder[]) ?? []), ...((byPlate.data as WorkOrder[]) ?? [])]) {
        if (seen.has(w.id)) continue;
        seen.add(w.id);
        wos.push({ kind: "wo", wo: w });
      }
      const cs: Hit[] = ((cust.data as { id: string; name: string; vehicles: { plate: string }[] }[]) ?? []).map((c) => ({
        kind: "cust",
        id: c.id,
        name: c.name,
        plates: (c.vehicles ?? []).map((v) => v.plate).join(", "),
      }));
      setHits([...wos, ...cs]);
      setBusy(false);
    }, 220);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  function go(h: Hit) {
    onOpenChange(false);
    router.push(h.kind === "wo" ? `/servis/${h.wo.id}` : `/pelanggan?id=${h.id}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Cari" description="Ketik plat nomor, nama pelanggan, atau nomor nota.">
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Misalnya L 4512 atau Budi" aria-label="Kata kunci" />
      <div className="mt-3 flex max-h-[50vh] flex-col gap-1 overflow-y-auto" aria-live="polite">
        {q.trim().length >= 2 && !busy && hits.length === 0 && <p className="px-1 py-4 text-sm text-muted">Tidak ada yang cocok.</p>}
        {hits.map((h) =>
          h.kind === "wo" ? (
            <button key={h.wo.id} type="button" onClick={() => go(h)} className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-soft">
              <span className="plate text-sm">{h.wo.vehicles?.plate ?? "Tanpa motor"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{h.wo.customers?.name ?? h.wo.vehicles?.model ?? "Penjualan"}</span>
                <span className="block text-xs text-muted">
                  {h.wo.number}, {dateShort(h.wo.created_at)}
                </span>
              </span>
              <Chip tone={STATUS[h.wo.status].tone}>{STATUS[h.wo.status].label}</Chip>
            </button>
          ) : (
            <button key={h.id} type="button" onClick={() => go(h)} className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-soft">
              <span className="grid size-9 place-items-center rounded-[10px] bg-greybg font-cond font-bold">{h.name.slice(0, 2).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{h.name}</span>
                <span className="block text-xs text-muted">{h.plates || "Belum ada motor"}</span>
              </span>
            </button>
          ),
        )}
      </div>
    </Dialog>
  );
}
