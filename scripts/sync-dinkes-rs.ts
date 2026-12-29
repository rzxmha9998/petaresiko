import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { fetchAndValidateDinkesRs } from "../src/lib/dinkes/syncRsDinkes";

function sqlStr(val: string | null | undefined): string {
  if (val == null || val === "") return "null";
  return `'${val.replace(/'/g, "''")}'`;
}

async function main() {
  const shouldApply = process.argv.includes("--apply");
  console.log("Fetching official Rumah Sakit data from https://dinkes.jakarta.go.id/index.php/map/rumahsakit ...");

  const { rows, stats } = await fetchAndValidateDinkesRs();
  console.log(
    `Parsed ${stats.totalParsed} raw markers -> Validated ${stats.validCount} unique hospitals (RS Pemerintah: ${stats.rsPemerintah}, RS Swasta: ${stats.rsSwasta}, Rejected: ${stats.rejectedCount})`
  );

  if (stats.rejectedItems.length > 0) {
    console.log("Rejected entries:", stats.rejectedItems);
  }

  console.log("Key hospital samples:");
  for (const s of stats.samples) {
    console.log(
      ` - ${s.nama} [${s.kategori}]: ${s.lat}, ${s.lng} (telp: ${s.telepon ?? "-"})`
    );
  }

  const valuesSql = rows
    .map(
      (r) =>
        `(${sqlStr(r.nama)}, ${sqlStr(r.kategori)}, ${sqlStr(r.telepon)}, ${sqlStr(
          r.alamat
        )}, ${sqlStr(r.keterangan)}, ${r.lat}, ${r.lng}, ${r.is_valid_coord}, null)`
    )
    .join(",\n");

  const sql = `-- Official Rumah Sakit data from https://dinkes.jakarta.go.id/index.php/map/rumahsakit
-- Pertahankan titik manual/plotingan kustom yang memiliki created_by IS NOT NULL
delete from public.titik_rujukan
where kategori in ('rs_pemerintah', 'rs_swasta')
  and created_by is null;

insert into public.titik_rujukan (nama, kategori, telepon, alamat, keterangan, lat, lng, is_valid_coord, created_by)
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
      .in("kategori", ["rs_pemerintah", "rs_swasta"])
      .is("created_by", null);
    if (delErr) throw delErr;

    const { error: insErr } = await adminClient.from("titik_rujukan").insert(
      rows.map((r) => ({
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
    console.log("Applied validated RS data directly to Supabase.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
