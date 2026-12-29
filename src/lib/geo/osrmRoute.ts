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
  trafficDelaySeconds?: number;
  provider: "tomtom" | "osrm" | "fallback";
  fallback: boolean;
}

export interface BestRoadRouteResult {
  hospital: TitikRujukan;
  route: RoadRouteResult;
}

const TOMTOM_ROUTE_BASE_URL = "https://api.tomtom.com/routing/1/calculateRoute";
const TOMTOM_TIMEOUT_MS = 8000;
const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving";
const OSRM_TIMEOUT_MS = 7000;

async function fetchTomTomRoute(
  from: GeoPoint,
  to: GeoPoint,
  apiKey: string
): Promise<RoadRouteResult | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOMTOM_TIMEOUT_MS);

  try {
    const url = `${TOMTOM_ROUTE_BASE_URL}/${from.lat},${from.lng}:${to.lat},${to.lng}/json?key=${encodeURIComponent(
      apiKey
    )}&traffic=true&travelMode=car`;
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      routes?: Array<{
        summary?: {
          lengthInMeters?: number;
          travelTimeInSeconds?: number;
          trafficDelayInSeconds?: number;
        };
        legs?: Array<{
          points?: Array<{
            latitude?: number;
            longitude?: number;
          }>;
        }>;
      }>;
    };

    const route = data.routes?.[0];
    if (!route || !Array.isArray(route.legs)) {
      return null;
    }

    const coordinates: [number, number][] = [];
    for (const leg of route.legs) {
      if (!Array.isArray(leg.points)) continue;
      for (const pt of leg.points) {
        if (
          typeof pt.longitude === "number" &&
          typeof pt.latitude === "number" &&
          Number.isFinite(pt.longitude) &&
          Number.isFinite(pt.latitude)
        ) {
          coordinates.push([pt.longitude, pt.latitude]);
        }
      }
    }

    if (coordinates.length < 2) {
      return null;
    }

    return {
      coordinates,
      distanceMeters: Number(route.summary?.lengthInMeters ?? 0),
      durationSeconds: Number(route.summary?.travelTimeInSeconds ?? 0),
      trafficDelaySeconds: Number(route.summary?.trafficDelayInSeconds ?? 0),
      provider: "tomtom",
      fallback: false,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchOsrmRoute(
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
      provider: "osrm",
      fallback: false,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchRoadRoute(
  from: GeoPoint,
  to: GeoPoint
): Promise<RoadRouteResult | null> {
  const tomtomKey = process.env.NEXT_PUBLIC_TOMTOM_API_KEY?.trim();
  if (tomtomKey) {
    const tomtomRoute = await fetchTomTomRoute(from, to, tomtomKey);
    if (tomtomRoute) {
      return tomtomRoute;
    }
  }
  return fetchOsrmRoute(from, to);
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
    // Prioritaskan waktu tempuh tercepat saat memakai TomTom (memperhitungkan macet real-time)
    validRoutes.sort((a, b) => {
      if (a.route.provider === "tomtom" || b.route.provider === "tomtom") {
        return (
          a.route.durationSeconds - b.route.durationSeconds ||
          a.route.distanceMeters - b.route.distanceMeters
        );
      }
      return a.route.distanceMeters - b.route.distanceMeters;
    });
    return {
      hospital: validRoutes[0].candidate.hospital,
      route: validRoutes[0].route,
    };
  }

  // Safe fallback if TomTom & OSRM endpoints time out or fail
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
      provider: "fallback",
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
