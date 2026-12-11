"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { SubNav } from "@/components/sub-nav";
import { Button, Card, Chip, ErrorNote, Field, Input } from "@/components/ui";
import { GearLoader } from "@/components/brand/gear";
import { useLoad } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import type { PermKey, Permissions } from "@/lib/types";

type Cell = boolean | PermKey;
const MATRIX: { label: string; kasir: Cell; mekanik: boolean }[] = [
  { label: "Buat nota dan terima bayar", kasir: true, mekanik: false },
  { label: "Ubah harga di nota, beri potongan, atur PPN", kasir: "price", mekanik: false },
  { label: "Batalkan atau hapus nota", kasir: "cancel", mekanik: false },
  { label: "Lihat laba, modal, laporan, dan gaji", kasir: "finance", mekanik: false },
  { label: "Catat belanja dan biaya", kasir: "spend", mekanik: false },
  { label: "Tutup kasir", kasir: "close", mekanik: false },
  { label: "Lihat dan tandai daftar kerja", kasir: true, mekanik: true },
  { label: "Isi hasil cek dan temuan baru", kasir: true, mekanik: true },
  { label: "Catat persetujuan pelanggan (di kasir atau via WA)", kasir: true, mekanik: false },
  { label: "Atur pembayaran, gaji, pegawai, dan pengguna", kasir: false, mekanik: false },
];

export default function AksesPage() {
  const { profile, reloadProfile } = useAuth();
  const { data, loading, error, reload } = useLoad(async () => {
    const [st, pin] = await Promise.all([sb().from("settings").select("permissions").order("id").limit(1).maybeSingle(), sb().rpc("has_owner_pin")]);
    return { perms: ((st.data as { permissions: Permissions } | null)?.permissions ?? {}) as Permissions, hasPin: !!pin.data };
  });
  const [kasir, setKasir] = useState<Partial<Record<PermKey, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const [pin, setPin] = useState({ a: "", b: "" });
  const [savingPin, setSavingPin] = useState(false);

  useEffect(() => {
    if (data) setKasir(data.perms.kasir ?? {});
  }, [data]);

  if (!can.owner(profile)) return <ErrorNote>Halaman ini khusus pemilik.</ErrorNote>;

  async function savePerms() {
    setSaving(true);
    const { error: err } = await sb()
      .from("settings")
      .update({ permissions: { ...data?.perms, kasir } })
      .gte("id", 0);
    setSaving(false);
    if (err) return toast.error(errText(err));
    toast.success("Hak akses disimpan");
    await reloadProfile();
    void reload();
  }

  async function savePin(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin.a)) return toast.error("PIN harus 4 angka");
    if (pin.a !== pin.b) return toast.error("PIN tidak sama");
    setSavingPin(true);
    const { error: err } = await sb().rpc("set_owner_pin", { p_pin: pin.a });
    setSavingPin(false);
    if (err) return toast.error(errText(err));
    toast.success("PIN pemilik disimpan");
    setPin({ a: "", b: "" });
    void reload();
  }

  const off = MATRIX.filter((r) => typeof r.kasir === "string" && !kasir[r.kasir as PermKey]).map((r) => r.label.toLowerCase());

  return (
    <>
      <PageHead eyebrow="Pengguna dan akses" title="Hak akses dan PIN" />
      <SubNav section="/pengguna" />
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? (
        <GearLoader label="Memuat hak akses" />
      ) : (
        data && (
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
            <Card className="overflow-hidden p-0 xl:flex-[3]" delay={40} aria-labelledby="hak">
              <div className="px-5 pb-3 pt-4">
                <h2 id="hak" className="text-[17px] font-bold">
                  Apa yang boleh dilakukan tiap peran
                </h2>
                <p className="text-[13px] text-muted">Centang untuk mengizinkan kasir. Yang tidak dicentang tetap bisa dilakukan kasir kalau pemilik mengetik PIN.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="tbl min-w-[560px]">
                  <thead>
                    <tr>
                      <th scope="col">Boleh</th>
                      <th scope="col" className="w-24 text-center">
                        Pemilik
                      </th>
                      <th scope="col" className="w-24 text-center">
                        Kasir
                      </th>
                      <th scope="col" className="w-24 text-center">
                        Mekanik
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {MATRIX.map((r) => (
                      <tr key={r.label}>
                        <td>{r.label}</td>
                        <td className="text-center">
                          <input type="checkbox" checked disabled className="size-5 accent-[#16181b]" aria-label={`Pemilik: ${r.label}`} />
                        </td>
                        <td className="text-center">
                          {typeof r.kasir === "string" ? (
                            <input
                              type="checkbox"
                              className="size-5 accent-[#16181b]"
                              checked={!!kasir[r.kasir]}
                              onChange={(e) => setKasir({ ...kasir, [r.kasir as PermKey]: e.target.checked })}
                              aria-label={`Kasir: ${r.label}`}
                            />
                          ) : (
                            <input type="checkbox" checked={r.kasir} disabled className="size-5 accent-[#16181b]" aria-label={`Kasir: ${r.label}`} />
                          )}
                        </td>
                        <td className="text-center">
                          <input type="checkbox" checked={r.mekanik} disabled className="size-5 accent-[#16181b]" aria-label={`Mekanik: ${r.label}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
                <Button variant="primary" busy={saving} onClick={savePerms}>
                  Simpan hak akses
                </Button>
                <span className="text-sm text-muted">Kotak abu-abu sudah tetap untuk peran itu.</span>
              </div>
            </Card>

            <div className="flex min-w-0 flex-col gap-5 xl:flex-[2]">
              <Card className="flex flex-col gap-3" delay={70} aria-labelledby="pin">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="pin" className="text-[17px] font-bold">
                    PIN pemilik
                  </h2>
                  <Chip tone={data.hasPin ? "ok" : "warn"}>{data.hasPin ? "Sudah dibuat" : "Belum ada"}</Chip>
                </div>
                <p className="text-[15px]">PIN dipakai untuk mengizinkan satu aksi di layar kasir, tanpa kamu harus masuk dengan akunmu sendiri.</p>
                <div className="rounded-xl bg-soft p-3.5 text-sm">
                  <p className="font-semibold">Contoh</p>
                  <ol className="mt-1.5 flex list-decimal flex-col gap-1 pl-5 text-[#3c4046]">
                    <li>Pelanggan minta potongan, kasir mengetik potongan di nota.</li>
                    <li>Karena kasir tidak diizinkan memberi potongan, muncul kotak PIN di layar kasir.</li>
                    <li>Kamu mengetik PIN 4 angka. Selama 5 menit kasir bisa memberi potongan itu.</li>
                    <li>Semua aksi dengan PIN tercatat di Catatan aktivitas.</li>
                  </ol>
                </div>
                {off.length > 0 && <p className="text-sm text-muted">Saat ini PIN diminta untuk: {off.join("; ")}.</p>}
                <form onSubmit={savePin} className="grid grid-cols-2 gap-3">
                  <Field label={data.hasPin ? "PIN baru" : "PIN 4 angka"} htmlFor="p1">
                    <Input id="p1" type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={pin.a} onChange={(e) => setPin({ ...pin, a: e.target.value.replace(/\D/g, "") })} />
                  </Field>
                  <Field label="Ulangi PIN" htmlFor="p2">
                    <Input id="p2" type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={pin.b} onChange={(e) => setPin({ ...pin, b: e.target.value.replace(/\D/g, "") })} />
                  </Field>
                  <Button type="submit" busy={savingPin} className="col-span-2 justify-self-start">
                    Simpan PIN
                  </Button>
                </form>
                <p className="text-xs text-muted">Salah 5 kali dalam 10 menit, PIN dikunci sementara.</p>
              </Card>
            </div>
          </div>
        )
      )}
    </>
  );
}
