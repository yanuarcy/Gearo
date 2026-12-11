"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, Chip, ErrorNote, Field, Input, Textarea, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { ServicePicker, PartPicker } from "@/components/pickers";
import { useLoad, must } from "@/lib/use-load";
import { useWorkOrderLive } from "@/lib/realtime";
import { sb, errText } from "@/lib/supabase";
import { rp, num, parseRp, time, minutesSince } from "@/lib/format";
import { STATUS, itemsTotal, type Part, type Service, type WoItem, type WorkOrder } from "@/lib/types";

export default function KerjaDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, loading, error, reload } = useLoad(async () => {
    const [wo, services, parts] = await Promise.all([
      sb().from("work_orders").select("*, vehicles(plate,model), customers(name), mechanics(name), work_order_items(*)").eq("id", id).single(),
      sb().from("services").select("*").eq("active", true).order("name"),
      sb().from("parts").select("*").eq("active", true).order("name"),
    ]);
    const w = must(wo) as unknown as WorkOrder;
    w.work_order_items = (w.work_order_items ?? []).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
    return { wo: w, services: must(services) as Service[], parts: must(parts) as Part[] };
  }, [id]);
  useWorkOrderLive(() => void reload(), id);

  const [pick, setPick] = useState<"jasa" | "part" | null>(null);
  const [form, setForm] = useState({ km: "", check_notes: "", tools_needed: "", extra_findings: "" });
  const [dirty, setDirty] = useState(false);
  const [finding, setFinding] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (data && !dirty) {
      setForm({ km: data.wo.km ? num(data.wo.km) : "", check_notes: data.wo.check_notes ?? "", tools_needed: data.wo.tools_needed ?? "", extra_findings: data.wo.extra_findings ?? "" });
      setNote(data.wo.work_note ?? "");
    }
  }, [data, dirty]);

  async function act(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key);
    try {
      await fn();
      if (ok) toast.success(ok);
      await reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <GearLoader label="Membuka motor" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const { wo, services, parts } = data;
  const items = wo.work_order_items ?? [];
  const done = items.filter((i) => i.done).length;
  const set = (k: keyof typeof form, v: string) => {
    setForm({ ...form, [k]: v });
    setDirty(true);
  };

  const add = (kind: "jasa" | "part", row: Service | Part) =>
    act("add", async () => {
      setPick(null);
      must(
        await sb()
          .from("work_order_items")
          .insert({
            work_order_id: wo.id,
            kind,
            service_id: kind === "jasa" ? row.id : null,
            part_id: kind === "part" ? row.id : null,
            name: row.name,
            unit_price: kind === "jasa" ? (row as Service).price : (row as Part).sell_price,
          }),
      );
    });

  const toggle = (it: WoItem) => act(`t-${it.id}`, async () => must(await sb().from("work_order_items").update({ done: !it.done }).eq("id", it.id)));

  const sendCheck = () =>
    act("send", async () => {
      must(
        await sb()
          .from("work_orders")
          .update({ km: parseRp(form.km) || null, check_notes: form.check_notes, tools_needed: form.tools_needed, extra_findings: form.extra_findings, status: "menunggu_setuju", checked_at: new Date().toISOString() })
          .eq("id", wo.id),
      );
      setDirty(false);
    }, "Terkirim ke kasir");

  const finish = () =>
    act("finish", async () => {
      must(await sb().from("work_orders").update({ status: "selesai", finished_at: new Date().toISOString(), work_note: note.trim() || null }).eq("id", wo.id));
      router.push("/kerja");
    }, "Selesai, kasir sudah dikabari");

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div>
        <Link href="/kerja" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
          <Icon name="back" size={16} />
          Daftar kerja
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="font-cond text-[38px] font-bold leading-none">{wo.vehicles?.plate}</h1>
          <Chip tone={STATUS[wo.status].tone} pulse={wo.status === "dikerjakan"}>
            {STATUS[wo.status].label}
          </Chip>
        </div>
        <p className="mt-1 text-sm text-muted">
          {wo.status === "dikerjakan" ? `${wo.number}, dikerjakan ${minutesSince(wo.approved_at)}` : wo.status === "cek" ? `Cek motor, ${wo.number}` : wo.number}
        </p>
      </div>

      <Card className="flex flex-col gap-1" delay={30}>
        <p className="text-lg font-bold">{wo.vehicles?.model}</p>
        <p className="text-sm text-muted">
          {wo.customers?.name}
          {wo.km ? `, KM ${num(wo.km)}` : ""}
        </p>
        <p className="mt-2 rounded-xl bg-soft px-3 py-2 text-[15px]">
          <span className="font-semibold">Keluhan dari kasir:</span> {wo.complaint || "tidak diisi"}
        </p>
        {wo.status === "dikerjakan" && wo.approved_at && (
          <p className="mt-1 text-sm text-ok">
            Estimasi {rp(itemsTotal(items))} disetujui {wo.customers?.name ?? "pelanggan"} {wo.approval_method === "wa" ? "lewat WA" : "di kasir"}, {time(wo.approved_at)}
          </p>
        )}
      </Card>

      {wo.status === "cek" && (
        <>
          <Card className="flex flex-col gap-3" delay={60} aria-labelledby="perlu">
            <div>
              <h2 id="perlu" className="text-[17px] font-bold">
                Yang perlu dikerjakan
              </h2>
              <p className="text-[13px] text-muted">Pilih dari daftar harga jasa dan stok. Harga terisi sendiri.</p>
            </div>
            {items.length === 0 && <p className="rounded-xl border border-dashed border-line px-3 py-3 text-sm text-muted">Belum ada. Tambah jasa atau part di bawah.</p>}
            {items.map((it) => (
              <div key={it.id} className="flex items-center gap-3 border-t border-line2 pt-2.5 first-of-type:border-t-0">
                <Chip tone={it.kind === "jasa" ? "info" : "gear"}>{it.kind === "jasa" ? "Jasa" : "Part"}</Chip>
                <span className="min-w-0 flex-1">
                  <strong className="block">{it.name}</strong>
                  {it.qty > 1 && <span className="text-[13px] text-muted">{it.qty} buah</span>}
                </span>
                <span className="num">{rp(it.qty * it.unit_price)}</span>
                <button
                  type="button"
                  onClick={() => act("del", async () => must(await sb().from("work_order_items").delete().eq("id", it.id)))}
                  className="grid size-10 place-items-center rounded-lg text-muted hover:bg-soft hover:text-bad"
                  aria-label={`Hapus ${it.name}`}
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => setPick("jasa")}>
                <Icon name="plus" size={16} strokeWidth={2.4} />
                Tambah jasa
              </Button>
              <Button onClick={() => setPick("part")}>
                <Icon name="plus" size={16} strokeWidth={2.4} />
                Tambah part
              </Button>
            </div>
            <div className="flex items-baseline justify-between border-t-2 border-ink pt-2.5">
              <span className="font-bold">Perkiraan biaya</span>
              <span className="num text-[28px] leading-none">{rp(itemsTotal(items))}</span>
            </div>
          </Card>

          <Card className="flex flex-col gap-3" delay={90} aria-labelledby="pj">
            <div>
              <h2 id="pj" className="text-[17px] font-bold">
                Penjelasan untuk kasir
              </h2>
              <p className="text-[13px] text-muted">Kasir memakai ini saat menjelaskan ke pelanggan.</p>
            </div>
            <Field label="KM sekarang" htmlFor="km">
              <Input id="km" inputMode="numeric" value={form.km} onChange={(e) => set("km", e.target.value)} placeholder="Misalnya 23.410" />
            </Field>
            <Field label="Kondisi dan yang perlu dibongkar" htmlFor="cn">
              <Textarea id="cn" rows={3} value={form.check_notes} onChange={(e) => set("check_notes", e.target.value)} placeholder="Kampas kopling habis, perlu bongkar bak kopling kanan" />
            </Field>
            <Field label="Perlu alat atau bahan khusus" htmlFor="tl">
              <Input id="tl" value={form.tools_needed} onChange={(e) => set("tools_needed", e.target.value)} />
            </Field>
            <Field label="Temuan lain, belum ditagih" htmlFor="ex">
              <Input id="ex" value={form.extra_findings} onChange={(e) => set("extra_findings", e.target.value)} placeholder="Per kopling mulai lemah" />
            </Field>
          </Card>

          <Button variant="primary" size="lg" busy={busy === "send"} disabled={items.length === 0 && !form.check_notes.trim()} onClick={sendCheck}>
            Kirim hasil cek ke kasir
          </Button>
        </>
      )}

      {wo.status === "menunggu_setuju" && (
        <Card className="flex flex-col gap-2 border-gear bg-[#fff8d9]" delay={60}>
          <h2 className="text-[17px] font-bold">Terkirim ke kasir</h2>
          <p className="text-[15px]">
            Kasir yang menjelaskan ke {wo.customers?.name ?? "pelanggan"} dan mencatat setujunya. Mulai bongkar setelah ada tanda setuju di HP ini.
          </p>
          <p className="text-sm text-muted">Halaman ini berubah sendiri begitu kasir mencatat persetujuan.</p>
        </Card>
      )}

      {wo.status === "dikerjakan" && (
        <>
          <Card className="flex flex-col gap-2" delay={60} aria-labelledby="pk">
            <div className="flex items-center justify-between gap-2">
              <h2 id="pk" className="text-[17px] font-bold">
                Pekerjaan
              </h2>
              <span className="text-sm font-semibold">
                {done} dari {items.length} selesai
              </span>
            </div>
            <p className="text-[13px] text-muted">Centang untuk kabari kasir sudah sampai mana.</p>
            {items.map((it) => (
              <label key={it.id} className={cn("flex min-h-12 items-center gap-3 rounded-xl border px-3.5 py-2", it.done ? "border-[#bfe0cb] bg-okbg" : "border-line2")}>
                <input type="checkbox" className="size-6 accent-[#1f7a45]" checked={it.done} disabled={busy === `t-${it.id}`} onChange={() => toggle(it)} />
                <span className={cn("flex-1 font-semibold", it.done && "text-muted line-through")}>
                  {it.kind === "part" ? `Pasang ${it.name}` : it.name}
                  {it.qty > 1 ? ` x${it.qty}` : ""}
                </span>
              </label>
            ))}
          </Card>

          <Card className="flex flex-col gap-2" delay={90} aria-labelledby="tb">
            <h2 id="tb" className="text-[17px] font-bold">
              Ada temuan baru
            </h2>
            {wo.findings_pending ? (
              <p className="rounded-xl bg-[#fff8d9] px-3 py-2 text-sm">
                Terkirim ke kasir: {wo.new_findings}. Dikerjakan setelah pelanggan setuju dan kasir menambahkannya di nota.
              </p>
            ) : (
              <>
                <p className="text-[13px] text-muted">Temuan baru masuk ke kasir sebagai estimasi tambahan. Dikerjakan setelah pelanggan setuju.</p>
                <Textarea rows={2} aria-label="Temuan baru" value={finding} onChange={(e) => setFinding(e.target.value)} placeholder="Misalnya ban depan benjol" />
                {finding.trim() && (
                  <Button
                    busy={busy === "find"}
                    onClick={() =>
                      act("find", async () => {
                        must(await sb().from("work_orders").update({ new_findings: finding.trim(), findings_pending: true }).eq("id", wo.id));
                        setFinding("");
                      }, "Temuan terkirim ke kasir")
                    }
                  >
                    Kirim temuan ke kasir
                  </Button>
                )}
              </>
            )}
          </Card>

          <Card className="flex flex-col gap-2" delay={120}>
            <Field label="Catatan untuk kasir" htmlFor="wn">
              <Textarea id="wn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misalnya sudah tes jalan, rem pakem" />
            </Field>
            <Button variant="primary" size="lg" busy={busy === "finish"} onClick={finish}>
              Selesai, kirim ke kasir
            </Button>
            <p className="text-center text-xs text-muted">Kasir cek dan tes jalan sebelum motor diserahkan</p>
          </Card>
        </>
      )}

      {["selesai", "lunas", "piutang"].includes(wo.status) && (
        <Card className="flex flex-col gap-1" delay={60}>
          <h2 className="text-[17px] font-bold">Selesai {time(wo.finished_at)}</h2>
          <p className="text-sm text-muted">{items.map((i) => i.name).join(", ")}</p>
          {wo.work_note && <p className="text-sm">Catatan: {wo.work_note}</p>}
        </Card>
      )}

      <ServicePicker open={pick === "jasa"} onOpenChange={(v) => setPick(v ? "jasa" : null)} services={services} onPick={(s) => add("jasa", s)} />
      <PartPicker open={pick === "part"} onOpenChange={(v) => setPick(v ? "part" : null)} parts={parts} onPick={(p) => add("part", p)} />
    </div>
  );
}
