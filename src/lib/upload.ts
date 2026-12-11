import { sb } from "./supabase";

const BUCKET = "gearo-public";

/** Shrinks a photo to at most `max` pixels on the long side and returns a WebP (or PNG for transparent logos). */
export async function shrinkImage(file: File, max = 900, keepAlpha = false): Promise<Blob> {
  if (file.type === "image/svg+xml") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Gambar tidak bisa dibaca. Pakai JPG, PNG, atau WebP."));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);
    const type = keepAlpha ? "image/png" : "image/webp";
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, type, 0.85));
    return blob ?? file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Uploads into the public bucket under `folder/` and returns the public URL. */
export async function uploadPublic(folder: "parts" | "logo" | "qris", file: File, opts: { max?: number; keepAlpha?: boolean } = {}) {
  if (!file.type.startsWith("image/")) throw new Error("Pilih file gambar (JPG, PNG, WebP, atau SVG).");
  if (file.size > 8 * 1024 * 1024) throw new Error("Gambar terlalu besar, maksimal 8 MB.");
  const blob = await shrinkImage(file, opts.max ?? 900, opts.keepAlpha);
  const ext = blob.type === "image/svg+xml" ? "svg" : blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb().storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false, cacheControl: "31536000" });
  if (error) throw error;
  return sb().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

function loadImage(src: string, cors: boolean) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    if (cors) i.crossOrigin = "anonymous";
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Logo tidak bisa dibaca untuk ikon aplikasi."));
    i.src = src;
  });
}

/**
 * Installed-app icons from the shop logo: a white square with the logo in the middle 64%,
 * which stays inside the safe zone when Android crops the icon into a circle.
 */
export async function makeAppIcons(source: File | string): Promise<{ app_icon_192: string; app_icon_512: string }> {
  const objUrl = typeof source === "string" ? null : URL.createObjectURL(source);
  try {
    const img = await loadImage(objUrl ?? (source as string), !objUrl);
    const out: Record<number, string> = {};
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    for (const size of [192, 512]) {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("Browser ini tidak bisa membuat ikon aplikasi.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      const box = size * 0.64;
      const iw = img.naturalWidth || 512;
      const ih = img.naturalHeight || 512;
      const k = Math.min(box / iw, box / ih);
      const w = iw * k;
      const h = ih * k;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
      if (!blob) throw new Error("Ikon aplikasi gagal dibuat.");
      const path = `logo/app-icon-${size}-${stamp}.png`;
      const { error } = await sb().storage.from(BUCKET).upload(path, blob, { contentType: "image/png", upsert: false, cacheControl: "31536000" });
      if (error) throw error;
      out[size] = sb().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }
    return { app_icon_192: out[192], app_icon_512: out[512] };
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}
