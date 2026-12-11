"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card, Chip, Dialog, cn } from "@/components/ui";
import { Icon } from "@/components/icons";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface Pwa {
  /** Already running as the installed app. */
  standalone: boolean;
  /** iPhone or iPad: no install prompt there, only Add to Home Screen. */
  ios: boolean;
  /** Worth showing a "Pasang aplikasi" button right now. */
  canOffer: boolean;
  install: () => Promise<void>;
  openHelp: () => void;
}

const Ctx = createContext<Pwa>({ standalone: false, ios: false, canOffer: false, install: async () => {}, openHelp: () => {} });
export const usePwa = () => useContext(Ctx);

/** Registers the service worker and keeps the browser's install prompt for our own button. */
export function PwaProvider({ children }: { children: ReactNode }) {
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const nav = navigator as Navigator & { standalone?: boolean };
    const update = () => setStandalone(mq.matches || nav.standalone === true);
    update();
    mq.addEventListener("change", update);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
      setInstalled(true);
      toast.success("Aplikasi terpasang. Buka dari ikon di layar utama atau menu aplikasi.");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) {
      setHelpOpen(true);
      return;
    }
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    setDeferred(null);
  }, [deferred]);

  const canOffer = !standalone && !installed && (!!deferred || ios);

  return (
    <Ctx.Provider value={{ standalone, ios, canOffer, install, openHelp: () => setHelpOpen(true) }}>
      {children}
      <InstallHelp open={helpOpen} onOpenChange={setHelpOpen} ios={ios} />
    </Ctx.Provider>
  );
}

function InstallHelp({ open, onOpenChange, ios }: { open: boolean; onOpenChange: (v: boolean) => void; ios: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Pasang aplikasi" description="Setelah terpasang, aplikasi terbuka dari ikon sendiri tanpa kolom alamat browser.">
      <div className="flex flex-col gap-4 text-[15px]">
        {ios ? (
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>Buka halaman ini di Safari.</li>
            <li>
              Ketuk tombol Bagikan <Icon name="share" size={17} className="inline align-[-3px]" /> di bawah layar (iPad: di kanan atas).
            </li>
            <li>Gulir ke bawah, pilih Tambahkan ke Layar Utama.</li>
            <li>Ketuk Tambah. Ikonnya muncul di layar utama.</li>
          </ol>
        ) : (
          <>
            <div>
              <p className="font-semibold">HP Android (Chrome)</p>
              <p className="text-[#3c4046]">Ketuk menu titik tiga di kanan atas, lalu pilih Instal aplikasi atau Tambahkan ke layar utama.</p>
            </div>
            <div>
              <p className="font-semibold">Komputer (Chrome atau Edge)</p>
              <p className="text-[#3c4046]">Klik ikon pasang di ujung kanan kolom alamat. Kalau tidak ada, buka menu titik tiga dan cari Instal.</p>
            </div>
            <p className="text-sm text-muted">Kalau pilihannya tidak muncul, aplikasi mungkin sudah terpasang di perangkat ini.</p>
          </>
        )}
        <Button variant="primary" className="self-end" onClick={() => onOpenChange(false)}>
          Mengerti
        </Button>
      </div>
    </Dialog>
  );
}

/** Small button for the dark sidebar and top bar; hidden when there is nothing to install. */
export function InstallButton({ variant }: { variant: "side" | "bar" | "auth" }) {
  const { canOffer, install } = usePwa();
  if (!canOffer) return null;
  if (variant === "bar") {
    return (
      <button type="button" onClick={() => void install()} className={cn("grid size-11 place-items-center rounded-xl text-sideink hover:bg-side2 lg:hidden")} aria-label="Pasang aplikasi" title="Pasang aplikasi">
        <Icon name="download" />
      </button>
    );
  }
  if (variant === "auth") {
    return (
      <button type="button" onClick={() => void install()} className="inline-flex min-h-11 items-center gap-2 font-semibold text-gear underline-offset-4 hover:underline">
        <Icon name="download" size={18} />
        Pasang aplikasi di perangkat ini
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => void install()}
      className="mt-2 hidden min-h-[37px] shrink-0 items-center gap-2.5 rounded-xl border border-dashed border-[#3a3e44] px-3 text-[15px] font-medium text-sideink hover:bg-side2 hover:text-white lg:flex"
    >
      <Icon name="download" />
      Pasang aplikasi
    </button>
  );
}

/** Settings card: what the installed app looks like and how to install it. */
export function InstallCard({ iconUrl, shopName }: { iconUrl: string | null; shopName: string }) {
  const { standalone, canOffer, install, openHelp } = usePwa();
  return (
    <Card className="flex flex-col gap-4" delay={45} aria-labelledby="app">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="app" className="text-[17px] font-bold">
            Aplikasi di HP dan komputer
          </h2>
          <p className="text-[13px] text-muted">GEARO bisa dipasang seperti aplikasi biasa: punya ikon sendiri dan terbuka layar penuh.</p>
        </div>
        {standalone && <Chip tone="ok">Sedang dibuka dari aplikasi</Chip>}
      </div>
      <div className="flex flex-wrap items-center gap-5">
        <div className="flex flex-col items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={iconUrl || "/icons/maskable-512.png"} alt="" width={64} height={64} className="size-16 rounded-[18px] border border-line object-cover" />
          <span className="max-w-[88px] truncate text-xs">{shopName || "GEARO"}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm text-[#3c4046]">
            {iconUrl ? "Ikon dibuat dari logo bengkel." : "Belum ada logo, jadi ikon memakai roda gigi GEARO."} Ikon di HP yang sudah memasang aplikasi bisa butuh beberapa hari untuk ikut berganti.
          </p>
          <div className="flex flex-wrap gap-2">
            {!standalone && (
              <Button type="button" variant={canOffer ? "primary" : "outline"} onClick={() => void (canOffer ? install() : openHelp())}>
                <Icon name="download" />
                {canOffer ? "Pasang di perangkat ini" : "Cara memasang"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
