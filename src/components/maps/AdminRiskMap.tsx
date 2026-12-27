"use client";

import "leaflet/dist/leaflet.css";
import { Fragment, useEffect, useState } from "react";
import {
  GeoJSON,
  MapContainer,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  Marker,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { Feature, Polygon as GeoJsonPolygon } from "geojson";
import {
  JAKARTA_CENTER,
  JAKARTA_DEFAULT_ZOOM,
  jakartaRiskZones,
} from "@/data/jakartaRiskZones";
import type {
  JakartaRiskProperties,
  LokasiPetugas,
  OfficerTrackingState,
  RiskLevel,
  ZonaRisiko,
} from "@/types/database";
import { BASEMAPS, type BasemapId } from "./basemaps";
import {
  createRadarBeaconIcon,
  getRadarZonePalette,
  getRiskZoneStyle,
  isOfficerGpsLive,
} from "./officerIcon";
import SmoothAmbulanceMarker from "./SmoothAmbulanceMarker";
import {
  createHollowCirclePositions,
  formatZoneRadiusSummary,
} from "./zoneGeometry";

export interface DraftRadarState {
  latitude: number | null;
  longitude: number | null;
  tingkatRisiko: RiskLevel;
  radiusMeter: number;
  innerRadiusMeter: number;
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
  showRiskLayer: boolean;
  showRadarLayer: boolean;
  basemap: BasemapId;
  selectedOfficerId: string | null;
  routeOfficerId: string | null;
  routePoints: LokasiPetugas[];
  isPickingRadar: boolean;
  draftRadar: DraftRadarState;
  flyTarget: MapFlyTarget | null;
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

function MapController({
  flyTarget,
  isPickingRadar,
  onPickRadarCoord,
}: {
  flyTarget: MapFlyTarget | null;
  isPickingRadar: boolean;
  onPickRadarCoord: (lat: number, lng: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (!flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom ?? 15, { duration: 0.75 });
  }, [flyTarget, map]);

  useMapEvents({
    click(e) {
      if (isPickingRadar) {
        onPickRadarCoord(e.latlng.lat, e.latlng.lng);
      }
    },
  });

  return null;
}

export default function AdminRiskMap({
  officers,
  radarZones,
  showRiskLayer,
  showRadarLayer,
  basemap,
  selectedOfficerId,
  routeOfficerId,
  routePoints,
  isPickingRadar,
  draftRadar,
  flyTarget,
  onSelectOfficer,
  onPickRadarCoord,
}: AdminRiskMapProps) {
  const tile = BASEMAPS[basemap];
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const activeOfficers = officers.filter(
    (o) => o.profile.is_online && o.latestLocation !== null
  );
  const routeLatLngs: [number, number][] = routePoints.map((pt) => [
    pt.latitude,
    pt.longitude,
  ]);

  return (
    <MapContainer
      center={JAKARTA_CENTER}
      zoom={JAKARTA_DEFAULT_ZOOM}
      className={`h-full w-full ${isPickingRadar ? "cursor-crosshair" : ""}`}
      zoomControl={true}
    >
      <TileLayer
        key={tile.id}
        url={tile.url}
        attribution={tile.attribution}
        maxZoom={tile.maxZoom}
        className={tile.className}
      />

      <MapController
        flyTarget={flyTarget}
        isPickingRadar={isPickingRadar}
        onPickRadarCoord={onPickRadarCoord}
      />

      {showRiskLayer && (
        <GeoJSON
          data={jakartaRiskZones}
          style={(feature) => {
            const props = (
              feature as Feature<GeoJsonPolygon, JakartaRiskProperties>
            )?.properties;
            return getRiskZoneStyle(props?.tingkat_risiko ?? "Sedang");
          }}
          onEachFeature={(feature, layer) => {
            const props = feature.properties as JakartaRiskProperties;
            layer.bindPopup(
              `<div style="min-width:200px;font-size:12px;color:#18181b;">
                <div style="font-weight:700;margin-bottom:4px;">${props.nama_zona}</div>
                <div><b>Wilayah:</b> ${props.wilayah}</div>
                <div><b>Risiko:</b> ${props.tingkat_risiko} (IRBI ${props.indeks_irbi})</div>
                <div style="margin-top:4px;color:#52525b;">${props.deskripsi}</div>
              </div>`
            );
          }}
        />
      )}

      {showRadarLayer &&
        radarZones.map((zone) => {
          const palette = getRadarZonePalette(zone.tingkat_risiko);
          const positions = createHollowCirclePositions(
            zone.latitude,
            zone.longitude,
            zone.radius_meter,
            zone.inner_radius_meter
          );
          return (
            <Fragment key={zone.id}>
              <Polygon
                positions={positions}
                pathOptions={{
                  color: palette.stroke,
                  weight: 1.8,
                  opacity: 0.9,
                  fillColor: palette.fill,
                  fillOpacity: zone.fill_opacity ?? 0.3,
                }}
              >
                <Popup>
                  <div className="min-w-[190px] text-xs text-zinc-900">
                    <div className="font-bold">{zone.nama_zona}</div>
                    <div className="mt-1 text-zinc-600">
                      {zone.wilayah} • {zone.jenis_risiko} ({zone.tingkat_risiko})
                    </div>
                    <div className="mt-0.5 font-medium text-zinc-700">
                      {formatZoneRadiusSummary(zone.radius_meter, zone.inner_radius_meter)}
                    </div>
                    {zone.deskripsi && <p className="mt-1 text-zinc-600">{zone.deskripsi}</p>}
                  </div>
                </Popup>
              </Polygon>
              <Marker
                position={[zone.latitude, zone.longitude]}
                icon={createRadarBeaconIcon(zone.tingkat_risiko, zone.nama_zona)}
              />
            </Fragment>
          );
        })}

      {isPickingRadar &&
        draftRadar.latitude !== null &&
        draftRadar.longitude !== null && (
          <Polygon
            positions={createHollowCirclePositions(
              draftRadar.latitude,
              draftRadar.longitude,
              draftRadar.radiusMeter,
              draftRadar.innerRadiusMeter
            )}
            pathOptions={{
              color: getRadarZonePalette(draftRadar.tingkatRisiko).stroke,
              weight: 2,
              dashArray: "6 4",
              fillColor: getRadarZonePalette(draftRadar.tingkatRisiko).fill,
              fillOpacity: draftRadar.fillOpacity,
            }}
          />
        )}

      {routeOfficerId && routeLatLngs.length > 1 && (
        <Polyline
          positions={routeLatLngs}
          pathOptions={{ color: "#38bdf8", weight: 4, opacity: 0.85, dashArray: "8 6" }}
        />
      )}

      {activeOfficers.map(({ profile, latestLocation }) => {
        if (!latestLocation) return null;
        const gpsLive = isOfficerGpsLive(latestLocation.updated_at, nowMs);
        return (
          <SmoothAmbulanceMarker
            key={profile.id}
            lat={latestLocation.latitude}
            lng={latestLocation.longitude}
            label={profile.nama_lengkap}
            unitTim={profile.unit_tim}
            speedKmh={latestLocation.kecepatan_kmh}
            isSelected={selectedOfficerId === profile.id}
            isGpsLive={gpsLive}
            onClick={() => onSelectOfficer(profile.id)}
          >
            <div className="min-w-[205px] text-xs text-zinc-900">
              <div className="font-bold text-zinc-950">{profile.nama_lengkap}</div>
              <div className="mt-0.5 text-zinc-600">
                Unit: <span className="font-semibold">{profile.unit_tim}</span> •{" "}
                <span className={gpsLive ? "font-semibold text-emerald-700" : "font-semibold text-zinc-500"}>
                  {gpsLive ? "GPS Online" : "Standby / HP Terkunci"}
                </span>
              </div>
              <div className="mt-1 space-y-0.5 text-zinc-700">
                <div>Kecepatan: <span className="font-semibold">{latestLocation.kecepatan_kmh.toFixed(1)} km/jam</span></div>
                <div>Koordinat: {latestLocation.latitude.toFixed(5)}, {latestLocation.longitude.toFixed(5)}</div>
                <div>Update: {formatWibTime(latestLocation.updated_at)} WIB</div>
              </div>
            </div>
          </SmoothAmbulanceMarker>
        );
      })}
    </MapContainer>
  );
}
