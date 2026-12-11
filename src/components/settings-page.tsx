"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { SubNav } from "@/components/sub-nav";
import { Button, Card, Dialog, ErrorNote, Field, Input, Seg, Textarea, cn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { ShopLogo, useShop } from "@/lib/shop";
import { sb, errText } from "@/lib/supabase";
import { makeAppIcons, uploadPublic } from "@/lib/upload";
import { InstallCard } from "@/lib/pwa";
import { num, parseRp, rp } from "@/lib/format";
import type { Settings } from "@/lib/types";

export type SettingsSection = "profil" | "struk" | "kasir" | "data";

const TITLE: Record<SettingsSection, string> = { profil: "Profil dan logo", struk: "Struk dan PPN", kasir: "Kasir dan pengingat", data: "Data contoh" };

const FIELDS: Record<Exclude<SettingsSection, "data">, (keyof Settings)[]> = {
  profil: ["shop_name", "tagline", "address", "phone", "email", "instagram", "open_hours", "logo_url"],
  struk: ["receipt_note", "receipt_width", "receipt_show_logo", "tax_enabled", "tax_rate", "tax_inclusive", "npwp"],
  kasir: ["owner_wa", "opening_float", "oil_interval_months", "oil_interval_km"],
};

export function SettingsPage({ section }: { section: SettingsSection }) {
  const { profile } = useAuth();
  const { reloadShop } = useShop();
  const { data, loading, error, reload } = useLoad(async () => must(await sb().from("settings").select("*").eq("id", 1).single()) as Settings);
  const [f, setF] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) setF(data);
  }, [data]);

  if (!can.owner(profile)) return <ErrorNote>Halaman ini khusus pemilik.</ErrorNote>;

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const dirty = !!(f && data && section !== "data" && FIELDS[section].some((k) => String(f[k] ?? "") !== String(data[k] ?? "")));

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    if (!f || section === "data") return;
    if (section === "profil" && !f.shop_name.trim()) return toast.error("Nama bengkel wajib diisi");
    setBusy(true);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const k of FIELDS[section]) row[k] = f[k];
    if (section === "kasir") {
      row.oil_interval_months = Math.max(1, Number(f.oil_interval_months) || 2);
      row.owner_wa = f.owner_wa?.trim() || null;
    }
    if (section === "struk") row.tax_rate = Math.max(0, Math.min(100, Number(String(f.tax_rate).replace(",", ".")) || 0));
    const { error: err } = await sb().from("settings").update(row).eq("id", 1);
    setBusy(false);
    if (err) return toast.error(errText(err));
    toast.success("Pengaturan disimpan");
    await reload();
    if (section === "profil") void reloadShop();
  }

  return (
    <>
      <PageHead eyebrow="Pengaturan bengkel" title={TITLE[section]} />
      <SubNav section="/pengaturan" />
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !f ? (
        <GearLoader label="Memuat pengaturan" />
      ) : !f ? null : section === "data" ? (
        <DataSection />
      ) : (
        <form onSubmit={save} className="flex flex-col gap-5">
          {section === "profil" && <Profil f={f} set={set} onLogoSaved={async () => { await reload(); await reloadShop(); }} />}
          {section === "struk" && <Struk f={f} set={set} />}
          {section === "kasir" && <Kasir f={f} set={set} />}
          <div className="no-print sticky bottom-3 z-10 flex flex-wrap items-center gap-3 self-start rounded-2xl border border-line bg-card/95 p-2 pr-4 shadow-[0_12px_30px_-18px_rgba(22,24,27,.5)] backdrop-blur">
            <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!dirty}>
              Simpan pengaturan
            </Button>
            <span className="text-sm text-muted">{dirty ? "Ada perubahan yang belum disimpan" : "Semua sudah tersimpan"}</span>
          </div>
        </form>
      )}
    </>
  );
}

type SetFn = <K extends keyof Settings>(k: K, v: Settings[K]) => void;

function Profil({ f, set, onLogoSaved }: { f: Settings; set: SetFn; onLogoSaved: () => Promise<void> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function pick(file: File) {
    setUploading(true);
    try {
      const url = await uploadPublic("logo", file, { max: 512, keepAlpha: true });
      let icons: { app_icon_192: string | null; app_icon_512: string | null } = { app_icon_192: null, app_icon_512: null };
      let iconFail = false;
      try {
        icons = await makeAppIcons(file);
      } catch {
        iconFail = true;
      }
      must(await sb().from("settings").update({ logo_url: url, ...icons, updated_at: new Date().toISOString() }).eq("id", 1));
      set("logo_url", url);
      set("app_icon_192", icons.app_icon_192);
      set("app_icon_512", icons.app_icon_512);
      await onLogoSaved();
      if (iconFail) toast.warning("Logo diganti, tapi ikon aplikasi gagal dibuat. Coba tombol Buat ulang ikon.");
      else toast.success("Logo diganti. Sidebar, struk, slip gaji, ikon tab, dan ikon aplikasi ikut berubah.");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeLogo() {
    const { error } = await sb().from("settings").update({ logo_url: null, app_icon_192: null, app_icon_512: null }).eq("id", 1);
    if (error) return toast.error(errText(error));
    set("logo_url", null);
    set("app_icon_192", null);
    set("app_icon_512", null);
    await onLogoSaved();
    toast.success("Logo dihapus, kembali ke logo roda gigi");
  }

  async function remakeIcons() {
    if (!f.logo_url) return;
    setUploading(true);
    try {
      const icons = await makeAppIcons(f.logo_url);
      must(await sb().from("settings").update({ ...icons, updated_at: new Date().toISOString() }).eq("id", 1));
      set("app_icon_192", icons.app_icon_192);
      set("app_icon_512", icons.app_icon_512);
      await onLogoSaved();
      toast.success("Ikon aplikasi dibuat dari logo");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
      <div className="flex min-w-0 flex-col gap-5 xl:flex-[3]">
        <Card className="flex flex-col gap-4" delay={30} aria-labelledby="lg">
          <div>
            <h2 id="lg" className="text-[17px] font-bold">
              Logo bengkel
            </h2>
            <p className="text-[13px] text-muted">Dipakai di menu samping, halaman masuk, ikon tab browser, ikon aplikasi di HP, struk, slip gaji, dan kertas QRIS.</p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <div className="grid size-[112px] shrink-0 place-items-center rounded-[22px] border border-dashed border-[#c9cac4] bg-soft">
              <ShopLogo size={88} url={f.logo_url} rounded="rounded-[18px]" />
            </div>
            <div className="flex flex-col gap-2">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" id="logo-file" onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
              <div className="flex flex-wrap gap-2">
                <Button type="button" busy={uploading} onClick={() => fileRef.current?.click()}>
                  <Icon name="upload" />
                  {f.logo_url ? "Ganti logo" : "Unggah logo"}
                </Button>
                {f.logo_url && (
                  <Button type="button" variant="ghost" onClick={removeLogo}>
                    Hapus logo
                  </Button>
                )}
                {f.logo_url && !f.app_icon_512 && (
                  <Button type="button" variant="ghost" busy={uploading} onClick={remakeIcons}>
                    Buat ulang ikon
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted">PNG dengan latar transparan paling rapi. Bentuk kotak, minimal 256 x 256 piksel.</p>
            </div>
          </div>
        </Card>

        <InstallCard iconUrl={f.app_icon_512} shopName={f.shop_name} />

        <Card className="flex flex-col gap-3.5" delay={60}>
          <h2 className="text-[17px] font-bold">Identitas</h2>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Field label="Nama bengkel" htmlFor="sn">
              <Input id="sn" value={f.shop_name} onChange={(e) => set("shop_name", e.target.value)} />
            </Field>
            <Field label="Slogan singkat" htmlFor="tg" hint="Tampil di bawah nama. Boleh kosong.">
              <Input id="tg" value={f.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="Servis motor harian" maxLength={60} />
            </Field>
            <Field label="Alamat" htmlFor="sa" className="sm:col-span-2">
              <Textarea id="sa" rows={2} value={f.address} onChange={(e) => set("address", e.target.value)} placeholder="Jalan, nomor, kelurahan, kota" />
            </Field>
          </div>
        </Card>

        <Card className="flex flex-col gap-3.5" delay={90}>
          <h2 className="text-[17px] font-bold">Kontak dan jam buka</h2>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Field label="WhatsApp bengkel" htmlFor="sp" hint="Tercetak di struk, dipakai pelanggan untuk membalas.">
              <Input id="sp" value={f.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" />
            </Field>
            <Field label="Email" htmlFor="se">
              <Input id="se" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label="Instagram" htmlFor="si" hint="Tanpa tanda @">
              <Input id="si" value={f.instagram} onChange={(e) => set("instagram", e.target.value.replace(/^@/, ""))} />
            </Field>
            <Field label="Jam buka" htmlFor="sj">
              <Input id="sj" value={f.open_hours} onChange={(e) => set("open_hours", e.target.value)} placeholder="Senin sampai Sabtu, 08.00 sampai 17.00" />
            </Field>
          </div>
        </Card>
      </div>

      <Card as="aside" className="flex flex-col gap-4 xl:sticky xl:top-4 xl:flex-[2]" delay={120} aria-label="Pratinjau">
        <h2 className="text-[17px] font-bold">Pratinjau</h2>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted">Menu samping</p>
          <div className="flex items-center gap-2.5 rounded-2xl bg-side p-3 text-white">
            <ShopLogo size={38} url={f.logo_url} />
            <span className="min-w-0">
              <span className="block truncate font-cond text-[21px] font-bold leading-none tracking-wide">{f.shop_name || "Nama bengkel"}</span>
              <span className="block truncate text-xs text-[#a3a7ad]">{f.tagline || "Sistem bengkel"}</span>
            </span>
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted">Tab browser</p>
          <div className="flex max-w-[260px] items-center gap-2 rounded-t-xl border border-b-0 border-line bg-soft px-3 py-2 text-sm">
            <ShopLogo size={16} url={f.logo_url} rounded="rounded-[4px]" />
            <span className="truncate">{f.shop_name || "Nama bengkel"}</span>
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted">Kepala struk</p>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-line bg-white px-4 py-4 text-center">
            <ShopLogo size={44} url={f.logo_url} className="grayscale" />
            <p className="font-cond text-xl font-bold leading-tight">{f.shop_name || "Nama bengkel"}</p>
            {f.address && <p className="text-xs leading-snug">{f.address}</p>}
            {f.phone && <p className="text-xs">WA {f.phone}</p>}
          </div>
        </div>
      </Card>
    </div>
  );
}

function Struk({ f, set }: { f: Settings; set: SetFn }) {
  const rate = Number(String(f.tax_rate).replace(",", ".")) || 0;
  const base = 100000;
  const tax = f.tax_enabled ? Math.round(f.tax_inclusive ? (base * rate) / (100 + rate) : (base * rate) / 100) : 0;
  const total = f.tax_enabled && !f.tax_inclusive ? base + tax : base;
  return (
    <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
      <div className="flex min-w-0 flex-col gap-5 xl:flex-[3]">
        <Card className="flex flex-col gap-4" delay={30} aria-labelledby="ppn">
          <div>
            <h2 id="ppn" className="text-[17px] font-bold">
              PPN
            </h2>
            <p className="text-[13px] text-muted">Nyalakan kalau bengkel sudah PKP. Kalau mati, nota dan struk tanpa PPN.</p>
          </div>
          <label className="flex items-start gap-3 rounded-xl border border-line px-3.5 py-3">
            <input type="checkbox" className="mt-0.5 size-5 accent-[#16181b]" checked={f.tax_enabled} onChange={(e) => set("tax_enabled", e.target.checked)} />
            <span>
              <strong>Pakai PPN di nota baru</strong>
              <span className="block text-sm text-muted">Kasir tetap bisa mematikan PPN per nota saat pelanggan tidak minta, dengan izin ubah harga atau PIN pemilik.</span>
            </span>
          </label>
          {f.tax_enabled && (
            <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field label="Tarif PPN (%)" htmlFor="tr" hint="Barang dan jasa umum saat ini efektif 11%.">
                  <Input id="tr" value={String(f.tax_rate)} onChange={(e) => set("tax_rate", e.target.value as unknown as number)} inputMode="decimal" />
                </Field>
                <Field label="NPWP bengkel" htmlFor="np" hint="Tercetak di struk kalau diisi.">
                  <Input id="np" value={f.npwp} onChange={(e) => set("npwp", e.target.value)} inputMode="numeric" />
                </Field>
              </div>
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-[#4a4e54]">PPN pada harga jasa dan stok</p>
                <Seg
                  label="Cara hitung PPN"
                  value={f.tax_inclusive ? "in" : "out"}
                  onChange={(v) => set("tax_inclusive", v === "in")}
                  className="flex"
                  options={[
                    { value: "out", label: "Belum termasuk" },
                    { value: "in", label: "Sudah termasuk" },
                  ]}
                />
                <p className="mt-1.5 text-sm text-muted">
                  {f.tax_inclusive ? "Harga yang tertulis sudah final. PPN dihitung dari dalam harga dan ditulis terpisah di struk." : "PPN ditambahkan di atas total nota, jadi pelanggan membayar lebih dari harga yang tertulis."}
                </p>
              </div>
            </>
          )}
        </Card>

        <Card className="flex flex-col gap-4" delay={60} aria-labelledby="stk">
          <h2 id="stk" className="text-[17px] font-bold">
            Struk
          </h2>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#4a4e54]">Lebar kertas printer</p>
            <Seg
              label="Lebar kertas"
              value={f.receipt_width}
              onChange={(v) => set("receipt_width", v)}
              options={[
                { value: "58", label: "58 mm" },
                { value: "80", label: "80 mm" },
              ]}
            />
          </div>
          <label className="flex items-center gap-2.5">
            <input type="checkbox" className="size-5 accent-[#16181b]" checked={f.receipt_show_logo} onChange={(e) => set("receipt_show_logo", e.target.checked)} />
            Cetak logo di atas struk
          </label>
          <Field label="Catatan di bawah struk" htmlFor="rn" hint="Misalnya garansi atau ajakan servis berikutnya.">
            <Textarea id="rn" rows={2} value={f.receipt_note} onChange={(e) => set("receipt_note", e.target.value)} />
          </Field>
        </Card>
      </div>

      <Card as="aside" className="flex flex-col gap-3 xl:sticky xl:top-4 xl:flex-[2]" delay={90} aria-label="Contoh hitungan">
        <h2 className="text-[17px] font-bold">Contoh nota Rp 100.000</h2>
        <div className="rounded-xl border border-line bg-white p-4 font-mono text-[13px] leading-6">
          <Line a="Jasa dan barang" b={num(base)} />
          {f.tax_enabled && f.tax_inclusive && (
            <>
              <Line a="DPP" b={num(base - tax)} muted />
              <Line a={`PPN ${rate}% (termasuk)`} b={num(tax)} muted />
            </>
          )}
          {f.tax_enabled && !f.tax_inclusive && <Line a={`PPN ${rate}%`} b={num(tax)} />}
          <div className="mt-1 border-t border-dashed border-ink pt-1">
            <Line a="TOTAL" b={rp(total)} strong />
          </div>
        </div>
        <p className="text-sm text-muted">{f.tax_enabled ? "PPN tidak dihitung sebagai pendapatan bengkel di Laporan, karena harus disetor." : "PPN mati. Total sama dengan harga jasa dan barang."}</p>
      </Card>
    </div>
  );
}

function Line({ a, b, muted, strong }: { a: string; b: string; muted?: boolean; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", muted && "text-muted", strong && "font-bold")}>
      <span>{a}</span>
      <span>{b}</span>
    </div>
  );
}

function Kasir({ f, set }: { f: Settings; set: SetFn }) {
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Card className="flex flex-col gap-3.5" delay={30}>
        <h2 className="text-[17px] font-bold">Laci kasir</h2>
        <Field label="WhatsApp pemilik" htmlFor="ow" hint="Tujuan rekap tutup kasir harian.">
          <Input id="ow" value={f.owner_wa ?? ""} onChange={(e) => set("owner_wa", e.target.value)} inputMode="tel" />
        </Field>
        <Field label="Modal laci awal" htmlFor="of" hint="Dipakai sebagai modal laci pagi sebelum pernah tutup kasir. Setelah itu, modal pagi diambil dari sisa tutup kasir kemarin.">
          <Input id="of" value={num(f.opening_float ?? 0)} onChange={(e) => set("opening_float", parseRp(e.target.value))} inputMode="numeric" className="text-right" />
        </Field>
      </Card>
      <Card className="flex flex-col gap-3.5" delay={60}>
        <h2 className="text-[17px] font-bold">Pengingat ganti oli</h2>
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Tiap (bulan)" htmlFor="om" hint="Dasar daftar Pengingat servis.">
            <Input id="om" value={String(f.oil_interval_months ?? 2)} onChange={(e) => set("oil_interval_months", parseInt(e.target.value.replace(/\D/g, ""), 10) || 0)} inputMode="numeric" />
          </Field>
          <Field label="atau tiap (km)" htmlFor="oi" hint="Tercetak di struk.">
            <Input id="oi" value={num(f.oil_interval_km ?? 0)} onChange={(e) => set("oil_interval_km", parseRp(e.target.value))} inputMode="numeric" />
          </Field>
        </div>
        <p className="text-sm text-muted">Rekening bank dan QRIS diatur di menu Pembayaran. Hari gajian diatur di Gaji dan komisi.</p>
      </Card>
    </div>
  );
}

function DataSection() {
  const [danger, setDanger] = useState<"seed" | "reset" | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const { error: err } = await sb().rpc(danger === "seed" ? "load_sample_data" : "reset_all_data");
    setBusy(false);
    if (err) return toast.error(errText(err));
    toast.success(danger === "seed" ? "Data contoh terisi" : "Semua data transaksi dan barang dikosongkan");
    setDanger(null);
    setTyped("");
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Card className="flex flex-col gap-3" delay={30}>
        <h2 className="text-[17px] font-bold">Isi data contoh</h2>
        <p className="text-sm text-muted">
          Untuk mencoba semua fitur: 3 pegawai, 4 supplier, 5 lokasi rak, 9 barang, sekitar 25 nota (lunas, piutang, dan yang masih dikerjakan), biaya, modal, dan kasbon. Hanya bisa saat belum ada nota dan barang.
        </p>
        <Button type="button" className="self-start" onClick={() => setDanger("seed")}>
          Isi data contoh
        </Button>
      </Card>
      <Card className="flex flex-col gap-3 border-[#f1c5c0]" delay={60}>
        <h2 className="text-[17px] font-bold text-bad">Kosongkan semua data</h2>
        <p className="text-sm text-muted">
          Menghapus semua nota, pembayaran, belanja, barang, lokasi rak, supplier, pelanggan, pegawai, biaya, modal, gaji, tutup kasir, dan catatan aktivitas. Akun login, harga jasa, kategori barang, dan pengaturan tetap.
        </p>
        <Button type="button" variant="danger" className="self-start" onClick={() => setDanger("reset")}>
          Kosongkan semua data
        </Button>
      </Card>
      <Dialog
        open={danger !== null}
        onOpenChange={(v) => {
          if (!v) {
            setDanger(null);
            setTyped("");
          }
        }}
        title={danger === "seed" ? "Isi data contoh?" : "Kosongkan semua data?"}
        description={danger === "seed" ? "Data contoh masuk ke database sungguhan. Kosongkan lagi sebelum bengkel mulai dipakai." : "Tidak bisa dibatalkan. Ketik KOSONGKAN untuk melanjutkan."}
      >
        {danger === "reset" && <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="KOSONGKAN" aria-label="Konfirmasi" className="mb-3" />}
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDanger(null)}>Batal</Button>
          <Button variant={danger === "seed" ? "primary" : "danger"} busy={busy} disabled={danger === "reset" && typed !== "KOSONGKAN"} onClick={run}>
            {danger === "seed" ? "Isi sekarang" : "Kosongkan"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
