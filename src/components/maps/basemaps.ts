export type BasemapId = "dark" | "voyager" | "satellite";

export interface BasemapConfig {
  id: BasemapId;
  label: string;
  styleUrl: string;
}

export const OPENFREEMAP_LIBERTY_STYLE =
  "https://tiles.openfreemap.org/styles/liberty";

export const SATELLITE_RASTER_STYLE = {
  version: 8 as const,
  sources: {
    "esri-satellite": {
      type: "raster" as const,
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
      type: "raster" as const,
      source: "esri-satellite",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

export const BASEMAPS: Record<BasemapId, BasemapConfig> = {
  dark: {
    id: "dark",
    label: "3D Gelap",
    styleUrl: OPENFREEMAP_LIBERTY_STYLE,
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
