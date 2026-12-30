import type {
  CctvBundaranHiRow,
  CctvSlotKey,
  CctvStreamType,
} from "@/types/database";

export type BundaranHiZone = "ring1" | "thamrin" | "sekitar";

export interface BundaranHiCameraSpec {
  slotKey: CctvSlotKey;
  urutan: number;
  nama: string;
  kodeKamera: string;
  shortLabel: string;
  zone: BundaranHiZone;
  defaultStreamUrl: string;
  defaultStreamType: CctvStreamType;
}

export const PANTAU_CCTV_JAKARTA_URL = "https://pantaucctv.com/?city=jakarta";

export const BUNDARAN_HI_CENTER = {
  lat: -6.1949,
  lng: 106.823,
} as const;

export const BUNDARAN_HI_CAMERAS: readonly BundaranHiCameraSpec[] = [
  {
    slotKey: "hi-thamrin-c01-01",
    urutan: 1,
    nama: "Jl. MH Thamrin (Bundaran HI / Plaza Indonesia)",
    kodeKamera: "CCTV-01",
    shortLabel: "Bundaran HI / PI",
    zone: "ring1",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/501844_JKP_DISHUB_JL.-MH.-THAMRIN-C01_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-c01-02",
    urutan: 2,
    nama: "Jl. MH Thamrin (Bundaran HI / Plaza Indonesia)",
    kodeKamera: "CCTV-02",
    shortLabel: "Bundaran HI / PI",
    zone: "ring1",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/501844_JKP_DISHUB_JL.-MH.-THAMRIN-C01_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-c02-01",
    urutan: 3,
    nama: "Jl. MH Thamrin (Depan Grand Indonesia)",
    kodeKamera: "CCTV-01",
    shortLabel: "Grand Indonesia",
    zone: "ring1",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/501941_JKP_SATPOLPP_JL.-MH.-THAMRIN-C02_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-c02-02",
    urutan: 4,
    nama: "Jl. MH Thamrin (Depan Grand Indonesia)",
    kodeKamera: "CCTV-02",
    shortLabel: "Grand Indonesia",
    zone: "ring1",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/501941_JKP_SATPOLPP_JL.-MH.-THAMRIN-C02_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-mc-2421",
    urutan: 5,
    nama: "Jl. MH Thamrin 001 (Sisi Bundaran HI)",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin 001",
    zone: "ring1",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2421",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-mc-2422",
    urutan: 6,
    nama: "Jl. MH Thamrin 002 (Sisi Bundaran HI)",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin 002",
    zone: "ring1",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2422",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-imam-bonjol-258",
    urutan: 7,
    nama: "Menteng 001 (Jl. Imam Bonjol / Halte HI)",
    kodeKamera: "CCTV-01",
    shortLabel: "Imam Bonjol",
    zone: "ring1",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-258",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-imam-bonjol-511",
    urutan: 8,
    nama: "Menteng 007 (Jl. Imam Bonjol / Halte HI)",
    kodeKamera: "CCTV-02",
    shortLabel: "Imam Bonjol",
    zone: "ring1",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-511",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-kebon-kacang-2313",
    urutan: 9,
    nama: "Jl. Kebon Kacang Raya 001 (Sisi Barat HI)",
    kodeKamera: "CCTV-01",
    shortLabel: "Kebon Kacang",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2313",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-uob-c01-01",
    urutan: 10,
    nama: "UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)",
    kodeKamera: "CCTV-01",
    shortLabel: "UOB Plaza",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-uob-c01-02",
    urutan: 11,
    nama: "UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)",
    kodeKamera: "CCTV-02",
    shortLabel: "UOB Plaza",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-uob-c01-03",
    urutan: 12,
    nama: "UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)",
    kodeKamera: "CCTV-03",
    shortLabel: "UOB Plaza",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-03/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-city-1210",
    urutan: 13,
    nama: "Kebon Melati 004 (Depan Thamrin City)",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin City",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-1210",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-kebon-kacang-1078",
    urutan: 14,
    nama: "Kebon Kacang 002 (Perempatan Mas Mansyur)",
    kodeKamera: "CCTV-02",
    shortLabel: "Kebon Kacang",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-1078",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sungai-gerong-953",
    urutan: 15,
    nama: "Kebon Melati 007 (Jl. Sungai Gerong)",
    kodeKamera: "CCTV-01",
    shortLabel: "Sungai Gerong",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-953",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sungai-gerong-954",
    urutan: 16,
    nama: "Kebon Melati 008 (Jl. Sungai Gerong)",
    kodeKamera: "CCTV-02",
    shortLabel: "Sungai Gerong",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-954",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-johar-117",
    urutan: 17,
    nama: "Gondangdia 009 (Jl. Johar / Menteng)",
    kodeKamera: "CCTV-01",
    shortLabel: "Jl. Johar",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-117",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-johar-807",
    urutan: 18,
    nama: "Gondangdia 015 (Jl. Johar / Menteng)",
    kodeKamera: "CCTV-02",
    shortLabel: "Jl. Johar",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-807",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sarinah-c07-01",
    urutan: 19,
    nama: "Simpang Jl. MH Thamrin (Sarinah)",
    kodeKamera: "CCTV-01",
    shortLabel: "Sarinah C07",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/502491_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C07_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sarinah-c07-02",
    urutan: 20,
    nama: "Simpang Jl. MH Thamrin (Sarinah)",
    kodeKamera: "CCTV-02",
    shortLabel: "Sarinah C07",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/502491_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C07_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sarinah-1195",
    urutan: 21,
    nama: "Gondangdia 012 (Jl. M.H. Thamrin Samping Sarinah)",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin Sarinah",
    zone: "thamrin",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-1195",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sarinah-505",
    urutan: 22,
    nama: "Gondangdia 010 (Jl. M.H. Thamrin Samping Sarinah)",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin Sarinah",
    zone: "thamrin",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-505",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-wahid-hasyim-109",
    urutan: 23,
    nama: "Gondangdia 001 (Jl. K.H. Wahid Hasyim / Sarinah)",
    kodeKamera: "CCTV-01",
    shortLabel: "Wahid Hasyim",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-109",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-wahid-hasyim-110",
    urutan: 24,
    nama: "Gondangdia 002 (Jl. K.H. Wahid Hasyim / Sarinah)",
    kodeKamera: "CCTV-02",
    shortLabel: "Wahid Hasyim",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-110",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-ratulangi-111",
    urutan: 25,
    nama: "Gondangdia 003 (Jl. Dr. Sam Ratulangi)",
    kodeKamera: "CCTV-01",
    shortLabel: "Sam Ratulangi",
    zone: "sekitar",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-111",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-dukuh-atas-2471",
    urutan: 26,
    nama: "JPO Dukuh Atas 001 (Koridor Sudirman - HI)",
    kodeKamera: "CCTV-01",
    shortLabel: "Dukuh Atas",
    zone: "thamrin",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2471",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-dukuh-atas-2472",
    urutan: 27,
    nama: "JPO Dukuh Atas 002 (Koridor Sudirman - HI)",
    kodeKamera: "CCTV-02",
    shortLabel: "Dukuh Atas",
    zone: "thamrin",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2472",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sudirman-171",
    urutan: 28,
    nama: "Karet Tengsin 006 (Jl. Jendral Sudirman)",
    kodeKamera: "CCTV-01",
    shortLabel: "Jl. Sudirman",
    zone: "thamrin",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-171",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-kebon-sirih-c08-01",
    urutan: 29,
    nama: "Simpang Jl. MH Thamrin (Kebon Sirih / Bank Indonesia)",
    kodeKamera: "CCTV-01",
    shortLabel: "Kebon Sirih C08",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/502492_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C08_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-kebon-sirih-c08-02",
    urutan: 30,
    nama: "Simpang Jl. MH Thamrin (Kebon Sirih / Bank Indonesia)",
    kodeKamera: "CCTV-02",
    shortLabel: "Kebon Sirih C08",
    zone: "thamrin",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/502492_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C08_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
] as const;

export function isBundaranHiActivity(name?: string | null): boolean {
  if (!name) return false;
  const upper = name.toUpperCase().replace(/\s+/g, " ").trim();
  if (!upper) return false;
  if (upper.includes("BUNDARAN HI") || upper.includes("BUNDARAN_HI")) {
    return true;
  }
  return /\bHI\b/.test(upper);
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isPantauCctvBundaranHiMatch(input: {
  id?: string | null;
  name?: string | null;
  location?: string | null;
  city_id?: string | null;
  province_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): boolean {
  const isJakarta =
    input.city_id === "jakarta" || input.province_id === "dki-jakarta";
  if (!isJakarta) return false;

  const hay = `${input.id ?? ""} ${input.name ?? ""} ${input.location ?? ""}`
    .toLowerCase()
    .replace(/\s+/g, " ");

  // Exclude mislabeled outlier cameras whose coordinates were wrongly tagged near HI
  if (hay.includes("katedral") || hay.includes("angkas") || hay.includes("patung kuda")) {
    return false;
  }

  const lat = input.latitude;
  const lng = input.longitude;
  if (typeof lat === "number" && typeof lng === "number") {
    const dist = haversineDistanceMeters(
      BUNDARAN_HI_CENTER.lat,
      BUNDARAN_HI_CENTER.lng,
      lat,
      lng
    );
    if (dist <= 1500) {
      return true;
    }
    return false;
  }

  return (
    hay.includes("bundaran hi") ||
    hay.includes("mh thamrin") ||
    hay.includes("m.h. thamrin") ||
    hay.includes("thamrin") ||
    hay.includes("hotel indonesia") ||
    hay.includes("imam bonjol") ||
    hay.includes("kebon kacang") ||
    hay.includes("uob plaza") ||
    hay.includes("sarinah")
  );
}

export function isAllowedStreamHost(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return null;
    }
    if (
      host === "pantaucctv.com" ||
      host.endsWith(".pantaucctv.com") ||
      host === "balitower.co.id" ||
      host.endsWith(".balitower.co.id") ||
      host === "molecool.id" ||
      host.endsWith(".molecool.id") ||
      host === "jakarta.go.id" ||
      host.endsWith(".jakarta.go.id")
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildCctvProxyUrl(rawUrl: string): string {
  return `/api/cctv-proxy?url=${encodeURIComponent(rawUrl)}`;
}

/**
 * Derive PantauCCTV CDN relay URL from a Balitower JakCCTV HLS URL
 * e.g. https://dki-jkt.balitower.co.id:7028/501844_JKP_DISHUB_JL.-MH.-THAMRIN-C01_CCTV-01/index.m3u8
 * -> https://pantaucctv.com/api/stream?id=jakcctv-501844-jkp-dishub-jl-mh-thamrin-c01-cctv-01
 */
export function getBalitowerRelayFallbackUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.toLowerCase().endsWith("balitower.co.id")) {
      return null;
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    const folder = parts[0];
    if (!folder) return null;
    const slug = folder
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!slug) return null;
    return `https://pantaucctv.com/api/stream?id=jakcctv-${slug}`;
  } catch {
    return null;
  }
}

export function getBalitowerEmbedFallbackUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.toLowerCase().endsWith("balitower.co.id")) {
      return null;
    }
    if (!/\/index\.m3u8$/i.test(parsed.pathname)) {
      return null;
    }
    parsed.pathname = parsed.pathname.replace(/\/index\.m3u8$/i, "/embed.html");
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeDirectStreamUrl(rawUrl?: string | null): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function detectStreamTypeFromUrl(url: string): CctvStreamType {
  const lower = url.toLowerCase();
  if (
    /\.m3u8(\?|$|#)/.test(lower) ||
    lower.includes("/hls/") ||
    lower.includes("playlist.m3u8") ||
    lower.includes("/api/stream")
  ) {
    return "hls";
  }
  if (
    lower.includes("mjpeg") ||
    lower.includes("mjpg") ||
    /\.(jpe?g|png|webp)(\?|$|#)/.test(lower) ||
    lower.includes("snapshot")
  ) {
    return "mjpeg";
  }
  if (
    lower.includes("embed") ||
    lower.includes("iframe") ||
    lower.includes("player") ||
    /\.html?(\?|$|#)/.test(lower)
  ) {
    return "iframe";
  }
  return "hls";
}

export function createDefaultBundaranHiRows(): CctvBundaranHiRow[] {
  const now = new Date().toISOString();
  return BUNDARAN_HI_CAMERAS.map((spec) => ({
    id: spec.slotKey,
    slot_key: spec.slotKey,
    nama: spec.nama,
    kode_kamera: spec.kodeKamera,
    urutan: spec.urutan,
    stream_url: spec.defaultStreamUrl,
    stream_type: spec.defaultStreamType,
    updated_by: null,
    created_at: now,
    updated_at: now,
  }));
}

export function mergeWithBundaranHiRows(
  rows: CctvBundaranHiRow[] | null | undefined
): CctvBundaranHiRow[] {
  if (Array.isArray(rows) && rows.length > 0) {
    return [...rows].sort((a, b) => (a.urutan ?? 999) - (b.urutan ?? 999));
  }
  return createDefaultBundaranHiRows();
}

export function getZoneForSlot(
  slotKey: CctvSlotKey,
  nama?: string
): BundaranHiZone {
  const found = BUNDARAN_HI_CAMERAS.find((s) => s.slotKey === slotKey);
  if (found) return found.zone;
  const hay = (nama ?? "").toLowerCase();
  if (
    hay.includes("bundaran hi") ||
    hay.includes("grand indonesia") ||
    hay.includes("imam bonjol") ||
    hay.includes("mh thamrin 00")
  ) {
    return "ring1";
  }
  if (
    hay.includes("thamrin") ||
    hay.includes("uob") ||
    hay.includes("sarinah") ||
    hay.includes("dukuh atas") ||
    hay.includes("sudirman")
  ) {
    return "thamrin";
  }
  return "sekitar";
}

export function getShortLabelForSlot(
  slotKey: CctvSlotKey,
  fallbackName?: string
): string {
  const found = BUNDARAN_HI_CAMERAS.find((s) => s.slotKey === slotKey);
  if (found) return found.shortLabel;
  if (fallbackName) {
    return fallbackName.replace(/^Jl\.\s*/i, "").slice(0, 26);
  }
  return "Bundaran HI";
}
