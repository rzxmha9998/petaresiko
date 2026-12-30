const EARTH_RADIUS_METERS = 6378137;

function buildCircleRing(
  lat: number,
  lng: number,
  radiusMeters: number,
  steps: number,
  clockwise: boolean,
  lngLatOrder = false
): [number, number][] {
  const latRad = (lat * Math.PI) / 180;
  const cosLat = Math.max(0.01, Math.cos(latRad));
  const degPerMeterLat = 180 / (Math.PI * EARTH_RADIUS_METERS);
  const degPerMeterLng = degPerMeterLat / cosLat;

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const idx = i % steps;
    const dir = clockwise ? -1 : 1;
    const angle = dir * ((2 * Math.PI * idx) / steps);
    const pLat = lat + radiusMeters * degPerMeterLat * Math.sin(angle);
    const pLng = lng + radiusMeters * degPerMeterLng * Math.cos(angle);
    ring.push(lngLatOrder ? [pLng, pLat] : [pLat, pLng]);
  }
  return ring;
}

export function createHollowCirclePositions(
  lat: number,
  lng: number,
  outerRadiusMeters: number,
  innerRadiusMeters: number,
  steps = 72
): [number, number][][] {
  const clampedInner = Math.max(
    0,
    Math.min(innerRadiusMeters, Math.max(0, outerRadiusMeters - 25))
  );
  const outerRing = buildCircleRing(lat, lng, outerRadiusMeters, steps, false, false);
  if (clampedInner <= 0) {
    return [outerRing];
  }
  const innerHole = buildCircleRing(lat, lng, clampedInner, steps, true, false);
  return [outerRing, innerHole];
}

export function createHollowCircleGeoJsonPositions(
  lat: number,
  lng: number,
  outerRadiusMeters: number,
  innerRadiusMeters: number,
  steps = 72
): [number, number][][] {
  const clampedInner = Math.max(
    0,
    Math.min(innerRadiusMeters, Math.max(0, outerRadiusMeters - 25))
  );
  const outerRing = buildCircleRing(lat, lng, outerRadiusMeters, steps, false, true);
  if (clampedInner <= 0) {
    return [outerRing];
  }
  const innerHole = buildCircleRing(lat, lng, clampedInner, steps, true, true);
  return [outerRing, innerHole];
}

export function createCircleOutlineGeoJson(
  lat: number,
  lng: number,
  radiusMeters: number,
  steps = 56
): [number, number][] {
  return buildCircleRing(lat, lng, Math.max(10, radiusMeters), steps, false, true);
}

export function formatZoneRadiusSummary(
  radiusMeter: number,
  innerRadiusMeter = 0
): string {
  const formatM = (m: number) =>
    m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
  if (innerRadiusMeter > 0) {
    return `Cincin ${formatM(innerRadiusMeter)} – ${formatM(radiusMeter)}`;
  }
  return `Radius ${formatM(radiusMeter)}`;
}
