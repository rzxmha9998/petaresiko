"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  Activity,
  ArrowRight,
  Gauge,
  MapPin,
  Radar,
  RefreshCw,
  Users,
  Waves,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import { isOfficerGpsLive } from "@/components/maps/officerIcon";
import TmaLivePanel from "@/components/tma/TmaLivePanel";
import { getSiagaBadgeStyles } from "@/lib/tmaUtils";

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
    return iso;
  }
}

export default function AdminDashboardView() {
  const {
    onlineOfficers,
    radarZones,
    tmaList,
    lastRefreshedAt,
    refreshing,
    nowMs,
    refreshAll,
  } = useAdminData();

  const liveGpsCount = useMemo(
    () =>
      onlineOfficers.filter((o) =>
        isOfficerGpsLive(o.latestLocation?.updated_at, nowMs)
      ).length,
    [onlineOfficers, nowMs]
  );

  const highestTma = useMemo(() => {
    if (tmaList.length === 0) return null;
    return [...tmaList].sort((a, b) => {
      const pA = getSiagaBadgeStyles(a.status_siaga).priority;
      const pB = getSiagaBadgeStyles(b.status_siaga).priority;
      if (pB !== pA) return pB - pA;
      return b.tinggi_cm - a.tinggi_cm;
    })[0];
  }, [tmaList]);

  const highestTmaStyles = highestTma
    ? getSiagaBadgeStyles(highestTma.status_siaga)
    : null;

  return (
    <div className="panel-enter thin-scroll h-full overflow-y-auto px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="w-full space-y-6">
        {/* Top Summary Cards */}
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-zinc-800 bg-[#0d1118] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Petugas Online / Live</span>
              <Users className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-zinc-100">
                {onlineOfficers.length}
              </span>
              <span className="text-xs text-emerald-400">
                {liveGpsCount} GPS aktif
              </span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              {onlineOfficers.length - liveGpsCount} unit standby / layar terkunci
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#0d1118] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Total Zona Radar</span>
              <Radar className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-zinc-100">
              {radarZones.length}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Zona cincin &amp; area pantau aktif
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#0d1118] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Status TMA Tertinggi</span>
              <Activity className="h-4 w-4 text-red-400" />
            </div>
            <div className="mt-2 flex items-center gap-2">
              {highestTma && highestTmaStyles ? (
                <>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-bold ${highestTmaStyles.badge}`}
                  >
                    {highestTma.status_siaga}
                  </span>
                  <span className="font-mono text-lg font-bold text-zinc-100">
                    {highestTma.tinggi_cm} cm
                  </span>
                </>
              ) : (
                <span className="text-sm text-zinc-500">—</span>
              )}
            </div>
            <div className="mt-1 truncate text-[11px] text-zinc-500">
              {highestTma ? highestTma.pintu_air : "Belum ada data"}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#0d1118] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Pos Pantau &amp; Pompa Aktif</span>
              <Waves className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-zinc-100">
              {tmaList.length}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              DKI Jakarta • Katulampa • Tangerang
            </div>
          </div>
        </section>

        {/* Panel TMA Banjir Realtime */}
        <section className="rounded-2xl border border-zinc-800 bg-[#0d1118] p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Pemantauan TMA Banjir Realtime
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Data pintu air &amp; rumah pompa wilayah DKI Jakarta, Bendung
                Katulampa, dan Tangerang (auto-refresh 30 detik + Realtime).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-zinc-400">
                Terakhir diperbarui:{" "}
                <strong className="font-mono text-zinc-200">
                  {formatWibClock(lastRefreshedAt)}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={refreshing}
                className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121722] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-700 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-sky-400 ${refreshing ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>
          </div>

          <TmaLivePanel tmaList={tmaList} />
        </section>

        {/* Ringkasan Petugas Aktif */}
        <section className="rounded-2xl border border-zinc-800 bg-[#0d1118] p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Unit Petugas Aktif ({onlineOfficers.length})
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Daftar unit yang sedang bertugas atau standby di lapangan.
              </p>
            </div>
            <Link
              href="/admin/peta"
              className="btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
            >
              <span>Buka Peta Live</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {onlineOfficers.length === 0 ? (
            <div className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-5 text-center text-xs text-zinc-400">
              Belum ada unit petugas yang sedang online saat ini.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {onlineOfficers.map(({ profile, latestLocation }) => {
                const gpsLive = isOfficerGpsLive(
                  latestLocation?.updated_at,
                  nowMs
                );
                return (
                  <div
                    key={profile.id}
                    className="card-interactive flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0b0e14] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            gpsLive
                              ? "bg-emerald-400 animate-pulse"
                              : "bg-zinc-500"
                          }`}
                        />
                        <span className="truncate text-xs font-bold text-zinc-100">
                          {profile.nama_lengkap}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-400">
                        <span>{profile.unit_tim}</span>
                        <span>•</span>
                        {latestLocation ? (
                          gpsLive ? (
                            <span className="inline-flex items-center gap-1 font-mono text-sky-400">
                              <Gauge className="h-3 w-3" />
                              {latestLocation.kecepatan_kmh.toFixed(0)} km/j
                            </span>
                          ) : (
                            <span className="text-zinc-400">HP Terkunci</span>
                          )
                        ) : (
                          <span>Menunggu GPS</span>
                        )}
                      </div>
                    </div>

                    <Link
                      href={`/admin/peta?focus=${profile.id}`}
                      className="btn-tactile inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-[#121722] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-zinc-600"
                    >
                      <MapPin className="h-3 w-3 text-emerald-400" />
                      <span>Peta</span>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
