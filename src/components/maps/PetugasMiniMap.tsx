"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { Compass, RotateCcw, RotateCw } from "lucide-react";
import { jakartaRiskZones } from "@/data/jakartaRiskZones";
import type { OfficerTrackingState, ZonaRisiko } from "@/types/database";
import {
  getFallbackStyleForBasemap,
  getStyleForBasemap,
  type BasemapId,
} from "./basemaps";
import {
  buildAmbulanceMarkerHtml,
  createAmbulanceMarkerElement,
  getRadarZonePalette,
  getRiskZoneColor,
  isOfficerGpsLive,
  isOfficerSessionActive,
} from "./officerIcon";
import {
  createHollowCircleGeoJsonPositions,
  formatZoneRadiusSummary,
} from "./zoneGeometry";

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
  radarZones: ZonaRisiko[];
  peers: OfficerTrackingState[];
  basemap: BasemapId;
  focusTrigger: number;
  jakartaTrigger: number;
  peerFocusTarget: PeerFocusTarget | null;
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

export default function PetugasMiniMap({
  latitude,
  longitude,
  speedKmh,
  namaLengkap,
  unitTim,
  isOnDuty,
  showRiskLayer,
  showRadarLayer,
  showPeersLayer,
  radarZones,
  peers,
  basemap,
  focusTrigger,
  jakartaTrigger,
  peerFocusTarget,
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
        lastHtml: string;
      }
    >
  >(new Map());

  const currentBasemapRef = useRef<BasemapId>(basemap);
  const showRiskLayerRef = useRef(showRiskLayer);
  const fallbackAttemptedRef = useRef(false);
  showRiskLayerRef.current = showRiskLayer;

  const [styleRevision, setStyleRevision] = useState(0);
  const [is3D, setIs3D] = useState(true);
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;
  const [autoRotate, setAutoRotate] = useState(false);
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

    map.on("dragstart", () => setAutoRotate(false));
    map.on("touchstart", () => setAutoRotate(false));

    map.on("error", () => {
      if (!styleReadyRef.current && !fallbackAttemptedRef.current && currentBasemapRef.current !== "satellite") {
        fallbackAttemptedRef.current = true;
        map.setStyle(getFallbackStyleForBasemap(currentBasemapRef.current));
      }
    });

    const onStyleLoad = () => {
      styleReadyRef.current = true;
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
                <div style="font-weight:700;">${p.nama_zona ?? "Zona"}</div>
                <div>${p.wilayah ?? ""} • ${p.tingkat_risiko ?? ""}</div>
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

      setStyleRevision((r) => r + 1);
    };

    map.on("style.load", onStyleLoad);
    if (map.isStyleLoaded()) onStyleLoad();

    mapRef.current = map;
    const markersMap = markersRef.current;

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
      const html = buildAmbulanceMarkerHtml(info);
      const popupHtml = `
        <div style="font-size:12px;color:#18181b;">
          <div style="font-weight:700;">${info.label}</div>
          <div>Unit: ${info.unitTim} • ${info.isGpsLive ? "GPS Online" : "Standby / HP Terkunci"}</div>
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
          lastHtml: html,
        });
      } else {
        if (existing.lastHtml !== html) {
          existing.marker.getElement().innerHTML = html;
          existing.lastHtml = html;
        }
        existing.marker.getPopup()?.setHTML(popupHtml);

        const [startLng, startLat] = existing.pos;
        const dLng = info.lng - startLng;
        const dLat = info.lat - startLat;
        if (Math.abs(dLng) > 1e-7 || Math.abs(dLat) > 1e-7) {
          if (existing.animId !== null) cancelAnimationFrame(existing.animId);
          const startTime = performance.now();
          const duration = 650;
          const step = (now: number) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            const nextLng = startLng + dLng * eased;
            const nextLat = startLat + dLat * eased;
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
    if (!autoRotate) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const map = mapRef.current;
      if (map) {
        map.setBearing((map.getBearing() + dt * 0.025) % 360);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [autoRotate]);

  const toggle3D = () => {
    const next = !is3D;
    setAutoRotate(false);
    setIs3D(next);
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer("building-3d")) {
      map.setLayoutProperty("building-3d", "visibility", next ? "visible" : "none");
    }
    map.stop();
    if (next) {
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
  };

  const rotateBy = (delta: number) => {
    setAutoRotate(false);
    const map = mapRef.current;
    if (!map) return;
    map.stop();
    map.easeTo({ bearing: map.getBearing() + delta, duration: 350 });
  };

  const toggleAutoRotate = () => {
    const map = mapRef.current;
    const next = !autoRotate;
    if (next && map) {
      map.stop();
      if (map.getPitch() < 25) {
        setIs3D(true);
        if (map.getLayer("building-3d")) {
          map.setLayoutProperty("building-3d", "visibility", "visible");
        }
        map.setPitch(55);
      }
    }
    setAutoRotate(next);
  };

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      <div
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="panel-enter absolute bottom-3 left-2.5 z-[600] flex items-center gap-1 rounded-xl border border-zinc-700/70 bg-zinc-950/90 p-1 shadow-2xl backdrop-blur-md"
      >
        <button
          type="button"
          onClick={toggle3D}
          className={`btn-tactile cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold ${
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
          onClick={() => rotateBy(-35)}
          className="btn-tactile cursor-pointer rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800/90 hover:text-white"
          title="Putar Kiri"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => rotateBy(35)}
          className="btn-tactile cursor-pointer rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800/90 hover:text-white"
          title="Putar Kanan"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleAutoRotate}
          className={`btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
            autoRotate
              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
              : "text-zinc-300 hover:bg-zinc-800"
          }`}
          title="Putar otomatis 360°"
        >
          <Compass className={`h-3.5 w-3.5 ${autoRotate ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Putar 360°</span>
        </button>
      </div>
    </div>
  );
}
