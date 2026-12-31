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

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    adminProfile,
    onlineOfficers,
    realtimeStatus,
    refreshing,
    refreshAll,
    logout,
  } = useAdminData();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isMapRoute = pathname.startsWith("/admin/peta");

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navItems = [
    {
      href: "/admin",
      label: "Dashboard",
      icon: LayoutDashboard,
      active: pathname === "/admin",
      badge: null as number | null,
    },
    {
      href: "/admin/peta",
      label: "Peta Live",
      icon: MapIcon,
      active: isMapRoute,
      badge: onlineOfficers.length,
    },
  ];

  return (
    <div
      className={`relative flex min-h-dvh w-full bg-[#F8FAFC] text-slate-900 ${
        isMapRoute ? "h-dvh overflow-hidden" : ""
      }`}
    >
      <aside
        className={`no-print glass-sidebar-v10 hidden shrink-0 flex-col justify-between transition-[width] duration-200 md:flex ${
          collapsed ? "w-[74px]" : "w-[250px]"
        }`}
      >
        <div className="space-y-5 p-3.5">
          <div className="flex items-center justify-between gap-2">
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
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
              aria-label={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-bold transition-all ${
                    item.active
                      ? "bg-gradient-to-r from-sky-600 to-teal-600 text-white shadow-md shadow-sky-600/20"
                      : "text-slate-600 hover:bg-white/90 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && (
                    <span className="flex-1 truncate">{item.label}</span>
                  )}
                  {!collapsed && item.badge !== null && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                        item.active
                          ? "bg-white/20 text-white"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-200/70 p-3.5">
          <a
            href="/downloads/peta-risiko-pk3d.apk"
            download="SiagaGIS-PK3D.apk"
            className="flex items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100"
          >
            <Smartphone className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Unduh APK</span>}
          </a>
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5">
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-900">
                  {adminProfile.nama_lengkap}
                </div>
                <div className="truncate text-[10px] text-slate-500">Admin</div>
              </div>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:text-rose-600"
              aria-label="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-[600] flex md:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/40"
          />
          <div className="panel-enter glass-sidebar-v10 relative z-10 flex h-full w-72 max-w-[84vw] flex-col justify-between bg-white/95 p-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <BrandLogo size="sm" showSubtitle tone="light" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white"
                  aria-label="Tutup"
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
                          ? "bg-gradient-to-r from-sky-600 to-teal-600 text-white"
                          : "border border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`no-print flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 backdrop-blur-md ${
            isMapRoute ? "h-12 px-3 md:h-13 md:px-5" : "h-14 px-3 sm:px-6 lg:px-8"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 md:hidden"
              aria-label="Menu"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <span className="truncate text-sm font-extrabold text-slate-900">
              {isMapRoute ? "Peta Live Operasi" : "Dashboard SiagaGIS"}
            </span>
            <span
              className={`hidden shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold sm:inline-flex ${
                realtimeStatus === "connected"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
              }`}
            >
              <Radio className="h-3 w-3" />
              <span>{realtimeStatus === "connected" ? "Live" : "Sync"}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={refreshing}
            aria-label="Sinkronkan data"
            className="inline-flex h-10 min-w-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-bold text-slate-700"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-sky-600" : ""}`}
            />
            <span className="hidden sm:inline">Sinkronkan</span>
          </button>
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
