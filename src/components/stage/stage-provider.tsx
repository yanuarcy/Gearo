"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Layout } from "./field";
import type { ShapeName } from "./shapes";
import { GearMark } from "@/components/brand/gear";

interface CurtainOpts {
  color: "gear" | "night";
  x?: number;
  y?: number;
  label?: string;
}

interface StageApi {
  morph: (shape: ShapeName, opts?: { dur?: number; spin?: number }) => void;
  cycle: (list: ShapeName[], everyMs: number) => void;
  layout: (l: Layout) => void;
  show: (v: boolean) => void;
  closeCurtain: (o: CurtainOpts) => Promise<void>;
  openCurtain: () => Promise<void>;
  curtainClosed: () => boolean;
}

const StageCtx = createContext<StageApi | null>(null);

export function useStage() {
  const c = useContext(StageCtx);
  if (!c) throw new Error("useStage outside StageProvider");
  return c;
}

type FieldLike = {
  morph: StageApi["morph"];
  cycle: StageApi["cycle"];
  layout: StageApi["layout"];
  show: StageApi["show"];
  destroy: () => void;
};

type Phase = "idle" | "closing" | "closed" | "opening";

export function StageProvider({ children }: { children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<FieldLike | null>(null);
  const queue = useRef<Array<(f: FieldLike) => void>>([]);
  const [curtain, setCurtain] = useState<{ phase: Phase; color: "gear" | "night"; x: number; y: number; label: string }>({
    phase: "idle",
    color: "gear",
    x: 0,
    y: 0,
    label: "",
  });
  const resolver = useRef<(() => void) | null>(null);
  const phaseRef = useRef<Phase>("idle");

  useEffect(() => {
    let alive = true;
    let f: FieldLike | null = null;
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const { MorphField } = await import("./field");
        if (!alive) return;
        const field = new MorphField(canvas);
        f = field;
        fieldRef.current = field;
        queue.current.splice(0).forEach((fn) => fn(field));
        await field.init();
      } catch {
        // WebGL not available: the pages still work on a plain dark background.
      }
    })();
    return () => {
      alive = false;
      f?.destroy();
      fieldRef.current = null;
    };
  }, []);

  const withField = useCallback((fn: (f: FieldLike) => void) => {
    if (fieldRef.current) fn(fieldRef.current);
    else queue.current.push(fn);
  }, []);

  const setPhase = (p: Phase) => {
    phaseRef.current = p;
  };

  const closeCurtain = useCallback((o: CurtainOpts) => {
    return new Promise<void>((resolve) => {
      resolver.current = resolve;
      setPhase("closing");
      setCurtain({
        phase: "closing",
        color: o.color,
        x: o.x ?? window.innerWidth / 2,
        y: o.y ?? window.innerHeight / 2,
        label: o.label ?? "",
      });
    });
  }, []);

  const openCurtain = useCallback(() => {
    return new Promise<void>((resolve) => {
      if (phaseRef.current === "idle") return resolve();
      resolver.current = resolve;
      setPhase("opening");
      setCurtain((c) => ({ ...c, phase: "opening" }));
    });
  }, []);

  const api = useMemo<StageApi>(
    () => ({
      morph: (s, o) => withField((f) => f.morph(s, o)),
      cycle: (l, ms) => withField((f) => f.cycle(l, ms)),
      layout: (l) => withField((f) => f.layout(l)),
      show: (v) => withField((f) => f.show(v)),
      closeCurtain,
      openCurtain,
      curtainClosed: () => phaseRef.current === "closed" || phaseRef.current === "closing",
    }),
    [withField, closeCurtain, openCurtain],
  );

  const radius = typeof window === "undefined" ? 2000 : Math.hypot(window.innerWidth, window.innerHeight) * 1.1;
  const bg = curtain.color === "gear" ? "#F5C400" : "#111315";
  const fg = curtain.color === "gear" ? "#16181B" : "#F5C400";

  return (
    <StageCtx.Provider value={api}>
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-0 h-full w-full" aria-hidden="true" />
      <div className="relative z-10">{children}</div>
      <AnimatePresence>
        {curtain.phase !== "idle" && (
          <motion.div
            key="curtain"
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3"
            style={{ background: bg, color: fg }}
            initial={{ clipPath: `circle(0px at ${curtain.x}px ${curtain.y}px)`, opacity: 1 }}
            animate={
              curtain.phase === "opening"
                ? { clipPath: `circle(${radius}px at ${curtain.x}px ${curtain.y}px)`, opacity: 0 }
                : { clipPath: `circle(${radius}px at ${curtain.x}px ${curtain.y}px)`, opacity: 1 }
            }
            transition={curtain.phase === "opening" ? { duration: 0.45, ease: [0.4, 0, 0.2, 1] } : { duration: 0.75, ease: [0.7, 0, 0.2, 1] }}
            onAnimationComplete={() => {
              if (phaseRef.current === "closing") {
                setPhase("closed");
                setCurtain((c) => ({ ...c, phase: "closed" }));
                resolver.current?.();
              } else if (phaseRef.current === "opening") {
                setPhase("idle");
                setCurtain((c) => ({ ...c, phase: "idle" }));
                resolver.current?.();
              }
            }}
            aria-live="polite"
          >
            <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.35, duration: 0.4 }}>
              <GearMark size={56} />
            </motion.div>
            {curtain.label && (
              <motion.p
                className="font-cond text-xl font-bold tracking-wide"
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.45, duration: 0.4 }}
              >
                {curtain.label}
              </motion.p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </StageCtx.Provider>
  );
}
