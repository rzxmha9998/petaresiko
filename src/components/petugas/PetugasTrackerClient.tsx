"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Crosshair,
  Gauge,
  Globe,
  Layers,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Play,
  Radar,
  Radio,
  Square,
  Users,
  Waves,
  Wifi,
  WifiOff,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import type { PeerFocusTarget } from "@/components/maps/PetugasMiniMap";
import TmaLivePanel from "@/components/tma/TmaLivePanel";
import { createClient } from "@/lib/supabase/client";
import type {
  LokasiPetugas,
  OfficerTrackingState,
  Profile,
  TmaBanjir,
  ZonaRisiko,
} from "@/types/database";

const PetugasMiniMap = dynamic(
  () => import("@/components/maps/PetugasMiniMap"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-xs text-zinc-400">
        Memuat Peta Resiko Banjir DKI Jakarta...
      </div>
    ),
  }
);

const MIN_SEND_INTERVAL_MS = 3000;
const MIN_MOVE_METERS = 5;

type GpsStatus = "mencari" | "aktif" | "ditolak" | "error" | "tidak_didukung";

function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface PetugasTrackerClientProps {
  initialProfile: Profile;
  initialRadarZones: ZonaRisiko[];
  initialTmaList: TmaBanjir[];
  initialPeers: OfficerTrackingState[];
}

export default function PetugasTrackerClient({
  initialProfile,
  initialRadarZones,
  initialTmaList,
  initialPeers,
}: PetugasTrackerClientProps) {
  const router = useRouter();
  const supabaseRef = useRef(createClient());

  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [isOnDuty, setIsOnDuty] = useState<boolean>(initialProfile.is_online);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("mencari");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [speedKmh, setSpeedKmh] = useState<number>(0);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [peers, setPeers] = useState<OfficerTrackingState[]>(initialPeers);
  const [radarZones, setRadarZones] =
    useState<ZonaRisiko[]>(initialRadarZones);
  const [tmaList, setTmaList] = useState<TmaBanjir[]>(initialTmaList);

  const [basemap, setBasemap] = useState<BasemapId>("dark");
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showPeersLayer, setShowPeersLayer] = useState(true);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [jakartaTrigger, setJakartaTrigger] = useState(0);
  const [peerFocusTarget, setPeerFocusTarget] =
    useState<PeerFocusTarget | null>(null);
  const [activeTab, setActiveTab] = useState<"status" | "peers" | "tma">(
    "status"
  );
  const [loggingOut, setLoggingOut] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastSendTimeRef = useRef<number>(0);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastLocationRequestRef = useRef<string | null>(
    initialProfile.location_requested_at ?? null
  );

  const pushGpsPoint = useCallback(
    async (
      lat: number,
      lng: number,
      speedMetersPerSec: number | null,
      force = false
    ) => {
      const now = Date.now();
      const prev = lastSentCoordsRef.current;
      const moved = prev
        ? distanceMeters(prev.lat, prev.lng, lat, lng)
        : Infinity;

      if (
        !force &&
        now - lastSendTimeRef.current < MIN_SEND_INTERVAL_MS &&
        moved < MIN_MOVE_METERS
      ) {
        return;
      }

      lastSendTimeRef.current = now;
      lastSentCoordsRef.current = { lat, lng };

      const kmh =
        speedMetersPerSec !== null &&
        Number.isFinite(speedMetersPerSec) &&
        speedMetersPerSec >= 0
          ? Number((speedMetersPerSec * 3.6).toFixed(1))
          : 0;

      setLatitude(lat);
      setLongitude(lng);
      setSpeedKmh(kmh);

      const nowIso = new Date().toISOString();
      const supabase = supabaseRef.current;

      const [{ error: locError }, { error: profError }] = await Promise.all([
        supabase.from("lokasi_petugas").insert({
          petugas_id: profile.id,
          latitude: lat,
          longitude: lng,
          kecepatan_kmh: kmh,
          updated_at: nowIso,
        }),
        supabase
          .from("profiles")
          .update({
            is_online: true,
            last_seen: nowIso,
          })
          .eq("id", profile.id),
      ]);

      if (!locError && !profError) {
        setLastSentAt(nowIso);
        setErrorMsg(null);
      }
    },
    [profile.id]
  );

  const startTracking = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("tidak_didukung");
      setErrorMsg("Perangkat/browser tidak mendukung GPS Geolocation.");
      return;
    }

    setErrorMsg(null);
    setGpsStatus("mencari");
    setIsOnDuty(true);

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsStatus("aktif");
        void pushGpsPoint(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.speed
        );
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus("ditolak");
          setErrorMsg(
            "Izin lokasi ditolak. Aktifkan izin GPS di pengaturan browser."
          );
        } else {
          setGpsStatus("error");
          setErrorMsg(`Gagal membaca GPS: ${err.message}`);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    );
  }, [pushGpsPoint]);

  const stopTracking = useCallback(async () => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsOnDuty(false);
    await supabaseRef.current
      .from("profiles")
      .update({
        is_online: false,
        last_seen: new Date().toISOString(),
      })
      .eq("id", profile.id);
  }, [profile.id]);

  // Mulai tracking otomatis saat halaman petugas terbuka
  useEffect(() => {
    startTracking();
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [startTracking]);

  // Realtime subscriptions untuk permintaan lokasi dari admin, peer online, radar, dan TMA
  useEffect(() => {
    const supabase = supabaseRef.current;

    const channel = supabase
      .channel(`petugas-live-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${profile.id}`,
        },
        (payload) => {
          const updated = payload.new as Profile;
          setProfile(updated);
          if (
            updated.location_requested_at &&
            updated.location_requested_at !== lastLocationRequestRef.current
          ) {
            lastLocationRequestRef.current = updated.location_requested_at;
            if (typeof navigator !== "undefined" && "geolocation" in navigator) {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  setGpsStatus("aktif");
                  void pushGpsPoint(
                    pos.coords.latitude,
                    pos.coords.longitude,
                    pos.coords.speed,
                    true
                  );
                },
                () => {},
                { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
              );
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
        },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const updated = payload.new as Profile;
          if (updated.id === profile.id || updated.role !== "petugas") return;
          setPeers((prev) => {
            const idx = prev.findIndex((p) => p.profile.id === updated.id);
            if (idx === -1) {
              return [{ profile: updated, latestLocation: null }, ...prev];
            }
            const next = [...prev];
            next[idx] = { ...next[idx], profile: updated };
            return next;
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "lokasi_petugas",
        },
        (payload) => {
          const loc = payload.new as LokasiPetugas;
          if (loc.petugas_id === profile.id) return;
          setPeers((prev) => {
            const idx = prev.findIndex((p) => p.profile.id === loc.petugas_id);
            if (idx === -1) return prev;
            const next = [...prev];
            next[idx] = { ...next[idx], latestLocation: loc };
            return next;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "zona_risiko" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            setRadarZones((prev) => [payload.new as ZonaRisiko, ...prev]);
          } else if (payload.eventType === "UPDATE") {
            const z = payload.new as ZonaRisiko;
            setRadarZones((prev) => prev.map((x) => (x.id === z.id ? z : x)));
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setRadarZones((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tma_banjir" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            setTmaList((prev) => [...prev, payload.new as TmaBanjir]);
          } else if (payload.eventType === "UPDATE") {
            const t = payload.new as TmaBanjir;
            setTmaList((prev) => prev.map((x) => (x.id === t.id ? t : x)));
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setTmaList((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile.id, pushGpsPoint]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await stopTracking();
      await supabaseRef.current.auth.signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const onlinePeers = peers.filter((p) => p.profile.is_online);

  return (
    <div className="flex h-screen flex-col bg-[#090b0f] text-zinc-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/90 px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <div className="hidden h-6 w-px bg-zinc-800 sm:block" />
          <div className="hidden sm:block">
            <div className="text-xs font-semibold text-zinc-100">
              {profile.nama_lengkap}
            </div>
            <div className="text-[11px] text-zinc-400">
              Unit {profile.unit_tim}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              isOnDuty && gpsStatus === "aktif"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : isOnDuty
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                  : "border-zinc-700 bg-zinc-800 text-zinc-400"
            }`}
          >
            {isOnDuty ? (
              <Wifi className="h-3 w-3 animate-pulse" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {isOnDuty
              ? gpsStatus === "aktif"
                ? "GPS Aktif"
                : "Mencari GPS..."
              : "Offline"}
          </span>

          <button
            type="button"
            onClick={() => {
              if (isOnDuty) {
                void stopTracking();
              } else {
                startTracking();
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              isOnDuty
                ? "border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                : "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
            }`}
          >
            {isOnDuty ? (
              <>
                <Square className="h-3.5 w-3.5" />
                Stop Tugas
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Mulai Tugas
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {loggingOut ? "Keluar..." : "Logout"}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="flex w-full shrink-0 flex-col border-b border-zinc-800/90 bg-zinc-950/75 lg:w-80 lg:border-b-0 lg:border-r">
          <div className="grid grid-cols-3 gap-1 border-b border-zinc-800/90 p-2">
            <button
              type="button"
              onClick={() => setActiveTab("status")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeTab === "status"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Status
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("peers")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeTab === "peers"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Rekan ({onlinePeers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("tma")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeTab === "tma"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              TMA ({tmaList.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {activeTab === "status" && (
              <>
                {errorMsg && (
                  <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                    {errorMsg}
                  </div>
                )}

                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-300">
                      Telemetri GPS Real-Time
                    </span>
                    <Radio className="h-4 w-4 text-emerald-400" />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-zinc-950/80 p-2">
                      <div className="text-[10px] text-zinc-500">Latitude</div>
                      <div className="font-mono font-semibold text-zinc-100">
                        {latitude !== null ? latitude.toFixed(6) : "—"}
                      </div>
                    </div>
                    <div className="rounded-lg bg-zinc-950/80 p-2">
                      <div className="text-[10px] text-zinc-500">Longitude</div>
                      <div className="font-mono font-semibold text-zinc-100">
                        {longitude !== null ? longitude.toFixed(6) : "—"}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-zinc-950/80 px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <Gauge className="h-3.5 w-3.5 text-sky-400" />
                      Kecepatan
                    </span>
                    <span className="font-mono font-bold text-zinc-100">
                      {speedKmh.toFixed(1)} km/jam
                    </span>
                  </div>

                  <div className="text-[11px] text-zinc-400">
                    Update terakhir:{" "}
                    {lastSentAt
                      ? new Intl.DateTimeFormat("id-ID", {
                          timeStyle: "medium",
                          timeZone: "Asia/Jakarta",
                        }).format(new Date(lastSentAt)) + " WIB"
                      : "Menunggu sinyal GPS..."}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFocusTrigger((n) => n + 1)}
                    disabled={latitude === null}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <LocateFixed className="h-3.5 w-3.5 text-sky-400" />
                    Lokasi Saya
                  </button>
                  <button
                    type="button"
                    onClick={() => setJakartaTrigger((n) => n + 1)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-emerald-400" />
                    DKI Jakarta
                  </button>
                </div>
              </>
            )}

            {activeTab === "peers" && (
              <div className="space-y-2">
                {onlinePeers.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-400">
                    Belum ada rekan petugas lain yang sedang online.
                  </div>
                ) : (
                  onlinePeers.map(({ profile: p, latestLocation }) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-zinc-100">
                          {p.nama_lengkap}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {p.unit_tim} •{" "}
                          {latestLocation
                            ? `${latestLocation.kecepatan_kmh.toFixed(1)} km/j`
                            : "Menunggu GPS"}
                        </div>
                      </div>
                      {latestLocation && (
                        <button
                          type="button"
                          onClick={() =>
                            setPeerFocusTarget({
                              lat: latestLocation.latitude,
                              lng: latestLocation.longitude,
                              seq: Date.now(),
                            })
                          }
                          className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                        >
                          <Navigation className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === "tma" && <TmaLivePanel tmaList={tmaList} compact />}
          </div>
        </aside>

        {/* Map Area */}
        <main className="relative flex-1 min-h-[380px]">
          <div className="absolute right-3 top-3 z-[400] flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-1.5 shadow-xl backdrop-blur">
            <button
              type="button"
              onClick={() => setShowRiskLayer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                showRiskLayer
                  ? "bg-red-500/20 text-red-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Layers className="h-3 w-3" />
              Risiko
            </button>
            <button
              type="button"
              onClick={() => setShowRadarLayer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                showRadarLayer
                  ? "bg-amber-500/20 text-amber-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3 w-3" />
              Radar
            </button>
            <button
              type="button"
              onClick={() => setShowPeersLayer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                showPeersLayer
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <MapPin className="h-3 w-3" />
              Rekan
            </button>
            <div className="h-4 w-px bg-zinc-800" />
            <div className="flex items-center gap-1">
              <Globe className="h-3 w-3 text-zinc-400" />
              {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBasemap(id)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    basemap === id
                      ? "bg-zinc-200 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {BASEMAPS[id].label}
                </button>
              ))}
            </div>
          </div>

          <PetugasMiniMap
            latitude={latitude}
            longitude={longitude}
            speedKmh={speedKmh}
            namaLengkap={profile.nama_lengkap}
            unitTim={profile.unit_tim}
            isOnDuty={isOnDuty}
            showRiskLayer={showRiskLayer}
            showRadarLayer={showRadarLayer}
            showPeersLayer={showPeersLayer}
            radarZones={radarZones}
            peers={peers}
            basemap={basemap}
            focusTrigger={focusTrigger}
            jakartaTrigger={jakartaTrigger}
            peerFocusTarget={peerFocusTarget}
          />
        </main>
      </div>
    </div>
  );
}
