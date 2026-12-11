"use client";

import { useEffect, type ReactNode } from "react";
import { motion } from "motion/react";
import { useStage } from "@/components/stage/stage-provider";
import { ShopLogo, useShop } from "@/lib/shop";

/** Dark sign-in layout: the form sits on the left, the particle shapes keep morphing on the right. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  const stage = useStage();
  const { shop } = useShop();

  useEffect(() => {
    stage.show(true);
    stage.layout("right");
    stage.cycle(["gear", "wrench", "wheel", "piston"], 5600);
    if (stage.curtainClosed()) {
      const t = setTimeout(() => void stage.openCurtain(), 180);
      return () => clearTimeout(t);
    }
  }, [stage]);

  return (
    <main className="dark-zone flex min-h-dvh items-center px-5 py-10 text-white sm:px-10 lg:px-16">
      <motion.div
        className="w-full max-w-[440px]"
        initial={{ opacity: 0, x: -24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1], delay: 0.15 }}
      >
        <div className="mb-8 flex items-center gap-3">
          <ShopLogo size={44} rounded="rounded-[13px]" />
          <div className="min-w-0">
            <p className="truncate font-cond text-2xl font-bold leading-none tracking-wide">{shop.shop_name}</p>
            <p className="truncate text-xs text-[#a3a7ad]">{shop.tagline || "Sistem bengkel"}</p>
          </div>
        </div>
        <h1 className="font-cond text-[44px] font-bold leading-[0.95] sm:text-[52px]">{title}</h1>
        <p className="mt-3 text-[15px] text-[#b5b9bf]">{subtitle}</p>
        <div className="mt-7 rounded-[22px] border border-[#2c3035] bg-[#16181b]/85 p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,.7)] backdrop-blur-md sm:p-6">{children}</div>
        {footer && <div className="mt-5 text-sm text-[#b5b9bf]">{footer}</div>}
      </motion.div>
    </main>
  );
}

export const darkField =
  "w-full min-h-12 rounded-xl border border-[#3a3e44] bg-[#0f1113] px-3.5 text-[15px] text-white placeholder:text-[#7c8187] transition-[border-color,box-shadow] focus:border-gear focus:outline-none focus:ring-[3px] focus:ring-gear/30";
