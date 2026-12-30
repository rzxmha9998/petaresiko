import type {
  CctvBundaranHiRow,
  CctvSlotKey,
  CctvStreamType,
} from "@/types/database";

export interface BundaranHiCameraSpec {
  slotKey: CctvSlotKey;
  urutan: number;
  nama: string;
  kodeKamera: string;
  shortLabel: string;
  defaultStreamUrl: string;
  defaultStreamType: CctvStreamType;
}

export const PANTAU_CCTV_JAKARTA_URL = "https://pantaucctv.com/?city=jakarta";

export const BUNDARAN_HI_KEYWORDS = [
  "bundaran hi",
  "hi",
  "mh thamrin",
  "m.h. thamrin",
  "thamrin",
  "hotel indonesia",
  "imam bonjol",
  "kebon kacang",
  "uob plaza",
  "sarinah",
] as const;

export const BUNDARAN_HI_CAMERAS: readonly BundaranHiCameraSpec[] = [
  {
    slotKey: "hi-thamrin-c01-01",
    urutan: 1,
    nama: "Jl. MH Thamrin (Bundaran HI / Plaza Indonesia)",
    kodeKamera: "CCTV-01",
    shortLabel: "Bundaran HI / PI",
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
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2421",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-mc-2422",
    urutan: 6,
    nama: "Jl. MH Thamrin 002 (Sisi Bundaran HI)",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin 002",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2422",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-uob-c01-01",
    urutan: 7,
    nama: "UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)",
    kodeKamera: "CCTV-01",
    shortLabel: "UOB Plaza",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-uob-c01-02",
    urutan: 8,
    nama: "UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)",
    kodeKamera: "CCTV-02",
    shortLabel: "UOB Plaza",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sarinah-c07-01",
    urutan: 9,
    nama: "Simpang Jl. MH Thamrin (Sarinah)",
    kodeKamera: "CCTV-01",
    shortLabel: "Sarinah C07",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/502491_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C07_CCTV-01/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-sarinah-c07-02",
    urutan: 10,
    nama: "Simpang Jl. MH Thamrin (Sarinah)",
    kodeKamera: "CCTV-02",
    shortLabel: "Sarinah C07",
    defaultStreamUrl:
      "https://dki-jkt.balitower.co.id:7028/502491_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C07_CCTV-02/index.m3u8",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-kebon-kacang-2313",
    urutan: 11,
    nama: "Jl. Kebon Kacang Raya 001 (Sisi Barat HI)",
    kodeKamera: "CCTV-01",
    shortLabel: "Kebon Kacang",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-2313",
    defaultStreamType: "hls",
  },
  {
    slotKey: "hi-thamrin-city-1210",
    urutan: 12,
    nama: "Kebon Melati 004 (Depan Thamrin City / Kebon Kacang)",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin City",
    defaultStreamUrl: "https://pantaucctv.com/api/stream?id=molecool-1210",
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

  const lat = input.latitude;
  const lng = input.longitude;
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    (lat < -6.205 || lat > -6.182 || lng < 106.814 || lng > 106.832)
  ) {
    return false;
  }

  const hay = `${input.id ?? ""} ${input.name ?? ""} ${input.location ?? ""}`
    .toLowerCase()
    .replace(/\s+/g, " ");

  if (
    hay.includes("bundaran hi") ||
    hay.includes("mh thamrin") ||
    hay.includes("m.h. thamrin") ||
    hay.includes("m.h.thamrin") ||
    hay.includes("thamrin") ||
    hay.includes("hotel indonesia") ||
    hay.includes("imam bonjol") ||
    hay.includes("kebon kacang") ||
    hay.includes("uob plaza") ||
    hay.includes("sarinah")
  ) {
    return true;
  }
  return /\bhi\b/.test(hay);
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
