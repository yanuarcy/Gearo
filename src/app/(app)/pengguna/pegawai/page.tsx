"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { SubNav } from "@/components/sub-nav";
import { Button, Card, Chip, Dialog, Empty, ErrorNote, Field, Input, Select } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb, errText, accountLabel } from "@/lib/supabase";
import { rp, num, parseRp, dateIso, isoDate } from "@/lib/format";
import type { Mechanic, Profile } from "@/lib/types";

const POSITIONS = ["Mekanik", "Kepala mekanik", "Kasir", "Admin", "Helper"];

export default function PegawaiPage() {
  const { profile } = useAuth();
  const [edit, setEdit] = useState<Partial<Mechanic> | null>(null);
  const { data, loading, error, reload } = useLoad(async () => {
    const [m, p] = await Promise.all([sb().from("mechanics").select("*").order("active", { ascending: false }).order("name"), sb().from("profiles").select("*").order("full_name")]);
    return { mechs: must(m) as Mechanic[], profiles: must(p) as Profile[] };
  });

  if (!can.owner(profile)) return <ErrorNote>Halaman ini khusus pemilik.</ErrorNote>;

  const active = data?.mechs.filter((m) => m.active) ?? [];
  const fixed = active.reduce((s, m) => s + (m.base_pay ?? 0) + (m.allowance ?? 0), 0);

  return (
    <>
      <PageHead eyebrow="Pengguna dan akses" title="Pegawai">
        <Button variant="primary" onClick={() => setEdit({ position: "Mekanik", commission_pct: 10, takes_jobs: true, active: true, allowance: 0, base_pay: 0 })}>
          <Icon name="plus" strokeWidth={2.4} />
          Tambah pegawai
        </Button>
      </PageHead>
      <SubNav section="/pengguna" />
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat pegawai" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <Card delay={30}>
              <p className="text-sm text-muted">Pegawai aktif</p>
              <p className="num mt-1 text-[32px] leading-none">{active.length}</p>
            </Card>
            <Card delay={50}>
              <p className="text-sm text-muted">Mekanik yang bisa dipilih di nota</p>
              <p className="num mt-1 text-[32px] leading-none">{active.filter((m) => m.takes_jobs).length}</p>
            </Card>
            <Card delay={70}>
              <p className="text-sm text-muted">Gaji tetap per periode (pokok dan tunjangan)</p>
              <p className="num mt-1 text-[32px] leading-none">{rp(fixed)}</p>
            </Card>
          </div>
          <Card className="overflow-hidden p-0" delay={90} aria-label="Daftar pegawai">
            {data?.mechs.length === 0 ? (
              <Empty title="Belum ada pegawai" action={<Button variant="primary" onClick={() => setEdit({ position: "Mekanik", commission_pct: 10, takes_jobs: true, active: true })}>Tambah pegawai pertama</Button>}>
                Mekanik, kasir, dan helper. Mekanik dipilih di nota servis dan dapat komisi jasa.
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl min-w-[860px]">
                  <thead>
                    <tr>
                      <th scope="col">Pegawai</th>
                      <th scope="col">Akun login</th>
                      <th scope="col" className="r">
                        Gaji pokok
                      </th>
                      <th scope="col" className="r">
                        Tunjangan
                      </th>
                      <th scope="col" className="r">
                        Komisi jasa
                      </th>
                      <th scope="col">
                        <span className="sr-only">Ubah</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.mechs.map((m) => {
                      const acc = data.profiles.find((p) => p.id === m.profile_id);
                      return (
                        <tr key={m.id} className={m.active ? "" : "opacity-55"}>
                          <td>
                            <div className="flex items-center gap-3">
                              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink font-cond font-bold text-gear">{m.name.slice(0, 2).toUpperCase()}</span>
                              <span>
                                <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                                  {m.name}
                                  {!m.active && <Chip>Sudah keluar</Chip>}
                                  {m.takes_jobs && m.active && <Chip tone="info">Dipilih di nota</Chip>}
                                </span>
                                <span className="block text-[13px] text-muted">
                                  {m.position}
                                  {m.phone ? `, ${m.phone}` : ""}
                                  {m.joined_on ? `, masuk ${dateIso(m.joined_on)}` : ""}
                                </span>
                              </span>
                            </div>
                          </td>
                          <td className="text-sm">{acc ? <span className="font-mono">{accountLabel(acc)}</span> : <span className="text-muted">Tidak ada</span>}</td>
                          <td className="r">{rp(m.base_pay)}</td>
                          <td className="r">{rp(m.allowance)}</td>
                          <td className="r">{m.takes_jobs ? `${Number(m.commission_pct)}%` : "Tidak ada"}</td>
                          <td className="r">
                            <Button size="sm" variant="ghost" onClick={() => setEdit(m)} aria-label={`Ubah ${m.name}`}>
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
          <p className="text-sm text-muted">
            Gaji dihitung per periode gajian. Atur hari gajian, bayar gaji, dan cetak slip di{" "}
            <Link href="/gaji" className="font-semibold text-ink underline-offset-4 hover:underline">
              Gaji dan komisi
            </Link>
            .
          </p>
        </>
      )}
      {edit && <EmpDialog emp={edit} profiles={data?.profiles ?? []} taken={(data?.mechs ?? []).filter((m) => m.id !== edit.id && m.profile_id).map((m) => m.profile_id!)} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}

function EmpDialog({ emp, profiles, taken, onClose, onSaved }: { emp: Partial<Mechanic>; profiles: Profile[]; taken: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState({
    name: emp.name ?? "",
    position: emp.position ?? "Mekanik",
    phone: emp.phone ?? "",
    joined_on: emp.joined_on ?? isoDate(),
    base: num(emp.base_pay ?? 0),
    allowance: num(emp.allowance ?? 0),
    pct: String(emp.commission_pct ?? 10),
    takes: emp.takes_jobs ?? true,
    pid: emp.profile_id ?? "",
    active: emp.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = {
      name: f.name.trim(),
      position: f.position.trim() || "Mekanik",
      phone: f.phone.trim(),
      joined_on: f.joined_on || null,
      base_pay: parseRp(f.base),
      allowance: parseRp(f.allowance),
      commission_pct: f.takes ? Math.max(0, Math.min(100, Number(f.pct.replace(",", ".")) || 0)) : 0,
      takes_jobs: f.takes,
      profile_id: f.pid || null,
      active: f.active,
    };
    const { error } = emp.id ? await sb().from("mechanics").update(row).eq("id", emp.id) : await sb().from("mechanics").insert(row);
    setBusy(false);
    if (error) return toast.error(errText(error));
    toast.success("Data pegawai disimpan");
    await onSaved();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={emp.id ? `Ubah ${emp.name}` : "Tambah pegawai"} wide>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <Field label="Nama" htmlFor="en">
            <Input id="en" value={f.name} onChange={(e) => set("name", e.target.value)} required autoFocus />
          </Field>
          <Field label="Jabatan" htmlFor="ep">
            <Input id="ep" list="pos-list" value={f.position} onChange={(e) => set("position", e.target.value)} />
            <datalist id="pos-list">
              {POSITIONS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Field>
          <Field label="Nomor HP" htmlFor="eh">
            <Input id="eh" value={f.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" />
          </Field>
          <Field label="Mulai bekerja" htmlFor="ej">
            <Input id="ej" type="date" value={f.joined_on} onChange={(e) => set("joined_on", e.target.value)} />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-3 rounded-2xl border border-line p-4">
          <legend className="px-1 text-sm font-bold">Gaji per periode</legend>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Field label="Gaji pokok" htmlFor="eb">
              <Input id="eb" value={f.base} onChange={(e) => set("base", e.target.value)} inputMode="numeric" className="text-right" />
            </Field>
            <Field label="Tunjangan tetap" htmlFor="ea" hint="Misalnya uang makan atau transport.">
              <Input id="ea" value={f.allowance} onChange={(e) => set("allowance", e.target.value)} inputMode="numeric" className="text-right" />
            </Field>
          </div>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-0.5 size-5 accent-[#16181b]" checked={f.takes} onChange={(e) => set("takes", e.target.checked)} />
            <span>
              Mengerjakan motor
              <span className="block text-sm text-muted">Bisa dipilih sebagai mekanik di nota dan mendapat komisi dari jasa yang dikerjakan.</span>
            </span>
          </label>
          {f.takes && (
            <Field label="Komisi dari jasa (%)" htmlFor="ec" className="sm:w-1/2">
              <Input id="ec" value={f.pct} onChange={(e) => set("pct", e.target.value)} inputMode="decimal" />
            </Field>
          )}
        </fieldset>

        <Field label="Akun login" htmlFor="eu" hint="Supaya mekanik bisa membuka Daftar kerja di HP.">
          <Select id="eu" value={f.pid} onChange={(e) => set("pid", e.target.value)}>
            <option value="">Tidak ada</option>
            {profiles
              .filter((p) => !taken.includes(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({accountLabel(p)})
                </option>
              ))}
          </Select>
        </Field>
        {emp.id && (
          <label className="flex items-center gap-2.5">
            <input type="checkbox" className="size-5 accent-[#16181b]" checked={f.active} onChange={(e) => set("active", e.target.checked)} />
            Masih bekerja di bengkel
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!f.name.trim()}>
            Simpan
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
