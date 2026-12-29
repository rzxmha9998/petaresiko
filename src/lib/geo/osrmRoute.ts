import type { TitikRujukan } from "@/types/database";
import type { NearestHospitalCandidate } from "@/lib/geo/nearestHospital";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface RoadRouteResult {
  coordinates: [number, number][]; // [lng, lat] pairs for GeoJSON LineString
  distanceMeters: number;
  durationSeconds: number;
  fallback: boolean;
}

export interface BestRoadRouteResult {
  hospital: TitikRujukan;
  route: RoadRouteResult;
}

const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving";
const OSRM_TIMEOUT_MS = 7000;

export async function fetchRoadRoute(
  from: GeoPoint,
  to: GeoPoint
): Promise<RoadRouteResult | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

  try {
    const url = `${OSRM_BASE_URL}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: {
          type?: string;
          coordinates?: [number, number][];
        };
      }>;
    };

    const route = data.routes?.[0];
    if (
      data.code !== "Ok" ||
      !route ||
      !route.geometry ||
      !Array.isArray(route.geometry.coordinates) ||
      route.geometry.coordinates.length < 2
    ) {
      return null;
    }

    return {
      coordinates: route.geometry.coordinates,
      distanceMeters: Number(route.distance ?? 0),
      durationSeconds: Number(route.duration ?? 0),
      fallback: false,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function findBestRoadRoute(
  from: GeoPoint,
  candidates: NearestHospitalCandidate[]
): Promise<BestRoadRouteResult | null> {
  if (candidates.length === 0) return null;

  const topCandidates = candidates.slice(0, 3);
  const settled = await Promise.all(
    topCandidates.map(async (candidate) => {
      const route = await fetchRoadRoute(from, {
        lat: candidate.hospital.lat,
        lng: candidate.hospital.lng,
      });
      return { candidate, route };
    })
  );

  const validRoutes = settled.filter(
    (item): item is { candidate: NearestHospitalCandidate; route: RoadRouteResult } =>
      item.route !== null
  );

  if (validRoutes.length > 0) {
    validRoutes.sort((a, b) => a.route.distanceMeters - b.route.distanceMeters);
    return {
      hospital: validRoutes[0].candidate.hospital,
      route: validRoutes[0].route,
    };
  }

  // Safe fallback if OSRM endpoint times out or fails
  const closest = topCandidates[0];
  return {
    hospital: closest.hospital,
    route: {
      coordinates: [
        [from.lng, from.lat],
        [closest.hospital.lng, closest.hospital.lat],
      ],
      distanceMeters: closest.distanceMeters,
      durationSeconds: Math.max(60, Math.round((closest.distanceMeters / 1000 / 30) * 3600)),
      fallback: true,
    },
  };
}

export function buildGoogleMapsDirectionsUrl(
  from: GeoPoint,
  to: GeoPoint
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=driving`;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
