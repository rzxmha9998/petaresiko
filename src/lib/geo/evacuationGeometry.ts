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

interface ArrowMetrics {
  midLat: number;
  kx: number;
  len: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  safeScale: number;
  shaftHalfW: number;
  headHalfW: number;
  headLen: number;
  neckDist: number;
  toLngLat: (mx: number, my: number) => [number, number];
}

function computeArrowMetrics(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  scaleFactor = 1
): ArrowMetrics | null {
  const midLat = (startLat + endLat) / 2;
  const kx = metersPerDegLng(midLat);
  const dx = (endLng - startLng) * kx;
  const dy = (endLat - startLat) * METERS_PER_DEG_LAT;
  const len = Math.hypot(dx, dy);

  if (!Number.isFinite(len) || len < 5) {
    return null;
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

  return {
    midLat,
    kx,
    len,
    ux,
    uy,
    nx,
    ny,
    safeScale,
    shaftHalfW,
    headHalfW,
    headLen,
    neckDist,
    toLngLat,
  };
}

export function buildBlockArrowPolygon(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  scaleFactor = 1
): [number, number][][] {
  const m = computeArrowMetrics(startLat, startLng, endLat, endLng, scaleFactor);
  if (!m) {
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

  const { len, ux, uy, nx, ny, shaftHalfW, headHalfW, neckDist, toLngLat } = m;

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

export function buildPartialBlockArrowPolygon(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  progress: number,
  scaleFactor = 1
): [number, number][][] {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  if (p <= 0.01) return [];
  if (p >= 0.999) {
    return buildBlockArrowPolygon(startLat, startLng, endLat, endLng, scaleFactor);
  }

  const m = computeArrowMetrics(startLat, startLng, endLat, endLng, scaleFactor);
  if (!m) return [];

  const { len, ux, uy, nx, ny, shaftHalfW, headHalfW, neckDist, toLngLat } = m;
  const baseLeft = toLngLat(-shaftHalfW * nx, -shaftHalfW * ny);
  const baseRight = toLngLat(shaftHalfW * nx, shaftHalfW * ny);

  const neckPhase = 0.75;

  if (p <= neckPhase) {
    const t = p / neckPhase;
    const curDist = Math.max(0.5, t * neckDist);
    const curLeft = toLngLat(
      ux * curDist - shaftHalfW * nx,
      uy * curDist - shaftHalfW * ny
    );
    const curRight = toLngLat(
      ux * curDist + shaftHalfW * nx,
      uy * curDist + shaftHalfW * ny
    );
    return [[baseLeft, curLeft, curRight, baseRight, baseLeft]];
  }

  const s = (p - neckPhase) / (1 - neckPhase);
  const curDist = neckDist + s * (len - neckDist);
  const curHeadHalfW = Math.max(0.05, headHalfW * (1 - s));

  const neckLeft = toLngLat(
    ux * neckDist - shaftHalfW * nx,
    uy * neckDist - shaftHalfW * ny
  );
  const wingLeft = toLngLat(
    ux * neckDist - headHalfW * nx,
    uy * neckDist - headHalfW * ny
  );
  const cutLeft = toLngLat(
    ux * curDist - curHeadHalfW * nx,
    uy * curDist - curHeadHalfW * ny
  );
  const cutRight = toLngLat(
    ux * curDist + curHeadHalfW * nx,
    uy * curDist + curHeadHalfW * ny
  );
  const wingRight = toLngLat(
    ux * neckDist + headHalfW * nx,
    uy * neckDist + headHalfW * ny
  );
  const neckRight = toLngLat(
    ux * neckDist + shaftHalfW * nx,
    uy * neckDist + shaftHalfW * ny
  );

  return [
    [
      baseLeft,
      neckLeft,
      wingLeft,
      cutLeft,
      cutRight,
      wingRight,
      neckRight,
      baseRight,
      baseLeft,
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
  const m = computeArrowMetrics(startLat, startLng, endLat, endLng, scaleFactor);
  if (!m) {
    return [
      startLng + (endLng - startLng) * 0.4,
      startLat + (endLat - startLat) * 0.4,
    ];
  }
  const { len, neckDist } = m;
  const rawFraction = (neckDist * 0.5) / len;
  const shaftCenterFraction = clamp(rawFraction, 0.25, 0.42);
  return [
    startLng + (endLng - startLng) * shaftCenterFraction,
    startLat + (endLat - startLat) * shaftCenterFraction,
  ];
}

export function computeArrowAutoFitTextScale(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  text: string,
  scaleFactor = 1
): number {
  const m = computeArrowMetrics(startLat, startLng, endLat, endLng, scaleFactor);
  const baseFontZ17 = 13;
  if (!m) return 1;

  const { midLat, shaftHalfW, neckDist, safeScale } = m;
  const cosLat = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  // MapLibre 512px tile size at zoom 17
  const pxPerMeterAtZ17 = (512 * Math.pow(2, 17)) / (40075016.686 * cosLat);

  const availLengthPx = neckDist * 0.76 * pxPerMeterAtZ17;
  const availHeightPx = 2 * shaftHalfW * 0.6 * pxPerMeterAtZ17;

  const charCount = Math.max(4, text.trim().length);
  const baseTextWidthPx = charCount * baseFontZ17 * 0.66;
  const baseTextHeightPx = baseFontZ17 * 1.15;

  const fitByLength = availLengthPx / baseTextWidthPx;
  const fitByHeight = availHeightPx / baseTextHeightPx;
  const maxDesired = clamp(safeScale * 1.05, 0.4, 2.0);

  return Number(
    clamp(Math.min(maxDesired, fitByLength, fitByHeight), 0.32, 2.0).toFixed(3)
  );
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
