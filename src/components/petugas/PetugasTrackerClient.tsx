"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import { animate, stagger } from "animejs";
import {
  Building2,
  ChevronDown,
  Compass,
  Crosshair,
  Flag,
  Flame,
  Gauge,
  Globe,
  Layers,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Play,
  Radar,
  RotateCcw,
  RotateCw,
  Route,
  Square,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import { isOfficerSessionActive } from "@/components/maps/officerIcon";
import type { PeerFocusTarget } from "@/components/maps/PetugasMiniMap";
import { createClient } from "@/lib/supabase/client";
import type {
  JalurEvakuasi,
  JalurPipaGas,
  KegiatanPloting,
  LokasiPetugas,
  OfficerTrackingState,
  PlotingItem,
  Profile,
  TitikRujukan,
  ZonaRisiko,
} from "@/types/database";

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
  "BackgroundGeolocation"
);

const PetugasMiniMap = dynamic(() => import("@/components/maps/PetugasMiniMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#090b0f] text-xs text-zinc-400">
      Memuat Peta Live SiagaGIS DKI Jakarta...
    </div>
  ),
});

const MIN_SEND_INTERVAL_MS = 2500;
const MIN_MOVE_METERS = 5;
const HISTORY_INSERT_MOVE_METERS = 25;
const MAX_ACCURACY_METERS = 50;
const HEARTBEAT_REFRESH_MS = 30000;

type GpsStatus = "mencari" | "aktif" | "berhenti" | "ditolak" | "error" | "tidak_didukung";

interface NormalizedGpsSample {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
}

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

function tapScale(el: HTMLElement | null) {
  if (!el) return;
  animate(el, {
    scale: [0.94, 1],
    duration: 160,
    ease: "outCubic",
  });
}

interface PetugasTrackerClientProps {
  initialProfile: Profile;
  initialRadarZones: ZonaRisiko[];
  initialPeers: OfficerTrackingState[];
  initialTitikRujukan: TitikRujukan[];
  initialKegiatanList: KegiatanPloting[];
  initialPlotingItems: PlotingItem[];
  initialJalurEvakuasi: JalurEvakuasi[];
  initialJalurPipaGas?: JalurPipaGas[];
}

export default function PetugasTrackerClient({
  initialProfile,
  initialRadarZones,
  initialPeers,
  initialTitikRujukan,
  initialKegiatanList,
  initialPlotingItems,
  initialJalurEvakuasi,
  initialJalurPipaGas = [],
}: PetugasTrackerClientProps) {
  const router = useRouter();
  const supabaseRef = useRef(createClient());

  const headerRef = useRef<HTMLElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const quickBarRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const peersDrawerRef = useRef<HTMLDivElement | null>(null);
  const basemapMenuRef = useRef<HTMLDivElement | null>(null);

  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [isOnDuty, setIsOnDuty] = useState<boolean>(initialProfile.is_online);
  const [isNativeApp, setIsNativeApp] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("mencari");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [speedKmh, setSpeedKmh] = useState<number>(0);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [peers, setPeers] = useState<OfficerTrackingState[]>(initialPeers);
  const [radarZones, setRadarZones] = useState<ZonaRisiko[]>(initialRadarZones);
  const [titikRujukan, setTitikRujukan] = useState<TitikRujukan[]>(initialTitikRujukan);
  const [kegiatanList, setKegiatanList] = useState<KegiatanPloting[]>(initialKegiatanList);
  const [plotingItems, setPlotingItems] = useState<PlotingItem[]>(initialPlotingItems);
  const [jalurEvakuasiList, setJalurEvakuasiList] = useState<JalurEvakuasi[]>(
    initialJalurEvakuasi
  );
  const [jalurPipaGasList, setJalurPipaGasList] = useState<JalurPipaGas[]>(
    initialJalurPipaGas
  );

  const publishedKegiatanIds = useMemo(
    () =>
      new Set(
        kegiatanList
          .filter((k) => Boolean(k.is_published_to_petugas))
          .map((k) => k.id)
      ),
    [kegiatanList]
  );

  const activePlotingItems = useMemo(() => {
    if (publishedKegiatanIds.size === 0) return [];
    return plotingItems.filter((item) =>
      publishedKegiatanIds.has(item.kegiatan_id)
    );
  }, [plotingItems, publishedKegiatanIds]);

  const activeJalurEvakuasi = useMemo(() => {
    return jalurEvakuasiList.filter(
      (j) => !j.kegiatan_id || publishedKegiatanIds.has(j.kegiatan_id)
    );
  }, [jalurEvakuasiList, publishedKegiatanIds]);

  const [basemap, setBasemap] = useState<BasemapId>("esri_gis");
  const [basemapMenuOpen, setBasemapMenuOpen] = useState(false);
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showPeersLayer, setShowPeersLayer] = useState(true);
  const [showPlotingLayer, setShowPlotingLayer] = useState(true);
  const [showEvacuationLayer, setShowEvacuationLayer] = useState(true);
  const [showRujukanLayer, setShowRujukanLayer] = useState(false);
  const [showGasPipelineLayer, setShowGasPipelineLayer] = useState(false);
  const [showPeersDrawer, setShowPeersDrawer] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateTrigger, setRotateTrigger] = useState<{ delta: number; seq: number } | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [jakartaTrigger, setJakartaTrigger] = useState(0);
  const [peerFocusTarget, setPeerFocusTarget] = useState<PeerFocusTarget | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const bgWatcherIdRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const lastSendTimeRef = useRef<number>(0);
  const lastHeartbeatTimeRef = useRef<number>(0);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastHistoryCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastBearingRef = useRef<number>(0);
  const lastLocationRequestRef = useRef<string | null>(initialProfile.location_requested_at ?? null);

  // Stagger entrance GPU-accelerated (transform & opacity saja) saat halaman dibuka
  useEffect(() => {
    const targets = [
      headerRef.current,
      toolbarRef.current,
      quickBarRef.current,
      footerRef.current,
    ].filter((el): el is HTMLElement => el !== null);

    if (targets.length === 0) return;

    const anim = animate(targets, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 360,
      delay: stagger(55),
      ease: "outCubic",
    });

    return () => {
      anim.pause();
    };
  }, []);

  // Animasi buka drawer rekan (transform & opacity)
  useEffect(() => {
    if (!showPeersDrawer || !peersDrawerRef.current) return;
    animate(peersDrawerRef.current, {
      opacity: [0, 1],
      translateY: [12, 0],
      scale: [0.97, 1],
      duration: 220,
      ease: "outCubic",
    });
  }, [showPeersDrawer]);

  // Animasi buka dropdown basemap (transform & opacity)
  useEffect(() => {
    if (!basemapMenuOpen || !basemapMenuRef.current) return;
    animate(basemapMenuRef.current, {
      opacity: [0, 1],
      translateY: [-6, 0],
      scale: [0.96, 1],
      duration: 180,
      ease: "outCubic",
    });
  }, [basemapMenuOpen]);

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
    async (sample: NormalizedGpsSample, force = false) => {
      const { latitude: lat, longitude: lng, speed, heading, accuracy } = sample;

      if (Number.isFinite(accuracy)) {
        setAccuracyMeters(Math.round(accuracy));
      }

      // Filter anti-jitter: tolak titik GPS jika akurasi > 50 meter
      if (Number.isFinite(accuracy) && accuracy > MAX_ACCURACY_METERS) {
        return;
      }

      const now = Date.now();
      const prev = lastSentCoordsRef.current;
      const moved = prev ? distanceMeters(prev.lat, prev.lng, lat, lng) : Infinity;

      // Jika petugas diam (< 5m) dan bukan force, kirim heartbeat ringan untuk menjaga status online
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

  const clearAllWatchers = useCallback(async () => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (bgWatcherIdRef.current !== null) {
      const id = bgWatcherIdRef.current;
      bgWatcherIdRef.current = null;
      try {
        await BackgroundGeolocation.removeWatcher({ id });
      } catch {
        // Abaikan jika watcher sudah dilepas oleh OS
      }
    }
  }, []);

  const startTracking = useCallback(async () => {
    setErrorMsg(null);
    setGpsStatus("mencari");
    setIsOnDuty(true);

    const native = Capacitor.isNativePlatform();
    setIsNativeApp(native);

    await clearAllWatchers();

    if (native) {
      try {
        const watcherId = await BackgroundGeolocation.addWatcher(
          {
            backgroundTitle: "SiagaGIS — Pelacakan Aktif",
            backgroundMessage: "Mengirim lokasi petugas ke pusat komando",
            requestPermissions: true,
            stale: false,
            distanceFilter: 0,
          },
          (location, error) => {
            if (error) {
              if (error.code === "NOT_AUTHORIZED") {
                setGpsStatus("ditolak");
                setErrorMsg(
                  "Izin lokasi ditolak. Aktifkan izin lokasi 'Selalu Izinkan' di pengaturan Android."
                );
              } else {
                setGpsStatus("error");
                setErrorMsg(`Gagal membaca GPS: ${error.message}`);
              }
              return;
            }
            if (!location) return;
            setGpsStatus("aktif");
            void pushGpsPoint({
              latitude: location.latitude,
              longitude: location.longitude,
              accuracy: location.accuracy,
              speed: location.speed,
              heading: location.bearing,
            });
          }
        );
        bgWatcherIdRef.current = watcherId;
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Gagal memulai layanan lokasi Android";
        setGpsStatus("error");
        setErrorMsg(msg);
        return;
      }
    }

    // Fallback Browser Web: gunakan navigator.geolocation + Screen Wake Lock
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("tidak_didukung");
      setErrorMsg("Perangkat/browser tidak mendukung GPS Geolocation.");
      return;
    }

    void acquireWakeLock();

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsStatus("aktif");
        void pushGpsPoint(
          {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            speed: pos.coords.speed,
            heading: pos.coords.heading,
          },
          true
        );
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsStatus("aktif");
        void pushGpsPoint({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
        });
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
  }, [acquireWakeLock, clearAllWatchers, pushGpsPoint]);

  const stopTracking = useCallback(async () => {
    await clearAllWatchers();
    await releaseWakeLock();
    setIsOnDuty(false);
    setGpsStatus("berhenti");
    await supabaseRef.current
      .from("profiles")
      .update({ is_online: false, last_seen: new Date().toISOString() })
      .eq("id", profile.id);
  }, [clearAllWatchers, profile.id, releaseWakeLock]);

  useEffect(() => {
    void startTracking();
    return () => {
      void clearAllWatchers();
      void releaseWakeLock();
    };
  }, [clearAllWatchers, releaseWakeLock, startTracking]);

  // Web-only: Heartbeat GPS tiap 8 detik + recovery saat layar kembali menyala
  useEffect(() => {
    if (!isOnDuty || isNativeApp) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
        if (typeof navigator !== "undefined" && "geolocation" in navigator) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setGpsStatus("aktif");
              void pushGpsPoint(
                {
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                  accuracy: pos.coords.accuracy,
                  speed: pos.coords.speed,
                  heading: pos.coords.heading,
                },
                true
              );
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
            void pushGpsPoint({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              speed: pos.coords.speed,
              heading: pos.coords.heading,
            });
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
  }, [acquireWakeLock, isNativeApp, isOnDuty, pushGpsPoint]);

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
                    {
                      latitude: pos.coords.latitude,
                      longitude: pos.coords.longitude,
                      accuracy: pos.coords.accuracy,
                      speed: pos.coords.speed,
                      heading: pos.coords.heading,
                    },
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
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
          const z = payload.new as ZonaRisiko;
          if (!z.is_published_to_petugas) {
            setRadarZones((prev) => prev.filter((x) => x.id !== z.id));
            return;
          }
          setRadarZones((prev) => {
            const exists = prev.some((x) => x.id === z.id);
            return exists
              ? prev.map((x) => (x.id === z.id ? z : x))
              : [z, ...prev];
          });
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setRadarZones((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "titik_rujukan" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const row = payload.new as TitikRujukan;
          if (!row.is_valid_coord || (row.kategori !== "rs_pemerintah" && row.kategori !== "rs_swasta")) {
            return;
          }
          setTitikRujukan((prev) => [row, ...prev.filter((x) => x.id !== row.id)]);
        } else if (payload.eventType === "UPDATE") {
          const row = payload.new as TitikRujukan;
          setTitikRujukan((prev) => {
            if (!row.is_valid_coord || (row.kategori !== "rs_pemerintah" && row.kategori !== "rs_swasta")) {
              return prev.filter((x) => x.id !== row.id);
            }
            const exists = prev.some((x) => x.id === row.id);
            return exists ? prev.map((x) => (x.id === row.id ? row : x)) : [row, ...prev];
          });
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setTitikRujukan((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "kegiatan_ploting" }, (payload) => {
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
          const row = payload.new as KegiatanPloting;
          if (!row.is_published_to_petugas) {
            setKegiatanList((prev) => prev.filter((x) => x.id !== row.id));
            return;
          }
          setKegiatanList((prev) => {
            const exists = prev.some((x) => x.id === row.id);
            return exists
              ? prev.map((x) => (x.id === row.id ? row : x))
              : [row, ...prev];
          });
          // Ambil ulang child items/jalur agar kegiatan yang baru dipublish langsung terisi penuh
          void Promise.all([
            supabase.from("ploting_items").select("*").eq("kegiatan_id", row.id),
            supabase.from("jalur_evakuasi").select("*").eq("kegiatan_id", row.id),
          ]).then(([pRes, jRes]) => {
            if (pRes.data) {
              const incoming = pRes.data as PlotingItem[];
              setPlotingItems((prev) => [
                ...prev.filter((i) => i.kegiatan_id !== row.id),
                ...incoming,
              ]);
            }
            if (jRes.data) {
              const incoming = jRes.data as JalurEvakuasi[];
              setJalurEvakuasiList((prev) =>
                [
                  ...prev.filter((j) => j.kegiatan_id !== row.id),
                  ...incoming,
                ].sort((a, b) => a.urutan - b.urutan)
              );
            }
          });
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setKegiatanList((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "ploting_items" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const row = payload.new as PlotingItem;
          setPlotingItems((prev) => [...prev.filter((x) => x.id !== row.id), row]);
        } else if (payload.eventType === "UPDATE") {
          const row = payload.new as PlotingItem;
          setPlotingItems((prev) => prev.map((x) => (x.id === row.id ? row : x)));
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setPlotingItems((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "jalur_evakuasi" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const row = payload.new as JalurEvakuasi;
          setJalurEvakuasiList((prev) =>
            [...prev.filter((x) => x.id !== row.id), row].sort((a, b) => a.urutan - b.urutan)
          );
        } else if (payload.eventType === "UPDATE") {
          const row = payload.new as JalurEvakuasi;
          setJalurEvakuasiList((prev) =>
            prev
              .map((x) => (x.id === row.id ? row : x))
              .sort((a, b) => a.urutan - b.urutan)
          );
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setJalurEvakuasiList((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "jalur_pipa_gas" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const row = payload.new as JalurPipaGas;
          setJalurPipaGasList((prev) => [row, ...prev.filter((x) => x.id !== row.id)]);
        } else if (payload.eventType === "UPDATE") {
          const row = payload.new as JalurPipaGas;
          setJalurPipaGasList((prev) => prev.map((x) => (x.id === row.id ? row : x)));
        } else if (payload.eventType === "DELETE") {
          const oldRow = payload.old as { id: string };
          setJalurPipaGasList((prev) => prev.filter((x) => x.id !== oldRow.id));
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile.id, pushGpsPoint]);

  const handleLogout = async (target: HTMLElement) => {
    tapScale(target);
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

  const statusLabel = !isOnDuty
    ? "Berhenti"
    : gpsStatus === "aktif"
    ? "Aktif"
    : gpsStatus === "ditolak"
    ? "Izin Ditolak"
    : gpsStatus === "error"
    ? "Error GPS"
    : "Mencari GPS";

  const statusBadgeClass = !isOnDuty
    ? "border-zinc-700 bg-zinc-800 text-zinc-300"
    : gpsStatus === "aktif"
    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
    : gpsStatus === "ditolak" || gpsStatus === "error"
    ? "border-red-500/40 bg-red-500/15 text-red-300"
    : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  return (
    <div className="flex h-dvh flex-col bg-[#090b0f] text-zinc-100">
      {/* Compact Tactical Header with safe-area-inset-top */}
      <header
        ref={headerRef}
        className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-[#0d1118] px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandLogo size="sm" />
          <div className="h-5 w-px bg-zinc-800" />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-zinc-100">
              {profile.nama_lengkap}
            </div>
            <div className="truncate text-[11px] text-zinc-400">
              Unit {profile.unit_tim}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${statusBadgeClass}`}
          >
            {isOnDuty ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span>{statusLabel}</span>
          </span>
        </div>
      </header>

      {/* Dominant Map Viewport */}
      <main className="relative min-h-0 flex-1 bg-[#090b0f]">
        {/* Single-Row Scrollable Compact Toolbar */}
        <div
          ref={toolbarRef}
          className="absolute inset-x-2.5 top-2.5 z-[400] flex justify-end"
        >
          <div className="thin-scroll flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-zinc-800 bg-[#0d1118]/95 p-1 shadow-lg">
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowRiskLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showRiskLayer
                  ? "bg-red-500/20 text-red-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Risiko</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowRadarLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showRadarLayer
                  ? "bg-amber-500/20 text-amber-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              <span>Radar</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowPeersLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showPeersLayer
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>Rekan</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowPlotingLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showPlotingLayer
                  ? "bg-sky-500/20 text-sky-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Ploting</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowEvacuationLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showEvacuationLayer
                  ? "bg-rose-500/20 text-rose-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Route className="h-3.5 w-3.5" />
              <span>Evakuasi</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowRujukanLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showRujukanLayer
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>RS</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setShowGasPipelineLayer((v) => !v);
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                showGasPipelineLayer
                  ? "bg-yellow-500/20 text-yellow-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Pipa Gas</span>
            </button>

            <div className="h-4 w-px shrink-0 bg-zinc-800" />

            {/* Compact Basemap Dropdown Trigger */}
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setBasemapMenuOpen((v) => !v);
              }}
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300"
              title="Pilih gaya peta"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{BASEMAPS[basemap].label}</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            <div className="h-4 w-px shrink-0 bg-zinc-800" />

            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setAutoRotate(false);
                setIs3D((v) => !v);
              }}
              className={`min-h-[38px] shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                is3D
                  ? "bg-sky-500 text-zinc-950"
                  : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
              title="Ubah tampilan 3D / 2D"
            >
              {is3D ? "3D" : "2D"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setAutoRotate(false);
                setRotateTrigger({ delta: -35, seq: Date.now() });
              }}
              className="inline-flex min-h-[38px] min-w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              title="Putar Kiri"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setAutoRotate(false);
                setRotateTrigger({ delta: 35, seq: Date.now() });
              }}
              className="inline-flex min-h-[38px] min-w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              title="Putar Kanan"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                setAutoRotate((prev) => {
                  const next = !prev;
                  if (next && !is3D) setIs3D(true);
                  return next;
                });
              }}
              className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                autoRotate
                  ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
              title="Putar otomatis 360°"
            >
              <Compass className={`h-3.5 w-3.5 ${autoRotate ? "animate-spin" : ""}`} />
              <span>360°</span>
            </button>
          </div>
        </div>

        {/* Basemap Dropdown Menu */}
        {basemapMenuOpen && (
          <div
            ref={basemapMenuRef}
            className="thin-scroll absolute right-2.5 top-16 z-[420] max-h-[calc(100%-5rem)] w-48 overflow-y-auto rounded-xl border border-zinc-800 bg-[#0d1118]/95 p-1.5 shadow-xl"
          >
            {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={(e) => {
                  tapScale(e.currentTarget);
                  setBasemap(id);
                  setBasemapMenuOpen(false);
                }}
                className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold ${
                  basemap === id
                    ? "bg-sky-500 text-zinc-950"
                    : "text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                <span>{BASEMAPS[id].label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Quick Map Actions - Positioned at bottom-10 so it NEVER overlaps MapLibre © OpenStreetMap attribution */}
        <div
          ref={quickBarRef}
          className="absolute bottom-10 left-2.5 z-[400] flex max-w-[calc(100%-4.5rem)] flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={(e) => {
              tapScale(e.currentTarget);
              setFocusTrigger((n) => n + 1);
            }}
            disabled={latitude === null}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0d1118] px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 disabled:opacity-40"
          >
            <LocateFixed className="h-3.5 w-3.5 text-sky-400" />
            <span>Lokasi Saya</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              tapScale(e.currentTarget);
              setJakartaTrigger((n) => n + 1);
            }}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0d1118] px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800"
            title="Fokus DKI Jakarta"
          >
            <Crosshair className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">DKI Jakarta</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              tapScale(e.currentTarget);
              setShowPeersDrawer((v) => !v);
            }}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              showPeersDrawer
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-zinc-800 bg-[#0d1118] text-zinc-100 hover:bg-zinc-800"
            }`}
          >
            <Users className="h-3.5 w-3.5 text-emerald-400" />
            <span>Rekan ({onlinePeers.length})</span>
          </button>
        </div>

        {/* Compact Optional Peers Drawer */}
        {showPeersDrawer && (
          <div
            ref={peersDrawerRef}
            className="absolute bottom-22 left-2.5 z-[420] max-h-[55dvh] w-[calc(100%-1.25rem)] max-w-xs overflow-hidden rounded-xl border border-zinc-800 bg-[#0d1118]/95 p-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                Rekan Aktif ({onlinePeers.length})
              </span>
              <button
                type="button"
                onClick={() => setShowPeersDrawer(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                aria-label="Tutup daftar rekan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="thin-scroll max-h-48 space-y-1.5 overflow-y-auto">
              {onlinePeers.length === 0 ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5 text-xs text-zinc-400">
                  Belum ada rekan petugas lain yang online.
                </div>
              ) : (
                onlinePeers.map(({ profile: p, latestLocation }) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-zinc-100">
                        {p.nama_lengkap}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                        {p.unit_tim === "TRC Ranger" ? (
                          <span className="inline-flex items-center rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 ring-1 ring-sky-500/40">
                            TRC Ranger
                          </span>
                        ) : (
                          <span>{p.unit_tim}</span>
                        )}
                        <span>•</span>
                        <span>
                          {latestLocation
                            ? `${latestLocation.kecepatan_kmh.toFixed(1)} km/j`
                            : "Menunggu GPS"}
                        </span>
                      </div>
                    </div>
                    {latestLocation && (
                      <button
                        type="button"
                        onClick={() => {
                          setPeerFocusTarget({
                            lat: latestLocation.latitude,
                            lng: latestLocation.longitude,
                            seq: Date.now(),
                          });
                          setShowPeersDrawer(false);
                        }}
                        className="cursor-pointer rounded-lg border border-sky-500/40 bg-sky-500/15 p-2 text-sky-300 hover:bg-sky-500/25"
                        title="Fokus ke rekan"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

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
          showPlotingLayer={showPlotingLayer}
          showEvacuationLayer={showEvacuationLayer}
          showRujukanLayer={showRujukanLayer}
          showGasPipelineLayer={showGasPipelineLayer}
          radarZones={radarZones}
          peers={peers}
          plotingItems={activePlotingItems}
          jalurEvakuasiList={activeJalurEvakuasi}
          titikRujukan={titikRujukan}
          jalurPipaGasList={jalurPipaGasList}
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

      {/* Field-Ready Bottom Status & Action Bar with safe-area-inset-bottom */}
      <footer
        ref={footerRef}
        className="border-t border-zinc-800 bg-[#0d1118] px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:px-5"
      >
        {errorMsg && (
          <div className="mb-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-300">
            {errorMsg}
          </div>
        )}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {/* Telemetry Strip */}
          <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-5">
            <div className="rounded-lg border border-zinc-800 bg-[#090b0f] px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Kecepatan
              </div>
              <div className="flex items-center gap-1 font-mono text-xs font-bold text-zinc-100 sm:text-sm">
                <Gauge className="h-3.5 w-3.5 text-sky-400" />
                <span>{speedKmh.toFixed(1)} km/j</span>
              </div>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-[#090b0f] px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Akurasi GPS
              </div>
              <div className="font-mono text-xs font-bold text-zinc-100 sm:text-sm">
                {accuracyMeters !== null ? `± ${accuracyMeters} m` : "—"}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-[#090b0f] px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                {isNativeApp ? "Mode Native" : "Update"}
              </div>
              <div className="truncate font-mono text-xs font-semibold text-zinc-300">
                {lastSentAt
                  ? `${new Intl.DateTimeFormat("id-ID", {
                      timeStyle: "medium",
                      timeZone: "Asia/Jakarta",
                    }).format(new Date(lastSentAt))} WIB`
                  : "Menunggu..."}
              </div>
            </div>
          </div>

          {/* Large Touch-Friendly Controls */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              onClick={(e) => {
                tapScale(e.currentTarget);
                if (isOnDuty) void stopTracking();
                else void startTracking();
              }}
              className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors sm:min-w-[140px] ${
                isOnDuty
                  ? "border border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                  : "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              }`}
            >
              {isOnDuty ? (
                <>
                  <Square className="h-4 w-4" />
                  <span>Berhenti</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>Mulai Tugas</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={(e) => void handleLogout(e.currentTarget)}
              disabled={loggingOut}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50 sm:min-w-[110px]"
            >
              <LogOut className="h-4 w-4" />
              <span>{loggingOut ? "Keluar..." : "Logout"}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
