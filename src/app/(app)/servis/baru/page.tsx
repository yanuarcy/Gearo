"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, Chip, Field, Input, Seg, Textarea, ErrorNote, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useLoad, must } from "@/lib/use-load";
import { sb, errText } from "@/lib/supabase";
import { normPlate, num, dateShort, isoDate, parseRp } from "@/lib/format";
import type { Mechanic, Vehicle, Customer } from "@/lib/types";

type Known = { vehicle: Vehicle; customer: Customer | null; visits: number; last: string | null; lastComplaint: string; debt: { count: number; overdue: number } };

const QUICK = ["Ganti oli", "Servis ringan", "Tune up", "Rem kurang pakem", "CVT bunyi atau getar", "Ganti ban", "Susah hidup", "Aki atau kelistrikan", "Rantai dan gir"];
const PLATE_RE = /^[A-Z]{1,2} \d{1,4}( [A-Z]{1,3})?$/;

export default function NotaBaru() {
  const router = useRouter();
  const [mode, setMode] = useState<"servis" | "jual">("servis");
  const [plate, setPlate] = useState("");
  const [model, setModel] = useState("");
  const [km, setKm] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [mech, setMech] = useState("");
  const [complaint, setComplaint] = useState("");
  const [known, setKnown] = useState<Known | null>(null);
  const [looked, setLooked] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lookSeq = useRef(0);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("jual")) setMode("jual");
  }, []);

  const meta = useLoad(async () => {
    const [m, load, models] = await Promise.all([
      sb().from("mechanics").select("*").eq("active", true).order("name"),
      sb().from("work_orders").select("mechanic_id").in("status", ["cek", "menunggu_setuju", "dikerjakan"]),
      sb().from("vehicles").select("model").neq("model", "").limit(400),
    ]);
    const busyBy = new Map<string, number>();
    for (const w of (must(load) as { mechanic_id: string | null }[]) ?? []) if (w.mechanic_id) busyBy.set(w.mechanic_id, (busyBy.get(w.mechanic_id) ?? 0) + 1);
    const queue = (must(load) as unknown[]).length;
    const modelList = [...new Set((must(models) as { model: string }[]).map((x) => x.model.trim()).filter(Boolean))].sort();
    return { mechs: (must(m) as Mechanic[]).filter((x) => x.takes_jobs !== false), busyBy, queue, models: modelList };
  });

  async function lookup(raw = plate) {
    const p = normPlate(raw);
    if (!p || p === looked) return;
    setPlate(p);
    const seq = ++lookSeq.current;
    setLooking(true);
    const { data } = await sb().from("vehicles").select("*, customers(*)").eq("plate", p).maybeSingle();
    if (seq !== lookSeq.current) return;
    setLooked(p);
    if (!data) {
      setKnown(null);
      setLooking(false);
      return;
    }
    const v = data as Vehicle & { customers: Customer | null };
    const [{ data: hist, count }, debts] = await Promise.all([
      sb().from("work_orders").select("created_at,complaint", { count: "exact" }).eq("vehicle_id", v.id).neq("status", "batal").order("created_at", { ascending: false }).limit(1),
      v.customer_id ? sb().from("work_orders").select("due_date").eq("customer_id", v.customer_id).eq("status", "piutang") : Promise.resolve({ data: [] }),
    ]);
    if (seq !== lookSeq.current) return;
    const today = isoDate();
    const dl = (debts.data ?? []) as { due_date: string | null }[];
    const last = hist?.[0] as { created_at: string; complaint: string } | undefined;
    setKnown({
      vehicle: v,
      customer: v.customers,
      visits: count ?? 0,
      last: last?.created_at ?? null,
      lastComplaint: last?.complaint ?? "",
      debt: { count: dl.length, overdue: dl.filter((d) => d.due_date && d.due_date < today).length },
    });
    setModel((m) => m || v.model);
    if (v.customers) {
      setName((n) => n || v.customers!.name);
      setPhone((x) => x || v.customers!.phone);
    }
    setLooking(false);
  }

  useEffect(() => {
    const p = normPlate(plate);
    if (!PLATE_RE.test(p) || p === looked) return;
    const t = setTimeout(() => void lookup(p), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plate]);

  function addQuick(q: string) {
    setComplaint((c) => {
      const parts = c.split(",").map((x) => x.trim()).filter(Boolean);
      if (parts.some((x) => x.toLowerCase() === q.toLowerCase())) return parts.filter((x) => x.toLowerCase() !== q.toLowerCase()).join(", ");
      return [...parts, q].join(", ");
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const db = sb();
      let customerId: string | null = known?.customer?.id ?? null;
      if (name.trim()) {
        if (customerId) {
          must(await db.from("customers").update({ name: name.trim(), phone: phone.trim() }).eq("id", customerId));
        } else {
          const c = must(await db.from("customers").insert({ name: name.trim(), phone: phone.trim() }).select("id").single()) as { id: string };
          customerId = c.id;
        }
      }
      let vehicleId: string | null = null;
      const kmNum = km ? parseRp(km) || null : null;
      if (mode === "servis") {
        const p = normPlate(plate);
        if (!p) throw new Error("Plat nomor wajib diisi.");
        if (known && known.vehicle.plate === p) {
          vehicleId = known.vehicle.id;
          must(await db.from("vehicles").update({ model: model.trim(), customer_id: customerId }).eq("id", vehicleId));
        } else {
          const v = must(await db.from("vehicles").insert({ plate: p, model: model.trim(), customer_id: customerId, last_km: kmNum }).select("id").single()) as { id: string };
          vehicleId = v.id;
        }
      }
      const wo = must(
        await db
          .from("work_orders")
          .insert({ kind: mode, vehicle_id: vehicleId, customer_id: customerId, mechanic_id: mode === "servis" && mech ? mech : null, km: kmNum, complaint: complaint.trim() })
          .select("id, number")
          .single(),
      ) as { id: string; number: string };
      toast.success(`Nota ${wo.number} dibuat`);
      router.push(`/servis/${wo.id}`);
    } catch (err) {
      setError(errText(err));
      setBusy(false);
    }
  }

  const mechName = meta.data?.mechs.find((m) => m.id === mech)?.name;
  const plateOk = PLATE_RE.test(normPlate(plate));
  const quickOn = useMemo(() => new Set(complaint.split(",").map((x) => x.trim().toLowerCase())), [complaint]);

  return (
    <>
      <PageHead eyebrow={mode === "servis" ? "Kasir mencatat motor masuk, mekanik yang mengecek" : "Pembeli suku cadang tanpa servis"} title={mode === "servis" ? "Nota servis baru" : "Jual barang"}>
        <Seg
          label="Jenis nota"
          value={mode}
          onChange={setMode}
          options={[
            { value: "servis", label: "Servis motor" },
            { value: "jual", label: "Jual barang saja" },
          ]}
        />
      </PageHead>

      <form onSubmit={submit} className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-col gap-5 xl:flex-[3]">
          {mode === "servis" ? (
            <>
              <Card className="flex flex-col gap-4" delay={30} aria-labelledby="s1">
                <StepHead n={1} id="s1" title="Plat nomor" sub="Ketik plat, data pelanggan lama muncul sendiri" />
                <div className="flex flex-col gap-3 md:flex-row md:items-stretch">
                  <label htmlFor="plate" className="sr-only">
                    Plat nomor
                  </label>
                  <div className="relative rounded-[14px] border-[3px] border-ink bg-white p-1 md:w-[340px]">
                    <input
                      id="plate"
                      value={plate}
                      onChange={(e) => setPlate(e.target.value.toUpperCase())}
                      onBlur={() => void lookup()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void lookup();
                          document.getElementById(known ? "kel" : "model")?.focus();
                        }
                      }}
                      placeholder="L 4512 AB"
                      autoComplete="off"
                      autoFocus
                      required
                      className="h-[66px] w-full rounded-[10px] border border-[#c9cac4] bg-white text-center font-cond text-[40px] font-bold uppercase tracking-[.08em] text-ink placeholder:text-[#c3c5c0] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-gear/45"
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 items-center">
                    {looking ? (
                      <p className="text-sm text-muted">Mencari riwayat motor...</p>
                    ) : known ? (
                      <div className="flex w-full flex-col gap-1 rounded-2xl border border-[#bfe0cb] bg-okbg px-4 py-3">
                        <p className="flex flex-wrap items-center gap-2 font-bold text-ok">
                          <Icon name="check" size={16} strokeWidth={3} />
                          Pelanggan lama, {known.visits} kali servis
                        </p>
                        <p className="text-sm text-[#26292d]">
                          {[known.customer?.name, known.vehicle.model, known.vehicle.last_km ? `KM terakhir ${num(known.vehicle.last_km)}` : ""].filter(Boolean).join(", ")}
                        </p>
                        {known.last && (
                          <p className="text-sm text-muted">
                            Terakhir {dateShort(known.last)}
                            {known.lastComplaint ? `: ${known.lastComplaint}` : ""}.{" "}
                            {known.vehicle.customer_id && (
                              <Link href={`/pelanggan?id=${known.vehicle.customer_id}`} className="font-semibold text-ink underline-offset-4 hover:underline">
                                Riwayat
                              </Link>
                            )}
                          </p>
                        )}
                      </div>
                    ) : looked && plateOk ? (
                      <p className="flex items-center gap-2 rounded-2xl bg-soft px-4 py-3 text-sm">
                        <Chip tone="info">Motor baru</Chip>
                        Belum pernah servis di sini. Isi data di bawah.
                      </p>
                    ) : (
                      <p className="text-sm text-muted">Contoh: L 4512 AB. Huruf kecil dan spasi dirapikan otomatis.</p>
                    )}
                  </div>
                </div>
                {known && known.debt.count > 0 && (
                  <p role="alert" className="rounded-xl bg-badbg px-3.5 py-2.5 text-sm font-semibold text-bad">
                    Pelanggan ini masih punya {known.debt.count} nota bayar nanti{known.debt.overdue ? `, ${known.debt.overdue} sudah lewat janji bayar` : ""}.{" "}
                    <Link href="/piutang" className="underline underline-offset-4">
                      Lihat piutang
                    </Link>
                  </p>
                )}
              </Card>

              <Card className="flex flex-col gap-4" delay={60} aria-labelledby="s2">
                <StepHead n={2} id="s2" title="Motor dan pelanggan" sub={known ? "Sudah terisi dari kunjungan sebelumnya, ubah kalau berbeda" : "Nama dan WA dipakai untuk kirim estimasi dan kabar motor selesai"} />
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Motor" htmlFor="model">
                    <Input id="model" list="model-list" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Honda Beat 2019" autoComplete="off" />
                    <datalist id="model-list">
                      {meta.data?.models.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label="Nama pelanggan" htmlFor="nm">
                    <Input id="nm" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pak Budi" />
                  </Field>
                  <Field label="Nomor WhatsApp" htmlFor="wa">
                    <Input id="wa" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="08xx xxxx xxxx" />
                  </Field>
                  <Field label="Kilometer" htmlFor="km" hint="Boleh kosong, bisa diisi mekanik saat cek atau kasir nanti.">
                    <Input id="km" value={km} onChange={(e) => setKm(e.target.value)} inputMode="numeric" placeholder={known?.vehicle.last_km ? `Terakhir ${num(known.vehicle.last_km)}` : "Isi nanti"} />
                  </Field>
                </div>
              </Card>

              <Card className="flex flex-col gap-3.5" delay={90} aria-labelledby="s3">
                <StepHead n={3} id="s3" title="Keluhan" sub="Tekan yang cocok, atau tulis sendiri" />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK.map((q) => (
                    <button
                      key={q}
                      type="button"
                      aria-pressed={quickOn.has(q.toLowerCase())}
                      onClick={() => addQuick(q)}
                      className="min-h-10 rounded-full border border-line bg-card px-3.5 text-sm font-semibold transition-colors hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <label htmlFor="kel" className="sr-only">
                  Keluhan
                </label>
                <Textarea id="kel" rows={3} value={complaint} onChange={(e) => setComplaint(e.target.value)} placeholder="Misalnya tarikan berat, ada bunyi di CVT saat jalan pelan" />
              </Card>

              <Card className="flex flex-col gap-3.5" delay={120} aria-labelledby="s4">
                <StepHead n={4} id="s4" title="Mekanik yang mengecek" sub="Angka menunjukkan motor yang sedang dia pegang" />
                {meta.data?.mechs.length === 0 ? (
                  <p className="text-sm text-muted">
                    Belum ada mekanik.{" "}
                    <Link href="/pengguna/pegawai" className="font-semibold text-ink underline-offset-4 hover:underline">
                      Tambah di menu Pegawai
                    </Link>
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {meta.data?.mechs.map((m) => {
                      const n = meta.data!.busyBy.get(m.id) ?? 0;
                      const on = mech === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setMech(on ? "" : m.id)}
                          className={cn("flex min-h-[64px] items-center gap-2.5 rounded-2xl border px-3 text-left transition-colors", on ? "border-ink bg-ink text-white" : "border-line bg-card hover:border-ink")}
                        >
                          <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl font-cond font-bold", on ? "bg-gear text-ink" : "bg-greybg")}>{m.name.slice(0, 2).toUpperCase()}</span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{m.name}</span>
                            <span className={cn("block text-xs", on ? "text-[#c9ccd1]" : n === 0 ? "text-ok" : "text-muted")}>{n === 0 ? "Kosong" : `${n} motor`}</span>
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-pressed={!mech}
                      onClick={() => setMech("")}
                      className={cn("flex min-h-[64px] items-center justify-center rounded-2xl border border-dashed px-3 text-sm font-semibold", !mech ? "border-ink bg-soft" : "border-[#bdbeb8] text-muted hover:border-ink")}
                    >
                      Pilih nanti
                    </button>
                  </div>
                )}
              </Card>
            </>
          ) : (
            <Card className="flex flex-col gap-4" delay={40}>
              <h2 className="text-[17px] font-bold">Pembeli</h2>
              <p className="text-sm text-muted">Nama boleh dikosongkan. Setelah nota dibuat, tambahkan barang dari stok lalu terima pembayaran.</p>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field label="Nama pembeli" htmlFor="nm2">
                  <Input id="nm2" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pembeli umum" autoFocus />
                </Field>
                <Field label="Nomor WhatsApp" htmlFor="wa2">
                  <Input id="wa2" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
                </Field>
              </div>
            </Card>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>

        <Card as="aside" className="flex flex-col gap-4 bg-ink text-white xl:sticky xl:top-4 xl:flex-[2]" delay={60} aria-label="Ringkasan nota">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-cond text-2xl font-bold">Ringkasan</h2>
            {meta.data && <span className="text-sm text-[#b5b9bf]">{meta.data.queue} motor sedang di bengkel</span>}
          </div>
          {mode === "servis" ? (
            <>
              <div className="rounded-2xl bg-[#202327] p-4">
                <p className={cn("font-cond text-[34px] font-bold leading-none tracking-[.06em]", !plate && "text-[#5d6268]")}>{plate ? normPlate(plate) : "Plat belum diisi"}</p>
                <p className="mt-1.5 text-[15px] text-[#d9d8d3]">{model || "Motor belum diisi"}</p>
              </div>
              <dl className="flex flex-col gap-2 text-[15px]">
                <Sum k="Pelanggan" v={name ? `${name}${phone ? `, ${phone}` : ""}` : "Belum diisi"} />
                <Sum k="Kilometer" v={km ? num(parseRp(km)) : "Diisi nanti"} />
                <Sum k="Keluhan" v={complaint || "Belum diisi"} />
                <Sum k="Mekanik" v={mechName ?? "Dipilih nanti"} />
              </dl>
              <ol className="flex list-decimal flex-col gap-1 border-t border-[#2c3035] pt-3 pl-5 text-sm text-[#b5b9bf]">
                <li>Mekanik mengecek, lalu mengisi jasa dan part yang perlu.</li>
                <li>Kasir menjelaskan ke pelanggan dan mencatat setujunya.</li>
                <li>Motor dikerjakan, kasir menerima bayar dan mencetak struk.</li>
              </ol>
            </>
          ) : (
            <dl className="flex flex-col gap-2 text-[15px]">
              <Sum k="Pembeli" v={name || "Pembeli umum"} />
            </dl>
          )}
          <Button type="submit" variant="primary" size="lg" busy={busy} disabled={mode === "servis" && !plate.trim()}>
            {mode === "servis" ? "Buat nota, kirim ke mekanik" : "Buat nota penjualan"}
          </Button>
        </Card>
      </form>
    </>
  );
}

function StepHead({ n, id, title, sub }: { n: number; id: string; title: string; sub: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gear font-cond font-bold text-ink">{n}</span>
      <div>
        <h2 id={id} className="text-[17px] font-bold leading-tight">
          {title}
        </h2>
        <p className="text-[13px] text-muted">{sub}</p>
      </div>
    </div>
  );
}

function Sum({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-[#8f949a]">{k}</dt>
      <dd className="min-w-0 text-right text-[#f3f2ee] [overflow-wrap:anywhere]">{v}</dd>
    </div>
  );
}
