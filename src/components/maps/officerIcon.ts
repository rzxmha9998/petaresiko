import L from "leaflet";
import type { RiskLevel } from "@/types/database";

export const GPS_LIVE_THRESHOLD_MS = 3 * 60 * 1000; // 3 menit

export function isOfficerGpsLive(
  updatedAt?: string | null,
  nowMs = Date.now()
): boolean {
  if (!updatedAt) return false;
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return false;
  return nowMs - ts <= GPS_LIVE_THRESHOLD_MS;
}

export function escapeHtml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function getRiskZoneStyle(level: RiskLevel): L.PathOptions {
  switch (level) {
    case "Tinggi":
      return { color: "#ef4444", weight: 1.8, opacity: 0.85, fillColor: "#ef4444", fillOpacity: 0.22 };
    case "Sedang":
      return { color: "#f59e0b", weight: 1.6, opacity: 0.8, fillColor: "#eab308", fillOpacity: 0.18 };
    case "Rendah":
    default:
      return { color: "#10b981", weight: 1.5, opacity: 0.75, fillColor: "#22c55e", fillOpacity: 0.15 };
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

export function createRadarBeaconIcon(level: RiskLevel, label?: string): L.DivIcon {
  const palette = getRadarZonePalette(level);
  const safeLabel = label ? escapeHtml(label) : "";
  return L.divIcon({
    className: "custom-radar-div-icon",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <span class="radar-ring-pulse" style="position:absolute;width:24px;height:24px;border-radius:9999px;border:2px solid ${palette.stroke};background:${palette.fill}33;"></span>
        <span style="width:10px;height:10px;border-radius:9999px;background:${palette.fill};border:2px solid #fff;box-shadow:0 0 10px ${palette.fill};"></span>
        ${safeLabel ? `<span style="position:absolute;top:30px;white-space:nowrap;background:rgba(9,11,15,0.88);color:#f4f4f5;font-size:10px;font-weight:600;padding:1px 6px;border-radius:6px;border:1px solid ${palette.stroke}66;">${safeLabel}</span>` : ""}
      </div>
    `,
  });
}

export interface OfficerIconOptions {
  label: string;
  unitTim?: string;
  speedKmh?: number;
  isSelected?: boolean;
  isSelf?: boolean;
  isGpsLive?: boolean;
}

export function createOfficerAmbulanceIcon({
  label,
  speedKmh = 0,
  isSelected = false,
  isSelf = false,
  isGpsLive = true,
}: OfficerIconOptions): L.DivIcon {
  const safeLabel = escapeHtml(label);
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
    ? `drop-shadow(0 3px 5px rgba(0,0,0,0.75)) ${isSelected ? `drop-shadow(0 0 6px ${ringColor})` : ""}`
    : "grayscale(100%) contrast(1.08) opacity(0.82) drop-shadow(0 2px 4px rgba(0,0,0,0.65))";

  const suffix = !isGpsLive
    ? " • Standby"
    : isMoving
      ? ` • ${Math.round(speedKmh)} km/j`
      : "";

  return L.divIcon({
    className: "custom-officer-div-icon",
    iconSize: [74, 58],
    iconAnchor: [37, 26],
    popupAnchor: [0, -24],
    html: `
      <div style="position:relative;width:74px;height:58px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;pointer-events:auto;">
        <div style="position:relative;width:54px;height:32px;display:flex;align-items:center;justify-content:center;">
          ${
            isGpsLive
              ? `<span class="ambulance-beacon-pulse" style="position:absolute;width:34px;height:34px;border-radius:9999px;border:2px solid ${ringColor};background:${ringColor}28;"></span>`
              : ""
          }
          <img
            src="/images/ambulance-marker.png"
            alt="Ambulans PK3D"
            style="position:relative;width:52px;height:29px;object-fit:contain;filter:${imgFilter};"
          />
        </div>
        <div style="margin-top:2px;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:${badgeBg};color:${isGpsLive ? "#f4f4f5" : "#d4d4d8"};font-size:10px;font-weight:700;line-height:1.25;padding:2px 6px;border-radius:6px;border:1px solid ${ringColor};box-shadow:0 2px 8px rgba(0,0,0,0.5);">
          ${safeLabel}${suffix}
        </div>
      </div>
    `,
  });
}
