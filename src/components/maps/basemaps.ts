import type { StyleSpecification } from "maplibre-gl";

export type BasemapId = "dark" | "voyager" | "satellite";

export interface BasemapConfig {
  id: BasemapId;
  label: string;
  styleUrl: string;
}

export const OPENFREEMAP_DARK_STYLE =
  "https://tiles.openfreemap.org/styles/dark";

export const OPENFREEMAP_LIBERTY_STYLE =
  "https://tiles.openfreemap.org/styles/liberty";

export const OPENFREEMAP_GLYPHS =
  "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

export const SATELLITE_RASTER_STYLE: StyleSpecification = {
  version: 8,
  glyphs: OPENFREEMAP_GLYPHS,
  sources: {
    "esri-satellite": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution:
        "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics",
      maxzoom: 18,
    },
  },
  layers: [
    {
      id: "esri-satellite-layer",
      type: "raster",
      source: "esri-satellite",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

export const DARK_FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  glyphs: OPENFREEMAP_GLYPHS,
  sources: {
    "carto-dark": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: "carto-dark-layer",
      type: "raster",
      source: "carto-dark",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

export const VOYAGER_FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  glyphs: OPENFREEMAP_GLYPHS,
  sources: {
    "carto-voyager": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: "carto-voyager-layer",
      type: "raster",
      source: "carto-voyager",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

export const BASEMAPS: Record<BasemapId, BasemapConfig> = {
  dark: {
    id: "dark",
    label: "3D Gelap",
    styleUrl: OPENFREEMAP_DARK_STYLE,
  },
  voyager: {
    id: "voyager",
    label: "3D Kota",
    styleUrl: OPENFREEMAP_LIBERTY_STYLE,
  },
  satellite: {
    id: "satellite",
    label: "Satelit 3D",
    styleUrl: OPENFREEMAP_LIBERTY_STYLE,
  },
};

export function getStyleForBasemap(
  basemap: BasemapId
): string | StyleSpecification {
  if (basemap === "satellite") return SATELLITE_RASTER_STYLE;
  if (basemap === "voyager") return OPENFREEMAP_LIBERTY_STYLE;
  return OPENFREEMAP_DARK_STYLE;
}

export function getFallbackStyleForBasemap(
  basemap: BasemapId
): StyleSpecification {
  if (basemap === "satellite") return SATELLITE_RASTER_STYLE;
  if (basemap === "voyager") return VOYAGER_FALLBACK_STYLE;
  return DARK_FALLBACK_STYLE;
}
