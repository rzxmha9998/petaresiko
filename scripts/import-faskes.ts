import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

type Kategori =
  | "rs_pemerintah"
  | "rs_swasta"
  | "puskesmas"
  | "klinik"
  | "posko"
  | "lainnya";

interface CleanedFaskes {
  nama: string;
  kategori: Kategori;
  telepon: string | null;
  alamat: string | null;
  keterangan: string | null;
  lat: number;
  lng: number;
  is_valid_coord: boolean;
}

const SKIP_KEYWORDS = [
  "TKP",
  "KEDIAMAN",
  "PANTI ASUHAN",
  "PANTI SOSIAL",
  "PANTI JOMPO",
  "DERMAGA MARINA",
  "BANDARA ",
];

const PEMERINTAH_KEYWORDS = [
  "RSUD",
  "RSUP",
  "RSCM",
  "RSPAD",
  "RS POLRI",
  "BHAYANGKARA",
  "RSAL",
  "RSAU",
  "RSPPN",
  "RSPAU",
  "RSU KABUPATEN",
  "RS UNIVERSITAS",
  "PUSDIKKES",
  "RSKO",
  "RSK DUREN SAWIT",
];

const SWASTA_KEYWORDS = [
  "RS ",
  "RS.",
  "RSIA",
  "RSB",
  "RSU ",
  "HOSPITAL",
  "RSIJ",
  "RS ISLAM",
  "RUMAH SAKIT",
  "RSKB",
];

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPhone(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (!digitsOnly || /^0+$/.test(digitsOnly) || digitsOnly.length < 4) {
    return null;
  }
  return cleaned;
}

function shouldSkipRow(namaUpper: string): boolean {
  return SKIP_KEYWORDS.some((kw) => namaUpper.includes(kw));
}

function classifyKategori(nama: string): Kategori {
  const upper = nama.toUpperCase();
  if (PEMERINTAH_KEYWORDS.some((kw) => upper.includes(kw))) {
    return "rs_pemerintah";
  }
  if (SWASTA_KEYWORDS.some((kw) => upper.includes(kw))) {
    return "rs_swasta";
  }
  if (upper.includes("PUSKESMAS") || /\bPKM\b/.test(upper)) {
    return "puskesmas";
  }
  if (upper.includes("KLINIK")) {
    return "klinik";
  }
  if (
    upper.includes("POS KESEHATAN") ||
    upper.includes("SATPELKES") ||
    upper.includes("PPKP")
  ) {
    return "posko";
  }
  return "lainnya";
}

function parseSingleCoord(raw: string): number | null {
  let s = raw.trim();
  if (!s) return null;
  s = s.replace(/^!4d/i, "").replace(/,\d{1,3}$/, "").trim();
  // Jika ada spasi/teks tambahan, ambil token angka pertama
  const match = s.match(/-?\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const num = Number(match[0].replace(",", "."));
  return Number.isFinite(num) ? num : null;
}

function cleanCoordinates(
  rawLat: string,
  rawLng: string
): { lat: number; lng: number; isValid: boolean } {
  let lat = parseSingleCoord(rawLat);
  let lng = parseSingleCoord(rawLng);

  if (lat === null || lng === null) {
    return { lat: 0, lng: 0, isValid: false };
  }

  // Perbaiki lat/lng tertukar
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    const tmp = lat;
    lat = lng;
    lng = tmp;
  }

  // Perbaiki tanda minus yang hilang untuk latitude Jabodetabek
  if (lat >= 5.5 && lat <= 6.8) {
    lat = -lat;
  }

  // Cek rentang Jabodetabek
  const inBounds =
    lat >= -6.8 && lat <= -5.5 && lng >= 106.4 && lng <= 107.6;
  if (!inBounds) {
    return { lat: 0, lng: 0, isValid: false };
  }

  // Cek klaster koordinat placeholder duplikat (~ -6.1718, 106.8103)
  const isPlaceholder =
    Math.abs(lat - -6.1718) < 0.0006 && Math.abs(lng - 106.8103) < 0.0006;
  if (isPlaceholder) {
    return { lat, lng, isValid: false };
  }

  return {
    lat: Number(lat.toFixed(7)),
    lng: Number(lng.toFixed(7)),
    isValid: true,
  };
}

function scoreRecord(item: CleanedFaskes): number {
  let score = 0;
  if (item.is_valid_coord) score += 100;
  if (item.alamat && item.alamat.length > 5) score += 20 + Math.min(20, item.alamat.length / 5);
  if (item.telepon) score += 10;
  return score;
}

function parseHtmlRows(html: string): CleanedFaskes[] {
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;

  const deduped = new Map<string, CleanedFaskes>();
  let skippedNonFaskes = 0;
  let totalRows = 0;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      cells.push(decodeHtml(cellMatch[1]));
    }
    if (cells.length < 5) continue;
    totalRows += 1;

    const [rawNama, rawTelp, rawLng, rawLat, rawAlamat] = cells;
    const nama = rawNama.replace(/\s+/g, " ").trim();
    if (!nama) continue;

    if (shouldSkipRow(nama.toUpperCase())) {
      skippedNonFaskes += 1;
      continue;
    }

    const { lat, lng, isValid } = cleanCoordinates(rawLat, rawLng);
    const telepon = cleanPhone(rawTelp);
    const alamat = rawAlamat.replace(/\s+/g, " ").trim() || null;
    const kategori = classifyKategori(nama);

    const record: CleanedFaskes = {
      nama,
      kategori,
      telepon,
      alamat,
      keterangan: isValid
        ? "Data master faskes terverifikasi"
        : "Koordinat perlu verifikasi manual",
      lat,
      lng,
      is_valid_coord: isValid,
    };

    const key = nama.toLowerCase();
    const existing = deduped.get(key);
    if (!existing || scoreRecord(record) > scoreRecord(existing)) {
      deduped.set(key, record);
    }
  }

  const results = Array.from(deduped.values());
  const validCount = results.filter((r) => r.is_valid_coord).length;
  console.log(
    `Parsed ${totalRows} rows -> skipped ${skippedNonFaskes} non-faskes -> ${results.length} unique faskes (${validCount} valid coords, ${results.length - validCount} invalid/placeholder)`
  );
  return results;
}

function sqlEscape(val: string | null): string {
  if (val === null) return "null";
  return `'${val.replace(/'/g, "''")}'`;
}

async function main() {
  const inputPath =
    process.argv[2] ??
    "/home/antigravity/upload/a8235d2e-8cef-4b45-900f-55b89456b841/tb_m_faskes.html";
  const html = fs.readFileSync(inputPath, "utf-8");
  const records = parseHtmlRows(html);

  // Tulis juga file SQL seed agar bisa dijalankan langsung atau di-review
  const outSqlPath = path.join(
    process.cwd(),
    "supabase/seeds/titik_rujukan_seed.sql"
  );
  fs.mkdirSync(path.dirname(outSqlPath), { recursive: true });
  const valuesSql = records
    .map(
      (r) =>
        `(${sqlEscape(r.nama)}, ${sqlEscape(r.kategori)}, ${sqlEscape(r.telepon)}, ${sqlEscape(r.alamat)}, ${sqlEscape(r.keterangan)}, ${r.lat}, ${r.lng}, ${r.is_valid_coord})`
    )
    .join(",\n");
  fs.writeFileSync(
    outSqlPath,
    `insert into public.titik_rujukan (nama, kategori, telepon, alamat, keterangan, lat, lng, is_valid_coord)\nvalues\n${valuesSql};\n`,
    "utf-8"
  );
  console.log(`Wrote SQL seed to ${outSqlPath}`);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const batchSize = 200;
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      const { error } = await supabase.from("titik_rujukan").insert(batch);
      if (error) {
        throw new Error(`Batch ${i} failed: ${error.message}`);
      }
    }
    console.log(`Inserted ${records.length} records into Supabase titik_rujukan.`);
  } else {
    console.log(
      "SUPABASE_SERVICE_ROLE_KEY not set in env; skipping direct API insert (use generated SQL seed)."
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
