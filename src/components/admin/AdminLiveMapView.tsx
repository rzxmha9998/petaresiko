"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Camera,
  ChevronDown,
  Compass,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  Flame,
  Gauge,
  Globe,
  Layers,
  LayoutGrid,
  LocateFixed,
  Lock,
  MapPin,
  Move,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Phone,
  Plus,
  Printer,
  Radar,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Route,
  Search,
  SlidersHorizontal,
  TrafficCone,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import EvacuationInfographicOverlay from "@/components/admin/EvacuationInfographicOverlay";
import PlotingSummaryCard from "@/components/admin/PlotingSummaryCard";
import ModalShell from "@/components/common/ModalShell";
import type {
  ActiveHospitalRoute,
  DraftRadarState,
  MapBoundsTarget,
  MapFlyTarget,
} from "@/components/maps/AdminRiskMap";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import { isOfficerGpsLive } from "@/components/maps/officerIcon";
import {
  PLOTING_ASSET_CATALOG,
  PLOTING_BADGE_COLORS,
  getPlotingAssetMeta,
} from "@/components/maps/plotingMarker";
import { JAKARTA_CENTER, JAKARTA_DEFAULT_ZOOM } from "@/data/jakartaRiskZones";
import { isBundaranHiActivity } from "@/lib/cctv/bundaranHiCctv";
import { normalizeManualRsList } from "@/lib/geo/evacuationGeometry";
import {
  formatPipelineLength,
  getGasPressureMeta,
  getPipelineMidpointLngLat,
  normalizeCoordinatesList,
  parseGasPipelineFile,
  type ParsedGasPipelineDraft,
} from "@/lib/geo/gasPipelineParser";
import { formatDistanceKm, getNearestHospitals } from "@/lib/geo/nearestHospital";
import {
  buildGoogleMapsDirectionsUrl,
  findBestRoadRoute,
} from "@/lib/geo/osrmRoute";
import type {
  EvacuationHospitalManualItem,
  JalurEvakuasi,
  JalurPipaGas,
  KegiatanKategori,
  KegiatanPloting,
  LokasiPetugas,
  OfficerTrackingState,
  PlotingItem,
  PlotingItemTipe,
  PosisiKartuEvakuasi,
  TekananPipaGas,
  TitikRujukan,
  TitikRujukanKategori,
  ZonaRisiko,
} from "@/types/database";

const AdminRiskMap = dynamic(() => import("@/components/maps/AdminRiskMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#090b0f] text-sm text-zinc-400">
      Memuat Peta Live 3D SiagaGIS DKI Jakarta...
    </div>
  ),
});

const BundaranHiCctvPanel = dynamic(
  () => import("@/components/admin/BundaranHiCctvPanel"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center border-t border-slate-800 bg-slate-950 text-xs text-slate-400">
        Memuat Panel CCTV Bundaran HI...
      </div>
    ),
  }
);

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
    kegiatanPlotingList,
    plotingItems,
    jalurEvakuasiList,
    jalurPipaGasList,
    nowMs,
    requestingLocId,
    requestOfficerLocation,
    forceOfficerOffline,
    fetchOfficerRoute,
    saveConcentricRadarGroup,
    toggleRadarPublish,
    deleteRadarZone,
    createTitikRujukan,
    updateTitikRujukan,
    deleteTitikRujukan,
    createKegiatanPloting,
    updateKegiatanPloting,
    toggleKegiatanPublish,
    deleteKegiatanPloting,
    createPlotingItem,
    updatePlotingItem,
    deletePlotingItem,
    createJalurEvakuasi,
    updateJalurEvakuasi,
    deleteJalurEvakuasi,
    createJalurPipaGas,
    createBulkJalurPipaGas,
    updateJalurPipaGas,
    deleteJalurPipaGas,
    syncRsDinkes,
  } = useAdminData();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<
    "petugas" | "ploting" | "radar" | "pipa"
  >("petugas");
  const [layerPopoverOpen, setLayerPopoverOpen] = useState(false);
  const [cameraPopoverOpen, setCameraPopoverOpen] = useState(false);
  const [kegiatanPopoverOpen, setKegiatanPopoverOpen] = useState(false);
  const topLeftZoneRef = useRef<HTMLDivElement | null>(null);
  const topRightZoneRef = useRef<HTMLDivElement | null>(null);
  const bottomDockRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState<
    "ALL" | "Ambulans" | "TRC" | "TRC Ranger"
  >("ALL");

  const [basemap, setBasemap] = useState<BasemapId>("esri_gis");
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showGovHospitalLayer, setShowGovHospitalLayer] = useState(true);
  const [showPrivateHospitalLayer, setShowPrivateHospitalLayer] = useState(true);
  const [showClinicLayer, setShowClinicLayer] = useState(false);
  const [showPlotingLayer, setShowPlotingLayer] = useState(true);
  const [showEvacuationLayer, setShowEvacuationLayer] = useState(true);
  const [showGasPipelineLayer, setShowGasPipelineLayer] = useState(false);
  const [evacuationCardMode, setEvacuationCardMode] = useState(false);
  const [cctvPanelOpen, setCctvPanelOpen] = useState(false);
  const [cctvPanelMounted, setCctvPanelMounted] = useState(false);
  const [cctvPanelWidthPct, setCctvPanelWidthPct] = useState(40);
  const [isResizingCctvSplit, setIsResizingCctvSplit] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateTrigger, setRotateTrigger] = useState<{
    delta: number;
    seq: number;
  } | null>(null);

  // Modul Jalur Pipa Gas State
  const [gasPickerOpen, setGasPickerOpen] = useState(false);
  const [isDrawingGasPipeline, setIsDrawingGasPipeline] = useState(false);
  const [draftGasPoints, setDraftGasPoints] = useState<[number, number][]>([]);
  const [gasModalOpen, setGasModalOpen] = useState(false);
  const [editingGasPipeline, setEditingGasPipeline] =
    useState<JalurPipaGas | null>(null);
  const [savingGas, setSavingGas] = useState(false);
  const [gasError, setGasError] = useState<string | null>(null);
  const [gasForm, setGasForm] = useState<{
    nama_jalur: string;
    operator: string;
    tekanan: TekananPipaGas;
    diameter: string;
    keterangan: string;
    coordinates: [number, number][];
  }>({
    nama_jalur: "",
    operator: "PGN",
    tekanan: "menengah",
    diameter: "",
    keterangan: "",
    coordinates: [],
  });
  const [gasImportModalOpen, setGasImportModalOpen] = useState(false);
  const [importingGas, setImportingGas] = useState(false);
  const [gasImportError, setGasImportError] = useState<string | null>(null);
  const [gasImportSuccess, setGasImportSuccess] = useState<string | null>(null);
  const [gasImportFileName, setGasImportFileName] = useState("");
  const [gasImportParsed, setGasImportParsed] = useState<
    ParsedGasPipelineDraft[]
  >([]);
  const [gasImportDefaults, setGasImportDefaults] = useState<{
    operator: string;
    tekanan: TekananPipaGas;
    diameter: string;
  }>({
    operator: "PGN",
    tekanan: "menengah",
    diameter: "",
  });
  const [pipaSearchQuery, setPipaSearchQuery] = useState("");

  const mapViewportRef = useRef({
    lat: JAKARTA_CENTER[0],
    lng: JAKARTA_CENTER[1],
    zoom: 15.5,
  });

  // Modul Ploting Kegiatan State
  const [activeKegiatanId, setActiveKegiatanId] = useState<string | null>(null);
  const [showAllPloting, setShowAllPloting] = useState(false);
  const [fitBoundsTarget, setFitBoundsTarget] = useState<MapBoundsTarget | null>(
    null
  );
  const [briefingMode, setBriefingMode] = useState(false);
  const [plotPickerOpen, setPlotPickerOpen] = useState(false);
  const [activePlotingType, setActivePlotingType] =
    useState<PlotingItemTipe | null>(null);
  const [movingPlotingItemId, setMovingPlotingItemId] = useState<string | null>(
    null
  );
  const [isUnlockDragPloting, setIsUnlockDragPloting] = useState(false);
  const [globalPlotingScale, setGlobalPlotingScale] = useState<number>(1.0);
  const [globalEvacScale, setGlobalEvacScale] = useState<number>(1.0);

  // Modul Jalur Evakuasi & Kartu Infografis State
  const exportRootRef = useRef<HTMLDivElement | null>(null);
  const [isPickingEvacuation, setIsPickingEvacuation] = useState<
    "start" | "end" | null
  >(null);
  const [draftEvacStart, setDraftEvacStart] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [evacModalOpen, setEvacModalOpen] = useState(false);
  const [editingJalur, setEditingJalur] = useState<JalurEvakuasi | null>(null);
  const [savingEvac, setSavingEvac] = useState(false);
  const [evacError, setEvacError] = useState<string | null>(null);
  const [evacForm, setEvacForm] = useState<{
    kegiatan_id: string;
    nama_jalur: string;
    start_lat: number;
    start_lng: number;
    end_lat: number;
    end_lng: number;
    posisi_kartu: PosisiKartuEvakuasi;
    urutan: number;
    warna: string;
    catatan: string;
    scale: number;
    rs_terdekat: EvacuationHospitalManualItem[];
  }>({
    kegiatan_id: "",
    nama_jalur: "",
    start_lat: -6.195,
    start_lng: 106.823,
    end_lat: -6.19,
    end_lng: 106.823,
    posisi_kartu: "kiri",
    urutan: 1,
    warna: "#E11D48",
    catatan: "",
    scale: 1.0,
    rs_terdekat: [],
  });
  const [manualRsNama, setManualRsNama] = useState("");
  const [manualRsJarak, setManualRsJarak] = useState("");
  const [arrowScreenPoints, setArrowScreenPoints] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [exportingPng, setExportingPng] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [kegiatanModalOpen, setKegiatanModalOpen] = useState(false);
  const [editingKegiatan, setEditingKegiatan] =
    useState<KegiatanPloting | null>(null);
  const [kegiatanNama, setKegiatanNama] = useState("");
  const [kegiatanKategori, setKegiatanKategori] =
    useState<KegiatanKategori>("kegiatan");
  const [kegiatanKeterangan, setKegiatanKeterangan] = useState("");
  const [savingKegiatan, setSavingKegiatan] = useState(false);
  const [updatingKegiatanKategoriId, setUpdatingKegiatanKategoriId] = useState<
    string | null
  >(null);
  const [kegiatanError, setKegiatanError] = useState<string | null>(null);
  const [publishingTargetId, setPublishingTargetId] = useState<string | null>(null);
  const [mobileDockExpanded, setMobileDockExpanded] = useState(false);

  const [plotingItemModalOpen, setPlotingItemModalOpen] = useState(false);
  const [editingPlotingItem, setEditingPlotingItem] =
    useState<PlotingItem | null>(null);
  const [savingPlotingItem, setSavingPlotingItem] = useState(false);
  const [plotingItemError, setPlotingItemError] = useState<string | null>(null);
  const [plotingQuickKegiatanName, setPlotingQuickKegiatanName] = useState("");
  const [plotingForm, setPlotingForm] = useState<{
    kegiatan_id: string;
    tipe: PlotingItemTipe;
    nama: string;
    badge_color: string;
    keterangan: string;
    lat: number;
    lng: number;
    rotation: number;
    scale: number;
  }>({
    kegiatan_id: "",
    tipe: "tenda",
    nama: "",
    badge_color: "#0284C7",
    keterangan: "",
    lat: -6.195,
    lng: 106.823,
    rotation: 0,
    scale: 1.0,
  });

  useEffect(() => {
    if (kegiatanPlotingList.length === 0) {
      if (activeKegiatanId !== null) setActiveKegiatanId(null);
      return;
    }
    if (
      !activeKegiatanId ||
      !kegiatanPlotingList.some((k) => k.id === activeKegiatanId)
    ) {
      setActiveKegiatanId(kegiatanPlotingList[0].id);
    }
  }, [kegiatanPlotingList, activeKegiatanId]);

  const activeKegiatan: KegiatanPloting | null = useMemo(
    () =>
      kegiatanPlotingList.find((k) => k.id === activeKegiatanId) ?? null,
    [kegiatanPlotingList, activeKegiatanId]
  );

  const kegiatanNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const k of kegiatanPlotingList) {
      map[k.id] = k.nama_kegiatan;
    }
    return map;
  }, [kegiatanPlotingList]);

  const isBundaranHiActive = useMemo(
    () => !showAllPloting && isBundaranHiActivity(activeKegiatan?.nama_kegiatan),
    [activeKegiatan, showAllPloting]
  );

  const showBundaranHiCctvSplit =
    cctvPanelOpen && isBundaranHiActive && !briefingMode && !evacuationCardMode;

  useEffect(() => {
    if (!isBundaranHiActive) {
      setCctvPanelOpen(false);
    }
  }, [isBundaranHiActive]);

  useEffect(() => {
    if (showBundaranHiCctvSplit) {
      setCctvPanelMounted(true);
      return;
    }
    if (!cctvPanelMounted) return;
    const timer = setTimeout(() => {
      setCctvPanelMounted(false);
    }, 450);
    return () => clearTimeout(timer);
  }, [showBundaranHiCctvSplit, cctvPanelMounted]);

  useEffect(() => {
    if (!isResizingCctvSplit) return;
    const handlePointerMove = (e: PointerEvent) => {
      const rootEl = exportRootRef.current;
      if (!rootEl) return;
      const rect = rootEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nextPct = ((rect.right - e.clientX) / rect.width) * 100;
      setCctvPanelWidthPct(Math.max(32, Math.min(55, nextPct)));
    };
    const handlePointerUp = () => {
      setIsResizingCctvSplit(false);
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isResizingCctvSplit]);

  const activePlotingItems = useMemo(
    () =>
      activeKegiatan
        ? plotingItems.filter((item) => item.kegiatan_id === activeKegiatan.id)
        : [],
    [plotingItems, activeKegiatan]
  );

  const displayedPlotingItems = useMemo(
    () => (showAllPloting ? plotingItems : activePlotingItems),
    [showAllPloting, plotingItems, activePlotingItems]
  );

  const activeJalurEvakuasi = useMemo(() => {
    if (!activeKegiatan) return jalurEvakuasiList;
    return jalurEvakuasiList.filter(
      (j) => j.kegiatan_id === activeKegiatan.id || j.kegiatan_id === null
    );
  }, [jalurEvakuasiList, activeKegiatan]);

  const displayedJalurEvakuasi = useMemo(
    () => (showAllPloting ? jalurEvakuasiList : activeJalurEvakuasi),
    [showAllPloting, jalurEvakuasiList, activeJalurEvakuasi]
  );

  const handleToggleShowAllPloting = (nextValue?: boolean) => {
    const next = typeof nextValue === "boolean" ? nextValue : !showAllPloting;
    setShowAllPloting(next);
    if (!next) {
      if (activeKegiatan) handleFocusKegiatan(activeKegiatan);
      return;
    }

    setShowPlotingLayer(true);
    const coords: [number, number][] = [];
    for (const item of plotingItems) {
      if (Number.isFinite(item.lng) && Number.isFinite(item.lat)) {
        coords.push([item.lng, item.lat]);
      }
    }
    if (coords.length === 0) {
      for (const j of jalurEvakuasiList) {
        if (Number.isFinite(j.start_lng) && Number.isFinite(j.start_lat)) {
          coords.push([j.start_lng, j.start_lat]);
        }
        if (Number.isFinite(j.end_lng) && Number.isFinite(j.end_lat)) {
          coords.push([j.end_lng, j.end_lat]);
        }
      }
    }
    if (coords.length === 0) {
      for (const k of kegiatanPlotingList) {
        if (k.center_lng && k.center_lat) {
          coords.push([k.center_lng, k.center_lat]);
        }
      }
    }
    if (coords.length === 1) {
      setFlyTarget({
        lat: coords[0][1],
        lng: coords[0][0],
        zoom: 16,
        seq: Date.now(),
      });
    } else if (coords.length > 1) {
      let minLng = coords[0][0];
      let maxLng = coords[0][0];
      let minLat = coords[0][1];
      let maxLat = coords[0][1];
      for (const [lng, lat] of coords) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      if (
        Math.abs(maxLng - minLng) < 0.0005 &&
        Math.abs(maxLat - minLat) < 0.0005
      ) {
        setFlyTarget({
          lat: (minLat + maxLat) / 2,
          lng: (minLng + maxLng) / 2,
          zoom: 16,
          seq: Date.now(),
        });
      } else {
        setFitBoundsTarget({
          bounds: [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          seq: Date.now(),
        });
      }
    }
  };

  const activeLayerCount = useMemo(
    () =>
      [
        showRiskLayer,
        showRadarLayer,
        showTraffic,
        showGasPipelineLayer,
        showGovHospitalLayer,
        showPrivateHospitalLayer,
        showClinicLayer,
        showPlotingLayer,
        showEvacuationLayer,
      ].filter(Boolean).length,
    [
      showRiskLayer,
      showRadarLayer,
      showTraffic,
      showGasPipelineLayer,
      showGovHospitalLayer,
      showPrivateHospitalLayer,
      showClinicLayer,
      showPlotingLayer,
      showEvacuationLayer,
    ]
  );

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        kegiatanPopoverOpen &&
        topLeftZoneRef.current &&
        !topLeftZoneRef.current.contains(target)
      ) {
        setKegiatanPopoverOpen(false);
      }
      if (
        (layerPopoverOpen || cameraPopoverOpen) &&
        topRightZoneRef.current &&
        !topRightZoneRef.current.contains(target)
      ) {
        setLayerPopoverOpen(false);
        setCameraPopoverOpen(false);
      }
      if (
        (plotPickerOpen || gasPickerOpen) &&
        bottomDockRef.current &&
        !bottomDockRef.current.contains(target)
      ) {
        setPlotPickerOpen(false);
        setGasPickerOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLayerPopoverOpen(false);
        setCameraPopoverOpen(false);
        setKegiatanPopoverOpen(false);
        setPlotPickerOpen(false);
        setGasPickerOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    kegiatanPopoverOpen,
    layerPopoverOpen,
    cameraPopoverOpen,
    plotPickerOpen,
    gasPickerOpen,
  ]);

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

  // --- Handlers Modul Ploting Kegiatan ---
  const handleFocusKegiatan = (kegiatan: KegiatanPloting) => {
    const items = plotingItems.filter((i) => i.kegiatan_id === kegiatan.id);
    if (kegiatan.center_lat && kegiatan.center_lng) {
      setFlyTarget({
        lat: kegiatan.center_lat,
        lng: kegiatan.center_lng,
        zoom: kegiatan.zoom || 16,
        seq: Date.now(),
      });
      return;
    }
    if (items.length > 0) {
      const avgLat = items.reduce((sum, i) => sum + i.lat, 0) / items.length;
      const avgLng = items.reduce((sum, i) => sum + i.lng, 0) / items.length;
      setFlyTarget({
        lat: avgLat,
        lng: avgLng,
        zoom: 16.5,
        seq: Date.now(),
      });
    }
  };

  const handleOpenCreateKegiatan = () => {
    setEditingKegiatan(null);
    setKegiatanNama("");
    setKegiatanKategori("kegiatan");
    setKegiatanKeterangan("");
    setKegiatanError(null);
    setKegiatanModalOpen(true);
  };

  const handleOpenEditKegiatan = (kegiatan: KegiatanPloting) => {
    setEditingKegiatan(kegiatan);
    setKegiatanNama(kegiatan.nama_kegiatan);
    setKegiatanKategori(
      kegiatan.kategori === "krisis_kesehatan" ? "krisis_kesehatan" : "kegiatan"
    );
    setKegiatanKeterangan(kegiatan.keterangan ?? "");
    setKegiatanError(null);
    setKegiatanModalOpen(true);
  };

  const handleToggleKegiatanKategori = async (kegiatan: KegiatanPloting) => {
    const nextKategori: KegiatanKategori =
      kegiatan.kategori === "krisis_kesehatan" ? "kegiatan" : "krisis_kesehatan";
    setUpdatingKegiatanKategoriId(kegiatan.id);
    try {
      await updateKegiatanPloting(kegiatan.id, { kategori: nextKategori });
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengubah kategori kegiatan ploting."
      );
    } finally {
      setUpdatingKegiatanKategoriId(null);
    }
  };

  const handleSaveKegiatan = async (e: FormEvent) => {
    e.preventDefault();
    if (!kegiatanNama.trim()) {
      setKegiatanError("Nama kegiatan wajib diisi.");
      return;
    }
    setSavingKegiatan(true);
    setKegiatanError(null);
    try {
      if (editingKegiatan) {
        await updateKegiatanPloting(editingKegiatan.id, {
          nama_kegiatan: kegiatanNama.trim().toUpperCase(),
          kategori: kegiatanKategori,
          keterangan: kegiatanKeterangan.trim() || null,
        });
        setKegiatanModalOpen(false);
        setEditingKegiatan(null);
      } else {
        const created = await createKegiatanPloting({
          nama_kegiatan: kegiatanNama.trim().toUpperCase(),
          kategori: kegiatanKategori,
          keterangan: kegiatanKeterangan.trim() || null,
          center_lat: Number(mapViewportRef.current.lat.toFixed(6)),
          center_lng: Number(mapViewportRef.current.lng.toFixed(6)),
          zoom: Number(mapViewportRef.current.zoom.toFixed(2)),
          is_published_to_petugas: false,
        });
        setActiveKegiatanId(created.id);
        setShowPlotingLayer(true);
        setDrawerOpen(true);
        setDrawerTab("ploting");
        setKegiatanModalOpen(false);
      }
    } catch (err) {
      setKegiatanError(
        err instanceof Error
          ? err.message
          : editingKegiatan
            ? "Gagal memperbarui kegiatan ploting."
            : "Gagal membuat kegiatan ploting."
      );
    } finally {
      setSavingKegiatan(false);
    }
  };

  const handleToggleKegiatanPublish = async (kegiatan: KegiatanPloting) => {
    setPublishingTargetId(kegiatan.id);
    try {
      await toggleKegiatanPublish(
        kegiatan.id,
        !Boolean(kegiatan.is_published_to_petugas)
      );
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengubah status tampil ke petugas."
      );
    } finally {
      setPublishingTargetId(null);
    }
  };

  const handleToggleRadarPublish = async (zone: ZonaRisiko) => {
    const targetKey = zone.group_id ?? zone.id;
    setPublishingTargetId(targetKey);
    try {
      await toggleRadarPublish(zone, !Boolean(zone.is_published_to_petugas));
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengubah status tampil radar ke petugas."
      );
    } finally {
      setPublishingTargetId(null);
    }
  };

  const handleDeleteKegiatan = async (kegiatan: KegiatanPloting) => {
    if (
      !window.confirm(
        `Hapus kegiatan "PLOTING ${kegiatan.nama_kegiatan}" beserta seluruh titik item di dalamnya?`
      )
    ) {
      return;
    }
    try {
      await deleteKegiatanPloting(kegiatan.id);
      setBriefingMode(false);
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus kegiatan ploting."
      );
    }
  };

  const handleSelectPlotingAssetType = (tipe: PlotingItemTipe) => {
    setIsPickingRadar(false);
    setIsPlottingRujukan(false);
    setMovingPlotingItemId(null);
    setActivePlotingType((prev) => (prev === tipe ? null : tipe));
    setShowPlotingLayer(true);
    setPlotPickerOpen(false);
  };

  const handlePickPlotingCoord = (lat: number, lng: number) => {
    const tipe = activePlotingType ?? "tenda";
    const meta = getPlotingAssetMeta(tipe);
    setEditingPlotingItem(null);
    setPlotingItemError(null);
    setPlotingQuickKegiatanName("");
    setPlotingForm({
      kegiatan_id: activeKegiatanId ?? "",
      tipe,
      nama: tipe === "stage" ? "STAGE" : tipe === "vip" ? "AREA VIP" : "",
      badge_color: meta.defaultColor,
      keterangan: "",
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      rotation: tipe === "stage" ? -6 : 0,
      scale: 1.0,
    });
    setActivePlotingType(null);
    setPlotingItemModalOpen(true);
  };

  const handleEditPlotingItem = (item: PlotingItem) => {
    const meta = getPlotingAssetMeta(item.tipe);
    setEditingPlotingItem(item);
    setPlotingItemError(null);
    setPlotingQuickKegiatanName("");
    setPlotingForm({
      kegiatan_id: item.kegiatan_id,
      tipe: item.tipe,
      nama: item.nama,
      badge_color: item.badge_color || meta.defaultColor,
      keterangan: item.keterangan ?? "",
      lat: item.lat,
      lng: item.lng,
      rotation: item.rotation ?? 0,
      scale: typeof item.scale === "number" && Number.isFinite(item.scale) ? item.scale : 1.0,
    });
    setPlotingItemModalOpen(true);
  };

  const handleStartMovePlotingItem = (item: PlotingItem) => {
    setIsPickingRadar(false);
    setIsPlottingRujukan(false);
    setActivePlotingType(null);
    setPlotPickerOpen(false);
    setMovingPlotingItemId(item.id);
  };

  const handleMovePlotingItemCoord = async (
    id: string,
    lat: number,
    lng: number
  ) => {
    setMovingPlotingItemId(null);
    try {
      await updatePlotingItem(id, {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      });
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal memindahkan posisi item."
      );
    }
  };

  const handleDeletePlotingItem = async (item: PlotingItem) => {
    if (!window.confirm(`Hapus item ploting "${item.nama}"?`)) return;
    try {
      await deletePlotingItem(item.id);
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus item ploting."
      );
    }
  };

  const handleResizePlotingItem = async (item: PlotingItem, delta: number) => {
    const base =
      typeof item.scale === "number" && Number.isFinite(item.scale)
        ? item.scale
        : 1.0;
    const nextScale = Math.max(
      0.4,
      Math.min(2.5, Number((base + delta).toFixed(2)))
    );
    try {
      await updatePlotingItem(item.id, { scale: nextScale });
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal mengubah ukuran item."
      );
    }
  };

  const handleResizeJalurEvakuasi = async (
    jalur: JalurEvakuasi,
    delta: number
  ) => {
    const base =
      typeof jalur.scale === "number" && Number.isFinite(jalur.scale)
        ? jalur.scale
        : 1.0;
    const nextScale = Math.max(
      0.4,
      Math.min(2.5, Number((base + delta).toFixed(2)))
    );
    try {
      await updateJalurEvakuasi(jalur.id, { scale: nextScale });
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal mengubah ukuran panah."
      );
    }
  };

  const handleSavePlotingItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!plotingForm.nama.trim()) {
      setPlotingItemError("Nama titik / label wajib diisi.");
      return;
    }

    setSavingPlotingItem(true);
    setPlotingItemError(null);
    try {
      let targetKegiatanId = plotingForm.kegiatan_id;
      if (!targetKegiatanId) {
        if (!plotingQuickKegiatanName.trim()) {
          setPlotingItemError(
            "Pilih kegiatan atau isi nama kegiatan baru (mis. BUNDARAN HI)."
          );
          setSavingPlotingItem(false);
          return;
        }
        const createdKeg = await createKegiatanPloting({
          nama_kegiatan: plotingQuickKegiatanName.trim().toUpperCase(),
          center_lat: plotingForm.lat,
          center_lng: plotingForm.lng,
          zoom: Number(mapViewportRef.current.zoom.toFixed(2)),
        });
        targetKegiatanId = createdKeg.id;
        setActiveKegiatanId(createdKeg.id);
      }

      if (editingPlotingItem) {
        await updatePlotingItem(editingPlotingItem.id, {
          kegiatan_id: targetKegiatanId,
          tipe: plotingForm.tipe,
          nama: plotingForm.nama.trim(),
          badge_color: plotingForm.badge_color || null,
          keterangan: plotingForm.keterangan.trim() || null,
          lat: plotingForm.lat,
          lng: plotingForm.lng,
          rotation: plotingForm.rotation,
          scale: plotingForm.scale,
        });
      } else {
        await createPlotingItem({
          kegiatan_id: targetKegiatanId,
          tipe: plotingForm.tipe,
          nama: plotingForm.nama.trim(),
          badge_color: plotingForm.badge_color || null,
          keterangan: plotingForm.keterangan.trim() || null,
          lat: plotingForm.lat,
          lng: plotingForm.lng,
          rotation: plotingForm.rotation,
          scale: plotingForm.scale,
        });
      }
      setShowPlotingLayer(true);
      setDrawerOpen(true);
      setDrawerTab("ploting");
      setPlotingItemModalOpen(false);
    } catch (err) {
      setPlotingItemError(
        err instanceof Error ? err.message : "Gagal menyimpan item ploting."
      );
    } finally {
      setSavingPlotingItem(false);
    }
  };

  // --- Handlers Jalur Evakuasi & Mode Kartu Evakuasi ---
  const handleStartPickEvacuation = () => {
    setIsPickingRadar(false);
    setIsPlottingRujukan(false);
    setActivePlotingType(null);
    setPlotPickerOpen(false);
    setMovingPlotingItemId(null);
    setShowEvacuationLayer(true);
    if (isPickingEvacuation) {
      setIsPickingEvacuation(null);
      setDraftEvacStart(null);
    } else {
      setDraftEvacStart(null);
      setIsPickingEvacuation("start");
    }
  };

  const handlePickEvacuationCoord = (lat: number, lng: number) => {
    const fixedLat = Number(lat.toFixed(6));
    const fixedLng = Number(lng.toFixed(6));
    if (isPickingEvacuation === "start") {
      setDraftEvacStart({ lat: fixedLat, lng: fixedLng });
      setIsPickingEvacuation("end");
      return;
    }
    if (isPickingEvacuation === "end" && draftEvacStart) {
      const autoSide: PosisiKartuEvakuasi =
        fixedLng < draftEvacStart.lng ? "kiri" : "kanan";
      setEditingJalur(null);
      setEvacError(null);
      setEvacForm({
        kegiatan_id: activeKegiatan?.id ?? "",
        nama_jalur: "",
        start_lat: draftEvacStart.lat,
        start_lng: draftEvacStart.lng,
        end_lat: fixedLat,
        end_lng: fixedLng,
        posisi_kartu: autoSide,
        urutan: activeJalurEvakuasi.length + 1,
        warna: "#E11D48",
        catatan: "",
        scale: 1.0,
        rs_terdekat: [],
      });
      setManualRsNama("");
      setManualRsJarak("");
      setIsPickingEvacuation(null);
      setDraftEvacStart(null);
      setEvacModalOpen(true);
    }
  };

  const handleEditJalurEvakuasi = (jalur: JalurEvakuasi) => {
    setEditingJalur(jalur);
    setEvacError(null);
    setEvacForm({
      kegiatan_id: jalur.kegiatan_id ?? "",
      nama_jalur: jalur.nama_jalur,
      start_lat: jalur.start_lat,
      start_lng: jalur.start_lng,
      end_lat: jalur.end_lat,
      end_lng: jalur.end_lng,
      posisi_kartu: jalur.posisi_kartu,
      urutan: jalur.urutan,
      warna: jalur.warna || "#E11D48",
      catatan: jalur.catatan ?? "",
      scale:
        typeof jalur.scale === "number" && Number.isFinite(jalur.scale)
          ? jalur.scale
          : 1.0,
      rs_terdekat: normalizeManualRsList(jalur.rs_terdekat),
    });
    setManualRsNama("");
    setManualRsJarak("");
    setEvacModalOpen(true);
  };

  const handleAddManualRs = () => {
    const nama = manualRsNama.trim();
    const jarak = manualRsJarak.trim();
    if (!nama) return;
    setEvacForm((p) => ({
      ...p,
      rs_terdekat: [...p.rs_terdekat, { nama, jarak }],
    }));
    setManualRsNama("");
    setManualRsJarak("");
  };

  const handleMoveManualRs = (index: number, direction: -1 | 1) => {
    setEvacForm((p) => {
      const target = index + direction;
      if (target < 0 || target >= p.rs_terdekat.length) return p;
      const next = [...p.rs_terdekat];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return { ...p, rs_terdekat: next };
    });
  };

  const handleRemoveManualRs = (index: number) => {
    setEvacForm((p) => ({
      ...p,
      rs_terdekat: p.rs_terdekat.filter((_, i) => i !== index),
    }));
  };

  const handleReverseJalurEvakuasi = async (jalur: JalurEvakuasi) => {
    try {
      await updateJalurEvakuasi(jalur.id, {
        start_lat: jalur.end_lat,
        start_lng: jalur.end_lng,
        end_lat: jalur.start_lat,
        end_lng: jalur.start_lng,
      });
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal membalik arah panah."
      );
    }
  };

  const handleSwapCardSideJalur = async (jalur: JalurEvakuasi) => {
    const nextSide: PosisiKartuEvakuasi =
      jalur.posisi_kartu === "kiri" ? "kanan" : "kiri";
    try {
      await updateJalurEvakuasi(jalur.id, { posisi_kartu: nextSide });
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal memindahkan sisi kartu."
      );
    }
  };

  const handleDeleteJalurEvakuasi = async (jalur: JalurEvakuasi) => {
    if (!window.confirm(`Hapus panah jalur "${jalur.nama_jalur}"?`)) return;
    try {
      await deleteJalurEvakuasi(jalur.id);
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus jalur evakuasi."
      );
    }
  };

  const handleSaveEvacForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!evacForm.nama_jalur.trim()) {
      setEvacError("Nama jalan / jalur evakuasi wajib diisi.");
      return;
    }
    setSavingEvac(true);
    setEvacError(null);
    try {
      const pendingNama = manualRsNama.trim();
      const finalRsList = pendingNama
        ? [
            ...evacForm.rs_terdekat,
            { nama: pendingNama, jarak: manualRsJarak.trim() },
          ]
        : evacForm.rs_terdekat;
      const payload = {
        kegiatan_id: evacForm.kegiatan_id || null,
        nama_jalur: evacForm.nama_jalur.trim().toUpperCase(),
        start_lat: evacForm.start_lat,
        start_lng: evacForm.start_lng,
        end_lat: evacForm.end_lat,
        end_lng: evacForm.end_lng,
        posisi_kartu: evacForm.posisi_kartu,
        urutan: evacForm.urutan,
        warna: evacForm.warna || "#E11D48",
        catatan: evacForm.catatan.trim() || null,
        scale: evacForm.scale,
        rs_terdekat: finalRsList,
      };
      if (editingJalur) {
        await updateJalurEvakuasi(editingJalur.id, payload);
      } else {
        await createJalurEvakuasi(payload);
      }
      setManualRsNama("");
      setManualRsJarak("");
      setShowEvacuationLayer(true);
      setEvacModalOpen(false);
    } catch (err) {
      setEvacError(
        err instanceof Error ? err.message : "Gagal menyimpan jalur evakuasi."
      );
    } finally {
      setSavingEvac(false);
    }
  };

  const handleExportEvacuationPng = async () => {
    const target = exportRootRef.current;
    if (!target) return;
    setExportingPng(true);
    setExportError(null);
    try {
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(target, {
        pixelRatio: 2,
        cacheBust: false,
        filter: (node) => {
          if (node instanceof HTMLElement && node.classList.contains("no-export")) {
            return false;
          }
          return true;
        },
      });
      const link = document.createElement("a");
      const slug = (activeKegiatan?.nama_kegiatan ?? "jakarta")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      link.download = `jalur-evakuasi-${slug || "siagagis"}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      setExportError(
        showTraffic
          ? "Ekspor PNG terblokir oleh tile Lalu Lintas. Matikan layer Lalu Lintas sebentar lalu coba lagi."
          : err instanceof Error
            ? `Gagal mengekspor PNG: ${err.message}`
            : "Gagal mengekspor PNG peta evakuasi."
      );
    } finally {
      setExportingPng(false);
    }
  };

  // --- Handlers Jalur Pipa Gas ---
  const handleStartDrawGasPipeline = () => {
    setIsPickingRadar(false);
    setIsPlottingRujukan(false);
    setActivePlotingType(null);
    setPlotPickerOpen(false);
    setMovingPlotingItemId(null);
    setIsPickingEvacuation(null);
    setDraftEvacStart(null);
    setGasPickerOpen(false);
    setShowGasPipelineLayer(true);
    setDraftGasPoints([]);
    setIsDrawingGasPipeline(true);
  };

  const handlePickGasPoint = (lat: number, lng: number) => {
    setDraftGasPoints((prev) => [
      ...prev,
      [Number(lng.toFixed(6)), Number(lat.toFixed(6))],
    ]);
  };

  const handleFinishDrawGasPipeline = () => {
    if (draftGasPoints.length < 2) return;
    setEditingGasPipeline(null);
    setGasError(null);
    setGasForm({
      nama_jalur: "",
      operator: "PGN",
      tekanan: "menengah",
      diameter: "",
      keterangan: "",
      coordinates: draftGasPoints,
    });
    setIsDrawingGasPipeline(false);
    setDraftGasPoints([]);
    setGasModalOpen(true);
  };

  const handleEditJalurPipaGas = (pipa: JalurPipaGas) => {
    setEditingGasPipeline(pipa);
    setGasError(null);
    setGasForm({
      nama_jalur: pipa.nama_jalur,
      operator: pipa.operator ?? "",
      tekanan: pipa.tekanan,
      diameter: pipa.diameter ?? "",
      keterangan: pipa.keterangan ?? "",
      coordinates: normalizeCoordinatesList(pipa.coordinates),
    });
    setGasModalOpen(true);
  };

  const handleDeleteJalurPipaGas = async (pipa: JalurPipaGas) => {
    if (!window.confirm(`Hapus jalur pipa gas "${pipa.nama_jalur}"?`)) return;
    try {
      await deleteJalurPipaGas(pipa.id);
    } catch (err) {
      setRouteErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus jalur pipa gas."
      );
    }
  };

  const handleFocusGasPipeline = (pipa: JalurPipaGas) => {
    const coords = normalizeCoordinatesList(pipa.coordinates);
    const mid = getPipelineMidpointLngLat(coords);
    if (!mid) return;
    setShowGasPipelineLayer(true);
    setFlyTarget({
      lat: mid[1],
      lng: mid[0],
      zoom: 15.5,
      seq: Date.now(),
    });
  };

  const handleSaveGasForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!gasForm.nama_jalur.trim()) {
      setGasError("Nama jalur pipa gas wajib diisi.");
      return;
    }
    if (gasForm.coordinates.length < 2) {
      setGasError("Jalur pipa gas harus memiliki minimal 2 titik koordinat.");
      return;
    }

    setSavingGas(true);
    setGasError(null);
    try {
      const payload = {
        nama_jalur: gasForm.nama_jalur.trim(),
        operator: gasForm.operator.trim() || null,
        tekanan: gasForm.tekanan,
        diameter: gasForm.diameter.trim() || null,
        keterangan: gasForm.keterangan.trim() || null,
        coordinates: gasForm.coordinates,
      };
      if (editingGasPipeline) {
        await updateJalurPipaGas(editingGasPipeline.id, payload);
      } else {
        await createJalurPipaGas(payload);
      }
      setShowGasPipelineLayer(true);
      setGasModalOpen(false);
    } catch (err) {
      setGasError(
        err instanceof Error ? err.message : "Gagal menyimpan jalur pipa gas."
      );
    } finally {
      setSavingGas(false);
    }
  };

  const handleOpenGasImportModal = () => {
    setGasPickerOpen(false);
    setIsDrawingGasPipeline(false);
    setDraftGasPoints([]);
    setGasImportError(null);
    setGasImportSuccess(null);
    setGasImportFileName("");
    setGasImportParsed([]);
    setGasImportModalOpen(true);
  };

  const handleGasFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGasImportError(null);
    setGasImportSuccess(null);
    setGasImportFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseGasPipelineFile(file.name, text);
      if (parsed.length === 0) {
        setGasImportParsed([]);
        setGasImportError(
          "Tidak ditemukan fitur LineString / MultiLineString valid (minimal 2 koordinat) dalam file tersebut."
        );
        return;
      }
      setGasImportParsed(parsed);
    } catch (err) {
      setGasImportParsed([]);
      setGasImportError(
        err instanceof Error
          ? err.message
          : "Gagal membaca file GeoJSON / KML."
      );
    }
  };

  const handleBulkImportGasSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (gasImportParsed.length === 0) {
      setGasImportError("Pilih file .geojson atau .kml terlebih dahulu.");
      return;
    }

    setImportingGas(true);
    setGasImportError(null);
    setGasImportSuccess(null);
    try {
      const inputs = gasImportParsed.map((item) => ({
        nama_jalur: item.nama_jalur,
        operator: item.operator ?? (gasImportDefaults.operator.trim() || null),
        tekanan: item.tekanan ?? gasImportDefaults.tekanan,
        diameter: item.diameter ?? (gasImportDefaults.diameter.trim() || null),
        keterangan: item.keterangan,
        coordinates: item.coordinates,
      }));
      const inserted = await createBulkJalurPipaGas(inputs);
      setShowGasPipelineLayer(true);
      const firstMid = getPipelineMidpointLngLat(
        inserted[0]?.coordinates ?? gasImportParsed[0].coordinates
      );
      if (firstMid) {
        setFlyTarget({
          lat: firstMid[1],
          lng: firstMid[0],
          zoom: 14,
          seq: Date.now(),
        });
      }
      setGasImportSuccess(
        `Berhasil mengimpor ${inserted.length} jalur pipa gas ke Supabase.`
      );
      setGasImportModalOpen(false);
      setDrawerOpen(true);
      setDrawerTab("pipa");
    } catch (err) {
      setGasImportError(
        err instanceof Error
          ? err.message
          : "Gagal mengimpor jalur pipa gas."
      );
    } finally {
      setImportingGas(false);
    }
  };

  return (
    <div
      ref={exportRootRef}
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#090b0f] lg:flex-row"
    >
      {/* Left Map Pane (full-height on desktop; smoothly adapts to right CCTV panel) */}
      <div
        className={`relative h-full min-h-0 w-full min-w-0 flex-1 overflow-hidden ${
          isResizingCctvSplit
            ? ""
            : "transition-[width,flex-basis] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        }`}
      >
      {/* Full-Screen Map */}
      <AdminRiskMap
        officers={officers}
        radarZones={radarZones}
        titikRujukan={titikRujukan}
        plotingItems={displayedPlotingItems}
        kegiatanNameById={kegiatanNameById}
        jalurEvakuasiList={displayedJalurEvakuasi}
        jalurPipaGasList={jalurPipaGasList}
        showRiskLayer={showRiskLayer}
        showRadarLayer={showRadarLayer}
        showGovHospitalLayer={showGovHospitalLayer}
        showPrivateHospitalLayer={showPrivateHospitalLayer}
        showClinicLayer={showClinicLayer}
        showPlotingLayer={showPlotingLayer}
        showEvacuationLayer={showEvacuationLayer}
        showGasPipelineLayer={showGasPipelineLayer}
        evacuationCardMode={evacuationCardMode}
        globalPlotingScale={globalPlotingScale}
        globalEvacScale={globalEvacScale}
        showTraffic={showTraffic}
        basemap={basemap}
        selectedOfficerId={selectedOfficerId}
        routeOfficerId={routeOfficerId}
        routePoints={routePoints}
        activeHospitalRoute={activeHospitalRoute}
        isPickingRadar={isPickingRadar}
        isPlottingRujukan={isPlottingRujukan}
        isPlottingKegiatanItem={activePlotingType !== null}
        isPickingEvacuation={isPickingEvacuation}
        isDrawingGasPipeline={isDrawingGasPipeline}
        draftGasPoints={draftGasPoints}
        draftEvacuationStart={draftEvacStart}
        movingPlotingItemId={movingPlotingItemId}
        isUnlockDragPloting={
          isUnlockDragPloting && !briefingMode && !evacuationCardMode
        }
        draftRadar={draftRadar}
        flyTarget={flyTarget}
        fitBoundsTarget={fitBoundsTarget}
        is3D={is3D}
        autoRotate={autoRotate}
        rotateTrigger={rotateTrigger}
        onAutoRotateChange={setAutoRotate}
        onMapViewChange={(lat, lng, zoom) => {
          mapViewportRef.current = { lat, lng, zoom };
        }}
        onSelectOfficer={(id) => setSelectedOfficerId(id)}
        onPickRadarCoord={(lat, lng) =>
          setRadarForm((p) => ({ ...p, latitude: lat, longitude: lng }))
        }
        onPickPlotCoord={handlePickPlotCoord}
        onPickPlotingCoord={handlePickPlotingCoord}
        onPickEvacuationCoord={handlePickEvacuationCoord}
        onPickGasPoint={handlePickGasPoint}
        onMovePlotingItemCoord={(id, lat, lng) =>
          void handleMovePlotingItemCoord(id, lat, lng)
        }
        onEditPlotingItem={handleEditPlotingItem}
        onDeletePlotingItem={(item) => void handleDeletePlotingItem(item)}
        onStartMovePlotingItem={handleStartMovePlotingItem}
        onResizePlotingItem={(item, delta) =>
          void handleResizePlotingItem(item, delta)
        }
        onEditJalurEvakuasi={handleEditJalurEvakuasi}
        onReverseJalurEvakuasi={(jalur) => void handleReverseJalurEvakuasi(jalur)}
        onSwapCardSideJalur={(jalur) => void handleSwapCardSideJalur(jalur)}
        onDeleteJalurEvakuasi={(jalur) => void handleDeleteJalurEvakuasi(jalur)}
        onResizeJalurEvakuasi={(jalur, delta) =>
          void handleResizeJalurEvakuasi(jalur, delta)
        }
        onEditJalurPipaGas={handleEditJalurPipaGas}
        onDeleteJalurPipaGas={(pipa) => void handleDeleteJalurPipaGas(pipa)}
        onArrowScreenPointsChange={setArrowScreenPoints}
        onEditRujukan={handleEditRujukan}
        onDeleteRujukan={(item) => void handleDeleteRujukan(item)}
        onRequestHospitalRoute={(oId, kat) =>
          void handleRequestHospitalRoute(oId, kat)
        }
      />

      {/* Mode Kartu Evakuasi (Infografis Peta Satelit + Kartu RS Kiri/Kanan) */}
      {evacuationCardMode && (
        <EvacuationInfographicOverlay
          title={
            showAllPloting
              ? "JALUR EVAKUASI SEMUA PLOTINGAN"
              : activeKegiatan
                ? `JALUR EVAKUASI ${activeKegiatan.nama_kegiatan}`
                : "JALUR EVAKUASI"
          }
          jalurList={displayedJalurEvakuasi}
          arrowScreenPoints={arrowScreenPoints}
          containerRef={exportRootRef}
          exporting={exportingPng}
          exportError={exportError}
          onClearExportError={() => setExportError(null)}
          onExportPng={() => void handleExportEvacuationPng()}
          onExit={() => setEvacuationCardMode(false)}
        />
      )}

      {/* Mode Briefing (Print / Screenshot Infografis Bersih) */}
      {briefingMode && !evacuationCardMode && activeKegiatan && (
        <>
          <div className="panel-enter absolute left-3 top-3 z-[460] w-[265px]">
            <PlotingSummaryCard
              kegiatan={activeKegiatan}
              items={activePlotingItems}
              variant="briefing"
            />
          </div>
          <div className="no-print panel-enter absolute right-3 top-3 z-[460] flex items-center gap-2 rounded-xl border border-zinc-700/90 bg-[#0d1118]/95 p-1.5 shadow-xl">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-teal-400"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Cetak / Print</span>
            </button>
            <button
              type="button"
              onClick={() => setBriefingMode(false)}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              <X className="h-3.5 w-3.5" />
              <span>Keluar Mode Briefing</span>
            </button>
          </div>
        </>
      )}

      {/* ZONA 1 — Kiri Atas (Konteks: Panel Kontrol, Kegiatan Ploting Aktif, Mode Briefing) */}
      {!briefingMode && !evacuationCardMode && (
        <div
          ref={topLeftZoneRef}
          className="no-print no-export panel-enter absolute left-3 top-3 z-[415] flex max-w-[calc(100%-10.5rem)] flex-wrap items-center gap-2 sm:max-w-[calc(100%-17.5rem)]"
        >
          <button
            type="button"
            onClick={() => {
              setKegiatanPopoverOpen(false);
              setDrawerOpen((v) => !v);
            }}
            className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-slate-900/85 px-3 py-2 text-xs font-bold text-slate-100 shadow-xl backdrop-blur-md transition-colors hover:border-white/25 hover:bg-slate-900"
          >
            {drawerOpen ? (
              <PanelLeftClose className="h-4 w-4 text-sky-400" />
            ) : (
              <PanelLeftOpen className="h-4 w-4 text-emerald-400" />
            )}
            <span className="hidden sm:inline">Panel Kontrol</span>
            <span className="sm:hidden">Panel</span>
            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-300">
              {onlineOfficers.length}
            </span>
          </button>

          {/* Pill Pemilih Kegiatan Ploting Aktif / Mode Semua Plotingan */}
          <div className="relative">
            {kegiatanPlotingList.length > 0 && activeKegiatan ? (
              <button
                type="button"
                onClick={() => {
                  setLayerPopoverOpen(false);
                  setCameraPopoverOpen(false);
                  setKegiatanPopoverOpen((v) => !v);
                }}
                className={`btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-xl backdrop-blur-md transition-colors ${
                  showAllPloting
                    ? "border-sky-400/60 bg-sky-500/90 text-slate-950 hover:bg-sky-400"
                    : "border-white/10 bg-slate-900/85 text-teal-300 hover:border-teal-400/40"
                }`}
                title="Pilih kegiatan ploting atau tampilkan semua plotingan"
              >
                <Flag className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[115px] truncate sm:max-w-[190px]">
                  {showAllPloting
                    ? "Semua Plotingan"
                    : activeKegiatan.nama_kegiatan}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    showAllPloting
                      ? "bg-slate-950/20 text-slate-950"
                      : "bg-teal-500/20 text-teal-200"
                  }`}
                >
                  {displayedPlotingItems.length}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    showAllPloting ? "text-slate-900" : "text-slate-400"
                  } ${kegiatanPopoverOpen ? "rotate-180" : ""}`}
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenCreateKegiatan}
                className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-teal-500/35 bg-slate-900/85 px-3 py-2 text-xs font-bold text-teal-300 shadow-xl backdrop-blur-md transition-colors hover:border-teal-400/60"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Buat Kegiatan</span>
              </button>
            )}

            {kegiatanPopoverOpen && kegiatanPlotingList.length > 0 && (
              <div className="panel-enter absolute left-0 top-full z-[460] mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md">
                <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Kegiatan Ploting
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setKegiatanPopoverOpen(false);
                      handleOpenCreateKegiatan();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-300 hover:bg-teal-500/25"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Baru</span>
                  </button>
                </div>

                {/* Toggle Cepat Tampilkan Semua Plotingan */}
                <button
                  type="button"
                  onClick={() => {
                    handleToggleShowAllPloting();
                    setKegiatanPopoverOpen(false);
                  }}
                  className={`mb-1.5 flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11.5px] font-bold transition-colors ${
                    showAllPloting
                      ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-slate-950/60 text-slate-200 hover:border-sky-400/40 hover:text-sky-200"
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <span className="truncate">Tampilkan Semua Plotingan</span>
                  </span>
                  <span className="shrink-0 rounded-md bg-sky-500/25 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-sky-200">
                    {plotingItems.length}
                  </span>
                </button>

                <div className="thin-scroll max-h-56 space-y-1 overflow-y-auto">
                  {kegiatanPlotingList.map((k) => {
                    const selected = !showAllPloting && k.id === activeKegiatan?.id;
                    const count = plotingItems.filter(
                      (i) => i.kegiatan_id === k.id
                    ).length;
                    const isKrisis = k.kategori === "krisis_kesehatan";
                    const isPublished = Boolean(k.is_published_to_petugas);
                    return (
                      <div
                        key={k.id}
                        className={`flex items-center gap-1 rounded-xl px-1.5 py-1 transition-colors ${
                          selected
                            ? "border border-teal-500/40 bg-teal-500/15"
                            : "hover:bg-white/5"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowAllPloting(false);
                            setActiveKegiatanId(k.id);
                            setKegiatanPopoverOpen(false);
                            handleFocusKegiatan(k);
                          }}
                          className={`flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 px-1 py-1 text-left text-xs ${
                            selected
                              ? "font-bold text-teal-200"
                              : "text-slate-300 hover:text-white"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate">{k.nama_kegiatan}</div>
                            <div className="mt-0.5 flex items-center gap-1 text-[9.5px]">
                              <span
                                className={`rounded px-1.5 py-0.5 font-bold ${
                                  isKrisis
                                    ? "bg-rose-500/20 text-rose-300"
                                    : "bg-teal-500/15 text-teal-300"
                                }`}
                              >
                                {isKrisis ? "Krisis" : "Kegiatan"}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-bold ${
                                  isPublished
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-amber-500/20 text-amber-300"
                                }`}
                              >
                                {isPublished ? "Live" : "Draft"}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-300">
                            {count}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setKegiatanPopoverOpen(false);
                            handleOpenEditKegiatan(k);
                          }}
                          title="Edit nama & kategori plotingan ini"
                          aria-label={`Edit ${k.nama_kegiatan}`}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-slate-800/80 text-slate-300 hover:border-teal-400/50 hover:text-teal-200"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1.5 border-t border-white/10 pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setKegiatanPopoverOpen(false);
                      setDrawerOpen(true);
                      setDrawerTab("ploting");
                    }}
                    className="w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-center text-[11px] font-semibold text-sky-300 hover:bg-white/5"
                  >
                    Kelola di Panel Kontrol
                  </button>
                </div>
              </div>
            )}
          </div>

          {isBundaranHiActive && (
            <button
              type="button"
              onClick={() => {
                setLayerPopoverOpen(false);
                setCameraPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                setCctvPanelOpen((prev) => !prev);
              }}
              className={`btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-xl backdrop-blur-md transition-colors ${
                cctvPanelOpen
                  ? "border-sky-400/70 bg-sky-500 text-slate-950 hover:bg-sky-400"
                  : "border-sky-500/35 bg-slate-900/85 text-sky-300 hover:border-sky-400/60 hover:text-sky-200"
              }`}
              title={
                cctvPanelOpen
                  ? "Tutup Panel CCTV Bundaran HI dan hentikan seluruh stream"
                  : "Buka Panel Split-View 8 Kamera CCTV Bundaran HI"
              }
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>{cctvPanelOpen ? "Tutup CCTV" : "Buka CCTV"}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  cctvPanelOpen
                    ? "bg-slate-950/20 text-slate-950"
                    : "bg-sky-500/20 text-sky-200"
                }`}
              >
                30
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setLayerPopoverOpen(false);
              setCameraPopoverOpen(false);
              setKegiatanPopoverOpen(false);
              setCctvPanelOpen(false);
              setBriefingMode(true);
            }}
            className="btn-tactile hidden min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/85 px-3 py-2 text-xs font-bold text-slate-100 shadow-xl backdrop-blur-md transition-colors hover:border-teal-400/50 hover:text-teal-300 sm:inline-flex"
            title="Buka Mode Briefing Bersih (Print / Screenshot)"
          >
            <Printer className="h-3.5 w-3.5 text-teal-400" />
            <span>Mode Briefing</span>
          </button>
        </div>
      )}

      {/* Prompt Mode Interaktif (Top-Center, tidak menumpuk di sisi kiri/kanan) */}
      {!briefingMode &&
        !evacuationCardMode &&
        (isPickingRadar ||
          isPlottingRujukan ||
          activePlotingType ||
          movingPlotingItemId ||
          isUnlockDragPloting ||
          isPickingEvacuation ||
          isDrawingGasPipeline) && (
          <div className="no-print no-export panel-enter absolute left-1/2 top-16 z-[412] flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col items-center gap-1.5 sm:top-3">
            {isPickingRadar && (
              <div className="rounded-xl border border-amber-500/50 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-xl backdrop-blur-md">
                Klik peta untuk pilih pusat 3 cincin radar
              </div>
            )}
            {isPlottingRujukan && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-500/50 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-sky-300 shadow-xl backdrop-blur-md">
                <span>Klik lokasi di peta untuk plot titik rujukan</span>
                <button
                  type="button"
                  onClick={() => setIsPlottingRujukan(false)}
                  className="cursor-pointer rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                >
                  Batal
                </button>
              </div>
            )}
            {activePlotingType && (
              <div className="flex items-center gap-2 rounded-xl border border-teal-500/60 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-teal-300 shadow-xl backdrop-blur-md">
                <span>
                  Klik peta untuk menaruh{" "}
                  <b className="text-white">
                    {getPlotingAssetMeta(activePlotingType).label}
                  </b>
                </span>
                <button
                  type="button"
                  onClick={() => setActivePlotingType(null)}
                  className="cursor-pointer rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                >
                  Batal
                </button>
              </div>
            )}
            {movingPlotingItemId && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-500/60 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-sky-300 shadow-xl backdrop-blur-md">
                <span>Klik peta atau seret marker untuk memindahkan posisi</span>
                <button
                  type="button"
                  onClick={() => setMovingPlotingItemId(null)}
                  className="cursor-pointer rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                >
                  Batal
                </button>
              </div>
            )}
            {isUnlockDragPloting && !movingPlotingItemId && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/60 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-xl backdrop-blur-md">
                <Unlock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>
                  Mode Geser Ploting Aktif — seret ikon di peta untuk memindah
                </span>
                <button
                  type="button"
                  onClick={() => setIsUnlockDragPloting(false)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[10.5px] font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Lock className="h-3 w-3" />
                  <span>Kunci</span>
                </button>
              </div>
            )}
            {isPickingEvacuation && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/70 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-rose-200 shadow-xl backdrop-blur-md">
                <span>
                  {isPickingEvacuation === "start" ? (
                    <>
                      Langkah 1/2: Klik <b className="text-white">titik pangkal</b>{" "}
                      panah evakuasi di peta
                    </>
                  ) : (
                    <>
                      Langkah 2/2: Klik{" "}
                      <b className="text-white">ujung arah keluar</b> panah evakuasi
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsPickingEvacuation(null);
                    setDraftEvacStart(null);
                  }}
                  className="cursor-pointer rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                >
                  Batal
                </button>
              </div>
            )}
            {isDrawingGasPipeline && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-yellow-500/70 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-yellow-200 shadow-xl backdrop-blur-md">
                <Flame className="h-3.5 w-3.5 shrink-0 text-yellow-400" />
                <span>
                  Klik peta sepanjang jalur pipa gas (
                  <b className="tabular-nums text-white">
                    {draftGasPoints.length} titik
                  </b>
                  )
                </span>
                <button
                  type="button"
                  disabled={draftGasPoints.length === 0}
                  onClick={() => setDraftGasPoints((prev) => prev.slice(0, -1))}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10.5px] text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 className="h-3 w-3" />
                  Undo
                </button>
                <button
                  type="button"
                  disabled={draftGasPoints.length < 2}
                  onClick={handleFinishDrawGasPipeline}
                  className="cursor-pointer rounded-md bg-yellow-400 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-950 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Simpan Jalur
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawingGasPipeline(false);
                    setDraftGasPoints([]);
                  }}
                  className="cursor-pointer rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        )}

      {/* ZONA 2 — Kanan Atas (2 Tombol Popover Ringkas: Layer & Peta/Kamera) */}
      {!briefingMode && !evacuationCardMode && (
        <div
          ref={topRightZoneRef}
          className="no-print no-export panel-enter absolute right-3 top-3 z-[415] flex items-center gap-2"
        >
          {/* Popover 1: Layer */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setCameraPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                setLayerPopoverOpen((v) => !v);
              }}
              className={`btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold shadow-xl backdrop-blur-md transition-colors ${
                layerPopoverOpen
                  ? "border-sky-400/60 bg-slate-900 text-white"
                  : "border-white/10 bg-slate-900/85 text-slate-100 hover:border-white/25 hover:bg-slate-900"
              }`}
              title="Pengaturan Layer Peta & Skala Tampilan"
            >
              <Layers className="h-4 w-4 text-sky-400" />
              <span>Layer</span>
              <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-sky-300">
                {activeLayerCount}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  layerPopoverOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {layerPopoverOpen && (
              <div className="panel-enter thin-scroll absolute right-0 top-full z-[460] mt-2 max-h-[calc(100dvh-8.5rem)] w-[min(20rem,calc(100vw-1.5rem))] space-y-3.5 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
                    <span className="text-xs font-bold text-white">
                      Pengaturan Layer
                    </span>
                  </div>
                  <span className="text-[10.5px] font-semibold tabular-nums text-slate-400">
                    {activeLayerCount}/9 aktif
                  </span>
                </div>

                {/* Grup 1: Pemantauan */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Pemantauan
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowRiskLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showRiskLayer
                          ? "border-red-500/45 bg-red-500/15 text-red-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Zona Risiko</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRadarLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showRadarLayer
                          ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <Radar className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Radar 3 Cincin</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleTraffic}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showTraffic
                          ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <TrafficCone className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Lalu Lintas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowGasPipelineLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showGasPipelineLayer
                          ? "border-yellow-500/45 bg-yellow-500/15 text-yellow-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Pipa Gas</span>
                    </button>
                  </div>
                </div>

                {/* Grup 2: Faskes */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Faskes
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowGovHospitalLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showGovHospitalLayer
                          ? "border-sky-500/45 bg-sky-500/15 text-sky-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">RS Pemerintah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPrivateHospitalLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showPrivateHospitalLayer
                          ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">RS Swasta</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowClinicLayer((v) => !v)}
                      className={`btn-tactile col-span-2 flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showClinicLayer
                          ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span>Puskesmas / Pustu</span>
                    </button>
                  </div>
                </div>

                {/* Grup 3: Operasional + Skala */}
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Operasional &amp; Skala
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPlotingLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showPlotingLayer
                          ? "border-teal-500/45 bg-teal-500/15 text-teal-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <Flag className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Ploting Kegiatan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEvacuationLayer((v) => !v)}
                      className={`btn-tactile flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        showEvacuationLayer
                          ? "border-rose-500/45 bg-rose-500/15 text-rose-200"
                          : "border-white/5 bg-slate-950/60 text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Panah Evakuasi</span>
                    </button>
                  </div>

                  {/* Kontrol Skala Ploting & Panah */}
                  <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/70 p-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-teal-300">
                        Skala Ploting
                      </span>
                      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalPlotingScale((s) =>
                              Math.max(0.4, Number((s - 0.1).toFixed(2)))
                            )
                          }
                          className="h-6 w-6 cursor-pointer rounded-md font-bold text-slate-200 hover:bg-slate-800"
                          title="Perkecil semua plotingan"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => setGlobalPlotingScale(1.0)}
                          className="min-w-[42px] cursor-pointer text-center font-mono font-bold tabular-nums text-white"
                          title="Reset skala ploting ke 100%"
                        >
                          {Math.round(globalPlotingScale * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalPlotingScale((s) =>
                              Math.min(2.5, Number((s + 0.1).toFixed(2)))
                            )
                          }
                          className="h-6 w-6 cursor-pointer rounded-md font-bold text-slate-200 hover:bg-slate-800"
                          title="Perbesar semua plotingan"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-rose-300">
                        Skala Panah
                      </span>
                      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalEvacScale((s) =>
                              Math.max(0.4, Number((s - 0.1).toFixed(2)))
                            )
                          }
                          className="h-6 w-6 cursor-pointer rounded-md font-bold text-slate-200 hover:bg-slate-800"
                          title="Perkecil semua panah evakuasi"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => setGlobalEvacScale(1.0)}
                          className="min-w-[42px] cursor-pointer text-center font-mono font-bold tabular-nums text-white"
                          title="Reset skala panah ke 100%"
                        >
                          {Math.round(globalEvacScale * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalEvacScale((s) =>
                              Math.min(2.5, Number((s + 0.1).toFixed(2)))
                            )
                          }
                          className="h-6 w-6 cursor-pointer rounded-md font-bold text-slate-200 hover:bg-slate-800"
                          title="Perbesar semua panah evakuasi"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Popover 2: Peta & Kamera */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setLayerPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                setCameraPopoverOpen((v) => !v);
              }}
              className={`btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold shadow-xl backdrop-blur-md transition-colors ${
                cameraPopoverOpen
                  ? "border-sky-400/60 bg-slate-900 text-white"
                  : "border-white/10 bg-slate-900/85 text-slate-100 hover:border-white/25 hover:bg-slate-900"
              }`}
              title="Pengaturan Basemap & Kamera 3D"
            >
              <Globe className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">Peta &amp; Kamera</span>
              <span className="sm:hidden">Peta</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  cameraPopoverOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {cameraPopoverOpen && (
              <div className="panel-enter thin-scroll absolute right-0 top-full z-[460] mt-2 max-h-[calc(100dvh-8.5rem)] w-[min(18rem,calc(100vw-1.5rem))] space-y-3.5 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur-md">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Gaya Peta
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setBasemap(id)}
                        className={`btn-tactile cursor-pointer rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                          id === "esri_gis" ? "col-span-2" : ""
                        } ${
                          basemap === id
                            ? "border-sky-400/60 bg-sky-500 text-slate-950 shadow-sm"
                            : "border-white/5 bg-slate-950/60 text-slate-300 hover:border-white/15 hover:text-white"
                        }`}
                      >
                        {BASEMAPS[id].label}
                        {id === "esri_gis" ? " (Utama)" : ""}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Kamera 3D &amp; Rotasi
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoRotate(false);
                        setIs3D((v) => !v);
                      }}
                      className={`btn-tactile cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        is3D
                          ? "bg-sky-500 text-slate-950"
                          : "border border-slate-700 bg-slate-800 text-slate-200"
                      }`}
                    >
                      Mode: {is3D ? "3D" : "2D"}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoRotate(false);
                        setRotateTrigger({ delta: -35, seq: Date.now() });
                      }}
                      className="btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/5 bg-slate-950/60 py-2 text-[11px] font-semibold text-slate-200 hover:border-white/15 hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Kiri</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoRotate(false);
                        setRotateTrigger({ delta: 35, seq: Date.now() });
                      }}
                      className="btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/5 bg-slate-950/60 py-2 text-[11px] font-semibold text-slate-200 hover:border-white/15 hover:bg-slate-800"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Kanan</span>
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
                      className={`btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold ${
                        autoRotate
                          ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                          : "border-white/5 bg-slate-950/60 text-slate-200 hover:border-white/15 hover:bg-slate-800"
                      }`}
                    >
                      <Compass
                        className={`h-3.5 w-3.5 ${autoRotate ? "animate-spin" : ""}`}
                      />
                      <span>360°</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setAutoRotate(false);
                      setIs3D(true);
                      setFlyTarget({
                        lat: JAKARTA_CENTER[0],
                        lng: JAKARTA_CENTER[1],
                        zoom: JAKARTA_DEFAULT_ZOOM,
                        bearing: 0,
                        seq: Date.now(),
                      });
                    }}
                    className="btn-tactile flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>Reset Kamera (DKI Jakarta)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ZONA 3 — Bawah Tengah (Floating Action Dock Khusus Admin) */}
      {!briefingMode && !evacuationCardMode && (
        <div
          ref={bottomDockRef}
          className="no-print no-export panel-enter pointer-events-none absolute inset-x-3 bottom-3 z-[420] flex flex-col items-center md:pr-12"
        >
          {/* Popover Aset Ploting di atas Dock */}
          {plotPickerOpen && (
            <div className="panel-enter thin-scroll pointer-events-auto mb-2.5 max-h-[55dvh] w-[min(100%,640px)] overflow-y-auto rounded-2xl border border-teal-500/40 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between gap-3 text-[11px]">
                <span className="font-bold text-teal-300">
                  Pilih Aset Ploting
                  {activeKegiatan
                    ? ` — ${activeKegiatan.nama_kegiatan}`
                    : " (akan buat kegiatan baru)"}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenCreateKegiatan}
                    className="cursor-pointer rounded-md border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-300 hover:bg-teal-500/25"
                  >
                    + Buat Kegiatan
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlotPickerOpen(false)}
                    className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-white"
                    aria-label="Tutup pemilih aset"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {PLOTING_ASSET_CATALOG.map((asset) => (
                  <button
                    key={asset.tipe}
                    type="button"
                    onClick={() => handleSelectPlotingAssetType(asset.tipe)}
                    className={`btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                      activePlotingType === asset.tipe
                        ? "border-teal-400 bg-teal-500 text-slate-950"
                        : asset.accentClass
                    }`}
                  >
                    <img
                      src={asset.iconSrc}
                      alt={asset.label}
                      className="h-4 w-5 shrink-0 object-contain"
                    />
                    <span>{asset.label}</span>
                  </button>
                ))}
                <div className="mx-0.5 hidden h-5 w-px bg-slate-800 sm:block" />
                <button
                  type="button"
                  onClick={() => {
                    setIsPickingRadar(false);
                    setActivePlotingType(null);
                    setMovingPlotingItemId(null);
                    setPlotPickerOpen(false);
                    setIsPlottingRujukan(true);
                  }}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-500/50 hover:text-sky-300"
                >
                  <Building2 className="h-3.5 w-3.5 text-sky-400" />
                  <span>Titik Rujukan (RS / PKM)</span>
                </button>
              </div>
            </div>
          )}

          {/* Popover Tambah Jalur Pipa Gas di atas Dock */}
          {gasPickerOpen && (
            <div className="panel-enter pointer-events-auto mb-2.5 max-w-full rounded-2xl border border-yellow-500/40 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between gap-4 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-bold text-yellow-300">
                  <Flame className="h-3.5 w-3.5" />
                  <span>Tambah Jalur Pipa Gas</span>
                </span>
                <button
                  type="button"
                  onClick={() => setGasPickerOpen(false)}
                  className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-white"
                  aria-label="Tutup menu pipa gas"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={handleStartDrawGasPipeline}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-yellow-500/50 bg-yellow-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-yellow-300"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Gambar Manual di Peta</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenGasImportModal}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import GeoJSON / KML</span>
                </button>
              </div>
            </div>
          )}

          {/* Action Dock Pill Bar — Mobile compact FAB toggle + full dock on md+ */}
          <div className="pointer-events-auto mb-1 flex justify-center md:hidden">
            <button
              type="button"
              onClick={() => setMobileDockExpanded((v) => !v)}
              className="btn-tactile inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-slate-900/95 px-4 py-2 text-xs font-bold text-slate-100 shadow-2xl"
            >
              {mobileDockExpanded ? (
                <X className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Plus className="h-3.5 w-3.5 text-teal-400" />
              )}
              <span>{mobileDockExpanded ? "Tutup Aksi" : "Aksi Admin"}</span>
            </button>
          </div>
          <div
            className={`thin-scroll pointer-events-auto max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/90 p-1.5 shadow-2xl backdrop-blur-md ${
              mobileDockExpanded ? "flex" : "hidden md:flex"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setLayerPopoverOpen(false);
                setCameraPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                if (activePlotingType || isPlottingRujukan) {
                  setActivePlotingType(null);
                  setIsPlottingRujukan(false);
                  setPlotPickerOpen(false);
                } else {
                  setIsPickingEvacuation(null);
                  setDraftEvacStart(null);
                  setIsDrawingGasPipeline(false);
                  setDraftGasPoints([]);
                  setGasPickerOpen(false);
                  setPlotPickerOpen((v) => !v);
                }
              }}
              className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[11.5px] font-bold transition-colors ${
                plotPickerOpen || activePlotingType || isPlottingRujukan
                  ? "bg-teal-500 text-slate-950 shadow-sm"
                  : "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
              }`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>
                {activePlotingType || isPlottingRujukan
                  ? "Batal Ploting"
                  : "+ Ploting"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLayerPopoverOpen(false);
                setCameraPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                setGasPickerOpen(false);
                setIsDrawingGasPipeline(false);
                setDraftGasPoints([]);
                handleStartPickEvacuation();
              }}
              className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[11.5px] font-bold transition-colors ${
                isPickingEvacuation
                  ? "bg-rose-500 text-white shadow-sm"
                  : "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
              }`}
              title="Buat panah balok merah jalur evakuasi di peta (klik pangkal lalu ujung)"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isPickingEvacuation ? "Batal Panah" : "+ Panah Evakuasi"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLayerPopoverOpen(false);
                setCameraPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                if (isDrawingGasPipeline) {
                  setIsDrawingGasPipeline(false);
                  setDraftGasPoints([]);
                  setGasPickerOpen(false);
                } else {
                  setPlotPickerOpen(false);
                  setActivePlotingType(null);
                  setIsPlottingRujukan(false);
                  setIsPickingEvacuation(null);
                  setDraftEvacStart(null);
                  setGasPickerOpen((v) => !v);
                }
              }}
              className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[11.5px] font-bold transition-colors ${
                gasPickerOpen || isDrawingGasPipeline
                  ? "bg-yellow-400 text-slate-950 shadow-sm"
                  : "bg-yellow-500/15 text-yellow-300 hover:bg-yellow-500/25"
              }`}
              title="Gambar jalur pipa gas di peta atau import file GeoJSON/KML"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isDrawingGasPipeline ? "Batal Pipa Gas" : "+ Pipa Gas"}
              </span>
            </button>

            <div className="h-5 w-px shrink-0 bg-white/10" />

            <button
              type="button"
              onClick={() => {
                setIsUnlockDragPloting((prev) => {
                  const next = !prev;
                  if (next) {
                    setShowPlotingLayer(true);
                    setActivePlotingType(null);
                    setIsPlottingRujukan(false);
                    setPlotPickerOpen(false);
                    setIsPickingEvacuation(null);
                    setDraftEvacStart(null);
                    setIsDrawingGasPipeline(false);
                    setDraftGasPoints([]);
                    setGasPickerOpen(false);
                    setIsPickingRadar(false);
                  }
                  return next;
                });
              }}
              className={`btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-[11.5px] font-bold transition-colors ${
                isUnlockDragPloting
                  ? "border-amber-400/70 bg-amber-500 text-slate-950 shadow-sm hover:bg-amber-400"
                  : "border-white/10 bg-slate-950/60 text-slate-200 hover:border-white/25 hover:bg-slate-800"
              }`}
              title={
                isUnlockDragPloting
                  ? "Mode Geser Aktif — marker ploting dapat diseret. Klik untuk mengunci kembali."
                  : "Ploting Terkunci — aman dari geser tidak sengaja. Klik untuk membuka mode geser."
              }
            >
              {isUnlockDragPloting ? (
                <Unlock className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              )}
              <span>
                {isUnlockDragPloting ? "Mode Geser Aktif" : "Ploting Terkunci"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLayerPopoverOpen(false);
                setCameraPopoverOpen(false);
                setKegiatanPopoverOpen(false);
                setIsPickingRadar(false);
                setIsPlottingRujukan(false);
                setActivePlotingType(null);
                setPlotPickerOpen(false);
                setGasPickerOpen(false);
                setIsDrawingGasPipeline(false);
                setDraftGasPoints([]);
                setIsPickingEvacuation(null);
                setDraftEvacStart(null);
                setDrawerOpen(false);
                setCctvPanelOpen(false);
                setShowEvacuationLayer(true);
                setEvacuationCardMode(true);
              }}
              className="btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-500/40 bg-rose-600 px-3 py-2 text-[11.5px] font-bold text-white shadow-sm hover:bg-rose-500"
              title="Buka tampilan infografis kartu RS terdekat kiri & kanan peta siap ekspor PNG"
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
              <span>Mode Kartu Evakuasi</span>
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Floating Control Drawer */}
      {!briefingMode && !evacuationCardMode && drawerOpen && (
        <aside className="no-print no-export panel-enter absolute bottom-16 left-3 top-16 z-[450] flex w-[calc(100%-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900/95 shadow-2xl backdrop-blur-md sm:bottom-4">
          <div
            role="tablist"
            aria-label="Panel Kontrol Peta"
            className="grid grid-cols-4 gap-1 border-b border-white/10 p-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === "petugas"}
              onClick={() => setDrawerTab("petugas")}
              className={`btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[10.5px] font-semibold ${
                drawerTab === "petugas"
                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "text-zinc-400 hover:bg-[#121722] hover:text-zinc-200"
              }`}
            >
              <Users className="h-3 w-3 shrink-0" />
              <span>Petugas</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === "ploting"}
              onClick={() => setDrawerTab("ploting")}
              className={`btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[10.5px] font-semibold ${
                drawerTab === "ploting"
                  ? "border border-teal-500/40 bg-teal-500/15 text-teal-300"
                  : "text-zinc-400 hover:bg-[#121722] hover:text-zinc-200"
              }`}
            >
              <Flag className="h-3 w-3 shrink-0" />
              <span>Ploting</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === "radar"}
              onClick={() => setDrawerTab("radar")}
              className={`btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[10.5px] font-semibold ${
                drawerTab === "radar"
                  ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                  : "text-zinc-400 hover:bg-[#121722] hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3 w-3 shrink-0" />
              <span>Radar</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === "pipa"}
              onClick={() => setDrawerTab("pipa")}
              className={`btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[10.5px] font-semibold ${
                drawerTab === "pipa"
                  ? "border border-yellow-500/40 bg-yellow-500/15 text-yellow-300"
                  : "text-zinc-400 hover:bg-[#121722] hover:text-zinc-200"
              }`}
            >
              <Flame className="h-3 w-3 shrink-0" />
              <span>Pipa ({jalurPipaGasList.length})</span>
            </button>
          </div>

          <div
            key={drawerTab}
            className="panel-enter thin-scroll flex-1 overflow-y-auto p-3 space-y-3"
          >
            {drawerTab === "ploting" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-zinc-100">
                      Kegiatan Ploting
                    </div>
                    <div className="text-[10.5px] text-zinc-400">
                      Rencana pengamanan medis &amp; briefing
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCreateKegiatan}
                    className="btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-teal-500 px-2.5 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-teal-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Buat Kegiatan</span>
                  </button>
                </div>

                {/* Tombol Toggle "Tampilkan Semua Plotingan" */}
                <button
                  type="button"
                  onClick={() => handleToggleShowAllPloting()}
                  className={`btn-tactile flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                    showAllPloting
                      ? "border-sky-400/70 bg-sky-500/20 text-sky-100 shadow-sm"
                      : "border-zinc-800 bg-[#0b0e14] text-zinc-200 hover:border-sky-500/50 hover:bg-zinc-900"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-bold">
                      <Layers
                        className={`h-3.5 w-3.5 shrink-0 ${
                          showAllPloting ? "text-sky-300" : "text-zinc-400"
                        }`}
                      />
                      <span className="truncate">
                        Tampilkan Semua Plotingan ({plotingItems.length})
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-zinc-400">
                      {showAllPloting
                        ? `Aktif • menampilkan ${kegiatanPlotingList.length} kegiatan serentak`
                        : `Fokus 1 kegiatan (${activeKegiatan?.nama_kegiatan ?? "-"})`}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      showAllPloting
                        ? "bg-sky-400 text-slate-950"
                        : "bg-zinc-800 text-zinc-300"
                    }`}
                  >
                    {showAllPloting ? "ON" : "OFF"}
                  </span>
                </button>

                {kegiatanPlotingList.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-[10.5px] font-semibold text-zinc-400">
                      Pilih Kegiatan / Krisis Kesehatan Aktif
                    </label>
                    <select
                      value={activeKegiatanId ?? ""}
                      onChange={(e) => {
                        setShowAllPloting(false);
                        setActiveKegiatanId(e.target.value);
                      }}
                      className="w-full rounded-xl border border-zinc-800 bg-[#0b0e14] px-3 py-2 text-xs font-semibold text-zinc-100 focus:border-teal-500 focus:outline-none"
                    >
                      {kegiatanPlotingList.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.kategori === "krisis_kesehatan"
                            ? "[KRISIS]"
                            : "[KEGIATAN]"}{" "}
                          {k.nama_kegiatan} •{" "}
                          {k.is_published_to_petugas ? "Live Petugas" : "Draft"}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeKegiatan ? (
                  <>
                    <PlotingSummaryCard
                      kegiatan={activeKegiatan}
                      items={activePlotingItems}
                      variant="panel"
                    />

                    {/* Sakelar Kontrol Publikasi ke Akun Petugas */}
                    <div className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-300">
                          Visibilitas Akun Petugas
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            activeKegiatan.is_published_to_petugas
                              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                              : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                          }`}
                        >
                          {activeKegiatan.is_published_to_petugas
                            ? "Live di Petugas"
                            : "Draft Admin"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={publishingTargetId === activeKegiatan.id}
                        onClick={() =>
                          void handleToggleKegiatanPublish(activeKegiatan)
                        }
                        className={`btn-tactile mt-2 flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                          activeKegiatan.is_published_to_petugas
                            ? "border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                            : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                        }`}
                      >
                        {activeKegiatan.is_published_to_petugas ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Sembunyikan dari Petugas</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Tampilkan ke Petugas</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Ubah Kategori & Edit Nama Kegiatan */}
                    <div className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-300">
                          Kategori Plotingan
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            activeKegiatan.kategori === "krisis_kesehatan"
                              ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40"
                              : "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/40"
                          }`}
                        >
                          {activeKegiatan.kategori === "krisis_kesehatan"
                            ? "Krisis Kesehatan"
                            : "Ploting Kegiatan"}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={
                            updatingKegiatanKategoriId === activeKegiatan.id
                          }
                          onClick={() =>
                            void handleToggleKegiatanKategori(activeKegiatan)
                          }
                          className="btn-tactile inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[10.5px] font-bold text-zinc-200 hover:border-teal-400/50 hover:text-teal-200 disabled:opacity-60"
                        >
                          <ArrowLeftRight className="h-3 w-3 shrink-0" />
                          <span>
                            {updatingKegiatanKategoriId === activeKegiatan.id
                              ? "Menyimpan..."
                              : activeKegiatan.kategori === "krisis_kesehatan"
                                ? "Ke Kegiatan"
                                : "Ke Krisis"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditKegiatan(activeKegiatan)}
                          className="btn-tactile inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-2 py-1.5 text-[10.5px] font-bold text-sky-300 hover:bg-sky-500/25"
                        >
                          <Pencil className="h-3 w-3 shrink-0" />
                          <span>Edit Info</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleFocusKegiatan(activeKegiatan)}
                        className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 py-2 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Fokus</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBriefingMode(true)}
                        className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-teal-500/40 bg-teal-500/15 py-2 text-[11px] font-bold text-teal-300 hover:bg-teal-500/25"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Briefing</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteKegiatan(activeKegiatan)}
                        className="btn-tactile inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-red-500/40 bg-red-500/10 py-2 text-[11px] font-bold text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsUnlockDragPloting((prev) => {
                          const next = !prev;
                          if (next) {
                            setShowPlotingLayer(true);
                            setActivePlotingType(null);
                            setIsPlottingRujukan(false);
                            setPlotPickerOpen(false);
                            setIsPickingEvacuation(null);
                            setDraftEvacStart(null);
                            setIsDrawingGasPipeline(false);
                            setDraftGasPoints([]);
                            setGasPickerOpen(false);
                            setIsPickingRadar(false);
                          }
                          return next;
                        });
                      }}
                      className={`btn-tactile flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold transition-colors ${
                        isUnlockDragPloting
                          ? "border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                          : "border-zinc-700 bg-[#0b0e14] text-zinc-200 hover:border-zinc-500 hover:bg-zinc-900"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        {isUnlockDragPloting ? (
                          <Unlock className="h-3.5 w-3.5 text-amber-400" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                        <span>
                          {isUnlockDragPloting
                            ? "Mode Geser Aktif (Bisa Diseret)"
                            : "Ploting Terkunci (Aman dari Geser)"}
                        </span>
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                          isUnlockDragPloting
                            ? "bg-amber-500 text-zinc-950"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {isUnlockDragPloting ? "KUNCI" : "BUKA"}
                      </span>
                    </button>

                    {/* Kontrol Skala Global Cepat */}
                    <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5 text-[11px]">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-400">
                        Skala Tampilan Global
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-teal-300">
                          Ukuran Ploting
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setGlobalPlotingScale((s) =>
                                Math.max(0.4, Number((s - 0.1).toFixed(2)))
                              )
                            }
                            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() => setGlobalPlotingScale(1.0)}
                            className="min-w-[42px] cursor-pointer text-center font-mono font-bold text-white"
                            title="Reset ke 100%"
                          >
                            {Math.round(globalPlotingScale * 100)}%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setGlobalPlotingScale((s) =>
                                Math.min(2.5, Number((s + 0.1).toFixed(2)))
                              )
                            }
                            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-rose-300">
                          Ukuran Panah
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setGlobalEvacScale((s) =>
                                Math.max(0.4, Number((s - 0.1).toFixed(2)))
                              )
                            }
                            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() => setGlobalEvacScale(1.0)}
                            className="min-w-[42px] cursor-pointer text-center font-mono font-bold text-white"
                            title="Reset ke 100%"
                          >
                            {Math.round(globalEvacScale * 100)}%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setGlobalEvacScale((s) =>
                                Math.min(2.5, Number((s + 0.1).toFixed(2)))
                              )
                            }
                            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Tombol Cepat Tambah Aset Ploting */}
                    <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-400">
                        Taruh Aset ke Peta
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {PLOTING_ASSET_CATALOG.map((asset) => (
                          <button
                            key={asset.tipe}
                            type="button"
                            onClick={() => handleSelectPlotingAssetType(asset.tipe)}
                            className={`btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                              activePlotingType === asset.tipe
                                ? "border-teal-400 bg-teal-500 text-zinc-950"
                                : asset.accentClass
                            }`}
                          >
                            <img
                              src={asset.iconSrc}
                              alt={asset.label}
                              className="h-4 w-5 shrink-0 object-contain"
                            />
                            <span className="truncate">{asset.shortLabel}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Daftar Item Terplot */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-zinc-400">
                        Daftar Titik Ploting ({activePlotingItems.length})
                      </div>
                      {activePlotingItems.length === 0 ? (
                        <div className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-3 text-center text-[11px] text-zinc-400">
                          Belum ada item. Pilih aset di atas lalu klik lokasi pada
                          peta.
                        </div>
                      ) : (
                        activePlotingItems.map((item) => {
                          const meta = getPlotingAssetMeta(item.tipe);
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#0b0e14] p-2 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setFlyTarget({
                                    lat: item.lat,
                                    lng: item.lng,
                                    zoom: 17,
                                    seq: Date.now(),
                                  })
                                }
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                              >
                                <img
                                  src={meta.iconSrc}
                                  alt={meta.label}
                                  className="h-6 w-7 shrink-0 object-contain"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-bold text-zinc-100">
                                    {item.nama}
                                  </div>
                                  <div className="truncate text-[10px] text-zinc-400">
                                    {meta.label}
                                    {item.keterangan ? ` • ${item.keterangan}` : ""}
                                  </div>
                                </div>
                              </button>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditPlotingItem(item)}
                                  className="cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                                  title="Edit item"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartMovePlotingItem(item)}
                                  className={`cursor-pointer rounded-lg p-1.5 ${
                                    movingPlotingItemId === item.id
                                      ? "bg-sky-500/20 text-sky-300"
                                      : "text-zinc-400 hover:bg-zinc-800 hover:text-sky-300"
                                  }`}
                                  title="Geser posisi di peta"
                                >
                                  <Move className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePlotingItem(item)}
                                  className="cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                                  title="Hapus item"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-700 bg-[#0b0e14] p-4 text-center text-xs text-zinc-400">
                    Belum ada kegiatan ploting. Klik{" "}
                    <b className="text-teal-300">+ Buat Kegiatan</b> untuk memulai
                    (misal <span className="font-semibold text-white">BUNDARAN HI</span>
                    ).
                  </div>
                )}

                {/* Daftar Panah Jalur Evakuasi */}
                <div className="space-y-2 rounded-xl border border-rose-500/30 bg-[#0b0e14] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold text-rose-300">
                        Panah Jalur Evakuasi ({activeJalurEvakuasi.length})
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Panah merah + Kartu RS terdekat kiri/kanan
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          handleStartPickEvacuation();
                        }}
                        className="btn-tactile cursor-pointer rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-500"
                      >
                        + Panah
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          setShowEvacuationLayer(true);
                          setEvacuationCardMode(true);
                        }}
                        className="btn-tactile cursor-pointer rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        Kartu
                      </button>
                    </div>
                  </div>

                  {activeJalurEvakuasi.length === 0 ? (
                    <div className="rounded-lg border border-zinc-800/80 bg-[#090c11] p-2.5 text-center text-[11px] text-zinc-400">
                      Belum ada panah evakuasi. Klik{" "}
                      <b className="text-rose-300">+ Panah</b> lalu klik pangkal
                      dan ujung arah keluar di peta.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeJalurEvakuasi.map((jalur) => (
                        <div
                          key={jalur.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#090c11] p-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setFlyTarget({
                                lat: (jalur.start_lat + jalur.end_lat) / 2,
                                lng: (jalur.start_lng + jalur.end_lng) / 2,
                                zoom: 16,
                                seq: Date.now(),
                              })
                            }
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <div className="truncate font-bold text-zinc-100">
                              {jalur.nama_jalur}
                            </div>
                            <div className="text-[10px] text-zinc-400">
                              Kartu:{" "}
                              <span className="font-semibold uppercase text-rose-300">
                                {jalur.posisi_kartu}
                              </span>{" "}
                              • Urutan #{jalur.urutan}
                            </div>
                            {jalur.catatan && (
                              <div className="mt-0.5 truncate text-[10px] italic text-rose-200/80">
                                {jalur.catatan}
                              </div>
                            )}
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleEditJalurEvakuasi(jalur)}
                              className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                              title="Edit nama / posisi"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReverseJalurEvakuasi(jalur)}
                              className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-rose-300"
                              title="Balik arah panah"
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSwapCardSideJalur(jalur)}
                              className="cursor-pointer rounded-md px-1.5 py-0.5 text-[10px] font-bold text-sky-300 hover:bg-zinc-800"
                              title="Pindah sisi kartu (Kiri / Kanan)"
                            >
                              {jalur.posisi_kartu === "kiri" ? "→Ka" : "←Ki"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteJalurEvakuasi(jalur)}
                              className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                              title="Hapus panah"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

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
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(["ALL", "Ambulans", "TRC", "TRC Ranger"] as const).map(
                      (unit) => (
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
                      )
                    )}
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
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                                {profile.unit_tim === "TRC Ranger" ? (
                                  <span className="inline-flex items-center rounded-md border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                    TRC Ranger
                                  </span>
                                ) : (
                                  <span>{profile.unit_tim}</span>
                                )}
                                <span>•</span>
                                <span>
                                  {formatWibShort(
                                    latestLocation?.updated_at ??
                                      profile.last_seen
                                  )}
                                </span>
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
                  {radarZones.map((zone) => {
                    const isPublished = Boolean(zone.is_published_to_petugas);
                    const targetKey = zone.group_id ?? zone.id;
                    return (
                      <div
                        key={zone.id}
                        className="space-y-2 rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-zinc-100">
                              {zone.nama_zona}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                              <span>
                                {zone.tingkat_risiko} •{" "}
                                {zone.inner_radius_meter > 0
                                  ? `${zone.inner_radius_meter}–${zone.radius_meter} m`
                                  : `${zone.radius_meter} m`}
                              </span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                                  isPublished
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-amber-500/15 text-amber-300"
                                }`}
                              >
                                {isPublished ? "Live di Petugas" : "Draft Admin"}
                              </span>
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

                        <button
                          type="button"
                          disabled={publishingTargetId === targetKey}
                          onClick={() => void handleToggleRadarPublish(zone)}
                          className={`btn-tactile flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10.5px] font-bold transition-colors disabled:opacity-60 ${
                            isPublished
                              ? "border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                              : "bg-emerald-500/90 text-slate-950 hover:bg-emerald-400"
                          }`}
                        >
                          {isPublished ? (
                            <>
                              <EyeOff className="h-3 w-3" />
                              <span>Sembunyikan dari Petugas</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3" />
                              <span>Tampilkan ke Petugas</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {drawerTab === "pipa" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleStartDrawGasPipeline}
                    className="btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl bg-yellow-400 py-2 text-[11px] font-bold text-zinc-950 hover:bg-yellow-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Gambar di Peta</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenGasImportModal}
                    className="btn-tactile flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import File</span>
                  </button>
                </div>

                {!showGasPipelineLayer && (
                  <button
                    type="button"
                    onClick={() => setShowGasPipelineLayer(true)}
                    className="w-full cursor-pointer rounded-xl border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-left text-[11px] font-semibold text-yellow-200 hover:bg-yellow-500/20"
                  >
                    Layer <b>Pipa Gas</b> sedang OFF — klik di sini untuk menampilkannya di peta.
                  </button>
                )}

                {gasImportSuccess && (
                  <div className="flex items-start justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
                    <span>{gasImportSuccess}</span>
                    <button
                      type="button"
                      onClick={() => setGasImportSuccess(null)}
                      className="cursor-pointer text-zinc-400 hover:text-white"
                      aria-label="Tutup pesan impor"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {jalurPipaGasList.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-800 bg-[#0b0e14] p-4 text-center text-xs text-zinc-400">
                    Belum ada jalur pipa gas terpetakan. Gambar manual di peta atau import file <b>.geojson / .kml</b>.
                  </div>
                ) : (
                  (() => {
                    const q = pipaSearchQuery.trim().toLowerCase();
                    const filtered = q
                      ? jalurPipaGasList.filter(
                          (p) =>
                            p.nama_jalur.toLowerCase().includes(q) ||
                            (p.operator ?? "").toLowerCase().includes(q) ||
                            (p.tekanan ?? "").toLowerCase().includes(q) ||
                            (p.diameter ?? "").toLowerCase().includes(q)
                        )
                      : jalurPipaGasList;
                    const visible = filtered.slice(0, 60);
                    return (
                      <div className="space-y-2">
                        <input
                          type="search"
                          value={pipaSearchQuery}
                          onChange={(e) => setPipaSearchQuery(e.target.value)}
                          placeholder={`Cari dari ${jalurPipaGasList.length} jalur pipa (nama/operator/tekanan)...`}
                          className="w-full rounded-lg border border-zinc-800 bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder-zinc-500 outline-none focus:border-yellow-400/60"
                        />
                        {filtered.length > visible.length && (
                          <div className="text-[10.5px] text-zinc-400">
                            Menampilkan {visible.length} dari {filtered.length} jalur. Gunakan pencarian di atas untuk menyaring ruas tertentu.
                          </div>
                        )}
                        {visible.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-zinc-800 bg-[#0b0e14] p-3 text-center text-[11px] text-zinc-400">
                            Tidak ada jalur pipa yang cocok dengan &ldquo;{pipaSearchQuery}&rdquo;.
                          </div>
                        ) : (
                          visible.map((pipa) => {
                            const meta = getGasPressureMeta(pipa.tekanan);
                            const coords = normalizeCoordinatesList(pipa.coordinates);
                            return (
                              <div
                                key={pipa.id}
                                className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-2.5 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black"
                                        style={{ backgroundColor: meta.color }}
                                      />
                                      <span className="truncate font-bold text-zinc-100">
                                        {pipa.nama_jalur}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 text-[10.5px] text-zinc-400">
                                      {meta.label}
                                      {pipa.operator ? ` • ${pipa.operator}` : ""}
                                      {pipa.diameter ? ` • ${pipa.diameter}` : ""}
                                      {` • ${formatPipelineLength(coords)}`}
                                    </div>
                                  </div>
                                </div>
                                <div className="mt-2 grid grid-cols-3 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleFocusGasPipeline(pipa)}
                                    className="cursor-pointer rounded-lg border border-sky-500/40 bg-sky-500/10 py-1 text-[10.5px] font-semibold text-sky-300 hover:bg-sky-500/20"
                                  >
                                    Fokus
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleEditJalurPipaGas(pipa)}
                                    className="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 py-1 text-[10.5px] font-semibold text-zinc-200 hover:bg-zinc-800"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteJalurPipaGas(pipa)}
                                    className="cursor-pointer rounded-lg border border-red-500/40 bg-red-500/10 py-1 text-[10.5px] font-semibold text-red-300 hover:bg-red-500/20"
                                  >
                                    Hapus
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })()
                )}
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

      {/* ZONA 4 — Kiri Bawah (Legenda Aktif Lalu Lintas & Pipa Gas) */}
      {!briefingMode && !evacuationCardMode && (showTraffic || showGasPipelineLayer) && (
        <div
          className={`no-print no-export panel-enter absolute bottom-16 z-[395] flex-col gap-2 transition-all sm:bottom-4 ${
            drawerOpen
              ? "hidden md:flex md:left-[25.5rem]"
              : "flex left-3"
          }`}
        >
          {showGasPipelineLayer && (
            <div className="rounded-xl border border-yellow-500/35 bg-slate-900/85 px-3 py-2 text-[11px] text-slate-200 shadow-xl backdrop-blur-md">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-yellow-300 tabular-nums">
                <Flame className="h-3 w-3" />
                <span>Pipa Gas ({jalurPipaGasList.length})</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded border border-black bg-yellow-400" />
                  Tinggi
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded border border-slate-900 bg-amber-500" />
                  Menengah
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded border border-slate-800 bg-yellow-300" />
                  Rendah
                </span>
              </div>
            </div>
          )}

          {showTraffic && (
            <div className="rounded-xl border border-white/10 bg-slate-900/85 px-3 py-2 text-[11px] text-slate-200 shadow-xl backdrop-blur-md">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
        </div>
      )}

      {/* Loading / Error Toast for OSRM/TomTom Route */}
      {(loadingRouteMsg || routeErrorMsg) && (
        <div className="no-print no-export panel-enter absolute bottom-20 left-1/2 z-[470] -translate-x-1/2 rounded-xl border border-white/10 bg-slate-900/90 px-4 py-2.5 text-xs shadow-2xl backdrop-blur-md">
          {loadingRouteMsg ? (
            <span className="font-semibold text-sky-300">{loadingRouteMsg}</span>
          ) : (
            <div className="flex items-center gap-3 text-red-300">
              <span>{routeErrorMsg}</span>
              <button
                type="button"
                onClick={() => setRouteErrorMsg(null)}
                className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Compact Active Hospital Route Banner */}
      {!briefingMode && activeHospitalRoute && (
        <div className="no-print no-export panel-enter absolute bottom-20 left-1/2 z-[470] w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 rounded-2xl border border-white/10 bg-slate-900/90 p-3.5 shadow-2xl backdrop-blur-md">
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
      </div>

      {/* Desktop Drag Handle Divider (Left Map <-> Right CCTV Panel) */}
      {cctvPanelMounted && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Geser lebar peta dan panel CCTV"
          onPointerDown={(e) => {
            e.preventDefault();
            setIsResizingCctvSplit(true);
          }}
          title="Geser untuk mengatur lebar Peta vs CCTV"
          className={`no-print no-export hidden shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200/80 bg-white/75 backdrop-blur-md transition-[width,opacity,background-color] duration-300 hover:bg-sky-100/90 lg:flex ${
            showBundaranHiCctvSplit
              ? "w-2 opacity-100"
              : "pointer-events-none w-0 overflow-hidden opacity-0"
          }`}
        >
          <span className="h-10 w-1 rounded-full bg-slate-400/75" />
        </div>
      )}

      {/* Mobile Backdrop (< 1024px) */}
      {cctvPanelMounted && (
        <div
          aria-hidden="true"
          onClick={() => setCctvPanelOpen(false)}
          className={`fixed inset-0 z-[460] bg-slate-950/35 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${
            showBundaranHiCctvSplit
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        />
      )}

      {/* Right Split Panel (>= 1024px) / Mobile Slide-Over Sheet (< 1024px) */}
      {cctvPanelMounted && (
        <div
          data-state={showBundaranHiCctvSplit ? "open" : "closed"}
          style={
            {
              "--cctv-w": `${cctvPanelWidthPct}%`,
            } as Record<string, string>
          }
          className={`cctv-split-motion fixed inset-x-0 bottom-0 top-14 z-[465] overflow-hidden rounded-t-2xl shadow-2xl lg:static lg:inset-auto lg:top-auto lg:z-[425] lg:h-full lg:shrink-0 lg:rounded-none ${
            isResizingCctvSplit ? "!transition-none" : ""
          } ${
            showBundaranHiCctvSplit
              ? "lg:w-[clamp(420px,var(--cctv-w),58%)]"
              : "lg:w-0 lg:min-w-0"
          }`}
        >
          <div className="h-full w-full lg:min-w-[420px]">
            <BundaranHiCctvPanel
              isActive={showBundaranHiCctvSplit}
              onClose={() => setCctvPanelOpen(false)}
            />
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

      {/* Modal Buat / Edit Kegiatan Ploting */}
      <ModalShell
        open={kegiatanModalOpen}
        onClose={() => {
          setKegiatanModalOpen(false);
          setEditingKegiatan(null);
        }}
        title={
          editingKegiatan
            ? `Edit Plotingan: ${editingKegiatan.nama_kegiatan}`
            : "Buat Plotingan Baru"
        }
        subtitle={
          editingKegiatan
            ? "Ubah nama, keterangan, atau pindahkan kategori antara Ploting Kegiatan dan Plotingan Krisis Kesehatan tanpa menghapus item di dalamnya."
            : "Pilih kategori Ploting Kegiatan atau Plotingan Krisis Kesehatan. Status awal otomatis Draft Admin."
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveKegiatan} className="space-y-3 text-xs">
          <div>
            <label className="mb-1.5 block font-semibold text-zinc-300">
              Kategori Plotingan *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setKegiatanKategori("kegiatan")}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors ${
                  kegiatanKategori === "kegiatan"
                    ? "border-teal-400 bg-teal-500/20 text-teal-200"
                    : "border-zinc-700 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <div className="font-bold">Ploting Kegiatan</div>
                <div className="text-[10px] opacity-80">
                  Pam event / posko siaga
                </div>
              </button>
              <button
                type="button"
                onClick={() => setKegiatanKategori("krisis_kesehatan")}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors ${
                  kegiatanKategori === "krisis_kesehatan"
                    ? "border-rose-400 bg-rose-500/20 text-rose-200"
                    : "border-zinc-700 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <div className="font-bold">Plotingan Krisis Kesehatan</div>
                <div className="text-[10px] opacity-80">
                  Bencana / KLB / kegawatdaruratan
                </div>
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Nama Kegiatan *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={kegiatanNama}
              onChange={(e) => setKegiatanNama(e.target.value)}
              placeholder={
                kegiatanKategori === "krisis_kesehatan"
                  ? "Contoh: KRISIS BANJIR KAMPUNG MELAYU"
                  : "Contoh: BUNDARAN HI"
              }
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 uppercase text-zinc-100 placeholder:normal-case placeholder:text-zinc-500 focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Keterangan / Tanggal Kegiatan
            </label>
            <input
              type="text"
              value={kegiatanKeterangan}
              onChange={(e) => setKegiatanKeterangan(e.target.value)}
              placeholder="Contoh: Malam Tahun Baru / Pengamanan Aksi Massa"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-teal-500 focus:outline-none"
            />
          </div>

          {!editingKegiatan && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-400">
              Titik fokus awal disimpan pada posisi kamera peta saat ini:{" "}
              <span className="font-mono text-zinc-200">
                {mapViewportRef.current.lat.toFixed(5)},{" "}
                {mapViewportRef.current.lng.toFixed(5)}
              </span>
            </div>
          )}

          {kegiatanError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {kegiatanError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setKegiatanModalOpen(false);
                setEditingKegiatan(null);
              }}
              className="btn-tactile cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingKegiatan}
              className="btn-tactile cursor-pointer rounded-xl bg-teal-500 px-4 py-2 font-bold text-zinc-950 hover:bg-teal-400 disabled:opacity-50"
            >
              {savingKegiatan
                ? "Menyimpan..."
                : editingKegiatan
                  ? "Simpan Perubahan"
                  : "Buat Kegiatan"}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Tambah / Edit Item Ploting */}
      <ModalShell
        open={plotingItemModalOpen}
        onClose={() => setPlotingItemModalOpen(false)}
        title={
          editingPlotingItem
            ? `Edit Item: ${editingPlotingItem.nama}`
            : `Tambah ${getPlotingAssetMeta(plotingForm.tipe).label}`
        }
        subtitle="Marker akan langsung tampil di peta dan menghitung ringkasan unit di panel kiri."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSavePlotingItem} className="space-y-3 text-xs">
          {kegiatanPlotingList.length > 0 ? (
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Kegiatan Ploting
              </label>
              <select
                value={plotingForm.kegiatan_id}
                onChange={(e) =>
                  setPlotingForm((p) => ({ ...p, kegiatan_id: e.target.value }))
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 focus:border-teal-500 focus:outline-none"
              >
                {kegiatanPlotingList.map((k) => (
                  <option key={k.id} value={k.id}>
                    PLOTING {k.nama_kegiatan}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="mb-1 block font-semibold text-teal-300">
                Nama Kegiatan Baru *
              </label>
              <input
                type="text"
                required
                value={plotingQuickKegiatanName}
                onChange={(e) => setPlotingQuickKegiatanName(e.target.value)}
                placeholder="Contoh: BUNDARAN HI"
                className="w-full rounded-xl border border-teal-500/40 bg-zinc-900/90 px-3 py-2 uppercase text-zinc-100 placeholder:normal-case placeholder:text-zinc-500 focus:border-teal-400 focus:outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Tipe Aset
              </label>
              <select
                value={plotingForm.tipe}
                onChange={(e) => {
                  const nextTipe = e.target.value as PlotingItemTipe;
                  const meta = getPlotingAssetMeta(nextTipe);
                  setPlotingForm((p) => ({
                    ...p,
                    tipe: nextTipe,
                    badge_color: meta.defaultColor,
                  }));
                }}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 focus:border-teal-500 focus:outline-none"
              >
                {PLOTING_ASSET_CATALOG.map((asset) => (
                  <option key={asset.tipe} value={asset.tipe}>
                    {asset.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Rotasi ({plotingForm.rotation}°)
              </label>
              <input
                type="range"
                min={-180}
                max={180}
                step={5}
                value={plotingForm.rotation}
                onChange={(e) =>
                  setPlotingForm((p) => ({
                    ...p,
                    rotation: Number(e.target.value),
                  }))
                }
                className="mt-2 w-full accent-teal-500"
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-zinc-300">
                Ukuran Marker ({plotingForm.scale.toFixed(2)}x •{" "}
                {Math.round(plotingForm.scale * 100)}%)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setPlotingForm((p) => ({
                      ...p,
                      scale: Math.max(0.4, Number((p.scale - 0.1).toFixed(2))),
                    }))
                  }
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => setPlotingForm((p) => ({ ...p, scale: 1.0 }))}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPlotingForm((p) => ({
                      ...p,
                      scale: Math.min(2.5, Number((p.scale + 0.1).toFixed(2))),
                    }))
                  }
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.5}
              step={0.05}
              value={plotingForm.scale}
              onChange={(e) =>
                setPlotingForm((p) => ({
                  ...p,
                  scale: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-teal-500"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Nama Titik / Label *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={plotingForm.nama}
              onChange={(e) =>
                setPlotingForm((p) => ({ ...p, nama: e.target.value }))
              }
              placeholder={getPlotingAssetMeta(plotingForm.tipe).defaultNamePlaceholder}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-zinc-300">
              Warna Badge Label (Opsional)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {PLOTING_BADGE_COLORS.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() =>
                    setPlotingForm((p) => ({ ...p, badge_color: swatch.hex }))
                  }
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition ${
                    plotingForm.badge_color.toUpperCase() === swatch.hex
                      ? "border-white bg-zinc-800 text-white"
                      : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-white/40"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <span>{swatch.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Keterangan
            </label>
            <input
              type="text"
              value={plotingForm.keterangan}
              onChange={(e) =>
                setPlotingForm((p) => ({ ...p, keterangan: e.target.value }))
              }
              placeholder="Catatan unit / PIC / sektor (opsional)"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-teal-500 focus:outline-none"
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
                value={plotingForm.lat}
                onChange={(e) =>
                  setPlotingForm((p) => ({
                    ...p,
                    lat: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-200 focus:border-teal-500 focus:outline-none"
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
                value={plotingForm.lng}
                onChange={(e) =>
                  setPlotingForm((p) => ({
                    ...p,
                    lng: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-200 focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {plotingItemError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {plotingItemError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {editingPlotingItem ? (
              <button
                type="button"
                onClick={() => {
                  const target = editingPlotingItem;
                  setPlotingItemModalOpen(false);
                  handleStartMovePlotingItem(target);
                }}
                className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 font-bold text-sky-300 hover:bg-sky-500/25"
                title="Buka kunci sementara khusus item ini untuk digeser lalu terkunci otomatis"
              >
                <Move className="h-3.5 w-3.5" />
                <span>Geser Posisi Ini</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlotingItemModalOpen(false)}
                className="btn-tactile cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPlotingItem}
                className="btn-tactile cursor-pointer rounded-xl bg-teal-500 px-4 py-2 font-bold text-zinc-950 hover:bg-teal-400 disabled:opacity-50"
              >
                {savingPlotingItem
                  ? "Menyimpan..."
                  : editingPlotingItem
                    ? "Simpan Perubahan"
                    : "Simpan Item"}
              </button>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* Modal Tambah / Edit Panah Jalur Evakuasi */}
      <ModalShell
        open={evacModalOpen}
        onClose={() => setEvacModalOpen(false)}
        title={
          editingJalur
            ? `Edit Panah: ${editingJalur.nama_jalur}`
            : "Simpan Panah Jalur Evakuasi"
        }
        subtitle="Nama jalan tampil putih tebal di dalam badan panah merah. Isi daftar Rumah Sakit Terdekat secara manual di bawah."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveEvacForm} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Nama Jalan / Jalur Evakuasi *
            </label>
            <input
              type="text"
              required
              value={evacForm.nama_jalur}
              onChange={(e) =>
                setEvacForm((p) => ({
                  ...p,
                  nama_jalur: e.target.value.toUpperCase(),
                }))
              }
              placeholder="Contoh: JL. M.H THAMRIN"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 font-bold uppercase text-zinc-100 placeholder:normal-case placeholder:font-normal placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Posisi Kartu RS
              </label>
              <select
                value={evacForm.posisi_kartu}
                onChange={(e) =>
                  setEvacForm((p) => ({
                    ...p,
                    posisi_kartu: e.target.value as PosisiKartuEvakuasi,
                  }))
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 focus:border-rose-500 focus:outline-none"
              >
                <option value="kiri">Sisi Kiri Peta</option>
                <option value="kanan">Sisi Kanan Peta</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Urutan Kartu
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={evacForm.urutan}
                onChange={(e) =>
                  setEvacForm((p) => ({
                    ...p,
                    urutan: Number(e.target.value) || 0,
                  }))
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 font-mono text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          {kegiatanPlotingList.length > 0 && (
            <div>
              <label className="mb-1 block font-semibold text-zinc-300">
                Kaitkan dengan Kegiatan (Opsional)
              </label>
              <select
                value={evacForm.kegiatan_id}
                onChange={(e) =>
                  setEvacForm((p) => ({ ...p, kegiatan_id: e.target.value }))
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 focus:border-rose-500 focus:outline-none"
              >
                <option value="">Umum (Semua Kegiatan)</option>
                {kegiatanPlotingList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama_kegiatan}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1.5 block font-semibold text-zinc-300">
              Warna Panah
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Merah Evakuasi", hex: "#E11D48" },
                { label: "Merah Tegas", hex: "#DC2626" },
                { label: "Oranye Darurat", hex: "#EA580C" },
              ].map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setEvacForm((p) => ({ ...p, warna: c.hex }))}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    evacForm.warna === c.hex
                      ? "border-white bg-zinc-800 text-white"
                      : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-white/40"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-zinc-300">
                Ukuran Panah ({evacForm.scale.toFixed(2)}x •{" "}
                {Math.round(evacForm.scale * 100)}%)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setEvacForm((p) => ({
                      ...p,
                      scale: Math.max(0.4, Number((p.scale - 0.1).toFixed(2))),
                    }))
                  }
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => setEvacForm((p) => ({ ...p, scale: 1.0 }))}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEvacForm((p) => ({
                      ...p,
                      scale: Math.min(2.5, Number((p.scale + 0.1).toFixed(2))),
                    }))
                  }
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-white hover:bg-zinc-800"
                >
                  +
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.5}
              step={0.05}
              value={evacForm.scale}
              onChange={(e) =>
                setEvacForm((p) => ({
                  ...p,
                  scale: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-rose-500"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-zinc-300">
              Catatan Jalur (Opsional)
            </label>
            <textarea
              rows={2}
              value={evacForm.catatan}
              onChange={(e) =>
                setEvacForm((p) => ({ ...p, catatan: e.target.value }))
              }
              placeholder="Contoh: Akses khusus ambulans, hindari penutupan jalan di simpang Sarinah"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          {/* Daftar Rumah Sakit Terdekat (Input Manual) */}
          <div className="space-y-2 rounded-xl border border-rose-500/30 bg-zinc-950/75 p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold text-rose-300">
                Daftar Rumah Sakit Terdekat (Input Manual)
              </label>
              <span className="font-mono text-[10.5px] text-zinc-400">
                {evacForm.rs_terdekat.length} RS
              </span>
            </div>

            <div className="grid grid-cols-[1fr_92px_auto] gap-1.5">
              <input
                type="text"
                value={manualRsNama}
                onChange={(e) => setManualRsNama(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddManualRs();
                  }
                }}
                placeholder="Nama RS (mis. RSUD TARAKAN)"
                className="min-w-0 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={manualRsJarak}
                onChange={(e) => setManualRsJarak(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddManualRs();
                  }
                }}
                placeholder="3,5 km"
                className="min-w-0 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddManualRs}
                disabled={!manualRsNama.trim()}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {evacForm.rs_terdekat.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-900/50 px-3 py-2 text-center text-[11px] italic text-zinc-400">
                Belum ada RS ditambahkan. Isi Nama RS & Jarak lalu klik + Tambah.
              </div>
            ) : (
              <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5 thin-scroll">
                {evacForm.rs_terdekat.map((rs, idx) => (
                  <div
                    key={`manual-rs-${idx}-${rs.nama}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1 truncate font-semibold text-zinc-100">
                      <span className="mr-1.5 font-mono text-zinc-400">
                        {idx + 1}.
                      </span>
                      <span className="uppercase">{rs.nama}</span>
                      {rs.jarak && (
                        <span className="ml-1.5 font-mono text-rose-300">
                          : {rs.jarak}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveManualRs(idx, -1)}
                        className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-35"
                        title="Naikkan urutan"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === evacForm.rs_terdekat.length - 1}
                        onClick={() => handleMoveManualRs(idx, 1)}
                        className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-35"
                        title="Turunkan urutan"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveManualRs(idx)}
                        className="cursor-pointer rounded border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 text-[11px] font-bold text-red-300 hover:bg-red-500/25"
                        title="Hapus RS dari daftar"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5 text-[11px] text-zinc-400">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-zinc-300">Koordinat Panah</span>
              <button
                type="button"
                onClick={() =>
                  setEvacForm((p) => ({
                    ...p,
                    start_lat: p.end_lat,
                    start_lng: p.end_lng,
                    end_lat: p.start_lat,
                    end_lng: p.start_lng,
                  }))
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/25"
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>Balik Arah</span>
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono text-[10.5px]">
              <div>
                Pangkal: {evacForm.start_lat.toFixed(5)},{" "}
                {evacForm.start_lng.toFixed(5)}
              </div>
              <div>
                Ujung: {evacForm.end_lat.toFixed(5)}, {evacForm.end_lng.toFixed(5)}
              </div>
            </div>
          </div>

          {evacError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {evacError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEvacModalOpen(false)}
              className="btn-tactile cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingEvac}
              className="btn-tactile cursor-pointer rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {savingEvac
                ? "Menyimpan..."
                : editingJalur
                  ? "Simpan Perubahan"
                  : "Simpan Panah"}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Simpan / Edit Jalur Pipa Gas */}
      <ModalShell
        open={gasModalOpen}
        onClose={() => setGasModalOpen(false)}
        title={
          editingGasPipeline
            ? `Edit Pipa Gas: ${editingGasPipeline.nama_jalur}`
            : "Simpan Jalur Pipa Gas"
        }
        subtitle="Digunakan untuk pemetaan jalur pipa gas berisiko kebocoran/kebakaran di peta SiagaGIS."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveGasForm} className="space-y-3 text-xs">
          <div>
            <label
              htmlFor="gas-nama-jalur"
              className="mb-1 block font-semibold text-zinc-300"
            >
              Nama Jalur Pipa *
            </label>
            <input
              id="gas-nama-jalur"
              name="nama_jalur"
              type="text"
              required
              autoFocus
              value={gasForm.nama_jalur}
              onChange={(e) =>
                setGasForm((p) => ({ ...p, nama_jalur: e.target.value }))
              }
              placeholder="Contoh: Pipa Transmisi PGN Jl. Sudirman"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-yellow-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="gas-operator"
                className="mb-1 block font-semibold text-zinc-300"
              >
                Operator
              </label>
              <input
                id="gas-operator"
                name="operator"
                type="text"
                list="gas-operator-presets"
                value={gasForm.operator}
                onChange={(e) =>
                  setGasForm((p) => ({ ...p, operator: e.target.value }))
                }
                placeholder="PGN / Pertagas"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-yellow-400 focus:outline-none"
              />
              <datalist id="gas-operator-presets">
                <option value="PGN" />
                <option value="Pertagas" />
                <option value="Lainnya" />
              </datalist>
            </div>
            <div>
              <label
                htmlFor="gas-diameter"
                className="mb-1 block font-semibold text-zinc-300"
              >
                Diameter Pipa
              </label>
              <input
                id="gas-diameter"
                name="diameter"
                type="text"
                value={gasForm.diameter}
                onChange={(e) =>
                  setGasForm((p) => ({ ...p, diameter: e.target.value }))
                }
                placeholder="Contoh: 16 inch"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-yellow-400 focus:outline-none"
              />
            </div>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="font-semibold text-zinc-300">
              Tingkat Tekanan Pipa *
            </legend>
            <div className="grid grid-cols-3 gap-1.5">
              {(["tinggi", "menengah", "rendah"] as TekananPipaGas[]).map(
                (lvl) => {
                  const meta = getGasPressureMeta(lvl);
                  const active = gasForm.tekanan === lvl;
                  return (
                    <label
                      key={lvl}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                        active
                          ? "border-yellow-400 bg-yellow-500/20 text-yellow-200"
                          : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
                      }`}
                    >
                      <input
                        type="radio"
                        name="tekanan"
                        value={lvl}
                        checked={active}
                        onChange={() =>
                          setGasForm((p) => ({ ...p, tekanan: lvl }))
                        }
                        className="sr-only"
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.shortLabel}</span>
                    </label>
                  );
                }
              )}
            </div>
          </fieldset>

          <div>
            <label
              htmlFor="gas-keterangan"
              className="mb-1 block font-semibold text-zinc-300"
            >
              Keterangan (Opsional)
            </label>
            <textarea
              id="gas-keterangan"
              name="keterangan"
              rows={2}
              value={gasForm.keterangan}
              onChange={(e) =>
                setGasForm((p) => ({ ...p, keterangan: e.target.value }))
              }
              placeholder="Contoh: Jalur transmisi bawah tanah sisi barat jalan, katup blok terdekat di..."
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-yellow-400 focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-400">
            Jumlah titik terpetakan:{" "}
            <b className="font-mono text-yellow-300">
              {gasForm.coordinates.length} titik
            </b>{" "}
            ({formatPipelineLength(gasForm.coordinates)})
          </div>

          {gasError && (
            <div
              role="status"
              className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300"
            >
              {gasError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGasModalOpen(false)}
              className="btn-tactile cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingGas}
              className="btn-tactile cursor-pointer rounded-xl bg-yellow-400 px-4 py-2 font-bold text-zinc-950 hover:bg-yellow-300 disabled:opacity-50"
            >
              {savingGas
                ? "Menyimpan..."
                : editingGasPipeline
                  ? "Simpan Perubahan"
                  : "Simpan Pipa Gas"}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Modal Import Massal GeoJSON / KML Jalur Pipa Gas */}
      <ModalShell
        open={gasImportModalOpen}
        onClose={() => setGasImportModalOpen(false)}
        title="Import Jalur Pipa Gas (GeoJSON / KML)"
        subtitle="Ekstrak seluruh fitur LineString / MultiLineString dari file peta instansi lalu masukkan massal ke Supabase."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleBulkImportGasSubmit} className="space-y-3 text-xs">
          <div>
            <label
              htmlFor="gas-import-file"
              className="mb-1.5 block font-semibold text-zinc-300"
            >
              Pilih File Peta (.geojson, .json, .kml) *
            </label>
            <input
              id="gas-import-file"
              name="gas_file"
              type="file"
              accept=".geojson,.json,.kml,application/geo+json,application/vnd.google-earth.kml+xml"
              onChange={(e) => void handleGasFileSelected(e)}
              className="block w-full cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-xs text-zinc-200 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-yellow-400 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-zinc-950 hover:file:bg-yellow-300"
            />
            {gasImportFileName && (
              <div className="mt-1 text-[11px] text-zinc-400">
                File dipilih:{" "}
                <span className="font-mono text-zinc-200">
                  {gasImportFileName}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="gas-import-operator"
                className="mb-1 block font-semibold text-zinc-300"
              >
                Operator Default
              </label>
              <input
                id="gas-import-operator"
                name="default_operator"
                type="text"
                value={gasImportDefaults.operator}
                onChange={(e) =>
                  setGasImportDefaults((p) => ({
                    ...p,
                    operator: e.target.value,
                  }))
                }
                placeholder="PGN"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-2.5 py-2 text-zinc-100 focus:border-yellow-400 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="gas-import-tekanan"
                className="mb-1 block font-semibold text-zinc-300"
              >
                Tekanan Default
              </label>
              <select
                id="gas-import-tekanan"
                name="default_tekanan"
                value={gasImportDefaults.tekanan}
                onChange={(e) =>
                  setGasImportDefaults((p) => ({
                    ...p,
                    tekanan: e.target.value as TekananPipaGas,
                  }))
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-2.5 py-2 text-zinc-100 focus:border-yellow-400 focus:outline-none"
              >
                <option value="tinggi">Tinggi</option>
                <option value="menengah">Menengah</option>
                <option value="rendah">Rendah</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="gas-import-diameter"
                className="mb-1 block font-semibold text-zinc-300"
              >
                Diameter Default
              </label>
              <input
                id="gas-import-diameter"
                name="default_diameter"
                type="text"
                value={gasImportDefaults.diameter}
                onChange={(e) =>
                  setGasImportDefaults((p) => ({
                    ...p,
                    diameter: e.target.value,
                  }))
                }
                placeholder="16 inch"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-2.5 py-2 text-zinc-100 focus:border-yellow-400 focus:outline-none"
              />
            </div>
          </div>

          {gasImportParsed.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-yellow-500/30 bg-zinc-950/75 p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-yellow-300">
                  Pratinjau Jalur Terdeteksi
                </span>
                <span className="font-mono font-bold text-white">
                  {gasImportParsed.length} jalur LineString
                </span>
              </div>
              <div className="thin-scroll max-h-40 space-y-1 overflow-y-auto">
                {gasImportParsed.slice(0, 8).map((item, idx) => (
                  <div
                    key={`preview-gas-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate font-semibold text-zinc-100">
                      {idx + 1}. {item.nama_jalur}
                    </span>
                    <span className="shrink-0 font-mono text-zinc-400">
                      {item.coordinates.length} ttk •{" "}
                      {formatPipelineLength(item.coordinates)}
                    </span>
                  </div>
                ))}
                {gasImportParsed.length > 8 && (
                  <div className="pt-1 text-center text-[10.5px] text-zinc-400">
                    + {gasImportParsed.length - 8} jalur lainnya...
                  </div>
                )}
              </div>
            </div>
          )}

          {gasImportError && (
            <div
              role="status"
              className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300"
            >
              {gasImportError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGasImportModalOpen(false)}
              className="btn-tactile cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={importingGas || gasImportParsed.length === 0}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-yellow-400 px-4 py-2 font-bold text-zinc-950 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {importingGas
                  ? "Mengimpor..."
                  : `Import ${gasImportParsed.length || 0} Jalur`}
              </span>
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
