"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Chip, ErrorNote, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useWorkOrderLive } from "@/lib/realtime";
import { useAuth } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import { time, startOfToday, minutesSince } from "@/lib/format";
import type { Mechanic, WorkOrder } from "@/lib/types";

export default function DaftarKerja() {
  const { profile } = useAuth();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const { data, loading, error, reload } = useLoad(async () => {
    const [me, wos, done] = await Promise.all([
      sb().from("mechanics").select("*").eq("profile_id", profile?.id ?? "").maybeSingle(),
      sb()
        .from("work_orders")
        .select("*, vehicles(plate,model), customers(name), work_order_items(id,kind,name,qty,done)")
        .in("status", ["cek", "menunggu_setuju", "dikerjakan"])
        .eq("kind", "servis")
        .order("created_at"),
      sb()
        .from("work_orders")
        .select("*, vehicles(plate,model), work_order_items(id,kind,name,qty,done)")
        .in("status", ["selesai", "lunas", "piutang"])
        .eq("kind", "servis")
        .gte("finished_at", startOfToday().toISOString())
        .order("finished_at", { ascending: false }),
    ]);
    return { me: (me.data as Mechanic | null) ?? null, wos: must(wos) as unknown as WorkOrder[], done: must(done) as unknown as WorkOrder[] };
  }, [profile?.id]);

  useWorkOrderLive(() => void reload());

  if (loading && !data) return <GearLoader label="Membuka daftar kerja" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  const me = data.me;
  const mine = (w: WorkOrder) => !me || w.mechanic_id === me.id;
  const working = data.wos.filter((w) => w.status === "dikerjakan" && mine(w));
  const toCheck = data.wos.filter((w) => w.status === "cek" && (mine(w) || !w.mechanic_id));
  const waiting = data.wos.filter((w) => w.status === "menunggu_setuju" && mine(w));
  const done = data.done.filter(mine);
  const name = me?.name ?? profile?.full_name ?? "";

  async function claim(w: WorkOrder) {
    if (!me) return;
    const { error: err } = await sb().from("work_orders").update({ mechanic_id: me.id }).eq("id", w.id);
    if (err) return toast.error(errText(err));
    toast.success(`${w.vehicles?.plate} jadi tugasmu`);
    void reload();
  }

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink font-cond text-lg font-bold text-gear">{name.slice(0, 2).toUpperCase()}</span>
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short" })}</p>
          <h1 className="font-cond text-[34px] font-bold leading-none">Halo, {name.split(" ")[0]}</h1>
        </div>
      </div>
      {!me && profile?.role === "mekanik" && (
        <p className="rounded-xl bg-[#fff8d9] px-3.5 py-2.5 text-sm">Akunmu belum dihubungkan ke nama mekanik, jadi semua motor ditampilkan. Minta pemilik menghubungkan di menu Pengguna dan akses.</p>
      )}

      <div className="grid grid-cols-3 gap-2.5">
        <Stat n={working.length + toCheck.length + waiting.length + done.length} label="Motor hari ini" />
        <Stat n={done.length} label="Selesai" />
        <Stat n={working.length} label="Dikerjakan" hot={working.length > 0} />
      </div>

      <Section title="Sedang dikerjakan" empty="Belum ada yang dikerjakan." items={working}>
        {(w) => {
          const items = w.work_order_items ?? [];
          const d = items.filter((i) => i.done).length;
          return (
            <JobCard key={w.id} w={w} tag={<Chip tone="info" pulse>{minutesSince(w.approved_at, now)}</Chip>}>
              <p className="text-sm text-[#4a4e54]">{items.filter((i) => i.kind === "jasa").map((i) => i.name).join(", ") || w.complaint}</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line2">
                <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${items.length ? (d / items.length) * 100 : 0}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted">
                {d} dari {items.length} pekerjaan selesai
              </p>
            </JobCard>
          );
        }}
      </Section>

      <Section title="Perlu dicek" empty="Tidak ada motor yang menunggu dicek." items={toCheck}>
        {(w) => (
          <JobCard key={w.id} w={w} tag={<Chip>Antre {time(w.created_at)}</Chip>}>
            <p className="text-sm text-[#4a4e54]">Keluhan: {w.complaint || "tidak diisi"}. Cek dulu, lalu isi yang perlu dikerjakan.</p>
            {!w.mechanic_id && me && (
              <Button size="sm" className="mt-2" onClick={(e) => { e.preventDefault(); void claim(w); }}>
                Ambil motor ini
              </Button>
            )}
          </JobCard>
        )}
      </Section>

      <Section title="Menunggu pelanggan setuju" empty="Tidak ada yang menunggu." items={waiting}>
        {(w) => (
          <JobCard key={w.id} w={w} tag={<Chip tone="warn">Menunggu setuju</Chip>}>
            <p className="text-sm text-[#4a4e54]">Jangan dibongkar dulu sampai kasir memberi tanda setuju.</p>
          </JobCard>
        )}
      </Section>

      <Section title="Selesai hari ini" empty="Belum ada yang selesai hari ini." items={done}>
        {(w) => (
          <JobCard key={w.id} w={w} tag={<Chip tone="ok">Selesai {time(w.finished_at)}</Chip>} quiet>
            <p className="text-sm text-muted">{(w.work_order_items ?? []).filter((i) => i.kind === "jasa").map((i) => i.name).join(", ")}</p>
          </JobCard>
        )}
      </Section>
    </div>
  );
}

function Stat({ n, label, hot }: { n: number; label: string; hot?: boolean }) {
  return (
    <div className={cn("rounded-2xl border px-3 py-2.5", hot ? "border-gear bg-[#fff8d9]" : "border-line bg-card")}>
      <p className="num text-[28px] leading-none">{n}</p>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  );
}

function Section({ title, empty, items, children }: { title: string; empty: string; items: WorkOrder[]; children: (w: WorkOrder) => React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5" aria-label={title}>
      <h2 className="text-[15px] font-bold text-[#4a4e54]">
        {title} {items.length > 0 && <span className="text-muted">({items.length})</span>}
      </h2>
      {items.length === 0 ? <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">{empty}</p> : items.map(children)}
    </section>
  );
}

function JobCard({ w, tag, children, quiet }: { w: WorkOrder; tag: React.ReactNode; children: React.ReactNode; quiet?: boolean }) {
  return (
    <Link href={`/kerja/${w.id}`} className="block">
      <Card as="div" className={cn("flex flex-col gap-1 transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_14px_26px_-20px_rgba(22,24,27,.5)]", quiet && "bg-soft")}>
        <div className="flex items-center justify-between gap-2">
          <span className="plate">{w.vehicles?.plate}</span>
          {tag}
        </div>
        <p className="mt-1 font-semibold">{w.vehicles?.model}</p>
        {children}
        {w.findings_pending && <p className="mt-1 text-xs font-semibold text-warn">Temuan baru menunggu kasir</p>}
        <span className="mt-1 inline-flex items-center gap-1 text-sm font-bold">
          Buka
          <Icon name="arrow" size={15} strokeWidth={2.2} />
        </span>
      </Card>
    </Link>
  );
}
