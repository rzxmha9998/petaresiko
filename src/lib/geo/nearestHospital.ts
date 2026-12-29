import type { TitikRujukan } from "@/types/database";

export interface NearestHospitalCandidate {
  hospital: TitikRujukan;
  distanceMeters: number;
}

export interface NearestHospitalsResult {
  pemerintah: NearestHospitalCandidate[];
  swasta: NearestHospitalCandidate[];
}

const EARTH_RADIUS_METERS = 6371000;

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "-";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function getNearestHospitals(
  officerLat: number,
  officerLng: number,
  rujukanList: TitikRujukan[],
  limit = 3
): NearestHospitalsResult {
  if (
    !Number.isFinite(officerLat) ||
    !Number.isFinite(officerLng) ||
    rujukanList.length === 0
  ) {
    return { pemerintah: [], swasta: [] };
  }

  const pemerintah: NearestHospitalCandidate[] = [];
  const swasta: NearestHospitalCandidate[] = [];

  for (const item of rujukanList) {
    if (!item.is_valid_coord) continue;
    if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
    if (item.lat === 0 && item.lng === 0) continue;

    if (item.kategori !== "rs_pemerintah" && item.kategori !== "rs_swasta") {
      continue;
    }

    const distanceMeters = haversineDistanceMeters(
      officerLat,
      officerLng,
      item.lat,
      item.lng
    );

    if (item.kategori === "rs_pemerintah") {
      pemerintah.push({ hospital: item, distanceMeters });
    } else {
      swasta.push({ hospital: item, distanceMeters });
    }
  }

  pemerintah.sort((a, b) => a.distanceMeters - b.distanceMeters);
  swasta.sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    pemerintah: pemerintah.slice(0, limit),
    swasta: swasta.slice(0, limit),
  };
}
