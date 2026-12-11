"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";

export const SUB_NAV: Record<string, { href: string; label: string }[]> = {
  "/pengguna": [
    { href: "/pengguna", label: "Akun login" },
    { href: "/pengguna/pegawai", label: "Pegawai" },
    { href: "/pengguna/akses", label: "Hak akses dan PIN" },
    { href: "/pengguna/aktivitas", label: "Catatan aktivitas" },
  ],
  "/pengaturan": [
    { href: "/pengaturan", label: "Profil dan logo" },
    { href: "/pengaturan/struk", label: "Struk dan PPN" },
    { href: "/pengaturan/kasir", label: "Kasir dan pengingat" },
    { href: "/pengaturan/data", label: "Data contoh" },
  ],
};

/** Section tabs for phones and tablets. On wide screens the same links sit under the sidebar item. */
export function SubNav({ section }: { section: keyof typeof SUB_NAV }) {
  const path = usePathname();
  return (
    <nav aria-label="Sub menu" className="no-print -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:hidden">
      {SUB_NAV[section].map((c) => (
        <Link
          key={c.href}
          href={c.href}
          aria-current={path === c.href ? "page" : undefined}
          className={cn(
            "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold",
            path === c.href ? "border-ink bg-ink text-white" : "border-line bg-card text-ink",
          )}
        >
          {c.label}
        </Link>
      ))}
    </nav>
  );
}
