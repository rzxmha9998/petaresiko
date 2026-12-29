import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

type PkmKategori = "puskesmas" | "pustu";

interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface RawPoint {
  nama: string;
  kategori: PkmKategori;
  telepon: string | null;
  alamat: string | null;
  keterangan: string;
  lat: number;
  lng: number;
  isWay: boolean;
  source: "osm" | "dinkes";
}

const DKI_BBOX = "-6.375,106.68,-5.55,106.98";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

// 44 Kecamatan resmi Provinsi DKI Jakarta (normalisasi huruf kecil tanpa spasi)
const DKI_KECAMATAN_KEYS = new Set([
  "cakung",
  "cempakaputih",
  "cengkareng",
  "cilandak",
  "cilincing",
  "cipayung",
  "ciracas",
  "durensawit",
  "gambir",
  "grogolpetamburan",
  "jagakarsa",
  "jatinegara",
  "joharbaru",
  "kalideres",
  "kebayoranbaru",
  "kebayoranlama",
  "kebonjeruk",
  "kelapagading",
  "kemayoran",
  "kembangan",
  "kepulauanseribuselatan",
  "kepseribuselatan",
  "kepulauanseribuutara",
  "koja",
  "kramatjati",
  "makasar",
  "mampangprapatan",
  "matraman",
  "menteng",
  "pademangan",
  "palmerah",
  "pancoran",
  "pasarminggu",
  "pasarrebo",
  "penjaringan",
  "pesanggrahan",
  "pulogadung",
  "sawahbesar",
  "senen",
  "setiabudi",
  "tamansari",
  "tambora",
  "tanahabang",
  "tanjungpriok",
  "tebet",
]);

function normalizeName(s: string): string {
  return s
    .toUpperCase()
    .replace(/\bUPTD\b/g, "")
    .replace(/\bPUSKESMAS\b/g, "PKM")
    .replace(/\bPUSTU\b/g, "PKMKEL")
    .replace(/\bPEMBANTU\b/g, "KEL")
    .replace(/\bKELURAHAN\b/g, "KEL")
    .replace(/\bKECAMATAN\b/g, "KEC")
    .replace(/\bKEC\b/g, "KEC")
    .replace(/\bKEL\b/g, "KEL")
    .replace(/[^A-Z0-9]/g, "");
}

function normalizePlaceOnly(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b(puskesmas|pustu|pkm|kecamatan|kec\.?|kelurahan|kel\.?|pembantu|pemprov\s*dki\s*jakarta|dan\s*rumah\s*bersalin)\b/gi, "")
    .replace(/[^a-z0-9]/g, "");
}

function sanitizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 6 || /^0+$/.test(digits)) return null;
  return cleaned;
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function isPlaceholderOrOutOfBounds(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
  if (lat < -6.4 || lat > -5.5 || lng < 106.45 || lng > 107.0) return true;
  // Tolak titik placeholder massal (-6.1718xx, 106.8103xx)
  if (Math.abs(lat - -6.1718) < 0.0005 && Math.abs(lng - 106.8103) < 0.0005) {
    return true;
  }
  return false;
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isInsidePolygon(
  lat: number,
  lng: number,
  geometry: { type: string; coordinates: unknown }
): boolean {
  if (geometry.type === "Polygon") {
    const coords = geometry.coordinates as number[][][];
    if (!pointInRing(lng, lat, coords[0])) return false;
    for (let h = 1; h < coords.length; h++) {
      if (pointInRing(lng, lat, coords[h])) return false;
    }
    return true;
  }
  if (geometry.type === "MultiPolygon") {
    const polys = geometry.coordinates as number[][][][];
    return polys.some((poly) => {
      if (!pointInRing(lng, lat, poly[0])) return false;
      for (let h = 1; h < poly.length; h++) {
        if (pointInRing(lng, lat, poly[h])) return false;
      }
      return true;
    });
  }
  return false;
}

async function fetchDkiBoundaryPolygon(): Promise<{
  type: string;
  coordinates: unknown;
} | null> {
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?state=Daerah%20Khusus%20Ibukota%20Jakarta&country=Indonesia&format=geojson&polygon_geojson=1&limit=1";
    const res = await fetch(url, {
      headers: { "User-Agent": "PK3D-PetaRisiko/1.0" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      features?: Array<{ geometry?: { type: string; coordinates: unknown } }>;
    };
    return data.features?.[0]?.geometry ?? null;
  } catch {
    return null;
  }
}

async function fetchOsmPuskesmas(): Promise<OsmElement[]> {
  const query = `[out:json][timeout:35];
(
  node["name"~"Puskesmas|Pustu",i](${DKI_BBOX});
  way["name"~"Puskesmas|Pustu",i](${DKI_BBOX});
);
out center tags;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "PK3D-PetaRisiko/1.0",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) {
        console.warn(`Overpass ${endpoint} returned HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      if (!text.trim().startsWith("{")) {
        console.warn(`Overpass ${endpoint} returned non-JSON response`);
        continue;
      }
      const parsed = JSON.parse(text) as { elements?: OsmElement[] };
      if (Array.isArray(parsed.elements) && parsed.elements.length > 0) {
        console.log(
          `Fetched ${parsed.elements.length} raw OSM elements from ${endpoint}`
        );
        return parsed.elements;
      }
    } catch (err) {
      console.warn(
        `Overpass ${endpoint} error:`,
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback ke cache lokal jika Overpass sedang rate-limit saat testing berulang
  const cachedPath = "/tmp/osm_puskesmas.json";
  if (fs.existsSync(cachedPath)) {
    const parsed = JSON.parse(fs.readFileSync(cachedPath, "utf8")) as {
      elements?: OsmElement[];
    };
    if (Array.isArray(parsed.elements)) {
      console.log(
        `Using cached OSM file (${parsed.elements.length} elements) due to Overpass rate-limit.`
      );
      return parsed.elements;
    }
  }

  throw new Error("Semua endpoint Overpass API gagal diakses.");
}

function loadPhoneMapFromMasterHtml(): Map<string, string> {
  const htmlPath =
    "/home/antigravity/upload/a8235d2e-8cef-4b45-900f-55b89456b841/tb_m_faskes.html";
  const map = new Map<string, string>();
  if (!fs.existsSync(htmlPath)) return map;

  const html = fs.readFileSync(htmlPath, "utf8");
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;

  for (const trMatch of html.matchAll(trRegex)) {
    const tds = [...trMatch[1].matchAll(tdRegex)].map((m) =>
      m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    );
    if (tds.length < 2) continue;
    const nama = tds[0] || "";
    const telp = sanitizePhone(tds[1]);
    if (!nama || !telp) continue;
    const key = normalizeName(nama);
    if (key && !map.has(key)) map.set(key, telp);
  }
  return map;
}

async function fetchDinkesPkmSupplement(): Promise<
  Array<{ nama: string; alamat: string | null; lat: number; lng: number }>
> {
  try {
    const res = await fetch(
      "https://dinkes.jakarta.go.id/index.php/map/puskesmas",
      { headers: { "User-Agent": "PK3D-PetaRisiko/1.0" } }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const blockRegex =
      /L\.marker\(\[\s*([\-0-9.]+)\s*,\s*([\-0-9.]+)\s*\]\)[\s\S]*?bindPopup\(`<h2>([\s\S]*?)<\/h2>\.?([\s\S]*?)`\)/g;
    const items: Array<{
      nama: string;
      alamat: string | null;
      lat: number;
      lng: number;
    }> = [];
    for (const m of html.matchAll(blockRegex)) {
      let lat = Number.parseFloat(m[1].trim());
      let lng = Number.parseFloat(m[2].trim());
      if (lat > 100 && lat < 115 && lng < 0 && lng > -10) {
        [lat, lng] = [lng, lat];
      }
      if (lat < -1000) lat /= 1_000_000;
      const nama = m[3].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const alamat = m[4]
        .split(/<br\s*\/?>/i)[0]
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!isPlaceholderOrOutOfBounds(lat, lng)) {
        items.push({ nama, alamat: alamat || null, lat, lng });
      }
    }
    return items;
  } catch {
    return [];
  }
}

function classifyKategori(nama: string, hasExplicitKecamatanCenter: Set<string>): PkmKategori {
  const lower = nama.toLowerCase();
  if (
    /\b(pustu|pembantu|kelurahan|kel\.?|pkm\s*kel|rusun|rusunawa|rumah\s*bersalin)\b/i.test(
      lower
    ) &&
    !/^puskesmas\s+kec(amatan)?\.?\s+[a-z\s]+(\s+dan\s+rumah\s*bersalin)?$/i.test(
      lower
    )
  ) {
    return "pustu";
  }

  // Sub-unit khusus di dalam kecamatan yang sudah punya Puskesmas Kecamatan utama
  if (/\b(kramat\s*baru)\b/i.test(lower)) {
    return "pustu";
  }

  // Eksplisit Puskesmas Kecamatan / Kec. (bukan unit II/sub-pos)
  if (/\bkec(amatan)?\.?\b/i.test(lower) && !/\b(kelurahan|kel\.|ii|2)\b/i.test(lower)) {
    return "puskesmas";
  }

  // Jika namanya "Puskesmas <NamaKecamatan>" dan belum ada Puskesmas Kecamatan terpisah
  const placeKey = normalizePlaceOnly(nama);
  if (
    DKI_KECAMATAN_KEYS.has(placeKey) &&
    !hasExplicitKecamatanCenter.has(placeKey) &&
    !/\b(i|ii|iii|1|2|3|01|02|03)\b/i.test(lower)
  ) {
    return "puskesmas";
  }

  return "pustu";
}

function sqlStr(val: string | null | undefined): string {
  if (val == null || val === "") return "null";
  return `'${val.replace(/'/g, "''")}'`;
}

async function main() {
  const shouldApply = process.argv.includes("--apply");

  const [osmElements, dkiPoly, dinkesItems] = await Promise.all([
    fetchOsmPuskesmas(),
    fetchDkiBoundaryPolygon(),
    fetchDinkesPkmSupplement(),
  ]);
  const phoneMap = loadPhoneMapFromMasterHtml();

  const dinkesByNorm = new Map(
    dinkesItems.map((d) => [normalizeName(d.nama), d])
  );

  // Filter elemen OSM yang valid secara tag kesehatan dan berada di dalam poligon DKI Jakarta
  const healthOsm = osmElements.filter((el) => {
    const t = el.tags ?? {};
    const isHealth = Boolean(
      t.amenity ||
        t.healthcare ||
        t.building === "hospital" ||
        t.building === "clinic" ||
        t.office === "government"
    );
    const notRoad =
      !t.highway && !t.route && !t.railway && !t.public_transport && !t.landuse;
    return notRoad && (isHealth || /^(puskesmas|pustu|pkm)/i.test(t.name ?? ""));
  });

  const osmCandidates: Array<{
    nama: string;
    lat: number;
    lng: number;
    alamat: string | null;
    telepon: string | null;
    isWay: boolean;
  }> = [];

  for (const el of healthOsm) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const nama = (el.tags?.name ?? "").replace(/\s+/g, " ").trim();
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !nama ||
      isPlaceholderOrOutOfBounds(lat, lng)
    ) {
      continue;
    }

    // Tolak titik di luar DKI Jakarta (Bekasi/Depok/Tangerang/Bogor) memakai poligon resmi DKI
    if (dkiPoly) {
      const inMainland = isInsidePolygon(lat, lng, dkiPoly);
      const isKepSeribu =
        lat >= -6.05 &&
        lat <= -5.5 &&
        lng >= 106.45 &&
        lng <= 106.75 &&
        /pulau|kep\.?\s*seribu|kepulauan\s*seribu/i.test(nama);
      if (!inMainland && !isKepSeribu) {
        continue;
      }
    }

    const t = el.tags ?? {};
    const osmAddr = [
      t["addr:full"],
      [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "),
      t["addr:subdistrict"],
      t["addr:district"],
      t["addr:city"],
    ]
      .filter(Boolean)
      .join(", ")
      .replace(/\s+/g, " ")
      .trim();

    const dinkesMatch = dinkesByNorm.get(normalizeName(nama));
    const alamat = osmAddr || dinkesMatch?.alamat || null;
    const telepon =
      sanitizePhone(t.phone ?? t["contact:phone"]) ??
      phoneMap.get(normalizeName(nama)) ??
      null;

    osmCandidates.push({
      nama,
      lat,
      lng,
      alamat,
      telepon,
      isWay: el.type === "way",
    });
  }

  // Deteksi Kecamatan yang sudah memiliki nama eksplisit "Puskesmas Kecamatan ..."
  const explicitKecKeys = new Set<string>();
  for (const c of osmCandidates) {
    if (/\bkec(amatan)?\.?\b/i.test(c.nama)) {
      explicitKecKeys.add(normalizePlaceOnly(c.nama));
    }
  }

  const combined: RawPoint[] = osmCandidates.map((c) => {
    const kategori = classifyKategori(c.nama, explicitKecKeys);
    const hasDinkes = dinkesByNorm.has(normalizeName(c.nama));
    return {
      nama: c.nama,
      kategori,
      telepon: c.telepon,
      alamat: c.alamat,
      keterangan: hasDinkes
        ? "Sumber: OpenStreetMap / Dinkes DKI"
        : "Sumber: OpenStreetMap (Overpass API)",
      lat: c.lat,
      lng: c.lng,
      isWay: c.isWay,
      source: "osm",
    };
  });

  // Lengkapi Puskesmas Kecamatan Kepulauan Seribu dari Dinkes (jika belum ada di OSM)
  for (const d of dinkesItems) {
    if (!/\bkec(amatan)?\.?\b/i.test(d.nama)) continue;
    const placeKey = normalizePlaceOnly(d.nama);
    const alreadyExists = combined.some(
      (x) =>
        normalizeName(x.nama) === normalizeName(d.nama) ||
        normalizePlaceOnly(x.nama) === placeKey
    );
    if (!alreadyExists && !isPlaceholderOrOutOfBounds(d.lat, d.lng)) {
      combined.push({
        nama: d.nama,
        kategori: "puskesmas",
        telepon: phoneMap.get(normalizeName(d.nama)) ?? null,
        alamat: d.alamat,
        keterangan: "Sumber: Dinkes DKI (Puskesmas Kecamatan)",
        lat: d.lat,
        lng: d.lng,
        isWay: false,
        source: "dinkes",
      });
    }
  }

  // Deduplikasi berdasarkan nama yang dinormalisasi dan kedekatan koordinat (< 100m),
  // prioritaskan way center OSM & data alamat/telepon paling lengkap.
  combined.sort((a, b) => {
    const scoreA =
      (a.isWay ? 4 : 0) + (a.alamat ? 2 : 0) + (a.telepon ? 1 : 0);
    const scoreB =
      (b.isWay ? 4 : 0) + (b.alamat ? 2 : 0) + (b.telepon ? 1 : 0);
    return scoreB - scoreA;
  });

  const finalRows: RawPoint[] = [];
  for (const item of combined) {
    const normKey = normalizeName(item.nama);
    const placeKey = normalizePlaceOnly(item.nama);
    const duplicate = finalRows.find((existing) => {
      const sameNorm = normalizeName(existing.nama) === normKey;
      const existingPlace = normalizePlaceOnly(existing.nama);
      const samePlace =
        placeKey.length > 0 &&
        (existingPlace === placeKey ||
          (existingPlace === "mampangprapatan" && placeKey === "mampang") ||
          (existingPlace === "mampang" && placeKey === "mampangprapatan"));
      const dist = haversineMeters(existing, item);
      if (
        existing.kategori === "puskesmas" &&
        item.kategori === "puskesmas" &&
        (sameNorm || samePlace)
      ) {
        return true;
      }
      if (sameNorm && dist < 100) return true;
      if (samePlace && dist < 100 && existing.kategori === item.kategori) return true;
      // Hindari node generik seperti "Puskesmas 1" menumpuk di gedung yang sama (< 60m)
      if (/^puskesmas\s*\d*$/i.test(item.nama) && dist < 60) return true;
      return false;
    });
    if (!duplicate) {
      finalRows.push(item);
    }
  }

  const pkmRows = finalRows.filter((r) => r.kategori === "puskesmas");
  const pustuRows = finalRows.filter((r) => r.kategori === "pustu");

  console.log(
    `Total akurat siap simpan: ${finalRows.length} (puskesmas: ${pkmRows.length}, pustu: ${pustuRows.length})`
  );

  const sampleMatcher =
    /Kecamatan (Gambir|Tebet|Kebon Jeruk|Tanjung Priok|Cakung)/i;
  console.log("Contoh 5 Puskesmas Kecamatan utama:");
  for (const s of pkmRows.filter((r) => sampleMatcher.test(r.nama))) {
    console.log(
      ` - ${s.nama} [${s.kategori}]: ${s.lat}, ${s.lng} (${s.alamat ?? "-"})`
    );
  }

  const valuesSql = finalRows
    .map(
      (r) =>
        `(${sqlStr(r.nama)}, ${sqlStr(r.kategori)}, ${sqlStr(r.telepon)}, ${sqlStr(
          r.alamat
        )}, ${sqlStr(r.keterangan)}, ${r.lat}, ${r.lng}, true, null)`
    )
    .join(",\n");

  const sql = `-- Accurate Puskesmas & Pustu data from OpenStreetMap (Overpass API) + Dinkes DKI cross-check
-- Pertahankan RS Pemerintah, RS Swasta, dan plotingan manual admin (created_by IS NOT NULL)
delete from public.titik_rujukan
where kategori in ('puskesmas', 'pustu')
  and created_by is null;

insert into public.titik_rujukan (nama, kategori, telepon, alamat, keterangan, lat, lng, is_valid_coord, created_by)
values
${valuesSql};
`;

  const outPath = path.join(
    process.cwd(),
    "supabase/seeds/titik_rujukan_puskesmas_accurate.sql"
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");
  console.log(`Wrote ${outPath} (${(sql.length / 1024).toFixed(1)} KB)`);

  if (shouldApply) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      throw new Error(
        "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for --apply."
      );
    }
    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { error: delErr } = await adminClient
      .from("titik_rujukan")
      .delete()
      .in("kategori", ["puskesmas", "pustu"])
      .is("created_by", null);
    if (delErr) throw delErr;

    const { error: insErr } = await adminClient.from("titik_rujukan").insert(
      finalRows.map((r) => ({
        nama: r.nama,
        kategori: r.kategori,
        telepon: r.telepon,
        alamat: r.alamat,
        keterangan: r.keterangan,
        lat: r.lat,
        lng: r.lng,
        is_valid_coord: true,
        created_by: null,
      }))
    );
    if (insErr) throw insErr;
    console.log("Applied accurate Puskesmas & Pustu data directly to Supabase.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
