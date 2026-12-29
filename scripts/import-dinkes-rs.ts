import fs from "node:fs";
import path from "node:path";

type Kategori = "rs_pemerintah" | "rs_swasta";

interface OwnerSource {
  pemilik: string;
  kategori: Kategori;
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

function normalizeName(s: string): string {
  return s
    .toUpperCase()
    .replace(/\bRUMAH SAKIT\b/g, "RS")
    .replace(/\bRSU\b/g, "RS")
    .replace(/\bRSUD\b/g, "RSUD")
    .replace(/\bRSUP\b/g, "RSUP")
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

function getTipeFromIconUrl(url: string): string {
  if (url.includes("kuning.png")) return "Tipe A";
  if (url.includes("biru.png")) return "Tipe B";
  if (url.includes("merah.png")) return "Tipe C";
  if (url.includes("hijau.png")) return "Tipe D";
  return "RS";
}

function sqlStr(val: string | null | undefined): string {
  if (val == null || val === "") return "null";
  return `'${val.replace(/'/g, "''")}'`;
}

async function main() {
  const phoneMap = loadPhoneMapFromMasterHtml();
  console.log(`Loaded ${phoneMap.size} phone entries from master HTML.`);

  const rows: Array<{
    nama: string;
    kategori: Kategori;
    telepon: string | null;
    alamat: string | null;
    keterangan: string;
    lat: number;
    lng: number;
    is_valid_coord: boolean;
  }> = [];

  const seen = new Set<string>();

  for (const src of OWNER_SOURCES) {
    const url = `https://dinkes.jakarta.go.id/map/maprumahsakit/?pemilik_rs=${encodeURIComponent(
      src.pemilik
    )}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: ${res.status}`);
    }
    const html = await res.text();

    const blockRegex =
      /iconUrl:\s*"([^"]+)"[\s\S]*?L\.marker\(\[`([^`]+)`,\s*`([^`]+)`\][\s\S]*?bindPopup\(`<h2>([\s\S]*?)<\/h2>\.?<h4>([\s\S]*?)`\)/g;

    let count = 0;
    for (const m of html.matchAll(blockRegex)) {
      const iconUrl = m[1].trim();
      const lat = Number.parseFloat(m[2].trim());
      const lng = Number.parseFloat(m[3].trim());
      const nama = m[4].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const rawPopupBody = m[5];

      const websiteMatch = rawPopupBody.match(/href=['"]([^'"]+)['"]/i);
      const website = websiteMatch ? websiteMatch[1].trim() : null;

      const alamat = rawPopupBody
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

      const tipe = getTipeFromIconUrl(iconUrl);
      const telepon = phoneMap.get(normalizeName(nama)) ?? null;
      const ketParts = [`Dinkes DKI (${src.pemilik})`, tipe];
      if (website && website !== "-" && website !== "http://") {
        ketParts.push(website);
      }

      rows.push({
        nama,
        kategori: src.kategori,
        telepon,
        alamat: alamat || null,
        keterangan: ketParts.join(" • "),
        lat: valid ? lat : 0,
        lng: valid ? lng : 0,
        is_valid_coord: valid,
      });
      count++;
    }
    console.log(`${src.pemilik} (${src.kategori}): parsed ${count} hospitals`);
  }

  const validCount = rows.filter((r) => r.is_valid_coord).length;
  console.log(`Total unique Dinkes RS: ${rows.length} (valid coords: ${validCount})`);

  const valuesSql = rows
    .map(
      (r) =>
        `(${sqlStr(r.nama)}, ${sqlStr(r.kategori)}, ${sqlStr(r.telepon)}, ${sqlStr(
          r.alamat
        )}, ${sqlStr(r.keterangan)}, ${r.lat}, ${r.lng}, ${r.is_valid_coord})`
    )
    .join(",\n");

  const sql = `-- Official Rumah Sakit data from https://dinkes.jakarta.go.id/index.php/map/rumahsakit
delete from public.titik_rujukan
where kategori in ('rs_pemerintah', 'rs_swasta');

insert into public.titik_rujukan (nama, kategori, telepon, alamat, keterangan, lat, lng, is_valid_coord)
values
${valuesSql};
`;

  const outPath = path.join(
    process.cwd(),
    "supabase/seeds/titik_rujukan_rs_dinkes.sql"
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");
  console.log(`Wrote ${outPath} (${(sql.length / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
