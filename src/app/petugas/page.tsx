import { redirect } from "next/navigation";
import PetugasTrackerClient from "@/components/petugas/PetugasTrackerClient";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  JalurEvakuasi,
  JalurPipaGas,
  KegiatanPloting,
  LokasiPetugas,
  OfficerTrackingState,
  PlotingItem,
  Profile,
  TitikRujukan,
  ZonaRisiko,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function PetugasPage() {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    redirect("/login");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/login");
  }

  if (profile.role === "admin") {
    redirect("/admin");
  }

  const [
    { data: radarZones },
    { data: peerProfiles },
    { data: recentLocations },
    { data: titikRujukan },
    { data: kegiatanList },
    { data: plotingItems },
    { data: jalurEvakuasi },
  ] = await Promise.all([
    supabase
      .from("zona_risiko")
      .select("*")
      .eq("is_published_to_petugas", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("*")
      .eq("role", "petugas")
      .neq("id", user.id)
      .order("is_online", { ascending: false })
      .order("last_seen", { ascending: false }),
    supabase.rpc("get_latest_officer_locations"),
    supabase
      .from("titik_rujukan")
      .select("*")
      .eq("is_valid_coord", true)
      .in("kategori", ["rs_pemerintah", "rs_swasta"])
      .order("nama", { ascending: true }),
    supabase
      .from("kegiatan_ploting")
      .select("*")
      .eq("is_published_to_petugas", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("ploting_items")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("jalur_evakuasi")
      .select("*")
      .order("urutan", { ascending: true }),
  ]);

  const publishedKegiatanRows = (kegiatanList ?? []) as KegiatanPloting[];
  const publishedKegiatanIds = new Set(publishedKegiatanRows.map((k) => k.id));
  const filteredPlotingItems = ((plotingItems ?? []) as PlotingItem[]).filter(
    (item) => publishedKegiatanIds.has(item.kegiatan_id)
  );
  const filteredJalurEvakuasi = (
    (jalurEvakuasi ?? []) as JalurEvakuasi[]
  ).filter(
    (j) => !j.kegiatan_id || publishedKegiatanIds.has(j.kegiatan_id)
  );

  const allJalurPipaGas: JalurPipaGas[] = [];
  for (let from = 0; from < 10000; from += 1000) {
    const { data: pgChunk, error: pgErr } = await supabase
      .from("jalur_pipa_gas")
      .select("*")
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (pgErr || !pgChunk || pgChunk.length === 0) break;
    allJalurPipaGas.push(...(pgChunk as JalurPipaGas[]));
    if (pgChunk.length < 1000) break;
  }

  const latestByOfficer = new Map<string, LokasiPetugas>();
  for (const loc of (recentLocations ?? []) as LokasiPetugas[]) {
    if (!latestByOfficer.has(loc.petugas_id)) {
      latestByOfficer.set(loc.petugas_id, loc);
    }
  }

  const initialPeers: OfficerTrackingState[] = (
    (peerProfiles ?? []) as Profile[]
  ).map((p) => ({
    profile: p,
    latestLocation: latestByOfficer.get(p.id) ?? null,
  }));

  return (
    <PetugasTrackerClient
      initialProfile={profile as Profile}
      initialRadarZones={(radarZones ?? []) as ZonaRisiko[]}
      initialPeers={initialPeers}
      initialTitikRujukan={(titikRujukan ?? []) as TitikRujukan[]}
      initialKegiatanList={publishedKegiatanRows}
      initialPlotingItems={filteredPlotingItems}
      initialJalurEvakuasi={filteredJalurEvakuasi}
      initialJalurPipaGas={allJalurPipaGas}
    />
  );
}
