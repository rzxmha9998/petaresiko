import {
  haversineDistanceMeters,
  type NearestHospitalCandidate,
} from "@/lib/geo/nearestHospital";
import type { TitikRujukan } from "@/types/database";

const METERS_PER_DEG_LAT = 110540;

function metersPerDegLng(lat: number): number {
  return 111320 * Math.cos((lat * Math.PI) / 180);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function buildBlockArrowPolygon(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  scaleFactor = 1
): [number, number][][] {
  const midLat = (startLat + endLat) / 2;
  const kx = metersPerDegLng(midLat);
  const dx = (endLng - startLng) * kx;
  const dy = (endLat - startLat) * METERS_PER_DEG_LAT;
  const len = Math.hypot(dx, dy);

  if (!Number.isFinite(len) || len < 5) {
    const d = 0.0001;
    return [
      [
        [startLng - d, startLat - d],
        [startLng + d, startLat - d],
        [startLng + d, startLat + d],
        [startLng - d, startLat + d],
        [startLng - d, startLat - d],
      ],
    ];
  }

  const ux = dx / len;
  const uy = dy / len;
  // Right-hand perpendicular vector
  const nx = uy;
  const ny = -ux;

  const safeScale = clamp(Number.isFinite(scaleFactor) ? scaleFactor : 1, 0.35, 6);
  const shaftHalfW = clamp(len * 0.07, 14, 24) * safeScale;
  const headHalfW = shaftHalfW * 2.05;
  const headLen = Math.min(
    len * 0.55,
    clamp(len * 0.28, 22, 56) * clamp(safeScale, 0.65, 2.2)
  );
  const neckDist = Math.max(8, len - headLen);

  const toLngLat = (mx: number, my: number): [number, number] => [
    startLng + mx / kx,
    startLat + my / METERS_PER_DEG_LAT,
  ];

  const baseLeft = toLngLat(-shaftHalfW * nx, -shaftHalfW * ny);
  const neckLeft = toLngLat(
    ux * neckDist - shaftHalfW * nx,
    uy * neckDist - shaftHalfW * ny
  );
  const wingLeft = toLngLat(
    ux * neckDist - headHalfW * nx,
    uy * neckDist - headHalfW * ny
  );
  const tip = toLngLat(ux * len, uy * len);
  const wingRight = toLngLat(
    ux * neckDist + headHalfW * nx,
    uy * neckDist + headHalfW * ny
  );
  const neckRight = toLngLat(
    ux * neckDist + shaftHalfW * nx,
    uy * neckDist + shaftHalfW * ny
  );
  const baseRight = toLngLat(shaftHalfW * nx, shaftHalfW * ny);

  return [
    [
      baseLeft,
      neckLeft,
      wingLeft,
      tip,
      wingRight,
      neckRight,
      baseRight,
      baseLeft,
    ],
  ];
}

export function buildArrowFlowCenterLine(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  scaleFactor = 1
): [number, number][] {
  const midLat = (startLat + endLat) / 2;
  const kx = metersPerDegLng(midLat);
  const dx = (endLng - startLng) * kx;
  const dy = (endLat - startLat) * METERS_PER_DEG_LAT;
  const len = Math.hypot(dx, dy);

  if (!Number.isFinite(len) || len < 5) {
    return [
      [startLng, startLat],
      [endLng, endLat],
    ];
  }

  const safeScale = clamp(Number.isFinite(scaleFactor) ? scaleFactor : 1, 0.35, 6);
  const headLen = Math.min(
    len * 0.55,
    clamp(len * 0.28, 22, 56) * clamp(safeScale, 0.65, 2.2)
  );
  const neckRatio = Math.max(0.45, (len - headLen * 0.92) / len);

  return [
    [
      startLng + (endLng - startLng) * 0.03,
      startLat + (endLat - startLat) * 0.03,
    ],
    [
      startLng + (endLng - startLng) * neckRatio,
      startLat + (endLat - startLat) * neckRatio,
    ],
  ];
}

export function buildArrowShaftCenterLine(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): [number, number][] {
  // End slightly before tip so centered street text stays inside the shaft body
  const midLat = (startLat + endLat) / 2;
  const kx = metersPerDegLng(midLat);
  const dx = (endLng - startLng) * kx;
  const dy = (endLat - startLat) * METERS_PER_DEG_LAT;
  const len = Math.hypot(dx, dy);

  if (!Number.isFinite(len) || len < 5) {
    return [
      [startLng, startLat],
      [endLng, endLat],
    ];
  }

  const headLen = clamp(len * 0.28, 22, 56);
  const ratio = Math.max(0.55, (len - headLen * 0.85) / len);

  return [
    [startLng, startLat],
    [
      startLng + (endLng - startLng) * ratio,
      startLat + (endLat - startLat) * ratio,
    ],
  ];
}

export function getArrowShaftMidpointLngLat(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  scaleFactor = 1
): [number, number] {
  const midLat = (startLat + endLat) / 2;
  const kx = metersPerDegLng(midLat);
  const dx = (endLng - startLng) * kx;
  const dy = (endLat - startLat) * METERS_PER_DEG_LAT;
  const len = Math.hypot(dx, dy);

  if (!Number.isFinite(len) || len < 5) {
    return [(startLng + endLng) / 2, (startLat + endLat) / 2];
  }

  const safeScale = clamp(Number.isFinite(scaleFactor) ? scaleFactor : 1, 0.35, 6);
  const headLen = Math.min(
    len * 0.55,
    clamp(len * 0.28, 22, 56) * clamp(safeScale, 0.65, 2.2)
  );
  const neckDist = Math.max(8, len - headLen);
  const shaftCenterFraction = Math.max(0.25, (neckDist * 0.5) / len);
  return [
    startLng + (endLng - startLng) * shaftCenterFraction,
    startLat + (endLat - startLat) * shaftCenterFraction,
  ];
}

export function getArrowAnchorLngLat(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): [number, number] {
  return [
    startLng + (endLng - startLng) * 0.45,
    startLat + (endLat - startLat) * 0.45,
  ];
}

export function computeArrowBearingDeg(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): number {
  const midLat = (startLat + endLat) / 2;
  const dx = (endLng - startLng) * metersPerDegLng(midLat);
  const dy = (endLat - startLat) * METERS_PER_DEG_LAT;
  // Screen angle clockwise from north (0 = north/up, 90 = east/right)
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

export function computeArrowTextRotateDeg(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): number {
  const azimuth = computeArrowBearingDeg(startLat, startLng, endLat, endLng);
  // MapLibre text-rotate is clockwise from horizontal East (90° azimuth -> 0° text-rotate)
  let rot = ((azimuth - 90 + 540) % 360) - 180;
  if (rot > 90) rot -= 180;
  if (rot < -90) rot += 180;
  return rot;
}

export function formatEvacuationDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "-";
  const km = meters / 1000;
  const rounded = Math.round(km * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.01) {
    return `${Math.round(rounded)} km`;
  }
  return `${rounded.toFixed(1).replace(".", ",")} km`;
}

export interface EvacuationHospitalEntry extends NearestHospitalCandidate {
  isRoadDistance: boolean;
}

export function getTopHospitalsHaversine(
  fromLat: number,
  fromLng: number,
  rujukanList: TitikRujukan[],
  limit = 7
): EvacuationHospitalEntry[] {
  const candidates: EvacuationHospitalEntry[] = [];
  for (const item of rujukanList) {
    if (!item.is_valid_coord) continue;
    if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
    if (item.lat === 0 && item.lng === 0) continue;
    if (item.kategori !== "rs_pemerintah" && item.kategori !== "rs_swasta") {
      continue;
    }
    candidates.push({
      hospital: item,
      distanceMeters: haversineDistanceMeters(
        fromLat,
        fromLng,
        item.lat,
        item.lng
      ),
      isRoadDistance: false,
    });
  }
  candidates.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return candidates.slice(0, limit);
}

export async function fetchRoadDistancesBatch(
  fromLat: number,
  fromLng: number,
  rujukanList: TitikRujukan[],
  limit = 7
): Promise<EvacuationHospitalEntry[]> {
  const haversineTop = getTopHospitalsHaversine(
    fromLat,
    fromLng,
    rujukanList,
    10
  );
  if (haversineTop.length === 0) return [];

  try {
    const destCoords = haversineTop
      .map((c) => `${c.hospital.lng},${c.hospital.lat}`)
      .join(";");
    const url = `https://router.project-osrm.org/table/v1/driving/${fromLng},${fromLat};${destCoords}?sources=0&annotations=distance`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) return haversineTop.slice(0, limit);
    const data = (await res.json()) as {
      code?: string;
      distances?: (number | null)[][];
    };
    if (
      data.code !== "Ok" ||
      !Array.isArray(data.distances) ||
      !Array.isArray(data.distances[0])
    ) {
      return haversineTop.slice(0, limit);
    }

    const row = data.distances[0];
    // index 0 is source itself, 1..N are hospitals
    const enriched: EvacuationHospitalEntry[] = haversineTop.map((c, idx) => {
      const roadMeters = row[idx + 1];
      if (typeof roadMeters === "number" && Number.isFinite(roadMeters) && roadMeters > 0) {
        return {
          hospital: c.hospital,
          distanceMeters: roadMeters,
          isRoadDistance: true,
        };
      }
      return c;
    });

    enriched.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return enriched.slice(0, limit);
  } catch {
    return haversineTop.slice(0, limit);
  }
}

export function normalizeManualRsList(
  raw: unknown
): Array<{ nama: string; jarak: string }> {
  if (!Array.isArray(raw)) return [];
  const items: Array<{ nama: string; jarak: string }> = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { nama?: unknown; jarak?: unknown };
    const nama = typeof obj.nama === "string" ? obj.nama.trim() : "";
    const jarak = typeof obj.jarak === "string" ? obj.jarak.trim() : "";
    if (!nama) continue;
    items.push({ nama, jarak });
  }
  return items;
}
