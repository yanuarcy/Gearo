"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/page-head";
import { Button, Card, ErrorNote, Field, Input, btn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { useLoad, must } from "@/lib/use-load";
import { useAuth, can } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import type { Settings } from "@/lib/types";

export default function Pembayaran() {
  const { profile } = useAuth();
  const { data, loading, error, reload } = useLoad(async () => must(await sb().from("settings").select("*").order("id").limit(1).single()) as Settings);
  const [bank, setBank] = useState({ bank_name: "", bank_account: "", bank_holder: "" });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (data) setBank({ bank_name: data.bank_name ?? "", bank_account: data.bank_account ?? "", bank_holder: data.bank_holder ?? "" });
  }, [data]);

  if (!can.owner(profile)) return <ErrorNote>Halaman ini khusus pemilik.</ErrorNote>;
  if (loading && !data) return <GearLoader label="Memuat pembayaran" />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;

  async function saveBank(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { error: err } = await sb().from("settings").update(bank).gte("id", 0);
    setSaving(false);
    if (err) return toast.error(errText(err));
    toast.success("Rekening disimpan");
    void reload();
  }

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Pilih gambar QRIS (PNG atau JPG)");
    if (file.size > 3 * 1024 * 1024) return toast.error("Gambar terlalu besar, maksimal 3 MB");
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `qris/${Date.now()}.${ext}`;
      must(await sb().storage.from("gearo-public").upload(path, file, { contentType: file.type, upsert: false }));
      const url = sb().storage.from("gearo-public").getPublicUrl(path).data.publicUrl;
      must(await sb().from("settings").update({ qris_url: url }).gte("id", 0));
      toast.success("Gambar QRIS tersimpan");
      void reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeQr() {
    const { error: err } = await sb().from("settings").update({ qris_url: null }).gte("id", 0);
    if (err) return toast.error(errText(err));
    toast.success("Gambar QRIS dilepas");
    void reload();
  }

  return (
    <>
      <PageHead eyebrow="QRIS dan rekening yang tampil di kasir, struk, dan kertas QR" title="Pembayaran">
        <a href="/cetak-qr" target="_blank" rel="noreferrer" className={btn({ variant: "primary" })}>
          <Icon name="print" />
          Cetak kertas QR
        </a>
      </PageHead>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <Card className="flex flex-col gap-3 xl:flex-1" delay={40} aria-labelledby="qris">
          <div>
            <h2 id="qris" className="text-[17px] font-bold">
              QRIS bengkel
            </h2>
            <p className="text-[13px] text-muted">Unggah gambar QRIS dari bank atau penyedia pembayaranmu. Aplikasi tidak membuat QRIS sendiri.</p>
          </div>
          <div className="grid min-h-[260px] place-items-center rounded-2xl border border-dashed border-[#a9aaa4] bg-soft p-4">
            {data.qris_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={data.qris_url} alt="QRIS bengkel" className="max-h-[320px] w-auto rounded-lg bg-white" />
            ) : (
              <p className="max-w-[260px] text-center text-sm text-muted">Belum ada gambar QRIS. Foto atau unduh QRIS dari aplikasi bank, lalu unggah di sini.</p>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" id="qf" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <div className="flex flex-wrap gap-2">
            <Button busy={uploading} onClick={() => fileRef.current?.click()}>
              <Icon name="upload" />
              {data.qris_url ? "Ganti gambar QRIS" : "Unggah gambar QRIS"}
            </Button>
            {data.qris_url && (
              <Button variant="ghost" onClick={removeQr}>
                Lepas gambar
              </Button>
            )}
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-5 xl:flex-1">
          <Card className="flex flex-col gap-3" delay={70} aria-labelledby="rek">
            <h2 id="rek" className="text-[17px] font-bold">
              Rekening untuk transfer
            </h2>
            <form onSubmit={saveBank} className="flex flex-col gap-3">
              <Field label="Nama bank" htmlFor="bn">
                <Input id="bn" value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} />
              </Field>
              <Field label="Nomor rekening" htmlFor="ba">
                <Input id="ba" value={bank.bank_account} onChange={(e) => setBank({ ...bank, bank_account: e.target.value })} inputMode="numeric" />
              </Field>
              <Field label="Atas nama" htmlFor="bh">
                <Input id="bh" value={bank.bank_holder} onChange={(e) => setBank({ ...bank, bank_holder: e.target.value })} />
              </Field>
              <Button type="submit" variant="primary" busy={saving} className="self-start">
                Simpan rekening
              </Button>
            </form>
          </Card>
          <Card className="flex flex-col gap-2" delay={100} aria-labelledby="ker">
            <h2 id="ker" className="text-[17px] font-bold">
              Kertas QR untuk meja kasir
            </h2>
            <p className="text-sm text-muted">Ukuran A5, berisi QRIS dan rekening. Cetak, laminating, lalu taruh di meja kasir.</p>
            <a href="/cetak-qr" target="_blank" rel="noreferrer" className={btn({ className: "self-start" })}>
              <Icon name="print" />
              Buka dan cetak
            </a>
          </Card>
        </div>
      </div>
    </>
  );
}
