"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { GearMark } from "@/components/brand/gear";
import { cn } from "@/components/ui";
import { sb } from "./supabase";

export interface Shop {
  shop_name: string;
  logo_url: string | null;
  tagline: string;
  app_icon_192: string | null;
}

const EMPTY: Shop = { shop_name: "GEARO", logo_url: null, tagline: "", app_icon_192: null };
const Ctx = createContext<{ shop: Shop; reloadShop: () => Promise<void> }>({ shop: EMPTY, reloadShop: async () => {} });

export const useShop = () => useContext(Ctx);

/** The shop's name and logo, readable before sign-in so the login page and favicon can use them. */
export function ShopProvider({ children }: { children: ReactNode }) {
  const [shop, setShop] = useState<Shop>(EMPTY);

  const reloadShop = useCallback(async () => {
    const { data } = await sb().rpc("public_shop");
    const row = (Array.isArray(data) ? data[0] : data) as Partial<Shop> | null;
    if (row) setShop({ shop_name: row.shop_name || "GEARO", logo_url: row.logo_url ?? null, tagline: row.tagline ?? "", app_icon_192: row.app_icon_192 ?? null });
  }, []);

  useEffect(() => {
    void reloadShop();
  }, [reloadShop]);

  // iPhone takes the home screen icon from this link at the moment it is added.
  useEffect(() => {
    if (!shop.app_icon_192) return;
    const l = document.querySelector<HTMLLinkElement>("link[rel='apple-touch-icon']");
    if (!l) return;
    const prev = l.href;
    l.href = shop.app_icon_192;
    return () => {
      l.href = prev;
    };
  }, [shop.app_icon_192]);

  useEffect(() => {
    document.title = shop.shop_name || "GEARO";
    if (!shop.logo_url) return;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>("link[rel~='icon']"));
    const prev = links.map((l) => ({ l, href: l.href, type: l.type }));
    if (links.length === 0) {
      const l = document.createElement("link");
      l.rel = "icon";
      document.head.appendChild(l);
      links.push(l);
    }
    for (const l of links) {
      l.href = shop.logo_url;
      l.removeAttribute("type");
      l.removeAttribute("sizes");
    }
    return () => {
      for (const p of prev) {
        p.l.href = p.href;
        if (p.type) p.l.type = p.type;
      }
    };
  }, [shop]);

  return <Ctx.Provider value={{ shop, reloadShop }}>{children}</Ctx.Provider>;
}

/** The shop's uploaded logo, or the gear mark when none is set. */
export function ShopLogo({ size = 38, className, url, rounded = "rounded-[11px]" }: { size?: number; className?: string; url?: string | null; rounded?: string }) {
  const { shop } = useShop();
  const src = url === undefined ? shop.logo_url : url;
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" width={size} height={size} className={cn("shrink-0 bg-white object-contain p-0.5", rounded, className)} style={{ width: size, height: size }} />
    );
  }
  return (
    <span className={cn("grid shrink-0 place-items-center bg-gear text-ink", rounded, className)} style={{ width: size, height: size }}>
      <GearMark size={Math.round(size * 0.58)} />
    </span>
  );
}
