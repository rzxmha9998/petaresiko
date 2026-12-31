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
  getArrowShaftMidpointLngLat,
  normalizeManualRsList,
} from "@/lib/geo/evacuationGeometry";
import {
  formatPipelineLength,
  getGasPressureMeta,
  normalizeCoordinatesList,
} from "@/lib/geo/gasPipelineParser";
import { buildGoogleMapsPinUrl } from "@/lib/geo/osrmRoute";
import type {
  JalurEvakuasi,
  JalurPipaGas,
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

function registerPetugasRujukanIcons(map: maplibregl.Map) {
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

  loadSvg(
    "icon-rs-pemerintah",
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r="42" fill="#0284c7" stroke="#ffffff" stroke-width="6"/>
      <rect x="41" y="23" width="14" height="50" rx="3" fill="#ffffff"/>
      <rect x="23" y="41" width="50" height="14" rx="3" fill="#ffffff"/>
    </svg>`
  );

  loadSvg(
    "icon-rs-swasta",
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r="42" fill="#d97706" stroke="#ffffff" stroke-width="6"/>
      <rect x="41" y="23" width="14" height="50" rx="3" fill="#ffffff"/>
      <rect x="23" y="41" width="50" height="14" rx="3" fill="#ffffff"/>
    </svg>`
  );
}

export interface PeerFocusTarget {
  lat: number;
  lng: number;
  seq: number;
}

interface PetugasMiniMapProps {
  latitude: number | null;
  longitude: number | null;
  speedKmh: number;
  namaLengkap: string;
  unitTim: string;
  isOnDuty: boolean;
  showRiskLayer: boolean;
  showRadarLayer: boolean;
  showPeersLayer: boolean;
  showPlotingLayer: boolean;
  showEvacuationLayer: boolean;
  showRujukanLayer: boolean;
  showGasPipelineLayer: boolean;
  radarZones: ZonaRisiko[];
  peers: OfficerTrackingState[];
  plotingItems: PlotingItem[];
  jalurEvakuasiList: JalurEvakuasi[];
  jalurPipaGasList: JalurPipaGas[];
  titikRujukan: TitikRujukan[];
  basemap: BasemapId;
  focusTrigger: number;
  jakartaTrigger: number;
  peerFocusTarget: PeerFocusTarget | null;
  is3D: boolean;
  autoRotate: boolean;
  rotateTrigger: { delta: number; seq: number } | null;
  onAutoRotateChange: (active: boolean) => void;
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

function PetugasMiniMap({
  latitude,
  longitude,
  speedKmh,
  namaLengkap,
  unitTim,
  isOnDuty,
  showRiskLayer,
  showRadarLayer,
  showPeersLayer,
  showPlotingLayer,
  showEvacuationLayer,
  showRujukanLayer,
  showGasPipelineLayer,
  radarZones,
  peers,
  plotingItems,
  jalurEvakuasiList,
  jalurPipaGasList,
  titikRujukan,
  basemap,
  focusTrigger,
  jakartaTrigger,
  peerFocusTarget,
  is3D,
  autoRotate,
  rotateTrigger,
  onAutoRotateChange,
}: PetugasMiniMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);

  const markersRef = useRef<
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
  const onAutoRotateChangeRef = useRef(onAutoRotateChange);
  const jalurEvakuasiListRef = useRef(jalurEvakuasiList);
  const jalurPipaGasListRef = useRef(jalurPipaGasList);
  const titikRujukanRef = useRef(titikRujukan);
  showRiskLayerRef.current = showRiskLayer;
  onAutoRotateChangeRef.current = onAutoRotateChange;
  jalurEvakuasiListRef.current = jalurEvakuasiList;
  jalurPipaGasListRef.current = jalurPipaGasList;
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

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getStyleForBasemap(basemap),
      center:
        latitude !== null && longitude !== null
          ? [longitude, latitude]
          : [106.8037135, -6.217247],
      zoom: latitude !== null && longitude !== null ? 15.5 : 14.2,
      pitch: 58,
      bearing: -15,
      maxPitch: 85,
      dragRotate: true,
      touchZoomRotate: true,
      touchPitch: true,
      attributionControl: false,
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

    const syncPlotingMarkerZoomScales = () => {
      const z = map.getZoom();
      for (const entry of plotingMarkersRef.current.values()) {
        const effectiveScale = computeEffectivePlotingScale(z, entry.item.scale, 1);
        applyPlotingMarkerScale(entry.marker.getElement(), effectiveScale);
      }
    };

    map.on("zoom", syncPlotingMarkerZoomScales);
    map.on("moveend", syncPlotingMarkerZoomScales);
    map.on("dragstart", () => onAutoRotateChangeRef.current(false));
    map.on("touchstart", () => onAutoRotateChangeRef.current(false));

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
      registerPetugasRujukanIcons(map);
      if (currentBasemapRef.current === "dark") applyDark3DTheme(map);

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
      }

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
          const p = e.features?.[0]?.properties as
            | {
                nama_zona?: string;
                wilayah?: string;
                tingkat_risiko?: string;
                radius_meter?: number;
                inner_radius_meter?: number | null;
              }
            | undefined;
          if (!p) return;
          new maplibregl.Popup({ offset: 12 })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:12px;color:#18181b;">
                <div style="font-weight:700;">${escapeHtml(p.nama_zona ?? "Zona")}</div>
                <div>${escapeHtml(p.wilayah ?? "")} • ${escapeHtml(p.tingkat_risiko ?? "")}</div>
                <div style="color:#52525b;">${formatZoneRadiusSummary(Number(p.radius_meter ?? 0), p.inner_radius_meter ? Number(p.inner_radius_meter) : undefined)}</div>
              </div>`
            )
            .addTo(map);
        });

        map.on("mouseenter", "radar-zones-fill", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "radar-zones-fill", () => {
          map.getCanvas().style.cursor = "";
        });
      }

      // Jalur Pipa Gas (Read-Only, Tekanan Tinggi/Menengah/Rendah + Popup Detail)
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
          const id = String(e.features?.[0]?.properties?.id ?? "");
          const pipa = jalurPipaGasListRef.current.find((g) => g.id === id);
          if (!pipa) return;

          const meta = getGasPressureMeta(pipa.tekanan);
          const coords = normalizeCoordinatesList(pipa.coordinates);
          const lengthText = formatPipelineLength(coords);

          new maplibregl.Popup({ offset: 10 })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="min-width:225px;max-width:285px;font-size:12px;color:#18181b;line-height:1.45;">
                <div style="margin-bottom:4px;">
                  <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;color:${meta.badgeText};background:${meta.badgeBg};border:1px solid ${meta.color};">
                    PIPA GAS • ${escapeHtml(meta.label)}
                  </span>
                </div>
                <div style="font-weight:800;font-size:13.5px;color:#09090b;">${escapeHtml(pipa.nama_jalur)}</div>
                <div style="margin-top:6px;padding:6px 8px;border-radius:7px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11.5px;color:#334155;">
                  <div><b>Operator:</b> ${escapeHtml(pipa.operator || "—")}</div>
                  <div><b>Tekanan:</b> ${escapeHtml(meta.label)}</div>
                  <div><b>Diameter:</b> ${escapeHtml(pipa.diameter || "—")}</div>
                  <div><b>Panjang:</b> ${escapeHtml(lengthText)}</div>
                </div>
                ${
                  pipa.keterangan
                    ? `<div style="margin-top:6px;padding:5px 7px;border-radius:6px;background:#fefce8;border:1px solid #fef08a;color:#713f12;font-size:11px;">${escapeHtml(pipa.keterangan)}</div>`
                    : ""
                }
              </div>`
            )
            .addTo(map);
        });

        map.on("mouseenter", "gas-pipeline-hit", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "gas-pipeline-hit", () => {
          map.getCanvas().style.cursor = "";
        });
      }

      // Jalur Evakuasi (Read-Only Vektor Panah Merah + Label + Popup RS Terdekat)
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
          const f = e.features?.[0];
          const id = String(f?.properties?.id ?? "");
          const jalur = jalurEvakuasiListRef.current.find((j) => j.id === id);
          if (!jalur) return;

          const manualHospitals = normalizeManualRsList(jalur.rs_terdekat);
          const hospitalsHtml =
            manualHospitals.length === 0
              ? `<div style="font-size:11px;color:#71717a;font-style:italic;padding:4px 0;">Belum ada RS terdekat yang ditambahkan admin.</div>`
              : manualHospitals
                  .map(
                    (entry, idx) => `
                      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;padding:3px 5px;border-radius:5px;background:#f8fafc;border:1px solid #f1f5f9;margin-top:3px;">
                        <span style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;font-size:11px;color:#0f172a;text-transform:uppercase;">
                          ${idx + 1}. ${escapeHtml(entry.nama)}
                        </span>
                        ${
                          entry.jarak
                            ? `<span style="flex-shrink:0;font-family:monospace;font-size:11px;font-weight:800;color:#be123c;">: ${escapeHtml(entry.jarak)}</span>`
                            : ""
                        }
                      </div>`
                  )
                  .join("");

          new maplibregl.Popup({ offset: 12 })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="min-width:235px;max-width:290px;font-size:12px;color:#18181b;line-height:1.4;">
                <div style="margin-bottom:4px;">
                  <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;color:#fff;background:#E11D48;">
                    JALUR EVAKUASI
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
              </div>`
            )
            .addTo(map);
        });

        map.on("mouseenter", "evac-arrow-base", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "evac-arrow-base", () => {
          map.getCanvas().style.cursor = "";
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

      // Titik Rujukan RS Pemerintah & RS Swasta (Read-Only Toggle)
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
              "rs_pemerintah",
              "icon-rs-pemerintah",
              "rs_swasta",
              "icon-rs-swasta",
              "icon-rs-pemerintah",
            ],
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              10,
              0.22,
              14,
              0.32,
              17,
              0.4,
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
            "text-size": 10.5,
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
          const props = e.features?.[0]?.properties as { id?: string } | undefined;
          if (!props?.id) return;
          const item = titikRujukanRef.current.find((r) => r.id === props.id);
          if (!item) return;

          const isGov = item.kategori === "rs_pemerintah";
          const katLabel = isGov ? "RS Pemerintah" : "RS Swasta";
          const katColor = isGov ? "#0284c7" : "#d97706";
          const gmapsUrl = buildGoogleMapsPinUrl(item.lat, item.lng);

          new maplibregl.Popup({ offset: 14 })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="min-width:215px;max-width:265px;font-size:12px;color:#18181b;line-height:1.4;">
                <div style="margin-bottom:4px;">
                  <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;color:#fff;background:${katColor};">
                    ${katLabel}
                  </span>
                </div>
                <div style="font-weight:800;font-size:13px;color:#09090b;">${escapeHtml(item.nama)}</div>
                ${item.telepon ? `<div style="margin-top:3px;color:#0284c7;font-weight:600;">Telp: ${escapeHtml(item.telepon)}</div>` : ""}
                ${item.alamat ? `<div style="margin-top:3px;color:#52525b;">${escapeHtml(item.alamat)}</div>` : ""}
                <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;padding:5px 10px;border-radius:6px;background:#0ea5e9;color:#ffffff;font-size:11px;font-weight:700;text-decoration:none;">
                  Buka Google Maps
                </a>
              </div>`
            )
            .addTo(map);
        });

        map.on("mouseenter", "titik-rujukan-icon", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "titik-rujukan-icon", () => {
          map.getCanvas().style.cursor = "";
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
    if (map.isStyleLoaded()) onStyleLoad();

    mapRef.current = map;
    const markersMap = markersRef.current;
    const plotingMap = plotingMarkersRef.current;

    return () => {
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || basemap === currentBasemapRef.current) return;

    currentBasemapRef.current = basemap;
    fallbackAttemptedRef.current = false;
    styleReadyRef.current = false;
    map.setStyle(getStyleForBasemap(basemap));
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const vis = showRiskLayer ? "visible" : "none";
    if (map.getLayer("jakarta-risk-fill")) map.setLayoutProperty("jakarta-risk-fill", "visibility", vis);
    if (map.getLayer("jakarta-risk-line")) map.setLayoutProperty("jakarta-risk-line", "visibility", vis);
  }, [showRiskLayer]);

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
          tingkat_risiko: zone.tingkat_risiko,
          radius_meter: zone.radius_meter,
          inner_radius_meter: zone.inner_radius_meter,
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

  // Sync Titik Rujukan RS Pemerintah & RS Swasta (Read-Only)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const src = map.getSource("titik-rujukan-source") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    if (!showRujukanLayer) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const features = titikRujukan
      .filter(
        (item) =>
          item.is_valid_coord &&
          Number.isFinite(item.lat) &&
          Number.isFinite(item.lng) &&
          (item.kategori === "rs_pemerintah" || item.kategori === "rs_swasta")
      )
      .map((item) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [item.lng, item.lat],
        },
        properties: {
          id: item.id,
          nama: item.nama,
          kategori: item.kategori,
        },
      }));

    src.setData({ type: "FeatureCollection", features });
  }, [titikRujukan, showRujukanLayer, styleRevision]);

  // Sinkronisasi layer Jalur Pipa Gas (read-only)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("gas-pipeline-source") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    if (!showGasPipelineLayer || jalurPipaGasList.length === 0) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const features: GeoJSON.Feature<GeoJSON.LineString>[] = jalurPipaGasList
      .filter((item) => Array.isArray(item.coordinates) && item.coordinates.length >= 2)
      .map((item) => ({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: item.coordinates,
        },
        properties: {
          id: item.id,
          nama_jalur: item.nama_jalur,
          operator: item.operator ?? "",
          tekanan: item.tekanan,
          diameter: item.diameter ?? "",
          keterangan: item.keterangan ?? "",
        },
      }));

    src.setData({ type: "FeatureCollection", features });
  }, [jalurPipaGasList, showGasPipelineLayer, styleRevision]);

  // Sync Ploting Kegiatan Markers (Read-Only, Zoom-Locked, Tanpa Drag/Edit/Hapus)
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

    for (const item of plotingItems) {
      const effectiveScale = computeEffectivePlotingScale(
        currentZoom,
        item.scale,
        1
      );
      const sig = `${item.tipe}|${item.nama}|${item.badge_color ?? ""}|${item.rotation}|${item.keterangan ?? ""}`;
      const meta = getPlotingAssetMeta(item.tipe);
      const badgeColor = item.badge_color || meta.defaultColor;
      const popupHtml = `
        <div style="min-width:190px;max-width:250px;font-size:12px;color:#18181b;line-height:1.4;">
          <div style="margin-bottom:4px;">
            <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:800;color:#fff;background:${escapeHtml(badgeColor)};">
              ${escapeHtml(meta.label)}
            </span>
          </div>
          <div style="font-weight:800;font-size:13px;color:#09090b;">${escapeHtml(item.nama)}</div>
          ${
            item.keterangan
              ? `<div style="margin-top:3px;color:#52525b;">${escapeHtml(item.keterangan)}</div>`
              : ""
          }
        </div>
      `;

      const existing = plotingMarkersRef.current.get(item.id);
      if (!existing) {
        const el = createPlotingMarkerElement(item, {
          isMoving: false,
          canDrag: false,
          scale: effectiveScale,
        });
        const popup = new maplibregl.Popup({ offset: 18 }).setHTML(popupHtml);
        const marker = new maplibregl.Marker({
          element: el,
          anchor: "center",
          draggable: false,
        })
          .setLngLat([item.lng, item.lat])
          .setPopup(popup)
          .addTo(map);

        plotingMarkersRef.current.set(item.id, {
          marker,
          lastSig: sig,
          item,
        });
      } else {
        existing.item = item;
        existing.marker.setLngLat([item.lng, item.lat]);
        if (existing.lastSig !== sig) {
          existing.marker.getElement().innerHTML = buildPlotingMarkerHtml(
            item,
            { isMoving: false, canDrag: false, scale: effectiveScale }
          );
          existing.lastSig = sig;
        } else {
          applyPlotingMarkerScale(existing.marker.getElement(), effectiveScale);
        }
        existing.marker.getPopup()?.setHTML(popupHtml);
      }
    }
  }, [plotingItems, showPlotingLayer]);

  // Sync Jalur Evakuasi Base Vector Arrows + Auto-Fit Shaft Labels (Read-Only)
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
          return {
            type: "Feature",
            geometry: {
              type: "Polygon",
              coordinates: buildBlockArrowPolygon(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                itemScale
              ),
            },
            properties: {
              id: j.id,
              nama_jalur: j.nama_jalur,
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
          const upperName = j.nama_jalur.toUpperCase();
          return {
            type: "Feature",
            geometry: {
              type: "Point",
              coordinates: getArrowShaftMidpointLngLat(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                itemScale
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
              _textScale: computeArrowAutoFitTextScale(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                upperName,
                itemScale
              ),
            },
          };
        }),
      });
    }
  }, [jalurEvakuasiList, showEvacuationLayer, styleRevision]);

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
      showRadarLayer && radarZones.length > 0 && Boolean(pulseSrc);

    if (animSrc && (!showEvacuationLayer || jalurEvakuasiList.length === 0)) {
      animSrc.setData({ type: "FeatureCollection", features: [] });
    }
    if (pulseSrc && !hasRadarPulse) {
      pulseSrc.setData({ type: "FeatureCollection", features: [] });
    }

    if (!hasEvacAnim && !hasRadarPulse) {
      return;
    }

    const prepared = hasEvacAnim
      ? jalurEvakuasiList.map((j) => ({
          j,
          itemScale:
            typeof j.scale === "number" && Number.isFinite(j.scale)
              ? Math.max(0.4, Math.min(2.5, j.scale))
              : 1,
        }))
      : [];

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

        if (hasEvacAnim && animSrc && prepared.length > 0) {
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

          const needGeom =
            !(lastProgress >= 0.999 && progress >= 0.999) ||
            Math.abs(progress - lastProgress) > 0.004;

          if (needGeom) {
            lastProgress = progress;
            const features = prepared.flatMap(({ j, itemScale }) => {
              const rings = buildPartialBlockArrowPolygon(
                j.start_lat,
                j.start_lng,
                j.end_lat,
                j.end_lng,
                progress,
                itemScale
              );
              if (rings.length === 0) return [];
              return [
                {
                  type: "Feature" as const,
                  geometry: { type: "Polygon" as const, coordinates: rings },
                  properties: { id: j.id },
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
              // Ignore transient style reload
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
        // Map unmounted
      }
    };
  }, [showEvacuationLayer, showRadarLayer, jalurEvakuasiList, radarZones, styleRevision]);

  // Update self + peer ambulance markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const desired = new Map<
      string,
      {
        lat: number;
        lng: number;
        label: string;
        unitTim: string;
        speedKmh: number;
        isSelf: boolean;
        isGpsLive: boolean;
      }
    >();

    if (showPeersLayer) {
      for (const { profile, latestLocation } of peers) {
        if (
          !isOfficerSessionActive(
            profile.is_online,
            profile.last_seen,
            latestLocation?.updated_at,
            nowMs
          ) ||
          !latestLocation
        ) {
          continue;
        }
        desired.set(profile.id, {
          lat: latestLocation.latitude,
          lng: latestLocation.longitude,
          label: profile.nama_lengkap,
          unitTim: profile.unit_tim,
          speedKmh: latestLocation.kecepatan_kmh,
          isSelf: false,
          isGpsLive: isOfficerGpsLive(latestLocation.updated_at, nowMs),
        });
      }
    }

    if (isOnDuty && latitude !== null && longitude !== null) {
      desired.set("__self__", {
        lat: latitude,
        lng: longitude,
        label: `${namaLengkap} (Anda)`,
        unitTim,
        speedKmh,
        isSelf: true,
        isGpsLive: true,
      });
    }

    for (const [id, entry] of markersRef.current.entries()) {
      if (!desired.has(id)) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId);
        entry.marker.remove();
        markersRef.current.delete(id);
      }
    }

    for (const [id, info] of desired.entries()) {
      const sig = `${info.label}|${info.unitTim}|${Math.round(info.speedKmh)}|${info.isSelf ? 1 : 0}|${info.isGpsLive ? 1 : 0}`;
      const isRanger = isTrcRangerUnit(info.unitTim);
      const unitHtml = isRanger
        ? `<span style="display:inline-flex;align-items:center;padding:1px 6px;border-radius:9999px;background:#e0f2fe;color:#0369a1;font-weight:700;font-size:10.5px;border:1px solid #7dd3fc;">TRC Ranger</span>`
        : `<b>${escapeHtml(info.unitTim)}</b>`;
      const popupHtml = `
        <div style="font-size:12px;color:#18181b;">
          <div style="font-weight:700;">${escapeHtml(info.label)}</div>
          <div style="margin-top:2px;display:flex;align-items:center;flex-wrap:wrap;gap:4px;"><span>Unit:</span> ${unitHtml} <span>•</span> <span>${info.isGpsLive ? "GPS Online" : "Standby / HP Terkunci"}</span></div>
          <div>Kecepatan: ${info.speedKmh.toFixed(1)} km/jam</div>
        </div>
      `;

      const existing = markersRef.current.get(id);
      if (!existing) {
        const el = createAmbulanceMarkerElement(info);
        const popup = new maplibregl.Popup({ offset: 26 }).setHTML(popupHtml);
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([info.lng, info.lat])
          .setPopup(popup)
          .addTo(map);
        markersRef.current.set(id, {
          marker,
          pos: [info.lng, info.lat],
          animId: null,
          lastSig: sig,
        });
      } else {
        if (existing.lastSig !== sig) {
          existing.marker.getElement().innerHTML = buildAmbulanceMarkerHtml(info);
          existing.lastSig = sig;
        }
        existing.marker.getPopup()?.setHTML(popupHtml);

        const [startLng, startLat] = existing.pos;
        const dLng = info.lng - startLng;
        const dLat = info.lat - startLat;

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
  }, [
    latitude,
    longitude,
    speedKmh,
    namaLengkap,
    unitTim,
    isOnDuty,
    showPeersLayer,
    peers,
    nowMs,
  ]);

  useEffect(() => {
    if (focusTrigger > 0 && latitude !== null && longitude !== null) {
      mapRef.current?.flyTo({
        center: [longitude, latitude],
        zoom: 16,
        pitch: is3D ? 58 : 0,
        duration: 750,
      });
    }
  }, [focusTrigger, latitude, longitude, is3D]);

  useEffect(() => {
    if (jakartaTrigger > 0) {
      mapRef.current?.flyTo({
        center: [106.8037135, -6.217247],
        zoom: 14.2,
        pitch: is3DRef.current ? 58 : 0,
        duration: 750,
      });
    }
  }, [jakartaTrigger]);

  useEffect(() => {
    if (peerFocusTarget) {
      mapRef.current?.flyTo({
        center: [peerFocusTarget.lng, peerFocusTarget.lat],
        zoom: 15.5,
        pitch: is3DRef.current ? 58 : 0,
        duration: 750,
      });
    }
  }, [peerFocusTarget]);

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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !rotateTrigger) return;
    map.stop();
    map.easeTo({ bearing: map.getBearing() + rotateTrigger.delta, duration: 350 });
  }, [rotateTrigger]);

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

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

export default memo(PetugasMiniMap);
