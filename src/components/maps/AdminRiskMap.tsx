"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { jakartaRiskZones } from "@/data/jakartaRiskZones";
import { getSiagaBadgeStyles } from "@/lib/tmaUtils";
import type {
  JakartaRiskProperties,
  LokasiPetugas,
  OfficerTrackingState,
  TmaBanjir,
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
  createTmaPumpMarkerElement,
  escapeHtml,
  getRadarZonePalette,
  getRiskZoneColor,
  interpolateAngle,
  isOfficerGpsLive,
  isOfficerSessionActive,
} from "./officerIcon";
import {
  createHollowCircleGeoJsonPositions,
  formatZoneRadiusSummary,
} from "./zoneGeometry";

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
  seq: number;
}

interface AdminRiskMapProps {
  officers: OfficerTrackingState[];
  radarZones: ZonaRisiko[];
  tmaList: TmaBanjir[];
  showRiskLayer: boolean;
  showRadarLayer: boolean;
  showTmaLayer: boolean;
  basemap: BasemapId;
  selectedOfficerId: string | null;
  routeOfficerId: string | null;
  routePoints: LokasiPetugas[];
  isPickingRadar: boolean;
  draftRadar: DraftRadarState;
  flyTarget: MapFlyTarget | null;
  is3D: boolean;
  autoRotate: boolean;
  rotateTrigger: { delta: number; seq: number } | null;
  onAutoRotateChange: (active: boolean) => void;
  onSelectOfficer: (officerId: string) => void;
  onPickRadarCoord: (lat: number, lng: number) => void;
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

export default function AdminRiskMap({
  officers,
  radarZones,
  tmaList,
  showRiskLayer,
  showRadarLayer,
  showTmaLayer,
  basemap,
  selectedOfficerId,
  routeOfficerId,
  routePoints,
  isPickingRadar,
  draftRadar,
  flyTarget,
  is3D,
  autoRotate,
  rotateTrigger,
  onAutoRotateChange,
  onSelectOfficer,
  onPickRadarCoord,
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
        bearing: number;
        animId: number | null;
        lastSig: string;
      }
    >
  >(new Map());
  const tmaMarkersRef = useRef<maplibregl.Marker[]>([]);
  const currentBasemapRef = useRef<BasemapId>(basemap);
  const showRiskLayerRef = useRef(showRiskLayer);
  const fallbackAttemptedRef = useRef(false);
  showRiskLayerRef.current = showRiskLayer;

  const isPickingRadarRef = useRef(isPickingRadar);
  const onPickRadarCoordRef = useRef(onPickRadarCoord);
  const onSelectOfficerRef = useRef(onSelectOfficer);
  const onAutoRotateChangeRef = useRef(onAutoRotateChange);
  isPickingRadarRef.current = isPickingRadar;
  onPickRadarCoordRef.current = onPickRadarCoord;
  onSelectOfficerRef.current = onSelectOfficer;
  onAutoRotateChangeRef.current = onAutoRotateChange;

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

    map.on("click", (e) => {
      if (isPickingRadarRef.current) {
        onPickRadarCoordRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    map.on("dragstart", () => onAutoRotateChangeRef.current(false));
    map.on("touchstart", () => onAutoRotateChangeRef.current(false));

    map.on("error", () => {
      if (!styleReadyRef.current && !fallbackAttemptedRef.current && currentBasemapRef.current !== "satellite") {
        fallbackAttemptedRef.current = true;
        map.setStyle(getFallbackStyleForBasemap(currentBasemapRef.current));
      }
    });

    const onStyleLoad = () => {
      styleReadyRef.current = true;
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

    return () => {
      for (const entry of markersMap.values()) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId);
        entry.marker.remove();
      }
      markersMap.clear();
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

  // Update Pompa Air / TMA Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const m of tmaMarkersRef.current) m.remove();
    tmaMarkersRef.current = [];

    if (!showTmaLayer) return;

    for (const item of tmaList) {
      if (!Number.isFinite(item.latitude) || !Number.isFinite(item.longitude)) continue;
      const styles = getSiagaBadgeStyles(item.status_siaga);
      const isPump =
        item.id.toLowerCase().includes("pompa") ||
        item.pintu_air.toLowerCase().includes("pompa");
      const el = createTmaPumpMarkerElement(
        item.pintu_air,
        styles.hex,
        item.tinggi_cm,
        isPump
      );

      const popupHtml = `
        <div style="min-width:210px;font-size:12px;color:#18181b;">
          <div style="font-weight:700;color:#09090b;">${escapeHtml(item.pintu_air)}</div>
          <div style="margin-top:2px;color:#52525b;">${escapeHtml(item.wilayah)} • ${escapeHtml(item.sungai)}</div>
          <div style="margin-top:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>TMA: <b>${item.tinggi_cm} cm</b></span>
            <span style="font-weight:700;color:${styles.hex};">${escapeHtml(item.status_siaga)}</span>
          </div>
          <div style="margin-top:3px;color:#3f3f46;">Tren: <b>${escapeHtml(item.tren)}</b> • Siaga 1: ${item.batas_siaga1} cm</div>
          <div style="margin-top:2px;color:#71717a;font-size:11px;">Update: ${formatWibTime(item.updated_at)} WIB</div>
        </div>
      `;

      const popup = new maplibregl.Popup({ offset: 20 }).setHTML(popupHtml);
      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([item.longitude, item.latitude])
        .setPopup(popup)
        .addTo(map);
      tmaMarkersRef.current.push(marker);
    }
  }, [tmaList, showTmaLayer]);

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

  // Update Officer Ambulance Markers with smooth 1900ms Touring Go interpolation & bearing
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
      const targetBearing = Number.isFinite(latestLocation.bearing)
        ? ((Number(latestLocation.bearing) % 360) + 360) % 360
        : 0;
      const sig = `${profile.nama_lengkap}|${Math.round(latestLocation.kecepatan_kmh)}|${isSelected ? 1 : 0}|${gpsLive ? 1 : 0}`;

      const popupHtml = `
        <div style="min-width:205px;font-size:12px;color:#18181b;">
          <div style="font-weight:700;color:#09090b;">${profile.nama_lengkap}</div>
          <div style="margin-top:2px;color:#52525b;">
            Unit: <b>${profile.unit_tim}</b> •
            <span style="font-weight:600;color:${gpsLive ? "#047857" : "#71717a"};">
              ${gpsLive ? "GPS Online" : "Standby / HP Terkunci"}
            </span>
          </div>
          <div style="margin-top:4px;color:#3f3f46;">
            <div>Kecepatan: <b>${latestLocation.kecepatan_kmh.toFixed(1)} km/jam</b></div>
            <div>Arah: <b>${Math.round(targetBearing)}°</b></div>
            <div>Koordinat: ${latestLocation.latitude.toFixed(5)}, ${latestLocation.longitude.toFixed(5)}</div>
            <div>Update: ${formatWibTime(latestLocation.updated_at)} WIB</div>
          </div>
        </div>
      `;

      const existing = officerMarkersRef.current.get(profile.id);
      const targetLng = latestLocation.longitude;
      const targetLat = latestLocation.latitude;

      if (!existing) {
        const el = createAmbulanceMarkerElement({
          label: profile.nama_lengkap,
          unitTim: profile.unit_tim,
          speedKmh: latestLocation.kecepatan_kmh,
          bearing: targetBearing,
          isSelected,
          isGpsLive: gpsLive,
        });
        el.addEventListener("click", () => onSelectOfficerRef.current(profile.id));

        const popup = new maplibregl.Popup({ offset: 26 }).setHTML(popupHtml);
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([targetLng, targetLat])
          .setPopup(popup)
          .addTo(map);

        officerMarkersRef.current.set(profile.id, {
          marker,
          pos: [targetLng, targetLat],
          bearing: targetBearing,
          animId: null,
          lastSig: sig,
        });
      } else {
        if (existing.lastSig !== sig) {
          existing.marker.getElement().innerHTML = buildAmbulanceMarkerHtml({
            label: profile.nama_lengkap,
            unitTim: profile.unit_tim,
            speedKmh: latestLocation.kecepatan_kmh,
            bearing: existing.bearing,
            isSelected,
            isGpsLive: gpsLive,
          });
          existing.lastSig = sig;
        }
        existing.marker.getPopup()?.setHTML(popupHtml);

        const [startLng, startLat] = existing.pos;
        const startBearing = existing.bearing;
        const dLng = targetLng - startLng;
        const dLat = targetLat - startLat;
        const dAngle = Math.abs(((targetBearing - startBearing + 540) % 360) - 180);

        if (Math.abs(dLng) > 1e-7 || Math.abs(dLat) > 1e-7 || dAngle > 0.5) {
          if (existing.animId !== null) cancelAnimationFrame(existing.animId);
          const startTime = performance.now();
          const duration = 1900;
          const step = (now: number) => {
            const t = Math.min(1, (now - startTime) / duration);
            const nextLng = startLng + dLng * t;
            const nextLat = startLat + dLat * t;
            const nextBearing = interpolateAngle(startBearing, targetBearing, t);
            existing.pos = [nextLng, nextLat];
            existing.bearing = nextBearing;
            existing.marker.setLngLat([nextLng, nextLat]);
            const rotator = existing.marker
              .getElement()
              .querySelector<HTMLElement>('[data-ambulance-rotator="true"]');
            if (rotator) {
              rotator.style.transform = `rotate(${nextBearing.toFixed(1)}deg)`;
            }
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
  }, [officers, selectedOfficerId, nowMs]);

  // Fly-to target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo({
      center: [flyTarget.lng, flyTarget.lat],
      zoom: flyTarget.zoom ?? 15.5,
      pitch: is3DRef.current ? 58 : 0,
      duration: 850,
    });
  }, [flyTarget]);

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

  return (
    <div className={`relative h-full w-full ${isPickingRadar ? "cursor-crosshair" : ""}`}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
