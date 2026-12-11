const f = (x: number) => String(Math.round(x * 10) / 10);

const circle = (cx: number, cy: number, r: number) =>
  `M${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}Z`;

export interface GearSpec {
  teeth: number;
  module: number;
  hub: number;
  holes?: number;
  holeR?: number;
  holeAt?: number;
}

/** SVG path of a spur gear with trapezoid teeth, a hub hole and optional lightening holes (fill-rule evenodd). */
export function gearPath({ teeth, module: m, hub, holes = 0, holeR = 0, holeAt = 0 }: GearSpec) {
  const R = (m * teeth) / 2;
  const Ra = R + m;
  const Rr = R - 1.25 * m;
  const p = (2 * Math.PI) / teeth;
  const c = Ra;
  const pts: string[] = [];
  for (let k = 0; k < teeth; k++) {
    const t = k * p;
    for (const [rad, a] of [
      [Rr, -0.29],
      [Ra, -0.14],
      [Ra, 0.14],
      [Rr, 0.29],
    ] as const) {
      const ang = t + a * p;
      pts.push(`${f(c + rad * Math.cos(ang))} ${f(c + rad * Math.sin(ang))}`);
    }
  }
  let d = "M" + pts.join(" L") + "Z" + circle(c, c, hub);
  for (let i = 0; i < holes; i++) {
    const a = (i * 2 * Math.PI) / holes + Math.PI / holes;
    d += circle(c + holeAt * Math.cos(a), c + holeAt * Math.sin(a), holeR);
  }
  return { d, size: 2 * Ra, pitchR: R };
}

/** Rotation offset (degrees) that makes gear B mesh with gear A (A has a tooth at angle 0) when B sits at angle phi (degrees) from A. */
export function meshPhase(teethA: number, teethB: number, phiDeg: number) {
  const pA = (2 * Math.PI) / teethA;
  const pB = (2 * Math.PI) / teethB;
  const phi = (phiDeg * Math.PI) / 180;
  const sA = phi / pA;
  let beta = (phi + Math.PI - pB * (0.5 - sA)) % pB;
  if (beta < 0) beta += pB;
  return (beta * 180) / Math.PI;
}
