import type { PlotingItem, PlotingItemTipe } from "@/types/database";
import { escapeHtml } from "./officerIcon";

export interface PlotingAssetMeta {
  tipe: PlotingItemTipe;
  label: string;
  shortLabel: string;
  iconSrc: string;
  defaultColor: string;
  defaultNamePlaceholder: string;
  accentClass: string;
}

export const PLOTING_ASSET_CATALOG: PlotingAssetMeta[] = [
  {
    tipe: "tenda",
    label: "Tenda Medis",
    shortLabel: "Tenda Medis",
    iconSrc: "/images/ploting/tenda-medis.svg",
    defaultColor: "#0284C7",
    defaultNamePlaceholder: "Contoh: TENDA UTAMA / VIP",
    accentClass: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  {
    tipe: "ambulans_pk3d",
    label: "Ambulans PK3D",
    shortLabel: "PK3D",
    iconSrc: "/images/ploting/ambulans-pk3d.png",
    defaultColor: "#EC4899",
    defaultNamePlaceholder: "Contoh: PKD JOHAR BARU / RSUD TEBET",
    accentClass: "border-pink-500/40 bg-pink-500/15 text-pink-300",
  },
  {
    tipe: "ambulans_dinkes",
    label: "Ambulans Dinkes",
    shortLabel: "Dinkes",
    iconSrc: "/images/ploting/ambulans-dinkes.svg",
    defaultColor: "#16A34A",
    defaultNamePlaceholder: "Contoh: PKM MENTENG / PKM TANAH ABANG",
    accentClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  {
    tipe: "mobil_pmi",
    label: "Mobil PMI",
    shortLabel: "PMI",
    iconSrc: "/images/ploting/mobil-pmi.svg",
    defaultColor: "#DC2626",
    defaultNamePlaceholder: "Contoh: PMI JAKARTA PUSAT / UNIT PMI 01",
    accentClass: "border-red-500/40 bg-red-500/15 text-red-300",
  },
  {
    tipe: "label_lokasi",
    label: "Label Lokasi",
    shortLabel: "Label Lokasi",
    iconSrc: "/images/ploting/label-lokasi.svg",
    defaultColor: "#DC2626",
    defaultNamePlaceholder: "Contoh: PULLMAN / GH / PI / POS POL",
    accentClass: "border-red-500/40 bg-red-500/15 text-red-300",
  },
  {
    tipe: "stage",
    label: "Stage",
    shortLabel: "Stage",
    iconSrc: "/images/ploting/stage.svg",
    defaultColor: "#DC2626",
    defaultNamePlaceholder: "Contoh: STAGE UTAMA",
    accentClass: "border-rose-500/40 bg-rose-500/15 text-rose-200",
  },
  {
    tipe: "vip",
    label: "Area VIP",
    shortLabel: "Area VIP",
    iconSrc: "/images/ploting/vip.svg",
    defaultColor: "#EAB308",
    defaultNamePlaceholder: "Contoh: AREA VIP",
    accentClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
];

export const PLOTING_BADGE_COLORS = [
  { label: "Merah", hex: "#DC2626" },
  { label: "Pink / Magenta", hex: "#EC4899" },
  { label: "Hijau", hex: "#16A34A" },
  { label: "Biru", hex: "#0284C7" },
  { label: "Kuning Emas", hex: "#CA8A04" },
  { label: "Ungu", hex: "#7C3AED" },
  { label: "Slate Gelap", hex: "#1E293B" },
];

export function getPlotingAssetMeta(tipe: PlotingItemTipe): PlotingAssetMeta {
  return (
    PLOTING_ASSET_CATALOG.find((a) => a.tipe === tipe) ?? PLOTING_ASSET_CATALOG[0]
  );
}

function sanitizeHexColor(raw?: string | null, fallback = "#0284C7"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return fallback;
}

export function computePlotingZoomScale(zoom: number): number {
  const baseZoom = 17.8;
  const raw = Math.pow(2, zoom - baseZoom);
  return Math.max(0.1, Math.min(2.5, raw));
}

export function computeEffectivePlotingScale(
  zoom: number,
  itemScale?: number | null,
  globalScale = 1
): number {
  const zoomScale = computePlotingZoomScale(zoom);
  const safeItem =
    typeof itemScale === "number" && Number.isFinite(itemScale)
      ? Math.max(0.4, Math.min(2.5, itemScale))
      : 1;
  const safeGlobal = Number.isFinite(globalScale)
    ? Math.max(0.4, Math.min(2.5, globalScale))
    : 1;
  return Number(Math.max(0.08, Math.min(4.0, zoomScale * safeItem * safeGlobal)).toFixed(4));
}

export function applyPlotingMarkerScale(
  rootEl: HTMLElement,
  scale: number
): void {
  const wrap = rootEl.querySelector<HTMLElement>("[data-ploting-scale-wrap]");
  if (wrap) {
    wrap.style.transform = `scale(${scale})`;
  }
}

export function buildPlotingMarkerHtml(
  item: PlotingItem,
  options?: { isMoving?: boolean; canDrag?: boolean; scale?: number }
): string {
  const safeName = escapeHtml(item.nama);
  const meta = getPlotingAssetMeta(item.tipe);
  const badgeColor = sanitizeHexColor(item.badge_color, meta.defaultColor);
  const rotation = Number.isFinite(item.rotation) ? item.rotation : 0;
  const scale =
    typeof options?.scale === "number" && Number.isFinite(options.scale)
      ? options.scale
      : 1;
  const cursorStyle = options?.canDrag ? "grab" : "pointer";
  const movingRing = options?.isMoving
    ? "outline:2px dashed #38bdf8;outline-offset:3px;border-radius:8px;"
    : options?.canDrag
      ? "outline:1.5px dashed #f59e0b;outline-offset:3px;border-radius:8px;"
      : "";

  let innerHtml = "";

  if (item.tipe === "label_lokasi") {
    innerHtml = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:${cursorStyle};transform:rotate(${rotation}deg);transform-origin:center center;${movingRing}">
        <div style="max-width:115px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:${badgeColor};color:#ffffff;font-size:9.5px;font-weight:900;line-height:1.15;letter-spacing:0.3px;text-transform:uppercase;padding:2px 6px;border-radius:5px;border:1.5px solid #ffffff;box-shadow:0 2px 5px rgba(0,0,0,0.45);">
          ${safeName}
        </div>
      </div>
    `;
  } else if (item.tipe === "stage") {
    const rot = rotation !== 0 ? rotation : -6;
    innerHtml = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:${cursorStyle};transform:rotate(${rot}deg);transform-origin:center center;${movingRing}">
        <div style="max-width:125px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#ffffff;color:${badgeColor};font-size:10px;font-weight:900;line-height:1.15;letter-spacing:0.7px;text-transform:uppercase;padding:2.5px 8px;border-radius:4px;border:2px solid ${badgeColor};box-shadow:0 2px 6px rgba(0,0,0,0.45);">
          ${safeName}
        </div>
      </div>
    `;
  } else if (item.tipe === "vip") {
    innerHtml = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:${cursorStyle};transform:rotate(${rotation}deg);transform-origin:center center;${movingRing}">
        <div style="max-width:125px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#fef08a;color:#713f12;font-size:10px;font-weight:900;line-height:1.15;letter-spacing:0.5px;text-transform:uppercase;padding:2.5px 8px;border-radius:5px;border:1.5px solid ${badgeColor};box-shadow:0 2px 6px rgba(0,0,0,0.45);">
          ${safeName}
        </div>
      </div>
    `;
  } else {
    // Tenda Medis, Ambulans PK3D, Ambulans Dinkes (fixed dimensions prevent center drift during async image load)
    const isTent = item.tipe === "tenda";
    const imgWidth = isTent
      ? "40px"
      : item.tipe === "ambulans_pk3d"
        ? "50px"
        : "46px";
    const imgHeight = isTent ? "40px" : item.tipe === "ambulans_pk3d" ? "30px" : "28px";

    innerHtml = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:${cursorStyle};${movingRing}">
        <div style="transform:rotate(${rotation}deg);transform-origin:center center;display:flex;align-items:center;justify-content:center;">
          <img
            src="${meta.iconSrc}"
            alt="${escapeHtml(meta.label)}"
            style="width:${imgWidth};height:${imgHeight};object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.75)) drop-shadow(0 0 1.5px rgba(255,255,255,0.25));display:block;"
          />
        </div>
        <div style="margin-top:2px;max-width:112px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:${badgeColor};color:#ffffff;font-size:9.5px;font-weight:800;line-height:1.15;text-transform:uppercase;padding:2px 6px;border-radius:4px;border:1.5px solid #ffffff;box-shadow:0 2px 5px rgba(0,0,0,0.48);">
          ${safeName}
        </div>
      </div>
    `;
  }

  return `<div data-ploting-scale-wrap="1" style="display:flex;align-items:center;justify-content:center;transform:scale(${scale});transform-origin:center center;will-change:transform;">${innerHtml}</div>`;
}

export function createPlotingMarkerElement(
  item: PlotingItem,
  options?: { isMoving?: boolean; canDrag?: boolean; scale?: number }
): HTMLDivElement {
  const el = document.createElement("div");
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.width = "max-content";
  el.style.height = "max-content";
  el.innerHTML = buildPlotingMarkerHtml(item, options);
  return el;
}
