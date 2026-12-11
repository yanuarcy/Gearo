"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Dialog, ErrorNote, Input } from "@/components/ui";
import { usePerm } from "@/lib/auth";
import { sb, errText } from "@/lib/supabase";
import type { PermKey } from "@/lib/types";

type Need = (key: PermKey, reason: string) => Promise<boolean>;
const PinCtx = createContext<Need>(async () => false);

/** need("price", "potongan") resolves true right away when the role is allowed, otherwise asks for the owner's PIN. */
export function usePin() {
  return useContext(PinCtx);
}

export function PinProvider({ children }: { children: ReactNode }) {
  const perm = usePerm();
  const [ask, setAsk] = useState<{ reason: string } | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const until = useRef(0);

  const need = useCallback<Need>(
    (key, reason) => {
      if (perm(key) || Date.now() < until.current) return Promise.resolve(true);
      setPin("");
      setErr(null);
      setAsk({ reason });
      return new Promise<boolean>((res) => {
        resolver.current = res;
      });
    },
    [perm],
  );

  function close(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setAsk(null);
  }

  async function submit() {
    if (!/^\d{4}$/.test(pin)) return setErr("PIN 4 angka");
    setBusy(true);
    const { data, error } = await sb().rpc("use_owner_pin", { p_pin: pin, p_reason: ask?.reason ?? null });
    setBusy(false);
    if (error) return setErr(errText(error));
    if (!data) {
      setPin("");
      return setErr("PIN salah");
    }
    until.current = Date.now() + 4.5 * 60 * 1000;
    toast.success("Diizinkan pemilik selama 5 menit");
    close(true);
  }

  return (
    <PinCtx.Provider value={need}>
      {children}
      <Dialog open={!!ask} onOpenChange={(v) => !v && close(false)} title="Perlu PIN pemilik" description={ask ? `Untuk ${ask.reason}. Minta pemilik mengetik PIN di sini.` : undefined}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Input
            autoFocus
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            aria-label="PIN pemilik"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="text-center font-cond text-3xl tracking-[.6em]"
          />
          {err && <ErrorNote>{err}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => close(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Izinkan
            </Button>
          </div>
        </form>
      </Dialog>
    </PinCtx.Provider>
  );
}
