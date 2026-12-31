"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { memo, useEffect, useRef, useState } from "react";
import { jakartaRiskZones } from "@/data/jakartaRiskZones";
import {
  buildBlockArrowPolygon,
  buildPartialBlockArrowPolygon,
  computeArrowAutoFitTextScale,
  computeArrowTextRotateDeg,
  getArrowAnchorLngLat,
  getArrowShaftMidpointLngLat,
  normalizeManualRsList,
} from "@/lib/geo/evacuationGeometry";
import {
  formatPipelineLength,
  getGasPressureMeta,
  normalizeCoordinatesList,
} from "@/lib/geo/gasPipelineParser";
import { formatDistanceKm, getNearestHospitals } from "@/lib/geo/nearestHospital";
import { buildGoogleMapsPinUrl } from "@/lib/geo/osrmRoute";
import type {
  JakartaRiskProperties,
  JalurEvakuasi,
  JalurPipaGas,
  LokasiPetugas,
  OfficerTrackingState,
  PlotingItem,
  TitikRujukan,
  ZonaRisiko,
} from "@/types/database";
import {
  getFallbackStyleForBasemap,
  getStyleForBasemap,
  type BasemapId,
} from "./basemaps";
import {
  buildAmbulanceMarkerHtml,
  createAmbulanceMarkerElement,
  escapeHtml,
  getRadarZonePalette,
  getRiskZoneColor,
  isOfficerGpsLive,
  isOfficerSessionActive,
  isTrcRangerUnit,
} from "./officerIcon";
import {
  applyPlotingMarkerScale,
  buildPlotingMarkerHtml,
  computeEffectivePlotingScale,
  createPlotingMarkerElement,
  getPlotingAssetMeta,
} from "./plotingMarker";
import {
  createCircleOutlineGeoJson,
  createHollowCircleGeoJsonPositions,
  formatZoneRadiusSummary,
} from "./zoneGeometry";

function registerRujukanMapIcons(map: maplibregl.Map) {
  const loadPng = (id: string, url: string) => {
    if (map.hasImage(id)) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!map.hasImage(id)) {
        map.addImage(id, img);
      }
    };
    img.src = url;
  };

  const loadSvg = (id: string, svgMarkup: string, size = 96) => {
    if (map.hasImage(id)) return;
    const img = new Image(size, size);
    img.onload = () => {
      if (map.hasImage(id)) return;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, size, size);
      map.addImage(id, ctx.getImageData(0, 0, size, size));
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  };

  // Logo resmi Puskesmas (background putih sudah dihapus)
  loadPng("icon-puskesmas", "/icons/puskesmas-logo.png");

  // Badge RS Pemerintah (Biru Langit / Cyan dengan salib putih & H)
  loadSvg(
    "icon-rs-pemerintah",
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r="42" fill="#0284c7" stroke="#ffffff" stroke-width="6"/>
      <rect x="41" y="23" width="14" height="50" rx="3" fill="#ffffff"/>
      <rect x="23" y="41" width="50" height="14" rx="3" fill="#ffffff"/>
    </svg>`
  );

  // Badge RS Swasta (Amber / Oranye dengan salib putih)
  loadSvg(
    "icon-rs-swasta",
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r="42" fill="#d97706" stroke="#ffffff" stroke-width="6"/>
      <rect x="41" y="23" width="14" height="50" rx="3" fill="#ffffff"/>
      <rect x="23" y="41" width="50" height="14" rx="3" fill="#ffffff"/>
    </svg>`
  );

  // Badge Klinik / Posko / Lainnya (Emerald dengan ikon plus)
  loadSvg(
    "icon-klinik",
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <rect x="10" y="10" width="76" height="76" rx="22" fill="#059669" stroke="#ffffff" stroke-width="6"/>
      <rect x="42" y="26" width="12" height="44" rx="3" fill="#ffffff"/>
      <rect x="26" y="42" width="44" height="12" rx="3" fill="#ffffff"/>
    </svg>`
  );
}

export interface DraftRadarState {
  latitude: number | null;
  longitude: number | null;
  merahRadius: number;
  kuningRadius: number;
  hijauRadius: number;
  fillOpacity: number;
}

export interface MapFlyTarget {
  lat: number;
  lng: number;
  zoom?: number;
  bearing?: number;
  seq: number;
}

export interface MapBoundsTarget {
  bounds: [[number, number], [number, number]];
  seq: number;
}

export interface ActiveHospitalRoute {
  officerId: string;
  officerName: string;
  kategori: "rs_pemerintah" | "rs_swasta";
  hospital: TitikRujukan;
  fromLat: number;
  fromLng: number;
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  trafficDelaySeconds?: number;
  provider?: "tomtom" | "osrm" | "fallback";
  fallback: boolean;
}

interface AdminRiskMapProps {
  officers: OfficerTrackingState[];
  radarZones: ZonaRisiko[];
  titikRujukan: TitikRujukan[];
  plotingItems: PlotingItem[];
  kegiatanNameById?: Record<string, string>;
  jalurEvakuasiList: JalurEvakuasi[];
  jalurPipaGasList: JalurPipaGas[];
  showRiskLayer: boolean;
  showRadarLayer: boolean;
  showGovHospitalLayer: boolean;
  showPrivateHospitalLayer: boolean;
  showClinicLayer: boolean;
  showPlotingLayer: boolean;
  showEvacuationLayer: boolean;
  showGasPipelineLayer: boolean;
  evacuationCardMode: boolean;
  globalPlotingScale: number;
  globalEvacScale: number;
  showTraffic: boolean;
  basemap: BasemapId;
  selectedOfficerId: string | null;
  routeOfficerId: string | null;
  routePoints: LokasiPetugas[];
  activeHospitalRoute: ActiveHospitalRoute | null;
  isPickingRadar: boolean;
  isPlottingRujukan: boolean;
  isPlottingKegiatanItem: boolean;
  isPickingEvacuation: "start" | "end" | null;
  isDrawingGasPipeline: boolean;
  draftGasPoints: [number, number][];
  draftEvacuationStart: { lat: number; lng: number } | null;
  movingPlotingItemId: string | null;
  isUnlockDragPloting?: boolean;
  draftRadar: DraftRadarState;
  flyTarget: MapFlyTarget | null;
  fitBoundsTarget?: MapBoundsTarget | null;
  is3D: boolean;
  autoRotate: boolean;
  rotateTrigger: { delta: number; seq: number } | null;
  onAutoRotateChange: (active: boolean) => void;
  onMapViewChange?: (lat: number, lng: number, zoom: number) => void;
  onSelectOfficer: (officerId: string) => void;
  onPickRadarCoord: (lat: number, lng: number) => void;
  onPickPlotCoord: (lat: number, lng: number) => void;
  onPickPlotingCoord: (lat: number, lng: number) => void;
  onPickEvacuationCoord: (lat: number, lng: number) => void;
  onPickGasPoint: (lat: number, lng: number) => void;
  onMovePlotingItemCoord: (id: string, lat: number, lng: number) => void;
  onEditPlotingItem: (item: PlotingItem) => void;
  onDeletePlotingItem: (item: PlotingItem) => void;
  onStartMovePlotingItem: (item: PlotingItem) => void;
  onResizePlotingItem?: (item: PlotingItem, delta: number) => void;
  onEditJalurEvakuasi: (jalur: JalurEvakuasi) => void;
  onReverseJalurEvakuasi: (jalur: JalurEvakuasi) => void;
  onSwapCardSideJalur: (jalur: JalurEvakuasi) => void;
  onDeleteJalurEvakuasi: (jalur: JalurEvakuasi) => void;
  onResizeJalurEvakuasi?: (jalur: JalurEvakuasi, delta: number) => void;
  onEditJalurPipaGas: (pipa: JalurPipaGas) => void;
  onDeleteJalurPipaGas: (pipa: JalurPipaGas) => void;
  onArrowScreenPointsChange: (points: Record<string, { x: number; y: number }>) => void;
  onEditRujukan: (item: TitikRujukan) => void;
  onDeleteRujukan: (item: TitikRujukan) => void;
  onRequestHospitalRoute: (
    officerId: string,
    kategori: "rs_pemerintah" | "rs_swasta"
  ) => void;
}

function formatWibTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "short",
      timeStyle: "medium",
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function applyDark3DTheme(map: maplibregl.Map) {
  try {
    const layers = map.getStyle()?.layers ?? [];
    for (const layer of layers) {
      if (layer.id === "background" && layer.type === "background") {
        map.setPaintProperty(layer.id, "background-color", "#0b111e");
      } else if (layer.type === "fill" && layer.id.includes("water")) {
        map.setPaintProperty(layer.id, "fill-color", "#0c2238");
      } else if (layer.type === "fill" && (layer.id.includes("park") || layer.id.includes("green") || layer.id.includes("landuse"))) {
        map.setPaintProperty(layer.id, "fill-color", "#0f1e24");
      } else if (layer.type === "fill-extrusion" && layer.id.includes("building")) {
        map.setPaintProperty(layer.id, "fill-extrusion-color", "#1e293b");
        map.setPaintProperty(layer.id, "fill-extrusion-opacity", 0.9);
      } else if (layer.type === "line" && layer.id.includes("road")) {
        map.setPaintProperty(layer.id, "line-color", "#334155");
      }
    }
    if (!map.getLayer("building-3d") && map.getSource("openmaptiles")) {
      map.addLayer({
        id: "building-3d",
        type: "fill-extrusion",
        source: "openmaptiles",
        "source-layer": "building",
        minzoom: 13,
        paint: {
          "fill-extrusion-color": "#1e293b",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 14],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.88,
        },
      });
    }
  } catch {
    // Abaikan jika style belum siap
  }
}

function AdminRiskMap({
  officers,
  radarZones,
  titikRujukan,
  plotingItems,
  kegiatanNameById,
  jalurEvakuasiList,
  jalurPipaGasList,
  showRiskLayer,
  showRadarLayer,
  showGovHospitalLayer,
  showPrivateHospitalLayer,
  showClinicLayer,
  showPlotingLayer,
  showEvacuationLayer,
  showGasPipelineLayer,
  evacuationCardMode,
  globalPlotingScale,
  globalEvacScale,
  showTraffic,
  basemap,
  selectedOfficerId,
  routeOfficerId,
  routePoints,
  activeHospitalRoute,
  isPickingRadar,
  isPlottingRujukan,
  isPlottingKegiatanItem,
  isPickingEvacuation,
  isDrawingGasPipeline,
  draftGasPoints,
  draftEvacuationStart,
  movingPlotingItemId,
  isUnlockDragPloting = false,
  draftRadar,
  flyTarget,
  fitBoundsTarget = null,
  is3D,
  autoRotate,
  rotateTrigger,
  onAutoRotateChange,
  onMapViewChange,
  onSelectOfficer,
  onPickRadarCoord,
  onPickPlotCoord,
  onPickPlotingCoord,
  onPickEvacuationCoord,
  onPickGasPoint,
  onMovePlotingItemCoord,
  onEditPlotingItem,
  onDeletePlotingItem,
  onStartMovePlotingItem,
  onResizePlotingItem,
  onEditJalurEvakuasi,
  onReverseJalurEvakuasi,
  onSwapCardSideJalur,
  onDeleteJalurEvakuasi,
  onResizeJalurEvakuasi,
  onEditJalurPipaGas,
  onDeleteJalurPipaGas,
  onArrowScreenPointsChange,
  onEditRujukan,
  onDeleteRujukan,
  onRequestHospitalRoute,
}: AdminRiskMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const officerMarkersRef = useRef<
    Map<
      string,
      {
        marker: maplibregl.Marker;
        pos: [number, number];
        animId: number | null;
        lastSig: string;
      }
    >
  >(new Map());
  const plotingMarkersRef = useRef<
    Map<
      string,
      {
        marker: maplibregl.Marker;
        lastSig: string;
        item: PlotingItem;
      }
    >
  >(new Map());
  const currentBasemapRef = useRef<BasemapId>(basemap);
  const showRiskLayerRef = useRef(showRiskLayer);
  const fallbackAttemptedRef = useRef(false);
  showRiskLayerRef.current = showRiskLayer;

  const isPickingRadarRef = useRef(isPickingRadar);
  const isPlottingRujukanRef = useRef(isPlottingRujukan);
  const isPlottingKegiatanItemRef = useRef(isPlottingKegiatanItem);
  const isPickingEvacuationRef = useRef(isPickingEvacuation);
  const isDrawingGasPipelineRef = useRef(isDrawingGasPipeline);
  const movingPlotingItemIdRef = useRef(movingPlotingItemId);
  const evacuationCardModeRef = useRef(evacuationCardMode);
  const jalurEvakuasiListRef = useRef(jalurEvakuasiList);
  const jalurPipaGasListRef = useRef(jalurPipaGasList);
  const kegiatanNameByIdRef = useRef<Record<string, string>>(kegiatanNameById ?? {});
  const globalPlotingScaleRef = useRef(globalPlotingScale);
  const globalEvacScaleRef = useRef(globalEvacScale);
  const onPickRadarCoordRef = useRef(onPickRadarCoord);
  const onPickPlotCoordRef = useRef(onPickPlotCoord);
  const onPickPlotingCoordRef = useRef(onPickPlotingCoord);
  const onPickEvacuationCoordRef = useRef(onPickEvacuationCoord);
  const onPickGasPointRef = useRef(onPickGasPoint);
  const onMovePlotingItemCoordRef = useRef(onMovePlotingItemCoord);
  const onEditPlotingItemRef = useRef(onEditPlotingItem);
  const onDeletePlotingItemRef = useRef(onDeletePlotingItem);
  const onStartMovePlotingItemRef = useRef(onStartMovePlotingItem);
  const onResizePlotingItemRef = useRef(onResizePlotingItem);
  const onEditJalurEvakuasiRef = useRef(onEditJalurEvakuasi);
  const onReverseJalurEvakuasiRef = useRef(onReverseJalurEvakuasi);
  const onSwapCardSideJalurRef = useRef(onSwapCardSideJalur);
  const onDeleteJalurEvakuasiRef = useRef(onDeleteJalurEvakuasi);
  const onResizeJalurEvakuasiRef = useRef(onResizeJalurEvakuasi);
  const onEditJalurPipaGasRef = useRef(onEditJalurPipaGas);
  const onDeleteJalurPipaGasRef = useRef(onDeleteJalurPipaGas);
  const onArrowScreenPointsChangeRef = useRef(onArrowScreenPointsChange);
  const onMapViewChangeRef = useRef(onMapViewChange);
  const onEditRujukanRef = useRef(onEditRujukan);
  const onDeleteRujukanRef = useRef(onDeleteRujukan);
  const onRequestHospitalRouteRef = useRef(onRequestHospitalRoute);
  const onSelectOfficerRef = useRef(onSelectOfficer);
  const onAutoRotateChangeRef = useRef(onAutoRotateChange);
  const titikRujukanRef = useRef(titikRujukan);
  isPickingRadarRef.current = isPickingRadar;
  isPlottingRujukanRef.current = isPlottingRujukan;
  isPlottingKegiatanItemRef.current = isPlottingKegiatanItem;
  isPickingEvacuationRef.current = isPickingEvacuation;
  isDrawingGasPipelineRef.current = isDrawingGasPipeline;
  movingPlotingItemIdRef.current = movingPlotingItemId;
  evacuationCardModeRef.current = evacuationCardMode;
  jalurEvakuasiListRef.current = jalurEvakuasiList;
  jalurPipaGasListRef.current = jalurPipaGasList;
  kegiatanNameByIdRef.current = kegiatanNameById ?? {};
  globalPlotingScaleRef.current = globalPlotingScale;
  globalEvacScaleRef.current = globalEvacScale;
  onPickRadarCoordRef.current = onPickRadarCoord;
  onPickPlotCoordRef.current = onPickPlotCoord;
  onPickPlotingCoordRef.current = onPickPlotingCoord;
  onPickEvacuationCoordRef.current = onPickEvacuationCoord;
  onPickGasPointRef.current = onPickGasPoint;
  onMovePlotingItemCoordRef.current = onMovePlotingItemCoord;
  onEditPlotingItemRef.current = onEditPlotingItem;
  onDeletePlotingItemRef.current = onDeletePlotingItem;
  onStartMovePlotingItemRef.current = onStartMovePlotingItem;
  onResizePlotingItemRef.current = onResizePlotingItem;
  onEditJalurEvakuasiRef.current = onEditJalurEvakuasi;
  onReverseJalurEvakuasiRef.current = onReverseJalurEvakuasi;
  onSwapCardSideJalurRef.current = onSwapCardSideJalur;
  onDeleteJalurEvakuasiRef.current = onDeleteJalurEvakuasi;
  onResizeJalurEvakuasiRef.current = onResizeJalurEvakuasi;
  onEditJalurPipaGasRef.current = onEditJalurPipaGas;
  onDeleteJalurPipaGasRef.current = onDeleteJalurPipaGas;
  onArrowScreenPointsChangeRef.current = onArrowScreenPointsChange;
  onMapViewChangeRef.current = onMapViewChange;
  onEditRujukanRef.current = onEditRujukan;
  onDeleteRujukanRef.current = onDeleteRujukan;
  onRequestHospitalRouteRef.current = onRequestHospitalRoute;
  onSelectOfficerRef.current = onSelectOfficer;
  onAutoRotateChangeRef.current = onAutoRotateChange;
  titikRujukanRef.current = titikRujukan;

  const [styleRevision, setStyleRevision] = useState(0);
  const is3DRef = useRef(is3D);
  const prevIs3DRef = useRef(is3D);
  is3DRef.current = is3D;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  // Init MapLibre GL 3D
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getStyleForBasemap(basemap),
      center: [106.8037135, -6.217247],
      zoom: 14.2,
      pitch: 58,
      bearing: -15,
      maxPitch: 85,
      dragRotate: true,
      touchZoomRotate: true,
      touchPitch: true,
      attributionControl: false,
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
        antialias: true,
      },
    });

    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: true,
        showCompass: true,
      }),
      "bottom-right"
    );

    const projectEvacuationArrows = () => {
      if (!evacuationCardModeRef.current) return;
      const next: Record<string, { x: number; y: number }> = {};
      for (const j of jalurEvakuasiListRef.current) {
        const anchor = getArrowAnchorLngLat(
          j.start_lat,
          j.start_lng,
          j.end_lat,
          j.end_lng
        );
        const pt = map.project(anchor);
        if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          next[j.id] = { x: pt.x, y: pt.y };
        }
      }
      onArrowScreenPointsChangeRef.current(next);
    };

    const syncPlotingMarkerZoomScales = () => {
      const z = map.getZoom();
      for (const entry of plotingMarkersRef.current.values()) {
        const effectiveScale = computeEffectivePlotingScale(
          z,
          entry.item.scale,
          globalPlotingScaleRef.current
        );
        applyPlotingMarkerScale(entry.marker.getElement(), effectiveScale);
      }
    };

    map.on("click", (e) => {
      if (isDrawingGasPipelineRef.current) {
        onPickGasPointRef.current(e.lngLat.lat, e.lngLat.lng);
      } else if (isPickingEvacuationRef.current) {
        onPickEvacuationCoordRef.current(e.lngLat.lat, e.lngLat.lng);
      } else if (isPickingRadarRef.current) {
        onPickRadarCoordRef.current(e.lngLat.lat, e.lngLat.lng);
      } else if (movingPlotingItemIdRef.current) {
        onMovePlotingItemCoordRef.current(
          movingPlotingItemIdRef.current,
          e.lngLat.lat,
          e.lngLat.lng
        );
      } else if (isPlottingKegiatanItemRef.current) {
        onPickPlotingCoordRef.current(e.lngLat.lat, e.lngLat.lng);
      } else if (isPlottingRujukanRef.current) {
        onPickPlotCoordRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    map.on("zoom", syncPlotingMarkerZoomScales);
    map.on("move", projectEvacuationArrows);
    map.on("resize", projectEvacuationArrows);
    map.on("moveend", () => {
      const center = map.getCenter();
      onMapViewChangeRef.current?.(center.lat, center.lng, map.getZoom());
      projectEvacuationArrows();
      syncPlotingMarkerZoomScales();
    });

    map.on("dragstart", () => onAutoRotateChangeRef.current(false));
    map.on("touchstart", () => onAutoRotateChangeRef.current(false));

    let resizeRafId: number | null = null;
    const resizeObserver =
      typeof ResizeObserver !== "undefined" && containerRef.current
        ? new ResizeObserver(() => {
            if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);
            resizeRafId = requestAnimationFrame(() => {
              resizeRafId = null;
              if (mapRef.current) {
                mapRef.current.resize();
                projectEvacuationArrows();
                syncPlotingMarkerZoomScales();
              }
            });
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    map.on("error", () => {
      if (
        !styleReadyRef.current &&
        !fallbackAttemptedRef.current &&
        (currentBasemapRef.current === "dark" ||
          currentBasemapRef.current === "voyager")
      ) {
        fallbackAttemptedRef.current = true;
        map.setStyle(getFallbackStyleForBasemap(currentBasemapRef.current));
      }
    });

    const onStyleLoad = () => {
      styleReadyRef.current = true;
      registerRujukanMapIcons(map);
      if (currentBasemapRef.current === "dark") {
        applyDark3DTheme(map);
      }

      // Jakarta Risk Zones Source + Layers
      if (!map.getSource("jakarta-risk-zones")) {
        const enrichedFeatures = jakartaRiskZones.features.map((f) => {
          const c = getRiskZoneColor(f.properties.tingkat_risiko);
          return {
            ...f,
            properties: {
              ...f.properties,
              _fillColor: c.fill,
              _strokeColor: c.stroke,
              _opacity: c.opacity,
            },
          };
        });
        map.addSource("jakarta-risk-zones", {
          type: "geojson",
          data: { type: "FeatureCollection", features: enrichedFeatures },
        });
        map.addLayer({
          id: "jakarta-risk-fill",
          type: "fill",
          source: "jakarta-risk-zones",
          paint: {
            "fill-color": ["get", "_fillColor"],
            "fill-opacity": ["get", "_opacity"],
          },
          layout: { visibility: showRiskLayerRef.current ? "visible" : "none" },
        });
        map.addLayer({
          id: "jakarta-risk-line",
          type: "line",
          source: "jakarta-risk-zones",
          paint: {
            "line-color": ["get", "_strokeColor"],
            "line-width": 2,
          },
          layout: { visibility: showRiskLayerRef.current ? "visible" : "none" },
        });

        map.on("click", "jakarta-risk-fill", (e) => {
          if (isPickingRadarRef.current) return;
          const props = e.features?.[0]?.properties as JakartaRiskProperties | undefined;
          if (!props) return;
          new maplibregl.Popup()
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="min-width:200px;font-size:12px;color:#18181b;">
                <div style="font-weight:700;margin-bottom:4px;">${props.nama_zona}</div>
                <div><b>Wilayah:</b> ${props.wilayah}</div>
                <div><b>Risiko:</b> ${props.tingkat_risiko} (IRBI ${props.indeks_irbi})</div>
                <div style="margin-top:4px;color:#52525b;">${props.deskripsi}</div>
              </div>`
            )
            .addTo(map);
        });
      }

      // Radar Zones Source + Layers
      if (!map.getSource("radar-zones")) {
        map.addSource("radar-zones", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "radar-zones-fill",
          type: "fill",
          source: "radar-zones",
          paint: {
            "fill-color": ["get", "_fillColor"],
            "fill-opacity": ["get", "_opacity"],
          },
        });
        map.addLayer({
          id: "radar-zones-line",
          type: "line",
          source: "radar-zones",
          paint: {
            "line-color": ["get", "_strokeColor"],
            "line-width": 2,
          },
        });

        // Pulsing Radar Wave Layer (digerakkan oleh central RAF loop)
        map.addSource("radar-pulse", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "radar-pulse-line",
          type: "line",
          source: "radar-pulse",
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": ["coalesce", ["get", "_pulseColor"], "#ef4444"],
            "line-width": ["coalesce", ["get", "_pulseWidth"], 2.5],
            "line-opacity": ["coalesce", ["get", "_pulseOpacity"], 0.5],
          },
        });

        map.on("click", "radar-zones-fill", (e) => {
          if (isPickingRadarRef.current) return;
          const p = e.features?.[0]?.properties as
            | {
                nama_zona?: string;
                wilayah?: string;
                jenis_risiko?: string;
                tingkat_risiko?: string;
                radius_meter?: number;
                inner_radius_meter?: number | null;
                deskripsi?: string | null;
              }
            | undefined;
          if (!p) return;
          new maplibregl.Popup({ offset: 12 })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="min-width:190px;font-size:12px;color:#18181b;">
                <div style="font-weight:700;">${p.nama_zona ?? "Zona"}</div>
                <div style="margin-top:4px;color:#52525b;">${p.wilayah ?? ""} • ${p.jenis_risiko ?? ""} (${p.tingkat_risiko ?? ""})</div>
                <div style="margin-top:2px;font-weight:500;">${formatZoneRadiusSummary(Number(p.radius_meter ?? 0), p.inner_radius_meter ? Number(p.inner_radius_meter) : undefined)}</div>
                ${p.deskripsi ? `<p style="margin-top:4px;color:#52525b;">${p.deskripsi}</p>` : ""}
              </div>`
            )
            .addTo(map);
        });

        map.on("mouseenter", "radar-zones-fill", () => {
          if (!isPickingRadarRef.current) map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "radar-zones-fill", () => {
          if (!isPickingRadarRef.current) map.getCanvas().style.cursor = "";
        });
      }

      // Draft Radar Source + Layers
      if (!map.getSource("draft-radar")) {
        map.addSource("draft-radar", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "draft-radar-fill",
          type: "fill",
          source: "draft-radar",
          paint: {
            "fill-color": ["get", "_fillColor"],
            "fill-opacity": ["get", "_opacity"],
          },
        });
        map.addLayer({
          id: "draft-radar-line",
          type: "line",
          source: "draft-radar",
          paint: {
            "line-color": ["get", "_strokeColor"],
            "line-width": 2,
            "line-dasharray": [4, 3],
          },
        });
      }

      // Route Polyline Source + Layer
      if (!map.getSource("officer-route")) {
        map.addSource("officer-route", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "officer-route-line",
          type: "line",
          source: "officer-route",
          paint: {
            "line-color": "#38bdf8",
            "line-width": 4,
            "line-opacity": 0.9,
            "line-dasharray": [2, 1.5],
          },
        });
      }

      // OSRM Active Hospital Route Source + Layers
      if (!map.getSource("active-route-source")) {
        map.addSource("active-route-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "active-route-casing",
          type: "line",
          source: "active-route-source",
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": "#090d14",
            "line-width": 8,
            "line-opacity": 0.9,
          },
        });
        map.addLayer({
          id: "active-route-line",
          type: "line",
          source: "active-route-source",
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": ["coalesce", ["get", "_color"], "#0EA5E9"],
            "line-width": 4.5,
            "line-opacity": 0.98,
          },
        });
      }

      // Jalur Pipa Gas Source + Layers (Tekanan Tinggi / Menengah / Rendah + Draft Gambar)
      if (!map.getSource("gas-pipeline-source")) {
        map.addSource("gas-pipeline-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "gas-pipeline-casing-low",
          type: "line",
          source: "gas-pipeline-source",
          filter: ["==", ["get", "tekanan"], "rendah"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#27272A",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 14, 5.2, 17, 7.2],
            "line-opacity": 0.9,
          },
        });
        map.addLayer({
          id: "gas-pipeline-casing-med",
          type: "line",
          source: "gas-pipeline-source",
          filter: ["==", ["get", "tekanan"], "menengah"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#18181B",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4.5, 14, 6.8, 17, 9.2],
            "line-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "gas-pipeline-casing-high",
          type: "line",
          source: "gas-pipeline-source",
          filter: ["==", ["get", "tekanan"], "tinggi"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#000000",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 5.8, 14, 8.8, 17, 12],
            "line-opacity": 0.98,
          },
        });
        map.addLayer({
          id: "gas-pipeline-core-low",
          type: "line",
          source: "gas-pipeline-source",
          filter: ["==", ["get", "tekanan"], "rendah"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#FDE047",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.8, 14, 2.8, 17, 4],
            "line-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "gas-pipeline-core-med",
          type: "line",
          source: "gas-pipeline-source",
          filter: ["==", ["get", "tekanan"], "menengah"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#F59E0B",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.3, 14, 3.6, 17, 5],
            "line-opacity": 0.98,
          },
        });
        map.addLayer({
          id: "gas-pipeline-core-high",
          type: "line",
          source: "gas-pipeline-source",
          filter: ["==", ["get", "tekanan"], "tinggi"],
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-color": "#FACC15",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 4.6, 17, 6.4],
            "line-dasharray": [2.2, 1.4],
            "line-opacity": 1,
          },
        });
        map.addLayer({
          id: "gas-pipeline-label",
          type: "symbol",
          source: "gas-pipeline-source",
          minzoom: 13.5,
          layout: {
            "symbol-placement": "line",
            "text-field": ["get", "nama_jalur"],
            "text-size": 10.5,
            "text-max-angle": 45,
          },
          paint: {
            "text-color": "#FEF08A",
            "text-halo-color": "#090D14",
            "text-halo-width": 1.6,
          },
        });
        map.addLayer({
          id: "gas-pipeline-hit",
          type: "line",
          source: "gas-pipeline-source",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#000000",
            "line-width": 18,
            "line-opacity": 0.01,
          },
        });

        map.on("click", "gas-pipeline-hit", (e) => {
          if (
            isPickingRadarRef.current ||
            isPlottingRujukanRef.current ||
            isPlottingKegiatanItemRef.current ||
            isPickingEvacuationRef.current ||
            isDrawingGasPipelineRef.current ||
            movingPlotingItemIdRef.current
          ) {
            return;
          }
          const id = String(e.features?.[0]?.properties?.id ?? "");
          const pipa = jalurPipaGasListRef.current.find((g) => g.id === id);
          if (!pipa) return;

          const meta = getGasPressureMeta(pipa.tekanan);
          const coords = normalizeCoordinatesList(pipa.coordinates);
          const lengthText = formatPipelineLength(coords);

          const popupEl = document.createElement("div");
          popupEl.style.cssText =
            "min-width:235px;max-width:295px;font-size:12px;color:#18181b;line-height:1.45;";
          popupEl.innerHTML = `
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;flex-wrap:wrap;">
              <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;color:${meta.badgeText};background:${meta.badgeBg};border:1px solid ${meta.color};">
                PIPA GAS • ${escapeHtml(meta.label)}
              </span>
            </div>
            <div style="font-weight:800;font-size:13.5px;color:#09090b;">${escapeHtml(pipa.nama_jalur)}</div>
            <div style="margin-top:6px;padding:6px 8px;border-radius:7px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11.5px;color:#334155;">
              <div><b>Operator:</b> ${escapeHtml(pipa.operator || "—")}</div>
              <div><b>Tekanan:</b> ${escapeHtml(meta.label)}</div>
              <div><b>Diameter:</b> ${escapeHtml(pipa.diameter || "—")}</div>
              <div><b>Panjang Terpetakan:</b> ${escapeHtml(lengthText)}</div>
            </div>
            ${
              pipa.keterangan
                ? `<div style="margin-top:6px;padding:5px 7px;border-radius:6px;background:#fefce8;border:1px solid #fef08a;color:#713f12;font-size:11px;">${escapeHtml(pipa.keterangan)}</div>`
                : ""
            }
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #e4e4e7;">
              <button type="button" data-gas="edit" style="padding:5px 8px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;font-weight:700;cursor:pointer;">Edit</button>
              <button type="button" data-gas="delete" style="padding:5px 8px;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:11px;font-weight:700;cursor:pointer;">Hapus</button>
            </div>
          `;

          const popup = new maplibregl.Popup({ offset: 10 })
            .setLngLat(e.lngLat)
            .setDOMContent(popupEl)
            .addTo(map);

          popupEl.querySelector('[data-gas="edit"]')?.addEventListener("click", () => {
            popup.remove();
            onEditJalurPipaGasRef.current(pipa);
          });
          popupEl.querySelector('[data-gas="delete"]')?.addEventListener("click", () => {
            popup.remove();
            onDeleteJalurPipaGasRef.current(pipa);
          });
        });

        map.on("mouseenter", "gas-pipeline-hit", () => {
          if (
            !isPickingRadarRef.current &&
            !isPlottingRujukanRef.current &&
            !isPlottingKegiatanItemRef.current &&
            !isPickingEvacuationRef.current &&
            !isDrawingGasPipelineRef.current
          ) {
            map.getCanvas().style.cursor = "pointer";
          }
        });
        map.on("mouseleave", "gas-pipeline-hit", () => {
          if (
            !isPickingRadarRef.current &&
            !isPlottingRujukanRef.current &&
            !isPlottingKegiatanItemRef.current &&
            !isPickingEvacuationRef.current &&
            !isDrawingGasPipelineRef.current
          ) {
            map.getCanvas().style.cursor = "";
          }
        });
      }

      if (!map.getSource("draft-gas-pipeline-source")) {
        map.addSource("draft-gas-pipeline-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "draft-gas-pipeline-line",
          type: "line",
          source: "draft-gas-pipeline-source",
          filter: ["==", ["geometry-type"], "LineString"],
          paint: {
            "line-color": "#FACC15",
            "line-width": 4,
            "line-dasharray": [2, 1.2],
          },
        });
        map.addLayer({
          id: "draft-gas-pipeline-points",
          type: "circle",
          source: "draft-gas-pipeline-source",
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": 6.5,
            "circle-color": "#FACC15",
            "circle-stroke-color": "#000000",
            "circle-stroke-width": 2.5,
          },
        });
      }

      // Jalur Evakuasi (2 Lapis Poligon Vektor Mengisi Mulus + Label Pas di Batang Panah)
      if (!map.getSource("evac-arrow-base-source")) {
        map.addSource("evac-arrow-base-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "evac-arrow-base",
          type: "fill",
          source: "evac-arrow-base-source",
          paint: {
            "fill-color": "#991B1B",
            "fill-opacity": 0.45,
          },
        });
        map.addLayer({
          id: "evac-arrow-base-outline",
          type: "line",
          source: "evac-arrow-base-source",
          paint: {
            "line-color": "#FCA5A5",
            "line-width": 1.4,
            "line-opacity": 0.78,
          },
        });

        map.on("click", "evac-arrow-base", (e) => {
          if (
            isPickingRadarRef.current ||
            isPlottingRujukanRef.current ||
            isPlottingKegiatanItemRef.current ||
            isPickingEvacuationRef.current ||
            movingPlotingItemIdRef.current
          ) {
            return;
          }
          const f = e.features?.[0];
          const id = String(f?.properties?.id ?? "");
          const jalur = jalurEvakuasiListRef.current.find((j) => j.id === id);
          if (!jalur) return;

          const sideLabel =
            jalur.posisi_kartu === "kiri" ? "Pindah ke Kanan" : "Pindah ke Kiri";
          const manualHospitals = normalizeManualRsList(jalur.rs_terdekat);
          const hospitalsHtml =
            manualHospitals.length === 0
              ? `<div style="font-size:11px;color:#71717a;font-style:italic;padding:4px 0;">Belum ada RS ditambahkan (klik Edit untuk mengisi manual)</div>`
              : manualHospitals
                  .map((entry, idx) => {
                    return `
                      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;padding:3px 5px;border-radius:5px;background:#f8fafc;border:1px solid #f1f5f9;margin-top:3px;">
                        <span style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;font-size:11px;color:#0f172a;text-transform:uppercase;">
                          ${idx + 1}. ${escapeHtml(entry.nama)}
                        </span>
                        ${
                          entry.jarak
                            ? `<span style="flex-shrink:0;font-family:monospace;font-size:11px;font-weight:800;color:#be123c;">: ${escapeHtml(entry.jarak)}</span>`
                            : ""
                        }
                      </div>
                    `;
                  })
                  .join("");

          const popupEl = document.createElement("div");
          popupEl.style.cssText =
            "min-width:255px;max-width:310px;font-size:12px;color:#18181b;line-height:1.4;";
          popupEl.innerHTML = `
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;color:#fff;background:${escapeHtml(jalur.warna || "#E11D48")};">
                JALUR EVAKUASI
              </span>
              <span style="font-size:10px;font-weight:700;color:#52525b;text-transform:uppercase;">
                Kartu ${escapeHtml(jalur.posisi_kartu)}
              </span>
            </div>
            <div style="font-weight:800;font-size:13.5px;color:#09090b;">${escapeHtml(jalur.nama_jalur)}</div>
            ${
              jalur.catatan
                ? `<div style="margin-top:5px;padding:5px 7px;border-radius:6px;background:#fff1f2;border:1px solid #fecdd3;color:#881337;font-size:11px;font-weight:600;">Catatan: ${escapeHtml(jalur.catatan)}</div>`
                : ""
            }
            <div style="margin-top:7px;padding-top:6px;border-top:1px solid #e4e4e7;">
              <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#475569;margin-bottom:2px;">
                RUMAH SAKIT TERDEKAT
              </div>
              ${hospitalsHtml}
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #e4e4e7;">
              <span style="font-size:10.5px;font-weight:700;color:#475569;">Ukuran Panah</span>
              <div style="display:flex;align-items:center;gap:4px;">
                <button type="button" data-evac="size-dec" style="width:24px;height:22px;border-radius:5px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:800;cursor:pointer;">-</button>
                <span data-evac="size-val" style="min-width:38px;text-align:center;font-family:monospace;font-size:11px;font-weight:800;color:#0f172a;">${Math.round((jalur.scale ?? 1) * 100)}%</span>
                <button type="button" data-evac="size-inc" style="width:24px;height:22px;border-radius:5px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:800;cursor:pointer;">+</button>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:6px;padding-top:6px;border-top:1px solid #e4e4e7;">
              <button type="button" data-evac="edit" style="padding:5px 7px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;font-weight:700;cursor:pointer;">Edit</button>
              <button type="button" data-evac="reverse" style="padding:5px 7px;border-radius:6px;border:1px solid #fda4af;background:#fff1f2;color:#be123c;font-size:11px;font-weight:700;cursor:pointer;">Balik Arah</button>
              <button type="button" data-evac="swap" style="padding:5px 7px;border-radius:6px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;font-size:11px;font-weight:700;cursor:pointer;">${sideLabel}</button>
              <button type="button" data-evac="delete" style="padding:5px 7px;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:11px;font-weight:700;cursor:pointer;">Hapus</button>
            </div>
          `;

          const popup = new maplibregl.Popup({ offset: 12 })
            .setLngLat(e.lngLat)
            .setDOMContent(popupEl)
            .addTo(map);

          let liveScale = jalur.scale ?? 1;
          const sizeValEl = popupEl.querySelector<HTMLElement>('[data-evac="size-val"]');
          popupEl.querySelector('[data-evac="size-dec"]')?.addEventListener("click", () => {
            liveScale = Math.max(0.4, Number((liveScale - 0.15).toFixed(2)));
            if (sizeValEl) sizeValEl.textContent = `${Math.round(liveScale * 100)}%`;
            onResizeJalurEvakuasiRef.current?.(jalur, -0.15);
          });
          popupEl.querySelector('[data-evac="size-inc"]')?.addEventListener("click", () => {
            liveScale = Math.min(2.5, Number((liveScale + 0.15).toFixed(2)));
            if (sizeValEl) sizeValEl.textContent = `${Math.round(liveScale * 100)}%`;
            onResizeJalurEvakuasiRef.current?.(jalur, 0.15);
          });

          popupEl.querySelector('[data-evac="edit"]')?.addEventListener("click", () => {
            popup.remove();
            onEditJalurEvakuasiRef.current(jalur);
          });
          popupEl.querySelector('[data-evac="reverse"]')?.addEventListener("click", () => {
            popup.remove();
            onReverseJalurEvakuasiRef.current(jalur);
          });
          popupEl.querySelector('[data-evac="swap"]')?.addEventListener("click", () => {
            popup.remove();
            onSwapCardSideJalurRef.current(jalur);
          });
          popupEl.querySelector('[data-evac="delete"]')?.addEventListener("click", () => {
            popup.remove();
            onDeleteJalurEvakuasiRef.current(jalur);
          });
        });

        map.on("mouseenter", "evac-arrow-base", () => {
          if (
            !isPickingRadarRef.current &&
            !isPlottingRujukanRef.current &&
            !isPlottingKegiatanItemRef.current &&
            !isPickingEvacuationRef.current
          ) {
            map.getCanvas().style.cursor = "pointer";
          }
        });
        map.on("mouseleave", "evac-arrow-base", () => {
          if (
            !isPickingRadarRef.current &&
            !isPlottingRujukanRef.current &&
            !isPlottingKegiatanItemRef.current &&
            !isPickingEvacuationRef.current
          ) {
            map.getCanvas().style.cursor = "";
          }
        });
      }

      if (!map.getSource("evac-arrow-fill-anim-source")) {
        map.addSource("evac-arrow-fill-anim-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "evac-arrow-fill-anim",
          type: "fill",
          source: "evac-arrow-fill-anim-source",
          paint: {
            "fill-color": "#EF4444",
            "fill-opacity": 0.92,
          },
        });
      }

      if (!map.getSource("evac-line-labels-source")) {
        map.addSource("evac-line-labels-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "evac-line-labels",
          type: "symbol",
          source: "evac-line-labels-source",
          layout: {
            "symbol-placement": "point",
            "text-field": ["get", "nama_jalur"],
            "text-font": ["Noto Sans Bold", "Noto Sans Regular"],
            "text-size": [
              "interpolate",
              ["exponential", 2],
              ["zoom"],
              13,
              ["*", 0.8125, ["coalesce", ["get", "_textScale"], 1]],
              15,
              ["*", 3.25, ["coalesce", ["get", "_textScale"], 1]],
              17,
              ["*", 13, ["coalesce", ["get", "_textScale"], 1]],
              19,
              ["*", 52, ["coalesce", ["get", "_textScale"], 1]],
            ],
            "text-rotate": ["coalesce", ["get", "_textRotate"], 0],
            "text-anchor": "center",
            "text-justify": "center",
            "text-max-width": 40,
            "text-letter-spacing": 0.03,
            "text-rotation-alignment": "map",
            "text-pitch-alignment": "map",
            "text-allow-overlap": true,
            "text-ignore-placement": true,
            "text-optional": false,
          },
          paint: {
            "text-color": "#ffffff",
            "text-halo-color": "rgba(127, 29, 29, 0.9)",
            "text-halo-width": 1.2,
          },
        });
      }

      if (!map.getSource("draft-evakuasi-source")) {
        map.addSource("draft-evakuasi-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "draft-evakuasi-point",
          type: "circle",
          source: "draft-evakuasi-source",
          paint: {
            "circle-radius": 8,
            "circle-color": "#E11D48",
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 3,
          },
        });
      }

      // Titik Rujukan (RS Pemerintah, RS Swasta, Puskesmas, Klinik) Source + Layers
      if (!map.getSource("titik-rujukan-source")) {
        map.addSource("titik-rujukan-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "titik-rujukan-icon",
          type: "symbol",
          source: "titik-rujukan-source",
          layout: {
            "icon-image": [
              "match",
              ["get", "kategori"],
              "puskesmas",
              "icon-puskesmas",
              "pustu",
              "icon-puskesmas",
              "rs_pemerintah",
              "icon-rs-pemerintah",
              "rs_swasta",
              "icon-rs-swasta",
              "icon-klinik",
            ],
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              10,
              0.24,
              14,
              0.34,
              17,
              0.44,
            ],
            "icon-allow-overlap": true,
            "icon-ignore-placement": false,
          },
        });
        map.addLayer({
          id: "titik-rujukan-label",
          type: "symbol",
          source: "titik-rujukan-source",
          minzoom: 13.5,
          layout: {
            "text-field": ["get", "nama"],
            "text-size": 11,
            "text-offset": [0, 1.35],
            "text-anchor": "top",
            "text-max-width": 12,
          },
          paint: {
            "text-color": "#f4f4f5",
            "text-halo-color": "#090d14",
            "text-halo-width": 1.5,
          },
        });

        map.on("click", "titik-rujukan-icon", (e) => {
          if (isPickingRadarRef.current || isPlottingRujukanRef.current) return;
          const feature = e.features?.[0];
          const props = feature?.properties as
            | {
                id?: string;
                nama?: string;
                kategori?: string;
                telepon?: string;
                alamat?: string;
                keterangan?: string;
                lat?: number;
                lng?: number;
              }
            | undefined;
          if (!props?.id) return;

          const item = titikRujukanRef.current.find((r) => r.id === props.id);
          if (!item) return;

          const katLabel =
            item.kategori === "rs_pemerintah"
              ? "RS Pemerintah"
              : item.kategori === "rs_swasta"
                ? "RS Swasta"
                : item.kategori === "puskesmas"
                  ? "Puskesmas"
                  : item.kategori === "pustu"
                    ? "Pustu / PKM Kel"
                    : item.kategori === "klinik"
                      ? "Klinik"
                      : item.kategori === "posko"
                        ? "Pos Kesehatan"
                        : "Faskes Lainnya";

          const katColor =
            item.kategori === "rs_pemerintah"
              ? "#0284c7"
              : item.kategori === "rs_swasta"
                ? "#d97706"
                : "#059669";

          const gmapsUrl = buildGoogleMapsPinUrl(item.lat, item.lng);
          const popupEl = document.createElement("div");
          popupEl.style.cssText =
            "min-width:225px;max-width:270px;font-size:12px;color:#18181b;line-height:1.4;";
          popupEl.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
              <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;color:#fff;background:${katColor};">
                ${escapeHtml(katLabel)}
              </span>
            </div>
            <div style="font-weight:700;font-size:13px;color:#09090b;">${escapeHtml(item.nama)}</div>
            ${
              item.telepon
                ? `<div style="margin-top:4px;color:#0f172a;"><b>Telp:</b> <a href="tel:${escapeHtml(item.telepon)}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(item.telepon)}</a></div>`
                : ""
            }
            ${
              item.alamat
                ? `<div style="margin-top:3px;color:#52525b;">${escapeHtml(item.alamat)}</div>`
                : ""
            }
            ${
              item.keterangan
                ? `<div style="margin-top:3px;font-size:11px;color:#71717a;">${escapeHtml(item.keterangan)}</div>`
                : ""
            }
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #e4e4e7;">
              <button type="button" data-action="edit" style="flex:1;padding:5px 8px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;font-weight:600;cursor:pointer;">Edit</button>
              <button type="button" data-action="delete" style="padding:5px 8px;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:11px;font-weight:600;cursor:pointer;">Hapus</button>
              <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="width:100%;text-align:center;padding:5px 8px;border-radius:6px;background:#0ea5e9;color:#ffffff;font-size:11px;font-weight:700;text-decoration:none;">Buka Google Maps</a>
            </div>
          `;

          const popup = new maplibregl.Popup({ offset: 14 })
            .setLngLat([item.lng, item.lat])
            .setDOMContent(popupEl)
            .addTo(map);

          popupEl
            .querySelector('[data-action="edit"]')
            ?.addEventListener("click", () => {
              popup.remove();
              onEditRujukanRef.current(item);
            });
          popupEl
            .querySelector('[data-action="delete"]')
            ?.addEventListener("click", () => {
              popup.remove();
              onDeleteRujukanRef.current(item);
            });
        });

        map.on("mouseenter", "titik-rujukan-icon", () => {
          if (!isPickingRadarRef.current && !isPlottingRujukanRef.current) {
            map.getCanvas().style.cursor = "pointer";
          }
        });
        map.on("mouseleave", "titik-rujukan-icon", () => {
          if (!isPickingRadarRef.current && !isPlottingRujukanRef.current) {
            map.getCanvas().style.cursor = "";
          }
        });
      }

      if (map.getLayer("building-3d")) {
        map.setLayoutProperty(
          "building-3d",
          "visibility",
          is3DRef.current ? "visible" : "none"
        );
      }

      setStyleRevision((r) => r + 1);
    };

    map.on("style.load", onStyleLoad);
    if (map.isStyleLoaded()) {
      onStyleLoad();
    }

    mapRef.current = map;
    const markersMap = officerMarkersRef.current;
    const plotingMap = plotingMarkersRef.current;

    return () => {
      if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);
      resizeObserver?.disconnect();
      for (const entry of markersMap.values()) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId);
        entry.marker.remove();
      }
      markersMap.clear();
      for (const entry of plotingMap.values()) {
        entry.marker.remove();
      }
      plotingMap.clear();
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle basemap switch only when basemap actually changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || basemap === currentBasemapRef.current) return;

    currentBasemapRef.current = basemap;
    fallbackAttemptedRef.current = false;
    styleReadyRef.current = false;
    map.setStyle(getStyleForBasemap(basemap));
  }, [basemap]);

  // Toggle Risk Layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const vis = showRiskLayer ? "visible" : "none";
    if (map.getLayer("jakarta-risk-fill")) map.setLayoutProperty("jakarta-risk-fill", "visibility", vis);
    if (map.getLayer("jakarta-risk-line")) map.setLayoutProperty("jakarta-risk-line", "visibility", vis);
  }, [showRiskLayer]);

  // Lazy-load & toggle Layer Lalu Lintas Real-Time (gratis tanpa API key)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    if (!showTraffic) {
      if (map.getLayer("traffic-flow-layer")) {
        map.setLayoutProperty("traffic-flow-layer", "visibility", "none");
      }
      return;
    }

    if (!map.getSource("google-traffic-flow")) {
      map.addSource("google-traffic-flow", {
        type: "raster",
        tiles: [
          "https://mt0.google.com/vt/lyrs=h,traffic&x={x}&y={y}&z={z}",
          "https://mt1.google.com/vt/lyrs=h,traffic&x={x}&y={y}&z={z}",
          "https://mt2.google.com/vt/lyrs=h,traffic&x={x}&y={y}&z={z}",
          "https://mt3.google.com/vt/lyrs=h,traffic&x={x}&y={y}&z={z}",
        ],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 22,
      });
    }

    if (!map.getLayer("traffic-flow-layer")) {
      const beforeLayerId = map.getLayer("gas-pipeline-casing-low")
        ? "gas-pipeline-casing-low"
        : map.getLayer("officer-route-line")
          ? "officer-route-line"
          : map.getLayer("active-route-casing")
            ? "active-route-casing"
            : map.getLayer("titik-rujukan-icon")
              ? "titik-rujukan-icon"
              : undefined;

      map.addLayer(
        {
          id: "traffic-flow-layer",
          type: "raster",
          source: "google-traffic-flow",
          paint: {
            "raster-opacity": 0.9,
          },
          layout: {
            visibility: "visible",
          },
        },
        beforeLayerId
      );
    } else {
      map.setLayoutProperty("traffic-flow-layer", "visibility", "visible");
    }
  }, [showTraffic, styleRevision]);

  // Update Radar Zones GeoJSON + Markers
  // Update Radar Zones
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const src = map.getSource("radar-zones") as maplibregl.GeoJSONSource | undefined;
    if (!showRadarLayer) {
      src?.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const features = radarZones.map((zone) => {
      const palette = getRadarZonePalette(zone.tingkat_risiko);
      return {
        type: "Feature" as const,
        properties: {
          id: zone.id,
          nama_zona: zone.nama_zona,
          wilayah: zone.wilayah,
          jenis_risiko: zone.jenis_risiko,
          tingkat_risiko: zone.tingkat_risiko,
          radius_meter: zone.radius_meter,
          inner_radius_meter: zone.inner_radius_meter,
          deskripsi: zone.deskripsi ?? "",
          _fillColor: palette.fill,
          _strokeColor: palette.stroke,
          _opacity: zone.fill_opacity ?? 0.3,
        },
        geometry: {
          type: "Polygon" as const,
          coordinates: createHollowCircleGeoJsonPositions(
            zone.latitude,
            zone.longitude,
            zone.radius_meter,
            zone.inner_radius_meter
          ),
        },
      };
    });
    src?.setData({ type: "FeatureCollection", features });
  }, [radarZones, showRadarLayer, styleRevision]);

  // Update Draft Radar (3 Cincin Konsentris Live Preview)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("draft-radar") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!isPickingRadar || draftRadar.latitude === null || draftRadar.longitude === null) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const { latitude: lat, longitude: lng, merahRadius, kuningRadius, hijauRadius, fillOpacity } =
      draftRadar;

    const ringSpecs = [
      {
        level: "Rendah" as const,
        outer: hijauRadius,
        inner: kuningRadius,
        opacity: Math.max(0.12, fillOpacity - 0.1),
      },
      {
        level: "Sedang" as const,
        outer: kuningRadius,
        inner: merahRadius,
        opacity: Math.max(0.15, fillOpacity - 0.05),
      },
      {
        level: "Tinggi" as const,
        outer: merahRadius,
        inner: 0,
        opacity: fillOpacity,
      },
    ].filter((r) => r.outer > r.inner && r.outer > 0);

    src.setData({
      type: "FeatureCollection",
      features: ringSpecs.map((ring) => {
        const palette = getRadarZonePalette(ring.level);
        return {
          type: "Feature",
          properties: {
            _fillColor: palette.fill,
            _strokeColor: palette.stroke,
            _opacity: ring.opacity,
          },
          geometry: {
            type: "Polygon",
            coordinates: createHollowCircleGeoJsonPositions(
              lat,
              lng,
              ring.outer,
              ring.inner
            ),
          },
        };
      }),
    });
  }, [isPickingRadar, draftRadar, styleRevision]);

  // Update Route Polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("officer-route") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    if (!routeOfficerId || routePoints.length < 2) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: routePoints.map((p) => [p.longitude, p.latitude]),
          },
        },
      ],
    });
  }, [routeOfficerId, routePoints, styleRevision]);

  // Update Officer Ambulance Markers with smooth 1900ms interpolation (upright 0deg)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeOfficers = officers.filter(
      (o) =>
        isOfficerSessionActive(
          o.profile.is_online,
          o.profile.last_seen,
          o.latestLocation?.updated_at,
          nowMs
        ) && o.latestLocation !== null
    );
    const activeIds = new Set(activeOfficers.map((o) => o.profile.id));

    // Remove logged-out officers
    for (const [id, entry] of officerMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId);
        entry.marker.remove();
        officerMarkersRef.current.delete(id);
      }
    }

    for (const { profile, latestLocation } of activeOfficers) {
      if (!latestLocation) continue;
      const gpsLive = isOfficerGpsLive(latestLocation.updated_at, nowMs);
      const isSelected = selectedOfficerId === profile.id;
      const sig = `${profile.nama_lengkap}|${profile.unit_tim}|${Math.round(latestLocation.kecepatan_kmh)}|${isSelected ? 1 : 0}|${gpsLive ? 1 : 0}`;
      const isRanger = isTrcRangerUnit(profile.unit_tim);

      const nearest = getNearestHospitals(
        latestLocation.latitude,
        latestLocation.longitude,
        titikRujukan,
        1
      );
      const nearestGov = nearest.pemerintah[0] ?? null;
      const nearestPriv = nearest.swasta[0] ?? null;

      const unitBadgeHtml = isRanger
        ? `<span style="display:inline-flex;align-items:center;padding:1px 7px;border-radius:9999px;background:#e0f2fe;color:#0369a1;font-weight:700;font-size:10.5px;border:1px solid #7dd3fc;">TRC Ranger</span>`
        : `<b>${escapeHtml(profile.unit_tim)}</b>`;

      const popupHtml = `
        <div style="min-width:230px;max-width:270px;font-size:12px;color:#18181b;line-height:1.4;">
          <div style="font-weight:700;color:#09090b;">${escapeHtml(profile.nama_lengkap)}</div>
          <div style="margin-top:3px;color:#52525b;display:flex;align-items:center;flex-wrap:wrap;gap:4px;">
            <span>Unit:</span> ${unitBadgeHtml} <span>•</span>
            <span style="font-weight:600;color:${gpsLive ? "#047857" : "#71717a"};">
              ${gpsLive ? "GPS Online" : "Standby / HP Terkunci"}
            </span>
          </div>
          <div style="margin-top:4px;color:#3f3f46;">
            <div>Kecepatan: <b>${latestLocation.kecepatan_kmh.toFixed(1)} km/jam</b></div>
            <div>Koordinat: ${latestLocation.latitude.toFixed(5)}, ${latestLocation.longitude.toFixed(5)}</div>
            <div>Update: ${formatWibTime(latestLocation.updated_at)} WIB</div>
          </div>
          ${
            nearestGov || nearestPriv
              ? `<div style="margin-top:7px;padding-top:7px;border-top:1px solid #e4e4e7;font-size:11px;">
                  ${
                    nearestGov
                      ? `<div style="margin-bottom:4px;">
                          <span style="font-weight:700;color:#0284c7;">RS Pem Terdekat:</span>
                          <div style="font-weight:600;color:#09090b;">${escapeHtml(nearestGov.hospital.nama)} (${formatDistanceKm(nearestGov.distanceMeters)})</div>
                          ${nearestGov.hospital.telepon ? `<div style="color:#52525b;">Telp: ${escapeHtml(nearestGov.hospital.telepon)}</div>` : ""}
                        </div>`
                      : ""
                  }
                  ${
                    nearestPriv
                      ? `<div>
                          <span style="font-weight:700;color:#d97706;">RS Swasta Terdekat:</span>
                          <div style="font-weight:600;color:#09090b;">${escapeHtml(nearestPriv.hospital.nama)} (${formatDistanceKm(nearestPriv.distanceMeters)})</div>
                          ${nearestPriv.hospital.telepon ? `<div style="color:#52525b;">Telp: ${escapeHtml(nearestPriv.hospital.telepon)}</div>` : ""}
                        </div>`
                      : ""
                  }
                </div>`
              : ""
          }
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button type="button" data-route-cat="rs_pemerintah" data-officer-id="${profile.id}" style="flex:1;padding:5px 6px;border-radius:6px;border:none;background:#0ea5e9;color:#ffffff;font-size:11px;font-weight:700;cursor:pointer;">Rute RS Pem</button>
            <button type="button" data-route-cat="rs_swasta" data-officer-id="${profile.id}" style="flex:1;padding:5px 6px;border-radius:6px;border:none;background:#f59e0b;color:#18181b;font-size:11px;font-weight:700;cursor:pointer;">Rute RS Swasta</button>
          </div>
        </div>
      `;

      const bindPopupButtons = (popupInstance: maplibregl.Popup) => {
        const el = popupInstance.getElement();
        if (!el) return;
        el.querySelectorAll<HTMLButtonElement>("button[data-route-cat]").forEach(
          (btn) => {
            btn.onclick = () => {
              const cat = btn.dataset.routeCat as "rs_pemerintah" | "rs_swasta";
              const oId = btn.dataset.officerId;
              if (oId && (cat === "rs_pemerintah" || cat === "rs_swasta")) {
                onRequestHospitalRouteRef.current(oId, cat);
              }
            };
          }
        );
      };

      const existing = officerMarkersRef.current.get(profile.id);
      const targetLng = latestLocation.longitude;
      const targetLat = latestLocation.latitude;

      if (!existing) {
        const el = createAmbulanceMarkerElement({
          label: profile.nama_lengkap,
          unitTim: profile.unit_tim,
          speedKmh: latestLocation.kecepatan_kmh,
          isSelected,
          isGpsLive: gpsLive,
        });
        el.addEventListener("click", () => onSelectOfficerRef.current(profile.id));

        const popup = new maplibregl.Popup({ offset: 26 }).setHTML(popupHtml);
        popup.on("open", () => bindPopupButtons(popup));
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([targetLng, targetLat])
          .setPopup(popup)
          .addTo(map);

        officerMarkersRef.current.set(profile.id, {
          marker,
          pos: [targetLng, targetLat],
          animId: null,
          lastSig: sig,
        });
      } else {
        if (existing.lastSig !== sig) {
          existing.marker.getElement().innerHTML = buildAmbulanceMarkerHtml({
            label: profile.nama_lengkap,
            unitTim: profile.unit_tim,
            speedKmh: latestLocation.kecepatan_kmh,
            isSelected,
            isGpsLive: gpsLive,
          });
          existing.lastSig = sig;
        }
        const existingPopup = existing.marker.getPopup();
        if (existingPopup) {
          existingPopup.setHTML(popupHtml);
          if (existingPopup.isOpen()) {
            bindPopupButtons(existingPopup);
          }
        }

        const [startLng, startLat] = existing.pos;
        const dLng = targetLng - startLng;
        const dLat = targetLat - startLat;

        if (Math.abs(dLng) > 1e-7 || Math.abs(dLat) > 1e-7) {
          if (existing.animId !== null) cancelAnimationFrame(existing.animId);
          const startTime = performance.now();
          const duration = 1900;
          const step = (now: number) => {
            const t = Math.min(1, (now - startTime) / duration);
            const nextLng = startLng + dLng * t;
            const nextLat = startLat + dLat * t;
            existing.pos = [nextLng, nextLat];
            existing.marker.setLngLat([nextLng, nextLat]);
            if (t < 1) {
              existing.animId = requestAnimationFrame(step);
            } else {
              existing.animId = null;
            }
          };
          existing.animId = requestAnimationFrame(step);
        }
      }
    }
  }, [officers, selectedOfficerId, nowMs, titikRujukan]);

  // Fly-to target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo({
      center: [flyTarget.lng, flyTarget.lat],
      zoom: flyTarget.zoom ?? 15.5,
      pitch: is3DRef.current ? 58 : 0,
      ...(typeof flyTarget.bearing === "number"
        ? { bearing: flyTarget.bearing }
        : {}),
      duration: 850,
    });
  }, [flyTarget]);

  // Fit bounds target (e.g. Tampilkan Semua Plotingan)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitBoundsTarget) return;
    map.fitBounds(fitBoundsTarget.bounds, {
      padding: { top: 88, bottom: 96, left: 64, right: 64 },
      pitch: is3DRef.current ? 46 : 0,
      maxZoom: 16.5,
      duration: 850,
    });
  }, [fitBoundsTarget]);

  // Sync 3D / 2D mode
  useEffect(() => {
    if (prevIs3DRef.current === is3D) return;
    prevIs3DRef.current = is3D;
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer("building-3d")) {
      map.setLayoutProperty("building-3d", "visibility", is3D ? "visible" : "none");
    }
    map.stop();
    if (is3D) {
      map.easeTo({
        pitch: 58,
        zoom: Math.max(map.getZoom(), 14.5),
        duration: 500,
      });
    } else {
      map.easeTo({
        pitch: 0,
        bearing: 0,
        duration: 450,
      });
    }
  }, [is3D]);

  // Step rotate left/right
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !rotateTrigger) return;
    map.stop();
    map.easeTo({ bearing: map.getBearing() + rotateTrigger.delta, duration: 350 });
  }, [rotateTrigger]);

  // Auto-rotate 360° animation
  useEffect(() => {
    if (!autoRotate) return;
    const map = mapRef.current;
    if (map) {
      map.stop();
      if (map.getPitch() < 25) {
        if (map.getLayer("building-3d")) {
          map.setLayoutProperty("building-3d", "visibility", "visible");
        }
        map.setPitch(55);
      }
    }
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const m = mapRef.current;
      if (m) {
        m.setBearing((m.getBearing() + dt * 0.025) % 360);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [autoRotate]);

  // Sync Titik Rujukan GeoJSON layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("titik-rujukan-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    const features = titikRujukan
      .filter((item) => {
        if (!item.is_valid_coord) return false;
        if (item.kategori === "rs_pemerintah") return showGovHospitalLayer;
        if (item.kategori === "rs_swasta") return showPrivateHospitalLayer;
        if (
          item.kategori === "puskesmas" ||
          item.kategori === "pustu" ||
          item.kategori === "posko"
        ) {
          return showClinicLayer;
        }
        return showClinicLayer && Boolean(item.created_by);
      })
      .map((item) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [item.lng, item.lat] as [number, number],
        },
        properties: {
          id: item.id,
          nama: item.nama,
          kategori: item.kategori,
          telepon: item.telepon ?? "",
          alamat: item.alamat ?? "",
          keterangan: item.keterangan ?? "",
          lat: item.lat,
          lng: item.lng,
        },
      }));

    src.setData({ type: "FeatureCollection", features });
  }, [
    titikRujukan,
    showGovHospitalLayer,
    showPrivateHospitalLayer,
    showClinicLayer,
    styleRevision,
  ]);

  // Sync OSRM Active Hospital Route GeoJSON + fitBounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("active-route-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    if (!activeHospitalRoute || activeHospitalRoute.coordinates.length < 2) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const color =
      activeHospitalRoute.kategori === "rs_pemerintah" ? "#0EA5E9" : "#F59E0B";

    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: activeHospitalRoute.coordinates,
          },
          properties: {
            _color: color,
          },
        },
      ],
    });

    const bounds = new maplibregl.LngLatBounds();
    for (const coord of activeHospitalRoute.coordinates) {
      bounds.extend(coord);
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, {
        padding: { top: 96, bottom: 140, left: 60, right: 60 },
        maxZoom: 15.5,
        duration: 900,
      });
    }
  }, [activeHospitalRoute, styleRevision]);

  // Sync Ploting Kegiatan Markers (Tenda, Ambulans PK3D/Dinkes, Label Lokasi, Stage, VIP)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showPlotingLayer) {
      for (const entry of plotingMarkersRef.current.values()) {
        entry.marker.remove();
      }
      plotingMarkersRef.current.clear();
      return;
    }

    const activeIds = new Set(plotingItems.map((i) => i.id));
    for (const [id, entry] of plotingMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        entry.marker.remove();
        plotingMarkersRef.current.delete(id);
      }
    }

    const currentZoom = map.getZoom();
    const canQuickDragPloting =
      isUnlockDragPloting &&
      !isPickingRadar &&
      !isPlottingRujukan &&
      !isPlottingKegiatanItem &&
      !isPickingEvacuation &&
      !isDrawingGasPipeline;

    for (const item of plotingItems) {
      const isMoving = movingPlotingItemId === item.id;
      const shouldBeDraggable = isMoving || canQuickDragPloting;
      const effectiveScale = computeEffectivePlotingScale(
        currentZoom,
        item.scale,
        globalPlotingScale
      );
      const originKegiatanName = kegiatanNameByIdRef.current[item.kegiatan_id] ?? "";
      const sig = `${item.tipe}|${item.nama}|${item.badge_color ?? ""}|${item.rotation}|${item.keterangan ?? ""}|${originKegiatanName}|${isMoving ? 1 : 0}|${shouldBeDraggable ? 1 : 0}`;
      const meta = getPlotingAssetMeta(item.tipe);

      const buildPopupContent = (currentItem: PlotingItem) => {
        const container = document.createElement("div");
        container.style.cssText =
          "min-width:215px;max-width:265px;font-size:12px;color:#18181b;line-height:1.4;";
        const badgeColor = currentItem.badge_color || meta.defaultColor;
        const parentName = kegiatanNameByIdRef.current[currentItem.kegiatan_id] ?? "";
        container.innerHTML = `
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-bottom:4px;">
            <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:800;color:#fff;background:${escapeHtml(badgeColor)};">
              ${escapeHtml(meta.label)}
            </span>
            ${
              parentName
                ? `<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;color:#0f172a;background:#e2e8f0;max-width:138px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(parentName)}">${escapeHtml(parentName)}</span>`
                : ""
            }
          </div>
          <div style="font-weight:800;font-size:13px;color:#09090b;">${escapeHtml(currentItem.nama)}</div>
          ${
            currentItem.keterangan
              ? `<div style="margin-top:3px;color:#52525b;">${escapeHtml(currentItem.keterangan)}</div>`
              : ""
          }
          <div style="margin-top:4px;font-size:10.5px;color:#71717a;font-family:monospace;">
            ${currentItem.lat.toFixed(6)}, ${currentItem.lng.toFixed(6)}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:7px;padding-top:7px;border-top:1px solid #e4e4e7;">
            <span style="font-size:10.5px;font-weight:700;color:#475569;">Ukuran</span>
            <div style="display:flex;align-items:center;gap:4px;">
              <button type="button" data-p-action="size-dec" style="width:24px;height:22px;border-radius:5px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:800;cursor:pointer;">-</button>
              <span data-p-action="size-val" style="min-width:38px;text-align:center;font-family:monospace;font-size:11px;font-weight:800;color:#0f172a;">${Math.round((currentItem.scale ?? 1) * 100)}%</span>
              <button type="button" data-p-action="size-inc" style="width:24px;height:22px;border-radius:5px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:800;cursor:pointer;">+</button>
            </div>
          </div>
          <div style="display:flex;gap:5px;margin-top:6px;padding-top:6px;border-top:1px solid #e4e4e7;">
            <button type="button" data-p-action="edit" style="padding:5px 8px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;font-weight:700;cursor:pointer;">Edit</button>
            <button type="button" data-p-action="move" style="flex:1;padding:5px 7px;border-radius:6px;border:1px solid #7dd3fc;background:#f0f9ff;color:#0369a1;font-size:11px;font-weight:700;cursor:pointer;" title="Aktifkan mode geser untuk item ini lalu kunci otomatis setelah dipindah">Geser Posisi Ini</button>
            <button type="button" data-p-action="delete" style="padding:5px 8px;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:11px;font-weight:700;cursor:pointer;">Hapus</button>
          </div>
        `;
        return container;
      };

      const bindPopupActions = (
        popup: maplibregl.Popup,
        itemId: string
      ) => {
        const currentEntry = plotingMarkersRef.current.get(itemId);
        const latestItem = currentEntry?.item ?? item;
        const contentEl = buildPopupContent(latestItem);
        popup.setDOMContent(contentEl);

        let liveScale = latestItem.scale ?? 1;
        const sizeValEl = contentEl.querySelector<HTMLElement>(
          '[data-p-action="size-val"]'
        );
        contentEl
          .querySelector('[data-p-action="size-dec"]')
          ?.addEventListener("click", () => {
            liveScale = Math.max(0.4, Number((liveScale - 0.15).toFixed(2)));
            if (sizeValEl) sizeValEl.textContent = `${Math.round(liveScale * 100)}%`;
            onResizePlotingItemRef.current?.(latestItem, -0.15);
          });
        contentEl
          .querySelector('[data-p-action="size-inc"]')
          ?.addEventListener("click", () => {
            liveScale = Math.min(2.5, Number((liveScale + 0.15).toFixed(2)));
            if (sizeValEl) sizeValEl.textContent = `${Math.round(liveScale * 100)}%`;
            onResizePlotingItemRef.current?.(latestItem, 0.15);
          });

        contentEl
          .querySelector('[data-p-action="edit"]')
          ?.addEventListener("click", () => {
            popup.remove();
            onEditPlotingItemRef.current(latestItem);
          });
        contentEl
          .querySelector('[data-p-action="move"]')
          ?.addEventListener("click", () => {
            popup.remove();
            onStartMovePlotingItemRef.current(latestItem);
          });
        contentEl
          .querySelector('[data-p-action="delete"]')
          ?.addEventListener("click", () => {
            popup.remove();
            onDeletePlotingItemRef.current(latestItem);
          });
      };

      const existing = plotingMarkersRef.current.get(item.id);
      if (!existing) {
        const el = createPlotingMarkerElement(item, {
          isMoving,
          canDrag: shouldBeDraggable,
          scale: effectiveScale,
        });
        el.title = originKegiatanName
          ? `${item.nama} (${originKegiatanName})`
          : item.nama;
        const popup = new maplibregl.Popup({ offset: 18 });
        popup.on("open", () => bindPopupActions(popup, item.id));

        const marker = new maplibregl.Marker({
          element: el,
          anchor: "center",
          draggable: shouldBeDraggable,
        })
          .setLngLat([item.lng, item.lat])
          .setPopup(popup)
          .addTo(map);

        marker.on("dragstart", () => {
          marker.getPopup()?.remove();
        });

        marker.on("dragend", () => {
          const ll = marker.getLngLat();
          onMovePlotingItemCoordRef.current(item.id, ll.lat, ll.lng);
        });

        plotingMarkersRef.current.set(item.id, {
          marker,
          lastSig: sig,
          item,
        });
      } else {
        existing.item = item;
        existing.marker.setLngLat([item.lng, item.lat]);
        existing.marker.setDraggable(shouldBeDraggable);
        existing.marker.getElement().title = originKegiatanName
          ? `${item.nama} (${originKegiatanName})`
          : item.nama;
        if (existing.lastSig !== sig) {
          existing.marker.getElement().innerHTML = buildPlotingMarkerHtml(
            item,
            { isMoving, canDrag: shouldBeDraggable, scale: effectiveScale }
          );
          existing.lastSig = sig;
        } else {
          applyPlotingMarkerScale(existing.marker.getElement(), effectiveScale);
        }
        const existingPopup = existing.marker.getPopup();
        if (existingPopup?.isOpen()) {
          bindPopupActions(existingPopup, item.id);
        }
      }
    }
  }, [
    plotingItems,
    kegiatanNameById,
    showPlotingLayer,
    movingPlotingItemId,
    isUnlockDragPloting,
    globalPlotingScale,
    isPickingRadar,
    isPlottingRujukan,
    isPlottingKegiatanItem,
    isPickingEvacuation,
    isDrawingGasPipeline,
  ]);

  // Sync Jalur Evakuasi Base Vector Arrows + Auto-Fit Shaft Labels
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const baseSrc = map.getSource("evac-arrow-base-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    const animSrc = map.getSource("evac-arrow-fill-anim-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    const labelSrc = map.getSource("evac-line-labels-source") as
      | maplibregl.GeoJSONSource
      | undefined;

    if (!showEvacuationLayer) {
      baseSrc?.setData({ type: "FeatureCollection", features: [] });
      animSrc?.setData({ type: "FeatureCollection", features: [] });
      labelSrc?.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    if (baseSrc) {
      baseSrc.setData({
        type: "FeatureCollection",
        features: jalurEvakuasiList.map((j) => {
          const itemScale =
            typeof j.scale === "number" && Number.isFinite(j.scale)
              ? Math.max(0.4, Math.min(2.5, j.scale))
              : 1;
          const totalScale = itemScale * globalEvacScale;
          return {
            type: "Feature",
            geometry: {
              type: "Polygon",
              coordinates: buildBlockArrowPolygon(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                totalScale
              ),
            },
            properties: {
              id: j.id,
              nama_jalur: j.nama_jalur,
              _warna: j.warna || "#991B1B",
            },
          };
        }),
      });
    }

    if (labelSrc) {
      labelSrc.setData({
        type: "FeatureCollection",
        features: jalurEvakuasiList.map((j) => {
          const itemScale =
            typeof j.scale === "number" && Number.isFinite(j.scale)
              ? Math.max(0.4, Math.min(2.5, j.scale))
              : 1;
          const totalScale = itemScale * globalEvacScale;
          const upperName = j.nama_jalur.toUpperCase();
          const autoTextScale = computeArrowAutoFitTextScale(
            j.start_lat,
            j.start_lng,
            j.end_lat,
            j.end_lng,
            upperName,
            totalScale
          );
          return {
            type: "Feature",
            geometry: {
              type: "Point",
              coordinates: getArrowShaftMidpointLngLat(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                totalScale
              ),
            },
            properties: {
              id: j.id,
              nama_jalur: upperName,
              _textRotate: computeArrowTextRotateDeg(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng
              ),
              _textScale: autoTextScale,
            },
          };
        }),
      });
    }

    if (evacuationCardMode && animSrc) {
      animSrc.setData({
        type: "FeatureCollection",
        features: jalurEvakuasiList.map((j) => {
          const itemScale =
            typeof j.scale === "number" && Number.isFinite(j.scale)
              ? Math.max(0.4, Math.min(2.5, j.scale))
              : 1;
          const totalScale = itemScale * globalEvacScale;
          return {
            type: "Feature",
            geometry: {
              type: "Polygon",
              coordinates: buildBlockArrowPolygon(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                totalScale
              ),
            },
            properties: {
              id: j.id,
            },
          };
        }),
      });
    }
  }, [
    jalurEvakuasiList,
    showEvacuationLayer,
    evacuationCardMode,
    styleRevision,
    globalEvacScale,
  ]);

  // Centralized Throttled Map Animation Loop (~26fps): Pulsing Radar Wave + Evacuation Arrow Flow
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const animSrc = map.getSource("evac-arrow-fill-anim-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    const pulseSrc = map.getSource("radar-pulse") as
      | maplibregl.GeoJSONSource
      | undefined;

    const hasEvacAnim =
      showEvacuationLayer && jalurEvakuasiList.length > 0 && Boolean(animSrc);
    const hasRadarPulse =
      showRadarLayer &&
      radarZones.length > 0 &&
      !evacuationCardMode &&
      Boolean(pulseSrc);

    if (animSrc && (!showEvacuationLayer || jalurEvakuasiList.length === 0)) {
      animSrc.setData({ type: "FeatureCollection", features: [] });
    }
    if (pulseSrc && !hasRadarPulse) {
      pulseSrc.setData({ type: "FeatureCollection", features: [] });
    }

    if (evacuationCardMode && showEvacuationLayer && animSrc) {
      try {
        if (map.getLayer("evac-arrow-fill-anim")) {
          map.setPaintProperty("evac-arrow-fill-anim", "fill-opacity", 0.94);
        }
      } catch {
        // Ignore transient style state
      }
      return;
    }

    if (!hasEvacAnim && !hasRadarPulse) {
      return;
    }

    const preparedEvac = hasEvacAnim
      ? jalurEvakuasiList.map((j) => {
          const itemScale =
            typeof j.scale === "number" && Number.isFinite(j.scale)
              ? Math.max(0.4, Math.min(2.5, j.scale))
              : 1;
          return {
            j,
            totalScale: itemScale * globalEvacScale,
          };
        })
      : [];

    // Deduplikasi grup radar agar tiap titik pusat memancarkan 2 gelombang konsentris halus
    const radarGroupMap = new Map<
      string,
      { lat: number; lng: number; maxRadius: number; color: string }
    >();
    if (hasRadarPulse) {
      for (const z of radarZones) {
        const key = z.group_id ?? z.id;
        const existing = radarGroupMap.get(key);
        const palette = getRadarZonePalette(z.tingkat_risiko);
        if (!existing || z.radius_meter > existing.maxRadius) {
          radarGroupMap.set(key, {
            lat: z.latitude,
            lng: z.longitude,
            maxRadius: Math.max(150, z.radius_meter),
            color:
              z.tingkat_risiko === "Tinggi"
                ? "#ef4444"
                : palette.stroke || "#f59e0b",
          });
        }
      }
    }
    const pulseCenters = Array.from(radarGroupMap.values());

    const FILL_MS = 2200;
    const HOLD_MS = 400;
    const FADE_MS = 400;
    const CYCLE_MS = FILL_MS + HOLD_MS + FADE_MS;
    const PULSE_CYCLE_MS = 2400;
    const FRAME_INTERVAL_MS = 38; // ~26fps GPU-friendly

    let startTs: number | null = null;
    let lastFrameTs = 0;
    let lastProgress = -1;
    let lastOpacity = -1;
    let rafId = 0;

    const easeInOutCubic = (x: number) =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

    const animate = (ts: number) => {
      if (typeof document !== "undefined" && document.hidden) {
        rafId = 0;
        return;
      }

      if (startTs === null) startTs = ts;
      if (ts - lastFrameTs >= FRAME_INTERVAL_MS) {
        lastFrameTs = ts;

        // 1. Update Pulsing Radar Waves
        if (hasRadarPulse && pulseSrc && pulseCenters.length > 0) {
          const basePhase = ((ts - startTs) % PULSE_CYCLE_MS) / PULSE_CYCLE_MS;
          const pulseFeatures: Array<{
            type: "Feature";
            geometry: { type: "LineString"; coordinates: [number, number][] };
            properties: {
              _pulseColor: string;
              _pulseOpacity: number;
              _pulseWidth: number;
            };
          }> = [];

          for (const center of pulseCenters) {
            for (const offset of [0, 0.5]) {
              const p = (basePhase + offset) % 1;
              const eased = 1 - Math.pow(1 - p, 2);
              const radius = center.maxRadius * (0.28 + eased * 0.8);
              const opacity = Number(
                Math.max(0, 0.68 * Math.pow(1 - p, 1.35)).toFixed(3)
              );
              const width = Number((3.4 - eased * 1.9).toFixed(2));
              if (opacity > 0.02) {
                pulseFeatures.push({
                  type: "Feature",
                  geometry: {
                    type: "LineString",
                    coordinates: createCircleOutlineGeoJson(
                      center.lat,
                      center.lng,
                      radius,
                      48
                    ),
                  },
                  properties: {
                    _pulseColor: center.color,
                    _pulseOpacity: opacity,
                    _pulseWidth: width,
                  },
                });
              }
            }
          }
          pulseSrc.setData({ type: "FeatureCollection", features: pulseFeatures });
        }

        // 2. Update Evacuation Arrow Vector Fill
        if (hasEvacAnim && animSrc && preparedEvac.length > 0) {
          const cyclePos = (ts - startTs) % CYCLE_MS;
          let progress = 1;
          let targetOpacity = 0.92;

          if (cyclePos < FILL_MS) {
            progress = easeInOutCubic(cyclePos / FILL_MS);
            targetOpacity = 0.92;
          } else if (cyclePos < FILL_MS + HOLD_MS) {
            progress = 1;
            targetOpacity = 0.92;
          } else {
            const fadeT = (cyclePos - FILL_MS - HOLD_MS) / FADE_MS;
            progress = 1;
            targetOpacity = Math.max(0, Number((0.92 * (1 - fadeT)).toFixed(3)));
          }

          const needGeometryUpdate =
            !(lastProgress >= 0.999 && progress >= 0.999) ||
            Math.abs(progress - lastProgress) > 0.004;

          if (needGeometryUpdate) {
            lastProgress = progress;
            const features = preparedEvac.flatMap(({ j, totalScale }) => {
              const rings = buildPartialBlockArrowPolygon(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                progress,
                totalScale
              );
              if (rings.length === 0) return [];
              return [
                {
                  type: "Feature" as const,
                  geometry: {
                    type: "Polygon" as const,
                    coordinates: rings,
                  },
                  properties: {
                    id: j.id,
                  },
                },
              ];
            });
            animSrc.setData({ type: "FeatureCollection", features });
          }

          if (Math.abs(targetOpacity - lastOpacity) > 0.006) {
            lastOpacity = targetOpacity;
            try {
              if (map.getLayer("evac-arrow-fill-anim")) {
                map.setPaintProperty(
                  "evac-arrow-fill-anim",
                  "fill-opacity",
                  targetOpacity
                );
              }
            } catch {
              // Ignore transient style reload states
            }
          }
        }
      }
      rafId = requestAnimationFrame(animate);
    };

    const handleVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden && rafId === 0) {
        lastFrameTs = 0;
        rafId = requestAnimationFrame(animate);
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }
    rafId = requestAnimationFrame(animate);

    return () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
      try {
        if (map.getLayer("evac-arrow-fill-anim")) {
          map.setPaintProperty("evac-arrow-fill-anim", "fill-opacity", 0.92);
        }
        pulseSrc?.setData({ type: "FeatureCollection", features: [] });
      } catch {
        // Map already removed or style changing
      }
    };
  }, [
    showEvacuationLayer,
    showRadarLayer,
    evacuationCardMode,
    jalurEvakuasiList,
    radarZones,
    globalEvacScale,
    styleRevision,
  ]);

  // Sync Draft Pangkal Panah Evakuasi (Titik klik ke-1)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource("draft-evakuasi-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    if (!isPickingEvacuation || !draftEvacuationStart) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [draftEvacuationStart.lng, draftEvacuationStart.lat],
          },
          properties: {},
        },
      ],
    });
  }, [isPickingEvacuation, draftEvacuationStart, styleRevision]);

  // Sync Screen Positions untuk Garis Penghubung Kartu Evakuasi
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !evacuationCardMode) {
      if (!evacuationCardMode) {
        onArrowScreenPointsChangeRef.current({});
      }
      return;
    }

    const computePoints = () => {
      const next: Record<string, { x: number; y: number }> = {};
      for (const j of jalurEvakuasiList) {
        const anchor = getArrowAnchorLngLat(
          j.start_lat,
          j.start_lng,
          j.end_lat,
          j.end_lng
        );
        const pt = map.project(anchor);
        if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          next[j.id] = { x: pt.x, y: pt.y };
        }
      }
      onArrowScreenPointsChangeRef.current(next);
    };

    computePoints();
    const raf = requestAnimationFrame(computePoints);
    return () => cancelAnimationFrame(raf);
  }, [evacuationCardMode, jalurEvakuasiList, styleRevision]);

  // Sync Layer Jalur Pipa Gas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource("gas-pipeline-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    if (!showGasPipelineLayer) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const features = jalurPipaGasList
      .map((pipa) => {
        const coords = normalizeCoordinatesList(pipa.coordinates);
        if (coords.length < 2) return null;
        return {
          type: "Feature" as const,
          geometry: {
            type: "LineString" as const,
            coordinates: coords,
          },
          properties: {
            id: pipa.id,
            nama_jalur: pipa.nama_jalur,
            operator: pipa.operator ?? "",
            tekanan: pipa.tekanan,
            diameter: pipa.diameter ?? "",
            keterangan: pipa.keterangan ?? "",
          },
        };
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);

    src.setData({ type: "FeatureCollection", features });
  }, [jalurPipaGasList, showGasPipelineLayer, styleRevision]);

  // Sync Draft Gambar Manual Jalur Pipa Gas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource("draft-gas-pipeline-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    if (!isDrawingGasPipeline || draftGasPoints.length === 0) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const features: Array<{
      type: "Feature";
      geometry:
        | { type: "Point"; coordinates: [number, number] }
        | { type: "LineString"; coordinates: [number, number][] };
      properties: Record<string, unknown>;
    }> = draftGasPoints.map((pt, idx) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: pt },
      properties: { index: idx },
    }));

    if (draftGasPoints.length >= 2) {
      features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: draftGasPoints },
        properties: {},
      });
    }

    src.setData({ type: "FeatureCollection", features });
  }, [isDrawingGasPipeline, draftGasPoints, styleRevision]);

  return (
    <div
      className={`relative h-full w-full ${
        isPickingRadar ||
        isPlottingRujukan ||
        isPlottingKegiatanItem ||
        Boolean(isPickingEvacuation) ||
        isDrawingGasPipeline ||
        Boolean(movingPlotingItemId)
          ? "cursor-crosshair"
          : ""
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

export default memo(AdminRiskMap);
