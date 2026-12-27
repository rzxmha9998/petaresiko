"use client";

import "leaflet/dist/leaflet.css";
import { Fragment, useEffect, useState } from "react";
import {
  GeoJSON,
  MapContainer,
  Marker,
  Polygon,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import type { Feature, Polygon as GeoJsonPolygon } from "geojson";
import {
  JAKARTA_CENTER,
  JAKARTA_DEFAULT_ZOOM,
  jakartaRiskZones,
} from "@/data/jakartaRiskZones";
import type {
  JakartaRiskProperties,
  OfficerTrackingState,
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

function MapFlyHelper({
  latitude,
  longitude,
  focusTrigger,
  jakartaTrigger,
  peerFocusTarget,
}: {
  latitude: number | null;
  longitude: number | null;
  focusTrigger: number;
  jakartaTrigger: number;
  peerFocusTarget: PeerFocusTarget | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (focusTrigger > 0 && latitude !== null && longitude !== null) {
      map.flyTo([latitude, longitude], 16, { duration: 0.7 });
    }
  }, [focusTrigger, latitude, longitude, map]);

  useEffect(() => {
    if (jakartaTrigger > 0) {
      map.flyTo(JAKARTA_CENTER, JAKARTA_DEFAULT_ZOOM, { duration: 0.7 });
    }
  }, [jakartaTrigger, map]);

  useEffect(() => {
    if (peerFocusTarget) {
      map.flyTo([peerFocusTarget.lat, peerFocusTarget.lng], 15, { duration: 0.7 });
    }
  }, [peerFocusTarget, map]);

  return null;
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
  const tile = BASEMAPS[basemap];
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const onlinePeers = peers.filter(
    (p) => p.profile.is_online && p.latestLocation !== null
  );

  return (
    <MapContainer
      center={latitude !== null && longitude !== null ? [latitude, longitude] : JAKARTA_CENTER}
      zoom={latitude !== null && longitude !== null ? 15 : JAKARTA_DEFAULT_ZOOM}
      className="h-full w-full"
      zoomControl={true}
    >
      <TileLayer
        key={tile.id}
        url={tile.url}
        attribution={tile.attribution}
        maxZoom={tile.maxZoom}
        className={tile.className}
      />

      <MapFlyHelper
        latitude={latitude}
        longitude={longitude}
        focusTrigger={focusTrigger}
        jakartaTrigger={jakartaTrigger}
        peerFocusTarget={peerFocusTarget}
      />

      {showRiskLayer && (
        <GeoJSON
          data={jakartaRiskZones}
          style={(feature) => {
            const props = (feature as Feature<GeoJsonPolygon, JakartaRiskProperties>)?.properties;
            return getRiskZoneStyle(props?.tingkat_risiko ?? "Sedang");
          }}
        />
      )}

      {showRadarLayer &&
        radarZones.map((zone) => {
          const palette = getRadarZonePalette(zone.tingkat_risiko);
          return (
            <Fragment key={zone.id}>
              <Polygon
                positions={createHollowCirclePositions(
                  zone.latitude,
                  zone.longitude,
                  zone.radius_meter,
                  zone.inner_radius_meter
                )}
                pathOptions={{
                  color: palette.stroke,
                  weight: 1.6,
                  opacity: 0.85,
                  fillColor: palette.fill,
                  fillOpacity: zone.fill_opacity ?? 0.3,
                }}
              >
                <Popup>
                  <div className="text-xs text-zinc-900">
                    <div className="font-bold">{zone.nama_zona}</div>
                    <div>{zone.wilayah} • {zone.tingkat_risiko}</div>
                    <div className="text-zinc-600">{formatZoneRadiusSummary(zone.radius_meter, zone.inner_radius_meter)}</div>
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

      {showPeersLayer &&
        onlinePeers.map(({ profile, latestLocation }) => {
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
              isGpsLive={gpsLive}
            >
              <div className="text-xs text-zinc-900">
                <div className="font-bold">{profile.nama_lengkap}</div>
                <div>Unit: {profile.unit_tim} • {gpsLive ? "GPS Online" : "Standby / HP Terkunci"}</div>
                <div>Kecepatan: {latestLocation.kecepatan_kmh.toFixed(1)} km/jam</div>
              </div>
            </SmoothAmbulanceMarker>
          );
        })}

      {isOnDuty && latitude !== null && longitude !== null && (
        <SmoothAmbulanceMarker
          lat={latitude}
          lng={longitude}
          label={`${namaLengkap} (Anda)`}
          unitTim={unitTim}
          speedKmh={speedKmh}
          isSelf={true}
          isGpsLive={true}
        >
          <div className="text-xs text-zinc-900">
            <div className="font-bold">{namaLengkap} (Posisi Anda)</div>
            <div>Unit: {unitTim}</div>
            <div>Kecepatan: {speedKmh.toFixed(1)} km/jam</div>
          </div>
        </SmoothAmbulanceMarker>
      )}
    </MapContainer>
  );
}
