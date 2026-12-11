"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button, Dialog, ErrorNote, Field, Input } from "@/components/ui";
import { sb, errText, accountLabel } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";

/**
 * Change your own password. `forced` is used right after signing in with a temporary password
 * from the owner: it cannot be closed and does not ask for the old password.
 */
export function PasswordDialog({ open, onOpenChange, forced }: { open: boolean; onOpenChange: (v: boolean) => void; forced?: boolean }) {
  const { profile, reloadProfile } = useAuth();
  const [cur, setCur] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (a.length < 8) return setErr("Password baru minimal 8 karakter.");
    if (a !== b) return setErr("Ulangi password belum sama.");
    if (!forced && !cur) return setErr("Isi password yang sekarang.");
    setBusy(true);
    try {
      if (!forced) {
        const { error } = await sb().auth.signInWithPassword({ email: profile?.email ?? "", password: cur });
        if (error) throw new Error("Password yang sekarang salah.");
      }
      const { error } = await sb().auth.updateUser({ password: a });
      if (error) throw error;
      await sb().rpc("password_changed");
      await reloadProfile();
      toast.success("Password diganti");
      setCur("");
      setA("");
      setB("");
      onOpenChange(false);
    } catch (e2) {
      setErr(errText(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      locked={forced}
      open={open}
      onOpenChange={(v) => (forced ? undefined : onOpenChange(v))}
      title={forced ? "Buat password baru" : "Ganti password"}
      description={forced ? "Kamu masuk dengan password sementara dari pemilik. Buat password sendiri sebelum lanjut." : `Untuk akun ${profile ? accountLabel(profile) : ""}`}
    >
      <form onSubmit={save} className="flex flex-col gap-3.5">
        {!forced && (
          <Field label="Password sekarang" htmlFor="pw0">
            <Input id="pw0" type={show ? "text" : "password"} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
          </Field>
        )}
        <Field label="Password baru" htmlFor="pw1" hint="Minimal 8 karakter.">
          <Input id="pw1" type={show ? "text" : "password"} autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} autoFocus={forced} />
        </Field>
        <Field label="Ulangi password baru" htmlFor="pw2">
          <Input id="pw2" type={show ? "text" : "password"} autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" className="size-5 accent-[#16181b]" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Tampilkan password
        </label>
        {err && <ErrorNote>{err}</ErrorNote>}
        <Button type="submit" variant="primary" busy={busy} className="self-end">
          Simpan password
        </Button>
      </form>
    </Dialog>
  );
}
