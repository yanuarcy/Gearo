"use client";

import { useEffect, useRef, useState } from "react";
import { rp, rpShort } from "@/lib/format";

export interface DayBar {
  key: string;
  label: string;
  long: string;
  jasa: number;
  part: number;
}

const C_JASA = "#2e64a8";
const C_PART = "#e0a100";

function niceMax(v: number) {
  if (v <= 0) return 100000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** Stacked daily bars: service fees at the base, parts on top. Hover or tap a bar to read that day. */
export function DayBars({ days }: { days: DayBar[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [sel, setSel] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 230;
  const padL = 46;
  const padB = 26;
  const padT = 10;
  const plotW = w - padL - 6;
  const plotH = H - padB - padT;
  const max = niceMax(Math.max(...days.map((d) => d.jasa + d.part), 0));
  const step = plotW / Math.max(1, days.length);
  const barW = Math.max(4, Math.min(28, step * 0.62));
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const every = Math.ceil(days.length / Math.max(1, Math.floor(plotW / 34)));
  const cur = sel !== null ? days[sel] : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-2">
          <i className="size-[11px] rounded-[3px]" style={{ background: C_JASA }} />
          Jasa
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="size-[11px] rounded-[3px]" style={{ background: C_PART }} />
          Suku cadang
        </span>
        <span className="ml-auto min-h-5 text-[#4a4e54]" aria-live="polite">
          {cur ? (
            <>
              <strong className="text-ink">{cur.long}</strong>: jasa {rp(cur.jasa)}, suku cadang {rp(cur.part)}, total <strong className="text-ink">{rp(cur.jasa + cur.part)}</strong>
            </>
          ) : (
            "Arahkan atau ketuk batang untuk melihat angka hari itu."
          )}
        </span>
      </div>
      <div ref={wrap} className="w-full" onMouseLeave={() => setSel(null)}>
        <svg width={w} height={H} role="img" aria-label="Pendapatan per hari, jasa dan suku cadang">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={w - 4} y1={y(t)} y2={y(t)} stroke="#e4e5e0" strokeWidth={1} />
              <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#5b5f66">
                {t === 0 ? "0" : rpShort(t)}
              </text>
            </g>
          ))}
          {days.map((d, i) => {
            const cx = padL + step * i + step / 2;
            const x = cx - barW / 2;
            const hj = (d.jasa / max) * plotH;
            const hp = (d.part / max) * plotH;
            const gap = hj > 0 && hp > 0 ? 2 : 0;
            const base = padT + plotH;
            const r = Math.min(4, barW / 2);
            const active = sel === i;
            return (
              <g key={d.key} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)} style={{ cursor: "pointer" }}>
                <rect x={padL + step * i} y={padT} width={step} height={plotH} fill={active ? "rgba(22,24,27,.05)" : "transparent"} />
                {hj > 0 && <Bar x={x} y={base - hj} w={barW} h={hj} r={hp > 0 ? 0 : r} fill={C_JASA} />}
                {hp > 0 && <Bar x={x} y={base - hj - gap - hp} w={barW} h={hp} r={r} fill={C_PART} />}
                {(i % every === 0 || days.length <= 8) && (
                  <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill={active ? "#16181b" : "#5b5f66"} fontWeight={active ? 700 : 400}>
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={padL} x2={w - 4} y1={padT + plotH} y2={padT + plotH} stroke="#c9cac4" strokeWidth={1} />
        </svg>
      </div>
    </div>
  );
}

/** A bar whose top corners are rounded and whose base sits flat on the axis. */
function Bar({ x, y, w, h, r, fill }: { x: number; y: number; w: number; h: number; r: number; fill: string }) {
  const rr = Math.min(r, h);
  if (rr <= 0) return <rect x={x} y={y} width={w} height={h} fill={fill} />;
  const d = `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
  return <path d={d} fill={fill} />;
}
