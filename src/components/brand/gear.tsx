"use client";

import { useMemo } from "react";
import { gearPath, meshPhase } from "@/lib/gear";

/** Flat gear mark used as the logo placeholder until the real GEARO logo arrives. */
export function GearMark({ size = 24, spin = true, className = "" }: { size?: number; spin?: boolean; className?: string }) {
  const g = useMemo(() => gearPath({ teeth: 8, module: 4, hub: 4 }), []);
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${g.size} ${g.size}`}
      className={className}
      style={spin ? { animation: "gearo-spin 9s linear infinite" } : undefined}
      aria-hidden="true"
    >
      <path d={g.d} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

const STEEL = ["#2c2f33", "#3a3e42", "#4a4e53", "#5a5f64", "#6a6f75", "#7a7f85"];
const YELLOW = ["#5a4700", "#6d5600", "#806500", "#937400", "#a68300", "#b99200"];

/** Two meshing gears built from stacked SVG layers in CSS 3D. Used while data loads and behind the curtain. */
export function Gear3D({ scale = 1, sway = true }: { scale?: number; sway?: boolean }) {
  const gears = useMemo(() => {
    const a = gearPath({ teeth: 18, module: 6, hub: 10, holes: 5, holeR: 8, holeAt: 30 });
    const b = gearPath({ teeth: 12, module: 6, hub: 7, holes: 4, holeR: 5, holeAt: 18 });
    const phi = -30;
    const dist = a.pitchR + b.pitchR;
    const cx = 78;
    const cy = 92;
    return [
      { ...a, cx, cy, dur: 6, dir: "gearo-spin", phase: 0, top: "url(#g3-yellow)", sides: YELLOW },
      {
        ...b,
        cx: cx + dist * Math.cos((phi * Math.PI) / 180),
        cy: cy + dist * Math.sin((phi * Math.PI) / 180),
        dur: 4,
        dir: "gearo-spinr",
        phase: meshPhase(18, 12, phi),
        top: "url(#g3-steel)",
        sides: STEEL,
      },
    ];
  }, []);

  return (
    <div style={{ width: 210 * scale, height: 170 * scale, perspective: 1000 }} aria-hidden="true">
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          <radialGradient id="g3-steel" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f4f3ef" />
            <stop offset="55%" stopColor="#d4d5d1" />
            <stop offset="100%" stopColor="#9a9fa4" />
          </radialGradient>
          <radialGradient id="g3-yellow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffe27a" />
            <stop offset="55%" stopColor="#f5c400" />
            <stop offset="100%" stopColor="#cc9c00" />
          </radialGradient>
        </defs>
      </svg>
      <div style={{ width: 210, height: 170, transform: `scale(${scale})`, transformOrigin: "0 0", transformStyle: "preserve-3d" }}>
        <div
          style={{
            position: "relative",
            width: 210,
            height: 170,
            transformStyle: "preserve-3d",
            transform: "rotateX(55deg) rotateZ(-28deg)",
            animation: sway ? "gearo-sway 5s ease-in-out infinite alternate" : undefined,
          }}
        >
          {gears.flatMap((g, gi) =>
            Array.from({ length: 7 }, (_, i) => (
              <div
                key={`${gi}-${i}`}
                style={{
                  position: "absolute",
                  left: g.cx - g.size / 2,
                  top: g.cy - g.size / 2,
                  width: g.size,
                  height: g.size,
                  transform: `translateZ(${(i * 1.8).toFixed(1)}px)`,
                  transformStyle: "preserve-3d",
                }}
              >
                <svg
                  viewBox={`0 0 ${g.size} ${g.size}`}
                  width={g.size}
                  height={g.size}
                  style={{ display: "block", animation: `${g.dir} ${g.dur}s linear infinite`, rotate: `${g.phase}deg`, willChange: "transform" }}
                >
                  <path d={g.d} fill={i === 6 ? g.top : g.sides[i]} fillRule="evenodd" />
                </svg>
              </div>
            )),
          )}
        </div>
      </div>
    </div>
  );
}

/** Full-area loading state with the 3D gears. */
export function GearLoader({ label = "Memuat data" }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2" role="status" aria-live="polite">
      <Gear3D scale={0.8} />
      <p className="text-sm font-semibold text-muted">{label}</p>
    </div>
  );
}
