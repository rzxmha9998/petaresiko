"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  Radio,
  RefreshCw,
  Smartphone,
  X,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import BrandLogo from "@/components/common/BrandLogo";

export default function SirhaDashboard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    adminProfile,
    onlineOfficers,
    radarZones,
    realtimeStatus,
    refreshing,
    refreshAll,
    logout,
  } = useAdminData();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isMapRoute = pathname.startsWith("/admin/peta");
  const isDashboardActive = pathname === "/admin";

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navItems = [
    {
      href: "/admin",
      label: "Dashboard",
      sublabel: "Ringkasan & TMA Banjir",
      icon: LayoutDashboard,
      active: isDashboardActive,
      badge: null as number | null,
    },
    {
      href: "/admin/peta",
      label: "Peta Live",
      sublabel: "Esri GIS, Radar & Ploting",
      icon: MapIcon,
      active: isMapRoute,
      badge: onlineOfficers.length,
    },
  ];

  const publishedRadarCount = radarZones.filter(
    (z) => z.is_published_to_petugas
  ).length;

  return (
    <div
      className={`relative flex min-h-dvh w-full bg-[#F8FAFC] text-slate-900 ${
        isMapRoute ? "h-dvh overflow-hidden" : ""
      }`}
    >
      {/* Subtle Clean White ambient accents behind Dashboard (GPU light, zero blur lag) */}
      {!isMapRoute && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
        >
          <div className="absolute -left-28 -top-28 h-80 w-80 rounded-full bg-sky-200/35" />
          <div className="absolute -right-24 top-16 h-72 w-72 rounded-full bg-emerald-200/25" />
        </div>
      )}

      {/* Desktop Glass Sidebar V10 */}
      <aside
        className={`no-print glass-sidebar-v10 relative z-30 hidden shrink-0 flex-col justify-between transition-[width] duration-200 md:flex ${
          collapsed ? "w-[76px]" : "w-[264px]"
        }`}
      >
        <div className="flex flex-col gap-5 p-3.5">
          <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
            {!collapsed ? (
              <BrandLogo size="md" showSubtitle tone="light" />
            ) : (
              <div className="mx-auto">
                <BrandLogo size="sm" tone="light" />
              </div>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="btn-tactile flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200/90 bg-white/80 text-slate-600 shadow-xs hover:bg-white hover:text-slate-900"
              title={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
              aria-label={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="space-y-1.5" aria-label="Navigasi Admin SiagaGIS">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Operasional GIS
              </div>
            )}
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-all ${
                    item.active
                      ? "bg-gradient-to-r from-sky-600 to-teal-600 text-white shadow-md shadow-sky-600/20"
                      : "text-slate-600 hover:bg-white/85 hover:text-slate-900 hover:shadow-xs"
                  }`}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon
                    className={`h-4.5 w-4.5 shrink-0 ${
                      item.active
                        ? "text-white"
                        : "text-slate-500 group-hover:text-sky-600"
                    }`}
                  />
                  {!collapsed && (
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-bold">
                          {item.label}
                        </span>
                        {item.badge !== null && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              item.active
                                ? "bg-white/20 text-white"
                                : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div
                        className={`truncate text-[10.5px] font-medium ${
                          item.active ? "text-sky-100" : "text-slate-400"
                        }`}
                      >
                        {item.sublabel}
                      </div>
                    </div>
                  )}
                </Link>
              );
            })}
          </nav>

          {!collapsed && (
            <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-3 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                <span>Publikasi ke Petugas</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-emerald-700 ring-1 ring-emerald-200">
                  {publishedRadarCount} Radar Live
                </span>
              </div>
              <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                Radar &amp; Plotingan baru otomatis Draft Admin hingga Anda klik
                Tampilkan ke Petugas.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-2.5 border-t border-slate-200/70 p-3.5">
          <a
            href="/downloads/peta-risiko-pk3d.apk"
            download="SiagaGIS-PK3D.apk"
            className={`btn-tactile flex items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50/90 px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 ${
              collapsed ? "px-0" : ""
            }`}
            title="Unduh Aplikasi Android Native SiagaGIS"
          >
            <Smartphone className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Unduh APK SiagaGIS</span>}
          </a>

          <div
            className={`flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white/85 p-2.5 ${
              collapsed ? "justify-center" : "justify-between"
            }`}
          >
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-900">
                  {adminProfile.nama_lengkap}
                </div>
                <div className="truncate text-[10.5px] font-medium text-slate-500">
                  Administrator PK3D
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="btn-tactile flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              title="Keluar dari SiagaGIS"
              aria-label="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Glass Drawer (< 768px) */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-[600] flex md:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/40"
          />
          <div className="panel-enter glass-sidebar-v10 relative z-10 flex h-full w-72 max-w-[84vw] flex-col justify-between bg-white/90 p-4">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <BrandLogo size="sm" showSubtitle tone="light" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"
                  aria-label="Tutup navigasi"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-bold ${
                        item.active
                          ? "bg-gradient-to-r from-sky-600 to-teal-600 text-white shadow-md shadow-sky-600/20"
                          : "border border-slate-200/70 bg-white text-slate-700"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{item.label}</div>
                        <div
                          className={`truncate text-[10.5px] font-medium ${
                            item.active ? "text-sky-100" : "text-slate-400"
                          }`}
                        >
                          {item.sublabel}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3">
              <a
                href="/downloads/peta-risiko-pk3d.apk"
                download="SiagaGIS-PK3D.apk"
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700"
              >
                <Smartphone className="h-4 w-4" />
                <span>Unduh APK SiagaGIS</span>
              </a>
              <button
                type="button"
                onClick={() => void logout()}
                className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar ({adminProfile.nama_lengkap})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Header: Compact h-11 on mobile map route so >=90% viewport stays pure map */}
        <header
          className={`no-print flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 backdrop-blur-md ${
            isMapRoute ? "h-11 px-3 md:h-13 md:px-5" : "h-14 px-4 sm:px-6 lg:px-8"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="btn-tactile flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs md:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-extrabold tracking-tight text-slate-900">
                  {isMapRoute
                    ? "Peta Live Operasi"
                    : "Dashboard Command Center"}
                </span>
                <span
                  className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold sm:inline-flex ${
                    realtimeStatus === "connected"
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                      : realtimeStatus === "error"
                        ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                        : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                  }`}
                >
                  <Radio className="h-3 w-3" />
                  <span>
                    {realtimeStatus === "connected"
                      ? "Realtime Terhubung"
                      : realtimeStatus === "error"
                        ? "Koneksi Terputus"
                        : "Menghubungkan..."}
                  </span>
                </span>
              </div>
              {!isMapRoute && (
                <p className="hidden truncate text-[11px] font-medium text-slate-500 sm:block">
                  SiagaGIS — Sistem Informasi Geografis Siaga Risiko DKI Jakarta
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isMapRoute ? (
              <Link
                href="/admin"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 md:hidden"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Dashboard</span>
              </Link>
            ) : (
              <Link
                href="/admin/peta"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-sky-500 md:hidden"
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>Peta Live</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={refreshing}
              className="btn-tactile inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-60"
              title="Muat ulang data terbaru"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-sky-600" : ""}`}
              />
              <span className="hidden sm:inline">Sinkronkan</span>
            </button>
          </div>
        </header>

        <main
          className={`min-h-0 flex-1 ${
            isMapRoute ? "overflow-hidden p-0" : "overflow-y-auto"
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
