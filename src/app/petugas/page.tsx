import { redirect } from "next/navigation";
import PetugasTrackerClient from "@/components/petugas/PetugasTrackerClient";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  LokasiPetugas,
  OfficerTrackingState,
  Profile,
  TmaBanjir,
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
    { data: tmaList },
    { data: peerProfiles },
    { data: recentLocations },
  ] = await Promise.all([
    supabase
      .from("zona_risiko")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("tma_banjir")
      .select("*")
      .order("pintu_air", { ascending: true }),
    supabase
      .from("profiles")
      .select("*")
      .eq("role", "petugas")
      .neq("id", user.id)
      .order("is_online", { ascending: false })
      .order("last_seen", { ascending: false }),
    supabase
      .from("lokasi_petugas")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(500),
  ]);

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
      initialTmaList={(tmaList ?? []) as TmaBanjir[]}
      initialPeers={initialPeers}
    />
  );
}
