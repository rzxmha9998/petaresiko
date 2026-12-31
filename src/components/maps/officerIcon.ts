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

export interface OfficerIconOptions {
  label: string;
  unitTim?: string;
  speedKmh?: number;
  isSelected?: boolean;
  isSelf?: boolean;
  isGpsLive?: boolean;
}

export function isTrcRangerUnit(unitTim?: string | null): boolean {
  const normalized = (unitTim ?? "").trim().toLowerCase();
  return normalized === "trc ranger" || normalized === "trc_ranger";
}

export function buildAmbulanceMarkerHtml({
  label,
  unitTim,
  speedKmh = 0,
  isSelected = false,
  isSelf = false,
  isGpsLive = true,
}: OfficerIconOptions): string {
  const safeLabel = escapeHtml(label);
  const isRanger = isTrcRangerUnit(unitTim);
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
  const imgSrc = isRanger
    ? "/images/trc-ranger-motor.png"
    : "/images/ambulance-marker.png";
  const imgAlt = isRanger ? "Motor TRC Ranger" : "Ambulans PK3D";
  const imgStyle = isRanger
    ? `position:relative;width:56px;height:35px;object-fit:contain;filter:${imgFilter};`
    : `position:relative;width:52px;height:29px;object-fit:contain;filter:${imgFilter};`;

  return `
    <div style="position:relative;width:78px;height:64px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;pointer-events:auto;cursor:pointer;">
      <div style="position:relative;width:58px;height:36px;display:flex;align-items:center;justify-content:center;">
        ${isGpsLive ? `<span class="ambulance-beacon-pulse" style="position:absolute;width:36px;height:36px;border-radius:9999px;border:2px solid ${ringColor};background:${ringColor}28;"></span>` : ""}
        <img
          src="${imgSrc}"
          alt="${imgAlt}"
          style="${imgStyle}"
        />
      </div>
      <div style="margin-top:2px;max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:${badgeBg};color:${isGpsLive ? "#f4f4f5" : "#d4d4d8"};font-size:10px;font-weight:700;line-height:1.25;padding:2px 6px;border-radius:6px;border:1px solid ${ringColor};box-shadow:0 2px 8px rgba(0,0,0,0.5);">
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

export function createTmaPumpMarkerElement(
  label: string,
  statusHex: string,
  tinggiCm: number,
  isPump = false
): HTMLDivElement {
  const safeLabel = escapeHtml(label);
  const el = document.createElement("div");
  el.style.cssText =
    "position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;";
  el.innerHTML = `
    <div style="width:30px;height:30px;border-radius:9999px;background:#0d1118;border:2px solid ${statusHex};box-shadow:0 3px 10px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;">
      ${
        isPump
          ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${statusHex}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 2v5"/><path d="M12 17v5"/><path d="M2 12h5"/><path d="M17 12h5"/><path d="M4.93 4.93l3.54 3.54"/><path d="M15.54 15.54l3.53 3.53"/></svg>`
          : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${statusHex}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/></svg>`
      }
    </div>
    <div style="margin-top:2px;max-width:128px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:rgba(13,17,24,0.92);color:#e4e4e7;font-size:9.5px;font-weight:700;padding:1px 5px;border-radius:5px;border:1px solid ${statusHex}88;">
      ${safeLabel} • ${tinggiCm}cm
    </div>
  `;
  return el;
}
