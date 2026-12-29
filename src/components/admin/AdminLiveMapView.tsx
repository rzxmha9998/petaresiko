"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Building2,
  Compass,
  Crosshair,
  ExternalLink,
  Gauge,
  Globe,
  Layers,
  LocateFixed,
  MapPin,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Route,
  Search,
  TrafficCone,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import ModalShell from "@/components/common/ModalShell";
import type {
  ActiveHospitalRoute,
  DraftRadarState,
  MapFlyTarget,
} from "@/components/maps/AdminRiskMap";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import { isOfficerGpsLive } from "@/components/maps/officerIcon";
import { JAKARTA_CENTER, JAKARTA_DEFAULT_ZOOM } from "@/data/jakartaRiskZones";
import { formatDistanceKm, getNearestHospitals } from "@/lib/geo/nearestHospital";
import {
  buildGoogleMapsDirectionsUrl,
  findBestRoadRoute,
} from "@/lib/geo/osrmRoute";
import type {
  LokasiPetugas,
  OfficerTrackingState,
  TitikRujukan,
  TitikRujukanKategori,
} from "@/types/database";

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
    titikRujukan,
    nowMs,
    requestingLocId,
    requestOfficerLocation,
    forceOfficerOffline,
    fetchOfficerRoute,
    saveConcentricRadarGroup,
    deleteRadarZone,
    createTitikRujukan,
    updateTitikRujukan,
    deleteTitikRujukan,
    syncRsDinkes,
  } = useAdminData();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"petugas" | "radar">("petugas");
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState<"ALL" | "Ambulans" | "TRC">("ALL");

  const [basemap, setBasemap] = useState<BasemapId>("dark");
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showGovHospitalLayer, setShowGovHospitalLayer] = useState(true);
  const [showPrivateHospitalLayer, setShowPrivateHospitalLayer] = useState(true);
  const [showClinicLayer, setShowClinicLayer] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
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

  // Plot Titik Rujukan & OSRM Route state
  const [isPlottingRujukan, setIsPlottingRujukan] = useState(false);
  const [plotModalOpen, setPlotModalOpen] = useState(false);
  const [editingRujukan, setEditingRujukan] = useState<TitikRujukan | null>(null);
  const [savingRujukan, setSavingRujukan] = useState(false);
  const [rujukanError, setRujukanError] = useState<string | null>(null);
  const [syncingDinkes, setSyncingDinkes] = useState(false);
  const [syncDinkesStatus, setSyncDinkesStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [rujukanForm, setRujukanForm] = useState<{
    nama: string;
    kategori: TitikRujukanKategori;
    telepon: string;
    alamat: string;
    keterangan: string;
    lat: number;
    lng: number;
  }>({
    nama: "",
    kategori: "rs_pemerintah",
    telepon: "",
    alamat: "",
    keterangan: "",
    lat: -6.2,
    lng: 106.8,
  });

  const [activeHospitalRoute, setActiveHospitalRoute] =
    useState<ActiveHospitalRoute | null>(null);
  const [loadingRouteMsg, setLoadingRouteMsg] = useState<string | null>(null);
  const [routeErrorMsg, setRouteErrorMsg] = useState<string | null>(null);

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

  const handlePickPlotCoord = (lat: number, lng: number) => {
    setEditingRujukan(null);
    setRujukanError(null);
    setRujukanForm({
      nama: "",
      kategori: "rs_pemerintah",
      telepon: "",
      alamat: "",
      keterangan: "",
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    });
    setIsPlottingRujukan(false);
    setPlotModalOpen(true);
  };

  const handleEditRujukan = (item: TitikRujukan) => {
    setEditingRujukan(item);
    setRujukanError(null);
    setRujukanForm({
      nama: item.nama,
      kategori: item.kategori,
      telepon: item.telepon ?? "",
      alamat: item.alamat ?? "",
      keterangan: item.keterangan ?? "",
      lat: item.lat,
      lng: item.lng,
    });
    setPlotModalOpen(true);
  };

  const handleDeleteRujukan = async (item: TitikRujukan) => {
    if (!window.confirm(`Hapus titik rujukan "${item.nama}"?`)) return;
    try {
      await deleteTitikRujukan(item.id);
      if (activeHospitalRoute?.hospital.id === item.id) {
        setActiveHospitalRoute(null);
      }
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus titik rujukan."
      );
    }
  };

  const handleSaveRujukan = async (e: FormEvent) => {
    e.preventDefault();
    if (!rujukanForm.nama.trim()) {
      setRujukanError("Nama titik rujukan wajib diisi.");
      return;
    }
    setSavingRujukan(true);
    setRujukanError(null);
    try {
      if (editingRujukan) {
        await updateTitikRujukan(editingRujukan.id, {
          nama: rujukanForm.nama,
          kategori: rujukanForm.kategori,
          telepon: rujukanForm.telepon || null,
          alamat: rujukanForm.alamat || null,
          keterangan: rujukanForm.keterangan || null,
          lat: rujukanForm.lat,
          lng: rujukanForm.lng,
          is_valid_coord: true,
        });
      } else {
        await createTitikRujukan({
          nama: rujukanForm.nama,
          kategori: rujukanForm.kategori,
          telepon: rujukanForm.telepon || null,
          alamat: rujukanForm.alamat || null,
          keterangan: rujukanForm.keterangan || null,
          lat: rujukanForm.lat,
          lng: rujukanForm.lng,
          is_valid_coord: true,
        });
      }
      setPlotModalOpen(false);
    } catch (err) {
      setRujukanError(
        err instanceof Error ? err.message : "Gagal menyimpan titik rujukan."
      );
    } finally {
      setSavingRujukan(false);
    }
  };

  const handleRequestHospitalRoute = async (
    officerId: string,
    kategori: "rs_pemerintah" | "rs_swasta"
  ) => {
    const officer = officers.find((o) => o.profile.id === officerId);
    if (!officer?.latestLocation) {
      setRouteErrorMsg("Lokasi GPS petugas belum tersedia.");
      return;
    }
    const { latitude, longitude } = officer.latestLocation;
    const nearest = getNearestHospitals(latitude, longitude, titikRujukan, 3);
    const candidates =
      kategori === "rs_pemerintah" ? nearest.pemerintah : nearest.swasta;

    if (candidates.length === 0) {
      setRouteErrorMsg(
        `Tidak ditemukan ${
          kategori === "rs_pemerintah" ? "RS Pemerintah" : "RS Swasta"
        } dengan koordinat valid.`
      );
      return;
    }

    setRouteErrorMsg(null);
    setLoadingRouteMsg(
      `Menghitung rute jalan raya ke ${
        kategori === "rs_pemerintah" ? "RS Pemerintah" : "RS Swasta"
      } terdekat...`
    );

    const best = await findBestRoadRoute(
      { lat: latitude, lng: longitude },
      candidates
    );
    setLoadingRouteMsg(null);

    if (!best) {
      setRouteErrorMsg("Gagal menghitung rute jalan raya.");
      return;
    }

    setActiveHospitalRoute({
      officerId,
      officerName: officer.profile.nama_lengkap,
      kategori,
      hospital: best.hospital,
      fromLat: latitude,
      fromLng: longitude,
      coordinates: best.route.coordinates,
      distanceMeters: best.route.distanceMeters,
      durationSeconds: best.route.durationSeconds,
      trafficDelaySeconds: best.route.trafficDelaySeconds,
      provider: best.route.provider,
      fallback: best.route.fallback,
    });
  };

  const handleToggleTraffic = () => {
    setShowTraffic((prev) => !prev);
  };

  const govRsCount = useMemo(
    () =>
      titikRujukan.filter(
        (r) => r.kategori === "rs_pemerintah" && r.is_valid_coord
      ).length,
    [titikRujukan]
  );

  const privRsCount = useMemo(
    () =>
      titikRujukan.filter(
        (r) => r.kategori === "rs_swasta" && r.is_valid_coord
      ).length,
    [titikRujukan]
  );

  const handleSyncRsDinkes = async () => {
    setSyncingDinkes(true);
    setSyncDinkesStatus(null);
    try {
      const res = await syncRsDinkes();
      setSyncDinkesStatus({
        type: "success",
        text: `Sinkronisasi Dinkes DKI berhasil: ${res.rsPemerintah} RS Pemerintah & ${res.rsSwasta} RS Swasta dimuat (Total ${res.total}).`,
      });
    } catch (err) {
      setSyncDinkesStatus({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyinkronkan data RS Dinkes.",
      });
    } finally {
      setSyncingDinkes(false);
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090b0f]">
      {/* Full-Screen Map */}
      <AdminRiskMap
        officers={officers}
        radarZones={radarZones}
        titikRujukan={titikRujukan}
        showRiskLayer={showRiskLayer}
        showRadarLayer={showRadarLayer}
        showGovHospitalLayer={showGovHospitalLayer}
        showPrivateHospitalLayer={showPrivateHospitalLayer}
        showClinicLayer={showClinicLayer}
        showTraffic={showTraffic}
        basemap={basemap}
        selectedOfficerId={selectedOfficerId}
        routeOfficerId={routeOfficerId}
        routePoints={routePoints}
        activeHospitalRoute={activeHospitalRoute}
        isPickingRadar={isPickingRadar}
        isPlottingRujukan={isPlottingRujukan}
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
        onPickPlotCoord={handlePickPlotCoord}
        onEditRujukan={handleEditRujukan}
        onDeleteRujukan={(item) => void handleDeleteRujukan(item)}
        onRequestHospitalRoute={(oId, kat) =>
          void handleRequestHospitalRoute(oId, kat)
        }
      />

      {/* Top-Left Floating Drawer Toggle */}
      <div className="panel-enter absolute left-2.5 top-2.5 z-[400] flex flex-wrap items-center gap-1.5">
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
        {isPlottingRujukan && (
          <div className="rounded-xl border border-sky-500/50 bg-[#0d1118]/95 px-3 py-2 text-xs font-semibold text-sky-300 shadow-xl">
            Klik lokasi di peta untuk plot titik rujukan
          </div>
        )}
      </div>

      {/* Top-Right Floating Layer, Basemap & 3D Camera Toolbar (2 Baris Rapi, Anti-Menciut) */}
      <div className="panel-enter absolute right-2.5 top-2.5 z-[400] flex max-w-[calc(100%-1.25rem)] flex-col items-end gap-1.5">
        {/* Baris 1: Layer & Plot Titik */}
        <div className="flex max-w-full flex-wrap items-center justify-end gap-1 rounded-xl border border-zinc-700/80 bg-[#0d1118]/95 p-1.5 shadow-xl">
          <button
            type="button"
            onClick={() => setShowRiskLayer((v) => !v)}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              showRiskLayer
                ? "bg-red-500/20 text-red-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>Risiko</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRadarLayer((v) => !v)}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              showRadarLayer
                ? "bg-amber-500/20 text-amber-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Radar className="h-3.5 w-3.5 shrink-0" />
            <span>Radar</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGovHospitalLayer((v) => !v)}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              showGovHospitalLayer
                ? "bg-sky-500/20 text-sky-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            title="Tampilkan / Sembunyikan RS Pemerintah"
          >
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span>RS Pem</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPrivateHospitalLayer((v) => !v)}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              showPrivateHospitalLayer
                ? "bg-amber-500/20 text-amber-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            title="Tampilkan / Sembunyikan RS Swasta"
          >
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span>RS Swasta</span>
          </button>
          <button
            type="button"
            onClick={() => setShowClinicLayer((v) => !v)}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              showClinicLayer
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            title="Tampilkan / Sembunyikan Puskesmas & Pustu (OSM / Dinkes DKI)"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>Puskesmas / Pustu</span>
          </button>
          <button
            type="button"
            onClick={handleToggleTraffic}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              showTraffic
                ? "bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-500/50"
                : "bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:text-white"
            }`}
            title="Tampilkan / Sembunyikan Layer Lalu Lintas Real-Time"
          >
            <TrafficCone className="h-3.5 w-3.5 shrink-0" />
            <span>Lalu Lintas</span>
          </button>

          <div className="mx-0.5 h-4 w-px shrink-0 bg-zinc-800" />

          <button
            type="button"
            onClick={() => {
              setIsPickingRadar(false);
              setIsPlottingRujukan((v) => !v);
            }}
            className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold ${
              isPlottingRujukan
                ? "bg-sky-500 text-zinc-950"
                : "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
            }`}
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>{isPlottingRujukan ? "Batal Plot" : "Plot Titik"}</span>
          </button>
        </div>

        {/* Baris 2: Gaya Peta & Kamera 3D */}
        <div className="flex max-w-full flex-wrap items-center justify-end gap-1 rounded-xl border border-zinc-700/80 bg-[#0d1118]/95 p-1.5 shadow-xl">
          <div className="flex flex-wrap items-center gap-1">
            <Globe className="hidden h-3 w-3 shrink-0 text-zinc-400 sm:block" />
            {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setBasemap(id)}
                className={`btn-tactile shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  basemap === id
                    ? "bg-sky-500 font-semibold text-zinc-950 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {BASEMAPS[id].label}
              </button>
            ))}
          </div>

          <div className="mx-0.5 h-4 w-px shrink-0 bg-zinc-800" />

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setAutoRotate(false);
                setIs3D((v) => !v);
              }}
              className={`btn-tactile shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${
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
              className="btn-tactile shrink-0 cursor-pointer rounded-md p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              title="Putar Kiri"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoRotate(false);
                setRotateTrigger({ delta: 35, seq: Date.now() });
              }}
              className="btn-tactile shrink-0 cursor-pointer rounded-md p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              title="Putar Kanan"
            >
              <RotateCw className="h-3.5 w-3.5" />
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
              className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                autoRotate
                  ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
              title="Putar otomatis 360°"
            >
              <Compass
                className={`h-3 w-3 shrink-0 ${autoRotate ? "animate-spin" : ""}`}
              />
              <span>360°</span>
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
              className="btn-tactile shrink-0 cursor-pointer rounded-md p-1 text-emerald-400 hover:bg-zinc-800"
              title="Fokus ke DKI Jakarta"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Floating Control Drawer */}
      {drawerOpen && (
        <aside className="panel-enter absolute bottom-3 left-2.5 top-14 z-[450] flex w-[calc(100vw-1.25rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1118] shadow-md">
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

                          {(nearestGov || nearestPriv) && (
                            <div className="mt-2 space-y-1 border-t border-zinc-800/80 pt-2 text-[10px] leading-snug">
                              {nearestGov && (
                                <div className="flex items-center justify-between gap-2 text-sky-300">
                                  <span className="truncate">
                                    <b>RS Pem:</b> {nearestGov.hospital.nama}
                                  </span>
                                  <span className="shrink-0 font-mono text-zinc-300">
                                    {formatDistanceKm(nearestGov.distanceMeters)}
                                    {nearestGov.hospital.telepon
                                      ? ` • ${nearestGov.hospital.telepon}`
                                      : ""}
                                  </span>
                                </div>
                              )}
                              {nearestPriv && (
                                <div className="flex items-center justify-between gap-2 text-amber-300">
                                  <span className="truncate">
                                    <b>RS Swasta:</b> {nearestPriv.hospital.nama}
                                  </span>
                                  <span className="shrink-0 font-mono text-zinc-300">
                                    {formatDistanceKm(nearestPriv.distanceMeters)}
                                    {nearestPriv.hospital.telepon
                                      ? ` • ${nearestPriv.hospital.telepon}`
                                      : ""}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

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

                          {latestLocation && (
                            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRequestHospitalRoute(
                                    profile.id,
                                    "rs_pemerintah"
                                  )
                                }
                                className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-sky-500/20 py-1.5 text-[10px] font-bold text-sky-300 hover:bg-sky-500/30"
                              >
                                <Navigation className="h-3 w-3" />
                                Rute RS Pemerintah
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRequestHospitalRoute(
                                    profile.id,
                                    "rs_swasta"
                                  )
                                }
                                className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-amber-500/20 py-1.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30"
                              >
                                <Navigation className="h-3 w-3" />
                                Rute RS Swasta
                              </button>
                            </div>
                          )}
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

          {/* Footer Sinkronisasi Data RS Resmi Dinkes DKI */}
          <div className="border-t border-zinc-800 bg-[#0b0e14] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-zinc-400">
                <div className="font-semibold text-zinc-200">Data RS Dinkes DKI</div>
                <div>
                  <span className="text-sky-400">{govRsCount}</span> RS Pem •{" "}
                  <span className="text-amber-400">{privRsCount}</span> RS Swasta
                </div>
              </div>
              <button
                type="button"
                disabled={syncingDinkes}
                onClick={() => void handleSyncRsDinkes()}
                className="btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-60"
                title="Ambil & validasi ulang data Rumah Sakit resmi dari Dinkes DKI Jakarta"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingDinkes ? "animate-spin" : ""}`}
                />
                <span>{syncingDinkes ? "Menyinkronkan..." : "Sync RS Dinkes"}</span>
              </button>
            </div>
            {syncDinkesStatus && (
              <div
                className={`mt-2 flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  syncDinkesStatus.type === "success"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : "border-red-500/40 bg-red-500/10 text-red-300"
                }`}
              >
                <span>{syncDinkesStatus.text}</span>
                <button
                  type="button"
                  onClick={() => setSyncDinkesStatus(null)}
                  className="shrink-0 cursor-pointer text-zinc-400 hover:text-white"
                  aria-label="Tutup status sinkronisasi"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Legenda Mini Layer Lalu Lintas Real-Time */}
      {showTraffic && (
        <div
          className={`panel-enter absolute bottom-3 z-[395] rounded-xl border border-zinc-700/80 bg-[#0d1118]/95 px-3 py-2 text-[11px] text-zinc-200 shadow-xl transition-all ${
            drawerOpen ? "left-2.5 sm:left-[23.75rem]" : "left-2.5"
          }`}
        >
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            <TrafficCone className="h-3 w-3 text-emerald-400" />
            <span>Lalu Lintas</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Lancar
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              Padat
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              Macet
            </span>
          </div>
        </div>
      )}

      {/* Loading / Error Toast for OSRM/TomTom Route */}
      {(loadingRouteMsg || routeErrorMsg) && (
        <div className="panel-enter absolute bottom-5 left-1/2 z-[420] -translate-x-1/2 rounded-xl border border-zinc-700 bg-[#0d1118]/95 px-4 py-2.5 text-xs shadow-2xl">
          {loadingRouteMsg ? (
            <span className="font-semibold text-sky-300">{loadingRouteMsg}</span>
          ) : (
            <div className="flex items-center gap-3 text-red-300">
              <span>{routeErrorMsg}</span>
              <button
                type="button"
                onClick={() => setRouteErrorMsg(null)}
                className="cursor-pointer rounded p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Compact Active Hospital Route Banner */}
      {activeHospitalRoute && (
        <div className="panel-enter absolute bottom-4 left-1/2 z-[410] w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 rounded-2xl border border-zinc-700/90 bg-[#0d1118]/95 p-3.5 shadow-2xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    activeHospitalRoute.kategori === "rs_pemerintah"
                      ? "bg-sky-500/20 text-sky-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {activeHospitalRoute.kategori === "rs_pemerintah"
                    ? "RS Pemerintah"
                    : "RS Swasta"}
                </span>
                <span className="text-[11px] text-zinc-400">
                  Unit: <b className="text-zinc-200">{activeHospitalRoute.officerName}</b>
                </span>
                {activeHospitalRoute.provider === "tomtom" &&
                  typeof activeHospitalRoute.trafficDelaySeconds === "number" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        activeHospitalRoute.trafficDelaySeconds >= 30
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {activeHospitalRoute.trafficDelaySeconds >= 30
                        ? `+${Math.max(
                            1,
                            Math.round(activeHospitalRoute.trafficDelaySeconds / 60)
                          )} mnt karena macet`
                        : "Lalu lintas lancar"}
                    </span>
                  )}
              </div>
              <div className="mt-1 truncate text-sm font-bold text-white">
                {activeHospitalRoute.hospital.nama}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                <span>
                  Jarak:{" "}
                  <b className="font-mono text-white">
                    {(activeHospitalRoute.distanceMeters / 1000).toFixed(2)} km
                  </b>
                </span>
                <span>
                  Estimasi:{" "}
                  <b className="font-mono text-emerald-400">
                    {Math.max(
                      1,
                      Math.round(activeHospitalRoute.durationSeconds / 60)
                    )}{" "}
                    menit
                  </b>
                </span>
                {activeHospitalRoute.hospital.telepon && (
                  <a
                    href={`tel:${activeHospitalRoute.hospital.telepon}`}
                    className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                  >
                    <Phone className="h-3 w-3" />
                    {activeHospitalRoute.hospital.telepon}
                  </a>
                )}
              </div>
              {activeHospitalRoute.fallback && (
                <div className="mt-1 text-[10px] text-amber-300">
                  Layanan rute sedang sibuk — menampilkan estimasi garis lurus.
                  Gunakan Google Maps untuk navigasi belokan.
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <a
                href={buildGoogleMapsDirectionsUrl(
                  {
                    lat: activeHospitalRoute.fromLat,
                    lng: activeHospitalRoute.fromLng,
                  },
                  {
                    lat: activeHospitalRoute.hospital.lat,
                    lng: activeHospitalRoute.hospital.lng,
                  }
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-sky-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Buka di Google Maps</span>
              </a>
              <button
                type="button"
                onClick={() => setActiveHospitalRoute(null)}
                className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>Tutup Rute</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Titik Rujukan */}
      <ModalShell
        open={plotModalOpen}
        onClose={() => setPlotModalOpen(false)}
        title={
          editingRujukan ? "Edit Titik Rujukan" : "Plot Titik Rujukan Baru"
        }
        subtitle="Titik akan tersimpan di database Supabase dan muncul langsung di Peta Live."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveRujukan} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Nama Titik / Faskes *
            </label>
            <input
              type="text"
              required
              value={rujukanForm.nama}
              onChange={(e) =>
                setRujukanForm((p) => ({ ...p, nama: e.target.value }))
              }
              placeholder="Contoh: RSUD Tarakan Jakarta"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Kategori
              </label>
              <select
                value={rujukanForm.kategori}
                onChange={(e) =>
                  setRujukanForm((p) => ({
                    ...p,
                    kategori: e.target.value as TitikRujukanKategori,
                  }))
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="rs_pemerintah">RS Pemerintah</option>
                <option value="rs_swasta">RS Swasta</option>
                <option value="puskesmas">Puskesmas</option>
                <option value="pustu">Pustu / PKM Kel</option>
                <option value="klinik">Klinik</option>
                <option value="posko">Pos Kesehatan</option>
                <option value="lainnya">Lainnya</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Telepon / IGD
              </label>
              <input
                type="text"
                value={rujukanForm.telepon}
                onChange={(e) =>
                  setRujukanForm((p) => ({ ...p, telepon: e.target.value }))
                }
                placeholder="021-xxxxxxx"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Alamat
            </label>
            <textarea
              rows={2}
              value={rujukanForm.alamat}
              onChange={(e) =>
                setRujukanForm((p) => ({ ...p, alamat: e.target.value }))
              }
              placeholder="Alamat lengkap faskes..."
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Keterangan
            </label>
            <input
              type="text"
              value={rujukanForm.keterangan}
              onChange={(e) =>
                setRujukanForm((p) => ({ ...p, keterangan: e.target.value }))
              }
              placeholder="Catatan tambahan (opsional)"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-zinc-400">
                Latitude
              </label>
              <input
                type="number"
                step="any"
                required
                value={rujukanForm.lat}
                onChange={(e) =>
                  setRujukanForm((p) => ({
                    ...p,
                    lat: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-200 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-zinc-400">
                Longitude
              </label>
              <input
                type="number"
                step="any"
                required
                value={rujukanForm.lng}
                onChange={(e) =>
                  setRujukanForm((p) => ({
                    ...p,
                    lng: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-200 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {rujukanError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {rujukanError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPlotModalOpen(false)}
              className="btn-tactile cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingRujukan}
              className="btn-tactile cursor-pointer rounded-xl bg-sky-500 px-4 py-2 font-bold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {savingRujukan
                ? "Menyimpan..."
                : editingRujukan
                  ? "Simpan Perubahan"
                  : "Simpan Titik"}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
