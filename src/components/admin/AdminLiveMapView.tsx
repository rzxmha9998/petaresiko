"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Compass,
  Crosshair,
  Droplets,
  Gauge,
  Globe,
  Layers,
  LocateFixed,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Radar,
  RotateCcw,
  RotateCw,
  Route,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import type { DraftRadarState, MapFlyTarget } from "@/components/maps/AdminRiskMap";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import { isOfficerGpsLive } from "@/components/maps/officerIcon";
import { JAKARTA_CENTER, JAKARTA_DEFAULT_ZOOM } from "@/data/jakartaRiskZones";
import type { LokasiPetugas, OfficerTrackingState } from "@/types/database";

const AdminRiskMap = dynamic(() => import("@/components/maps/AdminRiskMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#090b0f] text-sm text-zinc-400">
      Memuat Peta Live 3D PK3D DKI Jakarta...
    </div>
  ),
});

function formatWibShort(iso: string) {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "2-digit",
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

export default function AdminLiveMapView() {
  const searchParams = useSearchParams();
  const focusOfficerParam = searchParams.get("focus");

  const {
    officers,
    onlineOfficers,
    radarZones,
    tmaList,
    nowMs,
    requestingLocId,
    requestOfficerLocation,
    forceOfficerOffline,
    fetchOfficerRoute,
    saveConcentricRadarGroup,
    deleteRadarZone,
  } = useAdminData();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"petugas" | "radar">("petugas");
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState<"ALL" | "Ambulans" | "TRC">("ALL");

  const [basemap, setBasemap] = useState<BasemapId>("dark");
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showTmaLayer, setShowTmaLayer] = useState(true);
  const [is3D, setIs3D] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateTrigger, setRotateTrigger] = useState<{
    delta: number;
    seq: number;
  } | null>(null);

  const [selectedOfficerId, setSelectedOfficerId] = useState<string | null>(null);
  const [routeOfficerId, setRouteOfficerId] = useState<string | null>(null);
  const [routePoints, setRoutePoints] = useState<LokasiPetugas[]>([]);
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null);

  // 3 Concentric Rings Radar Form
  const [isPickingRadar, setIsPickingRadar] = useState(false);
  const [savingRadar, setSavingRadar] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [radarForm, setRadarForm] = useState({
    namaZona: "",
    wilayah: "DKI Jakarta",
    jenisRisiko: "Banjir",
    deskripsi: "",
    merahRadius: 350,
    kuningRadius: 650,
    hijauRadius: 1000,
    fillOpacity: 0.3,
    latitude: null as number | null,
    longitude: null as number | null,
  });

  // Auto-focus officer if ?focus=<id> is passed from Dashboard
  useEffect(() => {
    if (!focusOfficerParam) return;
    const target = officers.find((o) => o.profile.id === focusOfficerParam);
    if (target?.latestLocation) {
      setSelectedOfficerId(target.profile.id);
      setFlyTarget({
        lat: target.latestLocation.latitude,
        lng: target.latestLocation.longitude,
        zoom: 16,
        seq: Date.now(),
      });
    }
  }, [focusOfficerParam, officers]);

  const filteredOfficers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return onlineOfficers.filter(({ profile }) => {
      const matchUnit = unitFilter === "ALL" || profile.unit_tim === unitFilter;
      const matchSearch =
        !q ||
        profile.nama_lengkap.toLowerCase().includes(q) ||
        profile.unit_tim.toLowerCase().includes(q);
      return matchUnit && matchSearch;
    });
  }, [onlineOfficers, searchQuery, unitFilter]);

  const handleFocusOfficer = (officer: OfficerTrackingState) => {
    setSelectedOfficerId(officer.profile.id);
    if (officer.latestLocation) {
      setFlyTarget({
        lat: officer.latestLocation.latitude,
        lng: officer.latestLocation.longitude,
        zoom: 16,
        seq: Date.now(),
      });
    }
  };

  const handleToggleRoute = async (officerId: string) => {
    if (routeOfficerId === officerId) {
      setRouteOfficerId(null);
      setRoutePoints([]);
      return;
    }
    const pts = await fetchOfficerRoute(officerId);
    setRouteOfficerId(officerId);
    setRoutePoints(pts);
  };

  const handleSaveRadar = async (e: FormEvent) => {
    e.preventDefault();
    setRadarError(null);

    if (radarForm.latitude === null || radarForm.longitude === null) {
      setRadarError("Klik peta terlebih dahulu untuk menentukan titik pusat zona.");
      return;
    }

    if (radarForm.kuningRadius <= radarForm.merahRadius) {
      setRadarError("Radius Zona Kuning harus lebih besar dari Zona Merah.");
      return;
    }
    if (radarForm.hijauRadius <= radarForm.kuningRadius) {
      setRadarError("Radius Zona Hijau harus lebih besar dari Zona Kuning.");
      return;
    }

    setSavingRadar(true);
    try {
      await saveConcentricRadarGroup({
        namaZona: radarForm.namaZona,
        wilayah: radarForm.wilayah,
        jenisRisiko: radarForm.jenisRisiko,
        deskripsi: radarForm.deskripsi,
        latitude: radarForm.latitude,
        longitude: radarForm.longitude,
        merahRadius: radarForm.merahRadius,
        kuningRadius: radarForm.kuningRadius,
        hijauRadius: radarForm.hijauRadius,
        fillOpacity: radarForm.fillOpacity,
      });

      setIsPickingRadar(false);
      setRadarForm((p) => ({
        ...p,
        namaZona: "",
        deskripsi: "",
        latitude: null,
        longitude: null,
      }));
    } catch (err) {
      setRadarError(
        err instanceof Error ? err.message : "Gagal menyimpan 3 zona cincin."
      );
    } finally {
      setSavingRadar(false);
    }
  };

  const draftRadar: DraftRadarState = {
    latitude: radarForm.latitude,
    longitude: radarForm.longitude,
    merahRadius: radarForm.merahRadius,
    kuningRadius: radarForm.kuningRadius,
    hijauRadius: radarForm.hijauRadius,
    fillOpacity: radarForm.fillOpacity,
  };

  const isRadiusValid =
    radarForm.kuningRadius > radarForm.merahRadius &&
    radarForm.hijauRadius > radarForm.kuningRadius;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090b0f]">
      {/* Full-Screen Map */}
      <AdminRiskMap
        officers={officers}
        radarZones={radarZones}
        tmaList={tmaList}
        showRiskLayer={showRiskLayer}
        showRadarLayer={showRadarLayer}
        showTmaLayer={showTmaLayer}
        basemap={basemap}
        selectedOfficerId={selectedOfficerId}
        routeOfficerId={routeOfficerId}
        routePoints={routePoints}
        isPickingRadar={isPickingRadar}
        draftRadar={draftRadar}
        flyTarget={flyTarget}
        is3D={is3D}
        autoRotate={autoRotate}
        rotateTrigger={rotateTrigger}
        onAutoRotateChange={setAutoRotate}
        onSelectOfficer={(id) => setSelectedOfficerId(id)}
        onPickRadarCoord={(lat, lng) =>
          setRadarForm((p) => ({ ...p, latitude: lat, longitude: lng }))
        }
      />

      {/* Top-Left Floating Drawer Toggle */}
      <div className="panel-enter absolute left-2.5 top-2.5 z-[400] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          className="btn-tactile inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-700/80 bg-[#0d1118]/95 px-3 py-2 text-xs font-bold text-zinc-100 shadow-xl hover:border-zinc-600"
        >
          {drawerOpen ? (
            <PanelLeftClose className="h-4 w-4 text-sky-400" />
          ) : (
            <PanelLeftOpen className="h-4 w-4 text-emerald-400" />
          )}
          <span>Panel Kontrol</span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
            {onlineOfficers.length}
          </span>
        </button>

        {isPickingRadar && (
          <div className="rounded-xl border border-amber-500/50 bg-[#0d1118]/95 px-3 py-2 text-xs font-semibold text-amber-300 shadow-xl">
            Klik peta untuk pilih pusat 3 cincin radar
          </div>
        )}
      </div>

      {/* Top-Right Floating Layer, Basemap & 3D Camera Toolbar */}
      <div className="panel-enter absolute right-2.5 top-2.5 z-[400] flex max-w-[calc(100%-1.25rem)] flex-wrap items-center justify-end gap-1 rounded-xl border border-zinc-700/80 bg-[#0d1118]/95 p-1.5 shadow-xl">
        <button
          type="button"
          onClick={() => setShowRiskLayer((v) => !v)}
          className={`btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
            showRiskLayer
              ? "bg-red-500/20 text-red-300"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Layers className="h-3 w-3" />
          <span className="hidden sm:inline">Risiko</span>
        </button>
        <button
          type="button"
          onClick={() => setShowRadarLayer((v) => !v)}
          className={`btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
            showRadarLayer
              ? "bg-amber-500/20 text-amber-300"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Radar className="h-3 w-3" />
          <span className="hidden sm:inline">Radar</span>
        </button>
        <button
          type="button"
          onClick={() => setShowTmaLayer((v) => !v)}
          className={`btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
            showTmaLayer
              ? "bg-sky-500/20 text-sky-300"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
          title="Tampilkan / Sembunyikan Titik Pompa Air & TMA"
        >
          <Droplets className="h-3 w-3" />
          <span className="hidden sm:inline">Pompa / TMA</span>
        </button>

        <div className="h-4 w-px bg-zinc-800" />

        <div className="flex items-center gap-1">
          <Globe className="hidden h-3 w-3 text-zinc-400 sm:block" />
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setBasemap(id)}
              className={`btn-tactile cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium ${
                basemap === id
                  ? "bg-sky-500 font-semibold text-zinc-950 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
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
            <Compass
              className={`h-3 w-3 ${autoRotate ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">360°</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setFlyTarget({
                lat: JAKARTA_CENTER[0],
                lng: JAKARTA_CENTER[1],
                zoom: JAKARTA_DEFAULT_ZOOM,
                seq: Date.now(),
              })
            }
            className="btn-tactile cursor-pointer rounded-md p-1 text-emerald-400 hover:bg-zinc-800"
            title="Fokus ke DKI Jakarta"
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Floating Control Drawer */}
      {drawerOpen && (
        <aside className="panel-enter absolute bottom-3 left-2.5 top-14 z-[450] flex w-[calc(100vw-1.25rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1118]/95 shadow-2xl">
          <div
            role="tablist"
            aria-label="Panel Kontrol Peta"
            className="grid grid-cols-2 gap-1.5 border-b border-zinc-800 p-2.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === "petugas"}
              onClick={() => setDrawerTab("petugas")}
              className={`btn-tactile flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${
                drawerTab === "petugas"
                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "text-zinc-400 hover:bg-[#121722] hover:text-zinc-200"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Petugas ({onlineOfficers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === "radar"}
              onClick={() => setDrawerTab("radar")}
              className={`btn-tactile flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold ${
                drawerTab === "radar"
                  ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                  : "text-zinc-400 hover:bg-[#121722] hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              Radar ({radarZones.length})
            </button>
          </div>

          <div
            key={drawerTab}
            className="panel-enter thin-scroll flex-1 overflow-y-auto p-3 space-y-3"
          >
            {drawerTab === "petugas" && (
              <>
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama petugas / unit..."
                      className="w-full rounded-xl border border-zinc-800 bg-[#0b0e14] py-2 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["ALL", "Ambulans", "TRC"] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => setUnitFilter(unit)}
                        className={`btn-tactile cursor-pointer rounded-xl py-1.5 text-[11px] font-semibold ${
                          unitFilter === unit
                            ? "bg-sky-500 text-zinc-950"
                            : "border border-zinc-800 bg-[#0b0e14] text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {unit === "ALL" ? "Semua" : unit}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  {filteredOfficers.length === 0 ? (
                    <div className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-4 text-center text-xs text-zinc-400">
                      Tidak ada unit petugas yang sedang online.
                    </div>
                  ) : (
                    filteredOfficers.map((officer) => {
                      const { profile, latestLocation } = officer;
                      const isSelected = selectedOfficerId === profile.id;
                      const isRouteActive = routeOfficerId === profile.id;
                      const gpsLive = isOfficerGpsLive(
                        latestLocation?.updated_at,
                        nowMs
                      );
                      return (
                        <div
                          key={profile.id}
                          className={`card-interactive rounded-xl border p-3 ${
                            isSelected
                              ? "border-amber-500/60 bg-amber-500/10"
                              : "border-zinc-800 bg-[#0b0e14] hover:border-zinc-700"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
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
                              <div className="mt-0.5 text-[11px] text-zinc-400">
                                {profile.unit_tim} •{" "}
                                {formatWibShort(
                                  latestLocation?.updated_at ?? profile.last_seen
                                )}
                              </div>
                            </div>
                            {latestLocation ? (
                              gpsLive ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                                  <Gauge className="h-3 w-3" />
                                  {latestLocation.kecepatan_kmh.toFixed(0)} km/j
                                </span>
                              ) : (
                                <span className="inline-flex shrink-0 items-center rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                                  HP Terkunci
                                </span>
                              )
                            ) : (
                              <span className="inline-flex shrink-0 items-center rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-500">
                                Menunggu GPS
                              </span>
                            )}
                          </div>
                          <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleFocusOfficer(officer)}
                              disabled={!latestLocation}
                              className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
                            >
                              <LocateFixed className="h-3 w-3" />
                              Fokus
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleRoute(profile.id)}
                              className={`btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold ${
                                isRouteActive
                                  ? "border-sky-400 bg-sky-500/25 text-sky-200"
                                  : "border-zinc-700 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800"
                              }`}
                            >
                              <Route className="h-3 w-3" />
                              Rute
                            </button>
                            <button
                              type="button"
                              onClick={() => void requestOfficerLocation(profile.id)}
                              className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <MapPin className="h-3 w-3" />
                              {requestingLocId === profile.id ? "Ping..." : "Ping"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void forceOfficerOffline(profile.id)}
                              className="btn-tactile inline-flex cursor-pointer items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 text-[11px] font-semibold text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                            >
                              Offline
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {drawerTab === "radar" && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsPickingRadar((v) => !v);
                    setRadarError(null);
                  }}
                  className={`btn-tactile flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold ${
                    isPickingRadar
                      ? "border border-amber-500/50 bg-amber-500/20 text-amber-200"
                      : "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isPickingRadar
                    ? "Tutup Form Radar 3 Cincin"
                    : "Tambah Zona Radar (3 Cincin)"}
                </button>

                {isPickingRadar && (
                  <form
                    onSubmit={handleSaveRadar}
                    className="space-y-3 rounded-xl border border-amber-500/40 bg-[#0b0e14] p-3 text-xs"
                  >
                    <div className="text-[11px] font-semibold text-amber-300">
                      {radarForm.latitude !== null && radarForm.longitude !== null
                        ? `Pusat: ${radarForm.latitude.toFixed(5)}, ${radarForm.longitude.toFixed(5)}`
                        : "Klik peta untuk menentukan titik pusat radar."}
                    </div>

                    <input
                      type="text"
                      required
                      value={radarForm.namaZona}
                      onChange={(e) =>
                        setRadarForm((p) => ({ ...p, namaZona: e.target.value }))
                      }
                      placeholder="Nama Lokasi / Pos Radar"
                      className="w-full rounded-lg border border-zinc-800 bg-[#11151d] px-3 py-2 text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={radarForm.wilayah}
                        onChange={(e) =>
                          setRadarForm((p) => ({ ...p, wilayah: e.target.value }))
                        }
                        placeholder="Wilayah"
                        className="w-full rounded-lg border border-zinc-800 bg-[#11151d] px-2.5 py-2 text-zinc-100 focus:border-zinc-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={radarForm.jenisRisiko}
                        onChange={(e) =>
                          setRadarForm((p) => ({
                            ...p,
                            jenisRisiko: e.target.value,
                          }))
                        }
                        placeholder="Jenis Risiko"
                        className="w-full rounded-lg border border-zinc-800 bg-[#11151d] px-2.5 py-2 text-zinc-100 focus:border-zinc-600 focus:outline-none"
                      />
                    </div>

                    {/* Zona Merah (Dalam / Bahaya) */}
                    <div className="space-y-1 rounded-lg border border-red-500/30 bg-red-500/5 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-red-400">
                          Zona Merah (Dalam)
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={100}
                            max={10000}
                            step={50}
                            value={radarForm.merahRadius}
                            onChange={(e) =>
                              setRadarForm((p) => ({
                                ...p,
                                merahRadius: Math.max(50, Number(e.target.value)),
                              }))
                            }
                            className="w-20 rounded border border-zinc-700 bg-[#11151d] px-2 py-0.5 text-right font-mono text-zinc-100"
                          />
                          <span className="text-[10px] text-zinc-400">m</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={5000}
                        step={50}
                        value={radarForm.merahRadius}
                        onChange={(e) =>
                          setRadarForm((p) => ({
                            ...p,
                            merahRadius: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-red-500"
                      />
                    </div>

                    {/* Zona Kuning (Tengah / Waspada) */}
                    <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-300">
                          Zona Kuning (Tengah)
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={150}
                            max={15000}
                            step={50}
                            value={radarForm.kuningRadius}
                            onChange={(e) =>
                              setRadarForm((p) => ({
                                ...p,
                                kuningRadius: Math.max(100, Number(e.target.value)),
                              }))
                            }
                            className="w-20 rounded border border-zinc-700 bg-[#11151d] px-2 py-0.5 text-right font-mono text-zinc-100"
                          />
                          <span className="text-[10px] text-zinc-400">m</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={150}
                        max={8000}
                        step={50}
                        value={radarForm.kuningRadius}
                        onChange={(e) =>
                          setRadarForm((p) => ({
                            ...p,
                            kuningRadius: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>

                    {/* Zona Hijau (Luar / Pantau) */}
                    <div className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-400">
                          Zona Hijau (Luar)
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={200}
                            max={20000}
                            step={50}
                            value={radarForm.hijauRadius}
                            onChange={(e) =>
                              setRadarForm((p) => ({
                                ...p,
                                hijauRadius: Math.max(150, Number(e.target.value)),
                              }))
                            }
                            className="w-20 rounded border border-zinc-700 bg-[#11151d] px-2 py-0.5 text-right font-mono text-zinc-100"
                          />
                          <span className="text-[10px] text-zinc-400">m</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={200}
                        max={12000}
                        step={50}
                        value={radarForm.hijauRadius}
                        onChange={(e) =>
                          setRadarForm((p) => ({
                            ...p,
                            hijauRadius: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-emerald-500"
                      />
                    </div>

                    {!isRadiusValid && (
                      <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300">
                        Validasi: Radius Kuning harus &gt; Merah, dan Radius Hijau
                        harus &gt; Kuning.
                      </div>
                    )}

                    {radarError && (
                      <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300">
                        {radarError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingRadar || !isRadiusValid}
                      className="btn-tactile w-full cursor-pointer rounded-lg bg-emerald-500 py-2 font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingRadar
                        ? "Menyimpan 3 Zona..."
                        : "Simpan 3 Zona Cincin Radar"}
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  {radarZones.map((zone) => (
                    <div
                      key={zone.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-zinc-100">
                          {zone.nama_zona}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {zone.tingkat_risiko} •{" "}
                          {zone.inner_radius_meter > 0
                            ? `${zone.inner_radius_meter}–${zone.radius_meter} m`
                            : `${zone.radius_meter} m`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteRadarZone(zone)}
                        className="cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                        title={
                          zone.group_id
                            ? "Hapus grup 3 cincin zona"
                            : "Hapus zona"
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
