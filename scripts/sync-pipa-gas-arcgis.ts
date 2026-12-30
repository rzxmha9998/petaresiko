import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

type TekananPipaGas = "tinggi" | "menengah" | "rendah";

interface GasPipelineRow {
  nama_jalur: string;
  operator: string;
  tekanan: TekananPipaGas;
  diameter: string | null;
  keterangan: string;
  coordinates: [number, number][];
}

// Bounding box DKI Jakarta & sekitarnya (WGS84 / EPSG:4326)
const DKI_BBOX = {
  xmin: 106.685,
  ymin: -6.375,
  xmax: 106.975,
  ymax: -6.07,
};

// Item ArcGIS Online historis (DEN 2015) + layanan aktif resmi Kementerian ESDM One Map
const LEGACY_ARCGIS_ITEM_URL =
  "https://www.arcgis.com/sharing/rest/content/items/7d69401b83d1496287053ebdbbbcb1d8?f=json";

const ESDM_SERVICES = {
  transmisi:
    "https://geoportal.esdm.go.id/gis3/rest/services/PPI/Pipa_Transmisi_Gas_Bumi/MapServer/0",
  infraGas:
    "https://geoportal.esdm.go.id/gis3/rest/services/DMBS/Infrastruktur_Pipa_Gas_Bumi/MapServer/0",
  hidrokarbon:
    "https://geoportal.esdm.go.id/gis3/rest/services/DMBS/Pipa_Hidrokarbon/MapServer/0",
  distribusi:
    "https://geoportal.esdm.go.id/gis3/rest/services/PPI/Pipa_Distribusi_Gas_Bumi/MapServer/0",
};

const SOURCE_MARKER = "Sumber: ESDM One Map Indonesia";

function loadLocalEnv(): void {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) {
      process.env[k] = v;
    }
  }
}

function isValidJakartaPoint(pt: unknown): pt is [number, number] {
  if (!Array.isArray(pt) || pt.length < 2) return false;
  const lng = Number(pt[0]);
  const lat = Number(pt[1]);
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= 106.4 &&
    lng <= 107.3 &&
    lat >= -6.6 &&
    lat <= -5.8
  );
}

function hasVertexInsideDki(coords: [number, number][]): boolean {
  return coords.some(
    ([lng, lat]) =>
      lng >= DKI_BBOX.xmin &&
      lng <= DKI_BBOX.xmax &&
      lat >= DKI_BBOX.ymin &&
      lat <= DKI_BBOX.ymax
  );
}

function sanitizeLine(rawCoords: unknown[]): [number, number][] {
  const out: [number, number][] = [];
  for (const pt of rawCoords) {
    if (!isValidJakartaPoint(pt)) continue;
    const lng = Number(Number(pt[0]).toFixed(6));
    const lat = Number(Number(pt[1]).toFixed(6));
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev[0] - lng) < 1e-7 && Math.abs(prev[1] - lat) < 1e-7) {
      continue;
    }
    out.push([lng, lat]);
  }
  return out;
}

function coordSignature(coords: [number, number][]): string {
  const first = coords[0];
  const last = coords[coords.length - 1];
  const a = `${first[0].toFixed(5)},${first[1].toFixed(5)}`;
  const b = `${last[0].toFixed(5)},${last[1].toFixed(5)}`;
  return a <= b ? `${a}|${b}|${coords.length}` : `${b}|${a}|${coords.length}`;
}

interface ParsedArcGisFeature {
  properties: Record<string, unknown>;
  parts: [number, number][][];
}

async function queryArcGisLayer(
  layerUrl: string,
  where = "1=1"
): Promise<ParsedArcGisFeature[]> {
  const results: ParsedArcGisFeature[] = [];
  const pageSize = 500;
  let offset = 0;
  let useEsriJsonFallback = false;

  while (true) {
    const params = new URLSearchParams({
      where,
      geometry: `${DKI_BBOX.xmin},${DKI_BBOX.ymin},${DKI_BBOX.xmax},${DKI_BBOX.ymax}`,
      geometryType: "esriGeometryEnvelope",
      inSR: "4326",
      outSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: "*",
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      f: useEsriJsonFallback ? "json" : "geojson",
    });

    const resp = await fetch(`${layerUrl}/query?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });

    if (!resp.ok) {
      if (!useEsriJsonFallback) {
        useEsriJsonFallback = true;
        continue;
      }
      throw new Error(`HTTP ${resp.status} dari ${layerUrl}`);
    }

    const json = (await resp.json()) as Record<string, unknown>;
    if (json.error && !useEsriJsonFallback) {
      useEsriJsonFallback = true;
      continue;
    }
    if (json.error) {
      throw new Error(`ArcGIS error pada ${layerUrl}: ${JSON.stringify(json.error)}`);
    }

    const features = (json.features as Record<string, unknown>[] | undefined) ?? [];
    if (features.length === 0) break;

    for (const feat of features) {
      if (!useEsriJsonFallback) {
        const geom = feat.geometry as
          | { type?: string; coordinates?: unknown }
          | undefined;
        const props = (feat.properties as Record<string, unknown> | undefined) ?? {};
        if (!geom || !geom.coordinates) continue;

        const parts: [number, number][][] = [];
        if (geom.type === "LineString" && Array.isArray(geom.coordinates)) {
          const line = sanitizeLine(geom.coordinates);
          if (line.length >= 2) parts.push(line);
        } else if (
          geom.type === "MultiLineString" &&
          Array.isArray(geom.coordinates)
        ) {
          for (const rawPart of geom.coordinates) {
            if (!Array.isArray(rawPart)) continue;
            const line = sanitizeLine(rawPart);
            if (line.length >= 2) parts.push(line);
          }
        }
        if (parts.length > 0) {
          results.push({ properties: props, parts });
        }
      } else {
        const geom = feat.geometry as { paths?: unknown[][] } | undefined;
        const attrs = (feat.attributes as Record<string, unknown> | undefined) ?? {};
        if (!geom?.paths || !Array.isArray(geom.paths)) continue;
        const parts: [number, number][][] = [];
        for (const rawPath of geom.paths) {
          if (!Array.isArray(rawPath)) continue;
          const line = sanitizeLine(rawPath);
          if (line.length >= 2) parts.push(line);
        }
        if (parts.length > 0) {
          results.push({ properties: attrs, parts });
        }
      }
    }

    const exceeded = Boolean(json.exceededTransferLimit);
    if (!exceeded && features.length < pageSize) {
      break;
    }
    offset += features.length;
  }

  return results;
}

function classifyPressureFromAttributes(
  diameterRaw: string | null,
  remarkOrType: string
): TekananPipaGas {
  const lower = remarkOrType.toLowerCase();
  if (lower.includes("transmisi") || lower.includes("open access") || lower.includes("fsru")) {
    return "tinggi";
  }
  if (diameterRaw) {
    const nums = diameterRaw.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    const maxInch = nums.length > 0 ? Math.max(...nums) : 0;
    if (maxInch >= 16 && !diameterRaw.toLowerCase().includes("mm")) {
      return "tinggi";
    }
    if (maxInch > 0 && maxInch <= 2) {
      return "rendah";
    }
  }
  return "menengah";
}

function sqlStr(val: string | null): string {
  if (val === null) return "null";
  return `'${val.replaceAll("'", "''")}'`;
}

async function checkLegacyDenEndpoint(): Promise<void> {
  try {
    const res = await fetch(LEGACY_ARCGIS_ITEM_URL);
    if (!res.ok) {
      console.log(`Metadata item DEN HTTP ${res.status}`);
      return;
    }
    const meta = (await res.json()) as { url?: string; title?: string };
    console.log(`Item ArcGIS referensi (${meta.title ?? "-"}): ${meta.url ?? "-"}`);
    if (meta.url) {
      try {
        const probe = await fetch(`${meta.url}?f=json`, {
          signal: AbortSignal.timeout(5000),
        });
        console.log(`Probe endpoint DEN status: HTTP ${probe.status}`);
      } catch (err) {
        console.log(
          `Endpoint DEN (${meta.url}) offline (${err instanceof Error ? err.message : String(err)}), beralih ke layanan resmi aktif ESDM One Map.`
        );
      }
    }
  } catch (err) {
    console.log("Gagal cek item referensi DEN:", err);
  }
}

async function main(): Promise<void> {
  loadLocalEnv();
  const shouldApply = process.argv.includes("--apply");

  await checkLegacyDenEndpoint();

  const seenSigs = new Set<string>();
  const rows: GasPipelineRow[] = [];

  const pushPart = (
    coords: [number, number][],
    row: Omit<GasPipelineRow, "coordinates">
  ) => {
    if (coords.length < 2 || !hasVertexInsideDki(coords)) return;
    const s = coordSignature(coords);
    if (seenSigs.has(s)) return;
    seenSigs.add(s);
    rows.push({ ...row, coordinates: coords });
  };

  // 1. Pipa Transmisi Gas Bumi (PPI) yang melewati DKI Jakarta
  console.log(`Querying ${ESDM_SERVICES.transmisi} ...`);
  const transmisiFeatures = await queryArcGisLayer(ESDM_SERVICES.transmisi);
  for (const feat of transmisiFeatures) {
    const p = feat.properties;
    const propinsi = String(p.propinsi ?? "");
    const lokasi = String(p.lokasi ?? "");
    if (
      !propinsi.toLowerCase().includes("jakarta") &&
      !lokasi.toLowerCase().includes("jakarta")
    ) {
      continue;
    }
    const raName = String(p.ra_name ?? "").trim() || `Ruas Transmisi #${p.objectid_12 ?? "-"}`;
    const buName = String(p.bu_name ?? p.bu_initial ?? "PT Pertamina Gas / PGN").trim();
    const diameter = p.diameter ? String(p.diameter).trim() : null;
    const tipe = String(p.tipe_pipa ?? "Transmisi Open Access").trim();
    const kap = p.kap_desain ? `Kapasitas desain ${p.kap_desain} MMSCFD` : "";
    const detail = [
      `Tipe: ${tipe}`,
      p.ra_initial ? `Kode Ruas: ${p.ra_initial}` : "",
      lokasi ? `Wilayah: ${lokasi}` : "",
      kap,
      `${SOURCE_MARKER} (PPI Pipa Transmisi Gas Bumi)`,
    ]
      .filter(Boolean)
      .join(" • ");

    feat.parts.forEach((part, idx) => {
      pushPart(part, {
        nama_jalur:
          feat.parts.length > 1 ? `${raName} (Segmen ${idx + 1})` : raName,
        operator: buName,
        tekanan: "tinggi",
        diameter,
        keterangan: detail,
      });
    });
  }

  // 1b. Infrastruktur Pipa Suplai FSRU Jawa Barat - ORF Muara Karang (DMBS)
  console.log(`Querying ${ESDM_SERVICES.infraGas} (FSRU Muara Karang) ...`);
  const infraFeatures = await queryArcGisLayer(
    ESDM_SERVICES.infraGas,
    "namobj LIKE '%Muara Karang%'"
  );
  for (const feat of infraFeatures) {
    const p = feat.properties;
    const namobj = String(p.namobj ?? "Pipa Gas Muara Karang").trim();
    const kategori = String(p.kategori ?? "Distribusi").trim();
    const dim = p.dimmtr ? `${String(p.dimmtr).trim()}"` : null;
    feat.parts.forEach((part, idx) => {
      pushPart(part, {
        nama_jalur:
          feat.parts.length > 1 ? `${namobj} (Segmen ${idx + 1})` : namobj,
        operator: "Nusantara Regas / PGN",
        tekanan: "tinggi",
        diameter: dim,
        keterangan: `Kategori: ${kategori} • ${SOURCE_MARKER} (DMBS Infrastruktur Pipa Gas Bumi)`,
      });
    });
  }

  // 2. Pipa Hidrokarbon Khusus Gas Bumi (tiphco = 1) dengan Nama Ruas Jalan DKI Jakarta
  console.log(`Querying ${ESDM_SERVICES.hidrokarbon} (tiphco = 1) ...`);
  const hidroFeatures = await queryArcGisLayer(
    ESDM_SERVICES.hidrokarbon,
    "tiphco = 1"
  );
  for (const feat of hidroFeatures) {
    const p = feat.properties;
    const rawName = String(p.namobj ?? "").trim();
    const oid = p.objectid_1 ?? p.objectid ?? "";
    const nama =
      rawName && rawName.toLowerCase() !== "null"
        ? rawName
        : `Pipa Distribusi Gas Bumi #${oid}`;
    const remark = String(p.remark ?? "Dedicated Hilir").trim();
    const dimNum = p.dimmtr != null && Number(p.dimmtr) > 0 ? `${p.dimmtr}"` : null;
    const tekanan = classifyPressureFromAttributes(dimNum, remark);

    feat.parts.forEach((part, idx) => {
      pushPart(part, {
        nama_jalur: feat.parts.length > 1 ? `${nama} (#${idx + 1})` : nama,
        operator: "PT PGN Tbk / Hilir Migas",
        tekanan,
        diameter: dimNum,
        keterangan: `Segmen: ${remark} • DKI Jakarta • ${SOURCE_MARKER} (DMBS Pipa Hidrokarbon/Gas)`,
      });
    });
  }

  // 3. Pipa Distribusi Gas Bumi WJD DKI Jakarta (PPI - PT PGN Tbk)
  console.log(`Querying ${ESDM_SERVICES.distribusi} (WJD DKI Jakarta) ...`);
  const distFeatures = await queryArcGisLayer(
    ESDM_SERVICES.distribusi,
    "rn_name = 'WJD DKI Jakarta'"
  );
  let wjdSeq = 0;
  for (const feat of distFeatures) {
    const p = feat.properties;
    const rnName = String(p.rn_name ?? "WJD DKI Jakarta").trim();
    const buName = String(p.bu_name ?? "PT PGN Tbk").trim();
    const diameter = p.diameter ? String(p.diameter).trim() : '20 mm - 16"';
    const rnInitial = p.rn_initial ? String(p.rn_initial).trim() : "PGN-N-7";
    const tipe = String(p.tipe_pipa ?? "Distribusi (Niaga)").trim();
    const totalLengthKm = p.length ? `${p.length} km jaringan` : "";

    for (const part of feat.parts) {
      if (!hasVertexInsideDki(part)) continue;
      const sig = coordSignature(part);
      if (seenSigs.has(sig)) continue;
      wjdSeq += 1;
      seenSigs.add(sig);
      rows.push({
        nama_jalur: `${rnName} #${wjdSeq}`,
        operator: buName,
        tekanan: "menengah",
        diameter,
        keterangan: [
          `Tipe: ${tipe}`,
          `Kode Ruas: ${rnInitial}`,
          totalLengthKm,
          `${SOURCE_MARKER} (PPI Pipa Distribusi Gas Bumi)`,
        ]
          .filter(Boolean)
          .join(" • "),
        coordinates: part,
      });
    }
  }

  const countByPressure = rows.reduce(
    (acc, r) => {
      acc[r.tekanan] += 1;
      return acc;
    },
    { tinggi: 0, menengah: 0, rendah: 0 }
  );

  console.log(
    `\nTotal ruas pipa gas DKI Jakarta siap impor: ${rows.length} (Tinggi: ${countByPressure.tinggi}, Menengah: ${countByPressure.menengah}, Rendah: ${countByPressure.rendah})`
  );
  console.log("Contoh 5 ruas pertama:");
  for (const sample of rows.slice(0, 5)) {
    console.log(
      ` - ${sample.nama_jalur} | ${sample.operator} | ${sample.tekanan} | Ø ${sample.diameter ?? "-"} | ${sample.coordinates.length} titik`
    );
  }

  // Tulis SQL seed bersih (pertahankan data manual admin)
  const valuesSql = rows
    .map(
      (r) =>
        `(${sqlStr(r.nama_jalur)}, ${sqlStr(r.operator)}, ${sqlStr(r.tekanan)}, ${sqlStr(
          r.diameter
        )}, ${sqlStr(r.keterangan)}, '${JSON.stringify(r.coordinates).replaceAll("'", "''")}'::jsonb, null)`
    )
    .join(",\n");

  const sql = `-- Data Jalur Pipa Gas Bumi DKI Jakarta resmi dari ESDM One Map Indonesia
-- Layanan: PPI/Pipa_Transmisi_Gas_Bumi, PPI/Pipa_Distribusi_Gas_Bumi, DMBS/Infrastruktur_Pipa_Gas_Bumi, DMBS/Pipa_Hidrokarbon
-- Pertahankan jalur manual yang dibuat oleh Admin (created_by IS NOT NULL atau tanpa marker sumber ESDM)
delete from public.jalur_pipa_gas
where created_by is null
  and coalesce(keterangan, '') like '%${SOURCE_MARKER}%';

insert into public.jalur_pipa_gas (nama_jalur, operator, tekanan, diameter, keterangan, coordinates, created_by)
values
${valuesSql};
`;

  const outPath = path.join(
    process.cwd(),
    "supabase/seeds/jalur_pipa_gas_dki_jakarta.sql"
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");
  console.log(`\nSeed SQL ditulis ke ${outPath} (${(sql.length / 1024).toFixed(1)} KB)`);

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
      .from("jalur_pipa_gas")
      .delete()
      .is("created_by", null)
      .like("keterangan", `%${SOURCE_MARKER}%`);
    if (delErr) throw delErr;

    const chunkSize = 150;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map((r) => ({
        nama_jalur: r.nama_jalur,
        operator: r.operator,
        tekanan: r.tekanan,
        diameter: r.diameter,
        keterangan: r.keterangan,
        coordinates: r.coordinates,
        created_by: null,
      }));
      const { error: insErr } = await adminClient
        .from("jalur_pipa_gas")
        .insert(chunk);
      if (insErr) throw insErr;
    }
    console.log(`Berhasil apply ${rows.length} baris ke Supabase jalur_pipa_gas.`);
  }
}

main().catch((err) => {
  console.error("Gagal sinkronisasi jalur pipa gas:", err);
  process.exit(1);
});
