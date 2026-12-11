import type { Metadata, Viewport } from "next";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "./globals.css";
import { Toaster } from "sonner";
import { StageProvider } from "@/components/stage/stage-provider";
import { AuthProvider } from "@/lib/auth";
import { ShopProvider } from "@/lib/shop";
import { PwaProvider } from "@/lib/pwa";

export const metadata: Metadata = {
  title: "GEARO",
  description: "Kasir, stok, servis, dan laporan bengkel dalam satu aplikasi.",
  applicationName: "GEARO",
  appleWebApp: { capable: true, title: "GEARO", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#111315",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="min-h-dvh">
        <AuthProvider>
          <ShopProvider>
            <PwaProvider>
              <StageProvider>{children}</StageProvider>
            </PwaProvider>
          </ShopProvider>
        </AuthProvider>
        <Toaster position="top-center" richColors closeButton toastOptions={{ style: { fontFamily: "Barlow, sans-serif" } }} />
      </body>
    </html>
  );
}
