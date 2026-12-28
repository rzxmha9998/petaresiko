import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Peta Resiko • PK3D Provinsi DKI Jakarta",
  description:
    "Sistem Peta Resiko Banjir DKI Jakarta (IRBI 2025 & InaRISK), Tracking Team TRC & Ambulans Real-Time, dan Pemantauan TMA Banjir.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Peta Resiko",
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
