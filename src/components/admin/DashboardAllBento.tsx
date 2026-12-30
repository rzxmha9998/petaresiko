"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  Gauge,
  MapPin,
  Phone,
  Radar,
  RefreshCw,
  Users,
  Waves,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import AnimatedNumber from "@/components/common/AnimatedNumber";
import { isOfficerGpsLive } from "@/components/maps/officerIcon";
import TmaLivePanel, { getTmaRegionCategory } from "@/components/tma/TmaLivePanel";
import { formatDistanceKm, getNearestHospitals } from "@/lib/geo/nearestHospital";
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

export default function DashboardAllBento() {
  const {
    onlineOfficers,
    radarZones,
    tmaList,
    titikRujukan,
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

  const tmaDistribution = useMemo(() => {
    const statusCounts = {
      siaga1: 0,
      siaga2: 0,
      siaga3: 0,
      normal: 0,
    };
    const regionCounts = {
      jakarta: 0,
      katulampa: 0,
      tangerang: 0,
    };
    for (const item of tmaList) {
      if (item.status_siaga === "Siaga 1") statusCounts.siaga1 += 1;
      else if (item.status_siaga === "Siaga 2") statusCounts.siaga2 += 1;
      else if (item.status_siaga === "Siaga 3") statusCounts.siaga3 += 1;
      else statusCounts.normal += 1;

      regionCounts[getTmaRegionCategory(item)] += 1;
    }
    return { statusCounts, regionCounts, total: Math.max(1, tmaList.length) };
  }, [tmaList]);

  const highestTmaStyles = highestTma
    ? getSiagaBadgeStyles(highestTma.status_siaga)
    : null;

  return (
    <div className="panel-enter thin-scroll h-full overflow-y-auto bg-slate-950/40 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="w-full space-y-5">
        {/* Bento Row 1: KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card-interactive flex h-full flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Petugas Online / Live
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Users className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
                <AnimatedNumber
                  value={onlineOfficers.length}
                  className="text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl"
                />
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-300">
                  {liveGpsCount} GPS aktif
                </span>
              </div>
            </div>
            <div className="mt-4 border-t border-slate-800/70 pt-2.5 text-xs tabular-nums text-slate-400">
              {Math.max(0, onlineOfficers.length - liveGpsCount)} unit standby /
              layar terkunci
            </div>
          </div>

          <div className="card-interactive flex h-full flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Total Zona Radar
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <Radar className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3">
                <AnimatedNumber
                  value={radarZones.length}
                  className="text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl"
                />
              </div>
            </div>
            <div className="mt-4 border-t border-slate-800/70 pt-2.5 text-xs text-slate-400">
              Zona cincin 3 lapis &amp; area pantau aktif
            </div>
          </div>

          <div className="card-interactive flex h-full flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Status TMA Tertinggi
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                  <Activity className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                {highestTma && highestTmaStyles ? (
                  <>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-bold ${highestTmaStyles.badge}`}
                    >
                      {highestTma.status_siaga}
                    </span>
                    <AnimatedNumber
                      value={highestTma.tinggi_cm}
                      suffix=" cm"
                      className="text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl"
                    />
                  </>
                ) : (
                  <span className="text-sm text-slate-500">—</span>
                )}
              </div>
            </div>
            <div className="mt-4 truncate border-t border-slate-800/70 pt-2.5 text-xs text-slate-400">
              {highestTma ? highestTma.pintu_air : "Belum ada data TMA"}
            </div>
          </div>

          <div className="card-interactive flex h-full flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Pos Pantau &amp; Pompa
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Waves className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <AnimatedNumber
                  value={tmaList.length}
                  className="text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl"
                />
                <Link
                  href="/admin/peta"
                  className="btn-tactile inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/25"
                >
                  Peta Live <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
            <div className="mt-4 border-t border-slate-800/70 pt-2.5 text-xs text-slate-400">
              DKI Jakarta • Katulampa • Tangerang
            </div>
          </div>
        </section>

        {/* Bento Row 2: Distribusi TMA + Unit Petugas Aktif */}
        <section className="grid gap-4 xl:grid-cols-12">
          {/* Ringkasan Status & Grafik Ringkas TMA */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700 xl:col-span-5">
            <div className="mb-4 flex items-center justify-between border-b border-slate-800/70 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
                  <BarChart3 className="h-4 w-4" />
                </span>
                <h2 className="text-sm font-bold tracking-tight text-white">
                  Distribusi Status TMA
                </h2>
              </div>
              <span className="rounded-full border border-slate-800 bg-slate-950/70 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-300">
                {tmaList.length} pos
              </span>
            </div>

            <div className="space-y-3">
              {[
                {
                  label: "Siaga 1 (Kritis)",
                  count: tmaDistribution.statusCounts.siaga1,
                  bar: "bg-red-500",
                  text: "text-red-300",
                },
                {
                  label: "Siaga 2 (Waspada)",
                  count: tmaDistribution.statusCounts.siaga2,
                  bar: "bg-orange-500",
                  text: "text-orange-300",
                },
                {
                  label: "Siaga 3 (Pantau)",
                  count: tmaDistribution.statusCounts.siaga3,
                  bar: "bg-amber-400",
                  text: "text-amber-300",
                },
                {
                  label: "Normal / Aman",
                  count: tmaDistribution.statusCounts.normal,
                  bar: "bg-emerald-500",
                  text: "text-emerald-300",
                },
              ].map((row) => {
                const pct = Math.round(
                  (row.count / tmaDistribution.total) * 100
                );
                return (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">{row.label}</span>
                      <span className={`font-mono font-bold tabular-nums ${row.text}`}>
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950/80">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${row.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-slate-800/70 pt-4 text-center">
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5 transition-colors hover:border-slate-700">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  DKI Jakarta
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  {tmaDistribution.regionCounts.jakarta}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5 transition-colors hover:border-slate-700">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Katulampa
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  {tmaDistribution.regionCounts.katulampa}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5 transition-colors hover:border-slate-700">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Tangerang
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  {tmaDistribution.regionCounts.tangerang}
                </div>
              </div>
            </div>
          </div>

          {/* Unit Petugas Aktif */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700 xl:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-3">
              <div>
                <h2 className="text-sm font-bold tracking-tight text-white tabular-nums">
                  Unit Petugas Aktif ({onlineOfficers.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Klik unit untuk langsung memantau posisi pada Peta Live 3D.
                </p>
              </div>
              <Link
                href="/admin/peta"
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm hover:bg-emerald-400"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Buka Peta Live</span>
              </Link>
            </div>

            {onlineOfficers.length === 0 ? (
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
                Belum ada petugas yang sedang online saat ini.
              </div>
            ) : (
              <div className="thin-scroll grid max-h-[300px] gap-2.5 overflow-y-auto sm:grid-cols-2">
                {onlineOfficers.map(({ profile, latestLocation }) => {
                  const gpsLive = isOfficerGpsLive(
                    latestLocation?.updated_at,
                    nowMs
                  );
                  const nearest = latestLocation
                    ? getNearestHospitals(
                        latestLocation.latitude,
                        latestLocation.longitude,
                        titikRujukan,
                        1
                      )
                    : null;
                  const nearestGov = nearest?.pemerintah[0] ?? null;
                  const nearestPriv = nearest?.swasta[0] ?? null;

                  return (
                    <Link
                      key={profile.id}
                      href={`/admin/peta?focus=${profile.id}`}
                      className="card-interactive flex flex-col justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5 transition-colors hover:border-sky-500/40 hover:bg-slate-900/90"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-bold text-slate-100">
                              {profile.nama_lengkap}
                            </span>
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                gpsLive ? "bg-emerald-400" : "bg-slate-500"
                              }`}
                            />
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-200">
                              {profile.unit_tim}
                            </span>
                            <span>
                              {gpsLive ? "GPS Live" : "Standby / Terkunci"}
                            </span>
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs tabular-nums text-slate-200">
                          {latestLocation ? (
                            <div className="flex items-center gap-1">
                              <Gauge className="h-3 w-3 text-sky-400" />
                              <span>
                                {latestLocation.kecepatan_kmh.toFixed(1)} km/j
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </div>
                      </div>

                      {(nearestGov || nearestPriv) && (
                        <div className="space-y-1 border-t border-slate-800/80 pt-2 text-[10px] leading-snug">
                          {nearestGov && (
                            <div className="flex items-center justify-between gap-2 text-sky-300">
                              <span className="flex min-w-0 items-center gap-1 truncate">
                                <Building2 className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  RS Pem: {nearestGov.hospital.nama}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono tabular-nums text-slate-300">
                                {formatDistanceKm(nearestGov.distanceMeters)}
                                {nearestGov.hospital.telepon ? (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-slate-400">
                                    <Phone className="h-2.5 w-2.5" />
                                    {nearestGov.hospital.telepon}
                                  </span>
                                ) : null}
                              </span>
                            </div>
                          )}
                          {nearestPriv && (
                            <div className="flex items-center justify-between gap-2 text-amber-300">
                              <span className="flex min-w-0 items-center gap-1 truncate">
                                <Building2 className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  RS Swasta: {nearestPriv.hospital.nama}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono tabular-nums text-slate-300">
                                {formatDistanceKm(nearestPriv.distanceMeters)}
                                {nearestPriv.hospital.telepon ? (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-slate-400">
                                    <Phone className="h-2.5 w-2.5" />
                                    {nearestPriv.hospital.telepon}
                                  </span>
                                ) : null}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Bento Row 3: Panel TMA Banjir Realtime */}
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/75 p-5 backdrop-blur-md transition-colors hover:border-slate-700">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 pb-3.5">
            <div>
              <h2 className="text-sm font-bold tracking-tight text-white">
                Pemantauan TMA Banjir Realtime
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Data pintu air &amp; rumah pompa wilayah DKI Jakarta, Bendung
                Katulampa, dan Tangerang (Realtime + Auto-Refresh 30 detik).
              </p>
            </div>
            <div className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-800 bg-slate-950/75 px-1.5">
              <span className="px-2 text-[11px] text-slate-400">
                Update:{" "}
                <strong className="font-mono tabular-nums text-white">
                  {formatWibClock(lastRefreshedAt)}
                </strong>
              </span>
              <span className="h-3.5 w-px bg-slate-800" />
              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={refreshing}
                className="btn-tactile inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-sky-400 ${refreshing ? "animate-spin" : ""}`}
                />
                <span>Segarkan</span>
              </button>
            </div>
          </div>

          <TmaLivePanel tmaList={tmaList} />
        </section>
      </div>
    </div>
  );
}
