"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useStage } from "@/components/stage/stage-provider";
import { useAuth } from "@/lib/auth";
import { GearMark } from "@/components/brand/gear";

const STEPS = ["Menyalakan mesin", "Memuat stok dan nota", "Siap dipakai"];
const MIN_MS = 3900;

export default function Splash() {
  const stage = useStage();
  const router = useRouter();
  const { ready, session, profile } = useAuth();
  const [step, setStep] = useState(0);
  const [timeUp, setTimeUp] = useState(false);
  const left = useRef(false);

  useEffect(() => {
    stage.show(true);
    stage.layout("center");
    stage.cycle([], 0);
    stage.morph("gear", { dur: 1.9, spin: 0.55 });
    const t1 = setTimeout(() => {
      setStep(1);
      stage.morph("word", { dur: 1.7 });
    }, 2000);
    const t2 = setTimeout(() => setStep(2), 3300);
    const t3 = setTimeout(() => setTimeUp(true), MIN_MS);
    return () => [t1, t2, t3].forEach(clearTimeout);
  }, [stage]);

  useEffect(() => {
    if (!timeUp || !ready || left.current) return;
    left.current = true;
    if (session && profile) {
      void stage.closeCurtain({ color: "gear", label: "Membuka kasir" }).then(() => router.replace("/beranda"));
    } else {
      router.replace("/login");
    }
  }, [timeUp, ready, session, profile, stage, router]);

  return (
    <main className="dark-zone relative flex min-h-dvh flex-col justify-between p-6 text-white sm:p-10">
      <motion.div className="flex items-center gap-3" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.6 }}>
        <span className="grid size-10 place-items-center rounded-xl bg-gear text-ink">
          <GearMark size={22} />
        </span>
        <span className="text-sm text-[#b5b9bf]">Sistem bengkel</span>
      </motion.div>

      <h1 className="sr-only">GEARO</h1>

      <motion.div
        className="mx-auto flex w-full max-w-sm flex-col items-center gap-3"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.6 }}
      >
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2a2d31]" role="progressbar" aria-label="Memuat GEARO">
          <motion.div
            className="h-full origin-left rounded-full bg-gear"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: MIN_MS / 1000 - 0.4, ease: [0.5, 0.05, 0.3, 1], delay: 0.3 }}
          />
        </div>
        <p className="h-5 text-sm text-[#b5b9bf]" aria-live="polite">
          {STEPS[step]}
        </p>
        <button type="button" onClick={() => setTimeUp(true)} className="text-xs text-[#8e939a] underline-offset-4 hover:text-white hover:underline">
          Lewati
        </button>
      </motion.div>
    </main>
  );
}
