import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SiagaGIS — Sistem Informasi Geografis Siaga Risiko",
  description:
    "SiagaGIS — Sistem Informasi Geografis Siaga Risiko DKI Jakarta, Tracking Unit TRC & Ambulans Real-Time, Ploting Kegiatan, dan Pemantauan TMA Banjir.",
  manifest: "/manifest.json",
  openGraph: {
    title: "SiagaGIS — Sistem Informasi Geografis Siaga Risiko",
    description:
      "Sistem Informasi Geografis Siaga Risiko DKI Jakarta, Tracking Unit TRC & Ambulans Real-Time, Ploting Kegiatan, dan Pemantauan TMA Banjir.",
    siteName: "SiagaGIS",
    locale: "id_ID",
    type: "website",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SiagaGIS",
  },
};

export const viewport: Viewport = {
  themeColor: "#090b0f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="min-h-full bg-[#090b0f] font-sans text-zinc-100 flex flex-col">
        {children}
      </body>
    </html>
  );
}
