import {
  lookupHospitalPhone,
  normalizeHospitalNameKey,
} from "./hospitalPhones";

export type RsKategori = "rs_pemerintah" | "rs_swasta";

interface OwnerSource {
  pemilik: string;
  kategori: RsKategori;
}

const OWNER_SOURCES: OwnerSource[] = [
  { pemilik: "Pemprov DKI", kategori: "rs_pemerintah" },
  { pemilik: "Kemkes", kategori: "rs_pemerintah" },
  { pemilik: "TNI - POLRI", kategori: "rs_pemerintah" },
  { pemilik: "Kementerian Lain", kategori: "rs_pemerintah" },
  { pemilik: "Kejaksaan Agung", kategori: "rs_pemerintah" },
  { pemilik: "BUMN", kategori: "rs_pemerintah" },
  { pemilik: "Swasta", kategori: "rs_swasta" },
  { pemilik: "PMA", kategori: "rs_swasta" },
];

const GOV_HOSPITAL_NAME_REGEX =
  /\b(RSUD|RSUP|RSUPN|RSCM|RSPAD|RS\s*POLRI|BHAYANGKARA|RSAL|RSAU|RSPPN|RSKD|RSKO|PUSDIKKES|RS\s*UNIVERSITAS\s*INDONESIA|RS\s*OLAHRAGA\s*NASIONAL|RS\s*JANTUNG.*HARAPAN\s*KITA|RSAB\s*HARAPAN\s*KITA|RS\s*KANKER\s*DHARMAIS|RS\s*PENYAKIT\s*INFEKSI|RSPI\s*PROF|RS\s*OTAK|RS\s*PENGAYOMAN|RS\s*ADHYAKSA)\b/i;

function sanitizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 6 || /^0+$/.test(digits)) return null;
  return cleaned;
}

export interface ParsedDinkesHospital {
  nama: string;
  kategori: RsKategori;
  telepon: string | null;
  alamat: string | null;
  keterangan: string;
  lat: number;
  lng: number;
  is_valid_coord: true;
  pemilik: string;
  tipe: string;
}

export interface RejectedHospitalItem {
  nama: string;
  pemilik: string;
  rawLat: string;
  rawLng: string;
  reason: string;
}

export interface DinkesRsSyncResult {
  rows: ParsedDinkesHospital[];
  stats: {
    totalParsed: number;
    validCount: number;
    rsPemerintah: number;
    rsSwasta: number;
    rejectedCount: number;
    rejectedItems: RejectedHospitalItem[];
    samples: Array<{
      nama: string;
      kategori: RsKategori;
      lat: number;
      lng: number;
      telepon: string | null;
    }>;
  };
}

function parseCoordNumber(raw: string): number {
  const cleaned = raw.replace(/\s+/g, "").replace(",", ".");
  return Number.parseFloat(cleaned);
}

function getTipeFromIconUrl(url: string): string {
  if (url.includes("kuning.png")) return "Tipe A";
  if (url.includes("biru.png")) return "Tipe B";
  if (url.includes("merah.png")) return "Tipe C";
  if (url.includes("hijau.png")) return "Tipe D";
  return "RS";
}

function isWithinDkiJakarta(
  lat: number,
  lng: number,
  nama: string
): { valid: boolean; reason?: string } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, reason: "Koordinat bukan angka desimal valid" };
  }
  if (lat < -6.4 || lat > -5.5 || lng < 106.45 || lng > 107.0) {
    return {
      valid: false,
      reason: `Di luar bounding box resmi DKI Jakarta (${lat}, ${lng})`,
    };
  }

  // Titik di utara garis pantai daratan Jakarta (lat > -6.08) hanya diperbolehkan
  // untuk RSUD Kepulauan Seribu di Pulau Pramuka (~ -5.7448, 106.6134).
  if (lat > -6.08) {
    const isKepSeribu =
      /kepulauan\s*seribu/i.test(nama) &&
      Math.abs(lat - -5.7448) < 0.08 &&
      Math.abs(lng - 106.6134) < 0.08;
    if (!isKepSeribu) {
      return {
        valid: false,
        reason: `Titik jatuh di perairan utara Jakarta (${lat}, ${lng})`,
      };
    }
  }

  return { valid: true };
}

function extractInlinePhone(text: string): string | null {
  const match = text.match(/(?:021|08\d{2}|\+62)[-\s.\d]{6,15}/);
  if (!match) return null;
  return sanitizePhone(match[0]);
}

export async function fetchAndValidateDinkesRs(): Promise<DinkesRsSyncResult> {
  const rawCandidates: Array<{
    nama: string;
    kategori: RsKategori;
    pemilik: string;
    tipe: string;
    telepon: string | null;
    alamat: string | null;
    website: string | null;
    rawLat: string;
    rawLng: string;
    lat: number;
    lng: number;
  }> = [];

  const rejectedItems: RejectedHospitalItem[] = [];
  const seenNames = new Set<string>();
  let totalParsed = 0;

  // Fetch per kepemilikan resmi Dinkes secara paralel
  const responses = await Promise.all(
    OWNER_SOURCES.map(async (src) => {
      const url = `https://dinkes.jakarta.go.id/map/maprumahsakit/?pemilik_rs=${encodeURIComponent(
        src.pemilik
      )}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; PK3D-PetaRisiko/1.0; +https://jakarta-officer-tracker.vercel.app)",
          },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} dari Dinkes (${src.pemilik})`);
        }
        const html = await res.text();
        return { src, html };
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const blockRegex =
    /iconUrl:\s*"([^"]+)"[\s\S]*?L\.marker\(\[`([^`]+)`,\s*`([^`]+)`\][\s\S]*?bindPopup\(`<h2>([\s\S]*?)<\/h2>\.?<h4>([\s\S]*?)`\)/g;

  for (const { src, html } of responses) {
    for (const m of html.matchAll(blockRegex)) {
      totalParsed++;
      const iconUrl = m[1].trim();
      const rawLat = m[2].trim();
      const rawLng = m[3].trim();
      const nama = m[4].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const rawPopupBody = m[5];

      if (!nama) {
        rejectedItems.push({
          nama: "(Tanpa Nama)",
          pemilik: src.pemilik,
          rawLat,
          rawLng,
          reason: "Nama rumah sakit kosong",
        });
        continue;
      }

      const normKey = normalizeHospitalNameKey(nama);
      if (seenNames.has(normKey)) {
        continue; // Deduplikasi nama RS yang sama
      }

      const lat = parseCoordNumber(rawLat);
      const lng = parseCoordNumber(rawLng);
      const check = isWithinDkiJakarta(lat, lng, nama);
      if (!check.valid) {
        rejectedItems.push({
          nama,
          pemilik: src.pemilik,
          rawLat,
          rawLng,
          reason: check.reason ?? "Koordinat tidak valid",
        });
        continue;
      }

      const websiteMatch = rawPopupBody.match(/href=['"]([^'"]+)['"]/i);
      const website = websiteMatch ? websiteMatch[1].trim() : null;

      const alamat = rawPopupBody
        .split(/<br\s*\/?>/i)[0]
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const inlinePhone = extractInlinePhone(rawPopupBody);
      const telepon = inlinePhone ?? sanitizePhone(lookupHospitalPhone(nama));

      const kategori: RsKategori =
        src.kategori === "rs_pemerintah" || GOV_HOSPITAL_NAME_REGEX.test(nama)
          ? "rs_pemerintah"
          : "rs_swasta";

      seenNames.add(normKey);
      rawCandidates.push({
        nama,
        kategori,
        pemilik: src.pemilik,
        tipe: getTipeFromIconUrl(iconUrl),
        telepon,
        alamat: alamat || null,
        website,
        rawLat,
        rawLng,
        lat,
        lng,
      });
    }
  }

  // Deteksi koordinat placeholder kembar massal (>= 3 RS di koordinat 4-desimal yang sama)
  const coordFrequency = new Map<string, number>();
  for (const item of rawCandidates) {
    const key = `${item.lat.toFixed(4)},${item.lng.toFixed(4)}`;
    coordFrequency.set(key, (coordFrequency.get(key) ?? 0) + 1);
  }

  const rows: ParsedDinkesHospital[] = [];
  for (const item of rawCandidates) {
    const key = `${item.lat.toFixed(4)},${item.lng.toFixed(4)}`;
    const freq = coordFrequency.get(key) ?? 0;
    if (freq >= 3) {
      rejectedItems.push({
        nama: item.nama,
        pemilik: item.pemilik,
        rawLat: item.rawLat,
        rawLng: item.rawLng,
        reason: `Koordinat placeholder kembar massal (${freq} RS di titik ${key})`,
      });
      continue;
    }

    const ketParts = [`Sumber: Dinkes DKI (${item.pemilik})`, item.tipe];
    if (item.website && item.website !== "-" && item.website !== "http://") {
      ketParts.push(item.website);
    }

    rows.push({
      nama: item.nama,
      kategori: item.kategori,
      telepon: item.telepon,
      alamat: item.alamat,
      keterangan: ketParts.join(" • "),
      lat: item.lat,
      lng: item.lng,
      is_valid_coord: true,
      pemilik: item.pemilik,
      tipe: item.tipe,
    });
  }

  const rsPemerintah = rows.filter((r) => r.kategori === "rs_pemerintah").length;
  const rsSwasta = rows.filter((r) => r.kategori === "rs_swasta").length;

  const sampleMatcher =
    /Cipto|Tarakan|Pasar Minggu|RSUD Koja|Cengkareng|Kepulauan Seribu/i;
  const samples = rows
    .filter((r) => sampleMatcher.test(r.nama))
    .map((r) => ({
      nama: r.nama,
      kategori: r.kategori,
      lat: r.lat,
      lng: r.lng,
      telepon: r.telepon,
    }));

  return {
    rows,
    stats: {
      totalParsed,
      validCount: rows.length,
      rsPemerintah,
      rsSwasta,
      rejectedCount: rejectedItems.length,
      rejectedItems,
      samples,
    },
  };
}
