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
    <div className="relative flex h-dvh w-full overflow-hidden bg-[#070a10] text-zinc-100">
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
        className={`relative z-20 hidden shrink-0 flex-col border-r transition-[width] duration-200 lg:flex ${
          isMapRoute
            ? "border-zinc-800 bg-[#0d1118]"
            : "glass-sidebar"
        } ${collapsed ? "w-16" : "w-60"}`}
      >
        <div className="flex h-14 items-center justify-between border-b border-white/10 px-3">
          {!collapsed && (
            <div className="min-w-0 overflow-hidden">
              <BrandLogo size="sm" />
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="btn-tactile ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white"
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
            className={`btn-tactile flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold ${
              !isMapRoute
                ? "border border-sky-400/30 bg-sky-500/15 text-white"
                : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            }`}
            title="Dashboard"
          >
            <LayoutDashboard className="h-4 w-4 shrink-0 text-sky-400" />
            {!collapsed && <span>Dashboard</span>}
          </Link>

          <Link
            href="/admin/peta"
            className={`btn-tactile flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold ${
              isMapRoute
                ? "border border-emerald-400/30 bg-emerald-500/15 text-white"
                : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            }`}
            title="Peta Live"
          >
            <MapIcon className="h-4 w-4 shrink-0 text-emerald-400" />
            {!collapsed && (
              <span className="flex flex-1 items-center justify-between">
                <span>Peta Live</span>
                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {onlineOfficers.length}
                </span>
              </span>
            )}
          </Link>
        </nav>

        <div className="space-y-1.5 border-t border-white/10 p-2.5">
          <button
            type="button"
            onClick={() => setShowCreateOfficer(true)}
            className="btn-tactile flex w-full cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
            title="Tambah Petugas"
          >
            <UserPlus className="h-4 w-4 shrink-0 text-sky-400" />
            {!collapsed && <span>Tambah Petugas</span>}
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="btn-tactile flex w-full cursor-pointer items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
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
          className={`flex h-14 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-5 ${
            isMapRoute
              ? "border-zinc-800 bg-[#0d1118]"
              : "glass-sidebar"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="lg:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden lg:block">
              <h1 className="text-sm font-bold tracking-tight text-zinc-100">
                SiagaGIS • {pageTitle}
              </h1>
              <p className="text-[10.5px] leading-tight text-zinc-400">
                Sistem Informasi Geografis Siaga Risiko
              </p>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                realtimeStatus === "connected"
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/15 text-amber-300"
              }`}
            >
              <Radio className="h-2.5 w-2.5 animate-pulse" />
              {onlineOfficers.length} Live
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-[11px] text-zinc-400 sm:inline">
              Terakhir diperbarui:{" "}
              <strong className="font-mono text-zinc-200">
                {formatWibClock(lastRefreshedAt)}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={refreshing}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-50"
              title="Refresh Data Sekarang"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-sky-400 ${refreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateOfficer(true)}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/5 p-1.5 text-sky-400 lg:hidden"
              title="Tambah Petugas"
            >
              <UserPlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-300 lg:hidden"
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
        className={`fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-2 border-t lg:hidden ${
          isMapRoute ? "border-zinc-800 bg-[#0d1118]" : "glass-sidebar"
        }`}
      >
        <Link
          href="/admin"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            !isMapRoute ? "text-sky-400" : "text-zinc-400"
          }`}
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>Dashboard</span>
        </Link>
        <Link
          href="/admin/peta"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            isMapRoute ? "text-emerald-400" : "text-zinc-400"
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
