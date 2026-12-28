"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Compass,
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
  RotateCcw,
  RotateCw,
  Square,
  Users,
  Waves,
  Wifi,
  WifiOff,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import { isOfficerSessionActive } from "@/components/maps/officerIcon";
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

const PetugasMiniMap = dynamic(() => import("@/components/maps/PetugasMiniMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-xs text-zinc-400">
      Memuat Peta Resiko Banjir DKI Jakarta...
    </div>
  ),
});

const MIN_SEND_INTERVAL_MS = 2500;
const MIN_MOVE_METERS = 5;
const HISTORY_INSERT_MOVE_METERS = 25;
const MAX_ACCURACY_METERS = 50;
const HEARTBEAT_REFRESH_MS = 30000;

type GpsStatus = "mencari" | "aktif" | "ditolak" | "error" | "tidak_didukung";

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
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
  const [radarZones, setRadarZones] = useState<ZonaRisiko[]>(initialRadarZones);
  const [tmaList, setTmaList] = useState<TmaBanjir[]>(initialTmaList);

  const [basemap, setBasemap] = useState<BasemapId>("dark");
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showPeersLayer, setShowPeersLayer] = useState(true);
  const [is3D, setIs3D] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateTrigger, setRotateTrigger] = useState<{ delta: number; seq: number } | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [jakartaTrigger, setJakartaTrigger] = useState(0);
  const [peerFocusTarget, setPeerFocusTarget] = useState<PeerFocusTarget | null>(null);
  const [activeTab, setActiveTab] = useState<"status" | "peers" | "tma">("status");
  const [loggingOut, setLoggingOut] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const lastSendTimeRef = useRef<number>(0);
  const lastHeartbeatTimeRef = useRef<number>(0);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastHistoryCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastBearingRef = useRef<number>(0);
  const lastLocationRequestRef = useRef<string | null>(initialProfile.location_requested_at ?? null);

  const acquireWakeLock = useCallback(async () => {
    try {
      if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      }
    } catch {
      // Wake Lock tidak didukung atau ditolak oleh OS/battery saver
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      wakeLockRef.current = null;
    }
  }, []);

  const pushGpsPoint = useCallback(
    async (pos: GeolocationPosition, force = false) => {
      const { latitude: lat, longitude: lng, speed, heading, accuracy } = pos.coords;

      // Filter anti-jitter: tolak titik GPS jika akurasi > 50 meter
      if (Number.isFinite(accuracy) && accuracy > MAX_ACCURACY_METERS) {
        return;
      }

      const now = Date.now();
      const prev = lastSentCoordsRef.current;
      const moved = prev ? distanceMeters(prev.lat, prev.lng, lat, lng) : Infinity;

      // Jika petugas diam (< 5m) dan bukan force, jangan kirim koordinat noise; cukup heartbeat ringan
      if (!force && moved < MIN_MOVE_METERS) {
        if (now - lastHeartbeatTimeRef.current >= HEARTBEAT_REFRESH_MS) {
          lastHeartbeatTimeRef.current = now;
          const hbIso = new Date().toISOString();
          const supabase = supabaseRef.current;
          await Promise.all([
            supabase.from("profiles").update({ is_online: true, last_seen: hbIso }).eq("id", profile.id),
            prev
              ? supabase
                  .from("officer_live_positions")
                  .update({ updated_at: hbIso })
                  .eq("petugas_id", profile.id)
              : Promise.resolve(),
          ]);
          setLastSentAt(hbIso);
        }
        return;
      }

      if (!force && now - lastSendTimeRef.current < MIN_SEND_INTERVAL_MS) {
        return;
      }

      let nextBearing = lastBearingRef.current;
      if (
        heading !== null &&
        Number.isFinite(heading) &&
        speed !== null &&
        Number.isFinite(speed) &&
        speed > 0.8
      ) {
        nextBearing = ((heading % 360) + 360) % 360;
      } else if (prev && moved >= MIN_MOVE_METERS) {
        nextBearing = calculateBearing(prev.lat, prev.lng, lat, lng);
      }

      lastSendTimeRef.current = now;
      lastHeartbeatTimeRef.current = now;
      lastSentCoordsRef.current = { lat, lng };
      lastBearingRef.current = nextBearing;

      const kmh =
        speed !== null && Number.isFinite(speed) && speed >= 0
          ? Number((speed * 3.6).toFixed(1))
          : 0;
      const cleanAccuracy = Number.isFinite(accuracy) ? Number(accuracy.toFixed(1)) : null;

      setLatitude(lat);
      setLongitude(lng);
      setSpeedKmh(kmh);

      const nowIso = new Date().toISOString();
      const supabase = supabaseRef.current;

      const lastHist = lastHistoryCoordsRef.current;
      const histMoved = lastHist ? distanceMeters(lastHist.lat, lastHist.lng, lat, lng) : Infinity;
      const shouldInsertHistory = histMoved >= HISTORY_INSERT_MOVE_METERS;

      const writes: PromiseLike<unknown>[] = [
        supabase.from("officer_live_positions").upsert(
          {
            petugas_id: profile.id,
            latitude: lat,
            longitude: lng,
            kecepatan_kmh: kmh,
            bearing: Number(nextBearing.toFixed(1)),
            accuracy: cleanAccuracy,
            updated_at: nowIso,
          },
          { onConflict: "petugas_id" }
        ),
        supabase.from("profiles").update({ is_online: true, last_seen: nowIso }).eq("id", profile.id),
      ];

      if (shouldInsertHistory) {
        lastHistoryCoordsRef.current = { lat, lng };
        writes.push(
          supabase.from("lokasi_petugas").insert({
            petugas_id: profile.id,
            latitude: lat,
            longitude: lng,
            kecepatan_kmh: kmh,
            bearing: Number(nextBearing.toFixed(1)),
            accuracy: cleanAccuracy,
            updated_at: nowIso,
          })
        );
      }

      await Promise.all(writes);
      setLastSentAt(nowIso);
      setErrorMsg(null);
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
    void acquireWakeLock();

    // Langsung ambil koordinat awal saat login tanpa perlu klik tombol
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsStatus("aktif");
        void pushGpsPoint(pos, true);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsStatus("aktif");
        void pushGpsPoint(pos);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus("ditolak");
          setErrorMsg("Izin lokasi ditolak. Aktifkan izin GPS di pengaturan browser.");
        } else {
          setGpsStatus("error");
          setErrorMsg(`Gagal membaca GPS: ${err.message}`);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [acquireWakeLock, pushGpsPoint]);

  const stopTracking = useCallback(async () => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    await releaseWakeLock();
    setIsOnDuty(false);
    await supabaseRef.current
      .from("profiles")
      .update({ is_online: false, last_seen: new Date().toISOString() })
      .eq("id", profile.id);
  }, [profile.id, releaseWakeLock]);

  useEffect(() => {
    startTracking();
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      void releaseWakeLock();
    };
  }, [releaseWakeLock, startTracking]);

  // Heartbeat GPS tiap 8 detik + recovery saat layar kembali menyala (visibilitychange)
  useEffect(() => {
    if (!isOnDuty) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
        if (typeof navigator !== "undefined" && "geolocation" in navigator) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setGpsStatus("aktif");
              void pushGpsPoint(pos, true);
            },
            () => {},
            { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
          );
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    const heartbeat = setInterval(() => {
      if (typeof navigator !== "undefined" && "geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setGpsStatus("aktif");
            void pushGpsPoint(pos);
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
        );
      }
    }, 8000);

    return () => {
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [acquireWakeLock, isOnDuty, pushGpsPoint]);

  useEffect(() => {
    const supabase = supabaseRef.current;

    const channel = supabase
      .channel(`petugas-live-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${profile.id}` },
        (payload) => {
          const updated = payload.new as Profile;
          setProfile(updated);
          if (updated.location_requested_at && updated.location_requested_at !== lastLocationRequestRef.current) {
            lastLocationRequestRef.current = updated.location_requested_at;
            if (typeof navigator !== "undefined" && "geolocation" in navigator) {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  setGpsStatus("aktif");
                  void pushGpsPoint(pos, true);
                },
                () => {},
                { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
              );
            }
          }
        }
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        const updated = payload.new as Profile;
        if (updated.id === profile.id || updated.role !== "petugas") return;
        setPeers((prev) => {
          const idx = prev.findIndex((p) => p.profile.id === updated.id);
          if (idx === -1) return [{ profile: updated, latestLocation: null }, ...prev];
          const next = [...prev];
          next[idx] = { ...next[idx], profile: updated };
          return next;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "officer_live_positions" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        const loc = payload.new as LokasiPetugas;
        if (loc.petugas_id === profile.id) return;
        setPeers((prev) => {
          const idx = prev.findIndex((p) => p.profile.id === loc.petugas_id);
          if (idx === -1) return prev;
          const next = [...prev];
          next[idx] = { ...next[idx], latestLocation: loc };
          return next;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "zona_risiko" }, (payload) => {
        if (payload.eventType === "INSERT") {
          setRadarZones((prev) => [payload.new as ZonaRisiko, ...prev]);
        } else if (payload.eventType === "UPDATE") {
          const z = payload.new as ZonaRisiko;
          setRadarZones((prev) => prev.map((x) => (x.id === z.id ? z : x)));
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setRadarZones((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "tma_banjir" }, (payload) => {
        if (payload.eventType === "INSERT") {
          setTmaList((prev) => [...prev, payload.new as TmaBanjir]);
        } else if (payload.eventType === "UPDATE") {
          const t = payload.new as TmaBanjir;
          setTmaList((prev) => prev.map((x) => (x.id === t.id ? t : x)));
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setTmaList((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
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

  const onlinePeers = peers.filter(({ profile: p, latestLocation }) =>
    isOfficerSessionActive(p.is_online, p.last_seen, latestLocation?.updated_at)
  );

  return (
    <div className="flex h-dvh flex-col bg-[#090b0f] text-zinc-100">
      <header className="flex items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/95 px-3 py-2.5 backdrop-blur-md sm:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="sm" />
          <div className="hidden h-6 w-px bg-zinc-800 md:block" />
          <div className="hidden md:block truncate">
            <div className="truncate text-xs font-semibold text-zinc-100">{profile.nama_lengkap}</div>
            <div className="text-[11px] text-zinc-400">Unit {profile.unit_tim}</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isOnDuty && gpsStatus === "aktif" ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" : isOnDuty ? "border-amber-500/40 bg-amber-500/15 text-amber-300" : "border-zinc-700 bg-zinc-800 text-zinc-400"}`}>
            {isOnDuty ? <Wifi className="h-3 w-3 animate-pulse" /> : <WifiOff className="h-3 w-3" />}
            <span className="hidden sm:inline">{isOnDuty ? (gpsStatus === "aktif" ? "GPS Aktif" : "Mencari GPS...") : "Offline"}</span>
          </span>
          <button
            type="button"
            onClick={() => { if (isOnDuty) void stopTracking(); else startTracking(); }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${isOnDuty ? "border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25" : "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"}`}
          >
            {isOnDuty ? <><Square className="h-3.5 w-3.5" />Stop</> : <><Play className="h-3.5 w-3.5" />Mulai</>}
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50 sm:px-3"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{loggingOut ? "Keluar..." : "Logout"}</span>
          </button>
        </div>
      </header>

      {/* Main Content: Peta di atas pada mobile (order-1), di kanan pada desktop (lg:order-2) */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="relative order-1 h-[46vh] min-h-[280px] w-full shrink-0 border-b border-zinc-800/90 lg:order-2 lg:h-full lg:flex-1 lg:border-b-0">
          <div className="absolute right-2.5 top-2.5 z-[400] flex max-w-[calc(100%-3.5rem)] flex-wrap items-center gap-1 rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-1.5 shadow-xl backdrop-blur-md">
            <button type="button" onClick={() => setShowRiskLayer((v) => !v)} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${showRiskLayer ? "bg-red-500/20 text-red-300" : "text-zinc-400 hover:text-zinc-200"}`}>
              <Layers className="h-3 w-3" />Risiko
            </button>
            <button type="button" onClick={() => setShowRadarLayer((v) => !v)} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${showRadarLayer ? "bg-amber-500/20 text-amber-300" : "text-zinc-400 hover:text-zinc-200"}`}>
              <Radar className="h-3 w-3" />Radar
            </button>
            <button type="button" onClick={() => setShowPeersLayer((v) => !v)} className={`btn-tactile inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${showPeersLayer ? "bg-emerald-500/20 text-emerald-300" : "text-zinc-400 hover:text-zinc-200"}`}>
              <MapPin className="h-3 w-3" />Rekan
            </button>
            <div className="h-4 w-px bg-zinc-800" />
            <div className="flex items-center gap-1">
              <Globe className="hidden h-3 w-3 text-zinc-400 sm:block" />
              {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
                <button key={id} type="button" onClick={() => setBasemap(id)} className={`btn-tactile cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium ${basemap === id ? "bg-sky-500 text-zinc-950 font-semibold shadow-sm" : "text-zinc-400 hover:text-zinc-200"}`}>
                  {BASEMAPS[id].label}
                </button>
              ))}
            </div>
            <div className="h-4 w-px bg-zinc-800" />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setAutoRotate(false);
                  setIs3D((v) => !v);
                }}
                className={`btn-tactile cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold ${
                  is3D
                    ? "bg-sky-500 text-zinc-950 shadow-sm"
                    : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                }`}
                title="Ubah tampilan 3D / 2D"
              >
                {is3D ? "3D" : "2D"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoRotate(false);
                  setRotateTrigger({ delta: -35, seq: Date.now() });
                }}
                className="btn-tactile cursor-pointer rounded-md p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                title="Putar Kiri"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoRotate(false);
                  setRotateTrigger({ delta: 35, seq: Date.now() });
                }}
                className="btn-tactile cursor-pointer rounded-md p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                title="Putar Kanan"
              >
                <RotateCw className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoRotate((prev) => {
                    const next = !prev;
                    if (next && !is3D) setIs3D(true);
                    return next;
                  });
                }}
                className={`btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                  autoRotate
                    ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                    : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
                }`}
                title="Putar otomatis 360°"
              >
                <Compass className={`h-3 w-3 ${autoRotate ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">360°</span>
              </button>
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
            is3D={is3D}
            autoRotate={autoRotate}
            rotateTrigger={rotateTrigger}
            onAutoRotateChange={setAutoRotate}
          />
        </main>

        <aside className="order-2 flex min-h-0 w-full flex-1 flex-col bg-zinc-950/90 lg:order-1 lg:w-80 lg:flex-none lg:border-r lg:border-zinc-800/90">
          <div role="tablist" aria-label="Menu Petugas" className="grid grid-cols-3 gap-1.5 border-b border-zinc-800/90 p-2.5">
            <button type="button" role="tab" aria-selected={activeTab === "status"} onClick={() => setActiveTab("status")} className={`btn-tactile flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${activeTab === "status" ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-sm" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"}`}>
              <Activity className="h-3.5 w-3.5" />Status
            </button>
            <button type="button" role="tab" aria-selected={activeTab === "peers"} onClick={() => setActiveTab("peers")} className={`btn-tactile flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${activeTab === "peers" ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-sm" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"}`}>
              <Users className="h-3.5 w-3.5" />Rekan ({onlinePeers.length})
            </button>
            <button type="button" role="tab" aria-selected={activeTab === "tma"} onClick={() => setActiveTab("tma")} className={`btn-tactile flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${activeTab === "tma" ? "border border-sky-500/40 bg-sky-500/15 text-sky-300 shadow-sm" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"}`}>
              <Waves className="h-3.5 w-3.5" />TMA ({tmaList.length})
            </button>
          </div>
          <div key={activeTab} className="panel-enter thin-scroll flex-1 overflow-y-auto p-3 space-y-3">
            {activeTab === "status" && (
              <>
                {errorMsg && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">{errorMsg}</div>}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/65 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200">{profile.nama_lengkap} • {profile.unit_tim}</span>
                    <Radio className="h-4 w-4 text-emerald-400 animate-pulse" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-zinc-950/80 p-2.5">
                      <div className="text-[10px] text-zinc-500">Latitude</div>
                      <div className="font-mono font-semibold text-zinc-100">{latitude !== null ? latitude.toFixed(6) : "—"}</div>
                    </div>
                    <div className="rounded-xl bg-zinc-950/80 p-2.5">
                      <div className="text-[10px] text-zinc-500">Longitude</div>
                      <div className="font-mono font-semibold text-zinc-100">{longitude !== null ? longitude.toFixed(6) : "—"}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-zinc-950/80 px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 text-zinc-400"><Gauge className="h-3.5 w-3.5 text-sky-400" />Kecepatan</span>
                    <span className="font-mono font-bold text-zinc-100">{speedKmh.toFixed(1)} km/jam</span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Update terakhir: {lastSentAt ? new Intl.DateTimeFormat("id-ID", { timeStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(lastSentAt)) + " WIB" : "Menunggu sinyal GPS..."}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setFocusTrigger((n) => n + 1)} disabled={latitude === null} className="btn-tactile flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40">
                    <LocateFixed className="h-3.5 w-3.5 text-sky-400" />Lokasi Saya
                  </button>
                  <button type="button" onClick={() => setJakartaTrigger((n) => n + 1)} className="btn-tactile flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800">
                    <Crosshair className="h-3.5 w-3.5 text-emerald-400" />DKI Jakarta
                  </button>
                </div>
              </>
            )}
            {activeTab === "peers" && (
              <div className="space-y-2">
                {onlinePeers.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-400">Belum ada rekan petugas lain yang sedang online.</div>
                ) : (
                  onlinePeers.map(({ profile: p, latestLocation }) => (
                    <div key={p.id} className="card-interactive flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900/65 p-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-zinc-100">{p.nama_lengkap}</div>
                        <div className="text-[11px] text-zinc-400">{p.unit_tim} • {latestLocation ? `${latestLocation.kecepatan_kmh.toFixed(1)} km/j` : "Menunggu GPS"}</div>
                      </div>
                      {latestLocation && (
                        <button type="button" onClick={() => setPeerFocusTarget({ lat: latestLocation.latitude, lng: latestLocation.longitude, seq: Date.now() })} className="btn-tactile rounded-xl border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20">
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
      </div>
    </div>
  );
}
