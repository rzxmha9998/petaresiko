import type {
  CctvBundaranHiRow,
  CctvSlotKey,
  CctvStreamType,
} from "@/types/database";

export interface BundaranHiCameraSpec {
  slotKey: CctvSlotKey;
  urutan: number;
  nama: string;
  kodeKamera: "CCTV-01" | "CCTV-02";
  shortLabel: string;
}

export const JAKCCTV_PORTAL_URL = "https://jakcctv.jakarta.go.id/publik";

export const BUNDARAN_HI_CAMERAS: readonly BundaranHiCameraSpec[] = [
  {
    slotKey: "c08-01",
    urutan: 1,
    nama: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C08",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin C08",
  },
  {
    slotKey: "c08-02",
    urutan: 2,
    nama: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C08",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin C08",
  },
  {
    slotKey: "c01-01",
    urutan: 3,
    nama: "JKP DISHUB JL. MH. THAMRIN C01",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin C01",
  },
  {
    slotKey: "c01-02",
    urutan: 4,
    nama: "JKP DISHUB JL. MH. THAMRIN C01",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin C01",
  },
  {
    slotKey: "c02-01",
    urutan: 5,
    nama: "JKP SATPOLPP JL. MH. THAMRIN C02",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin C02",
  },
  {
    slotKey: "c02-02",
    urutan: 6,
    nama: "JKP SATPOLPP JL. MH. THAMRIN C02",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin C02",
  },
  {
    slotKey: "c09-01",
    urutan: 7,
    nama: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C09",
    kodeKamera: "CCTV-01",
    shortLabel: "Thamrin C09",
  },
  {
    slotKey: "c09-02",
    urutan: 8,
    nama: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C09",
    kodeKamera: "CCTV-02",
    shortLabel: "Thamrin C09",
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
    lower.includes("playlist.m3u8")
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
    stream_url: null,
    stream_type: "hls",
    updated_by: null,
    created_at: now,
    updated_at: now,
  }));
}

export function mergeWithBundaranHiSpecs(
  rows: CctvBundaranHiRow[] | null | undefined
): CctvBundaranHiRow[] {
  const byKey = new Map<CctvSlotKey, CctvBundaranHiRow>();
  if (Array.isArray(rows)) {
    for (const row of rows) {
      byKey.set(row.slot_key, row);
    }
  }
  const now = new Date().toISOString();
  return BUNDARAN_HI_CAMERAS.map((spec) => {
    const existing = byKey.get(spec.slotKey);
    if (existing) {
      return {
        ...existing,
        nama: existing.nama || spec.nama,
        kode_kamera: existing.kode_kamera || spec.kodeKamera,
        urutan: existing.urutan || spec.urutan,
      };
    }
    return {
      id: spec.slotKey,
      slot_key: spec.slotKey,
      nama: spec.nama,
      kode_kamera: spec.kodeKamera,
      urutan: spec.urutan,
      stream_url: null,
      stream_type: "hls",
      updated_by: null,
      created_at: now,
      updated_at: now,
    };
  });
}

export function getShortLabelForSlot(slotKey: CctvSlotKey): string {
  return (
    BUNDARAN_HI_CAMERAS.find((s) => s.slotKey === slotKey)?.shortLabel ??
    "Bundaran HI"
  );
}
