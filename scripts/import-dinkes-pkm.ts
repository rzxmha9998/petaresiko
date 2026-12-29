import fs from "node:fs";
import path from "node:path";

function normalizeName(s: string): string {
  return s
    .toUpperCase()
    .replace(/\bPUSKESMAS\b/g, "PKM")
    .replace(/\bKELURAHAN\b/g, "KEL")
    .replace(/\bKECAMATAN\b/g, "KEC")
    .replace(/[^A-Z0-9]/g, "");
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
    if (tds.length < 3) continue;
    const nama = tds[1] || "";
    const telp = tds[2] || "";
    if (!nama || !telp || telp === "-" || telp.toLowerCase() === "null") continue;
    const key = normalizeName(nama);
    if (key && !map.has(key)) {
      map.set(key, telp);
    }
  }
  return map;
}

function sqlStr(val: string | null | undefined): string {
  if (val == null || val === "") return "null";
  return `'${val.replace(/'/g, "''")}'`;
}

async function main() {
  const phoneMap = loadPhoneMapFromMasterHtml();
  const url = "https://dinkes.jakarta.go.id/index.php/map/puskesmas";
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status}`);
  }
  const html = await res.text();

  const blockRegex =
    /L\.marker\(\[\s*([\-0-9.]+)\s*,\s*([\-0-9.]+)\s*\]\)[\s\S]*?bindPopup\(`<h2>([\s\S]*?)<\/h2>\.?([\s\S]*?)`\)/g;

  const rows: Array<{
    nama: string;
    kategori: "puskesmas" | "posko";
    telepon: string | null;
    alamat: string | null;
    keterangan: string;
    lat: number;
    lng: number;
    is_valid_coord: boolean;
  }> = [];

  const seen = new Set<string>();

  for (const m of html.matchAll(blockRegex)) {
    let lat = Number.parseFloat(m[1].trim());
    let lng = Number.parseFloat(m[2].trim());
    const nama = m[3].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    const rawBody = m[4];

    // Fix swapped [lng, lat] in Dinkes HTML (e.g. Rawa Terate, Cengkareng Timur)
    if (lat > 100 && lat < 115 && lng < 0 && lng > -10) {
      const tmp = lat;
      lat = lng;
      lng = tmp;
    }
    // Fix missing decimal point in Dinkes HTML (e.g. -6115756 -> -6.115756 for Duri Pulo)
    if (lat < -1000 && lat > -100000000) {
      lat = lat / 1_000_000;
    }
    if (lng > 1000 && lng < 1000000000) {
      lng = lng / 1_000_000;
    }

    const websiteMatch = rawBody.match(/href=['"]([^'"]+)['"]/i);
    const website = websiteMatch ? websiteMatch[1].trim() : null;

    const alamat = rawBody
      .split(/<br\s*\/?>/i)[0]
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();

    const valid =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -6.6 &&
      lat <= -5.4 &&
      lng >= 106.3 &&
      lng <= 107.2;

    const dedupKey = `${normalizeName(nama)}|${lat.toFixed(5)}|${lng.toFixed(5)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const upper = nama.toUpperCase();
    const kategori: "puskesmas" | "posko" =
      upper.includes("POS KESEHATAN") || upper.includes("SATPELKES")
        ? "posko"
        : "puskesmas";

    const telepon = phoneMap.get(normalizeName(nama)) ?? null;
    const ketParts = ["Dinkes DKI (Puskesmas)"];
    if (website && website !== "-" && website !== "http://") {
      ketParts.push(website);
    }

    rows.push({
      nama,
      kategori,
      telepon,
      alamat: alamat || null,
      keterangan: ketParts.join(" • "),
      lat: valid ? lat : 0,
      lng: valid ? lng : 0,
      is_valid_coord: valid,
    });
  }

  const validCount = rows.filter((r) => r.is_valid_coord).length;
  console.log(`Parsed ${rows.length} unique Puskesmas/Posko (${validCount} valid coords)`);

  const valuesSql = rows
    .map(
      (r) =>
        `(${sqlStr(r.nama)}, ${sqlStr(r.kategori)}, ${sqlStr(r.telepon)}, ${sqlStr(
          r.alamat
        )}, ${sqlStr(r.keterangan)}, ${r.lat}, ${r.lng}, ${r.is_valid_coord})`
    )
    .join(",\n");

  const sql = `-- Official Puskesmas data from https://dinkes.jakarta.go.id/index.php/map/puskesmas
delete from public.titik_rujukan
where kategori in ('puskesmas', 'posko');

insert into public.titik_rujukan (nama, kategori, telepon, alamat, keterangan, lat, lng, is_valid_coord)
values
${valuesSql};
`;

  const outPath = path.join(
    process.cwd(),
    "supabase/seeds/titik_rujukan_pkm_dinkes.sql"
  );
  fs.writeFileSync(outPath, sql, "utf8");
  console.log(`Wrote ${outPath} (${(sql.length / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
