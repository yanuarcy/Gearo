"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Icon, type IconName } from "@/components/icons";
import { GearLoader } from "@/components/brand/gear";
import { PasswordDialog } from "@/components/password-dialog";
import { InstallButton } from "@/lib/pwa";
import { ShopLogo, useShop } from "@/lib/shop";
import { Button, btn, cn } from "@/components/ui";
import { useStage } from "@/components/stage/stage-provider";
import { QuickSearch } from "./quick-search";
import { SUB_NAV } from "@/components/sub-nav";
import { useAuth, can, usePerm } from "@/lib/auth";
import { PinProvider } from "@/components/pin";
import { sb } from "@/lib/supabase";
import { dayLong } from "@/lib/format";
import { loadDue } from "@/lib/reminders";
import type { PermKey, Profile } from "@/lib/types";

type Badge = "aktif" | "tipis" | "piutang" | "ingat" | "kerja";
interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  group: string;
  show: (p: Profile | null, perm: (k: PermKey) => boolean) => boolean;
  badge?: Badge;
  children?: { href: string; label: string }[];
}



const all = () => true;
const NAV: NavItem[] = [
  { href: "/kerja", label: "Daftar kerja", icon: "phone", group: "", show: (p) => p?.role === "mekanik", badge: "kerja" },
  { href: "/beranda", label: "Beranda", icon: "home", group: "", show: (p) => p?.role !== "mekanik" },
  { href: "/servis/baru", label: "Nota servis baru", icon: "wrench", group: "Kasir", show: can.desk },
  { href: "/servis", label: "Daftar servis", icon: "list", group: "Kasir", show: all, badge: "aktif" },
  { href: "/tutup-kasir", label: "Tutup kasir", icon: "cash", group: "Kasir", show: can.desk },
  { href: "/pelanggan", label: "Pelanggan dan motor", icon: "users", group: "Pelanggan", show: all },
  { href: "/pengingat", label: "Pengingat servis", icon: "bell", group: "Pelanggan", show: can.desk, badge: "ingat" },
  { href: "/stok", label: "Stok dan harga jasa", icon: "box", group: "Barang", show: all, badge: "tipis" },
  { href: "/belanja", label: "Belanja dan supplier", icon: "cart", group: "Barang", show: can.desk },
  { href: "/biaya", label: "Biaya dan modal", icon: "wallet", group: "Keuangan", show: (p, perm) => can.desk(p) && (perm("finance") || perm("spend")) },
  { href: "/gaji", label: "Gaji dan komisi", icon: "coins", group: "Keuangan", show: (p, perm) => can.desk(p) && perm("finance") },
  { href: "/piutang", label: "Piutang", icon: "receipt", group: "Keuangan", show: can.desk, badge: "piutang" },
  { href: "/laporan", label: "Laporan", icon: "chart", group: "Keuangan", show: (p, perm) => can.desk(p) && perm("finance") },
  { href: "/pembayaran", label: "Pembayaran", icon: "qr", group: "Pengaturan", show: can.owner },
  { href: "/pengguna", label: "Pengguna dan akses", icon: "shield", group: "Pengaturan", show: can.owner, children: SUB_NAV["/pengguna"] },
  { href: "/pengaturan", label: "Pengaturan bengkel", icon: "cog", group: "Pengaturan", show: can.owner, children: SUB_NAV["/pengaturan"] },
];

const ROLE_LABEL = { pemilik: "Pemilik", kasir: "Kasir", mekanik: "Mekanik", pending: "Menunggu" } as const;

function isActive(path: string, href: string) {
  if (href === "/servis") return path === "/servis" || (/^\/servis\/[^/]+$/.test(path) && path !== "/servis/baru");
  return path === href || path.startsWith(href + "/");
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, session, profile } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const stage = useStage();
  const perm = usePerm();
  const { shop } = useShop();
  const [pwOpen, setPwOpen] = useState(false);
  const [counts, setCounts] = useState<Record<Badge, number>>({ aktif: 0, tipis: 0, piutang: 0, ingat: 0, kerja: 0 });
  const [searchOpen, setSearchOpen] = useState(false);
  const opened = useRef(false);
  const logoutRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sub = listRef.current?.querySelector<HTMLElement>("[data-sub]");
    const target = sub?.offsetParent ? (sub.lastElementChild as HTMLElement | null) : listRef.current?.querySelector<HTMLElement>("a[aria-current='page']");
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path, profile]);

  useEffect(() => {
    stage.show(false);
  }, [stage]);

  useEffect(() => {
    if (ready && !session) router.replace("/login");
  }, [ready, session, router]);

  useEffect(() => {
    if (ready && session && profile && !opened.current) {
      opened.current = true;
      if (stage.curtainClosed()) setTimeout(() => void stage.openCurtain(), 220);
    }
  }, [ready, session, profile, stage]);

  const loadCounts = useCallback(async () => {
    if (!profile || profile.role === "pending") return;
    const desk = can.desk(profile);
    const [a, p, pi, due] = await Promise.all([
      sb().from("work_orders").select("id", { count: "exact", head: true }).in("status", ["cek", "menunggu_setuju", "dikerjakan", "selesai"]),
      sb().from("parts").select("stock,min_stock").eq("active", true),
      desk ? sb().from("work_orders").select("id", { count: "exact", head: true }).eq("status", "piutang") : Promise.resolve({ count: 0 }),
      desk ? loadDue().catch(() => null) : Promise.resolve(null),
    ]);
    setCounts({
      aktif: a.count ?? 0,
      kerja: a.count ?? 0,
      tipis: ((p.data as { stock: number; min_stock: number }[]) ?? []).filter((x) => x.stock < x.min_stock).length,
      piutang: pi.count ?? 0,
      ingat: due ? due.rows.filter((r) => !r.sent_at).length : 0,
    });
  }, [profile]);

  useEffect(() => {
    if (profile?.role === "mekanik" && path === "/beranda") router.replace("/kerja");
  }, [profile, path, router]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, path]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !/input|textarea|select/i.test(el.tagName) && !el.isContentEditable) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function logout() {
    const r = logoutRef.current?.getBoundingClientRect();
    await stage.closeCurtain({ color: "night", x: r ? r.left + r.width / 2 : undefined, y: r ? r.top + r.height / 2 : undefined, label: "Sampai jumpa" });
    stage.show(true);
    stage.layout("right");
    stage.morph("scatter", { dur: 0.01 });
    await sb().auth.signOut();
    router.replace("/login");
  }

  if (!ready || !session) {
    return (
      <div className="min-h-dvh bg-ground">
        <GearLoader label="Membuka GEARO" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-dvh bg-ground">
        <GearLoader label="Memuat akun" />
      </div>
    );
  }

  if (profile.role === "pending") {
    return (
      <div className="grid min-h-dvh place-items-center bg-ground p-6">
        <div className="max-w-md rounded-[22px] border border-line bg-card p-6 text-center">
          <ShopLogo size={48} className="mx-auto" rounded="rounded-2xl" />
          <h1 className="mt-4 font-cond text-3xl font-bold">Akun menunggu persetujuan</h1>
          <p className="mt-2 text-muted">
            Halo {profile.full_name}. Minta pemilik bengkel memberi peran untuk akunmu di menu Pengguna. Setelah itu, masuk lagi.
          </p>
          <Button ref={logoutRef} className="mt-5" onClick={logout}>
            <Icon name="logout" />
            Keluar
          </Button>
        </div>
      </div>
    );
  }

  const items = NAV.filter((n) => n.show(profile, perm));

  return (
    <div className="flex min-h-dvh flex-col bg-ground lg:flex-row lg:items-start">
      <motion.nav
        aria-label="Menu utama"
        className="no-print dark-zone sticky top-0 z-30 flex shrink-0 flex-col gap-2 bg-side p-2.5 text-sideink lg:top-3 lg:m-3 lg:mr-0 lg:max-h-[calc(100dvh-24px)] lg:w-[248px] lg:gap-3 lg:overflow-hidden lg:rounded-[22px] lg:p-3.5 lg:shadow-[0_18px_40px_-18px_rgba(22,24,27,.55)]"
        initial={{ opacity: 0, x: -18 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1], delay: 0.1 }}
      >
        <div className="flex items-center justify-between gap-2">
          <Link href="/beranda" className="flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1 text-white">
            <ShopLogo size={38} />
            <span className="min-w-0">
              <span className="block truncate font-cond text-[21px] font-bold leading-none tracking-wide">{shop.shop_name}</span>
              <span className="block truncate text-xs text-[#a3a7ad]">{shop.tagline || "Sistem bengkel"}</span>
            </span>
          </Link>
          <span className="flex items-center lg:hidden">
            <InstallButton variant="bar" />
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="grid size-11 place-items-center rounded-xl text-sideink hover:bg-side2"
              aria-label="Cari"
            >
              <Icon name="search" />
            </button>
          </span>
        </div>
        <div ref={listRef} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:mx-0 lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-y-auto lg:overflow-x-hidden lg:p-0">
          {items.map((n, i) => {
            const active = isActive(path, n.href);
            const count = n.badge ? counts[n.badge] : 0;
            const head = n.group && n.group !== items[i - 1]?.group;
            return (
              <div key={n.href} className="contents">
                {head && <p className="mx-3 mb-0.5 mt-2 hidden text-xs font-semibold text-[#959aa1] lg:block">{n.group}</p>}
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 font-medium transition-[background-color,color,transform] duration-200 lg:min-h-[37px] lg:text-[15px]",
                    active ? "bg-gear font-bold text-ink shadow-[0_6px_16px_-8px_rgba(245,196,0,.7)]" : "hover:translate-x-0.5 hover:bg-side2 hover:text-white",
                  )}
                >
                  <Icon name={n.icon} />
                  {n.label}
                  {count > 0 && (
                    <span
                      className={cn(
                        "ml-auto inline-grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-xs font-bold",
                        active ? "bg-ink text-gear" : n.badge === "tipis" || n.badge === "ingat" || n.badge === "piutang" ? "bg-gear text-ink" : "bg-[#2c3035] text-[#f3f2ee]",
                      )}
                    >
                      {count}
                    </span>
                  )}
                </Link>
                {n.children && active && (
                  <div data-sub className="hidden flex-col gap-0.5 border-l border-[#3a3e44] pl-2 lg:ml-[21px] lg:mt-0.5 lg:mb-1 lg:flex">
                    {n.children.map((c) => {
                      const on = path === c.href;
                      return (
                        <Link
                          key={c.href}
                          href={c.href}
                          aria-current={on ? "page" : undefined}
                          className={cn(
                            "flex min-h-[34px] items-center rounded-lg px-2.5 text-[14px] transition-colors",
                            on ? "bg-side2 font-bold text-gear" : "text-[#b9bcc1] hover:bg-side2 hover:text-white",
                          )}
                        >
                          {c.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          <InstallButton variant="side" />
        </div>
        <div className="mt-auto hidden shrink-0 items-center gap-1.5 rounded-xl bg-side2 p-2 lg:flex">
          <span className="grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-ink font-cond text-sm font-bold text-gear">
            {(profile.full_name || "?").slice(0, 2).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-white">{profile.full_name}</span>
            <span className="block text-xs text-[#a3a7ad]">{ROLE_LABEL[profile.role]}</span>
          </span>
          <button type="button" onClick={() => setPwOpen(true)} className="grid size-9 shrink-0 place-items-center rounded-lg text-sideink hover:bg-ink hover:text-gear" aria-label="Ganti password" title="Ganti password">
            <Icon name="key" />
          </button>
          <button ref={logoutRef} type="button" onClick={logout} className="grid size-9 shrink-0 place-items-center rounded-lg text-sideink hover:bg-ink hover:text-gear" aria-label="Keluar" title="Keluar">
            <Icon name="logout" />
          </button>
        </div>
      </motion.nav>

      <div className="flex min-w-0 flex-1 flex-col gap-5 px-4 pb-12 pt-4 sm:px-6 lg:px-8">
        <div className="no-print flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden min-h-[46px] max-w-[520px] flex-1 items-center gap-2.5 rounded-[14px] border border-line bg-card px-3.5 text-left text-muted transition-[border-color] hover:border-[#b9bab4] lg:flex"
          >
            <Icon name="search" />
            <span className="flex-1">Cari plat, nama pelanggan, atau nomor nota</span>
            <kbd className="rounded-md border border-line bg-soft px-2 py-0.5 text-xs font-semibold">/</kbd>
          </button>
          <span className="ml-auto hidden text-sm text-muted md:block">{dayLong()}</span>
          {can.desk(profile) && (
            <Link href="/servis/baru" className={btn({ variant: "primary" })}>
              <Icon name="plus" strokeWidth={2.4} />
              Nota servis baru
            </Link>
          )}
          <button type="button" onClick={() => setPwOpen(true)} className={cn(btn({ variant: "outline" }), "lg:hidden")} aria-label="Ganti password">
            <Icon name="key" />
          </button>
          <button type="button" onClick={logout} className={cn(btn({ variant: "outline" }), "lg:hidden")} aria-label="Keluar">
            <Icon name="logout" />
          </button>
        </div>
        <PinProvider>{children}</PinProvider>
      </div>
      <QuickSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <PasswordDialog open={pwOpen || !!profile.must_change_password} onOpenChange={setPwOpen} forced={!!profile.must_change_password} />
    </div>
  );
}
