import type { MetadataRoute } from "next";

// Rebuilt every 5 minutes so a new shop name or logo reaches the installed app.
export const revalidate = 300;

interface ShopRow {
  shop_name?: string;
  tagline?: string;
  app_icon_192?: string | null;
  app_icon_512?: string | null;
}

async function shop(): Promise<ShopRow | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/public_shop`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: "{}",
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ShopRow | ShopRow[];
    return (Array.isArray(data) ? data[0] : data) ?? null;
  } catch {
    return null;
  }
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const s = await shop();
  const name = s?.shop_name?.trim() || "GEARO";
  const short = name.length <= 12 ? name : name.slice(0, 12).trim();
  const icons: MetadataRoute.Manifest["icons"] =
    s?.app_icon_192 && s?.app_icon_512
      ? [
          { src: s.app_icon_192, sizes: "192x192", type: "image/png", purpose: "any" },
          { src: s.app_icon_512, sizes: "512x512", type: "image/png", purpose: "any" },
          { src: s.app_icon_512, sizes: "512x512", type: "image/png", purpose: "maskable" },
        ]
      : [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ];
  return {
    id: "/",
    name,
    short_name: short,
    description: s?.tagline?.trim() || "Kasir, stok, servis, dan laporan bengkel dalam satu aplikasi.",
    lang: "id",
    start_url: "/beranda",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#111315",
    theme_color: "#111315",
    categories: ["business", "productivity"],
    icons,
    shortcuts: [
      { name: "Nota servis baru", short_name: "Nota baru", url: "/servis/baru", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Daftar servis", short_name: "Servis", url: "/servis", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Stok barang", short_name: "Stok", url: "/stok", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Tutup kasir", short_name: "Tutup kasir", url: "/tutup-kasir", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
  };
}
