"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Radio,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import ModalShell from "@/components/common/ModalShell";
import { useAdminData } from "@/components/admin/AdminContext";

function formatWibClock(iso: string) {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return "";
  }
}

export default function SirhaDashboard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    onlineOfficers,
    realtimeStatus,
    lastRefreshedAt,
    refreshing,
    refreshAll,
    createOfficerAccount,
    logout,
  } = useAdminData();

  const [collapsed, setCollapsed] = useState(false);
  const [showCreateOfficer, setShowCreateOfficer] = useState(false);
  const [newOfficer, setNewOfficer] = useState({
    nama: "",
    email: "",
    password: "",
    unit: "Ambulans" as "Ambulans" | "TRC",
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const isMapRoute = pathname?.startsWith("/admin/peta");
  const pageTitle = isMapRoute ? "Peta Live Operasional" : "Dashboard Operasional";

  const handleCreateOfficer = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    const { error } = await createOfficerAccount(newOfficer);
    setCreating(false);
    if (error) {
      setCreateError(error);
      return;
    }
    setShowCreateOfficer(false);
    setNewOfficer({ nama: "", email: "", password: "", unit: "Ambulans" });
  };

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-slate-950 text-slate-100">
      {/* Subtle Ambient Aurora Glow (hanya di halaman Dashboard, tidak di atas MapLibre) */}
      {!isMapRoute && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
        >
          <div
            className="absolute -left-24 -top-24 h-96 w-96 rounded-full opacity-20 blur-[110px]"
            style={{
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.45), transparent 70%)",
            }}
          />
          <div
            className="absolute -bottom-24 right-0 h-96 w-96 rounded-full opacity-20 blur-[110px]"
            style={{
              background:
                "radial-gradient(circle, rgba(14, 165, 233, 0.45), transparent 70%)",
            }}
          />
          <div className="aurora-grain absolute inset-0" />
        </div>
      )}

      {/* Collapsible Glassy Desktop Sidebar */}
      <aside
        className={`relative z-20 hidden shrink-0 flex-col border-r border-slate-800/80 transition-[width] duration-200 lg:flex ${
          isMapRoute
            ? "bg-slate-950"
            : "bg-slate-900/75 backdrop-blur-md"
        } ${collapsed ? "w-16" : "w-64"}`}
      >
        <div className="flex h-16 items-center justify-between gap-2 border-b border-slate-800/80 px-3">
          <div className="min-w-0 flex-1 overflow-hidden">
            <BrandLogo size="sm" iconOnly={collapsed} />
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="btn-tactile flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-400 transition-colors hover:border-slate-700 hover:text-white"
            title={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 p-2.5" aria-label="Navigasi Admin">
          <Link
            href="/admin"
            className={`btn-tactile relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
              !isMapRoute
                ? "border border-slate-700/80 bg-slate-900/95 text-white shadow-sm"
                : "border border-transparent text-slate-400 hover:bg-slate-900/60 hover:text-slate-100"
            }`}
            title="Dashboard"
          >
            {!isMapRoute && (
              <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-sky-400" />
            )}
            <LayoutDashboard
              className={`h-4 w-4 shrink-0 ${!isMapRoute ? "text-sky-400" : "text-slate-400"}`}
            />
            {!collapsed && <span>Dashboard</span>}
          </Link>

          <Link
            href="/admin/peta"
            className={`btn-tactile relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
              isMapRoute
                ? "border border-slate-700/80 bg-slate-900/95 text-white shadow-sm"
                : "border border-transparent text-slate-400 hover:bg-slate-900/60 hover:text-slate-100"
            }`}
            title="Peta Live"
          >
            {isMapRoute && (
              <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-emerald-400" />
            )}
            <MapIcon
              className={`h-4 w-4 shrink-0 ${isMapRoute ? "text-emerald-400" : "text-slate-400"}`}
            />
            {!collapsed && (
              <span className="flex flex-1 items-center justify-between">
                <span>Peta Live</span>
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-300">
                  {onlineOfficers.length}
                </span>
              </span>
            )}
          </Link>
        </nav>

        <div className="space-y-1.5 border-t border-slate-800/80 p-2.5">
          <button
            type="button"
            onClick={() => setShowCreateOfficer(true)}
            className="btn-tactile flex w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-700 hover:bg-slate-800/80"
            title="Tambah Petugas"
          >
            <UserPlus className="h-4 w-4 shrink-0 text-sky-400" />
            {!collapsed && <span>Tambah Petugas</span>}
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="btn-tactile flex w-full cursor-pointer items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 transition-colors hover:border-red-500/40 hover:bg-red-500/20"
            title="Logout"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Bar (solid on map route for 60fps Android WebView) */}
        <header
          className={`flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 px-3 sm:px-5 ${
            isMapRoute
              ? "bg-slate-950"
              : "bg-slate-900/75 backdrop-blur-md"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0 lg:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden lg:block">
              <h1 className="text-sm font-bold tracking-tight text-white">
                SiagaGIS • {pageTitle}
              </h1>
              <p className="text-[11px] leading-tight text-slate-400">
                Sistem Informasi Geografis Siaga Risiko • PK3D DKI Jakarta
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Grup Kapsul Terpadu: LIVE + Terakhir diperbarui + Refresh */}
            <div className="inline-flex h-9 items-center gap-1 rounded-full border border-slate-800 bg-slate-900 px-1.5 shadow-sm">
              <span
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold uppercase tracking-wider tabular-nums ${
                  realtimeStatus === "connected"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-amber-500/15 text-amber-300"
                }`}
                title="Status koneksi realtime & unit online"
              >
                <Radio className="h-3 w-3 animate-pulse" />
                <span>{onlineOfficers.length} LIVE</span>
              </span>

              <span className="hidden h-4 w-px bg-slate-800 sm:inline-block" />

              <span className="hidden items-center gap-1.5 px-2.5 text-[11px] text-slate-400 md:inline-flex">
                <span>Diperbarui</span>
                <strong className="font-mono font-semibold tabular-nums text-slate-200">
                  {formatWibClock(lastRefreshedAt)}
                </strong>
              </span>

              <span className="hidden h-4 w-px bg-slate-800 md:inline-block" />

              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={refreshing}
                className="btn-tactile inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50"
                title="Refresh Data Sekarang"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-sky-400 ${refreshing ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateOfficer(true)}
              className="btn-tactile inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-sky-400 hover:border-slate-700 lg:hidden"
              title="Tambah Petugas"
            >
              <UserPlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="btn-tactile inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 lg:hidden"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="min-h-0 flex-1 overflow-hidden pb-14 lg:pb-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Mobile"
        className={`fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-2 border-t border-slate-800/80 lg:hidden ${
          isMapRoute ? "bg-slate-950" : "bg-slate-900/90 backdrop-blur-md"
        }`}
      >
        <Link
          href="/admin"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            !isMapRoute ? "text-sky-400" : "text-slate-400"
          }`}
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>Dashboard</span>
        </Link>
        <Link
          href="/admin/peta"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold tabular-nums ${
            isMapRoute ? "text-emerald-400" : "text-slate-400"
          }`}
        >
          <MapIcon className="h-4 w-4" />
          <span>Peta Live ({onlineOfficers.length})</span>
        </Link>
      </nav>

      {/* Modal Tambah Petugas menggunakan ModalShell */}
      <ModalShell
        open={showCreateOfficer}
        onClose={() => setShowCreateOfficer(false)}
        title="Tambah Akun Petugas"
        subtitle="Akun petugas baru dapat langsung login dan mengirim GPS."
      >
        {createError && (
          <div className="mb-3 rounded-xl border border-red-500/40 bg-red-500/15 p-2.5 text-xs text-red-200">
            {createError}
          </div>
        )}
        <form onSubmit={handleCreateOfficer} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Nama Lengkap / Call Sign"
            value={newOfficer.nama}
            onChange={(e) =>
              setNewOfficer((p) => ({ ...p, nama: e.target.value }))
            }
            className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/60 focus:outline-none"
          />
          <select
            value={newOfficer.unit}
            onChange={(e) =>
              setNewOfficer((p) => ({
                ...p,
                unit: e.target.value as "Ambulans" | "TRC",
              }))
            }
            className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2.5 text-xs text-zinc-100 focus:border-sky-400/60 focus:outline-none"
          >
            <option value="Ambulans" className="bg-[#0b0f18]">
              Ambulans
            </option>
            <option value="TRC" className="bg-[#0b0f18]">
              TRC
            </option>
          </select>
          <input
            type="email"
            required
            placeholder="Email"
            value={newOfficer.email}
            onChange={(e) =>
              setNewOfficer((p) => ({ ...p, email: e.target.value }))
            }
            className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/60 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min. 6 karakter)"
            value={newOfficer.password}
            onChange={(e) =>
              setNewOfficer((p) => ({ ...p, password: e.target.value }))
            }
            className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={creating}
            className="btn-tactile w-full cursor-pointer rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {creating ? "Menyimpan..." : "Buat Akun Petugas"}
          </button>
        </form>
      </ModalShell>
    </div>
  );
}
