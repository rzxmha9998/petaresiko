import type { TekananPipaGas } from "@/types/database";

export interface ParsedGasPipelineDraft {
  nama_jalur: string;
  operator: string | null;
  tekanan: TekananPipaGas | null;
  diameter: string | null;
  keterangan: string | null;
  coordinates: [number, number][];
}

export interface GasPressureMeta {
  value: TekananPipaGas;
  label: string;
  shortLabel: string;
  color: string;
  casingColor: string;
  badgeBg: string;
  badgeText: string;
}

export function getGasPressureMeta(tekanan: TekananPipaGas): GasPressureMeta {
  switch (tekanan) {
    case "tinggi":
      return {
        value: "tinggi",
        label: "Tekanan Tinggi",
        shortLabel: "Tinggi",
        color: "#FACC15",
        casingColor: "#000000",
        badgeBg: "#FEF08A",
        badgeText: "#713F12",
      };
    case "rendah":
      return {
        value: "rendah",
        label: "Tekanan Rendah",
        shortLabel: "Rendah",
        color: "#FDE047",
        casingColor: "#27272A",
        badgeBg: "#FEF9C3",
        badgeText: "#854D0E",
      };
    case "menengah":
    default:
      return {
        value: "menengah",
        label: "Tekanan Menengah",
        shortLabel: "Menengah",
        color: "#F59E0B",
        casingColor: "#18181B",
        badgeBg: "#FDE68A",
        badgeText: "#92400E",
      };
  }
}

export function normalizeCoordinatesList(raw: unknown): [number, number][] {
  if (!Array.isArray(raw)) return [];
  const result: [number, number][] = [];
  for (const pt of raw) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    let lng = Number(pt[0]);
    let lat = Number(pt[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    // Auto-perbaiki jika file sumber menukar [lat, lng] untuk wilayah Indonesia
    if (Math.abs(lng) <= 15 && lat >= 90 && lat <= 145) {
      const tmp = lng;
      lng = lat;
      lat = tmp;
    }

    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    result.push([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
  }
  return result;
}

export function calculatePolylineLengthMeters(coords: [number, number][]): number {
  if (coords.length < 2) return 0;
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lng1, lat1] = coords[i - 1];
    const [lng2, lat2] = coords[i];
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    total += R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return total;
}

export function formatPipelineLength(coords: [number, number][]): string {
  const meters = calculatePolylineLengthMeters(coords);
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function getPipelineMidpointLngLat(
  coords: [number, number][]
): [number, number] | null {
  if (coords.length === 0) return null;
  if (coords.length === 1) return coords[0];
  return coords[Math.floor(coords.length / 2)];
}

function normalizePressureValue(raw: unknown): TekananPipaGas | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  if (
    v.includes("tinggi") ||
    v.includes("high") ||
    v === "hp" ||
    v.includes("transmisi")
  ) {
    return "tinggi";
  }
  if (v.includes("rendah") || v.includes("low") || v === "lp") {
    return "rendah";
  }
  if (
    v.includes("menengah") ||
    v.includes("sedang") ||
    v.includes("medium") ||
    v === "mp" ||
    v.includes("distribusi")
  ) {
    return "menengah";
  }
  return null;
}

function pickProp(
  props: Record<string, unknown> | null | undefined,
  keys: string[]
): string | null {
  if (!props) return null;
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(props)) {
    lowerMap.set(k.toLowerCase(), v);
  }
  for (const key of keys) {
    const val = lowerMap.get(key.toLowerCase());
    if (val !== null && val !== undefined) {
      const str = String(val).trim();
      if (str.length > 0 && str !== "null" && str !== "undefined") {
        return str;
      }
    }
  }
  return null;
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function parseGeoJsonPipelines(rawText: string): ParsedGasPipelineDraft[] {
  const json = JSON.parse(rawText) as unknown;
  const items: ParsedGasPipelineDraft[] = [];
  let autoIndex = 1;

  const extractGeometry = (
    geometry: unknown,
    props: Record<string, unknown> | null | undefined
  ) => {
    if (!geometry || typeof geometry !== "object") return;
    const g = geometry as {
      type?: string;
      coordinates?: unknown;
      geometries?: unknown[];
    };

    const baseName =
      pickProp(props, [
        "nama_jalur",
        "nama",
        "name",
        "namobj",
        "jalur",
        "line_name",
        "title",
        "label",
        "remark",
      ]) || `Jalur Pipa Gas #${autoIndex++}`;
    const operator = pickProp(props, [
      "operator",
      "owner",
      "pemilik",
      "instansi",
      "perusahaan",
    ]);
    const tekanan = normalizePressureValue(
      pickProp(props, ["tekanan", "pressure", "kelas", "class", "kategori"])
    );
    const diameter = pickProp(props, [
      "diameter",
      "pipe_size",
      "ukuran",
      "size",
      "inch",
    ]);
    const rawKet = pickProp(props, [
      "keterangan",
      "description",
      "desc",
      "catatan",
      "remarks",
      "note",
    ]);
    const keterangan = rawKet ? stripHtmlTags(rawKet) : null;

    if (g.type === "LineString") {
      const coords = normalizeCoordinatesList(g.coordinates);
      if (coords.length >= 2) {
        items.push({
          nama_jalur: baseName,
          operator,
          tekanan,
          diameter,
          keterangan,
          coordinates: coords,
        });
      }
    } else if (g.type === "MultiLineString" && Array.isArray(g.coordinates)) {
      const segments = g.coordinates
        .map((line) => normalizeCoordinatesList(line))
        .filter((line) => line.length >= 2);
      segments.forEach((coords, idx) => {
        items.push({
          nama_jalur:
            segments.length > 1 ? `${baseName} (Segmen ${idx + 1})` : baseName,
          operator,
          tekanan,
          diameter,
          keterangan,
          coordinates: coords,
        });
      });
    } else if (g.type === "GeometryCollection" && Array.isArray(g.geometries)) {
      for (const sub of g.geometries) {
        extractGeometry(sub, props);
      }
    }
  };

  const walkGeoJson = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const obj = node as {
      type?: string;
      features?: unknown[];
      geometry?: unknown;
      properties?: Record<string, unknown> | null;
    };

    if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
      for (const feat of obj.features) {
        walkGeoJson(feat);
      }
    } else if (obj.type === "Feature") {
      extractGeometry(obj.geometry, obj.properties ?? null);
    } else if (
      obj.type === "LineString" ||
      obj.type === "MultiLineString" ||
      obj.type === "GeometryCollection"
    ) {
      extractGeometry(obj, null);
    }
  };

  walkGeoJson(json);
  return items;
}

function parseKmlCoordinatesText(raw: string): [number, number][] {
  const tokens = raw.trim().split(/\s+/);
  const pts: [number, number][] = [];
  for (const token of tokens) {
    const parts = token.split(",");
    if (parts.length < 2) continue;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    pts.push([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
  }
  return pts;
}

export function parseKmlPipelines(rawXml: string): ParsedGasPipelineDraft[] {
  if (typeof DOMParser === "undefined") {
    throw new Error("DOMParser tidak tersedia untuk membaca file KML.");
  }

  const doc = new DOMParser().parseFromString(rawXml, "text/xml");
  const parserError = doc.getElementsByTagName("parsererror")[0];
  if (parserError) {
    throw new Error("Format XML/KML tidak valid.");
  }

  const items: ParsedGasPipelineDraft[] = [];
  const placemarks = Array.from(doc.getElementsByTagName("Placemark"));
  let autoIndex = 1;

  for (const pm of placemarks) {
    const lineStrings = Array.from(pm.getElementsByTagName("LineString"));
    if (lineStrings.length === 0) continue;

    const nameEl = pm.getElementsByTagName("name")[0];
    const descEl = pm.getElementsByTagName("description")[0];

    const extProps: Record<string, string> = {};
    for (const dataEl of Array.from(pm.getElementsByTagName("Data"))) {
      const key = dataEl.getAttribute("name");
      const val = dataEl.getElementsByTagName("value")[0]?.textContent;
      if (key && val) extProps[key] = val.trim();
    }
    for (const simpleEl of Array.from(pm.getElementsByTagName("SimpleData"))) {
      const key = simpleEl.getAttribute("name");
      const val = simpleEl.textContent;
      if (key && val) extProps[key] = val.trim();
    }

    const baseName =
      nameEl?.textContent?.trim() ||
      pickProp(extProps, ["nama_jalur", "nama", "name", "jalur"]) ||
      `Jalur Pipa Gas #${autoIndex++}`;
    const operator = pickProp(extProps, [
      "operator",
      "owner",
      "pemilik",
      "instansi",
    ]);
    const tekanan = normalizePressureValue(
      pickProp(extProps, ["tekanan", "pressure", "kelas", "class"])
    );
    const diameter = pickProp(extProps, ["diameter", "size", "ukuran", "inch"]);
    const rawDesc =
      descEl?.textContent?.trim() ||
      pickProp(extProps, ["keterangan", "description", "catatan", "note"]);
    const keterangan = rawDesc ? stripHtmlTags(rawDesc) : null;

    const validLines = lineStrings
      .map((ls) => {
        const coordText =
          ls.getElementsByTagName("coordinates")[0]?.textContent ?? "";
        return parseKmlCoordinatesText(coordText);
      })
      .filter((coords) => coords.length >= 2);

    validLines.forEach((coords, idx) => {
      items.push({
        nama_jalur:
          validLines.length > 1 ? `${baseName} (Segmen ${idx + 1})` : baseName,
        operator,
        tekanan,
        diameter,
        keterangan,
        coordinates: coords,
      });
    });
  }

  return items;
}

export function parseGasPipelineFile(
  fileName: string,
  content: string
): ParsedGasPipelineDraft[] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".kml")) {
    return parseKmlPipelines(content);
  }
  if (lower.endsWith(".geojson") || lower.endsWith(".json")) {
    return parseGeoJsonPipelines(content);
  }
  // Fallback auto-detect berdasarkan isi
  const trimmed = content.trim();
  if (trimmed.startsWith("<")) {
    return parseKmlPipelines(content);
  }
  return parseGeoJsonPipelines(content);
}
