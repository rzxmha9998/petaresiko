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
    <div className="panel-enter thin-scroll h-full overflow-y-auto px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="w-full space-y-5">
        {/* Bento Row 1: KPI Cards */}
        <section className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="glass-card card-interactive rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Petugas Online / Live</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2.5">
              <AnimatedNumber
                value={onlineOfficers.length}
                className="font-mono text-3xl font-bold text-white"
              />
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                {liveGpsCount} GPS aktif
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-400">
              {Math.max(0, onlineOfficers.length - liveGpsCount)} unit standby /
              layar terkunci
            </div>
          </div>

          <div className="glass-card card-interactive rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Total Zona Radar</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Radar className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5">
              <AnimatedNumber
                value={radarZones.length}
                className="font-mono text-3xl font-bold text-white"
              />
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-400">
              Zona cincin 3 lapis &amp; area pantau aktif
            </div>
          </div>

          <div className="glass-card card-interactive rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Status TMA Tertinggi</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-500/15 text-red-400">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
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
                    className="font-mono text-2xl font-bold text-white"
                  />
                </>
              ) : (
                <span className="text-sm text-zinc-500">—</span>
              )}
            </div>
            <div className="mt-1.5 truncate text-[11px] text-zinc-400">
              {highestTma ? highestTma.pintu_air : "Belum ada data TMA"}
            </div>
          </div>

          <div className="glass-card card-interactive rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <span>Pos Pantau &amp; Pompa</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
                <Waves className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline justify-between">
              <AnimatedNumber
                value={tmaList.length}
                className="font-mono text-3xl font-bold text-white"
              />
              <Link
                href="/admin/peta"
                className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                Peta Live <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-400">
              DKI Jakarta • Katulampa • Tangerang
            </div>
          </div>
        </section>

        {/* Bento Row 2: Distribusi TMA + Unit Petugas Aktif */}
        <section className="grid gap-4 xl:grid-cols-12">
          {/* Ringkasan Status & Grafik Ringkas TMA */}
          <div className="glass-panel rounded-2xl p-4 sm:p-5 xl:col-span-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-bold text-white">
                  Distribusi Status TMA
                </h2>
              </div>
              <span className="font-mono text-xs text-zinc-400">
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
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">{row.label}</span>
                      <span className={`font-mono font-bold ${row.text}`}>
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/5">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${row.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
              <div className="rounded-xl border border-white/10 bg-black/25 p-2.5">
                <div className="text-[10px] text-zinc-400">DKI Jakarta</div>
                <div className="mt-0.5 font-mono text-base font-bold text-white">
                  {tmaDistribution.regionCounts.jakarta}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2.5">
                <div className="text-[10px] text-zinc-400">Katulampa</div>
                <div className="mt-0.5 font-mono text-base font-bold text-white">
                  {tmaDistribution.regionCounts.katulampa}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2.5">
                <div className="text-[10px] text-zinc-400">Tangerang</div>
                <div className="mt-0.5 font-mono text-base font-bold text-white">
                  {tmaDistribution.regionCounts.tangerang}
                </div>
              </div>
            </div>
          </div>

          {/* Unit Petugas Aktif */}
          <div className="glass-panel rounded-2xl p-4 sm:p-5 xl:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Unit Petugas Aktif ({onlineOfficers.length})
                </h2>
                <p className="text-xs text-zinc-400">
                  Klik unit untuk langsung memantau posisi pada Peta Live 3D.
                </p>
              </div>
              <Link
                href="/admin/peta"
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Buka Peta Live</span>
              </Link>
            </div>

            {onlineOfficers.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-black/25 p-6 text-center text-xs text-zinc-400">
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
                      className="card-interactive flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-black/25 p-3 hover:border-sky-400/35 hover:bg-white/5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-bold text-zinc-100">
                              {profile.nama_lengkap}
                            </span>
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                gpsLive ? "bg-emerald-400" : "bg-zinc-500"
                              }`}
                            />
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-400">
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold text-zinc-200">
                              {profile.unit_tim}
                            </span>
                            <span>
                              {gpsLive ? "GPS Live" : "Standby / Terkunci"}
                            </span>
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs text-zinc-200">
                          {latestLocation ? (
                            <div className="flex items-center gap-1">
                              <Gauge className="h-3 w-3 text-sky-400" />
                              <span>
                                {latestLocation.kecepatan_kmh.toFixed(1)} km/j
                              </span>
                            </div>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                        </div>
                      </div>

                      {(nearestGov || nearestPriv) && (
                        <div className="space-y-1 border-t border-white/10 pt-2 text-[10px] leading-snug">
                          {nearestGov && (
                            <div className="flex items-center justify-between gap-2 text-sky-300">
                              <span className="flex min-w-0 items-center gap-1 truncate">
                                <Building2 className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  RS Pem: {nearestGov.hospital.nama}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono text-zinc-300">
                                {formatDistanceKm(nearestGov.distanceMeters)}
                                {nearestGov.hospital.telepon ? (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-zinc-400">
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
                              <span className="shrink-0 font-mono text-zinc-300">
                                {formatDistanceKm(nearestPriv.distanceMeters)}
                                {nearestPriv.hospital.telepon ? (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-zinc-400">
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
        <section className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Pemantauan TMA Banjir Realtime
              </h2>
              <p className="text-xs text-zinc-400">
                Data pintu air &amp; rumah pompa wilayah DKI Jakarta, Bendung
                Katulampa, dan Tangerang (Realtime + Auto-Refresh 30 detik).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="glass-pill rounded-lg px-2.5 py-1 text-[11px] text-zinc-300">
                Update:{" "}
                <strong className="font-mono text-white">
                  {formatWibClock(lastRefreshedAt)}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={refreshing}
                className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-50"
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
