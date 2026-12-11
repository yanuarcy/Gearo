"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, btn, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { sb, errText } from "@/lib/supabase";
import { rp, num, dateShort, waLink } from "@/lib/format";
import { STATUS, woTotal, type Customer, type Settings, type Vehicle, type WorkOrder } from "@/lib/types";

type Cust = Customer & { vehicles: Vehicle[] };

export default function PelangganPage() {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Customer> | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) setSel(id);
  }, []);

  const { data, loading, error, reload } = useLoad(async () => {
    const [c, s] = await Promise.all([sb().from("customers").select("*, vehicles(*)").order("name"), sb().from("settings").select("oil_interval_km").eq("id", 1).maybeSingle()]);
    return { custs: must(c) as Cust[], interval: (s.data as Pick<Settings, "oil_interval_km"> | null)?.oil_interval_km ?? 2000 };
  });

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.custs ?? []).filter((c) => !t || c.name.toLowerCase().includes(t) || c.phone.includes(t) || c.vehicles.some((v) => v.plate.toLowerCase().includes(t)));
  }, [data, q]);

  const current = data?.custs.find((c) => c.id === sel) ?? (list.length ? list[0] : null);

  return (
    <>
      <PageHead eyebrow={data ? `${data.custs.length} pelanggan, ${data.custs.reduce((s, c) => s + c.vehicles.length, 0)} motor tercatat` : "Pelanggan"} title="Pelanggan dan motor">
        <Button onClick={() => setEdit({})}>
          <Icon name="plus" strokeWidth={2.4} />
          Tambah pelanggan
        </Button>
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat pelanggan" />
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <Card className="flex flex-col gap-3 lg:w-[340px] lg:shrink-0" delay={40} aria-label="Daftar pelanggan">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, plat, atau WA" aria-label="Cari pelanggan" />
            {list.length === 0 ? (
              <Empty title={data?.custs.length ? "Tidak ketemu" : "Belum ada pelanggan"}>Pelanggan tercatat otomatis dari nota servis.</Empty>
            ) : (
              <div className="flex max-h-[65vh] flex-col gap-0.5 overflow-y-auto">
                {list.map((c) => {
                  const on = current?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSel(c.id)}
                      aria-current={on ? "true" : undefined}
                      className={cn("flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors", on ? "bg-ink text-white" : "hover:bg-soft")}
                    >
                      <span className={cn("grid size-[34px] shrink-0 place-items-center rounded-[10px] font-cond text-sm font-bold", on ? "bg-gear text-ink" : "bg-greybg")}>{c.name.slice(0, 2).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.name}</span>
                        <span className={cn("block truncate text-[13px]", on ? "text-[#b5b9bf]" : "text-muted")}>{c.vehicles.map((v) => v.model || v.plate).join(", ") || "Belum ada motor"}</span>
                      </span>
                      {c.vehicles[0] && <span className="plate text-sm">{c.vehicles[0].plate}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
          {current && <Detail key={current.id} cust={current} interval={data!.interval} onEdit={() => setEdit(current)} />}
        </div>
      )}
      {edit && <CustomerDialog cust={edit} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}

function Detail({ cust, interval, onEdit }: { cust: Cust; interval: number; onEdit: () => void }) {
  const { data, loading } = useLoad(async () => {
    const res = await sb().from("work_orders").select("*, vehicles(plate,model), work_order_items(name,kind,qty,unit_price)").eq("customer_id", cust.id).order("created_at", { ascending: false });
    return must(res) as unknown as WorkOrder[];
  }, [cust.id]);

  const done = (data ?? []).filter((w) => w.status !== "batal");
  const spent = done.filter((w) => w.status === "lunas").reduce((s, w) => s + woTotal(w), 0);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-5">
      <Card className="flex flex-wrap items-center gap-4" delay={60}>
        <span className="grid size-14 place-items-center rounded-2xl bg-ink font-cond text-[22px] font-bold text-gear">{cust.name.slice(0, 2).toUpperCase()}</span>
        <div className="min-w-[180px] flex-1">
          <h2 className="text-[22px] font-bold">{cust.name}</h2>
          <p className="text-sm text-muted">
            {cust.phone ? `WA ${cust.phone}` : "Nomor WA belum diisi"}, pelanggan sejak {dateShort(cust.created_at)}
          </p>
        </div>
        <div className="flex gap-6">
          <div>
            <p className="text-[13px] text-muted">Servis</p>
            <p className="num text-[26px] leading-tight">{done.length} kali</p>
          </div>
          <div>
            <p className="text-[13px] text-muted">Total belanja</p>
            <p className="num text-[26px] leading-tight">{rp(spent)}</p>
          </div>
        </div>
        <div className="flex basis-full flex-wrap gap-2">
          <Link href="/servis/baru" className={btn({ variant: "primary" })}>
            Nota servis baru
          </Link>
          {cust.phone && (
            <a href={waLink(cust.phone, `Halo ${cust.name}, `)} target="_blank" rel="noreferrer" className={btn()}>
              <Icon name="chat" />
              Kirim WA
            </a>
          )}
          <Button variant="ghost" onClick={onEdit}>
            <Icon name="edit" />
            Ubah data
          </Button>
        </div>
      </Card>

      {cust.vehicles.map((v, i) => {
        const nextKm = v.last_km ? v.last_km + interval : null;
        return (
          <Card key={v.id} className="flex flex-col gap-3" delay={90 + i * 30} aria-label={`Motor ${v.plate}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[17px] font-bold">{v.model || "Motor"}</h3>
              <span className="plate">{v.plate}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[13px] text-muted">KM terakhir</p>
                <p className="font-semibold">{v.last_km ? num(v.last_km) : "Belum dicatat"}</p>
              </div>
              <div>
                <p className="text-[13px] text-muted">Ganti oli berikutnya</p>
                <p className="font-semibold">{nextKm ? `KM ${num(nextKm)}` : "Isi KM di nota berikutnya"}</p>
              </div>
            </div>
          </Card>
        );
      })}

      <Card className="flex flex-col gap-3" delay={150} aria-labelledby="riw">
        <h2 id="riw" className="text-[17px] font-bold">
          Riwayat servis
        </h2>
        {loading && !data ? (
          <div className="skel h-24" />
        ) : done.length === 0 ? (
          <p className="text-sm text-muted">Belum ada nota.</p>
        ) : (
          <ol className="flex flex-col">
            {(data ?? []).map((w, i, arr) => (
              <li key={w.id} className="relative flex gap-3.5 pb-4 last:pb-0">
                <span className="relative flex w-3.5 shrink-0 justify-center">
                  {i < arr.length - 1 && <span className="absolute bottom-[-10px] top-[14px] w-0.5 bg-line" aria-hidden="true" />}
                  <i className={cn("relative mt-1 size-3 rounded-full shadow-[0_0_0_3px_#fff]", i === 0 && w.status !== "lunas" ? "bg-gear" : "bg-ink")} />
                </span>
                <Link href={`/servis/${w.id}`} className="-mx-2 -my-1 flex min-w-0 flex-1 flex-col rounded-xl px-2 py-1 hover:bg-soft">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <strong>
                      {dateShort(w.created_at)}
                      {w.km ? `, KM ${num(w.km)}` : ""}
                    </strong>
                    {w.status === "lunas" ? <span className="num text-[17px]">{rp(woTotal(w))}</span> : <Chip tone={STATUS[w.status].tone}>{STATUS[w.status].label}</Chip>}
                  </span>
                  <span className="text-sm text-muted">
                    {w.vehicles?.plate ? `${w.vehicles.plate}. ` : ""}
                    {(w.work_order_items ?? []).map((x) => x.name).join(", ") || w.complaint || "Belum ada rincian"}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

function CustomerDialog({ cust, onClose, onSaved }: { cust: Partial<Customer>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(cust.name ?? "");
  const [phone, setPhone] = useState(cust.phone ?? "");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = { name: name.trim(), phone: phone.trim() };
    const { error } = cust.id ? await sb().from("customers").update(row).eq("id", cust.id) : await sb().from("customers").insert(row);
    if (error) {
      setBusy(false);
      return toast.error(errText(error));
    }
    toast.success("Data pelanggan disimpan");
    await onSaved();
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={cust.id ? "Ubah pelanggan" : "Tambah pelanggan"} description="Motor pelanggan tercatat dari nota servis.">
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <Field label="Nama" htmlFor="cn">
          <Input id="cn" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="WhatsApp" htmlFor="cw">
          <Input id="cw" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="08xx xxxx xxxx" />
        </Field>
        <Button type="submit" variant="primary" busy={busy} disabled={!name.trim()} className="self-end">
          Simpan
        </Button>
      </form>
    </Dialog>
  );
}
