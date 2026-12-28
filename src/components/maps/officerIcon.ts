import type { RiskLevel } from "@/types/database";

export const GPS_LIVE_THRESHOLD_MS = 3 * 60 * 1000;
export const SESSION_STALE_THRESHOLD_MS = 2 * 60 * 60 * 1000;

export function isOfficerGpsLive(
  updatedAt?: string | null,
  nowMs = Date.now()
): boolean {
  if (!updatedAt) return false;
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return false;
  return nowMs - ts <= GPS_LIVE_THRESHOLD_MS;
}

export function isOfficerSessionActive(
  isOnline: boolean,
  lastSeen?: string | null,
  gpsUpdatedAt?: string | null,
  nowMs = Date.now()
): boolean {
  if (!isOnline) return false;
  const lastSeenTs = lastSeen ? Date.parse(lastSeen) : NaN;
  const gpsTs = gpsUpdatedAt ? Date.parse(gpsUpdatedAt) : NaN;
  const latestTs = Math.max(
    Number.isNaN(lastSeenTs) ? 0 : lastSeenTs,
    Number.isNaN(gpsTs) ? 0 : gpsTs
  );
  if (latestTs <= 0) return false;
  return nowMs - latestTs <= SESSION_STALE_THRESHOLD_MS;
}

export function escapeHtml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function getRiskZoneColor(level: RiskLevel) {
  switch (level) {
    case "Tinggi":
      return { stroke: "#ef4444", fill: "#ef4444", opacity: 0.24 };
    case "Sedang":
      return { stroke: "#f59e0b", fill: "#eab308", opacity: 0.2 };
    case "Rendah":
    default:
      return { stroke: "#10b981", fill: "#22c55e", opacity: 0.16 };
  }
}

export function getRadarZonePalette(level: RiskLevel) {
  switch (level) {
    case "Tinggi":
      return { stroke: "#ef4444", fill: "#ef4444", label: "Merah (Tinggi)" };
    case "Sedang":
      return { stroke: "#f59e0b", fill: "#eab308", label: "Kuning (Sedang)" };
    case "Rendah":
    default:
      return { stroke: "#10b981", fill: "#22c55e", label: "Hijau (Rendah)" };
  }
}

export function createRadarBeaconElement(
  level: RiskLevel,
  label?: string
): HTMLDivElement {
  const palette = getRadarZonePalette(level);
  const safeLabel = label ? escapeHtml(label) : "";

  const el = document.createElement("div");
  el.style.cssText =
    "position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;pointer-events:auto;cursor:pointer;";
  el.innerHTML = `
    <span class="radar-ring-pulse" style="position:absolute;width:24px;height:24px;border-radius:9999px;border:2px solid ${palette.stroke};background:${palette.fill}33;"></span>
    <span style="width:10px;height:10px;border-radius:9999px;background:${palette.fill};border:2px solid #fff;box-shadow:0 0 10px ${palette.fill};"></span>
    ${
      safeLabel
        ? `<span style="position:absolute;top:30px;white-space:nowrap;background:rgba(9,11,15,0.88);color:#f4f4f5;font-size:10px;font-weight:600;padding:1px 6px;border-radius:6px;border:1px solid ${palette.stroke}66;">${safeLabel}</span>`
        : ""
    }
  `;
  return el;
}

export function interpolateAngle(fromDeg: number, toDeg: number, t: number): number {
  const from = ((fromDeg % 360) + 360) % 360;
  const to = ((toDeg % 360) + 360) % 360;
  const diff = ((to - from + 540) % 360) - 180;
  return ((from + diff * t) % 360 + 360) % 360;
}

export interface OfficerIconOptions {
  label: string;
  unitTim?: string;
  speedKmh?: number;
  bearing?: number;
  isSelected?: boolean;
  isSelf?: boolean;
  isGpsLive?: boolean;
}

export function buildAmbulanceMarkerHtml({
  label,
  speedKmh = 0,
  bearing = 0,
  isSelected = false,
  isSelf = false,
  isGpsLive = true,
}: OfficerIconOptions): string {
  const safeLabel = escapeHtml(label);
  const safeBearing = Number.isFinite(bearing) ? ((bearing % 360) + 360) % 360 : 0;
  const isMoving = isGpsLive && speedKmh >= 2;
  const ringColor = !isGpsLive
    ? "#71717a"
    : isSelf
      ? "#38bdf8"
      : isSelected
        ? "#f59e0b"
        : "#10b981";
  const badgeBg = !isGpsLive
    ? "rgba(39, 39, 42, 0.92)"
    : isSelf
      ? "rgba(14, 116, 144, 0.94)"
      : isSelected
        ? "rgba(180, 83, 9, 0.94)"
        : "rgba(9, 11, 15, 0.9)";
  const imgFilter = isGpsLive
    ? `drop-shadow(0 4px 6px rgba(0,0,0,0.75)) ${isSelected ? `drop-shadow(0 0 6px ${ringColor})` : ""}`
    : "grayscale(100%) contrast(1.08) opacity(0.82) drop-shadow(0 2px 4px rgba(0,0,0,0.65))";
  const suffix = !isGpsLive
    ? " • Standby"
    : isMoving
      ? ` • ${Math.round(speedKmh)} km/j`
      : "";

  return `
    <div style="position:relative;width:76px;height:60px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;pointer-events:auto;cursor:pointer;">
      <div style="position:relative;width:54px;height:32px;display:flex;align-items:center;justify-content:center;">
        ${isGpsLive ? `<span class="ambulance-beacon-pulse" style="position:absolute;width:34px;height:34px;border-radius:9999px;border:2px solid ${ringColor};background:${ringColor}28;"></span>` : ""}
        <img
          data-ambulance-rotator="true"
          src="/images/ambulance-marker.png"
          alt="Ambulans PK3D"
          style="position:relative;width:52px;height:29px;object-fit:contain;filter:${imgFilter};transform:rotate(${safeBearing.toFixed(1)}deg);transform-origin:center center;"
        />
      </div>
      <div style="margin-top:2px;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:${badgeBg};color:${isGpsLive ? "#f4f4f5" : "#d4d4d8"};font-size:10px;font-weight:700;line-height:1.25;padding:2px 6px;border-radius:6px;border:1px solid ${ringColor};box-shadow:0 2px 8px rgba(0,0,0,0.5);">
        ${safeLabel}${suffix}
      </div>
    </div>
  `;
}

export function createAmbulanceMarkerElement(
  opts: OfficerIconOptions
): HTMLDivElement {
  const el = document.createElement("div");
  el.innerHTML = buildAmbulanceMarkerHtml(opts);
  return el;
}
