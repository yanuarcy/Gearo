"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { AuthError } from "@supabase/supabase-js";
import { Button, Dialog, ErrorNote, Field, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { sb, errText, isStaffEmail } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

const USERNAME = /^[a-z0-9][a-z0-9._]{2,23}$/;

/** "Rudi Hartono" becomes "rudi": the first word, letters and digits only. */
export function toUsername(name: string) {
  const first = name.trim().toLowerCase().split(/\s+/)[0] ?? "";
  return first.normalize("NFD").replace(/[^a-z0-9]/g, "").slice(0, 24);
}

/** Owner sets the username of any account. For staff it is their login, so it cannot be removed. */
export function UsernameDialog({ who, taken, onClose, onDone }: { who: Profile; taken: Profile[]; onClose: () => void; onDone: () => Promise<void> | void }) {
  const { profile, reloadProfile } = useAuth();
  const self = who.id === profile?.id;
  const staff = isStaffEmail(who.email);
  const [u, setU] = useState(() => who.username ?? toUsername(who.full_name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const v = u.trim().toLowerCase();
  const dup = taken.some((p) => p.id !== who.id && p.username === v);

  async function run(next: string | null) {
    setError(null);
    if (next !== null) {
      if (!USERNAME.test(next)) return setError("Username 3 sampai 24 karakter: huruf kecil, angka, titik, atau garis bawah. Tanpa spasi.");
      if (dup) return setError(`Username ${next} sudah dipakai.`);
    }
    setBusy(true);
    const { error: err } = await sb().rpc("set_username", { p_user: who.id, p_username: next });
    setBusy(false);
    if (err) return setError(errText(err));
    toast.success(next ? `Username ${who.full_name} sekarang ${next}` : `Username ${who.full_name} dihapus`);
    if (self) await reloadProfile();
    await onDone();
    onClose();
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={self ? "Username kamu" : `Username ${who.full_name}`}
      description={staff ? "Dipakai untuk masuk ke aplikasi." : "Bisa dipakai masuk selain email."}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(v);
        }}
        className="flex flex-col gap-3.5"
        noValidate
      >
        <Field label="Username" htmlFor="un" hint="Huruf kecil, angka, titik, atau garis bawah.">
          <Input
            id="un"
            value={u}
            onChange={(e) => setU(e.target.value.toLowerCase().replace(/\s+/g, ""))}
            className="font-mono text-lg"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={v.length > 0 && (!USERNAME.test(v) || dup)}
          />
        </Field>
        {dup && <p className="-mt-2 text-sm font-semibold text-bad">Username ini sudah dipakai.</p>}
        <p className="text-sm text-muted">
          {staff
            ? `Username lama langsung tidak bisa dipakai masuk. Beritahu ${who.full_name} username barunya. Passwordnya tetap sama.`
            : self
              ? `Kamu tetap bisa masuk pakai email ${who.email}. Lupa password juga bisa diisi dengan username ini.`
              : `${who.full_name} tetap bisa masuk pakai email ${who.email}.`}
        </p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex flex-wrap justify-end gap-2">
          {!staff && who.username && (
            <Button type="button" variant="ghost" className="mr-auto" busy={busy} onClick={() => void run(null)}>
              Hapus username
            </Button>
          )}
          <Button type="button" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            Simpan
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Errors that mean the confirmation email could not go out, rather than a wrong address. */
function mailProblem(e: AuthError) {
  const text = `${e.code ?? ""} ${e.message ?? ""}`;
  return e.status === 500 || e.status === 429 || /email_address_not_authorized|over_email_send_rate_limit|sending|smtp|not authorized|rate limit/i.test(text);
}

type Step = "form" | "sent" | "fallback" | "done";

/**
 * Owner changes their email. First the normal way (Supabase sends confirmation links).
 * When that mail cannot be sent, the owner may switch it right away after their password was checked.
 */
export function EmailDialog({ onClose }: { onClose: () => void }) {
  const { session, profile, reloadProfile } = useAuth();
  const current = session?.user.email ?? profile?.email ?? "";
  const hasReal = !!current && !isStaffEmail(current);
  const [pw, setPw] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("form");

  const next = a.trim().toLowerCase();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!pw) return setError("Isi password kamu yang sekarang.");
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(next)) return setError("Format email belum benar.");
    if (next !== b.trim().toLowerCase()) return setError("Kedua email belum sama. Cek lagi ketikannya.");
    if (next === current.toLowerCase()) return setError("Itu email yang sedang dipakai.");
    setBusy(true);
    const check = await sb().auth.signInWithPassword({ email: current, password: pw });
    if (check.error) {
      setBusy(false);
      return setError("Password salah.");
    }
    if (!hasReal) {
      // No mailbox behind the current address, so the confirmation to the old address can never arrive.
      await direct();
      return;
    }
    const { error: err } = await sb().auth.updateUser({ email: next }, { emailRedirectTo: `${window.location.origin}/pengguna` });
    setBusy(false);
    if (!err) return setStep("sent");
    if (mailProblem(err)) return setStep("fallback");
    setError(errText(err));
  }

  async function direct() {
    setError(null);
    setBusy(true);
    const { error: err } = await sb().rpc("change_my_email", { p_password: pw, p_email: next });
    if (err) {
      setBusy(false);
      return setError(errText(err));
    }
    await sb().auth.refreshSession();
    await reloadProfile();
    setBusy(false);
    setStep("done");
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={hasReal ? "Ganti email" : "Tambah email"} description={hasReal ? `Sekarang: ${current}` : "Supaya lupa password bisa dikirim ke email kamu."}>
      {step === "form" && (
        <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
          <Field label="Password kamu sekarang" htmlFor="ep">
            <Input id="ep" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          </Field>
          <Field label="Email baru" htmlFor="e1">
            <Input id="e1" type="email" inputMode="email" value={a} onChange={(e) => setA(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} />
          </Field>
          <Field label="Ulangi email baru" htmlFor="e2" hint="Diketik dua kali supaya tidak salah huruf.">
            <Input id="e2" type="email" inputMode="email" value={b} onChange={(e) => setB(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              {hasReal ? "Ganti email" : "Simpan email"}
            </Button>
          </div>
        </form>
      )}

      {step === "sent" && (
        <div className="flex flex-col gap-3 text-[15px]">
          <p>
            Tautan konfirmasi sudah dikirim ke <strong>{current}</strong> dan <strong>{next}</strong>. Buka tautan di kedua email itu.
          </p>
          <p className="text-sm text-muted">Sampai semua tautan dibuka, kamu tetap masuk pakai {current}. Cek juga folder Spam atau Promosi.</p>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" busy={busy} onClick={() => void direct()}>
              Email tidak masuk, ganti langsung
            </Button>
            <Button variant="primary" onClick={onClose}>
              Selesai
            </Button>
          </div>
        </div>
      )}

      {step === "fallback" && (
        <div className="flex flex-col gap-3 text-[15px]">
          <p>Email konfirmasi tidak bisa dikirim dari server ini. Biasanya karena layanan email (SMTP) belum dipasang.</p>
          <p>
            Ganti langsung ke <strong>{next}</strong> tanpa tautan konfirmasi? Password kamu sudah dicek, jadi yang mengganti memang kamu. Pastikan alamatnya benar.
          </p>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setStep("form")}>Ubah alamat</Button>
            <Button variant="primary" busy={busy} onClick={() => void direct()}>
              Ganti langsung
            </Button>
          </div>
        </div>
      )}

      {step === "done" && (
        <div className="flex flex-col gap-3 text-[15px]">
          <p>
            Email sekarang <strong>{next}</strong>. Pakai alamat ini atau username kamu saat masuk berikutnya.
          </p>
          <Button variant="primary" className="self-end" onClick={onClose}>
            Selesai
          </Button>
        </div>
      )}
    </Dialog>
  );
}
