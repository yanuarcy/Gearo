import { gearPath } from "@/lib/gear";

export type ShapeName = "scatter" | "gear" | "wrench" | "wheel" | "word" | "ring" | "piston";

const S = 360;

function pick(count: number, n: number) {
  const out = new Uint32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * count);
  return out;
}

/** Draws a white shape on a square canvas and samples filled pixels into a 3D point cloud with some depth. */
function sample(draw: (ctx: CanvasRenderingContext2D) => void, n: number, thickness = 0.16, stride = 2): Float32Array {
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  draw(ctx);
  const data = ctx.getImageData(0, 0, S, S).data;
  const px: number[] = [];
  for (let y = 0; y < S; y += stride) {
    for (let x = 0; x < S; x += stride) {
      if (data[(y * S + x) * 4 + 3] > 140) px.push(x, y);
    }
  }
  const count = px.length / 2;
  const out = new Float32Array(n * 3);
  if (!count) return out;
  const idx = pick(count, n);
  for (let i = 0; i < n; i++) {
    const j = idx[i];
    const x = px[j * 2] + (Math.random() - 0.5) * stride;
    const y = px[j * 2 + 1] + (Math.random() - 0.5) * stride;
    out[i * 3] = (x - S / 2) / (S / 2);
    out[i * 3 + 1] = -(y - S / 2) / (S / 2);
    const face = Math.random();
    out[i * 3 + 2] = face < 0.72 ? (face < 0.36 ? -1 : 1) * (thickness / 2) : (Math.random() - 0.5) * thickness;
  }
  return out;
}

function drawGear(ctx: CanvasRenderingContext2D) {
  const g = gearPath({ teeth: 14, module: 22, hub: 34, holes: 6, holeR: 22, holeAt: 98 });
  const k = (S * 0.92) / g.size;
  ctx.save();
  ctx.translate((S - g.size * k) / 2, (S - g.size * k) / 2);
  ctx.scale(k, k);
  ctx.fill(new Path2D(g.d), "evenodd");
  ctx.restore();
}

function drawWrench(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.rotate(-Math.PI / 4);
  ctx.beginPath();
  ctx.roundRect(-S * 0.055, -S * 0.3, S * 0.11, S * 0.6, S * 0.04);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -S * 0.36, S * 0.155, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, S * 0.37, S * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.roundRect(-S * 0.055, -S * 0.56, S * 0.11, S * 0.23, S * 0.015);
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * S * 0.068;
    const y = S * 0.37 + Math.sin(a) * S * 0.068;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWheel(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.lineWidth = S * 0.075;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = S * 0.022;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.33, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = S * 0.03;
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    for (const off of [-0.16, 0.16]) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * S * 0.07, Math.sin(a) * S * 0.07);
      ctx.lineTo(Math.cos(a + off) * S * 0.33, Math.sin(a + off) * S * 0.33);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.085, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPiston(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.beginPath();
  ctx.roundRect(-S * 0.2, -S * 0.42, S * 0.4, S * 0.36, S * 0.04);
  ctx.fill();
  ctx.lineWidth = S * 0.075;
  ctx.beginPath();
  ctx.moveTo(0, -S * 0.12);
  ctx.lineTo(S * 0.05, S * 0.24);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(S * 0.05, S * 0.32, S * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  for (const y of [-0.33, -0.26, -0.19]) ctx.fillRect(-S * 0.21, S * y, S * 0.42, S * 0.02);
  ctx.beginPath();
  ctx.arc(S * 0.05, S * 0.32, S * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWord(ctx: CanvasRenderingContext2D) {
  const word = "GEARO";
  let size = 160;
  ctx.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const w = ctx.measureText(word).width;
  size = Math.floor((size * S * 0.96) / w);
  ctx.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(word, S / 2, S / 2 + size * 0.04);
}

function ring(n: number) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.62 + (Math.random() - 0.5) * 0.1;
    out[i * 3] = Math.cos(a) * r;
    out[i * 3 + 1] = Math.sin(a) * r;
    out[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
  }
  return out;
}

function scatter(n: number) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = 1.6 + Math.random() * 1.6;
    const s = Math.sqrt(1 - u * u);
    out[i * 3] = Math.cos(a) * s * r * 1.6;
    out[i * 3 + 1] = Math.sin(a) * s * r;
    out[i * 3 + 2] = u * r - 0.5;
  }
  return out;
}

export async function buildShapes(n: number): Promise<Record<ShapeName, Float32Array>> {
  try {
    await document.fonts.load('700 120px "Barlow Condensed"');
  } catch {
    /* fall back to the system font */
  }
  return {
    scatter: scatter(n),
    gear: sample(drawGear, n, 0.2),
    wrench: sample(drawWrench, n, 0.14),
    wheel: sample(drawWheel, n, 0.16),
    piston: sample(drawPiston, n, 0.16),
    word: sample(drawWord, n, 0.1, 1),
    ring: ring(n),
  };
}
