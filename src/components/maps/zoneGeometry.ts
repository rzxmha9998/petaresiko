const EARTH_RADIUS_METERS = 6378137;

function buildCircleRing(
  lat: number,
  lng: number,
  radiusMeters: number,
  steps: number,
  clockwise: boolean
): [number, number][] {
  const latRad = (lat * Math.PI) / 180;
  const cosLat = Math.max(0.01, Math.cos(latRad));
  const degPerMeterLat = 180 / (Math.PI * EARTH_RADIUS_METERS);
  const degPerMeterLng = degPerMeterLat / cosLat;

  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const dir = clockwise ? -1 : 1;
    const angle = dir * ((2 * Math.PI * i) / steps);
    ring.push([
      lat + radiusMeters * degPerMeterLat * Math.sin(angle),
      lng + radiusMeters * degPerMeterLng * Math.cos(angle),
    ]);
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
  const outerRing = buildCircleRing(lat, lng, outerRadiusMeters, steps, false);
  if (clampedInner <= 0) {
    return [outerRing];
  }
  const innerHole = buildCircleRing(lat, lng, clampedInner, steps, true);
  return [outerRing, innerHole];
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
