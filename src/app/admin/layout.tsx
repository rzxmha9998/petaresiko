import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminProvider } from "@/components/admin/AdminContext";
import SirhaDashboard from "@/components/admin/SirhaDashboard";
import { createClient } from "@/lib/supabase/server";
import type {
  LokasiPetugas,
  OfficerTrackingState,
  Profile,
  TmaBanjir,
  ZonaRisiko,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: adminProfile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!adminProfile) {
    redirect("/login");
  }

  if (adminProfile.role !== "admin") {
    redirect("/petugas");
  }

  const [
    { data: petugasProfiles },
    { data: recentLocations },
    { data: radarZones },
    { data: tmaList },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("role", "petugas")
      .order("is_online", { ascending: false })
      .order("last_seen", { ascending: false }),
    supabase.rpc("get_latest_officer_locations"),
    supabase
      .from("zona_risiko")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("tma_banjir")
      .select("*")
      .order("pintu_air", { ascending: true }),
  ]);

  const latestByOfficer = new Map<string, LokasiPetugas>();
  for (const loc of (recentLocations ?? []) as LokasiPetugas[]) {
    if (!latestByOfficer.has(loc.petugas_id)) {
      latestByOfficer.set(loc.petugas_id, loc);
    }
  }

  const initialOfficers: OfficerTrackingState[] = (
    (petugasProfiles ?? []) as Profile[]
  ).map((profile) => ({
    profile,
    latestLocation: latestByOfficer.get(profile.id) ?? null,
  }));

  return (
    <AdminProvider
      adminProfile={adminProfile as Profile}
      initialOfficers={initialOfficers}
      initialRadarZones={(radarZones ?? []) as ZonaRisiko[]}
      initialTmaList={(tmaList ?? []) as TmaBanjir[]}
    >
      <SirhaDashboard>{children}</SirhaDashboard>
    </AdminProvider>
  );
}
